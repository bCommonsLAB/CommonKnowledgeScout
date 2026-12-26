/**
 * @fileoverview Schnittstellen der Domaenen `chats` und `user_story_perspektiven` (Welle P3).
 *
 * Je zwei Umsetzungen: MongoDB (`chats-mongo.ts`, `user-story-perspektive-mongo.ts`)
 * und SQL (`chats-sql.ts`, `user-story-perspektive-sql.ts`). Fassaden sind
 * `src/lib/db/chats-repo.ts` und `user-story-perspektive-repo.ts`; die Wahl
 * trifft `src/lib/db/umsetzung.ts`. Ein- und Ausgaben sind einfache Daten
 * (Zielbild Betriebsarten §11, Leitplanke 1), ohne MongoDB-`_id`.
 */

import 'server-only'
import type { ProfilPerspektiveDto } from '@ks/contracts'
import type { Chat } from '@/types/chat'

/** Wem ein Chat gehoert: angemeldete Person (E-Mail) oder anonyme Sitzung. */
export type ChatBesitz = { userEmail: string } | { sessionId: string }

export const TITEL_ENTFERNT = 'Titel entfernt'
/** Titel ohne Text einer Frage. */
export const TITEL_OHNE_INHALT = [TITEL_ENTFERNT, 'Neuer Chat']

export interface ChatsSpeicher {
  anlegen(chat: Chat): Promise<void>
  /** Chats einer Library und Person, juengste zuerst. */
  liste(libraryId: string, besitz: ChatBesitz, limit: number): Promise<Chat[]>
  lesen(chatId: string, besitz: ChatBesitz): Promise<Chat | null>
  /** Setzt Felder eines Chats (ohne Besitz-Pruefung, wie bisher). */
  aendern(chatId: string, felder: { title?: string; updatedAt: Date }): Promise<void>
  loeschen(chatId: string, besitz: ChatBesitz): Promise<boolean>
  /** Nur fuer bewusstes Loeschen (`src/lib/quelle-loeschen/`), ueber alle Personen: Chats mit eigenem Titel. */
  anzahlMitTitel(libraryId: string, chatIds: string[]): Promise<number>
  /** Ersetzt diese Titel durch `TITEL_ENTFERNT`; `updatedAt` bleibt. */
  titelEntfernen(libraryId: string, chatIds: string[]): Promise<number>
}

export interface PerspektivenSpeicher {
  lesen(userEmail: string): Promise<ProfilPerspektiveDto | null>
  /** Ersetzt die Perspektive der Person; `updatedAt` als ISO-Text. */
  setzen(userEmail: string, perspektive: ProfilPerspektiveDto, updatedAt: string): Promise<void>
}
