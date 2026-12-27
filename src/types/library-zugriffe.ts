/**
 * „Wer hat Zugriff?“: Antwort von `GET|POST /api/libraries/[id]/zugriffe`.
 *
 * `voll` bekommen Owner und Co-Creators, `einfach` alle anderen, die dabei sind.
 * In `einfach` stehen ueber nicht Eingeladene nur Anzahlen: Der Server laesst
 * Namen und Kennungen weg, nicht erst die Anzeige.
 */

import type { ZugriffFehlerGrund, ZugriffRecht, ZugriffSpeicher } from '@/lib/storage/types'
import type { DabeiRolle } from './library-dabei'

export type RaumMarke = DabeiRolle | 'offen' | 'nicht_eingeladen' | 'ungeklaert'
export type OrdnerMarke = 'gehoert' | ZugriffRecht | 'nur_raum' | 'kein_zugriff' | 'unbekannt'
/** `unbekannt`: noch nie gelesen, der Speicher hat sich noch nicht vorgestellt. */
export type SpeicherWort = ZugriffSpeicher | 'unbekannt'
export type OrdnerBesitz = 'owner' | 'andere' | 'unbekannt'

/** Konto im Speicher, das man von Hand einer Person des Raums zuordnen kann. Verweise sind undurchsichtig. */
export interface ZuKlaeren {
  konto: string
  name: string | null
  /** Bisherige Antwort; `null` heisst „Niemand von hier“, ohne Feld hat noch niemand geantwortet. */
  gewaehlt?: string | null
}

export interface ZugriffZeile {
  art: 'person' | 'gruppe'
  name: string | null
  ich: boolean
  raum: RaumMarke
  ordner: OrdnerMarke
  eingeladenVon: { name: string | null } | null
  /** Adresse nicht Eingeladener: nur fuer den Owner. */
  adresse?: string
  klaeren: ZuKlaeren[]
}

/** Nicht eingeladene Person im gelben Hinweis; `email` nur fuer den Owner. */
export interface FremdePerson { name: string | null; email?: string }

export type ZugriffHinweis =
  | { art: 'fremde'; personen: FremdePerson[]; kann: ZugriffRecht | 'beides'; /** So viele weitere sind noch nicht geklaert. */ ungeklaert: number }
  | { art: 'ungeklaert'; personen: Array<{ name: string | null }> }
  | { art: 'andere'; personen: number; gruppen: number; unklar: boolean }
  | { art: 'passt' }
  | { art: 'fehler'; grund: ZugriffFehlerGrund }
  | { art: 'unvollstaendig'; weil: 'fremder_ordner' | 'besitz_unbekannt' | 'gruppe_oder_link' | 'unbekannte_art' }
  | { art: 'nie_geprueft' }
  | { art: 'nicht_moeglich'; grund: 'rechner' | 'keine_auskunft' }

export type NichtSichtbar =
  | { art: 'gruppe'; /** Fehlt in der einfachen Sicht. */ name?: string | null }
  | { art: 'link'; aendern: boolean }
  | { art: 'unbekannte_art' }
  | { art: 'teile' }
  | { art: 'technik' }

interface Gemeinsam {
  raum: string
  owner: { name: string | null; ich: boolean }
  /** Mit wessen Speicherzugang gearbeitet wird; `gast`: nicht der des Owners (Gast-Library). */
  zugangVon: { name: string | null; gast: boolean }
  speicher: SpeicherWort
  hinweis: ZugriffHinweis
  nichtSichtbar: NichtSichtbar[]
  /** Zeitpunkt des gezeigten Stands (ISO); `null`, wenn es keinen gibt. */
  geprueftAm: string | null
}

export interface ZugriffeVoll extends Gemeinsam {
  sicht: 'voll'
  ordner: { name: string | null; besitz: OrdnerBesitz; besitzerName: string | null }
  speichern: { person: { name: string | null; ich: boolean }; konto: string | null }
  zeilen: ZugriffZeile[]
  /** Personen des Raums fuer „Wer ist das?“; leer, wenn es nichts zu klaeren gibt. */
  auswahl: Array<{ mitglied: string; name: string | null; ich: boolean; raum: DabeiRolle | 'offen' }>
  freigabeAdresse: string | null
  /** Ob es etwas zu pruefen gibt (Knopf „Jetzt neu prüfen“). */
  pruefbar: boolean
  /** Stand fehlt oder ist aelter als ein Tag: Die Seite prueft beim Oeffnen. */
  pruefungFaellig: boolean
}

export interface ZugriffeEinfach extends Gemeinsam {
  sicht: 'einfach'
  ordner: { besitz: OrdnerBesitz }
  personen: Array<{ name: string | null; ich: boolean; rolle: DabeiRolle }>
}

export type ZugriffeAnsicht = ZugriffeVoll | ZugriffeEinfach
