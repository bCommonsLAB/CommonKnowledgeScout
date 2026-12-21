"use client"

import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import * as React from "react"
import { Moon, Sun, Settings, Plus, Menu } from "lucide-react"
import { useTheme } from "next-themes"
import { useAtomValue } from "jotai"

import { cn } from "@/lib/utils"
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  ScrollArea,
  ScrollBar,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@ks/ui'
import { SignInButton, UserButton, SignedIn, SignedOut, useAuthCapabilities } from "@/lib/auth/client"
import { LibrarySwitcher } from "@/components/library/library-switcher"
import { useActiveLibrary, useLibraries } from "@ks/shell/react"
import { jobMonitorPanelOpenAtom } from "@/atoms/job-monitor-panel-open-atom"
import { LanguageSwitcher } from "@/components/shared/language-switcher"
import { useTranslation } from "@ks/i18n/react"
import { pickLocalized } from "@ks/contracts"
import { useScrollVisibility } from "@/hooks/use-scroll-visibility"
import { useUserRole } from "@/hooks/use-user-role"
import { useSiteMenuItems } from "@/hooks/use-site-menu-items"
import { buildTopNavConfig } from "@ks/shell"
import { SiteLogo } from "@/components/site-logo"
import { CreateLibraryWizardLazy } from "@/components/flows/create-library-wizard-lazy"

interface TopNavProps {
  /**
   * Domain-Root-Modus (Variante B): Slug der host-gemappten Root-Library.
   * Auf `/` einer eigenen Domain rendert die TopNav dann die Website-Modi
   * (Home = `/` | Inhalte | Story Mode) statt der KnowledgeScout-Navigation.
   */
  siteRootSlug?: string | null
}

export function TopNav({ siteRootSlug = null }: TopNavProps) {
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { theme, setTheme } = useTheme()
  const { t, locale } = useTranslation()
  const { isCreator } = useUserRole()
  const { multipleUsers } = useAuthCapabilities()
  
  // Statt Events verwenden wir Jotai
  const libraries = useLibraries()
  const activeLibrary = useActiveLibrary()
  const webViewEnabled = activeLibrary?.config?.publicPublishing?.siteEnabled === true
  const activeLibrarySlug =
    activeLibrary?.config?.publicPublishing?.slugName ||
    activeLibrary?.slug ||
    ''
  const webViewTestHref = activeLibrarySlug
    ? `/explore/${encodeURIComponent(activeLibrarySlug)}?view=site`
    : ''

  // Explore-Kontext: Auf `/explore/<slug>` bildet die TopNav die Modi der
  // angezeigten Library dynamisch ab (Home bei siteEnabled | Inhalte | Story
  // Mode) — fuer anonyme UND eingeloggte Nutzer. Die zweite Tab-Ebene in der
  // Galerie entfaellt (Redundanz).
  // Domain-Root-Modus (siteRootSlug): `/` einer eigenen Domain — gleiche Modi,
  // Home zeigt aber auf `/` (die shell-freie Landingpage der Domain).
  // Die Verbrauchsseite (`/explore/<slug>/verbrauch`) behaelt dasselbe Menue.
  const exploreSlugMatch = pathname?.match(/^\/explore\/([^/]+)(\/verbrauch)?$/)
  const aufVerbrauchsseite = exploreSlugMatch?.[2] !== undefined
  const exploreSlugFromPath = exploreSlugMatch ? decodeURIComponent(exploreSlugMatch[1]) : null
  const isDomainRoot = pathname === '/' && Boolean(siteRootSlug)
  // Per-Library-Beschriftung des Galerie-Menüpunkts (z. B. „Unsere Aktionen"):
  // Library im Atom über den Explore-Slug finden. Auf der anonymen Domain-Root
  // ist das Atom ggf. leer — dann greift der Übersetzungs-Default („Inhalte").
  const exploreSlug = isDomainRoot ? siteRootSlug : exploreSlugFromPath
  // ADR 0014: Fassung der Oberflaechensprache (die Explorer-Route liefert sie schon
  // aufgeloest; im eigenen Atom des Owners steht noch die Rohform mit `localized`).
  const galleryMenuLabel = pickLocalized(libraries.find(
    (lib) => lib.config?.publicPublishing?.slugName === exploreSlug,
  )?.config?.publicPublishing?.gallery, locale)?.menuLabel
  const exploreContext = isDomainRoot
    ? { slug: siteRootSlug as string, siteEnabled: true, homeHref: '/', galleryMenuLabel }
    : exploreSlugFromPath && exploreSlugFromPath !== 'pilot'
      ? {
          slug: exploreSlugFromPath,
          siteEnabled: webViewEnabled,
          galleryMenuLabel,
          // BR8: Wir-Raum ueber den Link — die TopNav zeigt nur die Seiten.
          nurWebsite: activeLibrary?.config?.publicPublishing?.nurWebsite === true,
        }
      : null

  // C1b: Website-Seiten (z. B. Kontakt) als TopNav-Punkte statt zweiter
  // Menue-Leiste. Nur im Site-Kontext (siteEnabled); Hook liefert sonst [].
  const siteMenuBaseHref = exploreContext?.siteEnabled
    ? exploreContext.homeHref ?? `/explore/${encodeURIComponent(exploreContext.slug)}`
    : null
  const sitePages = useSiteMenuItems(
    exploreContext?.siteEnabled ? exploreContext.slug : null,
    siteMenuBaseHref,
    locale,
  )

  // Prüfe ob Story-Modus aktiv ist
  const isStoryMode = searchParams?.get('mode') === 'story'

  const [open, setOpen] = React.useState(false)
  const [wizardOpen, setWizardOpen] = React.useState(false)

  // "Home" führt eingeloggte Creator auf das angemeldete Dashboard (/start),
  // anonyme Besucher weiterhin auf die Marketing-Startseite (/).
  // AUSNAHME Domain-Root: Home ist die Landingpage der Domain — kein /start-Mapping.
  const navHref = (href: string) => (href === '/' && isCreator && !isDomainRoot ? '/start' : href)

  // Hilfsfunktion um zu prüfen, ob ein Nav-Item aktiv ist
  const isActiveNavItem = (href: string) => {
    // Explore-Kontext: Modi-Punkte anhand der Query-Parameter der Explore-URL.
    if (exploreContext) {
      const viewParam = searchParams?.get('view')
      const modeParam = searchParams?.get('mode')
      const siteParam = searchParams?.get('site')
      // Verbrauchsseite: eigener Pfad statt Query-Parameter — dort ist kein Modus-Punkt aktiv.
      if (href.endsWith('/verbrauch')) return aufVerbrauchsseite
      if (aufVerbrauchsseite) return false
      // C1b: Website-Seiten-Punkt (?site=<slug>) — aktiv bei passendem Param.
      if (href.includes('?site=')) {
        return siteParam === decodeURIComponent(href.split('?site=')[1] ?? '')
      }
      // Explore-Basis/Modi ODER Home der Domain-Root (homeHref `/`).
      if (href.startsWith('/explore/') || href === exploreContext.homeHref) {
        if (href.endsWith('?view=gallery')) return viewParam === 'gallery' && modeParam !== 'story'
        if (href.endsWith('?mode=story')) return modeParam === 'story'
        // Basis-Link: bei siteEnabled = Home (Website-Startseite), sonst =
        // Inhalte. Aktiv, wenn kein Modus UND keine Website-Seite gewaehlt ist.
        return exploreContext.siteEnabled
          ? viewParam !== 'gallery' && modeParam !== 'story' && !siteParam
          : modeParam !== 'story'
      }
      // Andere Links (z. B. Home -> `/`, /library) fallen zu den App-Checks durch.
    }
    if (href === '/docs/') {
      return pathname?.startsWith('/docs') ?? false
    }
    if (href === '/templates') {
      return pathname?.startsWith('/templates') ?? false
    }
    if (href === '/event-monitor') {
      return pathname?.startsWith('/event-monitor') ?? false
    }
    if (href === '/session-manager') {
      return pathname?.startsWith('/session-manager') ?? false
    }
    if (href.includes('?mode=story')) {
      return pathname === '/library/gallery' && isStoryMode
    }
    if (href === '/library/gallery') {
      return pathname === '/library/gallery' && !isStoryMode
    }
    // navHref-Mapping beruecksichtigen (Home -> /start fuer Creator).
    return pathname === href || pathname === navHref(href)
  }
  
  // Auto-Hide beim Scrollen - verwendet gemeinsamen Hook
  const isVisible = useScrollVisibility()
  const jobMonitorOpen = useAtomValue(jobMonitorPanelOpenAtom)
  const showTopBar = isVisible && !jobMonitorOpen
  
  const {
    publicNavItems,
    primaryProtectedNavItems,
    secondaryNavItems,
    showMoreMenu,
  } = buildTopNavConfig({
    isCreator,
    // Opt-in pro Library (Default aus) — siehe BuildTopNavConfigArgs.
    agentViewEnabled: activeLibrary?.config?.agentView?.enabled === true,
    webViewEnabled,
    webViewTestHref,
    // Welle O3: ohne mehrere Nutzer (Desktop) kein Wartekorb.
    wartekorbEnabled: multipleUsers,
    exploreContext: exploreContext ? { ...exploreContext, sitePages } : null,
    t,
  })

  const hasSecondaryActive =
    pathname?.startsWith('/settings') === true ||
    secondaryNavItems.some((item) => isActiveNavItem(item.href))

  return (
    <>
      {/* Variante 1: Bar liegt fixed über dem Inhalt; der Layout-Wrapper reserviert/kollabiert
         seinerseits per padding-top den 64px-Platz, damit der „Rand“ beim Hide nicht stehen bleibt. */}
      <div 
        className={cn(
          "border-b bg-background transition-transform duration-300 ease-in-out fixed top-0 left-0 right-0 z-50",
          showTopBar ? "translate-y-0" : "-translate-y-full"
        )}
      >
        <div className="flex h-16 items-center px-4">
          {/* Hamburger links, bis <lg sichtbar */}
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden mr-2" aria-label="Menü">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72">
              <SheetHeader>
                <SheetTitle>Menü</SheetTitle>
              </SheetHeader>
              <div className="mt-4 space-y-2">
                {/* Öffentliche Navigationselemente - immer sichtbar */}
                {publicNavItems.map((item) => (
                  <Link
                    key={item.href}
                    href={navHref(item.href)}
                    onClick={() => setOpen(false)}
                    target={item.newTab ? "_blank" : undefined}
                    rel={item.newTab ? "noreferrer" : undefined}
                    className={cn(
                      "block rounded-md px-3 py-2 text-sm",
                      isActiveNavItem(item.href) ? "bg-muted text-primary" : "text-foreground hover:bg-muted"
                    )}
                  >
                    {item.name}
                  </Link>
                ))}
                
                {/* Geschützte Primärnavigation - nur für angemeldete Creator */}
                <SignedIn>
                  {primaryProtectedNavItems.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setOpen(false)}
                      target={item.newTab ? "_blank" : undefined}
                      rel={item.newTab ? "noreferrer" : undefined}
                      className={cn(
                        "block rounded-md px-3 py-2 text-sm",
                        isActiveNavItem(item.href) ? "bg-muted text-primary" : "text-foreground hover:bg-muted"
                      )}
                    >
                      {item.name}
                    </Link>
                  ))}
                </SignedIn>
                
                {secondaryNavItems.length > 0 && (
                  <>
                    <div className="pt-3 border-t" />
                    <div className="px-3 pb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Mehr
                    </div>
                    {secondaryNavItems.map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setOpen(false)}
                        className={cn(
                          "block rounded-md px-3 py-2 text-sm",
                          isActiveNavItem(item.href) ? "bg-muted text-primary" : "text-foreground hover:bg-muted"
                        )}
                      >
                        {item.name}
                      </Link>
                    ))}
                  </>
                )}

                <div className="pt-3 border-t" />
                {/* Settings + Dark Mode im Menü - nur für Creators */}
                <SignedIn>
                  <div className="space-y-2">
                    {isCreator && (
                      <Button
                        variant="ghost"
                        className="w-full justify-start"
                        onClick={() => { setOpen(false); router.push('/settings') }}
                      >
                        <Settings className="h-4 w-4 mr-2" /> Einstellungen
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      className="w-full justify-start"
                      onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
                    >
                      <Sun className="h-4 w-4 mr-2 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
                      <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
                      <span className="ml-6">Dark Mode</span>
                    </Button>
                  </div>
                </SignedIn>
              </div>
            </SheetContent>
          </Sheet>

          {/* Website-Logo (Phase C2): nur im Site-Kontext; hoeher als die Bar,
             ueberlappt den Folgeabschnitt. Ohne logoUrl rendert es nichts. */}
          {exploreContext && (
            <SiteLogo
              slug={exploreContext.slug}
              homeHref={exploreContext.homeHref ?? `/explore/${encodeURIComponent(exploreContext.slug)}`}
            />
          )}

          <ScrollArea className="max-w-[600px] lg:max-w-none hidden lg:block">
            <div className="flex items-center space-x-4">
              {/* Öffentliche Navigationselemente - immer sichtbar */}
              {publicNavItems.map((item) => (
                <Link
                  key={item.href}
                  href={navHref(item.href)}
                  target={item.newTab ? "_blank" : undefined}
                  rel={item.newTab ? "noreferrer" : undefined}
                  className={cn(
                    "flex h-7 items-center justify-center rounded-full px-4 text-center text-sm font-medium transition-colors hover:text-primary",
                    isActiveNavItem(item.href)
                      ? "bg-muted text-primary"
                      : "text-muted-foreground hover:text-primary"
                  )}
                >
                  {item.name}
                </Link>
              ))}
              
              {/* Geschützte Navigationselemente - nur für angemeldete Benutzer */}
              <SignedIn>
                {primaryProtectedNavItems.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    target={item.newTab ? "_blank" : undefined}
                    rel={item.newTab ? "noreferrer" : undefined}
                    className={cn(
                      "flex h-7 items-center justify-center rounded-full px-4 text-center text-sm font-medium transition-colors hover:text-primary",
                      isActiveNavItem(item.href)
                        ? "bg-muted text-primary"
                        : "text-muted-foreground hover:text-primary"
                    )}
                  >
                    {item.name}
                  </Link>
                ))}
              </SignedIn>
            </div>
            <ScrollBar orientation="horizontal" className="invisible" />
          </ScrollArea>
          <div className="ml-auto flex items-center space-x-2">
            {/* OPTIMIERUNG: Bibliotheks-Switcher nur wenn eingeloggt
                Im anonymen Modus werden Libraries nicht geladen und sind nicht sichtbar */}
            <SignedIn>
              {libraries.length > 0 ? (
                <div className="flex items-center gap-2">
                  <div className="w-[160px] sm:w-[180px] md:w-[200px]">
                    <LibrarySwitcher />
                  </div>
                </div>
              ) : (
                /* Neue Bibliothek Button für Creators ohne Bibliotheken */
                isCreator && (
                  <div className="flex items-center gap-2">
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            onClick={() => setWizardOpen(true)}
                            className="gap-2"
                          >
                            <Plus className="h-4 w-4" />
                            Neue Bibliothek
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          <p>Erste Bibliothek erstellen</p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                )
              )}
            </SignedIn>

            {showMoreMenu && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className={cn("rounded-full", hasSecondaryActive && "bg-muted")}
                  >
                    <Settings className="h-[1.2rem] w-[1.2rem]" />
                    <span className="sr-only">Mehr Optionen</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>Mehr</DropdownMenuLabel>
                  <SignedIn>
                    {isCreator && (
                      <>
                        <DropdownMenuItem onClick={() => router.push('/settings')}>
                          Einstellungen
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                      </>
                    )}
                  </SignedIn>
                  {secondaryNavItems.map((item) => (
                    <DropdownMenuItem
                      key={item.href}
                      onClick={() => router.push(item.href)}
                      className={isActiveNavItem(item.href) ? "bg-muted font-medium" : ""}
                    >
                      {item.name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            
            {/* Sprachumschalter - immer sichtbar */}
            <LanguageSwitcher />
            
            {/* Theme Toggle nur Desktop */}
            <Button
              variant="ghost"
              size="icon"
              className="hidden sm:inline-flex"
              onClick={() => setTheme(theme === "light" ? "dark" : "light")}
            >
              <Sun className="h-5 w-5 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
              <Moon className="absolute h-5 w-5 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
              <span className="sr-only">Toggle theme</span>
            </Button>

            <SignedOut>
              <SignInButton mode="modal">
                <Button variant="secondary" size="sm">
                  {t('common.signIn')}
                </Button>
              </SignInButton>
            </SignedOut>

            <SignedIn>
              <UserButton afterSignOutUrl="/" />
            </SignedIn>
          </div>
        </div>
      </div>

      {/* Anlage-Wizard (Petra-Flow): vom "Neue Bibliothek"-Button geöffnet */}
      <CreateLibraryWizardLazy open={wizardOpen} onOpenChange={setWizardOpen} />
    </>
  )
}