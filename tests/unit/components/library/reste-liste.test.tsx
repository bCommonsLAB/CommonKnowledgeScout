// @vitest-environment jsdom

/** Reste-Liste: je Zeile derselbe Dialog; unsicherer Speicher bietet nichts an; mit Uebrigem bleibt die Zeile. */
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('@ks/i18n/react', () => ({ useTranslation: () => ({ t: (k: string) => k, locale: 'de' }) }))
import { ResteListe } from '@/components/library/reste-liste'

const VORSCHAU = { dateien: 1, selbstverstaendlich: { twins: 1, indexEintraege: 0, auftraege: 0 }, weitere: [], nichtPruefbar: [], sammeldateien: [], hinweise: [], papierkorb: null, gesperrt: null }
const zeige = (liste: unknown, uebrig: unknown[] = []) => {
  const holen = vi.fn(async (_url: string, init?: RequestInit) => {
    const body = init?.body ? (JSON.parse(String(init.body)) as { vorschau?: true }) : null
    return new Response(JSON.stringify(!body ? liste : body.vorschau ? { vorschau: VORSCHAU } : { ergebnis: { uebrig, mitgeloescht: [], geblieben: [], nichtPruefbar: [], hinweise: [] } }))
  })
  vi.stubGlobal('fetch', holen)
  render(<QueryClientProvider client={new QueryClient()}><ResteListe libraryId="lib" /></QueryClientProvider>)
  return holen
}
const LISTE = { sicher: true, reste: [{ sourceId: 'w1', name: 'weg.pdf', zuletzt: '2026-11-01T00:00:00.000Z' }, { sourceId: 'w2', name: null, zuletzt: null }], vielleichtVerschoben: [], uebergeben: 0, unklar: 0 }
const loescheErste = async () => {
  await userEvent.click((await screen.findAllByRole('button', { name: 'reste.loeschen' }))[0])
  await userEvent.click(await screen.findByRole('button', { name: 'Löschen' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Schließen' }))
}
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('loescht genau diese Zeile und nimmt sie heraus', async () => {
  const holen = zeige(LISTE)
  await loescheErste()
  expect(holen.mock.calls.slice(1).map(([, init]) => JSON.parse(String(init?.body)))).toEqual([{ sourceId: 'w1', vorschau: true }, { sourceId: 'w1', mitloeschen: [] }])
  expect(screen.queryByText('weg.pdf')).toBeNull()
  expect(screen.getByText('reste.ohneName')).toBeTruthy()
})
it('blieb etwas uebrig, bleibt die Zeile', async () => {
  zeige(LISTE, [{ was: 'medien', grund: 'Ablage weg' }])
  await loescheErste()
  expect(screen.getByText('weg.pdf')).toBeTruthy()
})
it('unsicherer Speicher: Grund, kein Loeschknopf', async () => {
  zeige({ sicher: false, grund: 'Zeit abgelaufen' })
  expect(await screen.findByText('Zeit abgelaufen')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'reste.loeschen' })).toBeNull()
})
