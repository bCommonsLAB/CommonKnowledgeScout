/**
 * @fileoverview Kommandozeilen-Argumente der Skripte unter scripts/lokal-modelle/.
 *
 * Pflicht-Argumente werfen, wenn sie fehlen; Zahlen werden geprueft. Kein
 * stiller Ersatzwert fuer Library, Vorlage oder Modelle.
 */

export function arg(name: string): string | undefined {
  const prefix = `--${name}=`
  const hit = process.argv.find((a) => a.startsWith(prefix))
  return hit ? hit.slice(prefix.length) : undefined
}

export function pflichtArg(name: string): string {
  const v = arg(name)
  if (!v || !v.trim()) throw new Error(`--${name}=<wert> ist Pflicht`)
  return v.trim()
}

export function zahlArg(name: string, vorgabe: number): number {
  const roh = arg(name)
  if (roh === undefined) return vorgabe
  const n = Number(roh)
  if (!Number.isFinite(n) || n <= 0) throw new Error(`--${name} muss eine positive Zahl sein, nicht „${roh}"`)
  return n
}

export function listenArg(name: string): string[] {
  return pflichtArg(name)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

export function flag(name: string): boolean {
  return process.argv.includes(`--${name}`)
}

/** Ausgabeordner; Vorgabe ist der gitignorierte Ordner `lokal-modelle-laeufe`. */
export function ausgabeOrdner(): string {
  return arg('out') ?? 'lokal-modelle-laeufe'
}

/** Adresse von Ollama; Vorgabe ist die lokale Standardadresse. */
export function ollamaUrl(): string {
  return arg('ollama') ?? process.env.OLLAMA_URL ?? 'http://localhost:11434'
}

export function zeitstempel(): string {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
}

/** `--denken=an|aus`; ohne Angabe undefined (Vorgabe des Modells). */
export function denkenArg(): boolean | undefined {
  const roh = arg('denken')
  if (roh === undefined) return undefined
  if (roh === 'an') return true
  if (roh === 'aus') return false
  throw new Error(`--denken muss an oder aus sein, nicht „${roh}"`)
}
