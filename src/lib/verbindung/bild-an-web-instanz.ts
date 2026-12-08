/**
 * @fileoverview Bild einer oeffentlichen Datei vom Geraet in die Medienablage der Web-Instanz (Welle H4b-2).
 *
 * Gerufen von der Weiche `bildInMedienablage` (`media/bild-ablage-der-library.ts`)
 * fuer eine verbundene Library. Das Geraet prueft Typ und Groesse schon vor
 * dem Senden mit denselben Grenzen wie die Web-Instanz (`medien-bild-format.ts`),
 * damit ein zu grosses oder unpassendes Bild mit Klartext scheitert, bevor
 * es ueber die Leitung geht. Lehnt die Web-Instanz ab (kein Mitgestalten 403,
 * falsche Angaben 400), kommt ihr Klartext als `WebInstanzFehler`.
 */
import 'server-only'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { BILD_INHALTSTYPEN, BILD_MAX_BYTES, BILD_QUELLE_MUSTER, istBildInhaltstyp, parseBildAntwort, type BildAntwort, type BildBereich } from '@/lib/geraete/medien-bild-format'
import { fernSchreiben, WebInstanzFehler } from './fern-lesen'

export interface BildFuerWebInstanz {
  /** Datei-Id der Quelle (Besitzer des Bildes in der Ablage). */
  quelle: string
  bereich: BildBereich
  inhaltsTyp: string
  inhalt: Buffer
  /** Nur fuer Meldungen. */
  name: string
}

export async function bildAnWebInstanz(ort: WebInstanzOrt, bild: BildFuerWebInstanz): Promise<BildAntwort> {
  const vorne = `„${bild.name}“ in die Medienablage der Web-Instanz ${ort.adresse}`
  if (!istBildInhaltstyp(bild.inhaltsTyp)) {
    throw new Error(`${vorne}: Inhaltstyp ${bild.inhaltsTyp} nimmt sie nicht an (erlaubt: ${Object.keys(BILD_INHALTSTYPEN).join(', ')}).`)
  }
  if (bild.inhalt.length === 0 || bild.inhalt.length > BILD_MAX_BYTES) {
    throw new Error(`${vorne}: Das Bild hat ${bild.inhalt.length} Bytes; erlaubt sind 1 bis ${BILD_MAX_BYTES}.`)
  }
  if (!BILD_QUELLE_MUSTER.test(bild.quelle)) throw new Error(`${vorne}: Die Kennung der Quelle hat keine gültige Form.`)
  const roh = await fernSchreiben(ort, 'medien.bildHochladen', {
    quelle: bild.quelle,
    bereich: bild.bereich,
    inhaltsTyp: bild.inhaltsTyp,
    daten: bild.inhalt.toString('base64'),
  })
  try {
    return parseBildAntwort(roh)
  } catch (error) {
    throw new WebInstanzFehler('fehler', error instanceof Error ? error.message : String(error))
  }
}
