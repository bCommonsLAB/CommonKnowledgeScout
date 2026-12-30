/**
 * Einladen durch Co-Creators (Owner 26.12.2026): Rechte-Tabelle, gezeigte Liste =
 * Empfaenger, keine Mailflut. Rechte echt gegen die Mongo-Attrappe.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/auth/server', async () => (await import('./einladung.fixtures')).authAttrappe())
vi.mock('@/lib/services/mail-dispatch', async () => ({ dispatchMail: (await import('./einladung.fixtures')).h.mail }))

import { GET as vorschauRoute, POST as einladenRoute } from '@/app/api/libraries/[id]/invites/route'
import { PUT as erneutSenden } from '@/app/api/libraries/[id]/members/route'
import type { EinladeRolle, EinladungsVorschau } from '@/types/library-einladung'
import { attrappe } from '../db/mongo-attrappe'
import { als, anfrage, einrichten, empfaenger, ersteAntwort, FREMD, h, idParams, mails, nachEinerStunde, NAMEN, NEU, personenEreignisse } from './einladung.fixtures'
import { BEGLEITUNG, CO, LESERIN, LIB, MITWIRKEND, MODERATION, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const vorschau = async (wer: string) => { als(wer); return vorschauRoute(anfrage(), idParams) }
const lade = async (wer: string, rolle: EinladeRolle = 'co-creator', mehr: { email?: string; name?: string; nachricht?: string } = {}) => {
  const v = await vorschau(wer)
  const stand = v.status === 200 ? ((await v.json()) as EinladungsVorschau).stand : 'egal'
  const { nachricht, ...person } = mehr
  return einladenRoute(anfrage({ personen: [{ email: NEU, ...person }], rolle, stand, nachricht }), idParams)
}
const mitglied = (email = NEU) => attrappe.sammlung('library_members').docs.filter((d) => d.userEmail === email)
const KREIS = [OWNER, CO, BEGLEITUNG, MODERATION]

beforeEach(() => einrichten())
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

describe('Rechte-Tabelle: wer lädt wen ein', () => {
  const ROLLEN: EinladeRolle[] = ['co-creator', 'reader', 'contributor', 'moderator']
  const TABELLE: Array<[string, string, number[]]> = [
    ['Owner', OWNER, [200, 200, 200, 200]],
    ['Co-Creator', CO, [200, 200, 200, 403]],
    ['Prozessbegleitung', BEGLEITUNG, [200, 200, 200, 403]],
    ['Moderation', MODERATION, [403, 200, 403, 403]],
    ['Mitwirkende', MITWIRKEND, [403, 403, 403, 403]],
    ['Gast', LESERIN, [403, 403, 403, 403]],
    ['Fremde', FREMD, [404, 404, 404, 404]],
  ]
  const faelle = TABELLE.flatMap(([name, wer, soll]) => ROLLEN.map((rolle, i) => ({ name, wer, rolle, status: soll[i] })))
  it.each(faelle)('$name → $rolle: $status', async ({ wer, rolle, status }) => {
    expect((await lade(wer, rolle)).status).toBe(status)
    expect(mails().length > 0).toBe(status === 200)
  })

  it('ohne Anmeldung 401, noch nicht angenommene Einladung gibt kein Recht', async () => {
    als(null)
    expect((await einladenRoute(anfrage({ personen: [{ email: NEU }] }), idParams)).status).toBe(401)
    await attrappe.sammlung('library_members').insertOne({ libraryId: LIB, userEmail: FREMD, role: 'co-creator', status: 'pending' })
    expect((await lade(FREMD)).status).toBe(404)
  })

  it('der Dialog bietet nur an, was erlaubt ist', async () => {
    const rollen = async (wer: string) => ((await (await vorschau(wer)).json()) as EinladungsVorschau).rollen
    expect(await rollen(OWNER)).toEqual(ROLLEN)
    expect(await rollen(CO)).toEqual(['co-creator', 'reader', 'contributor'])
    expect(await rollen(MODERATION)).toEqual(['reader'])
  })
})

describe('Zusatz „Feldpflege“ beim Einladen', () => {
  const mitPflege = { chat: { gallery: { facets: [{ metaKey: 'status', type: 'string', pflege: 'auswahl' }] } } }
  const ladePflege = async (rolle: EinladeRolle, feldpflege: unknown) => {
    const v = (await (await vorschau(CO)).json()) as EinladungsVorschau
    const antwort = await einladenRoute(anfrage({ personen: [{ email: NEU }], rolle, stand: v.stand, feldpflege }), idParams)
    return { moeglich: v.feldpflegeMoeglich, status: antwort.status }
  }

  it('ohne pflegbare Felder nicht angeboten und abgelehnt', async () => {
    expect(await ladePflege('contributor', true)).toEqual({ moeglich: false, status: 400 })
  })
  it('Co-Creators vergeben ihn mit der Einladung, nur an Mitwirkende', async () => {
    await rollenAnlegen({}, mitPflege)
    expect(await ladePflege('reader', true)).toEqual({ moeglich: true, status: 400 })
    expect(await ladePflege('contributor', 'ja')).toEqual({ moeglich: true, status: 400 })
    expect(mitglied()).toEqual([])
    expect(await ladePflege('contributor', true)).toEqual({ moeglich: true, status: 200 })
    expect(mitglied()).toEqual([expect.objectContaining({ role: 'contributor', status: 'pending', feldpflege: true })])
    expect(JSON.stringify(mails('library-einladung'))).toContain('Das Archiv bleibt')
  })
})

describe('Gezeigte Liste und Empfänger', () => {
  it.each([OWNER, CO, MODERATION])('%s: informiert wird genau, wer gezeigt wurde, je einzeln und ohne fremde Adressen', async (wer) => {
    const antwort = await vorschau(wer)
    const text = await antwort.text()
    const { informierte, stand } = JSON.parse(text) as EinladungsVorschau
    expect(text).not.toContain('@')
    als(wer)
    expect((await einladenRoute(anfrage({ personen: [{ email: NEU }], rolle: 'reader', stand, nachricht: 'Kennt sich <gut> aus' }), idParams)).status).toBe(200)
    expect(mails('library-einladung-info')).toEqual([])
    await nachEinerStunde()
    const soll = KREIS.filter((e) => e !== wer)
    expect(empfaenger('library-einladung-info')).toEqual([...soll].sort())
    expect(informierte.map((p) => p.name).sort()).toEqual(soll.map((e) => NAMEN[e]).sort())
    for (const m of mails('library-einladung-info')) {
      const an = m.To[0].Email
      const andere = KREIS.filter((e) => e !== an && !(an === OWNER && e === wer))
      expect(andere.filter((e) => JSON.stringify(m).includes(e))).toEqual([])
      expect(m.TextPart).toContain(NAMEN[wer])
      expect(m.TextPart).toContain('Kennt sich <gut> aus')
      expect(m.HTMLPart).toContain('&lt;gut&gt;')
      expect(m.TextPart).toContain('Einwand äußern: https://app.example.org/einladung/einwand?')
      expect(m.TextPart).not.toContain('/invite/')
    }
    expect(empfaenger('library-einladung')).toEqual([NEU])
  })

  it('ändert sich der Kreis zwischendurch, geht nichts hinaus und die neue Liste kommt zurück', async () => {
    const { stand } = (await (await vorschau(CO)).json()) as EinladungsVorschau
    attrappe.sammlung('library_members').docs.find((d) => d.userEmail === MODERATION)!.status = 'declined'
    const antwort = await einladenRoute(anfrage({ personen: [{ email: NEU }], rolle: 'co-creator', stand }), idParams)
    expect(antwort.status).toBe(409)
    const { vorschau: neu } = (await antwort.json()) as { vorschau: EinladungsVorschau }
    expect(neu.informierte).toHaveLength(2)
    expect(mails()).toEqual([])
    expect(mitglied()).toEqual([])
    expect((await einladenRoute(anfrage({ personen: [{ email: NEU }], rolle: 'co-creator', stand: neu.stand }), idParams)).status).toBe(200)
    await nachEinerStunde()
    expect(empfaenger('library-einladung-info')).toEqual([BEGLEITUNG, OWNER].sort())
  })

  it('ohne ladbare Namen keine Liste und kein Versand; ohne gesehene Liste auch nicht', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    als(CO)
    expect((await einladenRoute(anfrage({ personen: [{ email: NEU }], rolle: 'co-creator' }), idParams)).status).toBe(400)
    h.getUserList.mockRejectedValue(new Error('weg'))
    expect((await vorschau(CO)).status).toBe(500)
    expect((await lade(CO)).status).toBe(500)
    expect(mails()).toEqual([])
    expect(mitglied()).toEqual([])
  })

  it('hält fest, wer eingeladen hat, wer informiert wurde und das Ereignis', async () => {
    h.mail.mockImplementation(async (art: string, m: { To: Array<{ Email: string }> }) => !(art === 'library-einladung-info' && m.To[0].Email === MODERATION))
    const ergebnis = await (await lade(CO, 'co-creator', { name: 'Ben Neu', nachricht: 'Passt gut' })).json()
    expect(ergebnis).toEqual({ personen: [{ email: NEU, ergebnis: 'eingeladen', mailVersendet: true }], werdenInformiert: 3 })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await nachEinerStunde()
    expect(mitglied()[0]).toMatchObject({ role: 'co-creator', status: 'pending', addedBy: CO, eingeladenAls: 'Ben Neu', nachricht: 'Passt gut' })
    expect(mitglied()[0].addedAt).toBeInstanceOf(Date)
    expect(mitglied()[0].informiert).toEqual(expect.arrayContaining([{ email: OWNER, versendet: true }, { email: MODERATION, versendet: false }]))
    expect(personenEreignisse()).toEqual([{ aktion: 'eingeladen', email: NEU, rolle: 'co-creator', name: 'Ben Neu' }])
  })
})

describe('Keine Mailflut', () => {
  it.each(['co-creator', 'reader'] as const)('%s: gleichzeitig und wiederholt geladen ergibt EINE Einladung', async (rolle) => {
    const { stand } = (await (await vorschau(CO)).json()) as EinladungsVorschau
    const los = () => einladenRoute(anfrage({ personen: [{ email: NEU }], rolle, stand }), idParams)
    const art = async (r: Response) => (await ersteAntwort(r)).ergebnis
    const ergebnisse = (await Promise.all((await Promise.all([los(), los(), los()])).map(art))).sort()
    expect(ergebnisse).toEqual(['eingeladen', 'schonEingeladen', 'schonEingeladen'])
    expect(await art(await los())).toBe('schonEingeladen')
    expect(await art(await lade(OWNER, rolle === 'reader' ? 'co-creator' : 'reader'))).toBe('schonEingeladen')
    await nachEinerStunde()
    expect(mails()).toHaveLength(4)
  })

  it.each([CO, OWNER, LESERIN, MODERATION])('%s ist schon dabei: keine Mail, Schreibweise egal', async (email) => {
    expect((await ersteAntwort(await lade(BEGLEITUNG, 'reader', { email: ` ${email.toUpperCase()} ` }))).ergebnis).toBe('schonDabei')
    await nachEinerStunde()
    expect(mails()).toEqual([])
  })

  it('sich selbst, ungültige Adressen und Adressen als Namen werden abgewiesen', async () => {
    const art = async (mehr: object) => (await ersteAntwort(await lade(CO, 'reader', mehr))).ergebnis
    expect(await art({ email: CO })).toBe('nichtMoeglich')
    for (const email of ['kein', 'a@b', 'a@example.org,b@example.org', '']) expect(await art({ email })).toBe('ungueltig')
    expect(await art({ name: 'wer@example.org' })).toBe('ungueltig')
    expect((await lade(CO, 'reader', { nachricht: 'x'.repeat(1001) })).status).toBe(400)
    expect(mails()).toEqual([])
  })

  it('ein Co-Creator ändert keine Rolle über den Umweg Einladung, der Owner schon', async () => {
    expect((await ersteAntwort(await lade(CO, 'co-creator', { email: MITWIRKEND }))).ergebnis).toBe('schonDabei')
    expect(mitglied(MITWIRKEND)[0]).toMatchObject({ role: 'contributor', status: 'active' })
    expect((await lade(OWNER, 'co-creator', { email: MITWIRKEND })).status).toBe(200)
    // Bis zur Annahme arbeitet die Person in der alten Rolle weiter.
    expect(mitglied(MITWIRKEND)[0]).toMatchObject({ role: 'contributor', status: 'active', rollenwechsel: { rolle: 'co-creator', von: OWNER } })
  })

  it('erneut senden erst nach zehn Minuten', async () => {
    await lade(OWNER)
    h.mail.mockClear()
    const nochmal = () => { als(OWNER); return erneutSenden(anfrage({ email: NEU }, 'PUT'), idParams) }
    expect((await nochmal()).status).toBe(429)
    mitglied()[0].zuletztGesendet = new Date(Date.now() - 11 * 60_000)
    expect((await nochmal()).status).toBe(200)
    expect((await nochmal()).status).toBe(429)
    expect(empfaenger()).toEqual([NEU])
  })
})
