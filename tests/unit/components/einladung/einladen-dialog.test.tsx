// @vitest-environment jsdom
/**
 * Einladungsdialog und Popup (Owner 26.12.2026): Wer informiert wird, steht VOR dem
 * Absenden da; ohne Liste kein Absenden; geaenderter Kreis wird neu gezeigt; das
 * Popup nennt den Grund statt „Fehler“.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { t as uebersetze } from '@ks/i18n'

vi.mock('@ks/i18n/react', () => ({ useTranslation: () => ({ t: (k: string, p?: Record<string, string | number>) => uebersetze('de', k, p), locale: 'de' }) }))
const toast = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

import { PendingInvitesDialog } from '@/components/auth/pending-invites-dialog'
import { EinladenDialog } from '@/components/einladung/einladen-dialog'

const antwort = (status: number, body: object) => ({ ok: status < 400, status, json: async () => body })
const netz = vi.fn()
const person = (name: string | null, rolle = 'co-creator') => ({ name, rolle, begleitet: false })
const vorschau = (informierte: object[], stand = 's1') => ({ rollen: ['co-creator', 'reader'], informierte, stand })
const senden = () => screen.getByRole('button', { name: 'Einladung senden' }) as HTMLButtonElement
const koerper = (nr: number) => JSON.parse(netz.mock.calls[nr][1].body as string)

beforeEach(() => { netz.mockReset(); vi.clearAllMocks(); vi.stubGlobal('fetch', netz); vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

const zeige = () => {
  const zu = vi.fn()
  render(<EinladenDialog libraryId="l1" open onOpenChange={zu} />)
  return zu
}
const adresse = () => fireEvent.change(screen.getByLabelText('E-Mail-Adresse'), { target: { value: 'neu@example.org' } })

describe('EinladenDialog', () => {
  it('zeigt die Informierten vor dem Absenden, bei vielen vollständig aufklappbar', async () => {
    netz.mockResolvedValue(antwort(200, vorschau([person('Ona Owner', 'owner'), person(null, 'moderator'), ...Array.from({ length: 10 }, (_, i) => person(`Person ${i}`))])))
    zeige()
    expect(senden().disabled).toBe(true)
    expect(await screen.findByText('Diese Personen werden informiert und können Einwände äußern')).toBeTruthy()
    expect(screen.getByText(/Auf Zustimmung wird nicht gewartet/)).toBeTruthy()
    expect(screen.getByText('Person ohne Namen')).toBeTruthy()
    expect(screen.queryByText('Person 9')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Alle 12 zeigen' }))
    expect(screen.getByText('Person 9')).toBeTruthy()
    expect(netz).toHaveBeenCalledTimes(1)
  })

  it('Liste nicht ladbar: Absenden gesperrt, noch einmal versuchen hilft', async () => {
    netz.mockResolvedValueOnce(antwort(500, { error: 'weg' })).mockResolvedValueOnce(antwort(200, vorschau([person('Ona Owner', 'owner')])))
    zeige()
    expect(await screen.findByText(/Darum kann die Einladung jetzt nicht hinausgehen/)).toBeTruthy()
    adresse()
    expect(senden().disabled).toBe(true)
    fireEvent.submit(senden().closest('form')!)
    expect(netz).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Noch einmal versuchen' }))
    expect(await screen.findByText('Ona Owner')).toBeTruthy()
    expect(senden().disabled).toBe(false)
  })

  it('geänderter Kreis: neue Liste zeigen, erst der nächste Klick sendet mit dem neuen Stand', async () => {
    netz.mockResolvedValueOnce(antwort(200, vorschau([person('Ona Owner', 'owner')])))
      .mockResolvedValueOnce(antwort(409, { error: 'Es hat sich geändert, wer informiert wird.', vorschau: vorschau([person('Ona Owner', 'owner'), person('Coco Creator')], 's2') }))
      .mockResolvedValueOnce(antwort(200, { einladungId: 'e', mailVersendet: true, informiert: 2, nichtErreicht: 0 }))
    const zu = zeige()
    await screen.findByText('Ona Owner')
    adresse()
    fireEvent.change(screen.getByLabelText(/Warum lade ich ein/), { target: { value: 'Passt gut' } })
    fireEvent.click(senden())
    expect(await screen.findByText('Coco Creator')).toBeTruthy()
    expect(screen.getByText(/Es hat sich geändert/)).toBeTruthy()
    expect(zu).not.toHaveBeenCalled()
    expect(koerper(1)).toEqual({ email: 'neu@example.org', rolle: 'reader', stand: 's1', nachricht: 'Passt gut' })
    fireEvent.click(senden())
    await waitFor(() => expect(zu).toHaveBeenCalledWith(false))
    expect(koerper(2).stand).toBe('s2')
    expect(toast.success).toHaveBeenCalledWith('Einladung verschickt', { description: '2 Personen wurden informiert.' })
  })
})

describe('PendingInvitesDialog', () => {
  const einladung = (type: 'member' | 'access-request') => ({ libraryId: 'l1', libraryLabel: 'Mein Raum', role: type === 'member' ? 'co-creator' : 'reader', invitedBy: null, nachricht: 'Passt gut', invitedAt: '2026-01-01T00:00:00Z', type })

  it('nennt den Grund statt „Fehler“, lässt es noch einmal versuchen und trennt zwei Einladungen derselben Library', async () => {
    netz.mockResolvedValueOnce(antwort(500, { error: 'Gerade keine Verbindung.' })).mockResolvedValueOnce(antwort(200, { success: true }))
    render(<PendingInvitesDialog invites={[einladung('member'), einladung('access-request')]} onComplete={vi.fn()} />)
    expect(screen.getAllByText(/Person ohne Namen/)).toHaveLength(2)
    fireEvent.click(screen.getAllByRole('button', { name: 'Annehmen' })[0])
    expect((await screen.findByRole('alert')).textContent).toBe('Gerade keine Verbindung.')
    expect(screen.queryByText('Fehler')).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: 'Annehmen' })[0])
    expect(await screen.findByText('Angenommen')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Annehmen' })).toHaveLength(1)
  })
})
