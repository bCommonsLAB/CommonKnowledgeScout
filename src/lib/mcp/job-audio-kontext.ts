/**
 * @fileoverview Audio-Kontext eines Jobs fuer `job_status` (Welle B): reine Funktion.
 *
 * @description
 * Welche Transkriptions-Optionen am Audio-Job haengen: Kontext und Begriffe.
 * Eine Option `speakerMode` an alten Jobs wird nicht mehr ausgewiesen — die
 * Sprecher-Erkennung beim Anbieter gibt es nicht mehr (30.11.2026).
 *
 * @module mcp
 */

export interface AudioKontextSicht {
  kontext: string | null
  begriffe: string[]
}

export function audioKontextVonJob(job: { correlation?: { options?: Record<string, unknown> } }): AudioKontextSicht {
  const o = job.correlation?.options ?? {}
  return {
    kontext: typeof o.audioPrompt === 'string' ? o.audioPrompt : null,
    begriffe: Array.isArray(o.audioKeywords) ? o.audioKeywords.filter((k): k is string => typeof k === 'string') : [],
  }
}
