/**
 * Gast-Library (ADR 0017): Die Library gehoert der Person, die sie anlegt; die
 * Dateien liegen im Speicher einer anderen. Was hier steht, darf der Browser
 * sehen: Namen und undurchsichtige Kennungen, nie Zugangsdaten.
 */

import type { ClientLibrary } from './library'

/** Jemand, in dessen Speicher ich Gast sein kann. */
export interface GastgeberAngebot {
  /** Undurchsichtig; aus ihr laesst sich keine Adresse ableiten. */
  kennung: string
  name: string | null
  /** Gemeinsamer Raum, damit die Person auch ohne Namen erkennbar ist. */
  raum: string
}

export interface GastLibraryEingabe {
  gastgeber: string
  name: string
  inhaltstyp: string
}

export interface GastLibraryAngelegt {
  library: ClientLibrary
}

/** Einstellung des Gastgebers. */
export interface GastgeberEinstellung {
  an: boolean
  verbindungId: string | null
  ordner: string
}

/** Zeile in „Gäste in meinem Speicher“. */
export interface GastZeile {
  libraryId: string
  library: string
  /** Name der Person, sonst ihre Adresse: Der Gastgeber hat sie selbst eingeladen. */
  gast: string
  ordner: string
  angelegtAm: string
  beendetAm: string | null
  oeffentlich: boolean
}

/** Wer Gast sein darf, mit dem eigenen Ordner dieser Person. */
export interface GastPerson {
  /** Adresse; der Gastgeber hat die Person selbst in seiner Library. */
  person: string
  name: string
  /** Ordnername im Gaeste-Ordner; ohne `vergeben` der Vorschlag. */
  ordner: string
  vergeben: boolean
}

export interface GastgeberAnsicht {
  einstellung: GastgeberEinstellung
  /** Leer, solange Gaeste nicht erlaubt sind. */
  personen: GastPerson[]
  gaeste: GastZeile[]
}

export type GastAktion = 'beenden' | 'erlauben'

/** Hinweis fuer die Person, der eine Gast-Library gehoert; `null` = keine Gast-Library. */
export interface GastHinweis {
  gastgeber: string | null
  beendetAm: string | null
}
