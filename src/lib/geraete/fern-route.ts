/**
 * @fileoverview Fern-Route der Web-Instanz: `POST /api/geraete/fern` (Welle O4, H1).
 *
 * Nimmt Aufrufe verbundener Geraete an: `{ aufruf, argumente }` mit
 * `Authorization: Bearer ksg_…`. Bei JEDEM Aufruf:
 * 1. Schluessel pruefen (Form, Pruefwert in der Datenbank, nicht widerrufen),
 * 2. den Aufruf aus der festen Liste nehmen (unbekannt = 400),
 * 3. der Aufruf prueft selbst die Rechte der Person ueber die bestehende
 *    Pruefung; der Schluessel bringt keine eigenen Rechte mit.
 *
 * Nur Geraete-Schluessel: Clerk-Sitzungen, MCP-Kontoschluessel und der
 * MCP-Pilotschluessel werden hier abgelehnt, und umgekehrt kennt die Bruecke
 * Geraete-Schluessel nicht (`src/lib/mcp/auth.ts`). Ins Protokoll kommen
 * Aufruf, Kennung des Geraets und Fehler, nie der Schluessel.
 *
 * H2–H4 tragen ihre Aufrufe in `FERN_AUFRUFE` ein.
 */
import 'server-only'
import { NextResponse } from 'next/server'
import { geraetWiderrufen, schluesselAufloesen } from './geraete-schluessel-service'
import { librariesDerPerson } from './libraries-der-person'

/** Wer ueber die Fern-Route handelt. */
export interface FernPerson {
  userEmail: string
  kennung: string
}

type FernAufruf = (person: FernPerson, argumente: unknown) => Promise<unknown>

/** Die Aufrufe, die ein Geraet machen darf. Alles andere ist 400. */
export const FERN_AUFRUFE: ReadonlyMap<string, FernAufruf> = new Map<string, FernAufruf>([
  ['libraries.meine', async (person) => ({ libraries: await librariesDerPerson(person.userEmail) })],
  ['geraet.trennen', async (person) => ({ getrennt: await geraetWiderrufen(person.userEmail, person.kennung) })],
])

/** Gruende, aus denen die Fern-Route ablehnt; die App zeigt sie als Klartext. */
export type FernAblehnung = 'schluessel-fehlt' | 'schluessel-ungueltig' | 'aufruf-unbekannt' | 'anfrage-ungueltig'

function ablehnen(grund: FernAblehnung, status: number, meldung: string): NextResponse {
  return NextResponse.json({ fehler: grund, meldung }, { status })
}

function bearer(request: Request): string | null {
  const kopf = request.headers.get('authorization')
  const treffer = typeof kopf === 'string' ? kopf.match(/^\s*Bearer\s+(\S+)\s*$/i) : null
  return treffer ? treffer[1] : null
}

export async function beantworteFernAufruf(request: Request): Promise<NextResponse> {
  const token = bearer(request)
  if (token === null) return ablehnen('schluessel-fehlt', 401, 'Ohne Geräte-Schlüssel keine Antwort.')
  const inhaber = await schluesselAufloesen(token)
  if (!inhaber) {
    return ablehnen('schluessel-ungueltig', 401, 'Dieses Gerät ist an der Web-Instanz nicht (mehr) zugelassen.')
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return ablehnen('anfrage-ungueltig', 400, 'Anfrage ist kein JSON.')
  }
  const { aufruf, argumente } = (body ?? {}) as { aufruf?: unknown; argumente?: unknown }
  const ausfuehren = typeof aufruf === 'string' ? FERN_AUFRUFE.get(aufruf) : undefined
  if (!ausfuehren) return ablehnen('aufruf-unbekannt', 400, `Unbekannter Aufruf: ${JSON.stringify(aufruf)}`)

  try {
    const ergebnis = await ausfuehren({ userEmail: inhaber.userEmail, kennung: inhaber.kennung }, argumente)
    return NextResponse.json(ergebnis)
  } catch (error) {
    console.error('[Fern-Route] Aufruf gescheitert', {
      aufruf,
      geraet: inhaber.kennung,
      fehler: error instanceof Error ? error.message : String(error),
    })
    return NextResponse.json({ fehler: 'aufruf-gescheitert', meldung: 'Der Aufruf ist an der Web-Instanz gescheitert.' }, { status: 500 })
  }
}
