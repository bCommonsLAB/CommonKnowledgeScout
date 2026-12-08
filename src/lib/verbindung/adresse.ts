/**
 * @fileoverview Adresse einer Web-Instanz pruefen und vereinheitlichen (Welle O4).
 *
 * Eine Adresse ist kein Geheimnis. Erlaubt ist `https`; `http` nur fuer das
 * eigene Geraet (`localhost`, `127.0.0.1`, `[::1]`), etwa fuer eine lokale
 * Probe. Ergebnis ist der Ursprung ohne Pfad (`https://beispiel.org`).
 * Unklares wirft mit Klartext — kein stilles Ergaenzen von `https://`.
 */

import 'server-only'

const LOKALE_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

export class AdressFehler extends Error {}

export function normalisiereAdresse(roh: unknown): string {
  if (typeof roh !== 'string' || roh.trim() === '') throw new AdressFehler('Bitte die Adresse der Web-Instanz eingeben.')
  let url: URL
  try {
    url = new URL(roh.trim())
  } catch {
    throw new AdressFehler('Das ist keine vollständige Adresse. Beispiel: https://knowledgescout.beispiel.org')
  }
  if (url.username !== '' || url.password !== '') {
    throw new AdressFehler('Die Adresse darf keine Zugangsdaten enthalten.')
  }
  if (url.protocol === 'http:' && !LOKALE_HOSTS.has(url.hostname)) {
    throw new AdressFehler('Nur verschlüsselte Adressen (https://) sind erlaubt.')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new AdressFehler('Nur Adressen mit https:// sind erlaubt.')
  }
  return url.origin
}
