/**
 * @fileoverview Ordner einer Library „Dateien bei den Helfern“ auf diesem Rechner (Welle H3b).
 *
 * Speichertyp `helfer`: Die Web-Instanz hat keinen Speicherzugang; jeder
 * Helfer (Desktop-App) liest die Dateien in seinem eigenen Ordner. Der Pfad
 * liegt in der verschluesselten Verbindungsdatei beim Eintrag der Library
 * (Baustein 2), nie an der Web-Instanz.
 *
 * Bevor dieser Rechner die Dateien liest oder schreibt, muss die
 * Kennungspruefung fuer genau diesen Ordner `gleich` oder `leer` ergeben haben
 * (Baustein 3, `kennungs-stichprobe.ts`). Sonst wirft jeder Zugriff mit dem
 * Klartext der Pruefung: kein Provider, also weder Lesen noch Schreiben.
 */
import 'server-only'
import { indexWeb } from '@/lib/repositories/index-web'
import { pruefeKennungen, pruefungGibtFrei, waehleStichprobe } from '@/lib/storage/kennungs-stichprobe'
import { aendereGemerkteLibrary, gemerkteLibraries, stelleDatenortBereit } from './datenort-merken'
import { holeGeraeteBruecke, ordnerDialog } from './geraete-bruecke'
import type { GemerkteLibrary, HelferDateien, KennungsPruefung } from './verbindung-ablage'

/** So viele Index-Dokumente holt die Pruefung, um daraus die Stichprobe zu waehlen. */
const INDEX_FENSTER = 200

const NICHT_SELBST =
  'Die Dateien dieser Library liegen bei den Helfern: Die Web-Instanz liest sie nicht selbst. ' +
  'Bitte in der Desktop-App öffnen und dort den Ordner dieses Rechners wählen.'

async function eintragDerLibrary(libraryId: string): Promise<{ adresse: string; library: GemerkteLibrary }> {
  if (!holeGeraeteBruecke()) throw new Error(NICHT_SELBST)
  await stelleDatenortBereit()
  const stand = await gemerkteLibraries()
  const library = stand?.libraries.find((l) => l.id === libraryId)
  if (!stand || !library) throw new Error(`${NICHT_SELBST} Diese App kennt die Library ${libraryId} aus keiner Verbindung.`)
  return { adresse: stand.adresse, library }
}

/**
 * Der Ordner fuer Lesen und Schreiben, nur nach bestandener Pruefung.
 * Wirft mit Klartext: an der Web-Instanz, ohne gewaehlten Ordner, ohne oder
 * nach nicht bestandener Pruefung.
 */
export async function helferOrdnerFuerZugriff(libraryId: string): Promise<string> {
  const { library } = await eintragDerLibrary(libraryId)
  const dateien = library.dateien
  if (!dateien) {
    throw new Error('Für diese Library ist auf diesem Rechner noch kein Ordner gewählt (Einstellungen → Verbindung → „Ordner wählen“).')
  }
  if (!pruefungGibtFrei(dateien.pruefung, dateien.pfad)) {
    const grund = dateien.pruefung?.pfad === dateien.pfad ? dateien.pruefung.meldung : 'Der Ordner ist noch nicht geprüft; bitte die Library neu öffnen.'
    throw new Error(`Die Dateien dieser Library sind auf diesem Rechner gesperrt. ${grund}`)
  }
  return dateien.pfad
}

/**
 * Prueft den gewaehlten Ordner gegen eine Stichprobe aus dem Index der
 * Web-Instanz und merkt das Ergebnis. Ohne gewaehlten Ordner: `null`.
 */
export async function pruefeHelferOrdner(libraryId: string): Promise<HelferDateien | null> {
  const { adresse, library } = await eintragDerLibrary(libraryId)
  if (!library.dateien) return null
  const zeilen = await indexWeb.listMetaDocsForSlugScan(INDEX_FENSTER)({ adresse, libraryId })
  const kennungen = zeilen
    .map((z) => (z as { fileId?: unknown }).fileId)
    .filter((k): k is string => typeof k === 'string' && k !== '')
  const pruefung = await pruefeKennungen(library.dateien.pfad, waehleStichprobe(kennungen))
  const neu = await aendereGemerkteLibrary(libraryId, (l) => ({ ...l, dateien: { ...(l.dateien as HelferDateien), pruefung } }))
  return neu.dateien ?? null
}

/**
 * Ordner-Dialog und Ordner merken; die Pruefung folgt beim Oeffnen
 * (`helferBeimOeffnen`). Ein neuer Ordner ist ungeprueft, also gesperrt.
 * Abbruch im Dialog: `null`, nichts geaendert.
 */
export async function waehleHelferOrdner(libraryId: string): Promise<string | null> {
  const { library } = await eintragDerLibrary(libraryId)
  if (!istHelferLibrary(library.steckbrief)) {
    throw new Error('Einen Ordner auf diesem Rechner gibt es nur für Libraries mit „Dateien bei den Helfern“; bitte die Library zuerst öffnen.')
  }
  const pfad = await ordnerDialog()(`Ordner der Library „${library.label}“ auf diesem Rechner`)
  if (pfad === null) return null
  await aendereGemerkteLibrary(libraryId, (l) => ({ ...l, dateien: { pfad, gewaehltAm: new Date().toISOString() } }))
  return pfad
}

/** Speichertyp „Dateien bei den Helfern“ laut Steckbrief der Web-Instanz. */
export function istHelferLibrary(steckbrief: Record<string, unknown> | undefined): boolean {
  return steckbrief?.type === 'helfer'
}

/** Ordner gewaehlt und fuer genau diesen Ordner bestanden: Dateien sind hier frei. */
export function dateienHier(gemerkt: GemerkteLibrary): boolean {
  if (!istHelferLibrary(gemerkt.steckbrief) || !gemerkt.dateien) return false
  return pruefungGibtFrei(gemerkt.dateien.pruefung, gemerkt.dateien.pfad)
}

/** Was die Oberflaeche nach dem Oeffnen ueber den Ordner dieses Rechners erfaehrt. */
export interface HelferStand {
  ordner: string | null
  pruefung: KennungsPruefung | null
  frei: boolean
  /** Library-Datei nachgezogen (`neu`, `aktualisiert`, `unveraendert`) oder der Grund, warum nicht. */
  libraryDatei?: string
}

/**
 * Beim Oeffnen einer Helfer-Library: Ordner pruefen, bei Erfolg die
 * Library-Datei im Ordner nachziehen (sie traegt Einstellungen ohne
 * Geheimnisse, ADR 0015). Ohne bestandene Pruefung wird nichts geschrieben.
 */
export async function helferBeimOeffnen(libraryId: string): Promise<HelferStand> {
  const dateien = await pruefeHelferOrdner(libraryId)
  if (!dateien) return { ordner: null, pruefung: null, frei: false }
  const pruefung = dateien.pruefung ?? null
  const frei = pruefungGibtFrei(dateien.pruefung, dateien.pfad)
  if (!frei) return { ordner: dateien.pfad, pruefung, frei }
  const { libraryDateiNachSpeichern } = await import('@/lib/library/library-datei-nachziehen')
  const { LOCAL_OWNER_EMAIL } = await import('@/lib/auth/local-owner')
  const ergebnis = await libraryDateiNachSpeichern(LOCAL_OWNER_EMAIL, libraryId)
  return { ordner: dateien.pfad, pruefung, frei, libraryDatei: ergebnis.geschrieben ? ergebnis.aktion : `nicht geschrieben: ${ergebnis.fehler}` }
}
