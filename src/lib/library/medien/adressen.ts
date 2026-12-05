/**
 * @fileoverview Verweise auf Medien einer Library erkennen und umschreiben (ADR 0015, Stufe 2).
 *
 * @description
 * Website-Bilder (`<library>/website/images/<name>`) und Bilder mit Bereich
 * (`<library>/<books|sessions>/...`, u. a. aus dem Erfassungs-Wizard) liegen
 * in der Medienablage, verwiesen wird mit absoluter Adresse (Azure) oder
 * `/api/media/...` (lokal). Die Kopie im Ordner liegt unter
 * `.knowledgescout/medien/<pfad>`, `<pfad>` = Ablage-Pfad ohne die Library
 * (`docs/contracts/library-datei-format.md`, Medien).
 *
 * Reine Funktionen, kein Speicherzugriff.
 *
 * @module library/medien
 */

export const MEDIEN_ORDNER = 'medien'
export const MEDIEN_PFAD = `.knowledgescout/${MEDIEN_ORDNER}`

export interface MedienVerweis {
  /** Die Adresse, wie sie im Text steht. */
  adresse: string
  /** Library-Teil der Adresse (wie in der Ablage, ggf. bereinigt). */
  libraryTeil: string
  /** Pfad unter der Library, z. B. `website/images/logo.png`. */
  pfad: string
}

/**
 * Azure: `https://<konto>/<container>/<library>/<bereich>/...`; lokal:
 * `/api/media/<library>/<bereich>/...`. Der Pfad endet vor Leerraum,
 * Anfuehrungszeichen, Klammern, `?` und `#`.
 */
const VERWEIS = /(?:https?:\/\/[^\s"'()<>]+?|\/api\/media)\/([A-Za-z0-9._%-]+)\/((?:website\/images|books|sessions)\/[^\s"'()<>?#\\]+)/g

function entschluesselt(teil: string): string | null {
  try {
    return decodeURIComponent(teil)
  } catch {
    // Ungueltige %-Folge: kein Medien-Verweis dieser Anwendung — Aufrufer zaehlt ihn nicht
    return null
  }
}

/** Gueltiger Pfad unter `.knowledgescout/medien/`: keine leeren, `.`- oder `..`-Teile. */
export function istMedienPfad(pfad: string): boolean {
  const teile = pfad.split('/')
  return teile.length >= 3 && teile.every((t) => t !== '' && t !== '.' && t !== '..')
}

/** Alle Medien-Verweise im Text, je Adresse einmal. */
export function findeMedienVerweise(text: string): MedienVerweis[] {
  const gefunden = new Map<string, MedienVerweis>()
  for (const treffer of text.matchAll(VERWEIS)) {
    const libraryTeil = entschluesselt(treffer[1])
    const pfad = treffer[2].split('/').map(entschluesselt)
    if (libraryTeil === null || pfad.some((t) => t === null)) continue
    const verweis = { adresse: treffer[0], libraryTeil, pfad: pfad.join('/') }
    if (istMedienPfad(verweis.pfad) && !gefunden.has(verweis.adresse)) gefunden.set(verweis.adresse, verweis)
  }
  return [...gefunden.values()]
}

/** Wie die Ablage den Library-Teil der Bilder mit Bereich schreibt (gleiche Regel wie `sanitizeLibraryId`). */
export function libraryTeilBereinigt(teil: string): string {
  return teil.toLowerCase().replace(/_/g, '-').replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63)
}

export function istEigeneLibrary(verweis: MedienVerweis, libraryId: string): boolean {
  return verweis.libraryTeil === libraryId || libraryTeilBereinigt(verweis.libraryTeil) === libraryTeilBereinigt(libraryId)
}

/** Alle Zeichenketten eines JSON-Werts (Einstellungen, docMetaJson). */
export function zeichenketten(wert: unknown, ziel: string[] = []): string[] {
  if (typeof wert === 'string') ziel.push(wert)
  else if (Array.isArray(wert)) wert.forEach((w) => zeichenketten(w, ziel))
  else if (wert && typeof wert === 'object') Object.values(wert).forEach((w) => zeichenketten(w, ziel))
  return ziel
}

/**
 * Ersetzt in allen Zeichenketten eines JSON-Werts jede Adresse, fuer die
 * `neueAdresse` einen Wert liefert. Liefert den neuen Wert und die Zahl der Ersetzungen.
 */
export function schreibeAdressenUm<T>(wert: T, neueAdresse: (verweis: MedienVerweis) => string | null): { wert: T; ersetzt: number } {
  let ersetzt = 0
  const gehe = (w: unknown): unknown => {
    if (typeof w === 'string') {
      let neu = w
      for (const verweis of findeMedienVerweise(w)) {
        const ziel = neueAdresse(verweis)
        if (ziel !== null && ziel !== verweis.adresse) {
          neu = neu.split(verweis.adresse).join(ziel)
          ersetzt++
        }
      }
      return neu
    }
    if (Array.isArray(w)) return w.map(gehe)
    if (w && typeof w === 'object') return Object.fromEntries(Object.entries(w).map(([k, v]) => [k, gehe(v)]))
    return w
  }
  return { wert: gehe(wert) as T, ersetzt }
}

/** Welche Ablage den Pfad fuehrt: Website-Bilder getrennt von den Ingest-/Wizard-Medien. */
export function ablageFuer(pfad: string): 'website' | 'medien' {
  return pfad.startsWith('website/images/') ? 'website' : 'medien'
}
