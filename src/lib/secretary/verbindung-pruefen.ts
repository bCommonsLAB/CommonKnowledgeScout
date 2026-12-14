/**
 * @fileoverview Verbindung zum Secretary prüfen, so wie ein Auftrag sie nutzt.
 *
 * Geprüft wird die GESPEICHERTE Konfiguration der Library (über
 * `resolveLibrarySecretaryConfig`, dieselbe Stelle wie die Start-Route) —
 * keine Adresse aus der Anfrage, damit die Prüfung keinen neuen Weg zu
 * beliebigen Adressen öffnet. Drei Schritte, jeder mit eigenem Ergebnis:
 *
 * 1. Erreichbar? `GET {base}/health/live` (ohne Schlüssel)
 * 2. Schlüssel gültig? `GET {base}/metrics?limit=1` (mit Schlüssel; 401/403 =
 *    ungültig, 404/405 = der Secretary kennt den Weg noch nicht, dann nicht prüfbar)
 * 3. Dienste bereit? `GET {base}/health/` (Gesamtstatus des Secretary)
 *
 * Kein stiller Fallback: Fehlt Adresse oder Schlüssel, steht das im Ergebnis.
 * Funktionstest Desktop 11.12.2026, Befund D3b.
 */

import { getSecretaryConfig, buildSecretaryServiceApiUrl } from '@/lib/env'
import { resolveLibrarySecretaryConfig, type LibraryLikeForSecretaryConfig } from '@/lib/external-jobs/secretary-url'
import { fetchWithTimeout, meldungMitUrsache } from '@/lib/utils/fetch-with-timeout'

export type SchluesselStatus = 'gueltig' | 'ungueltig' | 'fehlt' | 'nicht-pruefbar' | 'fehler'

export interface SecretaryVerbindungsBericht {
  /** Woher die Verbindung kommt: eigene Einstellung der Library oder Umgebung der Instanz. */
  quelle: 'library-custom' | 'env'
  /** Ist „Benutzerdefinierte Verbindung" in der gespeicherten Library eingeschaltet? */
  eigeneVerbindungEin: boolean
  /** Gespeicherte Adresse, die ein Auftrag nutzen würde (null = keine). */
  adresse: string | null
  /** Liegt ein Schlüssel vor (Wert wird nie zurückgegeben)? */
  schluesselVorhanden: boolean
  erreichbar: boolean | null
  schluessel: SchluesselStatus
  /** Gesamtstatus aus `/health/` (z. B. healthy, degraded), sonst null. */
  dienste: string | null
  /** Zusammenfassung für die Oberfläche. */
  meldungen: string[]
  ok: boolean
}

type FetchImpl = (url: string, init: { method: string; headers: Record<string, string> }) => Promise<Response>

const ZEIT_MS = 10_000

async function holen(url: string, headers: Record<string, string>, fetchImpl?: FetchImpl): Promise<Response> {
  const init = { method: 'GET', headers: { Accept: 'application/json', ...headers } }
  return fetchImpl ? fetchImpl(url, init) : fetchWithTimeout(url, { ...init, timeoutMs: ZEIT_MS })
}

function fehlerText(e: unknown): string {
  return e instanceof Error ? meldungMitUrsache(e) : String(e)
}

export async function pruefeSecretaryVerbindung(
  library: LibraryLikeForSecretaryConfig,
  fetchImpl?: FetchImpl,
): Promise<SecretaryVerbindungsBericht> {
  const aufgeloest = resolveLibrarySecretaryConfig(library)
  const env = getSecretaryConfig()
  const adresse = (aufgeloest.override.overrideBaseUrl || env.baseUrl || '').replace(/\/+$/, '') || null
  const schluessel = aufgeloest.override.overrideApiKey || env.apiKey || ''
  const eigeneVerbindungEin = library.config?.secretaryService?.useCustomConfig === true
  const bericht: SecretaryVerbindungsBericht = {
    quelle: aufgeloest.source, eigeneVerbindungEin, adresse, schluesselVorhanden: schluessel !== '',
    erreichbar: null, schluessel: schluessel ? 'fehler' : 'fehlt', dienste: null, meldungen: [], ok: false,
  }

  if (eigeneVerbindungEin && aufgeloest.source === 'env') {
    bericht.meldungen.push('„Benutzerdefinierte Verbindung" ist eingeschaltet, aber es ist keine API-URL gespeichert.')
  }
  if (!adresse) {
    bericht.meldungen.push('Keine Adresse des Secretary gespeichert. Ein Auftrag würde sofort scheitern.')
    return bericht
  }

  try {
    const res = await holen(buildSecretaryServiceApiUrl(adresse, 'health/live'), {}, fetchImpl)
    bericht.erreichbar = res.ok
    if (!res.ok) bericht.meldungen.push(`Secretary unter ${adresse} antwortet mit ${res.status}.`)
  } catch (e) {
    bericht.erreichbar = false
    bericht.meldungen.push(`Secretary unter ${adresse} nicht erreichbar: ${fehlerText(e)}`)
    return bericht
  }

  if (!schluessel) {
    bericht.meldungen.push('Kein API-Key gespeichert.')
  } else {
    try {
      const res = await holen(buildSecretaryServiceApiUrl(adresse, 'metrics?limit=1'),
        { Authorization: `Bearer ${schluessel}`, 'X-Secretary-Api-Key': schluessel }, fetchImpl)
      if (res.ok) bericht.schluessel = 'gueltig'
      else if (res.status === 401 || res.status === 403) bericht.schluessel = 'ungueltig'
      else if (res.status === 404 || res.status === 405) bericht.schluessel = 'nicht-pruefbar'
      else bericht.schluessel = 'fehler'
      if (bericht.schluessel === 'ungueltig') bericht.meldungen.push('Der API-Key wird abgelehnt.')
      if (bericht.schluessel === 'nicht-pruefbar') bericht.meldungen.push('Erreichbar; der Schlüssel lässt sich bei diesem Secretary nicht vorab prüfen.')
      if (bericht.schluessel === 'fehler') bericht.meldungen.push(`Schlüsselprüfung: Secretary antwortet mit ${res.status}.`)
    } catch (e) {
      bericht.meldungen.push(`Schlüsselprüfung gescheitert: ${fehlerText(e)}`)
    }
  }

  try {
    const res = await holen(buildSecretaryServiceApiUrl(adresse, 'health/'), {}, fetchImpl)
    const json: unknown = await res.json().catch(() => null)
    const status = json && typeof json === 'object' ? (json as { status?: unknown }).status : undefined
    bericht.dienste = typeof status === 'string' ? status : null
    if (bericht.dienste && bericht.dienste !== 'healthy') bericht.meldungen.push(`Dienste des Secretary: ${bericht.dienste}.`)
  } catch (e) {
    bericht.meldungen.push(`Status der Dienste nicht lesbar: ${fehlerText(e)}`)
  }

  bericht.ok = bericht.erreichbar === true && (bericht.schluessel === 'gueltig' || bericht.schluessel === 'nicht-pruefbar')
  if (bericht.ok && bericht.meldungen.length === 0) bericht.meldungen.push('Verbindung in Ordnung.')
  return bericht
}
