/**
 * Prüft vor dem Paketieren der Desktop-App, dass keine Zugangsdaten mitgehen.
 *
 * Repo und GitHub-Releases sind öffentlich; der Installer bringt deshalb keine
 * Konfiguration mit, die Einrichtung geschieht beim ersten Start. Dieser Wächter
 * läuft im Workflow `electron-build` vor electron-builder und bricht ab, wenn
 * - `electron/public.env` fehlt oder einen Schlüssel ohne NEXT_PUBLIC_ enthält,
 * - in `.next` (ohne cache), `public/` oder `electron/` ein Clerk Secret Key
 *   oder eine MongoDB-Adresse mit Benutzer und Passwort steht.
 *
 * Ausgegeben werden Datei und Art des Fundes, nie der Wert selbst.
 *
 * Aufruf: node scripts/check-electron-bundle-secrets.js [Projektordner]
 */

const fs = require('fs');
const path = require('path');
const { parseEnv } = require('util');

const PUBLIC_ENV_RELATIVE = path.join('electron', 'public.env');
const PUBLIC_KEY_PREFIX = 'NEXT_PUBLIC_';

/** Ordner, deren Inhalt (ganz oder teilweise) in den Installer geht. */
const SCAN_ROOTS = ['.next', 'public', 'electron'];

/** Nicht paketiert (electron-builder.yml `files`), aber sehr groß. */
const SKIP_DIRS = new Set([path.join('.next', 'cache')]);

const SECRET_PATTERNS = [
  { name: 'Clerk Secret Key', regex: /\bsk_(?:live|test)_[A-Za-z0-9]{20,}/ },
  {
    name: 'MongoDB-Adresse mit Zugangsdaten',
    regex: /mongodb(?:\+srv)?:\/\/[^\s/:@"'`<>]+:[^\s/@"'`<>]+@/,
  },
];

/**
 * @param {string} text
 * @returns {string[]} Namen der gefundenen Muster
 */
function findSecretPatterns(text) {
  return SECRET_PATTERNS.filter((p) => p.regex.test(text)).map((p) => p.name);
}

/**
 * @param {string} text Inhalt von electron/public.env
 * @returns {string[]} Schlüssel, die nicht in den Installer gehören
 */
function findForeignPublicEnvKeys(text) {
  return Object.keys(parseEnv(text)).filter((k) => !k.startsWith(PUBLIC_KEY_PREFIX));
}

/**
 * @param {string} dir absoluter Pfad
 * @param {string} projectDir
 * @param {string[]} out relative Dateipfade
 */
function collectFiles(dir, projectDir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    const rel = path.relative(projectDir, abs);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(rel)) collectFiles(abs, projectDir, out);
    } else if (entry.isFile()) {
      out.push(rel);
    }
  }
}

/**
 * @param {string} projectDir
 * @returns {{ problems: string[], scannedFiles: number }}
 */
function checkProject(projectDir) {
  const problems = [];

  const publicEnvPath = path.join(projectDir, PUBLIC_ENV_RELATIVE);
  if (!fs.existsSync(publicEnvPath)) {
    problems.push(`${PUBLIC_ENV_RELATIVE} fehlt (die App braucht die öffentlichen Build-Werte)`);
  } else {
    const foreign = findForeignPublicEnvKeys(fs.readFileSync(publicEnvPath, 'utf8'));
    if (foreign.length > 0) {
      problems.push(`${PUBLIC_ENV_RELATIVE} enthält Schlüssel ohne ${PUBLIC_KEY_PREFIX}: ${foreign.join(', ')}`);
    }
  }

  const files = [];
  for (const root of SCAN_ROOTS) {
    const abs = path.join(projectDir, root);
    if (fs.existsSync(abs)) collectFiles(abs, projectDir, files);
  }
  for (const rel of files) {
    const text = fs.readFileSync(path.join(projectDir, rel)).toString('latin1');
    for (const name of findSecretPatterns(text)) {
      problems.push(`${rel}: ${name}`);
    }
  }
  return { problems, scannedFiles: files.length };
}

if (require.main === module) {
  const projectDir = path.resolve(process.argv[2] || path.join(__dirname, '..'));
  const { problems, scannedFiles } = checkProject(projectDir);
  if (problems.length > 0) {
    console.error('[check-electron-bundle-secrets] Paket enthält, was nicht hinein darf:');
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log(`[check-electron-bundle-secrets] OK: ${scannedFiles} Dateien geprüft, keine Zugangsdaten gefunden.`);
}

module.exports = {
  SECRET_PATTERNS,
  findSecretPatterns,
  findForeignPublicEnvKeys,
  checkProject,
};
