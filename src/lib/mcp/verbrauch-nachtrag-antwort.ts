/**
 * @fileoverview Antworten von `verbrauch_nachtragen` (Welle K5): reine
 * Funktionen, die das Ergebnis der Laeufe in die Sprache der Bruecke bringen.
 *
 * Jede Antwort sagt, ob geschrieben wurde, und nennt, was NICHT nachgetragen
 * oder geschaetzt wurde — mit Grund.
 */

import { energieWhJeEinheit, rundeWh } from '@/lib/verbrauch/energie'
import type { HochrechnungErgebnis } from '@/lib/verbrauch/hochrechnung-lauf'
import { hochrechnungHinweise } from './verbrauch-hochrechnung-hinweise'
import { AUSLASS_TEXT, RUECKFALL_TEXT, STUECK_BEDEUTUNG } from '@/lib/verbrauch/hochrechnung-typen'
import { OCR_PREIS_ALT_USD, OCR_PREIS_USD, type OcrPreisErgebnis } from '@/lib/verbrauch/ocr-preis-korrektur'
import type { MesswerteNachtragErgebnis } from '@/lib/verbrauch/nachtrag-messwerte-lauf'

export function messwerteAntwort(a: { libraryId: string; vorschau: boolean; von?: string; bis?: string }, e: MesswerteNachtragErgebnis) {
  const hinweise: string[] = []
  if (a.vorschau) hinweise.push('Vorschau: nichts geschrieben. gespeichert nennt, was ein Lauf mit vorschau: false ablegen wuerde.')
  if (e.gelesen === 0) {
    hinweise.push('Der Secretary nennt zu dieser Library keine Eintraege. Das heisst nicht „kein Verbrauch": Laeufe vor Welle K1 tragen keine Library, und Metriken werden nur begrenzt aufbewahrt.')
  }
  if (e.jeSchritt.transformation) {
    hinweise.push('transformation enthaelt auch Uebersetzungen: Der Secretary kann die beiden nicht unterscheiden (dieselbe Route).')
  }
  if (e.ohneJob > 0) hinweise.push(`${e.ohneJob} Eintraege ohne Job-Kennung: nicht ablegbar, sie stehen weiter nur im Secretary (verbrauch_messwerte_lesen).`)
  if (e.unbekannteProzessoren.length > 0) {
    hinweise.push(`Unbekannte Prozessoren (${e.unbekannteProzessoren.map((p) => p.prozessor).join(', ')}): unter nicht_zugeordnet abgelegt, keinem Schritt zugeraten.`)
  }
  if (e.seitenUnbekannt > 0) hinweise.push(`${e.seitenUnbekannt} OCR-Laeufe vor Welle K3 trugen den Platzhalter „1 Token": Menge 0 gespeichert, die Seitenzahl ist fuer diese Laeufe unbekannt (die Kosten stimmen).`)
  if (e.ohneZeit > 0) hinweise.push(`${e.ohneZeit} Eintraege ohne lesbare Zeit: mit der Zeit dieses Nachtrags abgelegt.`)
  if (e.fehlerhaft > 0) hinweise.push(`${e.fehlerhaft} Eintraege stimmen selbst nicht (siehe fehlerhafteEintraege mit Grund): uebersprungen, der Rest ist verarbeitet.`)
  if (e.hochrechnungVeraltet) {
    hinweise.push(a.vorschau
      ? 'Diese Library traegt eine Hochrechnung. Mit vorschau: false kaemen neue Messwerte dazu — die Schaetzung waere dann veraltet; danach modus "hochrechnen" neu fahren.'
      : 'Die Hochrechnung dieser Library ist jetzt VERALTET: Was eben als gemessen dazukam, steckt dort noch als Schaetzung. modus "hochrechnen" neu fahren.')
  }
  if (e.abgeschnitten) hinweise.push('Obergrenze der Abrufe erreicht: Es gibt weitere Eintraege. Mit von/bis in Abschnitten nachtragen.')
  if (e.gespeichert > 0 || e.schonVorhanden > 0) hinweise.push('Danach modus "hochrechnen" fuer den Rest des Bestands.')
  return {
    libraryId: a.libraryId,
    modus: 'messwerte' as const,
    vorschau: a.vorschau,
    geschrieben: !a.vorschau,
    filter: { von: a.von ?? null, bis: a.bis ?? null },
    herkunft: 'gemessen' as const,
    gelesen: e.gelesen,
    gespeichert: e.gespeichert,
    schonVorhanden: e.schonVorhanden,
    ohneJob: e.ohneJob,
    uebersprungenMedia: e.uebersprungenMedia,
    unbekannteProzessoren: e.unbekannteProzessoren,
    seitenUnbekannt: e.seitenUnbekannt,
    ohneZeit: e.ohneZeit,
    gespeichertJeSchritt: e.jeSchritt,
    fehlerhaft: e.fehlerhaft,
    fehlerhafteEintraege: e.fehlerhafteEintraege,
    hochrechnungVeraltet: e.hochrechnungVeraltet,
    abgeschnitten: e.abgeschnitten,
    hinweise,
  }
}

export function hochrechnungAntwort(a: { libraryId: string; vorschau: boolean }, e: HochrechnungErgebnis) {
  return {
    libraryId: a.libraryId,
    modus: 'hochrechnen' as const,
    vorschau: a.vorschau,
    geschrieben: !a.vorschau,
    lauf: e.lauf,
    datum: e.datum,
    herkunft: 'hochgerechnet' as const,
    waehrung: 'USD' as const,
    schaetzungUsd: e.summeUsd,
    // Energie in Wh, obere Grenze (energie.ts); null wie schaetzungUsd, wenn es keinen Posten gibt.
    schaetzungEnergieWh: e.posten.length === 0 ? null : rundeWh(e.posten.reduce((s, p) => s + p.energieWh, 0)),
    posten: e.posten.map((p) => ({
      schritt: p.schritt,
      art: p.art,
      dokumente: p.dokumente,
      menge: p.menge,
      einheit: p.einheit,
      ohneModell: p.ohneModell,
      // modell: null = am Bestand nicht vermerkt; das Feld fehlt, wo der Schritt am Bestand kein Modell kennt.
      ...(p.modell !== undefined ? { modell: p.modell, preisJeModell: p.preisJeModell === true } : {}),
      ...(p.rueckfall !== undefined ? { rueckfall: p.rueckfall, rueckfallErklaerung: p.rueckfall === null ? null : RUECKFALL_TEXT[p.rueckfall] } : {}),
      // mengeAus: transkriptlaenge = die Sekunden sind geschaetzt, nicht an der Quelle gespeichert.
      ...(p.mengeAus !== undefined ? { mengeAus: p.mengeAus } : {}),
      ...(p.abgezogenDokumente !== undefined ? { abgezogenDokumente: p.abgezogenDokumente } : {}),
      preisJeEinheitUsd: p.preis === null ? 0 : p.preis.preisUsd,
      stichprobe: p.preis === null ? null : p.preis.stichprobe,
      schaetzungUsd: p.kostenUsd,
      energieWhJeEinheit: p.preis === null ? 0 : energieWhJeEinheit(p.einheit, p.preis.energieWhJeEinheit),
      energieWh: p.energieWh,
    })),
    ausgelassen: e.ausgelassen.map((x) => ({ ...x, erklaerung: AUSLASS_TEXT[x.grund] })),
    einheiten: STUECK_BEDEUTUNG,
    bestand: e.bestand,
    preise: e.preise,
    preiseNichtBenutzt: e.preiseNichtBenutzt.map((p) => ({ ...p, grund: `Stichprobe unter ${e.umfang.mindestJobs} Jobs` })),
    stichprobe: e.stichprobe,
    umfang: e.umfang,
    // Grundlage der geschaetzten Dauer von Aufnahmen: wert null = keine taugliche Messung; benutzbar false = unter mindestJobs, nicht benutzt.
    sekundenJeZeichen: {
      wert: e.dauer.sekundenJeZeichen === null ? null : Math.round(e.dauer.sekundenJeZeichen * 1e12) / 1e12,
      benutzbar: e.dauer.sekundenJeZeichen !== null && e.dauer.benutzbar, mindestJobs: e.dauer.mindestJobs,
      stichprobe: e.dauer.stichprobe, nichtGezaehlt: e.dauer.nichtGezaehlt,
    },
    gemessenOhneQuelle: e.gemessenOhneQuelle,
    ohneQuelleAbziehen: e.abgezogen !== null,
    abgezogen: e.abgezogen,
    ersetzt: e.geschrieben === null
      ? { wuerdeErsetzen: e.vorgaenger }
      : { neueEintraege: e.geschrieben.geschrieben, entfernteEintraege: e.geschrieben.ersetzt, abgeloesteLaeufe: e.geschrieben.ersetzteLaeufe },
    hinweise: hochrechnungHinweise(a.vorschau, e),
  }
}

export function ocrPreisAntwort(a: { libraryId: string; vorschau: boolean }, e: OcrPreisErgebnis) {
  const hinweise: string[] = []
  if (a.vorschau) hinweise.push('Vorschau: nichts geschrieben. Die Zahlen nennen, was ein Lauf mit vorschau: false umrechnen wuerde.')
  if (e.abweichend.length > 0) hinweise.push(`${e.abweichend.length} OCR-Aufrufe passen weder zum alten noch zum neuen Preis: unveraendert (siehe abweichend).`)
  if (e.inzwischenGeaendert > 0) hinweise.push(`${e.inzwischenGeaendert} Eintraege wurden waehrend des Laufs geaendert und nicht korrigiert: Lauf wiederholen.`)
  if (e.abgeschnitten) hinweise.push('Obergrenze der Eintraege erreicht: Aeltere Eintraege sind NICHT korrigiert.')
  if (e.hochrechnungVorhanden && e.korrigiert > 0) hinweise.push('Die Library traegt eine Hochrechnung mit altem OCR-Preis. Nach der Korrektur ALLER Libraries modus "hochrechnen" neu fahren.')
  return {
    libraryId: a.libraryId, modus: 'ocr_preis' as const, vorschau: a.vorschau, geschrieben: !a.vorschau, waehrung: 'USD' as const,
    preisJeSeiteUsd: { alt: OCR_PREIS_ALT_USD, neu: OCR_PREIS_USD }, ...e, hinweise,
  }
}
