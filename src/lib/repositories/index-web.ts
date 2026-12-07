/**
 * @fileoverview Dritte Umsetzung des Index: Galerie-Abfragen ueber die Web-Instanz (Welle H2).
 *
 * Je lesender Abfrage ein Aufruf `index.*` an die Fern-Route. Mit geht nur
 * die Filter-Beschreibung (`index-filter.ts`) und die Optionen der Abfrage;
 * Person und Sichtbarkeit der Sternzahl setzt die Web-Instanz selbst, darum
 * fallen `userEmail` und `starCountsPublic` hier weg. Den Index-Ort (Sammlung)
 * leitet die Web-Instanz aus ihrer eigenen Library ab.
 *
 * Schreibende Index-Abfragen (Vektoren, Uebersetzungen, Veroeffentlichung)
 * haben keine dritte Umsetzung und werfen fuer verbundene Libraries in der
 * Wahl (`waehleIndex`); sie kommen mit Welle H3.
 */
import 'server-only'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { alsListe, alsObjektOderNull, alsZahl, fernLesen, WebInstanzFehler } from '@/lib/verbindung/fern-lesen'
import type { IndexAuswahl, IndexFilter } from './index-filter'
import type { IndexProjektion, IndexZeile } from './index-meta-lesen'
import type { aggregateFacets, findDocs, findDocsGrouped, VectorDocument } from './vector-repo'
import type { DocFieldSumsResult } from './vector-repo-sums'

type Galerie = Awaited<ReturnType<typeof findDocs>>
type Gruppen = Awaited<ReturnType<typeof findDocsGrouped>>
type Facetten = Awaited<ReturnType<typeof aggregateFacets>>

/** Optionen ohne Person und Sternzahl-Sichtbarkeit; unbestimmte Werte fallen weg. */
function ohnePerson(options: object): Record<string, unknown> {
  const aus: Record<string, unknown> = {}
  for (const [k, w] of Object.entries(options)) {
    if (k !== 'userEmail' && k !== 'starCountsPublic' && w !== undefined) aus[k] = w
  }
  return aus
}

function objekt<T>(roh: unknown, aufruf: string): T {
  const o = alsObjektOderNull<T>(roh, aufruf)
  if (o === null) throw new WebInstanzFehler('fehler', `Antwort der Web-Instanz auf „${aufruf}“ fehlt.`)
  return o
}

export const indexWeb = {
  findDocs: (filter: IndexFilter, options: object) => async (w: WebInstanzOrt) =>
    objekt<Galerie>(await fernLesen(w, 'index.findDocs', { filter, options: ohnePerson(options) }), 'index.findDocs'),
  findDocsGrouped: (filter: IndexFilter, options: object) => async (w: WebInstanzOrt) =>
    objekt<Gruppen>(await fernLesen(w, 'index.findDocsGrouped', { filter, options: ohnePerson(options) }), 'index.findDocsGrouped'),
  aggregateFacets: (filter: IndexFilter, defs: Array<{ metaKey: string; type: string; label?: string }>, facetSelections: IndexAuswahl) =>
    async (w: WebInstanzOrt) =>
      objekt<Facetten>(await fernLesen(w, 'index.aggregateFacets', { filter, defs, facetSelections }), 'index.aggregateFacets'),
  distinctViewTypes: () => async (w: WebInstanzOrt) =>
    alsListe<string>(await fernLesen(w, 'index.distinctViewTypes'), 'index.distinctViewTypes'),
  feldSummen: (filter: IndexFilter, fields: string[]) => async (w: WebInstanzOrt) =>
    objekt<DocFieldSumsResult>(await fernLesen(w, 'index.feldSummen', { filter, fields }), 'index.feldSummen'),
  countMetaDocs: () => async (w: WebInstanzOrt) => alsZahl(await fernLesen(w, 'index.countMetaDocs'), 'index.countMetaDocs'),
  findMetaDoc: (fileId: string, projection: IndexProjektion) => async (w: WebInstanzOrt) =>
    alsObjektOderNull<IndexZeile>(await fernLesen(w, 'index.findMetaDoc', { fileId, projection }), 'index.findMetaDoc'),
  findMetaDocBySlug: (slug: string) => async (w: WebInstanzOrt) =>
    alsObjektOderNull<IndexZeile>(await fernLesen(w, 'index.findMetaDocBySlug', { slug }), 'index.findMetaDocBySlug'),
  listMetaDocsForSlugScan: (limit: number) => async (w: WebInstanzOrt) =>
    alsListe<IndexZeile>(await fernLesen(w, 'index.listMetaDocsForSlugScan', { limit }), 'index.listMetaDocsForSlugScan'),
  getByFileIds: (fileIds: string[]) => async (w: WebInstanzOrt) =>
    new Map(alsListe<[string, VectorDocument]>(await fernLesen(w, 'index.getByFileIds', { fileIds }), 'index.getByFileIds')),
}
