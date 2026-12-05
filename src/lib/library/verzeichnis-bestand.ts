/**
 * @fileoverview Stand und Schreiben des Library-Verzeichnisses in einem Zug (ADR 0015, Stufe 1).
 *
 * @description
 * Eine Bedienstelle fuer das, was seit Stufe 1 im Library-Ordner liegen
 * muss: die Library-Datei `.knowledgescout/library.json`, die Vorlagen unter
 * `templates/`, die Twin-Dateien neben den Quellen und — zweite Welle — je
 * Dokument im Index die Embedding-Datei im Twin-Ordner und der
 * Veroeffentlichungsstand im Frontmatter des Twins (`verzeichnis-index.ts`).
 * Die MCP-Werkzeuge `verzeichnis_pruefen` / `verzeichnis_schreiben` und das
 * Skript `scripts/verzeichnis-bestand.ts` rufen dieselben zwei Funktionen.
 *
 * Kein Schritt loescht, kein Schritt raet: Was nicht eindeutig ist, steht als
 * Zeile mit Grund im Ergebnis.
 *
 * @module library/verzeichnis-bestand
 */

import { LibraryService } from '@/lib/services/library-service'
import { twinBestandExportOffen } from '@/lib/shadow-twin/shadow-twin-config'
import type { LibrarySyncScope } from '@/lib/shadow-twin/sync-engine/run-library-sync'
import { getServerProvider } from '@/lib/storage/server-provider'
import { exportiereVorlagen, pruefeVorlagen, zieheVorlagenNach, type VorlagenLaufZeile, type VorlagenZeile } from '@/lib/templates/template-bestand'
import { pruefeLibraryDatei, schreibeLibraryDatei, type LibraryDateiAktion, type LibraryDateiStand } from './library-datei'
import {
  exportiereTwinBestand, pruefeTwinBestand, schliesseTwinBestandAb,
  type TwinBestandAbschluss, type TwinBestandExport, type TwinBestandStand,
} from './twin-bestand-export'
import { fahreIndexSchritte, hatIndexAuswahl, indexSchritteSauber, type IndexAuswahl, type IndexErgebnis } from './verzeichnis-index'

interface Ziel {
  libraryId: string
  userEmail: string
}

async function lade(ziel: Ziel) {
  const library = await LibraryService.getInstance().getLibrary(ziel.userEmail, ziel.libraryId)
  if (!library) throw new Error(`Library nicht gefunden: ${ziel.libraryId}`)
  const provider = await getServerProvider(ziel.userEmail, ziel.libraryId)
  if (!provider) throw new Error('Storage-Provider nicht verfuegbar')
  return { library, provider }
}

export interface VerzeichnisStand {
  libraryDatei: LibraryDateiStand
  vorlagen: {
    zeilen: VorlagenZeile[]
    /** Vorlagen, bei denen Datei und Datenbank nicht uebereinstimmen. */
    abweichend: number
    /** Wizard-Ablaeufe: liegen nur in der Datenbank, es gibt noch kein Dateiformat. */
    flowEntitaetenOhneDatei: number
  }
  twins: {
    /** Gespeicherter Alt-Schalter `persistToFilesystem: false` — Bestand noch nicht im Verzeichnis. */
    exportOffen: boolean
    /** Nur mit `twinsPruefen`: frischer check-Lauf ueber die ganze Library. */
    pruefung: TwinBestandStand | null
  }
  /** Nur mit `embeddingsPruefen`: Embedding-Dateien einer Seite von Dokumenten im Index. */
  embeddings: IndexErgebnis['embeddings'] | null
  /** Nur mit `veroeffentlichungPruefen`: Veroeffentlichungsstand im Frontmatter der Twins. */
  veroeffentlichung: IndexErgebnis['veroeffentlichung'] | null
  /**
   * true = Library-Datei aktuell, Vorlagen gleich, kein Twin-Export offen und —
   * soweit geprueft — Embedding-Dateien und Frontmatter ohne Abstand und ohne weitere Seite.
   */
  vollstaendig: boolean
}

export interface VerzeichnisPruefung extends Ziel, IndexAuswahl {
  twinsPruefen?: boolean
  embeddingsPruefen?: boolean
  veroeffentlichungPruefen?: boolean
}

/**
 * Liest nur. `twinsPruefen` faehrt den check-Lauf der Sync-Engine (teuer bei
 * grossen Libraries); `embeddingsPruefen` / `veroeffentlichungPruefen` gehen
 * seitenweise ueber die Dokumente im Index (`fileIds`, `ab`, `anzahl`).
 */
export async function pruefeVerzeichnis(args: VerzeichnisPruefung): Promise<VerzeichnisStand> {
  const schritte = { embeddings: args.embeddingsPruefen === true, veroeffentlichung: args.veroeffentlichungPruefen === true }
  const auswahl: IndexAuswahl = { fileIds: args.fileIds, ab: args.ab, anzahl: args.anzahl }
  if (hatIndexAuswahl(auswahl) && !schritte.embeddings && !schritte.veroeffentlichung) {
    throw new Error('fileIds, ab und anzahl gelten nur zusammen mit embeddingsPruefen oder veroeffentlichungPruefen')
  }
  const { library, provider } = await lade(args)
  const libraryDatei = await pruefeLibraryDatei(provider, library)
  const vorlagen = await pruefeVorlagen({ provider, libraryId: args.libraryId, userEmail: args.userEmail })
  const abweichend = vorlagen.zeilen.filter((z) => z.stand !== 'gleich').length
  const pruefung = args.twinsPruefen ? await pruefeTwinBestand(args) : null
  const exportOffen = twinBestandExportOffen(library)
  const twinsSauber = !exportOffen && (pruefung === null || (pruefung.offeneOperationen === 0 && pruefung.fehler === 0))
  const index = await fahreIndexSchritte({ library, userEmail: args.userEmail, provider, schritte, auswahl, schreiben: false })
  return {
    libraryDatei,
    vorlagen: { zeilen: vorlagen.zeilen, abweichend, flowEntitaetenOhneDatei: vorlagen.flowEntitaetenOhneDatei },
    twins: { exportOffen, pruefung },
    embeddings: index.embeddings ?? null,
    veroeffentlichung: index.veroeffentlichung ?? null,
    vollstaendig: libraryDatei.stand === 'aktuell' && abweichend === 0 && twinsSauber && indexSchritteSauber(index),
  }
}

export type VorlagenRichtung = 'exportieren' | 'nachziehen'
export type TwinSchritt = 'exportieren' | 'abschliessen'

export interface VerzeichnisAuftrag extends Ziel, IndexAuswahl {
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
}

export interface VerzeichnisErgebnis {
  libraryDatei?: { aktion: LibraryDateiAktion; pfad: string; ersetztUnlesbar?: string }
  vorlagen?: { richtung: VorlagenRichtung; zeilen: VorlagenLaufZeile[]; fehler: number; uebersprungen: number }
  twins?: { schritt: 'exportieren'; lauf: TwinBestandExport } | { schritt: 'abschliessen'; abschluss: TwinBestandAbschluss }
  embeddings?: IndexErgebnis['embeddings']
  veroeffentlichung?: IndexErgebnis['veroeffentlichung']
}

/** Wirft bei einem Auftrag, der nichts oder Widerspruechliches verlangt. */
export function pruefeAuftrag(auftrag: VerzeichnisAuftrag): void {
  const amIndex = auftrag.embeddings === true || auftrag.veroeffentlichung === true
  if (!auftrag.libraryDatei && !auftrag.vorlagen && !auftrag.twins && !amIndex) {
    throw new Error('Nichts zu tun: mindestens eines von libraryDatei, vorlagen, twins, embeddings, veroeffentlichung angeben')
  }
  if (!amIndex && hatIndexAuswahl(auftrag)) {
    throw new Error('fileIds, ab und anzahl gelten nur zusammen mit embeddings oder veroeffentlichung')
  }
  if (!auftrag.vorlagen && (auftrag.vorlagenNamen || auftrag.ueberschreiben !== undefined)) {
    throw new Error('vorlagenNamen und ueberschreiben gelten nur zusammen mit vorlagen')
  }
  const mitScope = auftrag.scope !== undefined && Object.keys(auftrag.scope).length > 0
  if (mitScope && auftrag.twins !== 'exportieren') {
    throw new Error('Ein Teilbaum (folderId/pfad) gilt nur fuer twins: "exportieren"')
  }
}

/**
 * Schreibt, was der Auftrag nennt, in fester Reihenfolge: Vorlagen, Twins,
 * Embedding-Dateien, Veroeffentlichungsstand, zuletzt die Library-Datei (sie
 * traegt dann den Stand nach dem Abschluss).
 */
export async function schreibeVerzeichnis(auftrag: VerzeichnisAuftrag): Promise<VerzeichnisErgebnis> {
  pruefeAuftrag(auftrag)
  const ziel: Ziel = { libraryId: auftrag.libraryId, userEmail: auftrag.userEmail }
  const ergebnis: VerzeichnisErgebnis = {}
  if (auftrag.vorlagen) {
    const { provider } = await lade(ziel)
    const args = { provider, ...ziel, namen: auftrag.vorlagenNamen, ueberschreiben: auftrag.ueberschreiben }
    const zeilen = auftrag.vorlagen === 'exportieren' ? await exportiereVorlagen(args) : await zieheVorlagenNach(args)
    ergebnis.vorlagen = {
      richtung: auftrag.vorlagen, zeilen,
      fehler: zeilen.filter((z) => z.aktion === 'fehler').length,
      uebersprungen: zeilen.filter((z) => z.aktion === 'uebersprungen').length,
    }
  }
  if (auftrag.twins === 'exportieren') {
    ergebnis.twins = { schritt: 'exportieren', lauf: await exportiereTwinBestand({ ...ziel, scope: auftrag.scope }) }
  } else if (auftrag.twins === 'abschliessen') {
    ergebnis.twins = { schritt: 'abschliessen', abschluss: await schliesseTwinBestandAb(ziel) }
  }
  if (auftrag.embeddings || auftrag.veroeffentlichung) {
    // Frisch laden: Embedding-Dateien setzen den abgeschlossenen Twin-Export voraus.
    const { library, provider } = await lade(ziel)
    Object.assign(ergebnis, await fahreIndexSchritte({
      library, userEmail: auftrag.userEmail, provider, schreiben: true,
      schritte: { embeddings: auftrag.embeddings === true, veroeffentlichung: auftrag.veroeffentlichung === true },
      auswahl: { fileIds: auftrag.fileIds, ab: auftrag.ab, anzahl: auftrag.anzahl },
    }))
  }
  if (auftrag.libraryDatei) {
    // Frisch laden: der Twin-Abschluss kann die Library gerade geaendert haben.
    const { library, provider } = await lade(ziel)
    ergebnis.libraryDatei = await schreibeLibraryDatei(provider, library)
  }
  return ergebnis
}
