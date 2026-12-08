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
 * - ob „intern" schon gewaehlt werden darf (erst ab Welle F2).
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
 * Ist „intern" schon gebaut? Erst Welle F2 haelt Bilder einer internen Datei
 * aus der Medienablage heraus. Bis dahin waere „intern" ein Versprechen, das
 * die Verarbeitung nicht einhaelt: Der Wert ist in Dialog und Einstellungen
 * gesperrt, und der Server weist ihn ab. F2 setzt diesen Schalter auf `true`.
 */
export const INTERN_GEBAUT = false

/** Begruendung, die Oberflaeche und Server nennen, solange `INTERN_GEBAUT` aus ist. */
export const INTERN_NOCH_NICHT_GEBAUT_TEXT =
  '„Intern“ kommt mit der nächsten Welle (F2). Bis dahin gehen Bilder einer Datei beim Transkribieren noch in die Medienablage; deshalb ist nur „öffentlich“ wählbar.'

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

/** Darf dieser Wert heute gewaehlt werden? „intern" erst ab F2 (`INTERN_GEBAUT`). */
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
 * die Mindest-Freigabe der Library, „intern" erst ab F2.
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

/**
 * Pruefung auf dem Server, bevor ein Auftrag die Freigabe einer Datei setzt.
 * - Hat die Datei schon einen Twin (`bestehend`), bleibt dessen Wert: Die
 *   Freigabe wird mit dem ersten Twin gespeichert, den Wechsel regelt erst F4.
 *   Fragt der Auftrag einen anderen Wert an → Fehler.
 * - Sonst: `angefragt` fehlt → es gilt die Mindest-Freigabe der Library (ohne
 *   Einschraenkung die Vorgabe). Das ist die dokumentierte Regel fuer
 *   Auftraege ohne Dialog (Stapel, Bruecke).
 * - `angefragt` ist lockerer als die Mindest-Freigabe → Fehler.
 * - „intern" vor F2 → Fehler.
 * Gibt den Wert zurueck, der mit dem Auftrag gespeichert wird.
 */
export function freigabeFuerAuftrag(args: {
  angefragt: unknown
  mindest: Freigabe
  bestehend?: FreigabeDerDatei | null
}): Freigabe {
  if (args.bestehend) {
    const bleibt = args.bestehend.freigabe
    if (args.angefragt !== undefined && leseFreigabe(args.angefragt, 'Auftrag (freigabe)') !== bleibt) {
      throw new FreigabeFehler(
        `Die Datei hat schon einen Twin mit Freigabe „${FREIGABE_LABEL[bleibt]}“. Die Freigabe zu wechseln kommt mit einer späteren Welle (F4).`,
      )
    }
    return bleibt
  }
  const freigabe = args.angefragt === undefined ? args.mindest : leseFreigabe(args.angefragt, 'Auftrag (freigabe)')
  if (!haeltMindestEin(freigabe, args.mindest)) {
    throw new FreigabeFehler(
      `Freigabe „${FREIGABE_LABEL[freigabe]}“ ist lockerer als die Mindest-Freigabe der Library („${FREIGABE_LABEL[args.mindest]}“).`,
    )
  }
  if (!istWaehlbar(freigabe)) throw new FreigabeFehler(INTERN_NOCH_NICHT_GEBAUT_TEXT)
  return freigabe
}

/**
 * Freigabe aus den Parametern eines Auftrags (`parameters.freigabe`), wie die
 * Start-Route sie gespeichert hat. Fehlt sie, kam der Auftrag ueber einen Weg
 * ohne Dialog (`undefined`, der Schreibstempel laesst das Feld dann stehen).
 * Ein unbekannter Wert ist ein Fehler.
 */
export function freigabeAusAuftrag(parameters: Record<string, unknown> | undefined | null): Freigabe | undefined {
  const wert = parameters?.freigabe
  if (wert === undefined) return undefined
  return leseFreigabe(wert, 'Auftrag (parameters.freigabe)')
}

/**
 * Pruefung auf dem Server, bevor die Mindest-Freigabe einer Library gespeichert
 * wird (PATCH/PUT der Library). Bleibt der Wert gleich, ist nichts zu pruefen;
 * ein neuer Wert muss bekannt und schon waehlbar sein („intern" erst ab F2).
 * Wird die Mindest-Freigabe erhoeht, aendert KnowledgeScout keine Datei still;
 * die Einstellungen listen lockerere Dateien auf (`dateienLockererAls`).
 */
export function pruefeMindestFreigabeAenderung(alt: unknown, neu: unknown): void {
  if (neu === alt) return
  const freigabe = leseFreigabe(neu, 'config.mindestFreigabe')
  if (!istWaehlbar(freigabe)) throw new FreigabeFehler(INTERN_NOCH_NICHT_GEBAUT_TEXT)
}
