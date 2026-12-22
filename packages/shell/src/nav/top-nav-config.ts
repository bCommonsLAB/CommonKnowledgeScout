export interface NavItem {
  name: string
  href: string
  newTab?: boolean
}

interface BuildTopNavConfigArgs {
  isCreator: boolean
  /**
   * Agentensicht der AKTIVEN Library (config.agentView.enabled, Default aus):
   * Der Menuepunkt ist ein Opt-in pro Library, kein Plattform-Standard.
   */
  agentViewEnabled: boolean
  webViewEnabled: boolean
  webViewTestHref: string
  /**
   * Wartekorb (Einreichungen zur Freigabe, ADR 0004): nur mit mehreren
   * Nutzern. Auf dem Desktop (Modus `lokal`, Welle O3) entfaellt er
   * (Owner 06.12.2026, Plan `library-lebenszyklus` §11.0).
   */
  wartekorbEnabled: boolean
  /**
   * Explore-Kontext: gerade angezeigte Library auf `/explore/<slug>` ODER
   * auf der Domain-Root (`/` mit host-gemappter Root-Library, Variante B).
   * Wenn gesetzt, bildet die TopNav die Modi der Library dynamisch ab
   * (Inhalte | Story Mode | Verbrauch; bei `siteEnabled` zusaetzlich Home = Website).
   * `homeHref` ueberschreibt das Home-Ziel (Domain-Root: `/` statt
   * `/explore/<slug>`). Gilt fuer anonyme UND eingeloggte Nutzer.
   * `sitePages` (C1b): dokumentgetriebene Website-Seiten (z. B. Kontakt),
   * direkt nach „Home" — ersetzt die zweite Menue-Leiste der Website.
   */
  exploreContext?: {
    slug: string
    siteEnabled: boolean
    homeHref?: string
    sitePages?: NavItem[]
    /** Per-Library-Beschriftung des Galerie-Menüpunkts (leer = t('gallery.gallery')). */
    galleryMenuLabel?: string
    /** BR8: Wir-Raum ueber den Link — nur Home und die Website-Seiten, keine Galerie, Story, Verbrauch. */
    nurWebsite?: boolean
  } | null
  t: (key: string) => string
}

interface TopNavConfig {
  publicNavItems: NavItem[]
  primaryProtectedNavItems: NavItem[]
  secondaryNavItems: NavItem[]
  showMoreMenu: boolean
}

/**
 * Hält die sichtbare Top-Navigation als reine Funktion.
 * So können wir das Verhalten für anonyme und Creator-Nutzer gezielt testen.
 */
export function buildTopNavConfig({
  isCreator,
  agentViewEnabled,
  webViewEnabled,
  webViewTestHref,
  wartekorbEnabled,
  exploreContext = null,
  t,
}: BuildTopNavConfigArgs): TopNavConfig {
  // Explore-Kontext: Die TopNav bildet die Modi der angezeigten Library
  // dynamisch ab — auch fuer anonyme Besucher. Bei Libraries MIT Website
  // (siteEnabled) ist „Home" die Website; die Website-Seiten (sitePages, C1b)
  // stehen ANS ENDE der Liste — untereinander dokumentgetrieben sortiert
  // (`menu_order`-Frontmatter, siehe useSiteMenuItems/selectMainMenuDocs).
  // OHNE Website fuehrt „Home" zurueck auf die KnowledgeScout-Startseite
  // (C1b: vorher gab es keinen Weg zurueck).
  // Creator behalten zusaetzlich ihre App-Navigation.
  if (exploreContext) {
    const base = `/explore/${encodeURIComponent(exploreContext.slug)}`
    const publicNavItems: NavItem[] = exploreContext.nurWebsite ? [
      { name: t('navigation.home'), href: exploreContext.homeHref ?? base },
      ...(exploreContext.sitePages ?? []),
    ] : [
      ...(exploreContext.siteEnabled
        ? [{ name: t('navigation.home'), href: exploreContext.homeHref ?? base }]
        : [{ name: t('navigation.home'), href: '/' }]),
      {
        // Per-Library-Label (z. B. „Unsere Aktionen") vor dem Übersetzungs-Default.
        name: exploreContext.galleryMenuLabel || t('gallery.gallery'),
        href: exploreContext.siteEnabled ? `${base}?view=gallery` : base,
      },
      { name: t('gallery.story'), href: `${base}?mode=story` },
      ...(exploreContext.siteEnabled ? exploreContext.sitePages ?? [] : []),
      // Owner 28.11.2026: die Verbrauchsseite der Library steht als letzter Punkt im Menue.
      { name: t('navigation.verbrauch'), href: `${base}/verbrauch` },
    ]
    return {
      publicNavItems,
      primaryProtectedNavItems: isCreator ? [
        { name: t('navigation.library'), href: '/library' },
        ...(wartekorbEnabled ? [{ name: 'Wartekorb', href: '/library/inbox' }] : []),
      ] : [],
      secondaryNavItems: [],
      showMoreMenu: false,
    }
  }

  const publicNavItems: NavItem[] = [
    {
      name: t('navigation.home'),
      href: '/',
    },
    ...(isCreator ? [{
      name: t('navigation.docs'),
      href: '/docs/',
    }] : []),
  ]

  const primaryProtectedNavItems: NavItem[] = isCreator ? [
    {
      name: t('navigation.library'),
      href: '/library',
    },
    ...(agentViewEnabled ? [{
      // Agentensicht (Projektauftrag Welle 2): steht bewusst NEBEN „Archiv" —
      // dieselbe Library, andere Frage („was versteht ein Agent davon?").
      // Nur wenn die aktive Library es aktiviert hat (Opt-in, Default aus).
      name: 'Agentensicht',
      href: '/library/agent-view',
    }] : []),
    {
      name: t('navigation.gallery'),
      href: '/library/gallery',
    },
    ...(wartekorbEnabled ? [{
      name: 'Wartekorb',
      href: '/library/inbox',
    }] : []),
    ...(webViewEnabled && webViewTestHref ? [{
      name: t('navigation.webView'),
      href: webViewTestHref,
      newTab: true,
    }] : []),
    {
      name: 'Story',
      href: '/library/gallery?mode=story',
    },
    // Owner 04.12.2026: „Verbrauch" fuer JEDE Library, nicht nur fuer oeffentliche
    // (dort steht er im Explore-Kontext) — wie dort als letzter Punkt.
    {
      name: t('navigation.verbrauch'),
      href: '/library/verbrauch',
    },
  ] : []

  const secondaryNavItems: NavItem[] = isCreator ? [
    {
      name: t('navigation.templates'),
      href: '/templates',
    },
    {
      name: t('navigation.eventMonitor'),
      href: '/event-monitor',
    },
    {
      name: t('navigation.sessionManager'),
      href: '/session-manager',
    },
  ] : []

  return {
    publicNavItems,
    primaryProtectedNavItems,
    secondaryNavItems,
    showMoreMenu: isCreator,
  }
}
