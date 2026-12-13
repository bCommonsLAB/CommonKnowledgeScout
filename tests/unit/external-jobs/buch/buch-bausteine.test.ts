/**
 * Buch-Ablauf, Bausteine: Fensterplan, Antworten, Vorlage fuers Ganze,
 * Kapitel-Vorrang (Befund 1 vom 12.12.2026).
 */
import { describe, expect, it } from 'vitest'
import { packe, planeFenster } from '@/lib/external-jobs/buch/buch-fenster'
import { buchAblaufAn, fensterZeichenAusVorlage, leseKapitelListe, leseVerzeichnisEintraege } from '@/lib/external-jobs/buch/buch-antworten'
import { entferneTextbildAlsCover, istBildAusDemText, vorlageFuerGanzes, wendeBuchErgebnisAn } from '@/lib/external-jobs/buch/buch-ganzes'
import type { BuchErgebnis } from '@/lib/external-jobs/buch/buch-ablauf'
import type { GeruestEintrag } from '@/lib/external-jobs/buch/buch-geruest'
import { waehleKapitel } from '@/lib/external-jobs/kapitel-vorrang'

function eintrag(order: number, startPage: number, endPage: number, extra: Partial<GeruestEintrag> = {}): GeruestEintrag {
  return {
    order, title: `K${order}`, level: 1, author: '', tocPage: null, startPage, endPage,
    pageCount: endPage - startPage + 1, startPageQuelle: 'ueberschrift', startEvidence: '', hatUnterkapitel: false, ...extra,
  }
}
const seiten = Array.from({ length: 30 }, (_, i) => ({ nr: i + 1, text: 'x'.repeat(5_000) }))

describe('planeFenster', () => {
  it('buendelt Kapitel bis zur Grenze und teilt ueberlange Kapitel an Seitengrenzen', () => {
    const eintraege = [eintrag(1, 1, 2), eintrag(2, 3, 4), eintrag(3, 5, 6), eintrag(4, 7, 16)]
    const plan = planeFenster(eintraege, seiten, 20_000)
    expect(plan.fenster.map((f) => f.stuecke.map((s) => s.schluessel))).toEqual([['k1', 'k2'], ['k3'], ['k4-1'], ['k4-2'], ['k4-3']])
    expect(plan.abschnitteJeKapitel.get(4)).toEqual(['k4-1', 'k4-2', 'k4-3'])
    expect(plan.fenster[2].stuecke[0]).toMatchObject({ von: 7, bis: 10, abschnitt: true })
  })

  it('laesst nur Teile mit Unterkapiteln aus — ob ein Eintrag Inhalt hat, entscheidet der Aufruf am Text', () => {
    const plan = planeFenster([eintrag(1, 1, 4, { hatUnterkapitel: true }), eintrag(2, 1, 4, { level: 2 }), eintrag(3, 5, 5, { title: 'Register' })], seiten, 50_000)
    expect(plan.fenster.flatMap((f) => f.stuecke.map((s) => s.schluessel))).toEqual(['k2', 'k3'])
  })

  it('verweigert eine unsinnige Fenstergroesse', () => {
    expect(() => planeFenster([], seiten, 500)).toThrow(/Fenstergröße/)
  })

  it('packe: ein Einzelner ueber der Grenze bildet eine eigene Gruppe', () => {
    expect(packe([{ zeichen: 5 }, { zeichen: 50 }, { zeichen: 5 }], 10).map((g) => g.length)).toEqual([1, 1, 1])
  })
})

describe('Antworten und Schalter', () => {
  it('liest Verzeichnis-Eintraege und meldet Ungueltiges statt es zu verschweigen', () => {
    const r = leseVerzeichnisEintraege({ eintraege: [{ title: 'A', level: 5, page: '12', art: 'apparat' }, { level: 1 }, 'x'] })
    expect(r.eintraege).toEqual([{ title: 'A', level: 3, page: 12, author: '' }])
    expect(r.befunde).toHaveLength(3)
    expect(() => leseVerzeichnisEintraege({})).toThrow(/eintraege/)
  })

  it('gleicht Listenantworten mit den erwarteten Schluesseln ab', () => {
    const r = leseKapitelListe({ kapitel: [{ schluessel: '[k1]', summary: 'S.', keywords: '["a","b"]' }, { schluessel: 'k9', summary: 'X.' }] }, ['k1', 'k2'])
    expect(r.ergebnisse.get('k1')).toEqual({ summary: 'S.', keywords: ['a', 'b'] })
    expect(r.fehlend).toEqual(['k2'])
    expect(r.ohneInhalt).toEqual([])
    expect(r.befunde[0]).toMatch(/k9/)
  })

  it('„ohne Inhalt" gilt nur ohne Zusammenfassung — eine Zusammenfassung schlaegt die Meldung', () => {
    const r = leseKapitelListe({ kapitel: [
      { schluessel: 'k1', inhalt: false, summary: '', keywords: [] },
      { schluessel: 'k2', inhalt: false, summary: 'Doch Text.' },
      { schluessel: 'k3', summary: '' },
    ] }, ['k1', 'k2', 'k3'])
    expect(r.ohneInhalt).toEqual(['k1'])
    expect(r.ergebnisse.get('k2')?.summary).toBe('Doch Text.')
    expect(r.fehlend).toEqual(['k1', 'k3'])
  })

  it('Schalter chapters_from_source: nur true/false, sonst Fehler', () => {
    expect(buchAblaufAn({})).toBe(false)
    expect(buchAblaufAn({ chapters_from_source: true })).toBe(true)
    expect(() => buchAblaufAn({ chapters_from_source: 'ja' })).toThrow()
    expect(fensterZeichenAusVorlage({ chapters_window_chars: 150000 })).toBe(150000)
    expect(fensterZeichenAusVorlage({})).toBeNull()
    expect(() => fensterZeichenAusVorlage({ chapters_window_chars: 'viel' })).toThrow()
  })
})

describe('Aufruf fuer das Ganze', () => {
  const vorlage = '---\ntitle: {{title|Titel}}\ncoverImageUrl: {{coverImageUrl|Bild}}\nchapters: {{chapters|Kapitel}}\ntoc: {{toc|Verzeichnis}}\n---\n\n{{bodyResponse|Text}}\n\n--- systemprompt\nRolle'
  it('entfernt die vom Ablauf gesetzten Felder und haengt den Hinweis an — ohne feste Gliederung', () => {
    const v = vorlageFuerGanzes(vorlage)
    expect(v.entfernt).toEqual(['chapters', 'toc', 'coverImageUrl'])
    expect(v.content).toContain('title: {{title|Titel}}')
    expect(v.content).not.toContain('{{chapters')
    expect(v.content).toContain('Hinweis zum Buch-Ablauf')
    expect(v.content).not.toMatch(/Worum es geht|Schlussfolgerungen/)
  })

  const ergebnis = { chapters: [{ title: 'A' }], toc: [{ title: 'A', page: 1, level: 1 }], pages: 9, umschlag: null } as unknown as BuchErgebnis
  it('setzt Kapitel, toc und pages aus dem Ablauf und verwirft das Modell-Cover', () => {
    const r = wendeBuchErgebnisAn({ title: 'T', chapters: [{ title: 'alt' }], coverImageUrl: 'img-0.jpeg' }, ergebnis)
    expect(r.meta).toEqual({ title: 'T', chapters: [{ title: 'A' }], toc: ergebnis.toc, pages: 9 })
    expect(r.verworfenesCover).toBe('img-0.jpeg')
  })
  it('nimmt ein Bild auf Seite 1 als Umschlag', () => {
    const r = wendeBuchErgebnisAn({}, { ...ergebnis, umschlag: 'https://b/u.jpg' })
    expect(r.meta.coverImageUrl).toBe('https://b/u.jpg')
  })
  it('erkennt ein Bild aus dem Fliesstext', () => {
    expect(istBildAusDemText('https://b/logo.jpeg', 'Text ![img-0.jpeg](https://b/logo.jpeg) mehr')).toBe(true)
    expect(istBildAusDemText('https://b/cover.jpg', 'Text ohne Bild')).toBe(false)
    // Prueflauf 12.12.: altes Cover stand als Bildname im Frontmatter, der Text traegt ihn im Alternativtext
    expect(istBildAusDemText('img-0.jpeg', 'Lizenz ![img-0.jpeg](https://b/a1b2.jpeg) Sie dürfen')).toBe(true)
    expect(istBildAusDemText('img-0.jpeg', 'Text ohne Bild')).toBe(false)
  })

  it('entfernt ein Textbild als Cover aus dem alten Frontmatter, ein echtes Cover bleibt (Prueflauf 12.12.)', () => {
    const text = 'Lizenz ![img-0.jpeg](https://b/a1b2.jpeg) Sie dürfen'
    const alt: Record<string, unknown> = { title: 'T', coverImageUrl: 'img-0.jpeg', coverThumbnailUrl: 'x.jpg' }
    expect(entferneTextbildAlsCover(alt, text)).toBe('img-0.jpeg')
    expect(alt).toEqual({ title: 'T' })
    const echt: Record<string, unknown> = { coverImageUrl: 'https://b/page_001.jpeg' }
    expect(entferneTextbildAlsCover(echt, text)).toBeNull()
    expect(echt.coverImageUrl).toBe('https://b/page_001.jpeg')
  })
})

describe('waehleKapitel (Befund 1)', () => {
  it('Kapitel des aktuellen Laufs gehen vor die der bestehenden Transformation', () => {
    expect(waehleKapitel([{ title: 'neu' }], [{ title: 'alt' }, { title: 'alt2' }])).toEqual({ kapitel: [{ title: 'neu' }], herkunft: 'lauf', ersetztBestehende: 2 })
  })
  it('ohne frische Kapitel bleiben die bestehenden', () => {
    expect(waehleKapitel(undefined, [{ title: 'alt' }]).herkunft).toBe('bestehend')
    expect(waehleKapitel([], undefined)).toEqual({ kapitel: undefined, herkunft: 'keine', ersetztBestehende: 0 })
  })
})
