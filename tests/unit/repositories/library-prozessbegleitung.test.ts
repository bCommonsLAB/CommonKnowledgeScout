/**
 * @fileoverview BR6 (Vorhaben 5): `darfEinrichten`, `setzeProzessbegleitung`
 * und `speicherEmailFuerEinrichten` — wer den Rahmen halten darf und wohin
 * Einstellungen geschrieben werden.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LibraryMember } from '@/types/library-members'

const h = vi.hoisted(() => ({
  owner: new Set<string>(),
  mitglieder: new Map<string, Partial<LibraryMember>>(),
  moeglich: true,
  updates: [] as unknown[],
  ownerEmail: 'owner@example.org' as string | null,
}))

vi.mock('@/lib/mongodb-service', () => ({
  getCollection: async () => ({ updateOne: async (...a: unknown[]) => { h.updates.push(a) } }),
}))
vi.mock('@/lib/db/umsetzung', () => ({ verlangeMongoDb: () => undefined }))
vi.mock('@/lib/services/library-service', () => ({
  LibraryService: { getInstance: () => ({ findOwnerEmailForLibraryId: async () => h.ownerEmail }) },
}))
vi.mock('@/lib/repositories/library-members-repo', () => ({
  isLibraryOwner: async (_id: string, email: string) => h.owner.has(email),
  getMember: async (_id: string, email: string) => {
    const m = h.mitglieder.get(email)
    return m ? ({ libraryId: 'lib', userEmail: email, ...m } as LibraryMember) : null
  },
}))
vi.mock('@/lib/repositories/library-geteilter-zugang', () => ({
  geteilterZugang: async () => ({
    moeglich: () => h.moeglich,
    begleitet: async (_id: string, email: string) => {
      const m = h.mitglieder.get(email)
      return m?.role === 'co-creator' && (m.status ?? 'active') === 'active' && m.prozessbegleitung === true
    },
  }),
}))

import {
  ProzessbegleitungFehler, darfEinrichten, setzeProzessbegleitung, speicherEmailFuerEinrichten, verlangeEinrichten,
} from '@/lib/repositories/library-prozessbegleitung'

beforeEach(() => {
  h.owner = new Set(['owner@example.org'])
  h.mitglieder = new Map<string, Partial<LibraryMember>>([
    ['cc@example.org', { role: 'co-creator', status: 'active' }],
    ['begleitung@example.org', { role: 'co-creator', status: 'active', prozessbegleitung: true }],
    ['mod@example.org', { role: 'moderator', status: 'active' }],
    ['offen@example.org', { role: 'co-creator', status: 'pending' }],
  ])
  h.moeglich = true
  h.updates = []
  h.ownerEmail = 'owner@example.org'
})

describe('darfEinrichten', () => {
  it('Owner und Co-Creator mit Zusatz ja; Co-Creator ohne Zusatz, Moderation, offene Einladung nein', async () => {
    expect(await darfEinrichten('lib', 'owner@example.org')).toBe(true)
    expect(await darfEinrichten('lib', 'begleitung@example.org')).toBe(true)
    expect(await darfEinrichten('lib', 'cc@example.org')).toBe(false)
    expect(await darfEinrichten('lib', 'mod@example.org')).toBe(false)
    expect(await darfEinrichten('lib', 'offen@example.org')).toBe(false)
  })

  it('ohne geteilten Zugang (SQL) nur der Owner', async () => {
    h.moeglich = false
    expect(await darfEinrichten('lib', 'begleitung@example.org')).toBe(false)
    expect(await darfEinrichten('lib', 'owner@example.org')).toBe(true)
  })

  it('verlangeEinrichten nennt im Fehler, wer darf', async () => {
    await expect(verlangeEinrichten('lib', 'cc@example.org', 'Vorlagen schreiben'))
      .rejects.toThrow('Vorlagen schreiben gehört zum Begleiten der Library lib (Stufe „einrichten“) — das dürfen der Owner und die Prozessbegleitung.')
  })
})

describe('setzeProzessbegleitung', () => {
  it('setzt und entfernt den Zusatz an einem aktiven Co-Creator', async () => {
    expect((await setzeProzessbegleitung('lib', 'cc@example.org', true)).prozessbegleitung).toBe(true)
    expect(h.updates[0]).toEqual([{ libraryId: 'lib', userEmail: 'cc@example.org' }, { $set: { prozessbegleitung: true } }])
    expect((await setzeProzessbegleitung('lib', 'begleitung@example.org', false)).prozessbegleitung).toBeUndefined()
    expect(h.updates[1]).toEqual([{ libraryId: 'lib', userEmail: 'begleitung@example.org' }, { $unset: { prozessbegleitung: '' } }])
  })

  it('lehnt andere Rollen und offene Einladungen laut ab, statt still zu ignorieren', async () => {
    await expect(setzeProzessbegleitung('lib', 'mod@example.org', true)).rejects.toThrow(/nur an einer aktiven Co-Creator-Mitgliedschaft — mod@example.org ist moderator \(active\)/)
    await expect(setzeProzessbegleitung('lib', 'offen@example.org', true)).rejects.toThrow(/co-creator \(pending\)/)
    await expect(setzeProzessbegleitung('lib', 'fremd@example.org', true)).rejects.toBeInstanceOf(ProzessbegleitungFehler)
    expect(h.updates).toEqual([])
  })
})

describe('speicherEmailFuerEinrichten', () => {
  it('Owner schreibt ins eigene Dokument, Begleitung ins Dokument des Owners', async () => {
    expect(await speicherEmailFuerEinrichten('lib', 'owner@example.org')).toBe('owner@example.org')
    expect(await speicherEmailFuerEinrichten('lib', 'begleitung@example.org')).toBe('owner@example.org')
  })

  it('wirft fuer Co-Creator ohne Zusatz und ohne auffindbaren Owner', async () => {
    await expect(speicherEmailFuerEinrichten('lib', 'cc@example.org')).rejects.toThrow(/Prozessbegleitung/)
    h.ownerEmail = null
    await expect(speicherEmailFuerEinrichten('lib', 'begleitung@example.org')).rejects.toThrow('Owner der Library lib nicht gefunden')
  })
})
