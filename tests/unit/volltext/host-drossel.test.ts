/**
 * @fileoverview Drosselung je Host und Wiederholung voruebergehender Fehler.
 */

import { describe, it, expect } from 'vitest'
import { HostDrossel, abrufMitWiederholung, hostVon } from '@/lib/volltext/host-drossel'
import type { OriginalAbruf, OriginalGeladen, OriginalGescheitert } from '@/lib/volltext/original-abruf'

const keinSchlaf = async (): Promise<void> => {}

function offen(): { promise: Promise<void>; erfuellen: () => void } {
  let erfuellen = (): void => {}
  const promise = new Promise<void>((resolve) => { erfuellen = resolve })
  return { promise, erfuellen }
}

const tick = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

const GELADEN: OriginalGeladen = {
  ok: true, url: 'https://a.example/x.pdf', buffer: Buffer.from('%PDF-'), mimeType: 'application/pdf', dateiname: 'x.pdf',
  bytes: 5, sha256: 'h', endAdresse: 'https://a.example/x.pdf', abgerufenAm: '',
}

function fehler(wiederholbar: boolean): OriginalGescheitert {
  return { ok: false, url: 'https://a.example/x.pdf', grund: wiederholbar ? 'leer' : 'http_status', meldung: 'm', wiederholbar, abgerufenAm: '' }
}

describe('HostDrossel', () => {
  it('laesst je Host hoechstens N zugleich laufen, andere Hosts unabhaengig', async () => {
    const drossel = new HostDrossel({ gleichzeitigJeHost: 2, abstandMs: 0 }, Date.now, keinSchlaf)
    const laufend = new Map<string, number>()
    const hoechst = new Map<string, number>()
    const sperren = Array.from({ length: 5 }, offen)
    const arbeit = (host: string, i: number) => drossel.durch(`https://${host}/d${i}.pdf`, async () => {
      laufend.set(host, (laufend.get(host) ?? 0) + 1)
      hoechst.set(host, Math.max(hoechst.get(host) ?? 0, laufend.get(host)!))
      await sperren[i].promise
      laufend.set(host, laufend.get(host)! - 1)
      return i
    })
    const alle = [0, 1, 2, 3].map((i) => arbeit('eur-lex.example', i))
    const anderer = arbeit('other.example', 4)
    await tick()
    expect(laufend.get('eur-lex.example')).toBe(2)
    expect(laufend.get('other.example')).toBe(1)
    sperren.forEach((s) => s.erfuellen())
    expect(await Promise.all(alle)).toEqual([0, 1, 2, 3])
    expect(await anderer).toBe(4)
    expect(hoechst.get('eur-lex.example')).toBe(2)
  })

  it('haelt den Mindestabstand zwischen Starts am selben Host ein', async () => {
    let uhr = 1000
    const gewartet: number[] = []
    const drossel = new HostDrossel({ gleichzeitigJeHost: 5, abstandMs: 300 }, () => uhr, async (ms) => {
      gewartet.push(ms)
      uhr += ms
    })
    await Promise.all([1, 2, 3].map((i) => drossel.durch(`https://h.example/${i}`, async () => i)))
    expect(gewartet).toEqual([300, 300])
  })

  it('gibt den Platz auch bei einem Wurf frei', async () => {
    const drossel = new HostDrossel({ gleichzeitigJeHost: 1, abstandMs: 0 }, Date.now, keinSchlaf)
    await expect(drossel.durch('https://h.example/1', async () => { throw new Error('kaputt') })).rejects.toThrow('kaputt')
    expect(await drossel.durch('https://h.example/2', async () => 'weiter')).toBe('weiter')
  })

  it('lehnt unsinnige Vorgaben ab', () => {
    expect(() => new HostDrossel({ gleichzeitigJeHost: 0, abstandMs: 0 })).toThrow('gleichzeitigJeHost')
    expect(() => new HostDrossel({ gleichzeitigJeHost: 1, abstandMs: -1 })).toThrow('abstandMs')
  })

  it('hostVon liest den Host klein geschrieben', () => {
    expect(hostVon('https://EUR-Lex.Europa.eu/legal/x.pdf')).toBe('eur-lex.europa.eu')
  })
})

describe('abrufMitWiederholung', () => {
  const drossel = (): HostDrossel => new HostDrossel({ gleichzeitigJeHost: 1, abstandMs: 0 }, Date.now, keinSchlaf)

  it('wiederholt voruebergehende Fehler bis zum Erfolg und zaehlt die Versuche', async () => {
    const antworten: OriginalAbruf[] = [fehler(true), fehler(true), GELADEN]
    const gewartet: number[] = []
    const r = await abrufMitWiederholung('https://a.example/x.pdf', async () => antworten.shift()!, drossel(),
      { versuche: 3, warteMs: (n) => n * 10 }, async (ms) => { gewartet.push(ms) })
    expect(r.ok).toBe(true)
    expect(r.versuche).toBe(3)
    expect(gewartet).toEqual([10, 20])
  })

  it('gibt nach dem letzten Versuch den Fehler mit Zahl der Versuche zurueck', async () => {
    const r = await abrufMitWiederholung('https://a.example/x.pdf', async () => fehler(true), drossel(),
      { versuche: 2, warteMs: () => 0 }, keinSchlaf)
    expect(r.ok).toBe(false)
    expect(r.versuche).toBe(2)
  })

  it('wiederholt nicht, was nicht wiederholbar ist (403, HTML statt Datei)', async () => {
    let aufrufe = 0
    const r = await abrufMitWiederholung('https://a.example/x.pdf', async () => { aufrufe++; return fehler(false) }, drossel(),
      { versuche: 3, warteMs: () => 0 }, keinSchlaf)
    expect(r.versuche).toBe(1)
    expect(aufrufe).toBe(1)
  })

  it('lehnt weniger als einen Versuch ab', async () => {
    await expect(abrufMitWiederholung('https://a.example/x.pdf', async () => fehler(true), drossel(), { versuche: 0, warteMs: () => 0 }))
      .rejects.toThrow('versuche')
  })
})
