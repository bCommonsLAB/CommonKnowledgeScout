/**
 * Buch-Ablauf, Gerüst aus der Quelle (Handover 12.12.2026, Befund 2):
 * Seiten schneiden, Inhaltsverzeichnis finden, gedruckte auf PDF-Seiten
 * abgleichen, Bereiche ohne Ueberlappung rechnen, Erfundenes verwerfen.
 */
import { describe, expect, it } from 'vitest'
import { normalisiere, seitenAusTranskript, seitenText, zaehleSaetze } from '@/lib/external-jobs/buch/buch-seiten'
import { findeInhaltsverzeichnis } from '@/lib/external-jobs/buch/buch-inhaltsverzeichnis'
import { bildeGeruest } from '@/lib/external-jobs/buch/buch-geruest'
import { haeufigsterVersatz } from '@/lib/external-jobs/buch/buch-seitenabgleich'
import { BUCH_TRANSKRIPT, VERZEICHNIS_ANTWORT } from './buch-fixture'

const seiten = seitenAusTranskript(BUCH_TRANSKRIPT)

describe('buch-seiten', () => {
  it('schneidet an den Seitenmarkern', () => {
    expect(seiten.map((s) => s.nr)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])
    expect(seiten[4].text.startsWith('Vorwort')).toBe(true)
    expect(seitenText(seiten, 12, 13)).toContain('--- Seite 13 ---\nSachregister')
  })

  it('wirft ohne Seitenmarker statt still eine Seite anzunehmen', () => {
    expect(() => seitenAusTranskript('Nur Text ohne Marker')).toThrow(/keine Seitenmarker/)
  })

  it('normalisiert Anfuehrungen, Striche, Umlaute und Trennungen gleich', () => {
    expect(normalisiere('»Elinor’s Law« – Design-Prinzipien')).toBe(normalisiere("ELINOR'S LAW Design Prinzipien"))
    expect(normalisiere('Gemein-\nschaft')).toBe('gemeinschaft')
  })

  it('zaehlt Saetze ohne Abkuerzungen', () => {
    expect(zaehleSaetze('Eins. Zwei, z. B. hier. Drei! Vier?')).toBe(4)
  })
})

describe('Inhaltsverzeichnis finden', () => {
  it('findet die Verzeichnisseiten 3–4 und nicht den Text danach', () => {
    const b = findeInhaltsverzeichnis(seiten)
    expect(b).toMatchObject({ vonSeite: 3, bisSeite: 4 })
  })

  it('erkennt ein Verzeichnis als Markdown-Tabelle (Zeilen enden auf „|")', () => {
    const tabelle = seitenAusTranskript([
      '--- Seite 1 ---\nTitelblatt',
      '--- Seite 2 ---\n# Inhalt\n\n|  **Vorwort** | 9  |\n| --- | --- |\n|  **Kapitel 1: Einleitung** | 13  |\n|  1.1 Hoffnung | 14  |',
      '--- Seite 3 ---\n4. Revolution ... 71\n5. Zusammenfassung ... 79',
      '--- Seite 4 ---\n# Vorwort\n\nFliesstext ohne Seitenzahlen.',
    ].join('\n'))
    expect(findeInhaltsverzeichnis(tabelle)).toMatchObject({ vonSeite: 2, bisSeite: 3 })
  })

  it('findet ohne Verzeichnisseiten keines', () => {
    expect(findeInhaltsverzeichnis(seiten.filter((s) => s.nr !== 3 && s.nr !== 4))).toBeNull()
  })
})

describe('bildeGeruest', () => {
  const bereich = findeInhaltsverzeichnis(seiten)!
  const g = bildeGeruest(VERZEICHNIS_ANTWORT, bereich, seiten)
  const nach = (titel: string) => g.eintraege.find((e) => e.title.startsWith(titel))!

  it('uebergeht die Ueberschrift des Verzeichnisses selbst (Prueflauf 12.12.: „Inhalt" landete auf der Impressumsseite)', () => {
    const mitKopf = [{ title: 'Inhalt', level: 1, page: null, author: '', art: 'apparat' as const }, ...VERZEICHNIS_ANTWORT]
    const h = bildeGeruest(mitKopf, bereich, seiten)
    expect(h.eintraege.map((e) => e.title)).not.toContain('Inhalt')
    expect(h.eintraege).toHaveLength(g.eintraege.length)
    expect(h.befunde.some((b) => b.includes('Überschrift des Inhaltsverzeichnisses'))).toBe(true)
  })

  it('bestimmt den Versatz gedruckt → PDF', () => {
    expect(g.versatz).toBe(2)
    expect(g.seiten).toBe(13)
  })

  it('setzt Startseiten an die Ueberschrift im Text', () => {
    expect(nach('Vorwort')).toMatchObject({ startPage: 5, endPage: 5, startPageQuelle: 'ueberschrift', tocPage: 3 })
    expect(nach('Mit Mustern')).toMatchObject({ startPage: 7, endPage: 8, author: 'Carl Muster' })
    expect(nach('»Doras')).toMatchObject({ startPage: 9, endPage: 9 })
    expect(nach('Wasser')).toMatchObject({ startPage: 12, endPage: 12 })
    expect(nach('Sachregister')).toMatchObject({ startPage: 13, endPage: 13, art: 'apparat' })
  })

  it('verortet Teilueberschriften ohne Seitenzahl und laesst Teile ihre Kinder umspannen', () => {
    expect(nach('KAPITEL I –')).toMatchObject({ startPage: 7, endPage: 9, hatUnterkapitel: true })
    expect(nach('KAPITEL II')).toMatchObject({ startPage: 10, endPage: 12, hatUnterkapitel: true })
    expect(nach('Langlebige')).toMatchObject({ startPage: 10, endPage: 12, level: 2, hatUnterkapitel: true })
  })

  it('hat keine ueberlappenden Bereiche auf gleicher Ebene und keine Befunde', () => {
    for (let i = 1; i < g.eintraege.length; i++) expect(g.eintraege[i].startPage).toBeGreaterThanOrEqual(g.eintraege[i - 1].startPage)
    for (const e of g.eintraege) expect(e.pageCount).toBe(e.endPage - e.startPage + 1)
    expect(g.befunde).toEqual([])
  })

  it('belegt den Kapitelbeginn woertlich', () => {
    expect(nach('Mit Mustern').startEvidence).toMatch(/^Mit Mustern arbeiten\. Eine Einführung/)
  })

  it('verwirft Titel, die nicht im Verzeichnis stehen, und meldet sie', () => {
    const mitErfundenem = [...VERZEICHNIS_ANTWORT, { title: 'Ein erfundenes Kapitel', level: 1, page: 11, author: '', art: 'inhalt' as const }]
    const g2 = bildeGeruest(mitErfundenem, bereich, seiten)
    expect(g2.eintraege).toHaveLength(VERZEICHNIS_ANTWORT.length)
    expect(g2.befunde.join(' ')).toMatch(/Ein erfundenes Kapitel/)
  })

  it('rechnet die Seite aus dem Verzeichnis, wenn die Ueberschrift fehlt — mit Befund', () => {
    const umbenannt = VERZEICHNIS_ANTWORT.map((e) => e)
    const ohneUeberschrift = seitenAusTranskript(BUCH_TRANSKRIPT.replace('# »Doras Gesetz« – Prinzipien für gemeinsame Institutionen', 'Text'))
    const g3 = bildeGeruest(umbenannt, findeInhaltsverzeichnis(ohneUeberschrift)!, ohneUeberschrift)
    expect(g3.eintraege.find((e) => e.title.startsWith('»Doras'))).toMatchObject({ startPage: 9, startPageQuelle: 'inhaltsverzeichnis' })
    expect(g3.befunde.join(' ')).toMatch(/Doras.*nicht im Text gefunden/)
  })
})

describe('haeufigsterVersatz', () => {
  it('nimmt die erste Fundstelle ab der gedruckten Seite (Kolumnentitel stoeren nicht)', () => {
    expect(haeufigsterVersatz([{ gedruckt: 10, funde: [11, 12, 13, 14] }, { gedruckt: 20, funde: [21] }])).toBe(1)
  })
  it('liefert null ohne Fundstellen', () => {
    expect(haeufigsterVersatz([{ gedruckt: 10, funde: [] }])).toBeNull()
  })
})
