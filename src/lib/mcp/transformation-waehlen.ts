/**
 * @fileoverview Welche Transformation eines Twins geht in den Index? — pur.
 * Geteilt von `index_aktualisieren` und der Aufnahme einer uebergebenen
 * Kopie (Welle BR7, `uebergabe/kopie-aufnehmen.ts`).
 *
 * @module mcp
 */

export interface TransformationsRecord { markdown?: string; updatedAt?: string }

/**
 * Transformation in der Zielsprache: mit `vorlage` genau diese, sonst die
 * juengste (wie `selectShadowTwinArtifact`). Nur Records mit Inhalt zaehlen.
 */
export function waehleTransformation(
  transformationen: Record<string, Record<string, TransformationsRecord> | undefined>,
  sprache: string,
  vorlage?: string,
): { template: string } | null {
  let beste: { template: string; updatedAt: string } | null = null
  for (const [template, sprachen] of Object.entries(transformationen)) {
    if (vorlage && template.toLowerCase() !== vorlage.toLowerCase()) continue
    const record = sprachen?.[sprache]
    if (!record?.markdown?.trim()) continue
    const updatedAt = record.updatedAt ?? ''
    if (!beste || updatedAt > beste.updatedAt) beste = { template, updatedAt }
  }
  return beste ? { template: beste.template } : null
}
