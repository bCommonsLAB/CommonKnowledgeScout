// @vitest-environment jsdom
/**
 * Art der Antwort in der Fragen-Sektion (Owner 01.12.2026): Hat die Library Regelsaetze mit
 * Bezeichnung, waehlt der Besucher zwischen ihnen und der „Uebersicht mit Belegen". Vorbelegt ist
 * `rules=` der Sektion; die Wahl geht als `rules` in die Anfrage. Am Anfang der Antwort stehen die
 * Arten als Reiter (statt des Worts „Antwort"); ein Tipp stellt dieselbe Frage in der anderen Art.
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
// `useNeuStellen` bleibt echt: Ein Reiter muss die sichtbare Frage wirklich neu stellen.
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
const reiter = (c: HTMLElement) => [...c.querySelectorAll('[data-antwort] [data-story-art-reiter] [role="tab"]')] as HTMLButtonElement[]
const aktiv = (c: HTMLElement) => reiter(c).filter((r) => r.getAttribute('aria-selected') === 'true').map((r) => r.textContent)

afterEach(() => {
  cleanup()
  zustand.nachrichten = []
  zustand.regelsatz = []
  zustand.frageSenden.mockClear()
})

describe('Fragen-Sektion: Art der Antwort', () => {
  it('ohne Regelsatz mit Bezeichnung: keine Reiter, das Wort „Antwort" bleibt — rules= der Sektion gilt weiter', () => {
    zustand.nachrichten = paar
    const { container } = aufbau(' rules=intern', { antwortArten: [] })
    expect(letzterRegelsatz()).toBe('intern')
    expect(container.querySelector('[data-story-art-reiter]')).toBeNull()
    expect(screen.getByText('story.konversation.antwort')).toBeTruthy()
    fireEvent.click(container.querySelector('[data-story-einstellungen]') as Element)
    expect(screen.getByTestId('wert').textContent).toBe('ohne')
  })

  it('vor der ersten Antwort gibt es keine Reiter; der Dialog bekommt Auswahl und Vorbelegung', () => {
    const { container } = aufbau(' rules=einladung', { antwortArten: [EINLADUNG] })
    expect(letzterRegelsatz()).toBe('einladung')
    expect(container.querySelector('[data-story-art-reiter]')).toBeNull()
    fireEvent.click(container.querySelector('[data-story-einstellungen]') as Element)
    expect(screen.getByTestId('wert').textContent).toBe('einladung')
  })

  it('Antwort: die Arten stehen als Reiter statt des Worts „Antwort"; markiert ist rules= der Sektion', () => {
    zustand.nachrichten = paar
    const { container } = aufbau(' rules=einladung', { antwortArten: [EINLADUNG] })
    expect(reiter(container).map((r) => r.textContent)).toEqual(['Einladung zu den Sitzungen', UEBERSICHT])
    expect(aktiv(container)).toEqual(['Einladung zu den Sitzungen'])
    expect(screen.queryByText('story.konversation.antwort')).toBeNull()
    // Die Erklaerung der Library steht im Tooltip.
    expect(reiter(container)[0].title).toBe('Ein Absatz je Sitzung.')
  })

  it('ohne rules= ist die Uebersicht markiert und heisst ueberall gleich', () => {
    zustand.nachrichten = paar
    const { container } = aufbau('', { antwortArten: [EINLADUNG] })
    expect(letzterRegelsatz()).toBeUndefined()
    expect(aktiv(container)).toEqual([UEBERSICHT])
  })

  it('ein Tipp auf den anderen Reiter stellt die sichtbare Frage in dieser Art neu; die Wahl landet als rules in der Anfrage', () => {
    zustand.nachrichten = paar
    const { container } = aufbau(' rules=einladung', { antwortArten: [EINLADUNG] })
    fireEvent.click(reiter(container)[1])
    expect(letzterRegelsatz()).toBeUndefined()
    expect(streamAdresse('lib', { perspektive: PERSPEKTIVE, antwortLaenge: 'mittel', chatId: null, regelsatz: letzterRegelsatz() })).not.toContain('rules=')
    expect(aktiv(container)).toEqual([UEBERSICHT])
    expect(zustand.frageSenden).toHaveBeenCalledTimes(1)
    expect(zustand.frageSenden).toHaveBeenCalledWith('Frage 1')
    fireEvent.click(reiter(container)[0])
    expect(letzterRegelsatz()).toBe('einladung')
    expect(streamAdresse('lib', { perspektive: PERSPEKTIVE, antwortLaenge: 'mittel', chatId: null, regelsatz: letzterRegelsatz() })).toContain('&rules=einladung')
    expect(zustand.frageSenden).toHaveBeenCalledTimes(2)
  })

  it('ein Tipp auf den schon markierten Reiter stellt nichts neu (jede Frage kostet einen Modellaufruf)', () => {
    zustand.nachrichten = paar
    const { container } = aufbau(' rules=einladung', { antwortArten: [EINLADUNG] })
    fireEvent.click(reiter(container)[0])
    expect(zustand.frageSenden).not.toHaveBeenCalled()
  })

  it('die Wahl im Dialog gilt weiter: neu gestellt wird erst mit dem Speichern, der Reiter zieht mit', () => {
    zustand.nachrichten = paar
    const { container } = aufbau('', { antwortArten: [EINLADUNG] })
    fireEvent.click(container.querySelector('[data-story-einstellungen]') as Element)
    fireEvent.click(screen.getByText('waehle uebersicht'))
    expect(zustand.frageSenden).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('speichere einladung'))
    expect(letzterRegelsatz()).toBe('einladung')
    expect(aktiv(container)).toEqual(['Einladung zu den Sitzungen'])
    expect(zustand.frageSenden).toHaveBeenCalledTimes(1)
  })

  it('mehr als zwei Arten: alle als Reiter in einer Zeile, die nicht umbricht', () => {
    zustand.nachrichten = paar
    const { container } = aufbau(' rules=kurz', { antwortArten: [EINLADUNG, KURZ] })
    expect(reiter(container).map((r) => r.textContent)).toEqual(['Einladung zu den Sitzungen', 'Kurzfassung', UEBERSICHT])
    expect(aktiv(container)).toEqual(['Kurzfassung'])
    const zeile = container.querySelector('[data-story-art-reiter]') as HTMLElement
    expect(zeile.className).toContain('flex-nowrap')
    expect(zeile.className).toContain('overflow-x-auto')
  })

  it('Vorgabe ohne Bezeichnung neben waehlbaren Arten: gilt weiter, kein Reiter ist markiert', () => {
    zustand.nachrichten = paar
    const { container } = aufbau(' rules=intern', { antwortArten: [EINLADUNG] })
    expect(letzterRegelsatz()).toBe('intern')
    expect(reiter(container)).toHaveLength(2)
    expect(aktiv(container)).toEqual([])
  })

  it('am Ende der Antwort steht nur der Knopf „neu generieren", kein zweiter', () => {
    zustand.nachrichten = paar
    const { container } = aufbau(' rules=einladung', { antwortArten: [EINLADUNG] })
    expect(container.querySelector('[data-story-neu-perspektive-knopf]')?.textContent).toBe('website.story.neuPerspektive')
    expect(container.querySelector('[data-story-andere-art-knopf]')).toBeNull()
  })
})
