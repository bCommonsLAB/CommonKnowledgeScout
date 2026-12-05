/**
 * @fileoverview Vorlagen einer Library zwischen Ordner und Datenbank abgleichen.
 *
 * @description
 * ADR 0015, Plan `library-lebenszyklus` Stufe 1. Drei Schritte, alle von Hand
 * ausgeloest (E14):
 *
 * - `pruefeVorlagen`      Liest nur: Stand je Vorlage (`template-abgleich.ts`).
 * - `exportiereVorlagen`  Datenbank → Datei. Fuer den Bestand: schreibt, was
 *                         als Datei fehlt oder aelter ist als die Datenbank.
 *                         Eine juengere Datei bleibt, ausser mit `ueberschreiben`.
 * - `zieheVorlagenNach`   Datei → Datenbank. Uebernimmt neue und juengere
 *                         Dateien. Ein juengerer Datenbank-Eintrag (Bestand,
 *                         noch nicht exportiert) bleibt, ausser mit `ueberschreiben`.
 *
 * Keiner der Schritte loescht. Eine Vorlage ohne Datei wird gemeldet, nicht
 * entfernt — sonst raeumte das erste Nachziehen den nicht exportierten
 * Bestand ab.
 *
 * @module templates/template-bestand
 */

import { TemplateRepository } from '@/lib/repositories/template-repo'
import { partitionTemplateDocsByKind } from '@/lib/creation/wizard-flow-entity'
import { leseVorlagenText, vergleicheVorlage, vorlageAlsDateiText, type VorlagenAbgleich } from './template-abgleich'
import { listeVorlagenDateien, schreibeVorlagenDatei, type VorlagenDatei, type VorlagenDateiProvider } from './template-datei'
import { enforceTemplateContract } from './template-service-mongodb'
import type { TemplateDocument } from './template-types'

export interface VorlagenBestandArgs {
  provider: VorlagenDateiProvider
  libraryId: string
  userEmail: string
  /** Nur diese Vorlagen (ohne Gross/Klein); weglassen = alle. */
  namen?: string[]
}

export interface VorlagenZeile extends VorlagenAbgleich {
  name: string
}

interface Paar {
  name: string
  datei: (VorlagenDatei & { text: string }) | null
  vorlage: TemplateDocument | null
}

async function ladePaare(args: VorlagenBestandArgs): Promise<{ paare: Paar[]; flowEntitaetenOhneDatei: number }> {
  const alle = (await TemplateRepository.findByLibraryId(args.libraryId, args.userEmail, false)).filter((v) => v.libraryId === args.libraryId)
  const { schemas, flows } = partitionTemplateDocsByKind(alle)
  const dateien = await listeVorlagenDateien(args.provider)
  const wunsch = args.namen?.map((n) => n.toLowerCase())
  const namen = new Map<string, string>()
  for (const v of schemas) namen.set(v.name.toLowerCase(), v.name)
  for (const d of dateien) if (!namen.has(d.name.toLowerCase())) namen.set(d.name.toLowerCase(), d.name)
  if (wunsch) {
    const fehlt = wunsch.filter((n) => !namen.has(n))
    if (fehlt.length > 0) throw new Error(`Vorlage(n) weder in der Datenbank noch in templates/: ${fehlt.join(', ')}`)
  }
  const paare: Paar[] = []
  for (const [klein, name] of [...namen.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (wunsch && !wunsch.includes(klein)) continue
    const eintrag = dateien.find((d) => d.name.toLowerCase() === klein) ?? null
    const datei = eintrag ? { ...eintrag, text: await (await args.provider.getBinary(eintrag.id)).blob.text() } : null
    paare.push({ name, datei, vorlage: schemas.find((v) => v.name.toLowerCase() === klein) ?? null })
  }
  return { paare, flowEntitaetenOhneDatei: flows.length }
}

/** Stand je Vorlage. Liest nur. */
export async function pruefeVorlagen(args: VorlagenBestandArgs): Promise<{ zeilen: VorlagenZeile[]; flowEntitaetenOhneDatei: number }> {
  const { paare, flowEntitaetenOhneDatei } = await ladePaare(args)
  return { zeilen: paare.map((p) => ({ name: p.name, ...vergleicheVorlage(p) })), flowEntitaetenOhneDatei }
}

export type VorlagenLaufAktion = 'geschrieben' | 'angelegt' | 'aktualisiert' | 'unveraendert' | 'uebersprungen' | 'fehler'

export interface VorlagenLaufZeile extends VorlagenZeile {
  aktion: VorlagenLaufAktion
  grund?: string
}

function meldung(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Datenbank → Datei (Bestand ins Verzeichnis schreiben). Fehler je Zeile, der Lauf geht weiter. */
export async function exportiereVorlagen(args: VorlagenBestandArgs & { ueberschreiben?: boolean }): Promise<VorlagenLaufZeile[]> {
  const { paare } = await ladePaare(args)
  const zeilen: VorlagenLaufZeile[] = []
  for (const paar of paare) {
    const abgleich = { name: paar.name, ...vergleicheVorlage(paar) }
    if (abgleich.stand === 'gleich') { zeilen.push({ ...abgleich, aktion: 'unveraendert' }); continue }
    if (!paar.vorlage) { zeilen.push({ ...abgleich, aktion: 'uebersprungen', grund: 'nur als Datei vorhanden — nachziehen' }); continue }
    const darf = abgleich.stand === 'datei-fehlt' || abgleich.stand === 'datenbank-neuer' || args.ueberschreiben === true
    if (!darf) {
      zeilen.push({ ...abgleich, aktion: 'uebersprungen', grund: 'Datei ist juenger oder ohne Zeitpunkt — nachziehen, oder mit ueberschreiben exportieren (Datenbank gewinnt)' })
      continue
    }
    try {
      await schreibeVorlagenDatei(args.provider, paar.vorlage.name, vorlageAlsDateiText(paar.vorlage))
      zeilen.push({ ...abgleich, aktion: 'geschrieben' })
    } catch (error) {
      zeilen.push({ ...abgleich, aktion: 'fehler', grund: meldung(error) })
    }
  }
  return zeilen
}

/** Datei → Datenbank (Nachziehen von Hand, E14). Fehler je Zeile, der Lauf geht weiter. */
export async function zieheVorlagenNach(args: VorlagenBestandArgs & { ueberschreiben?: boolean }): Promise<VorlagenLaufZeile[]> {
  const { paare } = await ladePaare(args)
  const zeilen: VorlagenLaufZeile[] = []
  for (const paar of paare) {
    const abgleich = { name: paar.name, ...vergleicheVorlage(paar) }
    if (abgleich.stand === 'gleich') { zeilen.push({ ...abgleich, aktion: 'unveraendert' }); continue }
    if (!paar.datei) { zeilen.push({ ...abgleich, aktion: 'uebersprungen', grund: 'keine Datei in templates/ — exportieren; Nachziehen loescht nicht' }); continue }
    const darf = abgleich.stand === 'nur-datei' || abgleich.stand === 'datei-neuer' || args.ueberschreiben === true
    if (!darf) {
      zeilen.push({ ...abgleich, aktion: 'uebersprungen', grund: 'Datenbank ist juenger oder ohne Zeitpunkt — exportieren, oder mit ueberschreiben nachziehen (Datei gewinnt)' })
      continue
    }
    try {
      const koerper = leseVorlagenText(paar.datei.text, paar.name)
      const metadata = enforceTemplateContract(koerper.metadata, paar.name)
      const inhalt = { ...koerper, metadata }
      if (paar.vorlage) {
        const ergebnis = await TemplateRepository.update(paar.vorlage.name, args.libraryId, inhalt, args.userEmail, false)
        if (!ergebnis) throw new Error('Datenbank-Eintrag liess sich nicht aktualisieren')
      } else {
        await TemplateRepository.create({ name: paar.name, libraryId: args.libraryId, user: args.userEmail, ...inhalt })
      }
      // Hat der Contract Pflichtfelder ergaenzt, traegt die Datei sie danach auch;
      // sonst bleibt die Datei, wie der Mensch sie geschrieben hat.
      const ergaenzt = metadata.fields.length !== koerper.metadata.fields.length
      if (ergaenzt) await schreibeVorlagenDatei(args.provider, paar.name, vorlageAlsDateiText(inhalt))
      zeilen.push({ ...abgleich, aktion: paar.vorlage ? 'aktualisiert' : 'angelegt', ...(ergaenzt ? { grund: 'Pflichtfelder des Contracts in der Datei ergaenzt' } : {}) })
    } catch (error) {
      zeilen.push({ ...abgleich, aktion: 'fehler', grund: meldung(error) })
    }
  }
  return zeilen
}
