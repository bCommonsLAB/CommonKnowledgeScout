/**
 * @fileoverview Schmaler Client fuer die HTTP-Schnittstelle von Ollama (Tests A und C).
 *
 * @description
 * Drei Aufrufe: installierte Modelle (`/api/tags`), Chat mit JSON-Schema als
 * Antwortformat (`/api/chat`) und Einbettungen (`/api/embed`). Jeder Aufruf
 * meldet Dauer und Token-Zahlen, wie Ollama sie liefert.
 *
 * Kein stilles Abschneiden: Ollama kuerzt eine Eingabe, die laenger als das
 * Kontextfenster (`num_ctx`) ist, ohne Fehlermeldung, und bricht eine Antwort
 * ab, sobald Eingabe plus Antwort (inkl. Denk-Token) das Fenster fuellen.
 * `chatJson` meldet beides als `abgeschnitten` — die Aufrufer werten es als
 * Fehlschlag, nicht als Ergebnis.
 *
 * Gehoert zum Test der lokalen Modelle (scripts/lokal-modelle/), nicht zum
 * Produktionspfad; der laeuft weiter ueber den Secretary Service.
 */

import { chatGestreamt } from './ollama-chat-stream'

export interface OllamaNachricht {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface OllamaMessung {
  /** Gesamtdauer laut Ollama, inkl. Laden des Modells (ms). */
  dauerMs: number
  /** Davon Laden des Modells in den Speicher (ms). */
  ladenMs: number
  eingabeToken: number
  ausgabeToken: number
  /** Ausgabe-Token je Sekunde (Erzeugung ohne Eingabe-Verarbeitung). */
  tokenProSekunde: number
}

export interface OllamaChatErgebnis {
  inhalt: string
  messung: OllamaMessung
  /** true, wenn die Eingabe das Kontextfenster erreicht hat und vermutlich gekuerzt wurde. */
  abgeschnitten: boolean
}

export interface OllamaChatOptionen {
  modell: string
  nachrichten: OllamaNachricht[]
  /** JSON-Schema als Objekt (strukturierte Ausgabe) oder `'json'` (nur JSON-Modus). */
  format: Record<string, unknown> | 'json'
  /** Kontextfenster in Token (`num_ctx`). Pflicht: Ollamas Grundwert ist klein. */
  kontext: number
  temperatur: number
  /** Zeitlimit je Aufruf in ms. */
  zeitlimitMs: number
  /**
   * Denkmodus (z. B. Qwen3): true/false wird als `think` geschickt;
   * undefined schickt nichts, dann gilt die Vorgabe des Modells.
   */
  denken?: boolean
}

export interface OllamaRohantwort {
  message?: { content?: unknown }
  total_duration?: number
  load_duration?: number
  prompt_eval_count?: number
  eval_count?: number
  eval_duration?: number
  /** `length`, wenn Ollama die Antwort abbrach, weil das Fenster voll war. */
  done_reason?: unknown
  error?: unknown
}

function nsZuMs(ns: number | undefined): number {
  return typeof ns === 'number' ? Math.round(ns / 1e6) : 0
}

async function postJson(basisUrl: string, pfad: string, body: unknown, zeitlimitMs: number): Promise<unknown> {
  const url = `${basisUrl.replace(/\/+$/, '')}${pfad}`
  let antwort: Response
  try {
    antwort = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(zeitlimitMs),
    })
  } catch (err) {
    throw new Error(`Ollama unter ${url} nicht erreichbar: ${err instanceof Error ? err.message : String(err)}`)
  }
  const text = await antwort.text()
  if (!antwort.ok) throw new Error(`Ollama ${pfad} antwortet ${antwort.status}: ${text.slice(0, 400)}`)
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new Error(`Ollama ${pfad} lieferte kein JSON: ${text.slice(0, 200)}`)
  }
}

/** Namen der installierten Modelle (`ollama list`). */
export async function installierteModelle(basisUrl: string): Promise<string[]> {
  const url = `${basisUrl.replace(/\/+$/, '')}/api/tags`
  let antwort: Response
  try {
    antwort = await fetch(url, { signal: AbortSignal.timeout(10_000) })
  } catch (err) {
    throw new Error(`Ollama unter ${url} nicht erreichbar: ${err instanceof Error ? err.message : String(err)}`)
  }
  if (!antwort.ok) throw new Error(`Ollama /api/tags antwortet ${antwort.status}`)
  const daten = (await antwort.json()) as { models?: Array<{ name?: unknown }> }
  return (daten.models ?? []).map((m) => (typeof m.name === 'string' ? m.name : '')).filter(Boolean)
}

/**
 * Prueft, dass alle verlangten Modelle installiert sind. Ollama nennt Modelle
 * ohne Tag als `<name>:latest`; beide Schreibweisen zaehlen.
 */
export async function pruefeModelle(basisUrl: string, modelle: string[]): Promise<void> {
  const vorhanden = new Set(await installierteModelle(basisUrl))
  const fehlend = modelle.filter((m) => !vorhanden.has(m) && !vorhanden.has(`${m}:latest`))
  if (fehlend.length > 0) {
    throw new Error(`In Ollama nicht installiert: ${fehlend.join(', ')} — zuerst \`ollama pull <modell>\``)
  }
}

export async function chatJson(basisUrl: string, opt: OllamaChatOptionen): Promise<OllamaChatErgebnis> {
  const roh = await chatGestreamt(
    basisUrl,
    {
      model: opt.modell,
      messages: opt.nachrichten,
      format: opt.format,
      options: { temperature: opt.temperatur, num_ctx: opt.kontext },
      ...(opt.denken === undefined ? {} : { think: opt.denken }),
    },
    opt.zeitlimitMs,
  )
  const inhalt = roh.message?.content
  if (typeof inhalt !== 'string') throw new Error('Ollama-Antwort ohne message.content')
  const eingabeToken = roh.prompt_eval_count ?? 0
  const ausgabeToken = roh.eval_count ?? 0
  const erzeugungMs = nsZuMs(roh.eval_duration)
  return {
    inhalt,
    messung: {
      dauerMs: nsZuMs(roh.total_duration),
      ladenMs: nsZuMs(roh.load_duration),
      eingabeToken,
      ausgabeToken,
      tokenProSekunde: erzeugungMs > 0 ? Math.round((ausgabeToken / erzeugungMs) * 10000) / 10 : 0,
    },
    // Eingabe gekuerzt (Fenster fast erreicht) oder Antwort abgebrochen (done_reason).
    abgeschnitten: eingabeToken >= opt.kontext - 8 || roh.done_reason === 'length',
  }
}

/** Einbettungen fuer mehrere Texte in einem Aufruf. */
export async function einbetten(basisUrl: string, modell: string, texte: string[], zeitlimitMs: number): Promise<number[][]> {
  const roh = (await postJson(basisUrl, '/api/embed', { model: modell, input: texte, truncate: false }, zeitlimitMs)) as {
    embeddings?: unknown
    error?: unknown
  }
  if (roh.error !== undefined) throw new Error(`Ollama-Fehler beim Einbetten: ${String(roh.error)}`)
  const vektoren = roh.embeddings
  if (!Array.isArray(vektoren) || vektoren.length !== texte.length) {
    throw new Error(`Ollama lieferte ${Array.isArray(vektoren) ? vektoren.length : 'keine'} Vektoren fuer ${texte.length} Texte`)
  }
  return vektoren as number[][]
}

/**
 * Grobe Token-Schaetzung fuer deutschen Text (~3 Zeichen je Token, bewusst
 * vorsichtig). Dient nur dazu, zu lange Eingaben VOR dem Aufruf zu erkennen.
 */
export function schaetzeToken(text: string): number {
  return Math.ceil(text.length / 3)
}
