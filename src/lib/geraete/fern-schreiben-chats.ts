/**
 * @fileoverview Schreibende Fern-Aufrufe fuer Chats und Fragen (Welle H3).
 *
 * Fragen stellen legt Chats und Fragen der Person ab: Recht
 * `library-eigenes` (wer lesen darf, darf fragen; ADR 0011 „Eigenes“).
 * Geschrieben wird nur Eigenes: Person und Library setzt die Web-Instanz,
 * nie das Geraet; aendern und loeschen geht nur an einem Chat oder einer
 * Frage, die der Person in DIESER Library gehoert — sonst 400 mit Grund,
 * ohne zu verraten, ob es den Eintrag gibt.
 *
 * Die Cache-Abfrage einer Frage liest Antworten anderer (wie der Chat der
 * Web-Instanz); ihre Person verlaesst die Web-Instanz dabei nicht.
 */
import 'server-only'
import { normalizeEmail } from '@/lib/auth/user-email'
import { chatsSpeicher } from '@/lib/db/chats-repo'
import { fragenSpeicher } from '@/lib/db/queries-repo'
import type { Chat } from '@/types/chat'
import type { QueryLog, QueryRetrievalStep } from '@/types/query-log'
import { datum, FernArgumentFehler, objekt, text, textOderLeer } from './fern-argumente'
import { libraryAus, type FernEintrag, type FernKontext } from './fern-eintrag'

const MAX_TITEL = 300
/** Felder, die eine Frage festlegen und nie ueber die Leitung geaendert werden. */
const KENNFELDER = ['_id', 'queryId', 'libraryId', 'chatId', 'userEmail', 'sessionId'] as const

function istPerson(k: FernKontext, email: string | undefined): boolean {
  return typeof email === 'string' && normalizeEmail(email) === normalizeEmail(k.person.userEmail)
}

async function eigenerChat(k: FernKontext, chatId: string): Promise<Chat> {
  const id = libraryAus(k).id
  const chat = await (await chatsSpeicher(id)).lesen(chatId, { userEmail: k.person.userEmail })
  if (!chat || chat.libraryId !== id || !istPerson(k, chat.userEmail)) {
    throw new FernArgumentFehler('Diesen Chat gibt es in dieser Library für dich nicht.')
  }
  return chat
}

async function eigeneFrage(k: FernKontext, queryId: string): Promise<QueryLog> {
  const id = libraryAus(k).id
  const log = await (await fragenSpeicher({ libraryId: id })).lesen(id, queryId)
  if (!log || log.libraryId !== id || !istPerson(k, log.userEmail)) {
    throw new FernArgumentFehler('Diese Frage gibt es in dieser Library für dich nicht.')
  }
  return log
}

function titel(a: Record<string, unknown>): string {
  const t = text(a, 'title')
  if (t.length > MAX_TITEL) throw new FernArgumentFehler(`Titel länger als ${MAX_TITEL} Zeichen.`)
  return t
}

/** Felder einer Aenderung ohne Kennfelder; ein Kennfeld ist ein Fehler. */
function aenderung(a: Record<string, unknown>): Partial<QueryLog> {
  const felder = objekt(a, 'felder')
  const verboten = KENNFELDER.filter((f) => f in felder)
  if (verboten.length > 0) throw new FernArgumentFehler(`Diese Felder lassen sich nicht ändern: ${verboten.join(', ')}`)
  return felder as Partial<QueryLog>
}

function mitRecht(lauf: (k: FernKontext) => Promise<unknown>): FernEintrag {
  return { recht: 'library-eigenes', ausfuehren: lauf }
}

export const FERN_SCHREIBEN_CHATS: Record<string, FernEintrag> = {
  'chats.anlegen': mitRecht(async (k) => {
    const id = libraryAus(k).id
    const roh = objekt(k.argumente, 'chat')
    const chat: Chat = {
      chatId: text(roh, 'chatId'), libraryId: id, userEmail: k.person.userEmail,
      title: titel(roh), createdAt: datum(roh, 'createdAt'), updatedAt: datum(roh, 'updatedAt'),
    }
    await (await chatsSpeicher(id)).anlegen(chat)
    return { ok: true }
  }),
  'chats.aendern': mitRecht(async (k) => {
    const chat = await eigenerChat(k, text(k.argumente, 'chatId'))
    const neuerTitel = k.argumente.title === undefined ? undefined : titel(k.argumente)
    await (await chatsSpeicher(chat.libraryId)).aendern(chat.chatId, { title: neuerTitel, updatedAt: datum(k.argumente, 'updatedAt') })
    return { ok: true }
  }),
  'chats.loeschen': mitRecht(async (k) => {
    const chat = await eigenerChat(k, text(k.argumente, 'chatId'))
    return { ok: true, geloescht: await (await chatsSpeicher(chat.libraryId)).loeschen(chat.chatId, { userEmail: k.person.userEmail }) }
  }),
  'fragen.anlegen': mitRecht(async (k) => {
    const id = libraryAus(k).id
    const roh = objekt(k.argumente, 'log')
    const chatId = textOderLeer(roh, 'chatId')
    if (chatId) await eigenerChat(k, chatId)
    const log = { ...roh, queryId: text(roh, 'queryId'), libraryId: id, userEmail: k.person.userEmail, createdAt: datum(roh, 'createdAt') } as QueryLog
    delete log.sessionId
    await (await fragenSpeicher({ libraryId: id })).anlegen(log)
    return { ok: true }
  }),
  'fragen.schrittAnhaengen': mitRecht(async (k) => {
    const log = await eigeneFrage(k, text(k.argumente, 'queryId'))
    const schritt = objekt(k.argumente, 'schritt') as unknown as QueryRetrievalStep
    await (await fragenSpeicher({ libraryId: log.libraryId })).schrittAnhaengen(log.queryId, schritt)
    return { ok: true }
  }),
  'fragen.teilweiseAendern': mitRecht(async (k) => {
    const log = await eigeneFrage(k, text(k.argumente, 'queryId'))
    await (await fragenSpeicher({ libraryId: log.libraryId })).teilweiseAendern(log.queryId, aenderung(k.argumente))
    return { ok: true }
  }),
  'fragen.loeschen': mitRecht(async (k) => {
    const log = await eigeneFrage(k, text(k.argumente, 'queryId'))
    return { ok: true, geloescht: await (await fragenSpeicher({ libraryId: log.libraryId })).loeschen(log.queryId, { userEmail: k.person.userEmail }) }
  }),
  'fragen.cacheTreffer': mitRecht(async (k) => {
    const id = libraryAus(k).id
    const treffer = await (await fragenSpeicher({ libraryId: id })).cacheTreffer(text(k.argumente, 'cacheHash'), id)
    if (!treffer) return null
    const ohnePerson: Partial<QueryLog> = { ...treffer }
    delete ohnePerson.userEmail
    delete ohnePerson.sessionId
    return ohnePerson
  }),
}
