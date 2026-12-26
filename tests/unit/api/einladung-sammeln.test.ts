/**
 * Mehrere einladen und gesammelt informieren (Owner 26.12.2026), mit gestellter Uhr:
 * festes Fenster von 60 Minuten, eine Mail je Person, uebersteht Neustart und zwei
 * Prozesse, Zurueckgezogenes und Ausgeschiedene entfallen, Fehler gehen nicht verloren.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/auth/server', async () => (await import('./einladung.fixtures')).authAttrappe())
vi.mock('@/lib/services/mail-dispatch', async () => ({ dispatchMail: (await import('./einladung.fixtures')).h.mail }))

import { DELETE as zurueckRoute } from '@/app/api/libraries/[id]/invites/[einladungId]/route'
import { GET as vorschauRoute, POST as einladenRoute } from '@/app/api/libraries/[id]/invites/route'
import { GET as dabeiRoute } from '@/app/api/libraries/[id]/members/dabei/route'
import { sendeFaelligeEinladungsInfos } from '@/lib/library-access/einladung/sammel-info'
import { acceptMemberByEmail } from '@/lib/repositories/library-members-repo'
import type { EinladenAntwort, EinladeRolle } from '@/types/library-einladung'
import { attrappe } from '../db/mongo-attrappe'
import { als, anfrage, einrichten, empfaenger, h, idParams, mails } from './einladung.fixtures'
import { BEGLEITUNG, CO, LIB, MODERATION, OWNER } from './rollen-routen.fixtures'

const START = new Date('2026-12-26T10:00:00Z').getTime()
const INFO = 'library-einladung-info'
const nr = (i: number) => `person${i}@example.org`
const um = (minuten: number) => vi.setSystemTime(START + minuten * 60_000)
const infoAn = (email: string) => mails(INFO).filter((m) => m.To[0].Email === email)
const einladungen = () => attrappe.sammlung('library_members').docs.filter((d) => String(d.userEmail).startsWith('person'))
const wartend = () => attrappe.sammlung('sammelmeldungen').docs

async function lade(wer: string, emails: string[], rolle: EinladeRolle = 'co-creator', nachricht?: string): Promise<EinladenAntwort> {
  als(wer)
  const { stand } = await (await vorschauRoute(anfrage(), idParams)).json()
  const res = await einladenRoute(anfrage({ personen: emails.map((email) => ({ email })), rolle, stand, nachricht }), idParams)
  expect(res.status).toBe(200)
  return res.json()
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  um(0)
  await einrichten()
  wartend().length = 0
  attrappe.sammlung('mail_log').docs = []
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllEnvs() })

describe('Mehrere in einem Absenden', () => {
  it('Ergebnis je Person; Fehlerhaftes hält die übrigen nicht auf, Doppeltes zählt einmal', async () => {
    await lade(OWNER, [nr(1)])
    h.mail.mockClear()
    const { personen, werdenInformiert } = await lade(CO, [nr(2), 'kein', BEGLEITUNG, nr(1), nr(2).toUpperCase(), nr(3)])
    expect(Object.fromEntries(personen.map((p) => [p.email, p.ergebnis]))).toEqual({
      kein: 'ungueltig', [nr(2)]: 'eingeladen', [BEGLEITUNG]: 'schonDabei', [nr(1)]: 'schonEingeladen', [nr(3)]: 'eingeladen',
    })
    expect(personen).toHaveLength(5)
    expect(werdenInformiert).toBe(3)
    // Die Einladungen selbst gehen sofort hinaus, die Information noch nicht.
    expect(empfaenger()).toEqual([nr(2), nr(3)])
  })

  it('scheitert eine Person unerwartet, gehen die übrigen trotzdem hinaus', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    h.mail.mockImplementationOnce(async () => { throw new Error('weg') })
    expect((await lade(CO, [nr(1), nr(2)])).personen.map((p) => p.ergebnis)).toEqual(['fehler', 'eingeladen'])
  })

  it('mehr als 25 oder keine Person: 400, nichts geschieht', async () => {
    als(CO)
    for (const personen of [[], undefined, Array.from({ length: 26 }, (_, i) => ({ email: nr(i) }))]) {
      expect((await einladenRoute(anfrage({ personen, rolle: 'reader', stand: 'x' }), idParams)).status).toBe(400)
    }
    expect(mails()).toEqual([])
    expect(wartend()).toEqual([])
  })
})

describe('Gesammelt informieren', () => {
  it('zehn Einladungen nacheinander von zwei Personen: eine Mail je Person, das Fenster verschiebt sich nicht', async () => {
    for (let i = 0; i < 10; i += 1) { um(i * 5); await lade(i % 2 ? BEGLEITUNG : CO, [nr(i)], 'co-creator', `Grund ${i}`) }
    um(59)
    expect(await sendeFaelligeEinladungsInfos()).toBe(0)
    expect(mails(INFO)).toEqual([])
    um(61)
    expect(await sendeFaelligeEinladungsInfos()).toBe(1)
    expect(empfaenger(INFO)).toEqual([OWNER, CO, BEGLEITUNG, MODERATION].sort())
    const owner = infoAn(OWNER)[0]
    expect(owner.Subject).toContain('10 neue Einladungen')
    for (let i = 0; i < 10; i += 1) { expect(owner.TextPart).toContain(nr(i)); expect(owner.TextPart).toContain(`Grund ${i}`) }
    expect(owner.TextPart.match(/\/einladung\/einwand\?/g)).toHaveLength(10)
    // Wer selbst eingeladen hat, bekommt nur die Einladungen der anderen.
    expect(infoAn(CO)[0].TextPart).toContain(nr(1))
    expect(infoAn(CO)[0].TextPart).not.toContain(nr(2))
    um(200)
    expect(await sendeFaelligeEinladungsInfos()).toBe(0)
    expect(mails(INFO)).toHaveLength(4)
  })

  it('nach dem Versand beginnt ein neues Fenster', async () => {
    await lade(CO, [nr(1)])
    um(61)
    await sendeFaelligeEinladungsInfos()
    await lade(CO, [nr(2)])
    um(120)
    expect(await sendeFaelligeEinladungsInfos()).toBe(0)
    um(122)
    expect(await sendeFaelligeEinladungsInfos()).toBe(1)
    expect(infoAn(OWNER)).toHaveLength(2)
    expect(infoAn(OWNER)[1].TextPart).not.toContain(nr(1))
  })

  it('Neustart dazwischen: neue Module, gleiche Datenbank, nichts verloren', async () => {
    await lade(CO, [nr(1), nr(2)])
    um(300)
    vi.resetModules()
    // Datenbank- und Mail-Attrappe bleiben, alles im Arbeitsspeicher der Anwendung ist neu.
    const { sendeFaelligeEinladungsInfos: nachNeustart } = await import('@/lib/library-access/einladung/sammel-info')
    expect(nachNeustart).not.toBe(sendeFaelligeEinladungsInfos)
    expect(await nachNeustart()).toBe(1)
    expect(empfaenger(INFO)).toEqual([OWNER, BEGLEITUNG, MODERATION].sort())
    expect(wartend()).toEqual([])
  })

  it('zwei Prozesse gleichzeitig: jede Person bekommt genau eine Mail', async () => {
    await Promise.all([lade(CO, [nr(1)]), lade(CO, [nr(2)])])
    expect(wartend()).toHaveLength(1)
    um(61)
    await Promise.all([sendeFaelligeEinladungsInfos(), sendeFaelligeEinladungsInfos(), sendeFaelligeEinladungsInfos()])
    expect(empfaenger(INFO)).toEqual([OWNER, BEGLEITUNG, MODERATION].sort())
    expect(wartend()).toEqual([])
  })

  it('Prozess stirbt mitten im Versand: ein anderer übernimmt, wer schon eine Mail hat, bekommt keine zweite', async () => {
    await lade(CO, [nr(1)])
    um(61)
    // Der erste Prozess hat die Meldung in Besitz und eine Mail verschickt; mehr weiss nur das Mail-Protokoll.
    const { nimmFaelligeSammelmeldung } = await import('@/lib/repositories/sammelmeldungen-repo')
    const m = (await nimmFaelligeSammelmeldung('einladung', new Date()))!
    await attrappe.sammlung('mail_log').insertOne({ kind: INFO, status: 'sent', context: { mailSchluessel: JSON.stringify([m._id, OWNER]) } })
    expect(await sendeFaelligeEinladungsInfos()).toBe(0)
    um(72)
    expect(await sendeFaelligeEinladungsInfos()).toBe(1)
    expect(empfaenger(INFO)).toEqual([BEGLEITUNG, MODERATION].sort())
  })

  it('zurückgezogene Einladungen entfallen; ist nichts übrig, geht keine Mail hinaus', async () => {
    await lade(CO, [nr(1), nr(2)])
    const zurueck = async (email: string) => {
      const einladungId = String(einladungen().find((d) => d.userEmail === email)!.einladungId)
      als(CO)
      expect((await zurueckRoute(anfrage(undefined, 'DELETE'), { params: Promise.resolve({ id: LIB, einladungId }) })).status).toBe(200)
    }
    await zurueck(nr(1))
    um(61)
    await sendeFaelligeEinladungsInfos()
    expect(infoAn(OWNER)[0].TextPart).toContain(nr(2))
    expect(infoAn(OWNER)[0].TextPart).not.toContain(nr(1))
    h.mail.mockClear()
    await lade(CO, [nr(3)])
    await zurueck(nr(3))
    um(130)
    expect(await sendeFaelligeEinladungsInfos()).toBe(0)
    expect(mails(INFO)).toEqual([])
    expect(wartend()).toEqual([])
  })

  it('Empfänger beim Versand neu geprüft: Ausgeschiedene und frisch Angenommene bekommen nichts', async () => {
    await lade(CO, [nr(1), nr(2)])
    await acceptMemberByEmail(LIB, nr(1))
    attrappe.sammlung('library_members').docs.find((d) => d.userEmail === MODERATION)!.status = 'declined'
    um(61)
    await sendeFaelligeEinladungsInfos()
    expect(empfaenger(INFO)).toEqual([OWNER, BEGLEITUNG].sort())
  })

  it('gescheiterter Versand: nur die fehlende Person bekommt es später, vermerkt ist, wer erreicht wurde', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await lade(CO, [nr(1)])
    h.mail.mockImplementation(async (_art: string, m: { To: Array<{ Email: string }> }) => m.To[0].Email !== MODERATION)
    um(61)
    expect(await sendeFaelligeEinladungsInfos()).toBe(0)
    expect(einladungen()[0].informiert).toEqual(expect.arrayContaining([{ email: OWNER, versendet: true }, { email: MODERATION, versendet: false }]))
    h.mail.mockClear()
    h.mail.mockResolvedValue(true)
    um(72)
    expect(await sendeFaelligeEinladungsInfos()).toBe(1)
    expect(empfaenger(INFO)).toEqual([MODERATION])
    expect(einladungen()[0].informiert).toContainEqual({ email: MODERATION, versendet: true })
  })

  it('lässt sich nichts vormerken, wird auch nicht eingeladen', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(attrappe.sammlung('sammelmeldungen'), 'updateOne').mockRejectedValue(new Error('weg'))
    expect((await lade(CO, [nr(1)])).personen[0].ergebnis).toBe('fehler')
    expect(einladungen()).toEqual([])
    expect(mails()).toEqual([])
  })

  it('schon vor der Mail sehen Einladende die Einladung unter „Wer ist dabei?“', async () => {
    await lade(CO, [nr(1)])
    als(BEGLEITUNG)
    const { offen } = await (await dabeiRoute(anfrage(), idParams)).json()
    expect(offen).toHaveLength(1)
  })
})
