/**
 * @fileoverview MCP-Werkzeug `instanzdaten_exportieren` (ADR 0015, UC14, E16).
 *
 * @description
 * Was eine Instanz zu einer Library fuehrt und nicht aus dem Ordner aufbaubar
 * ist — Mitglieder, Sterne, Kommentare, Chats, Fragen, Verbrauch — als JSONL
 * sichern. Bewusster Schritt, nicht zur Laufzeit. Das Ziel ist frei waehlbar
 * und wird IMMER genannt; der Ordner der Library selbst ist es nur auf
 * ausdruecklichen Wunsch (E16: Chats und Fragen sind personenbezogen und
 * gehoeren nicht selbstverstaendlich in einen geteilten Ordner).
 *
 * Die Arbeit liegt in `@/lib/library/instanzdaten-export`; das Skript
 * `scripts/instanzdaten-exportieren.ts` ruft denselben Kern ohne Groessengrenze.
 *
 * @module mcp
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { exportiereInstanzdatenInOrdner } from '@/lib/library/instanzdaten-export'
import { INSTANZ_BEREICHE } from '@/lib/library/instanzdaten-format'
import { BEGRUENDUNG, mitProtokoll } from './protokoll'
import { LIBRARY_ID, errorResult, jsonResult, mcpUserEmail, requireLibrary, requireOwner, requireProvider, resolveScope } from './tool-shared'

const BRAUCHT_PFADE: readonly string[] = ['sterne', 'kommentare']

export function registerInstanzdatenTools(server: McpServer): void {
  server.registerTool(
    'instanzdaten_exportieren',
    {
      title: 'Instanzdaten einer Library exportieren',
      description:
        'Sichert, was diese Instanz zu einer Library fuehrt und sich NICHT aus dem Ordner aufbauen laesst (ADR 0015, UC14): ' +
        'bereiche = mitglieder (mit Zugangsanfragen, ohne Einladungs-Token) | sterne | kommentare | chats | fragen | verbrauch. ' +
        'Eine Datei instanzdaten-<libraryId>-<zeit>.jsonl (format knowledgescout.instanzdaten, eine Zeile je Datensatz, Kopf zuerst, ' +
        'Ende-Zeile mit Zeilenzahlen zuletzt). Jobs, Sitzungen und Caches reisen nicht. ' +
        'ZIEL IST PFLICHT: zielLibraryId + zielFolderId oder zielPfad (Ordner muss bestehen; "root" = Wurzel). Alle Bereiche ausser ' +
        'verbrauch tragen Mail-Adressen, Fragen oder Gespraeche; deshalb ist der Ordner DERSELBEN Library nur mit inLibraryOrdner: true ' +
        'erlaubt (ein geteilter Ordner macht die Sicherung fuer alle lesbar, die ihn sehen). ' +
        'Sterne und Kommentare haengen an Storage-Ids dieser Instanz: je Id kommt eine quelle-Zeile mit dem Pfad im Library-Ordner dazu ' +
        '(quellenOhnePfad zaehlt, was sich nicht aufloesen liess); ohneQuellenPfade: true laesst sie weg. Obergrenze 50 MB je Aufruf — ' +
        'darueber weniger Bereiche oder scripts/instanzdaten-exportieren.ts. Nur Owner beider Libraries. Gegenstueck instanzdaten_importieren kommt mit Stufe 2.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        bereiche: z.array(z.enum(INSTANZ_BEREICHE)).min(1).describe('Was gesichert wird; mindestens ein Bereich, kein stilles „alles"'),
        zielLibraryId: z.string().min(1).describe('Library, in deren Speicher die Datei geschrieben wird'),
        zielFolderId: z.string().min(1).optional().describe('Zielordner als Id ("root" = Wurzel). Entweder zielFolderId ODER zielPfad'),
        zielPfad: z.string().min(1).optional().describe('Zielordner als Pfad ab der Wurzel der Ziel-Library'),
        inLibraryOrdner: z.boolean().optional().describe('true = Ziel darf die Library selbst sein (E16). Vorgabe false'),
        ohneQuellenPfade: z.boolean().optional().describe('true = keine quelle-Zeilen (Sterne/Kommentare lassen sich dann nicht in eine andere Instanz uebernehmen)'),
        begruendung: BEGRUENDUNG,
      },
    },
    async ({ libraryId, bereiche, zielLibraryId, zielFolderId, zielPfad, inLibraryOrdner, ohneQuellenPfade, begruendung }) => {
      try {
        const userEmail = mcpUserEmail()
        return await mitProtokoll({ werkzeug: 'instanzdaten_exportieren', libraryId, akteur: userEmail, begruendung }, async () => {
          await requireOwner(userEmail, libraryId)
          await requireOwner(userEmail, zielLibraryId)
          if (zielLibraryId === libraryId && inLibraryOrdner !== true) {
            throw new Error(
              'Ziel ist der Ordner der Library selbst. Die Sicherung traegt personenbezogene Daten und gehoert nicht selbstverstaendlich ' +
              'in einen geteilten Ordner (E16) — eine andere Library als Ziel waehlen oder inLibraryOrdner: true setzen',
            )
          }
          const zielOrdnerId = await resolveScope({ userEmail, libraryId: zielLibraryId, folderId: zielFolderId, pfad: zielPfad })
          if (!zielOrdnerId) throw new Error('Ziel fehlt: zielFolderId oder zielPfad angeben')
          const library = await requireLibrary(userEmail, libraryId)
          const brauchtPfade = ohneQuellenPfade !== true && bereiche.some((b) => BRAUCHT_PFADE.includes(b))
          const ergebnis = await exportiereInstanzdatenInOrdner({
            library: { id: library.id, label: library.label }, bereiche,
            quellProvider: brauchtPfade ? await requireProvider(userEmail, libraryId) : null,
            ohneQuellenPfade: ohneQuellenPfade === true,
            zielProvider: await requireProvider(userEmail, zielLibraryId), zielOrdnerId,
          })
          return jsonResult({
            ...ergebnis,
            ziel: { libraryId: zielLibraryId, ordnerId: zielOrdnerId, imLibraryOrdner: zielLibraryId === libraryId },
            ...(ergebnis.personenbezogen
              ? { hinweis: 'Die Datei traegt Mail-Adressen und je nach Bereich Fragen und Gespraeche — nur dort ablegen, wo das gewollt ist.' }
              : {}),
          })
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
