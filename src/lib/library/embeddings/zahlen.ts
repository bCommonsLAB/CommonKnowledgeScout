/**
 * @fileoverview Zahlentypen der Embedding-Datei: float16 und float32, little-endian.
 *
 * @description
 * Contract `docs/contracts/embedding-datei-format.md` §4. float16 ist IEEE 754
 * binary16 (wie `halfvec` in pgvector); die Umrechnung ist hier ausgeschrieben,
 * weil `DataView.setFloat16` nicht in jeder Laufzeit vorhanden ist und eine
 * fremde Software dieselbe Regel nachbauen koennen muss.
 *
 * @module library/embeddings
 */

export const ZAHLENTYPEN = ['float16', 'float32'] as const
export type Zahlentyp = (typeof ZAHLENTYPEN)[number]

const BYTES: Record<Zahlentyp, number> = { float16: 2, float32: 4 }

export function bytesJeZahl(typ: Zahlentyp): number {
  return BYTES[typ]
}

const f32 = new Float32Array(1)
const u32 = new Uint32Array(f32.buffer)

/** Zahl → binary16 (Rundung zur naechsten, bei Gleichstand zur geraden Mantisse). */
export function nachFloat16(wert: number): number {
  f32[0] = wert
  const bits = u32[0]
  const vorzeichen = (bits >>> 16) & 0x8000
  const exponent = (bits >>> 23) & 0xff
  const mantisse = bits & 0x7fffff
  if (exponent === 0xff) return vorzeichen | 0x7c00 | (mantisse ? 0x200 : 0) // Inf / NaN
  const e = exponent - 127 + 15
  if (e >= 0x1f) return vorzeichen | 0x7c00 // Ueberlauf → Inf
  if (e <= 0) {
    if (e < -10) return vorzeichen // zu klein → 0
    const m = (mantisse | 0x800000) >>> (1 - e)
    const gerundet = (m + 0xfff + ((m >>> 13) & 1)) >>> 13
    return vorzeichen | gerundet
  }
  const gerundet = (mantisse + 0xfff + ((mantisse >>> 13) & 1)) >>> 13
  // Ein Uebertrag aus der Mantisse laeuft richtig in den Exponenten.
  return vorzeichen | ((e << 10) + gerundet)
}

/** binary16 → Zahl. */
export function vonFloat16(bits: number): number {
  const vorzeichen = bits & 0x8000 ? -1 : 1
  const exponent = (bits >>> 10) & 0x1f
  const mantisse = bits & 0x3ff
  if (exponent === 0) return vorzeichen * mantisse * 2 ** -24
  if (exponent === 0x1f) return mantisse ? Number.NaN : vorzeichen * Number.POSITIVE_INFINITY
  return vorzeichen * (1 + mantisse / 1024) * 2 ** (exponent - 15)
}

/** Schreibt Vektoren zeilenweise hintereinander. Wirft bei nicht endlichen Werten. */
export function schreibeVektoren(vektoren: readonly (readonly number[])[], dimension: number, typ: Zahlentyp): Uint8Array {
  const breite = BYTES[typ]
  const aus = new Uint8Array(vektoren.length * dimension * breite)
  const sicht = new DataView(aus.buffer)
  let pos = 0
  vektoren.forEach((vektor, zeile) => {
    if (vektor.length !== dimension) {
      throw new Error(`Vektor ${zeile} hat ${vektor.length} Werte, erwartet ${dimension}`)
    }
    for (const wert of vektor) {
      if (typeof wert !== 'number' || !Number.isFinite(wert)) {
        throw new Error(`Vektor ${zeile} traegt einen nicht endlichen Wert`)
      }
      if (typ === 'float16') sicht.setUint16(pos, nachFloat16(wert), true)
      else sicht.setFloat32(pos, wert, true)
      pos += breite
    }
  })
  return aus
}

/** Liest `anzahl` Vektoren ab `offset`. Die Laenge prueft der Aufrufer (Contract §5). */
export function leseVektoren(bytes: Uint8Array, offset: number, anzahl: number, dimension: number, typ: Zahlentyp): number[][] {
  const breite = BYTES[typ]
  const sicht = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const vektoren: number[][] = []
  let pos = offset
  for (let zeile = 0; zeile < anzahl; zeile += 1) {
    const vektor = new Array<number>(dimension)
    for (let i = 0; i < dimension; i += 1) {
      vektor[i] = typ === 'float16' ? vonFloat16(sicht.getUint16(pos, true)) : sicht.getFloat32(pos, true)
      pos += breite
    }
    vektoren.push(vektor)
  }
  return vektoren
}
