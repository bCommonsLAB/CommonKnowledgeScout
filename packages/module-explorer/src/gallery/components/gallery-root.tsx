'use client'

import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import type { DocReference, QuerySource, DetailViewType } from '@ks/contracts'
import { STORY_UEBERSICHT_ZEIGEN_EVENT } from '@ks/contracts'
import { useAtom, useAtomValue, useSetAtom } from 'jotai'
import { useActiveLibraryId, useLibraries, useSetLibraries } from '@ks/shell/react'
import { galleryFiltersAtom } from '../atoms/gallery-filters'
import { chatReferencesAtom } from '../atoms/chat-references-atom'
import { Tabs, TabsContent, toast, Button, ScrollArea } from '@ks/ui'
import { FilterContextBar } from './filter-context-bar'
import { GalleryStickyHeader } from './gallery-sticky-header'
import { FiltersPanel } from './filters-panel'
import { ViewTypeLeadFilter } from './view-type-lead-filter'
import { ItemsView } from './items-view'
import { GroupedItemsView } from './grouped-items-view'
import { groupDocsByReferences } from '../hooks/use-gallery-data'
import type { ViewMode } from './gallery-sticky-header'
import { useSessionHeaders } from '@ks/api-client'
import { useDebouncedValue } from '../hooks/use-debounced-value'
import { MobileFiltersSheet } from './mobile-filters-sheet'
import { DetailOverlay, type DetailRenderer } from './detail-overlay'
import { useGalleryMode } from '../hooks/use-gallery-mode'
import { useQuellenOffen } from './quellen-leiste'
import { useBelegSprung } from './beleg-sprung'
import { useGalleryNavigation } from '../contexts/gallery-navigation-context'
import { useGalleryConfig } from '../hooks/use-gallery-config'
import { useGalleryData } from '../hooks/use-gallery-data'
import { useAllGalleryDocs } from '../hooks/use-all-gallery-docs'
import { useGalleryFacets } from '../hooks/use-gallery-facets'
import { useGallerySums } from '../hooks/use-gallery-sums'
import { getSummableFields } from '@ks/contracts'
import { useGalleryEvents } from '../hooks/use-gallery-events'
import { useTranslation } from '@ks/i18n/react'
import { LayoutGrid } from 'lucide-react'
import type { DocCardMeta } from '../lib/types'
import { ReferencesSheet } from './references-sheet'
import { StorySpalten } from './story-spalten'
import { StoryChronikSheet } from './story-chronik-sheet'
import { BelegListe } from './beleg-liste/beleg-liste'
import { QuellenListe } from './beleg-liste/quellen-liste'
import { FilterChips } from './filter-chips'
import { anzahlBelegDokumente } from './beleg-liste/helpers'
import { docMatchesNavigationSlug, getEffectiveDocumentNavigationSlug } from '@ks/util'
import { useIsLibraryOwner } from '../hooks/use-is-library-owner'
import { useLibraryRole } from '../hooks/use-library-role'
import { useSterneSichtbar } from '../hooks/use-star-counts-public'
import { useOwnFavoriteIds, useUserStates } from '../hooks/use-user-states'
import { useGalleryViewer } from '../contexts/gallery-viewer-context'
import { useInstanz } from '../contexts/gallery-host-context'
import { applyFavoriteToggleOptimistic, findDocInGroupedDocs } from '../lib/apply-favorite-optimistic'
import { getDetailViewType } from '@ks/contracts'
import { normalizeGalleryCardDensity } from '../lib/gallery-card-density'

// Pure-Helpers + Hooks (Welle 3-III-a Modul-Split, siehe gallery-root/)
import {
  resolveInitialDetailViewType,
  resolveGroupByField,
  pickFacetsForTableColumns,
  resolveDetailViewTypeForDoc,
} from './gallery-root/helpers'
import { useIsMobile, useIstTelefon } from './gallery-root/hooks/use-is-mobile'
import { useGalerieProfil } from '../hooks/use-galerie-profil'
import { filterAnzeigeFuer, layoutKlassen, startParamsFuer, type GalerieProfil } from '../lib/galerie-profil'
import { GalerieEinleitung } from './galerie-einleitung'
import { ProfilUmschalter } from './profil-umschalter'
import { GalerieSuche } from './galerie-suche'
import { MitredenBand } from './mitreden-band'
import { useCardDensity } from './gallery-root/hooks/use-card-density'
import { useSeitenScrollMelden } from '../../react/seiten-scroll'

export interface GalleryRootProps {
  libraryIdProp?: string
  /** Steuert, ob der Site-Mode (Website-Landingpage) verfuegbar ist */
  showSiteTab?: boolean
  /** Wenn true, ist die Website-Landingpage die Standard-Ansicht (statt der Galerie). */
  defaultToSite?: boolean
  /**
   * Wenn true, werden `website`-Docs aus der Galerie-Liste (und Zaehlung)
   * ausgeblendet. Website-Docs sind strukturell fuer die Landingpage/das Menue —
   * in der oeffentlichen Slug-Ansicht kein Galerie-Inhalt.
   */
  hideWebsiteDocs?: boolean
  /**
   * D12v: Kopf der Seite (Inhalte) mit Library-Name und oeffentlicher Beschreibung
   * zeigen. `false`, wenn der Montagepunkt den Namen schon selbst zeigt
   * (Erkunden-Seite: `ExplorerHeader`) — sonst steht er zweimal; die
   * Beschreibung der Library und die interne Plakette „Geprueft" gehoeren
   * nicht in die Inhalte-Ansicht. Die Ansichtszeile sitzt dann oben buendig.
   */
  seitenkopf?: boolean
  /**
   * Bedienelemente des Gastgebers im Kopf der Galerie — heute der
   * Erfassungs-Knopf der Voll-App. Als Slot statt als Import, weil Erfassung
   * ein anderes Modul ist (Galerie-Audit, Gruppe B).
   *
   * Bekommt die aufgeloeste `libraryId`, weil sie erst hier feststeht: Sie
   * kann aus `libraryIdProp` ODER aus dem Auswahl-Atom kommen.
   */
  kopfAktionen?: (libraryId: string, ctx?: { profil: GalerieProfil }) => React.ReactNode
  /**
   * „Wer ist dabei?“ des Gastgebers (26.12.2026): ab `md` in der Werkzeugzeile,
   * auf dem Telefon in einer eigenen Zeile darueber, weil die Werkzeuge dort die
   * Breite schon fuellen. Kein Slot (Embed): nichts.
   */
  personen?: (libraryId: string) => React.ReactNode
  /**
   * Das Story-Panel (der Chat in der eingebetteten Variante). Als Slot, weil
   * der Chat ein anderer Bereich ist und die Galerie ihn bisher per
   * `next/dynamic` holte — ein Paket kennt kein `next/dynamic` (M4f). Die App
   * reicht ihn am Montagepunkt herein und laedt ihn dort weiterhin faul.
   * Ohne Slot gibt es auch keinen Knopf in den Story-Modus — das Embed zeigt
   * nur die Galerie (M5, „Story und Chat nicht mitnehmen").
   */
  /** Story-Mitte; `ctx.filterAnzeige` sind die gesetzten Filter als Chips (D12o), damit die Mitte zeigt, dass gefiltert ist. */
  storyPanel?: (libraryId: string, ctx?: { filterAnzeige: React.ReactNode }) => React.ReactNode
  /**
   * Die Fragen-Chronik links neben dem Story-Panel (Plan
   * `story-dreiteilung-fragenchronik`, D1). Mit Slot wird der Story-Reiter
   * dreispaltig (15 / 50 / 35 als Startwerte), ohne bleibt die Zweiteilung.
   * Die Komponente kommt aus `@ks/module-story/react`; die App reicht sie
   * herein, weil nur sie Anmeldung und aktive Sitzung kennt.
   *
   * D4: Mobil liegt die Chronik in einem Sheet; `ctx.schliessen` kommt dann
   * mit, damit die App es nach einer Auswahl schliessen laesst.
   */
  storyChronik?: (libraryId: string, ctx?: { schliessen: () => void }) => React.ReactNode
  /**
   * Welche Detailansicht zu welchem Renderer-Typ gehoert (M4g). Pflicht: Die
   * Galerie kennt die Detail-Komponenten der App nicht mehr, und ohne Tabelle
   * gibt es nichts zu zeigen — das soll auffallen, nicht leer bleiben.
   */
  detailRenderers: Record<DetailViewType, DetailRenderer>
  /** „Frage dieses Dokument" am unteren Rand der Detailansicht (22.12.2026); ohne Slot keine Fragebox. */
  dokumentFrage?: (p: { libraryId: string; fileId: string }) => React.ReactNode
  /**
   * Die Website-Landingpage im Modus `site` (M4g). Sie liegt in der App
   * (`website/website-landing-live`) und liest dort ihre eigenen APIs.
   */
  siteView?: (opts: {
    libraryId: string
    onShowGallery: (extra?: Record<string, string>) => void
    /**
     * Welle N2: wechselt in den Story-Modus (Kachel `?mode=story`); ohne Story-Panel nicht erreichbar, dann fehlt der Rueckruf.
     * `extra`: Adress-Parameter, die mitgehen — z. B. `q` fuer eine bestimmte Frage (Verweis der Story-Sektion, 09.11.2026).
     */
    onShowStory?: (extra?: Record<string, string>) => void
    /** Die Seite scrollt mit dem Fenster (Explorer, `seiten-scroll.tsx`): kein eigener Scroll-Kasten. */
    fensterScroll: boolean
  }) => React.ReactNode
  /**
   * Der Kopf des Story-Modus (Zurueck-Knopf, Perspektive) — Story-Glue, zieht
   * mit dem Story-Modus um. `onOpenChronik` (D4) gibt es nur mit Chronik-Slot:
   * der Kopf zeigt dafuer unter `lg` den Menue-Knopf, der das Sheet oeffnet.
   */
  storyHeader?: (opts: { libraryId: string; onBackToGallery: () => void; onOpenChronik?: () => void; onOpenQuellen?: () => void }) => React.ReactNode
  /** Verifikations-Abzeichen neben der Ueberschrift; kein Slot, kein Abzeichen. */
  verifikationsAbzeichen?: React.ReactNode
}

// Graph-Modus faul laden (D3 nutzt Browser-APIs). `React.lazy` statt
// `next/dynamic`: Die Galerie wird am Montagepunkt ohnehin ohne SSR montiert.
const LazyDocGraph = lazy(() =>
  import('./graph/doc-graph').then((module) => ({ default: module.DocGraph }))
)
const GRAPH_LADEHINWEIS = <div className='text-sm text-muted-foreground p-4'>Lade Graph…</div>

export function GalleryRoot({
  libraryIdProp,
  showSiteTab = false,
  defaultToSite = false,
  hideWebsiteDocs = false,
  seitenkopf = true,
  kopfAktionen,
  personen,
  storyPanel,
  storyChronik,
  detailRenderers,
  dokumentFrage,
  siteView,
  storyHeader,
  verifikationsAbzeichen,
}: GalleryRootProps) {
  const { t } = useTranslation()
  const instanz = useInstanz()
  const libraryIdFromAtom = useActiveLibraryId()
  const libraryId = libraryIdProp || libraryIdFromAtom
  const libraries = useLibraries()
  const setLibraries = useSetLibraries()
  const [filters, setFilters] = useAtom(galleryFiltersAtom)
  const [showFilters, setShowFilters] = useState(false)
  // D4: Chronik-Sheet (mobil). Faellt zu, sobald der Story-Modus verlassen
  // wird oder die Breite auf Desktop springt — dort lebt die Chronik in der Spalte.
  const [chronikOffen, setChronikOffen] = useState(false)
  const isClosingRef = React.useRef(false)
  const isSwitchingToStoryModeRef = React.useRef(false)
  const [searchQuery, setSearchQuery] = useState('')
  // Suche debounced an die Daten-Hooks reichen: ohne Debounce loest jeder
  // Tastendruck einen kompletten Refetch + Listen-Neuaufbau aus (Befund
  // 2026-07-08). Das Eingabefeld bleibt an `searchQuery` gebunden.
  const debouncedSearchQuery = useDebouncedValue(searchQuery, 300)
  const isMobile = useIsMobile()
  // Galerie-Profil (Plan galerie-buergeransicht, G1): geführt nutzt die Lade
  // auf jeder Breite, Experte wie bisher die Spalte ab lg.
  const { profil } = useGalerieProfil(libraryId)
  const filterAnzeige = filterAnzeigeFuer(profil, isMobile)
  const lade = filterAnzeige === 'lade'
  const layout = layoutKlassen(filterAnzeige)
  // D12r: Telefon (< md) — Quellen als Blatt; Tablet und Desktop haben die Leiste rechts.
  const istTelefon = useIstTelefon()
  const [viewMode, setViewMode] = useState<ViewMode>('grid')
  const chatReferences = useAtomValue(chatReferencesAtom)
  const [showReferencesSheet, setShowReferencesSheet] = useState(false)
  const [referencesSheetMode, setReferencesSheetMode] = useState<'answer' | 'toc' | null>(null)
  const [referencesSheetData, setReferencesSheetData] = useState<{
    references?: DocReference[]
    queryId?: string
  } | null>(null)
  const prevQueryIdRef = React.useRef<string | undefined>(undefined)
  // Die Adresse kommt hereingereicht; die Galerie weiss nicht, auf welcher Seite sie steht (M4f)
  const navigation = useGalleryNavigation()
  const searchParams = navigation.params
  // Der Betrachter kommt hereingereicht, nicht aus Clerk. `selfEmail`/`selfName`
  // braucht die Galerie, um sich in einer Voter-Liste selbst wiederzuerkennen;
  // `isSignedIn` speist die Session-Header fuer anonyme Aufrufe.
  const { isSignedIn: viewerIsSignedIn, email: selfEmail, displayName: selfName } = useGalleryViewer()
  const sessionHeaders = useSessionHeaders(viewerIsSignedIn)
  const [sources, setSources] = React.useState<QuerySource[]>([])
  
  // Nur den Character-Atomwert lesen (leichtgewichtig).
  // Vermeidet den schweren useStoryContext-Hook inkl. Modell-Fetch im Gallery-Load.

  // Lade detailViewType und groupByField direkt aus dem librariesAtom, um Flackern zu vermeiden
  const activeLibrary = libraries.find(lib => lib.id === libraryId)
  
  // Robustes Laden der Gallery-Config: Direkt aus dem Raw-Objekt lesen
  const chatConfig = activeLibrary?.config?.chat
  const rawGalleryConfig = chatConfig?.gallery as Record<string, unknown> | undefined
  
  // Debug: Was wird tatsächlich geladen?
  React.useEffect(() => {
    console.log('[GalleryRoot] Config geladen:', {
      libraryId,
      hasActiveLibrary: !!activeLibrary,
      chatConfigKeys: chatConfig ? Object.keys(chatConfig) : [],
      rawGalleryConfig,
      galleryConfigKeys: rawGalleryConfig ? Object.keys(rawGalleryConfig) : [],
      groupByField: rawGalleryConfig?.groupByField,
      detailViewType: rawGalleryConfig?.detailViewType,
    })
  }, [libraryId, activeLibrary, chatConfig, rawGalleryConfig])
  
  const initialDetailViewType = useMemo(
    () => resolveInitialDetailViewType(rawGalleryConfig?.detailViewType),
    [rawGalleryConfig?.detailViewType],
  )

  // Gruppierungsfeld aus Library-Konfiguration (default: 'year').
  // Helper validiert und liefert kein silent fallback (siehe helpers.ts).
  const groupByField = resolveGroupByField(rawGalleryConfig?.groupByField)

  /** Library-Default für Galerie-Raster; Session-Override hat Vorrang (siehe useCardDensity). */
  const configCardDensity = useMemo(
    () => normalizeGalleryCardDensity(rawGalleryConfig?.galleryCardDensity),
    [rawGalleryConfig?.galleryCardDensity]
  )
  const { cardDensity, setCardDensity: handleCardDensityChange } = useCardDensity({
    libraryId,
    configDefault: configCardDensity,
  })
  // G2: geführt zeigt die kompakte Kachel ohne Umschalter; Experte behaelt Config/Session-Wahl.
  const effectiveDensity = profil === 'gefuehrt' ? 'compact' : cardDensity

  // Facetten, die als Spalten in der Tabellenansicht angezeigt werden (showInTable === true)
  const tableColumnFacets = useMemo(
    () => pickFacetsForTableColumns(rawGalleryConfig?.facets),
    [rawGalleryConfig?.facets],
  )

  // Hooks
  const { mode, setMode, containerRef } = useGalleryMode(defaultToSite ? 'site' : 'gallery')
  // G2: Vorgabe „Im Fokus" aus der Config, einmal je Montage und ohne
  // Verlaufseintrag; „Alle" bleibt danach eine echte Adresse ohne Parameter.
  // Owner 20.10.: nur im geführten Profil — Experten starten mit allen Einträgen. Erst
  // entscheiden, wenn die Library (und damit Profil und Vorgabe) bekannt ist.
  const startAngewandtRef = React.useRef(false)
  useEffect(() => {
    if (startAngewandtRef.current || mode !== 'gallery' || !activeLibrary) return
    startAngewandtRef.current = true
    if (profil !== 'gefuehrt') return
    const next = startParamsFuer(rawGalleryConfig?.startAnsicht, navigation.params)
    if (next) navigation.replaceParams(next)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, activeLibrary?.id, profil])
  // D11b: Quellen als fliegendes Verzeichnis — beim Einstieg zu, der Browser merkt sich „auf".
  const quellenLeiste = useQuellenOffen()
  // D12e/D12i: Klick auf eine Zitatmarke bei zugeklappten Quellen — am Desktop die Schicht
  // oeffnen, auf Mobil das Blatt mit den Belegen (D4); dann zur Karte scrollen.
  const belegSprungZiel = useMemo(
    () =>
      istTelefon
        ? {
            offen: showReferencesSheet && referencesSheetMode === 'answer',
            oeffnen: () => {
              setShowReferencesSheet(true)
              setReferencesSheetMode('answer')
              setReferencesSheetData({ references: chatReferences.references, queryId: chatReferences.queryId })
            },
          }
        : { offen: quellenLeiste.offen, oeffnen: quellenLeiste.oeffnen },
    [istTelefon, showReferencesSheet, referencesSheetMode, chatReferences, quellenLeiste.offen, quellenLeiste.oeffnen],
  )
  useBelegSprung(belegSprungZiel)
  // Die Website-Landingpage (WebsiteLandingLive) speist sich aus Live-Docs — sie
  // braucht keinen iframe-`siteViewSrc` mehr. Der Tab erscheint, sobald er erlaubt ist.
  const hasSiteView = showSiteTab
  // Webseiten-Ansicht im Explorer: Die Seite scrollt mit dem Fenster (Owner 22.11.2026).
  const fensterScroll = useSeitenScrollMelden(mode === 'site' && hasSiteView)

  // Kein stiller Fallback: Wenn kein Site-Tab erlaubt ist, aber ?view=site in der URL steht,
  // springen wir explizit zurück auf Inhalte.
  useEffect(() => {
    if (mode === 'site' && !hasSiteView) {
      setMode('gallery')
    }
  }, [mode, hasSiteView, setMode])
  
  // Mode und searchParams werden automatisch über React State verwaltet
  
  // Story-Modus ohne Perspektive → Perspektiven-Wahl: Das entscheidet seit M4h
  // die App (`StoryPerspektiveDialog`, bis 09.10.2026 ein Sprung zur Perspektiv-Seite), nicht die Galerie — sie las dafuer
  // Story-Zustand, der ihr nicht gehoert.
  // useGalleryConfig verwendet jetzt direkt die Übersetzungen basierend auf detailViewType
  // initialDetailViewType verhindert das Flackern beim ersten Render
  const { texts, detailViewType } = useGalleryConfig(
    { headline: '', subtitle: '', description: '', filterDescription: '' }, 
    libraryId,
    initialDetailViewType
  )
  
  // State für Refresh-Trigger nach Löschung
  const [refreshKey, setRefreshKey] = React.useState(0)
  const galleryDataMode = mode === 'site' ? 'gallery' : mode
  
  // Verwende refreshKey als Dependency, aber nicht als Teil des searchQuery
  // useGalleryData wird automatisch neu laden, wenn sich refreshKey ändert (über useEffect)
  const { isMember: isLibraryMember } = useLibraryRole(libraryId)
  // ADR 0012: Sterne sieht, wer Mitglied ist oder dessen Library die Zahl
  // oeffentlich zeigt (starCountsPublic).
  const { sterneSichtbar } = useSterneSichtbar(libraryId)
  const onlyFavoritesParam = searchParams?.get('favorites') === '1'
  const onlyFavoritesActive = onlyFavoritesParam && isLibraryMember
  // „Im Fokus" (starred=1): alle Eintraege mit mindestens einem Stern. Seit
  // Welle F2 filtert der SERVER (ueber alle Seiten, richtiges total) — der
  // Parameter geht an Liste, Facetten, Summen und Bulk-Knoepfe. Kombinierbar
  // mit „Nur Favoriten" (= nur eigene, weiterhin im Browser).
  const onlyStarredParam = searchParams?.get('starred') === '1'
  const onlyStarredActive = onlyStarredParam && sterneSichtbar
  // "Mit Kommentaren": Quellen mit mind. 1 (nicht-geloeschten) Kommentar
  // (commentCount kommt member-only per $lookup am Galerie-Doc).
  const onlyCommentedParam = searchParams?.get('commented') === '1'
  const onlyCommentedActive = onlyCommentedParam && isLibraryMember
  // Nur die Filter, die der Browser selbst anwendet (der Server kennt sie nicht).
  const anyEngagementFilterActive = onlyFavoritesActive || onlyCommentedActive
  const sortParam = searchParams?.get('sort')
  const sortByStarsActive = sortParam === 'stars' && sterneSichtbar
  const sortByRatingActive = sortParam === 'rating'

  // Globale Spalten-Sortierung der Tabellenansicht (serverseitig, ueber den
  // GESAMTEN gefilterten Bestand). Aktiv nur im Table-Mode; die synthetische
  // Prio-Spalte wird auf das persistierte Feld gemappt.
  const [tableSort, setTableSort] = useState<{ column: string; dir: 'asc' | 'desc' } | null>(null)
  const tableSortForApi = useMemo(() => {
    if (!tableSort || viewMode !== 'table') return null
    const field = tableSort.column === '__priorityIndex' ? 'prioritaets_index' : tableSort.column
    return { field, dir: tableSort.dir }
  }, [tableSort, viewMode])

  const {
    docs,
    loading,
    error,
    filteredDocs,
    docsByYear,
    loadMore,
    hasMore,
    isLoadingMore,
    totalCount,
    mutateDoc,
  } = useGalleryData(filters, galleryDataMode, debouncedSearchQuery, libraryId, {
    refreshKey,
    groupByField,
    sortByStars: sortByStarsActive,
    sortByRating: sortByRatingActive,
    excludeDetailViewType: hideWebsiteDocs ? 'website' : undefined,
    sortByColumn: tableSortForApi,
    starred: onlyStarredActive,
  })
  const { darfEinrichten, darfMitgestalten } = useIsLibraryOwner(libraryId)

  // Prioritaets-Indikator-Sortierung nur anbieten, wenn die geladenen Docs das
  // persistierte Feld tragen (Klimamassnahmen-Feature) — sonst ist der Toggle
  // wirkungslos und verwirrt (Befund Oldies-Galerie, 2026-07-20).
  const showRatingSort = useMemo(
    () => docs.some((d) => typeof d.prioritaets_index === 'number'),
    [docs],
  )

  // Summen-Fusszeile (Plan summen-und-synergie-aggregation): serverseitiges
  // Aggregat ueber den GESAMTEN gefilterten Bestand. Nur im Table-Mode und
  // nur, wenn der ViewType additive Summenfelder definiert. Bei aktiven
  // Browser-Filtern (Favoriten, Kommentare) waere die Server-Summe still
  // falsch -> bewusst deaktivieren statt Falsches anzeigen; „Im Fokus"
  // kennt der Server und bekommt ihn mit.
  const summableFields = useMemo(() => getSummableFields(detailViewType), [detailViewType])
  const tableSums = useGallerySums(filters, debouncedSearchQuery, libraryId, {
    enabled: viewMode === 'table' && summableFields.length > 0 && !anyEngagementFilterActive,
    refreshKey,
    starred: onlyStarredActive,
  })

  // Eigene Favoriten-IDs nur laden, wenn der "Nur Favoriten"-Filter
  // aktiv ist - Fallback bis `isFavorite` auf allen Karten verfuegbar ist.
  const { favoriteIds } = useOwnFavoriteIds(libraryId, { enabled: onlyFavoritesActive })
  const { setState: setUserStarState } = useUserStates(libraryId, [])

  // Gemeinsames Praedikat fuer die clientseitigen Engagement-Filter:
  // - "Nur Favoriten": nur eigene Sterne (isFavorite, favoriteIds als Fallback).
  // - "Mit Kommentaren": Team-Aggregat (commentCount > 0).
  // „Im Fokus" (starred) filtert seit F2 der Server. Mehrere aktiv = Schnittmenge.
  const matchesEngagementFilters = React.useCallback(
    (d: DocCardMeta): boolean => {
      if (!d.fileId) return false
      if (onlyFavoritesActive && !(d.isFavorite === true || favoriteIds.has(d.fileId))) {
        return false
      }
      if (onlyCommentedActive && (d.commentCount ?? 0) <= 0) {
        return false
      }
      return true
    },
    [onlyFavoritesActive, onlyCommentedActive, favoriteIds],
  )

  const filteredDocsByYear = React.useMemo(() => {
    if (!anyEngagementFilterActive) return docsByYear
    return docsByYear
      .map(
        ([key, group]) =>
          [key, group.filter(matchesEngagementFilters)] as [number | string, DocCardMeta[]],
      )
      .filter(([, group]) => group.length > 0)
  }, [docsByYear, anyEngagementFilterActive, matchesEngagementFilters])

  const filteredFlat = React.useMemo(() => {
    if (!anyEngagementFilterActive) return filteredDocs
    return filteredDocs.filter(matchesEngagementFilters)
  }, [filteredDocs, anyEngagementFilterActive, matchesEngagementFilters])

  const handleStarToggle = useCallback(
    async (fileId: string) => {
      if (!libraryId || !isLibraryMember || !mutateDoc) return
      const base =
        findDocInGroupedDocs(filteredDocsByYear, fileId) ?? findDocInGroupedDocs(docsByYear, fileId)
      if (!base) return
      if (!base.fileId) return
      const snap = { ...base }
      const nextFav = !(base.isFavorite === true)
      mutateDoc(fileId, (d) => applyFavoriteToggleOptimistic(d, nextFav, selfEmail, selfName))
      try {
        await setUserStarState(fileId, nextFav ? 'favorite' : null)
      } catch {
        mutateDoc(fileId, () => snap)
      }
    },
    [
      libraryId,
      isLibraryMember,
      mutateDoc,
      filteredDocsByYear,
      docsByYear,
      selfEmail,
      selfName,
      setUserStarState,
    ],
  )

  /**
   * Effektive Werte fuer Anzeige + Bulk-Scope. Bei aktivem Favoriten-Filter
   * wird der Server-`totalCount` ignoriert (Server kennt den Filter nicht)
   * und wir reichen die explizite fileId-Liste an die Bulk-Buttons durch.
   */
  const effectiveDocCount = anyEngagementFilterActive
    ? filteredFlat.length
    : (totalCount || filteredDocs.length)
  const effectiveTotalCount = anyEngagementFilterActive ? filteredFlat.length : totalCount
  const explicitBulkFileIds = React.useMemo<string[] | undefined>(() => {
    if (!anyEngagementFilterActive) return undefined
    return filteredFlat
      .map((d) => d.fileId || d.id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
  }, [anyEngagementFilterActive, filteredFlat])
  const showBulkButtons = darfMitgestalten && (
    anyEngagementFilterActive ? filteredFlat.length > 0 : filteredDocs.length > 0
  )
  
  // `doc`-Parameter aus der URL (Auflösung erfolgt nach `allDocs`, siehe unten)
  const docSlug = searchParams?.get('doc')
  // D7: Seite, an der die Detailansicht aufgehen soll (Zitatmarke → Beleg → Seite)
  const docPageRaw = searchParams?.get('page')
  const docPage = docPageRaw && /^\d+$/.test(docPageRaw) ? Number(docPageRaw) : undefined

  // Facetten mit demselben Typ-Ausschluss wie die Dokumentliste (oben,
  // excludeDetailViewType): sonst sieht der Server zwei Typen, die Liste
  // aber nur einen — und die Sidebar bleibt leer (Befund 30.09.2026).
  const { facetDefs, viewTypes } = useGalleryFacets(libraryId, filters, {
    excludeDetailViewType: hideWebsiteDocs ? 'website' : undefined,
    starred: onlyStarredActive,
  })

  // Oeffentliche Slug-Galerie (hideWebsiteDocs): website-Docs sind aus der
  // Liste ausgeschlossen — dann darf „Webseite" auch nicht als Inhaltstyp-
  // Option erscheinen. Bleibt nur 1 Typ uebrig, blendet ViewTypeLeadFilter
  // sich selbst aus (< 2 Optionen). Andere Libraries bleiben unveraendert.
  const leadFilterViewTypes = React.useMemo(
    () => (hideWebsiteDocs ? viewTypes.filter((vt) => vt !== 'website') : viewTypes),
    [viewTypes, hideWebsiteDocs],
  )

  // Graph-Modus (Welle 2): pro Library über config.chat.gallery.graph aktiviert.
  const graphConfig = activeLibrary?.config?.chat?.gallery?.graph
  const graphEnabled = graphConfig?.enabled === true
  // Anzeigenamen je meta-Feld für den Kantenquellen-Selektor (aus Facetten).
  const facetFieldLabels = React.useMemo(() => {
    const map: Record<string, string> = {}
    for (const def of facetDefs) {
      if (def.metaKey && def.label) map[def.metaKey] = def.label
    }
    return map
  }, [facetDefs])

  // Fällt der Graph-Modus weg (Config deaktiviert), darf keine 'graph'-Ansicht
  // hängen bleiben — explizit auf 'grid' zurücksetzen (kein stiller Render-Müll).
  React.useEffect(() => {
    if (!graphEnabled && viewMode === 'graph') setViewMode('grid')
  }, [graphEnabled, viewMode])
  // Owner 20.10.: das geführte Profil kennt nur das Kartenraster — eine im Expertenmodus
  // gewählte Tabelle oder der Graph fällt beim Wechsel auf das Raster zurück.
  useEffect(() => {
    if (profil === 'gefuehrt' && viewMode !== 'grid') setViewMode('grid')
  }, [profil, viewMode])

  // Graph-Modus braucht den GANZEN gefilterten Bestand, nicht nur die per
  // Scroll-Pagination geladenen Seiten (sonst fehlen Knoten unsichtbar).
  // Batchweises Nachladen, der Graph wächst progressiv mit.
  const isGraphActive = viewMode === 'graph' && graphEnabled
  const allGraphDocs = useAllGalleryDocs(filters, debouncedSearchQuery, libraryId, {
    enabled: isGraphActive,
    refreshKey,
  })
  const graphDocs = React.useMemo(() => {
    if (!anyEngagementFilterActive) return allGraphDocs.docs
    return allGraphDocs.docs.filter(matchesEngagementFilters)
  }, [allGraphDocs.docs, anyEngagementFilterActive, matchesEngagementFilters])

  // Owner speichert die aktuelle Graph-Einstellung als Library-Default
  // (config.chat.gallery.graph). Gilt fuer ALLE Nutzer der Library -> Begleiten
  // (Owner und Prozessbegleitung, BR6).
  // chat wird serverseitig flach gemergt -> die VOLLSTAENDIGE gallery senden,
  // damit detailViewType/facets nicht verloren gehen.
  const handleSaveGraphDefault = React.useCallback(async (nextGraph: import('@ks/contracts').GalleryGraphConfig) => {
    if (!libraryId || !activeLibrary || !darfEinrichten) return
    const existingGallery = (activeLibrary.config?.chat?.gallery ?? {}) as Record<string, unknown>
    const galleryPayload = { ...existingGallery, graph: nextGraph }
    const res = await instanz.fetch(`/api/libraries/${encodeURIComponent(libraryId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...(sessionHeaders as Record<string, string>) },
      body: JSON.stringify({ id: libraryId, config: { chat: { gallery: galleryPayload } } }),
    })
    if (!res.ok) {
      const j = await res.json().catch(() => ({}))
      toast({ title: t('gallery.graph.saveError'), description: j?.error || res.statusText, variant: 'destructive' })
      return
    }
    setLibraries(libraries.map((l) => l.id === libraryId
      ? ({ ...l, config: { ...l.config, chat: { ...l.config?.chat, gallery: galleryPayload } } } as typeof l)
      : l))
    toast({ title: t('gallery.graph.saved') })
  }, [libraryId, activeLibrary, darfEinrichten, sessionHeaders, setLibraries, libraries, t, instanz])

  // Dynamischer Platzhalter für das Suchfeld basierend auf den tatsächlich durchsuchten Feldern
  // Die Suche durchsucht: title, shortTitle + alle String/String[]-Facetten
  const searchPlaceholder = React.useMemo(() => {
    // "Titel" ist immer dabei (fest codiert in der Such-API)
    const fields = [t('gallery.searchFieldTitle') || 'Titel']
    
    // Füge Labels aller durchsuchbaren Facetten hinzu (String/String[] sowie
    // Zahl-Facetten wie massnahme_nr — diese werden serverseitig per $toString
    // durchsucht, siehe docs-Route).
    for (const def of facetDefs) {
      if (def.type === 'string' || def.type === 'string[]' || def.type === 'number' || def.type === 'integer-range') {
        // Verwende das Label, falls vorhanden, sonst den metaKey
        const label = def.label || def.metaKey
        if (label && !fields.includes(label)) {
          fields.push(label)
        }
      }
    }
    
    // Maximal 4 Felder anzeigen, dann "..."
    const displayFields = fields.slice(0, 4)
    const suffix = fields.length > 4 ? ', ...' : ''
    
    return `${t('gallery.searchPrefix') || 'Durchsuchen nach'} ${displayFields.join(', ')}${suffix}`
  }, [facetDefs, t])

  // Lade sources aus QueryLog, falls queryId vorhanden ist
  React.useEffect(() => {
    const queryId = chatReferences?.queryId
    if (!queryId || !libraryId) {
      setSources([])
      return
    }

    let cancelled = false

    async function loadSources() {
      try {
        const res = await instanz.fetch(`/api/chat/${encodeURIComponent(libraryId)}/queries/${encodeURIComponent(queryId as string)}`, {
          cache: 'no-store',
          headers: Object.keys(sessionHeaders).length > 0 ? (sessionHeaders as Record<string, string>) : undefined,
        })
        
        if (!res.ok || cancelled) {
          return
        }
        
        const queryLog = await res.json() as { sources?: QuerySource[] }
        
        if (cancelled) {
          return
        }
        
        setSources(queryLog.sources || [])
      } catch (error) {
        console.error('[GalleryRoot] Fehler beim Laden der Sources:', error)
        setSources([])
      }
    }

    loadSources()

    return () => {
      cancelled = true
    }
  }, [chatReferences?.queryId, libraryId, sessionHeaders, instanz])

  // State für zusätzlich geladene Dokumente aus references
  const [additionalDocs, setAdditionalDocs] = React.useState<DocCardMeta[]>([])

  // Lade fehlende Dokumente aus references nach
  React.useEffect(() => {
    if (!chatReferences?.references || !libraryId || loading) {
      setAdditionalDocs([])
      return
    }
    
    // Extrahiere alle eindeutigen fileIds aus references
    const referencedFileIds = new Set(chatReferences.references.map(ref => ref.fileId))
    
    // Prüfe, welche fileIds bereits in docs vorhanden sind
    const existingFileIds = new Set(docs.map(doc => doc.fileId || doc.id))
    const missingFileIds = Array.from(referencedFileIds).filter(fileId => !existingFileIds.has(fileId))
    
    // Wenn keine fehlenden Dokumente vorhanden sind, nichts tun
    if (missingFileIds.length === 0) {
      setAdditionalDocs([])
      return
    }
    
    let cancelled = false
    
    async function loadMissingDocs() {
      try {
        // Lade fehlende Dokumente über den neuen Endpoint
        const params = new URLSearchParams()
        missingFileIds.forEach(fileId => params.append('fileId', fileId))
        
        const res = await instanz.fetch(`/api/chat/${encodeURIComponent(libraryId)}/docs/by-fileids?${params.toString()}`, {
          cache: 'no-store',
          headers: Object.keys(sessionHeaders).length > 0 ? (sessionHeaders as Record<string, string>) : undefined,
        })
        
        if (!res.ok || cancelled) return
        
        const data = await res.json()
        if (cancelled) return
        
        if (data.items && Array.isArray(data.items) && data.items.length > 0) {
          setAdditionalDocs(data.items as DocCardMeta[])
        }
      } catch (error) {
        console.error('[GalleryRoot] Fehler beim Nachladen fehlender Dokumente:', error)
        setAdditionalDocs([])
      }
    }
    
    loadMissingDocs()
    
    return () => {
      cancelled = true
    }
  }, [chatReferences?.references, libraryId, docs, loading, sessionHeaders, instanz])

  // Kombiniere docs mit additionalDocs für die Gruppierung
  const allDocs = React.useMemo(() => {
    // Entferne Duplikate basierend auf fileId
    const docsMap = new Map<string, DocCardMeta>()
    docs.forEach(doc => {
      const fileId = doc.fileId || doc.id
      if (fileId) docsMap.set(fileId, doc)
    })
    additionalDocs.forEach(doc => {
      const fileId = doc.fileId || doc.id
      if (fileId && !docsMap.has(fileId)) docsMap.set(fileId, doc)
    })
    return Array.from(docsMap.values())
  }, [docs, additionalDocs])

  // Finde aktuelles Dokument aus URL-Parameter (für DetailOverlay).
  // Nutzt `allDocs` (docs + nachgeladene Reference-Docs), damit der `doc`-Parameter auch für
  // Einträge ohne persistierten `meta.slug` funktioniert (synthetischer Slug, siehe document-slug.ts).
  const selectedDoc = React.useMemo(() => {
    if (isSwitchingToStoryModeRef.current) {
      return null
    }
    if (!docSlug || !libraryId || loading || allDocs.length === 0) {
      return null
    }
    return allDocs.find(doc => docMatchesNavigationSlug(doc, docSlug)) || null
  }, [docSlug, libraryId, loading, allDocs])

  // Ein `doc`, das zu keinem geladenen Dokument passt (Filter, andere Seite,
  // falscher Slug in einem `?doc=`-Link), laesst die Detailansicht einfach zu.
  // Das soll man im Protokoll sehen, nicht raten (no-silent-fallbacks).
  React.useEffect(() => {
    if (!docSlug || loading || allDocs.length === 0 || selectedDoc) return
    console.warn(`[GalleryRoot] Kein geladenes Dokument passt zu doc="${docSlug}"`)
  }, [docSlug, loading, allDocs.length, selectedDoc])

  /**
   * Geschwister-Dokumente fuer die Pfeil-Navigation in der DetailOverlay.
   * Verwendet die aktuell sichtbare/gefilterte Liste (inkl. Favoriten-
   * Filter und Sort-by-stars), damit die Navigation der Galerie-
   * Anzeigereihenfolge folgt.
   */
  const navigationDocs = React.useMemo(() => {
    return filteredDocsByYear.flatMap(([, group]) => group)
  }, [filteredDocsByYear])
  const { prevDoc, nextDoc } = React.useMemo(() => {
    if (!selectedDoc || navigationDocs.length === 0) return { prevDoc: null, nextDoc: null }
    const targetSlug = getEffectiveDocumentNavigationSlug(selectedDoc)
    const idx = navigationDocs.findIndex((d) => {
      const s = getEffectiveDocumentNavigationSlug(d)
      return s && targetSlug && s === targetSlug
    })
    if (idx < 0) return { prevDoc: null, nextDoc: null }
    return {
      prevDoc: idx > 0 ? navigationDocs[idx - 1] : null,
      nextDoc: idx < navigationDocs.length - 1 ? navigationDocs[idx + 1] : null,
    }
  }, [selectedDoc, navigationDocs])

  // Bestimme viewType für DetailOverlay:
  // - Primär: pro Dokument über `detailViewType` (Wizard/Frontmatter)
  // - Fallback: Library-Config
  const detailViewTypeForDoc = useMemo<DetailViewType>(() => {
    // Library-Fallback bestimmen (zentral via util)
    const activeLibraryForFallback = libraries.find(lib => lib.id === libraryId)
    const libraryConfig = activeLibraryForFallback?.config?.chat
    const libraryFallback = getDetailViewType({}, libraryConfig) as DetailViewType

    // Wenn kein Dokument ausgewaehlt: nimm den (gerade aktiven) detailViewType der Galerie
    if (!selectedDoc) return detailViewType as DetailViewType

    // Helper kuemmert sich um Validierung + 'book'-Fallback (kein silent fallback)
    return resolveDetailViewTypeForDoc(selectedDoc.detailViewType, libraryFallback)
  }, [selectedDoc, detailViewType, libraries, libraryId])

  // Gruppiere Dokumente nach Referenzen, wenn chatReferences gesetzt ist
  // WICHTIG: Verwende `allDocs` statt `docs`, damit alle Dokumente aus references angezeigt werden,
  // auch wenn sie nicht durch Pagination geladen wurden
  // WICHTIG: Führe Gruppierung nur aus, wenn Dokumente geladen sind (nicht während loading)
  const { usedDocs, unusedDocs } = React.useMemo(() => {
    if (!chatReferences || !chatReferences.references || chatReferences.references.length === 0) {
      return { usedDocs: [], unusedDocs: [] }
    }
    
    // Wenn noch geladen wird oder keine Dokumente vorhanden sind, gib leere Arrays zurück
    // Die Gruppierung wird automatisch neu ausgeführt, sobald Dokumente geladen sind
    if (loading || allDocs.length === 0) {
      return { usedDocs: [], unusedDocs: [] }
    }
    
    const result = groupDocsByReferences(allDocs, chatReferences.references, sources)
    return result
  }, [allDocs, chatReferences, sources, loading])
  
  // Event handlers
  // Vereinfachte handleOpenDocument: Nutzt zentrale Utility-Funktion
  const handleOpenDocument = (doc: DocCardMeta) => {
    const slug = getEffectiveDocumentNavigationSlug(doc)
    if (!slug) {
      console.warn('[GalleryRoot] Dokument hat weder slug noch fileId/id, kann nicht geöffnet werden:', doc)
      return
    }
    // Schließe ReferencesSheet bevor DetailOverlay geöffnet wird (verhindert verschachtelte Overlays)
    if (showReferencesSheet) {
      setShowReferencesSheet(false)
      setReferencesSheetMode(null)
      setReferencesSheetData(null)
    }
    navigation.openDocument(slug)
  }
  
  const handleCloseDocument = () => {
    // Verhindere doppelte Aufrufe
    if (isClosingRef.current) {
      return
    }
    isClosingRef.current = true
    
    navigation.closeDocument()
    
    // Reset closing flag nach kurzer Verzögerung
    setTimeout(() => {
      isClosingRef.current = false
    }, 100)
  }
  
  const handleShowReferenceLegend = () => {
    // Telefon: Blatt statt Spalte
    if (istTelefon) {
      setShowReferencesSheet(true)
      setReferencesSheetMode('answer')
    }
  }
  
  // D4: Chronik-Sheet nur mobil im Story-Modus; sonst zu (kein zweiter Mount neben der Spalte).
  useEffect(() => {
    if (!isMobile || mode !== 'story') setChronikOffen(false)
  }, [isMobile, mode])

  // Koordiniere ReferencesSheet mit DetailOverlay: Schließe Sheet wenn DetailOverlay geöffnet wird (URL-Parameter gesetzt)
  useEffect(() => {
    if (docSlug && showReferencesSheet) {
      setShowReferencesSheet(false)
      setReferencesSheetMode(null)
      setReferencesSheetData(null)
    }
  }, [docSlug, showReferencesSheet])
  
  useGalleryEvents(libraryId, docs, handleOpenDocument, handleShowReferenceLegend)

  // Event-Handler für Antwort-Quellenverzeichnis erweitern (für Mobile)
  // Dieser Handler wird zusätzlich zu useGalleryEvents ausgeführt
  React.useEffect(() => {
    const handleShowAnswerReferences = (event: Event) => {
      const customEvent = event as CustomEvent<{ references: DocReference[]; libraryId: string; queryId?: string }>
      const { references: refs, queryId: eventQueryId, libraryId: eventLibraryId } = customEvent.detail || {}
      if (eventLibraryId === libraryId && refs && refs.length > 0) {
        // Telefon: Blatt mit den Belegen
        if (istTelefon) {
          setShowReferencesSheet(true)
          setReferencesSheetMode('answer')
          setReferencesSheetData({ references: refs, queryId: eventQueryId })
        }
      }
    }
    window.addEventListener('show-reference-legend', handleShowAnswerReferences)
    return () => window.removeEventListener('show-reference-legend', handleShowAnswerReferences)
  }, [libraryId, istTelefon])

  // Synchronisiere chatReferences mit Sheet-Daten (für Mobile)
  React.useEffect(() => {
    if (istTelefon && chatReferences && chatReferences.references && chatReferences.references.length > 0) {
      // Wenn chatReferences gesetzt ist und Sheet noch nicht geöffnet ist, aktualisiere die Daten
      if (!showReferencesSheet || referencesSheetMode !== 'answer') {
        setReferencesSheetData({
          references: chatReferences.references,
          queryId: chatReferences.queryId,
        })
      }
    }
  }, [istTelefon, chatReferences, showReferencesSheet, referencesSheetMode])

  const setChatReferences = useSetAtom(chatReferencesAtom)

  // Auto-Close bei Moduswechsel: Schließe Antwort-Quellenverzeichnis wenn Story-Modus verlassen wird
  React.useEffect(() => {
    if (mode !== 'story') {
      // Setze chatReferences zurück — daran hängt auf dem Desktop die
      // GroupedItemsView („In der Antwort zitierte Dokumente"). Bis 08.10.2026
      // wurde hier nur der shortTitle-Filter geleert, das Quellenverzeichnis
      // blieb nach „Zurück zu den Inhalten" stehen. `q=` bleibt in der Adresse,
      // damit die Story beim Zurückwechseln dieselbe Antwort zeigt.
      if (chatReferences && chatReferences.references && chatReferences.references.length > 0) {
        setChatReferences({ references: [] })
        const event = new CustomEvent('clear-gallery-filter', {
          detail: {},
        })
        window.dispatchEvent(event)
      }
      // Schließe Sheet falls geöffnet
      if (showReferencesSheet && referencesSheetMode === 'answer') {
        setShowReferencesSheet(false)
        setReferencesSheetMode(null)
        setReferencesSheetData(null)
      }
    }
  }, [mode, chatReferences, showReferencesSheet, referencesSheetMode, setChatReferences])

  // Auto-Close bei neuer Frage: Schließe Quellenverzeichnis wenn sich queryId ändert (neue Frage wurde beantwortet)
  React.useEffect(() => {
    const currentQueryId = chatReferences?.queryId
    const prevQueryId = prevQueryIdRef.current
    
    // Wenn sich die queryId ändert (und nicht undefined wird), bedeutet das eine neue Frage wurde beantwortet
    if (currentQueryId && prevQueryId && currentQueryId !== prevQueryId) {
      // Schließe Sheet falls geöffnet
      if (showReferencesSheet && referencesSheetMode === 'answer') {
        setShowReferencesSheet(false)
        setReferencesSheetMode(null)
        setReferencesSheetData(null)
      }
    }
    
    // Aktualisiere prevQueryIdRef
    prevQueryIdRef.current = currentQueryId
  }, [chatReferences?.queryId, showReferencesSheet, referencesSheetMode])

  // Auto-Close bei neuer Frage: Schließe Quellenverzeichnis wenn eine neue Frage gesendet wird (Event-basiert)
  React.useEffect(() => {
    const handleNewQuestion = () => {
      // Schließe Sheet falls geöffnet (Mobile)
      if (showReferencesSheet && referencesSheetMode === 'answer') {
        setShowReferencesSheet(false)
        setReferencesSheetMode(null)
        setReferencesSheetData(null)
      }
      
      // Setze chatReferences zurück (Desktop)
      // Dies schließt das Quellenverzeichnis auf Desktop, da es über chatReferences gerendert wird
      setChatReferences({ references: [] })
    }
    
    window.addEventListener('chat-question-sent', handleNewQuestion)
    return () => {
      window.removeEventListener('chat-question-sent', handleNewQuestion)
    }
  }, [showReferencesSheet, referencesSheetMode, setChatReferences])

  // Filter handlers
  // D12l: Die Quellen folgen der Mitte. Der Katalog-Knopf der Belegliste bittet
  // die Story-Mitte um die Themenuebersicht (Ereignis, Mitte und Quellen haengen
  // in getrennten Slots); die Belege leeren sich dann ueber `onBelege` (D12e),
  // und die Spalte zeigt den Katalog. Der Filter auf die Antwort faellt mit.
  const handleZumKatalog = () => {
    window.dispatchEvent(new CustomEvent(STORY_UEBERSICHT_ZEIGEN_EVENT))
    window.dispatchEvent(new CustomEvent('clear-gallery-filter', { detail: {} }))
  }

  const handleClearFilters = () => {
    setFilters({} as Record<string, string[]>)
    
    // Wenn im Story-Modus: Triggere TOC-Neuberechnung
    // Das ChatPanel reagiert auf Filter-Änderungen, aber wir lösen explizit ein Event aus,
    // um sicherzustellen, dass die TOC-Neuberechnung getriggert wird
    if (mode === 'story') {
      window.dispatchEvent(new CustomEvent('gallery-filters-cleared', { 
        detail: { mode: 'story' } 
      }))
    }
  }

  // Event-Handler für "set-gallery-filter" (wird von GroupedItemsGrid verwendet)
  React.useEffect(() => {
    const handleSetGalleryFilter = (event: Event) => {
      const customEvent = event as CustomEvent<{ fileIds: string[] }>
      const { fileIds } = customEvent.detail || {}
      if (fileIds && fileIds.length > 0) {
        // Mappe fileIds zu shortTitles
        const shortTitles = fileIds
          .map(fileId => {
            const doc = docs.find(d => (d.fileId || d.id) === fileId)
            return doc?.shortTitle || doc?.title
          })
          .filter((title): title is string => !!title)
        if (shortTitles.length > 0) {
          setFilters({ shortTitle: shortTitles })
        }
      }
    }
    window.addEventListener('set-gallery-filter', handleSetGalleryFilter)
    return () => window.removeEventListener('set-gallery-filter', handleSetGalleryFilter)
  }, [setFilters, docs])

  // Event-Handler für "clear-gallery-filter" (wird von GroupedItemsGrid verwendet)
  React.useEffect(() => {
    const handleClearGalleryFilter = () => {
      // Entferne shortTitle-Filter, behalte andere Filter
      setFilters(f => {
        const current = f as Record<string, string[] | undefined>
        const next: Record<string, string[]> = {}
        Object.entries(current).forEach(([key, value]) => {
          if (key !== 'shortTitle' && Array.isArray(value) && value.length > 0) {
            next[key] = value
          }
        })
        return next as typeof f
      })
    }
    window.addEventListener('clear-gallery-filter', handleClearGalleryFilter)
    return () => window.removeEventListener('clear-gallery-filter', handleClearGalleryFilter)
  }, [setFilters])

  const setFacet = (name: string, values: string[]) => {
    setFilters(f => {
      const next = { ...(f as Record<string, string[] | undefined>) }
      next[name] = values.length ? values : undefined
      return next as typeof f
    })
  }

  // A4a — Typ-Leitfilter: der gewaehlte Inhaltstyp lebt als Filter `detailViewType`.
  const selectedViewType = (filters as Record<string, string[] | undefined>).detailViewType?.[0] ?? null
  const handleSelectViewType = (vt: string | null) => setFacet('detailViewType', vt ? [vt] : [])

  // Handler für Dokument-Löschung: Trigger Refresh
  const handleDocumentDeleted = React.useCallback(() => {
    // Trigger Refresh durch Änderung des refreshKey
    // Dies führt dazu, dass useGalleryData die Daten neu lädt
    setRefreshKey(prev => prev + 1)
  }, [])

  // Render helpers
  const renderItemsView = () => {
    if (!libraryId) return <div className='text-sm text-muted-foreground'>Keine aktive Bibliothek.</div>
    if (error) return <div className='text-sm text-destructive'>{error}</div>
    if (loading) return <div className='text-sm text-muted-foreground'>{t('gallery.loading')}</div>
    if (docs.length === 0) {
      // „Im Fokus" ohne Treffer: der Server hat gefiltert, die Liste ist leer,
      // weil noch niemand einen Stern vergeben hat — das sagen, statt
      // „Filter zuruecksetzen" anzubieten.
      if (onlyStarredActive) {
        return (
          <div className='flex flex-col items-start gap-3 text-sm text-muted-foreground'>
            <div>{t('gallery.favorites.fokusEmptyHint', { defaultValue: 'Noch keine Maßnahme mit Stern.' })}</div>
          </div>
        )
      }
      return (
        <div className='flex flex-col items-start gap-3 text-sm text-muted-foreground'>
          <div>Keine Dokumente gefunden.</div>
          <Button variant='secondary' onClick={handleClearFilters}>Filter zurücksetzen</Button>
        </div>
      )
    }
    if (filteredDocs.length === 0) {
      return (
        <div className='flex flex-col items-start gap-3 text-sm text-muted-foreground'>
          <div>Keine Dokumente entsprechen den aktuellen Filtern.</div>
          <Button variant='secondary' onClick={handleClearFilters}>Filter zurücksetzen</Button>
        </div>
      )
    }
    if (anyEngagementFilterActive && filteredFlat.length === 0) {
      // Genau ein Filter aktiv -> spezifischer Hinweis; kombiniert -> der
      // klassische Favoriten-Hinweis.
      const commentedOnly = onlyCommentedActive && !onlyFavoritesActive
      const emptyHint = commentedOnly
        ? t('gallery.comments.filterEmptyHint', { defaultValue: 'Noch keine Quelle mit Kommentaren.' })
        : t('gallery.favorites.emptyHint', { defaultValue: 'Noch keine Favoriten markiert.' })
      return (
        <div className='flex flex-col items-start gap-3 text-sm text-muted-foreground'>
          <div>{emptyHint}</div>
        </div>
      )
    }
    
    // Graph-Modus (Welle 2): nutzt den KOMPLETTEN gefilterten Bestand
    // (useAllGalleryDocs, batchweise) + Filter-Sidebar. Klick auf einen
    // Knoten öffnet die bestehende DetailOverlay (handleOpenDocument).
    if (viewMode === 'graph' && graphConfig) {
      return (
        <div className='flex h-full flex-col gap-2'>
          {allGraphDocs.error ? (
            <div className='text-sm text-destructive'>
              {t('gallery.graph.loadAllError', { defaultValue: 'Dokumente konnten nicht vollständig geladen werden' })}: {allGraphDocs.error}
            </div>
          ) : allGraphDocs.loading ? (
            <div className='text-sm text-muted-foreground' role='status'>
              {t('gallery.graph.loadingAll', {
                loaded: allGraphDocs.loadedCount,
                total: allGraphDocs.totalCount || '…',
                defaultValue: 'Lade alle Dokumente… {loaded}/{total}',
              })}
            </div>
          ) : allGraphDocs.truncated ? (
            <div className='text-sm text-muted-foreground'>
              {t('gallery.graph.truncatedNotice', {
                loaded: allGraphDocs.loadedCount,
                total: allGraphDocs.totalCount,
                defaultValue: 'Der Graph zeigt die ersten {loaded} von {total} Dokumenten.',
              })}
            </div>
          ) : null}
          {/* Graph erst mounten, wenn ALLE Batches geladen sind: sonst startet
              nach jedem 200er-Batch die D3-Simulation neu und die teure
              Kanten-Berechnung (doc-neighbors) feuert mit wachsender ID-Liste
              mehrfach — bei 606 Docs konkurrierten diese Aggregationen mit dem
              Batch-Loader um DB-Connections (Timeouts, Befund 2026-07-08).
              Bei Fehler zeigen wir den Teilbestand, statt gar nichts. */}
          {!allGraphDocs.loading && graphDocs.length > 0 && (
            <Suspense fallback={GRAPH_LADEHINWEIS}>
              <LazyDocGraph
                docs={graphDocs}
                graph={graphConfig}
                onOpenDocument={handleOpenDocument}
                fieldLabels={facetFieldLabels}
                libraryId={libraryId || undefined}
                onSaveDefault={darfEinrichten ? handleSaveGraphDefault : undefined}
                canManageRelations={darfEinrichten}
              />
            </Suspense>
          )}
        </div>
      )
    }

    // Wenn chatReferences gesetzt ist, verwende gruppierte Ansicht
    if (chatReferences && chatReferences.references && chatReferences.references.length > 0) {
      return (
        <GroupedItemsView
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          usedDocs={usedDocs}
          unusedDocs={unusedDocs}
          references={chatReferences.references}
          sources={sources}
          queryId={chatReferences.queryId}
          libraryId={libraryId || ''}
          onOpenDocument={handleOpenDocument}
          libraryDetailViewType={detailViewType}
          cardDensity={effectiveDensity}
          onCardDensityChange={handleCardDensityChange}
        />
      )
    }
    
    // Gruppierung basierend auf Konfiguration (Jahr, Kategorie, oder keine).
    // Doc-Translations Refactor: erwartete Ziel-Locales und Reload-Callback nach
    // Publish/Unpublish/Re-translate werden an die Tabelle weitergereicht.
    return <ItemsView 
      viewMode={viewMode} 
      docsByYear={filteredDocsByYear} 
      onOpen={handleOpenDocument} 
      libraryId={libraryId}
      onLoadMore={loadMore}
      hasMore={hasMore}
      isLoadingMore={isLoadingMore}
      // Platzhalter fuer den ungeladenen Rest: nur wenn die Restzahl bekannt
      // ist. Engagement-Filter arbeiten clientseitig, dort ist sie es nicht.
      totalCount={anyEngagementFilterActive ? undefined : totalCount}
      onDocumentDeleted={handleDocumentDeleted}
      libraryDetailViewType={detailViewType}
      // Aktive Spalten-Sortierung = flache globale Rangliste ohne Gruppen-Header.
      groupByField={tableSortForApi ? 'none' : groupByField}
      tableColumnFacets={tableColumnFacets}
      cardDensity={effectiveDensity}
      expectedTargetLocales={activeLibrary?.config?.translations?.targetLocales}
      onPublishChanged={handleDocumentDeleted}
      relationsEnabled={graphConfig?.edgeSources?.relations?.enabled === true}
      sortByStars={sortByStarsActive}
      serverSort={tableSort}
      onServerSortChange={setTableSort}
      onToggleFavorite={handleStarToggle}
      autoApplyConfidenceThreshold={activeLibrary?.config?.autoApplyConfidenceThreshold}
      onGroupClassified={handleDocumentDeleted}
      tableSums={viewMode === 'table' ? tableSums : null}
    />
  }

  return (
    <div ref={containerRef} data-fenster-scroll={fensterScroll ? 'ja' : 'nein'} className={fensterScroll ? "flex flex-col" : "flex-1 min-h-0 overflow-hidden flex flex-col"}>
      {/* Die fruehere Tab-Leiste (Startseite | Inhalte | Story Mode) entfaellt:
         Die Modi werden dynamisch in der TopNav abgebildet (auch anonym) —
         siehe buildTopNavConfig (exploreContext). Der Mode selbst bleibt
         URL-gesteuert (view=/mode=-Parameter, useGalleryMode). */}
      <Tabs value={mode} className={fensterScroll ? "flex flex-col" : "flex-1 min-h-0 flex flex-col"}>
        {mode === 'site' && hasSiteView && (
        <TabsContent value="site" className={fensterScroll ? "m-0 mt-0 flex flex-col data-[state=active]:flex" : "flex-1 min-h-0 m-0 mt-0 flex flex-col overflow-hidden data-[state=active]:flex"}>
          {/* Phase 3 (E4/E7): Statt des alten web/-Snapshot-iframes rendert die
             „Startseite" jetzt die produktive website-Landingpage aus Live-Daten. */}
          {libraryId && siteView ? (
            siteView({
              libraryId,
              onShowGallery: (extra) => setMode('gallery', extra),
              onShowStory: storyPanel ? (extra) => setMode('story', extra) : undefined,
              fensterScroll,
            })
          ) : libraryId ? (
            // Kein stiller Leerraum: Site-Modus erlaubt, aber keine Landingpage montiert.
            <div className="p-6 text-sm text-muted-foreground">Keine Website-Ansicht montiert.</div>
          ) : (
            <div className="p-6 text-sm text-muted-foreground">{t('gallery.loading')}</div>
          )}
        </TabsContent>
        )}

        {/* Gallery Mode: nur mounten wenn aktiv, um unnötige API-Last zu vermeiden */}
        {mode === 'gallery' && (
        <TabsContent value="gallery" className="flex-1 min-h-0 m-0 mt-0 flex flex-col overflow-hidden data-[state=active]:flex">
          {personen && libraryId ? <div className="flex justify-end md:hidden">{personen(libraryId)}</div> : null}
          {/* G4: im geführten Profil kein Library-Kopf und keine Ansichtszeile — das Band
              trägt Titel und Erklärung, Suche und Knöpfe stehen in der Leiste (Figma). */}
          {profil !== 'gefuehrt' && (
          <GalleryStickyHeader
            verifikationsAbzeichen={seitenkopf ? verifikationsAbzeichen : undefined}
            headline={seitenkopf ? activeLibrary?.config?.publicPublishing?.publicName || activeLibrary?.label || '' : ''}
            description={seitenkopf ? activeLibrary?.config?.publicPublishing?.description || undefined : undefined}
            ansicht={{
              name: (
                <span className="inline-flex items-center gap-1.5">
                  <LayoutGrid className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  {t('ansicht.inhalte')}
                </span>
              ),
              erklaerung: { titel: texts.headline, text: texts.description },
              labels: { oeffnen: t('ansicht.erklaerungOeffnen'), schliessen: t('ansicht.erklaerungSchliessen') },
            }}
            searchPlaceholder={searchPlaceholder}
            onChangeQuery={(value) => {
              // Entferne Refresh-Suffix beim Setzen des Query-Werts
              setSearchQuery(value.replace(/_refresh_\d+$/, ''))
            }}
            queryValue={searchQuery}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            cardDensity={effectiveDensity}
            onCardDensityChange={handleCardDensityChange}
            showGraph={graphEnabled}
            actions={personen || kopfAktionen ? <>{personen ? <div className="hidden md:contents">{personen(libraryId)}</div> : null}{kopfAktionen?.(libraryId)}</> : undefined}
            profilUmschalter={<ProfilUmschalter libraryId={libraryId} />}
            profil={profil}
          />
          )}

          <div className='flex-1 min-h-0 overflow-hidden flex flex-col'>
            {/* G2: Einleitungs-Band des geführten Profils aus den Galerie-Texten */}
            {profil === 'gefuehrt' && <GalerieEinleitung texte={texts} />}
            {/* Leiste mit Filter-Knopf: mobil, oder geführt auf jeder Breite (Lade statt Spalte) */}
            <div className={layout.leiste}>
              <FilterContextBar
                docCount={effectiveDocCount}
                onOpenFilters={() => setShowFilters(true)}
                onClear={handleClearFilters}
                facetDefs={facetDefs}
                ctaLabel={storyPanel && profil !== 'gefuehrt' ? t('gallery.switchToStoryMode') : undefined}
                onCta={storyPanel && profil !== 'gefuehrt' ? () => setMode('story') : undefined}
                tooltip={t('gallery.storyModeTooltip')}
                mode="gallery"
                viewMode={viewMode}
                filteredDocuments={filteredFlat}
                libraryId={libraryId}
                onBulkDelete={handleDocumentDeleted}
                showBulkDelete={showBulkButtons}
                totalCount={effectiveTotalCount}
                searchQuery={debouncedSearchQuery}
                showBulkPublish={showBulkButtons}
                onBulkPublish={handleDocumentDeleted}
                hasTranslationTargets={(activeLibrary?.config?.translations?.targetLocales?.length ?? 0) > 0}
                explicitBulkFileIds={explicitBulkFileIds}
                relationsEnabled={graphConfig?.edgeSources?.relations?.enabled === true}
                showRatingSort={showRatingSort}
                profil={profil}
                excludeDetailViewType={hideWebsiteDocs ? 'website' : undefined}
                suche={profil === 'gefuehrt' ? (
                  <GalerieSuche
                    value={searchQuery}
                    onChange={(value) => setSearchQuery(value.replace(/_refresh_\d+$/, ''))}
                    placeholder={searchPlaceholder}
                  />
                ) : undefined}
                werkzeugeRechts={profil === 'gefuehrt' ? (
                  <>
                    <ProfilUmschalter libraryId={libraryId} variant="ruhig" />
                    {personen ? <div className="hidden md:contents">{personen(libraryId)}</div> : null}
                    {kopfAktionen?.(libraryId, { profil })}
                  </>
                ) : undefined}
              />
            </div>

            {/* Desktop: Grid-Layout. Nur mounten wenn Desktop aktiv — sonst
                laufen Liste/Graph doppelt (CSS versteckt nur die Anzeige,
                Hooks + D3 rechnen trotzdem; Befund 2026-07-08). */}
            {!lade && (
            <div className={layout.desktop}>
              {/* Filters Panel (linke Spalte): Typ-Leitfilter zuerst (A4a), dann Facetten */}
              <div className="flex flex-col min-h-0 overflow-hidden">
                <ViewTypeLeadFilter
                  viewTypes={leadFilterViewTypes}
                  selected={selectedViewType}
                  onSelect={handleSelectViewType}
                />
                <FiltersPanel
                  facetDefs={facetDefs}
                  selected={filters as Record<string, string[] | undefined>}
                  onChange={setFacet}
                  title={t('gallery.filter')}
                  description={texts.filterDescription}
                />
              </div>

              {/* Items Panel (rechte Spalte) */}
              <div className="flex flex-col min-h-0 min-w-0 overflow-hidden flex-1">
                {/* FilterContextBar immer anzeigen - wird nicht mehr durch ReferencesLegend ersetzt */}
                <div className="flex-shrink-0">
                  <FilterContextBar
                    docCount={effectiveDocCount}
                    onOpenFilters={() => setShowFilters(true)}
                    onClear={handleClearFilters}
                    hideFilterButton={true}
                    facetDefs={facetDefs}
                    ctaLabel={storyPanel && profil !== 'gefuehrt' ? t('gallery.switchToStoryMode') : undefined}
                    onCta={storyPanel && profil !== 'gefuehrt' ? () => setMode('story') : undefined}
                    tooltip={t('gallery.storyModeTooltip')}
                    mode="gallery"
                    viewMode={viewMode}
                    filteredDocuments={filteredFlat}
                    libraryId={libraryId}
                    onBulkDelete={handleDocumentDeleted}
                    showBulkDelete={showBulkButtons}
                    totalCount={effectiveTotalCount}
                    searchQuery={debouncedSearchQuery}
                    showBulkPublish={showBulkButtons}
                    onBulkPublish={handleDocumentDeleted}
                    hasTranslationTargets={(activeLibrary?.config?.translations?.targetLocales?.length ?? 0) > 0}
                    explicitBulkFileIds={explicitBulkFileIds}
                    relationsEnabled={graphConfig?.edgeSources?.relations?.enabled === true}
                    showRatingSort={showRatingSort}
                    profil={profil}
                    excludeDetailViewType={hideWebsiteDocs ? 'website' : undefined}
                  />
                </div>

                <section
                  className="flex-1 flex flex-col min-h-0 min-w-0 overflow-y-auto overscroll-contain"
                  data-gallery-section
                >
                  <div className="min-w-0">{renderItemsView()}</div>
                </section>
              </div>
            </div>
            )}

            {/* Lade-Layout: Items View ohne Spalte. Gegenstueck zum Desktop-Mount oben. */}
            {lade && (
            <section className={layout.liste} data-gallery-section>
              {/* viewportClassName ueberschreibt Radix' internes display:table am
                  Inhalts-Wrapper -> block + volle Breite, damit der Tabellen-eigene
                  overflow-auto-Container horizontal scrollt statt auf 760px aufzublaehen. */}
              <ScrollArea className="flex-1 min-h-0" viewportClassName="[&>div]:!block">
                <div className="pr-4 min-w-0">{renderItemsView()}</div>
                {/* G5: Mitreden-Band unter der Liste des geführten Profils; ohne Texte kein Band */}
                {profil === 'gefuehrt' && (
                  <div className="pr-4"><MitredenBand texte={activeLibrary?.config?.publicPublishing?.mitreden} /></div>
                )}
              </ScrollArea>
            </section>
            )}
          </div>
        </TabsContent>
        )}

        {/* Story Mode: Chat/Story nur on-demand mounten */}
        {mode === 'story' && (
        <TabsContent value="story" className="flex-1 min-h-0 m-0 flex flex-col overflow-hidden data-[state=active]:flex data-[state=inactive]:hidden">
          <div className="flex-shrink-0">
            {storyHeader
              ? storyHeader({
                  libraryId: libraryId || '',
                  onBackToGallery: () => setMode('gallery'),
                  onOpenChronik: storyChronik ? () => setChronikOffen(true) : undefined,
                  // D12r: Telefon — Quellen als Blatt (Belege der Antwort oder der Bestand).
                  onOpenQuellen: () => {
                    const refs = chatReferences?.references ?? []
                    setShowReferencesSheet(true)
                    setReferencesSheetMode(refs.length > 0 ? 'answer' : 'toc')
                    setReferencesSheetData(refs.length > 0 ? { references: refs, queryId: chatReferences.queryId } : null)
                  },
                })
              : null}
          </div>
          {/* Mitte: der Story-Inhalt der App (Chat-Panel). Kein stiller
              Leerraum: Wer die Galerie ohne Story-Panel montiert, sieht das. */}
          {(() => {
            const storyMitte = storyPanel ? (
              storyPanel(libraryId, { filterAnzeige: <FilterChips facetDefs={facetDefs} onClear={handleClearFilters} /> })
            ) : (
              <div className='text-sm text-muted-foreground p-4'>Kein Story-Panel montiert.</div>
            )
            const belegeAktiv = Boolean(chatReferences?.references && chatReferences.references.length > 0)
            // Rechts (D3): Belege der aktiven Antwort als schmale Liste; ohne
            // aktive Antwort der gefilterte Bestand als dieselbe kompakte Liste
            // (D12q) statt des Rasters — Zaehler, Filter-Chips, Nachladen.
            const storyQuellen = belegeAktiv ? (
              <BelegListe
                references={chatReferences.references}
                usedDocs={usedDocs}
                unusedDocs={unusedDocs}
                libraryId={libraryId || ''}
                libraryDetailViewType={detailViewType}
                katalogAnzahl={effectiveDocCount}
                onOpenDocument={handleOpenDocument}
                onKatalog={handleZumKatalog}
              />
            ) : (
              <QuellenListe
                docs={filteredFlat}
                anzahl={effectiveDocCount}
                loading={loading}
                error={error}
                hasMore={anyEngagementFilterActive ? false : hasMore}
                isLoadingMore={isLoadingMore}
                onLoadMore={loadMore}
                libraryId={libraryId || ''}
                libraryDetailViewType={detailViewType}
                filterAnzeige={<FilterChips facetDefs={facetDefs} onClear={handleClearFilters} />}
                onOpenDocument={handleOpenDocument}
              />
            )
            const leiste = {
              offen: quellenLeiste.offen,
              onToggle: quellenLeiste.toggle,
              // D12h: Dokumente zaehlen, nicht Textstellen (alte Antworten nummerieren je Textstelle).
              zaehler: belegeAktiv ? anzahlBelegDokumente(chatReferences.references) : effectiveDocCount,
              belege: belegeAktiv,
            }
            // Unter lg: Chronik als Blatt (D4), kein zweiter Mount neben einer Spalte
            // (Lehre aus M4h). D12r: Auf dem Telefon fuellt die Mitte den Schirm, die
            // Quellen kommen als Blatt; auf dem Tablet steht die Quellen-Leiste rechts
            // wie am Desktop (Owner 04.10.: rechts hat das noch Platz).
            if (isMobile) {
              return (
                <>
                  {istTelefon ? (
                    <div className="flex-1 min-h-0 flex flex-col overflow-hidden rounded-md">{storyMitte}</div>
                  ) : (
                    <StorySpalten mitte={storyMitte} quellen={storyQuellen} leiste={leiste} />
                  )}
                  {storyChronik && (
                    <StoryChronikSheet open={chronikOffen} onOpenChange={setChronikOffen}>
                      {storyChronik(libraryId, { schliessen: () => setChronikOffen(false) })}
                    </StoryChronikSheet>
                  )}
                </>
              )
            }
            return (
              <StorySpalten
                chronik={storyChronik ? storyChronik(libraryId) : undefined}
                mitte={storyMitte}
                quellen={storyQuellen}
                leiste={leiste}
              />
            )
          })()}
        </TabsContent>
        )}
      </Tabs>

      {/* Mobile Filters Sheet */}
      <MobileFiltersSheet
        open={showFilters && lade}
        onOpenChange={(open) => setShowFilters(open && lade)}
        facetDefs={facetDefs}
        selected={filters as Record<string, string[] | undefined>}
        onChange={setFacet}
        title={t('gallery.filter')}
        description={texts.filterDescription}
        viewTypes={leadFilterViewTypes}
        selectedViewType={selectedViewType}
        onSelectViewType={handleSelectViewType}
        // G1: geführt kommt die Lade von rechts und sagt, wie viele Einträge übrig bleiben.
        side={profil === 'gefuehrt' ? 'right' : 'left'}
        fuss={profil === 'gefuehrt' ? {
          anzahl: effectiveTotalCount ?? effectiveDocCount,
          anwendenLabel: t('gallery.filterAnwenden', { count: effectiveTotalCount ?? effectiveDocCount, defaultValue: '{count} Einträge zeigen' }),
          resetLabel: t('gallery.reset'),
          onReset: handleClearFilters,
        } : undefined}
      />

      {/* Detail Overlay - reagiert nur auf URL-Parameter */}
      {selectedDoc && (
        <DetailOverlay
          open={!!selectedDoc}
          onClose={handleCloseDocument}
          libraryId={libraryId || ''}
          fileId={selectedDoc.fileId || selectedDoc.id}
          page={docPage}
          viewType={detailViewTypeForDoc}
          detailRenderers={detailRenderers}
          fusszone={libraryId ? dokumentFrage?.({ libraryId, fileId: selectedDoc.fileId || selectedDoc.id }) : undefined}
          doc={selectedDoc}
          storyModusVerfuegbar={Boolean(storyPanel)}
          currentMode={galleryDataMode}
          isSwitchingRef={isSwitchingToStoryModeRef}
          // Fallback-Locale aus Library-Config (siehe Doc-Translations Refactor)
          fallbackLocale={activeLibrary?.config?.translations?.fallbackLocale}
          prevDoc={prevDoc}
          nextDoc={nextDoc}
          onNavigateToDoc={handleOpenDocument}
          siblingDocs={navigationDocs}
          onToggleFavorite={handleStarToggle}
        />
      )}

      {/* References Sheet für Mobile */}
      {showReferencesSheet && referencesSheetMode && libraryId && (
        <ReferencesSheet
          open={showReferencesSheet}
          onOpenChange={(open) => {
            setShowReferencesSheet(open)
            if (!open) {
              setReferencesSheetMode(null)
              setReferencesSheetData(null)
            }
          }}
          libraryId={libraryId}
          mode={referencesSheetMode}
          libraryDetailViewType={detailViewType}
          onOpenDocument={handleOpenDocument}
          // D12m: dieselben Listen wie die Spalte am Desktop.
          references={referencesSheetData?.references}
          usedDocs={usedDocs}
          unusedDocs={unusedDocs}
          onKatalog={handleZumKatalog}
          docs={filteredFlat}
          anzahl={effectiveDocCount}
          hasMore={anyEngagementFilterActive ? false : hasMore}
          isLoadingMore={isLoadingMore}
          onLoadMore={loadMore}
          filterAnzeige={<FilterChips facetDefs={facetDefs} onClear={handleClearFilters} />}
          loading={loading}
          error={error}
        />
      )}
    </div>
  )
}
