// @vitest-environment jsdom
/**
 * Owner 25.12.2026: Der Kopf „Antwort auf …" ueberlagerte die Botschaft der Wolke — der Server war
 * fertig, die Animation noch nicht. Er blendet jetzt mit der Antwort ein, nicht vorher.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { parseWebsiteSections } from '@ks/module-website'
import { WebsiteStorySektionRahmen } from '../../../packages/module-website/src/react/website-story-sektion-rahmen'

vi.mock('@ks/i18n/react', () => ({ useTranslation: () => ({ t: (key: string) => key, locale: 'de' }) }))

const SEKTION = parseWebsiteSections('<!-- section layout=story -->\n## Frag\n<!-- /section -->')[0]
const VERBORGEN = '[&_[data-story-antwort-kopf]]:invisible'
const EINBLENDEN = '[&_[data-story-antwort-kopf]]:[animation:ks-antwort-ein_1400ms_ease_both]'

function klassen(fragt: boolean): DOMTokenList {
  const { container } = render(
    <WebsiteStorySektionRahmen section={SEKTION} teppich={<div />} fragt={fragt}><div data-story-antwort-kopf /></WebsiteStorySektionRahmen>,
  )
  const vordergrund = container.querySelector('[data-story-antwort-kopf]')?.closest('.z-10')
  if (!vordergrund) throw new Error('Vordergrund der Sektion fehlt')
  return vordergrund.classList
}

afterEach(cleanup)

describe('Rahmen der Fragen-Sektion: Kopf der Antwort', () => {
  it('bleibt verborgen, solange die Animation laeuft', () => {
    const k = klassen(true)
    expect(k.contains(VERBORGEN)).toBe(true)
    expect(k.contains(EINBLENDEN)).toBe(false)
  })

  it('blendet danach mit der Antwort ein', () => {
    const k = klassen(false)
    expect(k.contains(VERBORGEN)).toBe(false)
    expect(k.contains(EINBLENDEN)).toBe(true)
  })
})
