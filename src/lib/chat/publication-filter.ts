/**
 * @fileoverview Publication-Filter fuer anonyme/eingeschraenkte Sichten
 *
 * @description
 * Zentraler Helper, der die Sichtbarkeitsregel des Doc-Translations Refactors
 * umsetzt:
 *
 * - Owner und Co-Creators (Mitgestalten) sehen IMMER alle Dokumente einer
 *   Library, unabhaengig von `docMetaJson.publication.status`. Sie publizieren
 *   und brauchen die Drafts dafuer (Sicherheitswelle 20.12.2026; vorher
 *   Owner/Moderation, und der Owner-Teil liess jede Leserin durch).
 * - Alle anderen (anonyme Besucher in einer `isPublic`-Library, eingeloggte
 *   Nicht-Mitglieder) sehen NUR Dokumente, die NICHT explizit als `'draft'`
 *   markiert sind. Bestandsdokumente OHNE das Feld `publication.status` gelten
 *   damit als sichtbar (lax/backwards-compatible Regel).
 *
 * Single Source of Truth fuer alle Lese-Endpunkte (`docs`, `facets`,
 * `by-fileids`, `ids`, `doc-meta`, `doc-by-slug`, `stream`/RAG). Meta-Dokumente
 * tragen `docMetaJson.publication.status`, Chunks den Spiegel
 * `publicationStatus` (chunk-publication-status.ts). Nicht in der
 * Owner-Pfad-Logik (`/docs/publish`, `/docs/delete`) verwenden – die haben
 * eigene Permission-Checks.
 *
 * @module chat/publication-filter
 */

import { isCoCreatorOrOwner } from '@/lib/repositories/library-members-repo'
import { f, type IndexFilter } from '@/lib/repositories/index-filter'

/**
 * Liefert das Filter-Fragment, das Drafts ausschliesst (Filter-Beschreibung,
 * Welle P6; MongoDB bekommt daraus unveraendert das Objekt unten).
 *
 * Mongo-Semantik: `{ $ne: 'draft' }` matcht sowohl Werte ungleich 'draft'
 * als auch Dokumente, in denen das Feld gar nicht existiert. Damit bleiben
 * alle Bestandsdokumente OHNE `publication.status` automatisch sichtbar.
 * Seit Welle F3 dieselbe Regel fuer `docMetaJson.freigabe` (`$ne: 'intern'`).
 *
 * Beispiel-Resultat:
 * ```ts
 * [f.ungleich('docMetaJson.publication.status', 'draft'), f.ungleich('docMetaJson.freigabe', 'intern')]
 * // MongoDB: { 'docMetaJson.publication.status': { $ne: 'draft' }, 'docMetaJson.freigabe': { $ne: 'intern' } }
 * ```
 *
 * Der Caller haengt die Bedingungen an seinen Filter an (`filter.push(...)`).
 */
export function publicationVisibilityFilter(): IndexFilter {
  return [
    f.ungleich('docMetaJson.publication.status', 'draft'),
    // E16/F3 (Owner-Entscheid, Empfehlung „nein"): Interne Dateien einer oeffentlichen
    // Library erscheinen nicht in der Galerie fuer Besucher — wer Entwuerfe nicht sieht,
    // sieht auch interne Dateien nicht. Fehlt das Feld (Bestand), ist die Datei oeffentlich.
    f.ungleich('docMetaJson.freigabe', 'intern'),
  ]
}

/**
 * Entscheidet, ob der aktuelle Caller Drafts sehen darf.
 *
 * Regeln:
 *  - Anonym (kein userEmail): NEIN.
 *  - Eingeloggt + Owner/Co-Creator: JA.
 *  - Eingeloggt, sonst (Leserin, Moderation, Mitwirkende): NEIN.
 *
 * Reine Convenience-Funktion: kapselt den `isCoCreatorOrOwner`-Call und das
 * Anonym-Sonderfall-Handling, damit die Lese-Routen konsistent dasselbe
 * Predikat nutzen.
 */
export async function canSeeDrafts(
  libraryId: string,
  userEmail: string | undefined | null,
): Promise<boolean> {
  if (!userEmail) return false
  return isCoCreatorOrOwner(libraryId, userEmail)
}

/**
 * Bequemer Wrapper: liefert entweder `null` (Caller darf alles sehen, kein
 * Filter) oder das Filter-Fragment (Caller darf nur publizierte sehen).
 *
 * Empfohlene Verwendung in Lese-Routen:
 * ```ts
 * const pubFilter = await maybePublicationFilter(libraryId, userEmail)
 * if (pubFilter) filter.push(...pubFilter)
 * ```
 */
export async function maybePublicationFilter(
  libraryId: string,
  userEmail: string | undefined | null,
): Promise<IndexFilter | null> {
  const allowed = await canSeeDrafts(libraryId, userEmail)
  return allowed ? null : publicationVisibilityFilter()
}

/**
 * Filter-Fragment fuer Chunks und Kapitel-Zusammenfassungen (Befund 06.11.2026).
 *
 * Chunks tragen den Status als Spiegel `publicationStatus` (gesetzt von
 * `setDocPublication`, vom Ingest und vom Bestandsskript
 * `scripts/mirror-publication-status-to-chunks.ts`). Vorher musste vor
 * jeder Gast-Frage die Liste ALLER Entwurfs-Ids abgefragt und als
 * `fileId: { $nin: [...] }` in den Vektorsuch-Filter gesteckt werden —
 * zwei Datenbankrunden je Frage und ein Filter, der mit der Zahl der
 * Entwuerfe waechst. Jetzt ist es EIN Feld, dieselbe laxe Regel wie am
 * Meta-Dokument: `$ne: 'draft'` laesst Chunks ohne Feld durch.
 * `publicationStatus` steht als Token im Suchindex (vector-search-index.ts).
 */
export function chunkPublicationVisibilityFilter(): IndexFilter {
  return [f.ungleich('publicationStatus', 'draft')]
}

/**
 * Wendet den Draft-Ausschluss auf einen Chunk-/Summary-Filter an.
 *
 * - Wenn `userEmail` Owner/Mod ist: macht nichts (Owner sehen alles).
 * - Sonst: setzt `publicationStatus: { $ne: 'draft' }` in den Filter.
 *   Traegt der Filter das Feld schon, ist das ein Verdrahtungsfehler und
 *   wirft — kein stilles Ueberschreiben (no-silent-fallbacks).
 *
 * Der Filter wird IN-PLACE veraendert und auch zurueckgegeben (fluent style).
 */
export async function applyDraftExclusionToChunkFilter(
  filter: IndexFilter,
  libraryId: string,
  userEmail: string | undefined | null,
): Promise<IndexFilter> {
  const allowed = await canSeeDrafts(libraryId, userEmail)
  if (allowed) return filter
  const vorhanden = filter.find((b) => 'feld' in b && b.feld === 'publicationStatus')
  if (vorhanden) {
    throw new Error(`applyDraftExclusionToChunkFilter: Filter traegt schon publicationStatus (${JSON.stringify(vorhanden)})`)
  }
  filter.push(...chunkPublicationVisibilityFilter())
  return filter
}
