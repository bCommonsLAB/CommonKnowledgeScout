/**
 * Inhaltstyp-Katalog: climateAction ist kein Grundtyp mehr (Owner 02.12.2026),
 * bestehende Libraries mit diesem Typ sehen ihre Auswahl weiterhin.
 */

import { describe, it, expect } from 'vitest'
import {
  CORE_CONTENT_TYPES,
  SPECIAL_CONTENT_TYPES,
  contentTypeTitle,
  isSpecialSectionOpen,
} from '@/lib/detail-view-types/content-type-catalog'

describe('Inhaltstyp-Katalog', () => {
  it('climateAction liegt bei den speziellen Typen, nicht bei den Grundtypen', () => {
    expect(CORE_CONTENT_TYPES.map((o) => o.value)).toEqual(['book', 'session'])
    const climate = SPECIAL_CONTENT_TYPES.find((o) => o.value === 'climateAction')
    expect(climate?.description).toContain('Spezieller Typ für Klimamaßnahmen-Kataloge')
  })

  it('Aufklapper ist ohne Klick offen, wenn ein spezieller Typ gewählt ist', () => {
    expect(isSpecialSectionOpen(null, 'climateAction')).toBe(true)
    expect(isSpecialSectionOpen(null, 'divaTexture')).toBe(true)
    expect(isSpecialSectionOpen(null, 'book')).toBe(false)
    expect(isSpecialSectionOpen(null, 'testimonial')).toBe(false)
  })

  it('Nutzer-Klick hat Vorrang', () => {
    expect(isSpecialSectionOpen(false, 'climateAction')).toBe(false)
    expect(isSpecialSectionOpen(true, 'book')).toBe(true)
  })

  it('Anzeigenamen aus dem Katalog; unbekannt → Rohwert mit Kennzeichnung', () => {
    expect(contentTypeTitle('climateAction')).toBe('Klima-Maßnahmen')
    expect(contentTypeTitle('book')).toBe('Bücher & Dokumente')
    expect(contentTypeTitle('irgendwas')).toBe('irgendwas (unbekannter Inhaltstyp)')
  })
})
