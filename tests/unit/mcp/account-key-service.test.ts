/**
 * @fileoverview Unit-Tests: mehrere MCP-Account-Keys pro Konto.
 *
 * Kern: ein neuer Key laesst bestehende gueltig, Widerruf trifft genau einen,
 * fremde Konten sind nicht erreichbar. Das Repo ist durch einen Speicher im
 * Arbeitsspeicher ersetzt.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

interface StoredKey { userEmail: string; keyHash: string; label?: string; umfang?: 'voll' | 'belege'; bereiche?: string[]; createdAt: string; updatedAt: string }
const store: StoredKey[] = []

vi.mock('@/lib/repositories/mcp-keys-repo', () => ({
  insertMcpAccountKey: async (args: { userEmail: string; keyHash: string; label: string; umfang: 'voll' | 'belege'; bereiche?: string[] }) => {
    store.push({ ...args, createdAt: `2026-01-01T00:00:0${store.length}Z`, updatedAt: '' })
  },
  updateMcpAccountKeyBereiche: async (userEmail: string, keyHash: string, bereiche: string[]) => {
    const doc = store.find((d) => d.userEmail === userEmail && d.keyHash === keyHash)
    if (!doc) return false
    doc.bereiche = bereiche
    return true
  },
  listMcpAccountKeyDocs: async (userEmail: string) => store.filter((doc) => doc.userEmail === userEmail),
  findMcpAccountKeyDoc: async (userEmail: string, keyHash: string) =>
    store.find((doc) => doc.userEmail === userEmail && doc.keyHash === keyHash) ?? null,
  deleteMcpAccountKey: async (userEmail: string, keyHash: string) => {
    const index = store.findIndex((doc) => doc.userEmail === userEmail && doc.keyHash === keyHash)
    if (index < 0) return false
    store.splice(index, 1)
    return true
  },
}))

import { sha256Hex } from '@/lib/mcp/account-key'
import { BEREICH_IDS } from '@/lib/mcp/werkzeug-bereiche'
import {
  setMcpAccountKeyBereiche,
  createMcpAccountKey,
  listMcpAccountKeys,
  MAX_MCP_KEYS_PER_ACCOUNT,
  normalizeMcpKeyLabel,
  normalizeMcpKeyUmfang,
  resolveMcpAccountKey,
  revokeMcpAccountKey,
} from '@/lib/mcp/account-key-service'

const OWNER = 'owner@example.org'
const OTHER = 'cocreator@example.org'
const ALLE = [...BEREICH_IDS]
const VOLL = { userEmail: OWNER, umfang: 'voll', bereiche: ALLE }

beforeEach(() => {
  store.length = 0
  process.env.MCP_API_KEY = 'test-secret-123'
})

describe('mehrere Keys pro Konto', () => {
  it('ein zweiter Key laesst den ersten gueltig (Erweiterung + Konnektor zugleich)', async () => {
    const desktop = await createMcpAccountKey(OWNER, 'Windows-PC', 'voll', ALLE)
    const mobile = await createMcpAccountKey(OWNER, 'Claude-Konnektor', 'voll', ALLE)
    expect(desktop).not.toBe(mobile)
    expect(await resolveMcpAccountKey(desktop)).toMatchObject(VOLL)
    expect(await resolveMcpAccountKey(mobile)).toMatchObject(VOLL)
  })

  it('Widerruf trifft genau einen Key', async () => {
    const desktop = await createMcpAccountKey(OWNER, 'Windows-PC', 'voll', ALLE)
    const mobile = await createMcpAccountKey(OWNER, 'Claude-Konnektor', 'voll', ALLE)
    const [first] = await listMcpAccountKeys(OWNER)
    expect(first.label).toBe('Windows-PC')
    expect(await revokeMcpAccountKey(OWNER, first.id)).toBe(true)
    expect(await resolveMcpAccountKey(desktop)).toBeNull()
    expect(await resolveMcpAccountKey(mobile)).toMatchObject(VOLL)
  })

  it('ein Konto kann Keys eines anderen Kontos weder sehen noch widerrufen', async () => {
    const key = await createMcpAccountKey(OWNER, 'Windows-PC', 'voll', ALLE)
    const [info] = await listMcpAccountKeys(OWNER)
    expect(await listMcpAccountKeys(OTHER)).toEqual([])
    expect(await revokeMcpAccountKey(OTHER, info.id)).toBe(false)
    expect(await resolveMcpAccountKey(key)).toMatchObject(VOLL)
  })

  it('die Liste enthaelt kein Key-Material, nur Kennung, Name und Zeitpunkt', async () => {
    const key = await createMcpAccountKey(OWNER, '  Büro   PC ', 'voll', ALLE)
    const [info] = await listMcpAccountKeys(OWNER)
    expect(Object.keys(info).sort()).toEqual(['bereiche', 'bereicheGesetzt', 'createdAt', 'id', 'label', 'umfang', 'zuletztVerwendetAt'])
    expect(info.label).toBe('Büro PC')
    expect((await sha256Hex(key)).startsWith(info.id)).toBe(true)
    expect(info.id).toHaveLength(16)
  })

  it('Alt-Eintrag ohne Namen gilt weiter und ist widerrufbar', async () => {
    const key = await createMcpAccountKey(OWNER, 'wird entfernt', 'voll', ALLE)
    delete store[0].label
    delete store[0].umfang
    const [info] = await listMcpAccountKeys(OWNER)
    expect(info.label).toBeNull()
    expect(info.umfang).toBe('voll')
    expect(await resolveMcpAccountKey(key)).toMatchObject(VOLL)
    expect(await revokeMcpAccountKey(OWNER, info.id)).toBe(true)
  })

  it('Obergrenze je Konto: der naechste Key wird abgelehnt, nicht still ersetzt', async () => {
    for (let i = 0; i < MAX_MCP_KEYS_PER_ACCOUNT; i += 1) await createMcpAccountKey(OWNER, `Gerät ${i}`, 'voll', ALLE)
    await expect(createMcpAccountKey(OWNER, 'eins zu viel', 'voll', ALLE)).rejects.toThrow('Höchstens')
    expect(store).toHaveLength(MAX_MCP_KEYS_PER_ACCOUNT)
  })

  it('Name ist Pflicht; ungueltige Kennung wird abgelehnt', async () => {
    expect(() => normalizeMcpKeyLabel('   ')).toThrow('fehlt')
    expect(() => normalizeMcpKeyLabel(undefined)).toThrow('fehlt')
    expect(() => normalizeMcpKeyLabel('x'.repeat(61))).toThrow('zu lang')
    await expect(createMcpAccountKey(OWNER, '', 'voll', ALLE)).rejects.toThrow('fehlt')
    await expect(revokeMcpAccountKey(OWNER, 'nicht-hex')).rejects.toThrow('Kennung')
  })
})

describe('Umfang: Beleg-Schluessel (Weg B, 06.12.2026)', () => {
  it('ein Beleg-Schluessel loest mit Umfang belege auf, ein voller bleibt voll', async () => {
    const beleg = await createMcpAccountKey(OWNER, 'Cloud-Sitzungen', 'belege')
    const voll = await createMcpAccountKey(OWNER, 'Konnektor', 'voll', ALLE)
    expect(await resolveMcpAccountKey(beleg)).toMatchObject({ userEmail: OWNER, umfang: 'belege', bereiche: [] })
    expect(await resolveMcpAccountKey(voll)).toMatchObject(VOLL)
    expect((await listMcpAccountKeys(OWNER)).map((k) => k.umfang)).toEqual(['belege', 'voll'])
  })

  it('ohne oder mit unbekanntem Umfang entsteht kein Schluessel (kein stiller Vollzugriff)', async () => {
    expect(() => normalizeMcpKeyUmfang(undefined)).toThrow('Umfang')
    await expect(createMcpAccountKey(OWNER, 'x', 'admin')).rejects.toThrow('Umfang')
    expect(store).toHaveLength(0)
  })
})

describe('Bereiche am Schluessel (BR2)', () => {
  it('ohne Angabe: kein neuer voller Schluessel (Pflicht seit BR3); Bestand ohne Feld = alle', async () => {
    await expect(createMcpAccountKey(OWNER, 'Neu', 'voll')).rejects.toThrow('Bereiche fehlen')
    const key = await createMcpAccountKey(OWNER, 'Alt', 'voll', ['nachschlagen'])
    delete store[0].bereiche
    expect(await resolveMcpAccountKey(key)).toMatchObject(VOLL)
    expect((await listMcpAccountKeys(OWNER))[0]).toMatchObject({ bereicheGesetzt: false })
  })

  it('mit Auswahl: gespeichert, geordnet, beim Aufloesen dabei', async () => {
    const key = await createMcpAccountKey(OWNER, 'Lesen', 'voll', ['nachschlagen'])
    expect(await resolveMcpAccountKey(key)).toMatchObject({ userEmail: OWNER, umfang: 'voll', bereiche: ['nachschlagen'] })
    expect((await listMcpAccountKeys(OWNER))[0]).toMatchObject({ bereiche: ['nachschlagen'], bereicheGesetzt: true })
  })

  it('ungueltige Auswahl und Bereiche am Beleg-Schluessel werden abgelehnt', async () => {
    await expect(createMcpAccountKey(OWNER, 'x', 'voll', ['aufnehmen'])).rejects.toThrow('Pflicht')
    await expect(createMcpAccountKey(OWNER, 'x', 'voll', ['zaubern'])).rejects.toThrow('Unbekannte Bereiche')
    await expect(createMcpAccountKey(OWNER, 'x', 'belege', ['nachschlagen'])).rejects.toThrow('Beleg-Schlüssel')
    expect(store).toHaveLength(0)
  })
})

describe('Bereiche nachtraeglich aendern (BR3)', () => {
  it('derselbe Schluessel bekommt neue Bereiche, wirkt beim naechsten Aufloesen', async () => {
    const key = await createMcpAccountKey(OWNER, 'Konnektor', 'voll', ['nachschlagen'])
    const [info] = await listMcpAccountKeys(OWNER)
    expect(await setMcpAccountKeyBereiche(OWNER, info.id, ['veroeffentlichen', 'nachschlagen'])).toBe(true)
    expect(await resolveMcpAccountKey(key)).toMatchObject({ bereiche: ['nachschlagen', 'veroeffentlichen'] })
  })

  it('fremdes Konto, Beleg-Schluessel und ungueltige Auswahl', async () => {
    await createMcpAccountKey(OWNER, 'Konnektor', 'voll', ['nachschlagen'])
    await createMcpAccountKey(OWNER, 'Cloud', 'belege')
    const [voll, beleg] = await listMcpAccountKeys(OWNER)
    expect(await setMcpAccountKeyBereiche(OTHER, voll.id, ['nachschlagen'])).toBe(false)
    await expect(setMcpAccountKeyBereiche(OWNER, beleg.id, ['nachschlagen'])).rejects.toThrow('Beleg-Schlüssel')
    await expect(setMcpAccountKeyBereiche(OWNER, voll.id, [])).rejects.toThrow('Bereiche fehlen')
    await expect(setMcpAccountKeyBereiche(OWNER, 'xyz', ['nachschlagen'])).rejects.toThrow('Kennung')
  })
})
