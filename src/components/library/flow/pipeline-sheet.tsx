"use client"

import * as React from "react"
import { toast } from "sonner"
import { FileText, Sparkles, Upload, Check, ChevronDown, Settings, RefreshCw } from "lucide-react"
import Link from "next/link"

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Button,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Switch,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@ks/ui'
import { cn } from "@/lib/utils"
import { DictationTextarea } from "@/components/shared/dictation-textarea"
// Helpers, Konstanten + Types wurden in
// src/components/library/flow/pipeline-sheet/helpers.ts ausgegliedert
// (Welle 3-II-d, Schritt 5/7). Re-Export fuer Rueckwaerts-
// kompatibilitaet aller Konsumenten (file-preview/views/* + andere).
export {
  type PipelinePolicies,
  type CoverImageOptions,
  type ExistingArtifacts,
  type LlmModelOption,
  type PipelineStartArgs,
  TRANSCRIPTION_SOURCE_LANGUAGES,
  TRANSFORMATION_TARGET_LANGUAGES,
  isNonEmptyString,
} from './pipeline-sheet/helpers'

import {
  type ExistingArtifacts,
  type LlmModelOption,
  type PipelinePhase,
  type PipelineStartArgs,
  PHASE_RANK,
  buildPipelinePlan,
  TRANSCRIPTION_SOURCE_LANGUAGES,
  TRANSFORMATION_TARGET_LANGUAGES,
  isNonEmptyString,
} from './pipeline-sheet/helpers'
import { useTemplateHasField } from './pipeline-sheet/use-template-has-field'
import { IdeeFOptionen } from './pipeline-sheet/idee-f-optionen'
import { useAudioContextOptions } from './pipeline-sheet/use-audio-context-options'
import { AudioTransformContext } from '@/components/library/audio-transform-context'
import { useActiveLibrary } from '@ks/shell/react'
import { useFreigabeDerDatei } from './pipeline-sheet/use-freigabe-der-datei'
import { FreigabeAbschnitt } from './pipeline-sheet/freigabe-abschnitt'

interface PipelineSheetProps {
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  libraryId: string
  sourceFileName: string
  /** Storage-Id der Quelle (E16/F1: Freigabe eines bestehenden Twins anzeigen) */
  sourceId: string
  kind: "pdf" | "audio" | "video" | "image" | "markdown" | "office" | "other"
  targetLanguage: string
  onTargetLanguageChange: (value: string) => void
  /** Quellsprache für Transkription ('auto' = automatische Erkennung) */
  sourceLanguage?: string
  /** Callback für Quellsprache-Änderung */
  onSourceLanguageChange?: (value: string) => void
  templateName: string
  onTemplateNameChange: (value: string) => void
  templates: string[]
  isLoadingTemplates: boolean
  /** Ausgewähltes LLM-Modell für Template-Transformation */
  llmModel?: string
  /** Callback für LLM-Modell-Änderung */
  onLlmModelChange?: (value: string) => void
  /** Verfügbare LLM-Modelle */
  llmModels?: LlmModelOption[]
  /** Ladezustand für LLM-Modelle */
  isLoadingLlmModels?: boolean
  onStart: (args: PipelineStartArgs) => Promise<void>
  /**
   * Optionale Default-Werte fuer die Pipeline-Schritte.
   * Wenn gesetzt, werden die Switches beim Oeffnen des Sheets entsprechend initialisiert.
   */
  defaultSteps?: {
    extract: boolean
    metadata: boolean
    ingest: boolean
  }
  /**
   * Optionale Default-Wert fuer "Erzwingen"-Switch.
   */
  defaultForce?: boolean
  /**
   * Einstiegspunkt der Pipeline (woher der Job gestartet wurde).
   * Steuert, ab welcher Phase "Ueberschreiben" wirkt: nur diese Phase und
   * NACHGELAGERTE Phasen werden erzwungen, vorgelagerte bleiben erhalten.
   * Default: 'transcript' (voller Lauf, z.B. allgemeiner Opener).
   */
  entryPhase?: PipelinePhase
  /**
   * Default-Wert fuer Cover-Bild-Generierung (aus Library-Config).
   */
  defaultGenerateCoverImage?: boolean
  /**
   * Informationen ueber bereits vorhandene Artefakte.
   * Ermoeglicht intelligente Vorauswahl und visuelle Hinweise.
   */
  existingArtifacts?: ExistingArtifacts
  /**
   * Default-Wert fuer den Korrekturhinweis (aus vorherigem Artefakt-Frontmatter).
   * Wird beim Oeffnen des Sheets als Initialwert gesetzt.
   */
  defaultCustomHint?: string
}

// isNonEmptyString wurde in pipeline-sheet/helpers.ts ausgegliedert
// (Welle 3-II-d, Schritt 5/7).

export function PipelineSheet(props: PipelineSheetProps) {
  // Bei Markdown und Bildern: Extract immer deaktiviert
  // (Markdown hat bereits Text, Bilder werden direkt vom Image-Analyzer transformiert)
  const isMarkdown = props.kind === "markdown"
  const skipExtract = isMarkdown || props.kind === "image"
  
  // Artefakt-Status fuer intelligente UI-Logik
  const hasTranscript = props.existingArtifacts?.hasTranscript ?? false
  const hasTransformed = props.existingArtifacts?.hasTransformed ?? false
  const hasIngested = props.existingArtifacts?.hasIngested ?? false

  // Einstiegspunkt-Rang: bestimmt, ab welcher Phase "Ueberschreiben" wirkt.
  // Quelle: explizites entryPhase-Prop, sonst die niedrigste aktive defaultStep-Phase.
  // Default: transcript(0) -> voller Lauf (z.B. allgemeiner Opener).
  const entryRank = React.useMemo(() => {
    if (props.entryPhase) return PHASE_RANK[props.entryPhase]
    const ds = props.defaultSteps
    if (!ds) return PHASE_RANK.transcript
    if (!skipExtract && ds.extract) return PHASE_RANK.transcript
    if (ds.metadata) return PHASE_RANK.transform
    if (ds.ingest) return PHASE_RANK.story
    return PHASE_RANK.transcript
  }, [props.entryPhase, props.defaultSteps, skipExtract])
  
  const [shouldExtract, setShouldExtract] = React.useState(false)
  const [shouldTransform, setShouldTransform] = React.useState(false)
  const [shouldIngest, setShouldIngest] = React.useState(false)
  const [shouldForce, setShouldForce] = React.useState(props.defaultForce ?? false)
  const [shouldGenerateCoverImage, setShouldGenerateCoverImage] = React.useState(props.defaultGenerateCoverImage ?? false)
  const [customHint, setCustomHint] = React.useState(props.defaultCustomHint ?? '')
  const [isSubmitting, setIsSubmitting] = React.useState(false)

  // Idee-F-Optionen (P6): „Slides als Tabelle fuehren" nur, wenn die Vorlage
  // das Feld hat; „Anhaenge als Text in die Suche" mit Library-Voreinstellung.
  const activeLibrary = useActiveLibrary()
  const libraryAppendixDefault = activeLibrary?.config?.ingestSourceAppendix !== false
  const [slidesAsTable, setSlidesAsTable] = React.useState(true)
  const [appendixInSearch, setAppendixInSearch] = React.useState(libraryAppendixDefault)
  const templateHasSlides = useTemplateHasField({
    libraryId: props.libraryId,
    templateName: props.templateName,
    field: 'slides',
    enabled: props.isOpen && shouldTransform,
  })

  // Audio-Kontext (P3a): Sprachen, Thema/Anlass, Begriffe — nur fuer
  // Audio-Quellen; Video geht ueber einen Secretary-Endpunkt ohne Kontext.
  const isAudioSource = props.kind === 'audio'
  const audioContext = useAudioContextOptions({ library: activeLibrary, isOpen: props.isOpen })
  // E16/F1: Freigabe der Datei (Auswahl ohne Twin, Anzeige mit Twin)
  const freigabe = useFreigabeDerDatei({ isOpen: props.isOpen, libraryId: props.libraryId, sourceId: props.sourceId })

  // Beim Oeffnen des Sheets: Initialisiere basierend auf defaultSteps und existingArtifacts
  React.useEffect(() => {
    if (!props.isOpen) return
    
    // Reset beim Oeffnen
    const forceMode = props.defaultForce ?? false
    setShouldForce(forceMode)
    setShouldGenerateCoverImage(props.defaultGenerateCoverImage ?? false)
    const hintValue = props.defaultCustomHint ?? ''
    setCustomHint(hintValue)
    setSlidesAsTable(true)
    setAppendixInSearch(libraryAppendixDefault)
    // DEBUG: Protokollieren ob defaultCustomHint korrekt in PipelineSheet ankommt
    console.log('[PipelineSheet] useEffect (Beim Öffnen) – defaultCustomHint:', {
      received: props.defaultCustomHint,
      resolved: hintValue,
      length: hintValue.length,
    })
    
    if (forceMode) {
      // Ueberschreiben-Modus: Einstiegspunkt-Phase UND nachgelagerte Phasen
      // aktivieren, sofern deren Artefakt existiert (es wird ungueltig und neu
      // erstellt). VORGELAGERTE Phasen bleiben deaktiviert -> werden NICHT neu
      // berechnet (z.B. kein erneutes OCR-Transkript beim Transformieren).
      setShouldExtract(!skipExtract && entryRank === PHASE_RANK.transcript)
      setShouldTransform(entryRank <= PHASE_RANK.transform && (entryRank === PHASE_RANK.transform || hasTransformed))
      setShouldIngest(entryRank === PHASE_RANK.story || hasIngested)
    } else if (props.defaultSteps) {
      // Normalfall (kein Force): Schritt nur aktivieren, wenn das Artefakt fehlt.
      // Bei Markdown: Extract immer false.
      setShouldExtract(!skipExtract && props.defaultSteps.extract && !hasTranscript)
      setShouldTransform(props.defaultSteps.metadata && !hasTransformed)
      setShouldIngest(props.defaultSteps.ingest && !hasIngested)
    } else {
      // Keine defaultSteps: Alles aus
      setShouldExtract(false)
      setShouldTransform(false)
      setShouldIngest(false)
    }
  }, [props.isOpen, props.defaultSteps, props.defaultForce, props.defaultGenerateCoverImage, props.defaultCustomHint, skipExtract, entryRank, hasTranscript, hasTransformed, hasIngested, libraryAppendixDefault])

  // Separater Effect: Cover-Bild-Generierung aktualisieren, wenn der Wert spaeter verfuegbar wird
  // (activeLibrary wird asynchron geladen, deshalb kann der Wert beim ersten Oeffnen noch undefined sein)
  React.useEffect(() => {
    if (!props.isOpen) return
    // Nur setzen wenn der Wert explizit true ist (nicht bei undefined -> false)
    if (props.defaultGenerateCoverImage === true) {
      setShouldGenerateCoverImage(true)
    }
  }, [props.isOpen, props.defaultGenerateCoverImage])

  // Abhaengigkeits-Logik: Wenn Transformation gewaehlt und kein Transcript vorhanden -> Extract automatisch mit
  React.useEffect(() => {
    if (shouldTransform && !hasTranscript && !skipExtract && !shouldExtract) {
      setShouldExtract(true)
    }
  }, [shouldTransform, hasTranscript, skipExtract, shouldExtract])

  // Abhaengigkeits-Logik: Wenn Ingestion gewaehlt und kein Transform vorhanden -> Transform automatisch mit
  React.useEffect(() => {
    if (shouldIngest && !hasTransformed && !shouldTransform) {
      setShouldTransform(true)
    }
  }, [shouldIngest, hasTransformed, shouldTransform])

  // Automatisch erstes Template auswaehlen, wenn keines ausgewaehlt und Templates verfuegbar
  React.useEffect(() => {
    if (!props.templateName && props.templates.length > 0 && !props.isLoadingTemplates) {
      props.onTemplateNameChange(props.templates[0])
    }
  }, [props.templates, props.templateName, props.isLoadingTemplates, props.onTemplateNameChange])

  const templateSelectValue = props.templateName || (props.templates.length > 0 ? props.templates[0] : "__none__")

  // Berechne ob ein Schritt deaktiviert sein sollte.
  // Ein vorhandenes Artefakt ist nur dann (per Ueberschreiben) aktivierbar,
  // wenn die Phase NICHT vorgelagert zum Einstiegspunkt ist. So bleibt z.B. das
  // Transkript gesperrt, wenn man ab der Transformation startet.
  const extractInScope = entryRank === PHASE_RANK.transcript
  const transformInScope = entryRank <= PHASE_RANK.transform
  const extractDisabled = skipExtract || (hasTranscript && !(shouldForce && extractInScope))
  const transformDisabled = hasTransformed && !(shouldForce && transformInScope)
  const ingestDisabled = hasIngested && !shouldForce
  
  // Button nur aktivieren wenn mindestens ein Schritt gewaehlt UND keine Ladeoperation laeuft
  const isTemplateLoading = shouldTransform && props.isLoadingTemplates
  const canStart = (shouldExtract || shouldTransform || shouldIngest) && !isTemplateLoading

  // Zaehle aktive Schritte
  const enabledCount = [shouldExtract, shouldTransform, shouldIngest].filter(Boolean).length
  const totalSteps = skipExtract ? 2 : 3

  // Plan (Policies + Klartext-Zeilen) aus aktuellem Zustand ableiten.
  const plan = React.useMemo(() => buildPipelinePlan({
    skipExtract,
    entryRank,
    enabled: { extract: shouldExtract, transform: shouldTransform, ingest: shouldIngest },
    existing: { hasTranscript, hasTransformed, hasIngested },
    force: shouldForce,
  }), [skipExtract, entryRank, shouldExtract, shouldTransform, shouldIngest, hasTranscript, hasTransformed, hasIngested, shouldForce])

  // Tatsaechlicher Pipeline-Start.
  const runStart = React.useCallback(async () => {
    setIsSubmitting(true)
    try {
      // customHint: Immer übergeben wenn Transform aktiv – auch leeren String bei explizitem Löschen.
      // Sonst würde der Server den Fallback aus Metadaten nutzen, obwohl der User den Hinweis entfernt hat.
      const resolvedCustomHint = shouldTransform ? (customHint ?? '') : undefined
      await props.onStart({
        templateName: isNonEmptyString(props.templateName) ? props.templateName : undefined,
        targetLanguage: props.targetLanguage,
        // Quellsprache nur übergeben wenn Extract aktiv und nicht 'auto'
        sourceLanguage: shouldExtract && props.sourceLanguage && props.sourceLanguage !== 'auto'
          ? props.sourceLanguage
          : undefined,
        policies: plan.policies,
        // Cover-Bild-Generierung nur wenn Transform aktiv
        coverImage: shouldTransform ? {
          generateCoverImage: shouldGenerateCoverImage,
        } : undefined,
        // LLM-Modell nur übergeben wenn Transform aktiv und Modell gesetzt
        llmModel: shouldTransform && isNonEmptyString(props.llmModel) ? props.llmModel : undefined,
        // Korrekturhinweis: leeren String bei explizitem Löschen übergeben, damit Server keinen Fallback nutzt
        customHint: resolvedCustomHint,
        // Idee-F (P6): Slides-Option nur, wenn Transform aktiv UND die Vorlage das Feld hat;
        // Anhang-Option nur, wenn Ingest aktiv. Sonst undefined = Server nimmt Vorlage/Library-Voreinstellung.
        slidesAsTable: shouldTransform && templateHasSlides === true ? slidesAsTable : undefined,
        appendixInSearch: shouldIngest ? appendixInSearch : undefined,
        // Audio-Kontext (P3a): nur bei Audio-Quelle UND aktivem Transkript-Schritt;
        // sonst bleiben die Felder weg und der Server nimmt die Library-Voreinstellung.
        ...audioContext.toStartArgs(isAudioSource && shouldExtract),
        // Freigabe (E16/F1): nur bei einer Datei ohne Twin; sonst behaelt der Server den Wert des Twins.
        ...freigabe.toStartArgs(),
      })
    } finally {
      setIsSubmitting(false)
    }
  }, [props, plan.policies, shouldExtract, shouldIngest, shouldTransform, shouldGenerateCoverImage, customHint, templateHasSlides, slidesAsTable, appendixInSearch, audioContext, isAudioSource, freigabe])

  // Start-Geste: validieren, dann starten. Der Ueberschreiben-Status ist bereits
  // direkt an den Schritten sichtbar (Badge "wird ueberschrieben") — kein
  // zusaetzlicher Bestaetigungsdialog noetig.
  const start = React.useCallback(async () => {
    if (!canStart) {
      toast.error("Keine Schritte ausgewaehlt", { description: "Bitte mindestens einen Schritt auswaehlen." })
      return
    }
    if (shouldTransform && !isNonEmptyString(props.templateName)) {
      toast.error("Template fehlt", { description: "Bitte ein Template auswaehlen, oder Transformation deaktivieren." })
      return
    }
    await runStart()
  }, [canStart, shouldTransform, props.templateName, runStart])

  // Step-Definitionen fuer das Rendering
  const steps = [
    {
      id: 1,
      key: "extract",
      title: "Transkript erstellen",
      description: skipExtract 
        ? "Textquelle vorhanden, Transkript wird uebersprungen." 
        : hasTranscript && !shouldForce
          ? "Bereits vorhanden (wird uebersprungen)."
          : "Erzeugt ein moeglichst originalgetreues Transkript aus der Quelle.",
      icon: <FileText className="size-5" />,
      enabled: shouldExtract,
      setEnabled: setShouldExtract,
      disabled: extractDisabled,
      // Quellsprache-Auswahl nur bei Audio/Video anzeigen (PDFs und Office werden immer 'auto' erkannt)
      hasOptions: (props.kind === 'audio' || props.kind === 'video') && !extractDisabled,
      hasExisting: hasTranscript && !skipExtract,
      // Wird ein bestehendes Artefakt tatsaechlich ueberschrieben? (Policy 'force')
      willOverwrite: plan.policies.extract === 'force',
      hidden: skipExtract,
    },
    {
      id: 2,
      key: "transform",
      title: "Artefakte generieren",
      description: hasTransformed && !shouldForce
        ? "Bereits vorhanden. Aktiviere Ueberschreiben um neu zu erstellen."
        : "Erzeugt aus dem Transkript publizierbare Metadaten und Inhalte.",
      icon: <Sparkles className="size-5" />,
      enabled: shouldTransform,
      setEnabled: setShouldTransform,
      disabled: transformDisabled,
      hasOptions: true,
      hasExisting: hasTransformed,
      willOverwrite: plan.policies.metadata === 'force',
    },
    {
      id: 3,
      key: "ingest",
      title: "Story publizieren",
      description: hasIngested && !shouldForce
        ? "Bereits vorhanden. Aktiviere Ueberschreiben um neu zu erstellen."
        : "Veroeffentlicht aus den Artefakten eine Story und indiziert Inhalte fuer RAG und Chat.",
      icon: <Upload className="size-5" />,
      enabled: shouldIngest,
      setEnabled: setShouldIngest,
      disabled: ingestDisabled,
      hasOptions: true,
      hasExisting: hasIngested,
      willOverwrite: plan.policies.ingest === 'force',
    },
  ]

  // Filtere versteckte Schritte (z.B. Markdown hat keinen Extract-Schritt)
  const visibleSteps = steps.filter(s => !s.hidden)

  return (
    <Sheet open={props.isOpen} onOpenChange={props.onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl overflow-y-auto">
        <SheetHeader className="pr-10">
          <SheetTitle className="text-xl">Aufbereiten &amp; Publizieren</SheetTitle>
          <SheetDescription className="text-primary font-medium truncate">
            {props.sourceFileName}
          </SheetDescription>
        </SheetHeader>

        <div className="py-4">
          {/* Freigabe der Datei (E16/F1): gut sichtbar vor den Schritten */}
          <FreigabeAbschnitt
            stand={freigabe.stand}
            gewaehlt={freigabe.gewaehlt}
            onChange={freigabe.setGewaehlt}
            disabled={isSubmitting}
            libraryId={props.libraryId}
            sourceId={props.sourceId}
            onGewechselt={freigabe.neuLaden}
          />

          {/* Steps Header */}
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-foreground">Umsetzungsschritte</h3>
            <span className="text-xs text-muted-foreground bg-muted px-2 py-1 rounded-full">
              {enabledCount} von {totalSteps} aktiv
            </span>
          </div>

          {/* Steps Container with Timeline */}
          <div>
            {/* Steps - Timeline-Linie ist relativ zu diesem Container */}
            <div className="relative space-y-3">
              {/* Timeline line - durchgehend, verbindet alle Kreise */}
              {visibleSteps.length > 1 && (
                <div 
                  className="absolute w-0.5 bg-border pointer-events-none"
                  style={{ 
                    left: '37px', // p-4 (16px) + halbe Kreisbreite (22px) - halbe Linienbreite (1px) = 37px
                    top: '38px', // p-4 (16px) + halber Kreis (22px) = Mitte erster Kreis
                    bottom: '54px' // p-4 (16px) + halber Kreis (22px) + extra Padding = Mitte letzter Kreis
                  }} 
                />
              )}
              {visibleSteps.map((step, index) => (
                <Collapsible key={step.key} defaultOpen={false}>
                  <div
                    className={cn(
                      "relative rounded-lg border transition-all duration-200",
                      step.enabled 
                        ? "bg-transparent border-border shadow-sm" 
                        : "bg-transparent border-transparent opacity-60",
                      step.disabled && "cursor-not-allowed"
                    )}
                  >
                    {/* Step Header */}
                    <div className="flex items-start gap-4 p-4">
                      {/* Step Number Circle - solider Hintergrund und Border damit Linie nicht durchscheint */}
                      <div
                        className={cn(
                          "relative z-10 flex size-11 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
                          step.enabled
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-white dark:bg-zinc-900 text-muted-foreground border-gray-300 dark:border-zinc-600"
                        )}
                      >
                        <span className="text-sm font-bold">{skipExtract ? index + 1 : step.id}</span>
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0 pt-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className={cn(
                            "transition-colors",
                            step.enabled ? "text-primary" : "text-muted-foreground"
                          )}>
                            {step.icon}
                          </span>
                          <h4 className={cn(
                            "font-semibold transition-colors",
                            step.enabled ? "text-foreground" : "text-muted-foreground"
                          )}>
                            {step.title}
                          </h4>
                          {step.hasExisting && (
                            step.willOverwrite ? (
                              // Bestehendes Artefakt wird beim Start ueberschrieben.
                              <span className="flex items-center gap-1 text-xs text-amber-600">
                                <RefreshCw className="h-3 w-3" /> wird ueberschrieben
                              </span>
                            ) : (
                              <span className="flex items-center gap-1 text-xs text-green-600">
                                <Check className="h-3 w-3" /> Vorhanden
                              </span>
                            )
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground leading-relaxed">
                          {step.description}
                        </p>
                      </div>

                      {/* Toggle */}
                      <div className="flex flex-col items-end gap-4 pt-1">
                        <Switch
                          checked={step.enabled}
                          onCheckedChange={(v) => !step.disabled && step.setEnabled(v)}
                          disabled={step.disabled}
                          aria-label={`${step.title} ${step.enabled ? "deaktivieren" : "aktivieren"}`}
                        />
                        {step.hasOptions && step.enabled && (
                          <CollapsibleTrigger asChild>
                            <Button variant="ghost" size="sm" className="group h-6 px-2 text-xs text-muted-foreground hover:text-foreground">
                              <span className="mr-1">Optionen</span>
                              <ChevronDown className="size-3 transition-transform group-data-[state=open]:rotate-180" />
                            </Button>
                          </CollapsibleTrigger>
                        )}
                      </div>
                    </div>

                    {/* Collapsible Options - kompaktes Layout, buendig mit Text */}
                    {step.hasOptions && (
                      <CollapsibleContent>
                        <div className={cn(
                          "pb-3 pt-0 space-y-2",
                          !step.enabled && "pointer-events-none"
                        )}>
                          {/* ml-[76px] = p-4 (16px) + Kreis (44px) + gap-4 (16px) = buendig mit Text */}

                          {/* === Extract-Optionen: Quellsprache + Zielsprache === */}
                          {step.key === "extract" && (
                            <>
                              {/* Audio: Sprachen der Aufnahme in der Kontext-Box; keine Zielsprache — das Transkript bleibt im Original. */}
                              {!isAudioSource && (<>
                              <div className="flex items-center gap-2 ml-[76px] pr-4">
                                <Label htmlFor="source-language" className="text-xs text-muted-foreground whitespace-nowrap w-20">
                                  Quellsprache
                                </Label>
                                <Select
                                  value={props.sourceLanguage || 'auto'}
                                  onValueChange={(v) => props.onSourceLanguageChange?.(v)}
                                >
                                  <SelectTrigger id="source-language" className="h-8 flex-1 text-xs text-left justify-start">
                                    <SelectValue placeholder="Automatisch erkennen" />
                                  </SelectTrigger>
                                  <SelectContent className="max-h-[280px]">
                                    {TRANSCRIPTION_SOURCE_LANGUAGES.map((lang) => (
                                      <SelectItem key={lang.value} value={lang.value} className="text-xs">
                                        {lang.label}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="flex items-center gap-2 ml-[76px] pr-4">
                                <Label htmlFor="extract-target-language" className="text-xs text-muted-foreground whitespace-nowrap w-20">
                                  Zielsprache
                                </Label>
                                <Select
                                  value={props.targetLanguage}
                                  onValueChange={props.onTargetLanguageChange}
                                >
                                  <SelectTrigger id="extract-target-language" className="h-8 flex-1 text-xs text-left justify-start">
                                    <SelectValue placeholder="Deutsch" />
                                  </SelectTrigger>
                                  <SelectContent className="max-h-[280px]">
                                    {TRANSFORMATION_TARGET_LANGUAGES.map((lang) => (
                                      <SelectItem key={lang.value} value={lang.value} className="text-xs">
                                        {lang.label}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              </>)}
                              {/* Audio-Kontext: Sprachen der Aufnahme, Thema/Anlass, Begriffe */}
                              {isAudioSource && (
                                <div className="ml-[76px] pr-4 pt-1">
                                  <AudioTransformContext
                                    sprachen={audioContext.sprachen}
                                    onSprachenChange={audioContext.setSprachen}
                                    prompt={audioContext.prompt}
                                    onPromptChange={audioContext.setPrompt}
                                    keywordsText={audioContext.keywordsText}
                                    onKeywordsTextChange={audioContext.setKeywordsText}
                                    knownNamesCount={audioContext.knownNamesCount}
                                    disabled={isSubmitting}
                                  />
                                </div>
                              )}
                            </>
                          )}

                          {/* === Transform-Optionen: Vorlage, Sprache, Modell, Cover, Hinweise === */}
                          {step.key === "transform" && (
                            <>
                              {/* Zeile 1: Vorlage (ganze Breite mit Zahnrad) */}
                              <div className="flex items-center gap-2 ml-[76px] pr-4">
                                <Label htmlFor="template" className="text-xs text-muted-foreground whitespace-nowrap w-14">
                                  Vorlage
                                </Label>
                                {props.isLoadingTemplates ? (
                                  <Skeleton className="h-8 flex-1" />
                                ) : (
                                  <Select value={templateSelectValue} onValueChange={(v) => props.onTemplateNameChange(v === "__none__" ? "" : v)}>
                                    <SelectTrigger id="template" className="h-8 flex-1 text-xs text-left justify-start">
                                      <SelectValue placeholder="Waehlen..." />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {props.templates.map((t) => (
                                        <SelectItem key={t} value={t} className="text-xs">
                                          {t}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                )}
                                {/* Link zu den Vorlagen-Einstellungen */}
                                <Link href="/templates" title="Vorlagen verwalten">
                                  <Settings className="h-4 w-4 text-muted-foreground hover:text-foreground transition-colors cursor-pointer" />
                                </Link>
                              </div>
                              {/* Zeile 2: Zielsprache (aus zentraler Sprachliste) */}
                              <div className="flex items-center gap-2 ml-[76px] pr-4">
                                <Label htmlFor="language" className="text-xs text-muted-foreground whitespace-nowrap w-14">
                                  Sprache
                                </Label>
                                <Select value={props.targetLanguage} onValueChange={props.onTargetLanguageChange}>
                                  <SelectTrigger id="language" className="h-8 flex-1 text-xs text-left justify-start">
                                    <SelectValue placeholder="Deutsch" />
                                  </SelectTrigger>
                                  <SelectContent className="max-h-[280px]">
                                    {TRANSFORMATION_TARGET_LANGUAGES.map((lang) => (
                                      <SelectItem key={lang.value} value={lang.value} className="text-xs">
                                        {lang.label}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              {/* Zeile 3: LLM-Modell-Auswahl (volle Breite) */}
                              <div className="flex items-center gap-2 ml-[76px] pr-4">
                                <Label htmlFor="llm-model" className="text-xs text-muted-foreground whitespace-nowrap w-14">
                                  Modell
                                </Label>
                                {props.isLoadingLlmModels ? (
                                  <Skeleton className="h-8 flex-1" />
                                ) : props.llmModels && props.llmModels.length > 0 ? (
                                  <Select 
                                    value={props.llmModel || ""} 
                                    onValueChange={(v) => props.onLlmModelChange?.(v)}
                                  >
                                    <SelectTrigger id="llm-model" className="h-8 flex-1 text-xs text-left justify-start">
                                      <SelectValue placeholder="Standard" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {props.llmModels.map((model) => (
                                        <SelectItem key={model.modelId} value={model.modelId} className="text-xs">
                                          <div className="flex flex-col">
                                            <span>{model.name}</span>
                                            {model.strengths && (
                                              <span className="text-[10px] text-muted-foreground">
                                                {model.strengths}
                                              </span>
                                            )}
                                          </div>
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                ) : (
                                  <span className="text-xs text-muted-foreground italic">Keine Modelle verfügbar</span>
                                )}
                              </div>
                              {/* Cover-Bild-Generierung - linksbündig mit Dropdowns (w-14 Platzhalter) */}
                              <div className="flex items-center gap-2 ml-[76px] pr-4">
                                <div className="w-14" /> {/* Platzhalter für Alignment mit Labels */}
                                <input
                                  type="checkbox"
                                  id="generate-cover-image"
                                  checked={shouldGenerateCoverImage}
                                  onChange={(e) => setShouldGenerateCoverImage(e.target.checked)}
                                  className="h-4 w-4 rounded border-gray-300"
                                />
                                <Label htmlFor="generate-cover-image" className="text-xs text-muted-foreground cursor-pointer">
                                  Cover-Bild generieren
                                </Label>
                              </div>
                              <IdeeFOptionen.Slides
                                visible={templateHasSlides === true}
                                checked={slidesAsTable}
                                onChange={setSlidesAsTable}
                              />
                              {/* Korrekturhinweise – mehrzeiliges Textfeld mit Diktierfunktion */}
                              <div className="ml-[76px] pr-4 pt-1">
                                <DictationTextarea
                                  label="Korrekturhinweise (optional)"
                                  value={customHint}
                                  onChange={setCustomHint}
                                  placeholder="Korrekturen, die Extraktion überschreiben, z.B. 'haendler: Maximode' oder 'Lieferant ist Conform, nicht Chile'"
                                  rows={2}
                                  variant="inline"
                                />
                              </div>
                            </>
                          )}

                          {/* === Ingest-Optionen: Anhang in die Suche (P6) === */}
                          {step.key === "ingest" && (
                            <IdeeFOptionen.Anhang
                              checked={appendixInSearch}
                              onChange={setAppendixInSearch}
                              libraryDefault={libraryAppendixDefault}
                            />
                          )}
                        </div>
                      </CollapsibleContent>
                    )}
                  </div>
                </Collapsible>
              ))}
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 pt-4 border-t">
          <Button variant="outline" onClick={() => props.onOpenChange(false)}>
            Schliessen
          </Button>
          <Button onClick={() => void start()} disabled={isSubmitting || !canStart}>
            <Check className="size-4 mr-2" />
            {isTemplateLoading ? "Lade..." : "Jetzt starten"}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
