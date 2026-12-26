/**
 * Versand der Sammelstelle: alles Faellige einer Art, jede Meldung nur in einem
 * Prozess. Was scheitert, kommt mit wachsendem Abstand wieder (10, 20, 40 Minuten …,
 * zusammen rund 21 Stunden); danach bleibt es mit Vermerk liegen und wird laut geloggt.
 */

import 'server-only'
import { brauchtMongoForm } from '@/lib/db/umsetzung'
import { gibSammelmeldungZurueck, nimmFaelligeSammelmeldung, schliesseSammelmeldungAb, type SammelArt, type Sammelmeldung } from '@/lib/repositories/sammelmeldungen-repo'

export const MAX_VERSUCHE = 8
const ERSTE_PAUSE_MS = 10 * 60_000

/** `gesendet`/`nichts`: fertig. `warten`: noch nicht vollstaendig lesbar, kurz spaeter ohne Fehlversuch. */
export type SammelErgebnis = 'gesendet' | 'nichts' | 'gescheitert' | { warten: number }

async function eine<E>(m: Sammelmeldung<E>, sende: (m: Sammelmeldung<E>) => Promise<SammelErgebnis>, jetzt: Date): Promise<boolean> {
  const ergebnis = await sende(m).catch((error: unknown): SammelErgebnis => {
    console.error('[sammelmeldung] Versand gescheitert:', { art: m.art, libraryId: m.libraryId, fehler: error instanceof Error ? error.message : String(error) })
    return 'gescheitert'
  })
  if (typeof ergebnis === 'object') {
    await gibSammelmeldungZurueck(m, { faelligAb: new Date(jetzt.getTime() + ergebnis.warten), versuche: m.versuche })
    return false
  }
  if (ergebnis !== 'gescheitert') {
    await schliesseSammelmeldungAb(m)
    return ergebnis === 'gesendet'
  }
  const versuche = m.versuche + 1
  const aufgeben = versuche >= MAX_VERSUCHE
  if (aufgeben) console.error('[sammelmeldung] Aufgegeben, bleibt in der Datenbank liegen:', { id: m._id, art: m.art, libraryId: m.libraryId, versuche })
  await gibSammelmeldungZurueck(m, {
    faelligAb: new Date(jetzt.getTime() + ERSTE_PAUSE_MS * 2 ** m.versuche), versuche, ...(aufgeben ? { aufgegebenAm: jetzt } : {}),
  })
  return false
}

/** Schickt alles Faellige einer Art; Ergebnis: Zahl der vollstaendig versendeten Meldungen. Wirft nie. */
export async function sendeFaellige<E>(art: SammelArt, sende: (m: Sammelmeldung<E>) => Promise<SammelErgebnis>, jetzt: Date = new Date()): Promise<number> {
  let gesendet = 0
  try {
    if (!brauchtMongoForm()) return 0
    for (let m = await nimmFaelligeSammelmeldung(art, jetzt); m; m = await nimmFaelligeSammelmeldung(art, jetzt)) {
      if (await eine(m as Sammelmeldung<E>, sende, jetzt)) gesendet += 1
    }
  } catch (error) {
    console.error('[sammelmeldung] Faellige Meldungen nicht lesbar:', { art, fehler: error instanceof Error ? error.message : String(error) })
  }
  return gesendet
}
