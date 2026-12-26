/**
 * Teil B (Owner 25.12.2026): Owner und Co-Creators geben die Website frei, je
 * Feld geprueft; der Owner bekommt eine gesammelte Mail, wenn Fremde etwas
 * anderes sehen. Rechte echt gegen die Mongo-Attrappe, Mailversand ersetzt.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn(), mail: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/services/mail-dispatch', () => ({ dispatchMail: h.mail }))
vi.mock('@/lib/library/library-datei-nachziehen', () => ({ libraryDateiNachSpeichern: vi.fn(async () => null) }))

import { GET, PUT } from '@/app/api/libraries/[id]/website-freigabe/route'
import { LibraryService } from '@/lib/services/library-service'
import { BUENDEL_MS, meldeSeitenAenderung, sendeFaelligeWebsiteMeldungen } from '@/lib/website/website-meldung'
import { MAX_VERSUCHE } from '@/lib/sammelmeldungen/versand'
import { attrappe } from '../db/mongo-attrappe'
import { BEGLEITUNG, CO, LESERIN, LIB, MITWIRKEND, MODERATION, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const FREMD = 'fremd@example.org'
const params = { params: Promise.resolve({ id: LIB }) }
const als = (email: string | null) => {
  h.auth.mockResolvedValue({ userId: email ? 'u' : null })
  h.currentUser.mockResolvedValue(email ? { emailAddresses: [{ emailAddress: email }] } : null)
}
const setze = async (email: string | null, body: unknown) => {
  als(email)
  return PUT(new NextRequest('http://localhost/x', { method: 'PUT', body: JSON.stringify(body) }), params)
}
const gespeichert = async () => (await LibraryService.getInstance().getUserLibraries(OWNER))[0].config?.publicPublishing
const raum = (pub: Record<string, unknown> = {}) => rollenAnlegen({}, { publicPublishing: { isPublic: false, publicName: 'Raum', ...pub } })
const spaeter = () => sendeFaelligeWebsiteMeldungen(new Date(Date.now() + BUENDEL_MS + 1000))
const mails = () => h.mail.mock.calls.map(([, m]) => ({ an: m.To.map((t: { Email: string }) => t.Email), text: m.TextPart as string, html: m.HTMLPart as string }))

beforeEach(() => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.example.org')
  vi.clearAllMocks()
  h.mail.mockResolvedValue(true)
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

describe('Wer darf die Website freigeben', () => {
  it.each([OWNER, CO, BEGLEITUNG])('%s setzt Adresse, Website und Link-Sicht; gespeichert wird beim Owner', async (wer) => {
    await raum()
    const antwort = await setze(wer, { slugName: 'mein-raum', siteEnabled: true, siteLinkVisible: true })
    expect(antwort.status).toBe(200)
    expect(await antwort.json()).toMatchObject({ slugName: 'mein-raum', fuerFremdeSichtbar: true, darfAdresse: wer === OWNER })
    expect(await gespeichert()).toMatchObject({ slugName: 'mein-raum', siteEnabled: true, siteLinkVisible: true, isPublic: false })
    if (wer !== OWNER) expect(await LibraryService.getInstance().getUserLibraries(wer)).toEqual([])
  })

  it.each([[MODERATION, 403], [MITWIRKEND, 403], [LESERIN, 403], [FREMD, 404], [null, 401]])('%s bekommt %i und speichert nichts', async (wer, status) => {
    await raum()
    expect((await setze(wer, { siteEnabled: true })).status).toBe(status)
    expect((await GET(new NextRequest('http://localhost/x'), params)).status).toBe(status)
    expect((await gespeichert())?.siteEnabled).not.toBe(true)
  })

  it.each(['isPublic', 'showOnHomepage', 'requiresAuth', 'passwordProtected', 'publicName', 'siteTheme'])('das Feld %s weist der Weg ab, auch zusammen mit erlaubten', async (feld) => {
    await raum({ slugName: 'raum' })
    const antwort = await setze(CO, { siteEnabled: true, [feld]: true })
    expect(antwort.status).toBe(403)
    expect((await antwort.json()).error).toContain(feld)
    expect((await gespeichert())?.siteEnabled).not.toBe(true)
  })

  it('eine bestehende Adresse ändert oder löscht nur der Owner; dieselbe zu schicken schadet nicht', async () => {
    await raum({ slugName: 'raum' })
    expect((await setze(CO, { slugName: 'anders' })).status).toBe(403)
    expect((await setze(CO, { slugName: '' })).status).toBe(403)
    expect((await setze(CO, { slugName: 'raum', siteEnabled: true })).status).toBe(200)
    expect((await setze(OWNER, { slugName: 'anders' })).status).toBe(200)
    expect((await gespeichert())?.slugName).toBe('anders')
  })

  it('weist ungültige und vergebene Adressen ab, und eine Website ohne Adresse', async () => {
    await raum()
    vi.spyOn(LibraryService.getInstance(), 'findeAdressSlugBelegung').mockResolvedValue([{ id: 'andere', label: 'Andere' }])
    expect((await setze(CO, { slugName: 'Ab c' })).status).toBe(400)
    expect((await setze(CO, { slugName: 'belegt' })).status).toBe(409)
    expect((await setze(CO, { siteEnabled: true })).status).toBe(400)
    expect((await setze(CO, { siteEnabled: 'ja' })).status).toBe(400)
  })
})

describe('Mail an den Owner', () => {
  const seite = (offen: string, geheim: string) => ({
    detailViewType: 'website', title: 'Start', publication: { status: 'published' },
    markdown: `<!-- section layout=text-only -->\n${offen}\n<!-- /section -->\n<!-- section layout=text-only sichtbar=teilnehmende -->\n${geheim}\n<!-- /section -->`,
  })
  const offenerRaum = () => raum({ slugName: 'raum', siteEnabled: true, siteLinkVisible: true })

  it('rasche Änderungen ergeben EINE Mail mit Person, Library und Link — erst nach der Frist', async () => {
    await raum({ slugName: 'raum', publicName: 'Raum <b>' })
    await setze(CO, { siteEnabled: true })
    await setze(CO, { siteLinkVisible: true })
    const library = (await LibraryService.getInstance().getLibraryById(LIB))!
    await meldeSeitenAenderung({ library, akteur: CO, name: 'start.md', vorher: seite('a', 'x'), nachher: seite('b', 'x') })
    await meldeSeitenAenderung({ library, akteur: CO, name: 'start.md', vorher: seite('b', 'x'), nachher: seite('c', 'x') })
    expect(await sendeFaelligeWebsiteMeldungen()).toBe(0)
    expect(await spaeter()).toBe(1)
    expect(await spaeter()).toBe(0)
    const [mail, ...rest] = mails()
    expect(rest).toEqual([])
    expect(mail.an).toEqual([OWNER])
    for (const teil of [CO, 'Raum <b>', 'https://app.example.org/explore/raum', 'jetzt für Fremde sichtbar', 'Seite „Start“ geändert', `library=${LIB}`]) expect(mail.text).toContain(teil)
    expect(mail.html).toContain('Raum &lt;b&gt;')
  })

  it('meldet nichts bei geschützten Abschnitten, Entwürfen, geschlossener Website und eigener Änderung', async () => {
    const library = await offenerRaum()
    const entwurf = { ...seite('neu', 'x'), publication: { status: 'draft' } }
    await meldeSeitenAenderung({ library, akteur: CO, name: 's', vorher: seite('a', 'x'), nachher: seite('a', 'GEHEIM') })
    await meldeSeitenAenderung({ library, akteur: CO, name: 's', vorher: null, nachher: entwurf })
    await meldeSeitenAenderung({ library, akteur: OWNER, name: 's', vorher: null, nachher: seite('a', 'x') })
    await meldeSeitenAenderung({ library, akteur: CO, name: 's', vorher: null, nachher: { ...seite('a', 'x'), detailViewType: 'book' } })
    const zu = { ...library, config: { ...library.config, publicPublishing: { ...library.config!.publicPublishing!, siteLinkVisible: false } } }
    await meldeSeitenAenderung({ library: zu, akteur: CO, name: 's', vorher: null, nachher: seite('a', 'x') })
    expect(attrappe.sammlung('sammelmeldungen').docs).toEqual([])
    await meldeSeitenAenderung({ library, akteur: CO, name: 's', vorher: entwurf, nachher: seite('a', 'x') })
    expect(attrappe.sammlung('sammelmeldungen').docs).toHaveLength(1)
  })

  it('eine korrigierte Übersetzung zählt nur mit genannter Sprache', async () => {
    const library = await offenerRaum()
    const mit = (text: string) => ({ ...seite('a', 'x'), translations: { detail: { en: { title: 'Home', markdown: seite(text, 'x').markdown } } } })
    await meldeSeitenAenderung({ library, akteur: CO, name: 's', vorher: mit('one'), nachher: mit('two') })
    expect(attrappe.sammlung('sammelmeldungen').docs).toEqual([])
    await meldeSeitenAenderung({ library, akteur: CO, name: 's', vorher: mit('one'), nachher: mit('two'), sprache: 'en' })
    expect(attrappe.sammlung('sammelmeldungen').docs).toHaveLength(1)
  })

  it('übernimmt offene Einträge der alten Sammlung genau einmal, auch bei zwei Prozessen', async () => {
    await offenerRaum()
    vi.spyOn(console, 'info').mockImplementation(() => {})
    const alt = attrappe.sammlung('website_meldungen')
    const am = new Date().toISOString()
    await alt.insertOne({ _id: `${LIB}|${CO}`, libraryId: LIB, akteur: CO, faelligAb: am, versuche: 2, eintraege: [{ was: 'Seite „Alt“ geändert', am }] })
    await Promise.all([spaeter(), spaeter()])
    await spaeter()
    expect(mails()).toHaveLength(1)
    expect(mails()[0]).toMatchObject({ an: [OWNER], text: expect.stringContaining('Seite „Alt“ geändert') })
    expect(mails()[0].text).toContain(CO)
    expect([alt.docs, attrappe.sammlung('sammelmeldungen').docs]).toEqual([[], []])
  })

  it('wiederholt einen gescheiterten Versand mit wachsendem Abstand und hebt Aufgegebenes auf', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const library = await offenerRaum()
    h.mail.mockResolvedValue(false)
    await meldeSeitenAenderung({ library, akteur: CO, name: 's', vorher: null, nachher: seite('a', 'x') })
    const nach = (minuten: number) => sendeFaelligeWebsiteMeldungen(new Date(Date.now() + minuten * 60_000))
    await nach(11)
    await nach(12)
    expect(h.mail).toHaveBeenCalledTimes(1)
    for (let tag = 1; tag <= 12; tag += 1) await nach(tag * 24 * 60)
    expect(h.mail).toHaveBeenCalledTimes(MAX_VERSUCHE)
    expect(attrappe.sammlung('sammelmeldungen').docs).toEqual([expect.objectContaining({ versuche: MAX_VERSUCHE, aufgegebenAm: expect.any(String) })])
  })
})
