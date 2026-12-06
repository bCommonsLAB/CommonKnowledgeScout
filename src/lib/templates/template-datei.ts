/**
 * @fileoverview Vorlagen-Dateien `templates/<name>.md` im Library-Ordner lesen und schreiben.
 *
 * @description
 * ADR 0015: Die Datei unter `templates/` ist die Wahrheit einer Vorlage, der
 * Eintrag in der Datenbank ist daraus abgeleitet. Dieses Modul ist der einzige
 * Ort, der die Dateien anfasst — ausschliesslich ueber das
 * `StorageProvider`-Interface (`storage-abstraction.md`).
 *
 * Namen werden ohne Gross/Klein verglichen (OneDrive und Windows unterscheiden
 * nicht); zwei Dateien, die sich nur darin unterscheiden, sind ein Fehler,
 * kein Fall fuer „die erste nehmen".
 *
 * @module templates/template-datei
 */

import type { StorageItem, StorageProvider } from '@/lib/storage/types'

export type VorlagenDateiProvider = Pick<StorageProvider, 'listItemsById' | 'createFolder' | 'uploadFile' | 'deleteItem' | 'getBinary'>

export const VORLAGEN_ORDNER = 'templates'

/** Zeichen, die in Dateinamen der unterstuetzten Speicher nicht vorkommen duerfen. */
const VERBOTEN = /[\\/:*?"<>|\u0000-\u001f]/

/** Dateiname einer Vorlage. Wirft bei Namen, die kein Speicher als Datei ablegen kann. */
export function vorlagenDateiName(name: string): string {
  const sauber = name.trim()
  if (sauber === '' || sauber !== name || VERBOTEN.test(name) || name.startsWith('.') || name.endsWith('.')) {
    throw new Error(
      `Vorlagenname "${name}" laesst sich nicht als Datei ablegen (leer, Leerzeichen am Rand, Punkt am Rand oder eines von \\ / : * ? " < > |)`,
    )
  }
  return `${name}.md`
}

export interface VorlagenDatei {
  /** Name der Vorlage (Dateiname ohne `.md`). */
  name: string
  id: string
  /** Aenderungszeitpunkt laut Speicher; null, wenn der Speicher keinen fuehrt. */
  geaendertAm: Date | null
}

function zeitpunkt(item: StorageItem): Date | null {
  const wert: unknown = item.metadata.modifiedAt
  const datum = wert instanceof Date ? wert : typeof wert === 'string' && wert.trim() !== '' ? new Date(wert) : null
  return datum && !Number.isNaN(datum.getTime()) ? datum : null
}

async function ordnerId(provider: VorlagenDateiProvider, anlegen: boolean): Promise<string | null> {
  const wurzel = await provider.listItemsById('root')
  const ordner = wurzel.find((it) => it.type === 'folder' && it.metadata.name.toLowerCase() === VORLAGEN_ORDNER)
  if (ordner) return ordner.id
  return anlegen ? (await provider.createFolder('root', VORLAGEN_ORDNER)).id : null
}

/** Alle Vorlagen-Dateien der Library. Legt den Ordner nicht an; ohne Ordner eine leere Liste. */
export async function listeVorlagenDateien(provider: VorlagenDateiProvider): Promise<VorlagenDatei[]> {
  const id = await ordnerId(provider, false)
  if (!id) return []
  const dateien = (await provider.listItemsById(id))
    .filter((it) => it.type === 'file' && it.metadata.name.toLowerCase().endsWith('.md'))
    .map((it) => ({ name: it.metadata.name.replace(/\.md$/i, ''), id: it.id, geaendertAm: zeitpunkt(it) }))
  const gesehen = new Map<string, string>()
  for (const datei of dateien) {
    const klein = datei.name.toLowerCase()
    const doppelt = gesehen.get(klein)
    if (doppelt !== undefined) {
      throw new Error(`In ${VORLAGEN_ORDNER}/ liegen "${doppelt}.md" und "${datei.name}.md" — die Namen unterscheiden sich nur in Gross/Klein; eine der beiden entfernen`)
    }
    gesehen.set(klein, datei.name)
  }
  return dateien.sort((a, b) => a.name.localeCompare(b.name))
}

function finde(dateien: VorlagenDatei[], name: string): VorlagenDatei | null {
  return dateien.find((d) => d.name.toLowerCase() === name.toLowerCase()) ?? null
}

export interface GeleseneVorlagenDatei extends VorlagenDatei {
  text: string
}

/** Liest eine Vorlagen-Datei. `null` = es gibt keine. */
export async function leseVorlagenDatei(provider: VorlagenDateiProvider, name: string): Promise<GeleseneVorlagenDatei | null> {
  const datei = finde(await listeVorlagenDateien(provider), name)
  if (!datei) return null
  const { blob } = await provider.getBinary(datei.id)
  return { ...datei, text: await blob.text() }
}

export type VorlagenDateiAktion = 'angelegt' | 'aktualisiert' | 'unveraendert'

/** Schreibt eine Vorlagen-Datei (legt `templates/` bei Bedarf an). Gleicher Text wird nicht neu geschrieben. */
export async function schreibeVorlagenDatei(provider: VorlagenDateiProvider, name: string, text: string): Promise<VorlagenDateiAktion> {
  const dateiName = vorlagenDateiName(name)
  const vorhanden = await leseVorlagenDatei(provider, name)
  if (vorhanden && vorhanden.text === text) return 'unveraendert'
  const id = await ordnerId(provider, true)
  if (!id) throw new Error(`Ordner ${VORLAGEN_ORDNER}/ liess sich nicht anlegen`)
  if (vorhanden) await provider.deleteItem(vorhanden.id)
  await provider.uploadFile(id, new File([text], dateiName, { type: 'text/markdown' }))
  return vorhanden ? 'aktualisiert' : 'angelegt'
}

/** Loescht eine Vorlagen-Datei. `false` = es gab keine. */
export async function loescheVorlagenDatei(provider: VorlagenDateiProvider, name: string): Promise<boolean> {
  const datei = finde(await listeVorlagenDateien(provider), name)
  if (!datei) return false
  await provider.deleteItem(datei.id)
  return true
}
