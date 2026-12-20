/**
 * @fileoverview Ablage und Anzeige des Originals in `job_status` (Welle Q2-Sichtbarkeit).
 *
 * @description
 * Befund vor der Abnahme Q2 (20.12.2026): Ob der Ingest ein PDF in den
 * Web-Speicher geladen hat, stand nur im Log-Puffer. Der Ingest schreibt jetzt
 * drei Ereignisse (`src/lib/ingestion/originale-ereignisse.ts`); diese Datei
 * fasst sie zum Feld `originale` zusammen und nennt die Befunde:
 *
 * - jeder Befund der Entscheidung (process_only + copy, link ohne Adresse),
 * - ein PDF, das hochgeladen werden SOLLTE und es nicht wurde
 *   (`kein_web_speicher`, `nicht_gefunden`, `fehler`).
 *
 * Gewollte Ergebnisse (`ablage_regel`, `bestandsregel`, `kein_pdf`,
 * zurueckgehaltene Anhaenge) sind kein Befund; sie stehen im Feld.
 * Reine Funktionen.
 *
 * @module mcp
 */

import type { JobEreignis } from './job-ereignisse'

export interface OriginaleImJob {
  /** Geltende Werte mit Herkunft, z. B. „process_only (library)“. */
  storage: string | null
  display: string | null
  freigabe: string | null
  kopieInWebSpeicher: boolean | null
  seitenbilderInWebSpeicher: boolean | null
  linkZumOriginal: string | null
  /** Original-PDF: hochgeladen ja/nein mit Grund; null ohne Ereignis. */
  pdf: { hochgeladen: boolean; grund: string; warum?: string[]; adresse?: string; meldung?: string } | null
  /** Anhaenge, die nicht in den Web-Speicher gingen. */
  anhaengeZurueckgehalten: string[]
}

/** Gruende, bei denen ein gewolltes Hochladen nicht stattfand — Befund. */
const PDF_BEFUND_GRUENDE: Record<string, string> = {
  kein_web_speicher: 'kein Web-Speicher eingerichtet oder Container fehlt',
  nicht_gefunden: 'Quelldatei nicht gefunden',
  fehler: 'Upload fehlgeschlagen',
}

function letztes(ereignisse: readonly JobEreignis[], name: string): JobEreignis | undefined {
  return [...ereignisse].reverse().find((e) => e.name === name)
}

function text(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : null
}

function flag(v: unknown): boolean | null {
  return typeof v === 'boolean' ? v : null
}

function texte(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
}

function mitHerkunft(wert: unknown, herkunft: unknown): string | null {
  const w = text(wert)
  if (!w) return null
  return text(herkunft) ? `${w} (${String(herkunft)})` : w
}

/** Zusammenfassung oder null, wenn der Job keines der Ereignisse geschrieben hat (kein Ingest oder vor 2.135.0). */
export function originaleAusEreignissen(ereignisse: readonly JobEreignis[]): OriginaleImJob | null {
  const e = letztes(ereignisse, 'originale_entscheidung')
  const p = letztes(ereignisse, 'original_pdf')
  const a = letztes(ereignisse, 'originale_anhaenge')
  if (!e && !p && !a) return null
  const ea = e?.attribute ?? {}
  const pa = p?.attribute
  const warum = pa ? texte(pa['warum']) : []
  return {
    storage: mitHerkunft(ea['storage'], ea['storageHerkunft']),
    display: mitHerkunft(ea['display'], ea['displayHerkunft']),
    freigabe: text(ea['freigabe']),
    kopieInWebSpeicher: flag(ea['kopieInWebSpeicher']),
    seitenbilderInWebSpeicher: flag(ea['seitenbilderInWebSpeicher']),
    linkZumOriginal: text(ea['linkZumOriginal']),
    pdf: pa
      ? {
          hochgeladen: pa['hochgeladen'] === true,
          grund: text(pa['grund']) ?? 'unbekannt',
          ...(warum.length > 0 ? { warum } : {}),
          ...(text(pa['adresse']) ? { adresse: text(pa['adresse'])! } : {}),
          ...(text(pa['meldung']) ? { meldung: text(pa['meldung'])! } : {}),
        }
      : null,
    anhaengeZurueckgehalten: a ? texte(a.attribute['zurueckgehalten']) : [],
  }
}

/** Befunde zum Original in Klartext; leer = nichts zu melden. */
export function originaleBefunde(ereignisse: readonly JobEreignis[]): string[] {
  const befunde = texte(letztes(ereignisse, 'originale_entscheidung')?.attribute['befunde']).map((b) => `Original: ${b}`)
  const pdf = letztes(ereignisse, 'original_pdf')?.attribute
  const grund = pdf ? text(pdf['grund']) : null
  if (grund && PDF_BEFUND_GRUENDE[grund]) {
    const meldung = text(pdf?.['meldung'])
    befunde.push(`Original-PDF: nicht hochgeladen, ${PDF_BEFUND_GRUENDE[grund]}${meldung ? ` (${meldung})` : ''}`)
  }
  return befunde
}
