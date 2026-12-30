// @vitest-environment jsdom
/**
 * „Angaben bearbeiten“ im Steckbrief: nur wer darf, sieht den Knopf; gesendet
 * wird nur Geändertes mit dem gesehenen Wert; Fehler lassen die Eingabe stehen.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { t as uebersetze } from '@ks/i18n'

const h = vi.hoisted(() => ({ angemeldet: true }))
vi.mock('@ks/i18n/react', () => ({ useTranslation: () => ({ t: (k: string, p?: Record<string, string | number>) => uebersetze('de', k, p), locale: 'de' }) }))
vi.mock('@ks/module-explorer/react', () => ({ useLibraryRole: () => ({ isSignedIn: h.angemeldet, userEmail: 'p@example.org' }) }))

import { FeldpflegeBereich } from '@/components/library/feldpflege/feldpflege-bereich'

const FELDER = [
  { key: 'status', label: 'Status', wert: 'alt', aenderbar: true, neueWerteErlaubt: false, optionen: [{ wert: 'frei', label: 'verfügbar' }, { wert: 'weg', label: 'verliehen' }] },
  { key: 'standort', label: 'Standort', wert: 'Lager', aenderbar: true, neueWerteErlaubt: true, optionen: [{ wert: 'Lager', label: 'Lager' }] },
  { key: 'liste', label: 'Liste', wert: '', aenderbar: false, neueWerteErlaubt: true, optionen: [] },
]
const antwort = (status: number, body: object) => ({ ok: status < 400, status, json: async () => body })
const netz = vi.fn()
const gespeichert = vi.fn()
let patch: Array<ReturnType<typeof antwort>>
const patches = () => netz.mock.calls.filter((c) => c[1]?.method === 'PATCH')
const feld = (name: string) => screen.getByLabelText(name) as HTMLSelectElement
const sichern = () => screen.getByRole('button', { name: 'Speichern' }) as HTMLButtonElement
const zeige = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <FeldpflegeBereich libraryId="l1" fileId="f1" onGespeichert={gespeichert} />
  </QueryClientProvider>,
)
const oeffne = async () => {
  zeige()
  fireEvent.click(await screen.findByRole('button', { name: 'Angaben bearbeiten' }))
  await screen.findByLabelText('Status')
}

beforeEach(() => {
  h.angemeldet = true
  patch = [antwort(200, {})]
  netz.mockReset(); gespeichert.mockReset()
  netz.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/me/feldpflege')) return antwort(200, { darf: true })
    return init?.method === 'PATCH' ? patch.shift() : antwort(200, { felder: FELDER })
  })
  vi.stubGlobal('fetch', netz)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('Knopf', () => {
  it('Fremde: kein Knopf und keine Anfrage', () => {
    h.angemeldet = false
    zeige()
    expect(screen.queryByRole('button')).toBeNull()
    expect(netz).not.toHaveBeenCalled()
  })
  it('ohne Recht: kein Knopf', async () => {
    netz.mockResolvedValue(antwort(200, { darf: false }))
    zeige()
    await waitFor(() => expect(netz).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('Maske', () => {
  it('alter Wert bleibt sichtbar; „Anderer Wert“ nur, wo er erlaubt ist; ohne Änderung kein Speichern', async () => {
    await oeffne()
    expect(feld('Status').value).toBe('alt')
    expect([...feld('Status').options].map((o) => o.text)).toEqual(['– noch offen –', 'alt', 'verfügbar', 'verliehen'])
    expect([...feld('Standort').options].map((o) => o.text)).toEqual(['– noch offen –', 'Lager', 'Anderer Wert …'])
    expect(screen.getByText('Dieses Feld lässt sich nur in der Datei ändern.')).toBeTruthy()
    expect(sichern().disabled).toBe(true)
  })

  it('sendet nur Geändertes mit dem gesehenen Wert, auch einen neuen Wert', async () => {
    await oeffne()
    fireEvent.change(feld('Standort'), { target: { value: feld('Standort').options[2].value } })
    expect(sichern().disabled).toBe(true) // nichts eingetippt leert das Feld nicht
    fireEvent.change(screen.getByLabelText('Neuer Wert für Standort'), { target: { value: 'Werkstatt' } })
    fireEvent.click(sichern())
    await waitFor(() => expect(gespeichert).toHaveBeenCalledTimes(1))
    expect(JSON.parse(patches()[0][1].body)).toEqual({ fileId: 'f1', felder: { standort: { bisher: 'Lager', neu: 'Werkstatt' } } })
    expect(screen.getByText('Gespeichert')).toBeTruthy()
  })

  it('Galerie offen: Meldung, Eingabe bleibt, noch einmal speichern geht', async () => {
    patch = [antwort(502, { error: 'Galerie noch nicht aktuell', code: 'galerie_offen' }), antwort(200, {})]
    await oeffne()
    fireEvent.change(feld('Status'), { target: { value: 'weg' } })
    fireEvent.click(sichern())
    await screen.findByText('Galerie noch nicht aktuell')
    expect(feld('Status').value).toBe('weg')
    fireEvent.click(sichern())
    await waitFor(() => expect(gespeichert).toHaveBeenCalledTimes(1))
    expect(patches()[1][1].body).toBe(patches()[0][1].body)
  })

  it('Konflikt: statt Speichern nur neu laden', async () => {
    patch = [antwort(409, { error: 'Inzwischen geändert', code: 'konflikt' })]
    await oeffne()
    fireEvent.change(feld('Status'), { target: { value: 'weg' } })
    fireEvent.click(sichern())
    await screen.findByText('Inzwischen geändert')
    expect(screen.queryByRole('button', { name: 'Speichern' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Neu laden' }))
    await waitFor(() => expect(feld('Status').value).toBe('alt'))
  })

  it('Netzfehler beim Laden: Meldung mit Neu laden', async () => {
    netz.mockImplementation(async (url: string) => { if (url.endsWith('/me/feldpflege')) return antwort(200, { darf: true }); throw new TypeError('weg') })
    zeige()
    fireEvent.click(await screen.findByRole('button', { name: 'Angaben bearbeiten' }))
    expect(await screen.findByText(/Keine Verbindung zum Server/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Neu laden' })).toBeTruthy()
  })
})
