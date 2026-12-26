/**
 * Eintraege aus dem Speicher den Personen der Library zuordnen: nur bei genau
 * gleicher E-Mail-Adresse, nie nach Namen. Ohne Adresse bleibt eine Person
 * „nicht zugeordnet“.
 */

import { normalizeEmail } from '@/lib/auth/user-email'
import type { ZugriffEintrag, ZugriffRecht } from '@/lib/storage/types'
import type { ZugriffHinweis } from '@/types/library-zugriffe'

export interface Zuordnung {
  /** Recht im Ordner je Person der Library (normalisierte Adresse). */
  bekannt: Map<string, ZugriffRecht>
  /** Personen, die nicht zu einer Person der Library passen. */
  fremde: Array<{ name: string | null; email: string | null; recht: ZugriffRecht }>
  gruppen: Array<{ name: string | null; recht: ZugriffRecht }>
  links: ZugriffRecht[]
}

const staerker = (a: ZugriffRecht | undefined, b: ZugriffRecht): ZugriffRecht => (a === 'aendern' ? a : b)

export function ordneZu(eintraege: ZugriffEintrag[], adressen: ReadonlySet<string>): Zuordnung {
  const z: Zuordnung = { bekannt: new Map(), fremde: [], gruppen: [], links: [] }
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
        const schon = email ? fremdeJeAdresse.get(email) : undefined
        if (schon) { schon.recht = staerker(schon.recht, e.recht); schon.name ??= e.name; break }
        const neu = { name: e.name, email, recht: e.recht }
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

export function kann(fremde: Zuordnung['fremde']): Extract<ZugriffHinweis, { art: 'fremde' }>['kann'] {
  const rechte = new Set(fremde.map((f) => f.recht))
  return rechte.size > 1 ? 'beides' : [...rechte][0]
}
