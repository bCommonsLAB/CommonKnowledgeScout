/**
 * @fileoverview MCP-Werkzeug `familie_uebergeben` (Wunschliste 8, W8-3; BR7).
 *
 * @description
 * Gibt eine Quelle samt Twin-Familie von Library A nach Library B und
 * hinterlaesst in A eine Verweis-Datei (`type: verweis`). Der Ablauf liegt in
 * `shadow-twin/transfer-family.ts`, Rechte, Ports und Protokoll in
 * `uebergabe/familie-uebergeben-service.ts` — derselbe Weg wie die Aktion
 * „In eine andere Library kopieren …“ der App (ADR 0007).
 *
 * Rechte seit BR7 (Owner-Entscheid 21.12.2026): `herkunft: behalten` (Kopie)
 * braucht `mitgestalten` in A und B — ein Co-Creator gibt einen Beitrag aus
 * dem Ich-Raum in den Wir-Raum. `herkunft: verwerfen` braucht zusaetzlich
 * Owner von A. Die Weiche prueft `mitgestalten` an beiden Libraries; die
 * Owner-Pruefung fuer verwerfen steht zentral in `uebergabe-rechte.ts`.
 *
 * @module mcp
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { uebergibFamilieAlsPerson } from '@/lib/uebergabe/familie-uebergeben-service'
import { BEGRUENDUNG } from './protokoll'
import { errorResult, jsonResult, mcpUserEmail } from './tool-shared'

export function registerUebergebenTool(server: McpServer): void {
  server.registerTool(
    'familie_uebergeben',
    {
      title: 'Quelle samt Familie an eine andere Library uebergeben (SCHREIBT)',
      description:
        'Gibt eine Quelle MIT Twin-Familie (Transkript, Transformationen, Transkript-Segmente, Quellkennung) von ' +
        'Library A (vonLibraryId) in einen Ordner von Library B (nachLibraryId) und hinterlaesst in A die Datei ' +
        '„Verweis – <Quellname>.md" (type: verweis; Adresse @<slug>/<pfad>, wenn B eine eigene Library mit Slug ist). ' +
        'herkunft ist Pflicht: behalten = Kopie, die Datei bleibt in A neben dem Verweis; verwerfen = Quelle und Familie ' +
        'in A ziehen nach „zu klären" (wie quelle_verwerfen). Geloescht wird nie. NICHT kopiert: Vektoren (danach ' +
        'index_aktualisieren in B, Stufe einrichten), Seitenbilder (in B neu erzeugen). Am Ziel darf keine Datei gleichen ' +
        'Namens liegen; Grenze 250 MB. Scheitert das Anlegen des Twins in B, wird die Kopie dort wieder entfernt und A ' +
        'bleibt unveraendert. vorschau: true zeigt nur den Plan. aufnehmen: true (mit sprache) nimmt GENAU die neue Kopie gleich ' +
        'in Galerie und Suche von B auf (Ingest-Job mit der vorhandenen Transformation, Antwortfeld aufnahme mit jobId oder Grund) — ' +
        'ohne Stufe einrichten, nur fuer diese Quelle; den ganzen Index baut weiter nur index_aktualisieren. RECHTE: behalten braucht mitgestalten in A und B ' +
        '(Owner oder Co-Creator; Beispiel: Beitrag aus der eigenen Library in eine Gruppen-Library, in der du mitredest); ' +
        'verwerfen braucht zusaetzlich Owner von A. Moegliche Ziele: bibliotheken_auflisten, Libraries mit stufen ' +
        'mitgestalten. Protokoll in beiden Libraries. Nur nach Bestaetigung durch den Menschen.',
      inputSchema: {
        vonLibraryId: z.string().min(1).describe('Library, in der die Quelle heute liegt'),
        sourceId: z.string().min(1).optional().describe('Storage-Id der Quelle in A'),
        quellPfad: z.string().min(1).optional().describe('ALTERNATIVE: Pfad der Quelle in A'),
        nachLibraryId: z.string().min(1).describe('Ziel-Library (aus bibliotheken_auflisten, stufen mit mitgestalten)'),
        nachOrdnerId: z.string().min(1).optional().describe('Ziel-Ordner-Id in B (oberste Ebene: "root")'),
        nachOrdnerPfad: z.string().min(1).optional().describe('ALTERNATIVE: Pfad des Ziel-Ordners in B'),
        herkunft: z.enum(['behalten', 'verwerfen']).describe('Was in A mit der Datei geschieht (Pflicht, keine Vorgabe); verwerfen nur als Owner von A'),
        vorschau: z.boolean().optional().describe('nur Plan zeigen, nichts schreiben'),
        aufnehmen: z.boolean().optional().describe('die neue Kopie gleich in Galerie und Suche von B aufnehmen (Vorgabe false)'),
        sprache: z.string().min(2).max(5).optional().describe('Sprache der Transformation fuer aufnehmen (Pflicht mit aufnehmen, z. B. "de")'),
        begruendung: BEGRUENDUNG,
      },
    },
    async (e) => {
      try {
        return jsonResult(await uebergibFamilieAlsPerson({
          userEmail: mcpUserEmail(), kanal: 'bruecke', begruendung: e.begruendung,
          vonLibraryId: e.vonLibraryId, nachLibraryId: e.nachLibraryId, herkunft: e.herkunft, vorschau: e.vorschau === true, aufnehmen: e.aufnehmen === true,
          ...(e.sprache !== undefined ? { sprache: e.sprache } : {}),
          ...(e.sourceId !== undefined ? { sourceId: e.sourceId } : {}),
          ...(e.quellPfad !== undefined ? { quellPfad: e.quellPfad } : {}),
          ...(e.nachOrdnerId !== undefined ? { nachOrdnerId: e.nachOrdnerId } : {}),
          ...(e.nachOrdnerPfad !== undefined ? { nachOrdnerPfad: e.nachOrdnerPfad } : {}),
        }))
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
