/**
 * Feldpflege: lesen und speichern.
 *
 * Reihenfolge beim Speichern (ADR 0015): zuerst die Quelldatei mit
 * Versionsschutz, dann die Transformation am Twin, dann der Galerie-Eintrag
 * und seine Textabschnitte. Scheitert die Datei, ist nichts geaendert.
 * Scheitert danach etwas, sagt der Fehler `galerie_offen` es; dasselbe noch
 * einmal zu speichern holt den Rest nach, weil die Folgeschritte immer laufen.
 */

import 'server-only'
import type { Library } from '@/types/library'
import { gleicheEinsZuEinsKopieAb, istEinsZuEinsKopie } from '@/lib/external-jobs/eins-zu-eins-kopie'
import { setzeFrontmatterFelder } from '@/lib/mcp/storage/frontmatter-felder'
import { patchChunkFelder, patchMetaDokumentFelder } from '@/lib/repositories/doc-meta-felder'
import { ShadowTwinService } from '@/lib/shadow-twin/store/shadow-twin-service'
import { ensureShadowTwinFolder } from '@/lib/storage/shadow-twin'
import { isVersionConflict, supportsVersioning } from '@/lib/storage/types'
import { aktuellerWert, ladeEintrag, ladeOptionen, pflegbareFelder, type PflegeEintrag } from './eintrag'
import { FeldpflegeFehler } from './fehler'
import { alsText, nameVon, pruefeWert, type PflegeOption } from './werte'

export interface FeldAenderung {
  /** Wert, den die Person beim Oeffnen gesehen hat. */
  bisher: string
  neu: string
}

export interface PflegeFeldStand {
  key: string
  label: string
  wert: string
  /** `false`: Der Wert ist eine Liste oder mehrzeilig und nur in der Datei aenderbar. */
  aenderbar: boolean
  neueWerteErlaubt: boolean
  optionen: PflegeOption[]
}

export interface PflegeErgebnis {
  felder: Array<{ key: string; vorher: string; nachher: string }>
  datei: 'geschrieben' | 'unveraendert'
  twin: 'aktualisiert' | 'keiner'
  abschnitte: number
}

const KONFLIKT = 'Inzwischen hat jemand anderes diesen Eintrag geändert. Bitte neu laden und noch einmal ändern.'

export async function lesePflegeFelder(library: Library, fileId: string, speicherVon: string): Promise<PflegeFeldStand[]> {
  const felder = pflegbareFelder(library)
  if (felder.length === 0) return []
  const eintrag = await ladeEintrag(library, fileId, speicherVon)
  const optionen = await ladeOptionen(eintrag.ort, felder)
  return felder.map((def) => {
    const wert = aktuellerWert(eintrag, def.metaKey)
    return {
      key: def.metaKey, label: nameVon(def), wert: wert ?? '', aenderbar: wert !== null,
      neueWerteErlaubt: def.pflege === 'auswahl-und-neu', optionen: optionen.get(def.metaKey) ?? [],
    }
  })
}

/** Schreibt die Datei; nur Felder, die dort noch nicht so stehen. */
async function schreibeDatei(eintrag: PflegeEintrag, werte: Record<string, string>): Promise<PflegeErgebnis['datei']> {
  const offen = Object.entries(werte).filter(([key, wert]) => (alsText(eintrag.meta, key) ?? '') !== wert)
  if (offen.length === 0) return 'unveraendert'
  const { provider, datei, version } = eintrag
  if (!supportsVersioning(provider) || !version) {
    throw new Error(`Speicher "${provider.name}" kann ${datei.id} nicht versioniert schreiben, nichts geaendert`)
  }
  const inhalt = setzeFrontmatterFelder(eintrag.text, Object.fromEntries(offen))
  try {
    const ergebnis = await provider.updateFile(datei.id, new Blob([inhalt], { type: 'text/markdown' }), { ifVersion: version })
    if (ergebnis.id !== datei.id) throw new FeldpflegeFehler('Die Datei ist gespeichert, hat aber eine neue Kennung. Bitte den Eintrag neu veröffentlichen lassen.', 'galerie_offen')
  } catch (error) {
    if (isVersionConflict(error)) throw new FeldpflegeFehler(KONFLIKT, 'konflikt', { cause: error })
    throw error
  }
  return 'geschrieben'
}

async function schreibeTwin(library: Library, eintrag: PflegeEintrag, werte: Record<string, string>, speicherVon: string): Promise<PflegeErgebnis['twin']> {
  if (!eintrag.twin) return 'keiner'
  const { doc, artefakt } = eintrag.twin
  const { provider, datei } = eintrag
  const service = new ShadowTwinService({ library, userEmail: speicherVon, sourceId: datei.id, sourceName: doc.sourceName, parentId: doc.parentId, provider })
  const { targetLanguage, templateName } = artefakt
  if (templateName && istEinsZuEinsKopie(templateName)) {
    // Eine 1:1-Kopie ist immer die Datei; frisch gelesen, damit auch gleichzeitig Gespeichertes ankommt.
    await gleicheEinsZuEinsKopieAb({ service, provider, parentId: doc.parentId, sourceName: doc.sourceName, targetLanguage, templateName, sourceId: datei.id, kopie: artefakt.record.markdown })
    return 'aktualisiert'
  }
  const ordner = await ensureShadowTwinFolder(provider, doc.parentId, doc.sourceName)
  await service.upsertMarkdown({
    kind: 'transformation', targetLanguage, templateName, shadowTwinFolderId: ordner.id,
    markdown: setzeFrontmatterFelder(artefakt.record.markdown, werte),
  })
  return 'aktualisiert'
}

export async function speicherePflegeFelder(library: Library, fileId: string, aenderungen: Record<string, FeldAenderung>, speicherVon: string): Promise<PflegeErgebnis> {
  const felder = pflegbareFelder(library)
  const keys = Object.keys(aenderungen)
  if (keys.length === 0) throw new FeldpflegeFehler('Es ist nichts zu speichern.', 'ungueltig')
  const betroffen = keys.map((key) => {
    const def = felder.find((f) => f.metaKey === key)
    if (!def) throw new FeldpflegeFehler(`Das Feld „${key.slice(0, 60)}“ ist nicht zum Pflegen freigegeben.`, 'ungueltig')
    return def
  })

  const eintrag = await ladeEintrag(library, fileId, speicherVon)
  const optionen = await ladeOptionen(eintrag.ort, betroffen)
  const ergebnis = betroffen.map((def) => {
    const { bisher, neu } = aenderungen[def.metaKey]
    const vorher = aktuellerWert(eintrag, def.metaKey)
    if (vorher === null) throw new FeldpflegeFehler(`„${nameVon(def)}“ lässt sich nur in der Datei ändern.`, 'nur_lesen')
    // Unveraendert Mitgeschicktes bleibt, auch wenn der alte Wert nicht (mehr) in der Auswahl steht.
    const nachher = neu === vorher ? vorher : pruefeWert(def, neu, optionen.get(def.metaKey) ?? [])
    // Steht der Zielwert schon da, ist es ein zweiter Versuch und kein Konflikt.
    if (vorher !== bisher && vorher !== nachher) throw new FeldpflegeFehler(KONFLIKT, 'konflikt')
    return { key: def.metaKey, vorher, nachher }
  })
  const werte = Object.fromEntries(ergebnis.map(({ key, nachher }) => [key, nachher]))

  const datei = await schreibeDatei(eintrag, werte)
  try {
    const twin = await schreibeTwin(library, eintrag, werte, speicherVon)
    // Auch auf oberster Ebene: Dort liest der Filter der Galerie die Facetten.
    if (!(await patchMetaDokumentFelder(eintrag.ort, fileId, werte, keys))) throw new Error(`Kein Galerie-Eintrag zu ${fileId}`)
    return { felder: ergebnis, datei, twin, abschnitte: await patchChunkFelder(eintrag.ort, fileId, werte) }
  } catch (error) {
    throw new FeldpflegeFehler('Die Datei ist gespeichert, die Galerie zeigt aber noch den alten Stand. Bitte noch einmal speichern.', 'galerie_offen', { cause: error })
  }
}
