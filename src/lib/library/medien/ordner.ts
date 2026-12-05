/**
 * @fileoverview Medien-Kopien im Ordner `.knowledgescout/medien/` lesen und ablegen (ADR 0015, Stufe 2).
 *
 * @description
 * Nur ueber das `StorageProvider`-Interface. Ablegen ueberschreibt nie: Liegt
 * eine Datei schon unter dem Pfad, bleibt sie (Website-Bilder ersetzt nur,
 * wer sie bewusst neu ablegt — `ersetzen`).
 *
 * @module library/medien
 */

import type { StorageItem, StorageProvider } from '@/lib/storage/types'
import { MEDIEN_ORDNER, istMedienPfad } from './adressen'

const KS_ORDNER = '.knowledgescout'

export type MedienOrdnerProvider = Pick<StorageProvider, 'listItemsById' | 'createFolder' | 'uploadFile' | 'deleteItem' | 'getBinary'>

export interface MedienDatei {
  id: string
  bytes: number
}

async function unterordner(provider: MedienOrdnerProvider, elternId: string, name: string, anlegen: boolean): Promise<string | null> {
  const kinder = await provider.listItemsById(elternId)
  const fund = kinder.find((k) => k.type === 'folder' && k.metadata.name === name)
  if (fund) return fund.id
  return anlegen ? (await provider.createFolder(elternId, name)).id : null
}

/** Alle Dateien unter `.knowledgescout/medien/`, Pfad → Datei. Leer, wenn der Ordner fehlt. */
export async function listeMedienImOrdner(provider: MedienOrdnerProvider): Promise<Map<string, MedienDatei>> {
  const dateien = new Map<string, MedienDatei>()
  const ks = await unterordner(provider, 'root', KS_ORDNER, false)
  const medien = ks ? await unterordner(provider, ks, MEDIEN_ORDNER, false) : null
  if (!medien) return dateien
  const gehe = async (ordnerId: string, praefix: string): Promise<void> => {
    for (const item of await provider.listItemsById(ordnerId)) {
      const pfad = praefix ? `${praefix}/${item.metadata.name}` : item.metadata.name
      if (item.type === 'folder') await gehe(item.id, pfad)
      else dateien.set(pfad, { id: item.id, bytes: item.metadata.size })
    }
  }
  await gehe(medien, '')
  return dateien
}

export async function leseMedienDatei(provider: MedienOrdnerProvider, datei: MedienDatei): Promise<Buffer> {
  return Buffer.from(await (await provider.getBinary(datei.id)).blob.arrayBuffer())
}

/** Legt eine Kopie unter `.knowledgescout/medien/<pfad>` ab; legt fehlende Ordner an. */
export async function legeMedienDateiAb(args: {
  provider: MedienOrdnerProvider
  pfad: string
  buffer: Buffer
  contentType: string
  /** true = vorhandene Datei ersetzen (Website-Bild bewusst neu abgelegt). */
  ersetzen?: boolean
}): Promise<'abgelegt' | 'ersetzt' | 'vorhanden'> {
  if (!istMedienPfad(args.pfad)) throw new Error(`Kein gueltiger Medien-Pfad: "${args.pfad}"`)
  const teile = args.pfad.split('/')
  const name = teile.pop() as string
  let ordnerId = (await unterordner(args.provider, 'root', KS_ORDNER, true)) as string
  for (const teil of [MEDIEN_ORDNER, ...teile]) ordnerId = (await unterordner(args.provider, ordnerId, teil, true)) as string
  const vorhanden: StorageItem | undefined = (await args.provider.listItemsById(ordnerId)).find((k) => k.type === 'file' && k.metadata.name === name)
  if (vorhanden && args.ersetzen !== true) return 'vorhanden'
  if (vorhanden) await args.provider.deleteItem(vorhanden.id)
  await args.provider.uploadFile(ordnerId, new File([new Uint8Array(args.buffer)], name, { type: args.contentType }))
  return vorhanden ? 'ersetzt' : 'abgelegt'
}
