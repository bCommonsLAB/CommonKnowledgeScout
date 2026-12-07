"use client"

import { Separator } from '@ks/ui'
import { SidebarNav, flattenNavItems, type SidebarNavGroup } from "@/components/settings/sidebar-nav"
import { gruppenFuer, moderatorGroup, overviewItems } from "@/components/settings/settings-nav-gruppen"
import { useActiveLibraryId, useLibraries } from '@ks/shell/react'
import { useMemo } from "react"
import { usePathname } from "next/navigation"
import { Info } from "lucide-react"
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
  const { multipleUsers } = useAuthCapabilities()
  const gruppen = useMemo(() => gruppenFuer(istAdmin, multipleUsers), [istAdmin, multipleUsers])

  const activeLibrary = libraries.find(lib => lib.id === activeLibraryId)
  const isCoCreator = activeLibrary?.accessRole === 'co-creator'
  const isModerator = activeLibrary?.accessRole === 'moderator'

  // Sidebar zeigt NUR den Raum, fuer den sich der User entschieden hat —
  // auf der Uebersicht (/settings) uebernehmen die Karten die Navigation.
  // Co-Creators sehen keine Settings-Tabs (Einstellungen liegen beim Owner).
  const activeGroup = useMemo(() => {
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
  }, [isCoCreator, isModerator, pathname, gruppen])

  const hasNav = activeGroup !== undefined

  return (
    <div className="flex flex-col h-full">
      {/* Hinweis fuer Co-Creators */}
      {isCoCreator && (
        <div className="bg-blue-50 dark:bg-blue-950/30 border-b border-blue-200 dark:border-blue-800 px-6 py-4">
          <div className="flex items-start gap-3 max-w-3xl">
            <Info className="h-5 w-5 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-medium text-blue-900 dark:text-blue-100">
                Geteilte Bibliothek
              </p>
              <p className="text-sm text-blue-700 dark:text-blue-300 mt-1">
                Diese Bibliothek wird von einem anderen Benutzer verwaltet.
                Die Einstellungen koennen nur vom Owner geaendert werden.
                Sie koennen im Archiv, Explore- und Story-Modus arbeiten.
              </p>
            </div>
          </div>
        </div>
      )}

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
          <div className="mt-6">{children}</div>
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
              <div className="flex-1 min-w-0">{children}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
