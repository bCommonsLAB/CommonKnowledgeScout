/**
 * @fileoverview Preload des Startfensters (Welle L7)
 *
 * Laeuft in der Sandbox: Hier ist nur `electron` ladbar, darum stehen die
 * Kanalnamen ausgeschrieben. Sie muessen zu `KANAL` in `start-fenster.js`
 * passen; der Test `tests/unit/electron/start-fenster.test.ts` vergleicht beide.
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ksStart', {
  /** @param {(meldung: string) => void} rueckruf */
  aufSchritt: (rueckruf) => ipcRenderer.on('start:schritt', (_e, meldung) => rueckruf(meldung)),
  /** @param {(fehler: { titel: string, grund: string, hinweis: string }) => void} rueckruf */
  aufFehler: (rueckruf) => ipcRenderer.on('start:fehler', (_e, fehler) => rueckruf(fehler)),
  beenden: () => ipcRenderer.invoke('start:beenden'),
  protokollOeffnen: () => ipcRenderer.invoke('start:protokoll-oeffnen'),
});
