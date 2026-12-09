/**
 * @fileoverview Den Secretary vom Geraet aus rufen, mit Ticket oder eigenem Secretary (Welle T2).
 *
 * Fuer einen Auftrag einer verbundenen Library, den dieses Geraet selbst
 * ausfuehrt (E10 (b), 08.12.2026). Vorbild ist der direkte Weg der
 * Desktop-App (`offline-callback.ts`): kein Rueckruf, das Geraet holt ab.
 *
 * 1. Weg (`secretary-weg.ts`): Ticket der Web-Instanz oder eigener Secretary.
 *    Der Weg steht im Ergebnis (`weg`), der Aufrufer schreibt ihn an den
 *    Auftrag (`secretaryWegVermerk`). Scheitert er, gibt es keinen Wechsel.
 * 2. Gab es schon eine Auftragsnummer (Merker am Auftrag), wird zuerst
 *    abgeholt statt neu gesendet (`geraetAuftragWiederaufnehmen`).
 * 3. Senden: die Datei als ein Block mit fester Laenge; beim Ticket mit
 *    `X-Secretary-Ticket`, beim eigenen mit dessen Schluessel.
 * 4. Routen ohne Auftrag: Ergebnis direkt aus der Antwort. Routen mit
 *    Auftrag: Nummer merken (`beiAuftragsnummer`), Status abfragen, Teile
 *    abholen, loeschen (`secretary-auftrag-abholen.ts`). Audio und Video
 *    laufen seit T1b mit Ticket als Auftrag, beim eigenen Secretary sofort
 *    (`routenArtAufWeg`). Text-Routen gehen ueber `transformer-vom-geraet.ts`.
 *
 * Ablehnungen des Secretary (401, 403, 409, 411, 413 …) kommen als
 * `SecretaryGeraetFehler` mit Klartext; die Web-Instanz verweigert ein
 * Ticket als `WebInstanzFehler`. Gerufen vom Geraete-Zweig der Start-Route
 * (`geraet-auftrag-ausfuehren.ts`, Welle H4b) fuer Auftraege, die dieses
 * Geraet selbst ausfuehrt; die Freigabe je Datei entscheidet die Start-Route
 * vorher (F1–F3).
 */
import 'server-only'
import type { ExternalJob } from '@/types/external-job'
import { ABHOL_KOPF, istTextRoute, istTicketRoute, TICKET_FORMULAR_PUFFER, TICKET_KOPF, TICKET_ROUTEN, type TicketRoute } from '@/lib/geraete/secretary-ticket-format'
import { ticketUeberLeitung, type SecretaryWeg } from '@/lib/verbindung/secretary-weg'
import { auftragAbholen, type AbholErgebnis, type WartenOptionen } from './secretary-auftrag-abholen'
import { formularKoerper, secretaryAdresse, secretaryFehlerAus, type GeraetDatei } from './secretary-geraet-anfrage'
import { getSecretaryAuthHeaders } from './secretary-url'
import { geraetAuftragWiederaufnehmen, wiederaufnahmeMerken, type GeraetAbholZugang, type NeuGrund } from './secretary-wiederaufnahme'

/** Welcher Secretary lief; kommt an den Auftrag. */
export interface WegVermerk {
  art: SecretaryWeg['art']
  adresse: string
}

/** Patch fuer `setSecretaryTiming`: welcher Secretary diesen Auftrag ausfuehrt. */
export function secretaryWegVermerk(weg: WegVermerk): Record<string, unknown> {
  return { weg: { art: weg.art, adresse: weg.adresse, am: new Date().toISOString() } }
}

export interface SecretaryVomGeraetEingaben {
  weg: SecretaryWeg
  /** Kennung des Auftrags in KnowledgeScout (steht im Ticket). */
  auftrag: string
  pfad: TicketRoute
  datei: GeraetDatei
  felder?: Record<string, string>
  /** Auftrag mit Merker aus einem frueheren Lauf (`parameters.timings.secretary`). */
  job?: Pick<ExternalJob, 'parameters'>
  /** Nach dem 202: Patch mit Merker und Weg, vom Aufrufer an den Auftrag zu schreiben. */
  beiAuftragsnummer?: (patch: Record<string, unknown>) => Promise<void>
  /** Ticket holen; Vorgabe ueber die Leitung (`secretary.ticket`). */
  ticketHolen?: typeof ticketUeberLeitung
  warten?: Partial<WartenOptionen>
  onProgress?: (prozent: number, meldung: string) => void
}

export type SecretaryVomGeraetErgebnis = { weg: WegVermerk; neuGesendetWeil?: NeuGrund } & (
  | { art: 'sofort'; antwort: Record<string, unknown> }
  | { art: 'auftrag'; secretaryJobId: string; abholung: AbholErgebnis; wiederaufgenommen: boolean }
)

const JOB_KENNUNG = /^[A-Za-z0-9_-]{1,100}$/

/**
 * Ohne Ticket (Dienst-Schluessel des eigenen Secretary, ohne `callback_url`)
 * antworten Audio und Video weiter sofort; nur mit Ticket laufen sie seit T1b
 * als Auftrag (`docs/tickets-web-instanz.md` §3).
 */
const OHNE_TICKET_SOFORT: ReadonlySet<string> = new Set(['/api/audio/process', '/api/video/process'])

/** Antwortet der Secretary auf diesem Weg mit Auftrag (202) oder sofort? */
export function routenArtAufWeg(pfad: TicketRoute, weg: Pick<SecretaryWeg, 'art'>): 'auftrag' | 'sofort' {
  if (weg.art === 'eigener-secretary' && OHNE_TICKET_SOFORT.has(pfad)) return 'sofort'
  return TICKET_ROUTEN[pfad]
}

function abholZugang(weg: SecretaryWeg): GeraetAbholZugang {
  return weg.art === 'ticket-web-instanz'
    ? { art: 'ticket-web-instanz' }
    : { art: 'eigener-secretary', adresse: weg.adresse, kopf: getSecretaryAuthHeaders({ overrideApiKey: weg.schluessel }) }
}

/** Adresse und Kopfzeilen fuer das Senden; beim Ticket erst jetzt geholt. */
async function sendeZugang(e: SecretaryVomGeraetEingaben, dateiGroesse: number): Promise<{ adresse: string; kopf: Record<string, string> }> {
  if (e.weg.art === 'eigener-secretary') return { adresse: e.weg.adresse, kopf: getSecretaryAuthHeaders({ overrideApiKey: e.weg.schluessel }) }
  const ticket = await (e.ticketHolen ?? ticketUeberLeitung)(e.weg.ort, { auftrag: e.auftrag, pfad: e.pfad, dateiGroesse })
  return { adresse: ticket.adresse, kopf: { [TICKET_KOPF]: ticket.ticket } }
}

export async function secretaryVomGeraet(e: SecretaryVomGeraetEingaben): Promise<SecretaryVomGeraetErgebnis> {
  if (!istTicketRoute(e.pfad)) throw new Error(`Für ${JSON.stringify(e.pfad)} ruft das Gerät den Secretary nicht.`)
  if (istTextRoute(e.pfad)) throw new Error(`${e.pfad} nimmt keine Datei; Text-Routen ruft das Gerät über transformerSenderVomGeraet.`)
  const mitAuftrag = routenArtAufWeg(e.pfad, e.weg) === 'auftrag'

  let neuGesendetWeil: NeuGrund | undefined
  if (mitAuftrag && e.job) {
    const alt = await geraetAuftragWiederaufnehmen(e.job, abholZugang(e.weg), e.warten, e.onProgress)
    if (alt.art === 'abgeholt') {
      const weg: WegVermerk = { art: e.weg.art, adresse: alt.basis }
      return { art: 'auftrag', weg, secretaryJobId: alt.secretaryJobId, abholung: alt.abholung, wiederaufgenommen: true }
    }
    if (alt.grund !== 'keiner') neuGesendetWeil = alt.grund
  }

  const { koerper, inhaltsTyp } = formularKoerper(e.felder ?? {}, e.datei)
  const dateiGroesse = e.datei.inhalt.length
  if (dateiGroesse === 0) throw new Error(`Die Datei ${e.datei.name} ist leer; der Secretary bekommt nichts.`)
  if (koerper.length > dateiGroesse + TICKET_FORMULAR_PUFFER) {
    throw new Error(`Die Formularfelder sind zu groß (mehr als ${TICKET_FORMULAR_PUFFER} Bytes neben der Datei).`)
  }
  const zugang = await sendeZugang(e, dateiGroesse)
  const weg: WegVermerk = { art: e.weg.art, adresse: zugang.adresse }
  const antwort = await fetch(secretaryAdresse(zugang.adresse, e.pfad), {
    method: 'POST',
    headers: { ...zugang.kopf, 'Content-Type': inhaltsTyp, 'Content-Length': String(koerper.length) },
    body: koerper,
  })
  if (!antwort.ok) throw await secretaryFehlerAus(antwort, `Senden an den Secretary (${e.pfad})`)
  const daten = (await antwort.json().catch(() => null)) as Record<string, unknown> | null
  if (daten === null || typeof daten !== 'object') throw new Error(`Der Secretary antwortet auf ${e.pfad} ohne JSON.`)
  if (daten.status === 'error') throw new Error(`Der Secretary meldet einen Fehler auf ${e.pfad}: ${JSON.stringify(daten.error ?? null)}`)
  if (!mitAuftrag) return { art: 'sofort', weg, antwort: daten, ...(neuGesendetWeil ? { neuGesendetWeil } : {}) }

  const secretaryJobId = (daten.job as { id?: unknown } | undefined)?.id
  const abholschluessel = daten.abholschluessel
  if (typeof secretaryJobId !== 'string' || !JOB_KENNUNG.test(secretaryJobId)) throw new Error(`Der Secretary nennt auf ${e.pfad} keine Auftragsnummer.`)
  const mitTicket = e.weg.art === 'ticket-web-instanz'
  let schluessel: string | undefined
  if (mitTicket) {
    if (typeof abholschluessel !== 'string' || abholschluessel === '') throw new Error(`Der Secretary nennt für Auftrag ${secretaryJobId} keinen Abholschlüssel.`)
    schluessel = abholschluessel
  }
  await e.beiAuftragsnummer?.({ ...wiederaufnahmeMerken(secretaryJobId, zugang.adresse, schluessel), ...secretaryWegVermerk(weg) })
  const kopf = schluessel === undefined ? zugang.kopf : { [ABHOL_KOPF]: schluessel }
  const abholung = await auftragAbholen({ basis: zugang.adresse, secretaryJobId, kopf, ticket: mitTicket, warten: e.warten, onProgress: e.onProgress })
  return { art: 'auftrag', weg, secretaryJobId, abholung, wiederaufgenommen: false, ...(neuGesendetWeil ? { neuGesendetWeil } : {}) }
}
