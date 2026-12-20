/**
 * @fileoverview Traeger erkennen: die Adressen der Original-Dokumente aus dem
 * Frontmatter einer Markdown-Datei lesen (Welle Q1, Konzept „Originale
 * verarbeiten, ablegen und zeigen" §3 und §6).
 *
 * @description
 * Ein Traeger ist eine Markdown-Datei mit der flachen Liste `original_urls`
 * im Frontmatter (Katalogseite, Artikelseite). Jede Adresse steht fuer ein
 * Original-Dokument, das nur ueber seine Adresse bekannt ist.
 *
 * Regeln (no-silent-fallbacks):
 * - Fehlt das Feld, ist die Datei kein Traeger — kein Befund, nichts aendert
 *   sich fuer bestehende Libraries.
 * - Ist das Feld da, aber keine Liste (auch eine einzelne Adresse als Text),
 *   ist das ein Befund. Es wird nichts in eine Liste umgedeutet.
 * - Leere, nicht lesbare oder nicht-HTTP(S)-Eintraege und Doppelte sind je ein
 *   Befund mit Position. Sie werden nicht still weggelassen: Der Aufrufer
 *   bekommt sie und muss sie benennen.
 * - Die Adresse wird nur getrimmt, nicht normalisiert. Zwei Schreibweisen
 *   derselben Adresse sind zwei Adressen — geraten wird nichts.
 *
 * Die `kennung` ist eine aus der Adresse abgeleitete, stabile Kurzform
 * (SHA-256, die ersten 16 Hex-Zeichen). Sie unterscheidet die Dokumente eines
 * Traegers deterministisch, gleich welche Ablage-Variante gewaehlt wird.
 *
 * @module volltext
 */

import { createHash } from 'node:crypto'

/** Name des Frontmatter-Felds am Traeger. */
export const ORIGINAL_URLS_FELD = 'original_urls'

export interface OriginalAdresse {
  /** Adresse wie im Frontmatter, nur getrimmt. */
  url: string
  /** Stabile Kurzform der Adresse, siehe {@link adressKennung}. */
  kennung: string
  /** 0-basierte Stelle in `original_urls`. */
  position: number
}

export type AdressBefundGrund =
  | 'feld_keine_liste'
  | 'kein_text'
  | 'leer'
  | 'keine_adresse'
  | 'kein_http'
  | 'doppelt'

export interface AdressBefund {
  grund: AdressBefundGrund
  /** 0-basierte Stelle in `original_urls`; `null`, wenn das ganze Feld betroffen ist. */
  position: number | null
  /** Der vorgefundene Wert, gekuerzt und als Text. */
  wert: string
  hinweis: string
}

export interface TraegerAdressen {
  /** true, sobald das Feld `original_urls` im Frontmatter steht — auch wenn es Befunde hat. */
  istTraeger: boolean
  adressen: OriginalAdresse[]
  befunde: AdressBefund[]
}

const WERT_MAX = 200

function alsText(wert: unknown): string {
  const text = typeof wert === 'string' ? wert : JSON.stringify(wert) ?? String(wert)
  return text.length > WERT_MAX ? `${text.slice(0, WERT_MAX)}…` : text
}

/** Stabile Kurzform einer Adresse: SHA-256 ueber die getrimmte Adresse, 16 Hex-Zeichen. */
export function adressKennung(url: string): string {
  return createHash('sha256').update(url.trim(), 'utf8').digest('hex').slice(0, 16)
}

/** Liest `original_urls` aus dem Frontmatter. Wirft nicht; jede Abweichung ist ein Befund. */
export function leseTraegerAdressen(meta: Record<string, unknown>): TraegerAdressen {
  if (!Object.prototype.hasOwnProperty.call(meta, ORIGINAL_URLS_FELD)) {
    return { istTraeger: false, adressen: [], befunde: [] }
  }
  const roh = meta[ORIGINAL_URLS_FELD]
  if (!Array.isArray(roh)) {
    return {
      istTraeger: true,
      adressen: [],
      befunde: [{
        grund: 'feld_keine_liste',
        position: null,
        wert: alsText(roh),
        hinweis: `${ORIGINAL_URLS_FELD} muss eine flache Liste von Adressen sein (YAML: je Adresse eine Zeile mit "- ")`,
      }],
    }
  }

  const adressen: OriginalAdresse[] = []
  const befunde: AdressBefund[] = []
  const gesehen = new Map<string, number>()
  roh.forEach((eintrag, position) => {
    const wert = alsText(eintrag)
    if (typeof eintrag !== 'string') {
      befunde.push({ grund: 'kein_text', position, wert, hinweis: 'Eintrag ist kein Text — erwartet wird eine Adresse' })
      return
    }
    const url = eintrag.trim()
    if (url.length === 0) {
      befunde.push({ grund: 'leer', position, wert, hinweis: 'Leerer Eintrag' })
      return
    }
    let geparst: URL
    try {
      geparst = new URL(url)
    } catch {
      // Ungueltige Adresse: Befund statt Wurf, die uebrigen Eintraege bleiben lesbar.
      befunde.push({ grund: 'keine_adresse', position, wert, hinweis: 'Keine gueltige Adresse' })
      return
    }
    if (geparst.protocol !== 'https:' && geparst.protocol !== 'http:') {
      befunde.push({ grund: 'kein_http', position, wert, hinweis: `Nur http(s)-Adressen werden abgerufen, nicht "${geparst.protocol}"` })
      return
    }
    const erste = gesehen.get(url)
    if (erste !== undefined) {
      befunde.push({ grund: 'doppelt', position, wert, hinweis: `Dieselbe Adresse steht schon an Stelle ${erste}` })
      return
    }
    gesehen.set(url, position)
    adressen.push({ url, kennung: adressKennung(url), position })
  })
  return { istTraeger: true, adressen, befunde }
}
