/**
 * @fileoverview Aufrufe der App an die Fern-Route einer Web-Instanz (Welle O4).
 *
 * Einziger Ort, an dem der Geraete-Schluessel die App verlaesst: als
 * `Authorization`-Kopf an `<adresse>/api/geraete/fern`. Ins Protokoll kommen
 * Aufruf, Adresse und Ergebnis, nie der Schluessel.
 *
 * Jeder Fehlschlag kommt mit Grund zurueck; die App weicht nie still auf
 * lokale Daten aus:
 * - `nicht-verbunden`: kein Schluessel auf diesem Geraet,
 * - `abgelehnt`: die Web-Instanz kennt den Schluessel nicht (mehr) — widerrufen,
 * - `kein-zugriff`: Schluessel gilt, aber die Person darf diese Library dort
 *   nicht (mehr) lesen (Welle H2) oder darin nicht schreiben (Welle H3),
 * - `nicht-erreichbar`: keine Antwort (Netz, Adresse, Zeitueberschreitung),
 * - `fehler`: Antwort, aber kein brauchbares Ergebnis.
 */
import 'server-only'
import { fernText } from '@/lib/geraete/fern-daten'
import { holeGeraeteBruecke } from './geraete-bruecke'
import { leseVerbindung, type GespeicherteVerbindung } from './verbindung-ablage'

export type FernGrund = 'nicht-verbunden' | 'abgelehnt' | 'kein-zugriff' | 'nicht-erreichbar' | 'fehler'

export type FernErgebnis =
  | { ok: true; adresse: string; daten: unknown }
  | { ok: false; grund: FernGrund; meldung: string; adresse?: string }

/** Wie lange die App auf eine Antwort der Web-Instanz wartet. */
export const FERN_ZEITLIMIT_MS = 15_000

/** Die gespeicherte Verbindung oder `null`, wenn diese Instanz keine Bruecke hat oder nicht verbunden ist. */
export async function aktuelleVerbindung(): Promise<GespeicherteVerbindung | null> {
  const bruecke = holeGeraeteBruecke()
  return bruecke ? leseVerbindung(bruecke) : null
}

/** Schickt einen Aufruf mit einer bestimmten Verbindung (auch beim Trennen). */
export async function fernAufrufMit(verbindung: GespeicherteVerbindung, aufruf: string, argumente?: unknown): Promise<FernErgebnis> {
  const { adresse } = verbindung
  let antwort: Response
  try {
    antwort = await fetch(`${adresse}/api/geraete/fern`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${verbindung.schluessel}` },
      body: fernText({ aufruf, argumente: argumente ?? null }),
      signal: AbortSignal.timeout(FERN_ZEITLIMIT_MS),
      cache: 'no-store',
    })
  } catch (error) {
    console.warn('[Verbindung] Web-Instanz nicht erreichbar', { aufruf, adresse, fehler: error instanceof Error ? error.name : 'unbekannt' })
    return { ok: false, grund: 'nicht-erreichbar', adresse, meldung: `Die Web-Instanz ${adresse} ist gerade nicht erreichbar.` }
  }
  if (antwort.status === 401) {
    console.warn('[Verbindung] Web-Instanz lehnt das Geraet ab', { aufruf, adresse })
    return {
      ok: false, grund: 'abgelehnt', adresse,
      meldung: `Dieses Gerät ist an der Web-Instanz ${adresse} nicht mehr zugelassen. Bitte trennen und neu verbinden.`,
    }
  }
  const daten: unknown = await antwort.json().catch(() => null)
  if (antwort.status === 403) {
    const meldung = (daten as { meldung?: unknown } | null)?.meldung
    console.warn('[Verbindung] Web-Instanz verweigert den Zugriff', { aufruf, adresse })
    return {
      ok: false, grund: 'kein-zugriff', adresse,
      meldung: typeof meldung === 'string' ? meldung : 'Die Web-Instanz verweigert den Zugriff auf diese Library.',
    }
  }
  if (!antwort.ok || daten === null) {
    console.warn('[Verbindung] Aufruf gescheitert', { aufruf, adresse, status: antwort.status })
    // Bei 400 nennt die Web-Instanz den Grund (falsche Argumente, fremder Eintrag); er geht mit.
    const grund = (daten as { meldung?: unknown } | null)?.meldung
    const zusatz = antwort.status === 400 && typeof grund === 'string' ? ` ${grund}` : ''
    return { ok: false, grund: 'fehler', adresse, meldung: `Die Web-Instanz hat den Aufruf nicht beantwortet (Status ${antwort.status}).${zusatz}` }
  }
  return { ok: true, adresse, daten }
}

/** Schickt einen Aufruf mit der gespeicherten Verbindung. */
export async function fernAufruf(aufruf: string, argumente?: unknown): Promise<FernErgebnis> {
  const verbindung = await aktuelleVerbindung()
  if (!verbindung) return { ok: false, grund: 'nicht-verbunden', meldung: 'Diese App ist mit keiner Web-Instanz verbunden.' }
  return fernAufrufMit(verbindung, aufruf, argumente)
}
