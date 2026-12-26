/**
 * @fileoverview Schreibt Ereignisse an Stuecken ins Aktions-Protokoll (Welle Z1).
 *
 * Ein Register, nicht zwei: Laeuft gerade ein Bruecken-Werkzeug
 * (`mitProtokoll`), haengt das Ereignis an dessen Eintrag samt Begruendung.
 * Sonst (App-Route, Auftrag) entsteht ein eigener Eintrag, markiert mit
 * `nurEreignis`, damit `protokoll_lesen` weiter nur begruendete Aktionen zeigt.
 *
 * Auf dem Desktop (PostgreSQL/PGlite) gibt es keine Protokoll-Sammlung
 * (Plan `library-lebenszyklus` §11.2): Dort entsteht kein Eintrag, die Felder
 * am Twin selbst werden trotzdem gesetzt.
 *
 * @module urheberschaft
 */

import 'server-only'
import { AsyncLocalStorage } from 'node:async_hooks'
import { FileLogger } from '@/lib/debug/logger'
import { brauchtMongoForm } from '@/lib/db/umsetzung'
import { normalizeEmail } from '@/lib/auth/user-email'
import { relativerPfadAusKennung } from '@/lib/storage/pfad-kennung'
import { istTechnischerPfad, type StueckEreignis } from './ereignis'

const sammlung = new AsyncLocalStorage<StueckEreignis[]>()

/** Fuehrt `fn` aus; was darin gemeldet wird, landet in `ereignisse` statt in eigenen Eintraegen. */
export function mitEreignisSammlung<T>(ereignisse: StueckEreignis[], fn: () => T): T {
  return sammlung.run(ereignisse, fn)
}

const TEXTE = {
  app: { werkzeug: 'app', begruendung: 'Handlung in der Oberfläche' },
  auftrag: { werkzeug: 'auftrag', begruendung: 'Ergebnis eines Auftrags' },
} as const

/** Ein Auftrag hat aus einer Quelle ein Transkript oder eine Transformation gemacht. */
export async function meldeAufbereitet(
  wer: { libraryId: string; userEmail: string }, quelle: { id: string; name: string; ordnerId: string },
): Promise<void> {
  await meldeEreignisse({ ...wer, kanal: 'auftrag' }, [
    { aktion: 'aufbereitet', sourceId: quelle.id, name: quelle.name, ordnerId: quelle.ordnerId, typ: 'datei' },
  ])
}

/** Ein Eintrag ist jetzt sichtbar oder nicht mehr (Entwurf, aus dem Index genommen). */
export async function meldeSichtbarkeit(
  wer: { libraryId: string; userEmail: string; kanal: keyof typeof TEXTE },
  aktion: 'veroeffentlicht' | 'zurueckgezogen',
  eintrag: { id: string; name?: unknown },
): Promise<void> {
  const name = typeof eintrag.name === 'string' && eintrag.name.trim() ? { name: eintrag.name.trim() } : {}
  await meldeEreignisse(wer, [{ aktion, sourceId: eintrag.id, ...name }])
}

/**
 * Eine Person hat eine Quelle oder einen Ordner bewusst geloescht. Festgehalten
 * werden Kennung, Name und Art, nie Inhalt. Ohne `ordnerId`: Legt sie gleich
 * danach eine gleichnamige Datei an, ist das ein neues Hochladen und nicht das
 * Speichern der Oberflaeche (`ebenGeloescht`).
 */
export async function meldeGeloescht(
  wer: { libraryId: string; userEmail: string },
  stueck: { id: string; name: string | null; typ: 'datei' | 'ordner' },
): Promise<void> {
  if (istTechnischerPfad(relativerPfadAusKennung(stueck.id) ?? stueck.name ?? '')) return
  await meldeEreignisse({ ...wer, kanal: 'app' }, [
    { aktion: 'geloescht', sourceId: stueck.id, ...(stueck.name !== null ? { name: stueck.name } : {}), typ: stueck.typ },
  ])
}

/**
 * Haelt Ereignisse fest. Wirft nie: Die Aktion ist schon geschehen, ein
 * fehlender Eintrag darf sie nicht als gescheitert melden (er wird geloggt).
 */
export async function meldeEreignisse(
  wer: { libraryId: string; userEmail: string; kanal: keyof typeof TEXTE },
  ereignisse: StueckEreignis[],
): Promise<void> {
  if (ereignisse.length === 0) return
  const offen = sammlung.getStore()
  if (offen) {
    offen.push(...ereignisse)
    return
  }
  try {
    if (!brauchtMongoForm()) return
    const { protokolliereAktion } = await import('@/lib/repositories/aktions-protokoll-repo')
    await protokolliereAktion({
      ...TEXTE[wer.kanal],
      libraryId: wer.libraryId,
      akteur: normalizeEmail(wer.userEmail),
      kanal: wer.kanal,
      status: 'ok',
      nurEreignis: true,
      ereignisse,
    })
  } catch (error) {
    FileLogger.error('urheberschaft', 'Ereignis nicht festgehalten', {
      libraryId: wer.libraryId,
      aktionen: ereignisse.map((e) => e.aktion),
      fehler: error instanceof Error ? error.message : String(error),
    })
  }
}
