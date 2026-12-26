/**
 * @fileoverview Dateien schreiben und loeschen mit der Person dahinter (Welle Z1).
 *
 * Ein Weg fuer App-Routen, Bruecke und Auftraege: `schreibeMitUrheber` traegt
 * bei neuen Markdown-Dateien die Felder ein und haelt fest, wer die Datei
 * hochgeladen oder ersetzt hat. Eine binaere Datei bekommt keinen leeren Twin
 * und keine Beilage; ihr Name steht bis zum ersten Aufbereiten im Protokoll.
 *
 * @module urheberschaft
 */

import 'server-only'
import { auth, currentUser } from '@/lib/auth/server'
import { getPreferredUserEmail, normalizeEmail } from '@/lib/auth/user-email'
import { FileLogger } from '@/lib/debug/logger'
import { brauchtMongoForm } from '@/lib/db/umsetzung'
import { kennungAusRelativemPfad, relativerPfadAusKennung } from '@/lib/storage/pfad-kennung'
import type { StorageItem } from '@/lib/storage/types'
import { istMarkdownEinerPerson, mitUrheberImMarkdown, urheberDerHandlung } from './bestimmen'
import { istTechnischerPfad, type StueckEreignis } from './ereignis'
import { meldeEreignisse } from './ereignisse-schreiben'

type Kanal = 'app' | 'auftrag'

/** Kennung eines Kindes bei Speichern, deren Kennung der Pfad ist; `null` bei festen Kennungen. */
export function kennungImOrdner(ordnerId: string, name: string): string | null {
  const ordner = ordnerId === 'root' ? '' : relativerPfadAusKennung(ordnerId)
  if (ordner === null) return null
  return kennungAusRelativemPfad(ordner ? `${ordner}/${name}` : name)
}

/** Name und Ordner aus einer Pfad-Kennung; leer bei Speichern mit festen Kennungen. */
function ausPfad(kennung: string): Pick<StueckEreignis, 'name' | 'ordnerId'> {
  const teile = relativerPfadAusKennung(kennung)?.split('/')
  if (!teile) return {}
  return { name: teile[teile.length - 1], ordnerId: kennungAusRelativemPfad(teile.slice(0, -1).join('/')) }
}

/**
 * Speichert die Oberflaeche einen Text, loescht sie die Datei und legt sie neu
 * an. Das ist kein neues Hochladen: liefert die Kennung der eben geloeschten.
 */
async function ebenGeloescht(libraryId: string, person: string, ort: { ordnerId: string; name: string }): Promise<string | null> {
  try {
    if (!brauchtMongoForm()) return null
    const { letzteLoeschung } = await import('@/lib/repositories/aktions-protokoll-repo')
    return await letzteLoeschung({ libraryId, person, ...ort, seit: new Date(Date.now() - 60_000).toISOString() })
  } catch (error) {
    FileLogger.warn('urheberschaft', 'Vorherige Loeschung nicht pruefbar', { libraryId, fehler: error instanceof Error ? error.message : String(error) })
    return null
  }
}

export interface SchreibAuftrag {
  library: { id: string; type: string }
  /** Handelnde Person; `null` = keine Sitzung, dann wird nur geschrieben. */
  userEmail: string | null
  kanal: Kanal
  datei: File
  ordnerId: string
  /** Pfad der Datei, soweit bekannt (technische Ablage erkennen). */
  pfad?: string
  /** Gibt es die Datei schon? Wirft die Pruefung, wird ohne Vermerk geschrieben. */
  ersetzt: boolean | (() => Promise<boolean>)
  schreibe: (datei: File) => Promise<StorageItem>
}

/** Schreibt eine Datei und haelt fest, wer das war. */
export async function schreibeMitUrheber(a: SchreibAuftrag): Promise<StorageItem> {
  const ordnerPfad = a.ordnerId === 'root' ? '' : relativerPfadAusKennung(a.ordnerId)
  const pfad = a.pfad ?? (ordnerPfad ? `${ordnerPfad}/${a.datei.name}` : a.datei.name)
  if (!a.userEmail || istTechnischerPfad(pfad)) return a.schreibe(a.datei)
  const person = normalizeEmail(a.userEmail)
  let gabEs: boolean
  try {
    gabEs = typeof a.ersetzt === 'function' ? await a.ersetzt() : a.ersetzt
  } catch (error) {
    // Unbekannt, ob neu oder ersetzt: Das Hochladen geht vor, die Person bleibt „nicht bekannt“.
    FileLogger.warn('urheberschaft', 'Nicht pruefbar, ob die Datei neu ist — kein Vermerk', { libraryId: a.library.id, fehler: error instanceof Error ? error.message : String(error) })
    return a.schreibe(a.datei)
  }
  const vorherige = !gabEs && a.kanal === 'app' ? await ebenGeloescht(a.library.id, person, { ordnerId: a.ordnerId, name: a.datei.name }) : null
  const neu = !gabEs && vorherige === null
  const datei = neu && istMarkdownEinerPerson(pfad)
    ? new File([mitUrheberImMarkdown(await a.datei.text(), await urheberDerHandlung(a.library, person))], a.datei.name, { type: a.datei.type })
    : a.datei
  const item = await a.schreibe(datei)
  await meldeEreignisse({ libraryId: a.library.id, userEmail: person, kanal: a.kanal }, [{
    aktion: neu ? 'hochgeladen' : 'ersetzt', sourceId: item.id, name: a.datei.name, ordnerId: a.ordnerId, typ: 'datei',
    ...(vorherige ? { vorherigeSourceId: vorherige } : {}),
  }])
  return item
}

/** E-Mail der angemeldeten Person — nur aus der Sitzung, nie aus der Anfrage. */
export async function personDerSitzung(): Promise<string | null> {
  try {
    const { userId } = await auth()
    return userId ? getPreferredUserEmail(await currentUser()) || null : null
  } catch (error) {
    FileLogger.warn('urheberschaft', 'Sitzung nicht lesbar — Person nicht bekannt', { fehler: error instanceof Error ? error.message : String(error) })
    return null
  }
}

/** Haelt eine Handlung der angemeldeten Person fest (Loeschen, Umbenennen, Verschieben, Melden aus dem Browser). */
export async function meldeAusDerApp(libraryId: string, ereignis: StueckEreignis): Promise<void> {
  const pfad = relativerPfadAusKennung(ereignis.sourceId)
  if (pfad !== null && istTechnischerPfad(pfad)) return
  const person = await personDerSitzung()
  if (!person) {
    FileLogger.warn('urheberschaft', 'Handlung ohne Sitzung — nicht festgehalten', { libraryId, aktion: ereignis.aktion })
    return
  }
  let voll: StueckEreignis = { ...ausPfad(ereignis.sourceId), ...ereignis }
  if (voll.aktion === 'hochgeladen' && voll.name && voll.ordnerId) {
    const vorherige = await ebenGeloescht(libraryId, person, { ordnerId: voll.ordnerId, name: voll.name })
    if (vorherige) voll = { ...voll, aktion: 'ersetzt', vorherigeSourceId: vorherige }
  }
  await meldeEreignisse({ libraryId, userEmail: person, kanal: 'app' }, [voll])
}
