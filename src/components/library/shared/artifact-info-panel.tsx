"use client"

import * as React from "react"
import { Trash2, X, RefreshCw, Download, DownloadCloud, Wrench } from "lucide-react"
import { toast } from "sonner"

import { useSetAtom } from "jotai"

import type { StorageItem } from "@/lib/storage/types"
import { IngestionStatusCompact } from "@/components/library/shared/ingestion-status-compact"
import { BinaryFragmentsSection } from "@/components/library/shared/artifact-info-panel/binary-fragments-section"
import { shadowTwinAnalysisTriggerAtom } from "@/atoms/shadow-twin-atom"
import {
  Button,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@ks/ui'
import { fetchShadowTwinMarkdown } from "@/lib/shadow-twin/shadow-twin-mongo-client"

// Typ aus der API – entspricht FlatArtifactEntry aus shadow-twin-repo
// MongoArtifact-Type + 4 Pure-Helpers wurden in
// src/components/library/shared/artifact-info-panel/helpers.ts
// ausgegliedert (Welle 3-II-d, Schritt 2/7).
import {
  type MongoArtifact,
  formatShort,
  sourceBaseName,
  buildFileName,
  artifactKey,
} from './artifact-info-panel/helpers'
import { useSourceReconcile, reconcileHasChanges } from './artifact-info-panel/use-source-reconcile'
import { useSourceArtifacts, useInvalidateSourceArtifacts } from '@/hooks/use-source-artifacts'

export interface ArtifactInfoPanelProps {
  libraryId: string
  sourceFile: StorageItem
  shadowTwinFolderId?: string | null
  transcriptFiles?: StorageItem[]
  transformed?: StorageItem
  targetLanguage: string
  onArtifactsDeleted?: () => void
}

export function ArtifactInfoPanel(props: ArtifactInfoPanelProps) {
  const base = React.useMemo(() => sourceBaseName(props.sourceFile.metadata.name), [props.sourceFile.metadata.name])
  const [isDeleting, setIsDeleting] = React.useState(false)
  const [isImporting, setIsImporting] = React.useState(false)
  const [deletingKey, setDeletingKey] = React.useState<string | null>(null)
  // Erhoeht sich nach Import/Loeschen, um die Binaries-Sektion neu laden zu lassen.
  const [reloadSignal, setReloadSignal] = React.useState(0)
  const triggerShadowTwinAnalysis = useSetAtom(shadowTwinAnalysisTriggerAtom)

  // Alle Artefakte aus MongoDB laden (alle Sprachen/Templates) — geteilter
  // React-Query-Cache (dedupliziert mit der Datei-Vorschau, siehe Re-Trace R2).
  const artifactsQuery = useSourceArtifacts(props.libraryId, props.sourceFile?.id)
  const invalidateSourceArtifacts = useInvalidateSourceArtifacts()
  // useMemo: stabile Referenz, sonst rechnen die abgeleiteten Memos bei jedem Render neu.
  const allArtifacts = React.useMemo(
    () => (artifactsQuery.data ?? []) as MongoArtifact[],
    [artifactsQuery.data]
  )
  // isFetching (statt isLoading): Spinner dreht auch beim erneuten Laden nach Invalidierung.
  const isLoading = artifactsQuery.isFetching
  const [downloadingKey, setDownloadingKey] = React.useState<string | null>(null)

  // Erzwingt frisches Laden bei allen Consumern (nach Loeschen/Import/Re-Analyse).
  const refreshArtifacts = React.useCallback(async () => {
    if (props.libraryId && props.sourceFile?.id) {
      await invalidateSourceArtifacts(props.libraryId, props.sourceFile.id)
    }
  }, [invalidateSourceArtifacts, props.libraryId, props.sourceFile?.id])

  const transcripts = React.useMemo(
    () => allArtifacts.filter((a) => a.kind === "transcript"),
    [allArtifacts]
  )
  const transformations = React.useMemo(
    () => allArtifacts.filter((a) => a.kind === "transformation"),
    [allArtifacts]
  )
  const hasArtifacts = allArtifacts.length > 0

  // Neueste Transformation fuer Ingestion-Status
  const newestTransformation = transformations[0] || null
  const activeTemplateName = newestTransformation?.templateName || null

  // Einzelnes Artefakt herunterladen (Frontmatter + Body als .md-Datei)
  // Quelle ist immer MongoDB: ArtifactInfoPanel listet auch nur Mongo-Artefakte
  // (siehe artifactsQuery oben). Damit umgehen wir den Provider-Pfad und
  // muessen uns keine Sorgen ueber Storage-Backends machen.
  const handleDownloadSingle = React.useCallback(async (artifact: MongoArtifact) => {
    if (!props.libraryId || !props.sourceFile?.id) return
    const key = artifactKey(artifact)
    setDownloadingKey(key)
    try {
      const markdown = await fetchShadowTwinMarkdown(props.libraryId, {
        libraryId: props.libraryId,
        sourceId: props.sourceFile.id,
        kind: artifact.kind,
        targetLanguage: artifact.targetLanguage,
        templateName: artifact.templateName,
      })
      if (!markdown || markdown.trim().length === 0) {
        toast.error("Kein Markdown-Inhalt zum Download verfuegbar")
        return
      }
      const fileName = buildFileName(base, artifact)
      const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = fileName
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch (error) {
      toast.error("Fehler beim Download", {
        description: error instanceof Error ? error.message : "Unbekannter Fehler",
      })
    } finally {
      setDownloadingKey(null)
    }
  }, [props.libraryId, props.sourceFile?.id, base])

  // Einzelnes Artefakt loeschen
  const handleDeleteSingle = React.useCallback(async (artifact: MongoArtifact) => {
    if (!props.libraryId || !props.sourceFile?.id) return
    const sourceId = props.sourceFile.id
    const key = artifactKey(artifact)

    setDeletingKey(key)
    try {
      const params = new URLSearchParams({ kind: artifact.kind, lang: artifact.targetLanguage })
      if (artifact.templateName) params.set("template", artifact.templateName)

      const res = await fetch(
        `/api/library/${encodeURIComponent(props.libraryId)}/shadow-twins/${encodeURIComponent(sourceId)}?${params.toString()}`,
        { method: "DELETE" }
      )
      if (!res.ok) {
        const json = await res.json().catch(() => ({})) as { error?: string }
        throw new Error(json.error || `HTTP ${res.status}`)
      }

      const label = artifact.kind === "transcript"
        ? `Transcript (Original)`
        : `Transformation (${artifact.targetLanguage}/${artifact.templateName})`
      toast.success("Artefakt geloescht", { description: label })

      // Liste und Shadow-Twin-Analyse aktualisieren
      await refreshArtifacts()
      triggerShadowTwinAnalysis((v) => v + 1)
      props.onArtifactsDeleted?.()
    } catch (error) {
      toast.error("Fehler beim Loeschen", {
        description: error instanceof Error ? error.message : "Unbekannter Fehler"
      })
    } finally {
      setDeletingKey(null)
    }
  }, [props.libraryId, props.sourceFile?.id, props.onArtifactsDeleted, triggerShadowTwinAnalysis, refreshArtifacts])

  // Alle Artefakte loeschen
  const handleDeleteAll = React.useCallback(async () => {
    if (!props.libraryId || !props.sourceFile?.id) return
    setIsDeleting(true)
    try {
      const sourceId = props.sourceFile.id

      // 1. Alle Shadow-Twin-Artefakte aus MongoDB loeschen
      const res = await fetch(
        `/api/library/${encodeURIComponent(props.libraryId)}/shadow-twins/${encodeURIComponent(sourceId)}`,
        { method: "DELETE" }
      )
      if (!res.ok) {
        const json = await res.json().catch(() => ({})) as { error?: string }
        throw new Error(json.error || `HTTP ${res.status}`)
      }

      // 2. Ingestion-Daten loeschen
      try {
        await fetch(
          `/api/chat/${encodeURIComponent(props.libraryId)}/docs/delete?fileId=${encodeURIComponent(sourceId)}`,
          { method: "DELETE" }
        )
      } catch {
        // optional
      }

      toast.success("Alle Artefakte geloescht")
      await refreshArtifacts()
      setReloadSignal((v) => v + 1)
      triggerShadowTwinAnalysis((v) => v + 1)
      props.onArtifactsDeleted?.()
    } catch (error) {
      toast.error("Fehler beim Loeschen", {
        description: error instanceof Error ? error.message : "Unbekannter Fehler"
      })
    } finally {
      setIsDeleting(false)
    }
  }, [props.libraryId, props.sourceFile?.id, props.onArtifactsDeleted, triggerShadowTwinAnalysis, refreshArtifacts])

  // Alle Artefakte aus dem Storage in den Cache uebernehmen (Rekonstruktion).
  // Der reconstruct-Endpunkt faehrt seit Welle 5b einen Engine-Repair im
  // sourceIds-Scope: Markdown + Bilder (page_*/preview_*) nach Mongo/Azure.
  const handleImportFromStorage = React.useCallback(async () => {
    if (!props.libraryId || !props.sourceFile?.id || !props.sourceFile?.parentId) return
    setIsImporting(true)
    try {
      const res = await fetch(
        `/api/library/${encodeURIComponent(props.libraryId)}/shadow-twins/reconstruct`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sourceId: props.sourceFile.id, parentId: props.sourceFile.parentId }),
        }
      )
      const data = await res.json().catch(() => ({})) as { reconstructed?: number; failed?: number; artifacts?: unknown[]; error?: string; message?: string }

      if (!res.ok) {
        toast.error("Übernahme fehlgeschlagen", { description: data.error || `HTTP ${res.status}` })
        return
      }

      if (typeof data.reconstructed === "number" && data.reconstructed > 0) {
        toast.success("Aus Speicher übernommen", {
          description: `${data.reconstructed} Artefakt${data.reconstructed > 1 ? "e" : ""} in den Cache übernommen.`,
        })
      } else if (Array.isArray(data.artifacts) && data.artifacts.length === 0) {
        toast.info("Nichts gefunden", { description: data.message || "Keine Artefakte im Speicher gefunden." })
      } else {
        toast.info("Übernahme abgeschlossen")
      }

      await refreshArtifacts()
      setReloadSignal((v) => v + 1)
      triggerShadowTwinAnalysis((v) => v + 1)
      props.onArtifactsDeleted?.()
    } catch (error) {
      toast.error("Fehler bei der Übernahme", {
        description: error instanceof Error ? error.message : "Unbekannter Fehler",
      })
    } finally {
      setIsImporting(false)
    }
  }, [props.libraryId, props.sourceFile?.id, props.sourceFile?.parentId, props.onArtifactsDeleted, triggerShadowTwinAnalysis, refreshArtifacts])

  // Reconcile (Transkript reparieren): vollstaendigste Version -> kanonische {base}.md + Mongo,
  // unterlegene Varianten loeschen. Vorschau (Dry-Run) -> Bestaetigung -> Apply.
  const handleReconcileApplied = React.useCallback(() => {
    void refreshArtifacts()
    setReloadSignal((v) => v + 1)
    triggerShadowTwinAnalysis((v) => v + 1)
    props.onArtifactsDeleted?.()
  }, [refreshArtifacts, triggerShadowTwinAnalysis, props.onArtifactsDeleted])
  const reconcile = useSourceReconcile(props.libraryId, props.sourceFile?.id, handleReconcileApplied)

  // Einzelne Artefakt-Zeile rendern
  const renderArtifactRow = React.useCallback((artifact: MongoArtifact) => {
    const key = artifactKey(artifact)
    const fileName = buildFileName(base, artifact)
    const isCurrentlyDeleting = deletingKey === key
    const isCurrentlyDownloading = downloadingKey === key

    return (
      <div key={key} className="group flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase">
            {artifact.kind === "transcript" ? "Original" : artifact.targetLanguage}
          </span>
          <span className="min-w-0 truncate text-xs text-muted-foreground">{fileName}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span className="text-xs text-muted-foreground">{formatShort(artifact.updatedAt)}</span>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                className="p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground disabled:opacity-30"
                disabled={isCurrentlyDownloading || isCurrentlyDeleting}
                onClick={() => void handleDownloadSingle(artifact)}
              >
                <Download className={`h-3.5 w-3.5 ${isCurrentlyDownloading ? "animate-pulse" : ""}`} />
              </button>
            </TooltipTrigger>
            <TooltipContent side="left">Dieses Artefakt herunterladen</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive disabled:opacity-30"
                disabled={isCurrentlyDeleting}
                onClick={() => void handleDeleteSingle(artifact)}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="left">Dieses Artefakt loeschen</TooltipContent>
          </Tooltip>
        </div>
      </div>
    )
  }, [base, deletingKey, downloadingKey, handleDeleteSingle, handleDownloadSingle])

  return (
    <div className="space-y-6 p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="text-xs text-muted-foreground">
          Sprache: {props.targetLanguage} · Template: {activeTemplateName || "—"} · Dot-Folder: {props.shadowTwinFolderId ? "ja" : "nein"}
        </div>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className="p-1 rounded hover:bg-muted text-muted-foreground"
              onClick={() => void refreshArtifacts()}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            </button>
          </TooltipTrigger>
          <TooltipContent>Artefakte neu laden</TooltipContent>
        </Tooltip>
      </div>

      {/* Phase 1: Transcripts */}
      <div className="space-y-2">
        <div className="text-sm font-semibold">Phase 1 · Original transkribieren</div>
        {isLoading ? (
          <div className="text-sm text-muted-foreground">Lade...</div>
        ) : transcripts.length === 0 ? (
          <div className="text-sm text-muted-foreground">Kein Transcript gefunden.</div>
        ) : (
          <div className="space-y-1">{transcripts.map(renderArtifactRow)}</div>
        )}
      </div>

      {/* Phase 2: Transformations */}
      <div className="space-y-2">
        <div className="text-sm font-semibold">Phase 2 · Metadaten & Storyinhalte transformieren</div>
        {isLoading ? (
          <div className="text-sm text-muted-foreground">Lade...</div>
        ) : transformations.length === 0 ? (
          <div className="text-sm text-muted-foreground">Keine Transformation gefunden.</div>
        ) : (
          <div className="space-y-1">{transformations.map(renderArtifactRow)}</div>
        )}
      </div>

      {/* Phase 3: Ingestion */}
      <div className="space-y-2">
        <div className="text-sm font-semibold">Phase 3 · Story veroeffentlichen</div>
        {!newestTransformation ? (
          <div className="text-sm text-muted-foreground">Keine Transformation → kein Ingestion-Status.</div>
        ) : (
          <div className="rounded-md border p-3">
            <IngestionStatusCompact
              libraryId={props.libraryId}
              fileId={props.sourceFile.id}
              docModifiedAt={newestTransformation.updatedAt}
            />
          </div>
        )}
      </div>

      {/* Bilder & Binärdateien (Seiten-Renderings, Previews, OCR-Bilder) */}
      <div className="space-y-2">
        <div className="text-sm font-semibold">Bilder & Binärdateien</div>
        <BinaryFragmentsSection
          libraryId={props.libraryId}
          sourceId={props.sourceFile.id}
          reloadSignal={reloadSignal}
        />
      </div>

      {/* Aktionen: aus Storage uebernehmen + alle loeschen */}
      <div className="border-t pt-4 flex flex-wrap items-center gap-2">
        {/* Aus Speicher uebernehmen: Markdown + Bilder aus dem Storage in den Cache rekonstruieren */}
        {props.sourceFile.parentId && (
          <Button
            variant="outline"
            size="sm"
            disabled={isImporting || isDeleting}
            onClick={() => void handleImportFromStorage()}
          >
            <DownloadCloud className={`h-4 w-4 mr-2 ${isImporting ? "animate-pulse" : ""}`} />
            {isImporting ? "Wird übernommen..." : "Alle Artefakte aus Storage übernehmen"}
          </Button>
        )}

        {/* Datei reparieren: Sync-Engine-Plan pruefen -> bestaetigt ausfuehren */}
        <Button
          variant="outline"
          size="sm"
          disabled={reconcile.isBusy || isImporting || isDeleting}
          onClick={() => void reconcile.runPreview()}
        >
          <Wrench className={`h-4 w-4 mr-2 ${reconcile.isBusy ? "animate-pulse" : ""}`} />
          {reconcile.isBusy ? "Prüfe…" : "Datei reparieren"}
        </Button>

        {hasArtifacts && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="text-destructive hover:text-destructive"
                disabled={isDeleting || isImporting}
              >
                <Trash2 className="h-4 w-4 mr-2" />
                {isDeleting ? "Wird geloescht..." : `Alle Artefakte loeschen (${allArtifacts.length})`}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Alle {allArtifacts.length} Artefakte loeschen?</AlertDialogTitle>
                <AlertDialogDescription>
                  Dies loescht alle generierten Artefakte (Transkript, Transformation) in allen Sprachen fuer diese Datei.
                  Die Originaldatei bleibt erhalten. Diese Aktion kann nicht rueckgaengig gemacht werden.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Abbrechen</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => void handleDeleteAll()}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  Alle loeschen
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>

      {/* Reconcile-Vorschau / Bestätigung (Sync-Engine: Transkript + weitere Abgleiche) */}
      <AlertDialog open={reconcile.open} onOpenChange={reconcile.setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Datei reparieren?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                {!reconcile.preview ? (
                  <span>Keine Daten — für diese Datei gibt es noch keinen Eintrag.</span>
                ) : (
                  <>
                    {reconcile.preview.status === "conflict" && (
                      <div>Transkript uneindeutig: mehrere gleich vollständige, aber unterschiedliche Versionen. Bitte manuell prüfen — am Transkript wird nichts geändert.</div>
                    )}
                    {reconcile.preview.status === "needs-reextract" && (
                      <div>Alle gefundenen Versionen haben nur 1 Seite (mehr erwartet). Neu-Extraktion nötig — es wird nichts gelöscht.</div>
                    )}
                    {(reconcile.preview.wroteCanonical || reconcile.preview.updatedMongo) && (
                      <>
                        <div>Vollständigste Version: <b>{reconcile.preview.winnerName}</b> ({reconcile.preview.winnerPages} Seiten, {reconcile.preview.winnerOrigin}).</div>
                        <div>Wird als kanonische Version gesetzt (Storage + Datenbank).</div>
                      </>
                    )}
                    {reconcile.preview.deleted.length > 0 && (
                      <div>Wird gelöscht: {reconcile.preview.deleted.join(", ")}</div>
                    )}
                    {reconcile.preview.otherOps > 0 && (
                      <div>Weitere Abgleiche (Transformationen, Spiegel, Bilder): {reconcile.preview.otherOps}</div>
                    )}
                    {!reconcileHasChanges(reconcile.preview) ? (
                      <div>Bereits korrekt — nichts zu tun.</div>
                    ) : (
                      <div className="text-muted-foreground">Diese Aktion kann nicht rückgängig gemacht werden.</div>
                    )}
                  </>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Schließen</AlertDialogCancel>
            {reconcileHasChanges(reconcile.preview) && (
              <AlertDialogAction onClick={() => void reconcile.runApply()}>Reparieren</AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="border-t pt-2">
        <div className="text-[11px] text-muted-foreground truncate">fileId: {props.sourceFile.id}</div>
      </div>
    </div>
  )
}
