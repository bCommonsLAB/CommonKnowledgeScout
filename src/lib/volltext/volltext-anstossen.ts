/**
 * @fileoverview „Volltext erschliessen" fuer eine Datei: pruefen, Status
 * `requested` setzen, Job einreihen (Welle Q1). Reine Ablauf-Logik ohne MCP.
 *
 * @description
 * Je Datei genau ein Ergebnis, nichts wird still ausgelassen:
 * - keine Markdown-Datei → Befund `keine_markdown`
 * - kein Feld `original_url` → `uebersprungen: kein_traeger` (bestehende
 *   Dateien bleiben unberuehrt — kein Status, kein Job)
 * - Feld mit Befund (Liste, leer, ungueltig …) → Befund, nichts geschrieben
 * - Transkript schon da → `uebersprungen: transkript_vorhanden` (mit
 *   `erzwingen` wird neu erschlossen)
 * - sonst `fulltext_status: requested` in die Datei und ein Job.
 *
 * Ordner: nur die Markdown-Dateien direkt im Ordner, nach Name, seitenweise
 * (`limit`, `cursor`) — ein Aufruf bleibt so unter der Zeitgrenze des Clients.
 *
 * @module volltext
 */

import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import { readTranscriptRecord, type ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import type { Freigabe } from '@/lib/freigabe/freigabe'
import type { StorageProvider } from '@/lib/storage/types'
import { leseTraegerAdresseAusMarkdown } from './traeger-adressen'
import { enqueueVolltextJob } from './volltext-job'
import { schreibeVolltextStatus } from './volltext-status'

export interface VolltextDatei {
  itemId: string
  parentId: string
  name: string
}

export interface AnstossZeile {
  quelle: string
  sourceId: string
  jobId?: string
  uebersprungen?: 'kein_traeger' | 'transkript_vorhanden'
  befund?: { grund: string; hinweis: string }
  /** Adresse des Originals, wenn ein Job gestartet wurde. */
  originalUrl?: string
}

/** Prueft EINE Datei und stoesst ihren Volltext an (siehe Datei-Kommentar). */
export async function stosseVolltextAn(args: {
  libraryId: string
  userEmail: string
  provider: StorageProvider
  datei: VolltextDatei
  twin: ShadowTwinDocument | undefined
  erzwingen?: boolean
  zielsprache?: string
  freigabe?: Freigabe
}): Promise<AnstossZeile> {
  const { provider, datei } = args
  const basis = { quelle: datei.name, sourceId: datei.itemId }
  if (!datei.name.toLowerCase().endsWith('.md')) {
    return { ...basis, befund: { grund: 'keine_markdown', hinweis: 'Volltext ueber die Adresse gilt fuer Markdown-Dateien mit original_url' } }
  }
  const text = await (await provider.getBinary(datei.itemId)).blob.text()
  const adresse = leseTraegerAdresseAusMarkdown(text, parseFrontmatter(text).meta)
  if (!adresse.istTraeger) return { ...basis, uebersprungen: 'kein_traeger' }
  if (adresse.befund || !adresse.adresse) {
    const b = adresse.befund
    return { ...basis, befund: { grund: b ? b.grund : 'leer', hinweis: b ? b.hinweis : 'original_url ohne Adresse' } }
  }
  if (args.erzwingen !== true && readTranscriptRecord(args.twin) !== null) {
    return { ...basis, uebersprungen: 'transkript_vorhanden' }
  }
  await schreibeVolltextStatus({ provider, fileId: datei.itemId, status: 'requested' })
  try {
    const { jobId } = await enqueueVolltextJob({
      libraryId: args.libraryId, userEmail: args.userEmail, source: datei, originalUrl: adresse.adresse.url,
      ...(args.zielsprache ? { targetLanguage: args.zielsprache } : {}),
      ...(args.freigabe ? { freigabe: args.freigabe } : {}),
    })
    return { ...basis, jobId, originalUrl: adresse.adresse.url }
  } catch (fehler) {
    const meldung = fehler instanceof Error ? fehler.message : String(fehler)
    await schreibeVolltextStatus({ provider, fileId: datei.itemId, status: 'failed', grund: `einreihen_gescheitert: ${meldung}` })
    throw fehler
  }
}

/** Markdown-Dateien direkt in einem Ordner, nach Name, eine Seite ab `cursor`. */
export async function markdownDateienImOrdner(args: {
  provider: StorageProvider
  folderId: string
  limit: number
  cursor?: string
}): Promise<{ dateien: VolltextDatei[]; gesamt: number; naechsterCursor: string | null }> {
  const start = args.cursor === undefined ? 0 : Number(args.cursor)
  if (!Number.isInteger(start) || start < 0) throw new Error(`cursor "${args.cursor}" ist ungueltig — den naechsterCursor der vorigen Antwort unveraendert uebergeben`)
  const alle = (await args.provider.listItemsById(args.folderId))
    .filter((item) => item.type === 'file' && item.metadata.name.toLowerCase().endsWith('.md'))
    .map((item) => ({ itemId: item.id, parentId: args.folderId, name: item.metadata.name }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  const ende = start + args.limit
  return { dateien: alle.slice(start, ende), gesamt: alle.length, naechsterCursor: ende < alle.length ? String(ende) : null }
}

/** Fuehrt `arbeit` fuer alle Eintraege mit hoechstens `gleichzeitig` parallel aus, Reihenfolge bleibt. */
export async function jeEintrag<T, E>(eintraege: readonly T[], gleichzeitig: number, arbeit: (eintrag: T) => Promise<E>): Promise<E[]> {
  const ergebnisse: E[] = new Array(eintraege.length)
  let naechster = 0
  const laeufer = Array.from({ length: Math.min(gleichzeitig, eintraege.length) }, async () => {
    while (naechster < eintraege.length) {
      const i = naechster++
      ergebnisse[i] = await arbeit(eintraege[i])
    }
  })
  await Promise.all(laeufer)
  return ergebnisse
}
