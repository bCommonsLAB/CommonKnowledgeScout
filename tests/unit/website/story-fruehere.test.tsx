// @vitest-environment jsdom
/**
 * Verweis „N fruehere Fragen“ unter der Antwort (08.11.2026), seit WE3 ueber
 * `WebsiteNavigation` (Ziel `story` mit `frage`): in der App Site-Modus
 * Rueckruf mit `q`, Root-Modus Adresse des Story-Modus mit `q`; ohne Weg
 * entfaellt der Verweis.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { FrageAntwort } from '@ks/module-story/react'
import { appNavigation } from '@ks/module-website'
import { StoryFruehereFragen } from '@ks/module-website/react'

vi.mock('@ks/i18n/react', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, string | number>) => (params ? `${key}:${Object.values(params).join(',')}` : key),
    locale: 'de',
  }),
}))

const PAARE = [
  { frage: { queryId: 'q-1' }, antwort: { queryId: 'q-1' } },
  { frage: { queryId: 'q-2' }, antwort: { queryId: 'q-2' } },
  { frage: { queryId: 'q-3' } },
] as unknown as FrageAntwort[]

afterEach(cleanup)

describe('StoryFruehereFragen', () => {
  it('Site-Modus: Klick wechselt mit der juengsten frueheren Frage', () => {
    const onShowStory = vi.fn()
    render(<StoryFruehereFragen paare={PAARE} fruehere={2} navigation={appNavigation({ onShowStory })} />)
    const link = screen.getByText('website.story.fruehereFragen.many:2')
    expect(link.getAttribute('href')).toBe('?mode=story&q=q-2')
    expect(fireEvent.click(link)).toBe(false)
    expect(onShowStory).toHaveBeenCalledWith({ q: 'q-2' })
  })

  it('Root-Modus: Adresse des Story-Modus mit q, ohne Rueckruf', () => {
    render(<StoryFruehereFragen paare={PAARE} fruehere={2} navigation={appNavigation({ galleryBaseHref: '/explore/x?view=gallery', storyBaseHref: '/explore/x?mode=story' })} />)
    const link = screen.getByText('website.story.fruehereFragen.many:2')
    expect(link.getAttribute('href')).toBe('/explore/x?mode=story&q=q-2')
    expect(fireEvent.click(link)).toBe(true)
  })

  it('juengste Antwort geschlossen: sie zaehlt mit und ist das Ziel des Verweises', () => {
    render(<StoryFruehereFragen paare={PAARE} fruehere={3} navigation={appNavigation()} />)
    expect(screen.getByText('website.story.fruehereFragen.many:3').getAttribute('href')).toBe('?mode=story&q=q-3')
  })

  it('hoechstens ein Paar: kein Verweis', () => {
    const { container } = render(<StoryFruehereFragen paare={PAARE.slice(0, 1)} fruehere={0} navigation={appNavigation()} />)
    expect(container.innerHTML).toBe('')
  })
})

describe('StoryFruehereFragen ohne Weg', () => {
  it('die Container-Seite hat keinen Story-Modus: kein Verweis, eine Meldung', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { container } = render(<StoryFruehereFragen paare={PAARE} fruehere={2} navigation={{ weg: () => null }} />)
    expect(container.innerHTML).toBe('')
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})
