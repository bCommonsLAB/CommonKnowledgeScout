/**
 * @fileoverview Zustand der Uebersetzungen eines Dokuments fuer den Reiter „Uebersetzungen".
 *
 * @description
 * Reine Funktion ueber `docMetaJson`: je Sprache eine Zeile pro uebersetzbarem
 * Textfeld, der Seitentext je Abschnitt. Welche Felder uebersetzbar sind, sagt
 * allein die ViewType-Registry — dieselbe Quelle wie der Uebersetzungs-Job.
 *
 * @module doc-translations
 */

import { getTranslatableFields } from '@/lib/detail-view-types/registry'
import { sectionLabel, splitMarkdownSections, splitOriginal } from './sections'
import { hashText, readOverrides, resolveSectionOverrides } from './overrides'
import {
  MARKDOWN_KEY,
  type LocaleJobStatus,
  type LocaleState,
  type RowStatus,
  type SourceSnapshot,
  type TranslationRow,
} from './types'

const FIELD_LABELS: Record<string, string> = {
  title: 'Titel',
  shortTitle: 'Kurztitel',
  summary: 'Kurzfassung',
  teaser: 'Teaser',
  markdown: 'Seitentext',
  hero_title: 'Hero-Titel',
  hero_title2: 'Hero-Titel, zweite Zeile',
  hero_subtitle: 'Hero-Untertitel',
  hero_kicker: 'Hero-Dachzeile',
  cta_label: 'Schaltfläche',
  cta2_label: 'Zweite Schaltfläche',
}

/** Anzeige-Name eines Felds; unbekannte Felder zeigen ihren Schluessel. */
export function fieldLabel(key: string): string {
  return FIELD_LABELS[key] ?? key
}

/** Uebersetzbare Textfelder des Typs, die im Original befuellt sind. */
export function originalTextFields(docMetaJson: Record<string, unknown>, viewType: string | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const f of getTranslatableFields(viewType).text) {
    const v = docMetaJson[f.key]
    if (typeof v === 'string' && v.trim().length > 0) out[f.key] = v
  }
  return out
}

function pickStrings(src: Record<string, unknown> | undefined, keys: string[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const k of keys) {
    const v = src?.[k]
    if (typeof v === 'string' && v.length > 0) out[k] = v
  }
  return out
}

/**
 * Maschinelle Fassung der Textfelder. Ohne Schnappschuss (Uebersetzungen aus der
 * Zeit vor den Hand-Korrekturen) gilt die gespeicherte Uebersetzung als maschinell.
 */
export function readMachine(docMetaJson: Record<string, unknown>, locale: string, keys: string[]): Record<string, string> {
  const snapshots = docMetaJson.translationMachine as Record<string, Record<string, unknown>> | undefined
  if (snapshots?.[locale]) return pickStrings(snapshots[locale], keys)
  const tr = docMetaJson.translations as { gallery?: Record<string, Record<string, unknown>>; detail?: Record<string, Record<string, unknown>> } | undefined
  return pickStrings({ ...(tr?.gallery?.[locale] ?? {}), ...(tr?.detail?.[locale] ?? {}) }, keys)
}

export function readSource(docMetaJson: Record<string, unknown>, locale: string): SourceSnapshot | undefined {
  const all = docMetaJson.translationSource as Record<string, SourceSnapshot> | undefined
  return all?.[locale]
}

function readJobStatus(docMetaJson: Record<string, unknown>, locale: string): LocaleJobStatus {
  const raw = (docMetaJson.translationStatus as Record<string, unknown> | undefined)?.[locale]
  if (raw === undefined || raw === null) return 'missing'
  if (raw === 'done' || raw === 'pending' || raw === 'failed') return raw
  throw new Error(`Unbekannter Uebersetzungs-Status „${String(raw)}" fuer Sprache ${locale}`)
}

function machineStatus(machine: string | undefined, sourceHash: string | undefined, originalHash: string): RowStatus {
  if (machine === undefined) return 'missing'
  return sourceHash !== undefined && sourceHash !== originalHash ? 'outdated' : 'machine'
}

/** Baut den Zustand einer Sprache. */
export function buildLocaleState(docMetaJson: Record<string, unknown>, viewType: string | undefined, locale: string): LocaleState {
  const originals = originalTextFields(docMetaJson, viewType)
  const keys = Object.keys(originals)
  const machine = readMachine(docMetaJson, locale, keys)
  const source = readSource(docMetaJson, locale)
  const overrides = readOverrides(docMetaJson, locale)
  const rows: TranslationRow[] = []
  const state: LocaleState = { locale, jobStatus: readJobStatus(docMetaJson, locale), rows, counts: { machine: 0, manual: 0, outdated: 0, missing: 0 }, orphans: [] }
  const error = (docMetaJson.translationErrors as Record<string, unknown> | undefined)?.[locale]
  if (state.jobStatus === 'failed' && typeof error === 'string') state.error = error

  const fieldRow = (key: string): TranslationRow => {
    const ov = overrides.fields[key]
    const originalHash = hashText(originals[key])
    const base = { id: `field:${key}`, kind: 'field' as const, fieldKey: key, label: fieldLabel(key), original: originals[key] }
    if (ov) {
      return { ...base, translation: ov.value, machine: machine[key] ?? null, status: ov.sourceHash === originalHash ? 'manual' : 'outdated', manual: { by: ov.by, at: ov.at } }
    }
    return { ...base, translation: machine[key] ?? null, machine: null, status: machineStatus(machine[key], source?.fields[key], originalHash) }
  }

  for (const key of keys) {
    if (key !== MARKDOWN_KEY) {
      rows.push(fieldRow(key))
      continue
    }
    const original = splitOriginal(originals[key])
    const translated = machine[key] !== undefined ? splitMarkdownSections(machine[key], original.mode) : null
    const hashes = original.parts.map(hashText)
    const resolved = resolveSectionOverrides(overrides.sections, hashes)
    state.orphans = resolved.orphans.map((o) => ({ index: o.index, value: o.value, by: o.by, at: o.at }))
    const misaligned = translated !== null && translated.length !== original.parts.length
    if (overrides.fields[key] || misaligned) {
      // Seitentext als EIN Feld: entweder so korrigiert oder nicht abschnittsweise zuordenbar.
      rows.push(fieldRow(key))
      if (misaligned && translated) {
        state.sectionNote = `Der Seitentext wird als ein Feld gezeigt: Das Original hat ${original.parts.length} Abschnitte, die Übersetzung ${translated.length}.`
      }
      continue
    }
    const sourceUsable = source !== undefined && source.mode === original.mode && source.sections.length === hashes.length
    original.parts.forEach((part, i) => {
      const hit = resolved.byIndex.get(i)
      const machinePart = translated ? translated[i].trimEnd() : undefined
      const base = { id: `section:${i}`, kind: 'section' as const, fieldKey: key, sectionIndex: i, label: sectionLabel(part, i), original: part.trimEnd() }
      if (hit) {
        rows.push({ ...base, translation: hit.override.value, machine: machinePart ?? null, status: hit.outdated ? 'outdated' : 'manual', manual: { by: hit.override.by, at: hit.override.at } })
        return
      }
      // Ohne passenden Fingerabdruck-Satz (andere Gliederung als bei der Uebersetzung) gilt der Abschnitt als ueberholt.
      const sourceHash = source === undefined ? undefined : sourceUsable ? source.sections[i] : ''
      rows.push({ ...base, translation: machinePart ?? null, machine: null, status: machineStatus(machinePart, sourceHash, hashes[i]) })
    })
  }
  for (const r of rows) state.counts[r.status] += 1
  return state
}

/** Fassung fuer Personen, die nur lesen: wann korrigiert wurde, nicht von wem. */
export function ohneKorrekturPersonen(state: LocaleState): LocaleState {
  return {
    ...state,
    rows: state.rows.map((row) => (row.manual ? { ...row, manual: { at: row.manual.at } } : row)),
    orphans: state.orphans.map(({ index, value, at }) => ({ index, value, at })),
  }
}
