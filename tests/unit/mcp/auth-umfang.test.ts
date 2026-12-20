/**
 * @fileoverview Unit-Tests: Umfang der Schluessel an Bruecke und Beleg-Adresse (Weg B, 06.12.2026).
 *
 * Kern: ein Beleg-Schluessel kommt an der Beleg-Adresse durch, an der Bruecke
 * nicht (403 statt 401); volle Schluessel und der Legacy-Env-Key gehen ueberall.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

const inhaber = new Map<string, { userEmail: string; umfang: 'voll' | 'belege'; bereiche: string[] }>()
vi.mock('@/lib/mcp/account-key-service', () => ({
  resolveMcpAccountKey: async (token: string) => inhaber.get(token) ?? null,
}))

import { checkMcpRequestAuthWithAccountKeys } from '@/lib/mcp/auth'
import { BEREICH_IDS } from '@/lib/mcp/werkzeug-bereiche'

const BRUECKE = ['voll'] as const
const BELEG_ADRESSE = ['voll', 'belege'] as const

function anfrage(token: string): Request {
  return new Request('https://ks.example.org/api/mcp/mcp', { headers: { authorization: `Bearer ${token}` } })
}

beforeEach(() => {
  inhaber.clear()
  inhaber.set('beleg-key', { userEmail: 'owner@example.org', umfang: 'belege', bereiche: [] })
  inhaber.set('voll-key', { userEmail: 'owner@example.org', umfang: 'voll', bereiche: ['nachschlagen'] })
  process.env.MCP_API_KEY = 'env-key'
  process.env.MCP_USER_EMAIL = 'pilot@example.org'
})

describe('Umfang der Schluessel', () => {
  it('Beleg-Schluessel: an der Bruecke abgelehnt (scope_denied), an der Beleg-Adresse ok', async () => {
    expect(await checkMcpRequestAuthWithAccountKeys(anfrage('beleg-key'), BRUECKE)).toEqual({ ok: false, reason: 'scope_denied' })
    expect(await checkMcpRequestAuthWithAccountKeys(anfrage('beleg-key'), BELEG_ADRESSE)).toEqual({
      ok: true, userEmail: 'owner@example.org', umfang: 'belege', bereiche: [],
    })
  })

  it('voller Schluessel und Legacy-Env-Key gelten an beiden Adressen', async () => {
    for (const erlaubt of [BRUECKE, BELEG_ADRESSE]) {
      expect(await checkMcpRequestAuthWithAccountKeys(anfrage('voll-key'), erlaubt)).toMatchObject({ ok: true, umfang: 'voll', bereiche: ['nachschlagen'] })
      expect(await checkMcpRequestAuthWithAccountKeys(anfrage('env-key'), erlaubt)).toEqual({
        ok: true, userEmail: 'pilot@example.org', umfang: 'voll', bereiche: [...BEREICH_IDS],
      })
    }
  })

  it('unbekannter Schluessel bleibt invalid_token, nicht scope_denied', async () => {
    expect(await checkMcpRequestAuthWithAccountKeys(anfrage('falsch'), BELEG_ADRESSE)).toEqual({ ok: false, reason: 'invalid_token' })
  })
})
