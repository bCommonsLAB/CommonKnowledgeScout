/**
 * @fileoverview Dritte Umsetzung des Twin-Index: ueber die Web-Instanz (Welle H2).
 *
 * Lesen (Twins, Artefakt-Text, Bild-Fragmente, Korrektur-Kandidaten) geht an
 * die Fern-Route `twins.*`; alles, was Twins anlegt oder aendert, kommt mit H3.
 */
import 'server-only'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { alsListe, alsObjektOderNull, fernLesen, schreibenKommtMitH3, WebInstanzFehler } from '@/lib/verbindung/fern-lesen'
import type { KorrekturRohZeile, ShadowTwinDocument } from './shadow-twin-repo'
import type { ShadowTwinSpeicher } from './shadow-twin-speicher'

export function webShadowTwins(ort: WebInstanzOrt): ShadowTwinSpeicher {
  const lies = async (aufruf: string, argumente: Record<string, unknown>, libraryId: string): Promise<unknown> => {
    if (libraryId !== ort.libraryId) throw new Error(`Twins der Library ${libraryId} über den Ort von ${ort.libraryId} gelesen.`)
    return fernLesen(ort, aufruf, argumente)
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
    schreibeArtefakt: async () => schreibenKommtMitH3('Artefakt schreiben'),
    aendereArtefaktText: async () => schreibenKommtMitH3('Artefakt ändern'),
    entferneArtefakt: async () => schreibenKommtMitH3('Artefakt entfernen'),
    entferneArtefakte: async () => schreibenKommtMitH3('Artefakte entfernen'),
    loesche: async () => schreibenKommtMitH3('Twin löschen'),
    setzeQuellkennung: async () => schreibenKommtMitH3('Quellkennung setzen'),
    ersetzeFragment: async () => schreibenKommtMitH3('Bild-Fragment ersetzen'),
    findeFragment: async (libraryId, suche) =>
      alsObjektOderNull<Record<string, unknown>>(await lies('twins.findeFragment', { suche }, libraryId), 'twins.findeFragment'),
    korrekturKandidaten: async (libraryId) =>
      alsListe<KorrekturRohZeile>(await lies('twins.korrekturKandidaten', {}, libraryId), 'twins.korrekturKandidaten'),
  }
}
