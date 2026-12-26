/**
 * Eine Freigabe aus der Antwort der Nextcloud in einen Eintrag uebersetzen.
 * Unbekannte Arten werden gemeldet (`null`), nie still weggelassen.
 */

import type { ZugriffArt, ZugriffEintrag } from '../types'

/** `share_type` der Nextcloud. Raeume und fremde Gruppen sind fuer Menschen Gruppen. */
const ARTEN: ReadonlyMap<number, ZugriffArt> = new Map([
  [0, 'person'], [1, 'gruppe'], [3, 'link'], [4, 'extern'], [6, 'extern'], [7, 'team'], [9, 'gruppe'], [10, 'gruppe'],
])
const PER_MAIL = 4
/** Aendern, Anlegen, Loeschen. */
const SCHREIBRECHTE = 2 | 4 | 8

const text = (wert: unknown): string | null => (typeof wert === 'string' && wert.trim() ? wert.trim() : null)

/** `null`, wenn die Art der Freigabe nicht bekannt ist. Wirft, wenn Pflichtangaben fehlen. */
export function alsEintrag(roh: unknown, herkunft: ZugriffEintrag['herkunft']): ZugriffEintrag | null {
  if (roh === null || typeof roh !== 'object') throw new Error('Freigabe ist kein Objekt')
  const f = roh as Record<string, unknown>
  const typ = Number(f.share_type)
  const rechte = Number(f.permissions)
  const id = text(String(f.id ?? ''))
  if (f.share_type == null || !Number.isInteger(typ) || f.permissions == null || !Number.isInteger(rechte) || !id) throw new Error('Freigabe ohne Art, Rechte oder Kennung')
  const art = ARTEN.get(typ)
  if (!art) return null

  const mit = text(f.share_with)
  const anzeige = text(f.share_with_displayname)
  const recht = (rechte & SCHREIBRECHTE) !== 0 ? 'aendern' : 'lesen'
  // Die Kennung eines Links ist nur die Nummer der Freigabe: `token` und `url` oeffnen den Ordner.
  if (art === 'link') return { art, kennung: `share:${id}`, name: null, email: null, recht, herkunft }
  if (typ === PER_MAIL) return { art, kennung: `share:${id}`, name: anzeige !== mit ? anzeige : null, email: mit, recht, herkunft }
  if (!mit) throw new Error('Freigabe ohne Empfaenger')
  return { art, kennung: `${typ}:${mit}`, name: anzeige, email: typ === 0 ? kontoMail(f.share_with_displayname_unique, mit) : null, recht, herkunft }
}

/**
 * Bei Personen nennt die Nextcloud hier die E-Mail des Kontos, sonst dessen
 * Anmeldenamen. Ein Anmeldename mit „@“ ist keine Adresse, auf die man bauen kann.
 */
function kontoMail(wert: unknown, anmeldename: string): string | null {
  const kandidat = text(wert)
  return kandidat && kandidat.includes('@') && kandidat !== anmeldename ? kandidat : null
}
