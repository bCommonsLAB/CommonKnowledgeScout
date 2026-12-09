/**
 * @fileoverview Schreibende Fern-Aufrufe des Index mit Vektoren (Wellen H3, H4b-4).
 *
 * Ein Helfer, der ein Dokument erschliesst, legt Abschnitte, Kapitel und das
 * Meta-Dokument mit ihren Vektoren in den Index der Web-Instanz und entfernt
 * sie wieder. Recht `library-mitgestalten`. Den Index-Ort (Sammlung) leitet
 * die Web-Instanz aus IHRER Library ab; `libraryId` und `user` jedes
 * Dokuments setzt sie selbst. Ein Vektor mit falscher Laenge ist ein Fehler,
 * kein Kuerzen (wie in `upsertVectors`).
 *
 * Welle H4b-4 (E17 a): Das ist der Schreibweg fuer den Index einer
 * Buero-Library; einen zweiten gibt es nicht. Dazu prueft die Web-Instanz
 * Modell und Dimension gegen ihre Library, die Freigabe des Meta-Dokuments,
 * legt Abschnitte als Entwurf ab und spiegelt den Status erst aus dem
 * gespeicherten Meta-Dokument (`index.statusSpiegeln`, `fern-index-pruefen.ts`).
 */
import 'server-only'
import { getEmbeddingDimensionForModel, getEmbeddingModelForLibrary } from '@/lib/chat/config'
import { publicationStatusAus, setChunkPublicationStatus } from '@/lib/repositories/chunk-publication-status'
import { indexOrtFuer } from '@/lib/repositories/index-ort'
import { deleteVectorsByFileId, getMetaByFileId, upsertVectorMeta, upsertVectors, type VectorDocument } from '@/lib/repositories/vector-repo'
import type { Library } from '@/types/library'
import { FernArgumentFehler, ganzzahl, liste, objekt, text } from './fern-argumente'
import { libraryAus, type FernEintrag, type FernKontext } from './fern-eintrag'
import { pruefeEinbettungDerLibrary, pruefeFreigabeImIndex, STATUS_VOM_GERAET } from './fern-index-pruefen'

/** Hoechstens so viele Dokumente je Aufruf; das Geraet teilt groessere Mengen. */
export const MAX_VEKTOREN_JE_AUFRUF = 100
const ARTEN: ReadonlySet<string> = new Set(['chunk', 'chapterSummary', 'meta'])

/** Dimension aus den Argumenten; Modell und Dimension muessen zur Library der Web-Instanz passen. */
function dimension(a: Record<string, unknown>, library: Library): number {
  const dim = ganzzahl(a, 'dimension', 8, 8192)
  const chat = library.config?.chat
  pruefeEinbettungDerLibrary(
    { modell: text(a, 'modell'), dimension: dim },
    { modell: getEmbeddingModelForLibrary(chat), dimension: getEmbeddingDimensionForModel(chat) },
  )
  return dim
}

function vektor(roh: unknown, dim: number, wo: string): number[] | undefined {
  if (roh === undefined) return undefined
  if (!Array.isArray(roh) || roh.length !== dim || !roh.every((z) => typeof z === 'number' && Number.isFinite(z))) {
    throw new FernArgumentFehler(`${wo}: Vektor muss ${dim} endliche Zahlen haben.`)
  }
  return roh as number[]
}

/** Ein Index-Dokument vom Geraet; Library und Person kommen von der Web-Instanz. */
function dokument(roh: unknown, k: FernKontext, dim: number, wo: string): VectorDocument {
  const d = objekt({ d: roh }, 'd')
  const kind = text(d, 'kind')
  if (!ARTEN.has(kind)) throw new FernArgumentFehler(`${wo}: unbekannte Art ${JSON.stringify(kind)}`)
  const geprueft = {
    ...d, _id: text(d, '_id'), kind: kind as VectorDocument['kind'], fileId: text(d, 'fileId'),
    embedding: vektor(d.embedding, dim, wo), libraryId: libraryAus(k).id, user: k.person.userEmail,
  }
  if (geprueft.embedding === undefined) delete geprueft.embedding
  return geprueft as VectorDocument
}

function schreiben(lauf: (k: FernKontext) => Promise<Record<string, unknown> | void>): FernEintrag {
  return {
    recht: 'library-mitgestalten',
    ausfuehren: async (k) => ({ ok: true, ...((await lauf(k)) ?? {}) }),
  }
}

export const FERN_SCHREIBEN_INDEX: Record<string, FernEintrag> = {
  'index.upsertVectors': schreiben(async (k) => {
    const library = libraryAus(k)
    const dim = dimension(k.argumente, library)
    const roh = liste(k.argumente, 'vectors')
    if (roh.length > MAX_VEKTOREN_JE_AUFRUF) throw new FernArgumentFehler(`Mehr als ${MAX_VEKTOREN_JE_AUFRUF} Dokumente je Aufruf.`)
    // H4b-4: erst Entwurf; den Status setzt `index.statusSpiegeln` aus dem gespeicherten Meta-Dokument.
    const vectors = roh.map((v, i) => ({ ...dokument(v, k, dim, `vectors[${i}]`), publicationStatus: STATUS_VOM_GERAET }))
    if (vectors.some((v) => v.kind === 'meta')) throw new FernArgumentFehler('Meta-Dokumente gehen über „index.upsertVectorMeta“.')
    await upsertVectors(indexOrtFuer(library), vectors, dim, library)
  }),
  'index.upsertVectorMeta': schreiben(async (k) => {
    const library = libraryAus(k)
    const dim = dimension(k.argumente, library)
    const meta = dokument({ ...objekt(k.argumente, 'metaDoc'), kind: 'meta', _id: 'meta' }, k, dim, 'metaDoc')
    const freigabe = pruefeFreigabeImIndex(meta.docMetaJson, library.config)
    const ohneKennung: Partial<VectorDocument> = { ...meta }
    delete ohneKennung._id
    delete ohneKennung.kind
    await upsertVectorMeta(indexOrtFuer(library), ohneKennung as Omit<VectorDocument, '_id' | 'kind'> & { fileId: string }, dim, library)
    return { freigabe }
  }),
  'index.statusSpiegeln': schreiben(async (k) => {
    const ort = indexOrtFuer(libraryAus(k))
    const fileId = text(k.argumente, 'fileId')
    const meta = await getMetaByFileId(ort, fileId)
    if (!meta) throw new FernArgumentFehler(`Kein Meta-Dokument zu ${fileId} im Index; erst „index.upsertVectorMeta“.`)
    const status = publicationStatusAus(meta.docMetaJson as Record<string, unknown> | undefined)
    return { status, abschnitte: await setChunkPublicationStatus(ort, fileId, status) }
  }),
  'index.deleteVectorsByFileId': schreiben(async (k) => {
    await deleteVectorsByFileId(indexOrtFuer(libraryAus(k)), text(k.argumente, 'fileId'))
  }),
}
