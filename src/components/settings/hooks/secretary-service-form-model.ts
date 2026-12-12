/**
 * Formular-Modell der Transformations-Einstellungen (`config.secretaryService`),
 * reine Funktionen. Zwei Seiten teilen sich das Objekt — Archive · 3 Verarbeitung
 * (redaktionell) und Erweitert · Verarbeitung (Vorlage, Modell, Verbindung).
 * Beide laden ALLE Felder per `readSecretaryServiceForm` und schreiben das
 * Objekt per `buildSecretaryServiceConfig` VOLLSTAENDIG zurueck; so loescht das
 * Speichern der einen Seite nie die Felder der anderen (Plan Teil B, §4).
 */

import * as z from "zod"
import type { ClientLibrary } from "@/types/library"

export const secretaryServiceFormSchema = z.object({
  // Benutzerdefinierte Verbindung aktiv (false = ENV-Defaults)
  useCustomConfig: z.boolean().optional(),
  // Optional: Wenn gesetzt, muss es eine gültige URL sein
  apiUrl: z.string().url({ message: "Bitte geben Sie eine gültige URL ein." }).optional(),
  // Optional: Leer lassen → ENV verwenden
  apiKey: z.string().optional(),
  pdfExtractionMethod: z.enum([
    'native','ocr','both','preview','preview_and_native','llm','llm_and_ocr','mistral_ocr'
  ]).optional(),
  pdfTemplate: z.string().optional(),
  /** Standard-LLM-Modell für Template-Transformation */
  templateLlmModel: z.string().optional(),
  /** Standard-Zielsprache für Transformation */
  targetLanguage: z.enum(['de', 'en']).optional(),
  /** Automatisch Cover-Bild bei Transformation generieren */
  generateCoverImage: z.boolean().optional(),
  coverImagePrompt: z.string().optional(),
  /** Desktop-Modus: Ergebnisse aktiv abholen statt per Webhook */
  useDirectConnection: z.boolean().optional(),
})

export type SecretaryServiceFormValues = z.infer<typeof secretaryServiceFormSchema>

const TRANSFORMATIONS_SPRACHEN = new Set(['de', 'en'])

/** Sprache des Story-Modus, wenn sie auch für die Transformation gilt; sonst undefined. */
function transformationsSprache(wert: string | undefined): 'de' | 'en' | undefined {
  return wert !== undefined && TRANSFORMATIONS_SPRACHEN.has(wert) ? (wert as 'de' | 'en') : undefined
}

/** Liest ALLE secretaryService-Felder einer Library in die Formularwerte. */
export function readSecretaryServiceForm(config: ClientLibrary["config"] | undefined): SecretaryServiceFormValues {
  const s = config?.secretaryService
  // targetLanguage: aus secretaryService oder chat (Rückwärtskompatibilität).
  // Die Sprache des Story-Modus kennt mehr Werte (u. a. 'global' = Sprache der
  // Oberfläche) als die Transformation ('de' | 'en'). Nur ein gültiger Wert
  // wird übernommen; sonst schlug das Speichern an einem Feld fehl, das die
  // Seite „Erweitert" gar nicht zeigt (Funktionstest Desktop 11.12.2026, D3d).
  const targetLanguage = s?.targetLanguage || transformationsSprache(config?.chat?.targetLanguage) || 'de'
  return {
    useCustomConfig: s?.useCustomConfig ?? false,
    apiUrl: s?.apiUrl || undefined,
    apiKey: s?.apiKey || '',
    pdfExtractionMethod: s?.pdfExtractionMethod || 'mistral_ocr',
    pdfTemplate: s?.template || '',
    templateLlmModel: s?.llmModel || '',
    targetLanguage: targetLanguage as 'de' | 'en',
    generateCoverImage: typeof s?.generateCoverImage === 'boolean' ? s.generateCoverImage : false,
    coverImagePrompt: s?.coverImagePrompt || '',
    useDirectConnection: s?.useDirectConnection ?? false,
  }
}

/**
 * Baut das vollstaendige secretaryService-Objekt aus den Formularwerten.
 * apiUrl/apiKey/useDirectConnection werden immer gespeichert (auch bei
 * useCustomConfig=false), damit beim Umschalten nichts verloren geht.
 */
export function buildSecretaryServiceConfig(data: SecretaryServiceFormValues) {
  return {
    useCustomConfig: data.useCustomConfig ?? false,
    ...(data.apiUrl ? { apiUrl: data.apiUrl } : {}),
    ...(data.apiKey ? { apiKey: data.apiKey } : {}),
    // Phase 1: Transkription
    pdfExtractionMethod: data.pdfExtractionMethod,
    // Phase 2: Transformation
    template: data.pdfTemplate?.trim() || undefined,
    llmModel: data.templateLlmModel?.trim() || undefined,
    targetLanguage: data.targetLanguage || 'de',
    generateCoverImage: data.generateCoverImage ?? false,
    ...(data.coverImagePrompt?.trim() ? { coverImagePrompt: data.coverImagePrompt.trim() } : {}),
    useDirectConnection: data.useDirectConnection ?? false,
  }
}

/** Anzeigenamen der Felder, für die Meldung bei gescheitertem Speichern. */
const FELD_NAMEN: Record<keyof SecretaryServiceFormValues, string> = {
  useCustomConfig: 'Benutzerdefinierte Verbindung',
  apiUrl: 'API-URL',
  apiKey: 'API-Key',
  pdfExtractionMethod: 'PDF-Extraktionsmethode',
  pdfTemplate: 'Vorlage',
  templateLlmModel: 'Sprachmodell der Transformation',
  targetLanguage: 'Zielsprache der Transformation',
  generateCoverImage: 'Titelbild erzeugen',
  coverImagePrompt: 'Anweisung für das Titelbild',
  useDirectConnection: 'Desktop-Modus',
}

/**
 * Meldung, wenn die Prüfung das Speichern verhindert. Beide Seiten teilen das
 * Formular und prüfen ALLE Felder, auch die, die eine Seite nicht zeigt — ohne
 * diese Meldung bliebe ein Klick auf „Speichern" ohne jede Rückmeldung.
 */
export function meldungUngueltigeFelder(fehler: Partial<Record<string, { message?: string }>>): string {
  const teile = Object.entries(fehler).map(([feld, f]) => {
    const name = feld in FELD_NAMEN ? FELD_NAMEN[feld as keyof SecretaryServiceFormValues] : feld
    return f?.message ? `${name}: ${f.message}` : name
  })
  return `Nicht gespeichert. Bitte prüfen: ${teile.join('; ')}`
}
