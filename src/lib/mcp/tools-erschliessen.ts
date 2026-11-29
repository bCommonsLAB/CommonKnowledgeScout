/**
 * @fileoverview MCP-Werkzeug `quelle_erschliessen` (Welle 5, Stufe 2; Welle B).
 *
 * @description
 * Inhalts-Motor im Anstossen-und-Nachsehen-Muster — die Jobs laufen laenger
 * als das ~60s-Client-Limit, deshalb kommt sofort eine jobId zurueck und
 * `job_status` schaut nach:
 *
 * - Audio/Video (Transkript, mit Template auch Transformation+Ingest) UND —
 *   seit A1 — PDF/Office ueber die Job-Form der Pipeline-Route (upload-frei,
 *   der Worker laedt das Binary selbst).
 * - Welle B (Owner 08.10.2026): Bei Audio sind ZWEI Wege unterscheidbar —
 *   mit Sprecher-Erkennung (Sprecher-Modell) oder ganz ohne, dann prueft der
 *   Mensch das Transkript im Reiter „Korrektur". Je Quelle sagt die Antwort,
 *   welcher Weg gilt und woher die Entscheidung kommt (`erschliessen-wege.ts`).
 *   Kontext und Begriffe (P3a) gehen wie im Pipeline-Sheet mit.
 * - `sourceIds` als Stapel (C3): eine Job-Zeile je Quelle, Fehler einzeln.
 * - `transformation_starten`: eigene Datei `tools-transformation.ts`;
 *   Job-Beobachtung: `tools-jobs.ts`.
 *
 * @module mcp
 */

import { z } from 'zod'
import { BEGRUENDUNG, mitProtokoll } from './protokoll'
import { entscheideErzwingen } from './alt-format-erkennung'
import { getShadowTwinsBySourceIds } from '@/lib/repositories/shadow-twin-repo'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { SEITENBILDER, documentMediaKindFromName, enqueueSourceDocumentJob } from '@/lib/external-jobs/enqueue-document-job'
import { enqueueSourceImageJob } from '@/lib/external-jobs/enqueue-image-job'
import { enqueueSourceTranscribeJob } from '@/lib/external-jobs/enqueue-secretary-job'
import { getFileKind } from '@/lib/shadow-twin/file-kind'
import { audioOptionenAusEingabe, bestimmeAudioWeg, fasseWegeZusammen, type AudioWeg } from './erschliessen-wege'
import { INGEST_INPUT, entscheideIngest, pruefeIngestMitVorlage } from './ingest-entscheidung'
import { JOB_HINWEIS, modellHinweis, runForSources, standardLlmModell, standardTemplate } from './tools-erschliessen-shared'
import { SOURCE_INPUTS, TRANSFORM_INPUTS } from './tools-transformation'
import { LIBRARY_ID, errorResult, jsonResult, mcpUserEmail, requireLibrary, requireProvider } from './tool-shared'

/** Registriert `quelle_erschliessen` (siehe Datei-Kommentar). */
export function registerErschliessenTools(server: McpServer): void {
  server.registerTool(
    'quelle_erschliessen',
    {
      title: 'Quelle erschliessen (SCHREIBT, langlaufend)',
      description:
        'Startet die Pipeline fuer Quellen ohne Twin (Befund source_without_twin): Audio/Video ' +
        'wird transkribiert, PDF/DOCX/XLSX/PPTX extrahiert (A1), ein BILD geht mit der Vorlage direkt an die ' +
        'Bildanalyse (kein Transkript, Vorlage Pflicht, immer ohne Speicher); mit template (Default: ' +
        'Standard-Template der Library) entsteht auch die Transformation — der Galerie-Eintrag nur mit ' +
        'ingest: true (Welle I: der Mensch prueft zuerst, dann index_aktualisieren). ' +
        'AUDIO kennt zwei Wege: sprecherErkennung: true = Sprecher-Modell (Labels, Kontext und Begriffe ' +
        'verwirft der Anbieter), false = Standard-Transkription mit Kontext und Begriffen, danach prueft ' +
        'der Mensch das Transkript im Reiter „Korrektur"; weglassen = Library-Voreinstellung. Die Antwort ' +
        'nennt je Quelle den Weg, seine Herkunft und den naechsten Schritt (jobs[].transkription, wege). ' +
        'Antwortet SOFORT mit jobId(s) — Status mit job_status/job_liste. Stapel via sourceIds. ' +
        'VORHER twins_synchronisieren (import→repair→export) laufen lassen: Es adoptiert Quellen, ' +
        'deren Auswertung schon existiert, aber noch nicht verbucht ist — in einem gemessenen Lauf ' +
        'rund 90 Stueck, die der Scan sonst als unerschlossen meldet und die hier ein zweites Mal ' +
        'transkribiert wuerden. Ebenso VORHER umbenennen (familie_umziehen), nicht nachher. ' +
        'SCHREIBT; nur nach Bestaetigung.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        ...SOURCE_INPUTS,
        template: z.string().min(1).optional().describe('Transformations-Template; weglassen = Standard-Template der Library; "nur_transkript" = bewusst ohne Transformation'),
        zielsprache: z.string().min(2).max(5).optional().describe('Zielsprache (Default de)'),
        erzwingen: z.boolean().optional().describe(
          'WEGLASSEN ist der Normalfall: Der Server erkennt die Alt-Format-Konstellation ' +
          '(Transformation OHNE Transkript) selbst und uebergeht das Extract-Gate dann von sich ' +
          'aus — die Antwort weist das je Quelle als erzwungen="alt_format_erkannt" aus. ' +
          'true = immer uebergehen, false = nie (auch nicht bei erkanntem Alt-Format). ' +
          'Hintergrund: Ohne Uebergehen liest das Gate die vorhandene Transformation als Beweis ' +
          'fuers Transkript, der Job wird completed und schreibt nichts.'),
        sprecherErkennung: z.boolean().optional().describe(
          'NUR AUDIO. true = Sprecher-Modell (Weg mit_sprechererkennung), false = ohne (Weg ohne_sprechererkennung, ' +
          'danach manuell pruefen). Weglassen = Library-Voreinstellung transcriptionSpeakerMode, sichtbar als herkunft.'),
        kontext: z.string().max(2000).optional().describe('NUR AUDIO (P3a): Thema/Anlass als Freitext fuer die Transkription'),
        begriffe: z.array(z.string().min(1)).max(100).optional().describe('NUR AUDIO (P3a): Namen und Fachwoerter fuer diese Dateien; die Library-Namen ergaenzt der Server'),
        seitenbilder: z.enum(SEITENBILDER).optional().describe(
          'NUR PDF. Welche Seitenbilder die Extraktion ablegt: alle (Vorgabe: Vorschau und HighRes je Seite, rund 0,7 MB je Seite), ' +
          'vorschau (nur kleine Vorschaubilder, reichen fuer Cover und Folien-Erkennung), keine (reine Text-PDFs wie Transkripte; ' +
          'dann gibt es kein Cover aus den Quellen). Bilder im Dokument selbst bleiben erhalten.'),
        ohneSpeicher: z.boolean().optional().describe(
          'true = der Secretary rechnet NEU, statt ein frueheres Ergebnis derselben Datei aus seinem Speicher zu liefern — ' +
          'fuer Messlaeufe (verbrauch_messwerte_lesen: ein Treffer steht dort als aus_speicher und kostet nichts) oder nach einem ' +
          'schlechten Transkript. Kostet die volle Transkription/Extraktion. Wirkt auf Audio, Video und Office; PDF und Bild laufen ' +
          'ohnehin ohne Speicher. Weglassen = Speicher benutzen.'),
        ...TRANSFORM_INPUTS,
        ...INGEST_INPUT,
        begruendung: BEGRUENDUNG,
      },
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async ({ libraryId, sourceId, quellPfad, sourceIds, template, zielsprache, erzwingen, sprecherErkennung, kontext, begriffe, seitenbilder, ohneSpeicher, folienAlsTabelle, anhangInSuche, ingest, begruendung }) => {
      try {
        return await mitProtokoll({ werkzeug: 'quelle_erschliessen', libraryId, akteur: mcpUserEmail(), begruendung, sourceId }, async () => {
          const userEmail = mcpUserEmail()
          const library = await requireLibrary(userEmail, libraryId)
          const provider = await requireProvider(userEmail, libraryId)
          const effectiveTemplate = template === 'nur_transkript' ? undefined : template ?? standardTemplate(library)
          // Welle I: Ingest nie still; ohne Vorlage (nur_transkript) ist true ein Widerspruch.
          const ingestEntscheidung = entscheideIngest(ingest)
          pruefeIngestMitVorlage({ ingest: ingestEntscheidung.ingest, template: effectiveTemplate })
          // Das Modell kommt AUSSCHLIESSLICH aus der Library-Konfiguration
          // (Owner-Entscheid 28.08.2026): Der Client waehlt die VORLAGE, das
          // Modell gehoert dem Betreiber der Library, nicht dem Agenten.
          const effectiveModell = standardLlmModell(library)
          // Welle B: Audio-Kontext typgeprueft wie in der Pipeline-Route; P6 nur explizite Booleans.
          const audioContext = audioOptionenAusEingabe({ sprecherErkennung, kontext, begriffe })
          const optionen = { slidesAsTable: folienAlsTabelle, appendixInSearch: anhangInSuche }
          const wege: Array<AudioWeg | undefined> = []
          const batch = await runForSources({
            provider, sourceId, quellPfad, sourceIds,
            start: async (source) => {
              const kind = getFileKind(source.name)
              // W9: Die Alt-Format-Konstellation ist maschinell eindeutig —
              // sie hier zu pruefen kostet eine indizierte Abfrage und
              // erspart dem Agenten eine Entscheidung, die er nur raten kann.
              const twins = await getShadowTwinsBySourceIds({ libraryId, sourceIds: [source.itemId] })
              const entscheidung = entscheideErzwingen({ angefordert: erzwingen, doc: twins.get(source.itemId) ?? null })
              if (seitenbilder !== undefined && documentMediaKindFromName(source.name) !== 'pdf') {
                throw new Error(`seitenbilder gilt nur fuer PDF — "${source.name}" ist keines; ohne seitenbilder erneut aufrufen`)
              }
              if (kind === 'audio' || kind === 'video') {
                const weg = kind === 'audio' ? bestimmeAudioWeg(audioContext, library) : undefined
                const { jobId } = await enqueueSourceTranscribeJob({
                  libraryId, userEmail, source, mediaType: kind,
                  template: effectiveTemplate, llmModel: effectiveModell, targetLanguage: zielsprache,
                  erzwingen: entscheidung.erzwingen, audioContext: kind === 'audio' ? audioContext : undefined, optionen,
                  ingest: ingestEntscheidung.ingest, ohneSpeicher,
                })
                wege.push(weg)
                return { jobId, erzwungen: entscheidung.grund, ...(weg ? { transkription: weg } : {}) }
              }
              const documentKind = documentMediaKindFromName(source.name)
              if (documentKind) {
                const { jobId } = await enqueueSourceDocumentJob({
                  libraryId, userEmail, source, mediaKind: documentKind,
                  template: effectiveTemplate, llmModel: effectiveModell, targetLanguage: zielsprache,
                  erzwingen: entscheidung.erzwingen, optionen, ingest: ingestEntscheidung.ingest, ohneSpeicher,
                  ...(documentKind === 'pdf' && seitenbilder !== undefined ? { seitenbilder } : {}),
                })
                return { jobId, erzwungen: entscheidung.grund, ...(documentKind === 'pdf' ? { seitenbilder: seitenbilder ?? 'alle' } : {}) }
              }
              if (kind === 'image') {
                // Welle K2: Bildanalyse — kein Extract, die Vorlage ist die ganze Arbeit.
                if (!effectiveTemplate) throw new Error(`"${source.name}" ist ein Bild — die Bildanalyse braucht eine Vorlage (template), "nur_transkript" gibt es hier nicht`)
                const { jobId } = await enqueueSourceImageJob({
                  libraryId, userEmail, source, template: effectiveTemplate, llmModel: effectiveModell,
                  targetLanguage: zielsprache, erzwingen: entscheidung.erzwingen, ingest: ingestEntscheidung.ingest,
                })
                return { jobId, erzwungen: entscheidung.grund, bildanalyse: true }
              }
              throw new Error(
                `"${source.name}" ist ${kind} — quelle_erschliessen kann Audio/Video/PDF/DOCX/XLSX/PPTX und Bilder; ` +
                  'Markdown und Sammeldateien sind schon Text: direkt transformation_starten (braucht kein Transkript)',
              )
            },
          })
          const wegeSumme = fasseWegeZusammen(wege)
          return jsonResult({
            ok: batch.gescheitert === 0,
            gestartet: batch.gestartet,
            gescheitert: batch.gescheitert,
            jobs: batch.zeilen,
            template: effectiveTemplate ?? null,
            // Welle I: ohne Vorlage gibt es keinen Ingest — dann steht das auch so da.
            ingest: effectiveTemplate
              ? ingestEntscheidung
              : { ingest: false, herkunft: 'nur_transkript', naechsterSchritt: 'Nur Transkript: keine Transformation, kein Galerie-Eintrag. Spaeter transformation_starten.' },
            // Die Sammelangabe sagt nur, was ANGEFORDERT war; was tatsaechlich
            // galt, steht je Quelle in `jobs[].erzwungen`.
            erzwingenAngefordert: erzwingen ?? null,
            // Welle K2: sichtbar, ob der Speicher des Secretary umgangen wurde.
            speicher: ohneSpeicher === true ? 'umgangen' : 'benutzt',
            erzwungenAutomatisch: batch.zeilen.filter((z) => z.erzwungen === 'alt_format_erkannt').length,
            // Welle B: die zwei Wege der Audio-Erschliessung, gezaehlt ueber den Stapel.
            ...(wegeSumme ? { wege: wegeSumme } : {}),
            audioKontext: { kontext: kontext ?? null, begriffe: begriffe ?? [], hinweis: Object.keys(audioContext).length > 0 && wege.every((w) => w === undefined) ? 'Kontext/Begriffe/Sprecher-Erkennung gelten nur fuer Audio-Quellen — hier war keine dabei' : null },
            llmModell: effectiveModell ?? null,
            modellHerkunft: modellHinweis(effectiveModell),
            hinweis: JOB_HINWEIS,
          })
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
