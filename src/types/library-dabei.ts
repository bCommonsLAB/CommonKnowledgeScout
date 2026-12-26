/**
 * „Wer ist dabei?“ (Owner 26.12.2026): Antwort von
 * `GET /api/libraries/[id]/members/dabei`. Nur Namen; `null` heisst „Person ohne
 * Namen“, nie steht dort eine Adresse.
 */

import type { ZugriffSpeicher } from '@/lib/storage/types'
import type { EinladeRolle, EinwandAnzeige } from './library-einladung'

export type DabeiRolle = 'owner' | EinladeRolle

export interface DabeiPerson {
  name: string | null
  rolle: DabeiRolle
  begleitet: boolean
  /** `null`: nicht eingeladen (Owner, oder selbst um Zugang gebeten). */
  eingeladenVon: { name: string | null } | null
  ich: boolean
  /** Nur, wenn die anfragende Person sie entfernen darf. */
  einladungId?: string
  /** Kann den Ordner laut letztem Stand auch direkt oeffnen; nur, wenn man die Person entfernen darf. */
  oeffnetOrdner?: ZugriffSpeicher
  /** Nur fuer den Owner und wer eingeladen hat. */
  einwaende?: EinwandAnzeige[]
}

export interface OffeneEinladung extends Omit<DabeiPerson, 'ich' | 'rolle' | 'begleitet'> {
  rolle: EinladeRolle
  seit: string
  /** Gegen diese Einladung kann die anfragende Person (noch) einen Einwand aeussern. */
  einwandId?: string
  /** Nur an eigenen Einladungen: die Adresse, die man selbst eingegeben hat. */
  adresse?: string
}

export interface Dabei {
  personen: DabeiPerson[]
  /** `null`: Wer nicht einladen darf, erfaehrt nichts von offenen Einladungen. */
  offen: OffeneEinladung[] | null
  darfEinladen: boolean
}
