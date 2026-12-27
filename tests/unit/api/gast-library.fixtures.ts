/** Gemeinsames fuer die Gast-Library-Tests (ADR 0017): OWNER ist Gastgeber, CO der Gast, die Nextcloud ist nachgebaut. */
import { NextRequest } from 'next/server'
import { LibraryService } from '@/lib/services/library-service'
import type { Library } from '@/types/library'
import { attrappe } from '../db/mongo-attrappe'
import { als, einrichten } from './einladung.fixtures'
import { alsItem, speicher } from './gast-speicher.fixtures'
import { CO, OWNER } from './rollen-routen.fixtures'

export const vermerke = () => attrappe.sammlung('gast_vermerke').docs
export const meldungen = () => attrappe.sammlung('sammelmeldungen').docs
export const post = (body: unknown) => new NextRequest('http://localhost/api/x', { method: 'POST', body: JSON.stringify(body) })
export const libs = (email: string): Promise<Library[]> => LibraryService.getInstance().getUserLibraries(email)

export async function bereiteGast(): Promise<void> {
  await einrichten()
  speicher.ordner = new Set()
  speicher.createFolder.mockImplementation(async (id: string, name: string) => {
    const pfad = `${id === 'root' ? '' : id}/${name}`
    speicher.ordner.add(pfad)
    return alsItem(pfad)
  })
  speicher.deleteItem.mockImplementation(async (id: string) => { speicher.ordner.delete(id) })
}

/** Der Gastgeber gibt einer Person einen Ordner. */
export async function gibPlatz(ordner = '/Gäste/Coco', person: unknown = CO, verbindungId: unknown = 'v-1', wer: string | null = OWNER): Promise<Response> {
  als(wer)
  const { POST } = await import('@/app/api/account/gastgeber/plaetze/route')
  return POST(post({ person, verbindungId, ordner }))
}

export async function kennung(wer = CO): Promise<string | undefined> {
  als(wer)
  const { GET } = await import('@/app/api/account/gast-libraries/route')
  return ((await (await GET()).json()) as Array<{ kennung: string }>)[0]?.kennung
}

export async function legeAn(name = 'Kräuter', wer = CO, gastgeber?: string): Promise<Response> {
  const bei = gastgeber ?? (await kennung())
  als(wer)
  const { POST } = await import('@/app/api/account/gast-libraries/route')
  return POST(post({ gastgeber: bei, name, inhaltstyp: 'book' }))
}

/** Gast-Library, die es wirklich gibt. */
export async function gastLibrary(): Promise<Library> {
  await gibPlatz()
  const res = await legeAn()
  if (res.status !== 200) throw new Error(`Anlegen: ${res.status} ${await res.text()}`)
  const lib = (await libs(CO)).find((l) => l.label === 'Kräuter')
  if (!lib) throw new Error('Gast-Library fehlt')
  return lib
}

export async function aktion(id: string, was: string, wer = OWNER): Promise<Response> {
  als(wer)
  const { POST } = await import('@/app/api/account/gastgeber/gaeste/[id]/route')
  return POST(post({ aktion: was }), { params: Promise.resolve({ id }) })
}
