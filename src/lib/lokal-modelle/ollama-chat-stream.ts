/**
 * @fileoverview Gestreamter Chat-Aufruf an Ollama (Tests A und C, nicht Produktionspfad).
 */

import type { OllamaRohantwort } from './ollama-client'

/**
 * Chat mit `stream: true`. Ohne Streaming schickt Ollama die Kopfzeilen erst
 * nach der fertigen Antwort; Node (undici) bricht aber nach 300 s ohne
 * Kopfzeilen mit „fetch failed" ab — ein denkendes Modell braucht laenger.
 * Gestreamt kommen die Kopfzeilen sofort; Inhalt wird aus den NDJSON-Zeilen
 * zusammengesetzt, die Messwerte stehen in der letzten Zeile (`done: true`).
 */
export async function chatGestreamt(basisUrl: string, body: Record<string, unknown>, zeitlimitMs: number): Promise<OllamaRohantwort> {
  const url = `${basisUrl.replace(/\/+$/, '')}/api/chat`
  let antwort: Response
  try {
    antwort = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, stream: true }),
      signal: AbortSignal.timeout(zeitlimitMs),
    })
  } catch (err) {
    throw new Error(`Ollama unter ${url} nicht erreichbar: ${err instanceof Error ? err.message : String(err)}`)
  }
  if (!antwort.ok || !antwort.body) throw new Error(`Ollama /api/chat antwortet ${antwort.status}: ${(await antwort.text()).slice(0, 400)}`)
  const leser = antwort.body.pipeThrough(new TextDecoderStream()).getReader()
  let puffer = ''
  let inhalt = ''
  let letzte: OllamaRohantwort | null = null
  const zeileVerarbeiten = (zeile: string) => {
    if (!zeile.trim()) return
    let stueck: OllamaRohantwort & { done?: unknown }
    try {
      stueck = JSON.parse(zeile) as OllamaRohantwort & { done?: unknown }
    } catch {
      throw new Error(`Ollama /api/chat lieferte eine Zeile ohne JSON: ${zeile.slice(0, 200)}`)
    }
    if (stueck.error !== undefined) throw new Error(`Ollama-Fehler: ${String(stueck.error)}`)
    if (typeof stueck.message?.content === 'string') inhalt += stueck.message.content
    if (stueck.done === true) letzte = stueck
  }
  for (;;) {
    const { value, done } = await leser.read()
    if (done) break
    puffer += value
    const zeilen = puffer.split('\n')
    puffer = zeilen.pop() ?? ''
    zeilen.forEach(zeileVerarbeiten)
  }
  zeileVerarbeiten(puffer)
  if (!letzte) throw new Error('Ollama /api/chat: Strom endete ohne Abschlusszeile (done: true)')
  return { ...(letzte as OllamaRohantwort), message: { content: inhalt } }
}
