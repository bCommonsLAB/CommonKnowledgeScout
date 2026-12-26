/**
 * @fileoverview Weitere Spuren einer Quelle: Arten, Formen und Worte, gemeinsam
 * fuer Server, Dialog und Bruecke (ohne Serverteile).
 *
 * Eine neue Art braucht: Eintrag hier, Ermittlung in `weitere-spuren.ts`.
 *
 * @module quelle-loeschen
 */

export const SPUR_ARTEN = ['antworten', 'folgeantworten', 'chattitel', 'beziehungen', 'berichte', 'erfassungen', 'durchlaeufe', 'kommentare', 'sterne', 'protokoll'] as const
export type SpurArt = (typeof SPUR_ARTEN)[number]

export interface SpurenZahl { art: SpurArt; anzahl: number }
export interface SpurUngeprueft { art: SpurArt; grund: string }
export interface SammeldateiOrt { name: string; ort: string }

/** Antwort der Vorschau: was es zu den Quellen gibt. Nur Zahlen, keine Inhalte oder Personen. */
export interface SpurenVorschau {
  /** Dateien, die verschwinden (Ordner: alle darin). */
  dateien: number
  /** Verschwindet immer mit. */
  selbstverstaendlich: { twins: number; indexEintraege: number; auftraege: number }
  weitere: SpurenZahl[]
  nichtPruefbar: SpurUngeprueft[]
  sammeldateien: SammeldateiOrt[]
  hinweise: string[]
  /** `null`: Der Speicher gibt keine Auskunft. */
  papierkorb: { vorhanden: boolean; tage: number | null } | null
  /** Warum gerade nicht geloescht werden kann (laufende Verarbeitung), sonst `null`. */
  gesperrt: string | null
}

/** `{a}` = diese Datei(en), `{d}` = dieser Datei / diesen Dateien. */
const WORTE: Record<SpurArt, { eins: string; viele: string; folge: string }> = {
  antworten: {
    eins: 'gespeicherte Antwort verwendet {a}', viele: 'gespeicherte Antworten verwenden {a}',
    folge: 'Frage und Antwort fehlen dann auch im Verlauf der Fragenden. Die Verbrauchszahlen bleiben.',
  },
  folgeantworten: {
    eins: 'spätere Antwort im selben Chat kann Inhalte aus {d} weitertragen', viele: 'spätere Antworten im selben Chat können Inhalte aus {d} weitertragen',
    folge: 'Sie nennen die Datei nicht als Quelle. Sind die Antworten davor gelöscht, lassen sie sich nicht mehr zuordnen.',
  },
  chattitel: { eins: 'Chat mit solchen Antworten hat einen Titel aus der ersten Frage', viele: 'Chats mit solchen Antworten haben einen Titel aus der ersten Frage', folge: 'Statt des Titels steht dort „Titel entfernt“. Der Chat bleibt. Sind die Antworten gelöscht, lässt sich der Titel nicht mehr zuordnen.' },
  beziehungen: { eins: 'berechnete Beziehung verbindet {a} mit anderen Dokumenten', viele: 'berechnete Beziehungen verbinden {a} mit anderen Dokumenten', folge: 'Sie fehlen, bis die Beziehungen neu berechnet werden.' },
  berichte: { eins: 'Auswertung der Library bezieht {a} ein', viele: 'Auswertungen der Library beziehen {a} ein', folge: 'Die ganze Auswertung verschwindet, auch zu anderen Dokumenten.' },
  erfassungen: { eins: 'Einreichung enthält den vollen Text zu {d}', viele: 'Einreichungen enthalten den vollen Text zu {d}', folge: 'Die Einreichung verschwindet samt hochgeladenem Original im Eingangskorb.' },
  durchlaeufe: { eins: 'Aufzeichnung einer Erfassung nennt {a}', viele: 'Aufzeichnungen von Erfassungen nennen {a}', folge: 'Darin stehen Schritte, Zeiten und Dateinamen, kein Text der Datei.' },
  kommentare: { eins: 'Kommentar gehört zu {d}', viele: 'Kommentare gehören zu {d}', folge: 'Auch Kommentare anderer Personen verschwinden.' },
  sterne: { eins: 'Stern oder Merkzeichen gehört zu {d}', viele: 'Sterne oder Merkzeichen gehören zu {d}', folge: 'Auch Sterne anderer Personen verschwinden.' },
  protokoll: { eins: 'Protokoll-Eintrag enthält Ergebnis-Texte zu {d}', viele: 'Protokoll-Einträge enthalten Ergebnis-Texte zu {d}', folge: 'Nur diese Texte verschwinden. Wer wann was getan hat, bleibt mit dem Dateinamen stehen.' },
}

/** „2 gespeicherte Antworten verwenden diese Datei.“ */
export function spurSatz({ art, anzahl }: SpurenZahl, dateien = 1): string {
  const satz = anzahl === 1 ? WORTE[art].eins : WORTE[art].viele
  return `${anzahl} ${satz.replace('{a}', dateien === 1 ? 'diese Datei' : 'diese Dateien').replace('{d}', dateien === 1 ? 'dieser Datei' : 'diesen Dateien')}.`
}

export const spurFolge = (art: SpurArt): string => WORTE[art].folge

const NAMEN: Record<SpurArt, [string, string]> = {
  antworten: ['gespeicherte Antwort', 'gespeicherte Antworten'], folgeantworten: ['spätere Antwort im selben Chat', 'spätere Antworten im selben Chat'],
  chattitel: ['Chat-Titel', 'Chat-Titel'], durchlaeufe: ['Aufzeichnung einer Erfassung', 'Aufzeichnungen von Erfassungen'], beziehungen: ['Beziehung', 'Beziehungen'],
  berichte: ['Auswertung', 'Auswertungen'], erfassungen: ['Einreichung', 'Einreichungen'], kommentare: ['Kommentar', 'Kommentare'],
  sterne: ['Stern', 'Sterne'], protokoll: ['Protokoll-Text', 'Protokoll-Texte'],
}
export const spurName = (art: SpurArt): string => NAMEN[art][1]
export const spurenListe = (zahlen: readonly SpurenZahl[]): string => zahlen.map((z) => `${z.anzahl} ${NAMEN[z.art][z.anzahl === 1 ? 0 : 1]}`).join(', ')

/** Was nie geloescht wird oder sich keiner Datei zuordnen laesst; steht in Dialog und Bruecke. */
export const BLEIBT_IMMER = [
  'Antworten in anderen Chats können Inhalte ohne Quellenangabe weitertragen, zum Beispiel nach einer Themenübersicht. Das lässt sich nicht prüfen.',
  'Verbrauchszahlen der Verarbeitung bleiben: Zahlen, Zeiten und die interne Kennung der Datei, kein Text. Bei manchen Speichern lässt sich aus der Kennung der Pfad ablesen.',
  'Aufzeichnungen von Erfassungen, die ohne gespeicherte Datei endeten, können den Dateinamen enthalten. Sie lassen sich keiner Datei zuordnen.',
  'Das Protokoll nennt weiter, wer die Datei wann gelöscht hat, mit ihrem Namen.',
] as const

/** Prueft eine Auswahl aus einer Anfrage; Unbekanntes ist ein Fehler, nie ein stilles „nichts“. */
export function leseMitloeschen(roh: unknown): SpurArt[] {
  if (roh === undefined) return []
  const unbekannt = Array.isArray(roh) ? roh.filter((a) => !(SPUR_ARTEN as readonly unknown[]).includes(a)) : [roh]
  if (unbekannt.length > 0) throw new MitloeschenFehler(`mitloeschen kennt nur ${SPUR_ARTEN.join(', ')}; nicht: ${unbekannt.map(String).join(', ')}`)
  return [...new Set(roh as SpurArt[])]
}
export class MitloeschenFehler extends Error {}
