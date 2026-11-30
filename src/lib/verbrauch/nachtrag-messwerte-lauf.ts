/**
 * @fileoverview Messwerte des Secretary als `gemessen` nachtragen (Welle K5,
 * Teil 1): blaettert durch ALLE Eintraege einer Library und legt jeden mit
 * Job-Kennung ab.
 *
 * Schon gespeichert ist ein Lauf, wenn sein `process_id` irgendwo in der
 * Library steht — nicht nur am selben Schritt. Live gespeicherte
 * Uebersetzungen, Beziehungen oder Cover-Bilder tragen einen anderen Schritt
 * als der Prozessor des Secretary verraet; ohne diese Pruefung zaehlten sie
 * doppelt.
 *
 * In der Vorschau wird nichts geschrieben; gezaehlt wird dasselbe.
 */

import { leseGespeicherteProzessIds, leseHochrechnungen } from '@/lib/repositories/erschliessung-hochrechnung-repo'
import { speichereVerbrauchAufruf } from '@/lib/repositories/erschliessung-verbrauch-repo'
import type { FehlerhafterMesswert, SecretaryMesswertEintrag } from '@/lib/secretary/metrics'
import type { VerbrauchSchritt } from './erschliessung-typen'
import { ordneMesswertEin } from './nachtrag-messwerte'

/** Eintraege je Abruf (Obergrenze der Route). */
export const NACHTRAG_PRO_SEITE = 500
/** Hoechstens so viele Abrufe je Lauf; wird die Grenze erreicht, sagt das Ergebnis es. */
export const NACHTRAG_MAX_SEITEN = 200

export interface MesswertSeite {
  entries: SecretaryMesswertEintrag[]
  /** `null` = letzte Seite. */
  nextOffset: number | null
  /** Eintraege der Seite, die schon beim Lesen nicht dem erwarteten Aufbau entsprachen. */
  fehlerhaft: FehlerhafterMesswert[]
}

/** So viele fehlerhafte Eintraege nennt das Ergebnis einzeln; gezaehlt werden alle. */
export const FEHLERHAFT_LISTE_MAX = 50

export interface MesswerteNachtragAuftrag {
  libraryId: string
  vorschau: boolean
  /** Zeit des Laufs (ISO); gilt fuer Eintraege ohne eigene Zeit. */
  jetzt: string
  /** Liest eine Seite der Messwerte ab `offset` (Library und Zeitraum stecken im Aufrufer). */
  leseSeite: (offset: number, limit: number) => Promise<MesswertSeite>
}

export interface MesswerteNachtragErgebnis {
  gelesen: number
  /** In der Vorschau: so viele WUERDEN gespeichert. */
  gespeichert: number
  schonVorhanden: number
  /** Eintraege ohne Job-Kennung: nicht ablegbar. */
  ohneJob: number
  /** Aufloesen und Laden von Web-Quellen: kein Modell, nicht abgelegt. */
  uebersprungenMedia: number
  /** Prozessoren, die keinem Schritt zugeordnet sind (abgelegt unter `nicht_zugeordnet`). */
  unbekannteProzessoren: Array<{ prozessor: string; eintraege: number }>
  /** OCR-Laeufe vor Welle K3 mit dem Platzhalter „1 Token": Menge 0, Seitenzahl unbekannt. */
  seitenUnbekannt: number
  /** Eintraege ohne lesbare Zeit: abgelegt mit der Zeit des Nachtrags. */
  ohneZeit: number
  jeSchritt: Partial<Record<VerbrauchSchritt, number>>
  /** true = die Obergrenze der Abrufe ist erreicht, es gibt weitere Eintraege. */
  abgeschnitten: boolean
  /** Eintraege, die selbst nicht stimmen: uebersprungen, in `gelesen` mitgezaehlt. In Vorschau und Lauf dieselbe Zahl. */
  fehlerhaft: number
  /** Die ersten fehlerhaften Eintraege mit Grund (hoechstens `FEHLERHAFT_LISTE_MAX`). */
  fehlerhafteEintraege: FehlerhafterMesswert[]
  /** true = die Library traegt eine Hochrechnung, und dieser Lauf legt neue Messwerte ab (Vorschau: wuerde ablegen) — sie ist dann veraltet. */
  hochrechnungVeraltet: boolean
}

export async function trageMesswerteNach(a: MesswerteNachtragAuftrag): Promise<MesswerteNachtragErgebnis> {
  const vorhanden = await leseGespeicherteProzessIds(a.libraryId)
  const unbekannt = new Map<string, number>()
  const e: MesswerteNachtragErgebnis = {
    gelesen: 0, gespeichert: 0, schonVorhanden: 0, ohneJob: 0, uebersprungenMedia: 0,
    unbekannteProzessoren: [], seitenUnbekannt: 0, ohneZeit: 0, jeSchritt: {}, abgeschnitten: false,
    fehlerhaft: 0, fehlerhafteEintraege: [], hochrechnungVeraltet: false,
  }
  const merke = (f: FehlerhafterMesswert) => {
    e.gelesen += 1
    e.fehlerhaft += 1
    if (e.fehlerhafteEintraege.length < FEHLERHAFT_LISTE_MAX) e.fehlerhafteEintraege.push(f)
  }

  let offset: number | null = 0
  for (let seite = 0; offset !== null; seite += 1) {
    if (seite >= NACHTRAG_MAX_SEITEN) {
      e.abgeschnitten = true
      break
    }
    const antwort: MesswertSeite = await a.leseSeite(offset, NACHTRAG_PRO_SEITE)
    antwort.fehlerhaft.forEach(merke)
    for (const eintrag of antwort.entries) {
      const einordnung = ordneMesswertEin(eintrag, a.jetzt)
      if (einordnung.art === 'fehlerhaft') { merke({ prozessId: eintrag.process_id === '' ? null : eintrag.process_id, grund: einordnung.grund }); continue }
      e.gelesen += 1
      if (einordnung.art === 'ohne_job') { e.ohneJob += 1; continue }
      if (einordnung.art === 'media') { e.uebersprungenMedia += 1; continue }
      if (vorhanden.has(einordnung.aufruf.prozessId)) { e.schonVorhanden += 1; continue }

      if (!a.vorschau) {
        const ergebnis = await speichereVerbrauchAufruf({ libraryId: a.libraryId, ...einordnung.schluessel }, einordnung.aufruf)
        if (ergebnis === 'schon_vorhanden') { e.schonVorhanden += 1; continue }
      }
      vorhanden.add(einordnung.aufruf.prozessId)
      e.gespeichert += 1
      e.jeSchritt[einordnung.schluessel.schritt] = (e.jeSchritt[einordnung.schluessel.schritt] ?? 0) + 1
      if (einordnung.seitenUnbekannt) e.seitenUnbekannt += 1
      if (einordnung.ohneZeit) e.ohneZeit += 1
      if (einordnung.unbekannterProzessor !== null) unbekannt.set(einordnung.unbekannterProzessor, (unbekannt.get(einordnung.unbekannterProzessor) ?? 0) + 1)
    }
    if (antwort.nextOffset !== null && antwort.nextOffset <= offset) {
      throw new Error(`Messwerte nachtragen: Der Secretary nennt als naechsten Abruf ${antwort.nextOffset}, nicht nach ${offset} — das Blaettern wuerde nicht enden`)
    }
    offset = antwort.nextOffset
  }
  // Neue Messwerte machen eine bestehende Schaetzung alt: Was jetzt gemessen ist, steckt dort noch als Schaetzung.
  if (e.gespeichert > 0) e.hochrechnungVeraltet = (await leseHochrechnungen(a.libraryId)).length > 0
  e.unbekannteProzessoren = [...unbekannt].map(([prozessor, eintraege]) => ({ prozessor, eintraege })).sort((x, y) => x.prozessor.localeCompare(y.prozessor))
  return e
}
