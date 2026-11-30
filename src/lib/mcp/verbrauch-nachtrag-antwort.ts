/**
 * @fileoverview Antworten von `verbrauch_nachtragen` (Welle K5): reine
 * Funktionen, die das Ergebnis der Laeufe in die Sprache der Bruecke bringen.
 *
 * Jede Antwort sagt, ob geschrieben wurde, und nennt, was NICHT nachgetragen
 * oder geschaetzt wurde — mit Grund.
 */

import type { HochrechnungErgebnis } from '@/lib/verbrauch/hochrechnung-lauf'
import { AUSLASS_TEXT, STUECK_BEDEUTUNG } from '@/lib/verbrauch/hochrechnung-typen'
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
  const hinweise: string[] = ['Alle Betraege sind Schaetzungen (herkunft hochgerechnet): in den Ansichten mit ≈, nie als Messwert.']
  if (a.vorschau) hinweise.push('Vorschau: nichts geschrieben.')
  if (e.stichprobe.eintraege === 0) {
    hinweise.push('Die Stichprobe ist leer: Auf der Plattform gibt es keinen gemessenen Lauf, also keinen Preis und keine Schaetzung. Erst modus "messwerte" fahren oder Laeufe messen.')
  } else {
    hinweise.push(`Stichprobe plattformweit: ${e.stichprobe.eintraege} gemessene Eintraege aus ${e.stichprobe.librariesMitMesswerten} von ${e.stichprobe.libraries} Libraries. Kurz nach Beginn der Messung ist sie klein — je Posten steht, worauf sein Preis beruht.`)
  }
  if (e.stichprobe.nichtGelesen > 0) hinweise.push(`${e.stichprobe.nichtGelesen} Libraries liessen sich nicht lesen und fehlen in der Stichprobe; der Lauf ist trotzdem gerechnet.`)
  if (e.stichprobe.abgeschnitten > 0) hinweise.push(`${e.stichprobe.abgeschnitten} Libraries haben mehr gemessene Eintraege als die Obergrenze; ihre Stichprobe ist unvollstaendig.`)
  const ohneQuelle = Object.entries(e.gemessenOhneQuelle)
  if (ohneQuelle.length > 0) {
    hinweise.push(
      `Gemessene Eintraege ohne Quell-Kennung (${ohneQuelle.map(([schritt, n]) => `${schritt}: ${n}`).join(', ')}): Ihre Quellen sind nicht erkennbar und koennen zusaetzlich geschaetzt sein — die Schaetzung ist dann um diese Laeufe zu hoch.`,
    )
  }
  if (e.bestand.seitenAusTransformation > 0) {
    hinweise.push(
      `Bei ${e.bestand.seitenAusTransformation} PDF stammt die Seitenzahl aus dem Feld pages der Transformation: vom Sprachmodell aus dem Text gelesen, nicht vom Anbieter der Texterkennung abgerechnet.`,
    )
  }
  if (e.bestand.mitTranskript > 0 && e.bestand.mitSeitenzahl === 0 && e.bestand.mitDauer === 0) {
    hinweise.push('An keiner Quelle ist eine Seitenzahl oder Dauer gespeichert: Die Extraktion wird je Dokument geschaetzt.')
  }
  if (e.vorgaenger.laeufe.length > 1) hinweise.push(`Es stehen Eintraege mehrerer frueherer Laeufe da (${e.vorgaenger.laeufe.join(', ')}); die Ansichten zaehlen nur den juengsten.`)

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
    posten: e.posten.map((p) => ({
      schritt: p.schritt,
      art: p.art,
      dokumente: p.dokumente,
      menge: p.menge,
      einheit: p.einheit,
      ohneModell: p.ohneModell,
      preisJeEinheitUsd: p.preis === null ? 0 : p.preis.preisUsd,
      stichprobe: p.preis === null ? null : p.preis.stichprobe,
      schaetzungUsd: p.kostenUsd,
    })),
    ausgelassen: e.ausgelassen.map((x) => ({ ...x, erklaerung: AUSLASS_TEXT[x.grund] })),
    einheiten: STUECK_BEDEUTUNG,
    bestand: e.bestand,
    preise: e.preise,
    stichprobe: e.stichprobe,
    gemessenOhneQuelle: e.gemessenOhneQuelle,
    ersetzt: e.geschrieben === null
      ? { wuerdeErsetzen: e.vorgaenger }
      : { neueEintraege: e.geschrieben.geschrieben, entfernteEintraege: e.geschrieben.ersetzt, abgeloesteLaeufe: e.geschrieben.ersetzteLaeufe },
    hinweise,
  }
}
