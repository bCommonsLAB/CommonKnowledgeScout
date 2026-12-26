/**
 * @fileoverview Dritte Umsetzung der Domaene `chats`: ueber die Web-Instanz (Wellen H2, H3).
 *
 * Lesen geht an die Fern-Route (`chats.liste`, `chats.lesen`), Anlegen,
 * Aendern und Loeschen (H3) an `chats.anlegen|aendern|loeschen` mit dem Recht
 * `library-eigenes`. Die Person ist dort die des Geraete-Schluessels; der
 * `besitz` dieser Instanz und die lokale Kennung gehen nicht ueber die
 * Leitung (`fern-daten.ts`). Die Web-Instanz aendert nur eigene Chats.
 */
import 'server-only'
import type { Chat } from '@/types/chat'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { alsErledigt, alsListe, alsObjektOderNull, fernLesen, fernSchreiben } from '@/lib/verbindung/fern-lesen'
import type { ChatsSpeicher } from './chats-speicher'

function gleicheLibrary(ort: WebInstanzOrt, libraryId: string): void {
  if (libraryId !== ort.libraryId) throw new Error(`Chats der Library ${libraryId} über den Ort von ${ort.libraryId} gelesen.`)
}

function nurAnDerWebInstanz(): never {
  throw new Error('Titel fremder Chats prüft und entfernt nur die Web-Instanz selbst.')
}

export function webChats(ort: WebInstanzOrt): ChatsSpeicher {
  return {
    async anlegen(chat) {
      gleicheLibrary(ort, chat.libraryId)
      const { chatId, title, createdAt, updatedAt } = chat
      alsErledigt(await fernSchreiben(ort, 'chats.anlegen', { chat: { chatId, title, createdAt, updatedAt } }), 'chats.anlegen')
    },
    async liste(libraryId, _besitz, limit) {
      gleicheLibrary(ort, libraryId)
      return alsListe<Chat>(await fernLesen(ort, 'chats.liste', { limit }), 'chats.liste')
    },
    async lesen(chatId) {
      return alsObjektOderNull<Chat>(await fernLesen(ort, 'chats.lesen', { chatId }), 'chats.lesen')
    },
    async aendern(chatId, felder) {
      alsErledigt(await fernSchreiben(ort, 'chats.aendern', { chatId, ...felder }), 'chats.aendern')
    },
    async loeschen(chatId) {
      const roh = await fernSchreiben(ort, 'chats.loeschen', { chatId })
      alsErledigt(roh, 'chats.loeschen')
      return (roh as { geloescht?: unknown }).geloescht === true
    },
    anzahlMitTitel: async () => nurAnDerWebInstanz(),
    titelEntfernen: async () => nurAnDerWebInstanz(),
  }
}
