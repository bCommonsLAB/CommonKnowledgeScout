/**
 * @fileoverview Gliederungsfelder eines Kapitels aus dem Frontmatter fuer das
 * Meta-Dokument (Buch-Ablauf, 12.12.2026).
 *
 * @description
 * Das Meta-Dokument trug je Kapitel nur Titel und Zusammenfassung; Ebene,
 * Seiten und die Ueberblicks-Markierung blieben im Frontmatter. Buchansicht
 * und Library-Uebersicht lesen aber die Kapitel des Meta-Dokuments. Uebernommen
 * wird nur, was mit dem richtigen Typ da ist — fehlende Felder bleiben weg
 * (aeltere Transformationen), ein falscher Typ wird gemeldet, nicht ersetzt.
 *
 * @module ingestion
 */

import type { ChapterMetaEntry } from '@ks/contracts'
import { FileLogger } from '@/lib/debug/logger'

type Gliederung = Pick<ChapterMetaEntry, 'level' | 'startPage' | 'endPage' | 'pageCount' | 'keywords' | 'overview'>

const ZAHLEN = ['level', 'startPage', 'endPage', 'pageCount'] as const

export function kapitelGliederung(kapitel: unknown): Gliederung {
  const k = (kapitel && typeof kapitel === 'object' ? kapitel : {}) as Record<string, unknown>
  const out: Gliederung = {}
  for (const feld of ZAHLEN) {
    const wert = k[feld]
    if (wert === undefined || wert === null) continue
    if (typeof wert === 'number' && Number.isFinite(wert)) out[feld] = wert
    else FileLogger.warn('ingestion', `Kapitel-Feld ${feld} ist keine Zahl — nicht uebernommen`, { titel: k.title, wert: String(wert) })
  }
  if (Array.isArray(k.keywords)) out.keywords = k.keywords.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
  if (k.overview !== undefined) {
    if (typeof k.overview === 'boolean') out.overview = k.overview
    else FileLogger.warn('ingestion', 'Kapitel-Feld overview ist kein true/false — nicht uebernommen', { titel: k.title, wert: String(k.overview) })
  }
  return out
}
