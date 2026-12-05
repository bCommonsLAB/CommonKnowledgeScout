/**
 * Stufe 2 (ADR 0015, UC14): Instanz-Sicherung uebernehmen — nur Fehlendes,
 * Storage-Ids ueber Pfade, keine Owner-Rolle, keine Einladung ohne Token.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ sammlungen: {} as Record<string, Array<Record<string, unknown>>> }))
vi.mock('@/lib/mongodb-service', () => ({
  getCollection: vi.fn(async (name: string) => {
    const zeilen = (db.sammlungen[name] ??= [])
    const passt = (z: Record<string, unknown>, f: Record<string, unknown>) =>
      Object.entries(f).every(([k, v]) => (v instanceof Date ? (z[k] as Date)?.getTime() === v.getTime() : z[k] === v))
    return {
      findOne: async (f: Record<string, unknown>) => zeilen.find((z) => passt(z, f)) ?? null,
      insertOne: async (d: Record<string, unknown>) => { zeilen.push(d) },
    }
  }),
}))

import { datenZeile, endeZeile, kopfZeile } from '@/lib/library/instanzdaten-format'
import { importiereInstanzdaten } from '@/lib/library/instanzdaten-import'

function sicherung(): string {
  const zeilen = [
    datenZeile('mitglied', { _id: 'm1', libraryId: 'alt', userEmail: 'a@example.org', role: 'co-creator', status: 'active' }),
    datenZeile('mitglied', { libraryId: 'alt', userEmail: 'o@example.org', role: 'owner', status: 'active' }),
    datenZeile('mitglied', { libraryId: 'alt', userEmail: 'p@example.org', role: 'contributor', status: 'pending' }),
    datenZeile('stern', { libraryId: 'alt', fileId: 'alt-q1', userEmail: 'a@example.org', state: 'favorite' }),
    datenZeile('stern', { libraryId: 'alt', fileId: 'alt-q2', userEmail: 'a@example.org', state: 'favorite' }),
    datenZeile('quelle', { fileId: 'alt-q1', pfad: 'ordner/vortrag.pdf' }),
    datenZeile('quelle', { fileId: 'alt-q2', pfad: null, grund: 'geloescht' }),
  ]
  return kopfZeile({ library: { id: 'alt', label: 'Alt' }, bereiche: ['mitglieder', 'sterne'] }) + zeilen.join('') +
    endeZeile({ mitglied: 3, stern: 2, quelle: 2 })
}

const pfadAufloesen = vi.fn(async (pfad: string) => (pfad === 'ordner/vortrag.pdf' ? 'neu-q1' : Promise.reject(new Error('fehlt'))))

describe('importiereInstanzdaten', () => {
  beforeEach(() => {
    db.sammlungen = { library_members: [{ libraryId: 'neu', userEmail: 'bestand@example.org', role: 'moderator' }] }
    pfadAufloesen.mockClear()
  })

  it('prueft ohne zu schreiben', async () => {
    const e = await importiereInstanzdaten({ text: sicherung(), libraryId: 'neu', bereiche: ['mitglieder', 'sterne'], schreiben: false, pfadAufloesen })
    expect(e.zaehler).toEqual({ mitglied: { neu: 1, uebersprungen: 2 }, stern: { neu: 1, 'nicht-zuordenbar': 1 } })
    expect(db.sammlungen.library_members).toHaveLength(1)
    expect(e.zeilen.map((z) => z.grund)).toEqual([
      expect.stringMatching(/owner/), expect.stringMatching(/Einladung/), expect.stringMatching(/keinen Pfad/),
    ])
  })

  it('fuegt mit neuer Storage-Id und Ziel-Library ein und doppelt beim zweiten Lauf nichts', async () => {
    const lauf = () => importiereInstanzdaten({ text: sicherung(), libraryId: 'neu', bereiche: ['mitglieder', 'sterne'], schreiben: true, pfadAufloesen })
    await lauf()
    expect(db.sammlungen.library_members).toContainEqual({ libraryId: 'neu', userEmail: 'a@example.org', role: 'co-creator', status: 'active' })
    expect(db.sammlungen.source_user_states).toEqual([{ libraryId: 'neu', fileId: 'neu-q1', userEmail: 'a@example.org', state: 'favorite' }])
    const zweiter = await lauf()
    expect(zweiter.zaehler.mitglied).toEqual({ vorhanden: 1, uebersprungen: 2 })
    expect(zweiter.zaehler.stern).toEqual({ vorhanden: 1, 'nicht-zuordenbar': 1 })
    expect(db.sammlungen.library_members).toHaveLength(2)
  })

  it('weist Bereiche ab, die nicht in der Sicherung stehen', async () => {
    await expect(importiereInstanzdaten({ text: sicherung(), libraryId: 'neu', bereiche: ['chats'], schreiben: false, pfadAufloesen }))
      .rejects.toThrow(/nicht in der Sicherung/)
  })
})
