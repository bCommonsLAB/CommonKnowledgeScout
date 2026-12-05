/**
 * @fileoverview MCP-Werkzeuge `verzeichnis_pruefen` und `verzeichnis_schreiben` (ADR 0015, Stufe 1).
 *
 * @description
 * Die Datei im Library-Ordner ist die Wahrheit. Diese zwei Werkzeuge zeigen
 * und stellen her, was dafuer im Ordner liegen muss: die Library-Datei
 * `.knowledgescout/library.json`, die Vorlagen unter `templates/`, die
 * Twin-Dateien neben den Quellen und (zweite Welle) je Dokument im Index die
 * Embedding-Datei im Twin-Ordner und der Veroeffentlichungsstand im
 * Frontmatter des Twins. Sie sind zugleich der Weg, den Bestand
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
import { INDEX_SEITE_MAX, INDEX_SEITE_VORGABE } from '@/lib/library/verzeichnis-index'
import { BEGRUENDUNG, mitProtokoll } from './protokoll'
import { FOLDER_ID, LIBRARY_ID, SCOPE_PFAD, errorResult, jsonResult, mcpUserEmail, requireLibrary, requireOwner, resolveScope } from './tool-shared'

/** Auswahl der Dokumente im Index fuer die Schritte embeddings, veroeffentlichung, uebersetzungen und medien. */
const INDEX_AUSWAHL = {
  fileIds: z.array(z.string().min(1)).min(1).max(INDEX_SEITE_MAX).optional()
    .describe('Nur diese Dokumente im Index (Storage-Ids der Quellen, wie in dokumente_auflisten). Nicht zusammen mit ab'),
  ab: z.string().min(1).optional().describe('Fortsetzen: weiterAb aus der vorigen Antwort'),
  anzahl: z.number().int().min(1).max(INDEX_SEITE_MAX).optional()
    .describe(`Dokumente je Aufruf, Vorgabe ${INDEX_SEITE_VORGABE} (der Client bricht nach rund 60 s ab)`),
}

export function registerVerzeichnisTools(server: McpServer): void {
  server.registerTool(
    'verzeichnis_pruefen',
    {
      title: 'Library-Verzeichnis pruefen',
      description:
        'Zeigt, ob im Ordner der Library liegt, was dort die Wahrheit ist (ADR 0015): libraryDatei (.knowledgescout/library.json: ' +
        'fehlt | aktuell | veraltet mit abweichend | unlesbar mit grund | fremd mit dateiKennung = Datei einer anderen Library, wird nie ueberschrieben), vorlagen (je Vorlage Datei in templates/ gegen Datenbank: ' +
        'gleich | datei-fehlt | nur-datei | datei-neuer | datenbank-neuer | zeit-unbekannt; flowEntitaetenOhneDatei = Wizard-Ablaeufe, ' +
        'die nur in der Datenbank liegen) und twins.exportOffen (true = die Library fuehrte Twins bisher nur in der Datenbank). ' +
        'twinsPruefen: true faehrt zusaetzlich den check-Lauf der Sync-Engine (Preset export) ueber die GANZE Library — teuer, ' +
        'bei grossen Libraries laenger als das Zeitlimit des Clients. ' +
        'embeddingsPruefen: true vergleicht je Dokument im Index die Embedding-Datei im Twin-Ordner (emb-<anbieter>-<modell>.bin) mit den ' +
        'Vektoren der Datenbank: aktuell | fehlt | veraltet | nicht-belegbar (mit grund) | fehler; embeddings.modell nennt Anbieter, Modell, Dimension. ' +
        'veroeffentlichungPruefen: true vergleicht je Dokument die Frontmatter-Felder indexed, indexed_at, publication_status, published_at, ' +
        'published_by der Twin-DATEI im Twin-Ordner (nicht der Datenbank) mit dem Index: gleich | abweichend (mit Feldern) | datei-fehlt ' +
        '(keine Twin-Datei im Twin-Ordner) | nicht-zuordenbar | fehler; imIndex: false = der Twin vermerkt ' +
        'noch „im Index", das Dokument steht dort nicht mehr. ' +
        'uebersetzungenPruefen: true vergleicht je Dokument im Index die Uebersetzungen der Datenbank (docMetaJson.translations*, Korrekturen, Status) ' +
        'mit uebersetzungen.json im Twin-Ordner: aktuell | fehlt | abweichend | keine (beide ohne) | nur-datei (Datenbank ohne, Datei mit — bleibt liegen) | ' +
        'nicht-zuordenbar | fehler, je Zeile sprachen. ' +
        'medienPruefen: true sucht in der Transformation jedes Dokuments (und auf der ersten Seite in den Einstellungen, Zeile fileId null) ' +
        'Verweise auf Website-Bilder und Bilder mit Bereich (books/sessions, z. B. aus dem Erfassungs-Wizard) DIESER Library und prueft die Kopie ' +
        'unter .knowledgescout/medien/<pfad>: aktuell | keine | fehlt (Pfade in fehlt) | medium-fehlt (weder Kopie noch Medium, Pfade in mediumFehlt) | ' +
        'nicht-zuordenbar | fehler; fremd = Adressen einer anderen Library. Alle vier gehen seitenweise (fileIds oder ab/anzahl; weiterAb = naechste Seite, null = Ende). ' +
        'altRestePruefen: true sucht Alt-Reste: Dateien NEBEN der Quelle mit dem Namen eines ihrer Twins, die es gleichnamig auch im Twin-Ordner gibt ' +
        '(der Export laesst sie liegen; gueltig ist die Kopie im Twin-Ordner). Je Rest inhalt gleich | abweichend und entscheid entbehrlich | bleibt (mit grund). ' +
        'Eigene Seiten ueber ALLE Twins (fileIds = Storage-Ids der Quellen, ab/anzahl), nicht zusammen mit embeddings/veroeffentlichung. ' +
        'vollstaendig fasst zusammen, was geprueft wurde. Liest nur; naechster Schritt: verzeichnis_schreiben.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        twinsPruefen: z.boolean().optional().describe('true = offene Export-Operationen und Fehler der Twins zaehlen (teuer). Vorgabe false'),
        embeddingsPruefen: z.boolean().optional().describe('true = Embedding-Dateien in den Twin-Ordnern gegen den Index pruefen. Vorgabe false'),
        veroeffentlichungPruefen: z.boolean().optional().describe('true = Veroeffentlichungsstand im Frontmatter der Twins gegen den Index pruefen. Vorgabe false'),
        uebersetzungenPruefen: z.boolean().optional().describe('true = uebersetzungen.json in den Twin-Ordnern gegen den Index pruefen. Vorgabe false'),
        medienPruefen: z.boolean().optional().describe('true = Kopien der verwiesenen Medien unter .knowledgescout/medien/ pruefen. Vorgabe false'),
        altRestePruefen: z.boolean().optional().describe('true = Alt-Reste neben den Quellen suchen (eigene Seiten ueber alle Twins). Vorgabe false'),
        ...INDEX_AUSWAHL,
      },
      annotations: { readOnlyHint: true },
    },
    async ({ libraryId, twinsPruefen, embeddingsPruefen, veroeffentlichungPruefen, uebersetzungenPruefen, medienPruefen, altRestePruefen, fileIds, ab, anzahl }) => {
      try {
        const userEmail = mcpUserEmail()
        await requireLibrary(userEmail, libraryId)
        return jsonResult(await pruefeVerzeichnis({
          libraryId, userEmail, twinsPruefen: twinsPruefen === true,
          embeddingsPruefen: embeddingsPruefen === true, veroeffentlichungPruefen: veroeffentlichungPruefen === true,
          uebersetzungenPruefen: uebersetzungenPruefen === true,
          medienPruefen: medienPruefen === true,
          altRestePruefen: altRestePruefen === true, fileIds, ab, anzahl,
        }))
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
        'embeddings: true schreibt je Dokument im Index die Embedding-Datei emb-<anbieter>-<modell>.bin in den Twin-Ordner — aus den ' +
        'Vektoren der Datenbank, OHNE Embedding-Aufruf; setzt den abgeschlossenen Twin-Export voraus. Dokumente, bei denen sich nicht ' +
        'belegen laesst, welcher Twin-Text eingebettet ist, bleiben als nicht-belegbar mit grund stehen (danach index_aktualisieren). ' +
        'Saetze anderer Modelle im Ordner bleiben liegen. veroeffentlichung: true schreibt den Veroeffentlichungsstand (indexed, indexed_at, ' +
        'publication_status, published_at, published_by) ins Frontmatter der Twins, in Datenbank und Datei; weicht die Twin-Datei im Ordner ' +
        'von der Datenbank ab, wird nichts ueberschrieben (fehler mit grund). uebersetzungen: true schreibt je Dokument im Index die ' +
        'Uebersetzungen der Datenbank als uebersetzungen.json in den Twin-Ordner (ohne Sprachmodell; nur-datei bleibt liegen). ' +
        'medien: true legt fuer jeden Verweis auf ein Medium dieser Library (Einstellungen, Transformationen) eine Kopie aus der Medienablage ' +
        'unter .knowledgescout/medien/<pfad> ab; vorhandene Kopien bleiben, medium-fehlt bleibt mit grund stehen. ' +
        'Alle vier gehen seitenweise: fileIds oder ab/anzahl, weiterAb ' +
        'nennt die naechste Seite. ' +
        'altResteAufraeumen: true LOESCHT Alt-Reste neben den Quellen, aber nur die mit entscheid entbehrlich (Kopie im Twin-Ordner entspricht ' +
        'der Datenbank, Rest gleich oder aelter); alle anderen bleiben mit grund stehen. Eigene Seiten wie altRestePruefen, nicht zusammen mit ' +
        'embeddings/veroeffentlichung/uebersetzungen/medien. Vorher immer verzeichnis_pruefen mit altRestePruefen. ' +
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
        embeddings: z.boolean().optional().describe('true = Embedding-Dateien aus dem Index in die Twin-Ordner schreiben'),
        veroeffentlichung: z.boolean().optional().describe('true = Veroeffentlichungsstand ins Frontmatter der Twins schreiben'),
        uebersetzungen: z.boolean().optional().describe('true = Uebersetzungen aus dem Index als uebersetzungen.json in die Twin-Ordner schreiben'),
        medien: z.boolean().optional().describe('true = verwiesene Medien als Kopie nach .knowledgescout/medien/ legen'),
        altResteAufraeumen: z.boolean().optional().describe('true = entbehrliche Alt-Reste neben den Quellen loeschen (nie still, nur dieser Schalter)'),
        ...INDEX_AUSWAHL,
        begruendung: BEGRUENDUNG,
      },
    },
    async ({ libraryId, libraryDatei, vorlagen, vorlagenNamen, ueberschreiben, twins, folderId, pfad, embeddings, veroeffentlichung, uebersetzungen, medien, altResteAufraeumen, fileIds, ab, anzahl, begruendung }) => {
      try {
        const userEmail = mcpUserEmail()
        return await mitProtokoll({ werkzeug: 'verzeichnis_schreiben', libraryId, akteur: userEmail, begruendung, folderId, pfad }, async () => {
          await requireOwner(userEmail, libraryId)
          const teilbaum = folderId !== undefined || pfad !== undefined
          const auftrag = {
            libraryId, userEmail, libraryDatei, vorlagen, vorlagenNamen, ueberschreiben, twins,
            embeddings, veroeffentlichung, uebersetzungen, medien, altResteAufraeumen, fileIds, ab, anzahl,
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
