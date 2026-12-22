/**
 * @fileoverview BR7: `uebergibFamilieAlsPerson` — Rechte zuerst, Protokoll in
 * BEIDEN Libraries, eine Ablehnung nur in der Herkunft. Ablauf und Rechte
 * sind gemockt (eigene Tests: transfer-family, uebergabe-rechte).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  protokoll: [] as Array<Record<string, unknown>>,
  rechte: vi.fn(),
  uebergib: vi.fn(),
  aufnehmen: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/repositories/aktions-protokoll-repo', () => ({
  MAX_BEGRUENDUNG: 500,
  protokolliereAktion: async (eintrag: Record<string, unknown>) => { h.protokoll.push(eintrag) },
}))
vi.mock('@/lib/uebergabe/uebergabe-rechte', () => ({ pruefeUebergabeRechte: h.rechte }))
vi.mock('@/lib/uebergabe/uebergabe-ports', () => ({ bauePorts: () => ({}) }))
vi.mock('@/lib/uebergabe/kopie-aufnehmen', () => ({ nimmKopieAuf: h.aufnehmen }))
vi.mock('@/lib/shadow-twin/transfer-family', () => ({ uebergibFamilie: h.uebergib }))
vi.mock('@/lib/mcp/tool-shared', () => ({ requireProvider: async () => ({}) }))
vi.mock('@/lib/mcp/resolve-folder', () => ({
  resolveItemByPath: async () => ({ id: 'quelle-1' }),
  resolveFolderIdByPath: async () => 'ordner-1',
}))
vi.mock('@/lib/services/library-service', () => ({
  LibraryService: { getInstance: () => ({ getUserLibraries: async () => [{ id: 'ich', label: 'Ich-Raum' }] }) },
}))

import { uebergibFamilieAlsPerson, type UebergabeAuftrag } from '@/lib/uebergabe/familie-uebergeben-service'

const AUFTRAG: UebergabeAuftrag = {
  userEmail: 'tn@example.org', vonLibraryId: 'ich', sourceId: 'quelle-1', nachLibraryId: 'wir', nachOrdnerId: 'root',
  herkunft: 'behalten', vorschau: false, aufnehmen: false, begruendung: 'Interview fuer die Gruppe', kanal: 'app',
}

beforeEach(() => {
  h.protokoll.length = 0
  h.rechte.mockReset()
  h.uebergib.mockReset()
  h.rechte.mockResolvedValue({ von: { id: 'ich', label: 'Ich-Raum' }, nach: { id: 'wir', label: 'Wir-Raum' } })
  h.uebergib.mockResolvedValue({ plan: {}, vorschau: false, schritte: [], neueSourceId: 'neu-1', offen: [] })
})

describe('uebergibFamilieAlsPerson', () => {
  it('Kopie: ein Eintrag in jeder Library, mit Kanal und Begruendung', async () => {
    const antwort = await uebergibFamilieAlsPerson(AUFTRAG)
    expect(antwort.neueSourceId).toBe('neu-1')
    expect(h.protokoll.map((p) => [p.libraryId, p.werkzeug, p.kanal, p.status])).toEqual([
      ['wir', 'familie_uebergeben', 'app', 'ok'],
      ['ich', 'familie_uebergeben', 'app', 'ok'],
    ])
    expect(h.uebergib.mock.calls[0][0]).toMatchObject({ herkunft: 'behalten', zielOrdnerId: 'root', sourceId: 'quelle-1' })
  })

  it('Ablehnung: nur in der Herkunft protokolliert, der Ablauf laeuft nicht', async () => {
    h.rechte.mockRejectedValue(new Error('braucht in der Library wir die Stufe „mitgestalten“'))
    await expect(uebergibFamilieAlsPerson(AUFTRAG)).rejects.toThrow('mitgestalten')
    expect(h.protokoll.map((p) => [p.libraryId, p.status])).toEqual([['ich', 'fehler']])
    expect(h.uebergib).not.toHaveBeenCalled()
  })

  it('Eingaben: genau eine Quelle und genau ein Ziel-Ordner, sonst kein Rechte-Aufruf', async () => {
    await expect(uebergibFamilieAlsPerson({ ...AUFTRAG, quellPfad: 'a.m4a' })).rejects.toThrow('sourceId ODER quellPfad')
    await expect(uebergibFamilieAlsPerson({ ...AUFTRAG, nachOrdnerPfad: 'x' })).rejects.toThrow('nachOrdnerId ODER nachOrdnerPfad')
    expect(h.rechte).not.toHaveBeenCalled()
  })

  it('geteilte Ziel-Library: Verweis ohne @-Adresse (kein Slug), Hinweis nennt den Index-Schritt', async () => {
    const antwort = await uebergibFamilieAlsPerson(AUFTRAG)
    expect(antwort.hinweis).toMatch(/index_aktualisieren.*Prozessbegleitung/)
  })

  it('P3: aufnehmen ohne Sprache wird abgelehnt, bevor etwas geschieht', async () => {
    await expect(uebergibFamilieAlsPerson({ ...AUFTRAG, aufnehmen: true })).rejects.toThrow('aufnehmen braucht die Sprache')
    expect(h.rechte).not.toHaveBeenCalled()
  })

  it('P3: aufnehmen mit Sprache nimmt genau die neue Kopie auf; ohne aufnehmen kein Aufruf', async () => {
    h.aufnehmen.mockResolvedValue({ status: 'gestartet', jobId: 'j1', vorlage: 'interview-de', sprache: 'de' })
    const mit = await uebergibFamilieAlsPerson({ ...AUFTRAG, aufnehmen: true, sprache: 'de' })
    expect(mit.aufnahme).toEqual({ status: 'gestartet', jobId: 'j1', vorlage: 'interview-de', sprache: 'de' })
    expect(h.aufnehmen).toHaveBeenCalledWith(expect.objectContaining({ nachLibraryId: 'wir', zielOrdnerId: 'root', sprache: 'de' }))
    h.aufnehmen.mockClear()
    const ohne = await uebergibFamilieAlsPerson(AUFTRAG)
    expect(ohne.aufnahme).toBeUndefined()
    expect(h.aufnehmen).not.toHaveBeenCalled()
  })
})
