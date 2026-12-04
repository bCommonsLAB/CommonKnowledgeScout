/**
 * @fileoverview Alle Besucher-Texte einer Library fuer eine Zielsprache einsammeln (ADR 0013).
 *
 * @description
 * Grundlage des Werkzeugs `bibliothek_texte_uebersetzen`: Arbeitet auf KOPIEN
 * von `publicPublishing` und `chat` und liefert je Text einen Eintrag mit Ort
 * (lesbarer Pfad), Grundfassung, ob schon eine Fassung der Sprache besteht,
 * und einem Setzer, der die Fassung in die Kopie schreibt. Gespeichert wird
 * erst, wenn alles geprueft ist (Aufrufer). Reine Funktionen, kein I/O.
 *
 * Nicht uebersetzt werden `metaKey`, `wert`, `href`, Regeltexte und alles,
 * was keine Grundfassung hat (eine Fassung ohne Grundtext waere unsichtbar).
 *
 * @module library-texte
 */

import { LOCALIZED_FIELDS, type LibraryChatConfig } from '@ks/contracts'
import type { Locale } from '@ks/i18n'
import type { PublicPublishing } from '@/lib/services/public-publishing-validation'

export interface TextEintrag {
  /** Lesbarer Ort, z. B. `gallery.headline`, `facetten.themes.werte.gender.label`. */
  ort: string
  /** Grundfassung. */
  text: string
  /** Hat die Sprache schon eine nicht-leere Fassung? */
  vorhanden: boolean
  /** Die Fassung der Sprache, `''` wenn keine. */
  fassung: string
  /** Schreibt die Fassung in die Arbeitskopie. */
  setze: (text: string) => void
  /** Loescht die Fassung aus der Arbeitskopie (leere Sprache und leere Map fallen weg). */
  loesche: () => void
}

type Gruppe = { localized?: Partial<Record<string, Partial<Record<string, string>>>> } & Record<string, unknown>

function sammleGruppe(ziel: TextEintrag[], obj: Gruppe | undefined, keys: readonly string[], praefix: string, locale: Locale): void {
  if (!obj) return
  for (const key of keys) {
    const text = obj[key]
    if (typeof text !== 'string' || text.trim().length === 0) continue
    const fassung = obj.localized?.[locale]?.[key] ?? ''
    ziel.push({
      ort: `${praefix}${key}`,
      text,
      vorhanden: fassung.trim().length > 0,
      fassung,
      setze: (uebersetzt) => {
        const localized = (obj.localized ??= {})
        const f = (localized[locale] ??= {})
        f[key] = uebersetzt
      },
      loesche: () => {
        const f = obj.localized?.[locale]
        if (!f) return
        delete f[key]
        if (Object.keys(f).length === 0) delete obj.localized![locale]
        if (Object.keys(obj.localized!).length === 0) delete obj.localized
      },
    })
  }
}

/**
 * Sammelt die Texte von `pub` und `chat` (beides Arbeitskopien, die die Setzer
 * veraendern) fuer `locale`.
 */
export function planeLibraryTexte(pub: PublicPublishing | undefined, chat: LibraryChatConfig | undefined, locale: Locale): TextEintrag[] {
  const eintraege: TextEintrag[] = []
  sammleGruppe(eintraege, pub as unknown as Gruppe | undefined, LOCALIZED_FIELDS.publicPublishing, '', locale)
  sammleGruppe(eintraege, pub?.gallery as Gruppe | undefined, LOCALIZED_FIELDS.gallery, 'gallery.', locale)
  sammleGruppe(eintraege, pub?.story as Gruppe | undefined, LOCALIZED_FIELDS.story, 'story.', locale)
  sammleGruppe(eintraege, pub?.mitreden as Gruppe | undefined, LOCALIZED_FIELDS.mitreden, 'mitreden.', locale)
  sammleGruppe(eintraege, chat as unknown as Gruppe | undefined, LOCALIZED_FIELDS.chat, 'chat.', locale)
  for (const facet of chat?.gallery?.facets ?? []) {
    sammleGruppe(eintraege, facet as unknown as Gruppe, LOCALIZED_FIELDS.facet, `facetten.${facet.metaKey}.`, locale)
    for (const wert of facet.werte ?? []) {
      sammleGruppe(eintraege, wert as unknown as Gruppe, LOCALIZED_FIELDS.facetValue, `facetten.${facet.metaKey}.werte.${wert.wert}.`, locale)
    }
  }
  for (const [name, eintrag] of Object.entries(chat?.antwortregelnVarianten ?? {})) {
    if (typeof eintrag === 'string') continue
    sammleGruppe(eintraege, eintrag as unknown as Gruppe, LOCALIZED_FIELDS.answerRuleSet, `bezeichnungen.${name}.`, locale)
  }
  return eintraege
}

/** Teilt eine Liste in Stuecke von hoechstens `groesse` Eintraegen. */
export function inStuecken<T>(liste: readonly T[], groesse: number): T[][] {
  const stuecke: T[][] = []
  for (let i = 0; i < liste.length; i += groesse) stuecke.push(liste.slice(i, i + groesse))
  return stuecke
}
