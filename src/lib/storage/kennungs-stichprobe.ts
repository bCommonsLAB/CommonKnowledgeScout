/**
 * @fileoverview Kennungspruefung per Stichprobe (Welle H3b, Baustein 3).
 *
 * Eine Library „Dateien bei den Helfern“ liegt auf jedem Rechner in einem
 * eigenen Ordner (z. B. dasselbe NAS, verschieden eingebunden). Twins und
 * Index an der Web-Instanz tragen Datei-Kennungen, die ein anderer Rechner
 * gebildet hat. Sieht dieser Rechner dieselbe Datei unter einer anderen
 * Kennung, faende er die Twins des anderen nicht und legte doppelte an.
 *
 * Gepruefte Kennung: die Pfad-Kennung (`pfad-kennung.ts`). Je Dokument der
 * Stichprobe wird der Pfad aus der Kennung gelesen und im Ordner Name fuer
 * Name gesucht, so wie `readdir` ihn liefert:
 * - jeder Name gleich, Ziel ist eine Datei → `gleich`;
 * - ein Name nur nach Unicode-Normalform oder Gross-/Kleinschreibung gleich
 *   → `abweichend` (dieser Rechner bildete eine andere Kennung);
 * - nicht vorhanden → `fehlend` (verschoben, geloescht oder falscher Ordner);
 * - Kennung ohne Pfad (Hash des Providers, Twin-Kennung) → `ohnePfad`.
 *
 * Nur lesend: Die Pruefung legt nichts an und schreibt nichts.
 */
import 'server-only'
import * as fs from 'fs/promises'
import * as path from 'path'
import type { KennungsPruefung, PruefErgebnis } from '@/lib/verbindung/verbindung-ablage'
import { relativerPfadAusKennung } from './pfad-kennung'

/** Hoechstens so viele Dokumente prueft eine Stichprobe. */
export const STICHPROBE_GROESSE = 20

type Befund = 'gleich' | 'abweichend' | 'fehlend' | 'ohnePfad'

/** Liest Namen eines Ordners; austauschbar fuer Tests. */
export type OrdnerLesen = (ordner: string) => Promise<string[] | null>

const ordnerLesen: OrdnerLesen = async (ordner) => {
  try {
    return await fs.readdir(ordner)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT' || code === 'ENOTDIR') return null
    throw error
  }
}

const lose = (name: string): string => name.normalize('NFC').toLowerCase()

/** Gleichmaessig verteilte Auswahl, damit nicht nur der Anfang des Index zaehlt. */
export function waehleStichprobe<T>(alle: T[], groesse = STICHPROBE_GROESSE): T[] {
  if (alle.length <= groesse) return alle
  const schritt = alle.length / groesse
  return Array.from({ length: groesse }, (_, i) => alle[Math.floor(i * schritt)])
}

async function befundFuer(ordner: string, kennung: string, lesen: OrdnerLesen, cache: Map<string, string[] | null>): Promise<Befund> {
  const rel = relativerPfadAusKennung(kennung)
  if (rel === null) return 'ohnePfad'
  let aktuell = ordner
  for (const teil of rel.split('/')) {
    if (!cache.has(aktuell)) cache.set(aktuell, await lesen(aktuell))
    const namen = cache.get(aktuell)
    if (!namen) return 'fehlend'
    if (!namen.includes(teil)) return namen.some((n) => lose(n) === lose(teil)) ? 'abweichend' : 'fehlend'
    aktuell = path.join(aktuell, teil)
  }
  // Ein gleichnamiger Ordner ist keine Datei: Diese Kennung meinte etwas anderes.
  return cache.has(aktuell) || (await lesen(aktuell)) !== null ? 'fehlend' : 'gleich'
}

function ergebnisAus(z: KennungsPruefung['zahlen']): { ergebnis: PruefErgebnis; meldung: string } {
  if (z.stichprobe === 0) {
    return { ergebnis: 'leer', meldung: 'Der Index der Web-Instanz hat noch keine Dokumente; es gibt nichts zu vergleichen. Beim nächsten Öffnen wird wieder geprüft.' }
  }
  if (z.abweichend > 0) {
    return {
      ergebnis: 'abweichend',
      meldung: `Dieser Rechner sieht die Dateien anders als die Web-Instanz: ${z.abweichend} von ${z.stichprobe} Dateien der Stichprobe ` +
        'heißen hier anders (Groß-/Kleinschreibung oder Umlaute im Namen) und bekämen eine andere Kennung. ' +
        'Die Library bleibt auf diesem Rechner gesperrt; es wird nichts geschrieben.',
    }
  }
  if (z.gleich === 0 && z.fehlend > 0) {
    return {
      ergebnis: 'nicht-gefunden',
      meldung: `Keine der ${z.fehlend} Dateien der Stichprobe liegt in diesem Ordner. Ist der richtige Ordner gewählt? ` +
        'Bis dahin bleibt die Library auf diesem Rechner gesperrt.',
    }
  }
  if (z.gleich === 0) {
    return {
      ergebnis: 'nicht-pruefbar',
      meldung: `Die ${z.ohnePfad} Dokumente der Stichprobe tragen Kennungen ohne Pfad; dieser Rechner kann nicht prüfen, ob er sie gleich sieht. ` +
        'Die Library bleibt auf diesem Rechner gesperrt.',
    }
  }
  const rest = z.fehlend + z.ohnePfad > 0 ? ` (${z.fehlend} nicht gefunden, ${z.ohnePfad} ohne Pfad in der Kennung)` : ''
  return { ergebnis: 'gleich', meldung: `Dieser Rechner sieht ${z.gleich} von ${z.stichprobe} Dateien der Stichprobe wie die Web-Instanz${rest}.` }
}

/** Prueft die Kennungen der Stichprobe gegen den Ordner dieses Rechners. */
export async function pruefeKennungen(ordner: string, kennungen: string[], lesen: OrdnerLesen = ordnerLesen): Promise<KennungsPruefung> {
  const zahlen = { stichprobe: kennungen.length, gleich: 0, abweichend: 0, fehlend: 0, ohnePfad: 0 }
  const cache = new Map<string, string[] | null>()
  for (const kennung of kennungen) zahlen[await befundFuer(ordner, kennung, lesen, cache)]++
  return { pfad: ordner, am: new Date().toISOString(), zahlen, ...ergebnisAus(zahlen) }
}

/** Nur `gleich` und `leer` fuer genau diesen Ordner geben die Dateien frei. */
export function pruefungGibtFrei(pruefung: KennungsPruefung | undefined, ordner: string): boolean {
  if (!pruefung || pruefung.pfad !== ordner) return false
  switch (pruefung.ergebnis) {
    case 'gleich':
    case 'leer':
      return true
    case 'abweichend':
    case 'nicht-gefunden':
    case 'nicht-pruefbar':
      return false
    default: {
      const unbekannt: never = pruefung.ergebnis
      throw new Error(`Unbekanntes Ergebnis der Kennungsprüfung: ${JSON.stringify(unbekannt)}`)
    }
  }
}
