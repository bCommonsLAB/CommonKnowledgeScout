/**
 * @fileoverview Ergebnis eines Secretary-Auftrags auf dem Geraet abholen (Welle T2).
 *
 * Fuer Routen mit Auftrag (PDF, Mistral-OCR, Office): Der Secretary antwortet
 * mit 202 und einer Auftragsnummer. Das Geraet fragt den Status ab
 * (`GET /api/jobs/<id>`), bis der Auftrag fertig oder gescheitert ist. Einen
 * Rueckruf an das Geraet gibt es nicht; der Secretary erreicht es nicht.
 *
 * Mit Ticket (`ticket: true`) oeffnet der Abholschluessel nur diesen Auftrag.
 * Die Status-Antwort nennt in `abholung.teile` die Downloads, die es wirklich
 * gibt. Das Geraet holt jeden Teil einmal ganz und loescht den Auftrag dann
 * (`DELETE /api/jobs/<id>`). Hat der Secretary nach dem Abholen schon selbst
 * geloescht (`loeschen_nach_abholen`), antwortet er dort mit 401; auch das
 * steht im Ergebnis.
 *
 * Mit eigenem Secretary (Dienst-Schluessel) gibt es keinen Block `abholung`
 * und kein Loeschen fuer das Geraet (`DELETE` nimmt nur Ticket-Auftraege).
 */
import { secretaryAdresse, secretaryFehlerAus, SecretaryGeraetFehler } from './secretary-geraet-anfrage'

export interface WartenOptionen {
  /** Abstand zwischen zwei Abfragen. */
  intervallMs: number
  /** Laengstens so lange warten, dann laut abbrechen. */
  hoechstensMs: number
  /** Nur fuer Tests ersetzbar. */
  schlafen: (ms: number) => Promise<void>
}

export const WARTEN_VORGABE: WartenOptionen = {
  intervallMs: 3_000,
  hoechstensMs: 3 * 60 * 60 * 1000,
  schlafen: (ms) => new Promise((fertig) => setTimeout(fertig, ms)),
}

export interface AbholEingaben {
  basis: string
  secretaryJobId: string
  /** `X-Secretary-Job-Key` (Ticket) oder die Kopfzeilen des eigenen Secretary. */
  kopf: Record<string, string>
  ticket: boolean
  warten?: Partial<WartenOptionen>
  onProgress?: (prozent: number, meldung: string) => void
}

export interface AbgeholterTeil {
  pfad: string
  typ: string
  inhalt: Uint8Array
}

/** Was mit dem Auftrag beim Secretary nach dem Abholen geschah. */
export type Loeschung =
  | { art: 'vom-geraet-geloescht' }
  | { art: 'vom-secretary-geloescht' }
  | { art: 'nicht-geloescht'; status: number }
  | { art: 'nicht-vorgesehen' }

export interface AbholErgebnis {
  daten: Record<string, unknown>
  teile: AbgeholterTeil[]
  loeschung: Loeschung
}

export type AuftragsStand =
  | { gefunden: false }
  | { gefunden: true; status: string; daten: Record<string, unknown>; teile: string[] }

/** Ein Statusabruf; `gefunden: false` bei 404 oder (Ticket) unbekanntem Abholschluessel. */
export async function auftragsStand(e: Pick<AbholEingaben, 'basis' | 'secretaryJobId' | 'kopf' | 'ticket'>): Promise<AuftragsStand> {
  const url = secretaryAdresse(e.basis, `/api/jobs/${e.secretaryJobId}`)
  let antwort: Response
  try {
    antwort = await fetch(url, { headers: e.kopf, cache: 'no-store', signal: AbortSignal.timeout(30_000) })
  } catch (error) {
    throw new Error(`Secretary nicht erreichbar beim Abfragen von Auftrag ${e.secretaryJobId}: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (antwort.status === 404 || (e.ticket && antwort.status === 401)) return { gefunden: false }
  if (!antwort.ok) throw await secretaryFehlerAus(antwort, `Status von Auftrag ${e.secretaryJobId}`)
  const roh = (await antwort.json().catch(() => null)) as { data?: unknown; abholung?: { teile?: unknown } } | null
  const daten = roh?.data
  const status = (daten as { status?: unknown } | undefined)?.status
  if (daten === null || typeof daten !== 'object' || typeof status !== 'string') {
    throw new Error(`Secretary nennt für Auftrag ${e.secretaryJobId} keinen Status.`)
  }
  const teile = roh?.abholung?.teile
  if (teile !== undefined && (!Array.isArray(teile) || !teile.every((t) => typeof t === 'string'))) {
    throw new Error(`Secretary nennt für Auftrag ${e.secretaryJobId} die Teile zum Abholen in unbekannter Form.`)
  }
  return { gefunden: true, status, daten: daten as Record<string, unknown>, teile: (teile as string[] | undefined) ?? [] }
}

async function teilHolen(e: AbholEingaben, pfad: string): Promise<AbgeholterTeil> {
  const antwort = await fetch(secretaryAdresse(e.basis, pfad), { headers: e.kopf, cache: 'no-store' })
  if (!antwort.ok) throw await secretaryFehlerAus(antwort, `Abholen von ${pfad}`)
  return { pfad, typ: antwort.headers.get('content-type') ?? 'application/octet-stream', inhalt: new Uint8Array(await antwort.arrayBuffer()) }
}

async function loeschen(e: AbholEingaben): Promise<Loeschung> {
  if (!e.ticket) return { art: 'nicht-vorgesehen' }
  const antwort = await fetch(secretaryAdresse(e.basis, `/api/jobs/${e.secretaryJobId}`), { method: 'DELETE', headers: e.kopf })
  if (antwort.ok) return { art: 'vom-geraet-geloescht' }
  if (antwort.status === 401) return { art: 'vom-secretary-geloescht' }
  // Das Ergebnis ist schon da; der Secretary raeumt nach seiner Abholfrist selbst auf.
  console.warn('[Secretary vom Geraet] Auftrag nach dem Abholen nicht geloescht', { secretaryJobId: e.secretaryJobId, status: antwort.status })
  return { art: 'nicht-geloescht', status: antwort.status }
}

function fortschritt(daten: Record<string, unknown>): { prozent: number; meldung: string } {
  const p = (daten.progress ?? {}) as { percent?: unknown; message?: unknown }
  return { prozent: typeof p.percent === 'number' ? p.percent : 0, meldung: typeof p.message === 'string' ? p.message : '' }
}

function fehlerDesAuftrags(daten: Record<string, unknown>): string {
  const f = daten.error as { message?: unknown; code?: unknown } | undefined
  return [f?.code, f?.message].filter((t): t is string => typeof t === 'string').join(': ') || 'ohne Angabe'
}

/** Wartet auf das Ende, holt alle Teile, loescht (Ticket). Wirft bei Abbruch, Zeitueberschreitung, Fehler. */
export async function auftragAbholen(e: AbholEingaben): Promise<AbholErgebnis> {
  const w: WartenOptionen = { ...WARTEN_VORGABE, ...e.warten }
  const ende = Date.now() + w.hoechstensMs
  for (;;) {
    const stand = await auftragsStand(e)
    if (!stand.gefunden) {
      throw new SecretaryGeraetFehler(404, null, `Auftrag ${e.secretaryJobId} ist beim Secretary nicht (mehr) da.`)
    }
    switch (stand.status) {
      case 'pending':
      case 'processing': {
        const f = fortschritt(stand.daten)
        e.onProgress?.(f.prozent, f.meldung)
        if (Date.now() + w.intervallMs > ende) {
          throw new Error(`Auftrag ${e.secretaryJobId} ist beim Secretary nach ${Math.round(w.hoechstensMs / 60_000)} Minuten nicht fertig; abgebrochen.`)
        }
        await w.schlafen(w.intervallMs)
        continue
      }
      case 'completed': {
        const teile: AbgeholterTeil[] = []
        for (const pfad of stand.teile) teile.push(await teilHolen(e, pfad))
        return { daten: stand.daten, teile, loeschung: await loeschen(e) }
      }
      case 'failed': {
        await loeschen(e)
        throw new SecretaryGeraetFehler(200, 'JOB_FAILED', `Auftrag ${e.secretaryJobId} ist beim Secretary gescheitert: ${fehlerDesAuftrags(stand.daten)}`)
      }
      default:
        throw new Error(`Unbekannter Status des Secretary-Auftrags ${e.secretaryJobId}: ${stand.status}`)
    }
  }
}
