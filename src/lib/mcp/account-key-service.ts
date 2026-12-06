/**
 * @fileoverview Service fuer MCP-Account-Keys: anlegen, auflisten, aufloesen, widerrufen.
 *
 * @description
 * Verbindet die reine Signatur-Schicht (`account-key.ts`, edge-tauglich) mit
 * dem Hash-Speicher (`mcp-keys-repo.ts`, Mongo). Ein Account hat MEHRERE
 * Keys — je Verbindung einer, mit Namen, einzeln widerrufbar; ein neuer Key
 * laesst die bestehenden unangetastet. Der Klartext-Key existiert GENAU
 * EINMAL: als Rueckgabe von `createMcpAccountKey` — danach nur noch sein
 * Hash. Secret der Signatur ist `MCP_API_KEY` (dient zugleich weiter als
 * Legacy-Pilot-Key, siehe `auth.ts`).
 *
 * Ein Key handelt als sein Konto, im Umfang `voll` (alle Werkzeuge der
 * Bruecke) oder `belege` (nur die Upload-Adresse fuer Sitzungsbelege, siehe
 * `key-umfang.ts`). Co-Creators erzeugen ihre Keys im EIGENEN Konto; was sie
 * erreichen, entscheidet ihre Mitgliedschaft.
 *
 * @module mcp
 */

import { randomBytes } from 'node:crypto'
import { buildMcpAccountKey, sha256Hex, verifyMcpAccountKey } from './account-key'
import { istMcpKeyUmfang, umfangAusEintrag, type McpKeyUmfang } from './key-umfang'
import {
  deleteMcpAccountKey,
  findMcpAccountKeyDoc,
  insertMcpAccountKey,
  listMcpAccountKeyDocs,
} from '@/lib/repositories/mcp-keys-repo'

/** Obergrenze je Konto — genug fuer Geraete, klein genug zum Ueberblicken. */
export const MAX_MCP_KEYS_PER_ACCOUNT = 10
export const MAX_MCP_KEY_LABEL_LENGTH = 60
/** Laenge der oeffentlichen Kennung (Anfang des Key-Hashes). */
const KEY_ID_LENGTH = 16

/** Sicht auf einen Key fuer die Konto-Seite — ohne Key-Material. */
export interface McpAccountKeyInfo {
  /** Oeffentliche Kennung zum Widerrufen (Anfang des Hashes, kein Geheimnis). */
  id: string
  /** `null` = Eintrag aus der Zeit vor den benannten Keys. */
  label: string | null
  umfang: McpKeyUmfang
  createdAt: string
}

/** Ein aufgeloester Key: wer handelt, in welchem Umfang. */
export interface McpAccountKeyInhaber {
  userEmail: string
  umfang: McpKeyUmfang
}

/** Fachlicher Eingabefehler (Route antwortet 400 statt 500). */
export class McpKeyInputError extends Error {}

/** Signatur-Secret aus der Umgebung; wirft statt still ohne Secret zu signieren. */
function requireSecret(): string {
  const secret = process.env.MCP_API_KEY?.trim() ?? ''
  if (secret === '') {
    throw new Error('MCP_API_KEY nicht konfiguriert — ohne Secret keine Account-Keys')
  }
  return secret
}

/** Prueft den Namen einer Verbindung; wirft bei leer/zu lang (kein stiller Ersatzname). */
export function normalizeMcpKeyLabel(label: unknown): string {
  if (typeof label !== 'string') throw new McpKeyInputError('Name der Verbindung fehlt')
  const trimmed = label.trim().replace(/\s+/g, ' ')
  if (trimmed === '') throw new McpKeyInputError('Name der Verbindung fehlt')
  if (trimmed.length > MAX_MCP_KEY_LABEL_LENGTH) {
    throw new McpKeyInputError(`Name der Verbindung ist zu lang (max. ${MAX_MCP_KEY_LABEL_LENGTH} Zeichen)`)
  }
  return trimmed
}

/** Prueft den gewuenschten Umfang; wirft bei fehlend/unbekannt (kein stiller Vollzugriff). */
export function normalizeMcpKeyUmfang(umfang: unknown): McpKeyUmfang {
  if (!istMcpKeyUmfang(umfang)) throw new McpKeyInputError('Umfang des Schlüssels fehlt oder ist unbekannt (voll | belege)')
  return umfang
}

/**
 * Legt einen WEITEREN Account-Key an und speichert seinen Hash.
 * Rueckgabe ist der einzige Moment, in dem der Klartext existiert.
 */
export async function createMcpAccountKey(userEmail: string, label: unknown, umfang: unknown): Promise<string> {
  const secret = requireSecret()
  const cleanLabel = normalizeMcpKeyLabel(label)
  const cleanUmfang = normalizeMcpKeyUmfang(umfang)
  const existing = await listMcpAccountKeyDocs(userEmail)
  if (existing.length >= MAX_MCP_KEYS_PER_ACCOUNT) {
    throw new McpKeyInputError(
      `Höchstens ${MAX_MCP_KEYS_PER_ACCOUNT} Schlüssel pro Konto — bitte zuerst einen nicht mehr genutzten widerrufen`,
    )
  }
  const nonceHex = randomBytes(16).toString('hex')
  const key = await buildMcpAccountKey({ userEmail, nonceHex, secret })
  await insertMcpAccountKey({ userEmail, keyHash: await sha256Hex(key), label: cleanLabel, umfang: cleanUmfang })
  return key
}

/**
 * Loest ein Bearer-Token als Account-Key auf: Signatur pruefen, dann Hash
 * gegen die Datenbank (Widerruf). `null` = kein gueltiger Account-Key.
 * Ob der Umfang zur Adresse passt, entscheidet der Aufrufer (`auth.ts`).
 */
export async function resolveMcpAccountKey(token: string): Promise<McpAccountKeyInhaber | null> {
  const secret = process.env.MCP_API_KEY?.trim() ?? ''
  const userEmail = await verifyMcpAccountKey(token, secret)
  if (userEmail === null) return null
  const doc = await findMcpAccountKeyDoc(userEmail, await sha256Hex(token))
  return doc ? { userEmail, umfang: umfangAusEintrag(doc) } : null
}

/** Liste fuer die Konto-Seite — ohne Key-Material. */
export async function listMcpAccountKeys(userEmail: string): Promise<McpAccountKeyInfo[]> {
  const docs = await listMcpAccountKeyDocs(userEmail)
  return docs.map((doc) => ({
    id: doc.keyHash.slice(0, KEY_ID_LENGTH),
    label: doc.label ?? null,
    umfang: umfangAusEintrag(doc),
    createdAt: doc.createdAt,
  }))
}

/** Widerruft EINEN Key ueber seine Kennung; `false` = unter diesem Konto nicht vorhanden. */
export async function revokeMcpAccountKey(userEmail: string, keyId: string): Promise<boolean> {
  if (!new RegExp(`^[0-9a-f]{${KEY_ID_LENGTH}}$`).test(keyId)) {
    throw new McpKeyInputError('Ungültige Schlüssel-Kennung')
  }
  const docs = await listMcpAccountKeyDocs(userEmail)
  const match = docs.find((doc) => doc.keyHash.startsWith(keyId))
  if (!match) return false
  return deleteMcpAccountKey(userEmail, match.keyHash)
}
