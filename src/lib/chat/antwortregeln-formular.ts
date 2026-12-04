/**
 * Benannte Regelsätze im Settings-Formular (Owner 09.11.2026).
 *
 * Das Formular führt die Regelsätze als Liste `{ name, text }` (react-hook-form
 * kann Listen, keine Records); gespeichert wird `Record<name, text>` wie im
 * Server-Schema (`config.ts`). Die Prüfung ist dieselbe wie auf dem Server
 * (`pruefeAntwortregelnZuFacetten`), nur die Fehlerpfade zeigen auf die
 * Listenfelder, damit sie unter dem richtigen Eingabefeld stehen.
 */

import * as z from 'zod'
import { pruefeRegelsatzBezeichnung, regelsatzText, type AntwortregelnEintrag, type LocalizedTexts } from '@ks/contracts'
import { pruefeAntwortregeln, REGELSATZ_NAME_RE, type RegelFacette } from './antwortregeln'

export interface RegelsatzEintrag {
  name: string
  text: string
  /** Bezeichnung für Besucher (01.12.2026): nur damit steht der Regelsatz als „Art der Antwort" zur Wahl. */
  label?: string
  /** Ein Satz Erklärung zur Bezeichnung. */
  description?: string
  /** Fassungen je Oberflächensprache (ADR 0014); das Formular reicht sie unverändert durch. */
  localized?: LocalizedTexts<'label' | 'description'>
}

/**
 * Liste des Formulars → Record fürs Speichern (Namen getrimmt). Ohne
 * Bezeichnung bleibt der Eintrag reiner Text wie bisher, sonst
 * `{ text, label, description? }`.
 */
export function variantenAlsRecord(eintraege: ReadonlyArray<RegelsatzEintrag>): Record<string, AntwortregelnEintrag> {
  return Object.fromEntries(eintraege.map((e): [string, AntwortregelnEintrag] => {
    const label = e.label?.trim()
    const description = e.description?.trim()
    if (!label && !description) return [e.name.trim(), e.text]
    return [e.name.trim(), { text: e.text, ...(label ? { label } : {}), ...(description ? { description } : {}), ...(e.localized ? { localized: e.localized } : {}) }]
  }))
}

/** Gespeicherter Record → Liste des Formulars (beide Formen eines Eintrags). */
export function variantenAlsListe(varianten: Record<string, AntwortregelnEintrag> | undefined): RegelsatzEintrag[] {
  return Object.entries(varianten ?? {}).map(([name, eintrag]) => ({
    name,
    text: regelsatzText(eintrag),
    label: typeof eintrag === 'string' ? '' : eintrag.label ?? '',
    description: typeof eintrag === 'string' ? '' : eintrag.description ?? '',
    ...(typeof eintrag !== 'string' && eintrag.localized ? { localized: eintrag.localized } : {}),
  }))
}

/**
 * Zod-Refinement des Chat-Formulars: `antwortregeln` wie bisher, dazu je
 * Regelsatz Name (Form, doppelt) und Platzhalter. Pfade zeigen auf
 * `antwortregelnVarianten.<i>.name`, `.text`, `.label` bzw. `.description`.
 */
export function pruefeAntwortregelnFormular(
  cfg: { antwortregeln?: string; antwortregelnVarianten?: RegelsatzEintrag[]; gallery?: { facets?: RegelFacette[] } },
  ctx: z.RefinementCtx,
): void {
  const facets = cfg.gallery?.facets ?? []
  for (const f of pruefeAntwortregeln(cfg.antwortregeln, facets)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['antwortregeln'], message: `${f.platzhalter}: ${f.grund}` })
  }
  const gesehen = new Set<string>()
  ;(cfg.antwortregelnVarianten ?? []).forEach((e, i) => {
    const name = e.name.trim()
    if (!REGELSATZ_NAME_RE.test(name)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['antwortregelnVarianten', i, 'name'], message: 'Name: klein, a-z, 0-9, - und _' })
    } else if (gesehen.has(name)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['antwortregelnVarianten', i, 'name'], message: `Regelsatz „${name}" gibt es schon` })
    }
    gesehen.add(name)
    if (!e.text.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['antwortregelnVarianten', i, 'text'], message: 'Regelsatz ohne Text — Eintrag entfernen oder füllen' })
    }
    // Bezeichnung und Erklärung: dieselbe Regel wie auf dem Server; der Fehler steht am passenden Feld.
    for (const grund of pruefeRegelsatzBezeichnung({ text: e.text, label: e.label, description: e.description })) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['antwortregelnVarianten', i, grund.startsWith('Erklärung höchstens') ? 'description' : 'label'], message: grund })
    }
    for (const f of pruefeAntwortregeln(e.text, facets)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['antwortregelnVarianten', i, 'text'], message: `${f.platzhalter}: ${f.grund}` })
    }
  })
}
