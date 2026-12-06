/**
 * @fileoverview Benannte Texte in EINEM Aufruf uebersetzen — jedes Feld Pflicht.
 *
 * @description
 * Fuer Inhalte, deren Struktur das Sprachmodell nicht anfassen darf: Der
 * Aufrufer zerlegt sie in benannte Teile (`abschnitt_1`, …), schickt nur den
 * Text und setzt das Ergebnis selbst wieder zusammen. Fehlt ein Teil in der
 * Antwort, wirft die Funktion — kein Teil wird still durch das Original
 * ersetzt (no-silent-fallbacks). Weg und Antwortform wie `translateGenericData`.
 *
 * @module chat
 */

import { z } from 'zod'
import { callTranslationTransform } from '@/lib/chat/common/translation-timeout'
import { getSecretaryConfig } from '@/lib/env'
import type { TargetLanguage } from '@/lib/chat/constants'
import { describeSecretaryResponse } from '@/lib/chat/common/document-translation'

function template(keys: string[], hinweis: string): string {
  return [
    '---',
    'structured_data:',
    ...keys.map((k) => `  ${k}: {{${k}|Übersetze das Feld "${k}" vollständig (Pflicht, nie leer). ${hinweis}}}`),
    '---',
    '',
    'Übersetze jedes Feld für sich von der Originalsprache in die Zielsprache. Jedes Feld der Eingabe kommt genau einmal in der Ausgabe vor; Felder werden weder zusammengelegt noch aufgeteilt.',
  ].join('\n')
}

/**
 * Uebersetzt `texte` (Name → Text) und liefert dieselben Namen zurueck.
 * `hinweis` geht je Feld an das Modell (z. B. „Markdown; Bilder und Links unverändert").
 */
export async function translateTextMap(args: {
  texte: Record<string, string>
  targetLanguage: TargetLanguage
  sourceLanguage: string | undefined
  hinweis: string
  apiKey?: string
  correlationHeaders?: Record<string, string>
}): Promise<Record<string, string>> {
  const keys = Object.keys(args.texte)
  if (keys.length === 0) return {}
  const { baseUrl, apiKey: configApiKey } = getSecretaryConfig()
  const apiKey = args.apiKey || configApiKey
  if (!baseUrl) throw new Error('SECRETARY_SERVICE_URL nicht konfiguriert')
  if (!apiKey) throw new Error('Secretary Service API-Key fehlt')

  const response = await callTranslationTransform({
    url: `${baseUrl}/transformer/template`,
    text: JSON.stringify(args.texte, null, 2),
    targetLanguage: args.targetLanguage,
    templateContent: template(keys, args.hinweis),
    sourceLanguage: args.sourceLanguage,
    useCache: true,
    apiKey,
    correlationHeaders: args.correlationHeaders,
  })
  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`Secretary Service Translation Fehler: ${response.status} ${errorText.slice(0, 200)}`)
  }
  const responseData: unknown = await response.json().catch(() => {
    throw new Error('Fehler beim Parsen der Secretary Service Antwort')
  })
  const structured = (responseData as { data?: { structured_data?: unknown } } | null)?.data?.structured_data
  if (!structured) {
    throw new Error(`Secretary Service lieferte kein structured_data — ${describeSecretaryResponse(responseData)}`)
  }
  const parsed = z.record(z.string(), z.unknown()).parse(structured)
  const out: Record<string, string> = {}
  const fehlend: string[] = []
  for (const key of keys) {
    const v = parsed[key]
    if (typeof v === 'string' && v.trim().length > 0) out[key] = v
    else fehlend.push(key)
  }
  if (fehlend.length > 0) {
    throw new Error(`Uebersetzung unvollstaendig: ${fehlend.length} von ${keys.length} Teilen fehlen (${fehlend.join(', ')})`)
  }
  return out
}
