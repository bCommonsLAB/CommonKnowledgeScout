/**
 * @fileoverview Was der Ordner ueber ein Dokument im Index sagt (ADR 0015, Stufe 2).
 *
 * @description
 * Fuer eine Twin-Familie liest diese Funktion NUR Dateien im Twin-Ordner —
 * die Transformationen mit ihrem Frontmatter (`indexed`, `publication_status` …),
 * die Embedding-Datei des Modells der Library und `uebersetzungen.json` — und entscheidet, was der
 * Index dieser Instanz tun muss: nichts, aufbauen, herausnehmen, oder
 * melden, warum es nicht geht. Sie schreibt nichts.
 *
 * Kein Raten (`no-silent-fallbacks.md`): mehrere Transformationen mit
 * `indexed: true`, eine fehlende Embedding-Datei des eingestellten Modells
 * (kein Ausweichen auf ein anderes Modell, E19), ein Fingerabdruck, der nicht
 * zur Twin-Datei passt — jeweils ein benannter Stand mit Grund.
 *
 * @module library/aufbau-dokument
 */

import { createHash } from 'crypto'
import { EinbettungNichtUebernehmbar, einbettungAusDatei, type VorberechneteEinbettung } from '@/lib/ingestion/vorberechnete-einbettung'
import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import type { IndexStand } from '@/lib/repositories/index-aufbau-vermerk'
import type { ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import { buildArtifactName } from '@/lib/shadow-twin/artifact-naming'
import { generateShadowTwinFolderNameVariants } from '@/lib/storage/shadow-twin'
import type { StorageItem, StorageProvider } from '@/lib/storage/types'
import { uebersetzungenImOrdner, type UebersetzungenImOrdner } from './aufbau-uebersetzungen'
import type { EmbeddingModell } from './embedding-bestand'
import { EmbeddingDateiFehler, leseEmbeddingDatei, twinFingerabdruck } from './embeddings/format'

export type AufbauStand =
  | 'aktuell' | 'aufzubauen' | 'herauszunehmen' | 'nicht-im-index' | 'ohne-vermerk'
  | 'nicht-eindeutig' | 'embedding-fehlt' | 'embedding-veraltet' | 'datei-fehlt' | 'fehler'

export interface AufbauPlan {
  vorlage: string
  sprache: string
  twinMarkdown: string
  twinOrdnerId: string
  einbettung: VorberechneteEinbettung
  /** Fingerabdruck von Twin-Datei, Embedding-Datei und — wenn vorhanden — Uebersetzungs-Datei (Vermerk am Index). */
  dateiStand: string
  /** `uebersetzungen.json` im Twin-Ordner. */
  uebersetzungen: UebersetzungenImOrdner
  /** Veroeffentlichung aus dem Frontmatter; null = die Datei fuehrt keinen Status (gilt als sichtbar). */
  publication: { status: 'draft' | 'published'; publishedAt: string | null; publishedBy?: string } | null
  /** `indexed_at` der Twin-Datei; null = nicht vermerkt. */
  indexedAt: string | null
}

export interface AufbauBefund {
  stand: AufbauStand
  grund?: string
  plan?: AufbauPlan
}

type Provider = Pick<StorageProvider, 'listItemsById' | 'getBinary'>

const sha = (daten: string | Uint8Array): string => createHash('sha256').update(daten).digest('hex')
const text = (wert: unknown): string | null => (typeof wert === 'string' && wert.trim() !== '' ? wert : null)

async function lies(provider: Provider, id: string): Promise<Uint8Array> {
  return new Uint8Array(await (await provider.getBinary(id)).blob.arrayBuffer())
}

function publicationAus(meta: Record<string, unknown>): AufbauPlan['publication'] {
  const status = meta.publication_status
  if (status === undefined || status === null || status === '') return null
  if (status !== 'draft' && status !== 'published') throw new Error(`Unbekannter publication_status in der Twin-Datei: "${String(status)}"`)
  const publishedBy = text(meta.published_by)
  return { status, publishedAt: text(meta.published_at), ...(publishedBy ? { publishedBy } : {}) }
}

export async function befundeDokument(args: {
  doc: ShadowTwinDocument
  eltern: StorageItem[]
  provider: Provider
  modell: EmbeddingModell
  indexStand: IndexStand | undefined
}): Promise<AufbauBefund> {
  const { doc, provider, modell } = args
  const imIndex = args.indexStand?.imIndex === true
  const ohne = (grund: string): AufbauBefund => (imIndex ? { stand: 'ohne-vermerk', grund } : { stand: 'nicht-im-index' })
  const transformationen = Object.entries(doc.artifacts?.transformation ?? {})
    .flatMap(([vorlage, sprachen]) => Object.keys(sprachen ?? {}).map((sprache) => ({ vorlage, sprache })))
  if (transformationen.length === 0) return ohne('Keine Transformation — aus dem Ordner nicht aufbaubar')
  const varianten = generateShadowTwinFolderNameVariants(doc.sourceName)
  const ordner = args.eltern.find((it) => it.type === 'folder' && varianten.includes(it.metadata.name))
  if (!ordner) return imIndex ? { stand: 'datei-fehlt', grund: 'Kein Twin-Ordner neben der Quelle' } : { stand: 'nicht-im-index' }
  const inhalt = (await provider.listItemsById(ordner.id)).filter((it) => it.type === 'file')

  const imIndexLaut: Array<{ vorlage: string; sprache: string; markdown: string; meta: Record<string, unknown> }> = []
  let herausgenommen = false
  for (const t of transformationen) {
    const name = buildArtifactName({ sourceId: doc.sourceId, kind: 'transformation', targetLanguage: t.sprache, templateName: t.vorlage }, doc.sourceName)
    const datei = inhalt.find((it) => it.metadata.name === name)
    if (!datei) continue
    const markdown = new TextDecoder().decode(await lies(provider, datei.id))
    const meta = parseFrontmatter(markdown).meta
    if (meta.indexed === true) imIndexLaut.push({ ...t, markdown, meta })
    else if (meta.indexed === false) herausgenommen = true
    else if (meta.indexed !== undefined && meta.indexed !== null) {
      return { stand: 'fehler', grund: `${name}: indexed ist "${String(meta.indexed)}", erwartet true oder false` }
    }
  }
  if (imIndexLaut.length === 0) {
    if (imIndex && herausgenommen) return { stand: 'herauszunehmen', grund: 'Twin-Datei vermerkt indexed: false' }
    return ohne('Keine Twin-Datei im Twin-Ordner vermerkt indexed: true')
  }
  if (imIndexLaut.length > 1) {
    return { stand: 'nicht-eindeutig', grund: `${imIndexLaut.length} Transformationen vermerken indexed: true (${imIndexLaut.map((t) => `${t.vorlage}/${t.sprache}`).join(', ')})` }
  }
  const twin = imIndexLaut[0]

  const embDatei = inhalt.find((it) => it.metadata.name === modell.dateiName)
  if (!embDatei) {
    const andere = inhalt.filter((it) => /^emb-.*\.bin$/.test(it.metadata.name)).map((it) => it.metadata.name)
    return { stand: 'embedding-fehlt', grund: `${modell.dateiName} fehlt${andere.length ? ` (vorhanden: ${andere.join(', ')} — kein Ausweichen auf ein anderes Modell)` : ''}` }
  }
  const bytes = await lies(provider, embDatei.id)
  try {
    const datei = leseEmbeddingDatei(bytes)
    const { kopf } = datei
    if (kopf.anbieter !== modell.anbieter || kopf.modell !== modell.modell) {
      return { stand: 'embedding-fehlt', grund: `${modell.dateiName} nennt ${kopf.anbieter}/${kopf.modell}, die Library ${modell.anbieter}/${modell.modell}` }
    }
    if (kopf.dimension !== modell.dimension) return { stand: 'fehler', grund: `Dimension ${kopf.dimension} in der Datei, ${modell.dimension} in der Library` }
    if (kopf.twin.art !== 'transformation' || kopf.twin.vorlage !== twin.vorlage || kopf.twin.sprache !== twin.sprache) {
      return { stand: 'embedding-veraltet', grund: `Datei bettet ${kopf.twin.art} ${kopf.twin.vorlage ?? ''}/${kopf.twin.sprache ?? ''} ein, im Index steht ${twin.vorlage}/${twin.sprache}` }
    }
    if (kopf.twin.fingerabdruck !== twinFingerabdruck(twin.markdown)) {
      return { stand: 'embedding-veraltet', grund: 'Fingerabdruck passt nicht zur Twin-Datei — Text nach dem Einbetten geaendert; neu einbetten (index_aktualisieren)' }
    }
    const uebersetzungen = await uebersetzungenImOrdner({ inhalt, provider, twin })
    // Ohne Uebersetzungs-Datei bleibt der Vermerk wie vor Stufe 2 — schon aufgebaute Dokumente gelten weiter als aktuell.
    const dateiStand = `${sha(twin.markdown)}:${sha(bytes)}${uebersetzungen.stand === 'keine-datei' ? '' : `:${sha(uebersetzungen.bytes)}`}`
    if (imIndex && args.indexStand?.verzeichnisAufbau === dateiStand) return { stand: 'aktuell' }
    return {
      stand: 'aufzubauen',
      plan: {
        vorlage: twin.vorlage, sprache: twin.sprache, twinMarkdown: twin.markdown, twinOrdnerId: ordner.id,
        einbettung: einbettungAusDatei(datei, modell.dateiName), dateiStand, uebersetzungen,
        publication: publicationAus(twin.meta),
        indexedAt: text(twin.meta.indexed_at) !== null && !Number.isNaN(Date.parse(String(twin.meta.indexed_at))) ? String(twin.meta.indexed_at) : null,
      },
    }
  } catch (error) {
    if (error instanceof EmbeddingDateiFehler || error instanceof EinbettungNichtUebernehmbar) {
      return { stand: 'fehler', grund: `${modell.dateiName}: ${error.message}` }
    }
    throw error
  }
}
