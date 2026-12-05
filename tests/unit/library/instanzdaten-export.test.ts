/**
 * Instanz-Sicherung einer Library (ADR 0015, UC14, E16): Format, Geheimnisse,
 * Pfade der Quellen, Upload mit Obergrenze.
 */
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const daten = vi.hoisted(() => ({ sammlungen: {} as Record<string, Array<Record<string, unknown>>> }))
vi.mock('@/lib/mongodb-service', () => ({
  getCollection: vi.fn(async (name: string) => ({
    find: (filter: Record<string, unknown>) => ({
      sort: () => {
        const zeilen = (daten.sammlungen[name] ?? []).filter((z) => filter.libraryId === undefined || z.libraryId === filter.libraryId)
        return { async *[Symbol.asyncIterator]() { yield* zeilen } }
      },
    }),
  })),
}))

import { exportiereInstanzdaten, exportiereInstanzdatenInOrdner } from '@/lib/library/instanzdaten-export'
import { instanzdatenDateiName, leseInstanzdaten, pruefeBereiche } from '@/lib/library/instanzdaten-format'

const LIBRARY = { id: 'lib-1', label: 'Beispiel' }

async function exportiere(bereiche: string[], zusatz: Partial<Parameters<typeof exportiereInstanzdaten>[0]> = {}) {
  const zeilen: string[] = []
  const ergebnis = await exportiereInstanzdaten({ library: LIBRARY, bereiche, schreibe: (z) => { zeilen.push(z) }, ...zusatz })
  return { ergebnis, text: zeilen.join('') }
}

beforeEach(() => {
  daten.sammlungen = {
    library_members: [
      { _id: new ObjectId(), libraryId: 'lib-1', userEmail: 'person-a@example.org', role: 'co-creator', inviteToken: 'geheim-token', addedAt: new Date('2026-01-02T03:04:05.000Z') },
      { _id: new ObjectId(), libraryId: 'andere', userEmail: 'person-b@example.org', role: 'moderator' },
    ],
    library_access_requests: [{ _id: new ObjectId(), libraryId: 'lib-1', userEmail: 'person-c@example.org', inviteToken: 'geheim-2' }],
    source_user_states: [
      { libraryId: 'lib-1', fileId: 'q1', userEmail: 'person-a@example.org', state: 'favorite' },
      { libraryId: 'lib-1', fileId: 'q2', userEmail: 'person-a@example.org', state: 'favorite' },
    ],
    source_comments: [{ libraryId: 'lib-1', fileId: 'q1', authorEmail: 'person-a@example.org', body: 'Gut.' }],
    'erschliessung_verbrauch__lib-1': [{ jobId: 'j1', schritt: 'transkript', kosten: 0.12 }],
  }
})

describe('pruefeBereiche', () => {
  it('verlangt mindestens einen bekannten Bereich und ordnet sie', () => {
    expect(pruefeBereiche(['verbrauch', 'mitglieder'])).toEqual(['mitglieder', 'verbrauch'])
    expect(() => pruefeBereiche([])).toThrow(/Kein Bereich/)
    expect(() => pruefeBereiche(['jobs'])).toThrow(/Unbekannter Bereich: jobs/)
  })
})

describe('exportiereInstanzdaten', () => {
  it('schreibt Kopf, Daten nur dieser Library und die Ende-Zeile; Einladungs-Token fehlen', async () => {
    const { ergebnis, text } = await exportiere(['mitglieder', 'verbrauch'])
    expect(text).not.toContain('geheim')
    expect(text).not.toContain('person-b@example.org')
    const gelesen = leseInstanzdaten(text)
    expect(gelesen.kopf).toMatchObject({ formatVersion: 1, library: LIBRARY, bereiche: ['mitglieder', 'verbrauch'] })
    expect(gelesen.zeilen.map((z) => z.art)).toEqual(['mitglied', 'zugangsanfrage', 'verbrauch'])
    expect(gelesen.zeilen[0].daten.addedAt).toEqual(new Date('2026-01-02T03:04:05.000Z'))
    expect(ergebnis.zeilen).toEqual({ mitglied: 1, zugangsanfrage: 1, verbrauch: 1 })
    expect(ergebnis.personenbezogen).toBe(true)
    expect((await exportiere(['verbrauch'])).ergebnis.personenbezogen).toBe(false)
  })

  it('haengt je Storage-Id eine quelle-Zeile mit Pfad an und nennt, was sich nicht aufloesen liess', async () => {
    const pfadZu = vi.fn(async (fileId: string) => {
      if (fileId === 'q2') throw new Error('404 not found')
      return `Ordner/${fileId}.pdf`
    })
    const { ergebnis, text } = await exportiere(['sterne', 'kommentare'], { pfadZu })
    const quellen = leseInstanzdaten(text).zeilen.filter((z) => z.art === 'quelle').map((z) => z.daten)
    expect(quellen).toEqual([
      { fileId: 'q1', pfad: 'Ordner/q1.pdf' },
      { fileId: 'q2', pfad: null, grund: '404 not found' },
    ])
    expect(pfadZu).toHaveBeenCalledTimes(2)
    expect(ergebnis.quellenOhnePfad).toBe(1)
  })

  it('exportiert Sterne nicht stillschweigend ohne Pfade', async () => {
    await expect(exportiere(['sterne'])).rejects.toThrow(/Pfade ihrer Quellen/)
    const { text } = await exportiere(['sterne'], { ohneQuellenPfade: true })
    expect(leseInstanzdaten(text).zeilen.every((z) => z.art === 'stern')).toBe(true)
  })
})

describe('leseInstanzdaten', () => {
  it('erkennt eine abgeschnittene oder veraenderte Datei', async () => {
    const { text } = await exportiere(['mitglieder'])
    const zeilen = text.trim().split('\n')
    expect(() => leseInstanzdaten(zeilen.slice(0, -1).join('\n'))).toThrow(/Ende-Zeile fehlt/)
    expect(() => leseInstanzdaten([zeilen[0], zeilen[1], zeilen[3]].join('\n'))).toThrow(/Zeilenzahl/)
    expect(() => leseInstanzdaten(zeilen.slice(1).join('\n'))).toThrow(/kein Kopf/)
  })
})

describe('exportiereInstanzdatenInOrdner', () => {
  it('laedt eine Datei mit Zeitstempel im Namen in den Zielordner', async () => {
    const uploads: Array<{ ordner: string; name: string; text: string }> = []
    const jetzt = new Date('2026-12-05T10:00:00.000Z')
    const ergebnis = await exportiereInstanzdatenInOrdner({
      library: LIBRARY, bereiche: ['verbrauch'], quellProvider: null, zielOrdnerId: 'ziel-1', jetzt,
      zielProvider: { uploadFile: async (ordner, file) => { uploads.push({ ordner, name: file.name, text: await file.text() }); return {} as never } },
    })
    expect(ergebnis.datei).toBe(instanzdatenDateiName('lib-1', jetzt))
    expect(ergebnis.datei).toBe('instanzdaten-lib-1-20261205T100000Z.jsonl')
    expect(uploads).toHaveLength(1)
    expect(uploads[0].ordner).toBe('ziel-1')
    expect(ergebnis.bytes).toBe(Buffer.byteLength(uploads[0].text, 'utf8'))
    expect(leseInstanzdaten(uploads[0].text).zeilen).toHaveLength(1)
  })
})
