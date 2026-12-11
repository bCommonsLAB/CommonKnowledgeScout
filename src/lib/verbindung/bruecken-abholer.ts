/**
 * @fileoverview Abholer der Bruecke ueber das Geraet (Welle H6, B4).
 *
 * Laeuft im Next-Prozess der Desktop-App, nur mit Geraete-Bruecke und
 * gespeicherter Verbindung (Start in `src/instrumentation.ts`, neben dem
 * Jobs-Worker). Eine ausgehende Abfrage, keine offene Route auf dem Geraet:
 * 1. `POST <web>/api/geraete/bruecke/abholen` mit dem Geraete-Schluessel und
 *    den Buero-Libraries, deren Ordner hier gewaehlt und geprueft ist
 *    (Herzschlag). Die Web-Instanz haelt die Anfrage bis rund 25 s offen.
 * 2. Kommt ein Auftrag: ausfuehren (`bruecken-ausfuehrung.ts`) und das
 *    Ergebnis an `.../bruecke/antwort` schicken.
 *
 * Wenige Auftraege gleichzeitig (`GLEICHZEITIG` Schleifen). Ins Protokoll
 * kommen Auftrags-Kennung, Werkzeug und Stand, nie Schluessel, Argumente
 * oder Ergebnisse.
 */
import 'server-only'
import type { AbgeholterAuftrag } from '@/lib/geraete/bruecke-auftrag'
import { fuehreAuftragAus } from './bruecken-ausfuehrung'
import { gemerkteLibraries } from './datenort-merken'
import { aktuelleVerbindung } from './fern-client'
import { holeGeraeteBruecke } from './geraete-bruecke'
import { dateienHier } from './helfer-ordner'

export const GLEICHZEITIG = 2
/** Laenger als das Warten der Web-Instanz (25 s). */
export const ABHOLEN_ZEITLIMIT_MS = 35_000
export const ANTWORT_ZEITLIMIT_MS = 60_000

/** Was eine Runde ergab; die Schleife waehlt danach die Pause. */
export type Runde = 'ohne-verbindung' | 'leer' | 'erledigt' | 'abgelehnt' | 'nicht-erreichbar' | 'fehler'

export const PAUSE_MS: Readonly<Record<Runde, number>> = {
  'ohne-verbindung': 30_000,
  leer: 0,
  erledigt: 0,
  abgelehnt: 5 * 60_000,
  'nicht-erreichbar': 15_000,
  fehler: 60_000,
}

async function senden(url: string, schluessel: string, inhalt: unknown, zeitlimitMs: number): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${schluessel}` },
    body: JSON.stringify(inhalt),
    signal: AbortSignal.timeout(zeitlimitMs),
    cache: 'no-store',
  })
}

/** Buero-Libraries, deren Ordner auf diesem Rechner gewaehlt und geprueft ist. */
async function bedienteLibraries(): Promise<string[]> {
  return ((await gemerkteLibraries())?.libraries ?? []).filter(dateienHier).map((l) => l.id)
}

/** Eine Runde: abholen, ggf. ausfuehren und antworten. */
export async function einmalAbholen(): Promise<Runde> {
  const verbindung = await aktuelleVerbindung()
  if (!verbindung) return 'ohne-verbindung'
  const { adresse, schluessel } = verbindung
  let antwort: Response
  try {
    antwort = await senden(`${adresse}/api/geraete/bruecke/abholen`, schluessel, { libraries: await bedienteLibraries() }, ABHOLEN_ZEITLIMIT_MS)
  } catch (error) {
    console.warn('[Bruecke] Web-Instanz nicht erreichbar', { adresse, fehler: error instanceof Error ? error.name : 'unbekannt' })
    return 'nicht-erreichbar'
  }
  if (antwort.status === 401) {
    console.warn('[Bruecke] Web-Instanz lehnt das Geraet ab', { adresse })
    return 'abgelehnt'
  }
  if (!antwort.ok) {
    console.warn('[Bruecke] Abholen gescheitert', { adresse, status: antwort.status })
    return 'fehler'
  }
  const { auftrag } = (await antwort.json()) as { auftrag?: AbgeholterAuftrag | null }
  if (!auftrag) return 'leer'
  const ergebnis = await fuehreAuftragAus(auftrag)
  try {
    const r = await senden(`${adresse}/api/geraete/bruecke/antwort`, schluessel, { auftragId: auftrag.auftragId, ergebnis }, ANTWORT_ZEITLIMIT_MS)
    console.info('[Bruecke] Auftrag beantwortet', { auftrag: auftrag.auftragId, werkzeug: auftrag.werkzeug, fehler: ergebnis.isError === true, status: r.status })
  } catch (error) {
    console.warn('[Bruecke] Antwort nicht zugestellt', { auftrag: auftrag.auftragId, fehler: error instanceof Error ? error.name : 'unbekannt' })
    return 'nicht-erreichbar'
  }
  return 'erledigt'
}

const schlafen = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

async function schleife(nummer: number): Promise<never> {
  for (;;) {
    let runde: Runde
    try {
      runde = await einmalAbholen()
    } catch (error) {
      console.error('[Bruecke] Runde gescheitert', { schleife: nummer, fehler: error instanceof Error ? error.message : String(error) })
      runde = 'fehler'
    }
    if (PAUSE_MS[runde] > 0) await schlafen(PAUSE_MS[runde])
  }
}

const GESTARTET = '__ksBrueckenAbholer__'

/**
 * Startet die Schleifen einmal je Prozess. Ohne Geraete-Bruecke (Web-Instanz,
 * Development ohne Electron) startet nichts: Dort gibt es nichts abzuholen.
 */
export function starteBrueckenAbholer(): boolean {
  if (!holeGeraeteBruecke()) return false
  const g = globalThis as Record<string, unknown>
  if (g[GESTARTET]) return true
  g[GESTARTET] = true
  for (let i = 0; i < GLEICHZEITIG; i++) void schleife(i)
  console.info('[Bruecke] Abholer gestartet', { gleichzeitig: GLEICHZEITIG })
  return true
}
