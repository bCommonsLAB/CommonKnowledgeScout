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
  /**
   * Zusatz „Feldpflege“, nur bei Rolle `contributor` (ADR 0011, Nachtrag 30.12.2026).
   * Gilt erst mit der Annahme; eine neue Einladung oder Rolle vergibt ihn neu.
   */
  feldpflege?: boolean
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
  /** Die Library hat pflegbare Felder, und diese Person darf Mitwirkende einladen. */
  feldpflegeMoeglich: boolean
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

export type PersonErgebnis = 'eingeladen' | 'schonDabei' | 'schonEingeladen' | 'ungueltig' | 'nichtMoeglich' | 'fehler'

/** Ergebnis je Person; die Adresse hat die einladende Person selbst eingegeben. */
export interface EinladungJePerson {
  email: string
  ergebnis: PersonErgebnis
  /** Klartext, warum nicht eingeladen wurde. */
  grund?: string
  /** Nur bei `eingeladen`: `false`, wenn die Mail an die eingeladene Person nicht hinausging. */
  mailVersendet?: boolean
}

/** Antwort von `POST /api/libraries/[id]/invites`. */
export interface EinladenAntwort {
  personen: EinladungJePerson[]
  /** So viele Personen werden gesammelt informiert; 0, wenn niemand eingeladen wurde oder niemand da ist. */
  werdenInformiert: number
}

/** Hoechstens so viele Personen je Absenden. */
export const MAX_PERSONEN = 25
export const MAX_NACHRICHT = 1000
export const MAX_EINWAND = 1000
