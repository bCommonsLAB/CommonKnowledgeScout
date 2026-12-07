/**
 * @fileoverview Chats Repository
 *
 * @description
 * Fassade der Domaene `chats` (Welle P3, Plan `library-lebenszyklus` §11.7).
 * Chats gehoeren angemeldeten Personen (E-Mail) oder anonymen Sitzungen
 * (Session-ID). Die Daten liegen je nach `KS_DB_MODE` in MongoDB oder
 * PostgreSQL/PGlite; Schnittstelle und Umsetzungen in
 * `src/lib/repositories/chats-*.ts`.
 *
 * @module chat
 *
 * @usedIn
 * - src/app/api/chat: Chat API routes use repository
 */

import 'server-only'
import crypto from 'crypto'
import type { Chat } from '@/types/chat'
import { waehleUmsetzung } from './umsetzung'
import { mongoChats } from '@/lib/repositories/chats-mongo'
import type { ChatBesitz, ChatsSpeicher } from '@/lib/repositories/chats-speicher'
import { sqlChats } from '@/lib/repositories/chats-sql'

function chats(): Promise<ChatsSpeicher> {
  return waehleUmsetzung({ mongodb: mongoChats, postgres: sqlChats })
}

/** E-Mail-Adresse (enthaelt `@`) oder Session-ID fuer anonyme Nutzer. */
function besitzVon(userEmailOrSessionId: string): ChatBesitz {
  return userEmailOrSessionId.includes('@') ? { userEmail: userEmailOrSessionId } : { sessionId: userEmailOrSessionId }
}

/**
 * Erstellt einen neuen Chat
 *
 * @param libraryId Bibliothek-ID
 * @param userEmailOrSessionId E-Mail-Adresse des Benutzers oder Session-ID für anonyme Nutzer
 * @param title Chat-Titel (max. ~60 Zeichen)
 * @returns Chat-ID des erstellten Chats
 */
export async function createChat(libraryId: string, userEmailOrSessionId: string, title: string): Promise<string> {
  const chatId = crypto.randomUUID()
  const now = new Date()
  const payload: Chat = {
    chatId,
    libraryId,
    ...besitzVon(userEmailOrSessionId),
    title: title.slice(0, 60), // Stelle sicher, dass Titel nicht länger als 60 Zeichen ist
    createdAt: now,
    updatedAt: now,
  }
  await (await chats()).anlegen(payload)
  return chatId
}

/**
 * Listet alle Chats für eine Bibliothek und einen Benutzer oder eine Session,
 * sortiert nach createdAt (neueste zuerst); höchstens `limit` (Standard 50, 1–100).
 */
export async function listChats(libraryId: string, userEmailOrSessionId: string, limit?: number): Promise<Chat[]> {
  const lim = Math.max(1, Math.min(100, Number(limit ?? 50)))
  return (await chats()).liste(libraryId, besitzVon(userEmailOrSessionId), lim)
}

/** Lädt einen Chat anhand seiner ID, nur für dieselbe Person bzw. Session; null, wenn nicht gefunden. */
export async function getChatById(chatId: string, userEmailOrSessionId: string): Promise<Chat | null> {
  return (await chats()).lesen(chatId, besitzVon(userEmailOrSessionId))
}

/** Aktualisiert den Titel eines Chats (max. ~60 Zeichen). */
export async function updateChatTitle(chatId: string, title: string): Promise<void> {
  await (await chats()).aendern(chatId, { title: title.slice(0, 60), updatedAt: new Date() })
}

/** Aktualisiert das updatedAt-Feld eines Chats (z.B. wenn eine neue Query hinzugefügt wird). */
export async function touchChat(chatId: string): Promise<void> {
  await (await chats()).aendern(chatId, { updatedAt: new Date() })
}

/** Löscht einen Chat der Person bzw. Session; true, wenn gelöscht. */
export async function deleteChat(chatId: string, userEmailOrSessionId: string): Promise<boolean> {
  return (await chats()).loeschen(chatId, besitzVon(userEmailOrSessionId))
}
