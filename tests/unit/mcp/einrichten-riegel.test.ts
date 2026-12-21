/**
 * @fileoverview Riegel BR6 (Vorhaben 5): Kein Werkzeug der Stufe `einrichten`
 * prueft intern nur Besitz.
 *
 * Die Weiche laesst die Prozessbegleitung bei `einrichten` durch
 * (`darfEinrichten`). Prueft ein Werkzeug danach selbst noch `requireOwner`,
 * `isOwner` oder `isLibraryOwner`, scheitert die Begleitung trotzdem — ein
 * stiller Widerspruch zwischen Tabelle und Werkzeug. Dieser Test liest den
 * Handler-Quelltext jedes `einrichten`-Werkzeugs und schlaegt bei einer
 * Besitz-Pruefung an.
 */
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { WERKZEUG_RECHTE } from '@/lib/mcp/werkzeug-rechte'

const MCP_DIR = path.resolve(__dirname, '../../../src/lib/mcp')
const BESITZ = /requireOwner\(|\.isOwner\(|isLibraryOwner\(/

/** Quelltext ab `registerTool('<name>'` bis zum naechsten `registerTool(` der Datei. */
function handlerQuelltexte(): Map<string, string> {
  const ergebnis = new Map<string, string>()
  for (const datei of readdirSync(MCP_DIR).filter((d) => d.endsWith('.ts'))) {
    const text = readFileSync(path.join(MCP_DIR, datei), 'utf8')
    const treffer = [...text.matchAll(/registerTool\(\s*'([a-z_]+)'/g)]
    treffer.forEach((t, i) => {
      const ende = i + 1 < treffer.length ? treffer[i + 1].index : text.length
      ergebnis.set(t[1], text.slice(t.index, ende))
    })
  }
  return ergebnis
}

describe('Stufe einrichten: keine reine Besitz-Pruefung im Werkzeug', () => {
  const quelltexte = handlerQuelltexte()
  const einrichten = [...WERKZEUG_RECHTE].filter(([, e]) => e.stufe === 'einrichten').map(([n]) => n)

  it('jedes einrichten-Werkzeug ist im Quelltext zu finden', () => {
    expect(einrichten.filter((n) => !quelltexte.has(n))).toEqual([])
  })

  it('kein einrichten-Werkzeug ruft requireOwner, isOwner oder isLibraryOwner', () => {
    const verstoesse = einrichten.filter((n) => BESITZ.test(quelltexte.get(n) ?? ''))
    expect(verstoesse, 'Besitz statt darfEinrichten').toEqual([])
  })
})
