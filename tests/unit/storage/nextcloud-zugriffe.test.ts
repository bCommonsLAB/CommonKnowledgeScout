/** Freigaben aus der Nextcloud gegen einen Nachbau: je Art, je Stoerung; nie Inhalte, nie „alles gut“ bei Fehlern. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextcloudProvider } from '@/lib/storage/nextcloud-provider'
import { supportsZugriffe, type ZugriffeTeilweise } from '@/lib/storage/types'
import { freigabe, NextcloudNachbau, person } from './nextcloud-nachbau'

const URL_ANNA = 'https://cloud.example.com/remote.php/dav/files/anna'
let cloud: NextcloudNachbau
const lies = (basis = '/Ablage/Garten', url = URL_ANNA, name = 'anna') => new NextcloudProvider(url, name, 'geheim', 'lib', basis).liesZugriffe()
const teil = async (...args: Parameters<typeof lies>) => {
  const e = await lies(...args)
  if (e.art !== 'teilweise') throw new Error(`erwartet teilweise, war ${JSON.stringify(e)}`)
  return e as ZugriffeTeilweise
}
beforeEach(() => { cloud = new NextcloudNachbau(); vi.stubGlobal('fetch', cloud.fetch); vi.spyOn(console, 'warn').mockImplementation(() => {}) })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('Nextcloud: Freigaben', () => {
  it('fragt den Ordner und seine Elternordner, aber nie Inhalte und nie das ganze Konto', async () => {
    await lies()
    expect(cloud.pfade).toEqual(['/Ablage/Garten', '/Ablage'])
    expect(cloud.aufrufe.filter((a) => a.methode === 'PROPFIND').map((a) => [a.url.pathname, a.tiefe])).toEqual([['/remote.php/dav/files/anna/Ablage/Garten', '0']])
    expect(new Set(cloud.aufrufe.map((a) => a.url.host))).toEqual(new Set(['cloud.example.com']))
    expect(new Set(cloud.aufrufe.map((a) => a.methode))).toEqual(new Set(['PROPFIND', 'GET']))
  })

  it('übersetzt jede bekannte Art', async () => {
    cloud.freigaben = { '/Ablage/Garten': [
      person('dora', 'Dora', 31, 'dora@example.org'), person('emil', 'Emil', 1),
      freigabe(1, 1, { share_with: 'vorstand', share_with_displayname: 'Vorstand' }), freigabe(7, 15, { share_with: 'team1', share_with_displayname: 'Beet' }),
      freigabe(3, 1, { id: '900', share_with_displayname: '(Shared link)', token: 'GEHEIMER-LINK', url: 'https://cloud.example.com/s/GEHEIMER-LINK' }),
      freigabe(4, 1, { id: '901', share_with: 'frida@example.org', share_with_displayname: 'frida@example.org' }),
      freigabe(6, 1, { share_with: 'gina@andere.example.net', share_with_displayname: 'gina@andere.example.net' }),
    ] }
    const e = await teil()
    expect(e.eintraege.map((z) => [z.art, z.name, z.email, z.recht])).toEqual([
      ['person', 'Dora', 'dora@example.org', 'aendern'], ['person', 'Emil', null, 'lesen'], ['gruppe', 'Vorstand', null, 'lesen'], ['team', 'Beet', null, 'aendern'],
      ['link', null, null, 'lesen'], ['extern', null, 'frida@example.org', 'lesen'], ['extern', 'gina@andere.example.net', null, 'lesen'],
    ])
    expect(JSON.stringify(e)).not.toContain('GEHEIMER-LINK')
    expect(e.luecken).toEqual([])
    expect(e).toMatchObject({ speicher: 'nextcloud', kontoName: 'Anna', ordner: { name: 'Garten', besitz: 'verbindung', besitzerName: null, verbindungDarf: 'aendern' }, adresse: { url: 'https://cloud.example.com/index.php/f/77', nurOwner: false } })
  })

  it('ein Anmeldename mit @ ist keine bestätigte Adresse', async () => {
    cloud.freigaben = { '/Ablage/Garten': [person('dora@example.org', 'Dora', 1)] }
    expect((await teil()).eintraege[0]).toMatchObject({ name: 'Dora', email: null })
  })

  it('dieselbe Person hier und weiter oben: ein Eintrag mit dem stärksten Recht', async () => {
    cloud.freigaben = { '/Ablage/Garten': [person('dora', 'Dora', 1)], '/Ablage': [person('dora', 'Dora', 31), person('emil', 'Emil', 1)] }
    expect((await teil()).eintraege.map((z) => [z.name, z.recht, z.herkunft])).toEqual([['Dora', 'aendern', 'ordner'], ['Emil', 'lesen', 'uebergeordnet']])
  })

  it('eine unbekannte Art wird genannt, nicht verschwiegen', async () => {
    cloud.freigaben = { '/Ablage/Garten': [freigabe(99, 1)] }
    expect(await teil()).toMatchObject({ eintraege: [], luecken: ['unbekannte_art'] })
  })

  it.each([
    ['fremder Ordner', { 'owner-id': 'bruno', 'owner-display-name': 'Bruno', permissions: 'SRG' }, 'andere', 'Bruno', 'lesen'],
    ['Teamordner', { 'mount-type': 'group' }, 'unbekannt', null, 'aendern'],
    ['ohne Besitzer', { 'owner-id': '' }, 'unbekannt', null, 'aendern'],
    ['Kontoname aus Ziffern', { 'owner-id': '0815' }, 'andere', 'Anna', 'aendern'],
  ])('%s', async (_was, ordner, besitz, besitzerName, verbindungDarf) => {
    const besitzerKennung = besitz === 'andere' ? `0:${'owner-id' in ordner ? ordner['owner-id'] : ''}` : null
    cloud.ordner = { ...cloud.ordner, ...ordner }
    const e = await teil()
    expect(e.ordner).toMatchObject({ besitz, besitzerName, besitzerKennung, verbindungDarf })
    expect(e.kontoName).toBeNull()
    // Freigaben der eigenen Elternordner gelten nicht fuer einen fremden Ordner.
    expect(cloud.pfade).toEqual(['/Ablage/Garten'])
  })

  it('Adresse ohne Konto: Anmeldung per E-Mail lässt den Besitz offen', async () => {
    expect((await teil('/Garten', 'https://cloud.example.com/nc/remote.php/webdav', 'anna@example.org')).ordner.besitz).toBe('unbekannt')
    expect((await teil('/Garten', 'https://cloud.example.com/nc/remote.php/webdav', 'Anna')).ordner.besitz).toBe('verbindung')
  })

  it('Ordner in der Adresse mit Leerzeichen und Umlaut zählt zum Pfad', async () => {
    await lies('/Gärten', `${URL_ANNA}/Meine Ablage`)
    expect(cloud.pfade).toEqual(['/Meine Ablage/Gärten', '/Meine Ablage'])
  })
})

describe('Nextcloud: Störungen sind nie eine leere Liste', () => {
  it.each([
    [401, 'abgelehnt'], [403, 'abgelehnt'], [404, 'ordner_fehlt'], [500, 'nicht_erreichbar'], [503, 'nicht_erreichbar'], [418, 'unerwartete_antwort'],
  ])('Ordner-Abfrage %s: %s', async (status, grund) => {
    cloud.ordnerStatus = status
    expect(await lies()).toEqual({ art: 'fehler', speicher: 'nextcloud', grund })
  })

  it.each([[401, 'abgelehnt'], [404, 'unerwartete_antwort'], [500, 'nicht_erreichbar']])('Elternordner antwortet %s: %s, auch wenn der Ordner selbst lesbar war', async (status, grund) => {
    cloud.freigabenStatus = { '/Ablage': status }
    expect(await lies()).toEqual({ art: 'fehler', speicher: 'nextcloud', grund })
  })

  it.each([['kein JSON', '<html>Wartung</html>'], ['ohne Liste', '{"ocs":{"meta":{"statuscode":200},"data":{}}}'], ['Fehler im Umschlag', '{"ocs":{"meta":{"statuscode":997},"data":[]}}'],
    ['Freigabe ohne Rechte', '{"ocs":{"meta":{"statuscode":200},"data":[{"id":1,"share_type":0,"share_with":"x"}]}}']])('%s', async (_was, roh) => {
    cloud.roh = roh
    expect(await lies()).toMatchObject({ art: 'fehler', grund: 'unerwartete_antwort' })
  })

  it('kein Netz: nicht erreichbar, ohne Zugangsdaten im Protokoll', async () => {
    vi.stubGlobal('fetch', async () => { throw new TypeError('fetch failed') })
    expect(await lies()).toMatchObject({ art: 'fehler', grund: 'nicht_erreichbar' })
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toMatch(/geheim|anna/i)
  })

  it('keine Nextcloud-Adresse: nicht möglich, ohne zu fragen', async () => {
    expect(await lies('/Garten', 'https://cloud.example.com/dav')).toEqual({ art: 'nicht_moeglich', speicher: 'nextcloud', grund: 'keine_auskunft' })
    expect(cloud.aufrufe).toEqual([])
  })

  it('Anbieter ohne die Fähigkeit werden erkannt', () => {
    expect(supportsZugriffe({})).toBe(false)
    expect(supportsZugriffe(new NextcloudProvider(URL_ANNA, 'anna', 'x', 'lib'))).toBe(true)
  })
})
