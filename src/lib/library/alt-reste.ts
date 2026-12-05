/**
 * @fileoverview Alt-Reste neben der Quelle melden und auf Wunsch aufraeumen (ADR 0015, Stufe 1, Rest).
 *
 * @description
 * Der Twin-Export (Sync-Engine, `mirror-artifact-to-storage`) schreibt die
 * Twin-Datei in den Twin-Ordner `_<Quelle>/`. Lag vorher eine Datei
 * desselben Namens neben der Quelle (Alt-Form), bleibt sie liegen (Befund
 * 05.12.2026 an Website-Seiten: `<name>.website-page.de.md` neben der Seite,
 * die Kopie im Twin-Ordner ist die gueltige). Ein Alt-Rest ist hier genau
 * das: eine Datei neben der Quelle, deren Name der eines Twins der Quelle ist
 * und die es gleichnamig auch im Twin-Ordner gibt.
 *
 * Melden ist Teil von `verzeichnis_pruefen`; aufgeraeumt wird nur auf den
 * ausdruecklichen Schalter `altResteAufraeumen`, nie still. Geloescht wird nur,
 * wenn die Kopie im Twin-Ordner dem Stand der Datenbank entspricht UND der
 * Rest gleich oder aelter ist. Alles andere bleibt mit Grund stehen.
 *
 * @module library/alt-reste
 */

import { listeTwinFamilien } from '@/lib/repositories/twin-familien-seite'
import { readTranscriptRecord, type ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import { buildArtifactName } from '@/lib/shadow-twin/artifact-naming'
import { normalizeMarkdownForComparison } from '@/lib/shadow-twin/sync-plan/plan-transformation-sync'
import { toDate } from '@/lib/shadow-twin/sync-engine/to-date'
import { generateShadowTwinFolderNameVariants } from '@/lib/storage/shadow-twin'
import type { StorageItem, StorageProvider } from '@/lib/storage/types'

export type AltRestEntscheid = 'entbehrlich' | 'bleibt'

export interface AltRestZeile {
  sourceId: string
  quelle: string
  /** Name der Datei (neben der Quelle und im Twin-Ordner gleich). */
  datei: string
  restId: string
  kopieId: string
  /** Inhalt von Rest und Kopie (Zeilenenden und Rand-Leerraum zaehlen nicht). */
  inhalt: 'gleich' | 'abweichend'
  /** entbehrlich = darf mit altResteAufraeumen weg; bleibt = Grund lesen, von Hand pruefen. */
  entscheid: AltRestEntscheid
  grund?: string
  /** Nur im Aufraeum-Lauf: der Rest wurde geloescht. */
  geloescht?: boolean
  fehler?: string
}

export interface AltResteLauf {
  zeilen: AltRestZeile[]
  /** Twin-Familien, die auf dieser Seite angesehen wurden. */
  familien: number
  entbehrlich: number
  geloescht: number
  weiterAb: string | null
}

type AltResteProvider = Pick<StorageProvider, 'listItemsById' | 'getBinary' | 'deleteItem'>

/** Name → Markdown der Datenbank, fuer jeden Twin der Familie. */
function twinsDerFamilie(doc: ShadowTwinDocument): Map<string, string> {
  const namen = new Map<string, string>()
  const transkript = readTranscriptRecord(doc)
  if (transkript) namen.set(buildArtifactName({ sourceId: doc.sourceId, kind: 'transcript', targetLanguage: '' }, doc.sourceName), transkript.markdown)
  for (const [vorlage, sprachen] of Object.entries(doc.artifacts?.transformation ?? {})) {
    for (const [sprache, record] of Object.entries(sprachen ?? {})) {
      if (!record || typeof record.markdown !== 'string') continue
      const key = { sourceId: doc.sourceId, kind: 'transformation' as const, targetLanguage: sprache, templateName: vorlage }
      namen.set(buildArtifactName(key, doc.sourceName), record.markdown)
    }
  }
  return namen
}

async function lies(provider: AltResteProvider, id: string): Promise<string> {
  return normalizeMarkdownForComparison(await (await provider.getBinary(id)).blob.text())
}

async function bewerte(
  provider: AltResteProvider, doc: ShadowTwinDocument, datei: string, dbMarkdown: string, rest: StorageItem, kopie: StorageItem,
): Promise<AltRestZeile> {
  const [restText, kopieText] = [await lies(provider, rest.id), await lies(provider, kopie.id)]
  const inhalt = restText === kopieText ? 'gleich' : 'abweichend'
  const zeile = { sourceId: doc.sourceId, quelle: doc.sourceName, datei, restId: rest.id, kopieId: kopie.id, inhalt } as const
  if (kopieText !== normalizeMarkdownForComparison(dbMarkdown)) {
    return { ...zeile, entscheid: 'bleibt', grund: 'Kopie im Twin-Ordner weicht von der Datenbank ab — erst twins_synchronisieren, dann erneut pruefen' }
  }
  if (inhalt === 'gleich') return { ...zeile, entscheid: 'entbehrlich' }
  const restZeit = toDate(rest.metadata.modifiedAt)?.getTime()
  const kopieZeit = toDate(kopie.metadata.modifiedAt)?.getTime()
  if (restZeit === undefined || kopieZeit === undefined) {
    return { ...zeile, entscheid: 'bleibt', grund: 'Inhalt verschieden, Zeitstempel fehlt — von Hand pruefen' }
  }
  if (restZeit > kopieZeit) {
    return { ...zeile, entscheid: 'bleibt', grund: 'Rest ist juenger als die Kopie im Twin-Ordner (Handkorrektur?) — von Hand pruefen' }
  }
  return { ...zeile, entscheid: 'entbehrlich', grund: 'Rest ist aelter als die Kopie im Twin-Ordner' }
}

async function resteDerFamilie(provider: AltResteProvider, doc: ShadowTwinDocument, eltern: StorageItem[]): Promise<AltRestZeile[]> {
  const twins = twinsDerFamilie(doc)
  const neben = eltern.filter((it) => it.type === 'file' && it.id !== doc.sourceId && it.metadata.name !== doc.sourceName && twins.has(it.metadata.name))
  if (neben.length === 0) return []
  const varianten = generateShadowTwinFolderNameVariants(doc.sourceName)
  const ordner = eltern.find((it) => it.type === 'folder' && varianten.includes(it.metadata.name))
  if (!ordner) return []
  const imOrdner = new Map((await provider.listItemsById(ordner.id)).filter((it) => it.type === 'file').map((it) => [it.metadata.name, it]))
  const zeilen: AltRestZeile[] = []
  for (const rest of neben) {
    const kopie = imOrdner.get(rest.metadata.name)
    if (!kopie) continue
    zeilen.push(await bewerte(provider, doc, rest.metadata.name, twins.get(rest.metadata.name) as string, rest, kopie))
  }
  return zeilen
}

/** Sucht (und loescht mit `aufraeumen`) Alt-Reste einer Seite von Twin-Familien. */
export async function gleicheAltResteAb(auftrag: {
  libraryId: string
  provider: AltResteProvider
  aufraeumen: boolean
  sourceIds?: string[]
  ab?: string
  anzahl: number
}): Promise<AltResteLauf> {
  const seite = await listeTwinFamilien({ libraryId: auftrag.libraryId, sourceIds: auftrag.sourceIds, ab: auftrag.ab, anzahl: auftrag.anzahl })
  const elternCache = new Map<string, StorageItem[]>()
  const zeilen: AltRestZeile[] = []
  for (const doc of seite.familien) {
    if (!doc.parentId || !doc.sourceName) continue
    try {
      let eltern = elternCache.get(doc.parentId)
      if (!eltern) {
        eltern = await auftrag.provider.listItemsById(doc.parentId)
        elternCache.set(doc.parentId, eltern)
      }
      zeilen.push(...await resteDerFamilie(auftrag.provider, doc, eltern))
    } catch (error) {
      // Eine Familie darf den Lauf nicht abbrechen; der Grund steht in der Zeile.
      zeilen.push({
        sourceId: doc.sourceId, quelle: doc.sourceName, datei: '', restId: '', kopieId: '', inhalt: 'abweichend',
        entscheid: 'bleibt', fehler: error instanceof Error ? error.message : String(error),
      })
    }
  }
  if (auftrag.aufraeumen) {
    for (const zeile of zeilen.filter((z) => z.entscheid === 'entbehrlich')) {
      try {
        await auftrag.provider.deleteItem(zeile.restId)
        zeile.geloescht = true
      } catch (error) {
        zeile.fehler = error instanceof Error ? error.message : String(error)
      }
    }
  }
  return {
    zeilen, familien: seite.familien.length,
    entbehrlich: zeilen.filter((z) => z.entscheid === 'entbehrlich').length,
    geloescht: zeilen.filter((z) => z.geloescht).length,
    weiterAb: seite.weiterAb,
  }
}
