/** Welche Durchlaeufe des Erfassungs-Assistenten gehoeren zu einer Quelle? Reine Regel, nur ueber genaue Kennungen. */
import { isMongoShadowTwinId, parseMongoShadowTwinId } from '@/lib/shadow-twin/mongo-shadow-twin-id'
import type { WizardSession } from '@/types/wizard-session'

type Bezug = Pick<WizardSession, 'sessionId' | 'jobIds' | 'finalFileIds' | 'events'>

const quelleVon = (id: string): string | undefined => (isMongoShadowTwinId(id) ? parseMongoShadowTwinId(id)?.sourceId : id)

export function durchlaeufeZuQuellen(bezuege: readonly Bezug[], sourceIds: readonly string[], jobIds: readonly string[]): string[] {
  return bezuege.filter((b) => {
    const dateien = [b.finalFileIds, ...(b.events ?? []).map((e) => e.fileIds)].flatMap((ids) => Object.values(ids ?? {}))
    return dateien.some((id) => typeof id === 'string' && sourceIds.includes(quelleVon(id) ?? '')) || (b.jobIds ?? []).some((id) => jobIds.includes(id))
  }).map((b) => b.sessionId)
}
