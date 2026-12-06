/**
 * @fileoverview Weg B: einen Sitzungsbeleg als Datei annehmen (Formular lesen, Pruefsumme kontrollieren).
 *
 * @description
 * Cloud-Sitzungen konnten ihren Beleg nur als `belegText` uebergeben — das
 * Modell musste den Verlauf abschreiben, ueber 100 kB gar nicht (E8). Hier
 * schickt die Sitzung die DATEI (multipart/form-data, `curl -F`) samt
 * SHA-256 ihrer Bytes; der Server prueft die Summe und macht daraus die
 * gewohnte Eingabe von `sitzung_abschliessen` (Text-Weg mit eigener
 * Grenze {@link BELEG_UPLOAD_MAX_BYTES}). Reine Funktion, ohne Speicher.
 *
 * Felder: `datei` (Datei), `sha256`, `libraryId`, `sitzungId`, `quelle`,
 * `belegName` (eigenes Feld: Umlaute im Dateinamen der Datei sind je nach
 * curl unzuverlaessig), genau einer von `vorhabenPfad` | `vorhabenFolderId`
 * | `ohneVorhaben=true`; optional `nrAlt`, `nebenvorhaben` (mehrfach),
 * `zugbereich` (`von-bis`), `erzwingen` (`true`|`false`).
 *
 * @module mcp
 */

import { createHash } from 'crypto'
import type { AbschlussRoh } from '@/lib/agent-view/sitzungen-register/abschluss/eingabe-lesen'
import { BELEG_UPLOAD_MAX_BYTES, SitzungsAbschlussError } from '@/lib/agent-view/sitzungen-register/abschluss/abschluss-typen'
import { SITZUNGS_QUELLEN, type SitzungsQuelle } from '@/lib/agent-view/sitzungen-register/types'

export interface BelegUpload {
  roh: AbschlussRoh
  bytes: number
  sha256: string
}

function fehler(message: string): SitzungsAbschlussError {
  return new SitzungsAbschlussError('eingabe_ungueltig', message)
}

/** Ein Textfeld; leer oder fehlend = undefined, Datei statt Text = Fehler. */
function feld(form: FormData, name: string): string | undefined {
  const wert = form.get(name)
  if (wert === null) return undefined
  if (typeof wert !== 'string') throw fehler(`Feld ${name} muss Text sein, keine Datei`)
  const getrimmt = wert.trim()
  return getrimmt === '' ? undefined : getrimmt
}

function pflicht(form: FormData, name: string): string {
  const wert = feld(form, name)
  if (wert === undefined) throw fehler(`Feld ${name} fehlt`)
  return wert
}

function wahrheitswert(form: FormData, name: string): boolean | undefined {
  const wert = feld(form, name)
  if (wert === undefined) return undefined
  if (wert === 'true') return true
  if (wert === 'false') return false
  throw fehler(`Feld ${name} ist „${wert}" — erlaubt: true | false`)
}

function quelleLesen(form: FormData): SitzungsQuelle {
  const wert = pflicht(form, 'quelle')
  const treffer = SITZUNGS_QUELLEN.find((q) => q === wert)
  if (treffer === undefined) throw fehler(`quelle „${wert}" unbekannt — erlaubt: ${SITZUNGS_QUELLEN.join(' | ')}`)
  return treffer
}

function zugbereichLesen(form: FormData): AbschlussRoh['zugbereich'] {
  const wert = feld(form, 'zugbereich')
  if (wert === undefined) return undefined
  const m = /^(\d+)-(\d+)$/.exec(wert)
  if (m === null) throw fehler(`zugbereich „${wert}" — erwartet von-bis, z. B. 1-40`)
  return { von: Number(m[1]), bis: Number(m[2]) }
}

function nebenvorhabenLesen(form: FormData): string[] | undefined {
  const werte = form.getAll('nebenvorhaben').map((w) => {
    if (typeof w !== 'string') throw fehler('Feld nebenvorhaben muss Text sein, keine Datei')
    return w.trim()
  }).filter((w) => w !== '')
  if (werte.length > 10) throw fehler(`Hoechstens 10 nebenvorhaben (angegeben: ${werte.length})`)
  return werte.length === 0 ? undefined : werte
}

/** Liest das Formular, prueft Groesse, Pruefsumme und UTF-8. Wirft benannte Fehler. */
export async function leseBelegUpload(form: FormData): Promise<BelegUpload> {
  const datei = form.get('datei')
  if (datei === null || typeof datei === 'string') throw fehler('Feld datei fehlt (die Beleg-Datei, z. B. curl -F "datei=@beleg.md")')
  if (datei.size > BELEG_UPLOAD_MAX_BYTES) {
    throw new SitzungsAbschlussError('beleg_zu_gross', `Beleg hat ${datei.size} Bytes (Grenze ${BELEG_UPLOAD_MAX_BYTES})`)
  }
  const erwartet = pflicht(form, 'sha256').toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(erwartet)) throw fehler('sha256 ist keine SHA-256-Summe (64 Hex-Zeichen, z. B. aus sha256sum)')

  const roheBytes = new Uint8Array(await datei.arrayBuffer())
  const sha256 = createHash('sha256').update(roheBytes).digest('hex')
  if (sha256 !== erwartet) {
    throw new SitzungsAbschlussError('pruefsumme_abweichend', `Angekommen sind ${roheBytes.byteLength} Bytes mit SHA-256 ${sha256}, erwartet ${erwartet} — Datei unterwegs veraendert oder falsche Summe; nichts geschrieben`)
  }
  let text: string
  try {
    // ignoreBOM: ein BOM bleibt Teil des Texts — sonst stimmte die Summe des Abgelegten nicht mehr.
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(roheBytes)
  } catch {
    throw fehler('Beleg ist kein gueltiges UTF-8 — als UTF-8 speichern und erneut senden')
  }

  const ohneVorhaben = wahrheitswert(form, 'ohneVorhaben')
  const roh: AbschlussRoh = {
    libraryId: pflicht(form, 'libraryId'),
    sitzungId: pflicht(form, 'sitzungId'),
    quelle: quelleLesen(form),
    vorhabenPfad: feld(form, 'vorhabenPfad'),
    vorhabenFolderId: feld(form, 'vorhabenFolderId'),
    ohneVorhaben: ohneVorhaben === true ? true : undefined,
    belegText: text,
    belegName: pflicht(form, 'belegName'),
    nrAlt: feld(form, 'nrAlt'),
    nebenvorhaben: nebenvorhabenLesen(form),
    zugbereich: zugbereichLesen(form),
    erzwingen: wahrheitswert(form, 'erzwingen'),
  }
  return { roh, bytes: roheBytes.byteLength, sha256 }
}
