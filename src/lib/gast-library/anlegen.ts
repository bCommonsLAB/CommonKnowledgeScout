/**
 * Gast-Library anlegen (ADR 0017): der EINE Weg, auf dem ein Gast-Vermerk
 * entsteht. Eine spaetere Grenze (Anzahl, Laufzeit) gehoert hierher, vor den
 * Vermerk.
 *
 * Reihenfolge: Vermerk (reserviert den Ordner), Ordner, Nachricht an den
 * Gastgeber vormerken, Library speichern. Scheitert etwas, bleibt nichts zurueck.
 */

import 'server-only'
import { randomUUID } from 'crypto'
import { normalizeEmail } from '@/lib/auth/user-email'
import { isDetailViewType } from '@/lib/detail-view-types/registry'
import { baueLibrary } from '@/lib/library-setup/entwurf'
import { legeVerzeichnisAn } from '@/lib/mcp/bibliothek-zielordner'
import { GastOrdnerBelegtFehler, legeGastVermerkAn, loescheGastVermerk, type GastVermerk } from '@/lib/repositories/gast-speicher-repo'
import { LibraryService } from '@/lib/services/library-service'
import type { StorageProvider } from '@/lib/storage/types'
import type { GastLibraryAngelegt } from '@/types/gast-library'
import { GastFehler } from './fehler'
import { gastgeberProvider, ordnerName, pruefeGaesteOrdner, speicherAntwortetNicht, verlangeGastgeber } from './gastgeber'
import { merkeGastEreignis } from './meldungen'
import { ordnerFuerGast } from './person-ordner'
import { GAST_SPEICHER_TYP } from './zugang'

const BELEGT = 'In deinem Ordner gibt es diesen Namen schon. Bitte einen anderen Namen wählen.'

/** Kennung des Ordners am Ende des Pfads; der Pfad muss bestehen. */
async function kennungVon(provider: StorageProvider, pfad: string): Promise<string> {
  let aktuell = 'root'
  for (const teil of pfad.split('/').filter(Boolean)) {
    const treffer = (await provider.listItemsById(aktuell)).find((k) => k.type === 'folder' && k.metadata.name === teil)
    if (!treffer) throw new Error('Gäste-Ordner nicht gefunden')
    aktuell = treffer.id
  }
  return aktuell
}

/** Legt den neuen Ordner an; einen vorhandenen uebernimmt der Gast nie. Ergebnis: Rueckweg, falls spaeter etwas scheitert. */
async function legeOrdnerAn(vermerk: GastVermerk, ordner: string, name: string): Promise<() => Promise<void>> {
  try {
    const provider = await gastgeberProvider(vermerk.gastgeberEmail, vermerk.verbindungId)
    await legeVerzeichnisAn(provider, ordner)
    const eltern = await kennungVon(provider, ordner)
    const da = (await provider.listItemsById(eltern)).some((k) => k.metadata.name.toLowerCase() === name.toLowerCase())
    if (da) throw new GastFehler(BELEGT, 409)
    const neu = await provider.createFolder(eltern, name)
    return async () => {
      if ((await provider.listItemsById(neu.id)).length === 0) await provider.deleteItem(neu.id)
    }
  } catch (error) {
    if (error instanceof GastFehler) throw error
    throw speicherAntwortetNicht('Ordner für Gast-Library anlegen', error)
  }
}

export async function legeGastLibraryAn(email: string, roh: unknown): Promise<GastLibraryAngelegt> {
  const e = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const name = ordnerName(e.name, 'Name')
  if (typeof e.inhaltstyp !== 'string' || !isDetailViewType(e.inhaltstyp)) throw new GastFehler('Bitte wählen, was die Library enthalten wird.', 400)
  const gastgeber = await verlangeGastgeber(email, e.gastgeber)
  // Der Gastgeber kann seither eine Library ueber den Gaeste-Ordner gelegt haben.
  const ordner = `${gastgeber.ordner}/${await ordnerFuerGast(gastgeber.konto, email)}`
  await pruefeGaesteOrdner(gastgeber.kontoEmail, gastgeber.verbindungId, ordner)

  const vermerk: GastVermerk = {
    _id: randomUUID(), gastgeberKonto: gastgeber.konto, gastgeberEmail: gastgeber.kontoEmail, gast: normalizeEmail(email),
    verbindungId: gastgeber.verbindungId, pfad: `${ordner}/${name}`, angelegtAm: new Date(),
  }
  try {
    await legeGastVermerkAn(vermerk)
  } catch (error) {
    if (error instanceof GastOrdnerBelegtFehler) throw new GastFehler(BELEGT, 409)
    throw error
  }

  const service = LibraryService.getInstance()
  const library = baueLibrary({
    id: vermerk._id, name, inhaltstyp: e.inhaltstyp,
    speicher: { typ: GAST_SPEICHER_TYP, verzeichnis: vermerk.pfad }, storageConnectionId: vermerk.verbindungId,
  })
  let zurueck: (() => Promise<void>) | null = null
  try {
    zurueck = await legeOrdnerAn(vermerk, ordner, name)
    await merkeGastEreignis(vermerk, name, { was: 'angelegt' })
    if (!(await service.updateLibrary(email, library))) throw new Error('Library nicht gespeichert')
  } catch (error) {
    // `updateLibrary` kann nach dem Speichern noch scheitern: Dann gibt es die Library.
    if (!(await service.isOwner(email, library.id))) {
      await raeumeAuf(library.id, zurueck)
      throw error
    }
    console.error('[gast-library] Angelegt, aber mit Fehler danach:', { libraryId: library.id, fehler: error instanceof Error ? error.name : typeof error })
  }
  return { library: service.toClientLibraries([library])[0] }
}

/** Ordner vor Vermerk: Solange der Vermerk steht, kann niemand denselben Ordner bekommen. */
async function raeumeAuf(libraryId: string, zurueck: (() => Promise<void>) | null): Promise<void> {
  try {
    await zurueck?.()
  } catch (error) {
    console.error('[gast-library] Leerer Ordner bleibt liegen:', { libraryId, art: error instanceof Error ? error.name : typeof error })
  }
  await loescheGastVermerk(libraryId)
}
