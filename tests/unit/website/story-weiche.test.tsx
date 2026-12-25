// @vitest-environment jsdom
/**
 * Weiche vor der ersten Antwort (Owner 25.12.2026): Die erste Frage geht erst hinaus, wenn der
 * Besucher die Art der Antwort gewaehlt hat; das i-Symbol zeigt vorher den Text der Anfrage.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Provider, createStore } from 'jotai'
import { appNavigation, parseWebsiteSections } from '@ks/module-website'
import { WebsiteStorySektion, type WebsiteStoryGastgeber } from '@ks/module-website/react'

vi.mock('@ks/i18n/react', () => ({ useTranslation: () => ({ t: (key: string, w?: { label?: string }) => (w?.label ? `${key}:${w.label}` : key), locale: 'de' }) }))

// `gefragt` haelt fest, mit welchem Regelsatz die Frage hinausging.
const zustand = vi.hoisted(() => ({ nachrichten: [] as unknown[], gefragt: [] as Array<[string, string | undefined]> }))
vi.mock('@ks/module-story/react', async (original) => ({
  ...(await original<typeof import('@ks/module-story/react')>()),
  useStoryKonversation: (p: { regelsatz?: string }) => ({
    stand: 's', nachrichten: zustand.nachrichten, laeuft: false, schritte: [], fehler: null, fehlerDetail: null,
    antwortLaenge: 'mittel', setAntwortLaenge: vi.fn(), frageSenden: async (f: string) => { zustand.gefragt.push([f, p.regelsatz]) },
  }),
}))

const SEKTION = parseWebsiteSections('<!-- section layout=story -->\n## Frag\n\n<!-- questions -->\n- Was ist das?\n<!-- /section -->')[0]
const JE_EINTRAG = { name: 'einladung', label: 'Dokumente', description: 'Jedes Dokument einzeln.' }
const abrufe: Array<{ pfad: string; init?: RequestInit }> = []

function aufbau(antwortArten: WebsiteStoryGastgeber['antwortArten'] = [JE_EINTRAG]) {
  const g: WebsiteStoryGastgeber = {
    instanz: {
      baseUrl: 'https://i.example', url: (p) => p,
      fetch: async (pfad, init) => {
        abrufe.push({ pfad, init })
        const json = pfad.includes('/prompt-vorschau') ? { status: 'ok', teile: [{ art: 'text', text: 'Regeln' }, { art: 'quellen' }, { art: 'technik' }] } : { total: 7, items: [] }
        return new Response(JSON.stringify(json), { status: 200 })
      },
    },
    angemeldet: false,
    perspektive: { targetLanguage: 'de', character: [], accessPerspective: [], socialContext: 'undefined', genderInclusive: true, llmModel: 'm' },
    eingabe: { platzhalter: 'Deine Frage …', laedt: false, fehler: null },
    perspektiveDialog: ({ offen, antwortArt }) => (offen && antwortArt ? <button onClick={() => antwortArt.onWahl('einladung')}>Dialog waehlt</button> : null),
    antwortArten,
  }
  return render(<Provider store={createStore()}><WebsiteStorySektion libraryId="lib" section={SEKTION} gastgeber={g} navigation={appNavigation()} /></Provider>).container
}

const feld = () => screen.getByPlaceholderText('Deine Frage …') as HTMLTextAreaElement
const fragen = (text: string) => { fireEvent.change(feld(), { target: { value: text } }); fireEvent.keyDown(feld(), { key: 'Enter' }) }
const weiche = (c: HTMLElement) => c.querySelector('[data-story-weiche]')
const karte = (c: HTMLElement, name: string) => c.querySelector(`[data-story-weiche-karte="${name}"]`) as HTMLElement

afterEach(() => { cleanup(); zustand.nachrichten = []; zustand.gefragt = []; abrufe.length = 0 })

describe('Weiche vor der ersten Antwort', () => {
  it('haelt die erste Frage zurueck und zeigt je Art Name und Erklaerung', () => {
    const c = aufbau()
    expect(weiche(c)).toBeNull()
    fragen('Was gilt?')
    expect(zustand.gefragt).toEqual([])
    expect(karte(c, '').textContent).toContain('chat.perspectivePage.answerKindOverviewTooltip')
    expect(karte(c, 'einladung').textContent).toContain('Jedes Dokument einzeln.')
    // Die Beispielfragen weichen, solange gewaehlt wird.
    expect(screen.queryByText('Was ist das?')).toBeNull()
  })

  it('ein Klick auf die Karte fragt genau einmal, schon mit dem gewaehlten Regelsatz', () => {
    const c = aufbau()
    fragen('Was gilt?')
    fireEvent.click(screen.getByRole('button', { name: 'Dokumente' }))
    expect(zustand.gefragt).toEqual([['Was gilt?', 'einladung']])
    expect(weiche(c)).toBeNull()
    // Danach fragt die Weiche nicht mehr.
    fragen('Und jetzt?')
    expect(zustand.gefragt[1]).toEqual(['Und jetzt?', 'einladung'])
  })

  it('auch die Zusammenfassung ist eine Wahl; eine Beispielfrage geht denselben Weg', () => {
    aufbau()
    fireEvent.click(screen.getByText('Was ist das?'))
    expect(zustand.gefragt).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'chat.perspectivePage.answerKindOverview' }))
    expect(zustand.gefragt).toEqual([['Was ist das?', undefined]])
  })

  it('gesendet wird der Text in der Box; eine geleerte Box schliesst die Weiche', () => {
    const c = aufbau()
    fragen('Was gilt?')
    fireEvent.change(feld(), { target: { value: 'Was gilt heute?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Dokumente' }))
    expect(zustand.gefragt).toEqual([['Was gilt heute?', 'einladung']])
    cleanup()
    const d = aufbau()
    fragen('Was gilt?')
    fireEvent.change(feld(), { target: { value: '' } })
    expect(weiche(d)).toBeNull()
    fireEvent.change(feld(), { target: { value: 'Neu' } })
    expect(weiche(d)).toBeNull()
    expect(weiche(c)).toBeNull()
  })

  it('auch die Wahl im Dialog „Antworten anpassen" gibt die Frage frei', () => {
    const c = aufbau()
    fragen('Was gilt?')
    fireEvent.click(c.querySelector('[data-story-einstellungen]') as Element)
    fireEvent.click(screen.getByText('Dialog waehlt'))
    expect(zustand.gefragt).toEqual([['Was gilt?', 'einladung']])
  })

  it('ohne waehlbare Art oder mit einer Frage in der Sitzung: keine Weiche', () => {
    aufbau([])
    fragen('Was gilt?')
    expect(zustand.gefragt).toHaveLength(1)
    cleanup()
    zustand.nachrichten = [{ id: 'f1', art: 'frage', text: 'Alt', createdAt: '2026-12-01', queryId: 'q-1' }, { id: 'a1', art: 'antwort', text: 'A', createdAt: '2026-12-01', queryId: 'q-1', belege: [] }]
    aufbau()
    fragen('Neu')
    expect(zustand.gefragt).toHaveLength(2)
  })

  it('i-Symbol: zeigt den Text dieser Art zur Frage in der Box, ohne zu fragen', async () => {
    const c = aufbau()
    fragen('Was gilt?')
    fireEvent.click(karte(c, 'einladung').querySelector('[data-story-prompt-info]') as Element)
    await waitFor(() => expect(screen.getByText('Regeln')).toBeTruthy())
    const abruf = abrufe.find((a) => a.pfad.includes('/prompt-vorschau'))
    expect(abruf?.pfad).toContain('/api/chat/lib/prompt-vorschau?')
    expect(abruf?.pfad).toContain('rules=einladung')
    expect(JSON.parse(String(abruf?.init?.body))).toEqual({ message: 'Was gilt?', answerLength: 'mittel' })
    expect(screen.getByText('website.story.promptQuellenVorher')).toBeTruthy()
    expect(zustand.gefragt).toEqual([])
  })

  it('Bilder nur, wenn jede Art eines mit fester Bedeutung hat', () => {
    const c = aufbau()
    fragen('Was gilt?')
    expect(c.querySelectorAll('[data-story-weiche-bild]')).toHaveLength(2)
    cleanup()
    const d = aufbau([JE_EINTRAG, { name: 'kurz', label: 'Kurz' }])
    fragen('Was gilt?')
    expect(d.querySelectorAll('[data-story-weiche-karte]')).toHaveLength(3)
    expect(d.querySelectorAll('[data-story-weiche-bild]')).toHaveLength(0)
  })
})
