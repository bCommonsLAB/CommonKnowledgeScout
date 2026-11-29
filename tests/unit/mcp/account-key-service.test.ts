/**
 * @fileoverview Unit-Tests: mehrere MCP-Account-Keys pro Konto.
 *
 * Kern: ein neuer Key laesst bestehende gueltig, Widerruf trifft genau einen,
 * fremde Konten sind nicht erreichbar. Das Repo ist durch einen Speicher im
 * Arbeitsspeicher ersetzt.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

interface StoredKey { userEmail: string; keyHash: string; label?: string; createdAt: string; updatedAt: string }
const store: StoredKey[] = []

vi.mock('@/lib/repositories/mcp-keys-repo', () => ({
  insertMcpAccountKey: async (args: { userEmail: string; keyHash: string; label: string }) => {
    store.push({ ...args, createdAt: `2026-01-01T00:00:0${store.length}Z`, updatedAt: '' })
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
import {
  createMcpAccountKey,
  listMcpAccountKeys,
  MAX_MCP_KEYS_PER_ACCOUNT,
  normalizeMcpKeyLabel,
  resolveMcpAccountKey,
  revokeMcpAccountKey,
} from '@/lib/mcp/account-key-service'

const OWNER = 'owner@example.org'
const OTHER = 'cocreator@example.org'

beforeEach(() => {
  store.length = 0
  process.env.MCP_API_KEY = 'test-secret-123'
})

describe('mehrere Keys pro Konto', () => {
  it('ein zweiter Key laesst den ersten gueltig (Erweiterung + Konnektor zugleich)', async () => {
    const desktop = await createMcpAccountKey(OWNER, 'Windows-PC')
    const mobile = await createMcpAccountKey(OWNER, 'Claude-Konnektor')
    expect(desktop).not.toBe(mobile)
    expect(await resolveMcpAccountKey(desktop)).toBe(OWNER)
    expect(await resolveMcpAccountKey(mobile)).toBe(OWNER)
  })

  it('Widerruf trifft genau einen Key', async () => {
    const desktop = await createMcpAccountKey(OWNER, 'Windows-PC')
    const mobile = await createMcpAccountKey(OWNER, 'Claude-Konnektor')
    const [first] = await listMcpAccountKeys(OWNER)
    expect(first.label).toBe('Windows-PC')
    expect(await revokeMcpAccountKey(OWNER, first.id)).toBe(true)
    expect(await resolveMcpAccountKey(desktop)).toBeNull()
    expect(await resolveMcpAccountKey(mobile)).toBe(OWNER)
  })

  it('ein Konto kann Keys eines anderen Kontos weder sehen noch widerrufen', async () => {
    const key = await createMcpAccountKey(OWNER, 'Windows-PC')
    const [info] = await listMcpAccountKeys(OWNER)
    expect(await listMcpAccountKeys(OTHER)).toEqual([])
    expect(await revokeMcpAccountKey(OTHER, info.id)).toBe(false)
    expect(await resolveMcpAccountKey(key)).toBe(OWNER)
  })

  it('die Liste enthaelt kein Key-Material, nur Kennung, Name und Zeitpunkt', async () => {
    const key = await createMcpAccountKey(OWNER, '  Büro   PC ')
    const [info] = await listMcpAccountKeys(OWNER)
    expect(Object.keys(info).sort()).toEqual(['createdAt', 'id', 'label'])
    expect(info.label).toBe('Büro PC')
    expect((await sha256Hex(key)).startsWith(info.id)).toBe(true)
    expect(info.id).toHaveLength(16)
  })

  it('Alt-Eintrag ohne Namen gilt weiter und ist widerrufbar', async () => {
    const key = await createMcpAccountKey(OWNER, 'wird entfernt')
    delete store[0].label
    const [info] = await listMcpAccountKeys(OWNER)
    expect(info.label).toBeNull()
    expect(await resolveMcpAccountKey(key)).toBe(OWNER)
    expect(await revokeMcpAccountKey(OWNER, info.id)).toBe(true)
  })

  it('Obergrenze je Konto: der naechste Key wird abgelehnt, nicht still ersetzt', async () => {
    for (let i = 0; i < MAX_MCP_KEYS_PER_ACCOUNT; i += 1) await createMcpAccountKey(OWNER, `Gerät ${i}`)
    await expect(createMcpAccountKey(OWNER, 'eins zu viel')).rejects.toThrow('Höchstens')
    expect(store).toHaveLength(MAX_MCP_KEYS_PER_ACCOUNT)
  })

  it('Name ist Pflicht; ungueltige Kennung wird abgelehnt', async () => {
    expect(() => normalizeMcpKeyLabel('   ')).toThrow('fehlt')
    expect(() => normalizeMcpKeyLabel(undefined)).toThrow('fehlt')
    expect(() => normalizeMcpKeyLabel('x'.repeat(61))).toThrow('zu lang')
    await expect(createMcpAccountKey(OWNER, '')).rejects.toThrow('fehlt')
    await expect(revokeMcpAccountKey(OWNER, 'nicht-hex')).rejects.toThrow('Kennung')
  })
})
