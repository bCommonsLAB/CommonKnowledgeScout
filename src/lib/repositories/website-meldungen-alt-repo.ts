/**
 * Uebernimmt offene Eintraege der frueheren Sammlung `website_meldungen` (bis
 * 26.12.2026) in die gemeinsame Sammelstelle, damit beim Umstieg keine Mail an
 * einen Owner verloren geht. Erst anlegen, dann loeschen: Bricht es dazwischen ab,
 * findet der naechste Lauf dieselbe Kennung vor. Laeuft bei jedem Takt, weil ein
 * noch laufender alter Server waehrend des Umstiegs nachlegen kann; ist die alte
 * Sammlung auf allen Servern leer, kann diese Datei weg.
 */

import 'server-only'
import crypto from 'crypto'
import { getCollection } from '@/lib/mongodb-service'
import { brauchtMongoForm } from '@/lib/db/umsetzung'
import { uebernimmSammelmeldung } from '@/lib/repositories/sammelmeldungen-repo'

interface AlteMeldung {
  _id: string
  libraryId: string
  akteur: string
  faelligAb: string
  versuche: number
  eintraege: Array<{ was: string; am: string }>
}

/** Wirft nie: Was nicht uebernommen ist, bleibt liegen und kommt beim naechsten Takt dran. */
export async function uebernimmAlteWebsiteMeldungen(): Promise<void> {
  if (!brauchtMongoForm()) return
  try {
    const alt = await getCollection<AlteMeldung>('website_meldungen')
    for (const m of await alt.find({}).toArray()) {
      await uebernimmSammelmeldung({
        _id: crypto.createHash('sha256').update(JSON.stringify(['website_meldungen', m._id, m.eintraege])).digest('hex'),
        art: 'website', libraryId: m.libraryId, faelligAb: m.faelligAb, versuche: 0,
        eintraege: m.eintraege.map((e) => ({ akteur: m.akteur, was: e.was, am: e.am })),
      })
      // Nur, was uebernommen ist: Kam inzwischen etwas dazu, bleibt die Meldung fuer den naechsten Takt.
      await alt.deleteOne({ _id: m._id, eintraege: m.eintraege })
      console.info('[website-meldung] Alte Meldung uebernommen:', { libraryId: m.libraryId, eintraege: m.eintraege.length })
    }
  } catch (error) {
    console.error('[website-meldung] Alte Meldungen nicht uebernommen:', { fehler: error instanceof Error ? error.message : String(error) })
  }
}
