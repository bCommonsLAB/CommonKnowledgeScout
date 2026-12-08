/**
 * Wechsel der Freigabe einer Datei (E16, Welle F4): der Ablauf.
 *
 * Eine Stelle fuer Server-Route und Bruecke. Reihenfolge, damit nie eine
 * tote Adresse in Twin oder Lesersicht steht und nie „öffentlich" dasteht,
 * waehrend die Medien fehlen:
 *
 * öffentlich → intern (und „intern aufraeumen"), nur mit Bestaetigung:
 *   1. Medienablage planen: Dateien der Quelle auflisten, einzeln freigegebene
 *      Bilder behalten — noch nichts loeschen.
 *   2. Twins: `freigabe: intern`, Adressen der zu loeschenden Dateien heraus.
 *   3. Lesersicht: Adressen sofort heraus, Entwurfs-Spiegel, Ingest-Auftrag.
 *   4. Loeschen. Was scheitert, steht im Ergebnis; ein erneuter Aufruf mit
 *      „intern" raeumt die Reste auf.
 *
 * intern → öffentlich (nur, wenn die Mindest-Freigabe der Library es erlaubt):
 *   1. Twins: `freigabe: oeffentlich`.
 *   2. Lesersicht: Ingest-Auftrag laedt die Medien hoch. Bis er fertig ist,
 *      bleibt die Lesersicht intern (Besucher sehen sie nicht). Ohne
 *      Transformation verlangt das Ergebnis ausdruecklich eine neue Verarbeitung.
 */

import 'server-only'
import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import { mindestFreigabeDerLibrary, type Freigabe } from '@/lib/freigabe/freigabe'
import { freigabeAusTwinDokument, frontmatterDerTwins } from '@/lib/freigabe/freigabe-twin'
import { freigegebeneBilderAusFrontmattern } from '@/lib/freigabe/freigegebene-bilder'
import { pruefeWechsel, type WechselArt } from '@/lib/freigabe/freigabe-wechsel'
import { loescheNachPlan, pfadeFreigegebenerBilder, planeLoeschen, type LoeschPlan } from '@/lib/freigabe/freigabe-wechsel-ablage'
import { schreibeFreigabeInTwins, type TwinsGeschrieben } from '@/lib/freigabe/freigabe-wechsel-twins'
import { lesersichtFolgtWechsel, type LesersichtErgebnis } from '@/lib/freigabe/freigabe-wechsel-lesersicht'
import { createMediaStore, resolveMediaConfig } from '@/lib/media/create-media-store'
import { getShadowTwinsBySourceIds, type ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import { findShadowTwinFolder } from '@/lib/storage/shadow-twin'
import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'

export interface MedienablageErgebnis {
  stand: 'nicht-eingerichtet' | 'geprueft'
  geloescht: number
  behalten: string[]
  fehler: Array<{ pfad: string; grund: string }>
  /** Freigegebene Bilder, deren Pfad nicht bestimmbar war (mit geloescht). */
  freigegebenNichtGefunden: Array<{ name: string; grund: string }>
}

export type WechselErgebnis =
  | { ergebnis: 'rueckfrage'; art: WechselArt; alt: Freigabe; neu: Freigabe; text: string }
  | {
      ergebnis: 'gewechselt'
      art: WechselArt
      alt: Freigabe
      neu: Freigabe
      twins: TwinsGeschrieben
      lesersicht: LesersichtErgebnis
      medienablage?: MedienablageErgebnis
      hinweise: string[]
    }

/** Fuehrt den Wechsel aus. Wirft `FreigabeFehler` (Regel verletzt) und Fehler der Ablagen. */
export async function wechsleFreigabe(args: {
  library: Library
  userEmail: string
  provider: StorageProvider
  sourceId: string
  freigabe: unknown
  bestaetigt: boolean
}): Promise<WechselErgebnis> {
  const { library, provider, sourceId } = args
  const doc = (await getShadowTwinsBySourceIds({ libraryId: library.id, sourceIds: [sourceId] })).get(sourceId) ?? null
  const entscheid = pruefeWechsel({
    bestehend: freigabeAusTwinDokument(doc),
    angefragt: args.freigabe,
    mindest: mindestFreigabeDerLibrary(library.config),
    bestaetigt: args.bestaetigt,
  })
  if (entscheid.ergebnis === 'rueckfrage') return entscheid
  if (!doc) throw new Error(`Twin der Quelle ${sourceId} nicht gefunden.`)
  const { art, alt, neu } = entscheid

  if (art === 'zu-oeffentlich') {
    const twins = await schreibeFreigabeInTwins({ library, userEmail: args.userEmail, provider, doc, neu, tote: new Set() })
    const lesersicht = await lesersichtFolgtWechsel({ library, userEmail: args.userEmail, doc, neu })
    return { ergebnis: 'gewechselt', art, alt, neu, twins, lesersicht, hinweise: hinweiseZuOeffentlich(doc) }
  }

  const store = resolveMediaConfig(library.config) ? createMediaStore(library.config) : null
  const geplant = store ? await planeMitFreigegebenen({ library, provider, doc, store }) : null
  const tote = new Set((geplant?.plan.loeschen ?? []).map((d) => d.adresse))
  const twins = await schreibeFreigabeInTwins({ library, userEmail: args.userEmail, provider, doc, neu, tote })
  const lesersicht = await lesersichtFolgtWechsel({ library, userEmail: args.userEmail, doc, neu })
  const medienablage: MedienablageErgebnis = { stand: 'nicht-eingerichtet', geloescht: 0, behalten: [], fehler: [], freigegebenNichtGefunden: [] }
  if (store && geplant) {
    const geloescht = await loescheNachPlan(store, geplant.plan)
    Object.assign(medienablage, {
      stand: 'geprueft', geloescht: geloescht.geloescht, behalten: geplant.plan.behalten,
      fehler: geloescht.fehler, freigegebenNichtGefunden: geplant.nichtGefunden,
    })
  }
  const hinweise = medienablage.stand === 'nicht-eingerichtet'
    ? ['Für diese Library ist keine Medienablage eingerichtet; dort war nichts zu löschen.']
    : medienablage.fehler.length > 0
      ? [`${medienablage.fehler.length} Datei(en) in der Medienablage nicht gelöscht; erneut „Intern“ wählen räumt die Reste auf.`]
      : []
  return { ergebnis: 'gewechselt', art, alt, neu, twins, lesersicht, medienablage, hinweise }
}

async function planeMitFreigegebenen(args: {
  library: Library
  provider: StorageProvider
  doc: ShadowTwinDocument
  store: ReturnType<typeof createMediaStore>
}): Promise<{ plan: LoeschPlan; nichtGefunden: Array<{ name: string; grund: string }> }> {
  const { library, provider, doc, store } = args
  const namen = freigegebeneBilderAusFrontmattern(frontmatterDerTwins(doc))
  let behalten = { pfade: new Set<string>(), fehler: [] as Array<{ name: string; grund: string }> }
  if (namen.size > 0) {
    const quelle = await provider.getItemById(doc.sourceId)
    if (!quelle) throw new Error(`Quelle „${doc.sourceName}“ nicht im Speicher gefunden; freigegebene Bilder nicht bestimmbar, nichts gelöscht.`)
    const ordnerId = doc.filesystemSync?.shadowTwinFolderId ?? (await findShadowTwinFolder(doc.parentId, doc.sourceName, provider))?.id
    behalten = await pfadeFreigegebenerBilder({
      namen, provider, quelle, shadowTwinFolderId: ordnerId ?? undefined, libraryId: library.id, sourceId: doc.sourceId,
    })
  }
  const plan = await planeLoeschen({ store, libraryId: library.id, sourceId: doc.sourceId, behaltenPfade: behalten.pfade })
  return { plan, nichtGefunden: behalten.fehler }
}

/** Was nach intern → öffentlich ausdruecklich neu zu verarbeiten ist. */
function hinweiseZuOeffentlich(doc: ShadowTwinDocument): string[] {
  const transformationen = Object.values(doc.artifacts?.transformation ?? {}).flatMap((s) => Object.values(s ?? {}))
  const ohneCover = transformationen.some((r) => {
    if (!r || typeof r.markdown !== 'string') return false
    const cover = (r.frontmatter ?? parseFrontmatter(r.markdown).meta).coverImageUrl
    return typeof cover !== 'string' || !cover.trim()
  })
  return ohneCover
    ? ['Solange die Datei intern war, entstand kein Cover. Für ein erzeugtes Cover die Transformation neu starten.']
    : []
}
