/**
 * Pflegbare Facetten (ADR 0011, Nachtrag 30.12.2026): Welche Felder Personen mit
 * dem Zusatz „Feldpflege“ in der Galerie ändern dürfen, und wie.
 *
 * EINE Quelle für Typ und Prüfung; `config.ts` (Server) und `use-chat-form.ts`
 * (Formular) binden sie ein. Pure Helper, keine Seiteneffekte.
 */

import * as z from 'zod'
import { isBaseFacetField } from '@/lib/detail-view-types/base-fields'

/**
 * - `auswahl`: nur Werte aus der Liste
 * - `auswahl-und-neu`: Liste, und fehlende Werte darf die Person selbst eintragen
 */
export const PFLEGE_ARTEN = ['auswahl', 'auswahl-und-neu'] as const
export type PflegeArt = (typeof PFLEGE_ARTEN)[number]

export const facetPflegeSchema = z.enum(PFLEGE_ARTEN)

/** Nur einfache Texte: Listen, Zahlen und Datum haben keine Auswahlliste. */
export const PFLEGE_TYP = 'string'

const FLACHER_KEY = /^[a-z][a-z0-9_]*$/

/** Warum diese Facette nicht pflegbar sein kann; `null`, wenn sie es kann. */
export function pflegeHindernis(facet: { metaKey: string; type?: string }): string | null {
  if (isBaseFacetField(facet.metaKey)) return 'Basis-Facetten sind nicht pflegbar'
  if ((facet.type ?? 'string') !== PFLEGE_TYP) return 'Pflegbar sind nur Facetten vom Typ string'
  if (!FLACHER_KEY.test(facet.metaKey)) return 'Pflegbar sind nur Felder in Kleinbuchstaben, Ziffern und Unterstrich'
  return null
}

/** Für `superRefine` am Facetten-Objekt: ein nicht pflegbares Feld ist ein Konfigurationsfehler. */
export function pruefePflege(facet: { metaKey: string; type?: string; pflege?: PflegeArt }, ctx: z.RefinementCtx): void {
  if (facet.pflege === undefined) return
  const grund = pflegeHindernis(facet)
  if (grund) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['pflege'], message: `${grund} („${facet.metaKey}“)` })
}
