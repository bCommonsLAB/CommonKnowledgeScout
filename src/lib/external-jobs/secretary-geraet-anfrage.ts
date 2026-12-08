/**
 * @fileoverview Bausteine fuer den Secretary-Aufruf vom Geraet (Welle T2).
 *
 * - `formularKoerper`: multipart/form-data als EIN Byte-Block. So geht die
 *   Anfrage mit fester `Content-Length` hinaus; der Secretary lehnt bei Tickets
 *   Uebertragung in Stuecken (chunked) mit 411 ab und vergleicht die Laenge mit
 *   `max_bytes`.
 * - `secretaryAdresse`: Pfad an die Adresse haengen, ohne doppeltes `/api`
 *   (wie `resolveSecretaryUrl`, aber ohne Umgebung: das Geraet kennt nur die
 *   Adresse aus Ticket oder eigenem Eintrag).
 * - `SecretaryGeraetFehler`: Ablehnung des Secretary mit Status, Code und
 *   Klartext, was er bedeutet.
 */
import { randomBytes } from 'node:crypto'

/** Formularfelder, die ein Ticket verbietet (der Secretary antwortet 400). */
const VERBOTENE_FELDER = new Set(['callback_url', 'wait_ms'])

export interface GeraetDatei {
  name: string
  typ: string
  inhalt: Uint8Array
}

/** `"` und Zeilenumbrueche in Namen wie ein Browser maskieren. */
function maskiere(name: string): string {
  return name.replace(/\r/g, '%0D').replace(/\n/g, '%0A').replace(/"/g, '%22')
}

/** multipart/form-data als ein Block; Feld der Datei heisst `file` (wie alle Secretary-Routen). */
export function formularKoerper(felder: Record<string, string>, datei: GeraetDatei): { koerper: Uint8Array; inhaltsTyp: string } {
  const verboten = Object.keys(felder).filter((f) => VERBOTENE_FELDER.has(f))
  if (verboten.length > 0) {
    throw new Error(`Mit einem Ticket sind diese Felder nicht erlaubt: ${verboten.join(', ')}. Das Ergebnis holt das Gerät selbst ab.`)
  }
  const grenze = `----ks-${randomBytes(12).toString('hex')}`
  const kodierer = new TextEncoder()
  const teile: Uint8Array[] = []
  for (const [name, wert] of Object.entries(felder)) {
    teile.push(kodierer.encode(`--${grenze}\r\nContent-Disposition: form-data; name="${maskiere(name)}"\r\n\r\n${wert}\r\n`))
  }
  teile.push(kodierer.encode(
    `--${grenze}\r\nContent-Disposition: form-data; name="file"; filename="${maskiere(datei.name)}"\r\n` +
      `Content-Type: ${datei.typ || 'application/octet-stream'}\r\n\r\n`,
  ))
  teile.push(datei.inhalt)
  teile.push(kodierer.encode(`\r\n--${grenze}--\r\n`))
  const koerper = new Uint8Array(teile.reduce((n, t) => n + t.length, 0))
  let pos = 0
  for (const t of teile) {
    koerper.set(t, pos)
    pos += t.length
  }
  return { koerper, inhaltsTyp: `multipart/form-data; boundary=${grenze}` }
}

/** Pfad an die Adresse des Secretary haengen; endet die Adresse auf `/api`, ohne doppeltes `/api`. */
export function secretaryAdresse(basis: string, pfad: string): string {
  if (!pfad.startsWith('/') || pfad.includes('..') || /^\/\//.test(pfad)) {
    throw new Error(`Ungültiger Pfad beim Secretary: ${JSON.stringify(pfad)}`)
  }
  const b = basis.trim().replace(/\/+$/, '')
  return b.endsWith('/api') && pfad.startsWith('/api/') ? `${b}${pfad.substring(4)}` : `${b}${pfad}`
}

/** Was eine Ablehnung des Secretary bedeutet; die Person liest den Text. */
const BEDEUTUNG: Readonly<Record<number, string>> = {
  401: 'Der Secretary nimmt Ticket oder Abholschlüssel nicht an (abgelaufen, schon benutzt, falsche Unterschrift oder Auftrag gelöscht).',
  403: 'Der Secretary verweigert den Zugriff.',
  409: 'Der Auftrag läuft beim Secretary noch und lässt sich nicht löschen.',
  411: 'Der Secretary verlangt die Länge der Anfrage im Voraus.',
  413: 'Die Datei ist größer, als das Ticket erlaubt.',
}

/** Ablehnung oder Fehler des Secretary, laut weitergegeben. */
export class SecretaryGeraetFehler extends Error {
  constructor(readonly status: number, readonly code: string | null, meldung: string) {
    super(meldung)
    this.name = 'SecretaryGeraetFehler'
  }
}

/** Fehler aus einer Antwort ohne Erfolg; liest `{ error: { code, message } }`, wenn da. */
export async function secretaryFehlerAus(antwort: Response, was: string): Promise<SecretaryGeraetFehler> {
  const daten = (await antwort.json().catch(() => null)) as { error?: { code?: unknown; message?: unknown } | string } | null
  const fehler = daten?.error
  const code = typeof fehler === 'object' && typeof fehler?.code === 'string' ? fehler.code : null
  const nachricht = typeof fehler === 'object' && typeof fehler?.message === 'string' ? fehler.message : typeof fehler === 'string' ? fehler : null
  const bedeutung = BEDEUTUNG[antwort.status] ?? `Der Secretary antwortet mit Status ${antwort.status}.`
  const zusatz = [code, nachricht].filter((t): t is string => t !== null).join(': ')
  return new SecretaryGeraetFehler(antwort.status, code, `${was}: ${bedeutung}${zusatz ? ` (${zusatz})` : ''}`)
}
