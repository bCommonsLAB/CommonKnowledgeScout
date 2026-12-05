/**
 * @fileoverview Stand und Schreiben des Library-Verzeichnisses in einem Zug (ADR 0015, Stufe 1).
 *
 * @description
 * Eine Bedienstelle fuer das, was seit Stufe 1 im Library-Ordner liegen
 * muss: die Library-Datei `.knowledgescout/library.json`, die Vorlagen unter
 * `templates/`, die Twin-Dateien neben den Quellen und — zweite Welle — je
 * Dokument im Index die Embedding-Datei im Twin-Ordner und der
 * Veroeffentlichungsstand im Frontmatter des Twins (`verzeichnis-index.ts`),
 * seit den Resten der Stufe 2 auch die Uebersetzungen (`uebersetzungen.json`)
 * und Kopien der Medien (`.knowledgescout/medien/`).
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
import { getServerProvider } from '@/lib/storage/server-provider'
import { exportiereVorlagen, pruefeVorlagen, zieheVorlagenNach, type VorlagenLaufZeile, type VorlagenZeile } from '@/lib/templates/template-bestand'
import { pruefeLibraryDatei, schreibeLibraryDatei, type LibraryDateiAktion, type LibraryDateiStand } from './library-datei'
import {
  exportiereTwinBestand, pruefeTwinBestand, schliesseTwinBestandAb,
  type TwinBestandAbschluss, type TwinBestandExport, type TwinBestandStand,
} from './twin-bestand-export'
import { gleicheAltResteAb, type AltResteLauf } from './alt-reste'
import { pruefeAltResteAllein, pruefeAuftrag, type VerzeichnisAuftrag, type VorlagenRichtung } from './verzeichnis-auftrag'
import { INDEX_SEITE_VORGABE, fahreIndexSchritte, hatIndexAuswahl, indexSchritteSauber, pruefeIndexAuswahl, type IndexAuswahl, type IndexErgebnis } from './verzeichnis-index'

export { pruefeAuftrag, type TwinSchritt, type VerzeichnisAuftrag, type VorlagenRichtung } from './verzeichnis-auftrag'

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
  /** Nur mit `uebersetzungenPruefen`: `uebersetzungen.json` im Twin-Ordner gegen den Index. */
  uebersetzungen: IndexErgebnis['uebersetzungen'] | null
  /** Nur mit `medienPruefen`: Kopien der verwiesenen Medien unter `.knowledgescout/medien/`. */
  medien: IndexErgebnis['medien'] | null
  /** Nur mit `altRestePruefen`: Dateien neben der Quelle, die es im Twin-Ordner gleichnamig gibt. */
  altReste: AltResteLauf | null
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
  uebersetzungenPruefen?: boolean
  medienPruefen?: boolean
  /** Alt-Reste neben den Quellen suchen; seitenweise ueber alle Twins, nicht zusammen mit den Index-Schritten. */
  altRestePruefen?: boolean
}

/**
 * Liest nur. `twinsPruefen` faehrt den check-Lauf der Sync-Engine (teuer bei
 * grossen Libraries); `embeddingsPruefen` / `veroeffentlichungPruefen` gehen
 * seitenweise ueber die Dokumente im Index (`fileIds`, `ab`, `anzahl`).
 */
export async function pruefeVerzeichnis(args: VerzeichnisPruefung): Promise<VerzeichnisStand> {
  const schritte = {
    embeddings: args.embeddingsPruefen === true, veroeffentlichung: args.veroeffentlichungPruefen === true,
    uebersetzungen: args.uebersetzungenPruefen === true,
    medien: args.medienPruefen === true,
  }
  const amIndex = schritte.embeddings || schritte.veroeffentlichung || schritte.uebersetzungen || schritte.medien
  const auswahl: IndexAuswahl = { fileIds: args.fileIds, ab: args.ab, anzahl: args.anzahl }
  const altReste = args.altRestePruefen === true
  pruefeAltResteAllein(altReste, amIndex)
  if (hatIndexAuswahl(auswahl) && !amIndex && !altReste) {
    throw new Error('fileIds, ab und anzahl gelten nur zusammen mit embeddingsPruefen, veroeffentlichungPruefen, uebersetzungenPruefen, medienPruefen oder altRestePruefen')
  }
  const { library, provider } = await lade(args)
  const libraryDatei = await pruefeLibraryDatei(provider, library)
  const vorlagen = await pruefeVorlagen({ provider, libraryId: args.libraryId, userEmail: args.userEmail })
  const abweichend = vorlagen.zeilen.filter((z) => z.stand !== 'gleich').length
  const pruefung = args.twinsPruefen ? await pruefeTwinBestand(args) : null
  const exportOffen = twinBestandExportOffen(library)
  const twinsSauber = !exportOffen && (pruefung === null || (pruefung.offeneOperationen === 0 && pruefung.fehler === 0))
  const index = await fahreIndexSchritte({ library, userEmail: args.userEmail, provider, schritte, auswahl, schreiben: false })
  const reste = altReste ? await fahreAltReste(args.libraryId, provider, auswahl, false) : null
  return {
    libraryDatei,
    vorlagen: { zeilen: vorlagen.zeilen, abweichend, flowEntitaetenOhneDatei: vorlagen.flowEntitaetenOhneDatei },
    twins: { exportOffen, pruefung },
    embeddings: index.embeddings ?? null,
    veroeffentlichung: index.veroeffentlichung ?? null,
    uebersetzungen: index.uebersetzungen ?? null,
    medien: index.medien ?? null,
    altReste: reste,
    vollstaendig: libraryDatei.stand === 'aktuell' && abweichend === 0 && twinsSauber && indexSchritteSauber(index)
      && (reste === null || (reste.zeilen.length === 0 && reste.weiterAb === null)),
  }
}

export interface VerzeichnisErgebnis {
  libraryDatei?: { aktion: LibraryDateiAktion; pfad: string; ersetztUnlesbar?: string }
  vorlagen?: { richtung: VorlagenRichtung; zeilen: VorlagenLaufZeile[]; fehler: number; uebersprungen: number }
  twins?: { schritt: 'exportieren'; lauf: TwinBestandExport } | { schritt: 'abschliessen'; abschluss: TwinBestandAbschluss }
  embeddings?: IndexErgebnis['embeddings']
  veroeffentlichung?: IndexErgebnis['veroeffentlichung']
  uebersetzungen?: IndexErgebnis['uebersetzungen']
  medien?: IndexErgebnis['medien']
  altReste?: AltResteLauf
}

async function fahreAltReste(libraryId: string, provider: Awaited<ReturnType<typeof lade>>['provider'], auswahl: IndexAuswahl, aufraeumen: boolean) {
  pruefeIndexAuswahl(auswahl)
  return gleicheAltResteAb({ libraryId, provider, aufraeumen, sourceIds: auswahl.fileIds, ab: auswahl.ab, anzahl: auswahl.anzahl ?? INDEX_SEITE_VORGABE })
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
  if (auftrag.embeddings || auftrag.veroeffentlichung || auftrag.uebersetzungen || auftrag.medien) {
    // Frisch laden: Embedding-Dateien setzen den abgeschlossenen Twin-Export voraus.
    const { library, provider } = await lade(ziel)
    Object.assign(ergebnis, await fahreIndexSchritte({
      library, userEmail: auftrag.userEmail, provider, schreiben: true,
      schritte: {
        embeddings: auftrag.embeddings === true, veroeffentlichung: auftrag.veroeffentlichung === true,
        uebersetzungen: auftrag.uebersetzungen === true, medien: auftrag.medien === true,
      },
      auswahl: { fileIds: auftrag.fileIds, ab: auftrag.ab, anzahl: auftrag.anzahl },
    }))
  }
  if (auftrag.altResteAufraeumen === true) {
    const { provider } = await lade(ziel)
    ergebnis.altReste = await fahreAltReste(auftrag.libraryId, provider, { fileIds: auftrag.fileIds, ab: auftrag.ab, anzahl: auftrag.anzahl }, true)
  }
  if (auftrag.libraryDatei) {
    // Frisch laden: der Twin-Abschluss kann die Library gerade geaendert haben.
    const { library, provider } = await lade(ziel)
    ergebnis.libraryDatei = await schreibeLibraryDatei(provider, library)
  }
  return ergebnis
}
