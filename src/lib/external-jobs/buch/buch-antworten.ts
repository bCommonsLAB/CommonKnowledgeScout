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

import type { VerzeichnisEintrag } from './buch-geruest'
import type { Zusammenfassung } from './buch-eingaben'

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

/** Array, auch wenn es als JSON-Text kommt; sonst null. */
export function alsListe(wert: unknown): unknown[] | null {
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
    // Ob ein Eintrag Inhalt hat, entscheidet nicht mehr der Titel im Verzeichnis,
    // sondern der Fenster-Aufruf am Wortlaut (Befund 13.12.2026).
    eintraege.push({ title, level, page, author: typeof r.author === 'string' ? r.author : '' })
  })
  return { eintraege, befunde }
}

export interface GeleseneListe {
  ergebnisse: Map<string, Zusammenfassung>
  /** Erwartete Schluessel ohne brauchbare Zusammenfassung (schliesst `ohneInhalt` ein). */
  fehlend: string[]
  /** Teilmenge von `fehlend`: vom Modell als „kein Inhalt" gemeldet (`"inhalt": false`, summary leer). */
  ohneInhalt: string[]
  befunde: string[]
}

function leseKeywords(wert: unknown): string[] {
  const liste = alsListe(wert) ?? (typeof wert === 'string' ? wert.split(',') : [])
  return liste
    .filter((k): k is string => typeof k === 'string')
    .map((k) => k.trim())
    .filter(Boolean)
    .slice(0, 12)
}

/**
 * Liest `kapitel` aus der Antwort eines Fenster- oder Teile-Aufrufs und
 * gleicht sie mit den erwarteten Schluesseln ab. Unbekannte Schluessel
 * werden gemeldet und verworfen; fehlende stehen in `fehlend`. Meldet das
 * Modell `"inhalt": false` und liefert trotzdem eine Zusammenfassung, gilt
 * die Zusammenfassung — im Zweifel bleibt der Eintrag in der Gliederung.
 *
 * @throws wenn die Antwort gar kein Array `kapitel` traegt.
 */
export function leseKapitelListe(meta: Record<string, unknown>, erwartet: string[]): GeleseneListe {
  const liste = alsListe(meta['kapitel'])
  if (!liste) throw new Error('Buch-Ablauf: Die Antwort enthält kein Array „kapitel".')
  const offen = new Set(erwartet)
  const ergebnisse = new Map<string, Zusammenfassung>()
  const befunde: string[] = []
  const ohneInhalt = new Set<string>()
  for (const roh of liste) {
    if (!roh || typeof roh !== 'object' || Array.isArray(roh)) continue
    const r = roh as Record<string, unknown>
    const schluessel = typeof r.schluessel === 'string' ? r.schluessel.trim().replace(/^\[|\]$/g, '') : ''
    const summary = typeof r.summary === 'string' ? r.summary.trim() : ''
    if (!offen.has(schluessel)) {
      befunde.push(`Antwort nennt unerwarteten Schlüssel „${schluessel}" — verworfen.`)
      continue
    }
    if (!summary) {
      if (r.inhalt === false || r.inhalt === 'false') ohneInhalt.add(schluessel)
      continue
    }
    ergebnisse.set(schluessel, { summary, keywords: leseKeywords(r.keywords) })
    offen.delete(schluessel)
    ohneInhalt.delete(schluessel)
  }
  return { ergebnisse, fehlend: [...offen], ohneInhalt: [...ohneInhalt], befunde }
}

/** Vorlagen-Feld fuer die Fenstergroesse in Zeichen (optional). */
export const FENSTER_FELD = 'chapters_window_chars'

/** Fenstergroesse aus der Vorlage; null, wenn das Feld fehlt. Ein ungueltiger Wert ist ein Fehler. */
export function fensterZeichenAusVorlage(festeFelder: Record<string, unknown>): number | null {
  const wert = festeFelder[FENSTER_FELD]
  if (wert === undefined || wert === null || wert === '') return null
  const zahl = typeof wert === 'number' ? wert : Number(String(wert).replace(/[_.\s]/g, ''))
  if (!Number.isInteger(zahl) || zahl < 10_000) {
    throw new Error(`${FENSTER_FELD}: "${String(wert)}" ist keine ganze Zahl ab 10000`)
  }
  return zahl
}
