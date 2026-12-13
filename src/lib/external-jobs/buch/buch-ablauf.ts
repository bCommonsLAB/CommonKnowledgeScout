/**
 * @fileoverview Buch-Ablauf: Gerüst aus der Quelle, Zusammenfassungen in Fenstern.
 *
 * @description
 * Owner-Vorgabe 12.12.2026 (Handover „Buch-Transformation"):
 * 1. Gerüst — ein kleiner Aufruf liest das Inhaltsverzeichnis, die Seiten
 *    legt der Code fest (buch-geruest.ts).
 * 2. Fenster — aufeinander folgende Kapitel in Bloecken von
 *    `chapters_window_chars` Zeichen; ein Aufruf je Block fasst jedes
 *    Kapitel einzeln zusammen (statt eines Aufrufs je Kapitel).
 * 3. Teile — Kapitel mit Unterkapiteln und ueberlange Kapitel aus den
 *    Zusammenfassungen ihrer Bestandteile.
 * 4. Gliederung — nur Eintraege mit Zusammenfassung (buch-inhalt.ts); ob
 *    ein Eintrag Inhalt hat, entscheidet der Fenster-Aufruf am Wortlaut.
 * 5. Pruefung — ein Aufruf sieht die fertige Gliederung durch und meldet
 *    Unstimmigkeiten (buch-pruefung.ts); er korrigiert nichts.
 * 6. Ganzes — die Vorlage der Library bekommt Vorspann + Gerüst mit allen
 *    Zusammenfassungen statt des Rohtexts (in phase-template.ts).
 *
 * Kein Aufruf sieht das ganze Buch: gegen „Lost in the Middle" und gegen
 * Kontextueberlauf bei 700+ Seiten.
 *
 * @module external-jobs/buch
 */

import { seitenAusTranskript } from './buch-seiten'
import { findeInhaltsverzeichnis } from './buch-inhaltsverzeichnis'
import { bildeGeruest } from './buch-geruest'
import { leseVerzeichnisEintraege } from './buch-antworten'
import { planeFenster } from './buch-fenster'
import { stueckText, teilBlock, teilHatInhalt, type Zusammenfassung } from './buch-eingaben'
import { kapitelOhneInhalt, weggelassenAttribute } from './buch-inhalt'
import { pruefeGliederung, pruefZeilen } from './buch-pruefung'
import { fasseListeZusammen, rufeVorlage, type BuchRahmen } from './buch-aufrufe'
import { VORLAGE_FENSTER, VORLAGE_GERUEST, VORLAGE_TEILE } from './buch-vorlagen'
import { baueBuchErgebnis, type BuchErgebnis } from './buch-ergebnis'

export { umschlagAusSeiteEins, type BuchErgebnis } from './buch-ergebnis'

export async function fuehreBuchAblaufAus(r: BuchRahmen, transkript: string, fensterZeichen: number): Promise<BuchErgebnis> {
  const seiten = seitenAusTranskript(transkript)
  const bereich = findeInhaltsverzeichnis(seiten)
  // Die Weiche (buch-weiche.ts) laesst den Ablauf nur mit Verzeichnis zu; hier ist das eine Zusicherung.
  if (!bereich) throw new Error('Buch-Ablauf: kein Inhaltsverzeichnis im Transkript; ohne Gerüst kein kapitelweiser Ablauf.')

  // 1. Gerüst
  const gelesen = leseVerzeichnisEintraege(await rufeVorlage(r, VORLAGE_GERUEST, bereich.text))
  const geruest = bildeGeruest(gelesen.eintraege, bereich, seiten)
  const eintraege = geruest.eintraege
  if (eintraege.length === 0) throw new Error('Buch-Ablauf: Aus dem Inhaltsverzeichnis ließ sich kein Eintrag belegen.')
  const befunde = [...gelesen.befunde, ...geruest.befunde]
  await r.melde('buch_geruest', { vonSeite: bereich.vonSeite, bisSeite: bereich.bisSeite, eintraege: eintraege.length, versatz: geruest.versatz, seiten: geruest.seiten, befunde: befunde.length })

  // 2. Fenster
  const nachOrder = new Map(eintraege.map((e) => [e.order, e]))
  const plan = planeFenster(eintraege, seiten, fensterZeichen)
  const stuecke = plan.fenster.flatMap((f) => f.stuecke)
  const fenster = await fasseListeZusammen(r, 'fenster', VORLAGE_FENSTER,
    stuecke.map((s) => ({ schluessel: s.schluessel, text: stueckText(s, nachOrder, seiten) })), fensterZeichen, true)
  const ergebnisse = new Map<string, Zusammenfassung>(fenster.ergebnisse)
  befunde.push(...fenster.befunde)
  let aufrufe = 1 + fenster.aufrufe

  // 3. Teile — erst ueberlange Kapitel (aus Abschnitten), dann Kapitel mit Unterkapiteln.
  // Nur Teile mit mindestens einem Bestandteil, der eine Zusammenfassung hat.
  const ueberlang = eintraege.map((_, i) => i).filter((i) => plan.abschnitteJeKapitel.has(eintraege[i].order))
  const mitUnterkapiteln = eintraege.map((_, i) => i).filter((i) => eintraege[i].hatUnterkapitel)
  for (const [schritt, alle] of [['teile_abschnitte', ueberlang], ['teile', mitUnterkapiteln]] as const) {
    const indizes = alle.filter((i) => teilHatInhalt(eintraege, i, ergebnisse, plan.abschnitteJeKapitel.get(eintraege[i].order)))
    if (indizes.length === 0) continue
    const teile = await fasseListeZusammen(r, schritt, VORLAGE_TEILE, indizes.map((i) => ({
      schluessel: `t${eintraege[i].order}`,
      text: teilBlock(eintraege, i, ergebnisse, plan.abschnitteJeKapitel.get(eintraege[i].order), seiten),
    })), fensterZeichen)
    for (const [k, v] of teile.ergebnisse) ergebnisse.set(k, v)
    befunde.push(...teile.befunde)
    aufrufe += teile.aufrufe
  }

  // 4. Gliederung und Eingabe fuer das Ganze
  const ohneInhalt = kapitelOhneInhalt(eintraege, plan.abschnitteJeKapitel, fenster.ohneInhalt)
  const abschluss = baueBuchErgebnis({ eintraege, ergebnisse, ohneInhalt, seiten, vorspannBis: bereich.bisSeite, geruestSeiten: geruest.seiten, befunde, aufrufe })
  const ergebnis = abschluss.ergebnis
  // Ohne ein einziges Kapitel mit Inhalt waere das Ganze eine Antwort aus dem Vorspann allein — kein Ergebnis, sondern ein Fehler.
  if (ergebnis.chapters.length === 0) throw new Error('Buch-Ablauf: Kein Eintrag des Inhaltsverzeichnisses hat eine Zusammenfassung; ohne Gliederung kein Ergebnis.')
  await r.melde('buch_zusammenfassungen', { aufrufe, verzeichnis: eintraege.length, kapitel: ergebnis.chapters.length, mitZusammenfassung: abschluss.mitZusammenfassung, befunde: ergebnis.befunde.length })
  if (ergebnis.weggelassen.length > 0) await r.melde('buch_ohne_inhalt', weggelassenAttribute(ergebnis.weggelassen))
  await r.melde('buch_ueberblick', { tiefe: abschluss.ueberblickTiefe, eintraege: abschluss.ueberblickEintraege, kapitel: ergebnis.chapters.length })

  // 5. Pruefung — meldet nur, aendert nichts.
  const pruefung = await pruefeGliederung(r, pruefZeilen(abschluss.gliederung, abschluss.zusammenfassung), ergebnis.weggelassen)
  ergebnis.aufrufe += 1
  ergebnis.befunde.push(...pruefung.befunde)
  if (pruefung.fehler) ergebnis.befunde.push(`Prüfschritt nicht gelaufen: ${pruefung.fehler}`)
  await r.melde('buch_pruefung', { geprueft: pruefung.geprueft, anzahl: pruefung.auffaelligkeiten.length, auffaelligkeiten: pruefung.auffaelligkeiten, fehler: pruefung.fehler })
  return ergebnis
}
