/**
 * Extrahiert den bestmöglichen Volltext aus einer Secretary-Audio-Response.
 *
 * Hintergrund:
 * Der Service liefert je nach Pipeline/Version unterschiedliche Felder.
 * Für Diktat ist ein vollständiger Text wichtiger als ein evtl. partieller Zwischenwert.
 *
 * Sprecher liest dieses Modul nicht: Die Sprecher-Erkennung beim Anbieter
 * (`audio/process-diarized`) gibt es nicht mehr (30.11.2026). Sprecher-Praefixe
 * (`**Name:** Text`) schreibt die Transkript-Korrektur (`transkript-korrektur`).
 */

/**
 * Reihenfolge bewusst explizit:
 * 1) output_text: finaler/aggregierter Output der Pipeline
 * 2) translated_text: falls explizite Übersetzung vorhanden
 * 3) original_text: voll aggregiertes Original
 * 4) transcription.text: ältere/alternative Antwortformate
 * 5) segments: letzter Fallback, falls nur Segmentliste vorliegt
 */
export function extractSecretaryAudioText(response: unknown): string {
  const dataNode = getObject(getObject(response)?.data)
  if (!dataNode) return ''

  const outputText = getString(dataNode.output_text)
  const translatedText = getString(dataNode.translated_text)
  const originalText = getString(dataNode.original_text)
  const transcriptionText = getString(getObject(dataNode.transcription)?.text)
  const segmentsText = joinSegmentTexts(readSegments(dataNode))

  return outputText || translatedText || originalText || transcriptionText || segmentsText || ''
}

/** Segmente liegen je Antwortform unter `data.segments` oder `data.transcription.segments`. */
function readSegments(dataNode: Record<string, unknown>): unknown[] {
  if (Array.isArray(dataNode.segments)) return dataNode.segments
  const nested = getObject(dataNode.transcription)?.segments
  return Array.isArray(nested) ? nested : []
}

function getObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

function getString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function joinSegmentTexts(value: unknown[]): string {
  const parts = value
    .map((segment) => getString(getObject(segment)?.text))
    .filter((text) => text.length > 0)
  return parts.join(' ').trim()
}
