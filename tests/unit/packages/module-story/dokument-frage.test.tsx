// @vitest-environment jsdom
/** Fragebox an einem Dokument: fragt nur dieses Dokument, eigene Sitzung, X raeumt die Antwort. */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createInstanceApi } from '@ks/api-client'
import { DokumentFrage, type Perspektive } from '@ks/module-story/react'

vi.mock('@ks/i18n/react', () => ({
  useTranslation: () => ({ t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${JSON.stringify(p)}` : k), locale: 'de' }),
}))
const perspektive: Perspektive = { targetLanguage: 'de', character: [], accessPerspective: [], socialContext: 'general', genderInclusive: true, llmModel: 'm' }

function antwort() {
  const text = `data: ${JSON.stringify({
    type: 'complete', answer: 'Es geht um Hitze [1] [2].', queryId: 'q1', chatId: 'c1', suggestedQuestions: [],
    references: [{ number: 1, fileId: 'dok-1', description: 'd', passages: [{ page: 7, excerpt: 'x' }, { page: 3, excerpt: 'y' }, { page: 7, excerpt: 'z' }] }],
  })}\n`
  const teile = [new TextEncoder().encode(text)]
  return { ok: true, status: 200, statusText: 'OK', body: { getReader: () => ({ read: async () => (teile.length ? { done: false, value: teile.shift() } : { done: true, value: undefined }) }) } }
}

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

function frage(text: string) {
  const feld = screen.getByRole('textbox')
  fireEvent.change(feld, { target: { value: text } })
  fireEvent.keyDown(feld, { key: 'Enter' })
}

describe('DokumentFrage', () => {
  it('fragt mit fileId, zeigt Antwort mit Seiten, Rueckfrage in derselben Sitzung, X beginnt neu', async () => {
    const holen = vi.fn(async (_url: string, _init?: RequestInit) => antwort())
    vi.stubGlobal('fetch', holen)
    const { container } = render(
      <DokumentFrage libraryId="lib" fileId="dok-1" instanz={createInstanceApi({ baseUrl: 'https://ks.example' })} isSignedIn={false} perspektive={perspektive} />,
    )
    const adresse = (i: number) => new URL(String(holen.mock.calls[i][0])).searchParams
    const sitzung = (i: number) => (JSON.parse(String(holen.mock.calls[i][1]?.body)) as { chatId?: string }).chatId
    const seiten = () => container.querySelector('[data-dokument-frage-seiten]')?.textContent

    expect(container.querySelector('[data-dokument-frage-antwort]')).toBeNull()
    frage('Worum geht es?')
    await waitFor(() => expect(seiten()).toContain('3, 7'))
    expect(adresse(0).getAll('fileId')).toEqual(['dok-1'])
    expect(sitzung(0)).toBeUndefined()
    expect(container.textContent).toContain('Es geht um Hitze.')

    frage('Und danach?')
    await waitFor(() => expect(holen).toHaveBeenCalledTimes(2))
    expect(sitzung(1)).toBe('c1')

    await waitFor(() => expect(container.querySelector('[data-dokument-frage-schliessen]')).not.toBeNull())
    fireEvent.click(container.querySelector('[data-dokument-frage-schliessen]')!)
    expect(container.querySelector('[data-dokument-frage-antwort]')).toBeNull()
    frage('Neu?')
    await waitFor(() => expect(holen).toHaveBeenCalledTimes(3))
    expect(sitzung(2)).toBeUndefined()
    await waitFor(() => expect(seiten()).toBeTruthy())
  })
})
