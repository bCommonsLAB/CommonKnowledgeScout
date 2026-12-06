/**
 * @fileoverview Vorlagen zwischen Libraries uebernehmen (Handover Library-Anlage, W2).
 *
 * @description
 * ADR 0015: Die Datei `templates/<name>.md` im Library-Ordner ist die Wahrheit
 * einer Vorlage, der Eintrag in MongoDB (`_id = <libraryId>:<name>`) ist daraus
 * abgeleitet. Zwei Quellen, ein Schreibweg:
 * - aus einer anderen Library, wie der Klon im Anlege-Dialog;
 * - aus einer Datei im Storage der Ziel-Library (irgendein Pfad), mit
 *   Aktualisieren statt Abbruch, wenn `ueberschreiben` gesetzt ist.
 * Geschrieben wird ueber `template-schreibweg.ts`: erst die Datei in
 * `templates/` der Ziel-Library, dann die Datenbank — hinter demselben
 * Konsistenz-Contract wie das Formular.
 *
 * @module mcp
 */

import type { StorageProvider } from '@/lib/storage/types'
import { parseTemplate } from '@/lib/templates/template-parser'
import { listTemplatesFromMongoDB } from '@/lib/templates/template-service-mongodb'
import { aendereVorlage, legeVorlageAn } from '@/lib/templates/template-schreibweg'
import type { VorlagenDateiProvider } from '@/lib/templates/template-datei'
import { getServerProvider } from '@/lib/storage/server-provider'
import type { TemplateDocument } from '@/lib/templates/template-types'
import { resolveItemByPath } from './resolve-folder'

/** Inhalt einer Vorlage ohne Kennung und Zeitstempel. */
export type VorlagenInhalt = Pick<TemplateDocument, 'name' | 'metadata' | 'systemprompt' | 'markdownBody' | 'creation' | 'kind'>

export interface UebernahmeZeile {
  name: string
  aktion: 'angelegt' | 'aktualisiert'
  quelle: { art: 'library'; libraryId: string; stand: string | null } | { art: 'datei'; pfad: string; stand: string | null }
  felder: number
}

function standIso(wert: unknown): string | null {
  if (wert instanceof Date) return wert.toISOString()
  return typeof wert === 'string' && wert.trim() !== '' ? wert : null
}

function findeNachName(vorlagen: TemplateDocument[], name: string): TemplateDocument | undefined {
  return vorlagen.find((v) => v.name.toLowerCase() === name.toLowerCase())
}

/** Legt an oder aktualisiert (nur mit `ueberschreiben`) — wirft, wenn die Vorlage schon da ist. */
export async function schreibeVorlage(args: {
  /** Speicher der ZIEL-Library — dorthin geht die Datei in `templates/`. */
  provider: VorlagenDateiProvider
  inhalt: VorlagenInhalt
  zielLibraryId: string
  userEmail: string
  ueberschreiben: boolean
  zielBestand: TemplateDocument[]
}): Promise<'angelegt' | 'aktualisiert'> {
  const vorhanden = findeNachName(args.zielBestand, args.inhalt.name)
  const { name, metadata, systemprompt, markdownBody, creation, kind } = args.inhalt
  if (!vorhanden) {
    await legeVorlageAn({
      provider: args.provider, libraryId: args.zielLibraryId, userEmail: args.userEmail,
      inhalt: { name, metadata, systemprompt, markdownBody, ...(creation ? { creation } : {}), ...(kind ? { kind } : {}) },
    })
    return 'angelegt'
  }
  if (!args.ueberschreiben) {
    throw new Error(`Vorlage "${vorhanden.name}" gibt es in der Ziel-Library schon (Stand ${standIso(vorhanden.updatedAt) ?? 'unbekannt'}) — ueberschreiben: true setzen, um sie zu ersetzen`)
  }
  const ergebnis = await aendereVorlage({
    provider: args.provider, templateId: vorhanden.name, libraryId: args.zielLibraryId, userEmail: args.userEmail,
    updates: { metadata, systemprompt, markdownBody, ...(creation ? { creation } : {}) },
  })
  if (!ergebnis) throw new Error(`Vorlage "${vorhanden.name}" konnte nicht aktualisiert werden`)
  return 'aktualisiert'
}

/** Vorlagen einer anderen Library uebernehmen; ohne `namen` alle Schema-Vorlagen. Fehler je Zeile. */
export async function uebernimmAusLibrary(args: {
  vonLibraryId: string
  zielLibraryId: string
  userEmail: string
  namen?: string[]
  ueberschreiben: boolean
}): Promise<Array<UebernahmeZeile | { name: string; fehler: string }>> {
  if (args.vonLibraryId === args.zielLibraryId) throw new Error('Quell- und Ziel-Library sind dieselbe')
  const quelle = (await listTemplatesFromMongoDB(args.vonLibraryId, args.userEmail)).filter((v) => v.libraryId === args.vonLibraryId)
  const zielBestand = (await listTemplatesFromMongoDB(args.zielLibraryId, args.userEmail)).filter((v) => v.libraryId === args.zielLibraryId)
  const auswahl = args.namen && args.namen.length > 0 ? args.namen : quelle.map((v) => v.name)
  const zeilen: Array<UebernahmeZeile | { name: string; fehler: string }> = []
  // Ohne Speicher der Ziel-Library gibt es keine Datei und damit keine Vorlage — je Zeile gemeldet.
  let provider: VorlagenDateiProvider
  try {
    provider = await getServerProvider(args.userEmail, args.zielLibraryId)
  } catch (error) {
    const grund = `Speicher der Ziel-Library nicht erreichbar (${error instanceof Error ? error.message : String(error)}) — Vorlagen liegen als Datei in templates/`
    return auswahl.map((name) => ({ name, fehler: grund }))
  }
  for (const name of auswahl) {
    const vorlage = findeNachName(quelle, name)
    if (!vorlage) {
      zeilen.push({ name, fehler: `Nicht in Library ${args.vonLibraryId} — vorhanden: ${quelle.map((v) => v.name).join(', ') || '(keine)'}` })
      continue
    }
    try {
      const aktion = await schreibeVorlage({ provider, inhalt: vorlage, zielLibraryId: args.zielLibraryId, userEmail: args.userEmail, ueberschreiben: args.ueberschreiben, zielBestand })
      zeilen.push({
        name: vorlage.name, aktion, felder: vorlage.metadata?.fields?.length ?? 0,
        quelle: { art: 'library', libraryId: args.vonLibraryId, stand: standIso(vorlage.updatedAt) },
      })
    } catch (error) {
      zeilen.push({ name: vorlage.name, fehler: error instanceof Error ? error.message : String(error) })
    }
  }
  return zeilen
}

/** Eine Vorlagen-Datei aus dem Storage der Ziel-Library nach MongoDB uebernehmen. */
export async function uebernimmAusDatei(args: {
  provider: StorageProvider
  pfad: string
  zielLibraryId: string
  userEmail: string
  ueberschreiben: boolean
}): Promise<UebernahmeZeile> {
  const item = await resolveItemByPath(args.provider, args.pfad, 'file')
  if (!item.name.toLowerCase().endsWith('.md')) throw new Error(`Vorlagen-Dateien sind Markdown (.md) — "${item.name}" ist keine`)
  const name = item.name.replace(/\.md$/i, '')
  const { blob } = await args.provider.getBinary(item.id)
  const { template, errors } = parseTemplate(await blob.text(), name)
  if (errors.length > 0) {
    throw new Error(`Vorlage "${name}" laesst sich nicht lesen: ${errors.map((e) => e.message).join('; ')}`)
  }
  const zielBestand = (await listTemplatesFromMongoDB(args.zielLibraryId, args.userEmail)).filter((v) => v.libraryId === args.zielLibraryId)
  const aktion = await schreibeVorlage({
    provider: args.provider,
    inhalt: { name: template.name, metadata: template.metadata, systemprompt: template.systemprompt, markdownBody: template.markdownBody, creation: template.creation },
    zielLibraryId: args.zielLibraryId, userEmail: args.userEmail, ueberschreiben: args.ueberschreiben, zielBestand,
  })
  const meta = await args.provider.getItemById(item.id)
  return {
    name: template.name, aktion, felder: template.metadata?.fields?.length ?? 0,
    quelle: { art: 'datei', pfad: args.pfad, stand: standIso(meta.metadata.modifiedAt) },
  }
}
