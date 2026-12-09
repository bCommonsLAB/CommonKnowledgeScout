/**
 * @fileoverview Datenort je Library (Welle O4, H0 aus helfer-schnittstelle-pruefung §6).
 *
 * Eine Library liegt entweder in der EIGENEN Datenbank dieser Instanz (MongoDB
 * auf dem Server, PGlite auf dem Geraet) oder bei einer verbundenen
 * WEB-INSTANZ. Die eigene Datenbank haelt, was sie haelt; was eine Verbindung
 * liefert, traegt die Adresse der Web-Instanz. Kommt eine Kennung an beiden
 * Orten vor (dieselbe Library auf dem Geraet aus dem Ordner aufgebaut und an
 * der Web-Instanz), ist das ein Fehler, kein Vorrang einer Seite.
 *
 * Nur `src/lib/db/` wertet den Datenort aus (Wahlstelle `umsetzung.ts`,
 * Zielbild §11, Leitplanke 2). Das Verzeichnis verbundener Libraries lebt im
 * Prozess; die Verbindung (`src/lib/verbindung/`) fuellt es bei jedem Abruf
 * der Liste neu und leert es, wenn die Verbindung wegfaellt. Nach einem
 * Neustart fuellt `datenort-merken.ts` es aus der gespeicherten Verbindung
 * (Welle H2), bevor die Wahlstelle das erste Mal je Library waehlt.
 *
 * Bewusst OHNE `server-only`: Die Wahlstelle importiert die Datei, und ueber
 * die Repos liegt sie (wie `umsetzung.ts`) im Browser-Graphen von
 * `LibraryService`. Die Datei enthaelt keinen Treiber- und keinen Netz-Code.
 */

import type { LibraryFaehigkeiten } from '@ks/contracts'
import type { FernRolle } from '@/lib/geraete/fern-typen'

/** Wo die Datenbank einer Library liegt. */
export type Datenort = { art: 'eigene-datenbank' } | { art: 'web-instanz'; adresse: string }

/** Die Arten als Liste (fuer Pruefungen und Anzeige). */
export const DATENORT_ARTEN = ['eigene-datenbank', 'web-instanz'] as const

const EIGENE_DATENBANK: Datenort = Object.freeze({ art: 'eigene-datenbank' })

/**
 * Prueft einen gespeicherten oder uebertragenen Datenort. Fehlt er oder ist
 * die Art unbekannt, wirft die Funktion (kein Ausweichen auf die eigene
 * Datenbank, no-silent-fallbacks).
 */
export function parseDatenort(roh: unknown): Datenort {
  if (roh === null || typeof roh !== 'object') throw new Error('Datenort der Library fehlt.')
  const { art, adresse } = roh as { art?: unknown; adresse?: unknown }
  switch (art) {
    case 'eigene-datenbank':
      return EIGENE_DATENBANK
    case 'web-instanz':
      if (typeof adresse !== 'string' || adresse.trim() === '') {
        throw new Error('Datenort „web-instanz“ ohne Adresse der Web-Instanz.')
      }
      return { art: 'web-instanz', adresse }
    default:
      throw new Error(`Unbekannter Datenort einer Library: ${JSON.stringify(art)}`)
  }
}

interface VerbundenerEintrag {
  adresse: string
  /** Auch in der eigenen Datenbank vorhanden: weder hier noch dort eindeutig. */
  doppelt: boolean
}

const verbunden = new Map<string, VerbundenerEintrag>()

/**
 * Traegt die Libraries einer Verbindung ein und ersetzt den vorigen Stand.
 * `eigeneKennungen`: Kennungen der eigenen Datenbank, um Doppelte zu erkennen.
 */
export function merkeVerbundeneLibraries(adresse: string, kennungen: string[], eigeneKennungen: Iterable<string>): void {
  const eigene = new Set(eigeneKennungen)
  verbunden.clear()
  for (const id of kennungen) verbunden.set(id, { adresse, doppelt: eigene.has(id) })
}

/** Leert das Verzeichnis (Verbindung getrennt, abgelehnt oder nicht erreichbar). */
export function vergissVerbundeneLibraries(): void {
  verbunden.clear()
}

/**
 * Datenort einer Library nach Kennung. Eine Kennung aus der Verbindung traegt
 * die Adresse; jede andere gehoert der eigenen Datenbank, denn eine Instanz
 * kennt Libraries nur aus diesen beiden Quellen. Ob es sie dort gibt,
 * beantwortet wie bisher das Repo („nicht gefunden“). Doppelte werfen.
 */
export function datenortDerLibrary(libraryId: string): Datenort {
  const eintrag = verbunden.get(libraryId)
  if (!eintrag) return EIGENE_DATENBANK
  if (eintrag.doppelt) {
    throw new Error(
      `Die Library ${libraryId} liegt auf diesem Gerät und an der Web-Instanz ${eintrag.adresse}. ` +
        'Welche gilt, ist nicht festgelegt; sie wird darum nicht geöffnet.',
    )
  }
  return { art: 'web-instanz', adresse: eintrag.adresse }
}

/**
 * Ob in einer Library mehrere Personen arbeiten koennen (Mitglieder,
 * Einladungen): in der eigenen Datenbank so wie die Instanz selbst (Server ja,
 * Geraet nein), an einer Web-Instanz immer — dort gibt es Mitglieder.
 */
export function libraryHatMehrereNutzer(ort: Datenort, eigeneInstanzMehrereNutzer: boolean): boolean {
  switch (ort.art) {
    case 'eigene-datenbank':
      return eigeneInstanzMehrereNutzer
    case 'web-instanz':
      return true
    default: {
      const unbekannt: never = ort
      throw new Error(`Unbekannter Datenort: ${JSON.stringify(unbekannt)}`)
    }
  }
}

/** In der eigenen Datenbank geht alles, was die Instanz kann. */
const ALLES: Readonly<LibraryFaehigkeiten> = Object.freeze({
  lesen: true, aendern: true, sterneSetzen: true, fragenStellen: true,
  auftraege: true, auftraegeSehen: true, auftraegeSteuern: true, dateien: true,
})

/**
 * Was mit einer Library an diesem Ort geht (Wellen H2, H3). An einer
 * Web-Instanz: lesen; Sterne setzen fuer Besitzerin und Co-Creators (die
 * Web-Instanz prueft es bei jedem Aufruf noch einmal). Fragen stellen bleibt
 * gesperrt: Der Chat braucht die Suche ueber die Web-Instanz und ein
 * Sprachmodell ueber den Secretary — ob der Helfer im Buero-Modus den
 * Secretary selbst ruft, ist eine offene Frage des Owners (Pruefung Frage 2).
 * Aendern und Dateien (H3b) noch nicht.
 *
 * Welle H4: Auftraege dieser Library liegen an der Web-Instanz und laufen
 * dort mit ihrem Secretary. Ansehen darf jede lesende Person (die eigenen),
 * abbrechen und neu einreihen Besitzerin und Co-Creators. Neue Auftraege
 * anlegen bleibt gesperrt: Dafuer braeuchte die App die Dateien (H3b), und
 * wer im Buero-Modus den Secretary ruft, ist offen (E10).
 *
 * Welle H3b: `dateienHier` — die Library hat den Speichertyp „Dateien bei den
 * Helfern“, auf diesem Rechner ist ihr Ordner gewaehlt und die
 * Kennungspruefung bestanden. Dann oeffnet die App Archiv und Dateien fuer
 * Besitzerin und Co-Creators (Schreiben in den Ordner legt Twins an, das ist
 * Mitgestalten).
 *
 * Welle H4b: Mit `dateienHier` transkribiert dieses Geraet Audio, Video
 * (H4b-1), PDF und Office (H4b-2) selbst (Pruefung beim Anlegen:
 * `geraet-auftrag-pruefen.ts`). `auftraege` bleibt `false`, weil es „alle
 * neuen Auftraege hier“ heisst; die Liste fuehrt Auftraege beider Orte
 * zusammen und steuert sie ueber `/steuern`. Trace und Loeschen gibt das
 * Panel je Auftrag frei, wenn er auf diesem Geraet liegt (`aufDiesemGeraet`,
 * H4b-2). Der Hinweis nennt, was geht.
 */
export function faehigkeitenAmDatenort(ort: Datenort, rolle?: FernRolle, dateienHier = false): Readonly<LibraryFaehigkeiten> {
  switch (ort.art) {
    case 'eigene-datenbank':
      return ALLES
    case 'web-instanz': {
      const mitgestalten = rolle === 'owner' || rolle === 'co-creator'
      if (dateienHier && mitgestalten) {
        return {
          lesen: true, aendern: false, sterneSetzen: true, fragenStellen: false,
          auftraege: false, auftraegeSehen: true, auftraegeSteuern: true, dateien: true,
          kennzeichen: 'verbunden',
          hinweis:
            `Diese Bibliothek liegt an der Web-Instanz ${ort.adresse}; ihre Dateien liegen im Ordner dieses Rechners. ` +
            'Hier kannst du lesen, Sterne setzen, im Archiv mit den Dateien arbeiten, Vorlagen pflegen und Audio, ' +
            'Video, PDF und Office transkribieren, transformieren und in den Index der Web-Instanz stellen (dieses ' +
            'Gerät führt das aus, der Secretary kommt über ein Ticket der Web-Instanz; Bilder öffentlicher Dateien ' +
            'gehen in ihre Medienablage, Original und Anhänge noch nicht). Einstellungen ändern, Fragen stellen und ' +
            'andere neue Aufträge (Bilder, Cover-Bild erzeugen) gehen von dieser App aus noch nicht.',
        }
      }
      return {
        lesen: true,
        aendern: false,
        sterneSetzen: mitgestalten,
        fragenStellen: false,
        auftraege: false,
        auftraegeSehen: true,
        auftraegeSteuern: mitgestalten,
        dateien: false,
        kennzeichen: 'verbunden',
        hinweis:
          `Diese Bibliothek liegt an der Web-Instanz ${ort.adresse}. Hier kannst du sie lesen: Galerie, ` +
          'Fragenverlauf, Vorlagen und deine Aufträge; als Besitzerin oder Co-Creator auch Sterne setzen und ' +
          'Aufträge abbrechen oder neu einreihen (die Web-Instanz führt sie aus). Ändern, Fragen stellen, neue ' +
          'Aufträge und Dateien gehen von dieser App aus noch nicht; bis dahin bitte in der Web-Instanz im Browser.',
      }
    }
    default: {
      const unbekannt: never = ort
      throw new Error(`Unbekannter Datenort: ${JSON.stringify(unbekannt)}`)
    }
  }
}
