/** Gast-Library: Der Gastgeber erfaehrt, was in seinem Speicher geschieht (ADR 0017). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/auth/server', async () => (await import('./einladung.fixtures')).authAttrappe())
vi.mock('@/lib/storage/storage-factory-server', async () => (await import('./gast-speicher.fixtures')).fabrikAttrappe())
vi.mock('@/lib/library/library-datei-nachziehen', () => ({ libraryDateiNachSpeichern: vi.fn(async () => ({ geschrieben: false })) }))
vi.mock('@/lib/repositories/storage-connections-repo', async (original) => ({ ...(await original<object>()), ...(await import('./gast-speicher.fixtures')).verbindungenAttrappe }))
vi.mock('@/lib/services/mail-dispatch', async () => ({ dispatchMail: (await import('./einladung.fixtures')).h.mail }))

import { sendeFaelligeGastMeldungen } from '@/lib/gast-library/meldungen'
import { LibraryService } from '@/lib/services/library-service'
import type { Library } from '@/types/library'
import { NEU, h, mails } from './einladung.fixtures'
import { ladeEin } from './gast-library-einladen.fixtures'
import { aktion, bereiteGast, gastLibrary, legeAn, libs, meldungen, schalteEin, vermerke } from './gast-library.fixtures'
import { speicher } from './gast-speicher.fixtures'
import { CO, OWNER } from './rollen-routen.fixtures'

const service = LibraryService.getInstance()
const nach = (minuten: number) => sendeFaelligeGastMeldungen(new Date(Date.now() + minuten * 60_000))
const gastMails = () => mails('gast-library').map((m) => ({ an: m.To[0].Email, betreff: m.Subject, text: m.TextPart }))
const oeffentlich = (lib: Library, an: boolean): Library => ({ ...lib, config: { ...lib.config, publicPublishing: { publicName: 'Kräuter', slugName: 'kraeuter', isPublic: an } } }) as Library
/** Library steht, die Nachricht vom Anlegen ist schon draussen. */
const ruhig = async () => { const lib = await gastLibrary(); await nach(1); h.mail.mockClear(); return lib }

beforeEach(async () => {
  await bereiteGast()
  for (const m of ['warn', 'error'] as const) vi.spyOn(console, m).mockImplementation(() => undefined)
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

it('Anlegen: eine Mail an den Gastgeber, mit Name, Ordner und Ausweg', async () => {
  await gastLibrary()
  await nach(1)
  await nach(2)
  expect(gastMails()).toEqual([{ an: OWNER, betreff: 'Neue Gast-Library in Ihrem Speicher: „Kräuter“', text: expect.stringMatching(/Coco Creator[\s\S]*\/Gäste\/Coco Creator\/Kräuter[\s\S]*Sie müssen nichts tun/) }])
})

it('Anlegen gescheitert: Es geht keine Mail hinaus', async () => {
  await schalteEin()
  vi.spyOn(service, 'updateLibrary').mockResolvedValue(false)
  expect((await legeAn()).status).toBe(500)
  expect(await nach(1)).toBe(0)
  await nach(30)
  expect(gastMails()).toEqual([])
  expect(meldungen()).toEqual([])
})

it('lässt sich die Nachricht nicht vormerken, entsteht keine Library', async () => {
  await schalteEin()
  const { attrappe } = await import('../db/mongo-attrappe')
  vi.spyOn(attrappe.sammlung('sammelmeldungen'), 'updateOne').mockRejectedValue(new Error('weg'))
  vi.spyOn(attrappe.sammlung('sammelmeldungen'), 'findOneAndUpdate').mockRejectedValue(new Error('weg'))
  vi.spyOn(attrappe.sammlung('sammelmeldungen'), 'insertOne').mockRejectedValue(new Error('weg'))
  expect((await legeAn()).status).toBe(500)
  expect(await libs(CO)).toEqual([])
  expect(vermerke()).toEqual([])
  expect([...speicher.ordner]).toEqual(['/Gäste', '/Gäste/Coco Creator'])
})

describe('Veröffentlichen', () => {
  it('meldet den Übergang einmal, nicht jedes Speichern', async () => {
    const lib = await ruhig()
    await service.updateLibrary(CO, oeffentlich(lib, true))
    await service.updateLibrary(CO, { ...oeffentlich(lib, true), label: 'Kräuter 2' })
    await nach(1)
    expect(gastMails()).toEqual([{ an: OWNER, betreff: 'Gast-Library „Kräuter“ ist jetzt auch für Fremde sichtbar', text: expect.any(String) }])
  })

  it('vor dem Versand zurückgenommen: keine Mail', async () => {
    const lib = await ruhig()
    await service.updateLibrary(CO, oeffentlich(lib, true))
    await service.updateLibrary(CO, oeffentlich(lib, false))
    await nach(1)
    expect(gastMails()).toEqual([])
  })

  it('Libraries im eigenen Speicher melden nichts', async () => {
    const [eigene] = await libs(OWNER)
    await service.updateLibrary(OWNER, oeffentlich(eigene, true))
    expect(meldungen().filter((m) => m.art === 'gast')).toEqual([])
  })
})

it('Einladen: nach einer Stunde eine Mail mit Anzahl, ohne Adressen der Eingeladenen', async () => {
  const lib = await ruhig()
  await ladeEin(lib.id, CO, [NEU, 'neu2@example.org'], 'co-creator')
  await ladeEin(lib.id, CO, ['neu3@example.org'], 'reader')
  await nach(30)
  expect(gastMails()).toEqual([])
  await nach(61)
  expect(gastMails()).toHaveLength(1)
  expect(gastMails()[0]).toMatchObject({ an: OWNER, text: expect.stringContaining('2 Personen zum Mitarbeiten, 1 Person zum Mitlesen') })
  expect(gastMails()[0].text).not.toMatch(/neu\d?@/)
})

it('Beenden: Der Gast erfährt es, ohne Adresse des Gastgebers', async () => {
  const lib = await ruhig()
  await aktion(lib.id, 'beenden')
  await aktion(lib.id, 'beenden')
  await nach(1)
  expect(gastMails()).toHaveLength(1)
  expect(gastMails()[0]).toMatchObject({ an: CO, text: expect.stringContaining('Ona Owner hat den Zugang') })
  expect(gastMails()[0].text).not.toContain(OWNER)
})

it('Library gelöscht: Vermerk weg, Dateien bleiben, der Gastgeber erfährt den Ordner', async () => {
  const lib = await ruhig()
  expect(await service.deleteLibrary(CO, lib.id)).toBe(true)
  expect(vermerke()).toEqual([])
  expect(speicher.ordner.has('/Gäste/Coco Creator/Kräuter')).toBe(true)
  await nach(1)
  expect(gastMails()).toEqual([{ an: OWNER, betreff: 'Gast-Library „Kräuter“ gelöscht', text: expect.stringContaining('/Gäste/Coco Creator/Kräuter') }])
})
