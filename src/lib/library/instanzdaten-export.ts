/**
 * @fileoverview Instanz-Sicherung einer Library schreiben (ADR 0015, UC14, E16).
 *
 * @description
 * Bewusster Export, nicht zur Laufzeit: Mitglieder, Sterne, Kommentare, Chats,
 * Fragen und Verbrauch einer Library als JSONL. Wohin die Zeilen gehen,
 * bestimmt der Aufrufer (`schreibe`) — das Brücken-Werkzeug laedt die Datei in
 * einen Ordner, das Skript schreibt in eine lokale Datei.
 *
 * Sterne und Kommentare haengen an Storage-Ids, die nur in dieser Instanz
 * gelten. Damit ein Import sie wiederfindet, traegt die Sicherung je Id eine
 * `quelle`-Zeile mit dem Pfad im Library-Ordner. Laesst sich ein Pfad nicht
 * aufloesen, steht das mit Grund in der Zeile — die Sicherung bricht nicht ab
 * und verschweigt nichts.
 *
 * @module library/instanzdaten-export
 */

import { leseInstanzBereich } from '@/lib/repositories/instanzdaten-repo'
import type { StorageProvider } from '@/lib/storage/types'
import {
  PERSONENBEZOGEN, datenZeile, endeZeile, instanzdatenDateiName, kopfZeile, pruefeBereiche,
  type InstanzBereich, type ZeilenArt,
} from './instanzdaten-format'

/** Bereiche, deren Datensaetze an einer Storage-Id (`fileId`) haengen. */
const MIT_QUELLE: ReadonlySet<InstanzBereich> = new Set(['sterne', 'kommentare'])

export interface InstanzdatenErgebnis {
  bereiche: InstanzBereich[]
  zeilen: Partial<Record<ZeilenArt, number>>
  /** Storage-Ids, deren Pfad sich nicht aufloesen liess (stehen mit Grund in der Datei). */
  quellenOhnePfad: number
  personenbezogen: boolean
}

export async function exportiereInstanzdaten(args: {
  library: { id: string; label: string }
  bereiche: readonly string[]
  /** Nimmt eine fertige Zeile (mit Zeilenende) entgegen. */
  schreibe: (zeile: string) => void | Promise<void>
  /** Pfad einer Quelle im Library-Ordner; weglassen = keine `quelle`-Zeilen (dann `ohneQuellenPfade` ausdruecklich setzen). */
  pfadZu?: (fileId: string) => Promise<string>
  ohneQuellenPfade?: boolean
  jetzt?: Date
}): Promise<InstanzdatenErgebnis> {
  const bereiche = pruefeBereiche(args.bereiche)
  const brauchtPfade = bereiche.some((b) => MIT_QUELLE.has(b))
  if (brauchtPfade && !args.pfadZu && !args.ohneQuellenPfade) {
    throw new Error('Sterne und Kommentare brauchen die Pfade ihrer Quellen — Speicher verbinden oder ausdruecklich ohne Pfade exportieren')
  }
  const zeilen: Partial<Record<ZeilenArt, number>> = {}
  const zaehle = (art: ZeilenArt): void => { zeilen[art] = (zeilen[art] ?? 0) + 1 }
  const fileIds = new Set<string>()

  await args.schreibe(kopfZeile({ library: args.library, bereiche, jetzt: args.jetzt }))
  for (const bereich of bereiche) {
    for await (const { art, daten } of leseInstanzBereich(args.library.id, bereich)) {
      await args.schreibe(datenZeile(art, daten))
      zaehle(art)
      if (MIT_QUELLE.has(bereich) && typeof daten.fileId === 'string') fileIds.add(daten.fileId)
    }
  }
  let quellenOhnePfad = 0
  if (args.pfadZu) {
    for (const fileId of [...fileIds].sort()) {
      let quelle: Record<string, unknown>
      try {
        quelle = { fileId, pfad: await args.pfadZu(fileId) }
      } catch (error) {
        // Geloeschte oder verschobene Quelle: der Datensatz bleibt in der Sicherung, der Grund steht dabei.
        quellenOhnePfad += 1
        quelle = { fileId, pfad: null, grund: error instanceof Error ? error.message : String(error) }
      }
      await args.schreibe(datenZeile('quelle', quelle))
      zaehle('quelle')
    }
  }
  await args.schreibe(endeZeile(zeilen))
  return { bereiche, zeilen, quellenOhnePfad, personenbezogen: bereiche.some((b) => PERSONENBEZOGEN.has(b)) }
}

/** Obergrenze fuer eine Sicherung, die im Arbeitsspeicher entsteht (Upload ueber den Speicher-Provider). */
export const INSTANZDATEN_UPLOAD_MAX_BYTES = 50 * 1024 * 1024

export interface InstanzdatenUpload extends InstanzdatenErgebnis {
  datei: string
  bytes: number
}

/**
 * Schreibt die Sicherung als eine Datei in einen Ordner des Ziel-Speichers.
 * Wird sie groesser als die Obergrenze, bricht der Export ab, BEVOR etwas
 * hochgeladen wird — dann weniger Bereiche waehlen oder das Skript nehmen.
 */
export async function exportiereInstanzdatenInOrdner(args: {
  library: { id: string; label: string }
  bereiche: readonly string[]
  quellProvider: Pick<StorageProvider, 'getPathById'> | null
  ohneQuellenPfade?: boolean
  zielProvider: Pick<StorageProvider, 'uploadFile'>
  zielOrdnerId: string
  jetzt?: Date
}): Promise<InstanzdatenUpload> {
  const teile: string[] = []
  let bytes = 0
  const { quellProvider } = args
  const ergebnis = await exportiereInstanzdaten({
    library: args.library, bereiche: args.bereiche, jetzt: args.jetzt, ohneQuellenPfade: args.ohneQuellenPfade,
    pfadZu: quellProvider && !args.ohneQuellenPfade ? (fileId) => quellProvider.getPathById(fileId) : undefined,
    schreibe: (zeile) => {
      bytes += Buffer.byteLength(zeile, 'utf8')
      if (bytes > INSTANZDATEN_UPLOAD_MAX_BYTES) {
        throw new Error(
          `Sicherung ueberschreitet ${INSTANZDATEN_UPLOAD_MAX_BYTES / 1024 / 1024} MB — weniger Bereiche je Aufruf oder scripts/instanzdaten-exportieren.ts`,
        )
      }
      teile.push(zeile)
    },
  })
  const datei = instanzdatenDateiName(args.library.id, args.jetzt)
  await args.zielProvider.uploadFile(args.zielOrdnerId, new File(teile, datei, { type: 'application/x-ndjson' }))
  return { ...ergebnis, datei, bytes }
}
