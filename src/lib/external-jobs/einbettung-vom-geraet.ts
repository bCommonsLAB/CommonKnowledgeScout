/**
 * @fileoverview Einbettungen fuer den Index einer verbundenen Library auf dem Geraet (Welle H4b-4).
 *
 * Owner-Entscheid E17, Variante (a), 09.12.2026: Der Index einer
 * Buero-Library liegt an der Web-Instanz. Das Geraet teilt den Text und
 * rechnet die Einbettungen beim Secretary (`/api/rag/embed-text`, seit
 * Secretary T1c mit Ticket, Art „sofort“) und schickt Abschnitte samt
 * Vektoren ueber die Leitung (`index.upsertVectors`, `index.upsertVectorMeta`).
 * Die Web-Instanz ruft dafuer kein Sprachmodell.
 *
 * Diese Datei liefert die Sendefunktion fuer `embedTextRag` (gleicher Weg wie
 * die Transformation, `transformer-vom-geraet.ts`: eigener Secretary von Hand
 * oder Ticket der Web-Instanz) und prueft die Antwort: Modell und Dimension
 * muessen zur Library passen, sonst bricht der Ingest laut ab. Gekuerzt oder
 * aufgefuellt wird nichts.
 */
import 'server-only'
import type { SecretarySenden } from '@/lib/chat/rag-embeddings'
import { ausfuehrungsOrt } from './ausfuehrungs-ort'
import type { WegVermerk } from './secretary-vom-geraet'
import { transformerSenderVomGeraet } from './transformer-vom-geraet'

export const EINBETTUNG_PFAD = '/api/rag/embed-text'

/** Wie im direkten Weg (`embedTextRag`): 60 Sekunden je Anfrage. */
const EINBETTUNG_TIMEOUT_MS = 60_000

/**
 * Sendefunktion fuer die Einbettungen; `undefined` = diese Instanz bettet
 * selbst ein (eigene Datenbank, Weg unveraendert). Auf dem Geraet braucht das
 * Ticket eine Auftragskennung: Ohne Auftrag wirft die Funktion.
 */
export async function einbettungsSenderFuer(
  libraryId: string,
  jobId: string | undefined,
  beiWeg?: (weg: WegVermerk) => Promise<void> | void,
): Promise<SecretarySenden | undefined> {
  const ort = await ausfuehrungsOrt(libraryId)
  switch (ort.art) {
    case 'diese-instanz':
      return undefined
    case 'geraet':
      if (!jobId) {
        throw new Error(
          `Index der Library ${libraryId} (Web-Instanz ${ort.ort.adresse}): Auf diesem Gerät geht er nur als Auftrag, ` +
            'denn das Ticket des Secretary nennt den Auftrag. Bitte als Auftrag starten oder in der Web-Instanz im Browser.',
        )
      }
      return transformerSenderVomGeraet({ ort: ort.ort, auftrag: jobId, pfad: EINBETTUNG_PFAD, timeoutMs: EINBETTUNG_TIMEOUT_MS, beiWeg })
    default: {
      const unbekannt: never = ort
      throw new Error(`Unbekannter Ausfuehrungsort: ${JSON.stringify(unbekannt)}`)
    }
  }
}

export interface EinbettungSoll {
  modell: string
  dimension: number
}

export interface EinbettungIst {
  modell: string
  dimension: number
  vektoren: ReadonlyArray<ReadonlyArray<number>>
}

/**
 * Wirft, wenn Modell, gemeldete Dimension oder die Laenge eines Vektors nicht
 * zur Library passen. Ein anderes Modell mit gleicher Dimension waere still
 * falsch: Fragen und Abschnitte laegen in verschiedenen Vektorraeumen.
 */
export function pruefeEinbettungPasst(ist: EinbettungIst, soll: EinbettungSoll, wo: string): void {
  const vorne = `Einbettung ${wo}`
  if (ist.modell !== soll.modell) {
    throw new Error(`${vorne}: Der Secretary rechnete mit „${ist.modell}“, die Library verlangt „${soll.modell}“. Nichts wurde in den Index geschrieben.`)
  }
  if (ist.dimension !== soll.dimension) {
    throw new Error(`${vorne}: Dimension ${ist.dimension}, die Library verlangt ${soll.dimension}. Nichts wurde in den Index geschrieben.`)
  }
  const falsch = ist.vektoren.findIndex((v) => v.length !== soll.dimension)
  if (falsch >= 0) {
    throw new Error(`${vorne}: Vektor ${falsch} hat ${ist.vektoren[falsch].length} Werte, die Library verlangt ${soll.dimension}.`)
  }
}
