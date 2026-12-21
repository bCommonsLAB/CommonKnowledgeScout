/**
 * @fileoverview Bereichsauswahl einer Anfrage an die MCP-Bruecke (BR2).
 *
 * Die Route kennt nach der Anmeldung die Bereiche des Schluessels. Hier
 * kommt hinzu, ob die Person ueberhaupt eine Library mit Archivpflege hat
 * (eigene oder geteilte): Nur dann wird der Bereich „Archivpflege“
 * angeboten (`wirksameBereiche`).
 *
 * Die Antwort wird je Person eine Minute gemerkt: Jede MCP-Anfrage (auch
 * jedes `tools/list`) laeuft hier durch, die Archiv-Freigabe aendert sich
 * selten. Scheitert die Abfrage, scheitert die Anfrage (kein stilles „aus“).
 */
import 'server-only'
import { LibraryService } from '@/lib/services/library-service'
import { archivpflegeAktiv } from './archivpflege'
import { wirksameBereiche } from './bereichs-umschlag'
import type { McpBereichsKontext } from './request-context'
import type { BereichId } from './werkzeug-bereiche'

const MERKZEIT_MS = 60_000
const MAX_EINTRAEGE = 500
const gemerkt = new Map<string, { wert: boolean; bis: number }>()

async function hatArchivLibrary(userEmail: string): Promise<boolean> {
  const jetzt = Date.now()
  const vorhanden = gemerkt.get(userEmail)
  if (vorhanden && vorhanden.bis > jetzt) return vorhanden.wert
  const service = LibraryService.getInstance()
  const eigene = await service.getUserLibraries(userEmail)
  const wert = eigene.some(archivpflegeAktiv) || (await service.getSharedLibrariesForUser(userEmail)).some(archivpflegeAktiv)
  if (gemerkt.size >= MAX_EINTRAEGE) gemerkt.clear()
  gemerkt.set(userEmail, { wert, bis: jetzt + MERKZEIT_MS })
  return wert
}

/** Bereiche des Schluessels und die davon wirksamen fuer diese Person. */
export async function bereichsKontext(userEmail: string, amSchluessel: readonly BereichId[]): Promise<McpBereichsKontext> {
  // Die Abfrage nur, wenn der Schluessel Archivpflege ueberhaupt traegt.
  const archiv = amSchluessel.includes('archivpflege') ? await hatArchivLibrary(userEmail) : false
  return { amSchluessel: [...amSchluessel], aktiv: wirksameBereiche(amSchluessel, archiv) }
}
