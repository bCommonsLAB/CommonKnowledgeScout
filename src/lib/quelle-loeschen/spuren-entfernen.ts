/**
 * @fileoverview Alles entfernen, was KnowledgeScout ueber geloeschte Quellen
 * gespeichert hat: Index-Eintrag samt Vektoren, Medien, Satz-Segmente, Twin
 * und die Inhalte in der Auftrags-Historie (die Auftraege selbst bleiben).
 *
 * Nur fuer BEWUSSTES Loeschen (`quelle-loeschen.ts`, `verwaister-twin.ts`).
 * Verschieben, Umbenennen und der Abgleich rufen das nie auf.
 *
 * Jeder Schritt laeuft fuer sich: Scheitert einer, laufen die anderen weiter,
 * und der Rest steht in `uebrig`. Ein zweiter Lauf ist ueber
 * `verwaisten_twin_loeschen` moeglich.
 *
 * @module quelle-loeschen
 */
import 'server-only'
import { fordereTeppichAuffrischungNachArbeit } from '@/lib/external-jobs/teppich-auffrischung'
import { verlangeEigeneAuftraege } from '@/lib/repositories/auftraege-der-library'
import { findeAuftraegeZuQuellen, type AuftragZurQuelle } from '@/lib/repositories/external-jobs-wartung-repo'
import { indexOrtFuer } from '@/lib/repositories/index-ort'
import { deleteShadowTwinBySourceId, getShadowTwinsBySourceIds } from '@/lib/repositories/shadow-twin-repo'
import { findeSammeldateienMitQuelle } from '@/lib/repositories/shadow-twin-sammeldatei'
import { deleteTranscriptSegments } from '@/lib/repositories/transcript-segments-repo'
import { deleteVectorsByFileId, getByFileIds } from '@/lib/repositories/vector-repo'
import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import { bereinigeAuftraege } from './auftraege-bereinigen'
import { entferneMedien, nochInDerAblage } from './medien-entfernen'

const STAPEL = 50

export interface Rest {
  sourceId: string
  name?: string
  was: 'index' | 'medien' | 'segmente' | 'twin' | 'twin-ordner' | 'auftrag'
  grund: string
}

export interface SpurenErgebnis {
  twins: number
  indexEintraege: number
  medien: number
  /** Auftraege, aus denen der Text der Quelle entfernt wurde. */
  auftraege: number
  /** Was nicht entfernt werden konnte; leer = alles weg. */
  uebrig: Rest[]
  hinweise: string[]
}

export const grundAus = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** `alle: false` (Ordner) laesst Dateien aus, zu denen es weder Twin noch Index-Eintrag noch Auftraege gibt. */
export async function entferneSpuren(args: {
  library: Library
  userEmail: string
  provider: StorageProvider
  sourceIds: string[]
  alle: boolean
}): Promise<SpurenErgebnis> {
  const { library, sourceIds } = args
  const libraryId = library.id
  const erg: SpurenErgebnis = { twins: 0, indexEintraege: 0, medien: 0, auftraege: 0, uebrig: [], hinweise: [] }
  const geloeschte = new Set(sourceIds)
  const sammeldateien = new Set<string>()
  const unklareMedien = new Map<string, string>()

  for (let i = 0; i < sourceIds.length; i += STAPEL) {
    const ids = sourceIds.slice(i, i + STAPEL)
    let twins: Awaited<ReturnType<typeof getShadowTwinsBySourceIds>>
    let ort: ReturnType<typeof indexOrtFuer>
    let imIndex: Awaited<ReturnType<typeof getByFileIds>>
    let auftraege: AuftragZurQuelle[]
    try {
      ort = indexOrtFuer(library)
      twins = await getShadowTwinsBySourceIds({ libraryId, sourceIds: ids })
      imIndex = await getByFileIds(ort, ids)
      auftraege = await findeAuftraegeZuQuellen(libraryId, ids)
    } catch (error) {
      // Die Quelle ist schon weg: nicht werfen, sondern jede offene Kennung nennen.
      erg.uebrig.push(...ids.map((sourceId): Rest => ({ sourceId, was: 'twin', grund: `Bestand nicht lesbar: ${grundAus(error)}` })))
      continue
    }
    for (const sourceId of ids) {
      const twin = twins.get(sourceId)
      const zurQuelle = auftraege.filter((a) => a.sourceId === sourceId)
      if (!args.alle && !twin && !imIndex.has(sourceId) && zurQuelle.length === 0) continue
      const name = twin?.sourceName ?? zurQuelle[0]?.name
      const schritt = async (was: Rest['was'], tun: () => Promise<void>) => {
        try {
          await tun()
        } catch (error) {
          erg.uebrig.push({ sourceId, ...(name ? { name } : {}), was, grund: grundAus(error) })
        }
      }
      // Medien zuerst: Bei geteiltem Medienordner sagen Twin und Lesersicht, was der Quelle gehoert.
      await schritt('medien', async () => {
        const bekannt = [twin, imIndex.get(sourceId)].filter((d) => d !== undefined)
        const eigenerText = bekannt.length > 0 ? JSON.stringify(bekannt) : ''
        const medien = await entferneMedien({ library, ort, provider: args.provider, sourceId, eigenerText, geloeschte })
        erg.medien += medien.geloescht
        erg.uebrig.push(...medien.uebrig.map((grund): Rest => ({ sourceId, ...(name ? { name } : {}), was: 'medien', grund })))
        for (const pfad of medien.unklar) unklareMedien.set(pfad, sourceId)
      })
      await schritt('index', async () => {
        await deleteVectorsByFileId(ort, sourceId)
        if (imIndex.has(sourceId)) erg.indexEintraege += 1
      })
      await schritt('segmente', () => deleteTranscriptSegments(libraryId, sourceId))
      try {
        for (const s of await findeSammeldateienMitQuelle(libraryId, sourceId)) if (!geloeschte.has(s.sourceId)) sammeldateien.add(s.sourceName)
      } catch (error) {
        erg.hinweise.push(`Ob eine Sammeldatei den Text von „${name ?? sourceId}“ enthält, war nicht prüfbar: ${grundAus(error)}`)
      }
      await schritt('twin', async () => {
        await deleteShadowTwinBySourceId(libraryId, sourceId)
        if (twin) erg.twins += 1
      })
      const historie = await bereinigeAuftraege(zurQuelle)
      erg.auftraege += historie.bereinigt
      erg.uebrig.push(...historie.gescheitert.map((grund): Rest => ({ sourceId, ...(name ? { name } : {}), was: 'auftrag', grund })))
    }
  }

  if (unklareMedien.size > 0) {
    // Erst jetzt: Eine spaeter geloeschte Quelle desselben Medienordners kann sie mitgenommen haben.
    const offen = await nochInDerAblage(library, unklareMedien.keys()).catch(() => [...unklareMedien.keys()])
    erg.uebrig.push(...offen.map((pfad): Rest => ({
      sourceId: unklareMedien.get(pfad) as string, was: 'medien', grund: `${pfad}: liegt im Medienordner mehrerer Quellen und ist keiner sicher zuzuordnen`,
    })))
  }
  if (sammeldateien.size > 0) {
    erg.hinweise.push(`Diese Sammeldateien wurden auch aus der gelöschten Quelle gebildet und enthalten ihren Text weiter: ${[...sammeldateien].join(', ')}.`)
  }
  if (sourceIds.length > 0) {
    try {
      // Verbundene Library: Bereinigt sind nur die Auftraege dieses Geraets.
      await verlangeEigeneAuftraege(libraryId, 'Text aus der Auftrags-Historie entfernen')
    } catch (error) {
      erg.uebrig.push({ sourceId: sourceIds[0], was: 'auftrag', grund: grundAus(error) })
    }
  }
  if (erg.indexEintraege > 0) {
    const auffrischung = await fordereTeppichAuffrischungNachArbeit({ library, libraryId, userEmail: args.userEmail, anlass: 'loeschen' })
    if (auffrischung === 'fehler') erg.hinweise.push('Nachbarn und Teppich wurden nicht neu angefordert; bitte von Hand neu berechnen.')
  }
  return erg
}
