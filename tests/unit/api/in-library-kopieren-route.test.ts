/**
 * @fileoverview BR7: Route der Aktion „In eine andere Library kopieren …“.
 * Dieselbe Rechtepruefung wie die Bruecke (gemockt, eigener Test), fest
 * `herkunft: behalten`, Kanal app, "" = oberste Ebene.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({
  auth: vi.fn(), currentUser: vi.fn(), stufe: vi.fn(), rechte: vi.fn(), ziele: vi.fn(), uebergib: vi.fn(),
}))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/mcp/werkzeug-rechte-pruefen', () => ({ libraryMitStufe: h.stufe }))
vi.mock('@/lib/uebergabe/uebergabe-rechte', () => ({ pruefeUebergabeRechte: h.rechte }))
vi.mock('@/lib/uebergabe/uebergabe-ziele', () => ({ zieleFuerKopie: h.ziele }))
vi.mock('@/lib/uebergabe/familie-uebergeben-service', () => ({ uebergibFamilieAlsPerson: h.uebergib }))

import { GET, POST } from '@/app/api/library/[libraryId]/in-library-kopieren/route'

const URL = 'http://localhost/api/library/ich/in-library-kopieren'
const params = { params: Promise.resolve({ libraryId: 'ich' }) }
const post = (body: unknown) => POST(new NextRequest(URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), params)

beforeEach(() => {
  vi.clearAllMocks()
  h.auth.mockResolvedValue({ userId: 'u1' })
  h.currentUser.mockResolvedValue({ emailAddresses: [{ emailAddress: 'tn@example.org' }], primaryEmailAddress: { emailAddress: 'tn@example.org' } })
  h.stufe.mockResolvedValue({ id: 'ich' })
  h.rechte.mockResolvedValue({})
  h.ziele.mockResolvedValue([{ id: 'wir', name: 'Wir-Raum', rolle: 'co-creator' }])
  h.uebergib.mockResolvedValue({ vorschau: true, plan: {}, schritte: [], neueSourceId: null, offen: [], hinweis: '' })
})

describe('GET: Ziele', () => {
  it('liefert die Ziele, wenn die Person hier mitgestalten darf', async () => {
    const antwort = await GET(new NextRequest(URL), params)
    expect(antwort.status).toBe(200)
    expect((await antwort.json()).ziele).toEqual([{ id: 'wir', name: 'Wir-Raum', rolle: 'co-creator' }])
    expect(h.stufe).toHaveBeenCalledWith('mitgestalten', 'tn@example.org', 'ich', expect.any(String))
  })

  it('Leserin hier: 403 mit Klartext', async () => {
    h.stufe.mockRejectedValue(new Error('braucht in der Library ich die Stufe „mitgestalten“'))
    const antwort = await GET(new NextRequest(URL), params)
    expect(antwort.status).toBe(403)
    expect(h.ziele).not.toHaveBeenCalled()
  })

  it('ohne Anmeldung: 401', async () => {
    h.auth.mockResolvedValue({ userId: null })
    expect((await GET(new NextRequest(URL), params)).status).toBe(401)
  })
})

describe('POST: kopieren', () => {
  it('Vorschau: fest herkunft behalten, Kanal app, "" = oberste Ebene', async () => {
    const antwort = await post({ sourceId: 'q1', nachLibraryId: 'wir', nachOrdnerPfad: '', vorschau: true, aufnehmen: false })
    expect(antwort.status).toBe(200)
    expect(h.rechte).toHaveBeenCalledWith({ userEmail: 'tn@example.org', vonLibraryId: 'ich', nachLibraryId: 'wir', herkunft: 'behalten' })
    expect(h.uebergib).toHaveBeenCalledWith(expect.objectContaining({ herkunft: 'behalten', kanal: 'app', nachOrdnerId: 'root', vorschau: true, sourceId: 'q1' }))
  })

  it('Ordnerpfad wird durchgereicht', async () => {
    await post({ sourceId: 'q1', nachLibraryId: 'wir', nachOrdnerPfad: ' Interviews/2026 ', vorschau: false, aufnehmen: false })
    expect(h.uebergib).toHaveBeenCalledWith(expect.objectContaining({ nachOrdnerPfad: 'Interviews/2026', vorschau: false }))
  })

  it('Leserin im Ziel: 403, nichts kopiert', async () => {
    h.rechte.mockRejectedValue(new Error('Übergeben in eine andere Library (Ziel-Library) braucht in der Library wir die Stufe „mitgestalten“'))
    const antwort = await post({ sourceId: 'q1', nachLibraryId: 'wir', nachOrdnerPfad: '', vorschau: false, aufnehmen: false })
    expect(antwort.status).toBe(403)
    expect((await antwort.json()).error).toMatch(/Ziel-Library.*mitgestalten/)
    expect(h.uebergib).not.toHaveBeenCalled()
  })

  it('P3: aufnehmen mit Sprache wird durchgereicht; aufnehmen ohne Sprache ist 400', async () => {
    await post({ sourceId: 'q1', nachLibraryId: 'wir', nachOrdnerPfad: '', vorschau: false, aufnehmen: true, sprache: 'de' })
    expect(h.uebergib).toHaveBeenCalledWith(expect.objectContaining({ aufnehmen: true, sprache: 'de' }))
    const ohne = await post({ sourceId: 'q1', nachLibraryId: 'wir', nachOrdnerPfad: '', vorschau: false, aufnehmen: true })
    expect(ohne.status).toBe(400)
    expect((await ohne.json()).error).toMatch(/aufnehmen braucht sprache/)
  })

  it('fehlende Felder: 400 mit Feldnamen, kein stilles Ergaenzen', async () => {
    expect((await post({ sourceId: 'q1', nachLibraryId: 'wir', vorschau: true })).status).toBe(400)
    const ohneVorschau = await post({ sourceId: 'q1', nachLibraryId: 'wir', nachOrdnerPfad: '' })
    expect((await ohneVorschau.json()).error).toMatch(/vorschau/)
  })

  it('Vorbedingung im Ablauf (Name am Ziel belegt): 422 mit Klartext', async () => {
    h.uebergib.mockRejectedValue(new Error('Am Ziel liegt bereits "Interview.m4a" — nichts uebergeben'))
    const antwort = await post({ sourceId: 'q1', nachLibraryId: 'wir', nachOrdnerPfad: '', vorschau: false, aufnehmen: false })
    expect(antwort.status).toBe(422)
    expect((await antwort.json()).error).toMatch(/Am Ziel liegt bereits/)
  })
})
