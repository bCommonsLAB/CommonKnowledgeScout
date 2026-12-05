/**
 * @fileoverview Bettet alle Abschnitte einer Stichprobe lokal ein, mit Zwischenspeicher (Test C).
 *
 * @description
 * Der Zwischenspeicher liegt neben den Ergebnissen: eine Binaerdatei mit
 * Float32-Vektoren und eine JSON-Datei mit Abschnitts-ID und Textlaenge je
 * Zeile. Passt ein Eintrag nicht mehr (andere ID, andere Laenge, andere
 * Dimension), wird neu eingebettet — nicht stillschweigend ein alter Vektor
 * benutzt. Die Dauer des Einbettens wird gemessen; daraus laesst sich
 * hochrechnen, wie lange ein ganzes Archiv braucht.
 */

import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { einbetten } from '@/lib/lokal-modelle/ollama-client'
import { normalisiereVektor } from '@/lib/lokal-modelle/vektorsuche'
import type { RetrievedSource } from '@/types/retriever'

const STAPEL = 16

interface Kopf {
  modell: string
  dimension: number
  zeilen: Array<{ id: string; laenge: number }>
  /** Dauer der Einbettung beim Anlegen (ms). */
  dauerMs: number
}

export interface LokaleEinbettung {
  vektoren: Float32Array[]
  dimension: number
  /** Dauer des Einbettens; 0, wenn alles aus dem Zwischenspeicher kam. */
  dauerMs: number
  ausSpeicher: boolean
}

function dateiname(ordner: string, libraryId: string, modell: string): string {
  return path.join(ordner, `c-einbettung-${libraryId}-${modell.replace(/[^a-zA-Z0-9._-]/g, '_')}`)
}

async function leseSpeicher(basis: string, modell: string, quellen: RetrievedSource[]): Promise<Float32Array[] | null> {
  let kopf: Kopf
  let binaer: Buffer
  try {
    kopf = JSON.parse(await readFile(`${basis}.json`, 'utf8')) as Kopf
    binaer = await readFile(`${basis}.bin`)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw err
  }
  const passt =
    kopf.modell === modell &&
    kopf.zeilen.length === quellen.length &&
    kopf.zeilen.every((z, i) => z.id === quellen[i].id && z.laenge === quellen[i].text.length) &&
    binaer.byteLength === quellen.length * kopf.dimension * 4
  if (!passt) {
    console.log('[c-lauf] Zwischenspeicher passt nicht zur Stichprobe, bette neu ein')
    return null
  }
  // Kopie: Node-Buffer koennen an einem nicht durch 4 teilbaren Offset im Pool liegen
  const alle = new Float32Array(binaer.buffer.slice(binaer.byteOffset, binaer.byteOffset + binaer.byteLength))
  return quellen.map((_, i) => alle.slice(i * kopf.dimension, (i + 1) * kopf.dimension))
}

export async function betteLokalEin(args: {
  ollama: string
  modell: string
  libraryId: string
  quellen: RetrievedSource[]
  ordner: string
}): Promise<LokaleEinbettung> {
  const basis = dateiname(args.ordner, args.libraryId, args.modell)
  const gespeichert = await leseSpeicher(basis, args.modell, args.quellen)
  if (gespeichert) return { vektoren: gespeichert, dimension: gespeichert[0].length, dauerMs: 0, ausSpeicher: true }

  const t0 = Date.now()
  const vektoren: Float32Array[] = []
  for (let i = 0; i < args.quellen.length; i += STAPEL) {
    const stapel = args.quellen.slice(i, i + STAPEL)
    const roh = await einbetten(args.ollama, args.modell, stapel.map((q) => q.text), 10 * 60_000)
    for (const v of roh) vektoren.push(normalisiereVektor(v))
    if ((i / STAPEL) % 20 === 0) console.log(`[c-lauf] eingebettet ${Math.min(i + STAPEL, args.quellen.length)}/${args.quellen.length}`)
  }
  const dauerMs = Date.now() - t0
  const dimension = vektoren[0].length
  if (vektoren.some((v) => v.length !== dimension)) throw new Error('Ollama lieferte Vektoren unterschiedlicher Dimension')

  const alle = new Float32Array(vektoren.length * dimension)
  vektoren.forEach((v, i) => alle.set(v, i * dimension))
  const kopf: Kopf = { modell: args.modell, dimension, zeilen: args.quellen.map((q) => ({ id: q.id, laenge: q.text.length })), dauerMs }
  await writeFile(`${basis}.bin`, Buffer.from(alle.buffer))
  await writeFile(`${basis}.json`, JSON.stringify(kopf), 'utf8')
  return { vektoren, dimension, dauerMs, ausSpeicher: false }
}
