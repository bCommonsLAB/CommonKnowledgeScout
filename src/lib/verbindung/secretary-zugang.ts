/**
 * @fileoverview Secretary-Zugang verbundener Libraries auf dem Geraet (E10 Punkt 1, 08.12.2026).
 *
 * Nach jedem Abruf der Liste (`verbundene-libraries.ts`) holt die App je
 * Library, in der die Person mitgestaltet, Adresse und Schluessel an der
 * Web-Instanz (`secretary.zugang`) und legt sie verschluesselt in der
 * Verbindungsdatei ab. So kommt ein getauschter Schluessel beim naechsten
 * Verbinden an, und eine herabgestufte Rolle verliert ihn.
 *
 * Was die Oberflaeche bekommt, ist nur der Stand je Library — nie Adresse
 * mit Schluessel oder der Schluessel selbst. Ins Protokoll kommt der Stand.
 */
import 'server-only'
import type { GeraetSecretaryZugaenge } from '@/lib/external-jobs/secretary-geraet'
import type { FernRolle } from '@/lib/geraete/fern-typen'
import { parseSecretaryZugang } from '@/lib/geraete/secretary-zugang-typen'
import { fernAufruf } from './fern-client'
import { holeGeraeteBruecke } from './geraete-bruecke'
import { leseVerbindung, schreibeVerbindung, type UebernommenerZugang } from './verbindung-ablage'

/** Stand des Secretary-Zugangs einer verbundenen Library, fuer die Oberflaeche. */
export type SecretaryStand =
  | { art: 'uebernommen'; seit: string }
  | { art: 'nur-lesen' }
  | { art: 'ohne-zugang'; meldung: string }
  /** Diesmal nicht abgerufen; `bisher`: ein frueher uebernommener Zugang bleibt. */
  | { art: 'nicht-abgerufen'; meldung: string; bisher: boolean }

type Abruf =
  | { stand: SecretaryStand; zugang: UebernommenerZugang | null }
  | { stand: SecretaryStand; behalten: true }

async function abrufen(libraryId: string, rolle: FernRolle, bisher: UebernommenerZugang | undefined): Promise<Abruf> {
  if (rolle === 'reader') return { stand: { art: 'nur-lesen' }, zugang: null }
  const ergebnis = await fernAufruf('secretary.zugang', { libraryId })
  if (!ergebnis.ok) {
    if (ergebnis.grund === 'kein-zugriff') return { stand: { art: 'nur-lesen' }, zugang: null }
    return { stand: { art: 'nicht-abgerufen', meldung: ergebnis.meldung, bisher: bisher !== undefined }, behalten: true }
  }
  let antwort: ReturnType<typeof parseSecretaryZugang>
  try {
    antwort = parseSecretaryZugang(ergebnis.daten)
  } catch (error) {
    const meldung = error instanceof Error ? error.message : String(error)
    return { stand: { art: 'nicht-abgerufen', meldung, bisher: bisher !== undefined }, behalten: true }
  }
  if (antwort.zugang === null) return { stand: { art: 'ohne-zugang', meldung: antwort.meldung }, zugang: null }
  const uebernommenAm = new Date().toISOString()
  return { stand: { art: 'uebernommen', seit: uebernommenAm }, zugang: { ...antwort.zugang, uebernommenAm } }
}

/**
 * Holt die Zugaenge der Libraries einer frisch abgerufenen Liste und ersetzt
 * die gemerkten. Libraries, die nicht mehr in der Liste stehen, verlieren
 * ihren Zugang. Ist die Web-Instanz nicht erreichbar, bleibt der bisherige.
 */
export async function secretaryZugaengeUebernehmen(
  libraries: ReadonlyArray<{ id: string; rolle: FernRolle }>,
): Promise<Map<string, SecretaryStand>> {
  const bruecke = holeGeraeteBruecke()
  const v = bruecke ? await leseVerbindung(bruecke) : null
  if (!bruecke || !v) throw new Error('Secretary-Zugänge lassen sich ohne gespeicherte Verbindung nicht übernehmen.')
  const bisher = v.secretary?.libraries ?? {}
  const abrufe = await Promise.all(libraries.map(async (l) => [l.id, await abrufen(l.id, l.rolle, bisher[l.id])] as const))

  const neu: Record<string, UebernommenerZugang> = {}
  const staende = new Map<string, SecretaryStand>()
  for (const [id, abruf] of abrufe) {
    staende.set(id, abruf.stand)
    const zugang = 'behalten' in abruf ? bisher[id] : abruf.zugang
    if (zugang) neu[id] = zugang
  }
  // Frisch lesen: zwischen Abruf und Schreiben darf nichts anderes verloren gehen.
  const aktuell = await leseVerbindung(bruecke)
  if (!aktuell) throw new Error('Die Verbindung wurde während der Übernahme getrennt.')
  await schreibeVerbindung(bruecke, { ...aktuell, secretary: { ...aktuell.secretary, libraries: neu } })
  console.info('[Verbindung] Secretary-Zugänge abgeglichen', {
    staende: Object.fromEntries([...staende].map(([id, s]) => [id, s.art])),
  })
  return staende
}

/**
 * Was dieses Geraet fuer eine verbundene Library hat. Nur der Server-Teil der
 * App ruft das, um den Secretary zu erreichen (`secretaryConfigDerLibrary`).
 */
export async function geraetSecretaryZugaenge(libraryId: string): Promise<GeraetSecretaryZugaenge> {
  const bruecke = holeGeraeteBruecke()
  const v = bruecke ? await leseVerbindung(bruecke) : null
  if (!v) throw new Error(`Library ${libraryId} liegt an einer Web-Instanz, aber diese App ist nicht (mehr) verbunden.`)
  const hand = v.secretary?.hand
  const uebernommen = v.secretary?.libraries?.[libraryId]
  return {
    ...(hand ? { hand: { adresse: hand.adresse, schluessel: hand.schluessel } } : {}),
    ...(uebernommen ? { uebernommen: { adresse: uebernommen.adresse, schluessel: uebernommen.schluessel } } : {}),
  }
}
