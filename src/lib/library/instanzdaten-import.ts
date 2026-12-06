/**
 * @fileoverview Instanz-Sicherung in eine Library dieser Instanz uebernehmen (ADR 0015, Stufe 2, UC14).
 *
 * @description
 * Gegenstueck zu `instanzdaten-export.ts`. Liest die JSONL-Datei
 * (`leseInstanzdaten`, weist Unvollstaendiges ab) und fuegt je gewaehltem
 * Bereich die Datensaetze in die Ziel-Library ein — nur, was dort fehlt:
 *
 * - **Kein Ueberschreiben, kein Doppeln.** Ein Datensatz gilt als vorhanden,
 *   wenn sein fachlicher Schluessel (`SCHLUESSEL`) in der Ziel-Library schon
 *   belegt ist. Die `_id` der fremden Instanz reist nicht mit.
 * - **Storage-Ids werden uebersetzt.** Sterne und Kommentare haengen an der
 *   `fileId` der alten Instanz; die `quelle`-Zeilen nennen den Pfad, der hier
 *   neu aufgeloest wird. Ohne aufloesbaren Pfad: `nicht-zuordenbar` mit Grund.
 * - **Keine Rechte durch die Hintertuer.** Die Rolle `owner` wird nie
 *   uebernommen (den Owner bestimmt die Instanz); offene Einladungen tragen
 *   kein Token mehr und muessen neu verschickt werden (Contract §5).
 *
 * Kennungen in Fragen und im Verbrauch bleiben, wie sie sind (Verlauf, §4).
 *
 * @module library/instanzdaten-import
 */

import type { Document } from 'mongodb'
import { fuegeEinWennNeu, datensatzVorhanden } from '@/lib/repositories/instanzdaten-import-repo'
import { INSTANZ_BEREICHE, leseInstanzdaten, type InstanzBereich, type ZeilenArt } from './instanzdaten-format'

/** Fachlicher Schluessel je Art (ohne libraryId; die setzt das Repo). */
const SCHLUESSEL: Record<Exclude<ZeilenArt, 'quelle'>, readonly string[]> = {
  mitglied: ['userEmail'],
  zugangsanfrage: ['id'],
  stern: ['fileId', 'userEmail'],
  kommentar: ['fileId', 'authorEmail', 'createdAt'],
  chat: ['chatId'],
  frage: ['queryId'],
  verbrauch: ['jobId', 'schritt', 'herkunft'],
}

const ARTEN_JE_BEREICH: Record<InstanzBereich, Array<keyof typeof SCHLUESSEL>> = {
  mitglieder: ['mitglied', 'zugangsanfrage'],
  sterne: ['stern'],
  kommentare: ['kommentar'],
  chats: ['chat'],
  fragen: ['frage'],
  verbrauch: ['verbrauch'],
}

export type ImportStand = 'neu' | 'vorhanden' | 'uebersprungen' | 'nicht-zuordenbar' | 'fehler'

export interface ImportZeile {
  art: string
  stand: Exclude<ImportStand, 'neu' | 'vorhanden'>
  schluessel: Record<string, unknown>
  grund: string
}

export interface InstanzdatenImport {
  schreiben: boolean
  herkunft: { libraryId: string; label: string; geschriebenAm: string }
  bereiche: InstanzBereich[]
  /** Je Art: wie viele Zeilen in welchem Stand (im Pruefen: `neu` = wuerde eingefuegt). */
  zaehler: Record<string, Partial<Record<ImportStand, number>>>
  /** Zeilen, die nicht eingefuegt werden — mit Grund (hoechstens `ZEILEN_MAX`). */
  zeilen: ImportZeile[]
  zeilenGekappt: boolean
}

export const ZEILEN_MAX = 200

/** Pfad im Library-Ordner → Storage-Id dieser Instanz. Wirft, wenn der Pfad nicht aufloesbar ist. */
export type PfadAufloeser = (pfad: string) => Promise<string>

function uebersprungenWeil(art: ZeilenArt, d: Document): string | null {
  if (art === 'mitglied' && d.role === 'owner') return 'Rolle owner wird nicht uebernommen — den Owner bestimmt diese Instanz'
  if (art === 'mitglied' && d.status === 'pending') return 'Offene Einladung ohne Token — in dieser Instanz neu einladen'
  if (art === 'zugangsanfrage' && d.status === 'pending' && d.source === 'moderatorInvite') return 'Offene Einladung ohne Token — in dieser Instanz neu einladen'
  return null
}

export async function importiereInstanzdaten(args: {
  text: string
  libraryId: string
  bereiche: readonly InstanzBereich[]
  schreiben: boolean
  pfadAufloesen: PfadAufloeser
}): Promise<InstanzdatenImport> {
  const gelesen = leseInstanzdaten(args.text)
  if (args.bereiche.length === 0) throw new Error(`Kein Bereich genannt — moeglich: ${INSTANZ_BEREICHE.join(', ')}`)
  const fehlend = args.bereiche.filter((b) => !gelesen.kopf.bereiche.includes(b))
  if (fehlend.length > 0) throw new Error(`Bereich(e) nicht in der Sicherung: ${fehlend.join(', ')} — enthalten: ${gelesen.kopf.bereiche.join(', ')}`)
  const arten = new Set(args.bereiche.flatMap((b) => ARTEN_JE_BEREICH[b]))

  const pfade = new Map<string, string | null>()
  for (const z of gelesen.zeilen) if (z.art === 'quelle') pfade.set(String(z.daten.fileId), typeof z.daten.pfad === 'string' ? z.daten.pfad : null)
  const aufgeloest = new Map<string, Promise<string>>()
  const neueId = (alt: string): Promise<string> => {
    const pfad = pfade.get(alt)
    if (pfad === undefined) return Promise.reject(new Error('keine quelle-Zeile fuer diese Storage-Id in der Sicherung'))
    if (pfad === null) return Promise.reject(new Error('die Sicherung kennt keinen Pfad (Quelle war geloescht oder verschoben)'))
    if (!aufgeloest.has(pfad)) aufgeloest.set(pfad, args.pfadAufloesen(pfad))
    return aufgeloest.get(pfad) as Promise<string>
  }

  const ergebnis: InstanzdatenImport = {
    schreiben: args.schreiben,
    herkunft: { libraryId: gelesen.kopf.library.id, label: gelesen.kopf.library.label, geschriebenAm: gelesen.kopf.geschriebenAm },
    bereiche: INSTANZ_BEREICHE.filter((b) => args.bereiche.includes(b)),
    zaehler: {}, zeilen: [], zeilenGekappt: false,
  }
  const verbuche = (art: string, stand: ImportStand, schluessel: Record<string, unknown> = {}, grund?: string): void => {
    const z = (ergebnis.zaehler[art] ??= {})
    z[stand] = (z[stand] ?? 0) + 1
    if (stand === 'neu' || stand === 'vorhanden' || !grund) return
    if (ergebnis.zeilen.length < ZEILEN_MAX) ergebnis.zeilen.push({ art, stand, schluessel, grund })
    else ergebnis.zeilenGekappt = true
  }

  for (const zeile of gelesen.zeilen) {
    const art = zeile.art as ZeilenArt
    if (art === 'quelle' || !arten.has(art as keyof typeof SCHLUESSEL)) continue
    const felder = SCHLUESSEL[art as keyof typeof SCHLUESSEL]
    const daten: Document = { ...zeile.daten }
    delete daten._id
    const schluessel: Record<string, unknown> = Object.fromEntries(felder.map((f) => [f, daten[f]]))
    try {
      const fehlt = felder.filter((f) => daten[f] === undefined || daten[f] === null || daten[f] === '')
      if (fehlt.length > 0) throw new Error(`Schluesselfeld(er) fehlen: ${fehlt.join(', ')}`)
      const grund = uebersprungenWeil(art, daten)
      if (grund) { verbuche(art, 'uebersprungen', schluessel, grund); continue }
      if ('fileId' in schluessel) {
        try {
          const fileId = await neueId(String(daten.fileId))
          daten.fileId = fileId
          schluessel.fileId = fileId
        } catch (error) {
          verbuche(art, 'nicht-zuordenbar', schluessel, error instanceof Error ? error.message : String(error))
          continue
        }
      }
      daten.libraryId = args.libraryId
      const stand = args.schreiben
        ? await fuegeEinWennNeu(art, args.libraryId, schluessel, daten)
        : ((await datensatzVorhanden(art, args.libraryId, schluessel)) ? 'vorhanden' : 'neu')
      verbuche(art, stand)
    } catch (error) {
      // Eine Zeile haelt den Import nicht auf; der Grund steht im Ergebnis.
      verbuche(art, 'fehler', schluessel, error instanceof Error ? error.message : String(error))
    }
  }
  return ergebnis
}
