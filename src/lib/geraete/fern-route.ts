/**
 * @fileoverview Fern-Route der Web-Instanz: `POST /api/geraete/fern` (Welle O4, H1; H2, H3).
 *
 * Nimmt Aufrufe verbundener Geraete an: `{ aufruf, argumente }` mit
 * `Authorization: Bearer ksg_…`. Bei JEDEM Aufruf:
 * 1. Schluessel pruefen (Form, Pruefwert in der Datenbank, nicht widerrufen),
 * 2. den Aufruf aus der festen Liste nehmen (unbekannt = 400),
 * 3. die Argumente pruefen (`fern-argumente.ts`, falsch = 400),
 * 4. das Recht des Eintrags pruefen (`fern-eintrag.ts`, `fern-rechte.ts`):
 *    Lesen, Eigenes oder Mitgestalten mit den Pruefungen der Web-Instanz;
 *    ohne Recht 403. Der Schluessel bringt keine eigenen Rechte mit.
 *
 * Nur Geraete-Schluessel: Clerk-Sitzungen, MCP-Kontoschluessel und der
 * MCP-Pilotschluessel werden hier abgelehnt, und umgekehrt kennt die Bruecke
 * Geraete-Schluessel nicht (`src/lib/mcp/auth.ts`). Ins Protokoll kommen
 * Aufruf, Kennung des Geraets und Fehler, nie der Schluessel.
 */
import 'server-only'
import { NextResponse } from 'next/server'
import { FERN_AUFRUFE } from './fern-aufrufe'
import { argumenteObjekt, FernArgumentFehler, text } from './fern-argumente'
import { fernDurchgehen, fernText, personVerbergen } from './fern-daten'
import type { FernKontext, FernPerson, FernRecht } from './fern-eintrag'
import { libraryMitRecht } from './fern-rechte'
import { schluesselAufloesen } from './geraete-schluessel-service'

export { FERN_AUFRUFE } from './fern-aufrufe'
export type { FernPerson } from './fern-eintrag'

/** Gruende, aus denen die Fern-Route ablehnt; die App zeigt sie als Klartext. */
export type FernAblehnung = 'schluessel-fehlt' | 'schluessel-ungueltig' | 'aufruf-unbekannt' | 'anfrage-ungueltig' | 'kein-zugriff'

function ablehnen(grund: FernAblehnung, status: number, meldung: string): NextResponse {
  return NextResponse.json({ fehler: grund, meldung }, { status })
}

/** Bearer-Token aus dem Kopf (auch fuer die Bruecken-Routen, Welle H6). */
export function bearer(request: Request): string | null {
  const kopf = request.headers.get('authorization')
  const treffer = typeof kopf === 'string' ? kopf.match(/^\s*Bearer\s+(\S+)\s*$/i) : null
  return treffer ? treffer[1] : null
}

/** Prueft das Recht des Eintrags; `null` heisst: kein Zugriff. */
async function kontextMitRecht(recht: FernRecht, person: FernPerson, argumente: Record<string, unknown>): Promise<FernKontext | null> {
  switch (recht) {
    case 'person':
    case 'geraet':
      return { person, library: null, argumente }
    case 'library-lesen':
    case 'library-eigenes':
    case 'library-mitgestalten': {
      const library = await libraryMitRecht(recht, person.userEmail, text(argumente, 'libraryId'))
      if (!library) return null
      const rest = { ...argumente }
      delete rest.libraryId
      return { person, library, argumente: rest }
    }
    default: {
      const unbekannt: never = recht
      throw new Error(`Unbekanntes Recht eines Fern-Aufrufs: ${String(unbekannt)}`)
    }
  }
}

/** Klartext fuer 403: Lesen oder Mitgestalten fehlt. */
function keinZugriff(recht: FernRecht): string {
  return recht === 'library-mitgestalten'
    ? 'Das darfst du in dieser Library an der Web-Instanz nicht: Mitgestalten ist Besitzerin und Co-Creators vorbehalten.'
    : 'Diese Library ist für dich an der Web-Instanz nicht (mehr) freigegeben.'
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
  const eintrag = typeof aufruf === 'string' ? FERN_AUFRUFE.get(aufruf) : undefined
  if (!eintrag) return ablehnen('aufruf-unbekannt', 400, `Unbekannter Aufruf: ${JSON.stringify(aufruf)}`)

  const person: FernPerson = { userEmail: inhaber.userEmail, kennung: inhaber.kennung }
  try {
    const geprueft = argumenteObjekt(fernDurchgehen(argumente ?? {}))
    const kontext = await kontextMitRecht(eintrag.recht, person, geprueft)
    if (!kontext) {
      return ablehnen('kein-zugriff', 403, keinZugriff(eintrag.recht))
    }
    const ergebnis = await eintrag.ausfuehren(kontext)
    return new NextResponse(fernText(personVerbergen(ergebnis, person.userEmail)), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    if (error instanceof FernArgumentFehler) return ablehnen('anfrage-ungueltig', 400, error.message)
    console.error('[Fern-Route] Aufruf gescheitert', {
      aufruf,
      geraet: inhaber.kennung,
      fehler: error instanceof Error ? error.message : String(error),
    })
    return NextResponse.json({ fehler: 'aufruf-gescheitert', meldung: 'Der Aufruf ist an der Web-Instanz gescheitert.' }, { status: 500 })
  }
}
