// @vitest-environment jsdom
/**
 * Einladungsdialog und Popup (Owner 26.12.2026): Wer informiert wird, steht VOR dem
 * Absenden da; ohne Liste kein Absenden; geaenderter Kreis wird neu gezeigt; das
 * Popup nennt den Grund statt „Fehler“.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { t as uebersetze } from '@ks/i18n'

vi.mock('@ks/i18n/react', () => ({ useTranslation: () => ({ t: (k: string, p?: Record<string, string | number>) => uebersetze('de', k, p), locale: 'de' }) }))

import { PendingInvitesDialog } from '@/components/auth/pending-invites-dialog'
import { EinladenDialog } from '@/components/einladung/einladen-dialog'

const antwort = (status: number, body: object) => ({ ok: status < 400, status, json: async () => body })
const netz = vi.fn()
const person = (name: string | null, rolle = 'co-creator') => ({ name, rolle, begleitet: false })
const vorschau = (informierte: object[], stand = 's1') => ({ rollen: ['co-creator', 'reader'], feldpflegeMoeglich: false, informierte, stand })
const senden = () => screen.getByRole('button', { name: /Einladung senden|Personen einladen/ }) as HTMLButtonElement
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
    expect(await screen.findByText('Diese Personen werden in etwa einer Stunde gesammelt informiert und können Einwände äußern')).toBeTruthy()
    expect(screen.getByText(/Auf Zustimmung wird nicht gewartet/)).toBeTruthy()
    expect(screen.getByText('Person ohne Namen')).toBeTruthy()
    expect(screen.queryByText('Person 9')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Alle 12 zeigen' }))
    expect(screen.getByText('Person 9')).toBeTruthy()
    expect(netz).toHaveBeenCalledTimes(1)
  })

  it('Vorschlag aus „Wer hat Zugriff?“: Name steht da, die Adresse trägt die Person ein, nichts geht von selbst hinaus', async () => {
    netz.mockResolvedValue(antwort(200, vorschau([person('Ona Owner', 'owner')])))
    render(<EinladenDialog libraryId="l1" open onOpenChange={vi.fn()} vorschlag={[{ name: 'Dora', email: '' }]} />)
    await screen.findByText('Ona Owner')
    expect(screen.getByDisplayValue('Dora')).toBeTruthy()
    expect((screen.getByLabelText('E-Mail-Adresse') as HTMLInputElement).value).toBe('')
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
      .mockResolvedValueOnce(antwort(200, { personen: [{ email: 'neu@example.org', ergebnis: 'eingeladen', mailVersendet: true }], werdenInformiert: 2 }))
    const zu = zeige()
    await screen.findByText('Ona Owner')
    adresse()
    fireEvent.change(screen.getByLabelText(/Warum lade ich ein/), { target: { value: 'Passt gut' } })
    fireEvent.click(senden())
    expect(await screen.findByText('Coco Creator')).toBeTruthy()
    expect(screen.getByText(/Es hat sich geändert/)).toBeTruthy()
    expect(zu).not.toHaveBeenCalled()
    expect(koerper(1)).toEqual({ personen: [{ email: 'neu@example.org' }], rolle: 'reader', stand: 's1', nachricht: 'Passt gut' })
    fireEvent.click(senden())
    expect(await screen.findByText('2 Personen werden in etwa einer Stunde gesammelt informiert.')).toBeTruthy()
    expect(koerper(2).stand).toBe('s2')
    fireEvent.click(screen.getByRole('button', { name: 'Fertig' }))
    expect(zu).toHaveBeenCalledWith(false)
  })

  it('mehrere auf einmal: Liste einfügen, Ergebnis je Person, fehlerhafte verbessern', async () => {
    netz.mockImplementation(async (_url: string, init: { method: string }) => antwort(200, init.method === 'GET' ? vorschau([person('Ona Owner', 'owner')]) : {
      personen: [{ email: 'kein@x', ergebnis: 'ungueltig', grund: 'Das ist keine gültige E-Mail-Adresse.' }, { email: 'ben@example.org', ergebnis: 'eingeladen', mailVersendet: true }, { email: 'cem@example.org', ergebnis: 'schonDabei', grund: 'x' }],
      werdenInformiert: 1,
    }))
    zeige()
    await screen.findByText('Ona Owner')
    fireEvent.paste(screen.getByLabelText('E-Mail-Adresse'), { clipboardData: { getData: () => 'Ben Neu <ben@example.org>; cem@example.org\nkein@x' } })
    fireEvent.click(screen.getByRole('button', { name: '3 Personen einladen' }))
    expect(await screen.findByText('Ist schon dabei.')).toBeTruthy()
    expect(koerper(1).personen).toEqual([{ email: 'ben@example.org', name: 'Ben Neu' }, { email: 'cem@example.org' }, { email: 'kein@x' }])
    expect(screen.getByText(/keine gültige E-Mail-Adresse/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fehlerhafte verbessern' }))
    expect((screen.getByLabelText('E-Mail-Adresse') as HTMLInputElement).value).toBe('kein@x')
  })

  it('mehr als 25 Personen: Hinweis statt Absenden', async () => {
    netz.mockResolvedValue(antwort(200, vorschau([person('Ona Owner', 'owner')])))
    zeige()
    await screen.findByText('Ona Owner')
    fireEvent.paste(screen.getByLabelText('E-Mail-Adresse'), { clipboardData: { getData: () => Array.from({ length: 26 }, (_, i) => `p${i}@example.org`).join('\n') } })
    expect(screen.getByRole('alert').textContent).toContain('höchstens 25')
    expect(senden().disabled).toBe(true)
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
