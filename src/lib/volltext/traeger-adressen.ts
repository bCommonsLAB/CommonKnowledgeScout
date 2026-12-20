/**
 * @fileoverview Traeger erkennen: die Adresse des Original-Dokuments aus dem
 * Frontmatter einer Markdown-Datei lesen (Welle Q1, Konzept „Originale
 * verarbeiten, ablegen und zeigen" §3, §6 und §15).
 *
 * @description
 * Ein Traeger ist eine Markdown-Datei mit dem Feld `original_url` im
 * Frontmatter (Katalogseite, Dokument-Datei eines Eintrags). Nach §15 gilt:
 * **eine Datei je Original-Dokument**, also genau EINE Adresse. Das Transkript
 * dieses Dokuments liegt am Twin der Datei mit dem bestehenden Schluessel
 * `(sourceId, 'transcript', Sprache)` — kein zweiter Schluessel.
 *
 * Regeln (no-silent-fallbacks):
 * - Fehlt das Feld, ist die Datei kein Traeger — kein Befund, nichts aendert
 *   sich fuer bestehende Libraries.
 * - Eine Liste (auch mit einem Eintrag) ist ein Befund. Es wird nicht der
 *   erste Eintrag still ausgewaehlt; mehrere Dokumente heissen mehrere Dateien.
 * - Ein Text mit mehr als einer Adresse, ein leerer Wert, ein Nicht-Text, eine
 *   ungueltige oder nicht-HTTP(S)-Adresse sind je ein Befund.
 * - Das alte Listenfeld `original_urls` (Konzept v6 vor §15) ohne
 *   `original_url` ist ebenfalls ein Befund statt still ignoriert.
 * - Die Adresse wird nur getrimmt, nicht normalisiert.
 *
 * Die `kennung` ist eine aus der Adresse abgeleitete, stabile Kurzform
 * (SHA-256, die ersten 16 Hex-Zeichen) — fuer Trace und Drosselung, nicht fuer
 * einen Artefakt-Schluessel.
 *
 * @module volltext
 */

import { createHash } from 'node:crypto'

/** Name des Frontmatter-Felds am Traeger (§15: genau eine Adresse). */
export const ORIGINAL_URL_FELD = 'original_url'
/** Ueberholtes Listenfeld aus Konzept v6 vor §15 — wird nur noch als Befund erkannt. */
export const ALTES_LISTENFELD = 'original_urls'

export interface OriginalAdresse {
  /** Adresse wie im Frontmatter, nur getrimmt. */
  url: string
  /** Stabile Kurzform der Adresse, siehe {@link adressKennung}. */
  kennung: string
}

export type AdressBefundGrund =
  | 'liste'
  | 'mehrere_adressen'
  | 'altes_listenfeld'
  | 'kein_text'
  | 'leer'
  | 'keine_adresse'
  | 'kein_http'

export interface AdressBefund {
  grund: AdressBefundGrund
  /** Der vorgefundene Wert, gekuerzt und als Text. */
  wert: string
  hinweis: string
}

export interface TraegerAdresse {
  /** true, sobald `original_url` (oder das alte `original_urls`) im Frontmatter steht — auch mit Befund. */
  istTraeger: boolean
  /** Die eine Adresse; `null`, wenn kein Traeger oder ein Befund vorliegt. */
  adresse: OriginalAdresse | null
  /** Genau ein Befund oder `null`; Adresse und Befund schliessen sich aus. */
  befund: AdressBefund | null
}

const WERT_MAX = 200
const HTTP_ANFANG = /https?:\/\//gi

function alsText(wert: unknown): string {
  const text = typeof wert === 'string' ? wert : JSON.stringify(wert) ?? String(wert)
  return text.length > WERT_MAX ? `${text.slice(0, WERT_MAX)}…` : text
}

/** Stabile Kurzform einer Adresse: SHA-256 ueber die getrimmte Adresse, 16 Hex-Zeichen. */
export function adressKennung(url: string): string {
  return createHash('sha256').update(url.trim(), 'utf8').digest('hex').slice(0, 16)
}

function mitBefund(grund: AdressBefundGrund, roh: unknown, hinweis: string): TraegerAdresse {
  return { istTraeger: true, adresse: null, befund: { grund, wert: alsText(roh), hinweis } }
}

/** Liest `original_url` aus dem Frontmatter. Wirft nicht; jede Abweichung ist ein Befund. */
export function leseTraegerAdresse(meta: Record<string, unknown>): TraegerAdresse {
  const hat = (feld: string) => Object.prototype.hasOwnProperty.call(meta, feld)
  if (!hat(ORIGINAL_URL_FELD)) {
    if (hat(ALTES_LISTENFELD)) {
      return mitBefund('altes_listenfeld', meta[ALTES_LISTENFELD],
        `${ALTES_LISTENFELD} ist ueberholt: je Original-Dokument eine Datei mit genau einer Adresse in ${ORIGINAL_URL_FELD}`)
    }
    return { istTraeger: false, adresse: null, befund: null }
  }
  const roh = meta[ORIGINAL_URL_FELD]
  if (Array.isArray(roh)) {
    return mitBefund('liste', roh,
      `${ORIGINAL_URL_FELD} traegt genau eine Adresse als Text, keine Liste — mehrere Dokumente heissen mehrere Dateien`)
  }
  if (roh === null || roh === undefined || (typeof roh === 'string' && roh.trim().length === 0)) {
    return mitBefund('leer', roh ?? '', `${ORIGINAL_URL_FELD} ist leer`)
  }
  if (typeof roh !== 'string') {
    return mitBefund('kein_text', roh, `${ORIGINAL_URL_FELD} ist kein Text — erwartet wird eine Adresse`)
  }
  const url = roh.trim()
  if ((url.match(HTTP_ANFANG) ?? []).length > 1) {
    return mitBefund('mehrere_adressen', roh,
      `${ORIGINAL_URL_FELD} enthaelt mehr als eine Adresse — je Original-Dokument eine Datei`)
  }
  let geparst: URL
  try {
    geparst = new URL(url)
  } catch {
    // Ungueltige Adresse: Befund statt Wurf, der Aufrufer meldet ihn an der Datei.
    return mitBefund('keine_adresse', roh, 'Keine gueltige Adresse')
  }
  if (geparst.protocol !== 'https:' && geparst.protocol !== 'http:') {
    return mitBefund('kein_http', roh, `Nur http(s)-Adressen werden abgerufen, nicht "${geparst.protocol}"`)
  }
  return { istTraeger: true, adresse: { url, kennung: adressKennung(url) }, befund: null }
}

/**
 * Liest `original_url` aus einer ganzen Markdown-Datei. Der Frontmatter-Parser
 * liest eine YAML-Liste unter dem Feld nicht als Liste: die Blockform
 * (`original_url:` mit `- …`-Zeilen) kommt als leerer Wert an, die Flow-Form
 * (`[…]`) als Text. Beides waere sonst ein irrefuehrender Befund (`leer`,
 * `keine_adresse`) — deshalb wird der Rohtext des Blocks mitgeprueft.
 */
export function leseTraegerAdresseAusMarkdown(markdown: string, meta: Record<string, unknown>): TraegerAdresse {
  const block = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/)?.[1] ?? ''
  const blockListe = new RegExp(`^${ORIGINAL_URL_FELD}:[ \\t]*\\r?\\n[ \\t]+- `, 'm').test(block)
  const roh = meta[ORIGINAL_URL_FELD]
  const flowListe = typeof roh === 'string' && roh.trim().startsWith('[')
  if (blockListe || flowListe) {
    return mitBefund('liste', flowListe ? roh : `${ORIGINAL_URL_FELD}: (YAML-Liste)`,
      `${ORIGINAL_URL_FELD} traegt genau eine Adresse als Text, keine Liste — mehrere Dokumente heissen mehrere Dateien`)
  }
  return leseTraegerAdresse(meta)
}
