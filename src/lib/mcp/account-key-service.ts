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
 * `key-umfang.ts`); ein voller Key traegt dazu Aufgabenbereiche (BR2,
 * `werkzeug-bereiche.ts`). Co-Creators erzeugen ihre Keys im EIGENEN Konto; was sie
 * erreichen, entscheidet ihre Mitgliedschaft.
 *
 * @module mcp
 */

import { randomBytes } from 'node:crypto'
import { buildMcpAccountKey, sha256Hex, verifyMcpAccountKey } from './account-key'
import { bereicheAusEintrag, istMcpKeyUmfang, umfangAusEintrag, type McpKeyUmfang } from './key-umfang'
import { normalisiereBereiche, type BereichId } from './werkzeug-bereiche'
import {
  deleteMcpAccountKey,
  findMcpAccountKeyDoc,
  insertMcpAccountKey,
  listMcpAccountKeyDocs,
  updateMcpAccountKeyBereiche,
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
  /** Aufgabenbereiche (BR2); bei Schluesseln ohne Feld alle. */
  bereiche: BereichId[]
  /** `false` = Bestand ohne Feld (alle Bereiche, wie vor BR2). */
  bereicheGesetzt: boolean
  createdAt: string
  /** Letztes Oeffnen einer Library; `null` = noch nichts vermerkt. */
  zuletztVerwendetAt: string | null
}

/** Ein aufgeloester Key: wer handelt, in welchem Umfang. */
export interface McpAccountKeyInhaber {
  userEmail: string
  umfang: McpKeyUmfang
  /** Aufgabenbereiche des Schluessels (BR2). */
  bereiche: BereichId[]
  /** Hash des Schluessels, fuer den Vermerk „zuletzt verwendet“. */
  keyHash: string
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
 * Prueft die gewuenschten Bereiche. Ein voller Schluessel braucht seit BR3
 * eine Auswahl (kein stilles „Alles“ fuer neue Schluessel, E4); ein
 * Beleg-Schluessel hat keine. Nur der Bestand vor BR2 traegt kein Feld.
 */
export function normalizeMcpKeyBereiche(bereiche: unknown, umfang: McpKeyUmfang): BereichId[] | undefined {
  if (umfang === 'belege') {
    if (bereiche !== undefined) throw new McpKeyInputError('Ein Beleg-Schlüssel hat keine Bereiche (er nutzt die Werkzeuge nicht)')
    return undefined
  }
  try {
    return normalisiereBereiche(bereiche)
  } catch (error) {
    throw new McpKeyInputError(error instanceof Error ? error.message : String(error))
  }
}

/**
 * Legt einen WEITEREN Account-Key an und speichert seinen Hash.
 * Rueckgabe ist der einzige Moment, in dem der Klartext existiert.
 */
export async function createMcpAccountKey(userEmail: string, label: unknown, umfang: unknown, bereiche?: unknown): Promise<string> {
  const secret = requireSecret()
  const cleanLabel = normalizeMcpKeyLabel(label)
  const cleanUmfang = normalizeMcpKeyUmfang(umfang)
  const cleanBereiche = normalizeMcpKeyBereiche(bereiche, cleanUmfang)
  const existing = await listMcpAccountKeyDocs(userEmail)
  if (existing.length >= MAX_MCP_KEYS_PER_ACCOUNT) {
    throw new McpKeyInputError(
      `Höchstens ${MAX_MCP_KEYS_PER_ACCOUNT} Schlüssel pro Konto — bitte zuerst einen nicht mehr genutzten widerrufen`,
    )
  }
  const nonceHex = randomBytes(16).toString('hex')
  const key = await buildMcpAccountKey({ userEmail, nonceHex, secret })
  await insertMcpAccountKey({ userEmail, keyHash: await sha256Hex(key), label: cleanLabel, umfang: cleanUmfang, bereiche: cleanBereiche })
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
  return doc ? { userEmail, umfang: umfangAusEintrag(doc), bereiche: bereicheDes(doc), keyHash: doc.keyHash } : null
}

/** Ein Beleg-Schluessel nutzt keine Werkzeuge, also keine Bereiche; sonst die gespeicherten (ohne Feld alle). */
function bereicheDes(doc: { umfang?: McpKeyUmfang; bereiche?: BereichId[] }): BereichId[] {
  return umfangAusEintrag(doc) === 'belege' ? [] : bereicheAusEintrag(doc)
}

/** Liste fuer die Konto-Seite — ohne Key-Material. */
export async function listMcpAccountKeys(userEmail: string): Promise<McpAccountKeyInfo[]> {
  const docs = await listMcpAccountKeyDocs(userEmail)
  return docs.map((doc) => ({
    id: doc.keyHash.slice(0, KEY_ID_LENGTH),
    label: doc.label ?? null,
    umfang: umfangAusEintrag(doc),
    bereiche: bereicheDes(doc),
    bereicheGesetzt: doc.bereiche !== undefined,
    createdAt: doc.createdAt,
    zuletztVerwendetAt: doc.zuletztVerwendetAt ?? null,
  }))
}

/**
 * Aendert die Bereiche EINES Schluessels, ohne ihn neu auszugeben (BR3).
 * `false` = unter diesem Konto nicht vorhanden. Wirkt ab der naechsten Anfrage.
 */
export async function setMcpAccountKeyBereiche(userEmail: string, keyId: string, bereiche: unknown): Promise<boolean> {
  const kennung = pruefeKeyId(keyId)
  const match = (await listMcpAccountKeyDocs(userEmail)).find((doc) => doc.keyHash.startsWith(kennung))
  if (!match) return false
  const sauber = normalizeMcpKeyBereiche(bereiche, umfangAusEintrag(match))
  if (sauber === undefined) throw new McpKeyInputError('Ein Beleg-Schlüssel hat keine Bereiche')
  return updateMcpAccountKeyBereiche(userEmail, match.keyHash, sauber)
}

/** Prueft die oeffentliche Kennung eines Schluessels. */
function pruefeKeyId(keyId: string): string {
  if (!new RegExp(`^[0-9a-f]{${KEY_ID_LENGTH}}$`).test(keyId)) throw new McpKeyInputError('Ungültige Schlüssel-Kennung')
  return keyId
}

/** Widerruft EINEN Key ueber seine Kennung; `false` = unter diesem Konto nicht vorhanden. */
export async function revokeMcpAccountKey(userEmail: string, keyId: string): Promise<boolean> {
  const kennung = pruefeKeyId(keyId)
  const docs = await listMcpAccountKeyDocs(userEmail)
  const match = docs.find((doc) => doc.keyHash.startsWith(kennung))
  if (!match) return false
  return deleteMcpAccountKey(userEmail, match.keyHash)
}
