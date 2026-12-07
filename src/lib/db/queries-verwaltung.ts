/**
 * @fileoverview Verwaltungssicht auf das Fragen-Log einer Library (Owner/Moderator).
 *
 * @description
 * Eine gespeicherte Antwort = eine Gruppe von Einträgen mit demselben
 * Cache-Hash (jeder Cache-Treffer legt seit D12b ein eigenes Log in der
 * Sitzung der Person an). Die Liste zeigt je Hash den jüngsten Eintrag und
 * zählt die Gruppe. Verwerfen setzt `cacheInvalidatedAt` auf ALLE Einträge
 * der Gruppe — sonst käme die alte Antwort über einen Zwilling zurück.
 * Niemals löschen; Chronik und Sitzungen bleiben vollständig.
 * Erstellerdaten (E-Mail, Sitzung) verlassen dieses Modul nicht.
 *
 * @module chat
 */

import 'server-only'
import type { QueryLog } from '@/types/query-log'
import { fragenSpeicher } from './queries-repo'

/** Höchstens so viele Gruppen werden gelesen und geprüft — genug für jede Library, begrenzt für den Server. */
export const MAX_GRUPPEN = 2000

export interface FragenLogGruppe {
  queryId: string
  question: string
  shortTitle: string | null
  createdAt: Date
  status: QueryLog['status']
  cacheHash: string | null
  cacheParams: QueryLog['cacheParams'] | null
  cacheInvalidatedAt: Date | null
  /** Zitierte Dokumente der Antwort (`references`). */
  anzahlQuellen: number
  /** Einträge mit diesem Hash (Cache-Treffer eingeschlossen). */
  anzahlEintraege: number
}

export interface FragenLogFilter {
  libraryId: string
  /** Teiltext in der Frage, Groß-/Kleinschreibung egal. */
  suche?: string
  /** Nur Einträge, die noch als Cache-Treffer gelten (nicht verworfen). */
  nurTreffer?: boolean
}

/** Jüngster Eintrag je Cache-Hash (ohne Hash: je queryId), jüngste zuerst. */
export async function listeFragenLogGruppen(filter: FragenLogFilter): Promise<FragenLogGruppe[]> {
  const rows = await (await fragenSpeicher()).gruppen(filter, MAX_GRUPPEN)
  return rows.map((r) => ({
    ...r,
    shortTitle: r.shortTitle ?? null,
    cacheHash: r.cacheHash ?? null,
    cacheParams: r.cacheParams ?? null,
    cacheInvalidatedAt: r.cacheInvalidatedAt ?? null,
  }))
}

/** Wie viele gespeicherte Antworten (Hash-Gruppen) der Library gelten noch als Treffer? */
export async function zaehleGueltigeAntworten(libraryId: string): Promise<number> {
  return (await fragenSpeicher()).gueltigeAntworten(libraryId)
}

export interface VerwerfenAuftrag {
  libraryId: string
  queryIds?: string[]
  alle?: boolean
}

export interface VerwerfenErgebnis {
  /** Einträge, die jetzt `cacheInvalidatedAt` tragen (vorher nicht verworfen). */
  verworfen: number
  /** Nur bei queryIds: wie viele der genannten Kennungen in der Library gefunden wurden. */
  gefunden?: number
  zeitpunkt: Date
}

/**
 * Verwirft Antworten: `alle` setzt das Datum auf jeden noch gültigen Eintrag
 * der Library; `queryIds` auf jeden Eintrag, der denselben Hash wie eine der
 * genannten Kennungen trägt (Einträge ohne Hash nur direkt).
 */
export async function verwerfeAntworten(auftrag: VerwerfenAuftrag): Promise<VerwerfenErgebnis> {
  const ids = (auftrag.queryIds ?? []).filter((id) => typeof id === 'string' && id.trim().length > 0)
  if (auftrag.alle !== true && ids.length === 0) {
    throw new Error('Entweder queryIds (mindestens eine Kennung) oder alle: true angeben')
  }
  const zeitpunkt = new Date()
  const ziel = auftrag.alle === true ? ({ alle: true } as const) : { queryIds: ids }
  const ergebnis = await (await fragenSpeicher()).verwerfen(auftrag.libraryId, ziel, zeitpunkt)
  return { ...ergebnis, zeitpunkt }
}

/** Ein Eintrag für die Verwaltungssicht — ohne Erstellerdaten (E-Mail, Sitzung). */
export async function leseEintragFuerVerwaltung(libraryId: string, queryId: string): Promise<Omit<QueryLog, 'userEmail' | 'sessionId'> | null> {
  return (await fragenSpeicher()).eintragOhneErsteller(libraryId, queryId)
}
