// Teil 4 der Probe: Laeuft PGlite im Electron-Hauptprozess (dort laeuft der
// Next-Server ueber next-electron-rsc, siehe electron/main.js)? Und was
// passiert mit der Ereignisschleife des Hauptprozesses waehrend langer
// Datenbankarbeit — einmal im Hauptprozess, einmal in einem worker_thread?
//
// Aufruf aus dem Repo-Wurzelordner (nutzt das Electron aus den devDependencies):
//   node_modules\electron\dist\electron.exe scripts\probe-pglite\electron-probe.mjs
import path from 'node:path'
import { Worker } from 'node:worker_threads'
import { app } from 'electron'
import { DATEN, schreibeErgebnis } from './gemeinsam.mjs'
import { arbeit } from './electron-arbeit.mjs'

/** Laengste Luecke zwischen zwei 10-ms-Takten der Ereignisschleife waehrend `fn`. */
async function mitTakt(fn) {
  let letzter = performance.now()
  let max = 0
  let takte = 0
  const t = setInterval(() => {
    const jetzt = performance.now()
    max = Math.max(max, jetzt - letzter)
    letzter = jetzt
    takte++
  }, 10)
  const t0 = performance.now()
  const ergebnis = await fn()
  const ms = performance.now() - t0
  clearInterval(t)
  max = Math.max(max, performance.now() - letzter)
  return { ergebnis, gesamtMs: Math.round(ms), blockadeMaxMs: Math.round(max), takte }
}

// Kein Top-Level-await auf whenReady: im ESM-Hauptskript wartet Electron mit
// "ready", bis das Modul fertig ausgewertet ist (sonst Verklemmung).
app.whenReady().then(probe).catch((err) => {
  console.error(err)
  app.exit(1)
})

async function probe() {
const aus = { zeitpunkt: new Date().toISOString(), versionen: {
  electron: process.versions.electron, node: process.versions.node, v8: process.versions.v8,
  chrome: process.versions.chrome }, plattform: `${process.platform}-${process.arch}` }

try {
  aus.hauptprozess = await mitTakt(() => arbeit(path.join(DATEN, 'electron-haupt')))
} catch (err) {
  aus.hauptprozess = { fehler: String(err?.stack ?? err) }
}

try {
  aus.workerThread = await mitTakt(() => new Promise((resolve, reject) => {
    const w = new Worker(new URL('./electron-worker.mjs', import.meta.url),
      { workerData: { ordner: path.join(DATEN, 'electron-worker') } })
    w.once('message', (m) => (m.ok ? resolve(m.ergebnis) : reject(new Error(m.fehler))))
    w.once('error', reject)
  }))
} catch (err) {
  aus.workerThread = { fehler: String(err?.stack ?? err) }
}

console.log(JSON.stringify(aus, null, 2))
schreibeErgebnis('electron', aus)
app.quit()
}
