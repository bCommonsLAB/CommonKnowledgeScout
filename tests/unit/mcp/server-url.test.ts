/**
 * @fileoverview Unit-Tests: Adresse der MCP-Bruecke fuer Erweiterung und Konnektor.
 */

import { describe, it, expect } from 'vitest'
import { buildBelegUploadUrl, buildMcpServerUrl } from '@/lib/mcp/server-url'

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
