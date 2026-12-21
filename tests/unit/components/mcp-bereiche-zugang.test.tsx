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
  keys = [{ id: 'a'.repeat(16), label: 'Alter Konnektor', umfang: 'voll', bereiche: ['nachschlagen'], bereicheGesetzt: true, createdAt: '2026-12-01T00:00:00Z' }]
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    aufrufe.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : null })
    const json = (daten: unknown) => new Response(JSON.stringify(daten), { status: 200, headers: { 'Content-Type': 'application/json' } })
    if (url === '/api/account/mcp-key/bereiche') return json(KATALOG)
    if (url === '/api/account/mcp-key' && method === 'GET') return json({ keys })
    if (url === '/api/account/mcp-key' && method === 'POST') {
      return json({ serverUrl: 'https://ks.test/api/mcp/mcp', headerName: 'Authorization', headerValue: 'Bearer x' })
    }
    if (url.startsWith('/api/account/mcp-key/') && method === 'PATCH') return json({ geaendert: true })
    throw new Error(`unerwartet: ${method} ${url}`)
  }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Mein Zugang: Aufgabenbereiche', () => {
  it('neuer Schluessel mit der Vorgabe Redaktion, ohne Werkzeugnamen', async () => {
    render(<McpBridgeSection />)
    const knopf = await screen.findByRole('button', { name: 'Zugangsdaten für Konnektor erzeugen' })
    expect(screen.getByRole('button', { name: 'Redaktion' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Alles' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('checkbox', { name: 'Entfernen' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByRole('checkbox', { name: 'Nachschlagen' }).hasAttribute('disabled')).toBe(true)
    await userEvent.click(knopf)
    await waitFor(() => expect(aufrufe.some((a) => a.method === 'POST')).toBe(true))
    const post = aufrufe.find((a) => a.method === 'POST')
    expect(post?.body).toEqual({ label: 'Claude-Konnektor', umfang: 'voll', bereiche: ['nachschlagen', 'aufnehmen', 'ordnen', 'veroeffentlichen'] })
  })

  it('Entfernen einschalten zeigt den Warnsatz', async () => {
    render(<McpBridgeSection />)
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Entfernen' }))
    expect(screen.getByText(/nicht oder nur schwer rückgängig/, { selector: 'p.text-destructive' })).toBeTruthy()
  })

  it('Bereiche eines bestehenden Schluessels aendern, ohne neuen Schluessel', async () => {
    render(<McpBridgeSection />)
    expect(await screen.findByText(/Bereiche: Nur lesen/)).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Bereiche ändern' }))
    // Zwei Auswahlen auf der Seite: zuerst die des Schluessels in der Liste.
    await userEvent.click(screen.getAllByRole('button', { name: 'Redaktion' })[0])
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await waitFor(() => expect(aufrufe.some((a) => a.method === 'PATCH')).toBe(true))
    const patch = aufrufe.find((a) => a.method === 'PATCH')
    expect(patch?.url).toBe(`/api/account/mcp-key/${'a'.repeat(16)}`)
    expect(patch?.body).toEqual({ bereiche: ['nachschlagen', 'aufnehmen', 'ordnen', 'veroeffentlichen'] })
    expect(aufrufe.some((a) => a.method === 'POST')).toBe(false)
  })
})
