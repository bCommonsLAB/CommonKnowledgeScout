/**
 * @fileoverview Domaenen `chats` und `user_story_perspektiven` in PostgreSQL/PGlite (Welle P3).
 * Schnittstellen in `chats-speicher.ts`, Tabellen in `src/lib/db/schema/`.
 *
 * Gleich alte Chats kommen nach `chat_id` (MongoDB: natuerliche Reihenfolge).
 */

import 'server-only'
import { and, desc, eq, type SQL } from 'drizzle-orm'
import type { ProfilPerspektiveDto } from '@ks/contracts'
import type { Datenbank } from '@/lib/db/postgres'
import { chats, userStoryPerspektiven } from '@/lib/db/schema'
import type { Chat } from '@/types/chat'
import type { ChatBesitz, ChatsSpeicher, PerspektivenSpeicher } from './chats-speicher'

type Zeile = typeof chats.$inferSelect

/** Wie das MongoDB-Dokument: `userEmail` ODER `sessionId`, das andere fehlt. */
function alsChat(z: Zeile): Chat {
  const besitz = z.userEmail !== null ? { userEmail: z.userEmail } : z.sessionId !== null ? { sessionId: z.sessionId } : {}
  return { chatId: z.chatId, libraryId: z.libraryId, ...besitz, title: z.title, createdAt: z.createdAt, updatedAt: z.updatedAt }
}

function gehoert(besitz: ChatBesitz): SQL {
  return 'userEmail' in besitz ? eq(chats.userEmail, besitz.userEmail) : eq(chats.sessionId, besitz.sessionId)
}

export function sqlChats(db: Datenbank): ChatsSpeicher {
  return {
    async anlegen(chat) {
      await db.insert(chats).values({ ...chat, userEmail: chat.userEmail ?? null, sessionId: chat.sessionId ?? null })
    },
    async liste(libraryId, besitz, limit) {
      const zeilen = await db.select().from(chats).where(and(eq(chats.libraryId, libraryId), gehoert(besitz)))
        .orderBy(desc(chats.createdAt), chats.chatId).limit(limit)
      return zeilen.map(alsChat)
    },
    async lesen(chatId, besitz) {
      const [z] = await db.select().from(chats).where(and(eq(chats.chatId, chatId), gehoert(besitz)))
      return z ? alsChat(z) : null
    },
    async aendern(chatId, felder) {
      await db.update(chats).set(felder).where(eq(chats.chatId, chatId))
    },
    async loeschen(chatId, besitz) {
      const weg = await db.delete(chats).where(and(eq(chats.chatId, chatId), gehoert(besitz))).returning({ chatId: chats.chatId })
      return weg.length > 0
    },
  }
}

export function sqlPerspektiven(db: Datenbank): PerspektivenSpeicher {
  const t = userStoryPerspektiven
  return {
    async lesen(userEmail) {
      const [z] = await db.select({ perspektive: t.perspektive }).from(t).where(eq(t.userEmail, userEmail))
      return z ? (z.perspektive as ProfilPerspektiveDto) : null
    },
    async setzen(userEmail, perspektive, updatedAt) {
      await db.insert(t).values({ userEmail, perspektive, updatedAt })
        .onConflictDoUpdate({ target: t.userEmail, set: { perspektive, updatedAt } })
    },
  }
}
