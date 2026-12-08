/**
 * @fileoverview MCP-Werkzeug `bibliothek_aus_verzeichnis` (ADR 0015, Stufe 2).
 *
 * @description
 * Baut eine Library dieser Instanz aus ihrem Ordner auf — Einstellungen,
 * Vorlagen, Twins, Index — ohne Sprachmodell und ohne Embedding-Aufruf.
 * Vorgabe ist Pruefen. Die Arbeit liegt in
 * `@/lib/library/bibliothek-aus-verzeichnis`.
 *
 * @module mcp
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { AUFBAU_SCHRITTE, bibliothekAusVerzeichnis } from '@/lib/library/bibliothek-aus-verzeichnis'
import { INDEX_SEITE_MAX, INDEX_SEITE_VORGABE } from '@/lib/library/verzeichnis-index'
import { BEGRUENDUNG, mitProtokoll } from './protokoll'
import { FOLDER_ID, LIBRARY_ID, SCOPE_PFAD, errorResult, jsonResult, mcpUserEmail, requireLibrary, requireOwner, resolveScope } from './tool-shared'

export function registerBibliothekAusVerzeichnisTools(server: McpServer): void {
  server.registerTool(
    'bibliothek_aus_verzeichnis',
    {
      title: 'Library aus ihrem Ordner aufbauen',
      description:
        'Baut eine Library dieser Instanz aus ihrem Ordner auf, OHNE Sprachmodell und OHNE Embedding-Aufruf (ADR 0015, Stufe 2). ' +
        'Voraussetzung: die Library ist hier angelegt und mit dem Ordner verbunden (bibliothek_anlegen). schritte in dieser Reihenfolge: ' +
        'einstellungen = .knowledgescout/library.json in die Library (Name, Symbol, Schalter, config; Kennung, Speicher-Verbindung und ' +
        'Geheimnisse dieser Instanz bleiben; Antwort stand fehlt | unlesbar | aktuell | abweichend | uebernommen mit abweichend, ' +
        'geheimnisseBehalten, geheimnisseOhnePlatz, verbindungenAus (eigene Verbindung ohne Geheimnis ausgeschaltet), vektorSammlung (Index-Sammlung bleibt die der Instanz), ' +
        'vektorSammlungDerDatei (andere Sammlung in der Datei, sonst null), fremdeKennung; beim Schreiben ' +
        'uebernimmt die Library die Datei ausdruecklich: library.json traegt danach ihre Kennung, libraryDatei.fremdeUebernommen nennt die alte). ' +
        'medien = Kopien unter .knowledgescout/medien/ (Website-Bilder, Bilder mit Bereich wie aus dem Erfassungs-Wizard) in die Medienablage dieser ' +
        'Instanz unter der eigenen Library (zeilen je pfad: vorhanden | hochzuladen | hochgeladen | nicht-freigegeben | fehler; Kopien interner Dateien bleiben im Ordner), danach Adressen in den Einstellungen ' +
        'auf die eigene Ablage umschreiben und library.json fortschreiben (einstellungen.umgeschrieben, ohneKopie = Adressen einer anderen Library ' +
        'ohne Kopie im Ordner, nichtHochgeladen). Der Schritt index schreibt danach die Adressen im Meta-Dokument jedes aufgebauten Dokuments um ' +
        '(Zeile medien); Twin-Dateien bleiben unveraendert. ' +
        'vorlagen = templates/ in die Datenbank (wie verzeichnis_schreiben vorlagen: "nachziehen"; ueberschreiben: Datei gewinnt auch gegen juengere Datenbank). ' +
        'twins = Twin-Dateien neben den Quellen in die Datenbank (Sync-Engine, Preset import, schreibt nie in den Speicher; folderId | pfad fuer einen Teilbaum). ' +
        'index = je Twin-Familie: die Transformation mit indexed: true im Frontmatter kommt mit den Vektoren aus emb-<anbieter>-<modell>.bin ' +
        '(Modell der Library, kein Ausweichen) in den Index, samt publication_status/published_at/published_by und indexed_at; ' +
        'indexed: false nimmt ein Dokument heraus. Sammeldatei: die Quellen aus _source_files der Twin-Datei werden vorher vermerkt (Zeile quellen), ' +
        'daraus kommen Anhaenge, Folien und Cover; fehlt eine Quelle im Ordner, wird das Dokument nicht aufgebaut; traegt die Twin-Datei kein _media_files, kommt es aus der Sammeldatei (Zeile medienAusSammeldatei, daraus das Cover). stand je Dokument: aktuell | aufzubauen | herauszunehmen | ohne-vermerk | nicht-eindeutig | ' +
        'embedding-fehlt | embedding-veraltet | datei-fehlt | fehler (mit grund); nicht-im-index zaehlt nur. Nachgezogen wird nur, was sich ' +
        'im Ordner geaendert hat. Seitenweise: fileIds oder ab/anzahl, weiterAb = naechste Seite. Twins vor dem Index aufbauen. ' +
        'schreiben: false (Vorgabe) liest nur; schreiben: true nur Owner, mit begruendung.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        schritte: z.array(z.enum(AUFBAU_SCHRITTE)).min(1).describe('Welche Schritte; laufen immer in der Reihenfolge einstellungen, medien, vorlagen, twins, index'),
        schreiben: z.boolean().optional().describe('true = in die Datenbank dieser Instanz schreiben. Vorgabe false (nur pruefen)'),
        ueberschreiben: z.boolean().optional().describe('Nur vorlagen: Datei gewinnt auch, wo die Datenbank juenger ist'),
        folderId: FOLDER_ID,
        pfad: SCOPE_PFAD,
        fileIds: z.array(z.string().min(1)).min(1).max(INDEX_SEITE_MAX).optional()
          .describe('Nur index: nur diese Quellen (Storage-Ids). Nicht zusammen mit ab'),
        ab: z.string().min(1).optional().describe('Nur index: Fortsetzen ab weiterAb der vorigen Antwort'),
        anzahl: z.number().int().min(1).max(INDEX_SEITE_MAX).optional()
          .describe(`Nur index: Dokumente je Aufruf, Vorgabe ${INDEX_SEITE_VORGABE}`),
        begruendung: BEGRUENDUNG.optional().describe('PFLICHT mit schreiben: true — warum aufgebaut wird (Aktions-Protokoll)'),
      },
    },
    async ({ libraryId, schritte, schreiben, ueberschreiben, folderId, pfad, fileIds, ab, anzahl, begruendung }) => {
      try {
        const userEmail = mcpUserEmail()
        if (fileIds && ab) throw new Error('fileIds und ab schliessen sich aus')
        const teilbaum = folderId !== undefined || pfad !== undefined
        if (teilbaum && !schritte.includes('twins')) throw new Error('folderId/pfad gelten nur fuer den Schritt twins')
        if ((fileIds || ab || anzahl) && !schritte.includes('index')) throw new Error('fileIds, ab und anzahl gelten nur fuer den Schritt index')
        if (ueberschreiben !== undefined && !schritte.includes('vorlagen')) throw new Error('ueberschreiben gilt nur fuer den Schritt vorlagen')
        const lauf = async () => {
          const scopeId = teilbaum ? await resolveScope({ userEmail, libraryId, folderId, pfad }) : undefined
          return jsonResult(await bibliothekAusVerzeichnis({
            libraryId, userEmail, schritte, schreiben: schreiben === true, ueberschreiben,
            scope: scopeId ? { folderId: scopeId } : undefined, fileIds, ab, anzahl,
          }))
        }
        if (schreiben !== true) {
          await requireLibrary(userEmail, libraryId)
          return await lauf()
        }
        if (!begruendung) throw new Error('begruendung ist mit schreiben: true Pflicht')
        return await mitProtokoll({ werkzeug: 'bibliothek_aus_verzeichnis', libraryId, akteur: userEmail, begruendung, folderId, pfad }, async () => {
          await requireOwner(userEmail, libraryId)
          return lauf()
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
