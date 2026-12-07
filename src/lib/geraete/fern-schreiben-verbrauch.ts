/**
 * @fileoverview Schreibender Fern-Aufruf des Erschliessungs-Verbrauchs (Welle H3).
 *
 * Ein Helfer meldet, was ein Aufruf an den Secretary gekostet hat; die
 * Web-Instanz haengt ihn an Job und Schritt ihrer Library (idempotent je
 * `prozessId`, wie der Rueckruf). Recht `library-mitgestalten`. Die Form des
 * Aufrufs ist fest (Schema unten); ein unbekanntes Feld ist ein Fehler.
 */
import 'server-only'
import { z } from 'zod'
import { speichereVerbrauchAufruf } from '@/lib/repositories/erschliessung-verbrauch-repo'
import { VERBRAUCH_SCHRITTE, type VerbrauchAufruf, type VerbrauchSchritt } from '@/lib/verbrauch/erschliessung-typen'
import { FernArgumentFehler, text, textOderLeer } from './fern-argumente'
import { libraryAus, type FernEintrag } from './fern-eintrag'

const zahlOderNull = z.number().finite().nullable()

const ZEILE = z.object({
  zweck: z.string().max(200),
  modell: z.string().max(200),
  einheit: z.enum(['tokens', 'seiten', 'sekunden']),
  menge: z.number().finite().nonnegative(),
  promptTokens: zahlOderNull,
  completionTokens: zahlOderNull,
  kostenUsd: zahlOderNull,
  gescheitert: z.boolean(),
}).strict()

const AUFRUF = z.object({
  prozessId: z.string().min(1).max(200),
  zeit: z.string().refine((w) => !Number.isNaN(Date.parse(w)), 'kein Zeitpunkt'),
  angabe: z.boolean(),
  kostenStatus: z.enum(['bekannt', 'untergrenze', 'unbekannt', 'aus_speicher', 'kostenlos']).nullable(),
  kostenUsd: zahlOderNull,
  tokens: zahlOderNull,
  ausSpeicher: z.boolean().nullable(),
  zeilen: z.array(ZEILE).max(500),
}).strict()

function schritt(a: Record<string, unknown>): VerbrauchSchritt {
  const w = text(a, 'schritt')
  if (!(VERBRAUCH_SCHRITTE as readonly string[]).includes(w)) throw new FernArgumentFehler(`Unbekannter Schritt: ${JSON.stringify(w)}`)
  return w as VerbrauchSchritt
}

function aufruf(a: Record<string, unknown>): VerbrauchAufruf {
  const geprueft = AUFRUF.safeParse(a.aufruf)
  if (!geprueft.success) throw new FernArgumentFehler(`Verbrauch hat eine unbekannte Form: ${geprueft.error.issues[0]?.message ?? 'Schema'}`)
  return geprueft.data
}

export const FERN_SCHREIBEN_VERBRAUCH: Record<string, FernEintrag> = {
  'verbrauch.haengeAufrufAn': {
    recht: 'library-mitgestalten',
    ausfuehren: async (k) => {
      const geprueft = aufruf(k.argumente)
      const ergebnis = await speichereVerbrauchAufruf(
        {
          libraryId: libraryAus(k).id,
          jobId: text(k.argumente, 'jobId'),
          schritt: schritt(k.argumente),
          sourceItemId: textOderLeer(k.argumente, 'sourceItemId') ?? null,
        },
        geprueft,
      )
      return { ok: true, ergebnis }
    },
  },
}
