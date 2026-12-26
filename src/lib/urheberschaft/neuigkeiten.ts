/**
 * @fileoverview „Was ist neu?“ einer Library: die Ereignisse des
 * Aktions-Protokolls als Liste mit Anzeigenamen (Welle Z1, Teil C).
 *
 * @module urheberschaft
 */

import 'server-only'
import { brauchtMongoForm } from '@/lib/db/umsetzung'
import { clerkNamen } from '@/lib/library-access/mitglieder-fuer-begleitung'
import type { Neuigkeit, Neuigkeiten } from './person'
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
  const { ereignisse, weiter } = await leseEreignisse({ libraryId, limit: SEITE, vor })
  const namen = await clerkNamen([...new Set(ereignisse.map((e) => e.person))])
  const eintraege = ohneSpeicherLoeschungen(ereignisse).map((e): Neuigkeit => ({
    aktion: e.aktion, zeit: e.zeit, name: e.name ?? null, typ: e.typ ?? 'datei', person: alsPerson(e.person, namen),
  }))
  return { aufzeichnung: true, eintraege, weiter }
}
