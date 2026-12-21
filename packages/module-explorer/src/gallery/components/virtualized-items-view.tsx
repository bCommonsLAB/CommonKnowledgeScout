'use client'

import React, { useRef, useEffect } from 'react'
import type { DocCardMeta } from '../lib/types'
import { TableBody, TableCell, TableHead, TableHeader, TableRow, Table } from '@ks/ui'
// Badge Import entfernt - wurde nicht verwendet
import { useTranslation } from '@ks/i18n/react'
import { useGalleryNavigation } from '../contexts/gallery-navigation-context'
import { getEffectiveDocumentNavigationSlug } from '@ks/util'
import type { ViewMode } from './gallery-sticky-header'
import { ItemsGrid } from './items-grid'
import { ItemsGridPlaceholders, placeholderCardCount } from './items-grid-placeholders'
import { DeleteDocumentButton } from './delete-document-button'
import { OpenInArchiveButton } from './open-in-archive-button'
import { PublishDocumentButton } from './publish-document-button'
import { DocRelationsButton } from './doc-relations-button'
import { PublishStatusBadge, TranslationStatusChips } from './publish-status-chips'
import { useIsLibraryOwner } from '../hooks/use-is-library-owner'
import { useLibraryRole } from '../hooks/use-library-role'
import { useUserStates } from '../hooks/use-user-states'
import { useSourceCommentCounts } from '../hooks/use-source-comment-counts'
import { formatUpsertedAt } from '@ks/util'
import { sortDocsByTableColumn } from '../lib/table-sort'
import { getSumPlaceholderFields } from '@ks/contracts'
import { findDocInGroupedDocs } from '../lib/apply-favorite-optimistic'
import { ArrowDown, ArrowUp, ArrowUpDown, Star } from 'lucide-react'
import { buildGalleryDocSourcePathLine, buildGalleryDocSourcePathParts } from '../lib/doc-source-path'
import type { GalleryCardDensity } from '../lib/gallery-card-density'
import { SourceStarsCell } from './source-stars-cell'
import { SourceCommentToggleButton } from './source-comment-toggle-button'
import { SourceCommentsPanel } from './source-comments-panel'
import { TableSumsFooter } from './table-sums-footer'
import type { GallerySumsState } from '../hooks/use-gallery-sums'

export interface VirtualizedItemsViewProps {
  viewMode: ViewMode
  docsByYear: Array<[number | string, DocCardMeta[]]>
  onOpen?: (doc: DocCardMeta) => void
  libraryId?: string
  onLoadMore?: () => void
  hasMore?: boolean
  isLoadingMore?: boolean
  /**
   * Gesamtzahl der Dokumente laut Server. Damit stehen im Grid hinter den
   * geladenen Karten Platzhalter fuer den Rest ({@link ItemsGridPlaceholders});
   * undefined = keine Platzhalter (z. B. bei clientseitigen Filtern, wo die
   * Restzahl unbekannt ist).
   */
  totalCount?: number
  /** Callback nach erfolgreichem Löschen eines Dokuments */
  onDocumentDeleted?: () => void
  /** Fallback-DetailViewType aus der Library-Config */
  libraryDetailViewType?: string
  /** Gruppierungsfeld: 'year', 'none', oder ein Facetten-Key (z.B. 'category') */
  groupByField?: string
  /** Facetten mit showInTable=true – definieren die Tabellenspalten (Reihenfolge wie in Config) */
  tableColumnFacets?: Array<{ metaKey: string; label?: string }>
  cardDensity?: GalleryCardDensity
  /**
   * Doc-Translations Refactor:
   * Erwartete Ziel-Locales aus `library.config.translations.targetLocales`.
   * Wird in der Spalte „Sprachen" angezeigt, damit auch noch nicht enqueued
   * Locales als Chip sichtbar sind (Spaltenbreite bleibt konsistent).
   */
  expectedTargetLocales?: string[]
  /**
   * Doc-Translations Refactor:
   * Callback nach erfolgreichem Publish/Unpublish/Re-translate.
   * Wird verwendet, um die Galerie nach einer Aktion neu zu laden.
   */
  onPublishChanged?: () => void
  /**
   * Quelle A (Beziehungs-Graph): wenn `true`, zeigt die Tabelle pro Zeile einen
   * Trigger „Beziehungen für diese Maßnahme berechnen" (Owner/Co-Creator) neben
   * dem Publish-Button. Aus `library.config.chat.gallery.graph.edgeSources.
   * relations.enabled`.
   */
  relationsEnabled?: boolean
  /**
   * Quell-Favoriten/Kommentare:
   * Wenn aktiv, wird die Liste auf Favoriten gefiltert (nur fuer Member).
   * Der Hook `useSourceFavorites` liefert das Set; das Filtern selbst macht
   * der Caller (gallery-root) - hier informieren wir nur die UI fuer
   * passende Empty-States.
   */
  onlyFavorites?: boolean
  /**
   * Wenn true, liefert die API bereits global nach Sternen sortierte
   * Daten; keine clientseitige Nachsortierung noetig.
   */
  sortByStars?: boolean
  /**
   * Globale Spalten-Sortierung (serverseitig): aktueller Zustand. Nur
   * relevant, wenn `onServerSortChange` gesetzt ist.
   */
  serverSort?: { column: string; dir: 'asc' | 'desc' } | null
  /**
   * Wenn gesetzt, sortieren Spaltenkopf-Klicks SERVERSEITIG ueber den
   * gesamten Bestand (Zyklus asc -> desc -> aus) statt nur die geladenen
   * Zeilen clientseitig umzuordnen. `null` = Sortierung aufheben.
   */
  onServerSortChange?: (next: { column: string; dir: 'asc' | 'desc' } | null) => void
  onToggleFavorite?: (fileId: string) => void | Promise<void>
  /**
   * Stufe 4: Schwellwert fuer die Auto-Uebernahme im Stoffgruppen-Klassifikations-
   * Dialog. Wenn nicht gesetzt, faellt der Dialog auf 0.9 zurueck.
   */
  autoApplyConfidenceThreshold?: number
  /** Stufe 4: Reload-Callback nach erfolgreichem Bulk-Apply. */
  onGroupClassified?: () => void
  /**
   * Summen-Fusszeile (Plan summen-und-synergie-aggregation): serverseitig
   * ueber den GESAMTEN gefilterten Bestand aggregierte Summen der additiven
   * Zahlenfelder. Nur im Table-Mode gerendert; null/undefined = keine Summen.
   */
  tableSums?: GallerySumsState | null
}

export function VirtualizedItemsView({
  viewMode,
  docsByYear,
  onOpen,
  libraryId,
  onLoadMore,
  hasMore,
  isLoadingMore,
  totalCount,
  onDocumentDeleted,
  libraryDetailViewType,
  groupByField,
  tableColumnFacets,
  cardDensity = 'comfortable',
  expectedTargetLocales,
  onPublishChanged,
  relationsEnabled,
  sortByStars,
  serverSort,
  onServerSortChange,
  onToggleFavorite,
  autoApplyConfidenceThreshold,
  onGroupClassified,
  tableSums,
}: VirtualizedItemsViewProps) {
  const { t, locale } = useTranslation()
  const { openDocument } = useGalleryNavigation()
  const { darfEinrichten, darfMitgestalten } = useIsLibraryOwner(libraryId)
  const { isSignedIn, isMember } = useLibraryRole(libraryId)
  // Liefert die aktuell sichtbaren fileIds fuer Bulk-Counts.
  const visibleFileIds = React.useMemo(
    () =>
      docsByYear
        .flatMap(([, docs]) => docs.map((d) => d.fileId).filter((id): id is string => Boolean(id))),
    [docsByYear],
  )
  const { setState: setUserState } = useUserStates(libraryId, visibleFileIds)
  const { counts: commentCounts } = useSourceCommentCounts(libraryId, visibleFileIds)
  const handleToggleFavorite = React.useCallback(
    async (fileId: string) => {
      if (onToggleFavorite) {
        await onToggleFavorite(fileId)
        return
      }
      const doc = findDocInGroupedDocs(docsByYear, fileId)
      const next = !(doc?.isFavorite === true)
      await setUserState(fileId, next ? 'favorite' : null)
    },
    [onToggleFavorite, docsByYear, setUserState],
  )
  // Expand-State pro Quelle (Key = fileId).
  const [expandedRows, setExpandedRows] = React.useState<Set<string>>(() => new Set())
  const toggleExpanded = React.useCallback((id: string) => {
    setExpandedRows((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])
  const parentRef = useRef<HTMLDivElement>(null)
  const sentinelRef = useRef<HTMLDivElement>(null)
  const scrollContainerRef = useRef<HTMLElement | null>(null)

  /**
   * Tabellen-Sortierung: Mit `onServerSortChange` (Galerie-Hauptpfad) sortiert
   * der SERVER global ueber den gesamten Bestand; der lokale State bleibt als
   * Legacy-Pfad fuer Aufrufer ohne Server-Sort (z. B. Chat-Referenzansicht) —
   * dort wird nur innerhalb der geladenen Gruppen sortiert.
   */
  const serverSortEnabled = Boolean(onServerSortChange)
  const [localSortColumn, setLocalSortColumn] = React.useState<string | null>(null)
  const [localSortDir, setLocalSortDir] = React.useState<'asc' | 'desc'>('asc')
  const sortColumn = serverSortEnabled ? (serverSort?.column ?? null) : localSortColumn
  const sortDir = serverSortEnabled ? (serverSort?.dir ?? 'asc') : localSortDir

  // Finde den Scroll-Container einmal beim Mount
  useEffect(() => {
    const scrollContainer = parentRef.current?.closest('[data-gallery-section]') as HTMLElement | null
    scrollContainerRef.current = scrollContainer
  }, [])

  // Infinite Scroll: Beobachte Sentinel-Element.
  //
  // Bewusst KEINE Scroll-Wiederherstellung nach dem Nachladen: Neue Seiten
  // werden unten ANGEHAENGT, der Browser behaelt scrollTop dabei von selbst.
  // Die fruehere Logik („Abstand zum Ende wiederherstellen", gedacht fuer
  // vorne eingefuegte Inhalte) hat die Ansicht nach jeder Seite um genau die
  // Hoehe der neuen Karten nach unten geschoben. Dadurch lag der Sentinel
  // sofort wieder im Sichtfeld, die naechste Seite lud, die Ansicht sprang
  // erneut — ein einziges Scrollen ans Ende hat so alle 600 Karten der
  // Klimamassnahmen-Galerie durchgeladen, und der Nutzer sah pausenlos
  // frisch ladende Bilder (Befund 2026-09-15).
  useEffect(() => {
    if (!sentinelRef.current || !hasMore || isLoadingMore || !onLoadMore) return

    const scrollContainer = scrollContainerRef.current || parentRef.current

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMore && !isLoadingMore) {
          onLoadMore()
        }
      },
      {
        root: scrollContainer,
        rootMargin: '300px', // Lade früher, wenn noch 300px bis zum Ende
        // 0 statt 0.1: Im Grid ist der Fühler der ganze Platzhalter-Block; der
        // ist meist hoeher als das Bild, ein Anteil-Schwellwert griffe da nicht.
        threshold: 0,
      }
    )

    observer.observe(sentinelRef.current)

    return () => {
      observer.disconnect()
    }
  }, [hasMore, isLoadingMore, onLoadMore, docsByYear])

  const handleRowClick = (doc: DocCardMeta) => {
    const slug = getEffectiveDocumentNavigationSlug(doc)
    if (slug && libraryId) {
      openDocument(slug)
    } else if (onOpen) {
      onOpen(doc)
    }
  }

  const formatSpeakers = (doc: DocCardMeta): string => {
    if (Array.isArray(doc.speakers) && doc.speakers.length > 0) {
      return doc.speakers.length === 1
        ? doc.speakers[0]
        : `${doc.speakers[0]} +${doc.speakers.length - 1}`
    }
    if (Array.isArray(doc.authors) && doc.authors.length > 0) {
      return doc.authors.length === 1
        ? doc.authors[0]
        : `${doc.authors[0]} +${doc.authors.length - 1}`
    }
    return '-'
  }

  // Tabellenspalten: aus Facetten (showInTable) oder aus DetailViewType.
  // Doc-Translations Refactor: fuer Owner injizieren wir vor der upsertedAt-Spalte
  // zwei zusaetzliche Spalten: 'publication' (Status-Badge) und 'languages' (Locale-Chips).
  const tableColumns = React.useMemo(() => {
    const rawBase = (() => {
      if (tableColumnFacets && tableColumnFacets.length > 0) {
        return [
          { key: 'title', labelKey: 'gallery.table.title' as const },
          ...tableColumnFacets.map((f) => ({ key: f.metaKey, label: f.label || f.metaKey })),
          { key: 'upsertedAt', labelKey: 'gallery.table.upsertedAt' as const },
        ]
      }
      // Ohne explizit konfigurierte Spalten (Facetten mit showInTable=true) zeigen
      // wir NUR Titel + Datum – NICHT automatisch alle View-Type-Spalten (sonst
      // wird die Tabelle viel zu breit). Spalten werden in den Galerie-Facetten gewählt.
      return [
        { key: 'title', labelKey: 'gallery.table.title' as const },
        { key: 'upsertedAt', labelKey: 'gallery.table.upsertedAt' as const },
      ]
    })()
    // Berechnete Prio-Indikator-Spalte (vor dem Datum) – nur für climateAction.
    const baseColumns = libraryDetailViewType === 'climateAction'
      ? [...rawBase.slice(0, -1), { key: '__priorityIndex', label: 'Prio-Indikator' }, ...rawBase.slice(-1)]
      : rawBase
    if (!darfMitgestalten) return baseColumns
    // Vor der letzten Spalte (typischerweise upsertedAt) die zwei neuen Spalten einfuegen.
    const insertAt = Math.max(0, baseColumns.length - 1)
    const ownerColumns = [
      { key: 'publication', label: 'Status' },
      { key: 'languages', label: 'Sprachen' },
    ]
    return [
      ...baseColumns.slice(0, insertAt),
      ...ownerColumns,
      ...baseColumns.slice(insertAt),
    ]
  }, [tableColumnFacets, darfMitgestalten, libraryDetailViewType])

  const displayDocsByYear = React.useMemo(() => {
    // Serverseitige Sortierung (global) liefert die Daten fertig sortiert.
    if (serverSortEnabled || sortByStars) return docsByYear
    if (viewMode !== 'table' || !sortColumn) return docsByYear
    return docsByYear.map(
      ([groupKey, groupDocs]) =>
        [groupKey, sortDocsByTableColumn(groupDocs, sortColumn, sortDir)] as [number | string, DocCardMeta[]],
    )
  }, [docsByYear, viewMode, sortColumn, sortDir, sortByStars, serverSortEnabled])

  const columnHeaderLabel = React.useCallback(
    (col: { key: string; labelKey?: string; label?: string }) => {
      if (col.labelKey) return t(col.labelKey)
      if (col.label) return col.label
      return col.key
    },
    [t]
  )

  // Owner-Statusspalten sind synthetisch (Badges) und nicht sortierbar.
  const nonSortableColumns = React.useMemo(() => new Set(['publication', 'languages']), [])

  const onHeaderSort = React.useCallback((key: string) => {
    if (serverSortEnabled) {
      // Server-Sort: Zyklus asc -> desc -> aus (aus = Standardansicht mit Gruppen).
      const next =
        sortColumn !== key
          ? { column: key, dir: 'asc' as const }
          : sortDir === 'asc'
            ? { column: key, dir: 'desc' as const }
            : null
      onServerSortChange?.(next)
      return
    }
    setLocalSortColumn((prev) => {
      if (prev === key) {
        setLocalSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
        return prev
      }
      setLocalSortDir('asc')
      return key
    })
  }, [serverSortEnabled, sortColumn, sortDir, onServerSortChange])

  // Zellwert für eine Spalte aus doc lesen (inkl. title, upsertedAt, Arrays)
  const getCellValue = (doc: DocCardMeta, key: string): React.ReactNode => {
    if (key === 'title') {
      return (
        <div className="flex flex-col gap-1">
          <span className="line-clamp-2">
            {doc.shortTitle || doc.title || doc.fileName || 'Dokument'}
          </span>
          {(doc.speakers?.length ?? doc.authors?.length) ? (
            <span className="text-xs text-muted-foreground line-clamp-1">
              {formatSpeakers(doc)}
            </span>
          ) : null}
        </div>
      )
    }
    if (key === 'upsertedAt') {
      return (
        <span className="whitespace-nowrap text-sm text-muted-foreground" title={doc.upsertedAt ?? ''}>
          {formatUpsertedAt(doc.upsertedAt, { locale })}
        </span>
      )
    }
    // Doc-Translations Refactor: Publikationsstatus als Badge.
    if (key === 'publication') {
      return <PublishStatusBadge status={doc.publicationStatus} />
    }
    // Doc-Translations Refactor: Translation-Status pro Locale als kleine Chips.
    if (key === 'languages') {
      return (
        <TranslationStatusChips
          status={doc.translationStatus}
          expectedLocales={expectedTargetLocales}
        />
      )
    }
    // Prio-Indikator-Spalte: persistiertes Feld (beim Transform berechnet).
    if (key === '__priorityIndex') {
      return (
        <span className="tabular-nums">{typeof doc.prioritaets_index === 'number' ? doc.prioritaets_index.toFixed(1) : <span className="text-muted-foreground">–</span>}</span>
      )
    }
    // KI-Werte hübsch formatieren: 0..1-Scores als Prozent, Kosten mit Tausender-Punkt.
    const PERCENT_KEYS = new Set(['durchsetzbarkeit', 'score_wirkung', 'score_soziales', 'score_struktur', 'score_bewusstsein'])
    const rawNum = (doc as unknown as Record<string, unknown>)[key]
    if (PERCENT_KEYS.has(key) && typeof rawNum === 'number') {
      return <span className="tabular-nums">{Math.round(rawNum * 100)} %</span>
    }
    if (key === 'kosten_eur' && typeof rawNum === 'number') {
      return <span className="tabular-nums">{rawNum.toLocaleString('de-DE')}</span>
    }
    const raw = (doc as unknown as Record<string, unknown>)[key]
    if (raw === undefined || raw === null) return <span className="text-muted-foreground">-</span>
    if (Array.isArray(raw)) {
      const str = raw.length === 1 ? String(raw[0]) : `${raw[0]} +${raw.length - 1}`
      return <span className="line-clamp-1">{str}</span>
    }
    const str = String(raw)
    if (str.length > 40) return <span className="line-clamp-2" title={str}>{str}</span>
    return <span>{str}</span>
  }

  // Grid-Modus: Einfaches Infinite Scroll ohne vollständige Virtualisierung (wegen unterschiedlicher Card-Höhen)
  if (viewMode === 'grid') {
    const loadedCount = displayDocsByYear.reduce((sum, [, docs]) => sum + docs.length, 0)
    const placeholders = placeholderCardCount({
      totalCount,
      loadedCount,
      hasMore: hasMore === true,
    })
    return (
      <div ref={parentRef}>
        <ItemsGrid
          docsByYear={displayDocsByYear}
          onOpen={onOpen}
          libraryId={libraryId}
          libraryDetailViewType={libraryDetailViewType}
          groupByField={groupByField}
          cardDensity={cardDensity}
          onToggleFavorite={onToggleFavorite ?? handleToggleFavorite}
          autoApplyConfidenceThreshold={autoApplyConfidenceThreshold}
          onGroupClassified={onGroupClassified}
        />
        {/* Nachladen: Mit Platzhaltern ist der ganze Platzhalter-Block der
            Fühler — sobald irgendein Platzhalter im Bild ist, kommt die naechste
            Seite, und die echten Karten ruecken von oben nach. Wer weit in die
            Platzhalter springt, bekommt so Seite fuer Seite, bis das Bild voll
            ist. Ohne Platzhalter (Gesamtzahl unbekannt) wie bisher: kleiner
            Fühler mit Lade-Text hinter der letzten Karte. */}
        {hasMore && placeholders === 0 && (
          <div ref={sentinelRef} className="h-20 flex items-center justify-center py-4">
            {isLoadingMore ? (
              <span className="text-sm text-muted-foreground">Lade weitere Dokumente...</span>
            ) : null}
          </div>
        )}
        {hasMore && placeholders > 0 && (
          // Auch der Fühler selbst darf kein Scroll-Anker sein (siehe
          // ItemsGridPlaceholders): Der Browser nimmt sonst ihn, wenn er in
          // seinem Inneren keinen Anker findet, und schiebt die Ansicht mit.
          <div ref={sentinelRef} className='[overflow-anchor:none]'>
            <ItemsGridPlaceholders
              count={placeholders}
              cardDensity={cardDensity}
              libraryDetailViewType={libraryDetailViewType}
            />
          </div>
        )}
      </div>
    )
  }

  // Table-Modus: Dynamische Gruppierung (groupByField wie Galerie), Spalten aus DetailViewType, Thumbnail
  const showGroupHeaders = groupByField !== 'none'
  return (
    <div ref={parentRef}>
      {/* EIN gemeinsamer Breiten-Container fuer ALLE Gruppen: w-max = Breite der
          breitesten Tabelle. Dadurch scrollt der Panel-Container (data-gallery-section
          bzw. die mobile ScrollArea) horizontal als EINE Einheit statt pro Gruppe.
          Die einzelnen Tabellen sind w-full = diese gemeinsame Breite und laufen
          daher nicht mehr einzeln ueber. */}
      <div className="w-max min-w-[760px]">
      {displayDocsByYear.map(([groupKey, groupDocs]) => (
        <div key={String(groupKey)} className="mb-6">
          {showGroupHeaders && (
            <h3 className="text-lg font-semibold mb-2">
              {groupByField === 'year'
                ? (groupKey === 'Ohne Jahrgang' ? t('gallery.noYear') : t('gallery.year', { year: groupKey }))
                : (groupKey === 'Ohne Zuordnung' ? t('gallery.noGroup') : String(groupKey))}
            </h3>
          )}
          <div className="rounded-md border">
            {/* Breite kommt vom gemeinsamen w-max-Container oben; die Tabelle
                fuellt diese (w-full) und scrollt NICHT mehr einzeln. */}
            <Table>
              <TableHeader>
                <TableRow>
                  {isSignedIn && (
                    <TableHead className="w-10 shrink-0" aria-label="Kommentare" />
                  )}
                  {isMember && (
                    <TableHead
                      className="w-[88px] shrink-0"
                      aria-sort={
                        sortColumn === 'favoriteCount'
                          ? sortDir === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : 'none'
                      }
                    >
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 text-left font-medium text-muted-foreground hover:text-foreground hover:underline"
                        onClick={(e) => {
                          e.stopPropagation()
                          onHeaderSort('favoriteCount')
                        }}
                        title={t('gallery.favorites.sortByStars', { defaultValue: 'Nach Sternen sortieren' })}
                        aria-label={t('gallery.favorites.sortByStars', { defaultValue: 'Nach Sternen sortieren' })}
                      >
                        <Star className="h-4 w-4 shrink-0" aria-hidden />
                        {sortColumn === 'favoriteCount' ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="h-3.5 w-3.5 shrink-0" aria-hidden />
                          ) : (
                            <ArrowDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
                          )
                        ) : (
                          <ArrowUpDown className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden />
                        )}
                      </button>
                    </TableHead>
                  )}
                  <TableHead className="w-12 shrink-0" aria-label="Thumbnail" />
                  {tableColumns.map((col) => {
                    const label = columnHeaderLabel(col)
                    const isSorted = sortColumn === col.key
                    if (nonSortableColumns.has(col.key)) {
                      return (
                        <TableHead key={col.key} className="whitespace-nowrap">
                          <span className="font-medium text-muted-foreground">{label}</span>
                        </TableHead>
                      )
                    }
                    return (
                      <TableHead
                        key={col.key}
                        className={col.key === 'title' ? 'min-w-[120px]' : 'whitespace-nowrap'}
                        aria-sort={isSorted ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                      >
                        <button
                          type="button"
                          className="inline-flex items-center gap-1.5 max-w-full text-left font-medium hover:text-foreground text-muted-foreground hover:underline"
                          onClick={(e) => {
                            e.stopPropagation()
                            onHeaderSort(col.key)
                          }}
                          title={
                            isSorted
                              ? sortDir === 'asc'
                                ? t('gallery.table.sortAscending', { label })
                                : t('gallery.table.sortDescending', { label })
                              : t('gallery.table.sortByColumn', { label })
                          }
                          aria-label={
                            isSorted
                              ? sortDir === 'asc'
                                ? t('gallery.table.sortAscending', { label })
                                : t('gallery.table.sortDescending', { label })
                              : t('gallery.table.sortByColumn', { label })
                          }
                        >
                          <span className="truncate">{label}</span>
                          {isSorted ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="h-4 w-4 shrink-0 text-foreground" aria-hidden />
                            ) : (
                              <ArrowDown className="h-4 w-4 shrink-0 text-foreground" aria-hidden />
                            )
                          ) : (
                            // Gut sichtbar neben dem Label (vorher opacity-40 — in Screenshots oft „unsichtbar“)
                            <ArrowUpDown className="h-4 w-4 shrink-0 text-foreground/55" aria-hidden />
                          )}
                        </button>
                      </TableHead>
                    )
                  })}
                  {darfMitgestalten && <TableHead className="w-[140px] shrink-0" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {groupDocs.map((doc) => {
                  const sourcePathParts = darfMitgestalten && libraryId ? buildGalleryDocSourcePathParts(doc) : null
                  const sourcePathTitle =
                    darfMitgestalten && libraryId ? buildGalleryDocSourcePathLine(doc) : null
                  const hasSourcePathRow =
                    Boolean(sourcePathParts && (sourcePathParts.directory || sourcePathParts.fileName))
                  const leadingExtraCols =
                    (isSignedIn ? 1 : 0) + (isMember ? 1 : 0)
                  const pathRowColSpan =
                    leadingExtraCols + 1 + tableColumns.length + (darfMitgestalten && libraryId ? 1 : 0)
                  const docFileId = doc.fileId
                  const isExpanded = Boolean(docFileId && expandedRows.has(docFileId))
                  return (
                    <React.Fragment key={doc.id}>
                      <TableRow
                        className="cursor-pointer hover:bg-muted/50 transition-colors"
                        onClick={() => handleRowClick(doc)}
                      >
                        {isSignedIn && (
                          <TableCell className="w-10 shrink-0 p-1 align-middle" onClick={(e) => e.stopPropagation()}>
                            {docFileId && libraryId ? (
                              <SourceCommentToggleButton
                                open={isExpanded}
                                count={commentCounts[docFileId]}
                                onToggle={() => toggleExpanded(docFileId)}
                              />
                            ) : null}
                          </TableCell>
                        )}
                        {isMember && (
                          <TableCell className="w-[88px] shrink-0 p-1 align-middle" onClick={(e) => e.stopPropagation()}>
                            {docFileId && libraryId ? (
                              <SourceStarsCell
                                libraryId={libraryId}
                                fileId={docFileId}
                                isFavorite={doc.isFavorite === true}
                                count={doc.favoriteCount ?? 0}
                                voters={doc.favoriteVoters ?? []}
                                onToggleFavorite={handleToggleFavorite}
                              />
                            ) : null}
                          </TableCell>
                        )}
                        <TableCell className="w-12 shrink-0 p-2 align-middle">
                          {(doc.coverThumbnailUrl || doc.coverImageUrl) ? (
                            <img
                              src={doc.coverThumbnailUrl || doc.coverImageUrl}
                              alt=""
                              className="h-10 w-10 rounded object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <div className="h-10 w-10 rounded bg-muted shrink-0" />
                          )}
                        </TableCell>
                        {tableColumns.map((col) => (
                          <TableCell key={col.key} className={col.key === 'title' ? 'font-medium' : ''}>
                            {getCellValue(doc, col.key)}
                          </TableCell>
                        ))}
                        {darfMitgestalten && libraryId && (
                          <TableCell className="shrink-0" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center gap-1">
                              {/* Doc-Translations Refactor: Publish/Unpublish/Re-translate Aktion */}
                              <PublishDocumentButton
                                doc={doc}
                                libraryId={libraryId}
                                onChanged={onPublishChanged}
                              />
                              {/* Quelle A: ausgehende Beziehungen DIESER Maßnahme neu berechnen */}
                              {relationsEnabled && darfEinrichten && (
                                <DocRelationsButton
                                  doc={doc}
                                  libraryId={libraryId}
                                  onChanged={onPublishChanged}
                                />
                              )}
                              <OpenInArchiveButton doc={doc} libraryId={libraryId} />
                              <DeleteDocumentButton
                                doc={doc}
                                libraryId={libraryId}
                                onDeleted={onDocumentDeleted}
                              />
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                      {/* Expand-Row mit Kommentar-Panel */}
                      {isExpanded && docFileId && libraryId ? (
                        <TableRow
                          className="bg-muted/10"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <TableCell colSpan={pathRowColSpan} className="px-4 py-3 align-top">
                            <SourceCommentsPanel
                              libraryId={libraryId}
                              fileId={docFileId}
                              open
                            />
                          </TableCell>
                        </TableRow>
                      ) : null}
                      {/* Owner: volle Breite — Zeile 1 Ordner, Zeile 2 Datei(en), umbrechend statt einer Mini-Zeile */}
                      {darfMitgestalten && libraryId && hasSourcePathRow && sourcePathParts ? (
                        <TableRow
                          className="hover:bg-muted/30 bg-muted/15 border-t border-border/60"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <TableCell colSpan={pathRowColSpan} className="py-1.5 px-3 align-top">
                            <div
                              className="space-y-0.5 text-[11px] leading-snug text-muted-foreground font-mono"
                              title={sourcePathTitle ?? undefined}
                            >
                              {sourcePathParts.directory ? (
                                <div className="break-all">{sourcePathParts.directory}</div>
                              ) : null}
                              {sourcePathParts.fileName ? (
                                <div className="break-all text-foreground/80">{sourcePathParts.fileName}</div>
                              ) : null}
                            </div>
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </React.Fragment>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        </div>
      ))}
      </div>
      {/* Sentinel für Infinite Scroll */}
      {hasMore && (
        <div ref={sentinelRef} className="h-20 flex items-center justify-center py-4">
          {isLoadingMore ? (
            <span className="text-sm text-muted-foreground">Lade weitere Dokumente...</span>
          ) : null}
        </div>
      )}
      {/* Summen-Fusszeile: Server-Aggregat ueber den GESAMTEN gefilterten
          Bestand (nicht nur die geladenen Zeilen), Labels aus den Facetten.
          Sticky am unteren Scrollport-Rand: die Summe ist ladeunabhaengig und
          bleibt beim Nachladen/Scrollen (auch horizontal, left-0) sichtbar,
          statt vom nachgeladenen Content nach unten geschoben zu werden. */}
      {tableSums && (
        <div className="sticky bottom-0 left-0 z-10 pb-2">
          <TableSumsFooter
            sumsState={tableSums}
            fieldLabels={Object.fromEntries(
              (tableColumnFacets ?? [])
                .filter((f) => Boolean(f.label))
                .map((f) => [f.metaKey, f.label as string]),
            )}
            pendingFields={getSumPlaceholderFields(libraryDetailViewType)}
            libraryId={libraryId}
            showReport={isMember}
            canManageReport={darfEinrichten}
          />
        </div>
      )}
    </div>
  )
}

