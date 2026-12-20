/**
 * @fileoverview Umfang eines MCP-Account-Keys: volle Bruecke oder nur Belege ablegen.
 *
 * @description
 * Bisher handelte jeder Schluessel mit den vollen Rechten seines Kontos
 * (offene Kante aus ADR 0008). Fuer Cloud-Sitzungen gibt es seit 06.12.2026
 * einen engeren Umfang: `belege` darf NUR die Upload-Adresse
 * `/api/mcp/beleg` nutzen (Beleg ablegen und Sitzung abschliessen), nicht
 * die Werkzeuge der Bruecke. Ein solcher Schluessel steht in der
 * Umgebung einer Cloud-Sitzung, also an einem Ort, den der Owner nicht
 * vollstaendig kontrolliert — deshalb so wenig Recht wie moeglich.
 *
 * Bestand: Eintraege von vor dem 06.12.2026 tragen kein Feld und sind
 * volle Schluessel (so wurden sie erzeugt) — siehe {@link umfangAusEintrag}.
 *
 * BR2 (20.12.2026): Ein voller Schluessel traegt zusaetzlich eine Auswahl von
 * Aufgabenbereichen (`werkzeug-bereiche.ts`); ohne Feld = alle Bereiche.
 *
 * Ohne Server-Abhaengigkeiten, damit Repo, Service, Routen und UI ihn teilen.
 *
 * @module mcp
 */

import { BEREICH_IDS, normalisiereBereiche, type BereichId } from './werkzeug-bereiche'

export const MCP_KEY_UMFAENGE = ['voll', 'belege'] as const
export type McpKeyUmfang = (typeof MCP_KEY_UMFAENGE)[number]

export function istMcpKeyUmfang(wert: unknown): wert is McpKeyUmfang {
  return typeof wert === 'string' && (MCP_KEY_UMFAENGE as readonly string[]).includes(wert)
}

/** Umfang eines gespeicherten Eintrags; fehlendes Feld = Bestand von vor dem 06.12.2026 = voll. */
export function umfangAusEintrag(eintrag: { umfang?: McpKeyUmfang }): McpKeyUmfang {
  return eintrag.umfang ?? 'voll'
}

/**
 * Bereiche eines Schluessels (Vorhaben 5, BR2). Fehlt das Feld (Bestand vor
 * BR2, Legacy-Env-Key), gelten alle Bereiche — so wie diese Schluessel
 * erzeugt wurden („voll“). Ein gespeichertes Feld wird geprueft, nicht still
 * repariert: Ein kaputter Eintrag wirft.
 */
export function bereicheAusEintrag(eintrag: { bereiche?: unknown }): BereichId[] {
  if (eintrag.bereiche === undefined) return [...BEREICH_IDS]
  return normalisiereBereiche(eintrag.bereiche)
}
