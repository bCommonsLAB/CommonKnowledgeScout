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
 * `instanzdaten_importieren` ist das Gegenstueck (`@/lib/library/instanzdaten-import`):
 * nur einfuegen, was in der Ziel-Library fehlt; Vorgabe ist Pruefen.
 *
 * @module mcp
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { INSTANZDATEN_UPLOAD_MAX_BYTES, exportiereInstanzdatenInOrdner } from '@/lib/library/instanzdaten-export'
import { importiereInstanzdaten } from '@/lib/library/instanzdaten-import'
import { resolveItemByPath } from './resolve-folder'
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
        'darueber weniger Bereiche oder scripts/instanzdaten-exportieren.ts. Nur Owner beider Libraries. Gegenstueck: instanzdaten_importieren.',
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

  server.registerTool(
    'instanzdaten_importieren',
    {
      title: 'Instanzdaten in eine Library uebernehmen',
      description:
        'Uebernimmt eine Sicherung aus instanzdaten_exportieren in eine Library DIESER Instanz (ADR 0015, Stufe 2, UC14). ' +
        'Datei: quellLibraryId + dateiPfad (Pfad ab der Wurzel jener Library) oder dateiId; hoechstens 50 MB. Die Datei wird ganz gelesen und ' +
        'abgewiesen, wenn Kopf, Ende-Zeile oder Zeilenzahlen nicht stimmen. bereiche ist Pflicht und muss in der Sicherung stehen. ' +
        'Eingefuegt wird NUR, was in der Ziel-Library fehlt — erkannt am fachlichen Schluessel (mitglied: userEmail; zugangsanfrage: id; ' +
        'stern: fileId+userEmail; kommentar: fileId+authorEmail+createdAt; chat: chatId; frage: queryId; verbrauch: jobId+schritt+herkunft); ' +
        'nichts wird ersetzt oder aktualisiert, ein zweiter Lauf fuegt nichts doppelt ein. Sterne und Kommentare: die Storage-Id der alten ' +
        'Instanz wird ueber die quelle-Zeilen (Pfad) in dieser Library neu aufgeloest; ohne Pfad stand nicht-zuordenbar mit grund. ' +
        'Nie uebernommen: Rolle owner, offene Einladungen (kein Token in der Sicherung — neu einladen). Kennungen in Fragen und Verbrauch ' +
        'bleiben (Verlauf). Antwort: zaehler je art (neu | vorhanden | uebersprungen | nicht-zuordenbar | fehler), zeilen mit grund fuer ' +
        'alles nicht Eingefuegte. schreiben: false (Vorgabe) zeigt nur, was geschaehe. Nur Owner beider Libraries; begruendung Pflicht.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        bereiche: z.array(z.enum(INSTANZ_BEREICHE)).min(1).describe('Was uebernommen wird; mindestens ein Bereich, kein stilles „alles"'),
        quellLibraryId: z.string().min(1).describe('Library, in deren Speicher die Sicherung liegt (darf die Ziel-Library sein)'),
        dateiPfad: z.string().min(1).optional().describe('Pfad der .jsonl-Datei ab der Wurzel der quellLibraryId. Entweder dateiPfad ODER dateiId'),
        dateiId: z.string().min(1).optional().describe('Storage-Id der .jsonl-Datei'),
        schreiben: z.boolean().optional().describe('true = einfuegen. Vorgabe false (nur pruefen)'),
        begruendung: BEGRUENDUNG,
      },
    },
    async ({ libraryId, bereiche, quellLibraryId, dateiPfad, dateiId, schreiben, begruendung }) => {
      try {
        const userEmail = mcpUserEmail()
        return await mitProtokoll({ werkzeug: 'instanzdaten_importieren', libraryId, akteur: userEmail, begruendung }, async () => {
          if ((dateiPfad === undefined) === (dateiId === undefined)) throw new Error('Entweder dateiPfad ODER dateiId angeben')
          await requireOwner(userEmail, libraryId)
          await requireOwner(userEmail, quellLibraryId)
          const quelle = await requireProvider(userEmail, quellLibraryId)
          const id = dateiId ?? (await resolveItemByPath(quelle, dateiPfad as string, 'file', [])).id
          const { blob } = await quelle.getBinary(id)
          if (blob.size > INSTANZDATEN_UPLOAD_MAX_BYTES) {
            throw new Error(`Sicherung ist groesser als ${INSTANZDATEN_UPLOAD_MAX_BYTES / 1024 / 1024} MB — in Teilen exportieren (weniger Bereiche je Datei)`)
          }
          const ziel = await requireProvider(userEmail, libraryId)
          return jsonResult(await importiereInstanzdaten({
            text: await blob.text(), libraryId, bereiche, schreiben: schreiben === true,
            pfadAufloesen: async (pfad) => (await resolveItemByPath(ziel, pfad, 'file', [])).id,
          }))
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
