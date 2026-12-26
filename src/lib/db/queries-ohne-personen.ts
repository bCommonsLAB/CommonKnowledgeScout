/**
 * @fileoverview Fragen-Log ohne Personen aus dem Index (Welle Z1, Nachtrag).
 *
 * Jeder Suchschritt speichert die Felder seiner Treffer. Darunter war `user`,
 * die E-Mail der Person, die das Dokument eingelesen hat, und die Fragenden
 * bekamen sie mit ihrem Log zurueck. Diese Huelle sitzt am einzigen Zugang zum
 * Speicher (`fragenSpeicher`) und wirkt in beide Richtungen: Neue Eintraege
 * speichern die Felder nicht mehr, alte verlassen den Speicher ohne sie.
 * `userEmail`/`sessionId` am Log selbst sind die fragende Person und bleiben;
 * wer sie sieht, regelt `query-log-zugriff`.
 *
 * @module chat
 */

import type { QueryLog, QueryRetrievalStep } from '@/types/query-log'
import type { FragenSpeicher } from '@/lib/repositories/queries-speicher'
import { ohnePersonenImTreffer } from '@/lib/urheberschaft/besucher-sicht'

function trefferBereinigen<T>(treffer: T): T {
  const metadata = (treffer as { metadata?: unknown } | null)?.metadata
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return treffer
  return { ...treffer, metadata: ohnePersonenImTreffer(metadata as Record<string, unknown>) }
}

export function schrittOhnePersonen(schritt: QueryRetrievalStep): QueryRetrievalStep {
  return Array.isArray(schritt.results) ? { ...schritt, results: schritt.results.map(trefferBereinigen) } : schritt
}

/** Ganzes Log oder Teil davon; nicht vorhandene Felder kommen nicht dazu. */
export function logOhnePersonen<T extends Partial<QueryLog>>(log: T): T {
  return {
    ...log,
    ...(Array.isArray(log.retrieval) ? { retrieval: log.retrieval.map(schrittOhnePersonen) } : {}),
    ...(Array.isArray(log.sources) ? { sources: log.sources.map(trefferBereinigen) } : {}),
  }
}

export function speicherOhnePersonen(speicher: FragenSpeicher): FragenSpeicher {
  const bereinigt = <T extends Partial<QueryLog>>(log: T | null): T | null => (log ? logOhnePersonen(log) : null)
  return {
    ...speicher,
    anlegen: (log) => speicher.anlegen(logOhnePersonen(log)),
    schrittAnhaengen: (queryId, schritt) => speicher.schrittAnhaengen(queryId, schrittOhnePersonen(schritt)),
    teilweiseAendern: (queryId, felder) => speicher.teilweiseAendern(queryId, logOhnePersonen(felder)),
    lesen: async (libraryId, queryId) => bereinigt(await speicher.lesen(libraryId, queryId)),
    juengste: async (besitz, ort, limit) => (await speicher.juengste(besitz, ort, limit)).map(logOhnePersonen),
    cacheTreffer: async (cacheHash, libraryId) => bereinigt(await speicher.cacheTreffer(cacheHash, libraryId)),
    eintragOhneErsteller: async (libraryId, queryId) => bereinigt(await speicher.eintragOhneErsteller(libraryId, queryId)),
  }
}
