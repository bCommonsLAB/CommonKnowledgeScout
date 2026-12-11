/**
 * @fileoverview Auftraege der Bruecke ueber das Geraet: einstellen, abholen, beantworten (Welle H6, B1).
 *
 * Die Web-Instanz stellt einen Auftrag fuer genau ein Geraet ein (Weiche,
 * `src/lib/mcp/geraete-weiche.ts`) und wartet auf das Ergebnis. Das Geraet
 * holt ihn ueber eine ausgehende Abfrage ab (Long-Poll) und liefert das
 * Ergebnis zurueck (`bruecke-routen.ts`). Nach E22 erreicht der
 * Geraete-Schluessel dabei nur Auftraege an genau dieses Geraet.
 *
 * Grenzen statt Kuerzung: Ein Ergebnis ueber `MAX_ERGEBNIS_BYTES` wird nicht
 * gekuerzt, sondern als Fehler mit Groesse beantwortet.
 */
import 'server-only'
import { randomBytes } from 'node:crypto'
import { brueckenAuftraege, type BrueckenAuftrag } from '@/lib/repositories/bruecken-auftraege-repo'

/** So lange haelt das Abholen eine Anfrage offen, wenn nichts wartet. */
export const ABHOLEN_WARTEN_MS = 25_000
/** Abstand der Nachfragen in der Datenbank waehrend des Wartens. */
export const ABHOLEN_TAKT_MS = 1_000
/** So lange gilt ein Auftrag; danach holt ihn kein Geraet mehr ab. */
export const AUFTRAG_GUELTIG_MS = 60_000
/** Danach entfernt die Datenbank den Eintrag (TTL). */
export const AUFTRAG_LOESCHEN_NACH_MS = 60 * 60_000
/** Groesstes Ergebnis eines Auftrags als JSON-Text (Binaerlesen bis 6 MB als base64 passt). */
export const MAX_ERGEBNIS_BYTES = 10 * 1024 * 1024
/** Ein Geraet gilt als online, wenn es in diesem Fenster abgeholt hat. */
export const ONLINE_FENSTER_MS = 60_000

/** Was das Geraet beim Abholen bekommt. */
export interface AbgeholterAuftrag {
  auftragId: string
  libraryId: string
  werkzeug: string
  argumente: Record<string, unknown>
}

export interface NeuerAuftrag {
  geraetKennung: string
  userEmail: string
  libraryId: string
  werkzeug: string
  argumente: Record<string, unknown>
}

/** Zeitlimit der Weiche abgelaufen; der Auftrag ist aufgegeben. */
export class AuftragZeitlimit extends Error {
  constructor(readonly auftragId: string, sekunden: number) {
    super(
      `Das Gerät hat in ${sekunden} s nicht geantwortet (Auftrag ${auftragId}). ` +
        'Läuft die Desktop-App, ist sie verbunden und wach? Der Auftrag ist aufgegeben.',
    )
    this.name = 'AuftragZeitlimit'
  }
}

const schlafen = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export function megabyte(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** Stellt den Auftrag ein und gibt seine Kennung zurueck. */
export async function auftragEinstellen(neu: NeuerAuftrag, jetzt = new Date()): Promise<string> {
  const auftragId = randomBytes(12).toString('hex')
  const auftrag: BrueckenAuftrag = {
    auftragId, geraetKennung: neu.geraetKennung, userEmail: neu.userEmail, libraryId: neu.libraryId,
    werkzeug: neu.werkzeug, argumenteText: JSON.stringify(neu.argumente), zustand: 'wartend', ergebnisText: null,
    angelegtAm: jetzt, abgeholtAm: null, fertigAm: null,
    ablaufAm: new Date(jetzt.getTime() + AUFTRAG_GUELTIG_MS),
    loeschenAm: new Date(jetzt.getTime() + AUFTRAG_LOESCHEN_NACH_MS),
  }
  await (await brueckenAuftraege()).einstellen(auftrag)
  return auftragId
}

/**
 * Wartet auf das Ergebnis (JSON-Text). Nach dem Zeitlimit wird der Auftrag
 * aufgegeben und `AuftragZeitlimit` geworfen; ein spaeteres Ergebnis zaehlt nicht.
 */
export async function aufAntwortWarten(auftragId: string, zeitlimitMs: number, taktMs = 500): Promise<string> {
  const speicher = await brueckenAuftraege()
  const ende = Date.now() + zeitlimitMs
  for (;;) {
    const auftrag = await speicher.lesen(auftragId)
    if (!auftrag) throw new Error(`Auftrag ${auftragId} ist an der Web-Instanz verschwunden.`)
    if (auftrag.zustand === 'fertig' && auftrag.ergebnisText !== null) return auftrag.ergebnisText
    if (auftrag.zustand === 'abgelaufen') throw new AuftragZeitlimit(auftragId, Math.round(zeitlimitMs / 1000))
    if (Date.now() >= ende) {
      await speicher.aufgeben(auftragId, new Date())
      throw new AuftragZeitlimit(auftragId, Math.round(zeitlimitMs / 1000))
    }
    await schlafen(taktMs)
  }
}

/**
 * Long-Poll: holt hoechstens einen Auftrag dieses Geraets ab. Wartet bis
 * `wartenMs`, solange die Anfrage offen ist; sonst `null`.
 */
export async function auftragAbholen(
  geraetKennung: string,
  optionen: { wartenMs?: number; taktMs?: number; signal?: AbortSignal } = {},
): Promise<AbgeholterAuftrag | null> {
  const speicher = await brueckenAuftraege()
  const ende = Date.now() + (optionen.wartenMs ?? ABHOLEN_WARTEN_MS)
  for (;;) {
    const auftrag = await speicher.abholen(geraetKennung, new Date())
    if (auftrag) {
      return {
        auftragId: auftrag.auftragId, libraryId: auftrag.libraryId, werkzeug: auftrag.werkzeug,
        argumente: JSON.parse(auftrag.argumenteText) as Record<string, unknown>,
      }
    }
    if (Date.now() >= ende || optionen.signal?.aborted) return null
    await schlafen(optionen.taktMs ?? ABHOLEN_TAKT_MS)
  }
}

/** Ist dieser Herzschlag frisch genug, um das Geraet online zu nennen? */
export function istOnline(letzterKontakt: Date, jetzt = new Date()): boolean {
  return jetzt.getTime() - letzterKontakt.getTime() <= ONLINE_FENSTER_MS
}
