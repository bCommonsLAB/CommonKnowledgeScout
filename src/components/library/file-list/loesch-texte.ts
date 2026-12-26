/** Texte des Loesch-Dialogs: reine Funktionen, damit jeder Satz pruefbar ist. */
import { SPUR_ARTEN, spurName, spurenListe, type SpurenVorschau, type SpurenZahl } from '@/lib/quelle-loeschen/spuren-arten'
import type { LoeschAntwort } from './quelle-loeschen-request'

const REST_WORTE: Record<string, string> = {
  index: 'Eintrag in Suche und Galerie', medien: 'Bilder und Medien', segmente: 'Satz-Zeiten des Transkripts', twin: 'Transkript und Aufbereitung',
  'twin-ordner': 'Ordner mit der Aufbereitung', auftrag: 'Text in früheren Verarbeitungen',
}

const zahl = (n: number, eins: string, viele: string) => `${n} ${n === 1 ? eins : viele}`

/** Was immer mit verschwindet: wird genannt, nicht gefragt. */
export function selbstverstaendliches({ dateien, selbstverstaendlich: s }: SpurenVorschau, dateiSchonWeg: boolean): string[] {
  return [
    ...(dateiSchonWeg ? [] : [zahl(dateien, 'Datei', 'Dateien')]),
    ...(s.twins > 0 ? ['Transkript und Aufbereitung, samt Bildern'] : []),
    ...(s.indexEintraege > 0 ? ['Eintrag in Suche und Galerie, samt Übersetzungen'] : []),
    ...(s.auftraege > 0 ? [`Text in ${zahl(s.auftraege, 'früheren Verarbeitung', 'früheren Verarbeitungen')}`] : []),
  ]
}

/** Was die Anwendung nicht erreicht oder nicht pruefen kann. Nie „alles weg“ behaupten. */
export function ausserhalbSaetze(papierkorb: SpurenVorschau['papierkorb'], dateiSchonWeg: boolean): string[] {
  const korb = papierkorb === null ? 'Ob der Speicher einen Papierkorb hat, ist nicht bekannt.'
    : !papierkorb.vorhanden ? 'Dieser Speicher hat keinen Papierkorb: Die Datei ist sofort und endgültig weg.'
      : `Gelöschtes kommt in den Papierkorb des Speichers${papierkorb.tage ? ` (${papierkorb.tage} Tage)` : ''}. Endgültig weg ist es erst, wenn er geleert ist.`
  return [
    dateiSchonWeg && papierkorb?.vorhanden !== false ? 'Die Datei kann noch im Papierkorb des Speichers liegen.' : dateiSchonWeg ? '' : korb,
    'Im Zwischenspeicher des Dienstes, der Dateien ausliest, kann der Text noch eine Weile liegen. Das ist von hier aus nicht prüfbar.',
    'Frühere Sicherungen und Kopien in anderen Libraries bleiben.',
  ].filter(Boolean)
}

function summe(listen: SpurenZahl[][]): SpurenZahl[] {
  return SPUR_ARTEN.map((art) => ({ art, anzahl: listen.flat().filter((z) => z.art === art).reduce((n, z) => n + z.anzahl, 0) })).filter((z) => z.anzahl > 0)
}

export interface Zusammenfassung { titel: string; vollstaendig: boolean; weg: string[]; geblieben: string[]; fehler: string[]; hinweise: string[] }

/** Meldung nach dem Loeschen: was weg ist, was blieb und warum. */
export function fasseZusammen(antworten: readonly LoeschAntwort[]): Zusammenfassung {
  const weg = antworten.filter((a) => a.fehler === undefined)
  const mit = summe(antworten.map((a) => a.mitgeloescht))
  // Eine Antwort kann zu mehreren Dateien gehoeren: nach Datei zaehlen hiesse doppelt zaehlen.
  const bleibt = SPUR_ARTEN.map((art) => ({ art, anzahl: Math.max(0, ...antworten.flatMap((a) => a.geblieben.filter((g) => g.art === art).map((g) => g.anzahl))) })).filter((z) => z.anzahl > 0)
  const fehler = [
    ...antworten.flatMap((a) => (a.fehler === undefined ? [] : [a.fehler])),
    ...antworten.flatMap((a) => a.uebrig.map((u) => `${REST_WORTE[u.was] ?? u.was} zu „${u.name ?? a.name}“: ${u.grund}`)),
  ]
  const ungeprueft = new Map(antworten.flatMap((a) => a.nichtPruefbar.map((n) => [n.art, n.grund] as const)))
  const umfang = weg.some((a) => a.uebrig.length > 0) ? '(bis auf das oben Genannte)' : 'mit allem, was dazu gehört'
  return {
    titel: weg.length === 0 ? 'Nicht gelöscht' : fehler.length > 0 ? 'Gelöscht, aber nicht alles' : 'Gelöscht',
    vollstaendig: fehler.length === 0,
    weg: [
      ...(weg.length === 1 ? [`„${weg[0].name}“ ${umfang}`] : weg.length > 1 ? [`${weg.length} Einträge ${umfang}`] : []),
      ...(mit.length > 0 ? [spurenListe(mit)] : []),
    ],
    geblieben: bleibt.map((z) => `${antworten.length > 1 ? 'Mindestens ' : ''}${spurenListe([z])}: nicht ausgewählt`),
    fehler,
    hinweise: [...[...ungeprueft].map(([art, grund]) => `${spurName(art)} konnten nicht geprüft werden: ${grund}`), ...new Set(antworten.flatMap((a) => a.hinweise))],
  }
}
