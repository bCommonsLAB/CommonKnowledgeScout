/**
 * @fileoverview Dritte Umsetzung des Twin-Index: ueber die Web-Instanz (Wellen H2, H3).
 *
 * Lesen (Twins, Artefakt-Text, Bild-Fragmente, Korrektur-Kandidaten) geht an
 * die Fern-Route `twins.*`. Welle H3: Artefakte schreiben, aendern, entfernen,
 * Twin loeschen, Quellkennung und Bild-Fragment setzen gehen an
 * `twins.<methode>` mit dem Recht `library-mitgestalten`; die Web-Instanz
 * setzt Library und Person selbst. Die Twin-Dateien im Ordner schreibt der
 * Helfer (Welle H3b), hier geht nur der Index.
 */
import 'server-only'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { alsErledigt, alsListe, alsObjektOderNull, fernLesen, fernSchreiben, WebInstanzFehler } from '@/lib/verbindung/fern-lesen'
import type { KorrekturRohZeile, ShadowTwinDocument } from './shadow-twin-repo'
import type { ShadowTwinSpeicher } from './shadow-twin-speicher'

export function webShadowTwins(ort: WebInstanzOrt): ShadowTwinSpeicher {
  const lies = async (aufruf: string, argumente: Record<string, unknown>, libraryId: string): Promise<unknown> => {
    if (libraryId !== ort.libraryId) throw new Error(`Twins der Library ${libraryId} über den Ort von ${ort.libraryId} gelesen.`)
    return fernLesen(ort, aufruf, argumente)
  }
  const schreibe = async (aufruf: string, argumente: Record<string, unknown>, libraryId: string): Promise<Record<string, unknown>> => {
    if (libraryId !== ort.libraryId) throw new Error(`Twins der Library ${libraryId} über den Ort von ${ort.libraryId} geschrieben.`)
    const roh = await fernSchreiben(ort, aufruf, argumente)
    alsErledigt(roh, aufruf)
    return roh as Record<string, unknown>
  }
  return {
    lies: async (libraryId, sourceId) =>
      alsObjektOderNull<ShadowTwinDocument>(await lies('twins.lies', { sourceId }, libraryId), 'twins.lies'),
    liesViele: async (libraryId, sourceIds) =>
      alsListe<ShadowTwinDocument>(await lies('twins.liesViele', { sourceIds }, libraryId), 'twins.liesViele'),
    liesAlle: async (libraryId) => alsListe<ShadowTwinDocument>(await lies('twins.liesAlle', {}, libraryId), 'twins.liesAlle'),
    liesMitTransformationen: async (libraryId) =>
      alsListe<ShadowTwinDocument>(await lies('twins.liesMitTransformationen', {}, libraryId), 'twins.liesMitTransformationen'),
    async liesArtefaktMarkdown(libraryId, sourceId, key) {
      const roh = alsObjektOderNull<{ markdown?: unknown }>(await lies('twins.liesArtefaktMarkdown', { sourceId, key }, libraryId), 'twins.liesArtefaktMarkdown')
      if (roh === null) throw new WebInstanzFehler('fehler', 'Antwort der Web-Instanz auf „twins.liesArtefaktMarkdown“ fehlt.')
      return roh.markdown
    },
    async schreibeArtefakt({ libraryId, sourceId, kopf, key, record, binaryFragments, jetzt }) {
      const { sourceName, parentId } = kopf
      await schreibe('twins.schreibeArtefakt', { sourceId, kopf: { sourceName, parentId }, key, record, binaryFragments, jetzt }, libraryId)
    },
    async aendereArtefaktText({ libraryId, sourceId, key, markdown, frontmatter, jetzt }) {
      await schreibe('twins.aendereArtefaktText', { sourceId, key, markdown, frontmatter, jetzt }, libraryId)
    },
    entferneArtefakt: async (libraryId, sourceId, key, jetzt) =>
      (await schreibe('twins.entferneArtefakt', { sourceId, key, jetzt }, libraryId)).entfernt === true,
    async entferneArtefakte(libraryId, sourceId, keys, jetzt) {
      await schreibe('twins.entferneArtefakte', { sourceId, keys, jetzt }, libraryId)
    },
    async loesche(libraryId, sourceId) {
      await schreibe('twins.loesche', { sourceId }, libraryId)
    },
    setzeQuellkennung: async (libraryId, sourceId, quellkennung, jetzt) =>
      (await schreibe('twins.setzeQuellkennung', { sourceId, quellkennung, jetzt }, libraryId)).gesetzt === true,
    async ersetzeFragment(libraryId, sourceId, fragment, jetzt) {
      await schreibe('twins.ersetzeFragment', { sourceId, fragment, jetzt }, libraryId)
    },
    findeFragment: async (libraryId, suche) =>
      alsObjektOderNull<Record<string, unknown>>(await lies('twins.findeFragment', { suche }, libraryId), 'twins.findeFragment'),
    korrekturKandidaten: async (libraryId) =>
      alsListe<KorrekturRohZeile>(await lies('twins.korrekturKandidaten', {}, libraryId), 'twins.korrekturKandidaten'),
  }
}
