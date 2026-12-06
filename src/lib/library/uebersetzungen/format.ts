/**
 * @fileoverview Format der Uebersetzungs-Datei `uebersetzungen.json` im Twin-Ordner (ADR 0015, Stufe 2).
 *
 * @description
 * Veroeffentlichte Beschreibung: `docs/contracts/uebersetzungen-datei-format.md`.
 * Die Datei traegt je Sprache, was die Datenbank am Index-Eintrag unter
 * `docMetaJson.translations*` fuehrt: wirksame Fassung (Galerie, Detail),
 * maschinelle Fassung, Fingerabdruck des Originals, Hand-Korrekturen, Status.
 * Damit baut eine Instanz die Uebersetzungen ohne Sprachmodell wieder auf.
 *
 * Reine Funktionen, kein Speicherzugriff. Lesen weist ab, statt zu raten
 * (`no-silent-fallbacks.md`).
 *
 * @module library/uebersetzungen
 */

import { UEBERSETZUNGS_FELDER } from '@/lib/ingestion/uebersetzungen-bewahren'

export const UEBERSETZUNGEN_DATEI_NAME = 'uebersetzungen.json'
export const UEBERSETZUNGEN_FORMAT = 'knowledgescout.uebersetzungen'
export const UEBERSETZUNGEN_VERSION = 1

/** Status, die die Datei fuehrt. `pending` ist ein laufender Job dieser Instanz und reist nicht. */
export const DATEI_STATUS = ['done', 'failed'] as const
export type DateiStatus = (typeof DATEI_STATUS)[number]

/** Eine Sprache, Feld fuer Feld wie in `docMetaJson` (Spalte rechts). */
export interface SprachEintrag {
  /** `translationStatus.<sprache>` (ohne `pending`). */
  status?: DateiStatus
  /** `translationErrors.<sprache>`. */
  fehler?: string
  /** `translations.gallery.<sprache>`. */
  galerie?: Record<string, unknown>
  /** `translations.detail.<sprache>`. */
  detail?: Record<string, unknown>
  /** `translationMachine.<sprache>`. */
  maschinell?: Record<string, unknown>
  /** `translationSource.<sprache>` — Fingerabdruck des Originals beim Uebersetzen. */
  quelle?: Record<string, unknown>
  /** `translationOverrides.<sprache>` — Hand-Korrekturen. */
  korrekturen?: Record<string, unknown>
}

export interface UebersetzungenTwin {
  art: 'transformation'
  vorlage: string
  sprache: string
}

export interface UebersetzungenDatei {
  format: typeof UEBERSETZUNGEN_FORMAT
  formatVersion: number
  geschriebenAm: string
  twin: UebersetzungenTwin
  sprachen: Record<string, SprachEintrag>
}

/** Feld der Datei → Feld in `docMetaJson`; je Sprache darunter. */
export const DOC_META_FELDER: ReadonlyArray<readonly [keyof SprachEintrag, string]> = [
  ['status', 'translationStatus'],
  ['fehler', 'translationErrors'],
  ['galerie', 'translations.gallery'],
  ['detail', 'translations.detail'],
  ['maschinell', 'translationMachine'],
  ['quelle', 'translationSource'],
  ['korrekturen', 'translationOverrides'],
]

/** Wurzeln in `docMetaJson`, die der Aufbau aus der Datei vollstaendig ersetzt. */
export const DOC_META_WURZELN = UEBERSETZUNGS_FELDER

export class UebersetzungenDateiFehler extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UebersetzungenDateiFehler'
  }
}

const SPRACHE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/

function istObjekt(wert: unknown): wert is Record<string, unknown> {
  return typeof wert === 'object' && wert !== null && !Array.isArray(wert)
}

function unter(wurzel: Record<string, unknown>, pfad: string): Record<string, unknown> | undefined {
  let knoten: unknown = wurzel
  for (const teil of pfad.split('.')) {
    if (!istObjekt(knoten)) return undefined
    knoten = knoten[teil]
  }
  return istObjekt(knoten) ? knoten : undefined
}

/** Liest je Sprache die Uebersetzungs-Felder aus `docMetaJson`. Sprachen ohne Inhalt (nur `pending`) fallen weg. */
export function sprachenAusDocMeta(docMetaJson: Record<string, unknown>): Record<string, SprachEintrag> {
  const sprachen: Record<string, SprachEintrag> = {}
  for (const [feld, pfad] of DOC_META_FELDER) {
    const je = unter(docMetaJson, pfad)
    if (!je) continue
    for (const [sprache, wert] of Object.entries(je)) {
      if (wert === undefined || wert === null) continue
      if (feld === 'status' && wert === 'pending') continue
      const eintrag = (sprachen[sprache] ??= {})
      ;(eintrag as Record<string, unknown>)[feld] = wert
    }
  }
  return sprachen
}

/** Patch fuer `docMetaJson`, der die Uebersetzungs-Felder durch die der Datei ersetzt (alte Sprachen fallen weg). */
export function docMetaPatchAusSprachen(sprachen: Record<string, SprachEintrag>): { set: Record<string, unknown>; unset: string[] } {
  const werte: Record<string, Record<string, unknown>> = {}
  for (const [sprache, eintrag] of Object.entries(sprachen)) {
    for (const [feld, pfad] of DOC_META_FELDER) {
      const wert = eintrag[feld]
      if (wert !== undefined) (werte[pfad] ??= {})[sprache] = wert
    }
  }
  const set: Record<string, unknown> = {}
  const unset: string[] = []
  for (const wurzel of DOC_META_WURZELN) {
    if (wurzel === 'translations') {
      const gallery = werte['translations.gallery']
      const detail = werte['translations.detail']
      if (gallery || detail) set.translations = { ...(gallery ? { gallery } : {}), ...(detail ? { detail } : {}) }
      else unset.push(wurzel)
      continue
    }
    if (werte[wurzel]) set[wurzel] = werte[wurzel]
    else unset.push(wurzel)
  }
  return { set, unset }
}

/** JSON mit sortierten Schluesseln — fuer Vergleich und stabile Dateien. */
function stabil(wert: unknown): unknown {
  if (Array.isArray(wert)) return wert.map(stabil)
  if (!istObjekt(wert)) return wert
  return Object.fromEntries(Object.keys(wert).sort().map((k) => [k, stabil(wert[k])]))
}

export function serialisiereUebersetzungenDatei(datei: UebersetzungenDatei): string {
  const { format, formatVersion, geschriebenAm, twin, sprachen } = datei
  return `${JSON.stringify({ format, formatVersion, geschriebenAm, twin, sprachen: stabil(sprachen) }, null, 2)}\n`
}

/** Gleich, wenn Twin und Sprachen gleich sind; `geschriebenAm` zaehlt nicht. */
export function uebersetzungenGleich(a: Pick<UebersetzungenDatei, 'twin' | 'sprachen'>, b: Pick<UebersetzungenDatei, 'twin' | 'sprachen'>): boolean {
  return JSON.stringify(stabil({ twin: a.twin, sprachen: a.sprachen })) === JSON.stringify(stabil({ twin: b.twin, sprachen: b.sprachen }))
}

function pruefeEintrag(sprache: string, eintrag: unknown): SprachEintrag {
  if (!SPRACHE.test(sprache)) throw new UebersetzungenDateiFehler(`Sprache "${sprache}" ist kein Sprachkuerzel`)
  if (!istObjekt(eintrag)) throw new UebersetzungenDateiFehler(`sprachen.${sprache} ist kein Objekt`)
  if (eintrag.status !== undefined && !(DATEI_STATUS as readonly unknown[]).includes(eintrag.status)) {
    throw new UebersetzungenDateiFehler(`sprachen.${sprache}.status ist "${String(eintrag.status)}", erwartet ${DATEI_STATUS.join(' oder ')}`)
  }
  if (eintrag.fehler !== undefined && typeof eintrag.fehler !== 'string') throw new UebersetzungenDateiFehler(`sprachen.${sprache}.fehler ist kein Text`)
  for (const feld of ['galerie', 'detail', 'maschinell', 'quelle', 'korrekturen'] as const) {
    if (eintrag[feld] !== undefined && !istObjekt(eintrag[feld])) throw new UebersetzungenDateiFehler(`sprachen.${sprache}.${feld} ist kein Objekt`)
  }
  return eintrag as SprachEintrag
}

/** Liest und prueft eine Uebersetzungs-Datei. Wirft `UebersetzungenDateiFehler`. */
export function leseUebersetzungenDatei(text: string): UebersetzungenDatei {
  let roh: unknown
  try {
    roh = JSON.parse(text)
  } catch (error) {
    throw new UebersetzungenDateiFehler(`Kein gueltiges JSON: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (!istObjekt(roh)) throw new UebersetzungenDateiFehler('Die Datei ist kein JSON-Objekt')
  if (roh.format !== UEBERSETZUNGEN_FORMAT) throw new UebersetzungenDateiFehler(`format ist "${String(roh.format)}", erwartet ${UEBERSETZUNGEN_FORMAT}`)
  const version = roh.formatVersion
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) throw new UebersetzungenDateiFehler('formatVersion ist keine ganze Zahl ≥ 1')
  if (version > UEBERSETZUNGEN_VERSION) {
    throw new UebersetzungenDateiFehler(`formatVersion ${version} ist neuer als diese Anwendung (${UEBERSETZUNGEN_VERSION}) — Anwendung aktualisieren`)
  }
  if (typeof roh.geschriebenAm !== 'string' || Number.isNaN(Date.parse(roh.geschriebenAm))) throw new UebersetzungenDateiFehler('geschriebenAm ist kein Zeitpunkt')
  const twin = roh.twin
  if (!istObjekt(twin) || twin.art !== 'transformation' || typeof twin.vorlage !== 'string' || twin.vorlage === '' || typeof twin.sprache !== 'string' || twin.sprache === '') {
    throw new UebersetzungenDateiFehler('twin braucht art "transformation", vorlage und sprache')
  }
  if (!istObjekt(roh.sprachen)) throw new UebersetzungenDateiFehler('sprachen ist kein Objekt')
  const sprachen: Record<string, SprachEintrag> = {}
  for (const [sprache, eintrag] of Object.entries(roh.sprachen)) sprachen[sprache] = pruefeEintrag(sprache, eintrag)
  return {
    format: UEBERSETZUNGEN_FORMAT, formatVersion: version, geschriebenAm: roh.geschriebenAm,
    twin: { art: 'transformation', vorlage: twin.vorlage, sprache: twin.sprache }, sprachen,
  }
}
