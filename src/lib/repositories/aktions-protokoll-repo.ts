/**
 * @fileoverview Aktions-Protokoll — WARUM eine Aktion lief, nicht nur DASS.
 *
 * @description
 * KnowledgeScout fuehrt Job-Historie und Befunde ohnehin in seiner Datenbank —
 * die BEGRUENDUNG einer Aktion hatte dort bisher keinen Platz. Deshalb legten
 * Agenten sie als `ORDNUNGSZUSTAND.md` im Archiv ab: dieselbe Buchhaltung ein
 * zweites Mal, von Hand gepflegt (Entscheidung Peter, 27.08.2026 — „ich werde
 * das nicht pflegen").
 *
 * Jede schreibende Aktion ueber die MCP-Bruecke traegt darum eine
 * `begruendung`, und die landet hier. Der Vault bleibt frei davon.
 *
 * Bewusste Abweichung vom Per-Library-Pattern
 * (`docs/architecture/mongodb-repository-pattern.md`), wie beim
 * {@link module:repositories/mail-log-repo}: EINE globale Collection, damit
 * ein Vorhaben ueber Library-Grenzen hinweg lesbar bleibt; der Library-Bezug
 * ist ein Feld.
 *
 * **Das Protokoll darf eine Aktion NIE blockieren.** Schlaegt das Schreiben
 * fehl, wird es laut geloggt und die Aktion gilt trotzdem.
 *
 * @module repositories
 */

import 'server-only'
import type { Collection } from 'mongodb'
import { getCollection } from '@/lib/mongodb-service'
import { FileLogger } from '@/lib/debug/logger'
import type { StueckAktion, StueckEreignis } from '@/lib/urheberschaft/ereignis'
import type { PersonenEreignis } from '@/lib/urheberschaft/personen-ereignis'
import type { EreignisLeser, EreignisMitPerson } from '@/lib/urheberschaft/quelle-urheber'

const COLLECTION_NAME = 'aktions_protokoll'

/** Obergrenze der Begruendung — ein Satz, kein Aufsatz. */
export const MAX_BEGRUENDUNG = 500

export interface AktionsProtokollEintrag {
  /** Werkzeugname der Bruecke, z. B. `stand_setzen`. */
  werkzeug: string
  libraryId: string
  /**
   * Handelnder laut Account-Schluessel. ACHTUNG: Das ist der Inhaber des
   * Schluessels, NICHT der Agent, der ihn benutzt — die Bruecke kennt keine
   * Agenten-Identitaet. Wer gehandelt hat, sagt darum {@link kanal}.
   */
  akteur: string
  /**
   * Woher die Aktion kam (Cowork-Befund 27.08.2026: „Der Akteur sagt nicht,
   * wer gehandelt hat"). `bruecke` = ein Agent ueber MCP; die Knoepfe der
   * Werkbank schreiben hier gar nicht. `app` (Welle BR4) = der Mensch am Knopf
   * der Oberflaeche (z. B. „Seite veroeffentlichen“), mit derselben Funktion
   * wie die Bruecke. `auftrag` (Welle Z1) = Ergebnis eines Hintergrund-Auftrags;
   * `akteur` ist die Person, die ihn gestartet hat.
   */
  kanal: 'bruecke' | 'app' | 'auftrag'
  /** Was an welcher Datei geschah (Welle Z1): Quelle fuer „Hochgeladen von …“ und „Was ist neu?“. */
  ereignisse?: StueckEreignis[]
  /** Jemand wurde eingeladen oder ist dazugekommen (26.12.2026); steht nur in „Was ist neu?“. */
  personenEreignis?: PersonenEreignis
  /**
   * Eintrag traegt nur Ereignisse, keine Begruendung eines Agenten (App-Knopf,
   * Auftrag). {@link leseAktionsProtokoll} laesst ihn aus.
   */
  nurEreignis?: true
  /**
   * `vorschau` = die Aktion hat NICHTS geaendert (z. B. `nurVorschau: true`).
   * Ohne diese Unterscheidung behauptet das Protokoll Aenderungen, die es
   * nicht gab.
   */
  modus?: 'vorschau'
  /** Vorhaben/Ordner der Aktion, soweit bekannt. */
  folderId?: string
  /** Library-relativer Pfad, soweit bekannt (fuer die Anzeige je Vorhaben). */
  pfad?: string
  /** Betroffene Quelle, soweit die Aktion eine meint. */
  sourceId?: string
  /**
   * Wo die Aktion lief, wenn nicht an der Web-Instanz (Welle H6, B7): Geraet
   * mit Name und Kennung bei einer Buero-Library, die ueber die Weiche ging.
   */
  ausgefuehrtAuf?: string
  /** WARUM — der eigentliche Zweck dieses Protokolls. */
  begruendung: string
  status: 'ok' | 'fehler'
  /** Kurzfassung des Ergebnisses (jobIds, geschriebene Felder, …). */
  ergebnis?: Record<string, unknown>
  /** Klartext bei `status: 'fehler'` — auch Fehlversuche sind Geschichte. */
  fehler?: string
  createdAt: string
}

let cachedCollection: Collection<AktionsProtokollEintrag> | null = null
let indexesEnsured = false

async function collection(): Promise<Collection<AktionsProtokollEintrag>> {
  if (!cachedCollection) {
    cachedCollection = await getCollection<AktionsProtokollEintrag>(COLLECTION_NAME)
  }
  if (!indexesEnsured) {
    await cachedCollection.createIndex({ libraryId: 1, folderId: 1, createdAt: -1 })
    await cachedCollection.createIndex({ libraryId: 1, createdAt: -1 })
    await cachedCollection.createIndex({ libraryId: 1, 'ereignisse.sourceId': 1, createdAt: -1 })
    await cachedCollection.createIndex({ libraryId: 1, 'ereignisse.vorherigeSourceId': 1, createdAt: -1 })
    indexesEnsured = true
  }
  return cachedCollection
}

/**
 * Schreibt einen Eintrag. Wirft NIE — eine gescheiterte Protokollierung darf
 * die Aktion nicht rueckgaengig machen, die bereits gelaufen ist.
 */
export async function protokolliereAktion(
  eintrag: Omit<AktionsProtokollEintrag, 'createdAt'>,
): Promise<void> {
  try {
    const col = await collection()
    await col.insertOne({ ...eintrag, createdAt: new Date().toISOString() })
  } catch (fehler) {
    FileLogger.error('aktions-protokoll', 'Eintrag nicht geschrieben', {
      werkzeug: eintrag.werkzeug,
      libraryId: eintrag.libraryId,
      fehler: fehler instanceof Error ? fehler.message : String(fehler),
    })
  }
}

/** Protokoll eines Vorhabens (begruendete Aktionen), juengste zuerst. */
export async function leseAktionsProtokoll(args: {
  libraryId: string
  folderId?: string
  limit?: number
}): Promise<AktionsProtokollEintrag[]> {
  const col = await collection()
  const filter: Record<string, unknown> = { libraryId: args.libraryId, nurEreignis: { $ne: true } }
  if (args.folderId !== undefined) filter.folderId = args.folderId
  return col
    .find(filter)
    .sort({ createdAt: -1 })
    .limit(Math.min(args.limit ?? 50, 200))
    .toArray()
}

/** Fuer die Herkunft einer Datei zaehlen nur diese; Aufbereiten und Publizieren aendern sie nicht. */
const HERKUNFT_AKTIONEN: StueckAktion[] = ['hochgeladen', 'ersetzt', 'verschoben', 'geloescht']

function alsEreignisse(eintraege: AktionsProtokollEintrag[]): EreignisMitPerson[] {
  // Innerhalb eines Eintrags stehen Ereignisse in ihrer Reihenfolge; juengste zuerst heisst umdrehen.
  return eintraege.flatMap((e) => [...(e.ereignisse ?? [])].reverse().map((s) => ({ ...s, person: e.akteur, zeit: e.createdAt })))
}

/** Leser fuer `sucheHochlader`: Ereignisse zu Datei-Kennungen einer Library. */
export function ereignisLeser(libraryId: string): EreignisLeser {
  return async (kennungen, vor) => {
    const col = await collection()
    const eintraege = await col
      .find({
        libraryId,
        ...(vor ? { createdAt: { $lt: vor } } : {}),
        $or: [
          { ereignisse: { $elemMatch: { aktion: { $in: HERKUNFT_AKTIONEN }, sourceId: { $in: kennungen } } } },
          { ereignisse: { $elemMatch: { aktion: { $in: HERKUNFT_AKTIONEN }, vorherigeSourceId: { $in: kennungen } } } },
        ],
      })
      .sort({ createdAt: -1 })
      .limit(200)
      .toArray()
    const gesucht = new Set(kennungen)
    return alsEreignisse(eintraege).filter(
      (e) => HERKUNFT_AKTIONEN.includes(e.aktion) && (gesucht.has(e.sourceId) || (e.vorherigeSourceId !== undefined && gesucht.has(e.vorherigeSourceId))),
    )
  }
}

export type PersonenEreignisMitZeit = PersonenEreignis & { person: string; zeit: string }

/** Ereignisse einer Library, juengste zuerst (Liste „Was ist neu?“). */
export async function leseEreignisse(args: { libraryId: string; limit: number; vor?: string }): Promise<{
  ereignisse: EreignisMitPerson[]
  personen: PersonenEreignisMitZeit[]
  weiter: string | null
}> {
  const col = await collection()
  const eintraege = await col
    .find({ libraryId: args.libraryId, $or: [{ ereignisse: { $exists: true } }, { personenEreignis: { $exists: true } }], ...(args.vor ? { createdAt: { $lt: args.vor } } : {}) })
    .sort({ createdAt: -1 })
    .limit(args.limit)
    .toArray()
  // `weiter` zaehlt Eintraege, nicht Ereignisse: Ein Eintrag kann viele tragen und wird nie geteilt.
  const personen = eintraege.flatMap((e) => (e.personenEreignis ? [{ ...e.personenEreignis, person: e.akteur, zeit: e.createdAt }] : []))
  return { ereignisse: alsEreignisse(eintraege), personen, weiter: eintraege.length === args.limit ? eintraege[eintraege.length - 1].createdAt : null }
}

/** Kennung der Datei, die diese Person seit `seit` an genau diesem Ort geloescht hat, oder null. */
export async function letzteLoeschung(args: {
  libraryId: string; person: string; ordnerId: string; name: string; seit: string
}): Promise<string | null> {
  const col = await collection()
  const eintrag = await col.findOne(
    {
      libraryId: args.libraryId,
      akteur: args.person,
      createdAt: { $gt: args.seit },
      ereignisse: { $elemMatch: { aktion: 'geloescht', ordnerId: args.ordnerId, name: args.name } },
    },
    { sort: { createdAt: -1 } },
  )
  return eintrag?.ereignisse?.find((e) => e.aktion === 'geloescht' && e.name === args.name && e.ordnerId === args.ordnerId)?.sourceId ?? null
}
