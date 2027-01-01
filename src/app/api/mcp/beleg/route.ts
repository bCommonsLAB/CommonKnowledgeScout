/**
 * @fileoverview Weg B: Sitzungsbeleg als Datei ablegen und die Sitzung abschliessen.
 *
 * @description
 * `POST /api/mcp/beleg` (multipart/form-data) fuer Cloud-Sitzungen, die
 * keinen Zugriff auf den Speicher des Owners haben: Die Sitzung schickt die
 * Beleg-Datei mit SHA-256, der Server prueft die Summe, legt den Beleg lose
 * ins Hauptvorhaben und schliesst ab wie `sitzung_abschliessen` (Register,
 * Job `chatverlauf-de`). Felder: `src/lib/mcp/beleg-upload.ts`.
 *
 * Auth wie die Bruecke (Middleware laesst `/api/mcp/*` nur mit gueltigem
 * Bearer durch), aber mit BEIDEN Umfaengen: ein Beleg-Schluessel
 * (`belege`) reicht hier, an der Bruecke selbst nicht. Der statische
 * Pfad `beleg` geht in Next vor `[transport]`.
 *
 * Antworten: 200 Ergebnis wie `sitzung_abschliessen` plus `upload`
 * (Bytes, SHA-256 des Angekommenen); 422 mit `code` bei benannten Fehlern
 * (z. B. `pruefsumme_abweichend`, `beleg_kopf`, `beleg_falscher_ort`);
 * 413 zu gross; 403 Library ohne Archivpflege; 500 sonst.
 *
 * @module api/mcp
 */

import { NextResponse } from 'next/server'
import { BELEG_UPLOAD_MAX_BYTES, SitzungsAbschlussError } from '@/lib/agent-view/sitzungen-register/abschluss/abschluss-typen'
import { FileLogger } from '@/lib/debug/logger'
import { ArchivpflegeGesperrtError } from '@/lib/mcp/archivpflege'
import { checkMcpRequestAuthWithAccountKeys, mcpAuthFailureResponse } from '@/lib/mcp/auth'
import { legeBelegAb } from '@/lib/mcp/beleg-ablegen'
import { leseBelegUpload } from '@/lib/mcp/beleg-upload'
import { vermerkeSchluesselNutzung } from '@/lib/mcp/schluessel-nutzung'

/** Abschluss inkl. Register-Sicht und Job-Start; der Beleg selbst ist klein. */
export const maxDuration = 120

/** Spielraum fuer die uebrigen Formularfelder neben der Datei. */
const FORMULAR_RAHMEN_BYTES = 64 * 1024

function antwort(status: number, body: Record<string, unknown>): NextResponse {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

function fehlerAntwort(error: unknown): NextResponse {
  const message = error instanceof Error ? error.message : String(error)
  if (error instanceof SitzungsAbschlussError) {
    return antwort(error.code === 'beleg_zu_gross' ? 413 : 422, { error: message, code: error.code })
  }
  if (error instanceof ArchivpflegeGesperrtError) return antwort(403, { error: message, code: 'archivpflege_gesperrt' })
  FileLogger.error('mcp-beleg', 'Beleg-Ablage fehlgeschlagen', { error: message })
  return antwort(500, { error: message })
}

export async function POST(request: Request): Promise<NextResponse | Response> {
  const auth = await checkMcpRequestAuthWithAccountKeys(request, ['voll', 'belege'])
  if (!auth.ok) return mcpAuthFailureResponse(auth.reason)

  // Vor dem Einlesen: ein riesiger Body soll nicht erst ganz im Speicher landen.
  const laenge = Number(request.headers.get('content-length') ?? '0')
  if (laenge > BELEG_UPLOAD_MAX_BYTES + FORMULAR_RAHMEN_BYTES) {
    return antwort(413, { error: `Anfrage hat ${laenge} Bytes (Grenze ${BELEG_UPLOAD_MAX_BYTES} fuer den Beleg)`, code: 'beleg_zu_gross' })
  }

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return antwort(400, { error: 'Erwartet multipart/form-data (z. B. curl -F "datei=@beleg.md" -F …)', code: 'eingabe_ungueltig' })
  }
  try {
    const upload = await leseBelegUpload(form)
    const ergebnis = await legeBelegAb(upload, auth.userEmail)
    if (auth.keyHash !== undefined) void vermerkeSchluesselNutzung(auth.userEmail, auth.keyHash, upload.roh.libraryId)
    FileLogger.info('mcp-beleg', 'Beleg abgelegt', { sitzungId: ergebnis.sitzungId, aktion: ergebnis.beleg.aktion, umfang: auth.umfang })
    return antwort(200, { ...ergebnis })
  } catch (error) {
    return fehlerAntwort(error)
  }
}
