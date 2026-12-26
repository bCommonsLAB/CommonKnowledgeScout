/**
 * @fileoverview „Was ist neu?“ einer Library: die Ereignisse des
 * Aktions-Protokolls als Liste mit Anzeigenamen (Welle Z1, Teil C).
 *
 * @module urheberschaft
 */

import 'server-only'
import { brauchtMongoForm } from '@/lib/db/umsetzung'
import { clerkNamen } from '@/lib/library-access/mitglieder-fuer-begleitung'
import type { Neuigkeit, Neuigkeiten, PersonenNeuigkeit } from './person'
import { alsPerson } from './personen'
import type { EreignisMitPerson } from './quelle-urheber'

const SEITE = 50

/**
 * Speichern in der Oberflaeche loescht die Datei und legt sie neu an. In der
 * Liste steht dann nur „geaendert“, nicht auch „geloescht“. Juengste zuerst:
 * Das Neuanlegen kommt vor seinem Loeschen.
 */
export function ohneSpeicherLoeschungen(ereignisse: EreignisMitPerson[]): EreignisMitPerson[] {
  const offen = new Set<string>()
  return ereignisse.filter((e) => {
    if (e.aktion === 'ersetzt' && e.vorherigeSourceId) offen.add(`${e.person} ${e.vorherigeSourceId}`)
    return !(e.aktion === 'geloescht' && offen.delete(`${e.person} ${e.sourceId}`))
  })
}

export async function neuigkeitenDerLibrary(libraryId: string, vor?: string): Promise<Neuigkeiten> {
  // Desktop: keine Protokoll-Sammlung. Das sagt die Antwort, statt eine leere Liste zu zeigen.
  if (!brauchtMongoForm()) return { aufzeichnung: false, eintraege: [], weiter: null }
  const { leseEreignisse } = await import('@/lib/repositories/aktions-protokoll-repo')
  const { ereignisse, personen, weiter } = await leseEreignisse({ libraryId, limit: SEITE, vor })
  const namen = await clerkNamen([...new Set([...ereignisse.map((e) => e.person), ...personen.flatMap((e) => [e.person, e.email])])])
  const stuecke = ohneSpeicherLoeschungen(ereignisse).map((e): Neuigkeit => ({
    aktion: e.aktion, zeit: e.zeit, name: e.name ?? null, typ: e.typ ?? 'datei', person: alsPerson(e.person, namen),
  }))
  const menschen = personen.map((e): PersonenNeuigkeit => {
    const wen = alsPerson(e.email, namen)
    return {
      aktion: e.aktion, zeit: e.zeit, rolle: e.rolle, person: alsPerson(e.person, namen),
      wen: wen.stand === 'bekannt' || !e.name ? wen : { stand: 'bekannt', name: e.name },
    }
  })
  // Beide Listen sind schon juengste zuerst; das Sortieren ist stabil und erhaelt die Folge innerhalb eines Eintrags.
  const eintraege = [...stuecke, ...menschen].sort((a, b) => b.zeit.localeCompare(a.zeit))
  return { aufzeichnung: true, eintraege, weiter }
}
