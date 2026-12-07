/**
 * @fileoverview Konfiguration der Desktop-App ohne eingebaute Geheimnisse
 *
 * Repo und Releases sind öffentlich. Der Installer bringt deshalb nur öffentliche
 * Werte mit: `electron/public.env`, ausschließlich `NEXT_PUBLIC_*` (die Werte sind
 * ohnehin in jedem Browser-Bundle sichtbar).
 *
 * Seit Welle O3 startet die App lokal (electron/start-umgebung.js) und liest nur
 * noch `readPublicEnv`/`applyEnv`. Das Laden und Prüfen von Server-Zugangsdaten
 * (Clerk-Secret, MongoDB) aus einer `.env` im userData-Ordner bleibt für die
 * Verbindung zu einer Server-Instanz (Welle O4). Das Einrichtungsfenster
 * (`electron/setup-*`, `electron/desktop-startup.js`) startet seit O3 nicht mehr
 * und liegt nicht im Installer; O4 baut daraus den Dialog „Mit Server verbinden…“.
 *
 * Werte aus der Systemumgebung haben Vorrang vor beiden Dateien.
 *
 * @see docs/guides/desktop-app-einrichten.md — Anleitung für Nutzer
 */
const fs = require('fs');
const path = require('path');
const { readEnvFile, writeEnvFile } = require('./env-file');

const PUBLIC_ENV_FILE = 'public.env';
const USER_CONFIG_FILE = '.env';
const PUBLIC_KEY_PREFIX = 'NEXT_PUBLIC_';
const USER_CONFIG_HEADER = [
  'Knowledge Scout Desktop — Zugangsdaten dieser Installation.',
  'Nicht weitergeben. Angelegt über das Einrichtungsfenster der App.',
];

/**
 * Pflichtwerte, die die App zur Laufzeit braucht und die nie im Installer stehen.
 * `pattern` prüft nur die Form, damit Tippfehler sofort auffallen.
 */
const REQUIRED_FIELDS = [
  {
    key: 'CLERK_SECRET_KEY',
    label: 'Clerk Secret Key',
    hint: 'Beginnt mit sk_live_ oder sk_test_.',
    secret: true,
    pattern: /^sk_(live|test)_\S+$/,
  },
  {
    key: 'MONGODB_URI',
    label: 'MongoDB-Verbindung',
    hint: 'Beginnt mit mongodb:// oder mongodb+srv://.',
    secret: true,
    pattern: /^mongodb(\+srv)?:\/\/\S+$/,
  },
  {
    key: 'MONGODB_DATABASE_NAME',
    label: 'Datenbank',
    hint: 'Name der Datenbank, ohne Leerzeichen.',
    secret: false,
    pattern: /^[^\s/\\."$]+$/,
  },
  {
    key: 'MONGODB_COLLECTION_NAME',
    label: 'Sammlung der Libraries',
    hint: 'Name der Sammlung, in der die Libraries liegen.',
    secret: false,
    pattern: /^[^\s$]+$/,
  },
];

const REQUIRED_KEYS = REQUIRED_FIELDS.map((f) => f.key);

/** @param {unknown} v */
function isSet(v) {
  return typeof v === 'string' && v.trim() !== '';
}

/** @param {string} appDir Ordner von main.js (in der paketierten App: <app.asar>/electron) */
function publicEnvPath(appDir) {
  return path.join(appDir, PUBLIC_ENV_FILE);
}

/** @param {string} userDataDir `app.getPath('userData')` */
function userConfigPath(userDataDir) {
  return path.join(userDataDir, USER_CONFIG_FILE);
}

/**
 * Liest die öffentlichen Build-Werte. Wirft, wenn die Datei fehlt oder einen
 * Schlüssel enthält, der nicht mit NEXT_PUBLIC_ beginnt — dann ist das Paket kaputt.
 * @param {string} filePath
 * @returns {Record<string, string>}
 */
function readPublicEnv(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Öffentliche Build-Werte fehlen: ${filePath}`);
  }
  const values = readEnvFile(filePath);
  const foreign = Object.keys(values).filter((k) => !k.startsWith(PUBLIC_KEY_PREFIX));
  if (foreign.length > 0) {
    throw new Error(
      `${filePath} enthält Schlüssel, die nicht in den Installer gehören: ${foreign.join(', ')}`
    );
  }
  return values;
}

/**
 * Liest die Nutzer-Konfiguration. Ohne Datei ist das Ergebnis leer; was dann
 * fehlt, meldet `findMissingKeys` ausdrücklich.
 * @param {string} filePath
 * @returns {Record<string, string>}
 */
function readUserConfig(filePath) {
  if (!fs.existsSync(filePath)) return {};
  return readEnvFile(filePath);
}

/**
 * Übernimmt Werte nach `env`, ohne gesetzte Werte (Systemumgebung) zu überschreiben.
 * @param {NodeJS.ProcessEnv} env
 * @param {Record<string, string>} values
 * @returns {string[]} übernommene Schlüssel
 */
function applyEnv(env, values) {
  const applied = [];
  for (const [key, value] of Object.entries(values)) {
    if (env[key] === undefined) {
      env[key] = value;
      applied.push(key);
    }
  }
  return applied;
}

/**
 * @param {Record<string, string | undefined>} env
 * @returns {string[]} Pflichtschlüssel ohne Wert
 */
function findMissingKeys(env) {
  return REQUIRED_KEYS.filter((key) => !isSet(env[key]));
}

/**
 * Prüft die Form der übergebenen Pflichtwerte (nur die, die gesetzt sind).
 * @param {Record<string, string>} values
 * @returns {Record<string, string>} Fehlermeldung je Schlüssel, leer wenn alles passt
 */
function validateValues(values) {
  /** @type {Record<string, string>} */
  const errors = {};
  for (const field of REQUIRED_FIELDS) {
    const value = values[field.key];
    if (!isSet(value)) continue;
    if (!field.pattern.test(value.trim())) {
      errors[field.key] = `Ungültig. ${field.hint}`;
    }
  }
  return errors;
}

/**
 * Führt neue Werte mit der bestehenden Datei zusammen und schreibt sie.
 * Andere Schlüssel der Datei (z. B. SECRETARY_*) bleiben erhalten.
 * @param {string} filePath
 * @param {Record<string, string>} updates
 * @returns {Record<string, string>} gespeicherter Stand
 */
function saveUserConfig(filePath, updates) {
  const merged = { ...readUserConfig(filePath), ...updates };
  writeEnvFile(filePath, merged, USER_CONFIG_HEADER);
  return merged;
}

/**
 * Start der paketierten App: erst öffentliche Build-Werte, dann Nutzer-Konfiguration.
 * Wirft nur, wenn das Paket selbst kaputt ist (public.env fehlt oder ist unsauber).
 * @param {{ appDir: string, userDataDir: string, env: NodeJS.ProcessEnv }} opts
 * @returns {{ configPath: string, missingKeys: string[], externalKeys: string[] }}
 *   `externalKeys`: Pflichtwerte, die schon aus der Systemumgebung kamen
 */
function loadDesktopConfig({ appDir, userDataDir, env }) {
  const externalKeys = REQUIRED_KEYS.filter((key) => isSet(env[key]));
  applyEnv(env, readPublicEnv(publicEnvPath(appDir)));
  const configPath = userConfigPath(userDataDir);
  applyEnv(env, readUserConfig(configPath));
  return { configPath, missingKeys: findMissingKeys(env), externalKeys };
}

module.exports = {
  PUBLIC_ENV_FILE,
  PUBLIC_KEY_PREFIX,
  REQUIRED_FIELDS,
  REQUIRED_KEYS,
  isSet,
  publicEnvPath,
  userConfigPath,
  readPublicEnv,
  readUserConfig,
  applyEnv,
  findMissingKeys,
  validateValues,
  saveUserConfig,
  loadDesktopConfig,
};
