/**
 * @fileoverview MCP-Werkzeug `freigabe_wechseln` (E16, Welle F4, 2.118.0).
 *
 * @description
 * Wechselt die Freigabe EINER Datei — derselbe Ablauf wie der Dialog
 * „Aufbereiten & Publizieren" (`wechsleFreigabe`). Recht: Mitgestalten
 * (Besitzerin, Co-Creators). Nach „intern" loescht der Wechsel in der
 * Medienablage; ohne `bestaetigt: true` antwortet das Werkzeug nur mit der
 * Rueckfrage und aendert nichts. Der Agent fragt den Menschen und ruft dann
 * erneut mit `bestaetigt: true`.
 *
 * @module mcp
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { FREIGABE_WERTE } from '@/lib/freigabe/freigabe'
import { wechsleFreigabe } from '@/lib/freigabe/freigabe-wechsel-ablauf'
import { isCoCreatorOrOwner } from '@/lib/repositories/library-members-repo'
import { BEGRUENDUNG, mitProtokoll } from './protokoll'
import { LIBRARY_ID, errorResult, jsonResult, mcpUserEmail, requireLibrary, requireProvider } from './tool-shared'

export function registerFreigabeTools(server: McpServer): void {
  server.registerTool(
    'freigabe_wechseln',
    {
      title: 'Freigabe einer Datei wechseln: intern oder oeffentlich (SCHREIBT, LOESCHT bei intern)',
      description:
        'E16, Welle F4. Wechselt die Freigabe einer Datei, die schon einen Twin hat (sonst waehlt man sie beim ' +
        'Erschliessen mit freigabe). oeffentlich → intern LOESCHT in der Medienablage alles zur Datei (Bilder, Cover, ' +
        'Original, Anhaenge) ausser einzeln freigegebenen Bildern (freigegebene_bilder), schreibt freigabe in alle ' +
        'Twins, nimmt die geloeschten Adressen aus Twins und Lesersicht und startet einen Ingest-Auftrag. Ohne ' +
        'bestaetigt: true kommt nur die Rueckfrage (ergebnis: "rueckfrage", text) — dem Menschen vorlegen: ' +
        'oeffentliche Adressen koennen schon kopiert sein. intern → oeffentlich geht nur, wenn die Mindest-Freigabe ' +
        'der Library es erlaubt; der Ingest-Auftrag laedt die Medien nach (lesersicht.ingestJobId, Bilanz mit ' +
        'job_status); ohne Transformation steht der naechste Schritt in lesersicht.naechsterSchritt. intern → intern ' +
        'raeumt Reste in der Medienablage auf (nach einem Teilfehler). Antwort: art, twins, lesersicht, medienablage ' +
        '{ geloescht, behalten, fehler }, hinweise. Recht: Besitzerin und Co-Creators. Nur nach Bestaetigung.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        sourceId: z.string().min(1).describe('Storage-Id der Quelle'),
        freigabe: z.enum(FREIGABE_WERTE).describe('neue Freigabe: oeffentlich | intern'),
        bestaetigt: z.boolean().optional().describe('true erst, nachdem der Mensch die Rueckfrage bestaetigt hat'),
        begruendung: BEGRUENDUNG,
      },
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async ({ libraryId, sourceId, freigabe, bestaetigt, begruendung }) => {
      try {
        return await mitProtokoll({ werkzeug: 'freigabe_wechseln', libraryId, akteur: mcpUserEmail(), begruendung }, async () => {
          const userEmail = mcpUserEmail()
          if (!(await isCoCreatorOrOwner(libraryId, userEmail))) {
            throw new Error('Die Freigabe wechseln dürfen Besitzerin und Co-Creators.')
          }
          const library = await requireLibrary(userEmail, libraryId)
          const provider = await requireProvider(userEmail, libraryId)
          const ergebnis = await wechsleFreigabe({ library, userEmail, provider, sourceId, freigabe, bestaetigt: bestaetigt === true })
          return jsonResult(ergebnis)
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
