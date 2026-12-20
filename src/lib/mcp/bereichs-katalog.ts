/**
 * @fileoverview Katalog der Aufgabenbereiche fuer „Mein Zugang“ (Vorhaben 5, BR3).
 *
 * Je Bereich die Saetze aus `werkzeug-bereiche.ts` und die Werkzeuge im
 * Klartext: ihr Titel, wie ihn das Werkzeug beim Registrieren nennt. Die
 * Titel sammelt eine Attrappe des Servers ein — so gibt es keine zweite
 * Liste von Titeln, die veralten kann. Einmal je Prozess berechnet.
 */
import 'server-only'
import { registerKnowledgeScoutTools } from './tools'
import { BEREICHE, VORGABE_ZUSCHNITT, ZUSCHNITTE, type BereichText, type Zuschnitt, type ZuschnittId } from './werkzeug-bereiche'
import { WERKZEUG_RECHTE } from './werkzeug-rechte'

export interface KatalogWerkzeug {
  name: string
  titel: string
  /** liest nur (readOnlyHint) — fuer die Anzeige. */
  liestNur: boolean
}

export interface KatalogBereich extends BereichText {
  werkzeuge: KatalogWerkzeug[]
}

export interface BereichsKatalog {
  bereiche: KatalogBereich[]
  zuschnitte: readonly Zuschnitt[]
  vorgabe: ZuschnittId
}

let titel: Map<string, string> | null = null

function werkzeugTitel(): Map<string, string> {
  if (titel) return titel
  const gesammelt = new Map<string, string>()
  const attrappe = {
    registerTool: (name: string, konfig: { title?: unknown }) => {
      if (typeof konfig.title !== 'string' || konfig.title.trim() === '') throw new Error(`Werkzeug ${name} hat keinen Titel`)
      gesammelt.set(name, konfig.title)
      return {}
    },
  }
  registerKnowledgeScoutTools(attrappe as never)
  titel = gesammelt
  return titel
}

export function bereichsKatalog(): BereichsKatalog {
  const t = werkzeugTitel()
  const bereiche = BEREICHE.map((b) => ({
    ...b,
    werkzeuge: [...WERKZEUG_RECHTE]
      .filter(([, e]) => e.bereich === b.id)
      .map(([name, e]) => {
        const titelText = t.get(name)
        if (titelText === undefined) throw new Error(`Werkzeug ${name} steht in WERKZEUG_RECHTE, ist aber nicht registriert`)
        return { name, titel: titelText, liestNur: e.art.readOnlyHint }
      }),
  }))
  return { bereiche, zuschnitte: ZUSCHNITTE, vorgabe: VORGABE_ZUSCHNITT }
}
