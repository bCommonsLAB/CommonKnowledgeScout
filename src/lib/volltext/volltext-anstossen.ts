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
 * - Einstellung `original_storage`/`original_display` am Traeger ungueltig →
 *   Befund `original_einstellung`, nichts geschrieben (Welle Q2)
 * - sonst `fulltext_status: requested` in die Datei und ein Job. Ist `keep`
 *   ausdruecklich eingestellt (Datei oder Library), sagt ein Hinweis, dass das
 *   Original trotzdem nicht abgelegt wird (O-Q11): Der Volltext laeuft ueber
 *   die Adresse, der Secretary speichert nichts.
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
import { originalEinstellungen, OriginalEinstellungFehler, type OriginalEinstellungen, type OriginalLibraryConfig } from '@/lib/originale/originale'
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
  /** Hinweis ohne Fehler, z. B. `keep` gesetzt, Original nicht abgelegt (O-Q11). */
  hinweis?: string
}

/** O-Q11 (Owner 20.12.2026): `keep` mit `original_url` legt nichts ab — laut sagen. */
export const HINWEIS_KEEP_NICHT_ABGELEGT =
  'keep gesetzt, Original nicht abgelegt: Der Volltext kommt ueber die Adresse, eine Datei entsteht im Ordner nicht.'

function keepHinweis(e: OriginalEinstellungen): string | undefined {
  return e.storage.wert === 'keep' && e.storage.herkunft !== 'vorgabe' ? HINWEIS_KEEP_NICHT_ABGELEGT : undefined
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
  /** Library-Vorgabe fuer original_storage/original_display; `undefined` = nichts eingestellt. */
  libraryConfig: OriginalLibraryConfig | undefined
}): Promise<AnstossZeile> {
  const { provider, datei } = args
  const basis = { quelle: datei.name, sourceId: datei.itemId }
  if (!datei.name.toLowerCase().endsWith('.md')) {
    return { ...basis, befund: { grund: 'keine_markdown', hinweis: 'Volltext ueber die Adresse gilt fuer Markdown-Dateien mit original_url' } }
  }
  const text = await (await provider.getBinary(datei.itemId)).blob.text()
  const meta = parseFrontmatter(text).meta
  const adresse = leseTraegerAdresseAusMarkdown(text, meta)
  if (!adresse.istTraeger) return { ...basis, uebersprungen: 'kein_traeger' }
  if (adresse.befund || !adresse.adresse) {
    const b = adresse.befund
    return { ...basis, befund: { grund: b ? b.grund : 'leer', hinweis: b ? b.hinweis : 'original_url ohne Adresse' } }
  }
  if (args.erzwingen !== true && readTranscriptRecord(args.twin) !== null) {
    return { ...basis, uebersprungen: 'transkript_vorhanden' }
  }
  let einstellungen: OriginalEinstellungen
  try {
    einstellungen = originalEinstellungen({ libraryConfig: args.libraryConfig, frontmatter: [meta], wo: datei.name })
  } catch (fehler) {
    if (!(fehler instanceof OriginalEinstellungFehler)) throw fehler
    return { ...basis, befund: { grund: 'original_einstellung', hinweis: fehler.message } }
  }
  const hinweis = keepHinweis(einstellungen)
  await schreibeVolltextStatus({ provider, fileId: datei.itemId, status: 'requested' })
  try {
    const { jobId } = await enqueueVolltextJob({
      libraryId: args.libraryId, userEmail: args.userEmail, source: datei, originalUrl: adresse.adresse.url,
      ...(args.zielsprache ? { targetLanguage: args.zielsprache } : {}),
      ...(args.freigabe ? { freigabe: args.freigabe } : {}),
    })
    return { ...basis, jobId, originalUrl: adresse.adresse.url, ...(hinweis ? { hinweis } : {}) }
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
