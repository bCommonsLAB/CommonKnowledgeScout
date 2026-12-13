/**
 * @fileoverview Normalisierung der strukturierten Antwort einer Transformation.
 *
 * @description
 * Gilt fuer beide Quellen der Antwort: `structured_data` des Secretary
 * (template-run.ts) und die vorgelegte Antwort eines Agenten
 * (vorgelegt/vorgelegt-pruefen.ts). Eigene Datei ohne Server-Abhaengigkeiten,
 * damit die Pruefung der vorgelegten Antwort eine reine Funktion bleibt.
 *
 * @module external-jobs
 */

import type { Frontmatter } from '@/types/external-jobs'

export function normalizeStructuredData(raw: unknown): Frontmatter | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  const out: Record<string, unknown> = { ...r }
  // shortTitle Varianten bereinigen
  const cand = (r['shortTitle'] ?? r['shortTitel'] ?? r['shortTitlel']) as unknown
  if (typeof cand === 'string') {
    const cleaned = cand.replace(/[.!?]+$/g, '').trim()
    out['shortTitle'] = cleaned.length > 40 ? cleaned.slice(0, 40) : cleaned
  }
  delete out['shortTitel']
  delete out['shortTitlel']
  return out as Frontmatter
}
