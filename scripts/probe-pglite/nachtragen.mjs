// Teil 2b der Probe: der Alltag nach dem Erstaufbau. Wie lange dauert ein
// neues Dokument (40 Abschnitte), wenn der HNSW-Index schon steht, und was
// kostet das Loeschen samt VACUUM? PGlite laeuft im Einzelnutzer-Modus ohne
// Hintergrundprozesse, also auch ohne Autovacuum: die App muss selbst aufraeumen.
//
// Aufruf (im Ordner scripts/probe-pglite, nach messen.mjs mit derselben Variante):
//   node nachtragen.mjs --variante vector1024 --docs 5000 --neu 5
import path from 'node:path'
import { parseArgs } from 'node:util'
import { DATEN, messe, schreibeErgebnis } from './gemeinsam.mjs'
import { oeffneTreiber } from './treiber.mjs'
import { LIBRARY_ID, alsVektorText, erzeugeDokument, erzeugeZentren } from './daten-erzeugen.mjs'
import { variante, einfuegeSql } from './abfragen.mjs'

const { values: a } = parseArgs({ options: {
  variante: { type: 'string', default: 'vector1024' },
  docs: { type: 'string', default: '5000' },
  abschnitte: { type: 'string', default: '40' },
  neu: { type: 'string', default: '5' },
  treiber: { type: 'string', default: 'pglite' },
} })
const v = variante(a.variante)
const docs = Number(a.docs)
const abschnitte = Number(a.abschnitte)
const neu = Number(a.neu)
const ordner = path.join(DATEN, `${a.variante}-${docs}x${abschnitte}`)
const name = `nachtragen-${a.treiber}-${a.variante}-${docs}x${abschnitte}`

const db = await oeffneTreiber({ art: a.treiber, ordner })
const idx = await db.query(`SELECT count(*)::int AS n FROM pg_indexes WHERE indexname = 'doc_chunks_emb'`)
if (idx[0].n !== 1) {
  throw new Error(`Kein HNSW-Index doc_chunks_emb in ${ordner}: zuerst messen.mjs mit dieser Variante laufen lassen`)
}
const bestand = (await db.query('SELECT count(*)::int AS n FROM doc_chunks'))[0].n

const zentren = erzeugeZentren(v.dim)
const proDokument = []
const neueDateien = []
for (let i = 0; i < neu; i++) {
  const dok = erzeugeDokument(docs + i, abschnitte, zentren)
  const metaText = JSON.stringify(dok.meta)
  neueDateien.push(dok.fileId)
  const params = dok.zeilen.flatMap((z) => [z.id, LIBRARY_ID, z.file_id, z.kind, z.chunk_index, z.text,
    z.heading_context, alsVektorText(z.embedding), metaText])
  const m = await messe(() => db.query(einfuegeSql(v, dok.zeilen.length), params))
  proDokument.push({ ms: Math.round(m.ms), blockadeMaxMs: Math.round(m.blockadeMaxMs) })
  console.error(`Dokument ${i + 1}/${neu}: ${Math.round(m.ms)} ms`)
}

// Wieder entfernen, damit spaetere Abfrage-Messungen denselben Bestand sehen.
const loeschen = await messe(() => db.query('DELETE FROM doc_chunks WHERE file_id = ANY($1)', [neueDateien]))
const vacuum = await messe(() => db.exec('VACUUM doc_chunks'))
const einstellungen = (await db.query(`SELECT name, setting FROM pg_settings
  WHERE name IN ('autovacuum', 'max_worker_processes')`))
await db.close()

schreibeErgebnis(name, {
  name, zeitpunkt: new Date().toISOString(), variante: a.variante, bestandZeilen: bestand,
  neueDokumente: neu, abschnitteJeDokument: abschnitte, proDokument,
  loeschenMs: Math.round(loeschen.ms), vacuumMs: Math.round(vacuum.ms), vacuumBlockadeMaxMs: Math.round(vacuum.blockadeMaxMs),
  einstellungen: Object.fromEntries(einstellungen.map((r) => [r.name, r.setting])),
})
