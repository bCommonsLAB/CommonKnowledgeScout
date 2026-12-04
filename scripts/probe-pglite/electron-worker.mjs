// worker_thread der Electron-Probe: dieselbe Arbeit wie im Hauptprozess.
import { parentPort, workerData } from 'node:worker_threads'
import { arbeit } from './electron-arbeit.mjs'

try {
  parentPort.postMessage({ ok: true, ergebnis: await arbeit(workerData.ordner) })
} catch (err) {
  parentPort.postMessage({ ok: false, fehler: String(err?.stack ?? err) })
}
