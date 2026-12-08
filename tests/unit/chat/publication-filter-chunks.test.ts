/**
 * Befund 06.11.2026: der Gast-Filter der Chunks prueft EIN Feld
 * (`publicationStatus`) statt einer Liste aller Entwurfs-Ids.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const members = vi.hoisted(() => ({ isModeratorOrOwner: vi.fn(async () => false) }))
vi.mock('@/lib/repositories/library-members-repo', () => ({ isModeratorOrOwner: members.isModeratorOrOwner }))

import { applyDraftExclusionToChunkFilter, chunkPublicationVisibilityFilter } from '@/lib/chat/publication-filter'
import { f, type IndexFilter } from '@/lib/repositories/index-filter'
import { inMongoFilter } from '@/lib/repositories/index-filter-mongo'

beforeEach(() => vi.clearAllMocks())

describe('chunkPublicationVisibilityFilter', () => {
  it('ist $ne draft auf publicationStatus — Chunks ohne Feld bleiben sichtbar, keine Whitelist', () => {
    const m = inMongoFilter(chunkPublicationVisibilityFilter()) as { publicationStatus: Record<string, unknown> }
    expect(m.publicationStatus).toEqual({ $ne: 'draft' })
    expect(m.publicationStatus).not.toHaveProperty('$in')
    expect(m).not.toHaveProperty('fileId')
  })
})

describe('applyDraftExclusionToChunkFilter', () => {
  it('Gast: setzt das Feld in den Filter, ohne eine Id-Liste zu laden', async () => {
    const filter: IndexFilter = [f.gleich('libraryId', 'lib')]
    const r = await applyDraftExclusionToChunkFilter(filter, 'lib', null)
    expect(r).toBe(filter)
    expect(inMongoFilter(filter)).toEqual({ libraryId: 'lib', publicationStatus: { $ne: 'draft' } })
  })

  it('Owner oder Moderation: Filter bleibt unveraendert', async () => {
    members.isModeratorOrOwner.mockResolvedValueOnce(true)
    const filter: IndexFilter = [f.gleich('libraryId', 'lib')]
    await applyDraftExclusionToChunkFilter(filter, 'lib', 'owner@example.org')
    expect(inMongoFilter(filter)).toEqual({ libraryId: 'lib' })
  })

  it('wirft, wenn der Filter publicationStatus schon traegt (kein stilles Ueberschreiben)', async () => {
    await expect(applyDraftExclusionToChunkFilter([f.gleich('publicationStatus', 'draft')], 'lib', null)).rejects.toThrow(/traegt schon publicationStatus/)
  })
})
