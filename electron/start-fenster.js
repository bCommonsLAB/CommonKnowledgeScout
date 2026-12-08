/**
 * @fileoverview Startfenster der Desktop-App (Welle L7)
 *
 * Erscheint sofort nach `app.ready`, bevor Migrationen, Datenbank und der
 * eingebettete Next.js-Server laufen. Zeigt den laufenden Schritt und die
 * vergangene Zeit; scheitert ein Schritt, zeigt es den Grund, den Ort des
 * Protokolls und die Knoepfe „Protokoll oeffnen" und „Beenden".
 *
 * Eine lokale HTML-Datei ohne Netz und ohne Next.js; der Preload
 * (`start-fenster-preload.js`) reicht nur drei Nachrichten durch.
 *
 * Schliesst die Person das Startfenster, bevor das Hauptfenster steht, endet
 * die App (sonst liefe sie mit einem versteckten Hauptfenster unsichtbar weiter).
 */
const path = require('path');

const KANAL = Object.freeze({
  schritt: 'start:schritt',
  fehler: 'start:fehler',
  beenden: 'start:beenden',
  protokoll: 'start:protokoll-oeffnen',
});

/**
 * @param {{
 *   BrowserWindow: typeof import('electron').BrowserWindow,
 *   ipcMain: import('electron').IpcMain,
 *   shell: import('electron').Shell,
 *   beenden: () => void,
 *   protokollPfad: string,
 *   version: string,
 * }} opts
 * @returns {import('./start-ablauf').Startfenster}
 */
function zeigeStartfenster({ BrowserWindow, ipcMain, shell, beenden, protokollPfad, version }) {
  let abgeschlossen = false;
  const fenster = new BrowserWindow({
    width: 560,
    height: 380,
    resizable: false,
    minimizable: true,
    maximizable: false,
    show: false,
    title: 'Knowledge Scout startet',
    backgroundColor: '#f8fafc',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'start-fenster-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  fenster.removeMenu();

  ipcMain.removeHandler(KANAL.beenden);
  ipcMain.removeHandler(KANAL.protokoll);
  ipcMain.handle(KANAL.beenden, () => beenden());
  ipcMain.handle(KANAL.protokoll, async () => {
    if (!protokollPfad) return { ok: false, grund: 'Kein Protokoll in der Entwicklung (Ausgabe in der Konsole).' };
    const fehler = await shell.openPath(protokollPfad);
    return fehler === '' ? { ok: true } : { ok: false, grund: fehler };
  });

  fenster.on('closed', () => {
    if (!abgeschlossen) beenden();
  });

  const bereit = new Promise((resolve, reject) => {
    fenster.once('ready-to-show', () => {
      fenster.show();
      resolve();
    });
    fenster.webContents.once('did-fail-load', (_e, code, beschreibung) => {
      reject(new Error(`Startfenster konnte nicht geladen werden (${code}): ${beschreibung}`));
    });
  });
  fenster.loadFile(path.join(__dirname, 'start-fenster.html'), {
    query: { version, protokoll: protokollPfad || '' },
  });

  /** Nur senden, solange das Fenster lebt */
  function senden(kanal, daten) {
    if (!fenster.isDestroyed()) fenster.webContents.send(kanal, daten);
  }

  return {
    bereit,
    schritt: (meldung) => senden(KANAL.schritt, meldung),
    fehler: (f) => {
      senden(KANAL.fehler, f);
      if (!fenster.isDestroyed()) {
        fenster.setTitle('Knowledge Scout kann nicht starten');
        fenster.focus();
      }
    },
    schliessen: () => {
      abgeschlossen = true;
      if (!fenster.isDestroyed()) fenster.close();
    },
  };
}

module.exports = { zeigeStartfenster, KANAL };
