/**
 * @fileoverview „Zuletzt verwendet“ eines MCP-Schluessels vermerken.
 *
 * Bewusst grob, damit die Bruecke nicht bei jedem Werkzeug-Aufruf schreibt:
 * Vermerkt wird das OEFFNEN einer Library, also der erste Aufruf eines
 * Schluessels an einer Library, danach je Schluessel und Library hoechstens
 * einmal je Stunde. Das Gedaechtnis liegt im Prozess; nach einem Neustart
 * oder auf einer zweiten Instanz kommt hoechstens ein Vermerk mehr.
 *
 * Der Vermerk ist Anzeige, kein Teil des Auftrags: Scheitert er, laeuft das
 * Werkzeug weiter, der Fehler steht im Log und der naechste Aufruf versucht
 * es erneut.
 */
import 'server-only'
import { updateMcpAccountKeyNutzung } from '@/lib/repositories/mcp-keys-repo'

export const NUTZUNG_ABSTAND_MS = 60 * 60_000
const MAX_EINTRAEGE = 1000
const gemerkt = new Map<string, number>()

/** Vermerkt das Oeffnen einer Library mit diesem Schluessel; wirft nie. */
export async function vermerkeSchluesselNutzung(userEmail: string, keyHash: string, libraryId: string, jetzt = Date.now()): Promise<void> {
  const eintrag = `${keyHash}|${libraryId}`
  const zuletzt = gemerkt.get(eintrag)
  if (zuletzt !== undefined && jetzt - zuletzt < NUTZUNG_ABSTAND_MS) return
  if (gemerkt.size >= MAX_EINTRAEGE) gemerkt.clear()
  // Vor dem Schreiben merken: Parallele Aufrufe derselben Sitzung schreiben nur einmal.
  gemerkt.set(eintrag, jetzt)
  try {
    await updateMcpAccountKeyNutzung(userEmail, keyHash, new Date(jetzt).toISOString())
  } catch (error) {
    gemerkt.delete(eintrag)
    console.error('[MCP] „Zuletzt verwendet“ nicht vermerkt', { libraryId, fehler: error instanceof Error ? error.message : String(error) })
  }
}
