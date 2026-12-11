/**
 * @fileoverview Routen der Bruecke ueber das Geraet (Welle H6, B2; Entscheid E22).
 *
 * - `POST /api/geraete/bruecke/abholen`: Long-Poll. Meldet den Herzschlag
 *   und die Buero-Libraries, fuer die das Geraet einen gepruefen Ordner hat,
 *   und liefert hoechstens einen Auftrag an genau dieses Geraet.
 * - `POST /api/geraete/bruecke/antwort`: Ergebnis zu einem Auftrag genau
 *   dieses Geraets. Fremder Auftrag 403, abgelaufener 410.
 *
 * Nur Geraete-Schluessel (`ksg_…`): MCP-Kontoschluessel und Clerk-Sitzungen
 * kommen hier nicht durch, weil `schluesselAufloesen` nur die Form des
 * Geraete-Schluessels kennt. Der Schluessel bringt keine eigenen Rechte mit;
 * die Rechte prueft die Weiche vor dem Einstellen (`src/lib/mcp/geraete-weiche.ts`).
 * Ins Protokoll kommen Kennungen und Werkzeugname, nie Schluessel,
 * Argumente oder Ergebnisse (sie koennen Dateiinhalte tragen).
 */
import 'server-only'
import { NextResponse } from 'next/server'
import { brueckenAuftraege } from '@/lib/repositories/bruecken-auftraege-repo'
import type { GeraeteInhaber } from '@/lib/repositories/geraete-schluessel-repo'
import { auftragAbholen, MAX_ERGEBNIS_BYTES, megabyte } from './bruecke-auftrag'
import { bearer } from './fern-route'
import { schluesselAufloesen } from './geraete-schluessel-service'

/** Hoechstens so viele Libraries meldet ein Geraet beim Abholen. */
export const MAX_GEMELDETE_LIBRARIES = 200

function ablehnen(fehler: string, status: number, meldung: string): NextResponse {
  return NextResponse.json({ fehler, meldung }, { status, headers: { 'Cache-Control': 'no-store' } })
}

async function geraetDerAnfrage(request: Request): Promise<GeraeteInhaber | NextResponse> {
  const token = bearer(request)
  if (token === null) return ablehnen('schluessel-fehlt', 401, 'Ohne Geräte-Schlüssel keine Antwort.')
  const inhaber = await schluesselAufloesen(token)
  return inhaber ?? ablehnen('schluessel-ungueltig', 401, 'Dieses Gerät ist an der Web-Instanz nicht (mehr) zugelassen.')
}

/** Liest die gemeldeten Libraries; eine falsche Form ist ein Fehler, kein leeres Melden. */
export function gemeldeteLibraries(roh: unknown): string[] {
  const libraries = (roh as { libraries?: unknown } | null)?.libraries
  if (!Array.isArray(libraries) || libraries.length > MAX_GEMELDETE_LIBRARIES) {
    throw new Error(`„libraries“ muss eine Liste mit höchstens ${MAX_GEMELDETE_LIBRARIES} Kennungen sein.`)
  }
  if (!libraries.every((l) => typeof l === 'string' && l.trim() !== '' && l.length <= 200)) {
    throw new Error('„libraries“ enthält eine ungültige Kennung.')
  }
  return [...new Set(libraries as string[])]
}

export async function beantworteAbholen(request: Request): Promise<NextResponse> {
  const inhaber = await geraetDerAnfrage(request)
  if (inhaber instanceof NextResponse) return inhaber
  let libraries: string[]
  try {
    libraries = gemeldeteLibraries(await request.json())
  } catch (error) {
    return ablehnen('anfrage-ungueltig', 400, error instanceof Error ? error.message : 'Anfrage ist kein JSON.')
  }
  await (await brueckenAuftraege()).herzschlag({
    geraetKennung: inhaber.kennung, userEmail: inhaber.userEmail, letzterKontakt: new Date(), libraries,
  })
  const auftrag = await auftragAbholen(inhaber.kennung, { signal: request.signal })
  if (auftrag) console.info('[Bruecke] Auftrag abgeholt', { geraet: inhaber.kennung, auftrag: auftrag.auftragId, werkzeug: auftrag.werkzeug })
  return NextResponse.json({ auftrag }, { headers: { 'Cache-Control': 'no-store' } })
}

/** Ergebnis eines Werkzeugs: ein Objekt mit `content`-Liste (MCP `CallToolResult`). */
function istWerkzeugErgebnis(roh: unknown): roh is { content: unknown[] } {
  return roh !== null && typeof roh === 'object' && Array.isArray((roh as { content?: unknown }).content)
}

export async function beantworteAntwort(request: Request): Promise<NextResponse> {
  const inhaber = await geraetDerAnfrage(request)
  if (inhaber instanceof NextResponse) return inhaber
  let auftragId: unknown
  let ergebnis: unknown
  try {
    ;({ auftragId, ergebnis } = (await request.json()) as { auftragId?: unknown; ergebnis?: unknown })
  } catch {
    return ablehnen('anfrage-ungueltig', 400, 'Anfrage ist kein JSON.')
  }
  if (typeof auftragId !== 'string' || auftragId === '' || !istWerkzeugErgebnis(ergebnis)) {
    return ablehnen('anfrage-ungueltig', 400, 'Erwartet: { auftragId, ergebnis: { content: [...] } }.')
  }
  let text = JSON.stringify(ergebnis)
  const bytes = Buffer.byteLength(text, 'utf8')
  const zuGross = bytes > MAX_ERGEBNIS_BYTES
  if (zuGross) {
    // Keine Kuerzung: Der Aufrufer bekommt einen Fehler mit der Groesse.
    text = JSON.stringify({
      isError: true,
      content: [{ type: 'text', text: `Fehler: Das Ergebnis des Geräts ist zu groß (${megabyte(bytes)}, höchstens ${megabyte(MAX_ERGEBNIS_BYTES)}). Bitte enger fragen (z. B. maxBytes, limit).` }],
    })
  }
  const stand = await (await brueckenAuftraege()).antworten(auftragId, inhaber.kennung, text, new Date())
  switch (stand) {
    case 'angenommen':
      return zuGross
        ? ablehnen('ergebnis-zu-gross', 413, `Ergebnis zu groß (${megabyte(bytes)}); der Aufrufer bekommt einen Fehler mit der Größe.`)
        : NextResponse.json({ angenommen: true }, { headers: { 'Cache-Control': 'no-store' } })
    case 'unbekannt':
      return ablehnen('auftrag-unbekannt', 404, 'Diesen Auftrag kennt die Web-Instanz nicht.')
    case 'fremd':
      console.warn('[Bruecke] Antwort auf fremden Auftrag abgelehnt', { geraet: inhaber.kennung, auftrag: auftragId })
      return ablehnen('kein-zugriff', 403, 'Dieser Auftrag ist an ein anderes Gerät gerichtet.')
    case 'abgelaufen':
      return ablehnen('auftrag-abgelaufen', 410, 'Der Auftrag ist abgelaufen; die Antwort zählt nicht mehr.')
    case 'nicht-abgeholt':
      return ablehnen('auftrag-nicht-abgeholt', 409, 'Der Auftrag ist nicht (mehr) abgeholt; die Antwort zählt nicht.')
    default: {
      const unbekannt: never = stand
      throw new Error(`Unbekannter Stand einer Antwort: ${String(unbekannt)}`)
    }
  }
}
