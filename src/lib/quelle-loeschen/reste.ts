/**
 * @fileoverview Reste geloeschter Dateien: Kennungen, zu denen die Datenbank noch
 * Text haelt (Twin, Index, beendete Auftraege), deren Datei aber nachweislich
 * nicht mehr im Speicher liegt. Liest nur; geloescht wird je Zeile und bewusst
 * ueber `loescheVerwaistenTwin`.
 *
 * Nachweis: Der Speicher wurde ganz gelesen, die Datei war nicht darin, und auf
 * direkte Nachfrage sagt er ausdruecklich „nicht gefunden“. Liegt eine gleiche
 * Datei anderswo oder eine Verweis-Datei, gehoert die Kennung nicht zur Liste.
 *
 * @module quelle-loeschen
 */
import 'server-only'
import { leseIngestierteFileIds, zaehleTwinBestand, type TwinBestandZeile } from '@/lib/repositories/bestand-zaehlen'
import { findeQuellenMitAuftragsInhalt } from '@/lib/repositories/external-jobs-wartung-repo'
import { indexOrtFuer } from '@/lib/repositories/index-ort'
import { getShadowTwinsBySourceIds } from '@/lib/repositories/shadow-twin-repo'
import { findeQuellKandidaten } from '@/lib/repositories/shadow-twin-suche'
import { getByFileIds } from '@/lib/repositories/vector-repo'
import { isMongoShadowTwinId } from '@/lib/shadow-twin/mongo-shadow-twin-id'
import { verweisDateiName } from '@/lib/shadow-twin/verweis-datei'
import type { StorageItem, StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import { istKennungAndererBauart, istNichtGefunden, verlangeVerlaesslicheAntwort } from './nicht-gefunden'
import type { Rest, ResteListe } from './reste-typen'
import { durchlaufeSpeicher, type SpeicherDatei } from './speicher-durchgang'
import { grundAus } from './spuren-entfernen'

const STAPEL = 50
const NACHFRAGEN = 6
const MAX_KOEPFE = 5000

interface Kandidat extends Rest { hash: string | null; groesse: number | null }

function stapel<T>(liste: readonly T[], groesse: number): T[][] {
  return Array.from({ length: Math.ceil(liste.length / groesse) }, (_, i) => liste.slice(i * groesse, (i + 1) * groesse))
}
const endung = (name: string): string => (/\.[^.]+$/.exec(name)?.[0] ?? '').toLowerCase()

/** Alle Kennungen mit Text in der Datenbank, deren Datei der Durchgang nicht fand. */
async function sammleFehlende(library: Library, twins: readonly TwinBestandZeile[], vorhanden: ReadonlySet<string>): Promise<Kandidat[]> {
  const aus = new Map<string, Kandidat>()
  const merke = (sourceId: string, name: string | null, zuletzt: string | null) => {
    if (vorhanden.has(sourceId) || isMongoShadowTwinId(sourceId)) return
    const da = aus.get(sourceId)
    aus.set(sourceId, { sourceId, name: da?.name ?? name, zuletzt: da?.zuletzt ?? zuletzt, hash: null, groesse: null })
  }
  for (const t of twins) merke(t.sourceId, t.sourceName || null, null)
  for (const a of await findeQuellenMitAuftragsInhalt(library.id)) merke(a.sourceId, a.name, a.zuletzt.toISOString())
  const nurIndex = (await leseIngestierteFileIds(indexOrtFuer(library))).filter((id) => !aus.has(id) && !vorhanden.has(id))
  for (const ids of stapel(nurIndex, STAPEL)) {
    const eintraege = await getByFileIds(indexOrtFuer(library), ids)
    for (const id of ids) {
      const { fileName, upsertedAt } = (eintraege.get(id) ?? {}) as { fileName?: unknown; upsertedAt?: unknown }
      merke(id, typeof fileName === 'string' && fileName ? fileName : null, typeof upsertedAt === 'string' ? upsertedAt : null)
    }
  }
  for (const ids of stapel([...aus.keys()], STAPEL)) {
    for (const [id, twin] of await getShadowTwinsBySourceIds({ libraryId: library.id, sourceIds: ids })) {
      const k = aus.get(id)
      if (k) Object.assign(k, { zuletzt: twin.updatedAt ? new Date(twin.updatedAt).toISOString() : k.zuletzt, hash: twin.sourceContentHash || null, groesse: twin.sourceSize || null })
    }
  }
  return [...aus.values()]
}

/** Findet zu einer fehlenden Datei eine, die dieselbe sein koennte: gleiche Quellkennung, gleicher Name oder gleiche Groesse und Endung. */
async function baueSuche(library: Library, dateien: readonly SpeicherDatei[], fehlende: readonly Kandidat[], bekannt: ReadonlySet<string>) {
  const nachId = new Map(dateien.map((d) => [d.id, d]))
  const nachName = new Map(dateien.map((d) => [d.name.toLowerCase(), d]))
  // Nur Dateien ohne eigenen Twin koennen eine umbenannte sein.
  const nachGroesse = new Map(dateien.filter((d) => d.groesse !== null && !bekannt.has(d.id)).map((d) => [`${d.groesse}${endung(d.name)}`, d]))
  const nachHash = new Map<string, SpeicherDatei>()
  for (const hashes of stapel([...new Set(fehlende.flatMap((k) => k.hash ?? []))], STAPEL)) {
    for (const q of await findeQuellKandidaten({ libraryId: library.id, hashes, namen: [], mitErschliessung: false, limit: MAX_KOEPFE })) {
      const datei = nachId.get(q.sourceId)
      if (datei && q.sourceContentHash) nachHash.set(q.sourceContentHash, datei)
    }
  }
  return {
    gleiche: (k: Kandidat): SpeicherDatei | undefined => (k.hash ? nachHash.get(k.hash) : undefined)
      ?? (k.name ? nachName.get(k.name.toLowerCase()) : undefined)
      ?? (k.groesse && k.name ? nachGroesse.get(`${k.groesse}${endung(k.name)}`) : undefined),
    uebergeben: (k: Kandidat): boolean => k.name !== null && nachName.has(verweisDateiName(k.name).toLowerCase()),
  }
}

export async function findeReste({ library, provider }: { library: Library; provider: StorageProvider }): Promise<ResteListe> {
  let dateien: SpeicherDatei[]
  let wurzel: StorageItem[]
  try {
    dateien = await durchlaufeSpeicher(provider)
    wurzel = await provider.listItemsById('root')
    if (wurzel.length > 0) await verlangeVerlaesslicheAntwort(provider, wurzel)
  } catch (error) {
    return { sicher: false, grund: `Der Speicher ließ sich nicht vollständig lesen: ${grundAus(error)}` }
  }
  // Falsch eingestellt oder nicht verbunden: Sonst gaelte JEDE Quelle als geloescht.
  if (dateien.length === 0) return { sicher: false, grund: 'Der Speicher ist leer oder nicht richtig verbunden.' }

  const vorhanden = new Set(dateien.map((d) => d.id))
  const twins = await zaehleTwinBestand(library.id)
  const fehlende = await sammleFehlende(library, twins, vorhanden)
  const suche = await baueSuche(library, dateien, fehlende, new Set(twins.map((t) => t.sourceId)))
  const liste = { sicher: true as const, reste: [] as Rest[], vielleichtVerschoben: [] as Array<{ name: string; ort: string }>, uebergeben: 0, unklar: 0 }
  const offen = fehlende.filter((k) => {
    const gleiche = suche.gleiche(k)
    if (suche.uebergeben(k)) liste.uebergeben += 1
    else if (gleiche) liste.vielleichtVerschoben.push({ name: k.name ?? gleiche.name, ort: gleiche.pfad })
    else return true
    return false
  })
  for (const gruppe of stapel(offen, NACHFRAGEN)) {
    const antworten = await Promise.all(gruppe.map((k) => provider.getItemById(k.sourceId).then(() => 'da' as const, (e: unknown) => (istNichtGefunden(e) && !istKennungAndererBauart(k.sourceId, wurzel) ? 'weg' as const : 'unklar' as const))))
    antworten.forEach((antwort, i) => {
      const { sourceId, name, zuletzt } = gruppe[i]
      if (antwort === 'weg') liste.reste.push({ sourceId, name, zuletzt })
      else if (antwort === 'unklar') liste.unklar += 1
    })
  }
  liste.reste.sort((a, b) => (b.zuletzt ?? '').localeCompare(a.zuletzt ?? '') || (a.name ?? '').localeCompare(b.name ?? ''))
  return liste
}
