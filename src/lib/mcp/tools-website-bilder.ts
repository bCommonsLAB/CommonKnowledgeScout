/**
 * @fileoverview MCP-Werkzeuge: `bild_veroeffentlichen`, `bilder_auflisten` (B3).
 *
 * @description
 * Schliesst Station 4 des Website-Wegs: Bilder aus dem auth-gegateten
 * Library-Storage (Vorgabe `web/images/`) in den oeffentlichen Blob legen
 * und die anonyme URL zurueckgeben — ohne lokales Skript. Nicht-Bilder
 * werden laut uebersprungen; ein vorhandener Blob wird nur mit
 * `ueberschreiben: true` ersetzt.
 *
 * @module mcp
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { listeWebsiteBilder, websiteBildZiel } from '@/lib/services/website-image-blob'
import { BILDER_ORDNER_VORGABE, veroeffentlicheWebsiteBilder } from './website-bilder-veroeffentlichen'
import { BEGRUENDUNG, mitProtokoll } from './protokoll'
import { LIBRARY_ID, errorResult, jsonResult, mcpUserEmail, requireLibrary, requireProvider } from './tool-shared'

export function registerWebsiteBilderTools(server: McpServer): void {
  server.registerTool(
    'bild_veroeffentlichen',
    {
      title: 'Website-Bilder in den oeffentlichen Blob legen (SCHREIBT)',
      description:
        'Kopiert Bilder aus dem Library-Storage in den anonym lesbaren Blob ' +
        '(<libraryId>/website/images/<dateiname>) und gibt die URLs zurueck, die in hero_image und ' +
        'Sektions-Bildern stehen muessen. Ohne Angabe alle Bilddateien aus `web/images/`; `quellPfad` ' +
        'fuer eine Datei, `ordnerPfad` fuer einen anderen Ordner. Nicht-Bilder (HTML, PDF) werden ' +
        'laut uebersprungen, Dateien ueber 6 MB abgewiesen. Ein vorhandener Blob bleibt, bis ' +
        '`ueberschreiben: true` gesetzt ist. Jedes abgelegte Bild liegt danach auch als Kopie unter ' +
        '.knowledgescout/medien/website/images/ (Zeile verzeichnis; ADR 0015). Nur nach Bestaetigung durch den Menschen.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        quellPfad: z.string().min(1).optional().describe('Eine Bilddatei, library-relativ'),
        ordnerPfad: z.string().min(1).optional().describe(`Ordner mit Bildern (Vorgabe ${BILDER_ORDNER_VORGABE})`),
        ueberschreiben: z.boolean().optional().describe('true = vorhandene Blobs ersetzen (Vorgabe false)'),
        begruendung: BEGRUENDUNG,
      },
    },
    async ({ libraryId, quellPfad, ordnerPfad, ueberschreiben, begruendung }) => {
      try {
        return await mitProtokoll(
          { werkzeug: 'bild_veroeffentlichen', libraryId, akteur: mcpUserEmail(), begruendung, pfad: quellPfad ?? ordnerPfad ?? BILDER_ORDNER_VORGABE },
          async () => {
            const userEmail = mcpUserEmail()
            await requireLibrary(userEmail, libraryId)
            const provider = await requireProvider(userEmail, libraryId)
            const ergebnis = await veroeffentlicheWebsiteBilder({
              userEmail, libraryId, provider, quellPfad, ordnerPfad, ueberschreiben: ueberschreiben === true,
            })
            return jsonResult({
              ...ergebnis,
              hinweis: 'Die URLs in hero_image bzw. ![alt](url) der Seiten eintragen und mit dokument_publizieren neu publizieren.',
            })
          },
        )
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerTool(
    'bilder_auflisten',
    {
      title: 'Website-Bilder im Blob auflisten (liest nur)',
      description:
        'Listet die im oeffentlichen Blob liegenden Website-Bilder der Library mit URL und Groesse — ' +
        'die Kandidaten fuer hero_image und Sektions-Bilder. Liest nur.',
      inputSchema: { libraryId: LIBRARY_ID },
    },
    async ({ libraryId }) => {
      try {
        await requireLibrary(mcpUserEmail(), libraryId)
        const bilder = await listeWebsiteBilder(websiteBildZiel(libraryId))
        return jsonResult({ anzahl: bilder.length, bilder })
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
