/**
 * @fileoverview Vorgelegte Antwort eines Agenten: Form, Herkunft, Fingerabdruck.
 *
 * @description
 * Weg B (Owner 13.12.2026): Ein Agent leistet die Denkarbeit der
 * Transformation und legt die ROHE Antwort vor — dieselben Felder, die sonst
 * der Secretary als `structured_data` liefert. Alles danach (Pruefungen,
 * Bindungen, Kapitel, Titelbild, Frontmatter, Speichern, Ingest) laeuft im
 * selben Code der Template-Phase. Diese Datei prueft nur die Form der
 * Vorlage und haelt fest, wer sie erzeugt hat.
 *
 * Form:
 * { "felder": { <feld der vorlage>: <wert>, … },
 *   "buch": { "verzeichnis": [ … ], "zusammenfassungen": { "k3": { "summary", "keywords" }, "k9": { "inhalt": false }, … } } }
 * `buch` nur, wenn die Weiche den Buch-Ablauf waehlt. `"inhalt": false`
 * meldet ein Stueck ohne Fliesstext (Register, Literatur); es steht dann
 * nicht in der Gliederung.
 *
 * @module external-jobs/vorgelegt
 */

import { createHash } from 'crypto'
import type { Zusammenfassung } from '@/lib/external-jobs/buch/buch-eingaben'
import type { VorgelegtesBuch } from '@/lib/external-jobs/buch/buch-vorgelegt'

/** Feld im Body des Text-Feeds, das die vorgelegte Antwort traegt. */
export const VORGELEGT_FELD = 'vorgelegte_antwort'

export interface VorgelegteAntwort {
  felder: Record<string, unknown>
  buch: VorgelegtesBuch | null
}

/** Marke am Job (`parameters.vorgelegt`): Dieser Job rechnet kein Sprachmodell, er nimmt eine Vorlage an. */
export interface VorgelegtMarke {
  /** `<anbieter>/<name>`, z. B. `anthropic/claude-haiku-4-5`. */
  modell: string
  /** sha256 der vorgelegten Antwort (JSON), damit Feed und Auftrag zusammenpassen. */
  antwortFingerabdruck: string
  kurzAnnehmen: boolean
}

export function fingerabdruck(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function istObjekt(wert: unknown): wert is Record<string, unknown> {
  return wert !== null && typeof wert === 'object' && !Array.isArray(wert)
}

const MODELL_FORM = /^[a-z0-9][a-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._:-]*$/

/** Prueft die Form `<anbieter>/<name>`; wirft sonst. */
export function pruefeModell(modell: string): string {
  const m = modell.trim()
  if (!MODELL_FORM.test(m)) {
    throw new Error(`modell: "${modell}" hat nicht die Form <anbieter>/<name> (z. B. anthropic/claude-haiku-4-5).`)
  }
  return m
}

/**
 * Stempel `generated_by` fuer Twins aus einer Agenten-Antwort
 * (Twin-Datei-Contract §6: `claude/<modell>` fuer Claude-Agenten).
 */
export function erzeugerAus(modell: string): string {
  const m = pruefeModell(modell)
  const [anbieter, ...rest] = m.split('/')
  const name = rest.join('/')
  if (anbieter === 'anthropic') return `claude/${name.replace(/^claude-/, '')}`
  return `agent/${m}`
}

function leseZusammenfassungen(roh: unknown): { zusammenfassungen: Record<string, Zusammenfassung>; ohneInhalt: string[] } {
  if (!istObjekt(roh)) throw new Error('buch.zusammenfassungen muss ein Objekt { "<schluessel>": { "summary": string, "keywords": string[] } } sein.')
  const out: Record<string, Zusammenfassung> = {}
  const ohneInhalt: string[] = []
  for (const [schluessel, wert] of Object.entries(roh)) {
    if (istObjekt(wert) && wert.inhalt === false) {
      if (typeof wert.summary === 'string' && wert.summary.trim()) {
        throw new Error(`buch.zusammenfassungen["${schluessel}"] trägt "inhalt": false UND eine Zusammenfassung — nur eines von beiden.`)
      }
      ohneInhalt.push(schluessel.trim().replace(/^\[|\]$/g, ''))
      continue
    }
    if (!istObjekt(wert) || typeof wert.summary !== 'string') {
      throw new Error(`buch.zusammenfassungen["${schluessel}"] braucht "summary" als Text — oder "inhalt": false für ein Stück ohne Fließtext.`)
    }
    const keywords = Array.isArray(wert.keywords)
      ? wert.keywords.filter((k): k is string => typeof k === 'string').map((k) => k.trim()).filter(Boolean).slice(0, 12)
      : []
    out[schluessel.trim().replace(/^\[|\]$/g, '')] = { summary: wert.summary.trim(), keywords }
  }
  return { zusammenfassungen: out, ohneInhalt }
}

/**
 * Liest die vorgelegte Antwort. Eine falsche Form ist ein Fehler mit
 * Klartext — nie ein leeres Ergebnis.
 */
export function leseVorgelegteAntwort(roh: unknown): VorgelegteAntwort {
  let wert = roh
  if (typeof wert === 'string') {
    try {
      wert = JSON.parse(wert)
    } catch (fehler) {
      throw new Error(`Die vorgelegte Antwort ist kein gültiges JSON: ${fehler instanceof Error ? fehler.message : String(fehler)}`)
    }
  }
  if (!istObjekt(wert)) throw new Error('Die vorgelegte Antwort muss ein Objekt { "felder": { … }, "buch"?: { … } } sein.')
  const unbekannt = Object.keys(wert).filter((k) => k !== 'felder' && k !== 'buch')
  if (unbekannt.length > 0) throw new Error(`Die vorgelegte Antwort kennt nur "felder" und "buch"; unbekannt: ${unbekannt.join(', ')}.`)
  if (!istObjekt(wert.felder)) throw new Error('Die vorgelegte Antwort braucht "felder" als Objekt mit den Feldern der Vorlage.')
  if (wert.buch === undefined || wert.buch === null) return { felder: wert.felder, buch: null }
  if (!istObjekt(wert.buch)) throw new Error('"buch" muss ein Objekt { "verzeichnis": [ … ], "zusammenfassungen": { … } } sein.')
  if (!Array.isArray(wert.buch.verzeichnis)) throw new Error('buch.verzeichnis muss ein Array der Einträge des Inhaltsverzeichnisses sein.')
  return {
    felder: wert.felder,
    buch: { verzeichnis: wert.buch.verzeichnis, ...leseZusammenfassungen(wert.buch.zusammenfassungen) },
  }
}

/** Liest die Marke aus den Job-Parametern; null, wenn der Job keine traegt. Eine kaputte Marke ist ein Fehler. */
export function leseVorgelegtMarke(parameters: unknown): VorgelegtMarke | null {
  const roh = istObjekt(parameters) ? parameters.vorgelegt : undefined
  if (roh === undefined || roh === null) return null
  if (!istObjekt(roh) || typeof roh.modell !== 'string' || typeof roh.antwortFingerabdruck !== 'string') {
    throw new Error('Job-Parameter "vorgelegt" ist unvollständig (modell, antwortFingerabdruck).')
  }
  return { modell: pruefeModell(roh.modell), antwortFingerabdruck: roh.antwortFingerabdruck, kurzAnnehmen: roh.kurzAnnehmen === true }
}
