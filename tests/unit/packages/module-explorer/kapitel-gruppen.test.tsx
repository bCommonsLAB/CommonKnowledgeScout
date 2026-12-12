// @vitest-environment jsdom

/**
 * Buchansicht mit Überblicksebene: Hauptpunkte sind die Überblicks-Einträge,
 * die Unterkapitel klappen darunter auf; ältere Dokumente ohne Markierung
 * bleiben eine flache Liste.
 */

import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { kapitelGruppen } from '../../../../packages/module-explorer/src/gallery/components/book-detail/kapitel-gruppen'
import { ChapterAccordion, type Chapter } from '../../../../packages/module-explorer/src/gallery/components/book-detail/chapter-accordion'
import { mapToBookDetail } from '../../../../packages/module-explorer/src/doc-meta/book-detail-mapper'

const k = (order: number, level: number, overview?: boolean): Chapter =>
  ({ order, level, title: `Kapitel ${order}`, overview })

afterEach(() => cleanup())

describe('kapitelGruppen', () => {
  it('hängt tiefere Einträge unter den vorangehenden Überblick', () => {
    const g = kapitelGruppen([k(1, 1, true), k(2, 2, false), k(3, 2, false), k(4, 1, true), k(5, 1, false)])
    expect(g.map((x) => [x.kopf.order, x.unter.map((u) => u.order)])).toEqual([
      [1, [2, 3]],
      [4, []],
      [5, []],
    ])
  })

  it('lässt Teil-Überschriften über einem tieferen Überblick für sich stehen', () => {
    const g = kapitelGruppen([k(1, 1, false), k(2, 2, true), k(3, 3, false), k(4, 1, false), k(5, 2, true)])
    expect(g.map((x) => [x.kopf.order, x.unter.map((u) => u.order)])).toEqual([
      [1, []],
      [2, [3]],
      [4, []],
      [5, []],
    ])
  })

  it('ohne Markierung bleibt jede Zeile ein eigener Punkt', () => {
    const g = kapitelGruppen([k(1, 1), k(2, 2), k(3, 1)])
    expect(g.map((x) => x.unter.length)).toEqual([0, 0, 0])
    expect(g).toHaveLength(3)
  })
})

describe('ChapterAccordion mit Überblick', () => {
  it('zeigt nur die Überblicks-Einträge als Hauptzeilen', () => {
    const { container } = render(<ChapterAccordion chapters={[k(1, 1, true), k(2, 2, false), k(3, 1, true)]} />)
    const haupt = Array.from(container.querySelectorAll('h3.font-medium')).map((h) => h.textContent)
    expect(haupt).toEqual(['Kapitel 1', 'Kapitel 3'])
    // Das Unterkapitel steht nicht als Hauptzeile in der Liste
    expect(screen.queryByText('Kapitel 2')?.classList.contains('font-medium') ?? false).toBe(false)
  })
})

describe('mapToBookDetail', () => {
  it('reicht overview nur als Wahrheitswert durch', () => {
    const d = mapToBookDetail({
      title: 'Buch',
      chapters: [
        { order: 1, level: 1, title: 'A', overview: true },
        { order: 2, level: 2, title: 'B', overview: 'ja' },
        { order: 3, level: 2, title: 'C' },
      ],
    })
    expect(d.chapters?.map((c) => c.overview)).toEqual([true, undefined, undefined])
  })
})
