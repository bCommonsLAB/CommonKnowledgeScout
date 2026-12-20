/**
 * @fileoverview „Seite veroeffentlichen“ (Welle BR4): Bilder nachziehen, dann
 * publizieren — mit denselben Funktionen wie die Bruecke.
 *
 * @description
 * 1. `pruefeSeite` (Befunde; Fehler brechen ab, nichts wird geschrieben).
 * 2. Bilder, die im Blob fehlen, aber in `web/images/` liegen, veroeffentlichen
 *    (`veroeffentlicheWebsiteBilder` = `bild_veroeffentlichen`). Scheitert eines,
 *    bricht der Ablauf VOR dem Publizieren ab und nennt das Bild.
 * 3. `publiziereMarkdownQuelle` (= `dokument_publizieren`). Warnungen blockieren
 *    ohne `trotzWarnungen`.
 * Rechte prueft die Route, nicht diese Datei.
 *
 * @module website-seite
 */

import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import { veroeffentlicheWebsiteBilder, BILDER_ORDNER_VORGABE } from '@/lib/mcp/website-bilder-veroeffentlichen'
import { publiziereMarkdownQuelle, type PublizierZeile } from '@/lib/mcp/website-publizieren'
import { ladeSeite, pruefeSeite, type SeitenPruefung } from './seite-pruefen'

export type VeroeffentlichenErgebnis =
  | { stand: 'veroeffentlicht'; zeile: PublizierZeile; bilderVeroeffentlicht: string[]; adresse: string | null; hinweis: string | null }
  | { stand: 'abgebrochen'; grund: string; pruefung: SeitenPruefung }

/** Adresse der Startseite der Library und Hinweis, wenn dort (noch) keine Website steht. */
export function seitenAdresse(library: Library): { adresse: string | null; hinweis: string | null } {
  const pub = library.config?.publicPublishing
  const slug = pub?.slugName?.trim() || null
  if (!slug) return { adresse: null, hinweis: 'Die Library hat noch keinen Slug (Einstellungen „Veröffentlichung“) — es gibt keine öffentliche Adresse.' }
  const adresse = `/explore/${slug}`
  if (pub?.siteEnabled !== true) {
    return { adresse, hinweis: 'Die Website der Library ist nicht eingeschaltet (siteEnabled) — die Adresse zeigt die Galerie, nicht die Seite.' }
  }
  return { adresse, hinweis: null }
}

export async function veroeffentlicheSeite(args: {
  library: Library
  userEmail: string
  provider: StorageProvider
  sourceId: string
  trotzWarnungen: boolean
}): Promise<VeroeffentlichenErgebnis> {
  const { library, userEmail, provider, sourceId, trotzWarnungen } = args
  const pruefung = await pruefeSeite({ library, provider, sourceId })
  if (!pruefung.veroeffentlichbar) {
    return { stand: 'abgebrochen', grund: `Fehler: ${pruefung.fehler.join('; ')}`, pruefung }
  }
  if (pruefung.warnungen.length > 0 && !trotzWarnungen) {
    return { stand: 'abgebrochen', grund: 'Warnungen — korrigieren oder bewusst trotzdem veröffentlichen', pruefung }
  }

  const nachzuziehen = pruefung.bilder.filter((b) => b.stand === 'fehlt-im-blob')
  const veroeffentlicht: string[] = []
  for (const bild of nachzuziehen) {
    const ergebnis = await veroeffentlicheWebsiteBilder({
      userEmail, libraryId: library.id, provider, quellPfad: `${BILDER_ORDNER_VORGABE}/${bild.name}`, ueberschreiben: false,
    })
    const zeile = ergebnis.zeilen[0]
    if (!zeile || zeile.fehler || zeile.uebersprungen || !zeile.url) {
      const grund = zeile?.fehler ?? zeile?.uebersprungen ?? 'unbekannter Grund'
      return { stand: 'abgebrochen', grund: `Bild "${bild.name}" konnte nicht veröffentlicht werden: ${grund}. Die Seite wurde NICHT veröffentlicht.`, pruefung }
    }
    veroeffentlicht.push(bild.name)
  }

  const { source } = await ladeSeite(provider, sourceId)
  const zeile = await publiziereMarkdownQuelle({
    library, userEmail, provider, source, zielsprache: 'de', trotzWarnungen,
  })
  if (zeile.uebersprungen) return { stand: 'abgebrochen', grund: zeile.uebersprungen, pruefung }
  return { stand: 'veroeffentlicht', zeile, bilderVeroeffentlicht: veroeffentlicht, ...seitenAdresse(library) }
}
