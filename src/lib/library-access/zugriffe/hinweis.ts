/** Genau EIN Hinweis oben auf der Seite; die Reihenfolge entscheidet, welcher. */

import type { Zugriffsstand } from '@/lib/repositories/library-zugriffsstand-repo'
import type { ZugriffHinweis } from '@/types/library-zugriffe'
import { kann, type Zuordnung } from './zuordnung'

/** Gruen gibt es nur, wenn alles gelesen wurde und nichts offen blieb. */
function ruhig(stand: Zugriffsstand | null, z: Zuordnung): ZugriffHinweis {
  if (!stand?.ergebnis) return { art: 'nie_geprueft' }
  if (stand.ergebnis.art === 'nicht_moeglich') return { art: 'nicht_moeglich', grund: stand.ergebnis.grund }
  const { ordner, luecken } = stand.ergebnis
  if (ordner.besitz === 'andere') return { art: 'unvollstaendig', weil: 'fremder_ordner' }
  if (ordner.besitz === 'unbekannt') return { art: 'unvollstaendig', weil: 'besitz_unbekannt' }
  if (luecken.length > 0) return { art: 'unvollstaendig', weil: 'unbekannte_art' }
  if (z.gruppen.length > 0 || z.links.length > 0) return { art: 'unvollstaendig', weil: 'gruppe_oder_link' }
  return { art: 'passt' }
}

/** Owner und Co-Creators: eine Stoerung geht vor, denn der Rest ist dann ein alter Stand. */
export function hinweisVoll(stand: Zugriffsstand | null, z: Zuordnung, mitAdressen: boolean): ZugriffHinweis {
  if (stand?.fehler) return { art: 'fehler', grund: stand.fehler.grund }
  if (z.fremde.length === 0) return ruhig(stand, z)
  // Ein Hinweis: Wer sicher nicht eingeladen ist, geht vor; die Ungeklaerten zaehlen dann nur mit.
  const sicher = z.fremde.filter((f) => !f.ungeklaert)
  if (sicher.length === 0) return { art: 'ungeklaert', personen: z.fremde.map((f) => ({ name: sichtbarerName(f.name, mitAdressen) })) }
  return {
    art: 'fremde', kann: kann(sicher), ungeklaert: z.fremde.length - sicher.length,
    personen: sicher.map((f) => ({ name: sichtbarerName(f.name, mitAdressen), ...(mitAdressen && f.email ? { email: f.email } : {}) })),
  }
}

/** Alle anderen: nur Anzahlen, keine Namen. */
export function hinweisEinfach(stand: Zugriffsstand | null, z: Zuordnung): ZugriffHinweis {
  const personen = z.fremde.length
  const gruppen = z.gruppen.length
  if (personen + gruppen > 0) return { art: 'andere', personen, gruppen, unklar: z.fremde.some((f) => f.ungeklaert) }
  if (stand?.fehler) return { art: 'fehler', grund: stand.fehler.grund }
  return ruhig(stand, z)
}

/** Manche Speicher zeigen als Namen die Adresse; die sieht nur der Owner. */
export function sichtbarerName(name: string | null, mitAdressen: boolean): string | null {
  return name !== null && !mitAdressen && name.includes('@') ? null : name
}
