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

/** Eine Person, die der Gastgeber als Gast ausgewaehlt hat, mit Speicher und Ordner. */
export interface GastPlatzZeile {
  id: string
  /** Adresse; der Gastgeber hat die Person selbst in seiner Library. */
  person: string
  name: string
  verbindungId: string
  /** Bezeichnung der Verbindung; `null`, wenn es sie nicht mehr gibt. */
  speicher: string | null
  ordner: string
  /** Sonst kann sie gerade keine neue Library anlegen. */
  arbeitetMit: boolean
}

export interface GastPlatzEingabe {
  person: string
  verbindungId: string
  ordner: string
}

export interface GastOrdnerEintrag {
  name: string
}

export interface GastgeberAnsicht {
  plaetze: GastPlatzZeile[]
  /** Wer in den Libraries des Gastgebers mitarbeitet und noch kein Gast ist. */
  waehlbar: Array<Pick<GastPlatzZeile, 'person' | 'name'>>
  gaeste: GastZeile[]
}

export type GastAktion = 'beenden' | 'erlauben'

/** Hinweis fuer die Person, der eine Gast-Library gehoert; `null` = keine Gast-Library. */
export interface GastHinweis {
  gastgeber: string | null
  beendetAm: string | null
}
