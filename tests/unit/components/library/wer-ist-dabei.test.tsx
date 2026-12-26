// @vitest-environment jsdom
/** „5 dabei“ im Kopf (Owner 26.12.2026): Fremde fragen nicht einmal; der Rest folgt der Antwort des Servers. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { t as uebersetze } from '@ks/i18n'

const h = vi.hoisted(() => ({ role: 'reader', multipleUsers: true }))
vi.mock('@ks/i18n/react', () => ({ useTranslation: () => ({ t: (k: string, p?: Record<string, string | number>) => uebersetze('de', k, p), locale: 'de' }) }))
vi.mock('@ks/module-explorer/react', () => ({ useLibraryRole: () => ({ role: h.role, isLoading: false }) }))
vi.mock('@/lib/auth/client', () => ({ useAuthCapabilities: () => ({ multipleUsers: h.multipleUsers }) }))

import { initialen } from '@/components/library/dabei/initialen'
import { WerIstDabei } from '@/components/library/dabei/wer-ist-dabei'

const netz = vi.fn()
const ona = { name: 'Ona Owner', rolle: 'owner', begleitet: false, eingeladenVon: null, ich: false }
const gast = { name: null, rolle: 'reader', begleitet: false, eingeladenVon: { name: 'Ona Owner' }, ich: true }
const offen = { name: null, adresse: 'neu@example.org', rolle: 'co-creator', eingeladenVon: { name: 'Ona Owner' }, seit: '2026-01-01T00:00:00Z', einladungId: 'e-1' }
const antworte = (status: number, body: object) => netz.mockResolvedValue({ ok: status < 400, status, json: async () => body })
const zeige = () => render(<QueryClientProvider client={new QueryClient()}><WerIstDabei libraryId="l1" /></QueryClientProvider>)

beforeEach(() => { h.role = 'reader'; h.multipleUsers = true; netz.mockReset(); vi.stubGlobal('fetch', netz) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('WerIstDabei', () => {
  it.each([['anonymous', true], ['guest', true], ['owner', false]])('%s (mehrere Nutzer: %s): keine Anfrage, keine Anzeige', (role, multipleUsers) => {
    h.role = role; h.multipleUsers = multipleUsers
    expect(zeige().container.textContent).toBe('')
    expect(netz).not.toHaveBeenCalled()
  })

  it('sagt der Server 404, bleibt der Kopf leer', async () => {
    antworte(404, { error: 'Bibliothek nicht gefunden' })
    const { container } = zeige()
    await waitFor(() => expect(netz).toHaveBeenCalled())
    await waitFor(() => expect(container.textContent).toBe(''))
  })

  it('Gast: Anzahl, Namen und wer eingeladen hat; kein Einladen', async () => {
    antworte(200, { personen: [ona, gast], offen: null, darfEinladen: false })
    zeige()
    fireEvent.click(await screen.findByRole('button', { name: 'Wer ist dabei? 2 dabei' }))
    expect(await screen.findByText('Person ohne Namen')).toBeTruthy()
    expect(screen.getByText('liest mit (Gast) · eingeladen von Ona Owner')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Einladen' })).toBeNull()
  })

  it('führt zu „Wer hat Zugriff?“ derselben Library', async () => {
    antworte(200, { personen: [ona, gast], offen: null, darfEinladen: false })
    zeige()
    fireEvent.click(await screen.findByRole('button', { name: /2 dabei/ }))
    expect((await screen.findByRole('link', { name: 'Wer hat Zugriff?' })).getAttribute('href')).toBe('/library/zugriff?library=l1')
  })

  it('wer einladen darf, sieht offene Einladungen und zieht die eigene zurück', async () => {
    h.role = 'co-creator'
    antworte(200, { personen: [ona], offen: [offen], darfEinladen: true })
    zeige()
    fireEvent.click(await screen.findByRole('button', { name: /1 dabei/ }))
    expect(await screen.findByText('neu@example.org')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Einladen' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Zurückziehen' }))
    expect(await screen.findByText('Einladung an neu@example.org zurückziehen?')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Zurückziehen' }).at(-1)!)
    await waitFor(() => expect(netz).toHaveBeenCalledWith('/api/libraries/l1/invites/e-1', expect.objectContaining({ method: 'DELETE' })))
  })

  it('Initialen kommen nur aus dem Namen', () => {
    expect([initialen('Ona Maria Owner'), initialen('ona'), initialen(null)]).toEqual(['OO', 'O', '?'])
  })
})
