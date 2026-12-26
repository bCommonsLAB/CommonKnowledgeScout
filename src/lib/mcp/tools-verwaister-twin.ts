/**
 * @fileoverview MCP-Werkzeug `verwaisten_twin_loeschen`.
 *
 * Wird eine Quelle ausserhalb von KnowledgeScout entfernt, bleibt ihr Twin
 * bewusst stehen (Befund `quelle_verschwunden`): Die Datei kann zurueckkommen.
 * Soll der gespeicherte Text weg, geschieht das hier — einzeln, ueber die
 * sourceId und mit Begruendung.
 *
 * @module mcp
 */
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { loescheVerwaistenTwin } from '@/lib/quelle-loeschen/verwaister-twin'
import { AUSSERHALB, MITLOESCHEN } from './mitloeschen'
import { BEGRUENDUNG, mitProtokoll } from './protokoll'
import { LIBRARY_ID, errorResult, jsonResult, mcpUserEmail, requireLibrary, requireProvider } from './tool-shared'

export function registerVerwaisterTwinTool(server: McpServer): void {
  server.registerTool(
    'verwaisten_twin_loeschen',
    {
      title: 'Verwaisten Twin endgueltig loeschen (SCHREIBT)',
      description:
        'Loescht zu EINER sourceId, deren Quelle nicht mehr im Speicher liegt (Befund quelle_verschwunden), alles, was ' +
        'KnowledgeScout noch hat: Transkript und Transformationen, Index-Eintrag samt Vektoren, Medien, den ' +
        'Twin-Ordner und den Text in frueheren Auftraegen (die Auftraege bleiben). Geht auch ohne Twin, wenn nur noch ' +
        'Auftraege da sind, z. B. unter der alten Kennung vor einem Umzug (job_status). Nicht umkehrbar. Lehnt ab, solange die Quelle noch im Speicher liegt (dafuer: loeschen) oder der ' +
        'Speicher nicht eindeutig antwortet. Erst nurVorschau: true, dem Menschen zeigen, dann nach Bestaetigung loeschen. ' +
        'uebrig nennt, was nicht entfernt werden konnte; ein zweiter Aufruf versucht es erneut. Weitere Spuren (weitere in der ' +
        'Vorschau, z. B. gespeicherte Antworten) bleiben ohne mitloeschen stehen.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        sourceId: z.string().min(1).describe('sourceId des Twins (targetId aus dem Befund quelle_verschwunden)'),
        nurVorschau: z.boolean().optional().describe('true = nur zeigen, was geloescht wuerde (Vorgabe false)'),
        mitloeschen: MITLOESCHEN,
        begruendung: BEGRUENDUNG,
      },
    },
    async ({ libraryId, sourceId, nurVorschau, mitloeschen, begruendung }) => {
      try {
        const kopf = {
          werkzeug: 'verwaisten_twin_loeschen', libraryId, akteur: mcpUserEmail(), begruendung, sourceId,
          ...(nurVorschau ? { modus: 'vorschau' as const } : {}),
        }
        return await mitProtokoll(kopf, async () => {
          const userEmail = mcpUserEmail()
          const library = await requireLibrary(userEmail, libraryId)
          const provider = await requireProvider(userEmail, libraryId)
          const ergebnis = await loescheVerwaistenTwin({ library, userEmail, provider, sourceId, nurVorschau: nurVorschau === true, mitloeschen })
          return jsonResult({ sourceId, ...(ergebnis.vorschau ? {} : { vollstaendig: ergebnis.uebrig.length === 0 }), ...ergebnis, ausserhalb: AUSSERHALB })
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
