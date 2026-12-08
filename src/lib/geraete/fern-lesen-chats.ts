/**
 * @fileoverview Lesende Fern-Aufrufe fuer Chats und ihren Fragenverlauf (Welle H2).
 *
 * Chats und Fragen gehoeren einer Person: Die Web-Instanz liest immer als die
 * Person des Schluessels. Ein Chat oder eine Frage aus einer anderen Library
 * als der gepruefen ist fuer diesen Aufruf nicht da (null bzw. fehlt), auch
 * wenn sie der Person gehoert. Einzelne Fragen laufen ueber die Fassade, die
 * auch die Themenuebersicht anderer freigibt (`query-log-zugriff`).
 */
import 'server-only'
import { chatsSpeicher } from '@/lib/db/chats-repo'
import { fragenSpeicher, getQueryLogById } from '@/lib/db/queries-repo'
import { ganzzahl, text, textOderLeer } from './fern-argumente'
import { libraryAus, type FernEintrag } from './fern-eintrag'

export const FERN_LESEN_CHATS: Record<string, FernEintrag> = {
  'chats.liste': {
    recht: 'library-lesen',
    ausfuehren: async (k) => {
      const id = libraryAus(k).id
      return (await chatsSpeicher(id)).liste(id, { userEmail: k.person.userEmail }, ganzzahl(k.argumente, 'limit', 1, 100))
    },
  },
  'chats.lesen': {
    recht: 'library-lesen',
    ausfuehren: async (k) => {
      const id = libraryAus(k).id
      const chat = await (await chatsSpeicher(id)).lesen(text(k.argumente, 'chatId'), { userEmail: k.person.userEmail })
      return chat && chat.libraryId === id ? chat : null
    },
  },
  'fragen.lesen': {
    recht: 'library-lesen',
    ausfuehren: async (k) =>
      getQueryLogById({ libraryId: libraryAus(k).id, queryId: text(k.argumente, 'queryId'), userEmail: k.person.userEmail }),
  },
  'fragen.juengste': {
    recht: 'library-lesen',
    ausfuehren: async (k) => {
      const id = libraryAus(k).id
      const chatId = textOderLeer(k.argumente, 'chatId')
      const logs = await (await fragenSpeicher({ libraryId: id })).juengste(
        { userEmail: k.person.userEmail },
        chatId ? { chatId } : { libraryId: id },
        ganzzahl(k.argumente, 'limit', 1, 100),
      )
      return logs.filter((l) => l.libraryId === id)
    },
  },
}
