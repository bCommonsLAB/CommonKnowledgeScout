/**
 * @fileoverview Vergleich einer Vorlagen-Datei mit ihrem Eintrag in der Datenbank.
 *
 * @description
 * ADR 0015: Die Datei ist die Wahrheit, die Datenbank abgeleitet. Bis zu
 * dieser Welle war es umgekehrt (`templates-contracts.md` §6 alt) — im Bestand
 * gibt es deshalb Vorlagen ohne Datei und Dateien, die aelter sind als ihr
 * Datenbank-Eintrag. Der Vergleich benennt jeden Fall, statt einen Gewinner
 * zu raten:
 *
 * - `gleich`            Datei und Datenbank tragen dieselbe Vorlage.
 * - `datei-fehlt`       Nur in der Datenbank (Bestand) — exportieren.
 * - `nur-datei`         Nur als Datei — nachziehen.
 * - `datei-neuer`       Verschieden, Datei juenger — nachziehen (Normalfall nach einer Aenderung im Ordner).
 * - `datenbank-neuer`   Verschieden, Datenbank juenger — Bestand von vor dieser Welle; exportieren.
 * - `zeit-unbekannt`    Verschieden, der Speicher nennt keinen Zeitpunkt — der Mensch entscheidet.
 *
 * Verglichen wird die Vorlage, nicht der Text: Beide Seiten laufen durch
 * Parser und Serialisierer, damit Leerzeilen und Schreibweisen nicht als
 * Unterschied zaehlen. Eine Datei, die der Parser nicht liest, ist
 * „verschieden" und traegt den Grund in `dateiFehler`.
 *
 * @module templates/template-abgleich
 */

import { parseTemplate } from './template-parser'
import { serializeTemplateToMarkdown } from './template-service-mongodb'
import type { TemplateDocument } from './template-types'

export type VorlagenAbgleichStand = 'gleich' | 'datei-fehlt' | 'nur-datei' | 'datei-neuer' | 'datenbank-neuer' | 'zeit-unbekannt'

/** Der Teil einer Vorlage, der als Datei geschrieben wird. */
export type VorlagenKoerper = Pick<TemplateDocument, 'metadata' | 'systemprompt' | 'markdownBody' | 'creation'>

/** Text der Vorlagen-Datei fuer einen Datenbank-Eintrag (mit creation-Block). */
export function vorlageAlsDateiText(vorlage: VorlagenKoerper): string {
  return serializeTemplateToMarkdown(vorlage as TemplateDocument, true)
}

/** Liest den Text einer Vorlagen-Datei. Wirft mit den Meldungen des Parsers. */
export function leseVorlagenText(text: string, name: string): VorlagenKoerper {
  const { template, errors } = parseTemplate(text, name)
  if (errors.length > 0) throw new Error(`Vorlage "${name}" laesst sich nicht lesen: ${errors.map((e) => e.message).join('; ')}`)
  return { metadata: template.metadata, systemprompt: template.systemprompt, markdownBody: template.markdownBody, creation: template.creation }
}

/** Kanonische Fassung eines Vorlagen-Textes (einmal durch Parser und Serialisierer). */
export function kanonischerVorlagenText(text: string, name: string): string {
  return vorlageAlsDateiText(leseVorlagenText(text, name)).trim()
}

function alsDatum(wert: unknown): Date | null {
  const datum = wert instanceof Date ? wert : typeof wert === 'string' && wert.trim() !== '' ? new Date(wert) : null
  return datum && !Number.isNaN(datum.getTime()) ? datum : null
}

export interface VorlagenAbgleich {
  stand: VorlagenAbgleichStand
  dateiStand: string | null
  datenbankStand: string | null
  /** Gesetzt, wenn der Parser die Datei nicht liest. */
  dateiFehler?: string
}

/** Vergleicht Datei und Datenbank-Eintrag EINER Vorlage. Mindestens eine Seite muss da sein. */
export function vergleicheVorlage(args: {
  name: string
  datei: { text: string; geaendertAm: Date | null } | null
  vorlage: TemplateDocument | null
}): VorlagenAbgleich {
  const { name, datei, vorlage } = args
  if (!datei && !vorlage) throw new Error(`Vorlage "${name}": weder Datei noch Datenbank-Eintrag — nichts zu vergleichen`)
  const dateiZeit = datei?.geaendertAm ?? null
  const dbZeit = vorlage ? alsDatum(vorlage.updatedAt) : null
  const zeiten = { dateiStand: dateiZeit ? dateiZeit.toISOString() : null, datenbankStand: dbZeit ? dbZeit.toISOString() : null }
  if (!datei) return { stand: 'datei-fehlt', ...zeiten }

  let dateiKanon: string | null = null
  let dateiFehler: string | undefined
  try {
    dateiKanon = kanonischerVorlagenText(datei.text, name)
  } catch (error) {
    dateiFehler = error instanceof Error ? error.message : String(error)
  }
  if (!vorlage) return { stand: 'nur-datei', ...zeiten, ...(dateiFehler ? { dateiFehler } : {}) }

  if (dateiKanon !== null && dateiKanon === kanonischerVorlagenText(vorlageAlsDateiText(vorlage), name)) {
    return { stand: 'gleich', ...zeiten }
  }
  const stand: VorlagenAbgleichStand = !dateiZeit || !dbZeit ? 'zeit-unbekannt' : dateiZeit.getTime() > dbZeit.getTime() ? 'datei-neuer' : 'datenbank-neuer'
  return { stand, ...zeiten, ...(dateiFehler ? { dateiFehler } : {}) }
}
