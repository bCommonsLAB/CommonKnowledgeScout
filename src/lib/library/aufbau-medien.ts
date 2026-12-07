/**
 * @fileoverview Medien beim Aufbau aus dem Ordner (ADR 0015, Stufe 2, Entscheid C1).
 *
 * @description
 * Schritt `medien` von `bibliothek_aus_verzeichnis`: legt jede Kopie unter
 * `.knowledgescout/medien/` in die Medienablage DIESER Instanz, unter der
 * eigenen Library, und schreibt Adressen in den Einstellungen um. Im Schritt
 * `index` schreibt derselbe Umschreiber die Adressen im Meta-Dokument jedes
 * aufgebauten Dokuments um. Umgeschrieben wird nur in der Datenbank (und in
 * `library.json`, die die Library nach `einstellungen` selbst fuehrt), nie in
 * Twin-Dateien — sonst veralteten ihre Embedding-Dateien.
 *
 * Umgeschrieben wird eine Adresse nur, wenn ihr Medium im Ordner liegt UND in
 * der eigenen Ablage verfuegbar ist; sonst steht sie in der Zeile.
 *
 * @module library/aufbau-medien
 */

import { getMetaByFileId } from '@/lib/repositories/vector-repo'
import { setzeMetaFelder } from '@/lib/repositories/index-dokumente-repo'
import type { IndexOrt } from '@/lib/repositories/index-ort'
import { medienAblagen } from './medien/ablage'
import { findeMedienVerweise, istEigeneLibrary, schreibeAdressenUm, zeichenketten, type MedienVerweis } from './medien/adressen'
import type { Library } from '@/types/library'
import type { MedienDatei } from './medien/ordner'

export interface MedienUmschreibung {
  umgeschrieben: number
  /** Adressen einer anderen Library ohne Kopie im Ordner — zeigen weiter dorthin. */
  ohneKopie?: string[]
  /** Kopie im Ordner, aber nicht in der eigenen Ablage (Schritt medien nicht gelaufen) — nicht umgeschrieben. */
  nichtHochgeladen?: string[]
}

export interface MedienUmschreiber {
  libraryId: string
  imOrdner: Map<string, MedienDatei>
  /** Prueft die Ablage fuer die Pfade der Verweise (je Pfad einmal je Lauf). */
  bereite(verweise: MedienVerweis[]): Promise<void>
  /** Neue Adresse oder null (bleibt). Erst nach `bereite`. */
  adresse(verweis: MedienVerweis): string | null
  /** Was an diesen Verweisen nicht umgeschrieben werden kann. */
  befund(verweise: MedienVerweis[]): Omit<MedienUmschreibung, 'umgeschrieben'>
}

/**
 * `annehmen`: nur pruefend — jede Kopie im Ordner gilt als verfuegbar, so zeigt
 * die Zahl `umgeschrieben`, was ein Schreiblauf umschriebe.
 */
export function erstelleUmschreiber(
  library: Pick<Library, 'id' | 'config'>, imOrdner: Map<string, MedienDatei>, optionen: { annehmen?: boolean } = {},
): MedienUmschreiber {
  const libraryId = library.id
  const ablage = medienAblagen(library.config)
  const verfuegbar = new Map<string, boolean>()
  return {
    libraryId,
    imOrdner,
    async bereite(verweise) {
      for (const { pfad } of verweise) {
        if (!imOrdner.has(pfad) || verfuegbar.has(pfad)) continue
        if (optionen.annehmen === true) {
          verfuegbar.set(pfad, true)
          continue
        }
        const { store, ablagePfad } = ablage(pfad, libraryId)
        verfuegbar.set(pfad, await store.exists(ablagePfad))
      }
    },
    adresse(verweis) {
      if (verfuegbar.get(verweis.pfad) !== true) return null
      const { store, ablagePfad } = ablage(verweis.pfad, libraryId)
      return store.getBlobUrl(ablagePfad)
    },
    befund(verweise) {
      const ohneKopie = [...new Set(verweise.filter((v) => !imOrdner.has(v.pfad) && !istEigeneLibrary(v, libraryId)).map((v) => v.adresse))]
      const nichtHochgeladen = [...new Set(verweise.filter((v) => imOrdner.has(v.pfad) && verfuegbar.get(v.pfad) === false).map((v) => v.pfad))]
      return { ...(ohneKopie.length ? { ohneKopie } : {}), ...(nichtHochgeladen.length ? { nichtHochgeladen } : {}) }
    },
  }
}

/** Schreibt die Adressen eines JSON-Werts um (Einstellungen). */
export async function schreibeWertUm<T>(wert: T, umschreiber: MedienUmschreiber): Promise<{ wert: T } & MedienUmschreibung> {
  const verweise = zeichenketten(wert).flatMap(findeMedienVerweise)
  await umschreiber.bereite(verweise)
  const neu = schreibeAdressenUm(wert, (v) => umschreiber.adresse(v))
  return { wert: neu.wert, umgeschrieben: neu.ersetzt, ...umschreiber.befund(verweise) }
}

const META_BLEIBT = new Set(['_id', 'kind', 'fileId', 'libraryId', 'user', 'embedding'])

/** Nach dem Ingest eines Dokuments: Adressen im Meta-Dokument (oberste Ebene und docMetaJson) umschreiben. */
export async function setzeMedienAdressen(ort: IndexOrt, fileId: string, umschreiber: MedienUmschreiber): Promise<MedienUmschreibung> {
  const meta = await getMetaByFileId(ort, fileId)
  if (!meta) throw new Error('Meta-Dokument fuer die Medien-Adressen nicht gefunden')
  const felder = Object.fromEntries(Object.entries(meta).filter(([k]) => !META_BLEIBT.has(k)))
  const { wert, ...umschreibung } = await schreibeWertUm(felder, umschreiber)
  if (umschreibung.umgeschrieben === 0) return umschreibung
  const geaendert = Object.fromEntries(Object.entries(wert).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(felder[k])))
  if (!(await setzeMetaFelder(ort, fileId, geaendert))) throw new Error('Meta-Dokument fuer die Medien-Adressen nicht gefunden')
  return umschreibung
}
