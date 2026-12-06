// Teil 3 der Probe: dieselbe Drizzle-Migration und dieselben Abfragen auf
//   A) PGlite im Prozess (drizzle-orm/pglite),
//   B) postgres.js ueber das Netzprotokoll gegen PGlite hinter pglite-socket
//      (Ersatz, solange kein PostgreSQL 18 per Docker da ist),
//   C) postgres.js gegen einen echten Server, wenn DATABASE_URL gesetzt ist.
// Aufruf: node drizzle-probe.mjs   [DATABASE_URL=postgres://… fuer C]
import fs from 'node:fs'
import path from 'node:path'
import postgres from 'postgres'
import { and, eq, sql, cosineDistance } from 'drizzle-orm'
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite'
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator'
import { drizzle as drizzlePg } from 'drizzle-orm/postgres-js'
import { migrate as migratePg } from 'drizzle-orm/postgres-js/migrator'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { DATEN, HIER, messe, oeffnePglite, schreibeErgebnis } from './gemeinsam.mjs'
import { docChunks, docChunks1024 } from './drizzle-schema.mjs'
import { LIBRARY_ID, erzeugeDokument, erzeugeFragen, erzeugeZentren } from './daten-erzeugen.mjs'

const MIGRATIONEN = path.join(HIER, 'drizzle')
const runde = (v) => Array.from(v, (x) => Math.round(x * 10000) / 10000)
const zeilen = (x) => (Array.isArray(x) ? x : x.rows)
const z2048 = erzeugeZentren(2048)
const z1024 = erzeugeZentren(1024)
const filter = { region: ['Region 3'] }

async function pruefe(db, migrate, name, rohQuery) {
  const r = { treiber: name, schritte: {} }
  const schritt = async (k, fn) => {
    try {
      const m = await messe(fn)
      r.schritte[k] = { ok: true, ms: m.ms, wert: m.ergebnis }
    } catch (err) {
      // Drizzle verpackt den Datenbankfehler; die Ursache steht in err.cause.
      const ursache = err?.cause?.message ?? err?.message ?? err
      r.schritte[k] = { ok: false, fehler: String(ursache).slice(0, 500) }
    }
  }
  // Einfuegen: Drizzle gegen dieselbe Anweisung direkt am Treiber (trennt Drizzle- von Treiberkosten).
  const vergleich = async () => {
    const d = erzeugeDokument(900, 10, z2048)
    const werte = d.zeilen.map((z) => ({ id: `v-${z.id}`, libraryId: 'lib-vergleich', fileId: z.file_id,
      kind: z.kind, chunkIndex: z.chunk_index, text: z.text, headingContext: z.heading_context,
      embedding: runde(z.embedding), docMetaJson: d.meta }))
    const t0 = performance.now()
    await db.insert(docChunks).values(werte)
    const drizzleMs = performance.now() - t0
    const q = db.insert(docChunks).values(werte.map((w) => ({ ...w, id: `${w.id}-roh` }))).toSQL()
    const t1 = performance.now()
    await db.execute(sql.raw('SELECT 1'))
    const leerMs = performance.now() - t1
    const t2 = performance.now()
    await rohQuery(q.sql, q.params)
    const rohMs = performance.now() - t2
    return { zeilen: 10, drizzleMs: Math.round(drizzleMs), treiberDirektMs: Math.round(rohMs), leereAbfrageMs: Math.round(leerMs) }
  }
  await schritt('migration', async () => { await migrate(db, { migrationsFolder: MIGRATIONEN }); return 'ok' })
  await schritt('einfuegen', async () => {
    for (let nr = 0; nr < 20; nr++) {
      const d = erzeugeDokument(nr, 10, z2048)
      await db.insert(docChunks).values(d.zeilen.map((z) => ({ id: z.id, libraryId: LIBRARY_ID,
        fileId: z.file_id, kind: z.kind, chunkIndex: z.chunk_index, text: z.text,
        headingContext: z.heading_context, embedding: runde(z.embedding), docMetaJson: d.meta })))
      const e = erzeugeDokument(nr, 10, z1024)
      await db.insert(docChunks1024).values(e.zeilen.map((z) => ({ id: z.id, libraryId: LIBRARY_ID,
        fileId: z.file_id, kind: z.kind, chunkIndex: z.chunk_index, text: z.text,
        embedding: runde(z.embedding), docMetaJson: e.meta })))
    }
    return 400
  })
  await schritt('einfuegen_vergleich', vergleich)
  // Abschnitt 4.3: der Ausdruck muss zum Teil-Index passen, darum als sql-Template.
  await schritt('vektor_halfvec2048', async () => {
    const q = `[${runde(erzeugeFragen(1, z2048)[0]).join(',')}]`
    const abstand = sql`${docChunks.embedding}::halfvec(2048) <=> ${q}::halfvec(2048)`
    const rows = await db.select({ id: docChunks.id, score: sql`1 - (${abstand})`.mapWith(Number) })
      .from(docChunks)
      .where(and(eq(docChunks.libraryId, LIBRARY_ID), sql`${docChunks.kind} IN ('chunk','chapterSummary')`,
        sql`${docChunks.docMetaJson} @> ${JSON.stringify(filter)}::jsonb`))
      .orderBy(abstand).limit(5)
    return rows.map((x) => `${x.id} ${x.score.toFixed(4)}`)
  })
  // Weg 2: eingebauter Helfer cosineDistance auf vector(1024).
  await schritt('vektor_vector1024', async () => {
    const abstand = cosineDistance(docChunks1024.embedding, runde(erzeugeFragen(1, z1024)[0]))
    const rows = await db.select({ id: docChunks1024.id }).from(docChunks1024)
      .where(eq(docChunks1024.libraryId, LIBRARY_ID)).orderBy(abstand).limit(5)
    return rows.map((x) => x.id)
  })
  await schritt('facetten', async () => zeilen(await db.execute(sql`
    SELECT v AS wert, count(DISTINCT file_id)::int AS n FROM doc_chunks,
      jsonb_array_elements_text(doc_meta_json->'tags') v
    WHERE library_id = ${LIBRARY_ID} GROUP BY v ORDER BY n DESC, v LIMIT 3`)))
  await schritt('jsonb_update', async () => {
    const rows = await db.update(docChunks)
      .set({ docMetaJson: sql`${docChunks.docMetaJson} || ${JSON.stringify({ geprueft: true })}::jsonb` })
      .where(eq(docChunks.fileId, 'datei-000001')).returning({ id: docChunks.id })
    return rows.length
  })
  await schritt('transaktion_rollback', async () => {
    try {
      await db.transaction(async (tx) => {
        await tx.delete(docChunks).where(eq(docChunks.libraryId, LIBRARY_ID))
        throw new Error('absichtlich')
      })
    } catch (err) {
      if (err?.message !== 'absichtlich') throw err
    }
    return zeilen(await db.execute(sql`SELECT count(*)::int AS n FROM doc_chunks`))[0].n
  })
  await schritt('lesen_halfvec_roundtrip', async () => {
    const [x] = await db.select({ e: docChunks.embedding }).from(docChunks).limit(1)
    return { laenge: x.e.length, erster: x.e[0] }
  })
  return r
}

const ergebnis = { zeitpunkt: new Date().toISOString(), laeufe: [] }

// A) PGlite im Prozess
const ordnerA = path.join(DATEN, 'drizzle-pglite')
fs.rmSync(ordnerA, { recursive: true, force: true })
const a = await oeffnePglite(ordnerA)
ergebnis.laeufe.push(await pruefe(drizzlePglite({ client: a.pg }), migratePglite, 'drizzle-orm/pglite',
  (text, params) => a.pg.query(text, params)))
await a.pg.close()

// B) postgres.js -> pglite-socket -> PGlite (eigener Ordner), vier Verbindungen im Pool
const ordnerB = path.join(DATEN, 'drizzle-socket')
fs.rmSync(ordnerB, { recursive: true, force: true })
const b = await oeffnePglite(ordnerB)
const server = new PGLiteSocketServer({ db: b.pg, port: 54329, host: '127.0.0.1', maxConnections: 4 })
await server.start()
const sqlB = postgres('postgres://postgres@127.0.0.1:54329/postgres', { max: 4, onnotice: () => {} })
const laufB = await pruefe(drizzlePg({ client: sqlB }), migratePg, 'drizzle-orm/postgres-js über pglite-socket',
  (text, params) => sqlB.unsafe(text, params))
// Parallele Anfragen ueber mehrere Verbindungen: werden sie vom Multiplexer seriell abgearbeitet?
const parallel = await messe(() => Promise.all(Array.from({ length: 8 }, (_, i) =>
  sqlB`SELECT ${i}::int AS i, pg_backend_pid() AS pid`)))
laufB.schritte.parallel_8_anfragen = { ok: true, ms: parallel.ms,
  wert: { pids: [...new Set(parallel.ergebnis.map((x) => x[0].pid))] } }
ergebnis.laeufe.push(laufB)
await sqlB.end()
await server.stop()
await b.pg.close()

// C) echter Server, nur wenn ausdruecklich angegeben
if (process.env.DATABASE_URL) {
  const sqlC = postgres(process.env.DATABASE_URL, { max: 4, onnotice: () => {} })
  ergebnis.laeufe.push(await pruefe(drizzlePg({ client: sqlC }), migratePg, 'drizzle-orm/postgres-js (DATABASE_URL)',
    (text, params) => sqlC.unsafe(text, params)))
  ergebnis.serverVersion = (await sqlC`SELECT version() AS v`)[0].v
  await sqlC.end()
} else {
  ergebnis.hinweis = 'C) PostgreSQL 18 nicht geprueft: DATABASE_URL fehlt (Docker in dieser Probe nicht verfuegbar).'
}

for (const l of ergebnis.laeufe) {
  console.log(`== ${l.treiber}`)
  for (const [k, s] of Object.entries(l.schritte)) {
    const text = s.ok ? `${s.ms} ms ${JSON.stringify(s.wert)}` : s.fehler
    console.log(`  ${s.ok ? 'OK  ' : 'FEHL'} ${k} ${text.slice(0, 300)}`)
  }
}
schreibeErgebnis('drizzle', ergebnis)
