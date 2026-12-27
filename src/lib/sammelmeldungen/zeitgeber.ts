/**
 * Sieht jede Minute nach, ob gesammelte Mails faellig sind. Gestartet beim
 * Serverstart (`src/instrumentation.ts`); der Jobs-Worker stoesst zusaetzlich an.
 * Der Takt traegt keinen Zustand: Was faellig ist, steht in der Datenbank, und
 * mehrere Prozesse nehmen sich nichts doppelt.
 */

import 'server-only'
import { brauchtMongoForm } from '@/lib/db/umsetzung'
import { sendeFaelligeGastMeldungen } from '@/lib/gast-library/meldungen'
import { sendeFaelligeEinladungsInfos } from '@/lib/library-access/einladung/sammel-info'
import { sendeFaelligeWebsiteMeldungen } from '@/lib/website/website-meldung'

const TAKT_MS = 60_000
const SCHLUESSEL = '__ksSammelmeldungenZeitgeber__'
let naechsterLauf = 0

/** Hoechstens einmal je Minute; wirft nie. */
export function sammelmeldungenBeiBedarf(): void {
  if (Date.now() < naechsterLauf) return
  naechsterLauf = Date.now() + TAKT_MS - 1000
  void Promise.all([sendeFaelligeWebsiteMeldungen(), sendeFaelligeEinladungsInfos(), sendeFaelligeGastMeldungen()])
}

/** Startet den Takt einmal je Prozess; `false` ohne Mail-Betrieb (lokale Datenbank) oder wenn er schon laeuft. */
export function starteSammelmeldungen(): boolean {
  const g = globalThis as Record<string, unknown>
  if (g[SCHLUESSEL] || !brauchtMongoForm()) return false
  const takt = setInterval(sammelmeldungenBeiBedarf, TAKT_MS)
  takt.unref?.()
  g[SCHLUESSEL] = takt
  console.info('[sammelmeldung] Zeitgeber gestartet')
  return true
}
