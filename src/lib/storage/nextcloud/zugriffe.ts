/**
 * @fileoverview Freigaben des Library-Ordners in der Nextcloud (nur Lesen).
 *
 * @description
 * Fragt mit der Verbindung des Owners: eine WebDAV-Abfrage zum Ordner selbst
 * (wem er gehoert) und je eine Freigaben-Abfrage fuer den Ordner und seine
 * Elternordner, weil eine Freigabe weiter oben auch hier gilt. Von den
 * Elternordnern werden nur Freigaben gelesen, nie Inhalte oder Namen; die Grenze
 * des Library-Ordners fuer Dateien (`storage-contracts.md` §11) bleibt.
 *
 * @module storage/nextcloud
 */

import 'server-only'
import type { ZugriffeErgebnis, ZugriffEintrag, ZugriffLuecke } from '../types'
import { grundAusStatus, ZugriffeLesefehler, zusammengefasst } from '../zugriffe-fehler'
import { alsEintrag } from './freigaben'
import { liesOrdner, type NextcloudOrdner } from './ordner-angaben'

const ZEITLIMIT_MS = 10_000

export interface NextcloudZugang {
  /** Normalisierte WebDAV-URL ohne Schraegstrich am Ende. */
  webdavUrl: string
  username: string
  password: string
  /** Library-Ordner unter der WebDAV-URL, mit fuehrendem Schraegstrich; '' = keiner. */
  basePath: string
}

export interface NextcloudOrt {
  /** Adresse der Nextcloud, z. B. https://cloud.example.com oder …/nextcloud */
  server: string
  /** Pfad des Library-Ordners im Konto, dekodiert, ohne Schraegstriche aussen. */
  pfad: string
  /** Konto aus der URL; `null`, wenn die URL es nicht nennt. */
  konto: string | null
}

/** `null`, wenn die Adresse keine Nextcloud-WebDAV-Adresse ist. */
export function nextcloudOrt(webdavUrl: string, basePath: string): NextcloudOrt | null {
  const treffer = /^(https?:\/\/.+?)\/remote\.php\/(?:dav\/files\/([^/]+)|webdav)(\/.*)?$/.exec(webdavUrl)
  if (!treffer) return null
  const [, server, konto, rest = ''] = treffer
  const pfad = `${decodeURIComponent(rest)}${basePath}`.split('/').filter(Boolean).join('/')
  return { server, pfad, konto: konto ? decodeURIComponent(konto) : null }
}

/** Der Ordner selbst und alle Elternordner, von innen nach aussen; ohne die Wurzel des Kontos. */
export function ordnerkette(pfad: string): string[] {
  const teile = pfad.split('/').filter(Boolean)
  return teile.map((_, i) => `/${teile.slice(0, teile.length - i).join('/')}`)
}

/** Netzfehler und Zeitueberschreitung werden zu „nicht erreichbar“. */
async function frage(url: string, zugang: NextcloudZugang, init: RequestInit): Promise<Response> {
  const anmeldung = Buffer.from(`${zugang.username}:${zugang.password}`, 'utf-8').toString('base64')
  try {
    return await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(ZEITLIMIT_MS), headers: { ...init.headers, Authorization: `Basic ${anmeldung}` } })
  } catch (error) {
    throw new ZugriffeLesefehler('nicht_erreichbar', `Nextcloud antwortet nicht (${error instanceof Error ? error.name : 'unbekannt'})`)
  }
}

async function freigaben(ort: NextcloudOrt, pfad: string, zugang: NextcloudZugang): Promise<unknown[]> {
  const suche = new URLSearchParams({ path: pfad, reshares: 'true', format: 'json' })
  const res = await frage(`${ort.server}/ocs/v2.php/apps/files_sharing/api/v1/shares?${suche}`, zugang, {
    headers: { 'OCS-APIRequest': 'true', Accept: 'application/json' },
  })
  // Den Ordner selbst gibt es (WebDAV hat ihn eben gezeigt): 404 heisst hier, dass die Auskunft fehlt.
  if (!res.ok) throw new ZugriffeLesefehler(grundAusStatus(res.status, false), `Freigaben-Abfrage: HTTP ${res.status}`)
  const json = (await res.json().catch(() => null)) as { ocs?: { meta?: { statuscode?: unknown }; data?: unknown } } | null
  const code = Number(json?.ocs?.meta?.statuscode)
  if (!Array.isArray(json?.ocs?.data) || (code !== 200 && code !== 100)) {
    throw new ZugriffeLesefehler('unerwartete_antwort', 'Freigaben-Abfrage: Antwort hat nicht die erwartete Form')
  }
  return json.ocs.data
}

async function sammle(ort: NextcloudOrt, ordner: NextcloudOrdner, zugang: NextcloudZugang) {
  // Liegt hier ein fremder geteilter Ordner, gelten Freigaben der eigenen Elternordner nicht fuer ihn.
  const kette = ordnerkette(ort.pfad)
  const pfade = ordner.besitz === 'verbindung' ? kette : kette.slice(0, 1)
  const luecken = new Set<ZugriffLuecke>()
  const eintraege: ZugriffEintrag[] = []
  const listen = await Promise.all(pfade.map((p) => freigaben(ort, p, zugang)))
  listen.forEach((liste, tiefe) => {
    for (const roh of liste) {
      try {
        const eintrag = alsEintrag(roh, tiefe === 0 ? 'ordner' : 'uebergeordnet')
        if (eintrag) eintraege.push(eintrag)
        else luecken.add('unbekannte_art')
      } catch (error) {
        throw new ZugriffeLesefehler('unerwartete_antwort', error instanceof Error ? error.message : String(error))
      }
    }
  })
  return { eintraege: zusammengefasst(eintraege), luecken: [...luecken] }
}

export async function liesNextcloudZugriffe(zugang: NextcloudZugang): Promise<ZugriffeErgebnis> {
  const ort = nextcloudOrt(zugang.webdavUrl, zugang.basePath)
  if (!ort) return { art: 'nicht_moeglich', speicher: 'nextcloud', grund: 'keine_auskunft' }
  try {
    const adresse = `${zugang.webdavUrl}${zugang.basePath.split('/').map(encodeURIComponent).join('/')}`
    const ordner = await liesOrdner((init) => frage(adresse, zugang, init), ort.konto, zugang.username)
    const { eintraege, luecken } = await sammle(ort, ordner, zugang)
    return {
      art: 'teilweise', speicher: 'nextcloud', eintraege, luecken,
      ordner: {
        name: ort.pfad.split('/').pop() || null, besitz: ordner.besitz, verbindungDarf: ordner.darf,
        besitzerName: ordner.besitz === 'andere' ? ordner.besitzerName : null,
        // Wie bei Freigaben an Personen (Art 0).
        besitzerKennung: ordner.besitz === 'andere' && ordner.besitzerKonto ? `0:${ordner.besitzerKonto}` : null,
      },
      kontoName: ordner.besitz === 'verbindung' ? ordner.besitzerName : null,
      adresse: { url: ordner.dateiId ? `${ort.server}/index.php/f/${ordner.dateiId}` : `${ort.server}/index.php/apps/files`, nurOwner: false },
    }
  } catch (error) {
    if (!(error instanceof ZugriffeLesefehler)) throw error
    console.warn('[NextcloudProvider] Freigaben nicht lesbar:', error.grund, error.message)
    return { art: 'fehler', speicher: 'nextcloud', grund: error.grund }
  }
}
