/**
 * @fileoverview Umgebung der Desktop-App beim Start, an EINER Stelle (Welle O3)
 *
 * Die paketierte App startet lokal: ohne Anmeldung (`KS_AUTH_MODE=lokal`), mit
 * eigener Datenbank im Datenordner (`KS_DB_MODE=postgres`,
 * `DATABASE_URL=pglite:<datenordner>/datenbank`) und eigener Medienablage
 * (`KS_MEDIA_MODE=lokal`, `KS_MEDIA_DIR=<datenordner>/medien`). Es gibt kein
 * Einrichtungsfenster und keine Zugangsdaten eines Servers; die Verbindung zu
 * einem Server ist Welle O4.
 *
 * Steht einer dieser Werte schon anders in der Systemumgebung, startet die App
 * nicht (kein stilles Ueberschreiben, kein Mischbetrieb; no-silent-fallbacks).
 *
 * In Development kommen die Werte wie bisher aus der `.env` im Projektordner;
 * der Main-Prozess liest sie hier selbst, damit er weiss, ob er Migrationen
 * einspielen muss (Next.js liest dieselbe Datei spaeter noch einmal).
 *
 * @see docs/plans/geplant/offline-desktop.plan.md (O3)
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { readEnvFile } = require('./env-file');

/** Unterordner im userData-Ordner der App, in dem alle Daten der Instanz liegen */
const DATEN_ORDNER = 'daten';
const POOL_DATEI = 'jobs-worker-pool-id.txt';

/**
 * Ordner der lokalen Instanz. Sicherung: diesen Ordner kopieren, solange die
 * App geschlossen ist.
 * @param {string} userDataDir
 */
function datenOrdnerFuer(userDataDir) {
  const daten = path.join(userDataDir, DATEN_ORDNER);
  return { daten, datenbank: path.join(daten, 'datenbank'), medien: path.join(daten, 'medien') };
}

/**
 * Feste Werte des lokalen Modus.
 * @param {string} userDataDir
 * @returns {Record<string, string>}
 */
function lokaleWerte(userDataDir) {
  const o = datenOrdnerFuer(userDataDir);
  return {
    KS_AUTH_MODE: 'lokal',
    KS_DB_MODE: 'postgres',
    DATABASE_URL: `pglite:${o.datenbank}`,
    KS_MEDIA_MODE: 'lokal',
    KS_MEDIA_DIR: o.medien,
  };
}

/**
 * Eigener Pool je Installation: Die Kennung liegt im userData-Ordner und
 * bleibt ueber Neustarts gleich. Laesst sie sich nicht speichern, startet die
 * App nicht (ein Pool nur fuer eine Sitzung liesse Auftraege liegen).
 * @param {NodeJS.ProcessEnv} env
 * @param {string} userDataDir
 * @returns {'umgebung' | 'datei' | 'neu'}
 */
function sichereWorkerPool(env, userDataDir) {
  if (typeof env.JOBS_WORKER_POOL_ID === 'string' && env.JOBS_WORKER_POOL_ID.trim() !== '') return 'umgebung';
  const datei = path.join(userDataDir, POOL_DATEI);
  if (fs.existsSync(datei)) {
    const gespeichert = fs.readFileSync(datei, 'utf8').trim();
    if (gespeichert === '') {
      throw new Error(`${datei} ist leer. Datei loeschen, dann legt die App eine neue Kennung an.`);
    }
    env.JOBS_WORKER_POOL_ID = gespeichert;
    return 'datei';
  }
  const neu = `electron-${crypto.randomUUID()}`;
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.writeFileSync(datei, neu, 'utf8');
  env.JOBS_WORKER_POOL_ID = neu;
  return 'neu';
}

/**
 * Token fuer Rueckrufe der App an sich selbst (Offline-Rueckruf-Weg des
 * Secretary). Lebt nur im Prozess; nichts ausserhalb braucht es.
 * @param {NodeJS.ProcessEnv} env
 */
function sichereInternesToken(env) {
  if (!env.INTERNAL_TEST_TOKEN) env.INTERNAL_TEST_TOKEN = crypto.randomUUID();
}

/**
 * Setzt die Umgebung der paketierten App. Wirft, wenn die Systemumgebung
 * einen der festen Werte anders vorgibt.
 * @param {{ env: NodeJS.ProcessEnv, userDataDir: string }} opts
 * @returns {{ ordner: ReturnType<typeof datenOrdnerFuer>, pool: 'umgebung' | 'datei' | 'neu' }}
 */
function setzeLokaleUmgebung({ env, userDataDir }) {
  const werte = lokaleWerte(userDataDir);
  const abweichend = Object.entries(werte)
    .filter(([key, wert]) => typeof env[key] === 'string' && env[key].trim() !== '' && env[key].trim() !== wert)
    .map(([key]) => key);
  if (abweichend.length > 0) {
    throw new Error(
      `Die Systemumgebung setzt ${abweichend.join(', ')} anders, als die Desktop-App im lokalen Modus braucht. ` +
        'Bitte diese Werte aus der Systemumgebung entfernen. Die Verbindung zu einem Server kommt mit einer spaeteren Version.'
    );
  }
  Object.assign(env, werte);
  const ordner = datenOrdnerFuer(userDataDir);
  fs.mkdirSync(ordner.datenbank, { recursive: true });
  fs.mkdirSync(ordner.medien, { recursive: true });
  const pool = sichereWorkerPool(env, userDataDir);
  sichereInternesToken(env);
  return { ordner, pool };
}

/**
 * Development: Werte aus der `.env` im Projektordner, Systemumgebung hat
 * Vorrang (wie Next.js). Fehlt die Datei, bleibt die Umgebung, wie sie ist.
 * @param {{ env: NodeJS.ProcessEnv, projectDir: string, userDataDir: string }} opts
 * @returns {{ envDatei: string | null, pool: 'umgebung' | 'datei' | 'neu' }}
 */
function setzeEntwicklungsUmgebung({ env, projectDir, userDataDir }) {
  const datei = path.join(projectDir, '.env');
  const vorhanden = fs.existsSync(datei);
  if (vorhanden) {
    for (const [key, value] of Object.entries(readEnvFile(datei))) {
      if (env[key] === undefined) env[key] = value;
    }
  }
  const pool = sichereWorkerPool(env, userDataDir);
  sichereInternesToken(env);
  return { envDatei: vorhanden ? datei : null, pool };
}

/**
 * Ob vor dem Start Migrationen einzuspielen sind: nur mit eigener Datenbank
 * (`KS_DB_MODE=postgres`). Unter `mongodb` (Development gegen einen Server)
 * nicht. Ein fehlender oder unbekannter Modus ist ein Fehler.
 * @param {NodeJS.ProcessEnv} env
 */
function brauchtMigrationen(env) {
  const modus = typeof env.KS_DB_MODE === 'string' ? env.KS_DB_MODE.trim() : '';
  switch (modus) {
    case 'postgres':
      return true;
    case 'mongodb':
      return false;
    default:
      throw new Error(`KS_DB_MODE="${modus}" ist nicht gesetzt oder unbekannt. Erlaubt: "postgres" oder "mongodb".`);
  }
}

module.exports = {
  DATEN_ORDNER,
  POOL_DATEI,
  datenOrdnerFuer,
  lokaleWerte,
  sichereWorkerPool,
  setzeLokaleUmgebung,
  setzeEntwicklungsUmgebung,
  brauchtMigrationen,
};
