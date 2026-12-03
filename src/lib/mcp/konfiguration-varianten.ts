/**
 * @fileoverview Benannte Regelsaetze ueber die Bruecke (Bereich `antwortregeln`).
 *
 * @description
 * Ein Regelsatz ist gespeichert als reiner Text oder als
 * `{ text, label?, description? }` (`@ks/contracts` `antwort-arten.ts`). Die
 * Bruecke haelt beide Seiten getrennt, damit aeltere Aufrufer weiter passen:
 * `varianten` bleibt `{ name: text }`, die Bezeichnungen fuer Besucher
 * („Art der Antwort" in der Fragen-Sektion) stehen daneben unter
 * `bezeichnungen`. Ein Text-Update laesst die Bezeichnung stehen, ein
 * Bezeichnungs-Update den Text.
 *
 * @module mcp
 */

import { regelsatzLabel, regelsatzText, type AntwortregelnEintrag } from '@ks/contracts'

export interface BezeichnungEingabe {
  /** Bezeichnung fuer Besucher; leerer String nimmt den Regelsatz aus der Auswahl. */
  label: string
  /** Ein Satz Erklaerung; leer oder weggelassen = keine. */
  description?: string
}

type Varianten = Record<string, AntwortregelnEintrag>

function alsVarianten(wert: unknown): Varianten {
  return wert !== null && typeof wert === 'object' && !Array.isArray(wert) ? (wert as Varianten) : {}
}

/** Speicherform: ohne Bezeichnung reiner Text (wie bisher), sonst das Objekt. */
function alsEintrag(text: string, label: string | undefined, description: string | undefined): AntwortregelnEintrag {
  if (!label) return text
  return { text, label, ...(description ? { description } : {}) }
}

function beschreibung(eintrag: AntwortregelnEintrag | undefined): string | undefined {
  if (eintrag === undefined || typeof eintrag === 'string') return undefined
  const d = eintrag.description?.trim()
  return d ? d : undefined
}

/** Lesesicht: Texte und Bezeichnungen getrennt. */
export function variantenSicht(roh: unknown): { varianten: Record<string, string>; bezeichnungen: Record<string, BezeichnungEingabe> } {
  const varianten: Record<string, string> = {}
  const bezeichnungen: Record<string, BezeichnungEingabe> = {}
  for (const [name, eintrag] of Object.entries(alsVarianten(roh))) {
    varianten[name] = regelsatzText(eintrag)
    const label = regelsatzLabel(eintrag)
    const d = beschreibung(eintrag)
    if (label) bezeichnungen[name] = { label, ...(d ? { description: d } : {}) }
  }
  return { varianten, bezeichnungen }
}

/**
 * Neuer Stand von `antwortregelnVarianten`. Texte zuerst (leer loescht den
 * Regelsatz samt Bezeichnung), dann Bezeichnungen. Eine Bezeichnung fuer einen
 * Regelsatz, den es danach nicht gibt, wirft (no-silent-fallbacks).
 */
export function wendeVariantenAn(
  alt: unknown,
  texte: Record<string, string> | undefined,
  bezeichnungen: Record<string, BezeichnungEingabe> | undefined,
): { varianten: Varianten; geaendert: string[] } {
  const altV = alsVarianten(alt)
  const neu: Varianten = { ...altV }
  const geaendert: string[] = []
  for (const [name, wert] of Object.entries(texte ?? {})) {
    const text = wert.trim()
    const vorher = altV[name]
    if ((vorher === undefined ? undefined : regelsatzText(vorher)) !== (text === '' ? undefined : text)) geaendert.push(`varianten.${name}`)
    if (text === '') delete neu[name]
    else neu[name] = alsEintrag(text, vorher === undefined ? undefined : regelsatzLabel(vorher), beschreibung(vorher))
  }
  for (const [name, wert] of Object.entries(bezeichnungen ?? {})) {
    const eintrag = neu[name]
    if (eintrag === undefined) {
      throw new Error(`bezeichnungen: Regelsatz „${name}" gibt es nicht — vorhanden: ${Object.keys(neu).join(', ') || 'keiner'}`)
    }
    const label = wert.label.trim()
    const d = wert.description?.trim() ?? ''
    if (!label && d) throw new Error(`bezeichnungen.${name}: Erklaerung ohne Bezeichnung`)
    const naechster = alsEintrag(regelsatzText(eintrag), label || undefined, d || undefined)
    if (JSON.stringify(naechster) !== JSON.stringify(alsEintrag(regelsatzText(eintrag), regelsatzLabel(eintrag), beschreibung(eintrag)))) geaendert.push(`bezeichnungen.${name}`)
    neu[name] = naechster
  }
  return { varianten: neu, geaendert }
}
