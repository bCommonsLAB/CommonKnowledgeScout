/**
 * @fileoverview Eine verbundene Library oeffnen (Welle H2).
 *
 * Oeffnen heisst: den Steckbrief an der Web-Instanz lesen (`library.lesen`,
 * die Web-Instanz prueft dabei das Leserecht), ihn verschluesselt merken und
 * die Library mit ihren Faehigkeiten zurueckgeben. Danach steht sie in der
 * Library-Liste dieser App, gekennzeichnet „verbunden“, auch nach einem
 * Neustart. Gelesen wird ihr Inhalt danach bei jedem Zugriff neu an der
 * Web-Instanz; ist sie nicht erreichbar, sagt jeder Zugriff das.
 */
import 'server-only'
import type { ClientLibrary } from '@ks/contracts'
import { faehigkeitenFuerLibrary } from '@/lib/db/umsetzung'
import { steckbriefAus } from '@/lib/repositories/libraries-suche-web'
import { gemerkteLibraries, merkeSteckbrief, stelleDatenortBereit } from './datenort-merken'
import type { FernGrund } from './fern-client'
import { fernLesen, WebInstanzFehler } from './fern-lesen'
import { dateienHier, helferBeimOeffnen, istHelferLibrary, type HelferStand } from './helfer-ordner'
import type { GemerkteLibrary } from './verbindung-ablage'

export type OeffnenAntwort =
  /** `dateien` nur bei Speichertyp „Dateien bei den Helfern“ (Welle H3b). */
  | { status: 'ok'; library: ClientLibrary; dateien?: HelferStand }
  | { status: FernGrund | 'unbekannt' | 'doppelt'; meldung: string }

/** Steckbrief als Eintrag der Library-Liste: geteilt, mit Rolle und Faehigkeiten. */
export async function alsListenEintrag(gemerkt: GemerkteLibrary, steckbrief: Record<string, unknown>): Promise<ClientLibrary> {
  return {
    ...(steckbrief as unknown as ClientLibrary),
    isShared: true,
    accessRole: gemerkt.rolle,
    faehigkeiten: { ...(await faehigkeitenFuerLibrary(gemerkt.id, gemerkt.rolle, dateienHier({ ...gemerkt, steckbrief }))) },
  }
}

export async function verbundeneLibraryOeffnen(libraryId: string): Promise<OeffnenAntwort> {
  await stelleDatenortBereit()
  const stand = await gemerkteLibraries()
  if (!stand) return { status: 'nicht-verbunden', meldung: 'Diese App ist mit keiner Web-Instanz verbunden.' }
  const gemerkt = stand.libraries.find((l) => l.id === libraryId)
  if (!gemerkt) {
    return { status: 'unbekannt', meldung: 'Diese Bibliothek steht nicht in der Liste der Web-Instanz. Bitte die Liste neu laden.' }
  }
  if (gemerkt.auchAufDiesemGeraet) {
    return {
      status: 'doppelt',
      meldung: 'Diese Bibliothek liegt auf diesem Gerät und an der Web-Instanz. Welche gilt, ist nicht festgelegt; sie wird darum nicht geöffnet.',
    }
  }
  try {
    const steckbrief = steckbriefAus(await fernLesen({ adresse: stand.adresse, libraryId }, 'library.lesen'), libraryId)
    const roh = steckbrief as unknown as Record<string, unknown>
    await merkeSteckbrief(libraryId, roh)
    // Welle H3b: Bei „Dateien bei den Helfern“ prueft jedes Oeffnen den Ordner
    // dieses Rechners neu (Stichprobe); die Faehigkeiten folgen dem Ergebnis.
    if (!istHelferLibrary(roh)) return { status: 'ok', library: await alsListenEintrag(gemerkt, roh) }
    const dateien = await helferBeimOeffnen(libraryId)
    const aktuell = (await gemerkteLibraries())?.libraries.find((l) => l.id === libraryId) ?? gemerkt
    return { status: 'ok', library: await alsListenEintrag(aktuell, roh), dateien }
  } catch (error) {
    if (error instanceof WebInstanzFehler) return { status: error.grund, meldung: error.message }
    throw error
  }
}

/** Geoeffnete verbundene Libraries fuer die Library-Liste dieser App. */
export async function geoeffneteVerbundeneLibraries(): Promise<ClientLibrary[]> {
  await stelleDatenortBereit()
  const stand = await gemerkteLibraries()
  if (!stand) return []
  const offen = stand.libraries.filter((l) => l.steckbrief && !l.auchAufDiesemGeraet)
  return Promise.all(offen.map((l) => alsListenEintrag(l, l.steckbrief as Record<string, unknown>)))
}
