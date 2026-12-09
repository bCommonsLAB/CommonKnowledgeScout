/**
 * @fileoverview Dritte Umsetzung des Index: Galerie-Abfragen ueber die Web-Instanz (Welle H2).
 *
 * Je lesender Abfrage ein Aufruf `index.*` an die Fern-Route. Mit geht nur
 * die Filter-Beschreibung (`index-filter.ts`) und die Optionen der Abfrage;
 * Person und Sichtbarkeit der Sternzahl setzt die Web-Instanz selbst, darum
 * fallen `userEmail` und `starCountsPublic` hier weg. Den Index-Ort (Sammlung)
 * leitet die Web-Instanz aus ihrer eigenen Library ab.
 *
 * Welle H3: Vektoren schreiben und entfernen (`indexWebSchreiben`, Recht
 * `library-mitgestalten` an der Web-Instanz). Groessere Mengen teilt das
 * Geraet in Aufrufe zu hoechstens 100 Dokumenten. `libraryId` und `user`
 * setzt die Web-Instanz; sie gehen nicht mit. Die uebrigen schreibenden
 * Index-Abfragen (Uebersetzungen, Veroeffentlichung, Meta-Felder) haben keine
 * dritte Umsetzung und werfen fuer verbundene Libraries in der Wahl
 * (`waehleIndex`).
 *
 * Welle H4b-4: Mit jedem Schreiben geht das Einbettungsmodell der Library;
 * die Web-Instanz vergleicht Modell und Dimension mit ihrer Library. Den
 * Veroeffentlichungs-Status der Abschnitte spiegelt sie selbst aus ihrem
 * gespeicherten Meta-Dokument (`index.statusSpiegeln`); weicht er vom
 * erwarteten ab, wirft das Geraet.
 */
import 'server-only'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { alsErledigt, alsListe, alsObjektOderNull, alsZahl, fernLesen, fernSchreiben, WebInstanzFehler } from '@/lib/verbindung/fern-lesen'
import type { PublicationStatus } from './chunk-publication-status'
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

/** Teilt die Dokumente in Aufrufe (Grenze der Web-Instanz: `MAX_VEKTOREN_JE_AUFRUF`). */
const JE_AUFRUF = 100

/** Ohne Library und Person: Beides setzt die Web-Instanz. */
function ohneHerkunft(doc: object): Record<string, unknown> {
  const aus: Record<string, unknown> = { ...doc }
  delete aus.libraryId
  delete aus.user
  return aus
}

/** Antwort auf `index.statusSpiegeln`: der Status, den die Web-Instanz aus ihrem Meta-Dokument las. */
function gespiegelt(roh: unknown, erwartet: PublicationStatus): number {
  const a = objekt<{ status?: unknown; abschnitte?: unknown }>(roh, 'index.statusSpiegeln')
  if ((a.status !== 'draft' && a.status !== 'published') || typeof a.abschnitte !== 'number') {
    throw new WebInstanzFehler('fehler', 'Antwort der Web-Instanz auf „index.statusSpiegeln“ hat eine unbekannte Form.')
  }
  if (a.status !== erwartet) {
    throw new WebInstanzFehler('fehler', `Die Web-Instanz spiegelt „${a.status}“ an die Abschnitte, erwartet war „${erwartet}“.`)
  }
  return a.abschnitte
}

export const indexWebSchreiben = {
  upsertVectors: (vectors: Array<Omit<VectorDocument, '_id'> & { _id: string }>, dimension: number, modell: string) => async (w: WebInstanzOrt) => {
    for (let i = 0; i < vectors.length; i += JE_AUFRUF) {
      const teil = vectors.slice(i, i + JE_AUFRUF).map(ohneHerkunft)
      alsErledigt(await fernSchreiben(w, 'index.upsertVectors', { vectors: teil, dimension, modell }), 'index.upsertVectors')
    }
  },
  upsertVectorMeta: (metaDoc: object, dimension: number, modell: string) => async (w: WebInstanzOrt) =>
    alsErledigt(await fernSchreiben(w, 'index.upsertVectorMeta', { metaDoc: ohneHerkunft(metaDoc), dimension, modell }), 'index.upsertVectorMeta'),
  statusSpiegeln: (fileId: string, erwartet: PublicationStatus) => async (w: WebInstanzOrt) =>
    gespiegelt(await fernSchreiben(w, 'index.statusSpiegeln', { fileId }), erwartet),
  deleteVectorsByFileId: (fileId: string) => async (w: WebInstanzOrt) =>
    alsErledigt(await fernSchreiben(w, 'index.deleteVectorsByFileId', { fileId }), 'index.deleteVectorsByFileId'),
}
