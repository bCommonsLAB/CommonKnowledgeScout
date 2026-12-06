/**
 * @fileoverview Preload nur für das Einrichtungsfenster (setup-window.html).
 * Getrennt vom App-preload.js, damit der Next-Renderer keine Schreib-Schnittstelle
 * für die Zugangsdaten bekommt.
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('setupApi', {
  /** @returns {Promise<unknown>} Zustand: Modus, Pfad, Felder (ohne geheime Werte) */
  getState: () => ipcRenderer.invoke('setup:get-state'),

  /**
   * @param {Record<string, string>} values
   * @returns {Promise<{ ok: boolean, errors?: Record<string, string> }>}
   */
  save: (values) => ipcRenderer.invoke('setup:save', values),

  /** @returns {Promise<{ ok: boolean, canceled?: boolean, errors?: Record<string, string> }>} */
  importFile: () => ipcRenderer.invoke('setup:import-file'),

  /** @returns {Promise<{ ok: boolean, error?: string }>} */
  openFolder: () => ipcRenderer.invoke('setup:open-folder'),

  restart: () => ipcRenderer.invoke('setup:restart'),

  close: () => ipcRenderer.invoke('setup:close'),
});
