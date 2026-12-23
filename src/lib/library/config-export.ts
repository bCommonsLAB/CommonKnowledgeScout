/**
 * @fileoverview Export-/Import-Sanitizer fuer Library-Configs (Variante B).
 *
 * @description
 * Zentrale Single-Source-of-Truth fuer die Secret-Behandlung beim Export und
 * Import einer Library. Statt einer Allow-List (die bei jedem neuen Config-Feld
 * nachgezogen werden muss und sonst still Felder verliert) verwenden wir eine
 * Deny-List: Die KOMPLETTE `config` wird uebernommen, nur die hier definierten
 * geheimen Felder werden entfernt bzw. zurueckgesetzt.
 *
 * Dadurch sind neue Config-Felder automatisch round-trip-sicher. Das vermeidet
 * den stillen Parameter-Verlust (siehe no-silent-fallbacks.mdc) und haelt sich
 * an die Checkliste in library-config-field.mdc.
 *
 * @module library/config-export
 */

import type { StorageConfig } from '@/types/library'

/**
 * Tiefe Kopie einer reinen Daten-Config.
 * Die Library-Config ist JSON-serialisierbar (MongoDB-Persistenz + JSON-Export),
 * deshalb ist der JSON-Clone hier sicher und einfach.
 */
function deepCloneConfig(config: StorageConfig): StorageConfig {
  return JSON.parse(JSON.stringify(config)) as StorageConfig
}

/**
 * Entfernt alle geheimen Felder aus einer Library-Config (Deny-List).
 * Nicht-geheime Verbindungsdaten (Secretary-URL, Container-Name) bleiben erhalten.
 *
 * Verwendung: Library-Export.
 */
export function stripLibraryConfigSecrets(config: StorageConfig): StorageConfig {
  const clone = deepCloneConfig(config)

  // Speicher-Zugangsdaten (OAuth-App, Nextcloud, Tokens) liegen seit Teil A an
  // der Speicher-Verbindung der Person, nicht mehr in der Library-Config —
  // der Export traegt nur noch die Verbindungs-Id (ausserhalb der Config).

  // Secretary Service: API-Key nie exportieren (apiUrl bleibt erhalten).
  if (clone.secretaryService) clone.secretaryService.apiKey = ''

  // Azure Ingestion: Connection-String ist ein Voll-Secret.
  if (clone.ingestionStorage) clone.ingestionStorage.connectionString = ''

  // Public Publishing: OpenAI-Key fuer anonyme Anfragen nie exportieren.
  if (clone.publicPublishing) clone.publicPublishing.apiKey = undefined

  // Besucher-Passwort: Der Pruefwert bleibt in der Instanz. `passwordProtected`
  // wird mitgegeben — eine daraus aufgebaute Library ist gesperrt, bis der Owner
  // ein Passwort setzt, und nie versehentlich offen.
  if (clone.publicPublishing) clone.publicPublishing.passwordHash = undefined

  return clone
}

/**
 * Bereitet eine importierte Library-Config fuer die Persistenz auf.
 * Uebernimmt die komplette Config 1:1, entfernt aber defensiv alle Secrets
 * (das Import-JSON koennte noch welche enthalten) und deaktiviert die
 * benutzerdefinierten Verbindungen, bis der Anwender die Secrets neu eingibt —
 * sonst liefe die App gegen leere `apiKey`/`connectionString`.
 *
 * Verwendung: Library-Import.
 */
export function prepareImportedLibraryConfig(config: StorageConfig): StorageConfig {
  const clone = stripLibraryConfigSecrets(config)

  // Benutzerdefinierte Verbindungen deaktivieren, bis Secrets neu eingegeben
  // wurden. Die gespeicherten Werte (apiUrl, containerName) bleiben erhalten.
  if (clone.secretaryService) clone.secretaryService.useCustomConfig = false
  if (clone.ingestionStorage) clone.ingestionStorage.useCustomConfig = false

  return clone
}
