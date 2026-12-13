/**
 * @fileoverview MCP-Werkzeug `transformation_vorbereiten` (Weg B, Owner 13.12.2026).
 *
 * @description
 * Liest nur. Gibt einem Agenten, der die Denkarbeit einer Transformation
 * selbst leistet, was er dafuer braucht — und nichts, was er lokal hat: Weg,
 * Vorlage, beim Buch Verzeichnis, Anweisungen und Plan. Die Regeln (Weiche,
 * Gerüst, Fenster, Schluessel) rechnet der Server; der Agent uebernimmt sie.
 *
 * @module mcp
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { LIBRARY_ID, errorResult, jsonResult, mcpUserEmail, requireLibrary, requireProvider } from './tool-shared'
import { ladeVorlegeGrundlage } from './vorlegen-grundlage'
import { baueVorbereitung } from './vorbereiten-antwort'
import { findeTranskriptDatei } from './vorlegen-spiegel'

export const VORLEGE_QUELLE = {
  sourceId: z.string().min(1).optional().describe('Storage-Id der Quelldatei'),
  quellPfad: z.string().min(1).optional().describe('ALTERNATIVE: library-relativer Pfad der Quelldatei'),
  vorlage: z.string().min(1).optional().describe('Vorlage; weglassen = Standard-Vorlage der Library'),
  zielsprache: z.string().min(2).max(5).optional().describe('Sprache der Antwort (Default de)'),
}

export function registerVorbereitenTool(server: McpServer): void {
  server.registerTool(
    'transformation_vorbereiten',
    {
      title: 'Transformation im Agenten vorbereiten (liest nur)',
      description:
        'Für Agenten, die eine Transformation SELBST rechnen statt den Server rechnen zu lassen ' +
        '(danach transformation_vorlegen). WAHL DES ANWENDERS: Stapel und Normalfall laufen weiter über ' +
        'transformation_starten; dieser Weg ist für einzelne Werke gedacht. Nur Quellen mit Transkript ' +
        '(PDF, Audio, Video, Office), nicht Markdown/Sammeldateien, nicht Büro-Libraries. ' +
        'ERSTER AUFRUF (ohne verzeichnis, ohne seiten): weg (ein_aufruf | buch, vom Server entschieden wie beim Job), ' +
        'vorlageInhalt (die Vorlage, gegen die zu antworten ist), felder, korrekturhinweis (vom Anwender hinterlegt, verbindlich; sonst null), ' +
        'transkript { zeichen, seiten, fingerabdruck, datei { vorhanden, pfad, stand (gleich | weicht_ab), hinweis } }; ' +
        'beim Buch zusätzlich verzeichnis { vonSeite, bisSeite, text } und anweisungen (geruest, fenster, teile, pruefung); ' +
        'bei einer Buch-Vorlage mit weg ein_aufruf anweisungen { pruefung } für die Durchsicht der chapters. ' +
        'ZWEITER AUFRUF beim Buch (verzeichnis: die gelesenen Einträge): geruest (Seiten je Eintrag, schluessel), ' +
        'plan { stuecke (Wortlaut-Seiten je Schlüssel), teile (aus welchen Schlüsseln), vorspann, erwartet }, befunde ' +
        '(z. B. verworfene Einträge, deren Titel nicht wörtlich im Verzeichnis steht). ' +
        'GLIEDERUNG: Je Stück eine Zusammenfassung ODER { "inhalt": false } (reine Liste: Register, Literatur, Anmerkungen) — ' +
        'am Wortlaut entschieden. In der Gliederung des Dokuments stehen nur Einträge mit Zusammenfassung. ' +
        'WORTLAUT: Gearbeitet wird mit dem TRANSKRIPT, nicht mit dem Original. Zuerst die Datei unter transkript.datei.pfad ' +
        'im lokalen Library-Ordner lesen (Seitenmarker „--- Seite N ---"), nur bei stand „gleich". Fehlt sie, weicht sie ab oder ' +
        'ist der Ordner lokal nicht erreichbar: den Anwender fragen, nicht still ausweichen. Mögliche Antworten: Datei erzeugen ' +
        '(twins_synchronisieren export), seiten: { von, bis } (Wortlaut über die Brücke, höchstens 250.000 Zeichen je Aufruf), ' +
        'das Original lesen oder transformation_starten. Liest nur, kostet nichts.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        ...VORLEGE_QUELLE,
        verzeichnis: z.array(z.object({
          title: z.string(),
          level: z.number().int().min(1).max(3),
          page: z.number().int().positive().nullable(),
          author: z.string().optional(),
        })).min(1).max(600).optional().describe(
          'Buch, zweiter Aufruf: die Einträge des Inhaltsverzeichnisses nach der Anweisung „geruest" ' +
          '(title wörtlich, level 1–3, page laut Verzeichnis oder null, author). Ein Feld „art" aus älteren Fassungen wird ignoriert: ' +
          'Ob ein Eintrag Inhalt hat, entscheidet sich am Wortlaut, nicht am Titel.'),
        seiten: z.object({ von: z.number().int().positive(), bis: z.number().int().positive() }).optional()
          .describe('Wortlaut eines Seitenbereichs des Transkripts holen (statt lokal zu lesen).'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ libraryId, sourceId, quellPfad, vorlage, zielsprache, verzeichnis, seiten }) => {
      try {
        const userEmail = mcpUserEmail()
        const library = await requireLibrary(userEmail, libraryId)
        const provider = await requireProvider(userEmail, libraryId)
        const grundlage = await ladeVorlegeGrundlage({ library, libraryId, userEmail, provider, sourceId, quellPfad, vorlage, zielsprache })
        // Die Spiegel-Datei nur beim ersten Aufruf suchen: Plan und Seitentext brauchen sie nicht.
        const datei = verzeichnis || seiten
          ? undefined
          : await findeTranskriptDatei({ library, provider, source: grundlage.source, transkript: grundlage.transkript })
        return jsonResult(baueVorbereitung(grundlage, { verzeichnis, seiten }, datei))
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
