// @vitest-environment jsdom

/**
 * Welle BR8: was die Link-Sicht eines Wir-Raums zeigt — reine Regeln und der
 * Renderer `WebsiteDetail` mit Tuerschild, dazu das Menue und die Befunde fuer
 * `seite_pruefen`.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { appNavigation, besucherSicht, nurSeitenNavigation } from '@ks/module-website'
import { WebsiteDetail } from '@ks/module-website/react'
import { buildTopNavConfig } from '@ks/shell'
import { linkSichtWirkung, websiteUeberLinkSichtbar, istWebsiteSeite } from '@/lib/website/link-sicht'
import { fremdeSehen } from '@/lib/website/link-sicht-befunde'

vi.mock('@ks/i18n/react', () => ({ useTranslation: () => ({ t: (key: string) => key, locale: 'de' }) }))

const SEITE = [
  '<!-- section layout=text-only -->', '## Willkommen', '', 'Text der Gruppe. [Galerie](?view=gallery)', '<!-- /section -->',
  '<!-- section layout=story -->', '## Fragen', '<!-- questions -->', '- Wie geht es weiter?', '<!-- /section -->',
  '<!-- section layout=topics -->', '## Themen', '<!-- /section -->',
  '<!-- section layout=banner -->', '## Mehr aus der Bibliothek', '<!-- /section -->',
].join('\n')

afterEach(() => cleanup())

describe('Schalter-Regel', () => {
  it('wirkt nur bei nicht oeffentlicher Library mit Website und Schalter', () => {
    expect(linkSichtWirkung(undefined)).toBe('aus')
    expect(linkSichtWirkung({ siteEnabled: true })).toBe('aus')
    expect(linkSichtWirkung({ siteEnabled: true, siteLinkVisible: true })).toBe('wirksam')
    expect(linkSichtWirkung({ siteLinkVisible: true })).toBe('ohne_website')
    expect(linkSichtWirkung({ isPublic: true, siteEnabled: true, siteLinkVisible: true })).toBe('oeffentlich')
    expect(websiteUeberLinkSichtbar({ isPublic: true, siteEnabled: true, siteLinkVisible: true })).toBe(false)
    expect(istWebsiteSeite({ detailViewType: 'website' })).toBe(true)
    expect(istWebsiteSeite({ detailViewType: 'session' })).toBe(false)
    expect(istWebsiteSeite(undefined)).toBe(false)
  })
})

describe('Sektionen der Link-Sicht', () => {
  it('WebsiteDetail mit der Fassung fuer Fremde: Text ja, EIN Tuerschild mit Knopf, kein Banner, kein Galerie-Link', () => {
    const { markdown } = besucherSicht(SEITE, { wirRaum: true, rasterUnterSeite: true })
    render(
      <WebsiteDetail
        data={{ fileId: 'f1', title: 'Start', markdown }}
        bannerSlot={<div data-testid="banner" />}
        storySlot={() => <div data-testid="chat" />}
        navigation={nurSeitenNavigation(appNavigation())}
        tuerschildKnopf={<button>anfragen</button>}
      />,
    )
    expect(screen.getByText('Willkommen')).toBeTruthy()
    expect(screen.getAllByText('explore.tuerschildTitel')).toHaveLength(1)
    expect(screen.getAllByText('anfragen')).toHaveLength(1)
    expect(screen.queryByTestId('chat')).toBeNull()
    expect(screen.queryByTestId('banner')).toBeNull()
    expect(screen.queryByText('Mehr aus der Bibliothek')).toBeNull()
    expect(document.querySelector('a[href*="view=gallery"]')).toBeNull()
  })

  it('WebsiteDetail mit Zugang: unveraendert (Chat und Banner)', () => {
    render(<WebsiteDetail data={{ fileId: 'f1', title: 'Start', markdown: SEITE }} bannerSlot={<div data-testid="banner" />} storySlot={() => <div data-testid="chat" />} />)
    expect(screen.getAllByTestId('chat')).toHaveLength(2)
    expect(screen.getByTestId('banner')).toBeTruthy()
  })
})

describe('Navigation und Menue', () => {
  it('nurSeitenNavigation: nur Seiten haben eine Adresse', () => {
    const nav = nurSeitenNavigation(appNavigation())
    expect(nav.weg({ art: 'seite', seite: 'kontakt' })?.href).toBe('?site=kontakt')
    expect(nav.weg({ art: 'galerie' })).toBeNull()
    expect(nav.weg({ art: 'dokument', slug: 'a' })).toBeNull()
    expect(nav.weg({ art: 'story' })).toBeNull()
  })

  it('TopNav der Link-Sicht: nur Home und Website-Seiten', () => {
    const { publicNavItems } = buildTopNavConfig({
      isCreator: false, agentViewEnabled: false, webViewEnabled: true, webViewTestHref: '', wartekorbEnabled: false, t: (k) => k,
      exploreContext: { slug: 'wir', siteEnabled: true, nurWebsite: true, sitePages: [{ name: 'Kontakt', href: '/explore/wir?site=kontakt' }] },
    })
    expect(publicNavItems.map((i) => i.href)).toEqual(['/explore/wir', '/explore/wir?site=kontakt'])
  })
})

describe('Befunde fuer seite_pruefen', () => {
  it('Wir-Raum: nennt offene Abschnitte, Tuerschilder und Wege in den Bestand', () => {
    const sicht = fremdeSehen({ markdown: SEITE, cta_url: '?mode=story' }, true)
    expect(sicht?.offen).toEqual(['Abschnitt 1 „Willkommen“'])
    expect(sicht?.ausgeblendet).toHaveLength(4)
    expect(sicht?.ausgeblendet[0]).toContain('Abschnitt 2 „Fragen“ (Fragen)')
  })

  it('oeffentlich ohne Attribut: nichts geschuetzt; unlesbare Marker: null', () => {
    expect(fremdeSehen({ markdown: SEITE }, false)?.ausgeblendet).toEqual([])
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(fremdeSehen({ markdown: '<!-- section sichtbar=x -->\nA\n<!-- /section -->' }, false)).toBeNull()
  })
})
