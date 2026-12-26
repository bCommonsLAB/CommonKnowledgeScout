/**
 * @fileoverview Domaene `chats` in MongoDB (Server), Welle P3.
 *
 * Schnittstelle in `chats-speicher.ts`, Fassade `src/lib/db/chats-repo.ts`.
 * Abfragen unveraendert aus dem frueheren Repo; die Ausgaben kommen ohne `_id`.
 */

import 'server-only'
import { getCollection } from '@/lib/mongodb-service'
import type { Collection, UpdateFilter, WithId } from 'mongodb'
import type { Chat } from '@/types/chat'
import { TITEL_ENTFERNT, TITEL_OHNE_INHALT, type ChatsSpeicher } from './chats-speicher'

const COLLECTION_NAME = 'chats'

/**
 * Gibt die MongoDB-Collection für Chats zurück und erstellt Indizes
 */
async function getChatsCollection(): Promise<Collection<Chat>> {
  const col = await getCollection<Chat>(COLLECTION_NAME)
  try {
    await Promise.all([
      col.createIndex({ chatId: 1 }, { unique: true, name: 'chatId_unique' }),
      col.createIndex({ libraryId: 1, userEmail: 1, createdAt: -1 }, { name: 'library_user_createdAt_desc' }),
      col.createIndex({ libraryId: 1, sessionId: 1, createdAt: -1 }, { name: 'library_session_createdAt_desc' }),
      col.createIndex({ userEmail: 1, createdAt: -1 }, { name: 'user_createdAt_desc' }),
      col.createIndex({ sessionId: 1, createdAt: -1 }, { name: 'session_createdAt_desc' }),
    ])
  } catch {
    // Indizes existieren bereits oder Fehler beim Erstellen (ignorieren)
  }
  return col
}

/** Ohne `_id` (Leitplanke 1: keine Treiber-Formen nach aussen). */
function alsChat(doc: WithId<Chat>): Chat {
  const { _id: _ignoriert, ...chat } = doc
  return chat
}

export function mongoChats(): ChatsSpeicher {
  return {
    async anlegen(chat) {
      const col = await getChatsCollection()
      await col.insertOne({ ...chat })
    },
    async liste(libraryId, besitz, limit) {
      const col = await getChatsCollection()
      const docs = await col.find({ libraryId, ...besitz }).sort({ createdAt: -1 }).limit(limit).toArray()
      return docs.map(alsChat)
    },
    async lesen(chatId, besitz) {
      const col = await getChatsCollection()
      const doc = await col.findOne({ chatId, ...besitz })
      return doc ? alsChat(doc) : null
    },
    async aendern(chatId, felder) {
      const col = await getChatsCollection()
      const update: UpdateFilter<Chat> = { $set: felder }
      await col.updateOne({ chatId }, update)
    },
    async loeschen(chatId, besitz) {
      const col = await getChatsCollection()
      const result = await col.deleteOne({ chatId, ...besitz })
      return result.deletedCount > 0
    },
    async anzahlMitTitel(libraryId, chatIds) {
      return (await getChatsCollection()).countDocuments({ libraryId, chatId: { $in: chatIds }, title: { $nin: TITEL_OHNE_INHALT } })
    },
    async titelEntfernen(libraryId, chatIds) {
      const col = await getChatsCollection()
      return (await col.updateMany({ libraryId, chatId: { $in: chatIds }, title: { $nin: TITEL_OHNE_INHALT } }, { $set: { title: TITEL_ENTFERNT } })).modifiedCount
    },
  }
}
