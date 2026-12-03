/**
 * @fileoverview Hochrechnung des Altbestands: Datenmodell (Welle K5, Plan
 * „Kosten einer Library").
 *
 * Rein, ohne Datenbank. Eine Hochrechnung ist IMMER gekennzeichnet: Sie steht
 * in einem eigenen Dokument mit `herkunft: 'hochgerechnet'` und dem Block
 * `hochrechnung`, nie in `aufrufe`. Ein hochgerechneter Wert wird nie zu einem
 * gemessenen (Owner-Entscheid 29.11.2026).
 */

/**
 * Art der Quelldatei, soweit sie den Preis der Extraktion bestimmt.
 *
 * `aufnahme` fasst Audio und Video zusammen: Beide laufen ueber dieselbe
 * Transkription mit Preis je Sekunde, und die Messwerte des Secretary nennen
 * nicht, welches von beiden ein Lauf war.
 */
export const QUELL_ARTEN = ['pdf', 'aufnahme', 'office', 'bild', 'text', 'sonstige'] as const
export type QuellArt = (typeof QUELL_ARTEN)[number]

/**
 * Einheit einer Hochrechnung. `dokumente` und `artefakte` sind Stueckzahlen fuer
 * Schritte bzw. Quellen ohne gespeicherte Menge; was ein Stueck ist, steht in
 * {@link STUECK_BEDEUTUNG} — Zaehler (Bestand) und Nenner (Stichprobe) meinen dasselbe.
 * `zeichen` ist der Textumfang (Transformation: Zeichen des Transkripts je
 * Artefakt; Einbettung: Zeichen der Chunks im Index), siehe `umfangspreise.ts`.
 */
export type HochrechnungEinheit = 'seiten' | 'sekunden' | 'zeichen' | 'dokumente' | 'artefakte'

/**
 * Mindestzahl gemessener Jobs, ab der ein Preis je Zeichen oder ein Preis fuer
 * ein einzelnes Modell benutzt wird. Darunter gilt der naechstgroebere Preis,
 * und die Antwort nennt den Grund.
 */
export const STICHPROBE_MIN_JOBS = 3

/**
 * Warum ein Posten je Stueck statt je Zeichen (Transformation, Einbettung) bzw. je Sekunde
 * (Aufnahme ohne gespeicherte Dauer, `aufnahmedauer.ts`) gerechnet ist. Jeder Grund ist benannt.
 */
export const RUECKFALL_GRUENDE = [
  'umfang_unbekannt', 'eingang_nicht_transkript', 'transkript_alter_aufbau', 'umfang_zeitlimit', 'ohne_umfangspreis', 'stichprobe_zu_klein',
  'ohne_sekundenpreis', 'ohne_dauerverhaeltnis',
] as const
export type RueckfallGrund = (typeof RUECKFALL_GRUENDE)[number]

export const RUECKFALL_TEXT: Record<RueckfallGrund, string> = {
  umfang_unbekannt: 'je Stueck: der Textumfang ist an der Quelle nicht zaehlbar (kein Transkript am Twin bzw. keine Chunks im Index)',
  eingang_nicht_transkript: 'je Stueck: Text- und Markdown-Quellen gehen selbst an das Modell, Sammeldateien als Text ihrer Quellen — beides ist nicht als Transkript gespeichert, sein Umfang also nicht zaehlbar',
  transkript_alter_aufbau: 'je Stueck: das Transkript steht im alten, nach Sprache geschluesselten Aufbau am Twin — es ist da, seine Laenge wird in diesem Aufbau aber nicht gezaehlt',
  umfang_zeitlimit: 'je Stueck: die Zaehlung der Chunks im Index hat das Zeitlimit ueberschritten, der Umfang ist deshalb in diesem Lauf nicht bekannt',
  ohne_umfangspreis: 'je Stueck: kein gemessener Lauf mit bekannter Quelle und zaehlbarem Textumfang, also kein Preis je Zeichen',
  stichprobe_zu_klein: `je Stueck: der Preis je Zeichen bzw. (Aufnahme) das Verhaeltnis Sekunden je Zeichen beruht auf weniger als ${STICHPROBE_MIN_JOBS} Jobs und wird nicht benutzt`,
  ohne_sekundenpreis: 'je Stueck: an der Aufnahme steht keine Dauer, und die Stichprobe gibt keinen Preis je Sekunde her — eine aus dem Transkript geschaetzte Dauer haette keinen Preis',
  ohne_dauerverhaeltnis: 'je Stueck: an der Aufnahme steht keine Dauer, und es gibt keine gemessene Transkription mit bekannter Quelle und zaehlbarem Transkript, also kein Verhaeltnis Sekunden je Zeichen',
}

/** Woher die Menge eines Postens stammt, wenn sie nicht an der Quelle gespeichert ist. */
export const MENGE_AUS = ['transkriptlaenge'] as const
export type MengeAus = (typeof MENGE_AUS)[number]

/** Was ein Stueck je Schritt bedeutet: im Bestand gezaehlt, in der Stichprobe als Nenner des Preises. */
export const STUECK_BEDEUTUNG = {
  extraktion: 'dokumente — Bestand: eine Quelldatei mit Transkript; Stichprobe: ein gemessener Job (ein Job extrahiert eine Quelle), je Art der Quelle',
  transformation: 'zeichen, wenn der Umfang zaehlbar ist — Bestand: Zeichen des Transkripts der Quelle je Transformation (Vorlage mal Sprache); Stichprobe: Zeichen des Transkripts je gelungenem Aufruf. Sonst artefakte — Bestand: eine Transformation am Twin; Stichprobe: ein gelungener Aufruf des Schritts (ein Aufruf erzeugt ein Artefakt)',
  bildanalyse: 'artefakte — Bestand: eine Transformation an einer Bild-Quelle; Stichprobe: ein gelungener Aufruf der Bildanalyse',
  einbettung: 'zeichen, wenn der Umfang zaehlbar ist — Bestand und Stichprobe: Zeichen der Chunks des Dokuments im Index (der eingebettete Text samt Ueberlappung). Sonst dokumente — Bestand: ein ingestiertes Dokument im Index; Stichprobe: ein gemessener Job (ein Ingest-Job bettet ein Dokument ein, in mehreren Aufrufen)',
} as const

/** Woraus ein Preis je Einheit gebildet wurde — nur Zahlen, keine Namen. */
export interface PreisStichprobe {
  /** Modell-Aufrufe (Zeilen), die in den Preis eingegangen sind. */
  zeilen: number
  /** Gemessene Jobs, aus denen der Preis stammt. */
  jobs: number
  /** Summe der Menge in der Einheit des Preises — der Nenner (bei `dokumente` Jobs, bei `artefakte` gelungene Aufrufe, bei `zeichen` Zeichen). */
  menge: number
  /** Anzahl der Libraries, aus denen die Stichprobe stammt (plattformweit). */
  libraries: number
}

/** Block `hochrechnung` am gespeicherten Dokument. */
export interface VerbrauchHochrechnung {
  /** Kennung des Nachtrag-Laufs; ein neuer Lauf ersetzt alle aelteren. */
  lauf: string
  /** Zeitpunkt des Laufs (ISO-8601, UTC). */
  datum: string
  /** Art der Quellen dieses Postens; `null`, wenn der Schritt nicht nach Art getrennt wird. */
  art: QuellArt | null
  einheit: HochrechnungEinheit
  /** Menge in `einheit` (bei `dokumente` gleich `dokumente`). */
  menge: number
  /** Stueckzahl, fuer die hochgerechnet wurde: Dokumente bzw. Artefakte (siehe `STUECK_BEDEUTUNG`). */
  dokumente: number
  /** Preis je Einheit in US-Dollar; 0 bei `ohneModell`. */
  preisJeEinheitUsd: number
  /** `menge` mal `preisJeEinheitUsd`, auf sechs Stellen gerundet. */
  kostenUsd: number
  /** Energie des Postens in Wh, obere Grenze (seit 2.103.0, `energie.ts`). Fehlt an aelteren Eintraegen: dann nur bei Seiten/Sekunden aus der Menge rechenbar, sonst unbekannt. */
  energieWh?: number
  /** true = der Weg arbeitet ohne Modell (Office, Text): 0 USD, keine Stichprobe noetig. */
  ohneModell: boolean
  stichprobe: PreisStichprobe
  /**
   * Nur bei Transformation und Bildanalyse (seit 2.102.0): Modell der
   * geschaetzten Artefakte aus `llm_model` im Frontmatter; `null` = das Modell
   * steht dort nicht (aller Bestand vor 2.102.0). Fehlt das Feld, ist der
   * Eintrag aelter oder der Schritt kennt kein Modell am Bestand.
   */
  modell?: string | null
  /** true = der Preis stammt nur aus Laeufen dieses Modells; false = ueber alle Modelle. */
  preisJeModell?: boolean
  /** Transformation und Einbettung: `null` = je Zeichen gerechnet, sonst der Grund fuer den Preis je Stueck. Aufnahme ohne Dauer (seit 2.107.0): der Grund, warum sie je Dokument steht. */
  rueckfall?: RueckfallGrund | null
  /** Seit 2.107.0, nur Aufnahmen: `transkriptlaenge` = die Sekunden sind GESCHAETZT (Zeichen des Transkripts mal Sekunden je Zeichen der Stichprobe). Fehlt das Feld, ist die Menge an der Quelle gespeichert bzw. gezaehlt. */
  mengeAus?: MengeAus
  /** Nur mit `ohneQuelleAbziehen`: Stueck, die wegen gemessener Laeufe ohne Quell-Kennung abgezogen wurden. */
  abgezogenDokumente?: number
}

/** Warum ein Teil des Bestands NICHT hochgerechnet wurde. Jeder Grund ist benannt. */
export const AUSLASS_GRUENDE = ['schon_gemessen', 'ohne_stichprobe', 'unbekannte_art', 'nicht_auszaehlbar'] as const
export type AuslassGrund = (typeof AUSLASS_GRUENDE)[number]

export const AUSLASS_TEXT: Record<AuslassGrund, string> = {
  schon_gemessen: 'schon gemessen: fuer Quelle und Schritt gibt es einen gemessenen Eintrag',
  ohne_stichprobe: 'ohne Stichprobe: kein gemessener Lauf dieser Art, also kein Preis und keine Schaetzung',
  unbekannte_art: 'unbekannte Art der Quelldatei: nicht zugeordnet, nicht geschaetzt',
  nicht_auszaehlbar: 'am Bestand nicht auszaehlbar, ohne Dateiinhalte zu lesen',
}

/** Rundet einen Betrag in US-Dollar auf sechs Nachkommastellen (wie `summiereAufrufe`). */
export function rundeUsd(betrag: number): number {
  return Math.round(betrag * 1e6) / 1e6
}

const ENDUNGEN: ReadonlyArray<[QuellArt, ReadonlySet<string>]> = [
  ['pdf', new Set(['pdf'])],
  ['aufnahme', new Set(['mp3', 'm4a', 'wav', 'ogg', 'opus', 'flac', 'aac', 'mp4', 'mov', 'avi', 'webm', 'mkv', 'mpeg', 'mpg', 'm4v'])],
  ['office', new Set(['docx', 'xlsx', 'pptx', 'doc', 'xls', 'ppt', 'odt', 'ods', 'odp'])],
  ['bild', new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico'])],
  ['text', new Set(['md', 'mdx', 'txt', 'html', 'htm', 'vtt', 'srt'])],
]

/** Art einer Quelle aus der Endung ihres Namens; unbekannte Endungen sind `sonstige` und werden nie geschaetzt. */
export function quellArtAusName(name: string): QuellArt {
  const punkt = name.lastIndexOf('.')
  if (punkt < 0 || punkt === name.length - 1) return 'sonstige'
  const endung = name.slice(punkt + 1).toLowerCase()
  for (const [art, endungen] of ENDUNGEN) if (endungen.has(endung)) return art
  return 'sonstige'
}
