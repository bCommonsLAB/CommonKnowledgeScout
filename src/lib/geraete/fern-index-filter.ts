/**
 * @fileoverview Filter-Beschreibung eines Geraets pruefen (Welle H3).
 *
 * Ueber die Leitung geht nie ein MongoDB-Filter, nur die eigene
 * Filter-Beschreibung aus P6 (`index-filter.ts`, Plan `library-lebenszyklus`
 * §11.3, Leitplanke 1 der Helfer-Pruefung). Diese Pruefung nimmt sie Stueck
 * fuer Stueck an: bekannte Art, genau die Schluessel dieser Art, Feldnamen
 * nach Muster, Werte nur Text, Zahl, Wahrheitswert oder `null`, Muster
 * begrenzt und gueltig. Alles andere — auch ein `$`-Operator an irgendeiner
 * Stelle — ist ein Fehler (400), kein Weglassen.
 *
 * Die Web-Instanz uebersetzt die gepruefte Beschreibung selbst in ihre
 * Abfrage (`index-filter-mongo.ts`); das Geraet bestimmt nie die Form der
 * Abfrage, nur Felder und Werte innerhalb dieser Beschreibung.
 */
import 'server-only'
import { istIndexWert, type IndexBedingung, type IndexFilter, type IndexWert } from '@/lib/repositories/index-filter'
import { FELD_MUSTER, FernArgumentFehler } from './fern-argumente'

const MAX_TIEFE = 8
const MAX_BEDINGUNGEN = 200
const MAX_WERTE = 1000
const MAX_MUSTER = 200

/** Je Art die Schluessel, die eine Bedingung genau haben muss. */
const SCHLUESSEL: Readonly<Record<IndexBedingung['art'], readonly string[]>> = {
  gleich: ['art', 'feld', 'wert'],
  ungleich: ['art', 'feld', 'wert'],
  einer: ['art', 'feld', 'werte'],
  keiner: ['art', 'feld', 'werte'],
  vorhanden: ['art', 'feld', 'ja'],
  groesser: ['art', 'feld', 'wert'],
  istListe: ['art', 'feld'],
  muster: ['art', 'feld', 'muster', 'ohneGross'],
  musterAlsText: ['art', 'feld', 'muster'],
  oder: ['art', 'zweige'],
  und: ['art', 'teile'],
}

function istArt(art: unknown): art is IndexBedingung['art'] {
  return typeof art === 'string' && Object.prototype.hasOwnProperty.call(SCHLUESSEL, art)
}

function feld(wert: unknown, wo: string): string {
  if (typeof wert !== 'string' || !FELD_MUSTER.test(wert)) throw new FernArgumentFehler(`Unzulässiger Feldname in ${wo}: ${JSON.stringify(wert)}`)
  return wert
}

function wert(roh: unknown, wo: string): IndexWert {
  if (!istIndexWert(roh)) throw new FernArgumentFehler(`Unzulässiger Wert in ${wo}: nur Text, Zahl, ja/nein oder null.`)
  return roh
}

function werte(roh: unknown, wo: string): IndexWert[] {
  if (!Array.isArray(roh) || roh.length > MAX_WERTE) throw new FernArgumentFehler(`${wo}: Liste von höchstens ${MAX_WERTE} Werten erwartet.`)
  return roh.map((w, i) => wert(w, `${wo}[${i}]`))
}

function muster(roh: unknown, wo: string): string {
  if (typeof roh !== 'string' || roh.length > MAX_MUSTER) throw new FernArgumentFehler(`${wo}: Muster fehlt oder ist länger als ${MAX_MUSTER} Zeichen.`)
  try {
    new RegExp(roh)
  } catch {
    throw new FernArgumentFehler(`${wo}: Muster ist kein gültiger Ausdruck.`)
  }
  return roh
}

function bedingung(roh: unknown, wo: string, tiefe: number): IndexBedingung {
  if (roh === null || typeof roh !== 'object' || Array.isArray(roh)) throw new FernArgumentFehler(`${wo}: Bedingung ist kein Objekt.`)
  const b = roh as Record<string, unknown>
  if (!istArt(b.art)) throw new FernArgumentFehler(`${wo}: Unbekannte Art einer Bedingung: ${JSON.stringify(b.art)}`)
  const erlaubt = SCHLUESSEL[b.art]
  const fremd = Object.keys(b).filter((k) => !erlaubt.includes(k))
  if (fremd.length > 0) throw new FernArgumentFehler(`${wo}: Unzulässige Schlüssel: ${fremd.join(', ')}`)
  switch (b.art) {
    case 'gleich':
    case 'ungleich':
      return { art: b.art, feld: feld(b.feld, wo), wert: wert(b.wert, wo) }
    case 'einer':
    case 'keiner':
      return { art: b.art, feld: feld(b.feld, wo), werte: werte(b.werte, wo) }
    case 'vorhanden':
      if (typeof b.ja !== 'boolean') throw new FernArgumentFehler(`${wo}: „ja“ muss ja/nein sein.`)
      return { art: 'vorhanden', feld: feld(b.feld, wo), ja: b.ja }
    case 'groesser':
      if (typeof b.wert !== 'string' && !(typeof b.wert === 'number' && Number.isFinite(b.wert))) {
        throw new FernArgumentFehler(`${wo}: „groesser“ braucht Text oder Zahl.`)
      }
      return { art: 'groesser', feld: feld(b.feld, wo), wert: b.wert }
    case 'istListe':
      return { art: 'istListe', feld: feld(b.feld, wo) }
    case 'muster':
      if (typeof b.ohneGross !== 'boolean') throw new FernArgumentFehler(`${wo}: „ohneGross“ muss ja/nein sein.`)
      return { art: 'muster', feld: feld(b.feld, wo), muster: muster(b.muster, wo), ohneGross: b.ohneGross }
    case 'musterAlsText':
      return { art: 'musterAlsText', feld: feld(b.feld, wo), muster: muster(b.muster, wo) }
    case 'oder':
      return { art: 'oder', zweige: teilfilter(b.zweige, `${wo}.zweige`, tiefe) }
    case 'und':
      return { art: 'und', teile: teilfilter(b.teile, `${wo}.teile`, tiefe) }
    default: {
      const unbekannt: never = b.art
      throw new FernArgumentFehler(`${wo}: Unbekannte Art ${String(unbekannt)}`)
    }
  }
}

function teilfilter(roh: unknown, wo: string, tiefe: number): IndexFilter[] {
  if (!Array.isArray(roh) || roh.length > MAX_BEDINGUNGEN) throw new FernArgumentFehler(`${wo}: Liste von Filtern erwartet.`)
  return roh.map((f, i) => filterAus(f, `${wo}[${i}]`, tiefe + 1))
}

function filterAus(roh: unknown, wo: string, tiefe: number): IndexFilter {
  if (tiefe > MAX_TIEFE) throw new FernArgumentFehler(`${wo}: Filter zu tief verschachtelt.`)
  if (!Array.isArray(roh) || roh.length > MAX_BEDINGUNGEN) {
    throw new FernArgumentFehler(`${wo}: Filter muss eine Liste von höchstens ${MAX_BEDINGUNGEN} Bedingungen sein.`)
  }
  return roh.map((b, i) => bedingung(b, `${wo}[${i}]`, tiefe))
}

/** Die Filter-Beschreibung aus den Argumenten, Stueck fuer Stueck geprueft. */
export function pruefeIndexFilter(argumente: Record<string, unknown>, name = 'filter'): IndexFilter {
  return filterAus(argumente[name], name, 0)
}
