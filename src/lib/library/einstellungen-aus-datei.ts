/**
 * @fileoverview Einstellungen einer Library aus `library.json` uebernehmen (ADR 0015, Stufe 2).
 *
 * @description
 * Die Datei im Ordner ist die Wahrheit: Name, Symbol, Schalter, Ablage der
 * Transkripte und die ganze `config` kommen aus ihr. Was die Datei nie traegt
 * (`docs/contracts/library-datei-format.md` §4), bleibt aus der Instanz:
 * die Kennung der Library, Speicherart und Verbindung (ausserhalb von
 * `config`) und die Geheimnisse in `config`. Ein Geheimnis der Instanz, fuer
 * das die Datei keinen Platz mehr hat, wird gemeldet, nicht still behalten.
 * Eine eigene Verbindung (`useCustomConfig`), fuer die die Instanz kein
 * Geheimnis hat, wird ausgeschaltet und gemeldet — sonst liefe sie gegen
 * einen leeren Schluessel.
 *
 * Die Index-Sammlung (`config.chat.vectorStore.collectionName`) gehoert zur
 * Instanz: Die Datei einer anderen Library nennt deren Sammlung, und die
 * neue Library schriebe sonst in den Index des Originals (Befund der Probe
 * Stufe 2, 05.12.2026). Es bleibt die Sammlung der Instanz; fuehrt die
 * Library noch keine, wird die eigene aus ihrer Kennung gesetzt.
 *
 * @module library/einstellungen-aus-datei
 */

import type { Library, StorageConfig } from '@/types/library'
import type { LibraryDatei } from './library-datei-format'
import { abweichendeBereiche, baueLibraryDatei, libraryDateiInhaltGleich } from './library-datei-format'
import { collectionNameFuer } from '@/lib/library-setup/entwurf'

/** Wie in `library-datei-format.ts`: Feldnamen, die auf ein Geheimnis enden. */
const GEHEIMNIS_SCHLUESSEL = /(api[_-]?key|secret|passwor[dt]([_-]?hash)?|connection[_-]?string|token)$/i

/** Eigene Verbindungen und das Geheimnis, ohne das sie nicht laufen. */
const VERBINDUNGEN: Array<{ bereich: 'secretaryService' | 'ingestionStorage'; geheimnis: string }> = [
  { bereich: 'secretaryService', geheimnis: 'apiKey' },
  { bereich: 'ingestionStorage', geheimnis: 'connectionString' },
]

export interface EinstellungenUebernahme {
  /** Die Library, wie sie nach dem Uebernehmen aussieht. */
  library: Library
  /** Oberste Bereiche, in denen Datei und Instanz abwichen (`id` = Datei einer anderen Library); leer = nichts zu tun. */
  abweichend: string[]
  /** Geheimnisse der Instanz, die in die neue config uebernommen wurden (Pfad). */
  geheimnisseBehalten: string[]
  /** Geheimnisse der Instanz ohne Platz in der neuen config — gehen verloren, wenn geschrieben wird. */
  geheimnisseOhnePlatz: string[]
  /** Eigene Verbindungen, die mangels Geheimnis ausgeschaltet werden. */
  verbindungenAus: string[]
  /** Die Datei nennt eine andere Kennung als diese Instanz (die Kennung der Instanz bleibt). */
  fremdeKennung: string | null
  /** Index-Sammlung der Library nach dem Uebernehmen (immer die der Instanz). */
  vektorSammlung: string
  /** Sammlung, die die Datei nannte, wenn sie abweicht — nicht uebernommen. */
  vektorSammlungDerDatei: string | null
}

function istObjekt(wert: unknown): wert is Record<string, unknown> {
  return typeof wert === 'object' && wert !== null && !Array.isArray(wert)
}

function geheimnisse(wert: unknown, pfad: string[], gefunden: Array<{ pfad: string[]; wert: string }>): void {
  if (!istObjekt(wert)) return
  for (const [schluessel, inhalt] of Object.entries(wert)) {
    if (GEHEIMNIS_SCHLUESSEL.test(schluessel) && typeof inhalt === 'string' && inhalt.trim() !== '') {
      gefunden.push({ pfad: [...pfad, schluessel], wert: inhalt })
    } else geheimnisse(inhalt, [...pfad, schluessel], gefunden)
  }
}

/** Setzt `wert` am Pfad, wenn das Elternobjekt in `ziel` existiert. */
function setzeWennPlatz(ziel: Record<string, unknown>, pfad: string[], wert: string): boolean {
  let knoten: unknown = ziel
  for (const teil of pfad.slice(0, -1)) {
    if (!istObjekt(knoten)) return false
    knoten = knoten[teil]
  }
  if (!istObjekt(knoten)) return false
  knoten[pfad[pfad.length - 1]] = wert
  return true
}

function sammlungsName(config: unknown): string | null {
  if (!istObjekt(config) || !istObjekt(config.chat) || !istObjekt(config.chat.vectorStore)) return null
  const name = config.chat.vectorStore.collectionName
  return typeof name === 'string' && name.trim() !== '' ? name.trim() : null
}

/** Setzt die Sammlung der Instanz in die neue config; liefert sie und die verworfene der Datei. */
function behalteSammlung(config: Record<string, unknown>, library: Library): { vektorSammlung: string; vektorSammlungDerDatei: string | null } {
  const eigene = sammlungsName(library.config) ?? collectionNameFuer(library.id)
  const derDatei = sammlungsName(config)
  const chat = istObjekt(config.chat) ? config.chat : {}
  const vectorStore = istObjekt(chat.vectorStore) ? chat.vectorStore : {}
  config.chat = { ...chat, vectorStore: { ...vectorStore, collectionName: eigene } }
  return { vektorSammlung: eigene, vektorSammlungDerDatei: derDatei !== null && derDatei !== eigene ? derDatei : null }
}

/** Berechnet, was das Uebernehmen der Datei an der Library aendert. Schreibt nichts. */
export function einstellungenAusDatei(library: Library, datei: LibraryDatei): EinstellungenUebernahme {
  const soll = baueLibraryDatei(library)
  const config = JSON.parse(JSON.stringify(datei.library.config)) as Record<string, unknown>
  const behalten: string[] = []
  const ohnePlatz: string[] = []
  const alte: Array<{ pfad: string[]; wert: string }> = []
  geheimnisse(library.config ?? {}, [], alte)
  for (const g of alte) (setzeWennPlatz(config, g.pfad, g.wert) ? behalten : ohnePlatz).push(`config.${g.pfad.join('.')}`)

  const sammlung = behalteSammlung(config, library)

  const verbindungenAus: string[] = []
  for (const v of VERBINDUNGEN) {
    const bereich = config[v.bereich]
    if (!istObjekt(bereich) || bereich.useCustomConfig !== true) continue
    const geheim = bereich[v.geheimnis]
    if (typeof geheim === 'string' && geheim.trim() !== '') continue
    bereich.useCustomConfig = false
    verbindungenAus.push(`config.${v.bereich}`)
  }

  const neu: Library = {
    ...library,
    label: datei.library.label,
    isEnabled: datei.library.isEnabled,
    // Nennt die Datei keine Ablage, bleibt die der Instanz (Contract §2).
    transcription: datei.library.transcription ?? library.transcription,
    config: config as StorageConfig,
  }
  if (datei.library.icon !== undefined) neu.icon = datei.library.icon
  else delete neu.icon
  const gleich = libraryDateiInhaltGleich({ ...datei, library: { ...datei.library, id: library.id } }, soll)
  const fremd = datei.library.id !== library.id
  const abweichend = gleich ? [] : abweichendeBereiche({ ...datei, library: { ...datei.library, id: library.id } }, soll)
  return {
    library: neu,
    // Eine fremde Kennung ist eine Abweichung: Erst die Uebernahme macht die Datei zu der dieser Library.
    abweichend: fremd ? ['id', ...abweichend] : abweichend,
    geheimnisseBehalten: behalten,
    geheimnisseOhnePlatz: ohnePlatz,
    verbindungenAus,
    fremdeKennung: datei.library.id === library.id ? null : datei.library.id,
    ...sammlung,
  }
}
