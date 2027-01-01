// @vitest-environment jsdom
/**
 * @fileoverview Abnahme BR3: In „Mein Zugang“ entsteht ein Schluessel
 * „Redaktion“, ohne dass jemand einen Werkzeugnamen kennt; „Entfernen“ ist
 * aus und warnt, sobald es an ist; Bereiche eines Schluessels aendern sich
 * ueber PATCH.
 */
import * as React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { McpBridgeSection } from '@/components/settings/account/mcp-bridge-section'
import { bereichsKatalog } from '@/lib/mcp/bereichs-katalog'

const KATALOG = bereichsKatalog()
const aufrufe: { url: string; method: string; body: unknown }[] = []
let keys: unknown[] = []

beforeEach(() => {
  aufrufe.length = 0
  keys = [{ id: 'a'.repeat(16), label: 'Alter Konnektor', umfang: 'voll', bereiche: ['nachschlagen'], bereicheGesetzt: true, createdAt: '2026-12-01T00:00:00Z', zuletztVerwendetAt: '2026-12-30T09:15:00Z' }]
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    aufrufe.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : null })
    const json = (daten: unknown) => new Response(JSON.stringify(daten), { status: 200, headers: { 'Content-Type': 'application/json' } })
    if (url === '/api/account/mcp-key/bereiche') return json(KATALOG)
    if (url === '/api/account/mcp-key' && method === 'GET') return json({ keys })
    if (url === '/api/account/mcp-key' && method === 'POST') {
      return json({ serverUrl: 'https://ks.test/api/mcp/mcp', headerName: 'Authorization', headerValue: 'Bearer x' })
    }
    if (url === '/api/account/mcp-plugin' && method === 'POST') return new Response('zip')
    if (url.startsWith('/api/account/mcp-key/') && method === 'PATCH') return json({ geaendert: true })
    throw new Error(`unerwartet: ${method} ${url}`)
  }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function oeffneDialog() {
  render(<McpBridgeSection />)
  const knopf = await screen.findByRole('button', { name: 'Neue Verbindung' })
  await waitFor(() => expect(knopf.hasAttribute('disabled')).toBe(false))
  await userEvent.click(knopf)
}

describe('Mein Zugang: Aufgabenbereiche', () => {
  it('Seite zeigt nur die Liste mit „Zuletzt verwendet“; Rechte erst im Dialog, kein Schluessel beim Oeffnen', async () => {
    render(<McpBridgeSection />)
    expect(await screen.findByText(/Zuletzt verwendet: 30\.12\.2026/)).toBeTruthy()
    expect(screen.queryByRole('checkbox', { name: 'Entfernen' })).toBeNull()
    cleanup()
    await oeffneDialog()
    expect(screen.getByRole('checkbox', { name: 'Entfernen' })).toBeTruthy()
    expect(aufrufe.some((a) => a.method === 'POST')).toBe(false)
  })

  it('Beleg-Schluessel fragt nicht nach Rechten', async () => {
    await oeffneDialog()
    await userEvent.click(screen.getByRole('button', { name: 'Nur Sitzungsbelege' }))
    expect(screen.queryByRole('checkbox', { name: 'Entfernen' })).toBeNull()
  })

  it('Plugin: laedt das Archiv mit Name und Rechten ueber mcp-plugin', async () => {
    const ablage = vi.fn(() => 'blob:x')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: ablage, revokeObjectURL: vi.fn() }))
    await oeffneDialog()
    await userEvent.click(screen.getByRole('button', { name: 'Plugin-Datei' }))
    await userEvent.click(screen.getByRole('button', { name: 'Plugin herunterladen' }))
    await waitFor(() => expect(ablage).toHaveBeenCalledTimes(1))
    expect(aufrufe.find((a) => a.url === '/api/account/mcp-plugin')?.body).toMatchObject({ label: 'Claude-Plugin' })
  })

  it('neuer Schluessel mit der Vorgabe Redaktion, ohne Werkzeugnamen', async () => {
    await oeffneDialog()
    const knopf = screen.getByRole('button', { name: 'Schlüssel erzeugen' })
    expect(screen.getByRole('button', { name: 'Redaktion' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Alles' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('checkbox', { name: 'Entfernen' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByRole('checkbox', { name: 'Nachschlagen' }).hasAttribute('disabled')).toBe(true)
    await userEvent.click(knopf)
    await waitFor(() => expect(aufrufe.some((a) => a.method === 'POST')).toBe(true))
    const post = aufrufe.find((a) => a.method === 'POST')
    expect(await screen.findByText('Bearer x')).toBeTruthy()
    expect(post?.body).toEqual({ label: 'Claude-Konnektor', umfang: 'voll', bereiche: ['nachschlagen', 'aufnehmen', 'ordnen', 'veroeffentlichen'] })
  })

  it('Entfernen einschalten zeigt den Warnsatz', async () => {
    await oeffneDialog()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Entfernen' }))
    expect(screen.getByText(/nicht oder nur schwer rückgängig/, { selector: 'p.text-destructive' })).toBeTruthy()
  })

  it('Bereiche eines bestehenden Schluessels aendern, ohne neuen Schluessel', async () => {
    render(<McpBridgeSection />)
    expect(await screen.findByText(/Bereiche: Nur lesen/)).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Bereiche ändern' }))
    await userEvent.click(screen.getByRole('button', { name: 'Redaktion' }))
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await waitFor(() => expect(aufrufe.some((a) => a.method === 'PATCH')).toBe(true))
    const patch = aufrufe.find((a) => a.method === 'PATCH')
    expect(patch?.url).toBe(`/api/account/mcp-key/${'a'.repeat(16)}`)
    expect(patch?.body).toEqual({ bereiche: ['nachschlagen', 'aufnehmen', 'ordnen', 'veroeffentlichen'] })
    expect(aufrufe.some((a) => a.method === 'POST')).toBe(false)
  })
})
