/**
 * @fileoverview Dritte Umsetzung der Domaene `chats`: ueber die Web-Instanz (Welle H2).
 *
 * Lesen geht an die Fern-Route (`chats.liste`, `chats.lesen`). Die Person
 * ist dort die des Geraete-Schluessels; der `besitz` dieser Instanz geht
 * nicht ueber die Leitung (`fern-daten.ts`). Anlegen, Aendern und Loeschen
 * kommen mit Welle H3.
 */
import 'server-only'
import type { Chat } from '@/types/chat'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { alsListe, alsObjektOderNull, fernLesen, schreibenKommtMitH3 } from '@/lib/verbindung/fern-lesen'
import type { ChatsSpeicher } from './chats-speicher'

export function webChats(ort: WebInstanzOrt): ChatsSpeicher {
  return {
    anlegen: async () => schreibenKommtMitH3('Chat anlegen'),
    async liste(libraryId, _besitz, limit) {
      if (libraryId !== ort.libraryId) throw new Error(`Chats der Library ${libraryId} über den Ort von ${ort.libraryId} gelesen.`)
      return alsListe<Chat>(await fernLesen(ort, 'chats.liste', { limit }), 'chats.liste')
    },
    async lesen(chatId) {
      return alsObjektOderNull<Chat>(await fernLesen(ort, 'chats.lesen', { chatId }), 'chats.lesen')
    },
    aendern: async () => schreibenKommtMitH3('Chat ändern'),
    loeschen: async () => schreibenKommtMitH3('Chat löschen'),
  }
}
