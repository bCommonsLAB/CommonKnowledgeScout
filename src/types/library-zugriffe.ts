/**
 * „Wer hat Zugriff?“: Antwort von `GET|POST /api/libraries/[id]/zugriffe`.
 *
 * `voll` bekommen Owner und Co-Creators, `einfach` alle anderen, die dabei sind.
 * In `einfach` stehen ueber nicht Eingeladene nur Anzahlen: Der Server laesst
 * Namen und Kennungen weg, nicht erst die Anzeige.
 */

import type { ZugriffFehlerGrund, ZugriffRecht, ZugriffSpeicher } from '@/lib/storage/types'
import type { DabeiRolle } from './library-dabei'

export type RaumMarke = DabeiRolle | 'offen' | 'nicht_eingeladen' | 'nicht_zugeordnet'
export type OrdnerMarke = 'gehoert' | ZugriffRecht | 'nur_raum' | 'kein_zugriff' | 'unbekannt'
/** `unbekannt`: noch nie gelesen, der Speicher hat sich noch nicht vorgestellt. */
export type SpeicherWort = ZugriffSpeicher | 'unbekannt'
export type OrdnerBesitz = 'owner' | 'andere' | 'unbekannt'

export interface ZugriffZeile {
  art: 'person' | 'gruppe'
  name: string | null
  ich: boolean
  raum: RaumMarke
  ordner: OrdnerMarke
  eingeladenVon: { name: string | null } | null
  /** Adresse nicht Eingeladener: nur fuer den Owner. */
  adresse?: string
}

/** Nicht eingeladene Person im gelben Hinweis; `email` nur fuer den Owner. */
export interface FremdePerson { name: string | null; email?: string }

export type ZugriffHinweis =
  | { art: 'fremde'; personen: FremdePerson[]; kann: ZugriffRecht | 'beides'; /** Mindestens eine Person hat im Speicher keine Adresse. */ unklar: boolean }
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
  | { art: 'technik' }

interface Gemeinsam {
  raum: string
  owner: { name: string | null; ich: boolean }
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
