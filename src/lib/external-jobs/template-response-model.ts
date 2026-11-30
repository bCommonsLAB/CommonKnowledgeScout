/**
 * @fileoverview Modell einer Transformation aus der Antwort des Secretary
 * lesen (Plan „Kosten einer Library", K5-Nachtrag 2.102.0).
 *
 * Das Modell wird als `llm_model` ins Frontmatter der Transformation
 * gestempelt (`twin-core-stamp.ts`), damit eine spaetere Hochrechnung den Preis
 * des Modells nehmen kann. Es zaehlt NUR, was die Antwort nennt:
 * - der Block `usage` (Welle K3): `requests[].model` der Zeilen mit
 *   `purpose: "template_transform"`, sonst der Token-Zeilen ueberhaupt;
 * - bei aelterem Secretary `process.llm_info.requests[].model`, gleiche Regel.
 *
 * Nennt die Antwort kein Modell oder mehrere verschiedene, ist das Ergebnis
 * `null` — kein geratener Wert, nie das eingestellte Modell der Library
 * (`no-silent-fallbacks`).
 */

interface ModelRow {
  model?: unknown
  purpose?: unknown
  unit?: unknown
  failed?: unknown
}

const TEMPLATE_PURPOSE = 'template_transform'

function rowsOf(value: unknown): ModelRow[] {
  if (typeof value !== 'object' || value === null) return []
  const requests = (value as { requests?: unknown }).requests
  return Array.isArray(requests) ? requests.filter((r): r is ModelRow => typeof r === 'object' && r !== null) : []
}

/** Das eine Modell der Zeilen; `null`, wenn keines oder mehrere genannt sind. */
function singleModel(rows: ReadonlyArray<ModelRow>): string | null {
  // Gescheiterte Aufrufe haben das Artefakt nicht erzeugt; Seiten und Sekunden sind keine Sprachmodell-Zeilen.
  const usable = rows.filter((r) => r.failed !== true && (r.unit === undefined || r.unit === 'tokens'))
  const template = usable.filter((r) => r.purpose === TEMPLATE_PURPOSE)
  const models = new Set(
    (template.length > 0 ? template : usable).flatMap((r) => (typeof r.model === 'string' && r.model.trim() !== '' ? [r.model.trim()] : [])),
  )
  return models.size === 1 ? [...models][0] : null
}

/** Modell der Transformation laut Antwort des Secretary; `null`, wenn die Antwort keines eindeutig nennt. */
export function modelFromTemplateResponse(response: unknown): string | null {
  if (typeof response !== 'object' || response === null) return null
  const usageRows = rowsOf((response as { usage?: unknown }).usage)
  if (usageRows.length > 0) return singleModel(usageRows)
  const process = (response as { process?: unknown }).process
  if (typeof process !== 'object' || process === null) return null
  return singleModel(rowsOf((process as { llm_info?: unknown }).llm_info))
}
