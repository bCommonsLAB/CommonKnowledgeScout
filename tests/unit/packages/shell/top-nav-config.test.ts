import { describe, it, expect } from 'vitest'
import { buildTopNavConfig } from '@ks/shell'

function t(key: string): string {
  return key
}

describe('buildTopNavConfig', () => {
  it('zeigt fuer anonyme Nutzer nur die minimale oeffentliche Navigation und kein Zahnrad-Menue', () => {
    const result = buildTopNavConfig({
      isCreator: false,
      agentViewEnabled: false,
      webViewEnabled: false,
      webViewTestHref: '',
      wartekorbEnabled: true,
      t,
    })

    expect(result.publicNavItems.map((item) => item.href)).toEqual(['/'])
    expect(result.secondaryNavItems).toEqual([])
    expect(result.showMoreMenu).toBe(false)
  })

  it('zeigt fuer Creator die erweiterten Bereiche weiterhin an', () => {
    const result = buildTopNavConfig({
      isCreator: true,
      agentViewEnabled: true,
      webViewEnabled: true,
      webViewTestHref: '/explore/test?view=site',
      wartekorbEnabled: true,
      t,
    })

    expect(result.publicNavItems.map((item) => item.href)).toEqual(['/', '/docs/'])
    expect(result.primaryProtectedNavItems.map((item) => item.href)).toContain('/library')
    // Agentensicht steht direkt neben dem Archiv (Projektauftrag Welle 2).
    expect(result.primaryProtectedNavItems.map((item) => item.href)).toContain('/library/agent-view')
    expect(result.primaryProtectedNavItems.map((item) => item.href)).toContain('/library/gallery')
    expect(result.primaryProtectedNavItems.map((item) => item.href)).toContain('/library/inbox')
    expect(result.primaryProtectedNavItems.map((item) => item.href)).toContain('/explore/test?view=site')
    expect(result.secondaryNavItems.map((item) => item.href)).toEqual([
      '/templates',
      '/event-monitor',
      '/session-manager',
    ])
    expect(result.showMoreMenu).toBe(true)
  })

  it('verbirgt die Agentensicht, wenn die aktive Library sie nicht aktiviert hat (Default aus)', () => {
    const result = buildTopNavConfig({
      isCreator: true,
      agentViewEnabled: false,
      webViewEnabled: false,
      webViewTestHref: '',
      wartekorbEnabled: true,
      t,
    })

    expect(result.primaryProtectedNavItems.map((item) => item.href)).not.toContain('/library/agent-view')
    // Die uebrige Creator-Navigation bleibt unveraendert.
    expect(result.primaryProtectedNavItems.map((item) => item.href)).toContain('/library')
  })

  it('zeigt „Verbrauch" im Archiv fuer jede Library als letzten Punkt — auch ohne Website und nicht oeffentlich', () => {
    const result = buildTopNavConfig({
      isCreator: true,
      agentViewEnabled: false,
      webViewEnabled: false,
      webViewTestHref: '',
      wartekorbEnabled: true,
      t,
    })

    expect(result.primaryProtectedNavItems.at(-1)).toEqual({
      name: 'navigation.verbrauch',
      href: '/library/verbrauch',
    })
  })

  it('Explore-Kontext MIT Website: Home | Inhalte | Story Mode (auch anonym)', () => {
    const result = buildTopNavConfig({
      isCreator: false,
      agentViewEnabled: false,
      webViewEnabled: true,
      webViewTestHref: '/explore/oldiesforfuture?view=site',
      wartekorbEnabled: true,
      exploreContext: { slug: 'oldiesforfuture', siteEnabled: true },
      t,
    })

    expect(result.publicNavItems.map((item) => item.href)).toEqual([
      '/explore/oldiesforfuture',
      '/explore/oldiesforfuture?view=gallery',
      '/explore/oldiesforfuture?mode=story',
      '/explore/oldiesforfuture/verbrauch',
    ])
    expect(result.publicNavItems.at(-1)?.name).toBe('navigation.verbrauch')
    expect(result.primaryProtectedNavItems).toEqual([])
    expect(result.showMoreMenu).toBe(false)
  })

  it('Explore-Kontext fuer Creator: Zahnrad-Menue mit den Einstellungen (Library-Domaene, 14.12.2026)', () => {
    const result = buildTopNavConfig({
      isCreator: true,
      agentViewEnabled: false,
      webViewEnabled: true,
      webViewTestHref: '',
      wartekorbEnabled: false,
      exploreContext: { slug: 'beispiel', siteEnabled: true, homeHref: '/' },
      t,
    })
    expect(result.showMoreMenu).toBe(true)
    expect(result.secondaryNavItems).toEqual([])
  })

  it('Explore-Kontext OHNE Website: Home (KS-Startseite) | Inhalte (Basis-Link) | Story Mode', () => {
    const result = buildTopNavConfig({
      isCreator: false,
      agentViewEnabled: false,
      webViewEnabled: false,
      webViewTestHref: '',
      wartekorbEnabled: true,
      exploreContext: { slug: 'klimarat', siteEnabled: false },
      t,
    })

    // C1b: „Home" fuehrt zurueck auf die KnowledgeScout-Startseite —
    // vorher gab es aus einer Library keinen Weg zurueck.
    expect(result.publicNavItems.map((item) => item.href)).toEqual([
      '/',
      '/explore/klimarat',
      '/explore/klimarat?mode=story',
      '/explore/klimarat/verbrauch',
    ])
  })

  it('Explore-Kontext MIT Website: sitePages (z. B. Kontakt) am ENDE der Liste', () => {
    const result = buildTopNavConfig({
      isCreator: false,
      agentViewEnabled: false,
      webViewEnabled: true,
      webViewTestHref: '/explore/oldiesforfuture?view=site',
      wartekorbEnabled: true,
      exploreContext: {
        slug: 'oldiesforfuture',
        siteEnabled: true,
        sitePages: [{ name: 'Kontakt', href: '/explore/oldiesforfuture?site=kontakt' }],
      },
      t,
    })

    expect(result.publicNavItems.map((item) => item.href)).toEqual([
      '/explore/oldiesforfuture',
      '/explore/oldiesforfuture?view=gallery',
      '/explore/oldiesforfuture?mode=story',
      '/explore/oldiesforfuture?site=kontakt',
      '/explore/oldiesforfuture/verbrauch',
    ])
  })

  it('Domain-Root: homeHref `/` + sitePages mit `/?site=`-Links am Ende', () => {
    const result = buildTopNavConfig({
      isCreator: false,
      agentViewEnabled: false,
      webViewEnabled: false,
      webViewTestHref: '',
      wartekorbEnabled: true,
      exploreContext: {
        slug: 'oldiesforfuture',
        siteEnabled: true,
        homeHref: '/',
        sitePages: [{ name: 'Kontakt', href: '/?site=kontakt' }],
      },
      t,
    })

    expect(result.publicNavItems.map((item) => item.href)).toEqual([
      '/',
      '/explore/oldiesforfuture?view=gallery',
      '/explore/oldiesforfuture?mode=story',
      '/?site=kontakt',
      '/explore/oldiesforfuture/verbrauch',
    ])
  })

  it('Explore-Kontext: Creator behalten Archiv + Wartekorb als geschuetzte Punkte', () => {
    const result = buildTopNavConfig({
      isCreator: true,
      agentViewEnabled: false,
      webViewEnabled: true,
      webViewTestHref: '/explore/oldiesforfuture?view=site',
      wartekorbEnabled: true,
      exploreContext: { slug: 'oldiesforfuture', siteEnabled: true },
      t,
    })

    expect(result.primaryProtectedNavItems.map((item) => item.href)).toEqual([
      '/library',
      '/library/inbox',
    ])
  })

  it('ohne mehrere Nutzer (Desktop, Welle O3) gibt es keinen Wartekorb', () => {
    const args = {
      isCreator: true,
      agentViewEnabled: false,
      webViewEnabled: false,
      webViewTestHref: '',
      wartekorbEnabled: false,
      t,
    }
    const ohneKontext = buildTopNavConfig(args)
    const mitKontext = buildTopNavConfig({
      ...args,
      exploreContext: { slug: 'beispiel', siteEnabled: false },
    })

    const alle = [
      ...ohneKontext.publicNavItems,
      ...ohneKontext.primaryProtectedNavItems,
      ...mitKontext.publicNavItems,
      ...mitKontext.primaryProtectedNavItems,
    ].map((item) => item.href)
    expect(alle).not.toContain('/library/inbox')
    expect(mitKontext.primaryProtectedNavItems.map((item) => item.href)).toEqual(['/library'])
  })
})
