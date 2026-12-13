/**
 * @fileoverview Befunde des Buch-Ablaufs in Klartext fuer `job_status`.
 *
 * @description
 * Befund 13.12.2026: Der Buch-Ablauf schrieb seine Befunde als Ereignis
 * `buch_befunde` in den Job-Trace, `job_status` zeigte es nicht — fuenf
 * Buecher meldeten `befunde: []`, obwohl in zweien Kapitel leer geblieben
 * waren. Diese Datei macht drei Ereignisse lesbar:
 *
 * - `buch_befunde`: was der Ablauf selbst gemeldet hat (verworfene
 *   Verzeichnis-Eintraege, korrigierte Startseiten, fehlende oder kurze
 *   Zusammenfassungen, ausgefallener Pruefschritt).
 * - `buch_ohne_inhalt`: Eintraege des Verzeichnisses, die nicht in der
 *   Gliederung stehen, weil sie keinen Fliesstext haben. Das ist gewollt,
 *   steht aber hier, damit es jemand gegenlesen kann.
 * - `buch_pruefung`: was der Pruefschritt an der fertigen Gliederung
 *   auffaellig fand. Er korrigiert nichts.
 *
 * Reine Funktion.
 *
 * @module mcp
 */

import type { JobEreignis } from './job-ereignisse'

/** So viele Befunde des Ablaufs ausschreiben; der Rest steht im Ereignis. */
const MAX_BEFUNDE = 30
/** So viele weggelassene Eintraege nennen. */
const MAX_TITEL = 12

function alsListe(wert: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(wert)) return []
  return wert.filter((e): e is Record<string, unknown> => e !== null && typeof e === 'object' && !Array.isArray(e))
}

function seiten(e: Record<string, unknown>): string {
  const von = e['vonSeite']
  const bis = e['bisSeite']
  if (typeof von !== 'number' || typeof bis !== 'number') return ''
  return von === bis ? ` S. ${von}` : ` S. ${von}–${bis}`
}

function ablaufBefunde(e: JobEreignis): string[] {
  const texte = Array.isArray(e.attribute['befunde']) ? e.attribute['befunde'].filter((b): b is string => typeof b === 'string') : []
  const anzahl = typeof e.attribute['anzahl'] === 'number' ? e.attribute['anzahl'] : texte.length
  const out = texte.slice(0, MAX_BEFUNDE).map((b) => `Buch: ${b}`)
  if (anzahl > out.length) out.push(`Buch: ${anzahl - out.length} weitere Befunde im Ereignis buch_befunde`)
  return out
}

function ohneInhaltBefund(e: JobEreignis): string | null {
  const ohne = alsListe(e.attribute['eintraege']).filter((w) => w['grund'] === 'ohne_inhalt')
  if (ohne.length === 0) return null
  const genannt = ohne.slice(0, MAX_TITEL).map((w) => `${String(w['title'])}${seiten(w)}`).join('; ')
  const rest = ohne.length > MAX_TITEL ? `; … +${ohne.length - MAX_TITEL}` : ''
  return `Gliederung: ${ohne.length} Eintrag/Einträge des Verzeichnisses ohne Fließtext nicht aufgenommen (${genannt}${rest})`
}

function pruefBefunde(e: JobEreignis): string[] {
  return alsListe(e.attribute['auffaelligkeiten'])
    .filter((a) => typeof a['hinweis'] === 'string')
    .map((a) => `Gliederung prüfen: „${String(a['title'])}" — ${String(a['hinweis'])}`)
}

/** Befunde des Buch-Ablaufs aus den Ereignissen der Lesersicht; leere Liste: nichts zu melden. */
export function buchBefunde(ereignisse: readonly JobEreignis[]): string[] {
  const befunde: string[] = []
  for (const e of ereignisse) {
    if (e.name === 'buch_befunde') befunde.push(...ablaufBefunde(e))
    else if (e.name === 'buch_ohne_inhalt') {
      const b = ohneInhaltBefund(e)
      if (b) befunde.push(b)
    } else if (e.name === 'buch_pruefung') befunde.push(...pruefBefunde(e))
  }
  return befunde
}
