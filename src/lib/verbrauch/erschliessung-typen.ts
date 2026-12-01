/**
 * @fileoverview Verbrauch der Erschliessung: Datenmodell, Block `usage` des
 * Secretary lesen, Summen bilden (Welle K4, Plan „Kosten einer Library").
 *
 * Rein, ohne Datenbank. Nichts wird geschaetzt: `kostenUsd: null` heisst
 * „kein Preis bekannt"; fehlt der Block des Secretary, traegt der Aufruf
 * `angabe: false` („ohne Angabe") und keine Zahl.
 */

import { z } from 'zod'
import { aufrufeEnergieWh } from './energie'

/** Schritte der Erschliessung, an denen Verbrauch entsteht. */
export const VERBRAUCH_SCHRITTE = [
  'extraktion', 'transformation', 'uebersetzung', 'einbettung', 'bildanalyse',
  'cover', 'beziehungen', 'ueberschneidung', 'nicht_zugeordnet',
] as const
export type VerbrauchSchritt = (typeof VERBRAUCH_SCHRITTE)[number]

/** Woher ein Eintrag stammt (Owner-Entscheid 29.11.2026); `hochgerechnet` schreibt nur der Nachtrag (K5). */
export type VerbrauchHerkunft = 'gemessen' | 'hochgerechnet' | 'verteilt'

/** Kostenstatus in der Sprache der Bruecke; `kostenlos` = der Weg arbeitet ohne Modell. */
export type VerbrauchKostenStatus = 'bekannt' | 'untergrenze' | 'unbekannt' | 'aus_speicher' | 'kostenlos'

const SECRETARY_STATUS = z.enum(['known', 'partial', 'unknown', 'cache', 'free'])
/** Kostenstatus des Secretary in der Sprache von KnowledgeScout; jeder Wert ist benannt. */
export const KOSTENSTATUS_AUS_SECRETARY: Record<z.infer<typeof SECRETARY_STATUS>, VerbrauchKostenStatus> = {
  known: 'bekannt', partial: 'untergrenze', unknown: 'unbekannt', cache: 'aus_speicher', free: 'kostenlos',
}

/** Eine Zeile aus `requests` des Secretary (Block `usage` und Eintrag der Messwerte). */
export const SECRETARY_USAGE_ZEILE = z.object({
  purpose: z.string(),
  model: z.string(),
  unit: z.enum(['tokens', 'pages', 'seconds']),
  tokens: z.number().int().nonnegative(),
  prompt_tokens: z.number().int().nonnegative().nullable(),
  completion_tokens: z.number().int().nonnegative().nullable(),
  pages: z.number().int().nonnegative().optional(),
  seconds: z.number().nonnegative().optional(),
  cost: z.number().nonnegative().nullable(),
  failed: z.boolean().optional(),
})

/** Block `usage` des Secretary (Welle K3). */
export const SECRETARY_USAGE = z.object({
  total_tokens: z.number().int().nonnegative(),
  cost: z.number().nonnegative().nullable(),
  cost_status: SECRETARY_STATUS,
  from_cache: z.boolean(),
  process_id: z.string().min(1),
  requests: z.array(SECRETARY_USAGE_ZEILE),
})

/** Ein Modell-Aufruf des Secretary innerhalb eines Aufrufs von KnowledgeScout. */
export interface VerbrauchZeile {
  zweck: string
  modell: string
  einheit: 'tokens' | 'seiten' | 'sekunden'
  /** Menge in der Einheit: Tokens, Seiten oder Sekunden. */
  menge: number
  promptTokens: number | null
  completionTokens: number | null
  kostenUsd: number | null
  gescheitert: boolean
}

/** Ein Aufruf an den Secretary (eine Antwort oder ein Rueckruf). */
export interface VerbrauchAufruf {
  /** `process_id` des Secretary — derselbe wie am Eintrag in `request_metrics`. */
  prozessId: string
  zeit: string
  /** false = der Secretary hat keinen Block `usage` geliefert („ohne Angabe"). */
  angabe: boolean
  kostenStatus: VerbrauchKostenStatus | null
  kostenUsd: number | null
  tokens: number | null
  ausSpeicher: boolean | null
  zeilen: VerbrauchZeile[]
}

/** Zeile des Secretary → gespeicherte Zeile; wirft, wenn die Menge zur Einheit fehlt. */
export function zeileAusSecretary(z_: z.infer<typeof SECRETARY_USAGE_ZEILE>): VerbrauchZeile {
  const einheit = z_.unit === 'pages' ? 'seiten' : z_.unit === 'seconds' ? 'sekunden' : 'tokens'
  const menge = z_.unit === 'pages' ? z_.pages : z_.unit === 'seconds' ? z_.seconds : z_.tokens
  if (menge === undefined) throw new Error(`usage: Zeile mit unit "${z_.unit}" nennt keine Menge`)
  return {
    zweck: z_.purpose, modell: z_.model, einheit, menge,
    promptTokens: z_.prompt_tokens, completionTokens: z_.completion_tokens,
    kostenUsd: z_.cost, gescheitert: z_.failed === true,
  }
}

/**
 * Liest den Block `usage` aus einer Antwort oder einem Rueckruf des Secretary.
 *
 * @returns den Aufruf; `null`, wenn die Antwort keinen Block aus Welle K3
 *   traegt (aelterer Secretary). Ein Block mit unerwartetem Aufbau wirft — er wird nicht still
 *   zu „ohne Angabe".
 */
export function aufrufAusSecretary(antwort: unknown, zeit: string): VerbrauchAufruf | null {
  if (typeof antwort !== 'object' || antwort === null) return null
  const roh = (antwort as { usage?: unknown }).usage
  if (roh === undefined || roh === null) return null
  // Die Chat-Route traegt seit 10.11.2026 einen flachen Block eines einzelnen
  // Aufrufs. Ohne `process_id` ist es nicht der Block aus Welle K3: „ohne Angabe",
  // statt den aelteren Aufbau als Fehler zu verwerfen.
  if (typeof roh === 'object' && !('process_id' in roh)) return null
  const parsed = SECRETARY_USAGE.safeParse(roh)
  if (!parsed.success) {
    const stelle = parsed.error.issues[0]
    throw new Error(`usage des Secretary hat nicht den erwarteten Aufbau (${stelle?.path.join('.') || 'Wurzel'}: ${stelle?.message ?? 'unbekannt'})`)
  }
  const u = parsed.data
  return {
    prozessId: u.process_id, zeit, angabe: true,
    kostenStatus: KOSTENSTATUS_AUS_SECRETARY[u.cost_status], kostenUsd: u.cost, tokens: u.total_tokens,
    ausSpeicher: u.from_cache, zeilen: u.requests.map(zeileAusSecretary),
  }
}

/** Aufruf ohne Block des Secretary: keine Zahl, kein Status. */
export function aufrufOhneAngabe(prozessId: string, zeit: string): VerbrauchAufruf {
  return { prozessId, zeit, angabe: false, kostenStatus: null, kostenUsd: null, tokens: null, ausSpeicher: null, zeilen: [] }
}

export interface VerbrauchSumme {
  aufrufe: number
  /** Aufrufe ohne Block des Secretary. */
  ohneAngabe: number
  tokens: number
  seiten: number
  sekunden: number
  /** Summe der bekannten Betraege; `null`, wenn kein einziger Preis bekannt ist. */
  kostenUsd: number | null
  /** `untergrenze`, sobald ein Aufruf keinen (vollstaendigen) Preis oder keine Angabe hat. */
  kostenStatus: VerbrauchKostenStatus | null
  modelle: string[]
  /** true nur, wenn JEDER Aufruf aus dem Speicher kam. */
  ausSpeicher: boolean
  /**
   * Energie in Wh, obere Grenze, je Aufruf gerechnet (`energie.ts`): Speicher und Wege ohne
   * Modell 0; Aufrufe ohne Angabe fehlen — mit `ohneAngabe > 0` ist die Zahl eine Untergrenze.
   */
  energieWh: number
}

const FEST: ReadonlySet<VerbrauchKostenStatus> = new Set(['bekannt', 'aus_speicher', 'kostenlos'])

/** Summe ueber Aufrufe. Mischt nie: fehlt irgendwo ein Preis, ist der Betrag eine Untergrenze. */
export function summiereAufrufe(aufrufe: ReadonlyArray<VerbrauchAufruf>): VerbrauchSumme {
  const zeilen = aufrufe.flatMap((a) => a.zeilen)
  const menge = (e: VerbrauchZeile['einheit']) => zeilen.filter((z_) => z_.einheit === e).reduce((s, z_) => s + z_.menge, 0)
  const mitBetrag = aufrufe.filter((a) => a.kostenStatus === 'bekannt' || a.kostenStatus === 'untergrenze')
  const alleFest = aufrufe.length > 0 && aufrufe.every((a) => a.kostenStatus !== null && FEST.has(a.kostenStatus))
  const nurEin = (s: VerbrauchKostenStatus) => aufrufe.length > 0 && aufrufe.every((a) => a.kostenStatus === s)

  let kostenStatus: VerbrauchKostenStatus | null
  if (aufrufe.length === 0) kostenStatus = null
  else if (nurEin('aus_speicher')) kostenStatus = 'aus_speicher'
  else if (alleFest && mitBetrag.length === 0) kostenStatus = 'kostenlos'
  else if (alleFest) kostenStatus = 'bekannt'
  else if (mitBetrag.length === 0) kostenStatus = 'unbekannt'
  else kostenStatus = 'untergrenze'

  const betrag = mitBetrag.reduce((s, a) => s + (a.kostenUsd ?? 0), 0)
  return {
    aufrufe: aufrufe.length,
    ohneAngabe: aufrufe.filter((a) => !a.angabe).length,
    tokens: menge('tokens'), seiten: menge('seiten'), sekunden: menge('sekunden'),
    kostenUsd: kostenStatus === null || kostenStatus === 'unbekannt' ? null
      : kostenStatus === 'kostenlos' || kostenStatus === 'aus_speicher' ? 0
      : Math.round(betrag * 1e6) / 1e6,
    kostenStatus,
    modelle: [...new Set(zeilen.map((z_) => z_.modell).filter(Boolean))].sort(),
    ausSpeicher: nurEin('aus_speicher'),
    energieWh: aufrufeEnergieWh(aufrufe),
  }
}
