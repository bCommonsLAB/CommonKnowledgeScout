/**
 * Zod-Schema fuer Fassungen je Oberflaechensprache (ADR 0014).
 *
 * Zod strippt unbekannte Schluessel: ohne diesen Eintrag in den Schemata von
 * Chat-Konfiguration, Facetten, Woerterbuch und Regelsaetzen gingen die
 * Fassungen beim Laden und Speichern still verloren. Gepruefte Form:
 * `{ <sprache>: { <feld>: text } }`, nur Oberflaechensprachen, nur die
 * uebersetzbaren Felder der Gruppe (`LOCALIZED_FIELDS`).
 */

import * as z from 'zod'
import { pruefeLocalized, type LocalizedTexts } from '@ks/contracts'

export function localizedSchema<K extends string>(keys: readonly K[]) {
  return z
    .record(z.string(), z.record(z.string(), z.string()))
    .superRefine((wert, ctx) => {
      for (const grund of pruefeLocalized(wert, keys, 'localized')) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: grund })
      }
    })
    .transform((wert) => wert as LocalizedTexts<K>)
    .optional()
}
