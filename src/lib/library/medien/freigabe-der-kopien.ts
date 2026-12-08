/**
 * @fileoverview Freigabe der Quelle einer Medien-Kopie (E16, Welle F2).
 *
 * @description
 * Kopien mit Bereich liegen unter `.knowledgescout/medien/<books|sessions>/<besitzer>/…`;
 * `<besitzer>` ist die Kennung der Quelle, so bereinigt, wie die Ablage sie
 * schreibt (`libraryTeilBereinigt`, nicht umkehrbar). Der Medien-Schritt von
 * `bibliothek_aus_verzeichnis` darf Kopien interner Dateien nicht in die
 * Medienablage laden. Die Freigabe kommt aus den Twins dieser Instanz, mit
 * derselben Regel wie ueberall (`freigabeAusTwinDokument`).
 *
 * Drei Ausgaenge je Kopie, keiner still:
 * - `freigabe`: Twin gefunden, Wert gelesen (fehlt er: Bestandsregel „öffentlich").
 * - `unbekannt`: kein Twin mit dieser Kennung in der Datenbank (Website-Bilder
 *   haben keinen Besitzer; vor dem Schritt `twins` kennt eine frische Instanz
 *   noch keine Twins). Der Aufrufer zaehlt diese Kopien sichtbar.
 * - `fehler`: Freigabe unlesbar oder widerspruechlich — nicht hochladen.
 *
 * Teilen sich zwei Quellen dieselbe bereinigte Kennung, gilt die strengere
 * Freigabe: lieber eine Kopie zu wenig in der Ablage als ein internes Bild.
 *
 * @module library/medien
 */

import { FreigabeFehler, freigabeDerDatei, type Freigabe } from '@/lib/freigabe/freigabe'
import { freigabeAusTwinDokument } from '@/lib/freigabe/freigabe-twin'
import type { ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import { ablageFuer, libraryTeilBereinigt } from './adressen'

export type KopieFreigabe = { art: 'freigabe'; freigabe: Freigabe } | { art: 'unbekannt' } | { art: 'fehler'; grund: string }

/** `<besitzer>` aus `books/<besitzer>/<datei>`; `null` fuer Website-Bilder und Pfade ohne Besitzer. */
export function besitzerDerKopie(pfad: string): string | null {
  if (ablageFuer(pfad) === 'website') return null
  const teile = pfad.split('/')
  return teile.length >= 3 && teile[1] ? teile[1] : null
}

/**
 * Baut die Abfrage aus den Twins der Library. `ladeTwins` wird nur gerufen,
 * wenn eine Kopie einen Besitzer hat (Website-Bilder allein brauchen keine Twins).
 */
export async function freigabeDerKopien(
  pfade: readonly string[],
  ladeTwins: () => Promise<ShadowTwinDocument[]>,
): Promise<(pfad: string) => KopieFreigabe> {
  const besitzer = new Set(pfade.map(besitzerDerKopie).filter((b): b is string => b !== null))
  const jeBesitzer = new Map<string, KopieFreigabe>()
  if (besitzer.size > 0) {
    for (const twin of await ladeTwins()) {
      const kennung = libraryTeilBereinigt(twin.sourceId)
      if (!besitzer.has(kennung)) continue
      jeBesitzer.set(kennung, strenger(jeBesitzer.get(kennung), lies(twin)))
    }
  }
  return (pfad) => {
    const b = besitzerDerKopie(pfad)
    const gefunden = b === null ? undefined : jeBesitzer.get(b)
    return gefunden ?? { art: 'unbekannt' }
  }
}

function lies(twin: ShadowTwinDocument): KopieFreigabe {
  try {
    const gelesen = freigabeAusTwinDokument(twin)
    // Twin ohne Transkript und Transformation: kein Feld zu lesen, es gilt die Bestandsregel.
    return { art: 'freigabe', freigabe: gelesen ? gelesen.freigabe : freigabeDerDatei(undefined, twin.sourceName).freigabe }
  } catch (err) {
    if (!(err instanceof FreigabeFehler)) throw err
    return { art: 'fehler', grund: err.message }
  }
}

function strenger(a: KopieFreigabe | undefined, b: KopieFreigabe): KopieFreigabe {
  if (!a) return b
  if (a.art === 'fehler') return a
  if (b.art === 'fehler') return b
  if (a.art === 'freigabe' && a.freigabe === 'intern') return a
  return b
}
