// Teil 2c der Probe: Wo liegt die Grenze beim Arbeitsspeicher? PGlite ist
// 32-Bit-WebAssembly; sein Speicher kann nur wachsen, hoechstens auf 2 GiB.
// Eine Sortierung mit grossem work_mem fordert in Stufen immer mehr Speicher
// an. Gemessen wird, ob an der Grenze nur die Abfrage scheitert oder PGlite
// (in der App: der Server im selben Prozess) unbrauchbar wird, und ob der
// Speicher danach wieder frei wird.
//
// Aufruf (im Ordner scripts/probe-pglite):  node grenze.mjs
import fs from 'node:fs'
import path from 'node:path'
import { DATEN, messe, oeffnePglite, schreibeErgebnis, speicher } from './gemeinsam.mjs'

const ordner = path.join(DATEN, 'grenze')
fs.rmSync(ordner, { recursive: true, force: true })
const name = 'grenze-pglite-arbeitsspeicher'
const ergebnis = { name, zeitpunkt: new Date().toISOString(), node: process.version, stufen: [] }
const merke = () => schreibeErgebnis(name, ergebnis, true)

const { pg } = await oeffnePglite(ordner)
ergebnis.start = speicher(pg)
merke()

// Je Zeile rund 1 KB Text; die Sortierung haelt alles im Speicher. work_mem
// hat im 32-Bit-Build die Obergrenze 2097151 kB (knapp 2 GB); 3GB lehnt
// PostgreSQL schon beim SET ab.
for (const zeilen of [250_000, 500_000, 1_000_000, 1_500_000, 2_000_000, 3_000_000]) {
  const stufe = { zeilen, rohdatenMB: Math.round((zeilen * 1024) / 1024 / 1024) }
  try {
    await pg.exec(`SET work_mem = '2047MB'`)
    const m = await messe(() => pg.query(`SELECT count(*)::int AS n FROM (
      SELECT repeat(md5(i::text), 32) AS s FROM generate_series(1, ${zeilen}) i ORDER BY s) t`))
    Object.assign(stufe, { ok: true, ms: m.ms, speicher: speicher(pg) })
  } catch (err) {
    Object.assign(stufe, { ok: false, fehler: String(err?.message ?? err).slice(0, 300), speicher: speicher(pg) })
  }
  // Lebt PGlite nach der Stufe noch?
  try {
    await pg.query('SELECT 1')
    stufe.danachBenutzbar = true
  } catch (err) {
    stufe.danachBenutzbar = false
    stufe.danachFehler = String(err?.message ?? err).slice(0, 300)
  }
  ergebnis.stufen.push(stufe)
  console.error(JSON.stringify(stufe))
  merke()
  if (!stufe.danachBenutzbar) break
}

// Gibt PGlite den Speicher zurueck? (WebAssembly-Speicher schrumpft nicht.)
ergebnis.ende = speicher(pg)
try {
  await pg.close()
  const neu = await oeffnePglite(ordner)
  ergebnis.nachNeustart = { ok: true, ms: Math.round(neu.startMs), speicher: speicher(neu.pg) }
  await neu.pg.close()
} catch (err) {
  ergebnis.nachNeustart = { ok: false, fehler: String(err?.message ?? err).slice(0, 300) }
}
schreibeErgebnis(name, ergebnis)
