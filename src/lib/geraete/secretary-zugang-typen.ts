/**
 * @fileoverview Secretary-Zugang ueber die Fern-Route (Owner-Entscheid E10, 08.12.2026).
 *
 * Ohne Importe: Web-Instanz und App pruefen hier, was `secretary.zugang`
 * liefert. Im Buero-Modus ruft jedes Geraet den Secretary selbst auf; die
 * Web-Instanz gibt dafuer je Library Adresse und Schluessel mit, aber nur an
 * Besitzerin und Co-Creators (Recht `library-mitgestalten`, Auftraege
 * kosten Geld). Leserinnen bekommen keinen.
 *
 * `art`: woher der Schluessel stammt. Heute immer `library` (der Schluessel
 * der Library selbst, Uebergang nach E10 Punkt 2). Ein eigener Schluessel je
 * Geraet braucht einen Secretary, der mehrere Schluessel kennt; den gibt es
 * noch nicht (Befund 08.12.2026).
 */

export const SECRETARY_ZUGANG_ARTEN = ['library'] as const
export type SecretaryZugangArt = (typeof SECRETARY_ZUGANG_ARTEN)[number]

/** Warum die Web-Instanz keinen Zugang mitgibt, obwohl das Recht reicht. */
export const OHNE_ZUGANG_GRUENDE = ['library-ohne-eigenen-zugang'] as const
export type OhneZugangGrund = (typeof OHNE_ZUGANG_GRUENDE)[number]

export interface SecretaryZugangDaten {
  adresse: string
  schluessel: string
  art: SecretaryZugangArt
}

export type SecretaryZugangAntwort =
  | { ok: true; zugang: SecretaryZugangDaten }
  | { ok: true; zugang: null; grund: OhneZugangGrund; meldung: string }

function istText(wert: unknown): wert is string {
  return typeof wert === 'string' && wert.trim() !== ''
}

/** Antwort auf `secretary.zugang`; wirft bei falscher Form (keine leere Antwort als „kein Zugang“). */
export function parseSecretaryZugang(roh: unknown): SecretaryZugangAntwort {
  const r = (roh ?? {}) as Record<string, unknown>
  if (r.ok !== true) throw new Error('Antwort der Web-Instanz auf „secretary.zugang“ hat eine unbekannte Form.')
  if (r.zugang === null) {
    if (!OHNE_ZUGANG_GRUENDE.includes(r.grund as OhneZugangGrund) || typeof r.meldung !== 'string') {
      throw new Error('Antwort der Web-Instanz auf „secretary.zugang“ nennt keinen bekannten Grund.')
    }
    return { ok: true, zugang: null, grund: r.grund as OhneZugangGrund, meldung: r.meldung }
  }
  const z = (r.zugang ?? {}) as Record<string, unknown>
  if (!istText(z.adresse) || !istText(z.schluessel) || !SECRETARY_ZUGANG_ARTEN.includes(z.art as SecretaryZugangArt)) {
    throw new Error('Antwort der Web-Instanz auf „secretary.zugang“ hat keinen vollständigen Zugang.')
  }
  return { ok: true, zugang: { adresse: z.adresse.trim(), schluessel: z.schluessel.trim(), art: z.art as SecretaryZugangArt } }
}
