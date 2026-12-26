/**
 * @fileoverview Weitere Spuren einer Quelle ermitteln (nur lesend) und die
 * ausdruecklich gewaehlten entfernen (shadow-twin-contracts §10).
 *
 * Was mit der Quelle immer verschwindet, macht `spuren-entfernen.ts`. Hier
 * steht, was andere Personen betrifft oder eigenen Wert hat: Es bleibt ohne
 * Auswahl stehen. Laesst sich eine Art nicht pruefen, sagt das Ergebnis es;
 * eine nicht pruefbare Art kann auch nicht gewaehlt werden.
 *
 * @module quelle-loeschen
 */
import 'server-only'
import { chatsSpeicher } from '@/lib/db/chats-repo'
import { fragenSpeicher } from '@/lib/db/queries-repo'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import { folgeFragen, fragenMitQuellen } from '@/lib/repositories/queries-quellen'
import {
  beziehungenZuQuellen, berichteMitStand, entferneErfassungen, erfassungenZuQuellen, protokollTexteZuQuellen, type SpurAblage,
} from '@/lib/repositories/quellen-spuren-repo'
import { kommentare } from '@/lib/repositories/source-comments-repo'
import { sterneSpeicher } from '@/lib/repositories/source-user-states-repo'
import { indexOrtFuer } from '@/lib/repositories/index-ort'
import { sitzungen } from '@/lib/repositories/wizard-session-repo'
import { findeAuftraegeZuQuellen } from '@/lib/repositories/external-jobs-wartung-repo'
import { getByFileIds } from '@/lib/repositories/vector-repo'
import { getInboxProvider } from '@/lib/storage/inbox/inbox-provider-entry'
import type { Library } from '@/types/library'
import { istNichtGefunden } from './nicht-gefunden'
import { SPUR_ARTEN, spurenListe, spurName, type SpurArt, type SpurenZahl, type SpurUngeprueft } from './spuren-arten'
import { durchlaeufeZuQuellen } from './durchlaeufe'
import { grundAus } from './spuren-entfernen'

const STAPEL = 200
/** Diese Arten sind nur ueber die Antworten auffindbar und gehen deshalb vor ihnen weg. */
const ZUERST: readonly SpurArt[] = ['chattitel', 'folgeantworten']

export interface GefundeneSpuren {
  /** Nur Arten, zu denen es etwas gibt. */
  weitere: SpurenZahl[]
  nichtPruefbar: SpurUngeprueft[]
  hinweise: string[]
  /** Entfernt genau die Arten; wirft beim ersten Fehler und nennt, was schon weg ist. */
  entferne(arten: readonly SpurArt[]): Promise<SpurenZahl[]>
}

type Ort = 'mongodb' | 'postgres' | 'web-instanz'
/** Diese Bereiche gibt es in der Desktop-App nicht (Plan library-lebenszyklus §11.2), also auch keine Spuren darin. */
const NUR_MONGODB: ReadonlySet<SpurArt> = new Set<SpurArt>(['beziehungen', 'berichte', 'erfassungen', 'protokoll'])

/** Laeufe der Auswertungen, die an den Index-Eintraegen der Quellen vermerkt sind. */
async function auswertungsStaende(library: Library, sourceIds: string[]): Promise<Date[]> {
  const staende = new Set<string>()
  for (let i = 0; i < sourceIds.length; i += STAPEL) {
    for (const doc of (await getByFileIds(indexOrtFuer(library), sourceIds.slice(i, i + STAPEL))).values()) {
      const meta = (doc as { docMetaJson?: Record<string, unknown> }).docMetaJson ?? {}
      for (const stand of [meta.korrektur_stand, meta.hebel_stand]) if (typeof stand === 'string' && !Number.isNaN(Date.parse(stand))) staende.add(stand)
    }
  }
  return [...staende].map((s) => new Date(s))
}

export async function ermittleWeitereSpuren(args: { library: Library; userEmail: string; sourceIds: string[]; namen: readonly string[] }): Promise<GefundeneSpuren> {
  const { library, sourceIds } = args
  const libraryId = library.id
  const hinweise: string[] = []
  const ort = await waehleUmsetzung<Ort>({ mongodb: () => 'mongodb', postgres: () => 'postgres', webInstanz: () => 'web-instanz' }, { libraryId })

  let gelesen: Promise<{ direkt: string[]; folgen: string[]; chatIds: string[] }> | undefined
  const gespraeche = () => (gelesen ??= (async () => {
    const bezuege = await (await fragenSpeicher({ libraryId })).bezuege(libraryId)
    const direkt = fragenMitQuellen(bezuege, sourceIds)
    const folgen = folgeFragen(bezuege, direkt)
    const alle = new Set([...direkt, ...folgen])
    return { direkt, folgen, chatIds: [...new Set(bezuege.flatMap((b) => (b.chatId && alle.has(b.queryId) ? [b.chatId] : [])))] }
  })())
  const fragenAblage = (ids: string[]): SpurAblage => ({
    anzahl: async () => ids.length, entferne: async () => (await fragenSpeicher({ libraryId })).entfernenBisAufVerbrauch(libraryId, ids),
  })

  const ermittler: Record<SpurArt, () => Promise<SpurAblage>> = {
    antworten: async () => fragenAblage((await gespraeche()).direkt),
    folgeantworten: async () => fragenAblage((await gespraeche()).folgen),
    async chattitel() {
      const { chatIds } = await gespraeche()
      const speicher = await chatsSpeicher(libraryId)
      return { anzahl: async () => (chatIds.length === 0 ? 0 : speicher.anzahlMitTitel(libraryId, chatIds)), entferne: () => speicher.titelEntfernen(libraryId, chatIds) }
    },
    async durchlaeufe() {
      const speicher = await sitzungen()
      const jobIds = (await findeAuftraegeZuQuellen(libraryId, sourceIds)).map((a) => a.jobId)
      const ids = durchlaeufeZuQuellen(await speicher.bezuege(libraryId), sourceIds, jobIds)
      return { anzahl: async () => ids.length, entferne: () => speicher.entfernen(libraryId, ids) }
    },
    beziehungen: async () => beziehungenZuQuellen(libraryId, sourceIds),
    async berichte() {
      const berichte = berichteMitStand(libraryId, await auswertungsStaende(library, sourceIds))
      const andere = await berichte.andere()
      if (andere > 0) hinweise.push(`Die Library hat ${andere} weitere Auswertung${andere === 1 ? '' : 'en'}. Ob die Datei darin vorkommt, ist nicht prüfbar.`)
      return berichte
    },
    async erfassungen() {
      const { sicher, nurDemNamenNach } = await erfassungenZuQuellen(libraryId, sourceIds, new Set(args.namen))
      if (nurDemNamenNach > 0) hinweise.push(`${nurDemNamenNach} Einreichung${nurDemNamenNach === 1 ? '' : 'en'} im Eingangskorb ${nurDemNamenNach === 1 ? 'hat' : 'haben'} ein Original mit gleichem Namen. Die Zuordnung ist nicht sicher, deshalb bleibt das stehen.`)
      return {
        anzahl: async () => sicher.length,
        async entferne() {
          const dateien = [...new Set(sicher.flatMap((e) => e.dateien))]
          if (dateien.length > 0) {
            const korb = await getInboxProvider(args.userEmail, libraryId)
            for (const datei of dateien) await korb.deleteItem(datei).catch((error: unknown) => { if (!istNichtGefunden(error)) throw error })
          }
          return entferneErfassungen(libraryId, sicher.map((e) => e.id))
        },
      }
    },
    async kommentare() {
      const speicher = await kommentare()
      return { anzahl: () => speicher.anzahlZuQuellen(libraryId, sourceIds), entferne: () => speicher.loescheZuQuellen(libraryId, sourceIds) }
    },
    async sterne() {
      const speicher = await sterneSpeicher(libraryId)
      return { anzahl: () => speicher.anzahlZuQuellen(libraryId, sourceIds), entferne: () => speicher.loescheZuQuellen(libraryId, sourceIds) }
    },
    protokoll: async () => protokollTexteZuQuellen(libraryId, sourceIds),
  }

  const weitere: SpurenZahl[] = []
  const nichtPruefbar: SpurUngeprueft[] = []
  const ablagen = new Map<SpurArt, SpurAblage>()
  if (sourceIds.length > 0) {
    for (const art of SPUR_ARTEN) {
      if (ort === 'web-instanz') {
        nichtPruefbar.push({ art, grund: 'Die Library liegt an der Web-Instanz; bitte dort im Browser löschen.' })
        continue
      }
      if (ort === 'postgres' && NUR_MONGODB.has(art)) continue
      try {
        const ablage = await ermittler[art]()
        const anzahl = await ablage.anzahl()
        ablagen.set(art, ablage)
        if (anzahl > 0) weitere.push({ art, anzahl })
      } catch (error) {
        nichtPruefbar.push({ art, grund: grundAus(error) })
      }
    }
  }

  return {
    weitere, nichtPruefbar, hinweise,
    async entferne(arten) {
      const gesperrt = nichtPruefbar.filter((n) => arten.includes(n.art))
      if (gesperrt.length > 0) throw new Error(`${gesperrt.map((n) => `${spurName(n.art)}: ${n.grund}`).join(' | ')} — konnte nicht geprüft werden. Nichts gelöscht.`)
      const weg: SpurenZahl[] = []
      const folge = [...weitere].sort((a, b) => Number(ZUERST.includes(b.art)) - Number(ZUERST.includes(a.art)))
      for (const { art } of folge.filter((w) => arten.includes(w.art))) {
        try {
          weg.push({ art, anzahl: await (ablagen.get(art) as SpurAblage).entferne() })
        } catch (error) {
          throw new Error(`${spurName(art)} konnten nicht vollständig gelöscht werden: ${grundAus(error)}. ${schonWeg(weg)}Die Datei und ihre Aufbereitung sind noch da; bitte erneut löschen.`)
        }
      }
      return weg
    },
  }
}

/** Was das Loeschen ueber die weiteren Spuren meldet. */
export interface WeitereNachher {
  mitgeloescht: SpurenZahl[]
  /** Nicht gewaehlt: steht weiter da. */
  geblieben: SpurenZahl[]
  nichtPruefbar: SpurUngeprueft[]
  hinweise: string[]
}
export function nachher(spuren: GefundeneSpuren, mitgeloescht: SpurenZahl[], gewaehlt: readonly SpurArt[], hinweise: readonly string[]): WeitereNachher {
  return { mitgeloescht, geblieben: spuren.weitere.filter((w) => !gewaehlt.includes(w.art)), nichtPruefbar: spuren.nichtPruefbar, hinweise: [...hinweise, ...spuren.hinweise] }
}

/** Satz ueber bereits Entferntes, wenn danach etwas scheitert; sonst leer. */
export const schonWeg = (weg: readonly SpurenZahl[]): string => (weg.length > 0 ? `Schon gelöscht: ${spurenListe(weg)}. ` : '')
