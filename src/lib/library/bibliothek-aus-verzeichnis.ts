/**
 * @fileoverview Eine Library aus ihrem Ordner aufbauen — ohne Sprachmodell (ADR 0015, Stufe 2).
 *
 * @description
 * Die Datei im Library-Ordner ist die Wahrheit; diese Instanz baut ihre
 * Datenbank daraus auf. Fuenf Schritte, immer in dieser Reihenfolge:
 *
 * 1. `einstellungen` — `.knowledgescout/library.json` in die Library
 *    (`einstellungen-aus-datei.ts`; Kennung, Speicher und Geheimnisse bleiben).
 * 1a. `medien` — Kopien unter `.knowledgescout/medien/` in die Medienablage
 *    dieser Instanz, Adressen in den Einstellungen umschreiben
 *    (`aufbau-medien-schritt.ts`); die Adressen im Index schreibt `index` um.
 * 2. `vorlagen` — `templates/` in die Datenbank (`zieheVorlagenNach`).
 * 3. `twins` — Twin-Dateien neben den Quellen in die Datenbank
 *    (Sync-Engine, Preset `import`; schreibt nie in den Speicher).
 * 4. `index` — Dokumente, deren Twin `indexed: true` vermerkt, mit den
 *    Vektoren aus `emb-<anbieter>-<modell>.bin` in den Index
 *    (`aufbau-index.ts`; seitenweise).
 *
 * Vorgabe ist Pruefen: `schreiben: false` liest nur und zeigt je Schritt, was
 * geschaehe. Die Library muss in dieser Instanz angelegt und mit dem Ordner
 * verbunden sein (`bibliothek_anlegen`).
 *
 * @module library/bibliothek-aus-verzeichnis
 */

import { getAllShadowTwins } from '@/lib/repositories/shadow-twin-repo'
import { LibraryService } from '@/lib/services/library-service'
import { runLibrarySync } from '@/lib/shadow-twin/sync-engine/run-library-sync'
import type { LibrarySyncReport } from '@/lib/shadow-twin/sync-engine/report-types'
import { getServerProvider } from '@/lib/storage/server-provider'
import { pruefeVorlagen, zieheVorlagenNach, type VorlagenLaufZeile, type VorlagenZeile } from '@/lib/templates/template-bestand'
import type { Library } from '@/types/library'
import { baueIndexAusVerzeichnis, type AufbauIndexLauf } from './aufbau-index'
import { baueMedienAuf, type MedienSchrittErgebnis } from './aufbau-medien-schritt'
import { einstellungenAusDatei, type EinstellungenUebernahme } from './einstellungen-aus-datei'
import { leseLibraryDatei, schreibeLibraryDatei, type LibraryDateiAktion } from './library-datei'
import { INDEX_SEITE_VORGABE } from './verzeichnis-index'

export const AUFBAU_SCHRITTE = ['einstellungen', 'medien', 'vorlagen', 'twins', 'index'] as const
export type AufbauSchritt = (typeof AUFBAU_SCHRITTE)[number]

export interface AufbauAuftrag {
  libraryId: string
  userEmail: string
  schritte: AufbauSchritt[]
  schreiben: boolean
  /** Nur `vorlagen`: auch schreiben, wo die Datenbank juenger ist (Datei gewinnt). */
  ueberschreiben?: boolean
  /** Nur `twins`: Teilbaum (aufgeloeste Storage-Id). */
  scope?: { folderId: string }
  /** Nur `index`: Auswahl der Quellen bzw. Seite. */
  fileIds?: string[]
  ab?: string
  anzahl?: number
}

export type EinstellungenErgebnis =
  | { stand: 'fehlt'; grund: string }
  | { stand: 'unlesbar'; grund: string }
  | { stand: 'aktuell'; fremdeKennung: string | null }
  | ({ stand: 'abweichend' } & Omit<EinstellungenUebernahme, 'library'>)
  | ({ stand: 'uebernommen'; libraryDatei: { aktion: LibraryDateiAktion; fremdeUebernommen?: string } } & Omit<EinstellungenUebernahme, 'library'>)

export interface AufbauErgebnis {
  schreiben: boolean
  einstellungen: EinstellungenErgebnis | null
  medien: MedienSchrittErgebnis | null
  vorlagen: { zeilen: Array<VorlagenZeile | VorlagenLaufZeile> } | null
  twins: Omit<LibrarySyncReport, 'sources'> & { quellenMitBefund: LibrarySyncReport['sources'] } | null
  index: AufbauIndexLauf | null
}

const ZWINGEND_GELADEN = 'Library nach dem Uebernehmen der Einstellungen nicht mehr lesbar'

async function einstellungen(auftrag: AufbauAuftrag, library: Library, provider: Parameters<typeof leseLibraryDatei>[0]): Promise<{ ergebnis: EinstellungenErgebnis; library: Library }> {
  let gelesen: Awaited<ReturnType<typeof leseLibraryDatei>>
  try {
    gelesen = await leseLibraryDatei(provider)
  } catch (error) {
    if (error instanceof Error && error.name === 'LibraryDateiFehler') return { ergebnis: { stand: 'unlesbar', grund: error.message }, library }
    throw error
  }
  if (!gelesen) return { ergebnis: { stand: 'fehlt', grund: '.knowledgescout/library.json liegt nicht im Ordner — nichts zu uebernehmen' }, library }
  const uebernahme = einstellungenAusDatei(library, gelesen.datei)
  if (uebernahme.abweichend.length === 0) return { ergebnis: { stand: 'aktuell', fremdeKennung: uebernahme.fremdeKennung }, library }
  const { library: neu, ...bericht } = uebernahme
  if (!auftrag.schreiben) return { ergebnis: { stand: 'abweichend', ...bericht }, library }
  const service = LibraryService.getInstance()
  if (!(await service.updateLibrary(auftrag.userEmail, neu))) throw new Error('Einstellungen aus library.json nicht gespeichert')
  const geladen = await service.getLibrary(auftrag.userEmail, auftrag.libraryId)
  if (!geladen) throw new Error(ZWINGEND_GELADEN)
  // Ausdrueckliche Uebernahme: Ab jetzt fuehrt diese Library die Datei (ihre Kennung, ihr Stand).
  // Ohne diesen Schritt wuerde jedes spaetere Speichern an der fremden Kennung scheitern.
  const datei = await schreibeLibraryDatei(provider, geladen, new Date(), { fremdeUebernehmen: true })
  return { ergebnis: { stand: 'uebernommen', ...bericht, libraryDatei: datei }, library: geladen }
}

/** Prueft (`schreiben: false`) oder baut die Library aus ihrem Ordner auf. */
export async function bibliothekAusVerzeichnis(auftrag: AufbauAuftrag): Promise<AufbauErgebnis> {
  if (auftrag.schritte.length === 0) throw new Error('Mindestens einen Schritt nennen: einstellungen, medien, vorlagen, twins oder index')
  const service = LibraryService.getInstance()
  let library = await service.getLibrary(auftrag.userEmail, auftrag.libraryId)
  if (!library) throw new Error(`Library nicht gefunden: ${auftrag.libraryId}`)
  const provider = await getServerProvider(auftrag.userEmail, auftrag.libraryId)
  if (!provider) throw new Error('Storage-Provider nicht verfuegbar')
  const will = (s: AufbauSchritt) => auftrag.schritte.includes(s)
  const ergebnis: AufbauErgebnis = { schreiben: auftrag.schreiben, einstellungen: null, medien: null, vorlagen: null, twins: null, index: null }

  if (will('einstellungen')) {
    const lauf = await einstellungen(auftrag, library, provider)
    ergebnis.einstellungen = lauf.ergebnis
    library = lauf.library
  }
  if (will('medien')) {
    const lauf = await baueMedienAuf({
      library, userEmail: auftrag.userEmail, provider, schreiben: auftrag.schreiben,
      ladeTwins: () => getAllShadowTwins(auftrag.libraryId),
    })
    ergebnis.medien = lauf.ergebnis
    library = lauf.library
  }
  if (will('vorlagen')) {
    const args = { provider, libraryId: auftrag.libraryId, userEmail: auftrag.userEmail }
    ergebnis.vorlagen = auftrag.schreiben
      ? { zeilen: await zieheVorlagenNach({ ...args, ueberschreiben: auftrag.ueberschreiben === true }) }
      : { zeilen: (await pruefeVorlagen(args)).zeilen }
  }
  if (will('twins')) {
    const { sources, ...rest } = await runLibrarySync({
      libraryId: auftrag.libraryId, userEmail: auftrag.userEmail, mode: auftrag.schreiben ? 'repair' : 'check',
      preset: 'import', scope: auftrag.scope ?? {}, maxSourceDetails: 200,
    })
    // Nur Quellen mit Fehler oder einer Operation — eine Zeile je unveraenderter Quelle braeuchte niemand.
    ergebnis.twins = { ...rest, quellenMitBefund: sources.filter((z) => z.error !== undefined || z.operations.some((o) => o.selected || o.error !== undefined)) }
  }
  if (will('index')) {
    ergebnis.index = await baueIndexAusVerzeichnis({
      library, userEmail: auftrag.userEmail, provider, schreiben: auftrag.schreiben,
      sourceIds: auftrag.fileIds, ab: auftrag.ab, anzahl: auftrag.anzahl ?? INDEX_SEITE_VORGABE,
    })
  }
  return ergebnis
}
