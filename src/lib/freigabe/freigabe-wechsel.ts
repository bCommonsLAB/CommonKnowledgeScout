/**
 * Wechsel der Freigabe einer Datei (E16, Welle F4): reine Regeln.
 *
 * Die Freigabe wird mit dem ersten Twin gespeichert (F1). F4 erlaubt den
 * Wechsel ueber einen eigenen Weg (Dialog, Server-Route, Bruecke), nie still
 * ueber einen neuen Auftrag:
 *
 * - öffentlich → intern: loescht in der Medienablage alles, was zur Datei
 *   gehoert (Bilder, Cover, Original, Anhaenge), ausser einzeln freigegebenen
 *   Bildern. Erst nach einer Rueckfrage (`RUECKFRAGE_ZU_INTERN`): Oeffentliche
 *   Adressen koennen schon kopiert sein.
 * - intern → öffentlich: nur, wenn die Mindest-Freigabe der Library es
 *   erlaubt; der Ingest laedt die Medien laut nach.
 * - intern → intern: Aufraeumen wiederholen (nach einem Teilfehler), wieder
 *   nur nach Rueckfrage.
 * - öffentlich → öffentlich: nichts zu tun, ein Fehler mit Klartext.
 *
 * Ohne Twin gibt es nichts zu wechseln: Die Freigabe waehlt man dann beim
 * ersten Verarbeiten (F1). Rein und ohne Server-Abhaengigkeit.
 */

import {
  FREIGABE_LABEL,
  FreigabeFehler,
  INTERN_NOCH_NICHT_GEBAUT_TEXT,
  haeltMindestEin,
  istWaehlbar,
  leseFreigabe,
  type Freigabe,
  type FreigabeDerDatei,
} from '@/lib/freigabe/freigabe'

/** Art des Wechsels (Const-Map statt Enum). */
export const WECHSEL_ARTEN = ['zu-intern', 'zu-oeffentlich', 'intern-aufraeumen'] as const
export type WechselArt = (typeof WECHSEL_ARTEN)[number]

/** Text der Rueckfrage vor dem Loeschen in der Medienablage (Oberflaeche und Bruecke). */
export const RUECKFRAGE_ZU_INTERN =
  'Auf „Intern“ stellen löscht in der öffentlichen Medienablage alles, was zu dieser Datei gehört: ' +
  'Bilder, Cover, Original und Anhänge — außer einzeln freigegebenen Bildern. ' +
  'Öffentliche Adressen können schon kopiert, geteilt oder zwischengespeichert sein; ' +
  'das Löschen holt sie nicht zurück. Fortfahren?'

/** Ergebnis der Pruefung: ein erlaubter Wechsel oder die Rueckfrage, die noch fehlt. */
export type WechselEntscheid =
  | { ergebnis: 'erlaubt'; art: WechselArt; alt: Freigabe; neu: Freigabe }
  | { ergebnis: 'rueckfrage'; art: WechselArt; alt: Freigabe; neu: Freigabe; text: string }

/**
 * Prueft einen gewuenschten Wechsel. Wirft `FreigabeFehler`, wenn er nicht
 * geht (kein Twin, unbekannter Wert, lockerer als die Mindest-Freigabe,
 * nichts zu tun). Fuer Wechsel, die loeschen, braucht es `bestaetigt: true`;
 * sonst kommt die Rueckfrage zurueck und nichts wird geaendert.
 */
export function pruefeWechsel(args: {
  bestehend: FreigabeDerDatei | null
  angefragt: unknown
  mindest: Freigabe
  bestaetigt: boolean
}): WechselEntscheid {
  if (!args.bestehend) {
    throw new FreigabeFehler(
      'Die Datei hat noch keinen Twin. Die Freigabe wählt man beim ersten Verarbeiten; zu wechseln gibt es noch nichts.',
    )
  }
  const alt = args.bestehend.freigabe
  const neu = leseFreigabe(args.angefragt, 'Wechsel (freigabe)')
  if (!istWaehlbar(neu)) throw new FreigabeFehler(INTERN_NOCH_NICHT_GEBAUT_TEXT)
  if (!haeltMindestEin(neu, args.mindest)) {
    throw new FreigabeFehler(
      `„${FREIGABE_LABEL[neu]}“ ist lockerer als die Mindest-Freigabe der Library („${FREIGABE_LABEL[args.mindest]}“); je Datei geht es nur strenger.`,
    )
  }
  const art = artDesWechsels(alt, neu)
  if (art === 'zu-intern' || art === 'intern-aufraeumen') {
    if (!args.bestaetigt) return { ergebnis: 'rueckfrage', art, alt, neu, text: RUECKFRAGE_ZU_INTERN }
  }
  return { ergebnis: 'erlaubt', art, alt, neu }
}

function artDesWechsels(alt: Freigabe, neu: Freigabe): WechselArt {
  switch (neu) {
    case 'intern':
      return alt === 'intern' ? 'intern-aufraeumen' : 'zu-intern'
    case 'oeffentlich':
      if (alt === 'oeffentlich') {
        throw new FreigabeFehler('Die Datei ist schon „Öffentlich“; es gibt nichts zu wechseln.')
      }
      return 'zu-oeffentlich'
    default: {
      const unbekannt: never = neu
      throw new FreigabeFehler(`Unbekannte Freigabe ${String(unbekannt)}`)
    }
  }
}

/** Ist ein Wert eine Adresse, die geloescht wird? */
function istTot(wert: unknown, tote: ReadonlySet<string>): boolean {
  return typeof wert === 'string' && tote.has(wert.trim())
}

/**
 * Felder eines Frontmatters, die auf geloeschte Adressen zeigen, als Patch:
 * `null` entfernt ein Feld (Skalar), Listen (auch als JSON-Text) verlieren
 * nur die toten Eintraege. Andere Felder bleiben unberuehrt.
 */
export function patchOhneToteAdressen(
  frontmatter: Record<string, unknown>,
  tote: ReadonlySet<string>,
): Record<string, unknown> {
  const patch: Record<string, unknown> = {}
  if (tote.size === 0) return patch
  for (const [feld, wert] of Object.entries(frontmatter)) {
    if (istTot(wert, tote)) {
      patch[feld] = null
      continue
    }
    if (Array.isArray(wert)) {
      const rest = wert.filter((e) => !istTot(e, tote))
      if (rest.length !== wert.length) patch[feld] = rest
      continue
    }
    const liste = jsonListe(wert)
    if (liste) {
      const rest = liste.filter((e) => !istTot(e, tote))
      if (rest.length !== liste.length) patch[feld] = JSON.stringify(rest)
    }
  }
  return patch
}

/** JSON-Text einer Liste (wie die Listenfelder im flachen Frontmatter), sonst `null`. */
function jsonListe(wert: unknown): unknown[] | null {
  if (typeof wert !== 'string' || !wert.trim().startsWith('[')) return null
  try {
    const liste: unknown = JSON.parse(wert)
    return Array.isArray(liste) ? liste : null
  } catch (err) {
    // Kein JSON: dann ist es kein Listenfeld, sondern ein Text, der mit „[“ beginnt.
    void err
    return null
  }
}

/** Ein Fragment, wie es am Twin steht (nur die Felder, die der Wechsel liest). */
export interface FragmentMitAdresse {
  name: string
  url?: string
  [feld: string]: unknown
}

/**
 * Fragmente, deren Adresse geloescht wird: dieselben Fragmente ohne `url`.
 * Die Datei-Kennung (`fileId`) bleibt; die Anzeige liest dann aus dem
 * Twin-Ordner wie bei internen Dateien (F2).
 */
export function fragmenteOhneToteAdressen<T extends FragmentMitAdresse>(fragmente: readonly T[], tote: ReadonlySet<string>): T[] {
  const geaendert: T[] = []
  for (const fragment of fragmente) {
    if (!istTot(fragment.url, tote)) continue
    const { url: _weg, ...rest } = fragment
    void _weg
    geaendert.push(rest as T)
  }
  return geaendert
}
