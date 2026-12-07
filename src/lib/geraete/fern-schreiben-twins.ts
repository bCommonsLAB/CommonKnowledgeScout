/**
 * @fileoverview Schreibende Fern-Aufrufe des Twin-Index (Welle H3).
 *
 * Twins anlegen und aendern heisst an der Web-Instanz: den Twin-Index der
 * Library mitfuehren (Artefakte, Bild-Fragmente, Quellkennung). Die Dateien
 * selbst schreibt der Helfer in seinen Ordner (Welle H3b); hier geht nur der
 * Index. Recht `library-mitgestalten` (Besitzerin und Co-Creators, ADR 0011).
 *
 * Library und Person setzt die Web-Instanz: Die Kennung der Library kommt aus
 * der Pruefung, `kopf.userEmail` ist immer die Person des Schluessels. Jedes
 * Argument wird mit Typ uebernommen; Schluessel mit `$` hat `argumenteObjekt`
 * schon abgelehnt, die Art eines Artefakts kommt aus einer festen Liste.
 */
import 'server-only'
import type { ArtifactKey } from '@/lib/shadow-twin/artifact-types'
import type { Quellkennung } from '@/lib/shadow-twin/quellkennung'
import type { MongoBinaryFragment, ShadowTwinArtifactRecord } from '@/lib/repositories/shadow-twin-repo'
import { shadowTwinSpeicher } from '@/lib/repositories/shadow-twin-repo'
import type { ShadowTwinSpeicher } from '@/lib/repositories/shadow-twin-speicher'
import { FernArgumentFehler, isoZeit, liste, objekt, text } from './fern-argumente'
import { libraryAus, type FernEintrag, type FernKontext } from './fern-eintrag'
import { artefaktSchluessel } from './fern-lesen-twins'

const MAX_FRAGMENTE = 2000
const MAX_SCHLUESSEL = 200

function freiesObjekt(roh: unknown, wo: string): Record<string, unknown> {
  if (roh === null || typeof roh !== 'object' || Array.isArray(roh)) throw new FernArgumentFehler(`${wo} muss ein Objekt sein.`)
  return roh as Record<string, unknown>
}

function eintrag(roh: Record<string, unknown>): ShadowTwinArtifactRecord {
  const markdown = roh.markdown
  if (typeof markdown !== 'string') throw new FernArgumentFehler('Artefakt ohne Text (markdown).')
  const frontmatter = roh.frontmatter === undefined ? undefined : freiesObjekt(roh.frontmatter, 'frontmatter')
  return { markdown, frontmatter, createdAt: isoZeit(roh, 'createdAt'), updatedAt: isoZeit(roh, 'updatedAt') }
}

function fragment(roh: unknown, wo: string): MongoBinaryFragment {
  const f = freiesObjekt(roh, wo)
  text(f, 'name')
  return f as unknown as MongoBinaryFragment
}

function fragmente(a: Record<string, unknown>): Array<Record<string, unknown>> | undefined {
  if (a.binaryFragments === undefined) return undefined
  const l = liste(a, 'binaryFragments')
  if (l.length > MAX_FRAGMENTE) throw new FernArgumentFehler(`Mehr als ${MAX_FRAGMENTE} Bild-Fragmente.`)
  return l.map((f, i) => fragment(f, `binaryFragments[${i}]`) as unknown as Record<string, unknown>)
}

function schluesselListe(a: Record<string, unknown>): ArtifactKey[] {
  const l = liste(a, 'keys')
  if (l.length > MAX_SCHLUESSEL) throw new FernArgumentFehler(`Mehr als ${MAX_SCHLUESSEL} Artefakte auf einmal.`)
  return l.map((k, i) => artefaktSchluessel(freiesObjekt(k, `keys[${i}]`)))
}

function quellkennung(a: Record<string, unknown>): Quellkennung {
  const q = objekt(a, 'quellkennung')
  const size = q.sourceSize
  if (typeof size !== 'number' || !Number.isInteger(size) || size < 0) throw new FernArgumentFehler('Quellkennung: Größe ist keine ganze Zahl.')
  const hash = text(q, 'sourceContentHash')
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new FernArgumentFehler('Quellkennung: Prüfsumme hat nicht die Form SHA-256.')
  return { sourceContentHash: hash, sourceSize: size, sourceHashedAt: isoZeit(q, 'sourceHashedAt') }
}

/** Schreiben mit dem Speicher der gepruefen Library; Antwort `{ ok: true, … }`. */
function schreiben(lauf: (s: ShadowTwinSpeicher, id: string, k: FernKontext) => Promise<Record<string, unknown> | void>): FernEintrag {
  return {
    recht: 'library-mitgestalten',
    ausfuehren: async (k) => {
      const id = libraryAus(k).id
      const mehr = await lauf(await shadowTwinSpeicher(id), id, k)
      return { ok: true, ...(mehr ?? {}) }
    },
  }
}

export const FERN_SCHREIBEN_TWINS: Record<string, FernEintrag> = {
  'twins.schreibeArtefakt': schreiben(async (s, id, k) => {
    const kopf = objekt(k.argumente, 'kopf')
    await s.schreibeArtefakt({
      libraryId: id,
      sourceId: text(k.argumente, 'sourceId'),
      kopf: { userEmail: k.person.userEmail, sourceName: text(kopf, 'sourceName'), parentId: text(kopf, 'parentId') },
      key: artefaktSchluessel(objekt(k.argumente, 'key')),
      record: eintrag(objekt(k.argumente, 'record')),
      binaryFragments: fragmente(k.argumente),
      jetzt: isoZeit(k.argumente, 'jetzt'),
    })
  }),
  'twins.aendereArtefaktText': schreiben(async (s, id, k) => {
    const markdown = k.argumente.markdown
    if (typeof markdown !== 'string') throw new FernArgumentFehler('Argument „markdown“ fehlt.')
    const fm = k.argumente.frontmatter === undefined ? undefined : objekt(k.argumente, 'frontmatter')
    await s.aendereArtefaktText({
      libraryId: id, sourceId: text(k.argumente, 'sourceId'), key: artefaktSchluessel(objekt(k.argumente, 'key')),
      markdown, frontmatter: fm, jetzt: isoZeit(k.argumente, 'jetzt'),
    })
  }),
  'twins.entferneArtefakt': schreiben(async (s, id, k) => ({
    entfernt: await s.entferneArtefakt(id, text(k.argumente, 'sourceId'), artefaktSchluessel(objekt(k.argumente, 'key')), isoZeit(k.argumente, 'jetzt')),
  })),
  'twins.entferneArtefakte': schreiben(async (s, id, k) => {
    await s.entferneArtefakte(id, text(k.argumente, 'sourceId'), schluesselListe(k.argumente), isoZeit(k.argumente, 'jetzt'))
  }),
  'twins.loesche': schreiben(async (s, id, k) => {
    await s.loesche(id, text(k.argumente, 'sourceId'))
  }),
  'twins.setzeQuellkennung': schreiben(async (s, id, k) => ({
    gesetzt: await s.setzeQuellkennung(id, text(k.argumente, 'sourceId'), quellkennung(k.argumente), isoZeit(k.argumente, 'jetzt')),
  })),
  'twins.ersetzeFragment': schreiben(async (s, id, k) => {
    await s.ersetzeFragment(id, text(k.argumente, 'sourceId'), fragment(k.argumente.fragment, 'fragment'), isoZeit(k.argumente, 'jetzt'))
  }),
}
