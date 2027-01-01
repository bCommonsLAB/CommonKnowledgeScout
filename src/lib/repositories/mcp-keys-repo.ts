/**
 * @fileoverview Repository fuer MCP-Account-Keys (Hash-Speicher, Stufe 2).
 *
 * @description
 * MEHRERE Keys pro Account (userEmail) — je Verbindung einer (Konnektor,
 * Desktop-Erweiterung, zweites Geraet), jeder mit Namen und einzeln
 * widerrufbar. Gespeichert ist der SHA-256-Hex, nie Klartext. Ein Key gilt,
 * solange sein Eintrag existiert; widerrufene Keys scheitern am
 * Datenbank-Abgleich der Route (trotz gueltiger Signatur, siehe
 * `src/lib/mcp/account-key.ts`).
 *
 * Bestand: Eintraege aus der Zeit „ein Key pro Account" haben kein `label`
 * und gelten unveraendert weiter. Der damalige Unique-Index auf `userEmail`
 * wird beim ersten Zugriff durch einen einfachen Index ersetzt.
 *
 * Bewusste Abweichung vom Per-Library-Muster (mongodb-repository-pattern.md):
 * Keys sind ACCOUNT-Domaene, nicht Library-Domaene — eine globale Collection
 * `mcp_account_keys`.
 *
 * @module repositories
 */

import 'server-only'
import type { Collection } from 'mongodb'
import { getCollection } from '@/lib/mongodb-service'
import type { McpKeyUmfang } from '@/lib/mcp/key-umfang'
import type { BereichId } from '@/lib/mcp/werkzeug-bereiche'

export interface McpAccountKeyDoc {
  userEmail: string
  /** SHA-256-Hex des vollstaendigen Keys (Klartext existiert nur beim Erzeugen). */
  keyHash: string
  /** Name der Verbindung; fehlt bei Eintraegen vor den Mehrfach-Keys. */
  label?: string
  /** Fehlt bei Eintraegen vor dem 06.12.2026 (= voll, siehe `key-umfang.ts`). */
  umfang?: McpKeyUmfang
  /** Aufgabenbereiche (BR2); fehlt = alle Bereiche (Bestand, siehe `key-umfang.ts`). */
  bereiche?: BereichId[]
  /** Letztes Oeffnen einer Library (`schluessel-nutzung.ts`); fehlt = noch nichts vermerkt. */
  zuletztVerwendetAt?: string
  createdAt: string
  updatedAt: string
}

const COLLECTION = 'mcp_account_keys'
const LEGACY_UNIQUE_INDEX = 'userEmail_1'

let collectionCache: Collection<McpAccountKeyDoc> | null = null
let indexEnsured = false

async function getCol(): Promise<Collection<McpAccountKeyDoc>> {
  if (collectionCache) return collectionCache
  collectionCache = await getCollection<McpAccountKeyDoc>(COLLECTION)
  return collectionCache
}

/** Mongo-Fehlercode „Collection existiert noch nicht" (frische Datenbank). */
const NAMESPACE_NOT_FOUND = 26

async function hasLegacyUniqueIndex(col: Collection<McpAccountKeyDoc>): Promise<boolean> {
  try {
    const indexes = await col.indexes()
    return indexes.some((index) => index.name === LEGACY_UNIQUE_INDEX && index.unique === true)
  } catch (error) {
    // Frische Datenbank: keine Collection, also auch kein Alt-Index. Alles andere ist ein Fehler.
    if ((error as { code?: unknown }).code === NAMESPACE_NOT_FOUND) return false
    throw error
  }
}

async function ensureIndexes(): Promise<void> {
  if (indexEnsured) return
  const col = await getCol()
  // Alt-Index „ein Key pro Account" (unique) wuerde den zweiten Key ablehnen.
  if (await hasLegacyUniqueIndex(col)) await col.dropIndex(LEGACY_UNIQUE_INDEX)
  await col.createIndex({ userEmail: 1 })
  await col.createIndex({ keyHash: 1 }, { unique: true })
  indexEnsured = true
}

function requireEmail(userEmail: string): string {
  const email = userEmail.trim()
  if (email === '') throw new Error('MCP-Key-Repo: userEmail ist leer')
  return email
}

function requireHash(keyHash: string): string {
  if (!/^[0-9a-f]{64}$/.test(keyHash)) throw new Error('MCP-Key-Repo: keyHash ist kein SHA-256-Hex')
  return keyHash
}

/** Legt einen weiteren Key-Eintrag an (bestehende Keys bleiben gueltig). */
export async function insertMcpAccountKey(args: {
  userEmail: string
  keyHash: string
  label: string
  umfang: McpKeyUmfang
  /** `undefined` nur fuer Beleg-Schluessel; volle Schluessel tragen seit BR3 immer eine Auswahl. */
  bereiche?: BereichId[]
}): Promise<void> {
  const userEmail = requireEmail(args.userEmail)
  const keyHash = requireHash(args.keyHash)
  await ensureIndexes()
  const col = await getCol()
  const now = new Date().toISOString()
  await col.insertOne({
    userEmail, keyHash, label: args.label, umfang: args.umfang,
    ...(args.bereiche === undefined ? {} : { bereiche: args.bereiche }),
    createdAt: now, updatedAt: now,
  })
}

/** Alle Key-Eintraege eines Accounts, aelteste zuerst. */
export async function listMcpAccountKeyDocs(userEmail: string): Promise<McpAccountKeyDoc[]> {
  const col = await getCol()
  return col.find({ userEmail: requireEmail(userEmail) }).sort({ createdAt: 1 }).toArray()
}

/** Sucht den Eintrag zu genau diesem Key-Hash; `null` = unbekannt oder widerrufen. */
export async function findMcpAccountKeyDoc(
  userEmail: string,
  keyHash: string,
): Promise<McpAccountKeyDoc | null> {
  const col = await getCol()
  return col.findOne({ userEmail: requireEmail(userEmail), keyHash: requireHash(keyHash) })
}

/** Setzt die Bereiche EINES Keys (BR3); `false` = Eintrag nicht gefunden. */
export async function updateMcpAccountKeyBereiche(userEmail: string, keyHash: string, bereiche: BereichId[]): Promise<boolean> {
  const col = await getCol()
  const result = await col.updateOne(
    { userEmail: requireEmail(userEmail), keyHash: requireHash(keyHash) },
    { $set: { bereiche, updatedAt: new Date().toISOString() } },
  )
  return result.matchedCount === 1
}

/** Vermerkt die letzte Nutzung EINES Keys; ein inzwischen widerrufener Key bleibt weg (kein Upsert). */
export async function updateMcpAccountKeyNutzung(userEmail: string, keyHash: string, zuletztVerwendetAt: string): Promise<void> {
  const col = await getCol()
  await col.updateOne(
    { userEmail: requireEmail(userEmail), keyHash: requireHash(keyHash) },
    { $set: { zuletztVerwendetAt } },
  )
}

/** Widerruft EINEN Key (Eintrag entfernen). */
export async function deleteMcpAccountKey(userEmail: string, keyHash: string): Promise<boolean> {
  const col = await getCol()
  const result = await col.deleteOne({
    userEmail: requireEmail(userEmail),
    keyHash: requireHash(keyHash),
  })
  return result.deletedCount === 1
}
