/**
 * @fileoverview Messwert des Secretary → gemessener Aufruf (Welle K5, Teil 1).
 *
 * Rein, ohne Datenbank. Ein Eintrag aus `GET /api/metrics` wird zu genau dem
 * Aufruf, den KnowledgeScout auch live gespeichert haette — mit derselben
 * Kennung (`process_id`), damit ein schon gespeicherter Lauf erkannt wird.
 *
 * Nichts wird geraten: Ein unbekannter Prozessor landet unter
 * `nicht_zugeordnet` und wird genannt; ein Eintrag ohne Job laesst sich nicht
 * ablegen und wird gezaehlt; der Platzhalter „1 Token" der OCR vor Welle K3
 * wird nicht als Menge uebernommen. Ein Eintrag, der selbst nicht stimmt,
 * wird als `fehlerhaft` mit Grund eingeordnet — er bricht den Lauf nicht ab.
 */

import { dekodiereQuellKennung } from '@/lib/secretary/korrelation'
import type { SecretaryMesswertEintrag } from '@/lib/secretary/metrics'
import {
  KOSTENSTATUS_AUS_SECRETARY, zeileAusSecretary,
  type VerbrauchAufruf, type VerbrauchSchritt, type VerbrauchZeile,
} from './erschliessung-typen'

/**
 * Prozessor des Secretary → Schritt. `null` = der Weg arbeitet ohne Modell und
 * wird nicht abgelegt (Aufloesen und Laden von Web-Quellen).
 *
 * `transformer` ist immer `transformation`: Der Secretary kann Uebersetzung
 * und Transformation nicht unterscheiden, beide nutzen dieselbe Route.
 */
export const SCHRITT_JE_PROZESSOR: Readonly<Record<string, VerbrauchSchritt | null>> = {
  pdf: 'extraktion',
  audio: 'extraktion',
  video: 'extraktion',
  office: 'extraktion',
  rag: 'einbettung',
  'image-analyzer': 'bildanalyse',
  text2image: 'cover',
  transformer: 'transformation',
  media: null,
}

export interface MesswertSchluessel {
  jobId: string
  schritt: VerbrauchSchritt
  sourceItemId: string | null
}

export type MesswertEinordnung =
  | { art: 'ohne_job' }
  | { art: 'media' }
  /** Nicht ablegbar, weil der Eintrag selbst nicht stimmt (keine Lauf-Kennung, Zeile ohne Menge). */
  | { art: 'fehlerhaft'; grund: string }
  | {
      art: 'speichern'
      schluessel: MesswertSchluessel
      aufruf: VerbrauchAufruf
      /** Name des Prozessors, wenn er nicht bekannt ist (Schritt `nicht_zugeordnet`). */
      unbekannterProzessor: string | null
      /** true = Platzhalter „1 Token" der OCR: Menge 0, die Seitenzahl ist fuer diesen Lauf unbekannt. */
      seitenUnbekannt: boolean
      /** true = der Eintrag nennt keine Zeit; es gilt die Zeit des Nachtrags. */
      ohneZeit: boolean
    }

/** Zeilen eines Eintrags vor Welle K3: genau eine, aus dem Eintrag selbst. */
function zeileAusEintrag(e: SecretaryMesswertEintrag, platzhalter: boolean): VerbrauchZeile {
  return {
    zweck: e.processor, modell: e.models.join(', '), einheit: 'tokens',
    menge: platzhalter ? 0 : e.total_tokens,
    promptTokens: null, completionTokens: null, kostenUsd: e.cost,
    gescheitert: e.status === 'error',
  }
}

/** Zeit des Eintrags in der gespeicherten Form (ISO-8601, UTC); `null`, wenn er keine lesbare nennt. */
function zeitAus(e: SecretaryMesswertEintrag): string | null {
  if (e.timestamp === null) return null
  const ms = Date.parse(e.timestamp)
  return Number.isNaN(ms) ? null : new Date(ms).toISOString()
}

/**
 * Ordnet einen Messwert ein.
 *
 * @param nachtragZeit Zeit des Nachtrag-Laufs; nur benutzt, wenn der Eintrag keine nennt.
 */
export function ordneMesswertEin(e: SecretaryMesswertEintrag, nachtragZeit: string): MesswertEinordnung {
  const jobId = e.correlation.job_id
  if (jobId === undefined || jobId === '') return { art: 'ohne_job' }

  const bekannt = Object.prototype.hasOwnProperty.call(SCHRITT_JE_PROZESSOR, e.processor)
  const schritt = bekannt ? SCHRITT_JE_PROZESSOR[e.processor] : 'nicht_zugeordnet'
  if (schritt === null) return { art: 'media' }

  // Ohne Lauf-Kennung ist der Eintrag weder ablegbar noch wiedererkennbar.
  if (e.process_id === '') return { art: 'fehlerhaft', grund: 'ohne process_id' }

  const vorK3 = e.requests === null || e.requests === undefined
  // Vor K3 schrieb die OCR „1 Token" als Platzhalter, weil das Datenmodell 0 nicht zuliess.
  const platzhalter = vorK3 && e.processor === 'pdf' && e.total_tokens === 1
  let zeilen: VerbrauchZeile[]
  try {
    zeilen = vorK3 ? [zeileAusEintrag(e, platzhalter)] : (e.requests ?? []).map(zeileAusSecretary)
  } catch (error) {
    // Eine Zeile nach Seiten oder Sekunden ohne Menge: der Eintrag wird uebersprungen und gemeldet, der Lauf geht weiter.
    return { art: 'fehlerhaft', grund: error instanceof Error ? error.message : String(error) }
  }
  const quelle = e.correlation.source_item_id
  const zeit = zeitAus(e)

  return {
    art: 'speichern',
    schluessel: { jobId, schritt, sourceItemId: quelle === undefined || quelle === '' ? null : dekodiereQuellKennung(quelle).id },
    aufruf: {
      prozessId: e.process_id,
      zeit: zeit ?? nachtragZeit,
      angabe: true,
      kostenStatus: KOSTENSTATUS_AUS_SECRETARY[e.cost_status],
      kostenUsd: e.cost,
      tokens: platzhalter ? 0 : e.total_tokens,
      ausSpeicher: e.from_cache,
      zeilen,
    },
    unbekannterProzessor: bekannt ? null : e.processor,
    seitenUnbekannt: platzhalter,
    ohneZeit: zeit === null,
  }
}
