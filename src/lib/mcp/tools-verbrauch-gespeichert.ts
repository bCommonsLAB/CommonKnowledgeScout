/**
 * @fileoverview MCP-Werkzeug `erschliessung_verbrauch_lesen` (Welle K4, liest nur).
 *
 * @description
 * Liest, was KnowledgeScout selbst je Job und Schritt als Verbrauch der
 * Erschliessung gespeichert hat (`erschliessung_verbrauch__<libraryId>`).
 * Gegenstueck zu `verbrauch_messwerte_lesen`, das dieselben Laeufe aus dem
 * Secretary liest: `secretaryProzessId` ist in beiden dieselbe Kennung.
 *
 * Hier wird nichts geschaetzt: Ein Aufruf ohne Block des Secretary steht als
 * „ohne Angabe" da, ein Betrag mit fehlenden Preisen als Untergrenze.
 * Hochgerechnete Eintraege des Altbestands (Welle K5) werden mit ihrem Block
 * `hochrechnung` gezeigt und getrennt summiert.
 *
 * @module mcp
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { isModeratorOrOwner } from '@/lib/repositories/library-members-repo'
import { leseErschliessungVerbrauch } from '@/lib/repositories/erschliessung-verbrauch-repo'
import { erschliessungAuswerten } from '@/lib/verbrauch/erschliessung-auswerten'
import { summiereAufrufe } from '@/lib/verbrauch/erschliessung-typen'
import { rundeUsd } from '@/lib/verbrauch/hochrechnung-typen'
import { LIBRARY_ID, errorResult, jsonResult, mcpUserEmail } from './tool-shared'

const HOECHSTENS = 500

export function registerVerbrauchGespeichertTool(server: McpServer): void {
  server.registerTool(
    'erschliessung_verbrauch_lesen',
    {
      title: 'Gespeicherter Verbrauch der Erschliessung je Job und Schritt (liest nur)',
      description:
        'Liest, was KnowledgeScout als Verbrauch der Erschliessung gespeichert hat: ein Eintrag je Job und Schritt ' +
        '(extraktion, transformation, uebersetzung, einbettung, bildanalyse, cover, beziehungen, ueberschneidung; ' +
        'nicht_zugeordnet = Aufruf ohne Schritt) mit summe (aufrufe, ohneAngabe, tokens, seiten, sekunden, kostenUsd, ' +
        'kostenStatus, modelle) und den einzelnen aufrufen. kostenStatus: bekannt | untergrenze = ein Teil ohne Preis ' +
        'oder ohne Angabe, kostenUsd ist eine Untergrenze | unbekannt = kein Preis, kostenUsd ist null | aus_speicher | ' +
        'kostenlos = der Weg arbeitet ohne Modell. ohneAngabe zaehlt Aufrufe, zu denen der Secretary keinen Verbrauch ' +
        'gemeldet hat (aelterer Secretary) — dort steht keine Zahl. herkunft je Eintrag: gemessen | hochgerechnet. ' +
        'Hochgerechnete Eintraege (Altbestand, aus verbrauch_nachtragen) haben keine aufrufe, sondern den Block ' +
        'hochrechnung (lauf, datum, art, einheit, menge, dokumente, preisJeEinheitUsd, kostenUsd, ohneModell, stichprobe). ' +
        'summe zaehlt NUR Gemessenes; summen nennt gemessenUsd, hochgerechnetUsd, zusammenUngefaehrUsd (eine Schaetzung, ' +
        'sobald Hochgerechnetes dabei ist) und gemessenAnteil — die beiden werden nie zu einer Zahl ohne Kennzeichnung ' +
        'verrechnet. Gemessen wird seit Welle K4; aeltere Laeufe traegt verbrauch_nachtragen (modus messwerte) nach. ' +
        'secretaryProzessId je Aufruf ist dieselbe Kennung wie dort. Filter: jobId, von/bis. Hoechstens ' +
        `${HOECHSTENS} Eintraege, neueste zuerst; abgeschnitten: true nennt, wenn es mehr gibt. Nur Kennungen und ` +
        'Zahlen. Owner/Moderator. Liest nur.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        jobId: z.string().trim().min(1).optional().describe('Nur dieser Job (jobId aus quelle_erschliessen, transformation_starten oder job_liste)'),
        von: z.string().trim().min(1).optional().describe('Beginn, ISO-8601, einschliesslich'),
        bis: z.string().trim().min(1).optional().describe('Ende, ISO-8601, ausschliesslich'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ libraryId, jobId, von, bis }) => {
      try {
        if (!(await isModeratorOrOwner(libraryId, mcpUserEmail()))) {
          throw new Error(`Nur Owner oder Moderator der Library ${libraryId} duerfen den Verbrauch lesen`)
        }
        for (const [name, wert] of [['von', von], ['bis', bis]] as const) {
          if (wert !== undefined && Number.isNaN(Date.parse(wert))) throw new Error(`${name} ist kein ISO-8601-Zeitpunkt: "${wert}"`)
        }
        // Gespeichert ist die Zeit als ISO-String in UTC; der Filter muss dieselbe Form haben.
        const iso = (wert: string | undefined) => (wert === undefined ? undefined : new Date(wert).toISOString())
        const gelesen = await leseErschliessungVerbrauch(libraryId, { jobId, von: iso(von), bis: iso(bis) }, HOECHSTENS + 1)
        const eintraege = gelesen.slice(0, HOECHSTENS)
        const gemessen = eintraege.filter((e) => e.herkunft === 'gemessen')
        // Die Auswertung trennt gemessen und hochgerechnet und zaehlt bei mehreren Laeufen nur den juengsten.
        const a = erschliessungAuswerten(eintraege).gesamt
        return jsonResult({
          libraryId,
          waehrung: 'USD',
          summe: summiereAufrufe(gemessen.flatMap((e) => e.aufrufe)),
          summen: {
            gemessenUsd: a.kostenUsd,
            gemessenKostenStatus: a.kostenStatus,
            hochgerechnetUsd: a.hochgerechnetUsd,
            hochgerechnetDokumente: a.hochgerechnetDokumente,
            zusammenUngefaehrUsd: a.hochgerechnetUsd === null ? null : rundeUsd((a.kostenUsd ?? 0) + a.hochgerechnetUsd),
            gemessenAnteil: a.gemessenAnteil,
          },
          eintraege: eintraege.map((e) => ({
            jobId: e.jobId, schritt: e.schritt, quelldatei: e.sourceItemId, herkunft: e.herkunft, zeit: e.zeit,
            ...(e.herkunft === 'hochgerechnet'
              ? { hochrechnung: e.hochrechnung ?? null }
              : { summe: summiereAufrufe(e.aufrufe), aufrufe: e.aufrufe.map(({ prozessId, ...rest }) => ({ secretaryProzessId: prozessId, ...rest })) }),
          })),
          abgeschnitten: gelesen.length > HOECHSTENS,
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
