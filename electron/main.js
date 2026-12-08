/**
 * @fileoverview Electron Main Process - Knowledge Scout Desktop App
 *
 * Startet den Next.js Standalone-Server im Electron Main Process
 * mittels next-electron-rsc. In Development wird der Dev-Server
 * automatisch gestartet, in Production werden HTTP-Requests
 * über ein Protocol-Intercept intern an Next.js weitergeleitet.
 * Start (Welle L7): Startfenster zuerst, danach Migrationen, Next.js-Handler
 * und Hauptfenster (electron/start-ablauf.js). Die Schema-Rechte, die
 * createHandler() vor app.ready braucht, setzt electron/schema-vorab.js vorab.
 *
 * @see https://github.com/kirill-konshin/next-electron-rsc
 */

const { app, BrowserWindow, protocol, dialog, Menu, ipcMain, clipboard, safeStorage, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');
const { autoUpdater } = require('electron-updater');

// Windows-Terminal auf UTF-8 setzen, damit Next.js-Logs korrekt angezeigt werden
if (process.platform === 'win32') {
  try { execSync('chcp 65001', { stdio: 'ignore' }); } catch { /* ignore */ }
}

// Sauberes Beenden bei Prozess-Signalen
process.on('SIGTERM', () => process.exit(0));
process.on('SIGINT', () => process.exit(0));

// app.isPackaged ist true wenn die App via electron-builder paketiert wurde
const dev = !app.isPackaged;

// File-Logging: In Production werden alle console-Ausgaben in eine Log-Datei
// geschrieben, da die GUI-App auf Windows kein Terminal-Output hat.
/** Log-Datei der paketierten App (fuer Fehlerdialoge) */
let prodLogPath = '';
if (!dev) {
  const logDir = path.join(app.getPath('userData'), 'logs');
  if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
  const logPath = path.join(logDir, 'main.log');
  prodLogPath = logPath;
  // Log-Datei rotieren (max 2 MB)
  try {
    const stats = fs.statSync(logPath);
    if (stats.size > 2 * 1024 * 1024) {
      fs.renameSync(logPath, logPath + '.old');
    }
  } catch { /* Datei existiert noch nicht */ }
  const logStream = fs.createWriteStream(logPath, { flags: 'a' });
  logStream.write(`\n--- App Start: ${new Date().toISOString()} ---\n`);
  const origLog = console.log;
  const origError = console.error;
  const origWarn = console.warn;
  const origInfo = console.info;
  const origDebug = console.debug;
  const logFn = (prefix, orig, ...args) => {
    const msg = `[${new Date().toISOString()}] ${prefix} ${args.map(a => typeof a === 'string' ? a : JSON.stringify(a)).join(' ')}\n`;
    logStream.write(msg);
    orig.apply(console, args);
  };
  console.log = (...args) => logFn('LOG', origLog, ...args);
  console.info = (...args) => logFn('LOG', origInfo, ...args);
  console.error = (...args) => logFn('ERR', origError, ...args);
  console.warn = (...args) => logFn('WRN', origWarn, ...args);
  console.debug = (...args) => logFn('DBG', origDebug, ...args);
  // Unhandled errors ebenfalls loggen
  process.on('uncaughtException', (err) => {
    logFn('FATAL', origError, 'Uncaught Exception:', err.stack || err.message);
  });
  process.on('unhandledRejection', (reason) => {
    logFn('FATAL', origError, 'Unhandled Rejection:', reason?.stack || reason);
  });
  console.log('Log-Datei:', logPath);
}
const appPath = app.getAppPath();
const PROD_PORT = 3000;

// Start der App (Welle O3), an EINER Stelle: electron/start-umgebung.js.
// Paketiert: lokaler Modus ohne Anmeldung, Datenbank (PGlite) und Medien im
// Datenordner der App, kein Einrichtungsfenster, keine Server-Zugangsdaten.
// Der Installer bringt nur electron/public.env (NEXT_PUBLIC_*) mit.
// Development: Werte aus der .env im Projektordner (wie Next.js).
const { readPublicEnv, publicEnvPath, applyEnv } = require('./desktop-config');
const startUmgebung = require('./start-umgebung');
const datenbankStart = require('./datenbank-start');
const { registriereSchemaVorab } = require('./schema-vorab');
const { registriereGeraeteBruecke } = require('./geraete-bruecke');
const { zeigeStartfenster } = require('./start-fenster');
const { fuehreStartAus } = require('./start-ablauf');

/** @type {Error | null} Fehler der Umgebung; die App meldet ihn nach app.ready */
let umgebungsFehler = null;
try {
  if (dev) {
    const r = startUmgebung.setzeEntwicklungsUmgebung({
      env: process.env, projectDir: process.cwd(), userDataDir: app.getPath('userData'),
    });
    console.log('[Config] Development, Werte aus', r.envDatei || '(keiner .env)', '— Worker-Pool:', r.pool);
  } else {
    applyEnv(process.env, readPublicEnv(publicEnvPath(__dirname)));
    const r = startUmgebung.setzeLokaleUmgebung({ env: process.env, userDataDir: app.getPath('userData') });
    // App-Ordner fuer Dateien aus public/ (Docs, Footer-Texte, PDF-Worker): der
    // Arbeitsordner ist hier der Installationsordner (src/lib/app-verzeichnis.ts)
    process.env.KS_APP_DIR = appPath;
    console.log('[Config] Lokaler Modus, Datenordner:', r.ordner.daten, '— Worker-Pool:', r.pool);
  }
} catch (err) {
  umgebungsFehler = err instanceof Error ? err : new Error(String(err));
  console.error('[Config]', umgebungsFehler.message);
}

// Welle L7 (Regel 6): Nichts davon laeuft beim Laden dieser Datei. Erst steht
// das Startfenster, dann spielt der Start die Migrationen ein und legt danach
// den Next.js-Server an (prepare() startet den Jobs-Worker, der sofort
// Tabellen liest). Ablauf und Fehlermeldung: electron/start-ablauf.js.
async function bereiteDatenbankVor() {
  if (!startUmgebung.brauchtMigrationen(process.env)) {
    console.log('[Datenbank] KS_DB_MODE ohne Migrationen auf dem Geraet');
    return;
  }
  try {
    await datenbankStart.spieleMigrationenEin({
      databaseUrl: process.env.DATABASE_URL,
      migrationsOrdner: path.join(dev ? process.cwd() : appPath, 'drizzle'),
      log: (msg) => console.log(msg),
    });
  } catch (err) {
    console.error('[Datenbank] Vorbereitung gescheitert:', err instanceof Error ? err.stack : err);
    throw new Error(datenbankStart.fehlerGrund(err));
  }
}

/** Wo die Einzelheiten stehen, fuer Fehlerdialoge */
function logHinweis() {
  return dev ? 'Einzelheiten stehen in der Konsole.' : `Einzelheiten stehen in ${prodLogPath}.`;
}

/** Erst nach erfolgreichem Start darf ein Hauptfenster (neu) entstehen */
let startBereit = false;
let mainWindow = null;
/** Eigenes Fenster: Umgebungsvariablen (maskiert / optional einblendbar) */
let envConfigWindow = null;
let stopIntercept = null;
let appLocalhostUrl = null;

/** AbortController für laufenden Teams-Stream-Relay (IPC cancel) */
const streamRelayState = { abortController: null };

const { buildEnvDebugRows } = require('./env-debug-snapshot');

/**
 * Hilfe-Menü: Konfigurationsübersicht (nicht der native Dialog — dort kein Auge/Toggle).
 * @param {import('electron').BrowserWindow | null} parentWindow
 */
function openEnvConfigWindow(parentWindow) {
  if (envConfigWindow && !envConfigWindow.isDestroyed()) {
    envConfigWindow.focus();
    return;
  }
  const parent =
    parentWindow && !parentWindow.isDestroyed() ? parentWindow : undefined;
  envConfigWindow = new BrowserWindow({
    width: 780,
    height: 620,
    parent,
    title: 'Konfiguration',
    show: true,
    webPreferences: {
      preload: path.join(__dirname, 'env-viewer-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  envConfigWindow.loadFile(path.join(__dirname, 'env-config-window.html'));
  envConfigWindow.on('closed', () => {
    envConfigWindow = null;
  });
}

/**
 * Headers für net.fetch normalisieren (Plain-Objekt oder Fetch-Headers).
 * @param {HeadersInit|undefined} h
 * @returns {Record<string, string>}
 */
function normalizeFetchHeaders(h) {
  if (!h) return {};
  if (typeof Headers !== 'undefined' && h instanceof Headers) {
    const o = {};
    h.forEach((v, k) => {
      o[k] = v;
    });
    return o;
  }
  if (typeof h === 'object' && !Array.isArray(h)) {
    return { ...h };
  }
  return {};
}

/**
 * Löscht OAuth-relevante Cookies (Google, Clerk), damit beim nächsten
 * Login der Account-Picker angezeigt wird statt den letzten Account
 * automatisch zu verwenden.
 */
async function clearAuthCookies(session) {
  const authDomains = [
    '.google.com',
    '.accounts.google.com',
    'accounts.google.com',
    '.googleapis.com',
    '.clerk.accounts.dev',
    '.clerk.dev',
    '.clerk.com',
  ];
  try {
    const allCookies = await session.cookies.get({});
    let removed = 0;
    for (const cookie of allCookies) {
      const matchesDomain = authDomains.some(d =>
        cookie.domain === d || cookie.domain?.endsWith(d)
      );
      if (matchesDomain) {
        const protocol = cookie.secure ? 'https' : 'http';
        const domain = cookie.domain?.startsWith('.') ? cookie.domain.slice(1) : cookie.domain;
        const url = `${protocol}://${domain}${cookie.path || '/'}`;
        await session.cookies.remove(url, cookie.name);
        removed++;
      }
    }
    console.log(`[Auth] ${removed} Auth-Cookies gelöscht`);
  } catch (err) {
    console.error('[Auth] Fehler beim Löschen der Cookies:', err.message);
  }
}

// In Production: protocol.handle wrappen, damit http://localhost/ (ohne Port)
// automatisch auf http://localhost:3000/ normalisiert wird.
// Clerk und andere Middleware erzeugen Redirect-URLs ohne expliziten Port,
// was den URL-Vergleich in next-electron-rsc bricht.
if (!dev) {
  const originalHandle = protocol.handle.bind(protocol);
  protocol.handle = function (scheme, handler) {
    if (scheme === 'http') {
      return originalHandle(scheme, (request) => {
        const url = new URL(request.url);
        let rewritten = false;

        // 127.0.0.1 -> localhost umschreiben: getSelfBaseUrl() liefert 127.0.0.1,
        // aber next-electron-rsc's Interceptor akzeptiert nur localhost
        if (url.hostname === '127.0.0.1') {
          url.hostname = 'localhost';
          rewritten = true;
        }

        // localhost ohne Port -> Port ergaenzen (Clerk-Redirects lassen Port weg)
        if (url.hostname === 'localhost' && !url.port) {
          url.port = String(PROD_PORT);
          rewritten = true;
        }

        if (rewritten) {
          return handler(new Request(url.toString(), request));
        }
        return handler(request);
      });
    }
    return originalHandle(scheme, handler);
  };
}

// FETCH-BRIDGE: In Production nutzt next-electron-rsc protocol.handle() statt
// eines echten HTTP-Servers. Node.js fetch() (aus Worker, LocalStorageProvider etc.)
// macht aber echte TCP-Verbindungen und erreicht den Protocol-Handler nicht.
// Lösung: globalThis.fetch für localhost-Requests durch Electrons net.fetch()
// ersetzen, das den protocol.handle()-Interceptor durchläuft.
if (!dev) {
  const { net } = require('electron');
  const _originalFetch = globalThis.fetch;
  globalThis.fetch = function electronFetchBridge(input, init) {
    let url;
    if (typeof input === 'string') url = input;
    else if (input instanceof URL) url = input.toString();
    else if (input && typeof input === 'object' && 'url' in input) url = input.url;

    const isLocalhost = url && (
      url.startsWith(`http://localhost:${PROD_PORT}`) ||
      url.startsWith(`http://localhost/`) ||
      url.startsWith(`http://127.0.0.1:${PROD_PORT}`)
    );

    if (isLocalhost) {
      // 127.0.0.1 -> localhost normalisieren: next-electron-rsc's protocol handler
      // und Session-Cookies erwarten localhost, nicht 127.0.0.1
      if (url && url.includes('127.0.0.1')) {
        const normalized = url.replace(`http://127.0.0.1:${PROD_PORT}`, `http://localhost:${PROD_PORT}`);
        if (typeof input === 'string') {
          return net.fetch(normalized, init);
        }
        return net.fetch(new Request(normalized, input), init);
      }
      return net.fetch(input, init);
    }
    return _originalFetch.call(globalThis, input, init);
  };
  console.log('[FetchBridge] localhost-Requests werden über Electron net.fetch geleitet');
}

// createHandler bereitet Next.js vor (prepare() startet den Jobs-Worker) und darf
// darum erst nach den Migrationen laufen, also womoeglich nach app.ready. Die
// Schema-Rechte, die createHandler vor app.ready setzen muss, registriert
// schema-vorab.js deshalb jetzt schon (nur paketiert; Development nutzt einen
// echten Port). Ist die Vorbereitung gescheitert, wird Next.js nie vorbereitet.
if (!dev) registriereSchemaVorab(protocol);

// Welle O4: verschluesselte Ablage und Anmelde-Fenster fuer „Mit einer
// Web-Instanz verbinden“. Der Next-Server laeuft in diesem Prozess und findet
// die Bruecke unter globalThis (src/lib/verbindung/geraete-bruecke.ts).
registriereGeraeteBruecke({
  safeStorage,
  BrowserWindow,
  dialog,
  userDataDir: app.getPath('userData'),
  elternFenster: () => mainWindow,
});
/** @type {Promise<{ createInterceptor: Function, localhostUrl: string }> | null} */
let handlerPromise = null;
/** Legt den Next.js-Handler einmal an, erst nach den Migrationen (Welle L7). */
function holeHandler() {
  if (handlerPromise === null) {
    handlerPromise = import('next-electron-rsc').then(({ createHandler }) =>
      createHandler({
        dev,
        dir: appPath,
        protocol,
        port: dev ? 3000 : PROD_PORT,
        debug: dev,
      })
    );
  }
  return handlerPromise;
}

async function createWindow() {
  console.log('[Window] createWindow() gestartet');
  const { createInterceptor, localhostUrl } = await holeHandler();
  appLocalhostUrl = localhostUrl;
  console.log('[Window] Handler bereit, localhostUrl:', localhostUrl);

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    // Fenster erst nach erfolgreichem Laden sichtbar machen
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Fenster anzeigen sobald Renderer bereit ist (verhindert weisses Flackern).
  // Bis dahin steht das Startfenster (Welle L7); der Start wartet auf dieses Bild.
  const fenster = mainWindow;
  const gezeigt = new Promise((resolve) => {
    fenster.once('ready-to-show', () => {
      console.log('[Window] ready-to-show Event empfangen');
      fenster.show();
      resolve();
    });
  });

  // Auth-Session löschen wenn Clerk-Logout erkannt wird.
  // Ohne das speichert Electrons Session die Google-OAuth-Cookies und Google
  // zeigt beim nächsten Login keinen Account-Picker mehr.
  mainWindow.webContents.on('did-navigate', async (_event, url) => {
    try {
      const parsed = new URL(url);
      const isSignOut = parsed.pathname.includes('/sign-out') || parsed.pathname.includes('/sign-in');
      if (isSignOut) {
        console.log('[Auth] Clerk Sign-Out/Sign-In erkannt, lösche Auth-Cookies...');
        await clearAuthCookies(mainWindow.webContents.session);
      }
    } catch { /* URL-Parse-Fehler ignorieren */ }
  });

  // Renderer-Fehler loggen (Console-Ausgaben und Crashes)
  // Scheitert die ERSTE Seite, meldet das loadURL unten im Startfenster; spaetere
  // Ladefehler zeigt das bereits sichtbare Fenster selbst.
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
    console.error('[Window] did-fail-load:', { errorCode, errorDescription, validatedURL });
  });
  mainWindow.webContents.on('render-process-gone', (event, details) => {
    console.error('[Window] render-process-gone:', details);
  });
  mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
    if (level >= 2) { // Nur Warnungen (2) und Fehler (3) loggen
      console.log(`[Renderer ${level === 3 ? 'ERR' : 'WRN'}] ${message} (${sourceId}:${line})`);
    }
  });

  // Dev: wartet bis der Next.js Dev-Server bereit ist.
  // Prod: aktiviert den Protocol-Interceptor (kein offener Port).
  stopIntercept = await createInterceptor({
    session: mainWindow.webContents.session,
  });
  console.log('[Window] Interceptor erstellt');

  mainWindow.on('closed', () => {
    mainWindow = null;
    stopIntercept?.();
    stopIntercept = null;
  });

  // URL laden (in Dev: http://localhost:3000, in Prod: interne Protocol-URL)
  console.log('[Window] Lade URL:', localhostUrl + '/');
  try {
    await mainWindow.loadURL(localhostUrl + '/');
    console.log('[Window] URL erfolgreich geladen');
  } catch (err) {
    // ERR_ABORTED: Eine neuere Navigation (Weiterleitung) hat die erste abgeloest
    // und laedt weiter; das ist kein Fehler. Alles andere: kein leeres Fenster.
    if (err && err.code === 'ERR_ABORTED') {
      console.log('[Window] Erste Navigation abgeloest:', err.message);
    } else {
      console.error('[Window] loadURL fehlgeschlagen:', err && err.message);
      fenster.destroy();
      throw new Error(`Die erste Seite (${localhostUrl}/) liess sich nicht laden: ${err && err.message ? err.message : String(err)}`);
    }
  }

  // Anwendungs-Menü mit Versionsinformation erstellen
  const appVersion = app.getVersion();
  const menuTemplate = [
    {
      label: 'Datei',
      submenu: [
        // Nur mit Anmeldung (Clerk, Development gegen einen Server); lokal gibt es kein Konto.
        ...(process.env.KS_AUTH_MODE === 'clerk' ? [{
          label: 'Account wechseln',
          click: async () => {
            await clearAuthCookies(mainWindow.webContents.session);
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'Account wechseln',
              message: 'Auth-Session wurde gelöscht.',
              detail: 'Beim nächsten Login wird der Google Account-Picker angezeigt.',
              buttons: ['OK'],
            });
            mainWindow.loadURL(appLocalhostUrl + '/');
          },
        }, { type: 'separator' }] : []),
        { role: 'quit', label: 'Beenden' },
      ],
    },
    {
      label: 'Bearbeiten',
      submenu: [
        { role: 'undo', label: 'Rückgängig' },
        { role: 'redo', label: 'Wiederholen' },
        { type: 'separator' },
        { role: 'cut', label: 'Ausschneiden' },
        { role: 'copy', label: 'Kopieren' },
        { role: 'paste', label: 'Einfügen' },
        { role: 'selectAll', label: 'Alles auswählen' },
      ],
    },
    {
      label: 'Ansicht',
      submenu: [
        { role: 'reload', label: 'Neu laden' },
        { role: 'forceReload', label: 'Erzwungenes Neu laden' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Standardgröße' },
        { role: 'zoomIn', label: 'Vergrößern' },
        { role: 'zoomOut', label: 'Verkleinern' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Vollbild' },
      ],
    },
    {
      label: 'Fenster',
      submenu: [
        { role: 'minimize', label: 'Minimieren' },
        { role: 'close', label: 'Schließen' },
      ],
    },
    {
      label: 'Hilfe',
      submenu: [
        {
          label: `Version ${appVersion}`,
          enabled: false,
        },
        { type: 'separator' },
        {
          label: 'Über Knowledge Scout',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'Über Knowledge Scout',
              message: `Knowledge Scout v${appVersion}`,
              detail: [
                `Version: ${appVersion}`,
                `Electron: ${process.versions.electron}`,
                `Node.js: ${process.versions.node}`,
                `Chrome: ${process.versions.chrome}`,
                '',
                '© bCommonsLAB',
              ].join('\n'),
              buttons: ['OK'],
            });
          },
        },
        {
          label: 'Konfiguration…',
          click: () => {
            openEnvConfigWindow(mainWindow);
          },
        },
        { type: 'separator' },
        {
          label: 'Nach Updates suchen...',
          click: () => {
            if (dev) {
              dialog.showMessageBox(mainWindow, {
                type: 'info',
                title: 'Updates',
                message: 'Update-Prüfung ist im Development-Modus deaktiviert.',
                buttons: ['OK'],
              });
              return;
            }
            autoUpdater.manualCheck = true;
            autoUpdater.checkForUpdates().catch((err) => {
              console.log('[AutoUpdater] Manueller Check fehlgeschlagen:', err.message);
              dialog.showMessageBox(mainWindow, {
                type: 'error',
                title: 'Update-Fehler',
                message: 'Update-Prüfung fehlgeschlagen.',
                detail: err.message,
                buttons: ['OK'],
              });
            });
          },
        },
      ],
    },
  ];

  // Im Dev-Modus: DevTools-Eintrag in Ansicht hinzufügen
  if (dev) {
    const viewMenu = menuTemplate.find(m => m.label === 'Ansicht');
    viewMenu.submenu.push(
      { type: 'separator' },
      { role: 'toggleDevTools', label: 'Entwicklertools' },
    );
  }

  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate));

  // DevTools im Development-Modus automatisch oeffnen
  if (dev) {
    mainWindow.webContents.openDevTools();
  }

  await gezeigt;
}

/**
 * Auto-Update-Pruefung via GitHub Releases.
 * Nur im Production-Modus aktiv (nicht im Dev).
 */
function initAutoUpdater() {
  if (dev) return;

  const currentVersion = app.getVersion();
  console.log(`[AutoUpdater] Initialisiert – installierte Version: ${currentVersion}`);

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  // Flag um manuelle vs. automatische Prüfung zu unterscheiden.
  // Wird als Eigenschaft auf autoUpdater gesetzt, damit der Menü-Handler
  // aus createWindow() darauf zugreifen kann.
  autoUpdater.manualCheck = false;

  autoUpdater.on('checking-for-update', () => {
    console.log('[AutoUpdater] Suche nach Updates...');
  });

  autoUpdater.on('update-not-available', (info) => {
    console.log('[AutoUpdater] Kein Update verfuegbar. Aktuelle Version:', currentVersion,
      '– Remote-Version:', info?.version || 'unbekannt');
    if (autoUpdater.manualCheck) {
      autoUpdater.manualCheck = false;
      dialog.showMessageBox(mainWindow, {
        type: 'info',
        title: 'Kein Update verfügbar',
        message: 'Sie verwenden bereits die neueste Version.',
        detail: `Aktuelle Version: ${currentVersion}`,
        buttons: ['OK'],
      });
    }
  });

  autoUpdater.on('update-available', (info) => {
    autoUpdater.manualCheck = false;
    console.log('[AutoUpdater] Neue Version verfuegbar:', info.version,
      '(aktuell:', currentVersion + ')');
    dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: 'Update verfuegbar',
      message: `Eine neue Version (${info.version}) ist verfuegbar.`,
      detail: 'Moechten Sie das Update jetzt herunterladen?',
      buttons: ['Jetzt herunterladen', 'Spaeter'],
      defaultId: 0,
      cancelId: 1,
    }).then(({ response }) => {
      if (response === 0) {
        console.log('[AutoUpdater] Download gestartet durch Benutzer');
        autoUpdater.downloadUpdate();
      } else {
        console.log('[AutoUpdater] Download vom Benutzer verschoben');
      }
    });
  });

  autoUpdater.on('download-progress', (progress) => {
    console.log(`[AutoUpdater] Download: ${Math.round(progress.percent)}%`
      + ` (${Math.round(progress.transferred / 1024 / 1024)}MB`
      + ` / ${Math.round(progress.total / 1024 / 1024)}MB)`);
  });

  autoUpdater.on('update-downloaded', (info) => {
    console.log('[AutoUpdater] Update heruntergeladen:', info.version);
    dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: 'Update bereit',
      message: `Version ${info.version} wurde heruntergeladen.`,
      detail: 'Die App wird jetzt neu gestartet, um das Update zu installieren.',
      buttons: ['Jetzt neu starten', 'Spaeter'],
      defaultId: 0,
      cancelId: 1,
    }).then(({ response }) => {
      if (response === 0) {
        autoUpdater.quitAndInstall();
      }
    });
  });

  autoUpdater.on('error', (err) => {
    console.log('[AutoUpdater] Fehler:', err.message);
    if (err.stack) {
      console.log('[AutoUpdater] Stack:', err.stack);
    }
  });

  // Automatische Prüfung 5 Sekunden nach App-Start
  setTimeout(() => {
    console.log('[AutoUpdater] Starte automatischen Update-Check...');
    autoUpdater.checkForUpdates()
      .then((result) => {
        console.log('[AutoUpdater] Check abgeschlossen.',
          'Update-Info:', result?.updateInfo?.version || 'keine');
      })
      .catch((err) => {
        console.log('[AutoUpdater] Check fehlgeschlagen:', err.message);
      });
  }, 5000);
}

app.on('ready', async () => {
  // IPC-Handler für Version-Abfrage aus dem Renderer-Prozess
  ipcMain.handle('get-app-version', () => app.getVersion());

  /**
   * Konfigurations-Fenster: Tabellenzeilen (maskiert oder nach Toggle im Klartext).
   * Klartext ist nur lokal sinnvoll — dieselben Werte stehen in der .env auf der Platte.
   */
  ipcMain.handle('env-config:get-rows', (_evt, opts) => {
    const revealAll = !!(opts && opts.revealAll);
    const revealKeys =
      opts && Array.isArray(opts.revealKeys) ? opts.revealKeys : [];
    const rows = buildEnvDebugRows(process.env, { revealAll, revealKeys });
    return {
      meta: {
        dev,
        electronVersion: process.versions.electron,
        nodeVersion: process.versions.node,
        configPath: dev ? path.join(process.cwd(), '.env') : startUmgebung.datenOrdnerFuer(app.getPath('userData')).daten,
      },
      rows,
    };
  });

  ipcMain.handle('env-config:copy-text', (_evt, text) => {
    if (typeof text !== 'string') {
      return { ok: false };
    }
    clipboard.writeText(text);
    return { ok: true };
  });

  /**
   * Teams-Video-Relay: Graph-Download (MSAL) + Chunk-Upload zu /api/stream-ingest (Clerk-Cookies).
   */
  ipcMain.handle('stream-relay:cancel', () => {
    if (streamRelayState.abortController) {
      streamRelayState.abortController.abort();
    }
    return { ok: true };
  });

  ipcMain.handle('stream-relay:start', async (event, opts) => {
    if (!opts || typeof opts.streamUrl !== 'string' || !opts.streamUrl.trim()) {
      return { ok: false, error: 'streamUrl fehlt oder ist leer' };
    }

    streamRelayState.abortController = new AbortController();
    const { shell, net } = require('electron');
    const { createMsalStreamRelayAuth } = require('./msal-auth');
    const { relayStreamToIngest } = require('./stream-relay');

    /**
     * Clerk-Session an Next.js weiterreichen (localhost).
     * @param {string} url
     * @param {RequestInit} [init]
     */
    async function cookieFetch(url, init = {}) {
      if (!mainWindow || mainWindow.isDestroyed()) {
        throw new Error(
          'stream_relay_no_window: Kein Browserfenster für Cookie-Weiterleitung (Clerk)'
        );
      }
      const targetUrl = new URL(url);
      const origin = `${targetUrl.protocol}//${targetUrl.host}`;
      const cookieList = await mainWindow.webContents.session.cookies.get({ url: origin + '/' });
      const cookieHeader = cookieList.map((c) => `${c.name}=${c.value}`).join('; ');
      const baseHeaders = normalizeFetchHeaders(init.headers);
      const headers = { ...baseHeaders };
      if (cookieHeader) {
        headers.Cookie = cookieHeader;
      }
      return net.fetch(url, { ...init, headers });
    }

    const baseUrl =
      (appLocalhostUrl || `http://localhost:${dev ? 3000 : PROD_PORT}`).replace(/\/$/, '');

    try {
      const msal = createMsalStreamRelayAuth({
        userDataPath: app.getPath('userData'),
        openBrowser: (authUrl) => shell.openExternal(authUrl),
      });

      const result = await relayStreamToIngest({
        streamUrl: opts.streamUrl.trim(),
        acquireToken: () => msal.acquireTokenForGraph(),
        baseUrl,
        cookieFetch,
        signal: streamRelayState.abortController.signal,
        onProgress: (p) => {
          try {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('stream-relay:progress', p);
            }
          } catch {
            /* Fenster geschlossen */
          }
        },
        targetLanguage: typeof opts.targetLanguage === 'string' ? opts.targetLanguage : undefined,
        sourceLanguage: typeof opts.sourceLanguage === 'string' ? opts.sourceLanguage : undefined,
        fileName: typeof opts.fileName === 'string' ? opts.fileName : undefined,
      });

      return { ok: true, data: result };
    } catch (e) {
      const msg = e && e.message ? e.message : String(e);
      console.error('[stream-relay]', msg);
      return { ok: false, error: msg };
    } finally {
      streamRelayState.abortController = null;
    }
  });

  // Welle L7: Erst das Startfenster (erstes Bild), dann Umgebung, Datenbank,
  // Server und Oberflaeche. Scheitert ein Schritt, bleibt das Startfenster mit
  // Grund und Protokoll stehen; „Beenden" schliesst die App.
  try {
    const startfenster = zeigeStartfenster({
      BrowserWindow, ipcMain, shell,
      beenden: () => app.quit(),
      protokollPfad: prodLogPath,
      version: app.getVersion(),
    });
    const ergebnis = await fuehreStartAus({
      startfenster,
      hinweis: logHinweis(),
      log: (msg) => console.log(msg),
      schritte: [
        {
          meldung: 'Einstellungen werden geprüft …',
          fehlerTitel: 'Die Einstellungen der App passen nicht zusammen',
          ausfuehren: () => { if (umgebungsFehler) throw umgebungsFehler; },
        },
        {
          meldung: 'Datenbank wird vorbereitet …',
          fehlerTitel: 'Die Datenbank auf diesem Gerät konnte nicht vorbereitet werden',
          ausfuehren: bereiteDatenbankVor,
        },
        {
          meldung: 'Anwendung wird gestartet …',
          fehlerTitel: 'Die Anwendung konnte nicht gestartet werden',
          ausfuehren: async () => { await holeHandler(); },
        },
        {
          meldung: 'Oberfläche wird geladen …',
          fehlerTitel: 'Die Oberfläche konnte nicht geladen werden',
          ausfuehren: createWindow,
        },
      ],
    });
    if (!ergebnis.ok) return;
  } catch (err) {
    // Nur wenn selbst das Startfenster nicht erscheint: letzter Ausweg Dialog.
    console.error('[Start] Startfenster gescheitert:', err instanceof Error ? err.stack : err);
    dialog.showErrorBox('Knowledge Scout kann nicht starten', `${err instanceof Error ? err.message : String(err)}\n\n${logHinweis()}`);
    app.quit();
    return;
  }
  startBereit = true;
  initAutoUpdater();
});

app.on('window-all-closed', () => {
  app.quit();
});

// macOS: Fenster neu erstellen wenn Dock-Icon geklickt wird
app.on('activate', () => {
  if (!startBereit) return;
  if (BrowserWindow.getAllWindows().length === 0 && !mainWindow) {
    createWindow();
  }
});
