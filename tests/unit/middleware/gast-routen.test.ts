// @vitest-environment node
/**
 * Waechter fuer den Gast-Zugang des Testimonial-Recorders (Owner-Entscheidung
 * 12.09.2026, Dialog-Fall): Die API-Schicht (`/api/public/testimonials`,
 * `/api/public/secretary/*`) lief seit Januar ohne Konto, die Seite davor
 * (`/public/testimonial`) fehlte in der Liste der oeffentlichen Routen —
 * Clerk maskierte sie anonymen Besucher:innen als 404, der QR-Code lief ins
 * Leere (Analyse `docs/analysis/dialog-flow-bestand.md`, 1.3).
 *
 * Die Middleware laesst sich nicht ohne Clerk-Laufzeit importieren; der Test
 * liest deshalb die Routenliste aus dem Quelltext.
 */

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const quelle = readFileSync(join(process.cwd(), 'src/middleware.ts'), 'utf-8')

/** Die Eintraege des `createRouteMatcher([...])`-Aufrufs, ohne Kommentare. */
function oeffentlicheRouten(): string[] {
  const block = quelle.match(/createRouteMatcher\(\[([\s\S]*?)\]\)/)
  if (!block) throw new Error('createRouteMatcher([...]) nicht in src/middleware.ts gefunden')
  return [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1])
}

describe('Middleware: Gast-Routen des Testimonial-Pfads', () => {
  it('fuehrt die Seite des Gast-Recorders als oeffentliche Route', () => {
    expect(oeffentlicheRouten()).toContain('/public/testimonial(.*)')
  })

  it('laesst die Gast-API weiterhin ohne Konto durch', () => {
    expect(oeffentlicheRouten()).toContain('/api/public(.*)')
  })
})

/**
 * Anonym lesbare Chat-Routen (Owner 10.11.2026): Die Story-Sektion der Startseite
 * laedt die Karten der zitierten Dokumente ueber `docs/by-fileids`. Die Route fehlte
 * in der Ausnahme — angemeldet kamen die Karten, anonym antwortete Clerk mit 404.
 * Der Test liest den Ausdruck aus dem Quelltext (die Middleware laesst sich ohne
 * Clerk-Laufzeit nicht importieren).
 */
function chatAusnahme(): RegExp {
  const treffer = quelle.match(/const isChatApiPath = (\/.+\/)\.test\(path\)/)
  if (!treffer) throw new Error('isChatApiPath nicht in src/middleware.ts gefunden')
  const roh = treffer[1]
  return new RegExp(roh.slice(1, roh.lastIndexOf('/')))
}

describe('Middleware: anonym lesbare Chat-Routen', () => {
  const lib = '/api/chat/67774136-d829-412b-8c78-7d0f2d3f4bcd'

  it('laesst die Kartendaten zitierter Dokumente (docs/by-fileids) ohne Konto durch', () => {
    expect(chatAusnahme().test(`${lib}/docs/by-fileids`)).toBe(true)
  })

  it('laesst die Punkte des Teppichs (teppich) ohne Konto durch', () => {
    expect(chatAusnahme().test(`${lib}/teppich`)).toBe(true)
  })

  it('laesst die Zahlen der Verbrauchsseite (verbrauch) ohne Konto durch (Befund 29.11.2026)', () => {
    expect(chatAusnahme().test(`${lib}/verbrauch`)).toBe(true)
    expect(chatAusnahme().test(`${lib}/verbrauch/x`)).toBe(false)
  })

  it('laesst die Kosten des Aufbauens (verbrauch/aufbauen) ohne Konto durch, nichts darunter (Welle K7)', () => {
    expect(chatAusnahme().test(`${lib}/verbrauch/aufbauen`)).toBe(true)
    expect(chatAusnahme().test(`${lib}/verbrauch/aufbauen/x`)).toBe(false)
  })

  it('laesst die Kosten des Aufbewahrens (verbrauch/aufbewahren) ohne Konto durch, nichts darunter (Welle K6)', () => {
    expect(chatAusnahme().test(`${lib}/verbrauch/aufbewahren`)).toBe(true)
    expect(chatAusnahme().test(`${lib}/verbrauch/aufbewahren/x`)).toBe(false)
    // Belege und Schnappschuesse bleiben Admin-Routen; unter /api/chat gibt es sie nicht.
    expect(chatAusnahme().test(`${lib}/verbrauch/belege`)).toBe(false)
  })

  it('die bisherigen Lese-Routen bleiben offen', () => {
    for (const route of ['docs', 'facets', 'config', 'doc-meta', 'doc-by-slug', 'popular-questions']) {
      expect(chatAusnahme().test(`${lib}/${route}`)).toBe(true)
    }
  })

  it('oeffnet nichts darueber hinaus: andere Unterpfade von docs und schreibende Routen bleiben geschuetzt', () => {
    for (const route of ['docs/publish', 'docs/publish-bulk', 'docs/ids', 'docs/by-fileids/x', 'upsert-doc-meta', 'ingest', 'queries/admin/x']) {
      expect(chatAusnahme().test(`${lib}/${route}`)).toBe(false)
    }
  })
})

/**
 * Prompt-Info der Fragen-Sektion (Befund 01.12.2026): `queries/<id>/prompt` fehlte in der
 * Ausnahme — anonyme Besucher bekamen 404, das Fenster zeigte „konnte nicht geladen werden".
 * Nur GET; das Loeschen bleibt beim Log selbst.
 */
describe('Middleware: Prompt-Info ohne Konto lesbar', () => {
  const treffer = quelle.match(/const isChatQueryPromptPath = (\/.+\/)\.test\(path\)/)
  if (!treffer) throw new Error('isChatQueryPromptPath nicht in src/middleware.ts gefunden')
  const ausdruck = new RegExp(treffer[1].slice(1, treffer[1].lastIndexOf('/')))
  const lib = '/api/chat/67774136-d829-412b-8c78-7d0f2d3f4bcd'

  it('laesst queries/<id>/prompt durch, aber keine anderen Unterpfade', () => {
    expect(ausdruck.test(`${lib}/queries/q-1/prompt`)).toBe(true)
    expect(ausdruck.test(`${lib}/queries/q-1/anderes`)).toBe(false)
    expect(ausdruck.test(`${lib}/queries/admin`)).toBe(false)
    expect(ausdruck.test(`${lib}/queries/q-1/prompt/mehr`)).toBe(false)
  })

  it('gilt nur fuer GET: der Pfad steht in der GET-Zeile, nicht bei DELETE', () => {
    expect(quelle).toMatch(/req\.method === 'GET' && \(isChatApiPath \|\| isChatQueriesPath \|\| isChatQueryPromptPath\)/)
    expect(quelle).toMatch(/req\.method === 'DELETE' && isChatQueriesPath\)/)
  })

  it('die Vorschau vor der Frage ist nur als POST offen', () => {
    expect(quelle).toMatch(/req\.method === 'POST' && \(isChatStreamPath \|\| isChatPromptVorschauPath\)/)
    expect(quelle).toContain(String.raw`/^\/api\/chat\/[^/]+\/prompt-vorschau$/`)
  })
})
