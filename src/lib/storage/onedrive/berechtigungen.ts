/**
 * Eine Berechtigung aus der Antwort von Microsoft Graph in Eintraege uebersetzen.
 * Eine Berechtigung kann mehrere Personen nennen. Was hier nicht bekannt ist,
 * wird als Luecke gemeldet, nie still weggelassen.
 */

import type { ZugriffEintrag, ZugriffRecht } from '../types'

interface Identitaet { id?: string; displayName?: string; email?: string }
interface Identitaeten { user?: Identitaet; group?: Identitaet; siteUser?: Identitaet; siteGroup?: Identitaet }

export interface GraphBerechtigung {
  id?: string
  roles?: string[]
  grantedToV2?: Identitaeten
  grantedTo?: Identitaeten
  grantedToIdentitiesV2?: Identitaeten[]
  grantedToIdentities?: Identitaeten[]
  link?: { scope?: string; type?: string }
  invitation?: { email?: string }
  inheritedFrom?: { id?: string }
}

export interface Uebersetzt { eintraege: ZugriffEintrag[]; besitzer: ZugriffEintrag[]; luecke: boolean }

const RECHTE: ReadonlyMap<string, ZugriffRecht> = new Map([
  ['read', 'lesen'], ['write', 'aendern'], ['owner', 'aendern'], ['sp.full control', 'aendern'], ['sp.owner', 'aendern'],
])
const LINK_RECHTE: ReadonlyMap<string, ZugriffRecht> = new Map([['view', 'lesen'], ['embed', 'lesen'], ['edit', 'aendern']])

const adresse = (wert: unknown): string | null => (typeof wert === 'string' && wert.includes('@') ? wert.trim() : null)

export function uebersetze(b: GraphBerechtigung): Uebersetzt {
  const herkunft = b.inheritedFrom ? 'uebergeordnet' : 'ordner'
  const rollen = (b.roles ?? []).map((r) => RECHTE.get(r.toLowerCase()))
  const linkRecht = b.link?.type ? LINK_RECHTE.get(b.link.type.toLowerCase()) : undefined
  const bekannt = [...rollen, linkRecht].filter((r): r is ZugriffRecht => r !== undefined)
  const recht: ZugriffRecht = bekannt.includes('aendern') ? 'aendern' : 'lesen'
  const ergebnis: Uebersetzt = { eintraege: [], besitzer: [], luecke: bekannt.length === 0 }

  if (b.link?.scope === 'anonymous' || b.link?.scope === 'organization') {
    if (!b.id) return { ...ergebnis, luecke: true }
    return { ...ergebnis, eintraege: [{ art: 'link', kennung: `link:${b.id}`, name: null, email: null, recht, herkunft }] }
  }
  // Dieser Link oeffnet nur, wer ohnehin schon Zugriff hat.
  if (b.link?.scope === 'existingAccess') return { ...ergebnis, luecke: false }

  const viele = b.grantedToIdentitiesV2 ?? b.grantedToIdentities ?? []
  const eine = b.grantedToV2 ?? b.grantedTo
  const empfaenger = [...(eine ? [eine] : []), ...viele]
  const besitzt = (b.roles ?? []).some((r) => r.toLowerCase() === 'owner')
  for (const e of empfaenger) {
    const eintrag = alsEintrag(e, empfaenger.length === 1 ? adresse(b.invitation?.email) : null, recht, herkunft)
    if (!eintrag) ergebnis.luecke = true
    else (besitzt && eintrag.art === 'person' ? ergebnis.besitzer : ergebnis.eintraege).push(eintrag)
  }
  if (empfaenger.length > 0) return ergebnis
  // Eingeladen, aber noch nicht angemeldet: Es gibt nur die Adresse der Einladung.
  const eingeladen = adresse(b.invitation?.email)
  if (eingeladen && b.id) ergebnis.eintraege.push({ art: 'extern', kennung: `einladung:${b.id}`, name: null, email: eingeladen, recht, herkunft })
  else ergebnis.luecke = true
  return ergebnis
}

function alsEintrag(e: Identitaeten, eingeladen: string | null, recht: ZugriffRecht, herkunft: ZugriffEintrag['herkunft']): ZugriffEintrag | null {
  const gruppe = e.group ?? e.siteGroup
  if (gruppe) {
    const kennung = gruppe.id ?? gruppe.displayName
    return kennung ? { art: 'gruppe', kennung: `gruppe:${kennung}`, name: gruppe.displayName ?? null, email: null, recht, herkunft } : null
  }
  const person = e.user ?? e.siteUser
  // Nur das Feld `email` zaehlt; ein Anmeldename sieht oft nur aus wie eine Adresse.
  const email = adresse(e.user?.email) ?? adresse(e.siteUser?.email) ?? eingeladen
  const kennung = person?.id ?? person?.displayName
  return kennung ? { art: 'person', kennung: `person:${kennung}`, name: person?.displayName ?? null, email, recht, herkunft } : null
}
