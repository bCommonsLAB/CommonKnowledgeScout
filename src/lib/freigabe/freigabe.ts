/**
 * Freigabe einer Datei (Entscheid E16, Plan `offline-desktop` §6, Welle F1).
 *
 * Zwei Fragen sind getrennt:
 * 1. Wer gehoert zum Kreis? Das bestimmt die Library (Betriebsart Me, We, Us).
 * 2. Darf diese Datei den Kreis verlassen? Das ist die Freigabe je Datei:
 *    `freigabe: intern | oeffentlich`, flach im Frontmatter des Transkripts
 *    (und der Transformation, wenn es eine gibt).
 *
 * Dieses Modul ist die EINE Stelle, die entscheidet:
 * - welche Werte es gibt und welcher strenger ist,
 * - was gilt, wenn das Feld fehlt (Bestand: „oeffentlich"),
 * - ob die Freigabe einer Datei die Mindest-Freigabe der Library einhaelt,
 * - ob „intern" schon gewaehlt werden darf (erst ab Welle F3),
 * - ob eine Datei in die oeffentliche Medienablage darf (`darfInMedienablage`).
 *
 * Ein unbekannter Wert ist immer ein Fehler, nie ein stiller Ersatz
 * (`docs/contracts/no-silent-fallbacks.md`). Rein und ohne Server-Abhaengigkeit:
 * Dialog, Einstellungen, Start-Route und Schreibstempel lesen dieselben Regeln.
 */

/** Erlaubte Werte, vom lockersten zum strengsten (Const-Array statt Enum). */
export const FREIGABE_WERTE = ['oeffentlich', 'intern'] as const

export type Freigabe = (typeof FREIGABE_WERTE)[number]

/** Name des Feldes im Frontmatter des Shadow Twins (flach, snake_case). */
export const FREIGABE_FELD = 'freigabe'

/**
 * Vorgabe fuer neue Dateien: das heutige Verhalten (Bilder gehen schon beim
 * Transkribieren in die Medienablage, damit man das Titelbild waehlen kann).
 */
export const FREIGABE_VORGABE: Freigabe = 'oeffentlich'

/**
 * Ist „intern" schon gebaut? Seit Welle F2 (08.12.2026) haelt die Extraktion
 * Bilder einer internen Datei aus der Medienablage heraus. Transformation und
 * Ingest lesen die Freigabe aber erst mit Welle F3 (Cover, Original, Anhaenge
 * gehen bis dahin weiter in die Medienablage). Bis dahin waere „intern" ein
 * Versprechen, das die Verarbeitung nicht einhaelt: Der Wert ist in Dialog und
 * Einstellungen gesperrt, und der Server weist ihn ab. F3 setzt diesen
 * Schalter auf `true`.
 */
export const INTERN_GEBAUT = false

/** Begruendung, die Oberflaeche und Server nennen, solange `INTERN_GEBAUT` aus ist. */
export const INTERN_NOCH_NICHT_GEBAUT_TEXT =
  '„Intern“ kommt mit einer späteren Welle (F3). Beim Transkribieren bleiben Bilder schon intern, aber Transformation und Veröffentlichen legen noch Bilder und das Original in die Medienablage; deshalb ist nur „öffentlich“ wählbar.'

/**
 * Darf etwas zu einer Datei mit dieser Freigabe in die oeffentliche
 * Medienablage (Bilder, Seitenbilder, Cover, Original)? Nur bei
 * „oeffentlich"; einzeln freigegebene Bilder einer internen Datei regelt F3.
 */
export function darfInMedienablage(freigabe: Freigabe): boolean {
  return freigabe === 'oeffentlich'
}

/** Anzeige-Texte der Werte (einfache Sprache). */
export const FREIGABE_LABEL: Readonly<Record<Freigabe, string>> = {
  oeffentlich: 'Öffentlich',
  intern: 'Intern',
}

/** Fehler bei einem ungueltigen oder nicht erlaubten Freigabe-Wert. */
export class FreigabeFehler extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FreigabeFehler'
  }
}

const RANG: Readonly<Record<Freigabe, number>> = { oeffentlich: 0, intern: 1 }

export function istFreigabe(wert: unknown): wert is Freigabe {
  return typeof wert === 'string' && (FREIGABE_WERTE as readonly string[]).includes(wert)
}

/**
 * Liest einen Wert, der gesetzt sein MUSS (Auftrags-Parameter, Formular).
 * Unbekannt oder kein Text → `FreigabeFehler` mit dem Ort im Text.
 */
export function leseFreigabe(wert: unknown, wo: string): Freigabe {
  if (istFreigabe(wert)) return wert
  throw new FreigabeFehler(
    `Unbekannte Freigabe ${JSON.stringify(wert)} in ${wo}; erlaubt sind ${FREIGABE_WERTE.join(', ')}.`,
  )
}

/** Ergebnis der Bestandsregel: der geltende Wert und ob er aus dem Feld stammt. */
export interface FreigabeDerDatei {
  freigabe: Freigabe
  /** `true`: Das Feld fehlt, es gilt die Bestandsregel (Anzeige: „nicht gesetzt, gilt öffentlich"). */
  ausBestandsregel: boolean
}

/**
 * Bestandsregel (Twin-Datei-Contract §3.2c, media-lifecycle): Fehlt das Feld
 * im Frontmatter, gilt „oeffentlich" — so wurde jede Datei vor E16 behandelt.
 * Das ist kein stiller Ersatz, sondern die dokumentierte Regel; der Aufrufer
 * sieht an `ausBestandsregel`, dass sie gegriffen hat. Ein vorhandener,
 * unbekannter Wert ist ein Fehler.
 */
export function freigabeDerDatei(frontmatterWert: unknown, wo: string): FreigabeDerDatei {
  if (frontmatterWert === undefined || frontmatterWert === null || frontmatterWert === '') {
    return { freigabe: 'oeffentlich', ausBestandsregel: true }
  }
  return { freigabe: leseFreigabe(frontmatterWert, wo), ausBestandsregel: false }
}

/**
 * Mindest-Freigabe einer Library (`config.mindestFreigabe`). Fehlt das Feld,
 * gilt die Vorgabe „oeffentlich" (keine Einschraenkung, wie vor E16).
 * Ein unbekannter Wert ist ein Fehler.
 */
export function mindestFreigabeDerLibrary(config: { mindestFreigabe?: unknown } | undefined | null): Freigabe {
  const wert = config?.mindestFreigabe
  if (wert === undefined || wert === null) return FREIGABE_VORGABE
  return leseFreigabe(wert, 'config.mindestFreigabe der Library')
}

/** `true`, wenn `freigabe` mindestens so streng ist wie `mindest`. */
export function haeltMindestEin(freigabe: Freigabe, mindest: Freigabe): boolean {
  return RANG[freigabe] >= RANG[mindest]
}

/** Darf dieser Wert heute gewaehlt werden? „intern" erst ab F3 (`INTERN_GEBAUT`). */
export function istWaehlbar(freigabe: Freigabe): boolean {
  return freigabe !== 'intern' || INTERN_GEBAUT
}

/** Ein Wert im Dialog: waehlbar oder mit Begruendung gesperrt. */
export interface FreigabeWahl {
  freigabe: Freigabe
  waehlbar: boolean
  /** Begruendung bei `waehlbar: false`, in einfacher Sprache. */
  grund?: string
}

/**
 * Welche Werte der Dialog fuer eine Datei anbietet: je Datei nur strenger als
 * die Mindest-Freigabe der Library, „intern" erst ab F3.
 */
export function waehlbareFreigaben(mindest: Freigabe): FreigabeWahl[] {
  return FREIGABE_WERTE.map((freigabe) => {
    if (!haeltMindestEin(freigabe, mindest)) {
      return {
        freigabe,
        waehlbar: false,
        grund: `Diese Library verlangt mindestens „${FREIGABE_LABEL[mindest]}“; je Datei geht es nur strenger.`,
      }
    }
    if (!istWaehlbar(freigabe)) return { freigabe, waehlbar: false, grund: INTERN_NOCH_NICHT_GEBAUT_TEXT }
    return { freigabe, waehlbar: true }
  })
}

/**
 * Vorauswahl im Dialog: die Mindest-Freigabe der Library (ohne Einschraenkung
 * also die Vorgabe „oeffentlich").
 */
export function vorauswahlFuerNeueDatei(mindest: Freigabe): Freigabe {
  return mindest
}
