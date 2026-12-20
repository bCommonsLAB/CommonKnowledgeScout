/**
 * @fileoverview Original in den Arbeitsspeicher laden: gegen einen lokalen
 * Testserver jede Fehlerart mit Grund und Wiederholbarkeit — und dass der
 * Standard-Riegel interne Adressen sperrt.
 */

import { afterAll, beforeAll, describe, it, expect } from 'vitest'
import http from 'node:http'
import { lookup } from 'node:dns'
import type { AddressInfo } from 'node:net'
import { pruefeAdresse } from '@/lib/web-source/adress-schutz'
import type { AbrufRiegel } from '@/lib/web-source/sicherer-abruf'
import { ladeOriginal } from '@/lib/volltext/original-abruf'

let server: http.Server
let basis = ''

const TEST_RIEGEL: AbrufRiegel = {
  pruefe: (roh) => {
    const url = new URL(roh)
    if (url.hostname === '127.0.0.1') return url
    return pruefeAdresse(roh)
  },
  lookup: lookup as AbrufRiegel['lookup'],
}

const PDF = Buffer.from('%PDF-1.7\nInhalt')

beforeAll(async () => {
  server = http.createServer((req, res) => {
    if (req.url === '/gesetz.pdf') return void res.writeHead(200, { 'Content-Type': 'application/pdf' }).end(PDF)
    if (req.url === '/download') {
      return void res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="Plan.pdf"' }).end(PDF)
    }
    if (req.url === '/leer.pdf') return void res.writeHead(200, { 'Content-Type': 'application/pdf' }).end()
    if (req.url === '/login.pdf') return void res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end('<html>Anmelden</html>')
    if (req.url === '/verboten.pdf') return void res.writeHead(403).end()
    if (req.url === '/voll.pdf') return void res.writeHead(429).end()
    if (req.url === '/kaputt.pdf') return void res.writeHead(503).end()
    if (req.url === '/falsch.pdf') return void res.writeHead(200, { 'Content-Type': 'application/pdf' }).end('kein pdf')
    if (req.url === '/gross.pdf') return void res.writeHead(200, { 'Content-Type': 'application/pdf' }).end(Buffer.alloc(5000, 1))
    if (req.url === '/langsam.pdf') return void setTimeout(() => res.writeHead(200, { 'Content-Type': 'application/pdf' }).end(PDF), 2000)
    res.writeHead(404).end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  basis = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
})

describe('ladeOriginal', () => {
  it('laedt ein PDF in den Arbeitsspeicher mit Typ, Name, Groesse und Pruefsumme', async () => {
    const r = await ladeOriginal(`${basis}/gesetz.pdf`, { riegel: TEST_RIEGEL })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.mimeType).toBe('application/pdf')
    expect(r.dateiname).toBe('gesetz.pdf')
    expect(r.bytes).toBe(PDF.length)
    expect(r.buffer.equals(PDF)).toBe(true)
    expect(r.sha256).toMatch(/^[0-9a-f]{64}$/)
  })

  it('nimmt den Namen aus Content-Disposition und den Typ aus der Endung bei octet-stream', async () => {
    const r = await ladeOriginal(`${basis}/download`, { riegel: TEST_RIEGEL })
    expect(r.ok && r.dateiname).toBe('Plan.pdf')
    expect(r.ok && r.mimeType).toBe('application/pdf')
  })

  it.each([
    ['/leer.pdf', 'leer', true, 200],
    ['/login.pdf', 'html_statt_datei', false, 200],
    ['/verboten.pdf', 'http_status', false, 403],
    ['/fehlt.pdf', 'http_status', false, 404],
    ['/voll.pdf', 'http_status', true, 429],
    ['/kaputt.pdf', 'http_status', true, 503],
    ['/falsch.pdf', 'typ_unpassend', false, 200],
  ])('%s → %s (wiederholbar %s)', async (pfad, grund, wiederholbar, status) => {
    const r = await ladeOriginal(`${basis}${pfad}`, { riegel: TEST_RIEGEL })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.grund).toBe(grund)
    expect(r.wiederholbar).toBe(wiederholbar)
    expect(r.status).toBe(status)
    expect(r.meldung.length).toBeGreaterThan(0)
  })

  it('zu gross ist nicht wiederholbar', async () => {
    const r = await ladeOriginal(`${basis}/gross.pdf`, { riegel: TEST_RIEGEL, maxBytes: 1000 })
    expect(!r.ok && r.grund).toBe('zu_gross')
    expect(!r.ok && r.wiederholbar).toBe(false)
  })

  it('Zeitgrenze ist wiederholbar', async () => {
    const r = await ladeOriginal(`${basis}/langsam.pdf`, { riegel: TEST_RIEGEL, timeoutMs: 200 })
    expect(!r.ok && r.grund).toBe('zeitgrenze')
    expect(!r.ok && r.wiederholbar).toBe(true)
  })

  it('der Standard-Riegel sperrt interne Adressen, ohne sie zu erreichen', async () => {
    const r = await ladeOriginal(`${basis}/gesetz.pdf`)
    expect(!r.ok && r.grund).toBe('adresse_gesperrt')
    expect(!r.ok && r.wiederholbar).toBe(false)
  })
})
