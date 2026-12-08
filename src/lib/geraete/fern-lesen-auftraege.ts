/**
 * @fileoverview Lesende Fern-Aufrufe der Auftraege einer Library (Welle H4).
 *
 * Recht `library-lesen`: Wer die Library lesen darf, sieht seine EIGENEN
 * Auftraege darin — so wie die Auftragsliste im Browser (`GET
 * /api/external/jobs` filtert nach der angemeldeten Person). Auftraege
 * anderer Personen gehen nie ueber die Leitung; „gibt es nicht“ und „gehoert
 * dir nicht“ sind dieselbe Antwort (null).
 *
 * Filter kommen als feste Felder, nicht als Abfrage: Status aus der Liste der
 * bekannten Status, Batch-Name, Batch-Kennung und Suchtext als Text mit
 * Laengengrenze, Seite als Zahlen mit Grenzen.
 */
import 'server-only'
import { AUFTRAGS_SUCHEN, auftraegeDerLibrary, type AuftragsFilter, type AuftragsSuche, type AuftragsZaehlFilter } from '@/lib/repositories/auftraege-der-library'
import type { ExternalJobStatus } from '@/types/external-job'
import { FernArgumentFehler, ganzzahl, text, textListe, textOderLeer } from './fern-argumente'
import { AUFTRAGS_KENNUNG, auftragFuerLeitung } from './fern-auftrag-leitung'
import { libraryAus, type FernEintrag, type FernKontext } from './fern-eintrag'

const STATUS: ReadonlySet<string> = new Set<ExternalJobStatus>(['queued', 'running', 'completed', 'failed', 'pending-storage'])
const TEXT_GRENZE = 200

function kurzerText(a: Record<string, unknown>, name: string): string | undefined {
  const w = textOderLeer(a, name)
  if (w !== undefined && w.length > TEXT_GRENZE) throw new FernArgumentFehler(`Argument „${name}“ ist länger als ${TEXT_GRENZE} Zeichen.`)
  return w
}

/** Kennung eines Auftrags, nach Muster geprueft. */
export function auftragsKennung(a: Record<string, unknown>): string {
  const w = text(a, 'jobId')
  if (!AUFTRAGS_KENNUNG.test(w)) throw new FernArgumentFehler(`Unzulässige Auftrags-Kennung: ${JSON.stringify(w)}`)
  return w
}

function zaehlFilter(a: Record<string, unknown>): AuftragsZaehlFilter {
  return { batchName: kurzerText(a, 'batchName'), batchId: kurzerText(a, 'batchId') }
}

function listenFilter(a: Record<string, unknown>): AuftragsFilter {
  let status: ExternalJobStatus[] | undefined
  if (a.status !== undefined) {
    const liste = textListe(a, 'status', STATUS.size)
    const unbekannt = liste.find((s) => !STATUS.has(s))
    if (unbekannt !== undefined) throw new FernArgumentFehler(`Unbekannter Auftrags-Status: ${JSON.stringify(unbekannt)}`)
    status = liste as ExternalJobStatus[]
  }
  return { ...zaehlFilter(a), status, q: kurzerText(a, 'q') }
}

function suche(a: Record<string, unknown>): AuftragsSuche {
  const nach = text(a, 'nach')
  if (!AUFTRAGS_SUCHEN.has(nach as AuftragsSuche['nach'])) throw new FernArgumentFehler(`Unbekannte Suche: ${JSON.stringify(nach)}`)
  switch (nach as AuftragsSuche['nach']) {
    case 'quelle-id':
      return { nach: 'quelle-id', itemId: text(a, 'itemId') }
    case 'quelle-name':
      return { nach: 'quelle-name', name: text(a, 'name') }
    case 'datei-id':
      return { nach: 'datei-id', fileId: text(a, 'fileId') }
    default:
      throw new FernArgumentFehler(`Unbekannte Suche: ${JSON.stringify(nach)}`)
  }
}

async function auftraege(k: FernKontext) {
  return auftraegeDerLibrary(libraryAus(k).id)
}

export const FERN_LESEN_AUFTRAEGE: Record<string, FernEintrag> = {
  'auftraege.liste': {
    recht: 'library-lesen',
    ausfuehren: async (k) => {
      const seite = { skip: ganzzahl(k.argumente, 'skip', 0, 1_000_000), limit: ganzzahl(k.argumente, 'limit', 1, 100) }
      const { items, total } = await (await auftraege(k)).liste(k.person.userEmail, listenFilter(k.argumente), seite)
      return { items: items.map(auftragFuerLeitung), total }
    },
  },
  'auftraege.lesen': {
    recht: 'library-lesen',
    ausfuehren: async (k) => {
      const job = await (await auftraege(k)).holen(k.person.userEmail, auftragsKennung(k.argumente))
      return job ? auftragFuerLeitung(job) : null
    },
  },
  'auftraege.zaehlen': {
    recht: 'library-lesen',
    ausfuehren: async (k) => (await auftraege(k)).zaehleNachStatus(k.person.userEmail, zaehlFilter(k.argumente)),
  },
  'auftraege.batchNamen': {
    recht: 'library-lesen',
    ausfuehren: async (k) => (await auftraege(k)).batchNamen(k.person.userEmail),
  },
  'auftraege.aeltesteWartende': {
    recht: 'library-lesen',
    ausfuehren: async (k) => ({ zeit: await (await auftraege(k)).aeltesteWartende(k.person.userEmail, zaehlFilter(k.argumente)) }),
  },
  'auftraege.neuester': {
    recht: 'library-lesen',
    ausfuehren: async (k) => {
      const job = await (await auftraege(k)).neuester(k.person.userEmail, suche(k.argumente))
      return job ? auftragFuerLeitung(job) : null
    },
  },
}
