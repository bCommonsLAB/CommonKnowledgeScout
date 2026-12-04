/**
 * @fileoverview Startprüfung der Desktop-App: Konfiguration laden und entscheiden,
 * ob das Hauptfenster oder das Einrichtungsfenster erscheint.
 *
 * Läuft VOR app.ready (main.js muss vorher wissen, ob es den Next.js-Handler
 * überhaupt anlegt). Nur die paketierte App prüft; in Development liest Next.js
 * die .env im Projektordner selbst.
 *
 * @see electron/desktop-config.js
 */
const { loadDesktopConfig } = require('./desktop-config');
const { openSetupWindow } = require('./setup-window-main');

/**
 * @param {{ app: import('electron').App, dev: boolean, env: NodeJS.ProcessEnv }} opts
 */
function initDesktopStartup({ app, dev, env }) {
  /** @type {{ configPath: string, missingKeys: string[], externalKeys: string[] } | null} */
  let config = null;
  /** Paket kaputt (public.env fehlt oder enthält Fremdes) — App startet nicht */
  let error = null;

  if (!dev) {
    try {
      config = loadDesktopConfig({ appDir: __dirname, userDataDir: app.getPath('userData'), env });
      if (config.missingKeys.length > 0) {
        console.error('[Config] Einrichtung unvollständig, es fehlen:',
          config.missingKeys.join(', '), '— Datei:', config.configPath);
      } else {
        console.log('[Config] Konfiguration geladen:', config.configPath);
      }
    } catch (err) {
      error = err instanceof Error ? err : new Error(String(err));
      console.error('[Config]', error.message);
    }
  }

  return {
    /** Pfad der Konfigurationsdatei; leer in Development */
    configPath: config ? config.configPath : '',
    /** Ob „Einrichtung ändern…" angeboten wird (nur paketierte App) */
    canEdit: !!config,
    /** @type {Error | null} */
    error,
    /** Ohne Einrichtung kann die App nicht starten */
    needsSetup: () => !!config && config.missingKeys.length > 0,
    /** Ob der Next.js-Server vorbereitet werden darf */
    canStartServer: () => !error && !(config && config.missingKeys.length > 0),
    /**
     * @param {'missing' | 'edit'} mode
     * @param {import('electron').BrowserWindow | null} parent
     */
    showSetupWindow: (mode, parent) => {
      if (!config) throw new Error('Einrichtungsfenster gibt es nur in der paketierten App');
      return openSetupWindow({
        parent,
        mode,
        configPath: config.configPath,
        userDataDir: app.getPath('userData'),
        externalKeys: config.externalKeys,
      });
    },
  };
}

module.exports = { initDesktopStartup };
