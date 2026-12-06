// Teil 2 der Probe: doc_chunks fuellen und messen (Platz, Arbeitsspeicher,
// Einfuegezeit, HNSW-Aufbau, Vektorabfrage mit und ohne Index, Facetten).
//
// Aufruf (im Ordner scripts/probe-pglite):
//   node --expose-gc messen.mjs --variante halfvec2048 --docs 5000 --abschnitte 40
//   node messen.mjs --variante vector1024 --docs 250            (Kalibrierung)
//   node messen.mjs --variante halfvec2048 --ohne-laden --mwm 1GB  (nur Index neu)
//   DATABASE_URL=postgres://… node messen.mjs --treiber postgres   (Vergleich nativ)
import path from 'node:path'
import { parseArgs } from 'node:util'
import { DATEN, messe, schreibeErgebnis } from './gemeinsam.mjs'
import { oeffneTreiber } from './treiber.mjs'
import { LIBRARY_ID, alsVektorText, erzeugeDokument, erzeugeZentren } from './daten-erzeugen.mjs'
import { variante, schemaSql, GIN_SQL, hnswSql, einfuegeSql } from './abfragen.mjs'
import { messeFacetten, messeVektor } from './messen-abfragen.mjs'

const { values: a } = parseArgs({ options: {
  variante: { type: 'string', default: 'halfvec2048' },
  docs: { type: 'string', default: '5000' },
  abschnitte: { type: 'string', default: '40' },
  treiber: { type: 'string', default: 'pglite' },
  mwm: { type: 'string', default: '64MB' },
  stapel: { type: 'string', default: '200' },
  fragen: { type: 'string', default: '5' },
  'ohne-laden': { type: 'boolean', default: false },
  'ohne-abfragen': { type: 'boolean', default: false },
  // Bestand und HNSW-Index behalten, nur Abfragen messen (Referenz per enable_indexscan=off).
  'nur-abfragen': { type: 'boolean', default: false },
  name: { type: 'string' },
} })
const nurAbfragen = a['nur-abfragen']
const v = variante(a.variante)
const docs = Number(a.docs)
const abschnitte = Number(a.abschnitte)
const stapel = Number(a.stapel)
const name = a.name ?? `messung-${a.treiber}-${a.variante}-${docs}x${abschnitte}`
const ordner = path.join(DATEN, `${a.variante}-${docs}x${abschnitte}`)
const log = (...t) => console.error(`[${new Date().toISOString().slice(11, 19)}]`, ...t)

const ergebnis = { name, zeitpunkt: new Date().toISOString(), node: process.version, treiber: a.treiber,
  variante: a.variante, dim: v.dim, docs, abschnitte, zeilen: docs * abschnitte, phasen: {} }
// Nach jeder Phase speichern: ein abgebrochener Lauf (z. B. HNSW zu lange) behaelt seine Werte.
const phase = (k, w) => {
  ergebnis.phasen[k] = w
  log(k, JSON.stringify(w).slice(0, 400))
  schreibeErgebnis(name, ergebnis, true)
}

let db = await oeffneTreiber({ art: a.treiber, ordner })
phase('start', { ms: Math.round(db.startMs), speicher: db.speicher() })
const zentren = erzeugeZentren(v.dim)

if (!a['ohne-laden'] && !nurAbfragen) {
  await db.exec(schemaSql(v))
  let zeilen = []
  let metas = []
  let einfuegeMs = 0, erzeugeMs = 0, blockadeMax = 0, stapelZahl = 0
  const t0 = performance.now()
  const schreibeStapel = async () => {
    if (!zeilen.length) return
    const params = zeilen.flat()
    const m = await messe(() => db.query(einfuegeSql(v, zeilen.length), params))
    einfuegeMs += m.ms; blockadeMax = Math.max(blockadeMax, m.ms); stapelZahl++
    zeilen = []
  }
  for (let nr = 0; nr < docs; nr++) {
    const g0 = performance.now()
    const dok = erzeugeDokument(nr, abschnitte, zentren)
    const metaText = JSON.stringify(dok.meta)
    metas.push([LIBRARY_ID, dok.fileId, metaText])
    for (const z of dok.zeilen) {
      zeilen.push([z.id, LIBRARY_ID, z.file_id, z.kind, z.chunk_index, z.text, z.heading_context,
        alsVektorText(z.embedding), metaText])
    }
    erzeugeMs += performance.now() - g0
    if (zeilen.length >= stapel) await schreibeStapel()
    if (metas.length >= 500 || nr === docs - 1) {
      const ph = metas.map((_, i) => `($${i * 3 + 1},$${i * 3 + 2},$${i * 3 + 3}::jsonb)`).join(',')
      const m = await messe(() => db.query(`INSERT INTO doc_meta VALUES ${ph}`, metas.flat()))
      einfuegeMs += m.ms
      metas = []
    }
    if ((nr + 1) % Math.max(1, Math.floor(docs / 10)) === 0) log(`geladen ${nr + 1}/${docs} Dokumente`)
  }
  await schreibeStapel()
  const gesamtMs = performance.now() - t0
  phase('einfuegen', {
    einfuegeMs: Math.round(einfuegeMs), datenErzeugenMs: Math.round(erzeugeMs), gesamtMs: Math.round(gesamtMs),
    zeilenProSekunde: Math.round((docs * abschnitte) / (einfuegeMs / 1000)), stapel, stapelZahl,
    blockadeMaxMs: Math.round(blockadeMax), speicher: db.speicher(),
  })
  // Einzeln: mehrere Anweisungen in einem exec laufen als ein Transaktionsblock.
  const vac = await messe(async () => {
    for (const s of ['VACUUM ANALYZE doc_chunks', 'VACUUM ANALYZE doc_meta', 'CHECKPOINT']) await db.exec(s)
  })
  phase('vacuumAnalyze', { ms: vac.ms, speicher: db.speicher() })
}

if (!nurAbfragen) await db.exec('DROP INDEX IF EXISTS doc_chunks_emb')
phase(nurAbfragen ? 'platz' : 'platzOhneIndex', await platz())

for (const [tab, sql] of Object.entries(GIN_SQL)) {
  const m = await messe(() => db.exec(sql))
  phase(`ginIndex_${tab}`, { ms: m.ms, speicher: db.speicher() })
}

if (!a['ohne-abfragen']) {
  phase('facetten', await messeFacetten(db))
  phase('vektorOhneIndex', await messeVektor(db, v, zentren, Number(a.fragen), null, undefined,
    nurAbfragen ? 'exakt' : null))
}

let hnsw = nurAbfragen ? { vorhanden: true } : null
if (!nurAbfragen) {
  await db.exec(`SET maintenance_work_mem = '${a.mwm}'`)
  db.hinweise.length = 0
  phase('hnswBeginn', { zeitpunkt: new Date().toISOString(), maintenanceWorkMem: a.mwm })
  try {
    hnsw = await messe(() => db.exec(hnswSql(v)))
    phase('hnswAufbau', { ms: hnsw.ms, blockadeMaxMs: hnsw.blockadeMaxMs, maintenanceWorkMem: a.mwm,
      hinweise: [...db.hinweise], speicher: db.speicher() })
  } catch (err) {
    phase('hnswAufbau', { fehler: String(err?.message ?? err), maintenanceWorkMem: a.mwm, speicher: db.speicher() })
  }
  await db.exec('CHECKPOINT')
  phase('platzMitIndex', await platz())
}

if (!a['ohne-abfragen'] && hnsw) {
  const ref = ergebnis.phasen.vektorOhneIndex
  // Freie Wahl des Planers, dann HNSW erzwungen (der Planer nimmt ihn bei kleinen Tabellen nicht).
  phase('vektorMitIndex', await messeVektor(db, v, zentren, Number(a.fragen), ref))
  phase('vektorMitIndexErzwungen', await messeVektor(db, v, zentren, Number(a.fragen), ref, undefined, 'index'))
}

// Neustart mit vollem Datenbestand: wie lange braucht die App bis zur ersten Antwort?
await db.close()
db = await oeffneTreiber({ art: a.treiber, ordner })
phase('neustart', { ms: Math.round(db.startMs), speicher: db.speicher() })
if (!a['ohne-abfragen']) {
  phase('vektorNachNeustart', await messeVektor(db, v, zentren, 3, ergebnis.phasen.vektorOhneIndex, ['ohne']))
}
await db.close()
schreibeErgebnis(name, ergebnis)

async function platz() {
  const r = (await db.query(`SELECT
      pg_relation_size('doc_chunks') AS tabelle,
      pg_total_relation_size('doc_chunks') - pg_relation_size('doc_chunks')
        - pg_indexes_size('doc_chunks') AS toast,
      pg_indexes_size('doc_chunks') AS indizes,
      pg_total_relation_size('doc_meta') AS doc_meta,
      coalesce(pg_relation_size(to_regclass('doc_chunks_emb')), 0) AS hnsw`))[0]
  const mbw = (x) => Math.round(Number(x) / 1024 / 1024)
  return { ordnerMB: await db.groesseMB(), tabelleMB: mbw(r.tabelle), toastMB: mbw(r.toast),
    indizesMB: mbw(r.indizes), hnswMB: mbw(r.hnsw), docMetaMB: mbw(r.doc_meta) }
}
