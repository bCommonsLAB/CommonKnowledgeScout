/**
 * @fileoverview Geräte-Brücke für den eingebetteten Next-Server (Welle O4).
 *
 * Der Next-Server läuft im Hauptprozess (next-electron-rsc). Was nur Electron
 * kann, stellt diese Datei unter `globalThis.__ksGeraeteBruecke` bereit; die
 * Gegenseite beschreibt `src/lib/verbindung/geraete-bruecke.ts`:
 *
 * - Ablage: EINE Datei `<userData>/verbindung/web-instanz.bin`, verschlüsselt
 *   mit dem Schlüsselbund des Betriebssystems (`safeStorage`). Ohne sicheren
 *   Schlüsselbund (Linux ohne Schlüsselbund: `basic_text`) wird nichts
 *   geschrieben; die App verbindet dann nicht und sagt warum.
 * - Anmelde-Fenster: eigenes Fenster mit eigener, flüchtiger Sitzung (keine
 *   Cookies der App, nichts bleibt nach dem Schließen), ohne Node, ohne
 *   Preload, ohne Popups. Sobald es die Rück-Adresse erreicht, liefert es diese
 *   Adresse (mit Einmal-Code) und schließt sich.
 *
 * - Ordner wählen (Welle H3b): der Ordner-Dialog des Systems für den Ordner
 *   einer Library, deren Dateien bei den Helfern liegen. Liefert den Pfad
 *   oder `null`, wenn die Person abbricht.
 *
 * Nie im Protokoll: Inhalt der Ablage, Adressen mit Code.
 */
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const BRUECKE_SCHLUESSEL = '__ksGeraeteBruecke';
const ANMELDE_ZEITLIMIT_MS = 10 * 60 * 1000;

/** @param {string} userDataDir */
function ablagePfad(userDataDir) {
  return path.join(userDataDir, 'verbindung', 'web-instanz.bin');
}

/**
 * Erreicht `adresse` das Rückziel (gleicher Ursprung, gleicher Pfad)?
 * @param {string} adresse
 * @param {string} rueckAdresse
 */
function erreichtRueckziel(adresse, rueckAdresse) {
  let a;
  let r;
  try {
    a = new URL(adresse);
    r = new URL(rueckAdresse);
  } catch {
    return false;
  }
  return a.origin === r.origin && a.pathname === r.pathname;
}

/**
 * @param {Pick<import('electron').SafeStorage, 'isEncryptionAvailable'> & { getSelectedStorageBackend?: () => string }} safeStorage
 * @param {string} plattform
 */
function ablageSicher(safeStorage, plattform) {
  if (!safeStorage.isEncryptionAvailable()) return false;
  // Linux ohne Schlüsselbund: Electron verschlüsselt dann mit einem festen
  // Wort ('basic_text'). Das ist kein Schutz; wir behandeln es wie „nicht verfügbar“.
  if (plattform === 'linux' && typeof safeStorage.getSelectedStorageBackend === 'function') {
    return safeStorage.getSelectedStorageBackend() !== 'basic_text';
  }
  return true;
}

/**
 * @param {{ BrowserWindow: typeof import('electron').BrowserWindow, eltern: import('electron').BrowserWindow | null,
 *   startAdresse: string, rueckAdresse: string, zeitlimitMs: number }} opts
 * @returns {Promise<string>}
 */
function oeffneAnmeldeFenster({ BrowserWindow, eltern, startAdresse, rueckAdresse, zeitlimitMs }) {
  return new Promise((resolve, reject) => {
    const fenster = new BrowserWindow({
      width: 520,
      height: 720,
      parent: eltern && !eltern.isDestroyed() ? eltern : undefined,
      title: 'Mit einer Web-Instanz verbinden',
      autoHideMenuBar: true,
      webPreferences: {
        // Ohne „persist:“: Sitzung nur im Arbeitsspeicher, getrennt von der App.
        partition: `ks-verbinden-${crypto.randomUUID()}`,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    let fertig = false;
    /** @type {ReturnType<typeof setTimeout> | null} */
    let uhr = null;
    /** @param {Error | null} fehler @param {string} [adresse] */
    const ende = (fehler, adresse) => {
      if (fertig) return;
      fertig = true;
      if (uhr) clearTimeout(uhr);
      if (!fenster.isDestroyed()) fenster.close();
      if (fehler) reject(fehler);
      else resolve(/** @type {string} */ (adresse));
    };
    /** @param {{ preventDefault?: () => void } | null} event @param {string} adresse */
    const pruefe = (event, adresse) => {
      if (!erreichtRueckziel(adresse, rueckAdresse)) return;
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      ende(null, adresse);
    };
    fenster.webContents.on('will-navigate', (event, adresse) => pruefe(event, adresse));
    fenster.webContents.on('will-redirect', (event, adresse) => pruefe(event, adresse));
    fenster.webContents.on('did-navigate', (_event, adresse) => pruefe(null, adresse));
    fenster.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    fenster.on('closed', () => ende(new Error('Das Anmelde-Fenster wurde geschlossen; Verbinden abgebrochen.')));
    uhr = setTimeout(
      () => ende(new Error('Die Anmeldung wurde nicht innerhalb von zehn Minuten abgeschlossen.')),
      zeitlimitMs,
    );
    fenster.loadURL(startAdresse).catch((err) => {
      // Nach dem Abfangen der Rück-Adresse bricht das Laden ab (ERR_ABORTED): dann ist schon alles erledigt.
      ende(new Error(`Die Seite der Web-Instanz lässt sich nicht laden: ${err && err.message ? err.message : String(err)}`));
    });
  });
}

/**
 * Ordner-Dialog des Systems; `null` bei Abbruch.
 * @param {Pick<import('electron').Dialog, 'showOpenDialog'>} dialog
 * @param {import('electron').BrowserWindow | null} eltern
 * @param {string} titel
 * @returns {Promise<string | null>}
 */
async function waehleOrdner(dialog, eltern, titel) {
  const optionen = { title: titel, properties: /** @type {const} */ (['openDirectory']) };
  const ergebnis = eltern && !eltern.isDestroyed()
    ? await dialog.showOpenDialog(eltern, optionen)
    : await dialog.showOpenDialog(optionen);
  if (ergebnis.canceled || ergebnis.filePaths.length === 0) return null;
  return ergebnis.filePaths[0];
}

/**
 * @param {{ safeStorage: import('electron').SafeStorage, BrowserWindow: typeof import('electron').BrowserWindow,
 *   dialog?: Pick<import('electron').Dialog, 'showOpenDialog'>,
 *   userDataDir: string, elternFenster: () => import('electron').BrowserWindow | null, plattform?: string,
 *   zeitlimitMs?: number }} opts
 */
function erstelleGeraeteBruecke({ safeStorage, BrowserWindow, dialog, userDataDir, elternFenster, plattform = process.platform, zeitlimitMs = ANMELDE_ZEITLIMIT_MS }) {
  const datei = ablagePfad(userDataDir);
  return {
    ablageSicher: () => ablageSicher(safeStorage, plattform),
    async ablageLesen() {
      if (!fs.existsSync(datei)) return null;
      return safeStorage.decryptString(fs.readFileSync(datei));
    },
    /** @param {string} inhalt */
    async ablageSchreiben(inhalt) {
      if (!ablageSicher(safeStorage, plattform)) {
        throw new Error('Der Schlüsselbund dieses Systems ist nicht verfügbar; die Verbindung wird nicht gespeichert.');
      }
      fs.mkdirSync(path.dirname(datei), { recursive: true });
      const neu = `${datei}.neu`;
      fs.writeFileSync(neu, safeStorage.encryptString(inhalt), { mode: 0o600 });
      fs.renameSync(neu, datei);
    },
    async ablageLoeschen() {
      fs.rmSync(datei, { force: true });
    },
    /** @param {string} startAdresse @param {string} rueckAdresse */
    anmeldeFenster(startAdresse, rueckAdresse) {
      return oeffneAnmeldeFenster({ BrowserWindow, eltern: elternFenster(), startAdresse, rueckAdresse, zeitlimitMs });
    },
    /** @param {string} titel */
    async ordnerWaehlen(titel) {
      if (!dialog) throw new Error('Diese App kann keinen Ordner-Dialog öffnen.');
      return waehleOrdner(dialog, elternFenster(), titel);
    },
  };
}

/**
 * Legt die Brücke für den Next-Server ab. Vor `createHandler` aufrufen; die
 * Dienste selbst brauchen erst nach app.ready Electron.
 * @param {Parameters<typeof erstelleGeraeteBruecke>[0]} opts
 */
function registriereGeraeteBruecke(opts) {
  globalThis[BRUECKE_SCHLUESSEL] = erstelleGeraeteBruecke(opts);
}

module.exports = { BRUECKE_SCHLUESSEL, ablagePfad, erreichtRueckziel, erstelleGeraeteBruecke, registriereGeraeteBruecke, waehleOrdner };
