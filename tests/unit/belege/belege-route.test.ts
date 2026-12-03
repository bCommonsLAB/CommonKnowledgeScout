/**
 * Welle K6: Admin-Routen `/api/admin/belege` — Gate (401/403, ohne etwas zu
 * lesen oder zu schreiben), Pruefung der Eingabe (400), 404, und die Summen
 * des Monats. Clerk und das Repository sind gemockt; Schema und Summen laufen echt.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  auth: vi.fn(), currentUser: vi.fn(), getPreferredUserEmail: vi.fn(),
  erstelleBeleg: vi.fn(), aendereBeleg: vi.fn(), loescheBeleg: vi.fn(), listeBelege: vi.fn(),
}))

vi.mock('@clerk/nextjs/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/auth/user-email', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/auth/user-email')>()),
  getPreferredUserEmail: h.getPreferredUserEmail,
}))
vi.mock('@/lib/debug/logger', () => ({ FileLogger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } }))
vi.mock('@/lib/repositories/kostenbelege-repo', () => ({ erstelleBeleg: h.erstelleBeleg, aendereBeleg: h.aendereBeleg, loescheBeleg: h.loescheBeleg, listeBelege: h.listeBelege }))

import { DELETE, PATCH } from '@/app/api/admin/belege/[belegId]/route'
import { GET, POST } from '@/app/api/admin/belege/route'

const ADMIN = 'admin@example.org'
const EINGABE = { bezeichnung: 'Datenbank-Anbieter', art: 'datenbank', von: '2026-11-01', bis: '2026-11-30', waehrung: 'EUR', verteilung: 'nach_platz', betragEur: 120, stunden: null, stundensatzEur: null }
const BELEG = { id: 'b1', ...EINGABE, createdAt: '2026-11-02T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z' }

function login(email: string): void {
  h.auth.mockResolvedValue({ userId: 'user-1' })
  h.currentUser.mockResolvedValue({})
  h.getPreferredUserEmail.mockReturnValue(email)
}
const mitBody = (methode: string, body: unknown, pfad = '') =>
  new Request(`http://localhost/api/admin/belege${pfad}`, { method: methode, headers: { 'Content-Type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) })
const kontext = (belegId: string) => ({ params: Promise.resolve({ belegId }) })
const liste = (query = '') => GET(new Request(`http://localhost/api/admin/belege${query}`))

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('KS_ADMIN_EMAIL', ADMIN)
  h.listeBelege.mockResolvedValue({ belege: [], abgeschnitten: false })
})
afterEach(() => vi.unstubAllEnvs())

describe('Gate', () => {
  const alle = () => [
    liste(),
    POST(mitBody('POST', EINGABE)),
    PATCH(mitBody('PATCH', EINGABE, '/b1'), kontext('b1')),
    DELETE(new Request('http://localhost/api/admin/belege/b1', { method: 'DELETE' }), kontext('b1')),
  ]
  it('antwortet 401 ohne Anmeldung', async () => {
    h.auth.mockResolvedValue({ userId: null })
    for (const antwort of await Promise.all(alle())) expect(antwort.status).toBe(401)
  })
  it('antwortet 403 für Nicht-Admins und ohne KS_ADMIN_EMAIL — nichts wird gelesen oder geschrieben', async () => {
    login('jemand@example.org')
    for (const antwort of await Promise.all(alle())) expect(antwort.status).toBe(403)
    vi.stubEnv('KS_ADMIN_EMAIL', '')
    login(ADMIN)
    for (const antwort of await Promise.all(alle())) expect(antwort.status).toBe(403)
    for (const repo of [h.listeBelege, h.erstelleBeleg, h.aendereBeleg, h.loescheBeleg]) expect(repo).not.toHaveBeenCalled()
  })
})

describe('GET /api/admin/belege', () => {
  beforeEach(() => login(ADMIN))

  it('liefert Belege mit Aufteilung und die Summen des Monats; ohne Beleg „null", nicht 0', async () => {
    h.listeBelege.mockResolvedValue({
      belege: [
        { ...BELEG, id: 'jahr', von: '2026-01-01', bis: '2026-12-31', betragEur: 1200 },
        { ...BELEG, id: 'llm', bezeichnung: 'Anbieter Sprachmodelle', art: 'sprachmodelle', verteilung: 'nur_abgleich', betragEur: 9 },
      ],
      abgeschnitten: false,
    })
    const body = await (await liste('?month=2026-11')).json()
    expect(Object.keys(body).sort()).toEqual(['belege', 'monat', 'summen'])
    expect(body.belege[0]).toMatchObject({ id: 'jahr', monate: 12, jeMonatEur: 100, imMonatEur: 100 })
    expect(body.summen).toMatchObject({ monat: '2026-11', verteiltEur: 100, verteiltBelege: 1, sprachmodelleEur: 9, internEur: null, arbeitEur: null })
    const leer = await (await liste('?month=2027-03')).json()
    expect(leer.summen).toMatchObject({ verteiltEur: null, sprachmodelleEur: null })
    expect(leer.belege[0].imMonatEur).toBeNull()
  })

  it('lehnt einen Monat in falscher Form mit 400 ab', async () => {
    expect((await liste('?month=2026-13')).status).toBe(400)
    expect(h.listeBelege).not.toHaveBeenCalled()
  })

  it('rechnet nicht mit einer abgeschnittenen Liste', async () => {
    h.listeBelege.mockResolvedValue({ belege: [BELEG], abgeschnitten: true })
    const antwort = await liste()
    expect(antwort.status).toBe(500)
    expect((await antwort.json()).error).toMatch(/unvollständig/)
  })
})

describe('POST, PATCH, DELETE', () => {
  beforeEach(() => login(ADMIN))

  it('legt an (201) und gibt geprüfte Daten ans Repository', async () => {
    h.erstelleBeleg.mockResolvedValue(BELEG)
    const antwort = await POST(mitBody('POST', { ...EINGABE, bezeichnung: '  Datenbank-Anbieter ' }))
    expect(antwort.status).toBe(201)
    expect(await antwort.json()).toEqual({ beleg: BELEG })
    expect(h.erstelleBeleg).toHaveBeenCalledWith(EINGABE)
  })

  it('rechnet bei Arbeit den Betrag aus Stunden mal Satz', async () => {
    h.erstelleBeleg.mockResolvedValue(BELEG)
    await POST(mitBody('POST', { ...EINGABE, art: 'arbeit', verteilung: 'nur_intern', betragEur: null, stunden: 10, stundensatzEur: 60 }))
    expect(h.erstelleBeleg).toHaveBeenCalledWith(expect.objectContaining({ betragEur: 600, stunden: 10, stundensatzEur: 60 }))
  })

  it('antwortet 400 bei ungültiger Eingabe, fremder Währung und kaputtem JSON — ohne zu schreiben', async () => {
    for (const body of [{ ...EINGABE, waehrung: 'USD' }, { ...EINGABE, art: 'sprachmodelle' }, { ...EINGABE, betragEur: null }, '{kein json']) {
      const antwort = await POST(mitBody('POST', body))
      expect(antwort.status).toBe(400)
      expect(typeof (await antwort.json()).error).toBe('string')
    }
    expect((await PATCH(mitBody('PATCH', { ...EINGABE, bis: '2026-10-01' }, '/b1'), kontext('b1'))).status).toBe(400)
    expect(h.erstelleBeleg).not.toHaveBeenCalled()
    expect(h.aendereBeleg).not.toHaveBeenCalled()
  })

  it('ändert und löscht; unbekannte Kennung ist 404', async () => {
    h.aendereBeleg.mockResolvedValueOnce({ ...BELEG, betragEur: 150 }).mockResolvedValueOnce(null)
    const geaendert = await PATCH(mitBody('PATCH', { ...EINGABE, betragEur: 150 }, '/b1'), kontext('b1'))
    expect(await geaendert.json()).toEqual({ beleg: { ...BELEG, betragEur: 150 } })
    expect(h.aendereBeleg).toHaveBeenCalledWith('b1', { ...EINGABE, betragEur: 150 })
    expect((await PATCH(mitBody('PATCH', EINGABE, '/x'), kontext('x'))).status).toBe(404)
    h.loescheBeleg.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    const loeschen = (id: string) => DELETE(new Request(`http://localhost/api/admin/belege/${id}`, { method: 'DELETE' }), kontext(id))
    expect(await (await loeschen('b1')).json()).toEqual({ geloescht: true })
    expect((await loeschen('x')).status).toBe(404)
  })
})
