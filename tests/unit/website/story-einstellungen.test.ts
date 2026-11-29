/** Labels der Einstellungs-Zeile (Owner 29.11.2026): nur gewaehlte Werte, Mehrfachwahl mit „…". */
import { describe, it, expect } from 'vitest'
import { ersterMitRest } from '../../../packages/module-website/src/react/website-story-einstellungen'

describe('ersterMitRest', () => {
  it('nichts gewaehlt: kein Label', () => expect(ersterMitRest([])).toBeNull())
  it('ein Wert: der Wert', () => expect(ersterMitRest(['Entwickler'])).toBe('Entwickler'))
  it('mehrere Werte: der erste mit … dahinter', () => expect(ersterMitRest(['Entwickler', 'Forscher', 'Laie'])).toBe('Entwickler …'))
})
