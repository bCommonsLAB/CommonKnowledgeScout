/** @fileoverview BR7: Ziele einer Kopie — nur Libraries mit Stufe mitgestalten, nie die Herkunft. */
import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/mcp/bibliotheken-liste', () => ({
  bibliothekenDerPerson: async () => [
    { id: 'ich', name: 'Ich-Raum', rolle: 'owner', stufen: ['lesen', 'mitgestalten', 'einrichten', 'owner'] },
    { id: 'wir', name: 'Wir-Raum', rolle: 'co-creator', stufen: ['lesen', 'mitgestalten'] },
    { id: 'uns', name: 'Uns-Raum', rolle: 'reader', stufen: ['lesen'] },
    { id: 'archiv', name: 'Archiv', rolle: 'owner', stufen: ['lesen', 'mitgestalten', 'einrichten', 'owner'] },
  ],
}))

import { zieleFuerKopie } from '@/lib/uebergabe/uebergabe-ziele'

describe('zieleFuerKopie', () => {
  it('ohne Herkunft und ohne Leserinnen-Libraries, nach Namen sortiert', async () => {
    expect(await zieleFuerKopie('tn@example.org', 'ich')).toEqual([
      { id: 'archiv', name: 'Archiv', rolle: 'owner' },
      { id: 'wir', name: 'Wir-Raum', rolle: 'co-creator' },
    ])
  })
})
