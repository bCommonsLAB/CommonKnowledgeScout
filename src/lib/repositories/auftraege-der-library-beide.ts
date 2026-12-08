/**
 * @fileoverview Auftraege einer verbundenen Library an zwei Orten (Welle H4b).
 *
 * Seit H4b gibt es fuer eine verbundene Library zwei Arten von Auftraegen:
 * - an der Web-Instanz, ausgefuehrt von deren Worker (H4, `-web.ts`);
 * - in der Datenbank dieses Geraets, ausgefuehrt vom Worker dieser
 *   Installation mit den Dateien im Ordner des Rechners (H4b, `-lokal.ts`).
 *
 * Die Oberflaeche sieht eine Liste. Beide Orte werden gefragt, die Antworten
 * zusammengefuehrt; eine Auftrags-ID gibt es nur an einem Ort (UUID). Ein
 * Fehler an einem Ort ist ein Fehler der ganzen Antwort, kein halbes Ergebnis.
 * Steuern geht dorthin, wo der Auftrag liegt: zuerst dieses Geraet, sonst die
 * Web-Instanz. Die Liste nennt die Auftraege dieses Geraets (`aufDiesemGeraet`),
 * damit das Panel fuer sie Trace und Loeschen zeigt (H4b-2).
 */

import 'server-only'
import type { ExternalJob } from '@/types/external-job'
import type { AuftraegeDerLibrary } from './auftraege-der-library-typen'

function zeit(job: ExternalJob): number {
  const t = new Date(job.updatedAt as unknown as string | Date).getTime()
  return Number.isFinite(t) ? t : 0
}

/** Neueste zuerst wie die Listen beider Umsetzungen (`updatedAt` absteigend). */
function neuesteZuerst(a: ExternalJob, b: ExternalJob): number {
  return zeit(b) - zeit(a) || a.jobId.localeCompare(b.jobId)
}

function summe(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const s: Record<string, number> = { ...a }
  for (const [status, n] of Object.entries(b)) s[status] = (s[status] ?? 0) + n
  return s
}

/**
 * Beide Orte als eine Sicht. `lokal` wird erst beim ersten Zugriff geholt
 * (die eigene Datenbank waehlt ihren Treiber selbst).
 */
export function beideAuftraege(lokal: () => Promise<AuftraegeDerLibrary>, web: AuftraegeDerLibrary): AuftraegeDerLibrary {
  return {
    async liste(userEmail, filter, seite) {
      // Bis zum Ende der Seite von beiden holen, mischen, dann schneiden.
      const bis = { skip: 0, limit: seite.skip + seite.limit }
      const [l, w] = await Promise.all([(await lokal()).liste(userEmail, filter, bis), web.liste(userEmail, filter, bis)])
      const items = [...l.items, ...w.items].sort(neuesteZuerst).slice(seite.skip, seite.skip + seite.limit)
      const hier = new Set(l.items.map((j) => j.jobId))
      return { items, total: l.total + w.total, aufDiesemGeraet: items.filter((j) => hier.has(j.jobId)).map((j) => j.jobId) }
    },
    async holen(userEmail, jobId) {
      return (await (await lokal()).holen(userEmail, jobId)) ?? web.holen(userEmail, jobId)
    },
    async zaehleNachStatus(userEmail, filter) {
      const [l, w] = await Promise.all([(await lokal()).zaehleNachStatus(userEmail, filter), web.zaehleNachStatus(userEmail, filter)])
      return summe(l, w)
    },
    async batchNamen(userEmail) {
      const [l, w] = await Promise.all([(await lokal()).batchNamen(userEmail), web.batchNamen(userEmail)])
      return [...new Set([...l, ...w])].sort()
    },
    async aeltesteWartende(userEmail, filter) {
      const [l, w] = await Promise.all([(await lokal()).aeltesteWartende(userEmail, filter), web.aeltesteWartende(userEmail, filter)])
      if (l === null) return w
      if (w === null) return l
      return l.getTime() <= w.getTime() ? l : w
    },
    async neuester(userEmail, suche) {
      const [l, w] = await Promise.all([(await lokal()).neuester(userEmail, suche), web.neuester(userEmail, suche)])
      if (l === null) return w
      if (w === null) return l
      return neuesteZuerst(l, w) <= 0 ? l : w
    },
    async abbrechen(userEmail, jobId, wo) {
      const hier = await (await lokal()).abbrechen(userEmail, jobId, wo)
      return hier.ergebnis === 'nicht-gefunden' ? web.abbrechen(userEmail, jobId, wo) : hier
    },
    async neuEinreihen(userEmail, jobId) {
      const hier = await (await lokal()).neuEinreihen(userEmail, jobId)
      return hier.ergebnis === 'nicht-gefunden' ? web.neuEinreihen(userEmail, jobId) : hier
    },
  }
}
