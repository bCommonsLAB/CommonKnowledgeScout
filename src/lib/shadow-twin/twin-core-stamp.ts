/**
 * Writer-Stempel fuer den Twin-Kern (Twin-Datei-Contract §4.1:
 * "Kern setzt der Writer, nicht das LLM").
 *
 * Aufgerufen am Schreib-Engpass der Pipeline (`persistShadowTwinToMongo`),
 * BEVOR das Markdown gespeichert wird — dieselbe gestempelte Fassung geht
 * nach MongoDB UND in den Dateisystem-Spiegel (kein Drift zwischen beiden).
 *
 * Semantik:
 * - `generated_by`/`generated_at` werden bei jedem Generierungsereignis NEU
 *   gesetzt. Re-Generierung = neuer Stempel; eine aeltere Verifikation wird
 *   ueber die temporale Regel (`isVerificationValid`) sichtbar ungueltig,
 *   geloescht wird nichts.
 * - Strukturfelder (`type`, `source_file`, `template`, `language`) werden nur
 *   GEFUELLT, wenn sie fehlen — vorhandene Template-/Extraktor-Werte werden
 *   nie still ueberschrieben; ein Widerspruch bleibt sichtbar und wird spaeter
 *   von der Agentensicht gemeldet (`no-silent-fallbacks`).
 * - Nur `transcript` und `transformation` sind Contract-Twins. `canonical` ist
 *   intern, `raw` ein lossless Backup — beide bleiben byte-identisch.
 * - Kurations-Felder (`twin_status`, `verified_by`, `verified_at`) gehoeren
 *   der Kuration (Contract §3.2) und werden hier NIE gesetzt.
 * - `freigabe` (E16, Welle F1): kommt aus dem Auftrag, nie aus dem Text des
 *   Secretary. Der Server hat sie beim Start geprueft (Mindest-Freigabe,
 *   bestehender Twin); hier wird sie nur geschrieben.
 * - `llm_model` (seit Werkzeugsatz 2.102.0, nur Transformation): das Modell,
 *   das die Antwort des Secretary fuer diesen Lauf nennt. Kein Kern-Pflichtfeld
 *   — aelterer Bestand traegt es nicht, und es wird nie geraten. Nennt der Lauf
 *   keines, wird ein mitgebrachter Wert ENTFERNT: Er stammte aus einem frueheren
 *   Lauf und wuerde das falsche Modell behaupten.
 * - `erstellt_von`/`im_namen_von`/`quelle_erstellt_von` (ADR 0011, Welle Z1):
 *   die PERSON hinter dem Lauf bzw. der Quelle; `generated_by` bleibt die
 *   Maschine. Jede Erzeugung setzt alle drei neu, `null` entfernt einen
 *   mitgebrachten Wert — sonst stuende die Person eines frueheren Laufs dort.
 */

import type { ArtifactKind } from '@/lib/shadow-twin/artifact-types'
import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import { patchFrontmatter } from '@/lib/markdown/frontmatter-patch'
import { ERSTELLT_VON, IM_NAMEN_VON, QUELLE_ERSTELLT_VON, URHEBER_NACHGETRAGEN } from '@/lib/urheberschaft/felder'
import { FREIGABE_FELD, type Freigabe } from '@/lib/freigabe/freigabe'

export interface TwinCoreStampContext {
  kind: ArtifactKind
  /** Dateiname der Quelle (fuer `source_file`). */
  sourceFileName: string
  /** Zielsprache der Transformation (fuer `language`; beim Transkript ohne Wirkung). */
  targetLanguage: string
  /** Template-Name — PFLICHT bei `kind: 'transformation'`. */
  templateName?: string
  /** Actor nach OKF-Schreibweise, z. B. `knowledgescout/pipeline`. */
  generatedBy: string
  /** Zeitstempel des Generierungsereignisses (Default: jetzt, ISO-8601). */
  generatedAt?: string
  /**
   * Nur `kind: 'transformation'`. Text = Modell laut Antwort des Secretary;
   * `null` = es lief eine Transformation, die Antwort nennt kein Modell (ein
   * mitgebrachtes `llm_model` wird entfernt); `undefined` = es lief keine
   * (Uebernahme, erneutes Speichern) — das Feld bleibt, wie es ist.
   */
  llmModel?: string | null
  /**
   * Freigabe der Datei (E16, Welle F1), vom Server beim Start des Auftrags
   * entschieden (`freigabeFuerAuftrag`). Gesetzt = in Transkript UND
   * Transformation schreiben; `undefined` = der Auftrag traegt keine (Wege ohne
   * Dialog) — das Feld bleibt, wie es ist, und fehlt es, gilt die Bestandsregel.
   */
  freigabe?: Freigabe
  /**
   * Personen hinter diesem Stueck (E-Mail); `null` = nicht bekannt bzw. eigener
   * Speicherzugang. `undefined` = der Aufrufer kennt keine Person (Uebernahme
   * vorhandener Dateien) — die Felder bleiben, wie sie sind.
   */
  urheber?: { erstelltVon: string | null; imNamenVon: string | null; quelleErstelltVon: string | null }
}

/** Frontmatter-Feld fuer das Modell einer Transformation (flach, snake_case). */
export const TWIN_LLM_MODEL_FIELD = 'llm_model'

const STAMPABLE_KINDS: ReadonlySet<ArtifactKind> = new Set(['transcript', 'transformation'])

function isMissingValue(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '')
}

/**
 * Stempelt den Twin-Kern ins Frontmatter eines erzeugten Artefakts.
 * Body und unbekannte Frontmatter-Felder bleiben erhalten (Patch, kein
 * Neuschreiben — Contract §4.2). Fuer nicht stempelbare Arten wird das
 * Markdown unveraendert zurueckgegeben.
 */
export function stampTwinCoreFrontmatter(markdown: string, ctx: TwinCoreStampContext): string {
  if (!STAMPABLE_KINDS.has(ctx.kind)) return markdown

  if (isMissingValue(ctx.generatedBy)) {
    throw new Error('stampTwinCoreFrontmatter: generatedBy ist Pflicht (kein stiller Default)')
  }
  if (ctx.kind === 'transformation' && isMissingValue(ctx.templateName)) {
    throw new Error(
      `stampTwinCoreFrontmatter: templateName ist Pflicht bei Transformationen (source=${ctx.sourceFileName})`
    )
  }

  const { meta } = parseFrontmatter(markdown)

  const updates: Record<string, unknown> = {
    generated_by: ctx.generatedBy,
    generated_at: ctx.generatedAt ?? new Date().toISOString(),
  }
  if (ctx.freigabe !== undefined) updates[FREIGABE_FELD] = ctx.freigabe
  if (ctx.urheber !== undefined) {
    updates[ERSTELLT_VON] = ctx.urheber.erstelltVon
    updates[URHEBER_NACHGETRAGEN] = null
    updates[IM_NAMEN_VON] = ctx.urheber.imNamenVon
    updates[QUELLE_ERSTELLT_VON] = ctx.urheber.quelleErstelltVon
  }
  if (isMissingValue(meta.type)) updates.type = ctx.kind
  if (isMissingValue(meta.source_file)) updates.source_file = ctx.sourceFileName
  if (ctx.kind === 'transformation') {
    if (isMissingValue(meta.template)) updates.template = ctx.templateName
    if (isMissingValue(meta.language)) updates.language = ctx.targetLanguage
    if (ctx.llmModel !== undefined) {
      // `null` laesst `patchFrontmatter` das Feld auslassen — kein leerer Wert, kein Platzhalter.
      updates[TWIN_LLM_MODEL_FIELD] = typeof ctx.llmModel === 'string' && ctx.llmModel.trim() !== '' ? ctx.llmModel.trim() : null
    }
  }

  return patchFrontmatter(markdown, updates)
}
