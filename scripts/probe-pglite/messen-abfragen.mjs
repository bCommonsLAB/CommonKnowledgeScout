// Abfrage-Messungen der Probe: Vektorsuche (Abschnitt 4.3 der Analyse) mit
// drei Filterstufen und Facetten-Zaehlung ueber doc_meta_json.
import { messe } from './gemeinsam.mjs'
import { LIBRARY_ID, FILTER, alsVektorText, erzeugeFragen } from './daten-erzeugen.mjs'
import { vektorSql, vektorParams, facettenSql, median, trefferquote } from './abfragen.mjs'

const TOP_K = 20
const EF_SEARCH = 100

async function plan(db, sql, params) {
  const zeilen = await db.query(`EXPLAIN ${sql}`, params)
  return zeilen.map((z) => z['QUERY PLAN']).join('\n')
}

/**
 * Misst die Vektorabfrage je Filterstufe. Mit `referenz` (Ergebnis ohne Index)
 * wird die Trefferquote (Recall@20) gegen die exakte Suche berechnet.
 */
export async function messeVektor(db, v, zentren, anzahl, referenz, filterNamen = Object.keys(FILTER), erzwinge = null) {
  await db.exec(`SET hnsw.ef_search = ${EF_SEARCH}; SET hnsw.iterative_scan = relaxed_order`)
  // erzwinge: 'index' = Planer muss HNSW nehmen; 'exakt' = kein Index (Referenz).
  const ERZWINGEN = {
    index: 'SET enable_seqscan = off; SET enable_bitmapscan = off',
    exakt: 'SET enable_indexscan = off; SET enable_bitmapscan = off',
  }
  if (erzwinge && !ERZWINGEN[erzwinge]) throw new Error(`Unbekannter Wert erzwinge="${erzwinge}"`)
  if (erzwinge) await db.exec(ERZWINGEN[erzwinge])
  try {
    return await messeVektorRoh(db, v, zentren, anzahl, referenz, filterNamen)
  } finally {
    await db.exec('RESET enable_seqscan; RESET enable_bitmapscan; RESET enable_indexscan')
  }
}

async function messeVektorRoh(db, v, zentren, anzahl, referenz, filterNamen) {
  const fragen = erzeugeFragen(anzahl, zentren).map(alsVektorText)
  const aus = { topK: TOP_K, efSearch: EF_SEARCH, iterativeScan: 'relaxed_order', filter: {} }
  for (const fname of filterNamen) {
    const filter = FILTER[fname]
    const sql = vektorSql(v, Boolean(filter))
    const zeiten = []
    const ids = []
    const quoten = []
    let blockade = 0
    let anzahlTreffer = 0
    for (let i = 0; i < fragen.length; i++) {
      const m = await messe(() => db.query(sql, vektorParams(fragen[i], TOP_K, filter)))
      zeiten.push(m.ms)
      blockade = Math.max(blockade, m.blockadeMaxMs)
      const gefunden = m.ergebnis.map((r) => r.id)
      anzahlTreffer += gefunden.length
      ids.push(gefunden)
      const exakt = referenz?.filter?.[fname]?.ids?.[i]
      if (exakt) quoten.push(trefferquote(exakt, gefunden))
    }
    const p = await plan(db, sql, vektorParams(fragen[0], TOP_K, filter))
    aus.filter[fname] = {
      filter,
      ersteMs: zeiten[0],
      medianMs: median(zeiten),
      maxMs: Math.max(...zeiten),
      blockadeMaxMs: blockade,
      trefferJeFrage: Math.round(anzahlTreffer / fragen.length),
      recall: quoten.length ? Math.round((quoten.reduce((s, q) => s + q, 0) / quoten.length) * 1000) / 1000 : null,
      hnswGenutzt: p.includes('doc_chunks_emb'),
      // Den Fragevektor im Plan kuerzen: tausend Zahlen je Zeile sagen nichts.
      plan: p.split('\n').slice(0, 4).map((z) => z.trim().replace(/'\[[^\]]*\]'/g, "'[…]'")),
    }
    // Treffer-Kennungen nur im Speicher (Referenz fuer die Trefferquote), nicht im Ergebnis-JSON.
    Object.defineProperty(aus.filter[fname], 'ids', { value: ids, enumerable: false })
  }
  aus.speicher = db.speicher()
  return aus
}

/** Facetten-Zaehlung auf doc_meta (eine Zeile je Dokument) und doc_chunks (schlechtester Fall). */
export async function messeFacetten(db) {
  const aus = {}
  for (const tabelle of ['doc_meta', 'doc_chunks']) {
    for (const [fname, filter] of [['ohne', null], ['region', FILTER.region]]) {
      const sql = facettenSql(tabelle, Boolean(filter))
      const params = filter ? [LIBRARY_ID, JSON.stringify(filter)] : [LIBRARY_ID]
      const zeiten = []
      let zeilen = 0
      let blockade = 0
      for (let i = 0; i < 3; i++) {
        const m = await messe(() => db.query(sql, params))
        zeiten.push(m.ms)
        blockade = Math.max(blockade, m.blockadeMaxMs)
        zeilen = m.ergebnis.length
      }
      const p = await plan(db, sql, params)
      aus[`${tabelle}_${fname}`] = {
        ersteMs: zeiten[0], medianMs: median(zeiten), blockadeMaxMs: blockade, facettenWerte: zeilen,
        ginGenutzt: /_gin/.test(p),
      }
    }
  }
  aus.speicher = db.speicher()
  return aus
}
