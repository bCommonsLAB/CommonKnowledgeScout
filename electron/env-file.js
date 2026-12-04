/**
 * @fileoverview .env-Dateien der Desktop-App lesen und schreiben
 *
 * Gelesen wird mit `util.parseEnv` (in Node eingebaut, keine Abhängigkeit von dotenv).
 * Geschrieben wird so, dass `util.parseEnv` jeden Wert unverändert zurückliest:
 * einfache Anführungszeichen und Backticks sind wörtlich, doppelte erweitern `\n`.
 * Was sich so nicht sicher speichern lässt, wird abgelehnt statt verfälscht.
 *
 * @see electron/desktop-config.js
 */
const fs = require('fs');
const path = require('path');
const { parseEnv } = require('util');

const ENV_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * @param {string} filePath
 * @returns {Record<string, string>}
 */
function readEnvFile(filePath) {
  return parseEnv(fs.readFileSync(filePath, 'utf8'));
}

/**
 * @param {string} key
 * @param {string} value
 * @returns {string} eine Zeile `KEY='value'`
 */
function serializeEnvLine(key, value) {
  if (!ENV_KEY_PATTERN.test(key)) {
    throw new Error(`Ungültiger Schlüssel: "${key}"`);
  }
  if (value.includes('\r')) {
    throw new Error(`${key}: Wert enthält einen Wagenrücklauf und kann nicht gespeichert werden`);
  }
  if (!value.includes("'") && !value.includes('\n')) return `${key}='${value}'`;
  if (!value.includes('`')) return `${key}=\`${value}\``;
  if (!value.includes('"') && !value.includes('\\n')) {
    return `${key}="${value.replace(/\n/g, '\\n')}"`;
  }
  throw new Error(`${key}: Wert enthält ' und \` und " zugleich und kann nicht gespeichert werden`);
}

/**
 * @param {Record<string, string>} values
 * @param {string[]} headerLines Kommentarzeilen ohne führendes `#`
 * @returns {string} Dateiinhalt
 */
function serializeEnv(values, headerLines = []) {
  const lines = headerLines.map((l) => `# ${l}`);
  for (const [key, value] of Object.entries(values)) {
    lines.push(serializeEnvLine(key, value));
  }
  return lines.join('\n') + '\n';
}

/**
 * Schreibt die Datei; legt den Ordner an. `mode` greift nur außerhalb von Windows.
 * @param {string} filePath
 * @param {Record<string, string>} values
 * @param {string[]} headerLines
 */
function writeEnvFile(filePath, values, headerLines = []) {
  const text = serializeEnv(values, headerLines);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, text, { encoding: 'utf8', mode: 0o600 });
}

module.exports = {
  ENV_KEY_PATTERN,
  readEnvFile,
  serializeEnvLine,
  serializeEnv,
  writeEnvFile,
};
