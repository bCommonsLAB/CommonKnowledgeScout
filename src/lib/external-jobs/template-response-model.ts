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
 * Welche Zeilen zaehlen, sagt EINE Regel, die auch der Preis je Modell benutzt
 * (`src/lib/verbrauch/modell-regel.ts`).
 *
 * Nennt die Antwort kein Modell oder mehrere verschiedene, ist das Ergebnis
 * `null` — kein geratener Wert, nie das eingestellte Modell der Library
 * (`no-silent-fallbacks`).
 */

import { modellDerZeilen, type ModellZeile } from '@/lib/verbrauch/modell-regel'

/** Zeilen aus `requests` in der Form der gemeinsamen Regel; Zeilen ohne lesbares Modell entfallen. */
function rowsOf(value: unknown): ModellZeile[] {
  if (typeof value !== 'object' || value === null) return []
  const requests = (value as { requests?: unknown }).requests
  if (!Array.isArray(requests)) return []
  return requests.flatMap((r): ModellZeile[] => {
    if (typeof r !== 'object' || r === null) return []
    const row = r as { model?: unknown; purpose?: unknown; unit?: unknown; failed?: unknown }
    if (typeof row.model !== 'string') return []
    // `llm_info` aelterer Secretary nennt keine Einheit: Dort stehen nur Sprachmodell-Aufrufe, also Tokens.
    const einheit = row.unit === undefined ? 'tokens' : row.unit === 'tokens' ? 'tokens' : row.unit === 'pages' ? 'seiten' : row.unit === 'seconds' ? 'sekunden' : String(row.unit)
    return [{ modell: row.model, zweck: typeof row.purpose === 'string' ? row.purpose : '', einheit, gescheitert: row.failed === true }]
  })
}

/** Modell der Transformation laut Antwort des Secretary; `null`, wenn die Antwort keines eindeutig nennt. */
export function modelFromTemplateResponse(response: unknown): string | null {
  if (typeof response !== 'object' || response === null) return null
  const usageRows = rowsOf((response as { usage?: unknown }).usage)
  if (usageRows.length > 0) return modellDerZeilen(usageRows)
  const process = (response as { process?: unknown }).process
  if (typeof process !== 'object' || process === null) return null
  return modellDerZeilen(rowsOf((process as { llm_info?: unknown }).llm_info))
}
