/**
 * Welle H6, B2 (E22): Abholen und Antworten nur mit Geraete-Schluessel und
 * nur fuer Auftraege an genau dieses Geraet. Warteschlange im Speicher,
 * Schluessel-Pruefung gestummelt.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrueckenSpeicher } from './bruecken-speicher-fake'

const speicher = vi.hoisted(() => ({ aktuell: null as unknown }))
vi.mock('@/lib/repositories/bruecken-auftraege-repo', () => ({ brueckenAuftraege: async () => speicher.aktuell }))

const SCHLUESSEL_A = `ksg_${'a'.repeat(64)}`
const SCHLUESSEL_B = `ksg_${'b'.repeat(64)}`
vi.mock('@/lib/geraete/geraete-schluessel-service', () => ({
  schluesselAufloesen: async (token: string | null) => {
    if (token === `ksg_${'a'.repeat(64)}`) return { kennung: 'geraet-a', userEmail: 'person@example.org' }
    if (token === `ksg_${'b'.repeat(64)}`) return { kennung: 'geraet-b', userEmail: 'person@example.org' }
    return null
  },
}))

import { auftragAbholen, auftragEinstellen, aufAntwortWarten, MAX_ERGEBNIS_BYTES } from '@/lib/geraete/bruecke-auftrag'
import { beantworteAbholen, beantworteAntwort } from '@/lib/geraete/bruecke-routen'

let fake: ReturnType<typeof fakeBrueckenSpeicher>

function anfrage(pfad: string, schluessel: string | null, inhalt: unknown): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (schluessel) headers.Authorization = `Bearer ${schluessel}`
  return new Request(`https://web.example.org/api/geraete/bruecke/${pfad}`, { method: 'POST', headers, body: JSON.stringify(inhalt) })
}

const ERGEBNIS = { content: [{ type: 'text', text: '{"ok":true}' }] }

async function einstellen(geraetKennung = 'geraet-a'): Promise<string> {
  return auftragEinstellen({ geraetKennung, userEmail: 'person@example.org', libraryId: 'buero', werkzeug: 'ordner_listen', argumente: { libraryId: 'buero', limit: 5 } })
}

beforeEach(() => {
  fake = fakeBrueckenSpeicher()
  speicher.aktuell = fake
})

describe('nur Geraete-Schluessel', () => {
  it('ohne Schluessel, mit MCP-Kontoschluessel oder Clerk-Token: 401', async () => {
    for (const s of [null, 'ks_mcp.signatur.x', 'eyJhbGciOi.clerk.jwt']) {
      expect((await beantworteAbholen(anfrage('abholen', s, { libraries: [] }))).status).toBe(401)
      expect((await beantworteAntwort(anfrage('antwort', s, { auftragId: 'x', ergebnis: ERGEBNIS }))).status).toBe(401)
    }
    expect(fake.schlaege.size).toBe(0)
  })

  it('falsche Form der gemeldeten Libraries: 400', async () => {
    const r = await beantworteAbholen(anfrage('abholen', SCHLUESSEL_A, { libraries: 'buero' }))
    expect(r.status).toBe(400)
  })
})

describe('Abholen', () => {
  it('meldet den Herzschlag und liefert nur Auftraege dieses Geraets', async () => {
    const id = await einstellen('geraet-a')
    const fremd = await auftragAbholen('geraet-b', { wartenMs: 0 })
    expect(fremd).toBeNull()
    const r = await beantworteAbholen(anfrage('abholen', SCHLUESSEL_A, { libraries: ['buero', 'buero'] }))
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ auftrag: { auftragId: id, libraryId: 'buero', werkzeug: 'ordner_listen', argumente: { libraryId: 'buero', limit: 5 } } })
    expect(fake.schlaege.get('geraet-a')).toMatchObject({ userEmail: 'person@example.org', libraries: ['buero'] })
  })

  it('doppeltes Abholen ist unmoeglich', async () => {
    await einstellen()
    const [x, y] = await Promise.all([auftragAbholen('geraet-a', { wartenMs: 0 }), auftragAbholen('geraet-a', { wartenMs: 0 })])
    expect([x, y].filter(Boolean)).toHaveLength(1)
  })

  it('Long-Poll: wartet, bis ein Auftrag kommt', async () => {
    const laufend = auftragAbholen('geraet-a', { wartenMs: 2_000, taktMs: 20 })
    setTimeout(() => { void einstellen() }, 60)
    expect(await laufend).toMatchObject({ werkzeug: 'ordner_listen' })
  })

  it('abgelaufener Auftrag wird nicht mehr abgeholt', async () => {
    await einstellen()
    fake.auftraege[0].ablaufAm = new Date(Date.now() - 1)
    expect(await auftragAbholen('geraet-a', { wartenMs: 0 })).toBeNull()
  })
})

describe('Antworten', () => {
  it('Antwort des richtigen Geraets wird angenommen; die Weiche bekommt sie', async () => {
    const id = await einstellen()
    await auftragAbholen('geraet-a', { wartenMs: 0 })
    const r = await beantworteAntwort(anfrage('antwort', SCHLUESSEL_A, { auftragId: id, ergebnis: ERGEBNIS }))
    expect(r.status).toBe(200)
    expect(JSON.parse(await aufAntwortWarten(id, 1_000, 10))).toEqual(ERGEBNIS)
  })

  it('fremder Auftrag: 403, nichts eingetragen', async () => {
    const id = await einstellen('geraet-a')
    await auftragAbholen('geraet-a', { wartenMs: 0 })
    const r = await beantworteAntwort(anfrage('antwort', SCHLUESSEL_B, { auftragId: id, ergebnis: ERGEBNIS }))
    expect(r.status).toBe(403)
    expect(fake.auftraege[0].zustand).toBe('abgeholt')
  })

  it('abgelaufener Auftrag: 410; unbekannter 404; nicht abgeholter 409', async () => {
    const id = await einstellen()
    expect((await beantworteAntwort(anfrage('antwort', SCHLUESSEL_A, { auftragId: id, ergebnis: ERGEBNIS }))).status).toBe(409)
    await auftragAbholen('geraet-a', { wartenMs: 0 })
    await fake.aufgeben(id, new Date())
    expect((await beantworteAntwort(anfrage('antwort', SCHLUESSEL_A, { auftragId: id, ergebnis: ERGEBNIS }))).status).toBe(410)
    expect((await beantworteAntwort(anfrage('antwort', SCHLUESSEL_A, { auftragId: 'gibt-es-nicht', ergebnis: ERGEBNIS }))).status).toBe(404)
  })

  it('zu grosses Ergebnis: 413, die Weiche bekommt einen Fehler mit Groesse statt einer Kuerzung', async () => {
    const id = await einstellen()
    await auftragAbholen('geraet-a', { wartenMs: 0 })
    const gross = { content: [{ type: 'text', text: 'x'.repeat(MAX_ERGEBNIS_BYTES + 10) }] }
    const r = await beantworteAntwort(anfrage('antwort', SCHLUESSEL_A, { auftragId: id, ergebnis: gross }))
    expect(r.status).toBe(413)
    const bei = JSON.parse(await aufAntwortWarten(id, 1_000, 10)) as { isError: boolean; content: Array<{ text: string }> }
    expect(bei.isError).toBe(true)
    expect(bei.content[0].text).toMatch(/zu groß \(10\.0 MB, höchstens 10\.0 MB\)/)
  })

  it('Zeitlimit der Weiche gibt den Auftrag auf; eine spaete Antwort zaehlt nicht', async () => {
    const id = await einstellen()
    await expect(aufAntwortWarten(id, 30, 10)).rejects.toThrow(new RegExp(`Auftrag ${id}`))
    expect(fake.auftraege[0].zustand).toBe('abgelaufen')
  })
})
