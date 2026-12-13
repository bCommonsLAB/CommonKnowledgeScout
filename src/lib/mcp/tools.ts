/**
 * @fileoverview Werkzeuge der MCP-Bruecke (Welle 5) — duenn ueber den Services.
 *
 * @description
 * Lese-/Sync-Werkzeuge aus dem Testszenario
 * (`docs/concepts/welle-5-mcp-testszenario.md` §2): Bibliotheken auflisten,
 * Coverage lesen/scannen, Engine pruefen/synchronisieren; dazu die
 * Umzugs-Werkzeuge aus `tools-umzug.ts` (Welle 0e). Jedes Werkzeug ruft
 * DIESELBEN Funktionen wie die API-Routen — kein drittes Pruefsystem, keine
 * neuen Schreibpfade. Bewusst NICHT dabei: loeschen (Ausbaustufe; solange in
 * einen Klaer-Ordner verschieben), verifizieren (bleibt Mensch, F4).
 * @module mcp
 */

import { z } from 'zod'
import { BEGRUENDUNG, mitProtokoll } from './protokoll'
import { registerProtokollTool } from './tools-protokoll'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { scanneUndSpeichere } from '@/lib/agent-view/scan-speichern'
import { getCoverageReport } from '@/lib/repositories/agent-view-coverage-repo'
import { archivpflegeAktiv } from './archivpflege'
import { BUERO_SPEICHERTYP } from './geraete-werkzeuge'
import { LibraryService } from '@/lib/services/library-service'
import { runLibrarySync } from '@/lib/shadow-twin/sync-engine/run-library-sync'
import { findeKnoten } from '@/lib/agent-view/teilbaum'
import { summarizeCoverageReport } from './coverage-view'
import { summarizeSyncReport } from './sync-view'
import {
  ERZWINGEN,
  FOLDER_ID,
  LIBRARY_ID,
  SCOPE_PFAD,
  errorResult,
  jsonResult,
  mcpUserEmail,
  requireLibrary,
  resolveScope,
} from './tool-shared'
import { registerErschliessenTools } from './tools-erschliessen'
import { registerTransformationTool } from './tools-transformation'
import { registerVorbereitenTool } from './tools-vorbereiten'
import { registerVorlegenTool } from './tools-vorlegen'
import { registerKorrekturTools } from './tools-korrekturen'
import { registerTranskriptKorrigierenTool } from './tools-transkript-korrigieren'
import { registerJobTools } from './tools-jobs'
import { registerBatchBilanzTool } from './tools-batch-bilanz'
import { registerBestandTools } from './tools-bestand'
import { registerIndexTools } from './tools-index'
import { registerBatchNeustartTool } from './tools-batch-neustart'
import { registerKonfigurationTools } from './tools-konfiguration'
import { registerMessenTools } from './tools-messen'
import { registerFragenLogTools } from './tools-fragen-log'
import { registerVerbrauchTools } from './tools-verbrauch'
import { registerSammeldateiTools } from './tools-sammeldatei'
import { registerWebseiteTool } from './tools-webseite'
import { registerSeiteLesenTool } from './tools-seite-lesen'
import { registerPlaylistTool } from './tools-playlist'
import { registerVideoAnmeldungTool } from './tools-video-anmeldung'
import { registerArtefaktTool } from './tools-artefakt'
import { registerBibliothekTools } from './tools-bibliothek'
import { registerAdresseTools } from './tools-adresse'
import { registerQuelleSuchenTool } from './tools-quelle-suchen'
import { bestimmeSlugs } from '@/lib/library-adresse/slug'
import { registerJobAufraeumenTool } from './tools-jobs-aufraeumen'
import { registerJobAbbrechenTool } from './tools-job-abbrechen'
import { registerTeppichTool } from './tools-teppich'
import { registerInfoTool } from './tools-info'
import { registerSichtenTools } from './tools-sichten'
import { registerAenderungenTools } from './tools-aenderungen'
import { registerSitzungenTool } from './tools-sitzungen'
import { registerSitzungenAuflistenTool } from './tools-sitzungen-auflisten'
import { registerSitzungenRegisterTools } from './tools-sitzungen-register'
import { registerSitzungenImportTool } from './tools-sitzungen-import'
import { registerSitzungAbschliessenTool } from './tools-sitzung-abschliessen'
import { registerSitzungEintragenTool } from './tools-sitzung-eintragen'
import { registerStandTool } from './tools-stand'
import { registerThemenTool } from './tools-themen'
import { registerOrdnerTools } from './tools-ordner'
import { registerUmzugTools } from './tools-umzug'
import { registerUebergebenTool } from './tools-uebergeben'
import { registerStorageTools } from './storage'
import { registerVorlagenTool } from './tools-vorlagen'
import { registerVorlageTextTools } from './tools-vorlage-text'
import { registerInstanzdatenTools } from './tools-instanzdaten'
import { registerVerzeichnisTools } from './tools-verzeichnis'
import { registerBibliothekAusVerzeichnisTools } from './tools-bibliothek-aus-verzeichnis'
import { registerWebsitePublizierenTools } from './tools-website-publizieren'
import { registerDokumentUebersetzenTool } from './tools-dokument-uebersetzen'
import { registerBibliothekTexteUebersetzenTool } from './tools-bibliothek-texte-uebersetzen'
import { registerUebersetzungKorrigierenTools } from './tools-uebersetzung-korrigieren'
import { registerWebsiteFelderTool } from './tools-website-felder'
import { registerFreigabeTools } from './tools-freigabe'
import { registerWebsitePruefenTool } from './tools-website-pruefen'
import { registerWebsiteBilderTools } from './tools-website-bilder'
import { registerWebsiteVeroeffentlichungTools } from './tools-website-veroeffentlichung'

/** Registriert alle Werkzeuge der Bruecke auf dem MCP-Server. */
export function registerKnowledgeScoutTools(server: McpServer): void {
  registerUmzugTools(server)
  // Wunschliste 8, W8-3: Quelle samt Familie an eine andere Library uebergeben.
  registerUebergebenTool(server)
  registerOrdnerTools(server)
  registerStorageTools(server)
  registerErschliessenTools(server)
  registerTransformationTool(server)
  registerVorbereitenTool(server)
  registerVorlegenTool(server)
  registerKorrekturTools(server)
  registerTranskriptKorrigierenTool(server)
  registerVorlagenTool(server)
  registerVorlageTextTools(server)
  registerWebsitePublizierenTools(server)
  registerDokumentUebersetzenTool(server)
  registerBibliothekTexteUebersetzenTool(server)
  registerUebersetzungKorrigierenTools(server)
  registerWebsiteFelderTool(server)
  // E16, Welle F4: Freigabe einer Datei wechseln.
  registerFreigabeTools(server)
  registerWebsitePruefenTool(server)
  registerWebsiteBilderTools(server)
  registerWebsiteVeroeffentlichungTools(server)
  registerJobTools(server)
  registerJobAufraeumenTool(server)
  registerJobAbbrechenTool(server)
  // Plan teppich-der-dokumente, T1: feste Plaetze des Teppichs als Job.
  registerTeppichTool(server)
  // Welle A (Library-Betrieb): Index-Seite und Batches sichtbar machen, lesend.
  registerBestandTools(server)
  registerBatchBilanzTool(server)
  // Welle C (Library-Betrieb): Index folgt dem Twin.
  registerIndexTools(server)
  registerBatchNeustartTool(server)
  // Welle D (Library-Betrieb): Konfiguration ist Vertrag.
  registerKonfigurationTools(server)
  // Welle F (Library-Betrieb): Messen vor Aendern.
  registerMessenTools(server)
  // Verwaltungssicht Fragen & Antworten: Cache verwerfen statt loeschen.
  registerFragenLogTools(server)
  // Welle K1 (Kosten einer Library): Messwerte der Erschliessung aus dem Secretary lesen.
  registerVerbrauchTools(server)
  // Welle E (Veranstaltungen): Einheiten bilden und Abhaengige finden.
  registerSammeldateiTools(server)
  registerWebseiteTool(server)
  registerSeiteLesenTool(server)
  registerPlaylistTool(server)
  registerVideoAnmeldungTool(server)
  // Welle G: Artefakte ohne Spiegel lesen.
  registerArtefaktTool(server)
  // Wunschliste 8, W8-2: Quelle ueber alle eigenen Libraries finden.
  registerQuelleSuchenTool(server)
  // Handover Library-Anlage (08.10.): Library anlegen, Speicher pruefen, Vorlagen uebernehmen.
  registerBibliothekTools(server)
  // Wunschliste 8 (G1): Adress-Slug je Library fuer [[@<slug>/<pfad>]].
  registerAdresseTools(server)
  registerSichtenTools(server)
  registerAenderungenTools(server)
  // S1 (Plan sitzungen-sichten-und-befunde): Block „Sitzungen" je BERICHT.md.
  registerSitzungenTool(server)
  // R1 (Plan sitzungen-register): Sitzungs-Register melden, auflisten, pflegen.
  registerSitzungenRegisterTools(server)
  registerSitzungenAuflistenTool(server)
  // R2: Einmal-Import der Arbeitsliste.
  registerSitzungenImportTool(server)
  // R4: Sitzung abschliessen (Beleg, Register, Notiz-Job; Folgeaufruf fuer den Skill).
  registerSitzungAbschliessenTool(server)
  // R4b: der Folgeaufruf — eine Sitzung ohne Scan in Block und Chronik eintragen.
  registerSitzungEintragenTool(server)
  registerStandTool(server)
  registerThemenTool(server)
  registerProtokollTool(server)
  // ADR 0015, Stufe 1: Library-Datei, Vorlagen und Twins im Verzeichnis pruefen und schreiben.
  registerVerzeichnisTools(server)
  registerBibliothekAusVerzeichnisTools(server)
  // ADR 0015, UC14: Instanzdaten einer Library bewusst sichern (E16).
  registerInstanzdatenTools(server)
  registerInfoTool(server)
  server.registerTool(
    'bibliotheken_auflisten',
    {
      title: 'Bibliotheken auflisten',
      description:
        'Listet die KnowledgeScout-Libraries des Users (Id + Name + archivpflege + Adress-Slug). archivpflege=false: ' +
        'die Library fuehrt keine Archiv-Konventionen — stand_setzen, themen_setzen, ' +
        'erschliessung_block_schreiben, sitzungen_block_schreiben und sichten_regenerieren sind dort gesperrt. slug ist der Teil von ' +
        '[[@<slug>/<pfad>]], mit dem Dokumente auf diese Library verweisen; slugHerkunft gesetzt | ' +
        'veroeffentlicht | abgeleitet (abgeleitet = aus dem Namen, aendert sich mit ihm — stabil machen mit ' +
        'adresse_setzen); slug null = Konflikt, Grund in slugKonflikt. dateienLiegen web | helfer: bei helfer (Buero-Library) ' +
        'liegen die Dateien auf den Rechnern der Helfer; Speicher-Werkzeuge laufen dann ueber ein verbundenes Geraet (bruecke_info). Liest nur.',
      annotations: { readOnlyHint: true },
    },
    async () => {
      try {
        const libraries = await LibraryService.getInstance().getUserLibraries(mcpUserEmail())
        // Wunschliste 8 (G1): Slugs ueber die GANZE Liste bestimmen — Kollisionen
        // zwischen eigenen Libraries werden benannt, nicht still nummeriert.
        const slugs = new Map(bestimmeSlugs(libraries).map((eintrag) => [eintrag.libraryId, eintrag]))
        return jsonResult(libraries.map((library) => {
          const eintrag = slugs.get(library.id)
          return {
            id: library.id,
            name: library.label,
            archivpflege: archivpflegeAktiv(library),
            slug: eintrag?.slug ?? null,
            slugHerkunft: eintrag?.herkunft ?? null,
            // Welle H6: helfer = Dateien bei den Helfern (Buero-Library); manche Werkzeuge laufen dann auf einem Geraet.
            dateienLiegen: library.type === BUERO_SPEICHERTYP ? 'helfer' : 'web',
            ...(eintrag?.konflikt ? { slugKonflikt: eintrag.konflikt } : {}),
            ...(eintrag && eintrag.frueher.length > 0 ? { frueherSlugs: eintrag.frueher } : {}),
          }
        }))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerTool(
    'abdeckung_lesen',
    {
      title: 'Coverage lesen',
      description:
        'IMMER ZUERST verwenden: liest den GESPEICHERTEN Coverage-Report (Befunde, Twin-Familien, ' +
        'Ordnerliste mit folderIds) — antwortet sofort, ohne den Storage anzufassen. Optional auf ' +
        'einen library-relativen Pfad gefiltert. Die gelieferten folderIds sind der Schluessel fuer ' +
        'Teilbaum-Scans/-Checks. Neu gerechnet wird nur mit abdeckung_scannen (explizit). Liest nur.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        pfad: z.string().optional().describe('Library-relativer Ordnerpfad, z. B. "6. bCommonsLab prototyping/25.01 Common Secretary"'),
        akteur: z.enum(['mensch', 'cowork', 'knowledgescout']).optional()
          .describe('Nur Befunde dieses Akteurs („was ist meine Arbeit?“)'),
        zyklusSchritt: z.number().int().min(1).max(4).optional()
          .describe('Nur Befunde dieses Zyklus-Schritts (1-4)'),
        nurZaehler: z.boolean().optional()
          .describe('Nur Zaehler + Ordnerliste liefern (Befund-/Familienlisten leer) — fuer grosse Reports'),
        maxBefunde: z.number().int().min(1).max(1000).optional(),
        maxFamilien: z.number().int().min(1).max(1000).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ libraryId, pfad, akteur, zyklusSchritt, nurZaehler, maxBefunde, maxFamilien }) => {
      try {
        const library = await requireLibrary(mcpUserEmail(), libraryId)
        const stored = await getCoverageReport(libraryId)
        if (!stored) {
          return jsonResult({
            status: 'noch_nie_gescannt',
            hinweis: 'Es gibt keinen Coverage-Report — zuerst abdeckung_scannen ausfuehren.',
          })
        }
        return jsonResult(
          summarizeCoverageReport({
            report: stored.report,
            generatedAt: stored.generatedAt,
            storedGapsTruncated: stored.gapsTruncated,
            totalGaps: stored.totalGaps,
            delta: stored.delta ?? null,
            deltaHinweis: stored.deltaHinweis ?? null,
            pathPrefix: pfad ?? null,
            akteur: akteur ?? null,
            zyklusSchritt: zyklusSchritt ?? null,
            nurZaehler: nurZaehler === true,
            themenVokabular: library.config?.agentView?.themen ?? null,
            maxGaps: maxBefunde,
            maxFamilies: maxFamilien,
          }),
        )
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerTool(
    'abdeckung_scannen',
    {
      title: 'Coverage neu scannen',
      description:
        'Expliziter Coverage-Scan — berechnet Befunde und Twin-Familien neu und speichert den ' +
        'wegwerfbaren Report. TEUER: ein Storage-API-Call pro Ordner, und der MCP-Client bricht ' +
        'Aufrufe nach ~60 Sekunden ab. Deshalb IMMER auf einen Teilbaum begrenzen — per folderId ' +
        'ODER per pfad (braucht keinen Report). Der grosse Erst-Scan einer Library gehoert in die ' +
        'KS-Oberflaeche (Agentensicht → „Neu scannen"). Ein Teilbaum-Scan MERGED in den gespeicherten ' +
        'Voll-Report (die Gesamtsicht bleibt vollstaendig); ist der Merge nicht beweisbar, ersetzt der ' +
        'Teil-Report ihn und inVollReportGemergt=false nennt den Grund. Schreibt NUR den Report-Cache. ' +
        'Der Engine-Check darin liest nur Twin-Familien, die sich geaendert haben ' +
        '(totalsLibraryWeit.engineCheck: gelesen vs. wiederverwendet; erzwingen=true liest alles). ' +
        'Die ANTWORT ist so weit wie die Frage: Bei folderId/pfad beschreibt sie NUR diesen Teilbaum ' +
        '(antwortFuerTeilbaum nennt ihn) — die Gesamtsicht bleibt im gespeicherten Report erhalten.',
      inputSchema: { libraryId: LIBRARY_ID, folderId: FOLDER_ID, pfad: SCOPE_PFAD, erzwingen: ERZWINGEN },
    },
    async ({ libraryId, folderId, pfad, erzwingen }) => {
      try {
        const userEmail = mcpUserEmail()
        const library = await requireLibrary(userEmail, libraryId)
        const scope = await resolveScope({ userEmail, libraryId, folderId, pfad })
        // W8-Nachzug: derselbe Weg wie der Knopf in der Agentensicht — ein
        // Teilbaum-Scan MERGED in den gespeicherten Voll-Report, statt ihn zu
        // ersetzen. Vorher liess ein MCP-Teilbaum-Scan die Werkbank mit einem
        // einzigen Vorhaben zurueck (Live-Befund 24.08.2026).
        const { stored, merged, mergeHinweis } = await scanneUndSpeichere({
          libraryId, userEmail, folderId: scope ?? null,
          // Bei pfad-Aufruf kennt der Report seinen library-relativen Scope —
          // damit koennen spaetere library-relative Filter abgebildet werden.
          scopePath: pfad ?? null,
          erzwingen: erzwingen ?? false,
        })
        // Antwort auf den GESCANNTEN Teilbaum begrenzen (Cowork-Befund
        // 27.08.2026): Der Scan merged in den Voll-Report — ohne Prefix fasste
        // er danach die ganze Library zusammen (~180.000 Zeichen), obwohl der
        // Aufrufer einen Ordner gescannt hatte. Der Merge bleibt, nur die
        // ANTWORT ist so weit wie die Frage.
        const teilbaumPfad = pfad ?? (scope == null ? null : findeKnoten(stored.report.tree, scope)?.path ?? null)
        return jsonResult({
          ...summarizeCoverageReport({
            report: stored.report,
            generatedAt: stored.generatedAt,
            storedGapsTruncated: stored.gapsTruncated,
            totalGaps: stored.totalGaps,
            delta: stored.delta ?? null,
            deltaHinweis: stored.deltaHinweis ?? null,
            themenVokabular: library.config?.agentView?.themen ?? null,
            pathPrefix: teilbaumPfad ?? undefined,
          }),
          /** Worauf sich diese Antwort bezieht; null = ganze Library. */
          antwortFuerTeilbaum: teilbaumPfad,
          /** true = in den Voll-Report gemergt; false + Hinweis = ersetzt (benannt). */
          inVollReportGemergt: merged,
          mergeHinweis,
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerTool(
    'twins_pruefen',
    {
      title: 'Twins pruefen (check)',
      description:
        'Sync-Engine im check-Modus: Konflikte, Alt-Namen, fehlende Spiegel, Pipeline-Bedarf — ' +
        'als Plan-Vorschau. Es werden keine Artefakte geschrieben, aber es ist ein LIVE-Lauf ' +
        'gegen den Storage: das Ordner-Listing wird IMMER frisch geholt. Nur Quellen, deren ' +
        'Twin-Familie sich seit dem letzten Check nachweislich nicht geaendert hat, uebernehmen ' +
        'ihre letzte Zeile (zaehler.wiederverwendet vs. zaehler.gelesen; erzwingen=true umgeht das). ' +
        'Der MCP-Client bricht nach ~60 Sekunden ab: IMMER auf einen Teilbaum begrenzen — per ' +
        'folderId ODER per pfad (braucht keinen Report).',
      inputSchema: { libraryId: LIBRARY_ID, folderId: FOLDER_ID, pfad: SCOPE_PFAD, erzwingen: ERZWINGEN },
      annotations: { readOnlyHint: true },
    },
    async ({ libraryId, folderId, pfad, erzwingen }) => {
      try {
        const userEmail = mcpUserEmail()
        await requireLibrary(userEmail, libraryId)
        const scope = await resolveScope({ userEmail, libraryId, folderId, pfad })
        const report = await runLibrarySync({
          libraryId, userEmail, mode: 'check', preset: 'repair',
          scope: scope ? { folderId: scope } : {},
          erzwingen: erzwingen ?? false,
        })
        return jsonResult(summarizeSyncReport(report))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerTool(
    'twins_synchronisieren',
    {
      title: 'Twins synchronisieren (SCHREIBT)',
      description:
        'Sync-Engine im repair-Modus mit Preset: "import" = Handkorrekturen aus dem Spiegel nach ' +
        'MongoDB uebernehmen (bei Konflikten IMMER zuerst), "repair" = beide Seiten konsistent ' +
        'machen, "export" = Spiegel aus MongoDB regenerieren. SCHREIBT in MongoDB und Storage — ' +
        'nur nach Bestaetigung durch den Menschen ausfuehren (Testszenario Checkpoint 3).',
      inputSchema: {
        libraryId: LIBRARY_ID,
        preset: z.enum(['repair', 'import', 'export']).describe('Welcher Knopf gedrueckt wird'),
        folderId: FOLDER_ID,
        pfad: SCOPE_PFAD,
        begruendung: BEGRUENDUNG,
      },
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async ({ libraryId, preset, folderId, pfad , begruendung }) => {
      try {
        return await mitProtokoll({ werkzeug: 'twins_synchronisieren', libraryId, akteur: mcpUserEmail(), begruendung, folderId }, async () => {
          const userEmail = mcpUserEmail()
          await requireLibrary(userEmail, libraryId)
          const scope = await resolveScope({ userEmail, libraryId, folderId, pfad })
          const report = await runLibrarySync({
            libraryId, userEmail, mode: 'repair', preset,
            scope: scope ? { folderId: scope } : {},
          })
          return jsonResult(summarizeSyncReport(report))
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
