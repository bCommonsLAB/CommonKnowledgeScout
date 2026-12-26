/**
 * @fileoverview Letzter Stand der Freigaben je Library („Wer hat Zugriff?“).
 *
 * @description
 * Genau ein Dokument je Library; eine Pruefung ersetzt es, einen Verlauf gibt es
 * nicht. Es enthaelt Personen, die nichts von dieser App wissen: nur Name,
 * Kennung, Recht und die Adresse zum Zuordnen. Es geht nie in `library.json`,
 * Sicherung, Export, Website, Embed, Protokoll oder Logs und verschwindet mit
 * der Library (`docs/contracts/zugriffe-anzeigen.md`). Eine Sammlung fuer alle
 * Libraries statt einer je Library: ein Dokument lohnt keine eigene.
 *
 * @module repositories
 */

import 'server-only'
import { randomUUID } from 'crypto'
import { brauchtMongoForm, verlangeMongoDb } from '@/lib/db/umsetzung'
import { getCollection } from '@/lib/mongodb-service'
import type { ZugriffeFehler, ZugriffeNichtMoeglich, ZugriffeTeilweise } from '@/lib/storage/types'

const SAMMLUNG = 'library_zugriffsstand'

/** Antwort einer Person auf „Wer ist das?“. Nur Anzeige, nie ein Recht. */
export interface ZuordnungVonHand {
  /** Kennung des Kontos im Speicher. */
  kennung: string
  /** Person der Library (normalisierte Adresse); `null` heisst „Niemand von hier“. */
  email: string | null
  von: string
  am: Date
}

export interface Zugriffsstand {
  /** Kennung der Library. */
  _id: string
  /** Fingerabdruck des Speicherorts; zieht die Library um, gilt der Stand nicht mehr. */
  ort: string
  ergebnis: ZugriffeTeilweise | ZugriffeNichtMoeglich | null
  geprueftAm: Date | null
  /** Juengster Fehlversuch nach dem Stand; `null` nach einer gelungenen Pruefung. */
  fehler: (Omit<ZugriffeFehler, 'art' | 'speicher'> & { speicher: ZugriffeFehler['speicher'] | null; am: Date }) | null
  zuordnungen: ZuordnungVonHand[]
  /** Zufall fuer die Verweise an die Oberflaeche. */
  salz: string
}

async function sammlung() {
  verlangeMongoDb(SAMMLUNG)
  return getCollection<Zugriffsstand>(SAMMLUNG)
}

/** `null`, wenn nie geprueft wurde oder der Stand zu einem anderen Speicherort gehoert. */
export async function ladeZugriffsstand(libraryId: string, ort: string): Promise<Zugriffsstand | null> {
  const stand = await (await sammlung()).findOne({ _id: libraryId })
  return stand && stand.ort === ort ? stand : null
}

export async function ersetzeZugriffsstand(libraryId: string, ort: string, ergebnis: NonNullable<Zugriffsstand['ergebnis']>): Promise<void> {
  const neu = { ergebnis, geprueftAm: new Date(), fehler: null }
  // Zuordnungen von Hand bleiben, solange die Freigabe besteht. In EINEM Schritt, damit
  // eine Zuordnung waehrend der Pruefung nicht verloren geht.
  const kennungen = ergebnis.art === 'teilweise' ? [...ergebnis.eintraege.map((e) => e.kennung), ergebnis.ordner.besitzerKennung].filter((k) => k !== null) : []
  const col = await sammlung()
  const { matchedCount } = await col.updateOne({ _id: libraryId, ort }, { $set: neu, $pull: { zuordnungen: { kennung: { $nin: kennungen } } } })
  if (matchedCount === 0) await col.updateOne({ _id: libraryId }, { $set: { ...neu, ...frisch(ort) } }, { upsert: true })
}

/** Neuer Speicherort: Dieselbe Kennung kann dort jemand anderes sein. */
const frisch = (ort: string) => ({ ort, zuordnungen: [], salz: randomUUID() })

/** `false`, wenn Stand oder Freigabe inzwischen andere sind oder gerade jemand anderes zuordnet. */
export async function speichereZuordnung(libraryId: string, ort: string, zuordnung: ZuordnungVonHand): Promise<boolean> {
  const { kennung } = zuordnung
  const col = await sammlung()
  await col.updateOne({ _id: libraryId, ort }, { $pull: { zuordnungen: { kennung } } })
  const { matchedCount } = await col.updateOne({
    _id: libraryId, ort, 'zuordnungen.kennung': { $ne: kennung },
    $or: [{ 'ergebnis.eintraege.kennung': kennung }, { 'ergebnis.ordner.besitzerKennung': kennung }],
  }, { $push: { zuordnungen: zuordnung } })
  return matchedCount > 0
}

/** Verlaesst jemand die Library, enden seine Zuordnungen. Ohne MongoDB gibt es keine. */
export async function loescheZuordnungen(libraryId: string, email: string): Promise<void> {
  if (!brauchtMongoForm()) return
  await (await sammlung()).updateOne({ _id: libraryId }, { $pull: { zuordnungen: { email } } })
}

/** Ein Fehlversuch laesst den vorigen Stand stehen, wenn er zum selben Ort gehoert. */
export async function vermerkeZugriffsfehler(libraryId: string, ort: string, fehler: Omit<NonNullable<Zugriffsstand['fehler']>, 'am'>): Promise<void> {
  const vermerk = { ...fehler, am: new Date() }
  const alt = await ladeZugriffsstand(libraryId, ort)
  await (await sammlung()).updateOne({ _id: libraryId }, { $set: alt ? { fehler: vermerk } : { ...frisch(ort), ergebnis: null, geprueftAm: null, fehler: vermerk } }, { upsert: true })
}

/** Mit der Library loeschen. Ohne MongoDB (Desktop-App) gibt es keinen Stand. */
export async function loescheZugriffsstand(libraryId: string): Promise<void> {
  if (!brauchtMongoForm()) return
  await (await sammlung()).deleteOne({ _id: libraryId })
}
