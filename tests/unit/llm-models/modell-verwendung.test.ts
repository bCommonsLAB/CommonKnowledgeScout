/**
 * Modell-Verwendung (02.12.2026): jede Modell-Einstellung jeder Library mit
 * ihrem Stand zur Liste, dazu die Bestaetigung vor Abschalten/Loeschen.
 */
import { describe, expect, it } from 'vitest'
import { MODELL_FELDER, ermittleModellVerwendung, unbekannteModelle, verwendungVon, type LibraryModellWerte } from '@/lib/llm-models/modell-verwendung'
import { bestaetigungsText } from '@/components/settings/account/sprachmodelle/verwendung-warnung'

const LISTE = [
  { modelId: 'anbieter/modell-aktiv', isActive: true },
  { modelId: 'anbieter/modell-aus', isActive: false },
]
const lib = (libraryId: string, werte: Partial<Record<'transformation' | 'chat', unknown>>, label: string | null = 'Beispiel-Library'): LibraryModellWerte => ({
  libraryId, label, ownerEmail: 'owner@example.org', werte: { transformation: werte.transformation, chat: werte.chat },
})

describe('ermittleModellVerwendung', () => {
  it('prueft beide Felder mit benanntem Feld und Einstellungsweg', () => {
    expect(MODELL_FELDER.map((f) => f.feld)).toEqual(['transformation', 'chat'])
    const v = ermittleModellVerwendung([lib('l1', { transformation: 'anbieter/modell-aktiv', chat: 'anbieter/weg' })], LISTE)
    expect(v).toEqual([
      expect.objectContaining({ libraryId: 'l1', feld: 'transformation', feldName: 'Transformation', wert: 'anbieter/modell-aktiv', status: 'aktiv', ownerEmail: 'owner@example.org' }),
      expect.objectContaining({ feld: 'chat', feldName: 'Chat', wert: 'anbieter/weg', status: 'fehlt', einstellung: expect.stringContaining('Suche & KI') }),
    ])
  })

  it('unterscheidet abgeschaltet, fehlt und ungueltig; leere Felder fehlen in der Ausgabe', () => {
    const v = ermittleModellVerwendung([
      lib('l1', { transformation: 'anbieter/modell-aus' }),
      lib('l2', { transformation: '  ', chat: null }),
      lib('l3', { chat: 42 }),
    ], LISTE)
    expect(v.map((x) => [x.libraryId, x.feld, x.status, x.wert])).toEqual([
      ['l1', 'transformation', 'abgeschaltet', 'anbieter/modell-aus'],
      ['l3', 'chat', 'ungueltig', '42'],
    ])
  })

  it('filtert unbekannte und die Verwendung eines Modells', () => {
    const v = ermittleModellVerwendung([
      lib('l1', { transformation: 'anbieter/modell-aktiv' }),
      lib('l2', { transformation: 'anbieter/weg', chat: 'anbieter/modell-aktiv' }),
    ], LISTE)
    expect(unbekannteModelle(v).map((x) => x.libraryId)).toEqual(['l2'])
    expect(verwendungVon(v, 'anbieter/modell-aktiv').map((x) => `${x.libraryId}:${x.feld}`)).toEqual(['l1:transformation', 'l2:chat'])
  })
})

describe('bestaetigungsText', () => {
  const modell = { modelId: 'anbieter/modell-aktiv', name: 'Modell Aktiv' }
  const v = ermittleModellVerwendung([lib('l1', { transformation: 'anbieter/modell-aktiv' }, null)], LISTE)

  it('nennt Libraries, die das Modell noch eingestellt haben', () => {
    const text = bestaetigungsText('loeschen', modell, v, null)
    expect(text).toContain('aus der Liste löschen?')
    expect(text).toContain('Noch 1× in Libraries eingestellt')
    expect(text).toContain('(ohne Namen) l1 · owner@example.org · Transformation')
  })

  it('fragt beim Abschalten ohne Verwendung nicht, beim Loeschen schon', () => {
    expect(bestaetigungsText('abschalten', modell, [], null)).toBeNull()
    expect(bestaetigungsText('loeschen', modell, [], null)).toBe('„Modell Aktiv" (anbieter/modell-aktiv) aus der Liste löschen?')
  })

  it('sagt ausdruecklich, wenn die Verwendung nicht geprueft ist', () => {
    expect(bestaetigungsText('abschalten', modell, null, 'HTTP 500')).toContain('Nicht geprüft, ob Libraries das Modell noch eingestellt haben (HTTP 500)')
  })
})
