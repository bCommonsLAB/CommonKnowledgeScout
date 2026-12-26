/** Freigaben aus OneDrive (Graph) und vom Rechner gegen einen Nachbau. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FileSystemProvider } from '@/lib/storage/filesystem-provider'
import { verbundenerProvider } from './onedrive-nachbau'

const G = 'https://graph.microsoft.com/v1.0'
const ANNA = { id: 'u-anna', displayName: 'Anna' }
const ORDNER = { id: 'ORD1', name: 'Garten', webUrl: 'https://1drv.example.com/anna/Garten', parentReference: { driveId: 'D1' } }
const besitz = { id: 'p0', roles: ['owner'], grantedToV2: { user: ANNA } }
let antworten: Record<string, unknown>
const aufrufe: Array<[string, string]> = []
const lies = (pfad = '/Ablage/Garten') => verbundenerProvider(pfad).liesZugriffe()

beforeEach(() => {
  aufrufe.length = 0
  antworten = { [`${G}/me/drive`]: { id: 'D1', owner: { user: ANNA } }, [`${G}/me/drive/root:/Ablage/Garten`]: ORDNER, [`${G}/me/drive/items/ORD1/permissions`]: { value: [besitz] } }
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    aufrufe.push([init?.method ?? 'GET', String(url)])
    const a = antworten[String(url)]
    return typeof a === 'number' ? new Response('{}', { status: a }) : a === undefined ? new Response('{}', { status: 404 }) : Response.json(a)
  })
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
const berechtigungen = (...value: unknown[]) => { antworten[`${G}/me/drive/items/ORD1/permissions`] = { value: [besitz, ...value] } }

describe('OneDrive: Freigaben', () => {
  it('übersetzt Personen, Gruppen, Links und Einladungen; das eigene Konto ist kein Fremder', async () => {
    berechtigungen(
      { id: 'p1', roles: ['write'], grantedToV2: { user: { id: 'u-dora', displayName: 'Dora', email: 'dora@example.org' } } },
      { id: 'p2', roles: ['read'], grantedToV2: { siteUser: { id: '9', displayName: 'Emil', loginName: 'i:0#.f|membership|emil@example.org' } }, inheritedFrom: { id: 'X' } },
      { id: 'p3', roles: ['read'], grantedToV2: { group: { id: 'g1', displayName: 'Vorstand' } } },
      { id: 'p4', roles: ['read'], link: { scope: 'anonymous', type: 'view', webUrl: 'https://1drv.example.com/GEHEIMER-LINK' } },
      { id: 'p5', roles: ['write'], link: { scope: 'users', type: 'edit' }, grantedToIdentitiesV2: [{ user: { id: 'u-frida', displayName: 'Frida', email: 'frida@example.org' } }] },
      { id: 'p6', roles: ['read'], invitation: { email: 'gina@example.org' } },
      { id: 'p7', roles: ['read'], link: { scope: 'existingAccess', type: 'view' } },
    )
    const e = await lies()
    if (e.art !== 'teilweise') throw new Error(JSON.stringify(e))
    expect(e.eintraege.map((z) => [z.art, z.name, z.email, z.recht, z.herkunft])).toEqual([
      ['person', 'Dora', 'dora@example.org', 'aendern', 'ordner'], ['person', 'Emil', null, 'lesen', 'uebergeordnet'], ['gruppe', 'Vorstand', null, 'lesen', 'ordner'],
      ['link', null, null, 'lesen', 'ordner'], ['person', 'Frida', 'frida@example.org', 'aendern', 'ordner'], ['extern', null, 'gina@example.org', 'lesen', 'ordner'],
    ])
    expect(e).toMatchObject({ luecken: [], kontoName: 'Anna', ordner: { name: 'Garten', besitz: 'verbindung' }, adresse: { nurOwner: true } })
    expect(JSON.stringify(e)).not.toContain('GEHEIMER-LINK')
  })

  it('liest alle Seiten', async () => {
    const naechste = `${G}/me/drive/items/ORD1/permissions?$skiptoken=2`
    antworten[`${G}/me/drive/items/ORD1/permissions`] = { value: [besitz], '@odata.nextLink': naechste }
    antworten[naechste] = { value: [{ id: 'p1', roles: ['read'], grantedToV2: { user: { id: 'u-dora', displayName: 'Dora' } } }] }
    expect(await lies()).toMatchObject({ eintraege: [{ name: 'Dora', email: null }] })
  })

  it('folgt keiner Folgeseite zu einem anderen Rechner', async () => {
    antworten[`${G}/me/drive/items/ORD1/permissions`] = { value: [], '@odata.nextLink': 'https://boese.example.com/x' }
    expect(await lies()).toMatchObject({ art: 'fehler', grund: 'unerwartete_antwort' })
    expect(aufrufe.every(([, url]) => url.startsWith(G))).toBe(true)
  })

  it.each([
    ['unbekannte Rolle', { id: 'p1', roles: ['neu'], grantedToV2: { user: { id: 'u', displayName: 'Dora' } } }, 1],
    ['unbekannter Empfänger', { id: 'p1', roles: ['read'], grantedToV2: { application: { id: 'a' } } }, 0],
    ['ohne Empfänger', { id: 'p1', roles: ['read'] }, 0],
  ])('%s wird als Lücke genannt', async (_was, b, anzahl) => {
    berechtigungen(b)
    const e = await lies()
    expect(e).toMatchObject({ art: 'teilweise', luecken: ['unbekannte_art'] })
    expect(e.art === 'teilweise' && e.eintraege).toHaveLength(anzahl)
  })

  it('weitere Besitzende eines Geschäftskontos bleiben sichtbar', async () => {
    berechtigungen({ id: 'p1', roles: ['owner'], grantedToV2: { user: { id: 'u-leo', displayName: 'Leo' } } })
    expect(await lies()).toMatchObject({ eintraege: [{ name: 'Leo', recht: 'aendern' }] })
  })

  it('fremdes Laufwerk: Ordner gehört jemand anderem, Freigaben werden nicht gefragt', async () => {
    antworten[`${G}/me/drive/root:/Ablage/Garten`] = { ...ORDNER, remoteItem: { id: 'R', parentReference: { driveId: 'D9' } } }
    expect(await lies()).toMatchObject({ art: 'teilweise', eintraege: [], ordner: { besitz: 'andere', besitzerKennung: 'laufwerk:d9' } })
    expect(aufrufe.some(([, url]) => url.includes('permissions'))).toBe(false)
  })
})

describe('OneDrive: Störungen', () => {
  it('fehlt der Ordner, ist das ein Fehler, und es wird keiner angelegt', async () => {
    delete antworten[`${G}/me/drive/root:/Ablage/Garten`]
    expect(await lies()).toEqual({ art: 'fehler', speicher: 'onedrive', grund: 'ordner_fehlt' })
    expect(aufrufe.every(([methode]) => methode === 'GET')).toBe(true)
  })

  it.each([[403, 'abgelehnt'], [404, 'unerwartete_antwort'], [400, 'unerwartete_antwort']])('Berechtigungen %s: %s', async (status, grund) => {
    antworten[`${G}/me/drive/items/ORD1/permissions`] = status
    expect(await lies()).toMatchObject({ art: 'fehler', grund })
  })

  it('Antwort ohne Liste: Fehler statt leer', async () => {
    antworten[`${G}/me/drive/items/ORD1/permissions`] = {}
    expect(await lies()).toMatchObject({ art: 'fehler', grund: 'unerwartete_antwort' })
  })
})

it('Ordner auf einem Rechner: nichts zu prüfen', async () => {
  expect(await new FileSystemProvider('/tmp').liesZugriffe()).toEqual({ art: 'nicht_moeglich', speicher: 'rechner', grund: 'rechner' })
})
