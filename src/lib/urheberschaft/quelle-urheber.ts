/**
 * @fileoverview Wer hat diese Datei hochgeladen? Nachschlag im Aktions-Protokoll.
 *
 * Geht die Ereignisse der Datei rueckwaerts durch und folgt Umbenennen und
 * Verschieben, auch dem der Ordner darueber (Kennungen aus dem Pfad aendern
 * sich dabei). Findet sich kein Hochladen, ist die Antwort `null` = „nicht
 * bekannt“; geraten wird nie. Rein bis auf den uebergebenen Leser.
 *
 * @module urheberschaft
 */

import { kennungAusRelativemPfad, relativerPfadAusKennung } from '@/lib/storage/pfad-kennung'
import type { StueckEreignis } from './ereignis'

export interface EreignisMitPerson extends StueckEreignis {
  person: string
  zeit: string
}

/** Ereignisse, die eine der Kennungen betreffen (vorher oder nachher), juengste zuerst, vor `vor`. */
export type EreignisLeser = (kennungen: string[], vor?: string) => Promise<EreignisMitPerson[]>

/** Mehr Umzuege einer Datei verfolgen wir nicht — dann ist der Name „nicht bekannt“. */
const MAX_UMZUEGE = 20

/** Kennungen der Ordner ueber einer Datei; leer bei Speichern mit festen Kennungen. */
function ordnerDarueber(sourceId: string): string[] {
  const pfad = relativerPfadAusKennung(sourceId)
  if (pfad === null) return []
  const teile = pfad.split('/')
  return teile.slice(1).map((_, i) => kennungAusRelativemPfad(teile.slice(0, i + 1).join('/')))
}

/** Kennung der Datei, bevor ihr Ordner `nachher` noch `vorher` hiess. */
function vorOrdnerUmzug(sourceId: string, nachher: string, vorher: string): string | null {
  const pfad = relativerPfadAusKennung(sourceId)
  const neu = relativerPfadAusKennung(nachher)
  const alt = relativerPfadAusKennung(vorher)
  if (pfad === null || neu === null || alt === null || !pfad.startsWith(`${neu}/`)) return null
  return kennungAusRelativemPfad(`${alt}${pfad.slice(neu.length)}`)
}

type Schritt = { ende: string | null } | { weiter: string; vor: string; ersetzt: boolean }

function werte(ereignisse: EreignisMitPerson[], sourceId: string, nachErsetzen: boolean): Schritt {
  let loeschenUebergehen = nachErsetzen
  for (const e of ereignisse) {
    const betrifftJetzt = e.sourceId === sourceId
    // Weggezogen: Was seither unter dieser Kennung liegt, ist eine andere Datei.
    if (!betrifftJetzt && e.vorherigeSourceId === sourceId) return { ende: null }
    if (!betrifftJetzt) {
      // Ein Ordner darueber.
      if (e.aktion === 'geloescht') return { ende: null }
      if (e.aktion !== 'verschoben' || !e.vorherigeSourceId) continue
      const vorher = vorOrdnerUmzug(sourceId, e.sourceId, e.vorherigeSourceId)
      if (vorher !== null) return { weiter: vorher, vor: e.zeit, ersetzt: false }
      // Der Ordner wurde weggezogen; die Datei hier entstand danach.
      if (ordnerDarueber(sourceId).includes(e.vorherigeSourceId)) return { ende: null }
      continue
    }
    if (e.aktion === 'hochgeladen') return { ende: e.person }
    if (e.aktion === 'geloescht') {
      if (!loeschenUebergehen) return { ende: null }
      loeschenUebergehen = false
    }
    if ((e.aktion === 'verschoben' || e.aktion === 'ersetzt') && e.vorherigeSourceId) {
      if (e.aktion === 'ersetzt' || e.vorherigeSourceId !== sourceId) {
        return { weiter: e.vorherigeSourceId, vor: e.zeit, ersetzt: e.aktion === 'ersetzt' }
      }
    }
  }
  return { ende: null }
}

/** E-Mail der Person, die die Datei hochgeladen hat, oder `null` = nicht bekannt. */
export async function sucheHochlader(sourceId: string, lies: EreignisLeser): Promise<string | null> {
  let kennung = sourceId
  let vor: string | undefined
  let nachErsetzen = false
  for (let i = 0; i < MAX_UMZUEGE; i++) {
    const schritt = werte(await lies([kennung, ...ordnerDarueber(kennung)], vor), kennung, nachErsetzen)
    if ('ende' in schritt) return schritt.ende
    kennung = schritt.weiter
    vor = schritt.vor
    nachErsetzen = schritt.ersetzt
  }
  return null
}
