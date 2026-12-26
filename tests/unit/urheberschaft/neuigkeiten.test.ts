/**
 * Welle Z1, Teil C: „Was ist neu?“ aus dem Aktions-Protokoll. Rechte und
 * Protokoll laufen echt gegen die Mongo-Attrappe; Personen sind erfunden.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn(), clerkNamen: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/library-access/mitglieder-fuer-begleitung', () => ({ clerkNamen: h.clerkNamen }))

import { GET as neuigkeiten } from '@/app/api/library/[libraryId]/neuigkeiten/route'
import { leseAktionsProtokoll } from '@/lib/repositories/aktions-protokoll-repo'
import { schreibeMitUrheber, meldeAusDerApp } from '@/lib/urheberschaft/dateien'
import { meldeEreignisse, meldeSichtbarkeit } from '@/lib/urheberschaft/ereignisse-schreiben'
import { meldePersonenEreignis } from '@/lib/urheberschaft/personen-ereignis'
import type { StorageItem } from '@/lib/storage/types'
import type { Neuigkeiten } from '@/lib/urheberschaft/person'
import { CO, LIB, NICHT_MITGESTALTEN, OWNER, rollenAnlegen } from '../api/rollen-routen.fixtures'

const params = { params: Promise.resolve({ libraryId: LIB }) }
function anmelden(email: string | null): void {
  h.auth.mockResolvedValue({ userId: email ? 'user-1' : null })
  h.currentUser.mockResolvedValue(email ? { emailAddresses: [{ emailAddress: email }], primaryEmailAddress: { emailAddress: email } } : null)
}
const hole = (query = '') => neuigkeiten(new NextRequest(`http://localhost/api/library/${LIB}/neuigkeiten${query}`), params)
const liste = async (query = ''): Promise<Neuigkeiten> => (await hole(query)).json()
const spaeter = () => vi.advanceTimersByTime(1000)

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date('2026-01-01T10:00:00Z'), toFake: ['Date'] })
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.clearAllMocks()
  await rollenAnlegen()
  h.clerkNamen.mockResolvedValue(new Map([[CO, 'Cora Beispiel']]))
})

describe('GET neuigkeiten', () => {
  it('zeigt wer wann was, juengste zuerst; Namen, nie Adressen', async () => {
    await meldeEreignisse({ libraryId: LIB, userEmail: CO, kanal: 'app' }, [{ aktion: 'hochgeladen', sourceId: 'a', name: 'a.pdf' }])
    spaeter()
    await meldeSichtbarkeit({ libraryId: LIB, userEmail: OWNER, kanal: 'app' }, 'veroeffentlicht', { id: 'a' })
    anmelden(CO)
    const antwort = await hole()
    const text = await antwort.text()
    expect(text).not.toContain('@')
    expect(JSON.parse(text)).toEqual({
      aufzeichnung: true, weiter: null,
      eintraege: [
        { aktion: 'veroeffentlicht', zeit: '2026-01-01T10:00:01.000Z', name: null, typ: 'datei', person: { stand: 'ohne_name' } },
        { aktion: 'hochgeladen', zeit: '2026-01-01T10:00:00.000Z', name: 'a.pdf', typ: 'datei', person: { stand: 'bekannt', name: 'Cora Beispiel' } },
      ],
    })
    // Kein zweites Register, aber auch keine Vermischung: protokoll_lesen zeigt nur begruendete Aktionen.
    expect(await leseAktionsProtokoll({ libraryId: LIB })).toEqual([])
  })

  it('Einladung und Beitritt stehen zwischen den Dateien; ohne Konto gilt der angegebene Name', async () => {
    const ben = 'ben@example.org'
    await meldePersonenEreignis(LIB, CO, { aktion: 'eingeladen', email: ben, rolle: 'co-creator', name: 'Ben Beispiel' })
    spaeter()
    await meldeEreignisse({ libraryId: LIB, userEmail: CO, kanal: 'app' }, [{ aktion: 'hochgeladen', sourceId: 'a', name: 'a.pdf' }])
    spaeter()
    await meldePersonenEreignis(LIB, ben, { aktion: 'beigetreten', email: ben, rolle: 'co-creator' })
    anmelden(OWNER)
    const { eintraege } = await liste()
    const cora = { stand: 'bekannt', name: 'Cora Beispiel' }
    expect(eintraege).toEqual([
      { aktion: 'beigetreten', zeit: expect.any(String), rolle: 'co-creator', person: { stand: 'ohne_name' }, wen: { stand: 'ohne_name' } },
      expect.objectContaining({ aktion: 'hochgeladen', person: cora }),
      { aktion: 'eingeladen', zeit: expect.any(String), rolle: 'co-creator', person: cora, wen: { stand: 'bekannt', name: 'Ben Beispiel' } },
    ])
    expect(JSON.stringify(eintraege)).not.toContain('@')
    expect(await leseAktionsProtokoll({ libraryId: LIB })).toEqual([])
  })

  it.each([null, 'fremd@example.org', ...NICHT_MITGESTALTEN])('gesperrt fuer %s', async (email) => {
    anmelden(email)
    expect((await hole()).status).toBe(email ? 403 : 401)
  })

  it('blaettert ohne Luecke', async () => {
    for (let i = 0; i < 60; i++) {
      await meldeEreignisse({ libraryId: LIB, userEmail: CO, kanal: 'app' }, [{ aktion: 'hochgeladen', sourceId: `d${i}`, name: `d${i}` }])
      spaeter()
    }
    anmelden(OWNER)
    const erste = await liste()
    const zweite = await liste(`?vor=${encodeURIComponent(erste.weiter as string)}`)
    expect([...erste.eintraege, ...zweite.eintraege].map((e) => ('name' in e ? e.name : null))).toEqual(Array.from({ length: 60 }, (_, i) => `d${59 - i}`))
    expect(zweite.weiter).toBeNull()
    expect((await hole('?vor=gestern')).status).toBe(400)
  })

  it('Desktop: sagt, dass nichts aufgezeichnet wird', async () => {
    anmelden(OWNER)
    vi.resetModules()
    vi.doMock('@/lib/db/umsetzung', () => ({ brauchtMongoForm: () => false }))
    const { neuigkeitenDerLibrary } = await import('@/lib/urheberschaft/neuigkeiten')
    expect(await neuigkeitenDerLibrary(LIB)).toEqual({ aufzeichnung: false, eintraege: [], weiter: null })
    vi.doUnmock('@/lib/db/umsetzung')
  })
})

it('Speichern in der Oberflaeche (loeschen + neu anlegen) erscheint als eine Zeile „geaendert“', async () => {
  anmelden(CO)
  const ordnerId = 'ordner-1'
  await meldeAusDerApp(LIB, { aktion: 'geloescht', sourceId: 'alt', name: 'n.md', ordnerId })
  spaeter()
  let inhalt = ''
  await schreibeMitUrheber({
    library: { id: LIB, type: 'local' }, userEmail: CO, kanal: 'app', ordnerId, ersetzt: false, datei: new File(['# N'], 'n.md'),
    schreibe: async (d) => { inhalt = await d.text(); return { id: 'neu' } as StorageItem },
  })
  expect(inhalt).toBe('# N')
  expect((await liste()).eintraege.map((e) => e.aktion)).toEqual(['ersetzt'])
})
