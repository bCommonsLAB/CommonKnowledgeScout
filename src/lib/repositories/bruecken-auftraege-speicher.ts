/**
 * @fileoverview Schnittstelle der Domaene `bruecken_auftraege` (Welle H6, B1).
 *
 * Warteschlange der Web-Instanz fuer Werkzeug-Aufrufe der MCP-Bruecke, die
 * ein verbundenes Geraet ausfuehrt (Plan `bruecke-ueber-das-geraet`). Dazu der
 * Herzschlag je Geraet: wann es zuletzt abgeholt hat und welche
 * Buero-Libraries es mit gepruefem Ordner bedient.
 *
 * Nur einfache Daten, keine Treiber-Formen (Leitplanke aus
 * `zielbild-betriebsarten`). Argumente und Ergebnis liegen als JSON-Text vor:
 * Werkzeug-Argumente koennen Schluessel tragen, die eine Datenbank als
 * Operator liest, und der Text laesst sich vor dem Speichern messen.
 * Umsetzung: `bruecken-auftraege-mongo.ts`; Fassade `bruecken-auftraege-repo.ts`.
 */

import 'server-only'

/** Zustaende eines Auftrags; `abgeholt` heisst: genau ein Geraet arbeitet daran. */
export const AUFTRAG_ZUSTAENDE = ['wartend', 'abgeholt', 'fertig', 'abgelaufen'] as const
export type AuftragZustand = (typeof AUFTRAG_ZUSTAENDE)[number]

export interface BrueckenAuftrag {
  auftragId: string
  /** Kennung des Geraets, an das der Auftrag geht (aus `geraete_schluessel`). */
  geraetKennung: string
  /** Person des MCP-Kontoschluessels; nur Geraete dieser Person bekommen den Auftrag. */
  userEmail: string
  libraryId: string
  werkzeug: string
  /** Argumente des Werkzeugs als JSON-Text, ohne `geraet`. */
  argumenteText: string
  zustand: AuftragZustand
  /** Ergebnis des Werkzeugs (MCP `CallToolResult`) als JSON-Text, sobald `fertig`. */
  ergebnisText: string | null
  angelegtAm: Date
  abgeholtAm: Date | null
  fertigAm: Date | null
  /** Danach holt kein Geraet den Auftrag mehr ab, und keine Antwort zaehlt. */
  ablaufAm: Date
  /** Danach darf die Datenbank den Eintrag entfernen (TTL). */
  loeschenAm: Date
}

/** Herzschlag eines Geraets, gemeldet bei jedem Abholen. */
export interface GeraeteHerzschlag {
  geraetKennung: string
  userEmail: string
  letzterKontakt: Date
  /** Buero-Libraries, fuer die das Geraet einen gewaehlten und gepruefen Ordner hat. */
  libraries: string[]
}

/** Ergebnis von `antworten`: was mit dem Auftrag war, falls die Antwort nicht zaehlt. */
export type AntwortStand = 'angenommen' | 'unbekannt' | 'fremd' | 'abgelaufen' | 'nicht-abgeholt'

export interface BrueckenAuftraegeSpeicher {
  einstellen(auftrag: BrueckenAuftrag): Promise<void>
  /** Auftrag nach Kennung; `null` = unbekannt (oder schon entfernt). */
  lesen(auftragId: string): Promise<BrueckenAuftrag | null>
  /**
   * Markiert ATOMAR den aeltesten wartenden, nicht abgelaufenen Auftrag dieses
   * Geraets als `abgeholt` und liefert ihn; zwei Abholer bekommen nie denselben.
   */
  abholen(geraetKennung: string, jetzt: Date): Promise<BrueckenAuftrag | null>
  /** Ergebnis eintragen, nur fuer einen abgeholten Auftrag genau dieses Geraets. */
  antworten(auftragId: string, geraetKennung: string, ergebnisText: string, jetzt: Date): Promise<AntwortStand>
  /** Gibt einen Auftrag auf (Zeitlimit der Weiche); `fertig` bleibt `fertig`. */
  aufgeben(auftragId: string, jetzt: Date): Promise<void>
  herzschlag(stand: GeraeteHerzschlag): Promise<void>
  /** Herzschlaege aller Geraete einer Person. */
  herzschlaege(userEmail: string): Promise<GeraeteHerzschlag[]>
}
