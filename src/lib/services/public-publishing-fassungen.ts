/**
 * @fileoverview Fassungen der Veroeffentlichungs-Texte je Oberflaechensprache (ADR 0014).
 *
 * @description
 * Die Grundfassung bleibt in den bekannten Feldern (`publicName`,
 * `gallery.headline`, …). Die Fassungen liegen daneben in `localized` der
 * jeweiligen Gruppe. Eingabe der Schreibwege (Formular-Route, Bruecke) ist
 * nach Sprache gegliedert, so wie ein Uebersetzer sie liefert:
 *
 *   { fr: { publicName: '…', gallery: { headline: '…' }, story: {…}, mitreden: {…} } }
 *
 * Merge-Semantik wie bei den Text-Gruppen: `undefined` = unveraendert,
 * `''` = Fassung dieses Feldes loeschen (dann gilt die Grundfassung).
 *
 * @module services
 */

import { z } from 'zod'
import { LOCALIZED_FIELDS, pruefeLocalized, type LocalizedTexts } from '@ks/contracts'
import { SUPPORTED_LOCALES, type Locale } from '@ks/i18n'
import type { PublicPublishing } from './public-publishing-validation'

type Gruppe = 'gallery' | 'story' | 'mitreden'
const GRUPPEN: readonly Gruppe[] = ['gallery', 'story', 'mitreden']

const TEXT = z.string().max(2000)
const feldObjekt = (keys: readonly string[]) =>
  z.object(Object.fromEntries(keys.map((k) => [k, TEXT.optional()]))).strict()

/** Fassung EINER Sprache, wie Bruecke und Formular sie schicken. */
export const FASSUNG_SCHEMA = z.object({
  publicName: z.string().max(200).optional(),
  description: TEXT.optional(),
  gallery: feldObjekt(LOCALIZED_FIELDS.gallery).optional(),
  story: feldObjekt(LOCALIZED_FIELDS.story).optional(),
  mitreden: feldObjekt(LOCALIZED_FIELDS.mitreden).optional(),
}).strict()

export type FassungEingabe = z.infer<typeof FASSUNG_SCHEMA>

/** Fassungen je Sprache; nur die Oberflaechensprachen sind erlaubt. */
export const FASSUNGEN_SCHEMA = z.object(
  Object.fromEntries(SUPPORTED_LOCALES.map((l) => [l, FASSUNG_SCHEMA.optional()])) as Record<Locale, z.ZodOptional<typeof FASSUNG_SCHEMA>>,
).strict()

export type FassungenEingabe = Partial<Record<Locale, FassungEingabe>>

/** Feldweiser Merge einer `localized`-Map; `''` loescht, leere Sprachen und leere Maps fallen weg. */
export function mergeLocalized<K extends string>(
  alt: LocalizedTexts<K> | undefined,
  neu: Partial<Record<Locale, Partial<Record<K, string>> | undefined>>,
): LocalizedTexts<K> | undefined {
  const ergebnis: LocalizedTexts<K> = { ...(alt ?? {}) }
  for (const locale of SUPPORTED_LOCALES) {
    const eingabe = neu[locale]
    if (!eingabe) continue
    const fassung: Partial<Record<K, string>> = { ...(ergebnis[locale] ?? {}) }
    for (const [key, wert] of Object.entries(eingabe) as Array<[K, string | undefined]>) {
      if (wert === undefined) continue
      if (wert.trim() === '') delete fassung[key]
      else fassung[key] = wert
    }
    if (Object.keys(fassung).length > 0) ergebnis[locale] = fassung
    else delete ergebnis[locale]
  }
  return Object.keys(ergebnis).length > 0 ? ergebnis : undefined
}

function mitLocalized<T extends object>(gruppe: T | undefined, localized: unknown): T | undefined {
  if (localized === undefined) {
    if (!gruppe) return undefined
    const rest = { ...gruppe } as T & { localized?: unknown }
    delete rest.localized
    return rest
  }
  return { ...(gruppe ?? ({} as T)), localized } as T
}

/**
 * Traegt die bestehenden Fassungen in den neuen Zustand (der Text-Merge kennt
 * nur die Grundfelder) und wendet die Eingabe an. Ohne Eingabe bleiben alle
 * Fassungen, wie sie waren — ein Formular-Speichern loescht nichts.
 */
export function mergeFassungen(alt: PublicPublishing | undefined, neu: PublicPublishing, eingabe: FassungenEingabe | undefined): PublicPublishing {
  const proSprache = (wahl: (f: FassungEingabe) => Record<string, string | undefined> | undefined) =>
    Object.fromEntries(SUPPORTED_LOCALES.map((l) => [l, eingabe?.[l] ? wahl(eingabe[l] as FassungEingabe) : undefined]))

  const top = mergeLocalized(alt?.localized, proSprache((f) => ({ publicName: f.publicName, description: f.description })))
  const ergebnis: PublicPublishing = { ...neu }
  if (top) ergebnis.localized = top
  else delete ergebnis.localized
  for (const gruppe of GRUPPEN) {
    const altLocalized = (alt?.[gruppe] as { localized?: LocalizedTexts<string> } | undefined)?.localized
    const merged = mergeLocalized(altLocalized, proSprache((f) => f[gruppe]))
    ergebnis[gruppe] = mitLocalized(neu[gruppe], merged) as never
  }
  return ergebnis
}

/** Prueft die Fassungen eines wirksamen Zustands; erste Verletzung als Text, sonst `null`. */
export function validiereFassungen(p: PublicPublishing): string | null {
  const gruende = [
    ...pruefeLocalized(p.localized, LOCALIZED_FIELDS.publicPublishing, 'localized'),
    ...GRUPPEN.flatMap((g) => pruefeLocalized((p[g] as { localized?: unknown } | undefined)?.localized, LOCALIZED_FIELDS[g], `${g}.localized`)),
  ]
  return gruende[0] ?? null
}
