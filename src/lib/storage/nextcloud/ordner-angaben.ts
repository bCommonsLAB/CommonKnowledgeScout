/** Wem gehoert der Library-Ordner in der Nextcloud? Eine Abfrage zum Ordner selbst, ohne Inhalt. */

import 'server-only'
import { parseXML } from 'webdav'
import type { ZugriffOrdner, ZugriffRecht } from '../types'
import { grundAusStatus, ZugriffeLesefehler } from '../zugriffe-fehler'

export interface NextcloudOrdner {
  besitz: ZugriffOrdner['besitz']
  besitzerName: string | null
  besitzerKonto: string | null
  darf: ZugriffRecht | null
  dateiId: string | null
}

const ABFRAGE = `<?xml version="1.0"?>
<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns" xmlns:nc="http://nextcloud.org/ns"><d:prop>
<oc:fileid/><oc:permissions/><oc:owner-id/><oc:owner-display-name/><nc:mount-type/>
</d:prop></d:propfind>`

/** Werte unveraendert als Text: Kontonamen wie „0815“ sollen nicht zu Zahlen werden. */
const ALS_TEXT = { attributeNamePrefix: '@', attributeParsers: [], tagParsers: [() => undefined] }

export async function liesOrdner(frage: (init: RequestInit) => Promise<Response>, konto: string | null, anmeldename: string): Promise<NextcloudOrdner> {
  const res = await frage({ method: 'PROPFIND', headers: { Depth: '0', 'Content-Type': 'application/xml', Accept: 'application/xml' }, body: ABFRAGE })
  if (!res.ok) throw new ZugriffeLesefehler(grundAusStatus(res.status, true), `Ordner-Abfrage: HTTP ${res.status}`)
  const prop = await eigenschaften(await res.text())
  const wert = (name: string): string | null => {
    const v = prop[name]
    return (typeof v === 'string' || typeof v === 'number') && String(v).trim() ? String(v).trim() : null
  }
  const id = wert('fileid')
  return {
    besitz: besitz(wert('owner-id'), wert('mount-type'), konto, anmeldename),
    besitzerName: wert('owner-display-name'),
    besitzerKonto: wert('owner-id'),
    darf: darf(wert('permissions')),
    dateiId: id && /^\d+$/.test(id) ? id : null,
  }
}

async function eigenschaften(xml: string): Promise<Record<string, unknown>> {
  try {
    const antwort = (await parseXML(xml, ALS_TEXT)).multistatus.response[0]
    const teile = [antwort && 'propstat' in antwort ? antwort.propstat : null].flat()
    const prop = teile[0]?.prop
    if (prop && typeof prop === 'object') return prop as unknown as Record<string, unknown>
  } catch (error) {
    throw new ZugriffeLesefehler('unerwartete_antwort', `Ordner-Abfrage nicht lesbar (${error instanceof Error ? error.name : 'unbekannt'})`)
  }
  throw new ZugriffeLesefehler('unerwartete_antwort', 'Ordner-Abfrage ohne Angaben')
}

function besitz(besitzer: string | null, einbindung: string | null, konto: string | null, anmeldename: string): ZugriffOrdner['besitz'] {
  // Teamordner und eingebundene Speicher gehoeren keiner einzelnen Person.
  if (!besitzer || (einbindung !== null && !einbindung.startsWith('shared'))) return 'unbekannt'
  const gleich = (a: string | null) => a !== null && a.toLowerCase() === besitzer.toLowerCase()
  if (gleich(konto) || gleich(anmeldename)) return 'verbindung'
  // Nennt die URL das Konto nicht, kann der Anmeldename eine E-Mail sein: dann wissen wir es nicht.
  return konto === null ? 'unbekannt' : 'andere'
}

/** W = schreiben, C/K = anlegen, D = loeschen. */
const darf = (rechte: string | null): ZugriffRecht | null => (rechte === null ? null : /[WCKD]/.test(rechte) ? 'aendern' : 'lesen')
