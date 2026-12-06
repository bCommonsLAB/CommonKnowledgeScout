/**
 * @fileoverview Unit-Tests: Inhalt und Versand-Entscheid der Abschluss-Mail von `sitzung_eintragen`.
 */

import { describe, it, expect, vi } from 'vitest'
import { baueAbschlussMail } from '@/lib/agent-view/sitzungen-register/eintragen/abschluss-mail'
import { mailSchluessel, meldeAbschluss, type MeldeAnschluesse } from '@/lib/agent-view/sitzungen-register/eintragen/abschluss-melden'
import type { EintragErgebnis } from '@/lib/agent-view/sitzungen-register/eintragen/eintragen-typen'
import type { TransformationZeile } from '@/lib/repositories/shadow-twin-transformationen'

const K1 = 'session_01TESTKENNUNGERFUNDEN0001'
const KS = '6. bCommonsLab prototyping/24.09 KnowledgeScout'
const AR = '10. Archiv/26.08 Archiv'

const ergebnis: Omit<EintragErgebnis, 'mail'> = {
  sitzungId: K1,
  belege: [{ beleg: '2026-11-16 Code Abschluss beschleunigt', vorhaben: KS, querverweise: [AR] }],
  berichte: [{ pfad: KS, status: 'geschrieben', querverweis: false }, { pfad: AR, status: 'unveraendert', querverweis: true }],
  chronik: 'geschrieben', register: { block: null, chronik: null }, offen: [], hinweise: [], folgeaufrufe: [],
}

const zeile: TransformationZeile = {
  sourceId: 's-2', sourceName: '2026-11-16 Code Abschluss beschleunigt.md', parentId: 'v-ks', updatedAt: null,
  sourceFrontmatter: {
    fields: { werkzeug: 'code', repo: 'Repo', branch: 'claude/x', datum: '2026-11-16', ende: '2026-11-16', zeit: '08:41–11:01', zuege: 3, werkzeugaufrufe: 39 },
    sourceModifiedAt: null,
  },
  frontmatter: {
    title: 'Abschluss <beschleunigt>', einleitung: 'Zwei Vollscans ersetzt.', job_id: 'job-1',
    entscheidungen_md: '- Zeile statt Scan (Zug 1).', getan_md: '', offen_md: '- [ ] Messen <script>x</script>',
  },
}

describe('baueAbschlussMail', () => {
  it('Betreff aus Vorhaben-Ordner und Beleg-Name, Tabelle Wo, Notiz-Abschnitte ohne leere', () => {
    const m = baueAbschlussMail({ ergebnis, zeilen: [zeile], folgeaufgaben: null })
    expect(m.betreff).toBe('[24.09 KnowledgeScout] 2026-11-16 Code Abschluss beschleunigt')
    expect(m.text).toContain(`Vorhaben: ${KS}, ${AR}`)
    expect(m.text).toContain('Werkzeug: code, Repo Repo, Branch claude/x')
    expect(m.text).toContain('Zeit: 2026-11-16, 08:41–11:01, 3 Züge, 39 Werkzeugaufrufe')
    expect(m.text).toContain(`Beleg: ${KS}/2026-11-16 Code Abschluss beschleunigt.md`)
    expect(m.text).toContain('Folgeaufgaben: keine')
    expect(m.text).toContain(`Lauf: Sitzung ${K1}, Job job-1`)
    expect(m.text).toContain('### Entscheidungen')
    expect(m.text).not.toContain('### Was getan wurde')
    expect(m.html).toContain(`<strong>${KS}</strong>`)
  })

  it('HTML aus Notiz und Titel wird maskiert, nicht ausgefuehrt', () => {
    const m = baueAbschlussMail({ ergebnis, zeilen: [zeile], folgeaufgaben: '- [ ] Deploy' })
    expect(m.html).not.toContain('<script>')
    expect(m.html).toContain('&lt;script&gt;')
    expect(m.html).toContain('Abschluss &lt;beschleunigt&gt;')
    expect(m.text).toContain('Folgeaufgaben: - [ ] Deploy')
  })

  it('ohne eingetragenen Beleg: Fehler statt leerer Mail', () => {
    expect(() => baueAbschlussMail({ ergebnis: { ...ergebnis, belege: [] }, zeilen: [zeile], folgeaufgaben: null })).toThrow(/keinen eingetragenen Beleg/)
  })
})

function anschluesse(o: Partial<MeldeAnschluesse> = {}) {
  const senden = vi.fn<MeldeAnschluesse['senden']>(async () => true)
  const a: MeldeAnschluesse = {
    modus: 'einmal', folgeaufgaben: null, owner: async () => 'owner@example.org', schonGesendet: async () => false, senden, ...o,
  }
  return { a, senden: (o.senden as typeof senden | undefined) ?? senden }
}

describe('meldeAbschluss', () => {
  it('sendet an den Owner, mit Schluessel aus Sitzung und Belegen im Kontext', async () => {
    const { a, senden } = anschluesse()
    const r = await meldeAbschluss({ ergebnis, zeilen: [zeile] }, a)
    expect(r).toEqual({ status: 'gesendet', an: 'owner@example.org', betreff: '[24.09 KnowledgeScout] 2026-11-16 Code Abschluss beschleunigt' })
    expect(senden.mock.calls[0][2]).toEqual({ sitzungId: K1, mailSchluessel: `${K1}|s-2` })
  })

  it('einmal: schon gesendet → keine zweite Mail; erneut: sendet trotzdem', async () => {
    const einmal = anschluesse({ schonGesendet: async () => true })
    expect((await meldeAbschluss({ ergebnis, zeilen: [zeile] }, einmal.a)).status).toBe('schon_gesendet')
    expect(einmal.senden).not.toHaveBeenCalled()
    const erneut = anschluesse({ modus: 'erneut', schonGesendet: async () => true })
    expect((await meldeAbschluss({ ergebnis, zeilen: [zeile] }, erneut.a)).status).toBe('gesendet')
  })

  it('aus, nichts eingetragen, kein Owner, Ablehnung, Ausnahme — jeweils mit Status statt Wurf', async () => {
    expect((await meldeAbschluss({ ergebnis, zeilen: [zeile] }, anschluesse({ modus: 'aus' }).a)).status).toBe('abgeschaltet')
    expect((await meldeAbschluss({ ergebnis, zeilen: [] }, anschluesse().a)).status).toBe('uebersprungen')
    expect(await meldeAbschluss({ ergebnis, zeilen: [zeile] }, anschluesse({ owner: async () => null }).a)).toMatchObject({ status: 'fehler', grund: expect.stringMatching(/Owner/) })
    expect(await meldeAbschluss({ ergebnis, zeilen: [zeile] }, anschluesse({ senden: vi.fn(async () => false) }).a)).toMatchObject({ status: 'fehler', grund: expect.stringMatching(/mail_log/) })
    const fehler = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(await meldeAbschluss({ ergebnis, zeilen: [zeile] }, anschluesse({ schonGesendet: async () => { throw new Error('mongo weg') } }).a))
      .toMatchObject({ status: 'fehler', grund: 'mongo weg' })
    fehler.mockRestore()
  })

  it('Schluessel unabhaengig von der Reihenfolge der Belege', () => {
    expect(mailSchluessel(K1, [{ ...zeile, sourceId: 'b' }, { ...zeile, sourceId: 'a' }])).toBe(`${K1}|a|b`)
  })
})
