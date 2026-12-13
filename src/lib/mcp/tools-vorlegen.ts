/**
 * @fileoverview MCP-Werkzeug `transformation_vorlegen` (Weg B, Owner 13.12.2026).
 *
 * @description
 * Nimmt die ROHE Antwort eines Agenten auf eine Vorlage an — dieselben
 * Felder, die sonst der Secretary liefert — und laesst sie durch denselben
 * Job laufen wie jede Transformation: Pruefungen, Bindungen, Kapitel,
 * Titelbild, Frontmatter, Speichern, optional Ingest. Die Logik der
 * Transformation liegt damit nur im Server; der Agent leistet die Denkarbeit.
 *
 * Geprueft wird ZWEIMAL mit derselben Funktion (`pruefeVorgelegteAntwort`):
 * hier vor dem Job (der Agent sieht die Fehlerliste sofort, es entsteht kein
 * Job) und im Job (massgeblich). Kein Sprachmodell des Servers wird gerufen.
 *
 * @module mcp
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { reiheVorgelegteAntwortEin } from '@/lib/external-jobs/vorgelegt/vorgelegt-einreihen'
import { pruefeVorgelegteAntwort } from '@/lib/external-jobs/vorgelegt/vorgelegt-pruefen'
import { erzeugerAus, leseVorgelegteAntwort, pruefeModell } from '@/lib/external-jobs/vorgelegt/vorgelegte-antwort'
import { BEGRUENDUNG, mitProtokoll } from './protokoll'
import { INGEST_INPUT, entscheideIngest } from './ingest-entscheidung'
import { FREIGABE_INPUT, freigabeFuerBrueckenquelle } from './bruecke-freigabe'
import { JOB_HINWEIS } from './tools-erschliessen-shared'
import { LIBRARY_ID, errorResult, jsonResult, mcpUserEmail, requireLibrary, requireProvider } from './tool-shared'
import { VORLEGE_QUELLE } from './tools-vorbereiten'
import { ladeVorlegeGrundlage } from './vorlegen-grundlage'
import { leseAntwortText } from './vorlegen-antwort-lesen'

export function registerVorlegenTool(server: McpServer): void {
  server.registerTool(
    'transformation_vorlegen',
    {
      title: 'Antwort eines Agenten als Transformation vorlegen (SCHREIBT)',
      description:
        'Gegenstück zu transformation_starten für Agenten, die die Antwort auf die Vorlage SELBST erarbeitet haben ' +
        '(vorher transformation_vorbereiten). Der Server ruft KEIN Sprachmodell; er prüft die Antwort und verarbeitet sie ' +
        'wie die Antwort des Secretary (Facetten- und Feld-Bindungen, Kapitel und Verzeichnis aus dem Gerüst, Titelbild-Regeln, ' +
        'Frontmatter, Speichern am Twin, optional Ingest). ANTWORT: { "felder": { … }, "buch"?: { "verzeichnis": [ … ], ' +
        '"zusammenfassungen": { "<schluessel>": { "summary", "keywords" } | { "inhalt": false } } } } — inline (antwort) oder als JSON-Datei in der ' +
        'Library (antwortPfad; spart bei Büchern das Ausschreiben über die Brücke). ABGELEHNT VOR DEM JOB (mit Liste): Felder, ' +
        'nach denen die Vorlage nicht fragt; fehlender oder unzulässiger Block buch (den Weg entscheidet der Server); ' +
        'unbekannte, fehlende oder zu kurze Zusammenfassungen (je Stück eine Zusammenfassung ODER { "inhalt": false } für reine Listen; ' +
        'ein Teil bekommt nur dann eine, wenn ein Bestandteil eine hat); ein Transkript, das sich seit transformation_vorbereiten geändert hat ' +
        '(transkriptFingerabdruck). Eine vorhandene Transformation derselben Vorlage wird ERSETZT. Im Twin steht llm_model: <modell> ' +
        'und generated_by: claude/<name> (Anthropic) bzw. agent/<anbieter>/<name>. Antwortet sofort mit jobId — Status mit job_status ' +
        '(Ereignis vorgelegt_angenommen | vorgelegt_abgelehnt; befunde nennt, was nicht in der Gliederung steht). ' +
        'In der Gliederung (chapters) stehen nur Einträge mit Zusammenfassung; toc bleibt vollständig. SCHREIBT; nur nach Bestätigung.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        ...VORLEGE_QUELLE,
        antwort: z.union([z.string().min(2), z.record(z.string(), z.unknown())]).optional()
          .describe('Die Antwort als Objekt oder JSON-Text. Entweder antwort ODER antwortPfad.'),
        antwortPfad: z.string().min(1).optional()
          .describe('ALTERNATIVE: library-relativer Pfad einer JSON-Datei mit der Antwort (z. B. vom Agenten lokal geschrieben und synchronisiert).'),
        transkriptFingerabdruck: z.string().min(16).describe('transkript.fingerabdruck aus transformation_vorbereiten — belegt, auf welchem Wortlaut die Antwort beruht.'),
        modell: z.string().min(3).describe('Modell, das die Antwort erzeugt hat, als <anbieter>/<name> (z. B. anthropic/claude-haiku-4-5). Bei mehreren: das der Zusammenfassungen.'),
        kurzAnnehmen: z.boolean().optional().describe(
          'Buch: true nimmt Zusammenfassungen unter vier Sätzen als Befund an (wenn der Wortlaut nicht mehr hergibt). Weglassen = ablehnen mit Liste.'),
        ...INGEST_INPUT,
        freigabe: FREIGABE_INPUT,
        begruendung: BEGRUENDUNG,
      },
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async ({ libraryId, sourceId, quellPfad, vorlage, zielsprache, antwort, antwortPfad, transkriptFingerabdruck, modell, kurzAnnehmen, ingest, freigabe, begruendung }) => {
      try {
        return await mitProtokoll({ werkzeug: 'transformation_vorlegen', libraryId, akteur: mcpUserEmail(), begruendung, sourceId }, async () => {
          const userEmail = mcpUserEmail()
          const library = await requireLibrary(userEmail, libraryId)
          const provider = await requireProvider(userEmail, libraryId)
          const modellGeprueft = pruefeModell(modell)
          const g = await ladeVorlegeGrundlage({ library, libraryId, userEmail, provider, sourceId, quellPfad, vorlage, zielsprache })
          if (transkriptFingerabdruck !== g.transkriptFingerabdruck) {
            throw new Error('Das Transkript hat sich seit transformation_vorbereiten geändert (Fingerabdruck weicht ab). Neu vorbereiten und die Antwort am neuen Wortlaut prüfen.')
          }
          const antwortJson = await leseAntwortText(provider, antwort, antwortPfad)
          const pruefung = pruefeVorgelegteAntwort({
            vorlage: g.vorlage, transkript: g.transkript, antwort: leseVorgelegteAntwort(antwortJson), kurzAnnehmen: kurzAnnehmen === true,
          })
          if (pruefung.fehler.length > 0) {
            return jsonResult({ ok: false, abgelehnt: true, fehler: pruefung.fehler, hinweise: pruefung.hinweise, hinweis: 'Kein Job angelegt. Antwort berichtigen und erneut vorlegen.' })
          }
          const ingestEntscheidung = entscheideIngest(ingest)
          const freigabeEntschieden = await freigabeFuerBrueckenquelle(library, g.source.itemId, freigabe)
          const { jobId } = await reiheVorgelegteAntwortEin({
            libraryId, userEmail, source: g.source, template: g.vorlageName, targetLanguage: zielsprache,
            freigabe: freigabeEntschieden, ingest: ingestEntscheidung.ingest,
            extractedText: g.transkript, antwortJson, modell: modellGeprueft, kurzAnnehmen: kurzAnnehmen === true,
          })
          return jsonResult({
            ok: true,
            jobId,
            quelle: g.source.name,
            vorlage: g.vorlageName,
            weg: pruefung.buch ? 'buch' : 'ein_aufruf',
            kapitel: pruefung.buch?.chapters.length ?? null,
            befunde: pruefung.buch?.befunde ?? [],
            hinweise: pruefung.hinweise,
            herkunft: { llm_model: modellGeprueft, generated_by: erzeugerAus(modellGeprueft) },
            ingest: ingestEntscheidung,
            freigabe: freigabeEntschieden,
            hinweis: `${JOB_HINWEIS} Der Job rechnet kein Sprachmodell; job_status zeigt vorgelegt_angenommen und die üblichen Befunde.`,
          })
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
