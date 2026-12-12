/**
 * @fileoverview Antworten der Buch-Aufrufe lesen und den Vorlagen-Schalter pruefen.
 *
 * @description
 * Die Modellantworten kommen als `structured_data` zurueck. Diese Datei
 * prueft ihre Form — eine falsche Form ist ein Fehler, kein leerer Eintrag.
 * Einzelne unbrauchbare Verzeichnis-Eintraege werden verworfen und gemeldet.
 *
 * @module external-jobs/buch
 */

import type { EintragArt, VerzeichnisEintrag } from './buch-geruest'

/** Vorlagen-Schalter (festes Frontmatter-Feld der Library-Vorlage). */
export const BUCH_SCHALTER = 'chapters_from_source'

/**
 * Liest den Schalter aus den festen Feldern der Vorlage. Fehlt er, laeuft
 * der bisherige Ein-Aufruf-Weg. Ein anderer Wert als true/false ist ein Fehler.
 */
export function buchAblaufAn(festeFelder: Record<string, unknown>): boolean {
  const wert = festeFelder[BUCH_SCHALTER]
  if (wert === undefined || wert === null || wert === '') return false
  if (wert === true || wert === 'true') return true
  if (wert === false || wert === 'false') return false
  throw new Error(`${BUCH_SCHALTER}: "${String(wert)}" ist weder true noch false`)
}

function alsListe(wert: unknown): unknown[] | null {
  if (Array.isArray(wert)) return wert
  if (typeof wert === 'string' && wert.trim().startsWith('[')) {
    try {
      const geparst: unknown = JSON.parse(wert)
      return Array.isArray(geparst) ? geparst : null
    } catch {
      return null
    }
  }
  return null
}

export interface GelesenesVerzeichnis {
  eintraege: VerzeichnisEintrag[]
  befunde: string[]
}

/** Liest `eintraege` aus der Antwort des Gerüst-Aufrufs. */
export function leseVerzeichnisEintraege(meta: Record<string, unknown>): GelesenesVerzeichnis {
  const liste = alsListe(meta['eintraege'])
  if (!liste) throw new Error('Buch-Ablauf: Der Gerüst-Aufruf lieferte kein Array „eintraege".')
  const befunde: string[] = []
  const eintraege: VerzeichnisEintrag[] = []
  liste.forEach((roh, i) => {
    if (!roh || typeof roh !== 'object' || Array.isArray(roh)) {
      befunde.push(`Verzeichnis-Eintrag ${i + 1} ist kein Objekt und wurde verworfen.`)
      return
    }
    const r = roh as Record<string, unknown>
    const title = typeof r.title === 'string' ? r.title.replace(/\s+/g, ' ').trim() : ''
    if (!title) {
      befunde.push(`Verzeichnis-Eintrag ${i + 1} hat keinen Titel und wurde verworfen.`)
      return
    }
    const levelRoh = typeof r.level === 'number' ? r.level : Number(r.level)
    let level = Number.isFinite(levelRoh) ? Math.round(levelRoh) : 1
    if (level < 1 || level > 3 || !Number.isFinite(levelRoh)) {
      befunde.push(`„${title}": Ebene „${String(r.level)}" ungültig, auf ${Math.min(3, Math.max(1, level))} begrenzt.`)
      level = Math.min(3, Math.max(1, level))
    }
    const seiteRoh = r.page === null || r.page === undefined || r.page === '' ? null : Number(r.page)
    if (seiteRoh !== null && !(Number.isInteger(seiteRoh) && seiteRoh > 0)) {
      befunde.push(`„${title}": Seitenzahl „${String(r.page)}" ungültig, als fehlend behandelt.`)
    }
    const page = seiteRoh !== null && Number.isInteger(seiteRoh) && seiteRoh > 0 ? seiteRoh : null
    const art: EintragArt = r.art === 'apparat' ? 'apparat' : 'inhalt'
    if (r.art !== 'apparat' && r.art !== 'inhalt') befunde.push(`„${title}": Art „${String(r.art)}" unbekannt, als „inhalt" behandelt.`)
    eintraege.push({ title, level, page, author: typeof r.author === 'string' ? r.author : '', art })
  })
  return { eintraege, befunde }
}

export interface KapitelAntwort {
  summary: string
  keywords: string[]
}

/** Liest summary und keywords aus der Antwort eines Kapitel- oder Teil-Aufrufs. */
export function leseKapitelAntwort(meta: Record<string, unknown>, titel: string): KapitelAntwort {
  const summary = typeof meta.summary === 'string' ? meta.summary.trim() : ''
  if (!summary) throw new Error(`Buch-Ablauf: Kapitel „${titel}" — die Antwort enthält keine summary.`)
  const liste = alsListe(meta.keywords) ?? (typeof meta.keywords === 'string' ? meta.keywords.split(',') : [])
  const keywords = liste
    .filter((k): k is string => typeof k === 'string')
    .map((k) => k.trim())
    .filter(Boolean)
    .slice(0, 12)
  return { summary, keywords }
}
