/**
 * Texte der Verbrauchsseite: jede Sprache hat dieselben Schluessel und
 * dieselben Platzhalter wie Deutsch — fehlt einer, faellt `t()` still auf
 * Deutsch zurueck. Dazu: jeder Schritt und jede Mengenart hat eine Beschriftung.
 */
import { describe, it, expect } from 'vitest'
import { VERBRAUCH_SCHRITTE } from '@/lib/verbrauch/erschliessung-typen'
import { mengeTeile } from '@/lib/verbrauch/oeffentlich-format'
import { schrittMenge } from '@/lib/verbrauch/oeffentlich-menge'
import de from '../../../packages/i18n/src/translations/de.json'
import en from '../../../packages/i18n/src/translations/en.json'
import it_ from '../../../packages/i18n/src/translations/it.json'
import fr from '../../../packages/i18n/src/translations/fr.json'
import es from '../../../packages/i18n/src/translations/es.json'

interface Baum { [key: string]: string | Baum }

/** Blatt-Pfad → sortierte Platzhalter des Textes. */
function blaetter(obj: Baum, prefix = ''): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(obj)
      .flatMap(([k, v]): Array<[string, string[]]> => (typeof v === 'string' ? [[`${prefix}${k}`, [...v.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()]] : Object.entries(blaetter(v, `${prefix}${k}.`))))
      .sort(([a], [b]) => a.localeCompare(b)),
  )
}

const DE = (de as unknown as { verbrauch: Baum }).verbrauch
const SPRACHEN = { en, it: it_, fr, es } as unknown as Record<string, { verbrauch: Baum }>

describe('verbrauch in allen Sprachen', () => {
  for (const [sprache, json] of Object.entries(SPRACHEN)) {
    it(`${sprache}: dieselben Schluessel und Platzhalter wie de`, () => {
      expect(blaetter(json.verbrauch)).toEqual(blaetter(DE))
    })
  }

  it('jeder Schritt der Erschliessung hat einen Namen ohne Technikbegriff', () => {
    const namen = DE.schritt as Baum
    expect(Object.keys(namen).sort()).toEqual([...VERBRAUCH_SCHRITTE].sort())
  })

  it('jede Mengenart hat einen Text', () => {
    const arten = [
      ...mengeTeile({ seiten: 1, sekunden: 30, tokens: 500 }),
      ...mengeTeile({ seiten: 0, sekunden: 600, tokens: 5000 }),
      ...mengeTeile({ seiten: 0, sekunden: 90000, tokens: 5_000_000 }),
      // 2.102.0: Stueckzahlen je Schritt und die Textmenge der Hochrechnung in Zeichen.
      ...(['extraktion', 'transformation', 'bildanalyse'] as const).flatMap((schritt) => schrittMenge(schritt, { quellen: 1, seiten: 0, sekunden: 0, tokens: 0, hochgerechnetDokumente: 1, hochgerechnetMenge: { seiten: 0, sekunden: 0, zeichen: 0 } })),
      ...[500, 5000, 5_000_000].flatMap((zeichen) => schrittMenge('einbettung', { quellen: 0, seiten: 0, sekunden: 0, tokens: 0, hochgerechnetDokumente: 0, hochgerechnetMenge: { seiten: 0, sekunden: 0, zeichen } })),
    ].map((t) => t.art)
    expect(Object.keys(DE.menge as Baum).sort()).toEqual([...new Set(arten)].sort())
  })
})
