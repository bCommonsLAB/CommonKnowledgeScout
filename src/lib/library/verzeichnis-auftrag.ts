/**
 * @fileoverview Auftrag an `schreibeVerzeichnis` und seine Pruefung (ADR 0015).
 *
 * @description
 * Was `verzeichnis_schreiben` verlangen darf und welche Kombinationen sich
 * widersprechen. Geprueft wird VOR jedem Speicherzugriff: Ein
 * widerspruechlicher Auftrag schreibt nichts.
 *
 * @module library/verzeichnis-auftrag
 */

import type { LibrarySyncScope } from '@/lib/shadow-twin/sync-engine/run-library-sync'
import { hatIndexAuswahl, type IndexAuswahl } from './verzeichnis-index'

export type VorlagenRichtung = 'exportieren' | 'nachziehen'
export type TwinSchritt = 'exportieren' | 'abschliessen'

export interface VerzeichnisAuftrag extends IndexAuswahl {
  libraryId: string
  userEmail: string
  libraryDatei?: boolean
  /** exportieren: Datenbank → Datei (Bestand). nachziehen: Datei → Datenbank (E14). */
  vorlagen?: VorlagenRichtung
  vorlagenNamen?: string[]
  /** Auch dort schreiben, wo die Gegenseite juenger ist oder keinen Zeitpunkt traegt. */
  ueberschreiben?: boolean
  /** exportieren: Twins aus der Datenbank schreiben. abschliessen: nur pruefen und Schalter setzen. */
  twins?: TwinSchritt
  /** Teilbaum fuer `twins: exportieren`; ein Teilbaum schliesst nichts ab. */
  scope?: LibrarySyncScope
  /** Embedding-Dateien aus dem Index in die Twin-Ordner schreiben (kein Embedding-Aufruf). */
  embeddings?: boolean
  /** Veroeffentlichungsstand aus dem Index ins Frontmatter der Twins schreiben. */
  veroeffentlichung?: boolean
  /** Uebersetzungen aus dem Index als `uebersetzungen.json` in die Twin-Ordner schreiben (kein Sprachmodell). */
  uebersetzungen?: boolean
  /** Medien, auf die Einstellungen und Twins verweisen, als Kopie nach `.knowledgescout/medien/` (kein Sprachmodell). */
  medien?: boolean
  /** Entbehrliche Alt-Reste neben den Quellen loeschen (nur ausdruecklich, eigene Seiten). */
  altResteAufraeumen?: boolean
}

/** Alt-Reste haben eigene Seiten (alle Twins statt Dokumente im Index). */
export function pruefeAltResteAllein(altReste: boolean, amIndex: boolean): void {
  if (altReste && amIndex) throw new Error('Alt-Reste gehen ueber alle Twins und haben eigene Seiten — nicht zusammen mit embeddings, veroeffentlichung, uebersetzungen oder medien')
}

/** Wirft bei einem Auftrag, der nichts oder Widerspruechliches verlangt. */
export function pruefeAuftrag(auftrag: VerzeichnisAuftrag): void {
  const amIndex = auftrag.embeddings === true || auftrag.veroeffentlichung === true || auftrag.uebersetzungen === true || auftrag.medien === true
  const altReste = auftrag.altResteAufraeumen === true
  if (!auftrag.libraryDatei && !auftrag.vorlagen && !auftrag.twins && !amIndex && !altReste) {
    throw new Error('Nichts zu tun: mindestens eines von libraryDatei, vorlagen, twins, embeddings, veroeffentlichung, uebersetzungen, medien, altResteAufraeumen angeben')
  }
  pruefeAltResteAllein(altReste, amIndex)
  if (!amIndex && !altReste && hatIndexAuswahl(auftrag)) {
    throw new Error('fileIds, ab und anzahl gelten nur zusammen mit embeddings, veroeffentlichung, uebersetzungen, medien oder altResteAufraeumen')
  }
  if (!auftrag.vorlagen && (auftrag.vorlagenNamen || auftrag.ueberschreiben !== undefined)) {
    throw new Error('vorlagenNamen und ueberschreiben gelten nur zusammen mit vorlagen')
  }
  const mitScope = auftrag.scope !== undefined && Object.keys(auftrag.scope).length > 0
  if (mitScope && auftrag.twins !== 'exportieren') {
    throw new Error('Ein Teilbaum (folderId/pfad) gilt nur fuer twins: "exportieren"')
  }
}
