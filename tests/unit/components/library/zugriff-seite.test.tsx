// @vitest-environment jsdom
/** „Wer hat Zugriff?“: Fassung laut Server, genau ein Hinweis, Pruefen beim Oeffnen, Einladen ueber den vorhandenen Dialog. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { t as uebersetze } from '@ks/i18n'

const h = vi.hoisted(() => ({ dialog: vi.fn() }))
const t = (k: string, p?: Record<string, string | number>) => uebersetze('de', k, p)
vi.mock('@ks/i18n/react', () => ({ useTranslation: () => ({ t, locale: 'de' }) }))
vi.mock('@ks/shell/react', () => ({ useSetActiveLibraryId: () => vi.fn() }))
vi.mock('@/components/einladung/einladen-dialog', () => ({ EinladenDialog: (p: object) => { h.dialog(p); return null } }))

import { OrdnerHinweis } from '@/components/library/zugriff/ordner-hinweis'
import { wann, wessen } from '@/components/library/zugriff/worte'
import { ZugriffSeite } from '@/components/library/zugriff/zugriff-seite'
import type { ZugriffeEinfach, ZugriffeVoll } from '@/types/library-zugriffe'

const gemeinsam = { raum: 'Garten', owner: { name: 'Anna', ich: false }, zugangVon: { name: 'Anna', gast: false }, speicher: 'nextcloud' as const, geprueftAm: '2026-12-20T08:10:00Z' }
const voll = (ueber: Partial<ZugriffeVoll> = {}): ZugriffeVoll => ({
  ...gemeinsam, sicht: 'voll', hinweis: { art: 'passt' }, nichtSichtbar: [{ art: 'teile' }, { art: 'technik' }], ordner: { name: 'Garten', besitz: 'owner', besitzerName: null },
  speichern: { person: { name: 'Ben', ich: true }, konto: 'Anna' }, zeilen: [{ art: 'person', name: 'Anna', ich: false, raum: 'owner', ordner: 'gehoert', eingeladenVon: null, klaeren: [] }], auswahl: [],
  freigabeAdresse: 'https://cloud.example.com/f/1', pruefbar: true, pruefungFaellig: false, ...ueber,
})
const einfach = (ueber: Partial<ZugriffeEinfach> = {}): ZugriffeEinfach => ({
  ...gemeinsam, sicht: 'einfach', hinweis: { art: 'andere', personen: 1, gruppen: 1, unklar: false }, nichtSichtbar: [{ art: 'gruppe' }, { art: 'technik' }], ordner: { besitz: 'owner' },
  personen: [{ name: 'Anna', ich: false, rolle: 'owner' }, { name: 'Carla', ich: true, rolle: 'reader' }], ...ueber,
})
const netz = vi.fn()
const antworte = (body: object, status = 200) => netz.mockResolvedValue({ ok: status < 400, status, json: async () => body })
const zeige = async () => {
  render(<QueryClientProvider client={new QueryClient()}><ZugriffSeite libraryId="l1" /></QueryClientProvider>)
  await waitFor(() => expect(screen.queryByText('Wird geladen …')).toBeNull())
}
const posts = () => netz.mock.calls.filter(([, i]) => i?.method === 'POST')

beforeEach(() => { netz.mockReset(); h.dialog.mockReset(); vi.stubGlobal('fetch', netz) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('Gast-Library', () => {
  const gast = { name: 'Paula', gast: true }
  it('nennt, bei wem die Dateien liegen, auch im grünen Hinweis', async () => {
    antworte(voll({ zugangVon: gast, ordner: { name: 'Garten', besitz: 'andere', besitzerName: 'Paula' }, freigabeAdresse: null }))
    await zeige()
    expect(screen.getByText('Dazu kommt Paula: Die Dateien liegen dort, deshalb kann Paula sie immer öffnen.')).toBeTruthy()
    expect(screen.getByText(/Nextcloud von Paula/)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/Nextcloud von Anna/)
  })

  it('auch die einfache Fassung', async () => {
    antworte(einfach({ zugangVon: gast, ordner: { besitz: 'andere' } }))
    await zeige()
    expect(document.body.textContent).toContain('Paula')
  })
})

describe('Owner und Co-Creators', () => {
  it('eine nicht eingeladene Person: Text, Einladen mit Vorschlag, Weg zur Freigabe; nichts geschieht von selbst', async () => {
    antworte(voll({ hinweis: { art: 'fremde', kann: 'aendern', ungeklaert: 0, personen: [{ name: 'Dora' }] } }))
    await zeige()
    expect(screen.getByText('Dora kann Dateien ändern, ist hier aber nicht eingeladen')).toBeTruthy()
    expect(screen.getByText('Der Ordner ist in der Nextcloud für Dora freigegeben. Lade Dora ein oder beende die Freigabe in der Nextcloud.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Freigabe in der Nextcloud öffnen' }).getAttribute('href')).toBe('https://cloud.example.com/f/1')
    expect(h.dialog.mock.lastCall![0]).toMatchObject({ open: false })
    fireEvent.click(screen.getByRole('button', { name: 'Dora einladen' }))
    expect(h.dialog.mock.lastCall![0]).toMatchObject({ open: true, vorschlag: [{ name: 'Dora', email: '' }] })
    expect(posts()).toHaveLength(0)
  })

  it('mehrere: ein Hinweis in der Mehrzahl', async () => {
    antworte(voll({ hinweis: { art: 'fremde', kann: 'beides', ungeklaert: 0, personen: [{ name: 'Dora' }, { name: 'Emil' }] } }))
    await zeige()
    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(screen.getByText('Dora und Emil können Dateien öffnen, sind hier aber nicht eingeladen')).toBeTruthy()
  })

  it('„Wer ist das?“: nichts vorausgewählt, sagt dass sich kein Recht ändert, sendet nur den Verweis', async () => {
    const dora = { art: 'person' as const, name: 'Dora', ich: false, raum: 'ungeklaert' as const, ordner: 'aendern' as const, eingeladenVon: null, klaeren: [{ konto: 'k1', name: 'Dora' }] }
    antworte(voll({ hinweis: { art: 'ungeklaert', personen: [{ name: 'Dora' }] }, zeilen: [dora], auswahl: [{ mitglied: 'm1', name: 'Dora', ich: false, raum: 'co-creator' }, { mitglied: 'm2', name: 'Ben', ich: true, raum: 'co-creator' }] }))
    await zeige()
    expect(screen.getByRole('status').textContent).toContain('Wir wissen nicht, ob Dora hier eingeladen ist')
    expect(screen.getByText('noch nicht geklärt')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Wer ist das?' }))
    expect(screen.getAllByRole('radio').map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false'])
    expect(screen.getByText(/Es ändert keine Rechte/)).toBeTruthy()
    const speichern = screen.getByRole('button', { name: 'Speichern' }) as HTMLButtonElement
    expect(speichern.disabled).toBe(true)
    fireEvent.click(screen.getByLabelText('Niemand von hier'))
    fireEvent.click(speichern)
    await waitFor(() => expect(posts()).toHaveLength(1))
    expect([posts()[0][0], JSON.parse(posts()[0][1].body)]).toEqual(['/api/libraries/l1/zugriffe/zuordnung', { person: 'k1', mitglied: null }])
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it.each([
    [{ art: 'passt' }, 'Alle im Ordner sind auch hier eingeladen'],
    [{ art: 'unvollstaendig', weil: 'gruppe_oder_link' }, 'Diese Liste ist vielleicht nicht vollständig'],
    [{ art: 'nicht_moeglich', grund: 'keine_auskunft' }, 'Hier können wir nichts prüfen'],
    [{ art: 'nie_geprueft' }, 'Der Ordner wurde noch nicht geprüft'],
  ] as const)('%o', async (hinweis, titel) => {
    antworte(voll({ hinweis }))
    await zeige()
    expect(screen.getByRole('status').textContent).toContain(titel)
  })

  it('Störung ohne alten Stand sagt das klar und bietet einen neuen Versuch', async () => {
    antworte(voll({ hinweis: { art: 'fehler', grund: 'nicht_erreichbar' }, geprueftAm: null }))
    await zeige()
    expect(screen.getByRole('status').textContent).toContain('Die Nextcloud antwortet gerade nicht. Es gibt noch keinen früheren Stand.')
    fireEvent.click(screen.getByRole('button', { name: 'Noch einmal versuchen' }))
    await waitFor(() => expect(posts()).toHaveLength(1))
  })

  it('fälliger Stand: prüft beim Öffnen genau einmal', async () => {
    antworte(voll({ pruefungFaellig: true }))
    await zeige()
    await waitFor(() => expect(posts()).toHaveLength(1))
    await new Promise((r) => setTimeout(r, 30))
    expect(posts()).toHaveLength(1)
  })

  it('sagt, dass Freigaben einzelner Teile hier nicht erscheinen', async () => {
    antworte(voll())
    await zeige()
    expect(screen.getByText('Ist nur ein Unterordner oder eine einzelne Datei freigegeben, siehst du das hier nicht.')).toBeTruthy()
  })

  it('der Umstieg auf eigene Konten wird nicht angeboten', async () => {
    antworte(voll())
    await zeige()
    expect(document.body.textContent).not.toContain('eigene Konten')
  })
})

describe('Alle anderen', () => {
  it('Anzahlen statt Namen, kein Prüfen, keine Prüfung beim Öffnen', async () => {
    antworte(einfach())
    await zeige()
    expect(screen.getByText('2 Personen sind dabei')).toBeTruthy()
    expect(screen.getByText('Raum und Ordner gehören Anna')).toBeTruthy()
    expect(screen.getByText('Eine Person und eine Gruppe sind hier nicht eingeladen. Frag Anna, wenn du mehr wissen möchtest.')).toBeTruthy()
    expect(screen.getByText('In der Nextcloud von Anna. Wer hier mitarbeitet, speichert mit Annas Zugang.')).toBeTruthy()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(posts()).toHaveLength(0)
  })

  it('Fremde: keine Angaben, kein neuer Versuch', async () => {
    antworte({ error: 'Bibliothek nicht gefunden' }, 404)
    await zeige()
    expect(await screen.findByText('Diesen Raum gibt es nicht, oder du bist hier nicht dabei.')).toBeTruthy()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })
})

describe('Wörter', () => {
  it('Besitz je Sprache', () => {
    expect([wessen('Anna', 'de'), wessen('Hans', 'de'), wessen('Anna', 'en'), wessen('Anna', 'fr'), wessen('Ben', 'fr'), wessen('Anna', 'es'), wessen('Anna', 'it')])
      .toEqual(['Annas', 'Hans’', 'Anna’s', 'd’Anna', 'de Ben', 'de Anna', 'di Anna'])
  })

  it('heute, gestern, davor', () => {
    const jetzt = new Date(2026, 11, 26, 12, 0)
    const am = (...d: [number, number, number, number, number]) => wann(new Date(...d).toISOString(), 'de', t, jetzt)
    expect([am(2026, 11, 26, 9, 10), am(2026, 11, 25, 18, 40), am(2026, 11, 20, 8, 5)]).toEqual(['heute um 9:10 Uhr', 'gestern um 18:40 Uhr', 'am 20. Dezember 2026 um 8:05 Uhr'])
  })

  it('Hinweis beim Entfernen nur, wenn die Person den Ordner selbst öffnen kann', () => {
    const { container, rerender } = render(<OrdnerHinweis name="Ben" speicher={undefined} />)
    expect(container.textContent).toBe('')
    rerender(<OrdnerHinweis name="Ben" speicher="nextcloud" />)
    expect(container.textContent).toBe('Ben kann die Dateien danach weiter direkt im Ordner öffnen. Beende dafür auch die Freigabe in der Nextcloud.')
  })
})
