/**
 * @fileoverview Job-Schritte fuer die Bruecke lesbar machen (Welle ST11).
 *
 * @description
 * Befund 29.08.2026 (Cowork, Ordner „24.09 KnowledgeScout"): Zehn Jobs
 * meldeten completed und schrieben nichts — das Extract-Gate hatte alle
 * Schritte uebersprungen (Alt-Familien mit Transformation OHNE Transkript,
 * die Gate-Annahme „Transformation impliziert Transkript" griff). In MongoDB
 * stand die Wahrheit (`steps[].details.skipped` + Grund), aber `job_status`
 * warf `details` beim Mappen weg — uebersprungen und gearbeitet sahen ueber
 * die Bruecke identisch aus. Dieses Modul reicht beides durch: je Schritt
 * `uebersprungen`/`grund`, und fuer den Komplett-Skip einen Klartext-Hinweis.
 *
 * @module mcp
 */

import type { ExternalJobStep } from '@/types/external-job'

export interface SchrittZeile {
  name: string
  status: ExternalJobStep['status']
  dauerMs?: number
  uebersprungen?: true
  grund?: string
  /** Welle J5: Folienbilder des Ingests — aufgeloest ueber Twin-/Quellen-Fragmente, Rest mit Namen. */
  bilder?: { aufgeloest: number; unaufgeloest: string[] }
}

/** Folienbilder-Bilanz aus `step.details.slideImages` (schreibt phase-ingest.ts). */
export function bilderAusSchritt(step: ExternalJobStep): SchrittZeile['bilder'] | undefined {
  const raw = step.details?.slideImages
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as { resolved?: unknown; unresolved?: unknown }
  if (typeof r.resolved !== 'number' || !Array.isArray(r.unresolved)) return undefined
  return { aufgeloest: r.resolved, unaufgeloest: r.unresolved.filter((x): x is string => typeof x === 'string') }
}

/** True, wenn der Schritt laut seinen Details uebersprungen wurde. */
export function istUebersprungen(step: ExternalJobStep): boolean {
  return step.details?.skipped === true
}

/** Grund des Skips (z. B. `shadow_twin_exists`), wenn ausgewiesen. */
function skipGrund(step: ExternalJobStep): string | undefined {
  const grund = step.details?.reason
  return typeof grund === 'string' && grund.trim().length > 0 ? grund : undefined
}

/**
 * Welle I1: Ein abgeschalteter Ingest (`ingest: false`, Vorgabe der Bruecke)
 * ist kein Befund, sondern der gewollte Zwischenzustand „Transformation am
 * Twin, noch kein Galerie-Eintrag". Die Zeile sagt das und nennt den Weg.
 */
export const INGEST_ABGESCHALTET_GRUND =
  'abgeschaltet (ingest: false) — Transformation liegt am Twin, kein Galerie-Eintrag; ' +
  'nach der Pruefung index_aktualisieren mit den sourceIds'

/**
 * Welle Q1-Sichtbarkeit: Ein Volltext-Lauf (`volltext_erschliessen`) schaltet
 * Transformation und Ingest ab; am Twin liegt dann ein TRANSKRIPT, keine
 * Transformation — der Satz oben waere hier falsch.
 */
export const INGEST_ABGESCHALTET_VOLLTEXT_GRUND =
  'abgeschaltet (Volltext-Lauf) — Transkript liegt am Twin der Datei; ' +
  'in die Suche mit index_aktualisieren'

/** Was ein Job ueber sich selbst weiss, damit Skips richtig erklaert werden. */
export interface JobArt {
  /** Volltext ueber die Adresse: `correlation.source.originalUrl` gesetzt. */
  volltext?: boolean
}

/** Klartext fuer die Zeile; rohe Gruende bleiben, nur der bewusste Skip wird erklaert. */
function zeilenGrund(step: ExternalJobStep, art: JobArt): string | undefined {
  const grund = skipGrund(step)
  if (step.name === 'ingest_rag' && grund === 'phase_disabled') {
    return art.volltext ? INGEST_ABGESCHALTET_VOLLTEXT_GRUND : INGEST_ABGESCHALTET_GRUND
  }
  return grund
}

/** Schritte fuer die Bruecken-Antwort — Skips bleiben sichtbar. */
export function beschreibeSchritte(steps: ExternalJobStep[] | undefined, art: JobArt = {}): SchrittZeile[] {
  return (steps ?? []).map((step) => ({
    name: step.name,
    status: step.status,
    ...(step.durationMs !== undefined ? { dauerMs: step.durationMs } : {}),
    ...(istUebersprungen(step)
      ? { uebersprungen: true as const, ...(zeilenGrund(step, art) ? { grund: zeilenGrund(step, art) } : {}) }
      : {}),
    ...(() => { const bilder = bilderAusSchritt(step); return bilder ? { bilder } : {} })(),
  }))
}

/** True, wenn der Lauf die Template-Phase ausdruecklich abgeschaltet hat (`phases.template === false`). */
function templateNichtBestellt(parameters: Record<string, unknown> | undefined): boolean {
  const phases = parameters?.['phases']
  if (phases === null || typeof phases !== 'object' || Array.isArray(phases)) return false
  return (phases as Record<string, unknown>)['template'] === false
}

/**
 * Klartext fuer einen completed-Job, der NICHTS getan hat: alle Schritte
 * uebersprungen. Ohne diesen Satz liest ein Aufrufer „completed" als „hat
 * geschrieben" — genau die Fehldeutung aus dem Befund.
 */
export function uebersprungenHinweis(args: {
  status: string
  steps: ExternalJobStep[] | undefined
  /** `job.parameters` — mit `phases.template: false` ist der Template-Skip bestellt, kein Befund. */
  parameters?: Record<string, unknown>
}): string | undefined {
  if (args.status !== 'completed') return undefined
  const steps = args.steps ?? []
  if (steps.length === 0) return undefined
  if (!steps.every(istUebersprungen)) {
    // Befund 21.09.2026: `ingest_rag` lief, `transform_template` nicht — der
    // Komplett-Skip-Hinweis griff nicht, der Twin blieb trotzdem unveraendert.
    const template = steps.find((step) => step.name === 'transform_template')
    if (!template || !istUebersprungen(template)) return undefined
    // Bewusst abgeschaltete Phase (z. B. "nur_transkript") ist kein Befund.
    if (skipGrund(template) === 'phase_disabled') return undefined
    // Welle Q1-Sichtbarkeit: Ein reiner Index-Lauf (index_aktualisieren) bestellt
    // KEINE Transformation; dass das Gate sie dann als gueltig ueberspringt, ist gewollt.
    if (templateNichtBestellt(args.parameters)) return undefined
    return (
      'Die TRANSFORMATION wurde uebersprungen' +
      (skipGrund(template) ? ` (${skipGrund(template)})` : '') +
      ': Am Twin haengt schon eine, das Gate hielt sie fuer gueltig — der Twin ist UNVERAENDERT, ' +
      'auch wenn andere Schritte liefen. Sollte sie neu entstehen (geaenderte Vorlage oder Quelle): ' +
      'transformation_starten mit erzwingen=true.'
    )
  }
  return (
    'Dieser Job hat NICHTS geschrieben: alle Schritte wurden uebersprungen, weil vorhandene ' +
    'Artefakte die Arbeit ueberfluessig erscheinen liessen (Gate). Fehlt trotzdem ein Artefakt ' +
    '(z. B. Transkript bei vorhandener Transformation), den Job mit erzwingen=true neu starten ' +
    '(quelle_erschliessen).'
  )
}
