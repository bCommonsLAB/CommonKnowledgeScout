/**
 * @fileoverview Inhalt der Abschluss-Mail von `sitzung_eintragen` (Owner 06.12.2026).
 *
 * @description
 * Bisher schrieb der Skill `sitzung-abschliessen` diese Mail selbst (Outlook-
 * Schnittstelle, Abschnitt 7). Jetzt baut KnowledgeScout sie aus dem, was es
 * ohnehin hat: Beleg-Kopf, Notiz `chatverlauf-de` (Frontmatter) und Ergebnis
 * des Eintrags. Rein, ohne Ein-/Ausgabe — Versand: `abschluss-melden.ts`.
 * Aufbau wie im Skill: Betreff `[<Vorhaben-Ordner>] <Beleg-Name>`, Tabelle
 * „Wo", darunter die Notiz (Abschnitte aus den `*_md`-Feldern der Vorlage).
 *
 * @module agent-view/sitzungen-register/eintragen
 */

import { Remarkable } from 'remarkable'
import type { TransformationZeile } from '@/lib/repositories/shadow-twin-transformationen'
import type { EintragErgebnis } from './eintragen-typen'

export interface AbschlussMailEingabe {
  ergebnis: Omit<EintragErgebnis, 'mail'>
  /** Notizen mit frisch gelesenem Beleg-Kopf (`sourceFrontmatter`). */
  zeilen: readonly TransformationZeile[]
  /** Folgeaufgaben, die nur das Modell kennt; null = keine genannt. */
  folgeaufgaben: string | null
}

export interface AbschlussMail { betreff: string; text: string; html: string }

/** Abschnitte der Notiz in der Reihenfolge der Vorlage `chatverlauf-de`. */
const ABSCHNITTE: ReadonlyArray<readonly [string, string]> = [
  ['entscheidungen_md', 'Entscheidungen'],
  ['getan_md', 'Was getan wurde'],
  ['befunde_md', 'Befunde und Erkenntnisse'],
  ['offen_md', 'Offene Punkte'],
  ['verweise_md', 'Verweise'],
]

const md = new Remarkable({ html: false, breaks: false })

function esc(wert: string): string {
  return wert.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function feld(quelle: Record<string, unknown> | null | undefined, name: string): string {
  const wert = quelle?.[name]
  if (typeof wert === 'string') return wert.trim()
  if (typeof wert === 'number') return String(wert)
  return ''
}

function ordnerName(pfad: string): string {
  return pfad.split('/').filter(Boolean).pop() ?? pfad
}

function zeitZeile(kopf: Record<string, unknown> | undefined): string {
  const datum = feld(kopf, 'datum')
  const ende = feld(kopf, 'ende')
  const teile = [
    datum && ende && ende !== datum ? `${datum} bis ${ende}` : datum,
    feld(kopf, 'zeit'),
    feld(kopf, 'zuege') && `${feld(kopf, 'zuege')} Züge`,
    feld(kopf, 'werkzeugaufrufe') && `${feld(kopf, 'werkzeugaufrufe')} Werkzeugaufrufe`,
  ]
  return teile.filter(Boolean).join(', ')
}

function werkzeugZeile(kopf: Record<string, unknown> | undefined): string {
  const repo = feld(kopf, 'repo')
  const branch = feld(kopf, 'branch')
  return [feld(kopf, 'werkzeug'), repo && `Repo ${repo}`, branch && `Branch ${branch}`].filter(Boolean).join(', ')
}

function eintragZeile(e: AbschlussMailEingabe['ergebnis']): string {
  const bloecke = e.berichte.map((b) => `${b.pfad}: ${b.status}${b.querverweis ? ' (Querverweis)' : ''}`)
  const teile = [...bloecke, `Chronik: ${e.chronik}`]
  return e.offen.length === 0 ? teile.join('; ') : `${teile.join('; ')}. Offen: ${e.offen.join(' | ')}`
}

/** Zeilen der Tabelle „Wo" als [Bezeichnung, Markdown-Wert]. */
function woZeilen(e: AbschlussMailEingabe): Array<[string, string]> {
  const erste = e.zeilen[0]
  const kopf = erste?.sourceFrontmatter?.fields
  const haupt = e.ergebnis.belege[0]
  const vorhaben = haupt === undefined ? [] : [`**${haupt.vorhaben}**`, ...haupt.querverweise]
  return [
    ['Vorhaben', vorhaben.join(', ')],
    ['Werkzeug', werkzeugZeile(kopf)],
    ['Zeit', zeitZeile(kopf)],
    ['Beleg', e.ergebnis.belege.map((b) => `${b.vorhaben}/${b.beleg}.md`).join(', ')],
    ['Notiz', e.zeilen.map((z) => feld(z.frontmatter, 'title')).filter(Boolean).join(', ')],
    ['Block und Chronik', eintragZeile(e.ergebnis)],
    ['Folgeaufgaben', e.folgeaufgaben ?? 'keine'],
    ['Lauf', [`Sitzung ${e.ergebnis.sitzungId}`, ...e.zeilen.map((z) => feld(z.frontmatter, 'job_id')).filter(Boolean).map((j) => `Job ${j}`)].join(', ')],
  ]
}

function notizMarkdown(z: TransformationZeile): string {
  const fm = z.frontmatter
  const teile = [`## ${feld(fm, 'title') || z.sourceName}`, feld(fm, 'einleitung')]
  for (const [name, ueberschrift] of ABSCHNITTE) {
    const inhalt = feld(fm, name)
    if (inhalt !== '') teile.push(`### ${ueberschrift}`, inhalt)
  }
  return teile.filter(Boolean).join('\n\n')
}

const FUSS = 'Erzeugt von KnowledgeScout (sitzung_eintragen) aus der Transformation chatverlauf-de.'

/** Baut Betreff, Text- und HTML-Teil. Wirft, wenn keine Sitzung eingetragen wurde. */
export function baueAbschlussMail(e: AbschlussMailEingabe): AbschlussMail {
  const haupt = e.ergebnis.belege[0]
  if (haupt === undefined || e.zeilen.length === 0) {
    throw new Error(`baueAbschlussMail: ${e.ergebnis.sitzungId} hat keinen eingetragenen Beleg`)
  }
  const betreff = `[${ordnerName(haupt.vorhaben)}] ${haupt.beleg}`
  const wo = woZeilen(e)
  const notizen = e.zeilen.map(notizMarkdown)
  const text = [...wo.map(([k, v]) => `${k}: ${v.replace(/\*\*/g, '')}`), '', ...notizen, '', FUSS].join('\n')
  const zellen = wo
    .map(([k, v]) => `<tr><th style="text-align:left;vertical-align:top;padding:4px 12px 4px 0;">${esc(k)}</th><td style="padding:4px 0;">${md.renderInline(v)}</td></tr>`)
    .join('')
  const html =
    '<div style="font-family:Arial,sans-serif;max-width:760px;">' +
    `<h3>Wo</h3><table style="border-collapse:collapse;">${zellen}</table>` +
    notizen.map((n) => md.render(n)).join('<hr/>') +
    `<p style="color:#777;font-size:12px;">${esc(FUSS)}</p></div>`
  return { betreff, text, html }
}
