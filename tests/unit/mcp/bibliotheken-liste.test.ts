/**
 * @fileoverview BR1 (Vorhaben 5, Analyse B5): `bibliotheken_auflisten` zeigt
 * auch geteilte Libraries mit Rolle und Stufen; Slugs nur fuer eigene.
 */
import { describe, expect, it, vi } from 'vitest'

const eigene = [
  { id: 'ich', label: 'Klima', type: 'onedrive', config: {} },
]
const geteilte = [
  { id: 'wir', label: 'Klima', type: 'helfer', config: {}, accessRole: 'co-creator' },
  { id: 'die', label: 'Lesestoff', type: 'nextcloud', config: {}, accessRole: 'reader' },
  { id: 'rahmen', label: 'Rahmen', type: 'onedrive', config: {}, accessRole: 'co-creator' },
]

vi.mock('@/lib/services/library-service', () => ({
  LibraryService: {
    getInstance: () => ({
      getUserLibraries: async () => eigene,
      getSharedLibrariesForUser: async () => geteilte,
    }),
  },
}))

// BR6: In „rahmen“ hat die Person den Zusatz Prozessbegleitung.
vi.mock('@/lib/repositories/library-prozessbegleitung', () => ({ darfEinrichten: async (id: string) => id === 'rahmen' }))

import { bibliothekenDerPerson } from '@/lib/mcp/bibliotheken-liste'

describe('bibliotheken_auflisten mit geteilten Libraries', () => {
  it('eigene als owner mit Slug, geteilte mit Rolle, Stufen und ohne Slug', async () => {
    const liste = await bibliothekenDerPerson('person@example.org')
    expect(liste.map((l) => [l.id, l.rolle, l.stufen])).toEqual([
      ['ich', 'owner', ['lesen', 'mitgestalten', 'einrichten', 'owner']],
      ['wir', 'co-creator', ['lesen', 'mitgestalten']],
      ['die', 'reader', ['lesen']],
      ['rahmen', 'co-creator', ['lesen', 'mitgestalten', 'einrichten']],
    ])
    expect(liste[3]).toMatchObject({ prozessbegleitung: true })
    expect(liste[1]).not.toHaveProperty('prozessbegleitung')
    // Gleicher Name einer geteilten Library kippt den Slug der eigenen nicht.
    expect(liste[0]).toMatchObject({ slug: 'klima', slugHerkunft: 'abgeleitet' })
    expect(liste[0]).not.toHaveProperty('slugKonflikt')
    expect(liste[1]).toMatchObject({ slug: null, slugHerkunft: null, slugHinweis: expect.stringMatching(/nur auf eigene/), dateienLiegen: 'helfer' })
  })
})
