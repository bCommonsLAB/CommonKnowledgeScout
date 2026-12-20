/**
 * @fileoverview Ein Original-Dokument ueber seine Adresse in den Arbeitsspeicher
 * laden — nichts wird abgelegt (Welle Q1).
 *
 * @description
 * Befund Q1 (20.12.2026): `POST /api/pdf/process-url` des Secretary nimmt einen
 * Callback, laesst als Extraktion aber nur `native`, `tesseract_ocr`, `both`,
 * `preview*` und `llm*` zu, kein Mistral OCR. Der heutige Weg ist Mistral OCR
 * (`/api/pdf/process-mistral-ocr`). Deshalb holt KnowledgeScout das Original
 * selbst, mit dem Adress-Schutz von `sichererAbruf`, haelt es nur im
 * Arbeitsspeicher, schickt es wie heute und verwirft es. Im Ordner und im
 * Web-Speicher landet nichts. Dieser Weg wird im Trace benannt (Aufrufer).
 *
 * Ein Fehlschlag wirft nicht, sondern kommt eingeordnet zurueck: Grund,
 * HTTP-Status, Meldung und ob ein neuer Versuch sinnvoll ist. Die Gruende
 * stammen aus der Abruf-Praxis vom 19.12. (HTML statt Datei, 403/404, 0 Bytes).
 *
 * @module volltext
 */

import { createHash } from 'node:crypto'
import { AdresseGesperrtError } from '@/lib/web-source/adress-schutz'
import { MAX_DATEI_BYTES, nameAusKopfzeile, pruefeDateiTyp, saubererName } from '@/lib/web-source/datei-holen'
import { PAGE_USER_AGENT } from '@/lib/web-source/seite-laden'
import {
  AbrufZeitgrenzeError,
  AbrufZuGrossError,
  sichererAbruf,
  type AbrufRiegel,
} from '@/lib/web-source/sicherer-abruf'
import { adressKennung } from './traeger-adressen'

export type AbrufGrund =
  | 'http_status'
  | 'html_statt_datei'
  | 'leer'
  | 'zu_gross'
  | 'zeitgrenze'
  | 'adresse_gesperrt'
  | 'typ_unpassend'
  | 'netz'

export interface OriginalGeladen {
  ok: true
  url: string
  buffer: Buffer
  mimeType: string
  /** Name aus Content-Disposition oder Adresse; nur zur Anzeige und fuer den Secretary. */
  dateiname: string
  bytes: number
  sha256: string
  endAdresse: string
  abgerufenAm: string
}

export interface OriginalGescheitert {
  ok: false
  url: string
  grund: AbrufGrund
  /** HTTP-Status, wenn der Server geantwortet hat. */
  status?: number
  meldung: string
  /** true bei voruebergehenden Gruenden (0 Bytes, 429, 5xx, Zeitgrenze, Netz). */
  wiederholbar: boolean
  abgerufenAm: string
}

export type OriginalAbruf = OriginalGeladen | OriginalGescheitert

export interface OriginalAbrufOptionen {
  timeoutMs?: number
  maxBytes?: number
  /** Nur fuer Tests (lokaler Server); im Betrieb gilt der Standard-Riegel. */
  riegel?: AbrufRiegel
}

const HTML = /^(text\/html|application\/xhtml\+xml)\b/i

function statusWiederholbar(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500
}

function nameAusAdresse(adresse: string): string {
  const letztes = new URL(adresse).pathname.split('/').filter(Boolean).pop() ?? ''
  try {
    return decodeURIComponent(letztes)
  } catch {
    // Kaputte Prozent-Kodierung: der rohe Pfadteil ist als Anzeigename gut genug.
    return letztes
  }
}

function gescheitert(url: string, abgerufenAm: string, grund: AbrufGrund, meldung: string, wiederholbar: boolean, status?: number): OriginalGescheitert {
  return { ok: false, url, grund, meldung, wiederholbar, abgerufenAm, ...(status !== undefined ? { status } : {}) }
}

/** Laedt ein Original in den Arbeitsspeicher. Wirft nicht; ein Fehlschlag kommt mit Grund zurueck. */
export async function ladeOriginal(url: string, optionen: OriginalAbrufOptionen = {}): Promise<OriginalAbruf> {
  const abgerufenAm = new Date().toISOString()
  let res: Awaited<ReturnType<typeof sichererAbruf>>
  try {
    res = await sichererAbruf(
      url,
      {
        headers: { 'User-Agent': PAGE_USER_AGENT, Accept: '*/*' },
        maxBytes: optionen.maxBytes ?? MAX_DATEI_BYTES,
        timeoutMs: optionen.timeoutMs ?? 120_000,
      },
      ...(optionen.riegel ? [optionen.riegel] : []),
    )
  } catch (fehler) {
    const meldung = fehler instanceof Error ? fehler.message : String(fehler)
    if (fehler instanceof AdresseGesperrtError) return gescheitert(url, abgerufenAm, 'adresse_gesperrt', meldung, false)
    if (fehler instanceof AbrufZuGrossError) return gescheitert(url, abgerufenAm, 'zu_gross', meldung, false)
    if (fehler instanceof AbrufZeitgrenzeError) return gescheitert(url, abgerufenAm, 'zeitgrenze', meldung, true)
    return gescheitert(url, abgerufenAm, 'netz', meldung, true)
  }

  if (res.status < 200 || res.status >= 300) {
    return gescheitert(url, abgerufenAm, 'http_status', `HTTP ${res.status}`, statusWiederholbar(res.status), res.status)
  }
  if (res.buffer.length === 0) {
    // EUR-Lex liefert bei groesseren Stapeln 0 Bytes mit HTTP 200 (Abruf-Praxis 19.12.).
    return gescheitert(url, abgerufenAm, 'leer', 'Adresse lieferte 0 Bytes', true, res.status)
  }
  const contentType = res.headers['content-type'] ?? ''
  if (HTML.test(contentType.trim())) {
    return gescheitert(url, abgerufenAm, 'html_statt_datei', 'Adresse liefert eine HTML-Seite statt einer Datei (oft eine Anmelde- oder Sperrseite)', false, res.status)
  }

  const dateiname = saubererName(nameAusKopfzeile(res.headers['content-disposition'] ?? '') || nameAusAdresse(res.endAdresse)) || `original-${adressKennung(url)}`
  let mimeType: string
  try {
    mimeType = pruefeDateiTyp({ buffer: res.buffer, contentType, dateiname })
  } catch (fehler) {
    const meldung = fehler instanceof Error ? fehler.message.replace(/ — nichts geschrieben$/, '') : String(fehler)
    return gescheitert(url, abgerufenAm, 'typ_unpassend', meldung, false, res.status)
  }
  return {
    ok: true,
    url,
    buffer: res.buffer,
    mimeType,
    dateiname,
    bytes: res.buffer.length,
    sha256: createHash('sha256').update(res.buffer).digest('hex'),
    endAdresse: res.endAdresse,
    abgerufenAm,
  }
}
