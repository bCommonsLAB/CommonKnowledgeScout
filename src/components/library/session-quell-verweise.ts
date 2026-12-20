/**
 * Verweise der Sitzungsansicht neben den Anhaengen (Welle Q2, Konzept v6 §2):
 * Originalseite der Veranstaltung (`url`, wie bisher), Link zum Original
 * (`original_url`, nur bei `original_display: link`) und die Fundstelle
 * (`source`, `source_url`), die immer steht, wenn sie bekannt ist. Doppelte
 * Adressen erscheinen einmal.
 */

import { fundstelleBeschriftung } from '@ks/module-explorer'

export interface QuellVerweis {
  name: string
  url: string
}

interface QuellDaten {
  url?: string
  original_url?: string
  source?: string
  source_url?: string
}

export function sessionQuellVerweise(data: QuellDaten, t: (key: string) => string): {
  verweise: QuellVerweis[]
  /** Fundstelle ohne Adresse: nur der Name, als Text. */
  fundstelleOhneAdresse?: string
} {
  const verweise: QuellVerweis[] = []
  const gesehen = new Set<string>()
  const dazu = (name: string, url: string | undefined) => {
    if (!url || gesehen.has(url)) return
    gesehen.add(url)
    verweise.push({ name, url })
  }
  // Link zur Originalseite der Veranstaltung steht bei den Anhaengen (Owner 06.11.2026)
  dazu(t('event.originalPage'), data.url)
  dazu(t('original.openOriginal'), data.original_url)
  const beschriftung = fundstelleBeschriftung({ fundstelleName: data.source, fundstelleUrl: data.source_url })
  if (beschriftung && data.source_url) dazu(`${t('original.source')}: ${beschriftung}`, data.source_url)
  const fundstelleOhneAdresse = beschriftung && !data.source_url ? `${t('original.source')}: ${beschriftung}` : undefined
  return { verweise, ...(fundstelleOhneAdresse ? { fundstelleOhneAdresse } : {}) }
}
