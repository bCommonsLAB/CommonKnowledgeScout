/**
 * @fileoverview Der eine Schreibweg fuer Vorlagen: erst die Datei, dann die Datenbank.
 *
 * @description
 * ADR 0015: Die Datei unter `templates/` ist die Wahrheit, der Eintrag in der
 * Datenbank ist abgeleitet. Formular, Bruecke und Uebernahme schreiben deshalb
 * alle hier durch:
 *
 * 1. Konsistenz-Contract pruefen (Basis-/Pflichtfelder) — vor dem ersten Schreiben.
 * 2. Pruefen, ob die Datei im Ordner ueberschrieben werden darf (`VorlagenDateiKonflikt`).
 * 3. Datei schreiben.
 * 4. Datenbank-Eintrag anlegen oder aktualisieren.
 *
 * Scheitert Schritt 4, ist die Datei voraus (`datei-neuer`) und der Fehler
 * steht beim Aufrufer; Nachziehen stellt den Gleichstand her. Die Datenbank
 * ist nie voraus.
 *
 * Kein stilles Ueberschreiben: Eine Datei, die ausserhalb geaendert und noch
 * nicht nachgezogen wurde, wird nicht ersetzt. Eine Datei, die AELTER ist als
 * der Datenbank-Eintrag, ist Bestand von vor dieser Welle (damals war die
 * Datenbank massgeblich) und wird ersetzt.
 *
 * Wizard-Flow-Entitaeten (`kind: 'wizard'`) haben kein Dateiformat; sie
 * bleiben in dieser Welle nur in der Datenbank (`pruefeVorlagen` zaehlt sie).
 *
 * @module templates/template-schreibweg
 */

import { TemplateRepository } from '@/lib/repositories/template-repo'
import { kanonischerVorlagenText, vergleicheVorlage, vorlageAlsDateiText, type VorlagenKoerper } from './template-abgleich'
import { leseVorlagenDatei, loescheVorlagenDatei, schreibeVorlagenDatei, vorlagenDateiName, type VorlagenDateiProvider } from './template-datei'
import { enforceTemplateContract } from './template-service-mongodb'
import type { TemplateDocument } from './template-types'

/** Die Datei im Ordner traegt einen Stand, den die Datenbank nicht kennt. */
export class VorlagenDateiKonflikt extends Error {
  constructor(public readonly vorlage: string, grund: string) {
    super(
      `Vorlage "${vorlage}": ${grund} — nichts geschrieben. Zuerst die Datei nachziehen (Datei gewinnt) ` +
      'oder die Vorlagen mit ueberschreiben exportieren (Datenbank gewinnt).',
    )
    this.name = 'VorlagenDateiKonflikt'
  }
}

/** Wirft, wenn `neuerText` die Datei im Ordner nicht ersetzen darf. */
async function pruefeDateiErsetzbar(args: {
  provider: VorlagenDateiProvider
  name: string
  neuerText: string
  vorhanden: TemplateDocument | null
}): Promise<void> {
  const datei = await leseVorlagenDatei(args.provider, args.name)
  if (!datei) return
  let gleicherInhalt = false
  try {
    gleicherInhalt = kanonischerVorlagenText(datei.text, args.name) === kanonischerVorlagenText(args.neuerText, args.name)
  } catch {
    // Datei nicht lesbar: zaehlt als „anderer Inhalt"; der Abgleich unten entscheidet ueber das Ersetzen.
    gleicherInhalt = false
  }
  if (gleicherInhalt) return
  if (!args.vorhanden) {
    throw new VorlagenDateiKonflikt(args.name, `in templates/ liegt bereits "${datei.name}.md" mit anderem Inhalt, in der Datenbank gibt es die Vorlage nicht`)
  }
  const abgleich = vergleicheVorlage({ name: args.name, datei, vorlage: args.vorhanden })
  if (abgleich.stand === 'gleich' || abgleich.stand === 'datenbank-neuer') return
  const grund = abgleich.stand === 'zeit-unbekannt'
    ? 'die Datei in templates/ weicht ab und der Speicher nennt keinen Aenderungszeitpunkt'
    : `die Datei in templates/ wurde ausserhalb geaendert (Datei ${abgleich.dateiStand}, Datenbank ${abgleich.datenbankStand})`
  throw new VorlagenDateiKonflikt(args.name, grund)
}

export interface VorlagenInhalt extends VorlagenKoerper {
  name: string
  kind?: TemplateDocument['kind']
}

/** Legt eine Vorlage an: Datei, dann Datenbank. Wirft `TemplateIntegrityError` / `VorlagenDateiKonflikt`. */
export async function legeVorlageAn(args: {
  provider: VorlagenDateiProvider
  libraryId: string
  userEmail: string
  inhalt: VorlagenInhalt
}): Promise<TemplateDocument> {
  const { name, kind, creation, systemprompt, markdownBody } = args.inhalt
  const metadata = enforceTemplateContract(args.inhalt.metadata, name)
  const dokument = {
    name, libraryId: args.libraryId, user: args.userEmail, metadata, systemprompt, markdownBody,
    ...(creation ? { creation } : {}), ...(kind ? { kind } : {}),
  }
  if (kind !== 'wizard') {
    vorlagenDateiName(name)
    const text = vorlageAlsDateiText(dokument)
    await pruefeDateiErsetzbar({ provider: args.provider, name, neuerText: text, vorhanden: null })
    await schreibeVorlagenDatei(args.provider, name, text)
  }
  return await TemplateRepository.create(dokument)
}

/**
 * Aendert eine Vorlage (Teil-Update wie bisher): Datei, dann Datenbank.
 * `null` = es gibt sie nicht (oder keine Berechtigung). Der Contract greift
 * nur, wenn die Metadaten geaendert werden (Altbestand bleibt bearbeitbar).
 */
export async function aendereVorlage(args: {
  provider: VorlagenDateiProvider
  templateId: string
  libraryId: string
  userEmail: string
  updates: Partial<VorlagenKoerper>
  isAdmin?: boolean
}): Promise<TemplateDocument | null> {
  const vorhanden = await TemplateRepository.findById(args.templateId, args.libraryId, args.userEmail, args.isAdmin)
  if (!vorhanden) return null
  const updates: Partial<VorlagenKoerper> = args.updates.metadata
    ? { ...args.updates, metadata: enforceTemplateContract(args.updates.metadata, vorhanden.name) }
    : { ...args.updates }
  if (vorhanden.kind !== 'wizard') {
    const text = vorlageAlsDateiText({ ...vorhanden, ...updates })
    await pruefeDateiErsetzbar({ provider: args.provider, name: vorhanden.name, neuerText: text, vorhanden })
    await schreibeVorlagenDatei(args.provider, vorhanden.name, text)
  }
  return await TemplateRepository.update(args.templateId, args.libraryId, updates, args.userEmail, args.isAdmin)
}

/** Loescht eine Vorlage: Datei, dann Datenbank. `false` = es gab sie nicht. */
export async function loescheVorlage(args: {
  provider: VorlagenDateiProvider
  templateId: string
  libraryId: string
  userEmail: string
  isAdmin?: boolean
}): Promise<boolean> {
  const vorhanden = await TemplateRepository.findById(args.templateId, args.libraryId, args.userEmail, args.isAdmin)
  if (!vorhanden) return false
  if (vorhanden.kind !== 'wizard') await loescheVorlagenDatei(args.provider, vorhanden.name)
  return await TemplateRepository.delete(args.templateId, args.libraryId, args.userEmail, args.isAdmin)
}
