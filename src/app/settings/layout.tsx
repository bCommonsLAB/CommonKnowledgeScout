"use client"

import { Separator } from '@ks/ui'
import { SidebarNav, flattenNavItems, type SidebarNavGroup } from "@/components/settings/sidebar-nav"
import { begleitungGroup, gruppenFuer, mitgestaltenGroup, moderatorGroup, overviewItems, seiteFuerBegleitung } from "@/components/settings/settings-nav-gruppen"
import { GeteiltHinweis, OwnerSeiteGesperrt } from "@/components/settings/begleitung-hinweis"
import { useActiveLibraryId, useLibraries } from '@ks/shell/react'
import { useMemo } from "react"
import { usePathname } from "next/navigation"
import { useKsAdmin } from "@/hooks/use-ks-admin"
import { useAuthCapabilities } from "@/lib/auth/client"

interface LayoutProps {
  children: React.ReactNode
}

export default function Layout({ children }: LayoutProps) {
  const activeLibraryId = useActiveLibraryId()
  const libraries = useLibraries()
  const pathname = usePathname()
  const istAdmin = useKsAdmin()
  const faehigkeiten = useAuthCapabilities()
  const gruppen = useMemo(() => gruppenFuer(istAdmin, faehigkeiten), [istAdmin, faehigkeiten])

  const activeLibrary = libraries.find(lib => lib.id === activeLibraryId)
  const isCoCreator = activeLibrary?.accessRole === 'co-creator'
  const isModerator = activeLibrary?.accessRole === 'moderator'
  // BR6: Co-Creator mit Zusatz Prozessbegleitung (vom Server) sieht die Begleiten-Seiten.
  const begleitet = isCoCreator && activeLibrary?.prozessbegleitung === true
  const gesperrt = begleitet && !!pathname && !seiteFuerBegleitung(pathname)

  // Sidebar zeigt NUR den Raum, fuer den sich der User entschieden hat —
  // auf der Uebersicht (/settings) uebernehmen die Karten die Navigation.
  // Co-Creators sehen keine Settings-Tabs (Einstellungen liegen beim Owner),
  // ausser „Website freigeben“ und „Zugriffsanfragen“ (25.12.2026) und mit
  // Zusatz Prozessbegleitung (BR6) die Begleiten-Seiten.
  const activeGroup = useMemo(() => {
    if (begleitet && pathname && pathname !== "/settings") return begleitungGroup
    if (isCoCreator && mitgestaltenGroup.items.some(i => i.href === pathname)) return mitgestaltenGroup
    if (isCoCreator || !pathname || pathname === "/settings") return undefined
    // Moderatoren haben genau einen Verwaltungsbereich (E7)
    if (isModerator) return moderatorGroup
    const exact = gruppen.find(g => flattenNavItems(g.items).some(i => i.href === pathname))
    if (exact) return exact
    // Fallback fuer kuenftige Unterrouten: laengster Pfad-Prefix gewinnt
    let best: { group: SidebarNavGroup; len: number } | undefined
    for (const group of gruppen) {
      for (const item of flattenNavItems(group.items)) {
        if (pathname.startsWith(item.href + "/") && (!best || item.href.length > best.len)) {
          best = { group, len: item.href.length }
        }
      }
    }
    return best?.group
  }, [begleitet, isCoCreator, isModerator, pathname, gruppen])

  const hasNav = activeGroup !== undefined

  return (
    <div className="flex flex-col h-full">
      {/* Hinweis fuer Co-Creators (mit oder ohne Prozessbegleitung, BR6) */}
      {isCoCreator && <GeteiltHinweis begleitet={begleitet} />}

      {/* Mobile Version */}
      <div className="md:hidden flex-1 overflow-y-auto">
        <div className="p-6 pb-16 space-y-6">
          <div className="space-y-0.5">
            <h2 className="text-xl font-bold tracking-tight">Bibliothek verwalten</h2>
            <p className="text-sm text-muted-foreground">
              Drei Räume: meSpace (aufbauen), weSpace (teilen), usSpace (veröffentlichen).
            </p>
          </div>
          <Separator className="my-4" />
          {hasNav && activeGroup && (
            <SidebarNav items={overviewItems} groups={[activeGroup]} />
          )}
          <div className="mt-6">{gesperrt ? <OwnerSeiteGesperrt /> : children}</div>
        </div>
      </div>

      {/* Desktop Version */}
      <div className="hidden md:flex md:flex-col md:flex-1 md:overflow-hidden">
        <div className="flex-1 overflow-y-auto">
          <div className="space-y-6 p-10 pb-16">
            <div className="space-y-0.5">
              <h2 className="text-2xl font-bold tracking-tight">Bibliothek verwalten</h2>
              <p className="text-muted-foreground">
                Drei Räume: meSpace (Bibliothek aufbauen), weSpace (mit vertrauten
                Personen teilen), usSpace (veröffentlichen).
              </p>
            </div>
            <Separator className="my-6" />

            <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
              {hasNav && activeGroup && (
                <aside className="-mx-4 lg:w-1/5">
                  <SidebarNav items={overviewItems} groups={[activeGroup]} />
                </aside>
              )}
              <div className="flex-1 min-w-0">{gesperrt ? <OwnerSeiteGesperrt /> : children}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
