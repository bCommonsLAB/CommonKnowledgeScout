/**
 * Eintraege aus dem Speicher den Personen der Library zuordnen: nur bei genau
 * gleicher E-Mail-Adresse, nie nach Namen. Sonst gilt, was jemand von Hand
 * zugeordnet hat. Ohne Adresse und ohne Antwort: „noch nicht geklaert“.
 */

import { normalizeEmail } from '@/lib/auth/user-email'
import type { ZuordnungVonHand } from '@/lib/repositories/library-zugriffsstand-repo'
import type { ZugriffEintrag, ZugriffRecht } from '@/lib/storage/types'
import type { ZugriffHinweis } from '@/types/library-zugriffe'

export interface Fremd {
  name: string | null
  email: string | null
  recht: ZugriffRecht
  kennung: string
  /** Weder Adresse noch Zuordnung: Wir wissen nicht, ob die Person hier eingeladen ist. */
  ungeklaert: boolean
  /** „Niemand von hier“ wurde gesagt. */
  niemand: boolean
}

export interface Zuordnung {
  /** Recht im Ordner je Person der Library (normalisierte Adresse). */
  bekannt: Map<string, ZugriffRecht>
  /** Personen, die nicht zu einer Person der Library passen. */
  fremde: Fremd[]
  /** Konten im Speicher, die jemand von Hand einer Person zugeordnet hat. */
  vonHand: Array<{ email: string; name: string | null; kennung: string }>
  gruppen: Array<{ name: string | null; recht: ZugriffRecht }>
  links: ZugriffRecht[]
}

const staerker = (a: ZugriffRecht | undefined, b: ZugriffRecht): ZugriffRecht => (a === 'aendern' ? a : b)

export function ordneZu(eintraege: ZugriffEintrag[], adressen: ReadonlySet<string>, zuordnungen: ZuordnungVonHand[]): Zuordnung {
  const z: Zuordnung = { bekannt: new Map(), fremde: [], vonHand: [], gruppen: [], links: [] }
  const antworten = new Map(zuordnungen.map((a) => [a.kennung, a.email]))
  // Mehrere Freigaben an dieselbe Adresse sind eine Person: eine Antwort genuegt.
  const antwortJeAdresse = new Map<string, string | null>()
  for (const e of eintraege) {
    const antwort = antworten.get(e.kennung)
    if (e.email && antwort !== undefined && !antwortJeAdresse.has(normalizeEmail(e.email))) antwortJeAdresse.set(normalizeEmail(e.email), antwort)
  }
  const zugeordneteAdressen = new Set<string>()
  const fremdeJeAdresse = new Map<string, Zuordnung['fremde'][number]>()
  for (const e of eintraege) {
    switch (e.art) {
      case 'gruppe':
      case 'team':
        z.gruppen.push({ name: e.name, recht: e.recht })
        break
      case 'link':
        z.links.push(e.recht)
        break
      case 'person':
      case 'extern': {
        const email = e.email ? normalizeEmail(e.email) : null
        if (email && adressen.has(email)) { z.bekannt.set(email, staerker(z.bekannt.get(email), e.recht)); break }
        const antwort = email ? antwortJeAdresse.get(email) : antworten.get(e.kennung)
        if (antwort && adressen.has(antwort)) {
          z.bekannt.set(antwort, staerker(z.bekannt.get(antwort), e.recht))
          if (!email || !zugeordneteAdressen.has(email)) z.vonHand.push({ email: antwort, name: e.name ?? e.email, kennung: e.kennung })
          if (email) zugeordneteAdressen.add(email)
          break
        }
        const schon = email ? fremdeJeAdresse.get(email) : undefined
        if (schon) { schon.recht = staerker(schon.recht, e.recht); schon.name ??= e.name; break }
        const neu: Fremd = { name: e.name, email, recht: e.recht, kennung: e.kennung, ungeklaert: !email && antwort !== null, niemand: antwort === null }
        z.fremde.push(neu)
        if (email) fremdeJeAdresse.set(email, neu)
        break
      }
      default: {
        const unbekannt: never = e.art
        throw new Error(`Unbekannte Art einer Freigabe: ${String(unbekannt)}`)
      }
    }
  }
  return z
}

export function kann(fremde: Fremd[]): Extract<ZugriffHinweis, { art: 'fremde' }>['kann'] {
  const rechte = new Set(fremde.map((f) => f.recht))
  return rechte.size > 1 ? 'beides' : [...rechte][0]
}
