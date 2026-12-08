/**
 * @fileoverview Schreibende Fern-Aufrufe fuer Vorlagen (Welle H3b).
 *
 * Nach ADR 0015 ist die Datei unter `templates/` die Wahrheit, der Eintrag in
 * der Datenbank abgeleitet (`template-schreibweg.ts`). Bei einer Library
 * „Dateien bei den Helfern“ schreibt der Helfer die Datei in seinen Ordner;
 * hier geht nur der Eintrag an der Web-Instanz. Recht `library-mitgestalten`
 * (Besitzerin und Co-Creators, ADR 0011), wie Twin-Index und Vektoren.
 *
 * Library und Person setzt die Web-Instanz: `libraryId` aus der Pruefung,
 * `user` ist die Person des Schluessels, die Kennung `<libraryId>:<name>`
 * bildet sie selbst. Felder kommen nur aus einer festen Liste.
 */
import 'server-only'
import { templateSpeicher } from '@/lib/repositories/template-repo'
import type { TemplateAenderung } from '@/lib/repositories/template-speicher'
import type { TemplateDocument } from '@/lib/templates/template-types'
import { datum, FernArgumentFehler, objekt, text, textListe } from './fern-argumente'
import { libraryAus, type FernEintrag } from './fern-eintrag'

/** Felder einer Vorlage, die das Geraet setzen darf. */
const INHALT_FELDER = ['name', 'kind', 'metadata', 'systemprompt', 'markdownBody', 'creation'] as const
/** Felder, die eine Aenderung leeren darf (`undefined` reist nicht ueber JSON). */
const LEERBAR: ReadonlySet<string> = new Set(['kind', 'creation'])
const ARTEN: ReadonlySet<string> = new Set(['schema', 'wizard'])

function inhalt(roh: Record<string, unknown>, pflicht: boolean): Partial<TemplateDocument> {
  for (const feld of Object.keys(roh)) {
    if (!(INHALT_FELDER as readonly string[]).includes(feld)) throw new FernArgumentFehler(`Feld „${feld}“ einer Vorlage ist hier nicht erlaubt.`)
  }
  const aus: Partial<TemplateDocument> = {}
  if (pflicht || roh.name !== undefined) aus.name = text(roh, 'name')
  if (roh.kind !== undefined) {
    if (typeof roh.kind !== 'string' || !ARTEN.has(roh.kind)) throw new FernArgumentFehler(`Unbekannte Art einer Vorlage: ${JSON.stringify(roh.kind)}`)
    aus.kind = roh.kind as TemplateDocument['kind']
  }
  if (pflicht || roh.metadata !== undefined) aus.metadata = objekt(roh, 'metadata') as unknown as TemplateDocument['metadata']
  for (const feld of ['systemprompt', 'markdownBody'] as const) {
    if (pflicht || roh[feld] !== undefined) {
      if (typeof roh[feld] !== 'string') throw new FernArgumentFehler(`Feld „${feld}“ einer Vorlage ist kein Text.`)
      aus[feld] = roh[feld] as string
    }
  }
  if (roh.creation !== undefined) aus.creation = objekt(roh, 'creation') as unknown as TemplateDocument['creation']
  return aus
}

export const FERN_SCHREIBEN_VORLAGEN: Record<string, FernEintrag> = {
  'vorlagen.legeAn': {
    recht: 'library-mitgestalten',
    ausfuehren: async (k) => {
      const id = libraryAus(k).id
      const felder = inhalt(objekt(k.argumente, 'vorlage'), true)
      const name = felder.name as string
      const jetzt = new Date()
      const doc = {
        ...felder, _id: `${id}:${name}`, libraryId: id, user: k.person.userEmail,
        createdAt: jetzt, updatedAt: jetzt, version: 1,
      } as TemplateDocument
      await (await templateSpeicher(id)).legeAn(doc)
      return { ok: true, vorlage: doc }
    },
  },
  'vorlagen.aendere': {
    recht: 'library-mitgestalten',
    ausfuehren: async (k) => {
      const id = libraryAus(k).id
      const leeren = textListe(k.argumente, 'leeren', LEERBAR.size)
      for (const feld of leeren) if (!LEERBAR.has(feld)) throw new FernArgumentFehler(`Feld „${feld}“ lässt sich nicht leeren.`)
      const aenderung = { ...inhalt(objekt(k.argumente, 'aenderung'), false), updatedAt: datum(k.argumente, 'updatedAt') } as TemplateAenderung
      for (const feld of leeren) (aenderung as Record<string, unknown>)[feld] = undefined
      // Grenze immer die gepruefte Library: Eine fremde Kennung findet hier nichts.
      return { ok: true, vorlage: await (await templateSpeicher(id)).aendere(text(k.argumente, 'id'), id, aenderung) }
    },
  },
  'vorlagen.loesche': {
    recht: 'library-mitgestalten',
    ausfuehren: async (k) => {
      const id = libraryAus(k).id
      return { ok: true, geloescht: await (await templateSpeicher(id)).loesche(text(k.argumente, 'id'), id) }
    },
  },
}
