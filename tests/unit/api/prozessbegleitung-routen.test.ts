/**
 * Vorhaben 5, Welle BR6: Prozessbegleitung in den App-Routen. Rechte echt
 * gegen die Mongo-Attrappe (`rollen-routen.fixtures.ts`); nur der Schreibweg
 * der Library-Datei ist gemockt.
 *
 * Testdrehbuch: Owner setzt den Zusatz → Begleitung aendert Facetten (einrichten)
 * → Begleitung aendert den Slug (owner) = 403 mit Feldnamen, nichts gespeichert.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())

const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/library/library-datei-nachziehen', () => ({
  libraryDateiNachSpeichern: vi.fn(async () => ({ geschrieben: true, aktion: 'unveraendert' })),
}))

import { PATCH as zusatzSetzen } from '@/app/api/libraries/[id]/members/prozessbegleitung/route'
import { PATCH as einstellungen } from '@/app/api/libraries/[id]/route'
import { POST as libraryAnlegen } from '@/app/api/libraries/route'
import { LibraryService } from '@/lib/services/library-service'
import { getMember, listMembers } from '@/lib/repositories/library-members-repo'
import { BEGLEITUNG, CO, LIB, MODERATION, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

function anmelden(email: string): void {
  h.auth.mockResolvedValue({ userId: 'user-1' })
  h.currentUser.mockResolvedValue({ emailAddresses: [{ emailAddress: email }], primaryEmailAddress: { emailAddress: email } })
}
function json(methode: string, url: string, body: unknown): NextRequest {
  return new NextRequest(url, { method: methode, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
}
const params = { params: Promise.resolve({ id: LIB }) }
const patchConfig = (config: Record<string, unknown>) => einstellungen(json('PATCH', `http://localhost/api/libraries/${LIB}`, { config }), params)
const ownerLibrary = async () => (await LibraryService.getInstance().getUserLibraries(OWNER)).find((l) => l.id === LIB)

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.clearAllMocks()
  await rollenAnlegen({}, { publicPublishing: { slugName: 'lib-a', publicName: 'Lib A', isPublic: false } })
})

describe('Zusatz setzen: Owner und Prozessbegleitung, nur an aktiven Co-Creators (Owner-Entscheid 21.12.)', () => {
  const setzen = (email: string, wert: unknown) =>
    zusatzSetzen(json('PATCH', `http://localhost/api/libraries/${LIB}/members/prozessbegleitung`, { email, prozessbegleitung: wert }), params)

  it('Owner setzt den Zusatz bei einem Co-Creator', async () => {
    anmelden(OWNER)
    const antwort = await setzen(CO, true)
    expect(antwort.status).toBe(200)
    expect((await antwort.json()).member).toMatchObject({ userEmail: CO, prozessbegleitung: true })
  })

  it('Moderation bekommt den Zusatz nicht — 400 mit Klartext', async () => {
    anmelden(OWNER)
    const antwort = await setzen(MODERATION, true)
    expect(antwort.status).toBe(400)
    expect((await antwort.json()).error).toMatch(/nur an einer aktiven Co-Creator-Mitgliedschaft/)
  })

  // Die Begleitung kennt keine Adressen: Kennung aus der Datenbank (wie GET …/members sie liefert).
  const kennung = async (email: string) => String(((await listMembers(LIB)).find((m) => m.userEmail === email) as { _id?: unknown })._id)
  const perKennung = (k: string, wert: unknown) =>
    zusatzSetzen(json('PATCH', `http://localhost/api/libraries/${LIB}/members/prozessbegleitung`, { kennung: k, prozessbegleitung: wert }), params)

  it('Prozessbegleitung setzt und entfernt den Zusatz per Kennung — Antwort ohne E-Mail', async () => {
    anmelden(BEGLEITUNG)
    const k = await kennung(CO)
    const gesetzt = await perKennung(k, true)
    expect(gesetzt.status).toBe(200)
    const text = await gesetzt.text()
    expect(JSON.parse(text)).toEqual({ kennung: k, prozessbegleitung: true })
    expect(text).not.toContain('@')
    expect((await perKennung(k, false)).status).toBe(200)
    expect((await getMember(LIB, CO))?.prozessbegleitung).toBeUndefined()
  })

  it('Prozessbegleitung darf kein Mitglied per E-Mail ansprechen — 400', async () => {
    anmelden(BEGLEITUNG)
    expect((await setzen(CO, true)).status).toBe(400)
    expect((await getMember(LIB, CO))?.prozessbegleitung).toBeUndefined()
  })

  it('Prozessbegleitung macht die Moderation nicht zur Begleitung — 400 ohne Adresse im Text', async () => {
    anmelden(BEGLEITUNG)
    const antwort = await perKennung(await kennung(MODERATION), true)
    expect(antwort.status).toBe(400)
    expect(await antwort.text()).not.toContain('@')
  })

  it('unbekannte Kennung → 404', async () => {
    anmelden(BEGLEITUNG)
    expect((await perKennung('gibt-es-nicht', true)).status).toBe(404)
  })

  it.each([CO, MODERATION])('%s (ohne Zusatz) darf den Zusatz nicht vergeben (403)', async (email) => {
    anmelden(email)
    const antwort = await setzen(BEGLEITUNG, false)
    expect(antwort.status).toBe(403)
    expect((await antwort.json()).code).toBe('stufe_einrichten')
  })

  it('kein Wahrheitswert → 400', async () => {
    anmelden(OWNER)
    expect((await setzen(CO, 'ja')).status).toBe(400)
  })
})

describe('PATCH /api/libraries/[id] als Prozessbegleitung', () => {
  it('aendert Facetten und speichert im Dokument des Owners, nicht im eigenen', async () => {
    anmelden(BEGLEITUNG)
    const facets = [{ metaKey: 'region', label: 'Region', type: 'string' }]
    const antwort = await patchConfig({ chat: { gallery: { facets } } })
    expect(antwort.status).toBe(200)
    expect((await ownerLibrary())?.config?.chat?.gallery?.facets).toEqual(facets)
    expect(await LibraryService.getInstance().getUserLibraries(BEGLEITUNG)).toEqual([])
  })

  it('aendert den Slug nicht — 403 mit Feldnamen, nichts gespeichert', async () => {
    anmelden(BEGLEITUNG)
    const antwort = await patchConfig({ publicPublishing: { slugName: 'neu', publicName: 'Lib A', isPublic: false } })
    expect(antwort.status).toBe(403)
    const body = await antwort.json()
    expect(body).toMatchObject({ code: 'stufe_owner', felder: ['config.publicPublishing.slugName'] })
    expect(body.error).toMatch(/Das macht die Gastgeberin \(Owner\)/)
    expect((await ownerLibrary())?.config?.publicPublishing?.slugName).toBe('lib-a')
  })

  it('unveraenderte Owner-Felder im Aufruf sind kein Verstoss (Galerie-Texte aendern)', async () => {
    anmelden(BEGLEITUNG)
    const antwort = await patchConfig({ publicPublishing: { slugName: 'lib-a', publicName: 'Neuer Name', isPublic: false } })
    expect(antwort.status).toBe(200)
    expect((await ownerLibrary())?.config?.publicPublishing?.publicName).toBe('Neuer Name')
  })

  it.each([['mindestFreigabe', { mindestFreigabe: 'oeffentlich' }], ['ingestionStorage', { ingestionStorage: { containerName: 'x' } }]])(
    '%s bleibt beim Owner', async (_name, config) => {
      anmelden(BEGLEITUNG)
      expect((await patchConfig(config)).status).toBe(403)
    },
  )

  it('Co-Creator ohne Zusatz: 403 stufe_einrichten', async () => {
    anmelden(CO)
    const antwort = await patchConfig({ chat: { gallery: { facets: [] } } })
    expect(antwort.status).toBe(403)
    expect(await antwort.json()).toMatchObject({ code: 'stufe_einrichten' })
  })

  it('Owner aendert weiter alles, auch den Slug', async () => {
    anmelden(OWNER)
    expect((await patchConfig({ publicPublishing: { slugName: 'neu', publicName: 'Lib A', isPublic: false } })).status).toBe(200)
  })
})

describe('POST /api/libraries: keine Kopie einer fremden Library ins eigene Konto', () => {
  it.each([BEGLEITUNG, CO, 'fremd@example.org'])('%s → 403, die Person wird nicht Owner', async (email) => {
    anmelden(email)
    const lib = await ownerLibrary()
    const antwort = await libraryAnlegen(json('POST', 'http://localhost/api/libraries', { ...lib, label: 'Kapern' }))
    expect(antwort.status).toBe(403)
    expect(await LibraryService.getInstance().isOwner(email, LIB)).toBe(false)
  })
})

describe('POST /api/libraries: Speichern im Formular (Befund 26.12.2026)', () => {
  it('behaelt die Transkript-Ablage, wenn das Formular sie nicht mitschickt', async () => {
    anmelden(OWNER)
    const vorher = await ownerLibrary()
    await LibraryService.getInstance().updateLibrary(OWNER, { ...vorher!, transcription: 'db' })
    const ohne: Record<string, unknown> = { ...vorher!, label: 'Neuer Name' }
    delete ohne.transcription
    const antwort = await libraryAnlegen(json('POST', 'http://localhost/api/libraries', ohne))
    expect(antwort.status).toBe(200)
    expect(await ownerLibrary()).toMatchObject({ label: 'Neuer Name', transcription: 'db' })
  })
})
