/**
 * @fileoverview Einrichtungsfenster der Desktop-App (Main-Prozess-Seite)
 *
 * Fragt die Zugangsdaten ab, die nicht im Installer stehen dürfen, und schreibt
 * sie in die `.env` im userData-Ordner. Zwei Anlässe:
 * - `missing`: Beim Start fehlt etwas — statt des Hauptfensters erscheint nur
 *   dieses Fenster. Schließen beendet die App.
 * - `edit`: Hilfe → Einrichtung ändern…
 * Nach dem Speichern startet die App neu, damit Next.js die Werte von Anfang an sieht.
 *
 * @see electron/setup-logic.js — Prüfen und Speichern
 * @see electron/desktop-config.js
 */
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { readEnvFile } = require('./env-file');
const { buildSetupState, validateAndSave } = require('./setup-logic');

/** @type {BrowserWindow | null} */
let setupWindow = null;

/** @type {import('./setup-logic').SetupContext} */
let context = { mode: 'missing', configPath: '', userDataDir: '', externalKeys: [] };

/** @param {Record<string, unknown>} values */
function saveAndLog(values) {
  const result = validateAndSave(context, values);
  if (result.ok) {
    console.log('[Setup] Konfiguration gespeichert:', context.configPath,
      '— Schlüssel:', result.savedKeys.join(', '));
  } else {
    console.warn('[Setup] Nicht gespeichert, Fehler bei:', Object.keys(result.errors).join(', '));
  }
  return result;
}

/** Einmal beim App-Start registrieren (vor dem ersten Öffnen des Fensters). */
function registerSetupIpc() {
  ipcMain.handle('setup:get-state', () => buildSetupState(context));

  ipcMain.handle('setup:save', (_evt, values) => {
    if (!values || typeof values !== 'object') {
      return { ok: false, errors: { _file: 'Keine Werte übergeben.' } };
    }
    return saveAndLog(values);
  });

  ipcMain.handle('setup:import-file', async () => {
    const result = await dialog.showOpenDialog(setupWindow ?? undefined, {
      title: 'Konfigurationsdatei laden',
      properties: ['openFile', 'showHiddenFiles'],
    });
    if (result.canceled || result.filePaths.length === 0) return { ok: false, canceled: true };
    let values;
    try {
      values = readEnvFile(result.filePaths[0]);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, errors: { _file: `Datei nicht lesbar: ${message}` } };
    }
    return saveAndLog(values);
  });

  ipcMain.handle('setup:open-folder', async () => {
    fs.mkdirSync(context.userDataDir, { recursive: true });
    const error = await shell.openPath(context.userDataDir);
    return error ? { ok: false, error } : { ok: true };
  });

  ipcMain.handle('setup:restart', () => {
    app.relaunch();
    app.exit(0);
  });

  ipcMain.handle('setup:close', () => {
    if (setupWindow && !setupWindow.isDestroyed()) setupWindow.close();
  });
}

/**
 * @param {import('./setup-logic').SetupContext & { parent?: BrowserWindow | null }} opts
 */
function openSetupWindow(opts) {
  context = {
    mode: opts.mode,
    configPath: opts.configPath,
    userDataDir: opts.userDataDir,
    externalKeys: opts.externalKeys,
  };
  if (setupWindow && !setupWindow.isDestroyed()) {
    setupWindow.focus();
    return setupWindow;
  }
  const parent = opts.parent && !opts.parent.isDestroyed() ? opts.parent : undefined;
  setupWindow = new BrowserWindow({
    width: 660,
    height: 760,
    parent,
    modal: !!parent,
    title: 'Knowledge Scout einrichten',
    show: true,
    webPreferences: {
      preload: path.join(__dirname, 'setup-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  setupWindow.setMenuBarVisibility(false);
  setupWindow.loadFile(path.join(__dirname, 'setup-window.html'));
  setupWindow.on('closed', () => {
    setupWindow = null;
  });
  return setupWindow;
}

module.exports = { registerSetupIpc, openSetupWindow };
