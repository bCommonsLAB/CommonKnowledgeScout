/**
 * @fileoverview MCP-Werkzeuge `verzeichnis_pruefen` und `verzeichnis_schreiben` (ADR 0015, Stufe 1).
 *
 * @description
 * Die Datei im Library-Ordner ist die Wahrheit. Diese zwei Werkzeuge zeigen
 * und stellen her, was dafuer im Ordner liegen muss: die Library-Datei
 * `.knowledgescout/library.json`, die Vorlagen unter `templates/` und die
 * Twin-Dateien neben den Quellen. Sie sind zugleich der Weg, den Bestand
 * frueherer Libraries ins Verzeichnis zu schreiben, und das „Nachziehen von
 * Hand" (E14) fuer Vorlagen, die ausserhalb geaendert wurden.
 *
 * Die Arbeit liegt in `@/lib/library/verzeichnis-bestand`; das Skript
 * `scripts/verzeichnis-bestand.ts` ruft dieselben Funktionen.
 *
 * @module mcp
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { pruefeAuftrag, pruefeVerzeichnis, schreibeVerzeichnis } from '@/lib/library/verzeichnis-bestand'
import { BEGRUENDUNG, mitProtokoll } from './protokoll'
import { FOLDER_ID, LIBRARY_ID, SCOPE_PFAD, errorResult, jsonResult, mcpUserEmail, requireLibrary, requireOwner, resolveScope } from './tool-shared'

export function registerVerzeichnisTools(server: McpServer): void {
  server.registerTool(
    'verzeichnis_pruefen',
    {
      title: 'Library-Verzeichnis pruefen',
      description:
        'Zeigt, ob im Ordner der Library liegt, was dort die Wahrheit ist (ADR 0015): libraryDatei (.knowledgescout/library.json: ' +
        'fehlt | aktuell | veraltet mit abweichend | unlesbar mit grund), vorlagen (je Vorlage Datei in templates/ gegen Datenbank: ' +
        'gleich | datei-fehlt | nur-datei | datei-neuer | datenbank-neuer | zeit-unbekannt; flowEntitaetenOhneDatei = Wizard-Ablaeufe, ' +
        'die nur in der Datenbank liegen) und twins.exportOffen (true = die Library fuehrte Twins bisher nur in der Datenbank). ' +
        'twinsPruefen: true faehrt zusaetzlich den check-Lauf der Sync-Engine (Preset export) ueber die GANZE Library — teuer, ' +
        'bei grossen Libraries laenger als das Zeitlimit des Clients. vollstaendig fasst zusammen. Liest nur; naechster Schritt: verzeichnis_schreiben.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        twinsPruefen: z.boolean().optional().describe('true = offene Export-Operationen und Fehler der Twins zaehlen (teuer). Vorgabe false'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ libraryId, twinsPruefen }) => {
      try {
        const userEmail = mcpUserEmail()
        await requireLibrary(userEmail, libraryId)
        return jsonResult(await pruefeVerzeichnis({ libraryId, userEmail, twinsPruefen: twinsPruefen === true }))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerTool(
    'verzeichnis_schreiben',
    {
      title: 'Library-Verzeichnis schreiben',
      description:
        'Schreibt ins Verzeichnis der Library bzw. zieht daraus nach (ADR 0015). Mindestens eines angeben: ' +
        'libraryDatei: true schreibt .knowledgescout/library.json (Einstellungen ohne Geheimnisse). ' +
        'vorlagen: "exportieren" schreibt Vorlagen aus der Datenbank nach templates/ (Bestand); "nachziehen" liest geaenderte ' +
        'Dateien aus templates/ in die Datenbank. Geschrieben wird nur die eindeutige Richtung (Datei fehlt bzw. Gegenseite ' +
        'aelter); alles andere steht als uebersprungen mit grund in der Antwort und braucht ueberschreiben: true. ' +
        'vorlagenNamen begrenzt auf einzelne Vorlagen. Nichts wird geloescht. ' +
        'twins: "exportieren" schreibt Twins (Markdown und Bilder) aus der Datenbank neben die Quellen (Sync-Engine, Preset export); ' +
        'mit folderId oder pfad nur ein Teilbaum — bei grossen Libraries noetig, weil der Client nach rund 60 s abbricht. ' +
        'Ein Lauf ueber die ganze Library versucht danach den Abschluss; twins: "abschliessen" macht nur das: frischer check-Lauf, ' +
        'und erst ohne offene Operation und ohne Fehler gilt der Bestand als geschrieben (twins.exportOffen wird false). ' +
        'Nur Owner. Stand vorher: verzeichnis_pruefen.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        libraryDatei: z.boolean().optional().describe('true = .knowledgescout/library.json schreiben'),
        vorlagen: z.enum(['exportieren', 'nachziehen']).optional().describe('exportieren: Datenbank → templates/. nachziehen: templates/ → Datenbank'),
        vorlagenNamen: z.array(z.string().min(1)).min(1).max(100).optional().describe('Nur diese Vorlagen (Gross/Klein egal); nur mit vorlagen'),
        ueberschreiben: z.boolean().optional().describe('Nur mit vorlagen: auch schreiben, wo die Gegenseite juenger ist oder keinen Zeitpunkt traegt'),
        twins: z.enum(['exportieren', 'abschliessen']).optional().describe('exportieren: Twins ins Verzeichnis schreiben. abschliessen: nur pruefen und Bestand als geschrieben vermerken'),
        folderId: FOLDER_ID,
        pfad: SCOPE_PFAD,
        begruendung: BEGRUENDUNG,
      },
    },
    async ({ libraryId, libraryDatei, vorlagen, vorlagenNamen, ueberschreiben, twins, folderId, pfad, begruendung }) => {
      try {
        const userEmail = mcpUserEmail()
        return await mitProtokoll({ werkzeug: 'verzeichnis_schreiben', libraryId, akteur: userEmail, begruendung, folderId, pfad }, async () => {
          await requireOwner(userEmail, libraryId)
          const teilbaum = folderId !== undefined || pfad !== undefined
          const auftrag = {
            libraryId, userEmail, libraryDatei, vorlagen, vorlagenNamen, ueberschreiben, twins,
            // Platzhalter bis zur Aufloesung: die Pruefung braucht nur „Teilbaum ja/nein".
            scope: teilbaum ? { folderId: folderId ?? pfad } : undefined,
          }
          // Vor jedem Storage-Zugriff: ein widerspruechlicher Auftrag schreibt nichts.
          pruefeAuftrag(auftrag)
          const scopeId = teilbaum ? await resolveScope({ userEmail, libraryId, folderId, pfad }) : undefined
          return jsonResult(await schreibeVerzeichnis({ ...auftrag, scope: scopeId ? { folderId: scopeId } : undefined }))
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
