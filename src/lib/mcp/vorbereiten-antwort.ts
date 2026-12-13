/**
 * @fileoverview Antwort von `transformation_vorbereiten` bauen (reine Funktion).
 *
 * @description
 * Drei Formen, je nach Aufruf:
 * 1. Ohne Zusatz: Weg (ein Aufruf | Buch-Ablauf), die Vorlage, gegen die
 *    geantwortet wird, und — beim Buch — der Text des Inhaltsverzeichnisses
 *    samt den Anweisungen der Zwischenschritte.
 * 2. Mit `verzeichnis`: der Plan — Gerüst mit Seiten und Schluesseln, welche
 *    Stuecke aus dem Wortlaut und welche Teile aus anderen Zusammenfassungen
 *    entstehen. Derselbe Code wie im Job (`planeBuch`).
 * 3. Mit `seiten`: der Wortlaut eines Seitenbereichs — fuer Agenten ohne
 *    Zugriff auf die Spiegel-Datei des Transkripts.
 *
 * Der erste Aufruf nennt unter `transkript.datei`, wo die Spiegel-Datei im
 * Library-Ordner liegt und ob sie den Stand der Datenbank traegt
 * (`vorlegen-spiegel.ts`); dort liest der Agent den Wortlaut zuerst.
 *
 * @module mcp
 */

import { seitenAusTranskript, seitenText, letzteSeite } from '@/lib/external-jobs/buch/buch-seiten'
import { findeInhaltsverzeichnis } from '@/lib/external-jobs/buch/buch-inhaltsverzeichnis'
import { planeBuch } from '@/lib/external-jobs/buch/buch-plan'
import { schluesselVon } from '@/lib/external-jobs/buch/buch-inhalt'
import { MIN_SAETZE } from '@/lib/external-jobs/buch/buch-seiten'
import { VORLAGE_FENSTER, VORLAGE_GERUEST, VORLAGE_PRUEFUNG, VORLAGE_TEILE } from '@/lib/external-jobs/buch/buch-vorlagen'
import { WEICHEN_TEXT } from '@/lib/external-jobs/buch/buch-weiche'
import { bestimmeVorlagenWeg } from '@/lib/external-jobs/vorgelegt/vorgelegt-pruefen'
import type { VorlegeGrundlage } from './vorlegen-grundlage'
import type { TranskriptDatei } from './vorlegen-spiegel'

/** Obergrenze fuer Wortlaut in EINER Antwort der Bruecke. */
export const MAX_SEITENTEXT_ZEICHEN = 250_000

export interface VorbereitenWunsch {
  verzeichnis?: unknown[]
  seiten?: { von: number; bis: number }
}

const ANTWORT_FORM =
  '{ "felder": { "<feld der vorlage>": <wert>, … }, "buch": { "verzeichnis": [ … ], ' +
  '"zusammenfassungen": { "<schluessel>": { "summary": string, "keywords": string[] } | { "inhalt": false }, … } } } — "buch" NUR im Buch-Ablauf. ' +
  '{ "inhalt": false } meldet ein Stück ohne Fließtext (reine Liste); es steht dann nicht in der Gliederung.'

function kopf(g: VorlegeGrundlage, datei?: TranskriptDatei) {
  const seiten = seitenAusTranskript(g.transkript)
  return {
    quelle: { sourceId: g.source.itemId, name: g.source.name },
    vorlage: g.vorlageName,
    transkript: {
      zeichen: g.transkript.length, seiten: letzteSeite(seiten), fingerabdruck: g.transkriptFingerabdruck,
      ...(datei ? { datei } : {}),
    },
  }
}

const WORTLAUT_REGEL =
  'WORTLAUT: zuerst die Datei unter transkript.datei.pfad im lokalen Library-Ordner lesen (nur bei stand „gleich"). ' +
  'Fehlt sie, weicht sie ab oder ist der Ordner lokal nicht erreichbar: NICHT still ausweichen, sondern den Anwender fragen.'

function seitenAntwort(g: VorlegeGrundlage, von: number, bis: number): Record<string, unknown> {
  if (bis < von) throw new Error(`seiten: bis (${bis}) liegt vor von (${von}).`)
  const text = seitenText(seitenAusTranskript(g.transkript), von, bis)
  if (!text) throw new Error(`seiten: Im Transkript gibt es keine Seiten ${von}–${bis} (Seitenmarker „--- Seite N ---").`)
  if (text.length > MAX_SEITENTEXT_ZEICHEN) {
    throw new Error(`seiten ${von}–${bis} sind ${text.length} Zeichen; je Aufruf höchstens ${MAX_SEITENTEXT_ZEICHEN}. Bereich teilen.`)
  }
  return { ...kopf(g), seiten: { von, bis, zeichen: text.length, text } }
}

export function baueVorbereitung(g: VorlegeGrundlage, wunsch: VorbereitenWunsch, datei?: TranskriptDatei): Record<string, unknown> {
  if (wunsch.seiten && wunsch.verzeichnis) throw new Error('Entweder seiten ODER verzeichnis — nicht beides in einem Aufruf.')
  if (wunsch.seiten) return seitenAntwort(g, wunsch.seiten.von, wunsch.seiten.bis)
  const weg = bestimmeVorlagenWeg(g.vorlage, g.transkript)
  const buchAblauf = weg.weiche?.buchAblauf === true
  const basis = {
    ...kopf(g, datei),
    weg: buchAblauf ? 'buch' : 'ein_aufruf',
    wegGrund: weg.weiche ? WEICHEN_TEXT[weg.weiche.grund] : 'ein Aufruf: Die Vorlage hat keinen Buch-Ablauf (chapters_from_source fehlt)',
    felder: weg.felder,
    // Derselbe Hinweis, den der Job fuer das Sprachmodell an die Vorlage haengt (append-custom-hint.ts).
    korrekturhinweis: g.korrekturhinweis
      ? { text: g.korrekturhinweis, gilt: 'VERBINDLICH, höchste Priorität: Der Anwender hat diese Korrektur hinterlegt; die genannten Felder exakt so setzen.' }
      : null,
    antwortForm: ANTWORT_FORM,
  }
  if (wunsch.verzeichnis) {
    if (!buchAblauf) throw new Error(`${basis.wegGrund} — ein verzeichnis gibt es hier nicht; nur die Felder der Vorlage beantworten.`)
    const geplant = planeBuch(g.transkript, wunsch.verzeichnis, weg.fensterZeichen)
    return {
      ...basis,
      geruest: geplant.geruest.eintraege.map((e) => ({
        order: e.order, title: e.title, level: e.level, author: e.author,
        vonSeite: e.startPage, bisSeite: e.endPage, schluessel: schluesselVon(e, geplant.fenster.abschnitteJeKapitel),
      })),
      plan: geplant.plan,
      befunde: geplant.befunde,
      regeln: {
        mindestSaetze: MIN_SAETZE,
        stuecke: 'Je Stück eine Zusammenfassung NUR aus dem Wortlaut seiner Seiten (Anweisung „fenster" aus dem ersten Aufruf). ' +
          'Besteht der Wortlaut nur aus Listen oder Verweisen (Register, Literatur, Anmerkungsapparat, Verzeichnisse): { "inhalt": false } statt einer Zusammenfassung. Am Wortlaut entscheiden, nicht am Titel; im Zweifel zusammenfassen.',
        teile: 'Danach je Teil eine Zusammenfassung aus den Zusammenfassungen unter „aus" (und dem Wortlaut der Einleitung, wenn genannt) — erst „ueberlang", dann „unterkapitel". ' +
          'Hat KEIN Schlüssel unter „aus" eine Zusammenfassung, bekommt der Teil keine: weglassen.',
        gliederung: 'In der Gliederung des Dokuments stehen nur Einträge mit Zusammenfassung; das Verzeichnis (toc) bleibt vollständig.',
        pruefung: 'Vor dem Vorlegen die Gliederung nach der Anweisung „pruefung" (erster Aufruf) durchsehen: Zusammenfassung passt nicht zum Titel, gibt nur Titel wieder, Seitenumfang unplausibel. Auffälliges am Wortlaut nachsehen und dem Anwender nennen — der Server prüft das beim Vorlegen NICHT.',
        ganzes: 'Zuletzt die Felder der Vorlage aus dem Vorspann (Seiten 1 bis vorspann.bisSeite, Wortlaut) und dem Gerüst mit den Zusammenfassungen.',
      },
      naechsterSchritt: 'Zu jedem Stück in plan.stuecke eine Zusammenfassung oder { "inhalt": false } erarbeiten, dann die Teile, dann transformation_vorlegen mit demselben verzeichnis.',
    }
  }
  if (!buchAblauf) {
    // Buch-Vorlage, ein Aufruf: Auch hier gehoert zur Kapiteluebersicht eine Durchsicht (Owner 13.12.2026).
    const mitKapiteln = weg.buchVorlage && weg.felder.includes('chapters')
    return {
      ...basis,
      vorlageInhalt: weg.vorlage,
      ...(mitKapiteln ? { anweisungen: { pruefung: VORLAGE_PRUEFUNG } } : {}),
      naechsterSchritt: `${WORTLAUT_REGEL} Dann die Felder der Vorlage beantworten und transformation_vorlegen mit antwort { felder }.` +
        (mitKapiteln
          ? ' KAPITEL: Vor dem Vorlegen die chapters nach der Anweisung „pruefung" durchsehen — der Server prüft das beim Vorlegen nicht. Kapitel ohne Zusammenfassung nimmt der Server nicht in die Gliederung auf.'
          : ''),
    }
  }
  const bereich = findeInhaltsverzeichnis(seitenAusTranskript(g.transkript))
  if (!bereich) throw new Error('Die Weiche wählt den Buch-Ablauf, das Inhaltsverzeichnis ist aber nicht auffindbar — das ist ein Fehler im Server.')
  return {
    ...basis,
    vorlageInhalt: weg.vorlage,
    fensterZeichen: weg.fensterZeichen,
    verzeichnis: { vonSeite: bereich.vonSeite, bisSeite: bereich.bisSeite, text: bereich.text },
    anweisungen: { geruest: VORLAGE_GERUEST, fenster: VORLAGE_FENSTER, teile: VORLAGE_TEILE, pruefung: VORLAGE_PRUEFUNG },
    naechsterSchritt:
      '1. verzeichnis.text nach der Anweisung „geruest" in Einträge lesen. 2. transformation_vorbereiten erneut mit verzeichnis: [Einträge] — die Antwort ist der Plan mit Seiten und Schlüsseln. ' +
      `3. Zusammenfassungen erarbeiten. 4. transformation_vorlegen. ${WORTLAUT_REGEL}`,
  }
}
