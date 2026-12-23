/**
 * @fileoverview MCP-Werkzeug: `seite_pruefen` (B5). Liest nur.
 *
 * @description
 * Liefert Menue, Fusszeile und je Seite die geparsten Sektionen samt
 * Befunden — aus den publizierten website-Docs, nicht aus dem Storage.
 * Was hier ohne Fehler ist, rendert die Landingpage; was hier fehlt, ist
 * noch nicht publiziert (dokument_publizieren).
 *
 * @module mcp
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { pruefeWebsiteSeiten } from './website-seite-pruefen'
import { LIBRARY_ID, errorResult, jsonResult, mcpUserEmail, requireLibrary } from './tool-shared'

export function registerWebsitePruefenTool(server: McpServer): void {
  server.registerTool(
    'seite_pruefen',
    {
      title: 'Website einer Library pruefen (liest nur)',
      description:
        'Die Vorschau ohne Browser: listet die publizierten website-Docs als Menue (menu_order, ' +
        'menu_area), nennt Startseite, Footer-Links und Footer-Doc und zeigt je Seite die geparsten ' +
        'Sektionen (layout, bg, Bild; je Seite heroTon, wenn hero_tone gesetzt ist; bei layout=story die Zahl der Beispielfragen, der Facettenfilter filter="…", n des Blocks popular, kartenDarstellung cards=column|inline und regelsatz rules=<name>, bei Kachel-Bloecken die Zahl der Kacheln; layout=topics = Themenuebersicht, braucht eine Story-Sektion) mit Befunden — ungueltige Marker, rules ohne Regelsatz in der Library, fehlendes Markdown, nicht ' +
        'anonym ladbare Bilder, tote ?site=-Links, fehlender menu_order, ungueltiger oder wirkungsloser hero_tone, banner_sort stars ohne ' +
        'starCountsPublic (Banner bliebe leer). Dazu die Veroeffentlichung (isPublic, slug, siteEnabled, ' +
        'starCountsPublic) und die Adresse der Seite. linkSicht (BR8): ob die Website ueber den Link sichtbar ist (wirkung ' +
        'wirksam|aus|oeffentlich|ohne_website|mit_passwort) und, wenn sie wirkt, je Seite, was Besucher ohne Teilnahme NICHT sehen ' +
        '(Fragen- und Themen-Sektion als Hinweis, Banner, Wege in Galerie, Dokument oder Story). Liest nur.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        fileId: z.string().min(1).optional().describe('Nur diese Seite (Storage-Id der Quelle)'),
      },
    },
    async ({ libraryId, fileId }) => {
      try {
        const library = await requireLibrary(mcpUserEmail(), libraryId)
        return jsonResult(await pruefeWebsiteSeiten({ library, fileId }))
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
