/**
 * @fileoverview Welches Geraet fuehrt einen Aufruf fuer eine Buero-Library aus? (Welle H6, B3)
 *
 * Nur Geraete der Person des MCP-Kontoschluessels (E22). Ein Geraet bedient
 * eine Library, wenn es beim letzten Abholen einen gepruefen Ordner fuer sie
 * gemeldet hat, und es ist online, wenn dieses Abholen frisch ist.
 *
 * Kein Raten, kein Ausweichen auf die Web-Instanz:
 * - genau ein passendes Geraet online → dieses,
 * - keins → Fehler mit dem letzten Kontakt,
 * - mehrere → Fehler mit Liste; der Aufrufer gibt `geraet` mit,
 * - `geraet` passt zu keinem, ist nicht online oder bedient die Library
 *   nicht → Fehler mit Klartext.
 */
import 'server-only'
import { istOnline } from '@/lib/geraete/bruecke-auftrag'
import { geraeteListen } from '@/lib/geraete/geraete-schluessel-service'
import { brueckenAuftraege } from '@/lib/repositories/bruecken-auftraege-repo'

export interface GeraetDerPerson {
  kennung: string
  geraetName: string
  /** Letztes Abholen; `null` = hat nie abgeholt (App ohne H6 oder nie gestartet). */
  letzterKontakt: Date | null
  online: boolean
  /** Buero-Libraries mit gepruefem Ordner, wie beim letzten Abholen gemeldet. */
  libraries: string[]
}

/** Die Wahl scheitert; die Weiche gibt den Klartext an den Aufrufer. */
export class GeraeteWahlFehler extends Error {
  constructor(meldung: string) {
    super(meldung)
    this.name = 'GeraeteWahlFehler'
  }
}

/** Verbundene (nicht widerrufene) Geraete der Person mit ihrem Herzschlag. */
export async function geraeteDerPerson(userEmail: string, jetzt = new Date()): Promise<GeraetDerPerson[]> {
  const geraete = await geraeteListen(userEmail)
  const schlaege = new Map((await (await brueckenAuftraege()).herzschlaege(userEmail)).map((h) => [h.geraetKennung, h]))
  return geraete.map((g) => {
    const h = schlaege.get(g.kennung)
    return {
      kennung: g.kennung, geraetName: g.geraetName,
      letzterKontakt: h?.letzterKontakt ?? null,
      online: h ? istOnline(h.letzterKontakt, jetzt) : false,
      libraries: h?.libraries ?? [],
    }
  })
}

function kontakt(g: GeraetDerPerson): string {
  return g.letzterKontakt ? `letzter Kontakt ${g.letzterKontakt.toISOString()}` : 'noch nie abgeholt'
}

function zeile(g: GeraetDerPerson): string {
  return `„${g.geraetName}“ (geraet: ${g.kennung}, ${g.online ? 'online' : 'nicht online'}, ${kontakt(g)})`
}

function gewuenschtesGeraet(geraete: GeraetDerPerson[], libraryId: string, gewuenscht: string): GeraetDerPerson {
  const wert = gewuenscht.trim().toLowerCase()
  const treffer = geraete.filter((g) => g.kennung === wert || g.geraetName.trim().toLowerCase() === wert)
  if (treffer.length === 0) {
    const liste = geraete.length > 0 ? geraete.map(zeile).join('; ') : 'keine'
    throw new GeraeteWahlFehler(`Kein verbundenes Gerät „${gewuenscht}“. Deine Geräte: ${liste}.`)
  }
  if (treffer.length > 1) {
    throw new GeraeteWahlFehler(`Mehrere Geräte heißen „${gewuenscht}“; bitte die Kennung angeben: ${treffer.map(zeile).join('; ')}.`)
  }
  const g = treffer[0]
  if (!g.online) throw new GeraeteWahlFehler(`Das Gerät „${g.geraetName}“ ist nicht online (${kontakt(g)}).`)
  if (!g.libraries.includes(libraryId)) {
    throw new GeraeteWahlFehler(
      `Das Gerät „${g.geraetName}“ hat für die Library ${libraryId} keinen geprüften Ordner ` +
        '(in der Desktop-App: Library öffnen, Ordner wählen).',
    )
  }
  return g
}

/** Waehlt das Geraet nach den Regeln oben; wirft `GeraeteWahlFehler`. */
export function waehleGeraet(geraete: GeraetDerPerson[], libraryId: string, gewuenscht?: string): GeraetDerPerson {
  if (gewuenscht !== undefined) return gewuenschtesGeraet(geraete, libraryId, gewuenscht)
  const bedienen = geraete.filter((g) => g.libraries.includes(libraryId))
  const bereit = bedienen.filter((g) => g.online)
  if (bereit.length === 1) return bereit[0]
  if (bereit.length > 1) {
    throw new GeraeteWahlFehler(
      `Mehrere Geräte sind für die Library ${libraryId} online: ${bereit.map(zeile).join('; ')}. ` +
        'Bitte mit dem Parameter geraet (Kennung oder Name) eines wählen.',
    )
  }
  const bisher = bedienen.length > 0
    ? `Zuletzt bedient von: ${bedienen.map(zeile).join('; ')}.`
    : geraete.length > 0
      ? `Keines deiner Geräte hat für sie einen geprüften Ordner gemeldet. Deine Geräte: ${geraete.map(zeile).join('; ')}.`
      : 'Du hast kein Gerät mit dieser Web-Instanz verbunden.'
  throw new GeraeteWahlFehler(
    `Kein Gerät für die Library ${libraryId} online. Ihre Dateien liegen bei den Helfern; ` +
      `die Web-Instanz liest sie nicht selbst. ${bisher}`,
  )
}
