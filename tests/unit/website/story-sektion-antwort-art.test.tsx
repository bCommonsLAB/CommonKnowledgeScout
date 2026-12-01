// @vitest-environment jsdom
/**
 * Art der Antwort in der Fragen-Sektion (Owner 01.12.2026): Hat die Library Regelsaetze mit
 * Bezeichnung, waehlt der Besucher zwischen ihnen und der „Uebersicht mit Belegen". Vorbelegt ist
 * `rules=` der Sektion; die Wahl geht als `rules` in die Anfrage, steht als Label in der
 * Einstellungszeile, und der Direkt-Knopf am Ende der Antwort stellt dieselbe Frage in der anderen Art.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Provider, createStore, useSetAtom } from 'jotai'
import type { InstanceApi } from '@ks/api-client'
import { appNavigation, parseWebsiteSections } from '@ks/module-website'
import { WebsiteStorySektion, type WebsiteStoryGastgeber } from '@ks/module-website/react'
import { streamAdresse, storyPerspektiveGespeichertAtom, type AntwortArtWahl } from '@ks/module-story/react'

vi.mock('@ks/i18n/react', () => ({
  useTranslation: () => ({ t: (key: string, params?: Record<string, string | number>) => (params?.label ? `${key}:${params.label}` : key), locale: 'de' }),
}))

// Die Konversation prueft das Story-Paket; hier zaehlt, welchen Regelsatz die Sektion hineinreicht.
// `useNeuStellen` bleibt echt: Der Direkt-Knopf muss die sichtbare Frage wirklich neu stellen.
const zustand = vi.hoisted(() => ({ nachrichten: [] as unknown[], frageSenden: vi.fn(async () => undefined), regelsatz: [] as Array<string | undefined> }))
vi.mock('@ks/module-story/react', async (original) => {
  const echt = await original<typeof import('@ks/module-story/react')>()
  return {
    ...echt,
    useStoryKonversation: (p: { regelsatz?: string }) => {
      zustand.regelsatz.push(p.regelsatz)
      return {
        stand: 's', nachrichten: zustand.nachrichten, laeuft: false, schritte: [], fehler: null, fehlerDetail: null,
        antwortLaenge: 'mittel', setAntwortLaenge: vi.fn(), frageSenden: zustand.frageSenden,
      }
    },
  }
})

const sektion = (attrs = '') => parseWebsiteSections(`<!-- section layout=story${attrs} -->\n## Frag den Scout\n\n<!-- questions -->\n- Was ist das?\n<!-- /section -->`)[0]
const EINLADUNG = { name: 'einladung', label: 'Einladung zu den Sitzungen', description: 'Ein Absatz je Sitzung.' }
const KURZ = { name: 'kurz', label: 'Kurzfassung' }
const UEBERSICHT = 'chat.perspectivePage.answerKindOverview'
const PERSPEKTIVE = { targetLanguage: 'de', character: [], accessPerspective: [], socialContext: 'undefined', genderInclusive: true, llmModel: 'm' } as WebsiteStoryGastgeber['perspektive']

/** Wie der echte Dialog beim Speichern: Wahl melden und im selben Zug den Zaehler „gespeichert" erhoehen. */
function Speichern({ antwortArt, name }: { antwortArt: AntwortArtWahl; name: string | null }) {
  const gespeichert = useSetAtom(storyPerspektiveGespeichertAtom)
  return <button onClick={() => { antwortArt.onWahl(name); gespeichert((n) => n + 1) }}>{`speichere ${name ?? 'uebersicht'}`}</button>
}

function aufbau(attrs: string, teil: Partial<WebsiteStoryGastgeber>) {
  const instanz: InstanceApi = {
    baseUrl: 'https://instanz.example',
    url: (p) => `https://instanz.example${p}`,
    fetch: async () => new Response(JSON.stringify({ total: 7, items: [] }), { status: 200 }),
  }
  const g: WebsiteStoryGastgeber = {
    instanz, angemeldet: false, perspektive: PERSPEKTIVE,
    eingabe: { platzhalter: 'Deine Frage …', laedt: false, fehler: null },
    // Der Dialog des Tests: nennt die Auswahl und waehlt per Knopf (wie das Speichern des echten Dialogs).
    perspektiveDialog: ({ offen, antwortArt }) => (offen ? (
      <div data-testid="dialog">
        <span data-testid="wert">{antwortArt ? String(antwortArt.wert) : 'ohne'}</span>
        {antwortArt?.arten.map((a) => <button key={a.name} onClick={() => antwortArt.onWahl(a.name)}>{`waehle ${a.name}`}</button>)}
        {antwortArt && <button onClick={() => antwortArt.onWahl(null)}>waehle uebersicht</button>}
        {antwortArt && <Speichern antwortArt={antwortArt} name="einladung" />}
      </div>
    ) : null),
    ...teil,
  }
  const r = render(<Provider store={createStore()}><WebsiteStorySektion libraryId="lib" section={sektion(attrs)} gastgeber={g} navigation={appNavigation()} /></Provider>)
  return r
}

const paar = [
  { id: 'f1', art: 'frage', text: 'Frage 1', createdAt: '2026-12-01', queryId: 'q-1' },
  { id: 'a1', art: 'antwort', text: 'Antwort 1', createdAt: '2026-12-01', queryId: 'q-1', belege: [] },
]
const letzterRegelsatz = () => zustand.regelsatz[zustand.regelsatz.length - 1]
const labels = (c: HTMLElement) => [...c.querySelectorAll('[data-story-einstellungen] [data-perspektive-labels] > span')].map((l) => l.textContent)

afterEach(() => {
  cleanup()
  zustand.nachrichten = []
  zustand.regelsatz = []
  zustand.frageSenden.mockClear()
})

describe('Fragen-Sektion: Art der Antwort', () => {
  it('ohne Regelsatz mit Bezeichnung: keine Auswahl, kein Label, kein zweiter Knopf — rules= der Sektion gilt weiter', () => {
    zustand.nachrichten = paar
    const { container } = aufbau(' rules=intern', { antwortArten: [] })
    expect(letzterRegelsatz()).toBe('intern')
    expect(labels(container)).toEqual(['DE', 'chat.answerLengthLabels.mittel', 'm'])
    expect(container.querySelector('[data-story-andere-art-knopf]')).toBeNull()
    // Der Knopf „neu generieren" steht allein und bleibt beschriftet wie bisher.
    expect(container.querySelector('[data-story-neu-perspektive-knopf]')?.textContent).toBe('website.story.neuPerspektive')
    fireEvent.click(container.querySelector('[data-story-einstellungen]') as Element)
    expect(screen.getByTestId('wert').textContent).toBe('ohne')
  })

  it('vorbelegt ist rules= der Sektion: Label in der Zeile vor dem Modell, der Dialog bekommt Auswahl und Wert', () => {
    const { container } = aufbau(' rules=einladung', { antwortArten: [EINLADUNG] })
    expect(letzterRegelsatz()).toBe('einladung')
    expect(labels(container)).toEqual(['DE', 'chat.answerLengthLabels.mittel', 'Einladung zu den Sitzungen', 'm'])
    fireEvent.click(container.querySelector('[data-story-einstellungen]') as Element)
    expect(screen.getByTestId('wert').textContent).toBe('einladung')
  })

  it('ohne rules= ist die Uebersicht vorbelegt und heisst ueberall gleich', () => {
    const { container } = aufbau('', { antwortArten: [EINLADUNG] })
    expect(letzterRegelsatz()).toBeUndefined()
    expect(labels(container)).toContain(UEBERSICHT)
  })

  it('die Wahl im Dialog landet als rules in der Anfrage; die Uebersicht schickt kein rules', () => {
    const { container } = aufbau('', { antwortArten: [EINLADUNG] })
    fireEvent.click(container.querySelector('[data-story-einstellungen]') as Element)
    fireEvent.click(screen.getByText('waehle einladung'))
    expect(letzterRegelsatz()).toBe('einladung')
    expect(labels(container)).toContain('Einladung zu den Sitzungen')
    expect(streamAdresse('lib', { perspektive: PERSPEKTIVE, antwortLaenge: 'mittel', chatId: null, regelsatz: letzterRegelsatz() })).toContain('&rules=einladung')
    fireEvent.click(screen.getByText('waehle uebersicht'))
    expect(letzterRegelsatz()).toBeUndefined()
    expect(streamAdresse('lib', { perspektive: PERSPEKTIVE, antwortLaenge: 'mittel', chatId: null, regelsatz: letzterRegelsatz() })).not.toContain('rules=')
  })

  it('zwei Arten: der Direkt-Knopf traegt die Bezeichnung der anderen Art und stellt die sichtbare Frage neu', () => {
    zustand.nachrichten = paar
    const { container } = aufbau(' rules=einladung', { antwortArten: [EINLADUNG] })
    const knopf = container.querySelector('[data-antwort] [data-story-andere-art-knopf]') as HTMLButtonElement
    expect(knopf.getAttribute('data-story-andere-art-knopf')).toBe('direkt')
    expect(knopf.textContent).toBe(UEBERSICHT)
    expect(knopf.title).toBe(`website.story.andereArt:${UEBERSICHT}`)
    fireEvent.click(knopf)
    expect(letzterRegelsatz()).toBeUndefined()
    expect(zustand.frageSenden).toHaveBeenCalledTimes(1)
    expect(zustand.frageSenden).toHaveBeenCalledWith('Frage 1')
    // Danach fuehrt derselbe Knopf zurueck zur Einladung.
    const zurueck = container.querySelector('[data-story-andere-art-knopf]') as HTMLButtonElement
    expect(zurueck.textContent).toBe('Einladung zu den Sitzungen')
    fireEvent.click(zurueck)
    expect(letzterRegelsatz()).toBe('einladung')
    expect(zustand.frageSenden).toHaveBeenCalledTimes(2)
  })

  it('die Wahl im Dialog stellt die sichtbare Frage neu — erst mit dem Speichern, nicht schon mit der Wahl', () => {
    zustand.nachrichten = paar
    const { container } = aufbau('', { antwortArten: [EINLADUNG] })
    fireEvent.click(container.querySelector('[data-story-einstellungen]') as Element)
    // Ohne den Zaehler des Dialogs keine neue Frage (jede Frage kostet einen Modellaufruf).
    fireEvent.click(screen.getByText('waehle uebersicht'))
    expect(zustand.frageSenden).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('speichere einladung'))
    expect(letzterRegelsatz()).toBe('einladung')
    expect(zustand.frageSenden).toHaveBeenCalledTimes(1)
    expect(zustand.frageSenden).toHaveBeenCalledWith('Frage 1')
  })

  it('mehr als zwei Arten: der zweite Knopf oeffnet den Dialog', () => {
    zustand.nachrichten = paar
    const { container } = aufbau(' rules=einladung', { antwortArten: [EINLADUNG, KURZ] })
    const knopf = container.querySelector('[data-story-andere-art-knopf]') as HTMLButtonElement
    expect(knopf.getAttribute('data-story-andere-art-knopf')).toBe('dialog')
    expect(knopf.textContent).toBe('website.story.artAendern')
    fireEvent.click(knopf)
    expect(screen.getByTestId('wert').textContent).toBe('einladung')
    expect(zustand.frageSenden).not.toHaveBeenCalled()
  })

  it('Vorgabe ohne Bezeichnung neben waehlbaren Arten: gilt weiter, kein Label, der Knopf fuehrt in den Dialog', () => {
    zustand.nachrichten = paar
    const { container } = aufbau(' rules=intern', { antwortArten: [EINLADUNG] })
    expect(letzterRegelsatz()).toBe('intern')
    expect(labels(container)).toEqual(['DE', 'chat.answerLengthLabels.mittel', 'm'])
    expect(container.querySelector('[data-story-andere-art-knopf]')?.getAttribute('data-story-andere-art-knopf')).toBe('dialog')
  })

  it('die Knopfzeile bricht nicht um: zwei Knoepfe in einer Zeile ohne Umbruch, der Text steht im Tooltip', () => {
    zustand.nachrichten = paar
    const { container } = aufbau(' rules=einladung', { antwortArten: [EINLADUNG] })
    const zeile = container.querySelector('[data-story-antwort-knoepfe] > div') as HTMLElement
    expect(zeile.className).toContain('flex-nowrap')
    expect(zeile.querySelectorAll('button')).toHaveLength(2)
    for (const knopf of zeile.querySelectorAll('button')) {
      expect(knopf.title).not.toBe('')
      expect(knopf.querySelector('span')?.className).toContain('hidden')
    }
  })
})
