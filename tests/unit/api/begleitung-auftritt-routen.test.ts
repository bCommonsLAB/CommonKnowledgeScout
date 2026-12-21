/**
 * Vorhaben 5, BR6 — Owner-Entscheide 21.12.2026: Logo hochladen und die
 * Besucher-Texte in „Öffentlicher Auftritt“ gehoeren zum Begleiten; Owner-Felder
 * dort (oeffentlich, Adresse, Website …) bleiben beim Owner, 403 statt still
 * verworfen. Die Prozessbegleitung liest die Personenliste nur fuer ihren
 * Schalter. Rechte echt gegen die Mongo-Attrappe; Bild-Ablage gemockt.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())

const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn(), upload: vi.fn(), nutzerListe: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({
  auth: h.auth,
  currentUser: h.currentUser,
  clerkClient: async () => ({ users: { getUserList: h.nutzerListe } }),
}))
vi.mock('@/lib/library/library-datei-nachziehen', () => ({
  libraryDateiNachSpeichern: vi.fn(async () => ({ geschrieben: true, aktion: 'unveraendert' })),
}))
vi.mock('@/lib/media/create-media-store', () => ({
  createWebsiteMediaStore: () => ({ uploadBuffer: h.upload, getBlobUrl: (p: string) => `https://blob.example/${p}` }),
}))
vi.mock('@/lib/library/medien-nachziehen', () => ({ websiteBildKopieAblegen: vi.fn(async () => ({ geschrieben: true })) }))

import { PUT as auftritt } from '@/app/api/libraries/[id]/public/route'
import { POST as bildHochladen } from '@/app/api/libraries/[id]/website-image/route'
import { GET as mitglieder } from '@/app/api/libraries/[id]/members/route'
import { LibraryService } from '@/lib/services/library-service'
import { BEGLEITUNG, CO, LIB, MODERATION, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

function anmelden(email: string): void {
  h.auth.mockResolvedValue({ userId: 'user-1' })
  h.currentUser.mockResolvedValue({ emailAddresses: [{ emailAddress: email }], primaryEmailAddress: { emailAddress: email } })
}
const params = { params: Promise.resolve({ id: LIB }) }
const putAuftritt = (body: Record<string, unknown>) =>
  auftritt(new NextRequest(`http://localhost/api/libraries/${LIB}/public`, {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }), params)
const pub = async () => (await LibraryService.getInstance().getUserLibraries(OWNER)).find((l) => l.id === LIB)?.config?.publicPublishing

function bildAnfrage(): NextRequest {
  const form = new FormData()
  form.append('file', new File([new Uint8Array([1, 2, 3])], 'logo.png', { type: 'image/png' }))
  return new NextRequest(`http://localhost/api/libraries/${LIB}/website-image`, { method: 'POST', body: form })
}

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.clearAllMocks()
  await rollenAnlegen({}, {
    publicPublishing: { slugName: 'lib-a', publicName: 'Lib A', isPublic: true, siteEnabled: true, requiresAuth: false },
  })
})

describe('PUT …/public als Prozessbegleitung', () => {
  it('aendert Besucher-Texte und Logo; nicht gesendete Owner-Schalter bleiben', async () => {
    anmelden(BEGLEITUNG)
    const antwort = await putAuftritt({ publicName: 'Neuer Name', logoUrl: 'https://blob.example/logo.png' })
    expect(antwort.status).toBe(200)
    expect(await pub()).toMatchObject({
      publicName: 'Neuer Name', logoUrl: 'https://blob.example/logo.png', isPublic: true, siteEnabled: true, slugName: 'lib-a',
    })
  })

  it('Owner-Feld geaendert → 403 mit Feldnamen, nichts gespeichert', async () => {
    anmelden(BEGLEITUNG)
    const antwort = await putAuftritt({ publicName: 'Neuer Name', isPublic: false })
    expect(antwort.status).toBe(403)
    const daten = await antwort.json()
    expect(daten.code).toBe('stufe_owner')
    expect(daten.felder).toContain('config.publicPublishing.isPublic')
    expect(await pub()).toMatchObject({ publicName: 'Lib A', isPublic: true })
  })

  it.each([CO, MODERATION])('%s ohne Zusatz: 403', async (email) => {
    anmelden(email)
    expect((await putAuftritt({ publicName: 'X' })).status).toBe(403)
  })

  it('Owner: fehlende Schalter weiter = false (Formular-Semantik)', async () => {
    anmelden(OWNER)
    expect((await putAuftritt({ publicName: 'Lib A' })).status).toBe(200)
    expect(await pub()).toMatchObject({ isPublic: false, siteEnabled: false })
  })
})

describe('POST …/website-image', () => {
  it('Prozessbegleitung laedt das Logo hoch', async () => {
    anmelden(BEGLEITUNG)
    const antwort = await bildHochladen(bildAnfrage(), params)
    expect(antwort.status).toBe(200)
    expect((await antwort.json()).url).toBe(`https://blob.example/${LIB}/website/images/logo.png`)
  })

  it('Co-Creator ohne Zusatz: 403 stufe_einrichten, nichts hochgeladen', async () => {
    anmelden(CO)
    const antwort = await bildHochladen(bildAnfrage(), params)
    expect(antwort.status).toBe(403)
    expect((await antwort.json()).code).toBe('stufe_einrichten')
    expect(h.upload).not.toHaveBeenCalled()
  })
})

describe('GET …/members: Umfang kommt vom Server', () => {
  const lesen = () => mitglieder(new NextRequest(`http://localhost/api/libraries/${LIB}/members`), params)

  it('Owner: verwaltung voll', async () => {
    anmelden(OWNER)
    expect((await (await lesen()).json()).verwaltung).toBe('voll')
  })

  it('Prozessbegleitung: nur-prozessbegleitung, Namen statt E-Mail-Adressen', async () => {
    anmelden(BEGLEITUNG)
    // Clerk kennt nur fuer CO einen Namen; die anderen heissen neutral „Mitglied <n>“.
    h.nutzerListe.mockResolvedValue({ data: [{ firstName: 'Kim', lastName: 'Beispiel', emailAddresses: [{ emailAddress: CO }] }] })
    const antwort = await lesen()
    expect(antwort.status).toBe(200)
    const text = await antwort.text()
    expect(text).not.toContain('@')
    expect(text).not.toMatch(/userEmail|addedBy|inviteToken/)
    const daten = JSON.parse(text) as { verwaltung: string; members: Array<{ kennung: string; name: string }> }
    expect(daten.verwaltung).toBe('nur-prozessbegleitung')
    expect(daten.members.map((m) => m.name)).toContain('Kim Beispiel')
    expect(daten.members.filter((m) => m.name.startsWith('Mitglied ')).length).toBe(daten.members.length - 1)
    expect(daten.members.every((m) => m.kennung.length > 0)).toBe(true)
  })

  it('Clerk nicht erreichbar: neutrale Bezeichnungen, nie die Adresse', async () => {
    anmelden(BEGLEITUNG)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    h.nutzerListe.mockRejectedValue(new Error('Clerk weg'))
    const text = await (await lesen()).text()
    expect(text).not.toContain('@')
    expect(text).toContain('Mitglied 1')
  })

  it('Owner sieht weiter die E-Mail-Adressen', async () => {
    anmelden(OWNER)
    expect(await (await lesen()).text()).toContain(CO)
  })

  it.each([CO, MODERATION])('%s: 403', async (email) => {
    anmelden(email)
    expect((await lesen()).status).toBe(403)
  })
})
