// @vitest-environment jsdom
/** Gast-Library in der Oberflaeche (ADR 0017): Wahl beim Anlegen, „Gäste in meinem Speicher“. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Provider, createStore } from 'jotai'

const h = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: h.push }) }))
vi.mock('@ks/ui', async (orig) => ({ ...(await orig<typeof import('@ks/ui')>()), toast: vi.fn() }))

import { CreateLibraryWizard } from '@/components/flows/create-library-wizard'
import { GaesteSection } from '@/components/settings/account/storage-connections/gaeste-section'
import { AuthModeProvider } from '@/lib/auth/mode-context'
import type { GastgeberAnsicht } from '@/types/gast-library'
import type { StorageConnectionSummary } from '@/types/storage-connection'

const netz = vi.fn()
const antworte = (je: (url: string, methode: string) => unknown, status = 200) =>
  netz.mockImplementation(async (url: string, init?: RequestInit) => new Response(JSON.stringify(je(url, init?.method ?? 'GET')), { status }))
const posts = () => netz.mock.calls.filter(([, i]) => i?.method === 'POST').map(([url, i]) => [url, JSON.parse(i.body)])
const huelle = (kind: React.ReactNode) => render(
  <AuthModeProvider mode="clerk"><QueryClientProvider client={new QueryClient()}><Provider store={createStore()}>{kind}</Provider></QueryClientProvider></AuthModeProvider>,
)

beforeEach(() => { vi.clearAllMocks(); netz.mockReset(); vi.stubGlobal('fetch', netz) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('Anlegen', () => {
  const oeffne = () => huelle(<CreateLibraryWizard open onOpenChange={() => {}} />)
  const angebot = [{ kennung: 'g1', name: 'Paula', raum: 'Garten' }]

  it('als Gast: sagt vorher, was gilt, und sendet nur Kennung, Name und Inhalt', async () => {
    antworte((url, methode) => (methode === 'POST' ? { library: { id: 'neu', label: 'Kräuter', type: 'nextcloud', path: '/Gäste/Kräuter', isEnabled: true, config: {} } } : url.endsWith('/gast-libraries') ? angebot : { connections: [] }))
    oeffne()
    fireEvent.click(await screen.findByRole('button', { name: 'Als Gast anlegen' }))
    expect(screen.getByText('Paula kann deine Dateien sehen, ändern und löschen.')).toBeTruthy()
    const knopf = () => screen.getByRole('button', { name: 'Library anlegen und Paula informieren' }) as HTMLButtonElement
    expect(knopf().disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Name *'), { target: { value: ' Kräuter ' } })
    fireEvent.click(screen.getAllByRole('button').find((b) => b.textContent?.includes('Buch') || b.textContent?.includes('Dokument')) as HTMLElement)
    fireEvent.click(knopf())
    await waitFor(() => expect(h.push).toHaveBeenCalledWith('/library'))
    expect(posts()).toEqual([['/api/account/gast-libraries', { gastgeber: 'g1', name: 'Kräuter', inhaltstyp: expect.any(String) }]])
  })

  it('mit eigenem Speicher geht es weiter wie bisher', async () => {
    antworte((url) => (url.endsWith('/gast-libraries') ? angebot : { connections: [] }))
    oeffne()
    fireEvent.click(await screen.findByRole('button', { name: 'Mit eigenem Speicher anlegen' }))
    expect(screen.getByText('Neue Bibliothek erstellen')).toBeTruthy()
  })

  it('Angebote nicht lesbar: sagt es und lässt den eigenen Speicher offen', async () => {
    antworte(() => ({ error: 'weg' }), 500)
    oeffne()
    expect(await screen.findByText(/konnten nicht nachsehen/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Weiter mit eigenem Speicher' }))
    expect(screen.getByText('Neue Bibliothek erstellen')).toBeTruthy()
  })
})

describe('Gäste in meinem Speicher', () => {
  const nc = { id: 'v1', label: 'Wolke', type: 'nextcloud' } as StorageConnectionSummary
  const stand = (ueber: Partial<GastgeberAnsicht> = {}): GastgeberAnsicht => ({ einstellung: { an: false, verbindungId: null, ordner: '' }, personen: [], gaeste: [], ...ueber })
  const gast = { libraryId: 'l1', library: 'Kräuter', gast: 'Carla', ordner: '/Gäste/Kräuter', angelegtAm: '2026-12-20T08:00:00Z', beendetAm: null, oeffentlich: false }

  it('einschalten: Ordner vorgeschlagen, gespeichert erst auf Knopfdruck', async () => {
    antworte(() => stand())
    huelle(<GaesteSection connections={[nc]} />)
    fireEvent.click(await screen.findByRole('switch', { name: 'Gäste erlauben' }))
    expect(posts()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await waitFor(() => expect(posts()).toEqual([['/api/account/gastgeber', { an: true, verbindungId: 'v1', ordner: '/Gäste' }]]))
  })

  it('beenden fragt nach und nennt die Folgen', async () => {
    antworte(() => stand({ einstellung: { an: true, verbindungId: 'v1', ordner: '/Gäste' }, gaeste: [gast] }))
    huelle(<GaesteSection connections={[nc]} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Zugriff beenden …' }))
    expect(posts()).toEqual([])
    expect(screen.getByText(/Was schon veröffentlicht ist, bleibt sichtbar/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Zugriff beenden' }))
    await waitFor(() => expect(posts()).toEqual([['/api/account/gastgeber/gaeste/l1', { aktion: 'beenden' }]]))
  })

  it('Ordner einer Person ändern', async () => {
    antworte(() => stand({ einstellung: { an: true, verbindungId: 'v1', ordner: '/Gäste' }, personen: [{ person: 'carla@example.org', name: 'Carla', ordner: 'Carla', vergeben: false }] }))
    huelle(<GaesteSection connections={[nc]} />)
    const feld = await screen.findByLabelText('Carla')
    expect((screen.getByRole('button', { name: 'Ändern' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(feld, { target: { value: 'Schulung' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ändern' }))
    await waitFor(() => expect(posts()).toEqual([['/api/account/gastgeber/personen', { person: 'carla@example.org', ordner: 'Schulung' }]]))
  })

  it('ohne Nextcloud-Verbindung: erklärt, was fehlt', async () => {
    antworte(() => stand())
    huelle(<GaesteSection connections={[]} />)
    expect(await screen.findByText(/brauchst du eine Nextcloud-Verbindung/)).toBeTruthy()
  })
})
