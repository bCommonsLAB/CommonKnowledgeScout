/**
 * @fileoverview Öffentliche Build-Werte der Desktop-App
 *
 * Repo und Releases sind öffentlich. Der Installer bringt deshalb nur öffentliche
 * Werte mit: `electron/public.env`, ausschließlich `NEXT_PUBLIC_*` (die Werte sind
 * ohnehin in jedem Browser-Bundle sichtbar).
 *
 * Seit Welle O3 startet die App lokal (electron/start-umgebung.js) ohne
 * Server-Zugangsdaten. Seit Welle O4 verbindet sie sich mit einer Web-Instanz
 * über einen Geräte-Schlüssel (electron/geraete-bruecke.js); Clerk-Secret und
 * MongoDB-Zugang braucht sie dafür nicht. Das alte Einrichtungsfenster für diese
 * Zugangsdaten (`electron/setup-*`, `electron/desktop-startup.js`) ist mit O4
 * entfernt.
 *
 * Werte aus der Systemumgebung haben Vorrang.
 *
 * @see docs/guides/desktop-app-einrichten.md — Anleitung für Nutzer
 */
const fs = require('fs');
const path = require('path');
const { readEnvFile } = require('./env-file');

const PUBLIC_ENV_FILE = 'public.env';
const PUBLIC_KEY_PREFIX = 'NEXT_PUBLIC_';

/** @param {string} appDir Ordner von main.js (in der paketierten App: <app.asar>/electron) */
function publicEnvPath(appDir) {
  return path.join(appDir, PUBLIC_ENV_FILE);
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

module.exports = {
  PUBLIC_ENV_FILE,
  PUBLIC_KEY_PREFIX,
  publicEnvPath,
  readPublicEnv,
  applyEnv,
};
