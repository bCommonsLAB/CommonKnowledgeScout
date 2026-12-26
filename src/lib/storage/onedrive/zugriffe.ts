/**
 * @fileoverview Freigaben des Library-Ordners in OneDrive (nur Lesen).
 *
 * @description
 * Liest Laufwerk, Ordner und dessen Berechtigungen mit dem Recht, das die
 * Verbindung heute schon hat; ein neues Recht wird nicht verlangt. Geerbte
 * Berechtigungen nennt Graph am Ordner selbst. Der Ordner wird ueber den Pfad
 * gesucht und NIE angelegt: Fehlt er, ist das ein Fehler, kein leerer Ordner.
 *
 * @module storage/onedrive
 */

import { StorageError, type ZugriffeErgebnis, type ZugriffEintrag, type ZugriffLuecke } from '../types'
import { grundAusStatus, ZugriffeLesefehler, zusammengefasst } from '../zugriffe-fehler'
import { uebersetze, type GraphBerechtigung } from './berechtigungen'

const GRAPH = 'https://graph.microsoft.com/v1.0'
const MAX_SEITEN = 50

type Hole = (url: string) => Promise<Response>
interface Laufwerk { id?: string; owner?: { user?: { id?: string; displayName?: string } } }
interface Element { id?: string; name?: string; webUrl?: string; remoteItem?: { parentReference?: { driveId?: string } }; parentReference?: { driveId?: string } }

async function lies<T>(hole: Hole, url: string, was: string, fehlt404 = false): Promise<T> {
  let res: Response
  try {
    res = await hole(url)
  } catch (error) {
    const anmeldung = error instanceof StorageError && (error.code === 'AUTH_REQUIRED' || error.code === 'AUTH_ERROR')
    throw new ZugriffeLesefehler(anmeldung ? 'abgelehnt' : 'nicht_erreichbar', `${was}: keine Antwort (${error instanceof Error ? error.name : 'unbekannt'})`)
  }
  if (!res.ok) throw new ZugriffeLesefehler(grundAusStatus(res.status, fehlt404), `${was}: HTTP ${res.status}`)
  const json = (await res.json().catch(() => null)) as T | null
  if (json === null || typeof json !== 'object') throw new ZugriffeLesefehler('unerwartete_antwort', `${was}: Antwort nicht lesbar`)
  return json
}

async function berechtigungen(hole: Hole, id: string): Promise<GraphBerechtigung[]> {
  const alle: GraphBerechtigung[] = []
  let url: string | undefined = `${GRAPH}/me/drive/items/${encodeURIComponent(id)}/permissions`
  for (let seite = 0; url; seite++) {
    // Folgeseiten nur bei Graph selbst: Die Anfrage traegt den Zugang des Owners.
    if (seite >= MAX_SEITEN || !url.startsWith(`${GRAPH}/`)) throw new ZugriffeLesefehler('unerwartete_antwort', 'Berechtigungen: Folgeseite nicht verwendbar')
    const antwort: { value?: unknown; '@odata.nextLink'?: string } = await lies(hole, url, 'Berechtigungen')
    if (!Array.isArray(antwort.value)) throw new ZugriffeLesefehler('unerwartete_antwort', 'Berechtigungen: Antwort hat nicht die erwartete Form')
    alle.push(...(antwort.value as GraphBerechtigung[]))
    url = antwort['@odata.nextLink']
  }
  return alle
}

/** Das verbundene Konto selbst ist kein Fremder; weitere Besitzende eines Geschaeftskontos schon. */
function ohneKonto(besitzer: ZugriffEintrag[], kontoId: string | undefined): ZugriffEintrag[] {
  const einmal = zusammengefasst(besitzer)
  const andere = einmal.filter((b) => b.kennung !== `person:${kontoId}`)
  // Ohne vergleichbare Kennung kann die einzige besitzende Person nur das Konto selbst sein.
  return andere.length === einmal.length && einmal.length === 1 ? [] : andere
}

/** `basisPfad`: Library-Ordner im Laufwerk mit fuehrendem Schraegstrich; '' = ganzes Laufwerk. */
export async function liesOneDriveZugriffe(basisPfad: string, hole: Hole): Promise<ZugriffeErgebnis> {
  try {
    const laufwerk = await lies<Laufwerk>(hole, `${GRAPH}/me/drive`, 'Laufwerk')
    const pfad = basisPfad.split('/').filter(Boolean)
    const ordner = await lies<Element>(hole, `${GRAPH}/me/drive/root${pfad.length ? `:/${pfad.map(encodeURIComponent).join('/')}` : ''}`, 'Ordner', true)
    if (!ordner.id) throw new ZugriffeLesefehler('unerwartete_antwort', 'Ordner: Antwort ohne Kennung')
    const name = pfad.length ? pfad[pfad.length - 1] : null
    const adresse = ordner.webUrl?.startsWith('https://') ? { url: ordner.webUrl, nurOwner: true } : null
    const fremd = ordner.remoteItem !== undefined
      || (!!laufwerk.id && !!ordner.parentReference?.driveId && ordner.parentReference.driveId.toLowerCase() !== laufwerk.id.toLowerCase())
    if (fremd) {
      // Ein Ordner aus einem anderen Laufwerk: Freigaben sieht nur, wem er gehoert.
      const fremdesLaufwerk = ordner.remoteItem ? ordner.remoteItem.parentReference?.driveId : ordner.parentReference?.driveId
      return { art: 'teilweise', speicher: 'onedrive', eintraege: [], luecken: [], ordner: { name, besitz: 'andere', besitzerName: null, besitzerKennung: fremdesLaufwerk ? `laufwerk:${fremdesLaufwerk.toLowerCase()}` : null, verbindungDarf: null }, kontoName: null, adresse }
    }

    const eintraege: ZugriffEintrag[] = []
    const besitzer: ZugriffEintrag[] = []
    const luecken = new Set<ZugriffLuecke>()
    for (const b of await berechtigungen(hole, ordner.id)) {
      const teil = uebersetze(b)
      eintraege.push(...teil.eintraege)
      besitzer.push(...teil.besitzer)
      if (teil.luecke) luecken.add('unbekannte_art')
    }
    const konto = laufwerk.owner?.user
    return {
      art: 'teilweise', speicher: 'onedrive', luecken: [...luecken],
      eintraege: zusammengefasst([...eintraege.filter((e) => !konto?.id || e.kennung !== `person:${konto.id}`), ...ohneKonto(besitzer, konto?.id)]),
      ordner: { name, besitz: 'verbindung', besitzerName: null, besitzerKennung: null, verbindungDarf: 'aendern' },
      kontoName: konto?.displayName ?? null, adresse,
    }
  } catch (error) {
    if (!(error instanceof ZugriffeLesefehler)) throw error
    console.warn('[OneDriveProvider] Freigaben nicht lesbar:', error.grund, error.message)
    return { art: 'fehler', speicher: 'onedrive', grund: error.grund }
  }
}
