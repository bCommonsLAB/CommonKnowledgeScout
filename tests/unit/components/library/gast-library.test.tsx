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
  const zwei = { id: 'v2', label: 'Büro', type: 'nextcloud' } as StorageConnectionSummary
  const carla = { person: 'carla@example.org', name: 'Carla' }
  const platz = { ...carla, id: 'p1', verbindungId: 'v1', speicher: 'Wolke', ordner: '/Projekte', arbeitetMit: true }
  const gast = { libraryId: 'l1', library: 'Kräuter', gast: 'Carla', ordner: '/Projekte/Kräuter', angelegtAm: '2026-12-20T08:00:00Z', beendetAm: null, oeffentlich: false }
  const stand = (ueber: Partial<GastgeberAnsicht> = {}): GastgeberAnsicht => ({ plaetze: [], waehlbar: [], gaeste: [], ...ueber })
  const mitOrdnern = (s: GastgeberAnsicht) => antworte((url) => (url.includes('/ordner?') ? (url.endsWith('pfad=') ? [{ name: 'Projekte' }, { name: 'Schulung' }] : []) : s))
  const speichern = () => screen.getByRole('button', { name: 'Speichern' }) as HTMLButtonElement

  it('Gast, Speicher und Ordner wählen; ein neuer Unterordner geht auch', async () => {
    mitOrdnern(stand({ waehlbar: [carla] }))
    huelle(<GaesteSection connections={[nc, zwei]} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Gast hinzufügen' }))
    fireEvent.change(screen.getByLabelText('Gast'), { target: { value: carla.person } })
    fireEvent.change(screen.getByLabelText('Speicher'), { target: { value: 'v1' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Schulung' }))
    await screen.findByText('Hier gibt es keine weiteren Ordner.')
    fireEvent.change(screen.getByLabelText(/Neuer Ordner/), { target: { value: 'Carla' } })
    expect(screen.getByText('/Schulung/Carla')).toBeTruthy()
    fireEvent.click(speichern())
    await waitFor(() => expect(posts()).toEqual([['/api/account/gastgeber/plaetze', { person: carla.person, verbindungId: 'v1', ordner: '/Schulung/Carla' }]]))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('ohne Ordner lässt sich nicht speichern', async () => {
    mitOrdnern(stand({ waehlbar: [carla] }))
    huelle(<GaesteSection connections={[nc]} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Gast hinzufügen' }))
    fireEvent.change(screen.getByLabelText('Gast'), { target: { value: carla.person } })
    await screen.findByRole('button', { name: 'Projekte' })
    expect(screen.getByText(/Noch kein Ordner gewählt/)).toBeTruthy()
    expect(speichern().disabled).toBe(true)
  })

  it('Ordner ändern beginnt beim jetzigen', async () => {
    mitOrdnern(stand({ plaetze: [platz] }))
    huelle(<GaesteSection connections={[nc]} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Ordner ändern' }))
    expect(speichern().disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Zurück' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Schulung' }))
    fireEvent.click(speichern())
    await waitFor(() => expect(posts()).toEqual([['/api/account/gastgeber/plaetze', { person: carla.person, verbindungId: 'v1', ordner: '/Schulung' }]]))
  })

  it('Ordner nicht lesbar: sagt es, nichts gilt als gewählt', async () => {
    netz.mockImplementation(async (url: string) => (url.includes('/ordner?') ? new Response(JSON.stringify({ error: 'Der Speicher hat nicht geantwortet.' }), { status: 502 }) : new Response(JSON.stringify(stand({ plaetze: [platz] })))))
    huelle(<GaesteSection connections={[nc]} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Ordner ändern' }))
    expect(await screen.findByText('Der Speicher hat nicht geantwortet.')).toBeTruthy()
    expect(speichern().disabled).toBe(true)
  })

  it('entfernen und beenden fragen nach', async () => {
    antworte(() => stand({ plaetze: [platz], gaeste: [gast] }))
    huelle(<GaesteSection connections={[nc]} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Zugriff beenden …' }))
    expect(screen.getByText(/Was schon veröffentlicht ist, bleibt sichtbar/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Zugriff beenden' }))
    await waitFor(() => expect(posts()).toEqual([['/api/account/gastgeber/gaeste/l1', { aktion: 'beenden' }]]))
    fireEvent.click(await screen.findByRole('button', { name: 'Entfernen …' }))
    expect(screen.getByText(/Es werden keine Dateien gelöscht/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Entfernen' }))
    await waitFor(() => expect(netz.mock.calls.filter(([, i]) => i?.method === 'DELETE').map(([u]) => u)).toEqual(['/api/account/gastgeber/plaetze/p1']))
  })

  it('erklärt, was fehlt: Nextcloud-Verbindung oder Mitarbeitende', async () => {
    antworte(() => stand())
    huelle(<GaesteSection connections={[]} />)
    expect(await screen.findByText(/brauchst du eine Nextcloud-Verbindung/)).toBeTruthy()
    cleanup()
    huelle(<GaesteSection connections={[nc]} />)
    expect(await screen.findByText(/Lade die Person zuerst dort ein/)).toBeTruthy()
  })
})
