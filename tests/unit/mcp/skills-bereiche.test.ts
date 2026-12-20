/**
 * @fileoverview Riegel BR2 ueber die Repo-Skills (`.claude/skills/*`):
 * (1) Ein Skill, der Werkzeuge der Bruecke nennt, traegt oben die Zeile
 *     „> braucht: …“ mit gueltigen Bereichen, und jedes genannte Werkzeug
 *     liegt in einem davon (Pflicht oder „bei Bedarf“).
 * (2) Kein Skill nennt ein Werkzeug, das es nicht gibt: Ein Name mit der
 *     Endung eines Werkzeug-Verbs (`_lesen`, `_setzen`, …), der kein Werkzeug
 *     ist, faellt auf — ausser er steht begruendet in `KEIN_WERKZEUG`.
 * Die Plugin-Skills (Kopien ausserhalb des Repos) sieht dieser Test nicht.
 */
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { BEREICHE, zuschnitt, type BereichId } from '@/lib/mcp/werkzeug-bereiche'
import { WERKZEUG_RECHTE } from '@/lib/mcp/werkzeug-rechte'

const SKILLS = path.join(process.cwd(), '.claude', 'skills')

/** Woerter mit Werkzeug-Endung, die bewusst kein Werkzeug sind. */
const KEIN_WERKZEUG: Record<string, string> = {
  frontmatter_setzen: 'Modus von datei_patchen',
  bearbeitungsstand_seit: 'Frontmatter-Feld',
  bericht_pruefen: 'ausdruecklich nicht gebautes Werkzeug (archiv-aufraeumen)',
}

const WERKZEUGE = [...WERKZEUG_RECHTE.keys()]
const VERBEN = new Set(WERKZEUGE.map((n) => n.split('_').at(-1)))
const TITEL = new Map(BEREICHE.map((b) => [b.titel, b.id]))

interface Skill { name: string; text: string }
const skills: Skill[] = readdirSync(SKILLS, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => ({ name: d.name, text: readFileSync(path.join(SKILLS, d.name, 'SKILL.md'), 'utf8') }))

/** Genannte Werkzeuge: Namen mit Unterstrich frei im Text, einteilige nur in Backticks. */
function genannt(text: string): string[] {
  return WERKZEUGE.filter((n) => n.includes('_')
    ? new RegExp(`(?<![a-z_])${n}(?![a-z_])`).test(text)
    : text.includes(`\`${n}\``))
}

function braucht(text: string): { pflicht: BereichId[]; beiBedarf: BereichId[] } | null {
  const zeile = text.match(/^> braucht: (.+)$/m)?.[1]
  if (!zeile) return null
  const [pflicht, beiBedarf = ''] = zeile.replace(/ \(Aufgabenbereiche.*$/, '').split(' · bei Bedarf: ')
  const ids = (teil: string) => teil.split(',').map((t) => t.trim()).filter(Boolean).map((t) => {
    const id = TITEL.get(t)
    if (!id) throw new Error(`Unbekannter Bereich „${t}“`)
    return id
  })
  return { pflicht: ids(pflicht), beiBedarf: ids(beiBedarf) }
}

describe.each(skills.map((s) => [s.name, s] as const))('Skill %s', (_name, skill) => {
  it('nennt nur Werkzeuge, die es gibt', () => {
    const woerter = new Set(skill.text.match(/(?<![a-z_])[a-z]+(?:_[a-z]+)+(?![a-z_])/g) ?? [])
    const unbekannt = [...woerter].filter((w) => !WERKZEUG_RECHTE.has(w) && VERBEN.has(w.split('_').at(-1)) && !(w in KEIN_WERKZEUG))
    expect(unbekannt).toEqual([])
  })

  it('traegt „braucht“ mit den Bereichen seiner Werkzeuge', () => {
    const werkzeuge = genannt(skill.text)
    const b = braucht(skill.text)
    if (werkzeuge.length === 0) {
      expect(b).toBeNull()
      return
    }
    expect(b, 'Zeile „> braucht: …“ fehlt').not.toBeNull()
    expect(b!.pflicht).toContain('nachschlagen')
    const alle = new Set([...b!.pflicht, ...b!.beiBedarf])
    const fehlt = werkzeuge.filter((n) => !alle.has(WERKZEUG_RECHTE.get(n)!.bereich))
    expect(fehlt).toEqual([])
  })
})

describe('Schulung Tag 1', () => {
  it('website-publishing laeuft mit dem Zuschnitt Redaktion', () => {
    const b = braucht(skills.find((s) => s.name === 'website-publishing')!.text)!
    for (const id of b.pflicht) expect(zuschnitt('redaktion').bereiche).toContain(id)
  })
})
