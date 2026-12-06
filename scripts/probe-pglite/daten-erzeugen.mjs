// Synthetische Testdaten nach Abschnitt 9 der Analyse: Dokumente mit flachem
// doc_meta_json (Facetten region, tags, authors, docType, year) und Abschnitte
// mit Text und Embedding. Die Embeddings haengen an Themen-Zentren, damit sie
// wie echte Embeddings Haufen bilden (reiner Zufall waere fuer HNSW untypisch).
import { zufall } from './gemeinsam.mjs'

export const LIBRARY_ID = 'lib-probe'
const REGIONEN = Array.from({ length: 12 }, (_, i) => `Region ${i + 1}`)
const THEMEN = Array.from({ length: 30 }, (_, i) => `Thema ${i + 1}`)
const DOKTYPEN = ['vortrag', 'artikel', 'protokoll', 'bericht', 'massnahme']
const WOERTER = ('klima wasser energie gemeinde boden wald mobilitaet verkehr schule ' +
  'landwirtschaft tourismus abfall strom waerme gebaeude sanierung foerderung bericht ' +
  'massnahme ziel jahr projekt region bevoelkerung beteiligung frage antwort quelle ' +
  'vortrag diskussion ergebnis daten analyse plan umsetzung kosten nutzen risiko').split(' ')

/** Anzahl Themen-Zentren; jedes Dokument gehoert zu einem. */
const ZENTREN = 256

function normiere(v) {
  let s = 0
  for (let i = 0; i < v.length; i++) s += v[i] * v[i]
  const n = Math.sqrt(s) || 1
  for (let i = 0; i < v.length; i++) v[i] /= n
  return v
}

function rausch(dim, rnd) {
  const v = new Float32Array(dim)
  for (let i = 0; i < dim; i++) v[i] = rnd() * 2 - 1
  return v
}

/**
 * Mischt Basisvektor (Laenge 1) und Rauschen der Laenge etwa `r` und normiert.
 * Die Amplitude haengt an der Dimension, damit 1024 und 2048 gleich streuen.
 */
function nahe(basis, r, rnd) {
  const a = r * Math.sqrt(3 / basis.length)
  const v = new Float32Array(basis.length)
  for (let i = 0; i < v.length; i++) v[i] = basis[i] + a * (rnd() * 2 - 1)
  return normiere(v)
}

/** Textform fuer pgvector ('[0.1,0.2,…]'); vier Nachkommastellen reichen fuer halfvec. */
export function alsVektorText(v) {
  let s = '['
  for (let i = 0; i < v.length; i++) s += (i ? ',' : '') + (Math.round(v[i] * 10000) / 10000)
  return s + ']'
}

export function erzeugeZentren(dim, seed = 7) {
  const rnd = zufall(seed)
  return Array.from({ length: ZENTREN }, () => normiere(rausch(dim, rnd)))
}

function waehle(liste, anzahl, rnd) {
  const kopie = [...liste]
  const out = []
  for (let i = 0; i < anzahl && kopie.length; i++) out.push(kopie.splice(Math.floor(rnd() * kopie.length), 1)[0])
  return out
}

function satz(rnd, zeichen) {
  let s = ''
  while (s.length < zeichen) s += WOERTER[Math.floor(rnd() * WOERTER.length)] + (rnd() < 0.08 ? '. ' : ' ')
  return s
}

/**
 * Ein Dokument mit `abschnitte` Abschnitten (die letzten zwei sind
 * Kapitelzusammenfassungen). Deterministisch je Dokumentnummer.
 */
export function erzeugeDokument(nr, abschnitte, zentren) {
  const rnd = zufall(1000 + nr)
  const fileId = `datei-${String(nr).padStart(6, '0')}`
  const meta = {
    title: `Dokument ${nr}`,
    year: 2000 + Math.floor(rnd() * 26),
    region: [REGIONEN[Math.floor(rnd() * REGIONEN.length)]],
    tags: waehle(THEMEN, 2 + Math.floor(rnd() * 3), rnd),
    authors: [`Person ${1 + Math.floor(rnd() * 200)}`],
    docType: DOKTYPEN[Math.floor(rnd() * DOKTYPEN.length)],
    language: rnd() < 0.7 ? 'de' : rnd() < 0.5 ? 'it' : 'en',
  }
  const dokVektor = nahe(zentren[nr % zentren.length], 0.9, rnd)
  const zeilen = []
  for (let j = 0; j < abschnitte; j++) {
    zeilen.push({
      id: `${fileId}-${j}`,
      file_id: fileId,
      kind: j >= abschnitte - 2 ? 'chapterSummary' : 'chunk',
      chunk_index: j,
      text: satz(rnd, 1000),
      heading_context: `Kapitel ${1 + Math.floor(j / 8)}`,
      embedding: nahe(dokVektor, 0.7, rnd),
    })
  }
  return { fileId, meta, zeilen }
}

/** Fragevektoren: nahe an einem Themen-Zentrum, wie eine Frage zu einem Thema. */
export function erzeugeFragen(anzahl, zentren, seed = 99) {
  const rnd = zufall(seed)
  return Array.from({ length: anzahl }, (_, i) => nahe(zentren[(i * 37) % zentren.length], 1.0, rnd))
}

export const FILTER = {
  ohne: null,
  region: { region: ['Region 3'] },
  regionUndThema: { region: ['Region 3'], tags: ['Thema 7'] },
}
