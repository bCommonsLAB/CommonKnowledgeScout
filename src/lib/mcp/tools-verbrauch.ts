/**
 * @fileoverview MCP-Werkzeug `verbrauch_messwerte_lesen` (Welle K1, liest nur).
 *
 * @description
 * Liest die Messwerte des Secretary (`GET /api/metrics`) fuer eine Library und
 * einen Zeitraum: Summen je Prozessor und Modell, auf Wunsch die Eintraege.
 * Grundlage sind die Kennungen, die KnowledgeScout an jedem Aufruf der
 * Erschliessung mitschickt (`src/lib/secretary/korrelation.ts`).
 *
 * Nichts wird gespeichert und nichts geschaetzt: Ist kein Preis bekannt, steht
 * `kostenUsd: null` mit `kostenStatus: "unbekannt"` da. Owner oder Moderator.
 *
 * @module mcp
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { LibraryService } from '@/lib/services/library-service'
import { isModeratorOrOwner } from '@/lib/repositories/library-members-repo'
import { resolveLibrarySecretaryConfig } from '@/lib/external-jobs/secretary-url'
import {
  leseSecretaryMesswerte,
  type SecretaryKostenStatus,
  type SecretaryMesswertEintrag,
  type SecretaryMesswertSumme,
} from '@/lib/secretary/metrics'
import { dekodiereQuellKennung } from '@/lib/secretary/korrelation'
import { LIBRARY_ID, errorResult, jsonResult, mcpUserEmail } from './tool-shared'
import { registerVerbrauchGespeichertTool } from './tools-verbrauch-gespeichert'
import { registerVerbrauchNachtragenTool } from './tools-verbrauch-nachtragen'

const PRO_SEITE_MAX = 500
const PRO_SEITE_VORGABE = 100

/** Kostenstatus des Secretary in der Sprache der Bruecke. Jeder Wert ist ausdruecklich benannt. */
const KOSTENSTATUS: Record<SecretaryKostenStatus, string> = {
  known: 'bekannt',
  partial: 'untergrenze',
  unknown: 'unbekannt',
  cache: 'aus_speicher',
  free: 'kostenlos',
}

function summe(s: SecretaryMesswertSumme) {
  return {
    aufrufe: s.requests,
    tokens: s.total_tokens,
    kostenUsd: s.cost,
    kostenStatus: s.cost_status === null ? null : KOSTENSTATUS[s.cost_status],
    aufrufeJeKostenStatus: {
      bekannt: s.cost_status_counts.known,
      untergrenze: s.cost_status_counts.partial,
      unbekannt: s.cost_status_counts.unknown,
      aus_speicher: s.cost_status_counts.cache,
      /** null = der Secretary zaehlt das noch nicht (vor Welle K3). */
      kostenlos: s.cost_status_counts.free ?? null,
    },
  }
}

function eintrag(e: SecretaryMesswertEintrag) {
  return {
    zeit: e.timestamp,
    prozessor: e.processor,
    modelle: e.models,
    tokens: e.total_tokens,
    kostenUsd: e.cost,
    kostenStatus: KOSTENSTATUS[e.cost_status],
    dauerSekunden: e.duration_seconds,
    status: e.status,
    ausSpeicher: e.from_cache,
    /** Job-Laeufe des Secretary tragen `/jobs/<typ>`, direkte Aufrufe den Pfad der Route. */
    endpunkt: e.endpoint,
    secretaryProzessId: e.process_id,
    aufrufeMitPreis: e.priced_requests,
    aufrufeOhnePreis: e.unpriced_requests,
    // Die Quell-Kennung geht kodiert an den Secretary (b64u:…); hier wieder im Klartext,
    // wie erschliessung_verbrauch_lesen sie nennt. sha256:… laesst sich nicht zuruecklesen.
    kennungen: e.correlation.source_item_id === undefined
      ? e.correlation
      : { ...e.correlation, source_item_id: dekodiereQuellKennung(e.correlation.source_item_id).id },
  }
}

export function registerVerbrauchTools(server: McpServer): void {
  server.registerTool(
    'verbrauch_messwerte_lesen',
    {
      title: 'Messwerte der Erschliessung aus dem Secretary (liest nur)',
      description:
        'Liest aus dem Secretary, was die Erschliessung einer Library verbraucht hat: summe und gruppen (je Prozessor und ' +
        'Modell) mit aufrufe, tokens, kostenUsd und kostenStatus (bekannt = Preis vom Anbieter gemeldet | untergrenze = ' +
        'ein Teil der Aufrufe ohne Preis, der Betrag ist eine Untergrenze | unbekannt = kein Preis, kostenUsd ist null | ' +
        'aus_speicher = Treffer im Speicher, kein Modell lief | kostenlos = der Weg arbeitet ohne Modell: Office, PDF ohne OCR, ' +
        'Aufloesen und Laden von Web-Quellen). Nichts wird geschaetzt. Filter: von/bis (Zeitraum), jobId ' +
        '(Job aus job_liste / quelle_erschliessen), prozessor (pdf, audio, video, office, transformer, rag, ' +
        'image-analyzer, media ...). mitEintraegen: true liefert die einzelnen Aufrufe mit ihren Kennungen (library_id, ' +
        'job_id, source_item_id), geblaettert ueber ab/proSeite. Ein Job-Lauf mit mehreren Modellen ist EIN Eintrag und ' +
        'bildet eine Gruppe mit allen seinen Modellen. Erfasst sind Aufrufe, seit KnowledgeScout die Kennungen sendet und ' +
        'der Secretary sie am Job ablegt (Welle K1); aeltere Laeufe tragen keine Library. Nur Kennungen und Zahlen, ' +
        'keine Inhalte. Owner/Moderator. Liest nur.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        von: z.string().trim().min(1).optional().describe('Beginn, ISO-8601, einschliesslich (z. B. 2026-11-01 oder 2026-11-01T00:00:00Z)'),
        bis: z.string().trim().min(1).optional().describe('Ende, ISO-8601, ausschliesslich'),
        jobId: z.string().trim().min(1).optional().describe('Nur dieser Job (jobId aus quelle_erschliessen, transformation_starten oder job_liste)'),
        prozessor: z.string().trim().min(1).optional().describe('Nur dieser Prozessor des Secretary, z. B. pdf, audio, transformer, rag'),
        mitEintraegen: z.boolean().optional().describe('true = zusaetzlich die einzelnen Aufrufe, neueste zuerst'),
        proSeite: z.number().int().min(1).max(PRO_SEITE_MAX).optional().describe(`Eintraege je Seite, Vorgabe ${PRO_SEITE_VORGABE}`),
        ab: z.number().int().min(0).optional().describe('Uebersprungene Eintraege (naechstesAb der vorigen Antwort)'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ libraryId, von, bis, jobId, prozessor, mitEintraegen, proSeite, ab }) => {
      try {
        if (!(await isModeratorOrOwner(libraryId, mcpUserEmail()))) {
          throw new Error(`Nur Owner oder Moderator der Library ${libraryId} duerfen die Messwerte lesen`)
        }
        const library = await LibraryService.getInstance().getLibraryById(libraryId)
        if (!library) throw new Error(`Bibliothek nicht gefunden: ${libraryId}`)
        const { override, source } = resolveLibrarySecretaryConfig(library)
        const daten = await leseSecretaryMesswerte({
          libraryId, jobId, from: von, to: bis, processor: prozessor,
          includeEntries: mitEintraegen === true,
          limit: mitEintraegen === true ? proSeite ?? PRO_SEITE_VORGABE : undefined,
          offset: mitEintraegen === true ? ab ?? 0 : undefined,
          overrideBaseUrl: override.overrideBaseUrl, overrideApiKey: override.overrideApiKey,
        })
        const hinweise: string[] = []
        if (daten.totals.requests === 0) {
          hinweise.push(
            'Keine Eintraege zu diesem Filter. Das heisst nicht „kein Verbrauch": Aufrufe vor Welle K1 tragen keine ' +
            'Library, und der Secretary bewahrt Metriken nur begrenzt auf.',
          )
        }
        return jsonResult({
          libraryId,
          secretary: source === 'library-custom' ? 'eigener Secretary der Library' : 'Secretary der Umgebung',
          filter: { von: daten.filter.from, bis: daten.filter.to, jobId: daten.filter.job_id, prozessor: daten.filter.processor },
          waehrung: daten.totals.cost_currency,
          summe: summe(daten.totals),
          gruppen: daten.groups.map((g) => ({ prozessor: g.processor, modelle: g.models, ...summe(g) })),
          ...(daten.entries ? { eintraege: daten.entries.map(eintrag) } : {}),
          // Eintraege mit unerwartetem Aufbau fehlen in eintraege — mit Kennung und Grund genannt, nicht verschluckt.
          ...(daten.fehlerhafteEintraege && daten.fehlerhafteEintraege.length > 0 ? { fehlerhafteEintraege: daten.fehlerhafteEintraege } : {}),
          ...(daten.paging ? { blaettern: { ab: daten.paging.offset, proSeite: daten.paging.limit, naechstesAb: daten.paging.next_offset } } : {}),
          hinweise,
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )
  // Welle K4: was KnowledgeScout selbst je Job und Schritt gespeichert hat.
  registerVerbrauchGespeichertTool(server)
  // Welle K5: Altbestand nachtragen (gemessen) und hochrechnen (gekennzeichnet).
  registerVerbrauchNachtragenTool(server)
}
