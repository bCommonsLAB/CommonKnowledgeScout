/**
 * @fileoverview Name einer Embedding-Datei und Anbieter eines Modells.
 *
 * @description
 * Contract `docs/contracts/embedding-datei-format.md` §1. Der Name traegt nur
 * Anbieter und Modell in Kurzschreibweise — nie den Namen der Quelle (der
 * Twin-Ordner ordnet die Datei bereits zu). Die vollstaendigen Angaben stehen
 * im Kopf.
 *
 * Anbieter (Owner 05.12.2026): das Feld `chat.embeddings.embeddingProvider`
 * der Library; fehlt es, die feste Tabelle bekannter Modelle. Ein unbekanntes
 * Modell ohne Feld ist ein Fehler — der Anbieter wird nie geraten.
 *
 * @module library/embeddings
 */

export const EMBEDDING_DATEI_PRAEFIX = 'emb-'
export const EMBEDDING_DATEI_ENDUNG = '.bin'
/** Hoechstlaenge je Namensteil (Anbieter, Modell, Kuerzel). */
export const NAMENSTEIL_MAX = 40

/** Kleinbuchstaben, Ziffern, Bindestrich; alles andere wird zu einem Bindestrich. */
export function kurzschreibweise(text: string): string {
  const kurz = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, NAMENSTEIL_MAX).replace(/-+$/, '')
  if (kurz === '') throw new Error(`Kein Namensteil aus "${text}" ableitbar (nur Buchstaben a–z, Ziffern, Bindestrich zaehlen)`)
  return kurz
}

/**
 * `emb-<anbieter>-<modell>.bin`; mit Kuerzel `emb-<anbieter>-<modell>-<kuerzel>.bin`
 * (nur wenn je Quelle mehrere Twins eingebettet sind, z. B. zwei Sprachen).
 */
export function embeddingDateiName(anbieter: string, modell: string, kuerzel?: string): string {
  const teile = [kurzschreibweise(anbieter), kurzschreibweise(modell)]
  if (kuerzel !== undefined) teile.push(kurzschreibweise(kuerzel))
  return `${EMBEDDING_DATEI_PRAEFIX}${teile.join('-')}${EMBEDDING_DATEI_ENDUNG}`
}

export function istEmbeddingDateiName(name: string): boolean {
  return name.startsWith(EMBEDDING_DATEI_PRAEFIX) && name.endsWith(EMBEDDING_DATEI_ENDUNG)
}

/** Bekannte Modelle: Anfang des Modellnamens → Anbieter. Erweitern statt raten. */
const ANBIETER_NACH_MODELL: ReadonlyArray<readonly [praefix: string, anbieter: string]> = [
  ['voyage-', 'voyage'],
  ['text-embedding-3-', 'openai'],
  ['text-embedding-ada-', 'openai'],
]

export type AnbieterHerkunft = 'konfiguration' | 'tabelle'

/** Wirft, wenn weder das Feld gesetzt noch das Modell bekannt ist. */
export function anbieterFuerModell(modell: string, ausKonfiguration: unknown): { anbieter: string; herkunft: AnbieterHerkunft } {
  if (ausKonfiguration !== undefined && ausKonfiguration !== null) {
    if (typeof ausKonfiguration !== 'string' || ausKonfiguration.trim() === '') {
      throw new Error('chat.embeddings.embeddingProvider ist gesetzt, aber kein Text')
    }
    return { anbieter: ausKonfiguration.trim(), herkunft: 'konfiguration' }
  }
  const treffer = ANBIETER_NACH_MODELL.find(([praefix]) => modell.toLowerCase().startsWith(praefix))
  if (!treffer) {
    throw new Error(
      `Anbieter des Embedding-Modells "${modell}" ist unbekannt — chat.embeddings.embeddingProvider an der Library setzen`,
    )
  }
  return { anbieter: treffer[1], herkunft: 'tabelle' }
}
