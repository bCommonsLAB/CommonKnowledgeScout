/**
 * Geraete-Schluessel der Web-Instanz (Welle O4): Einmal-Code nur mit dem
 * richtigen Pruefwort, nur einmal, nur fuenf Minuten; Klartext nie gespeichert.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())

import { attrappe } from '../db/mongo-attrappe'
import { challengeAus, neuesPruefwort, pruefwert } from '@/lib/geraete/geraete-format'
import {
  anfrageStellen, codeEinloesen, GeraeteCodeAbgelehnt, GeraeteEingabeFehler, geraeteListen, MAX_GERAETE_JE_PERSON,
  schluesselAufloesen,
} from '@/lib/geraete/geraete-schluessel-service'

const PERSON = 'person@example.org'

beforeEach(() => attrappe.leeren())
afterEach(() => vi.useRealTimers())

describe('anfrageStellen', () => {
  it('verlangt Geraetename und eine Pruefsumme in der richtigen Form', async () => {
    await expect(anfrageStellen(PERSON, '', challengeAus(neuesPruefwort()))).rejects.toThrow(GeraeteEingabeFehler)
    await expect(anfrageStellen(PERSON, 'x'.repeat(61), challengeAus(neuesPruefwort()))).rejects.toThrow(GeraeteEingabeFehler)
    await expect(anfrageStellen(PERSON, 'Rechner', 'zu-kurz')).rejects.toThrow(GeraeteEingabeFehler)
  })

  it('haelt die Obergrenze verbundener Geraete ein', async () => {
    for (let i = 0; i < MAX_GERAETE_JE_PERSON; i++) {
      const p = neuesPruefwort()
      await codeEinloesen(await anfrageStellen(PERSON, `Rechner ${i}`, challengeAus(p)), p)
    }
    await expect(anfrageStellen(PERSON, 'einer zu viel', challengeAus(neuesPruefwort()))).rejects.toThrow(/Höchstens/)
  })
})

describe('codeEinloesen', () => {
  it('liefert den Schluessel einmal; gespeichert sind nur Pruefwerte', async () => {
    const p = neuesPruefwort()
    const code = await anfrageStellen(PERSON, 'Rechner', challengeAus(p))
    const { schluessel, kennung } = await codeEinloesen(code, p)
    expect(schluessel).toMatch(/^ksg_[0-9a-f]{64}$/)
    const gespeichert = JSON.stringify(attrappe.sammlung('geraete_schluessel').docs)
    expect(gespeichert).not.toContain(schluessel)
    expect(gespeichert).not.toContain(code)
    expect(gespeichert).toContain(pruefwert(schluessel))
    expect(await schluesselAufloesen(schluessel)).toEqual({ kennung, userEmail: PERSON })
    await expect(codeEinloesen(code, p)).rejects.toThrow(GeraeteCodeAbgelehnt)
  })

  it('lehnt ein falsches Pruefwort ab und laesst den Code fuer das richtige offen', async () => {
    const p = neuesPruefwort()
    const code = await anfrageStellen(PERSON, 'Rechner', challengeAus(p))
    await expect(codeEinloesen(code, neuesPruefwort())).rejects.toThrow(/Prüfwort/)
    await expect(codeEinloesen(code, undefined)).rejects.toThrow(GeraeteCodeAbgelehnt)
    expect((await codeEinloesen(code, p)).schluessel).toMatch(/^ksg_/)
  })

  it('lehnt einen abgelaufenen Code ab', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-07T10:00:00Z'))
    const p = neuesPruefwort()
    const code = await anfrageStellen(PERSON, 'Rechner', challengeAus(p))
    vi.setSystemTime(new Date('2026-12-07T10:05:01Z'))
    await expect(codeEinloesen(code, p)).rejects.toThrow(/abgelaufen/)
    expect(await geraeteListen(PERSON)).toEqual([])
  })

  it('lehnt unbekannte Codes ab', async () => {
    await expect(codeEinloesen(`ksc_${'0'.repeat(64)}`, neuesPruefwort())).rejects.toThrow(GeraeteCodeAbgelehnt)
    await expect(codeEinloesen('kein-code', neuesPruefwort())).rejects.toThrow(GeraeteCodeAbgelehnt)
  })
})

describe('schluesselAufloesen', () => {
  it('kennt nur Schluessel in der richtigen Form', async () => {
    expect(await schluesselAufloesen(null)).toBeNull()
    expect(await schluesselAufloesen('ksm_etwas~anderes~hier')).toBeNull()
    expect(await schluesselAufloesen(`ksg_${'0'.repeat(64)}`)).toBeNull()
  })
})
