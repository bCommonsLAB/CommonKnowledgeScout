/**
 * @fileoverview Unit-Tests: Adresse der MCP-Bruecke fuer Erweiterung und Konnektor.
 */

import { describe, it, expect } from 'vitest'
import { appUrlDerAnfrage, belegUploadUrlDerAnfrage, buildBelegUploadUrl, buildMcpServerUrl, mcpServerUrlDerAnfrage } from '@/lib/mcp/server-url'

describe('buildMcpServerUrl', () => {
  it('haengt den Endpunkt an die Basis-Adresse', () => {
    expect(buildMcpServerUrl('https://ks.example.org')).toBe('https://ks.example.org/api/mcp/mcp')
  })

  it('entfernt Schraegstriche am Ende und Leerraum', () => {
    expect(buildMcpServerUrl(' https://ks.example.org// ')).toBe('https://ks.example.org/api/mcp/mcp')
  })

  it('wirft ohne Basis-Adresse statt eine zu raten (no-silent-fallbacks)', () => {
    expect(() => buildMcpServerUrl(undefined)).toThrow(/NEXT_PUBLIC_APP_URL/)
    expect(() => buildMcpServerUrl('   ')).toThrow(/NEXT_PUBLIC_APP_URL/)
  })
})

describe('buildBelegUploadUrl (Weg B)', () => {
  it('nennt die Beleg-Adresse neben der Bruecke und wirft ohne Basis', () => {
    expect(buildBelegUploadUrl('https://ks.example.org/')).toBe('https://ks.example.org/api/mcp/beleg')
    expect(() => buildBelegUploadUrl(undefined)).toThrow(/NEXT_PUBLIC_APP_URL/)
  })
})

describe('Adressen der Tuer dieser Anfrage (mehrere Domaenen, 14.12.2026)', () => {
  it('hinter dem Proxy: Protokoll und Host aus den weitergeleiteten Koepfen', () => {
    const r = new Request('http://intern:3000/api/account/mcp-key', {
      headers: { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'zweite-tuer.example.org', host: 'intern:3000' },
    })
    expect(appUrlDerAnfrage(r)).toBe('https://zweite-tuer.example.org')
    expect(mcpServerUrlDerAnfrage(r)).toBe('https://zweite-tuer.example.org/api/mcp/mcp')
    expect(belegUploadUrlDerAnfrage(r)).toBe('https://zweite-tuer.example.org/api/mcp/beleg')
  })

  it('ohne Proxy: Protokoll und Host der Anfrage selbst', () => {
    expect(mcpServerUrlDerAnfrage(new Request('http://localhost:3000/api/account/mcp-key'))).toBe('http://localhost:3000/api/mcp/mcp')
  })

  it('unbekanntes weitergeleitetes Protokoll gilt nicht', () => {
    const r = new Request('https://ks.example.org/x', { headers: { 'x-forwarded-proto': 'gopher' } })
    expect(appUrlDerAnfrage(r)).toBe('https://ks.example.org')
  })
})
