/**
 * @fileoverview Form des Fern-Aufrufs `medien.bildHochladen` (Welle H4b-2).
 *
 * Gemeinsam fuer Web-Instanz (prueft) und Geraet (prueft vor dem Senden, liest
 * die Antwort). Ein Bild einer oeffentlichen Datei geht vom Geraet in die
 * Medienablage der Web-Instanz; den Pfad setzt die Web-Instanz selbst
 * (`{library}/{bereich}/{quelle}/{hash}.{endung}`, wie fuer ihre eigenen
 * Bilder), das Geraet nennt nur Quelle, Bereich, Inhaltstyp und Inhalt.
 *
 * Ohne Importe, damit beide Seiten dieselben Grenzen lesen.
 */

/** Inhaltstypen, die angenommen werden, mit der Endung, die die Web-Instanz vergibt. SVG nicht (Skript im Bild). */
export const BILD_INHALTSTYPEN: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

/** Hoechstgroesse eines Bildes (Bytes vor base64). Seitenbilder und OCR-Bilder liegen weit
 * darunter; die Grenze haelt die Anfrage auch im Zeitlimit der Leitung (15 s). */
export const BILD_MAX_BYTES = 5 * 1024 * 1024

/** Bereiche der Medienablage wie `uploadImageToScope`. */
export const BILD_BEREICHE = ['books', 'sessions'] as const
export type BildBereich = (typeof BILD_BEREICHE)[number]

/** Kennung der Quelle (Datei-Id des Speichers); die Web-Instanz bereinigt sie fuer den Pfad zusaetzlich. */
export const BILD_QUELLE_MUSTER = /^[A-Za-z0-9+/=._:-]{1,500}$/

export function istBildInhaltstyp(wert: unknown): wert is string {
  return typeof wert === 'string' && Object.prototype.hasOwnProperty.call(BILD_INHALTSTYPEN, wert)
}

export function istBildBereich(wert: unknown): wert is BildBereich {
  return typeof wert === 'string' && (BILD_BEREICHE as readonly string[]).includes(wert)
}

/** Antwort der Web-Instanz. */
export interface BildAntwort {
  /** Adresse, unter der Leser das Bild bekommen (Medienablage der Web-Instanz). */
  adresse: string
  hash: string
  /** Lag schon in der Ablage (gleicher Inhalt); nichts neu geschrieben. */
  vorhanden: boolean
}

/** Liest die Antwort; wirft bei falscher Form. */
export function parseBildAntwort(roh: unknown): BildAntwort {
  const a = (roh ?? {}) as Record<string, unknown>
  if (typeof a.adresse !== 'string' || a.adresse === '' || typeof a.hash !== 'string' || typeof a.vorhanden !== 'boolean') {
    throw new Error('Antwort der Web-Instanz auf „medien.bildHochladen“ hat eine unbekannte Form.')
  }
  return { adresse: a.adresse, hash: a.hash, vorhanden: a.vorhanden }
}
