/**
 * Einladungen in eine Library (Owner 26.12.2026): Wer mitgestaltet, laedt selbst
 * ein; der Kreis wird informiert und kann Einwaende aeussern.
 * Was an Browser geht, traegt nur Namen; `null` heisst „Person ohne Namen“.
 */

import type { LibraryRole } from './library-members'

/** `reader` = Gast: liest, fragt und kommentiert (`library_access_requests`). */
export type EinladeRolle = 'reader' | 'co-creator' | 'contributor' | 'moderator'

/** Festgehalten an Einladung bzw. Mitgliedschaft; E-Mails nur auf dem Server. */
export interface InformiertePerson {
  email: string
  /** `false`: Der Mailversand ist gescheitert. */
  versendet: boolean
}

export interface Einwand {
  von: string
  grund: string
  zeit: Date
}

/** Gemeinsamer Teil von `LibraryMember` und `LibraryAccessRequest`. */
export interface EinladungsAngaben {
  /** Nachricht der einladenden Person („Warum lade ich ein?“). */
  nachricht?: string
  /** Name, den die einladende Person angegeben hat; gilt nur bis zur Annahme. */
  eingeladenAls?: string
  informiert?: InformiertePerson[]
  einwaende?: Einwand[]
  /** Letzter Versand der Einladungs-Mail, damit Wiederholen keine Mailflut ausloest. */
  zuletztGesendet?: Date
}

export type KreisRolle = Extract<LibraryRole, 'owner' | 'co-creator' | 'moderator'>

/** Antwort von `GET /api/libraries/[id]/invites`: was der Dialog VOR dem Absenden zeigt. */
export interface EinladungsVorschau {
  /** Rollen, die diese Person vergeben darf. */
  rollen: EinladeRolle[]
  informierte: Array<{ name: string | null; rolle: KreisRolle; begleitet: boolean }>
  /** Kennzeichen des gezeigten Kreises; aendert er sich, lehnt das Absenden ab. */
  stand: string
}

export interface EinwandAnzeige {
  von: string | null
  grund: string
  zeit: string
}

/** Antwort von `GET …/invites/[einladungId]/einwand`. */
export interface EinwandAnsicht {
  libraryName: string
  eingeladenVon: string | null
  eingeladen: string | null
  rolle: EinladeRolle
  nachricht: string | null
  /** Die Person hat ihren Einwand schon geaeussert. */
  schonGeaeussert: boolean
}

export const MAX_NACHRICHT = 1000
export const MAX_EINWAND = 1000
