// @vitest-environment jsdom

/**
 * Welle BR8: was die Link-Sicht eines Wir-Raums zeigt — reine Regeln und der
 * Renderer `WebsiteDetail` mit `nurSeiten`, dazu das Menue und die Befunde fuer
 * `seite_pruefen`.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { appNavigation, linkSichtSektion, LINK_SICHT_SEKTIONEN, nurSeitenNavigation } from '@ks/module-website'
import { WebsiteDetail } from '@ks/module-website/react'
import { buildTopNavConfig } from '@ks/shell'
import { linkSichtWirkung, websiteUeberLinkSichtbar, istWebsiteSeite } from '@/lib/website/link-sicht'
import { linkSichtAusblendungen } from '@/lib/website/link-sicht-befunde'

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
  it('Text zeigen, Fragen und Themen als Hinweis, Banner aus', () => {
    expect(LINK_SICHT_SEKTIONEN.story).toBe('hinweis')
    expect(LINK_SICHT_SEKTIONEN.topics).toBe('hinweis')
    expect(LINK_SICHT_SEKTIONEN.banner).toBe('ausblenden')
    expect(LINK_SICHT_SEKTIONEN['text-only']).toBe('zeigen')
  })

  it('unbekannter Sektionstyp: nicht rendern und laut melden', () => {
    const fehler = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(linkSichtSektion('neu-und-unbekannt')).toBe('ausblenden')
    expect(fehler).toHaveBeenCalled()
    fehler.mockRestore()
  })

  it('WebsiteDetail mit nurSeiten: Text ja, Fragefeld als Hinweis mit Anmelden, kein Banner, kein Galerie-Link', () => {
    render(
      <WebsiteDetail
        data={{ fileId: 'f1', title: 'Start', markdown: SEITE }}
        bannerSlot={<div data-testid="banner" />}
        storySlot={() => <div data-testid="chat" />}
        navigation={nurSeitenNavigation(appNavigation())}
        nurSeiten={{ anmelden: <button>anmelden</button> }}
      />,
    )
    expect(screen.getByText('Willkommen')).toBeTruthy()
    expect(screen.getAllByText('explore.fragenNurTeilnehmende')).toHaveLength(2)
    expect(screen.getAllByText('anmelden')).toHaveLength(2)
    expect(screen.queryByTestId('chat')).toBeNull()
    expect(screen.queryByTestId('banner')).toBeNull()
    expect(screen.queryByText('Wie geht es weiter?')).toBeNull()
    expect(screen.queryByText('Mehr aus der Bibliothek')).toBeNull()
    expect(document.querySelector('a[href*="view=gallery"]')).toBeNull()
  })

  it('WebsiteDetail ohne nurSeiten: unveraendert (Chat und Banner)', () => {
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
  it('nennt Hinweis-Sektionen, Banner und Wege in den Bestand', () => {
    const befunde = linkSichtAusblendungen({ markdown: SEITE, ctaUrls: ['?mode=story'] })
    expect(befunde).toHaveLength(4)
    expect(befunde.join('\n')).toContain('layout=story')
    expect(befunde.join('\n')).toContain('layout=banner')
    expect(befunde.join('\n')).toContain('Galerie, Dokument oder Story-Modus')
  })

  it('Seite nur mit Text und banner_hidden: nichts auszublenden', () => {
    expect(linkSichtAusblendungen({ markdown: '<!-- section layout=text-only -->\nHallo\n<!-- /section -->', bannerHidden: true })).toEqual([])
  })
})
