"use client";

import * as React from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, Badge } from '@ks/ui'
import { kapitelGruppen } from './kapitel-gruppen'

export interface Chapter {
  order: number;
  level: number;
  title: string;
  startPage?: number;
  endPage?: number;
  summary?: string;
  keywords?: string[];
  /** Überblicksebene; fehlt bei älteren Dokumenten (dann zählt jede Zeile). */
  overview?: boolean;
}

interface ChapterAccordionProps {
  chapters: Chapter[];
}

/**
 * Kapitel eines Buchs. Mit Überblicksebene zeigt die Liste die Hauptpunkte;
 * die Unterkapitel mit ihren Zusammenfassungen klappen im Hauptpunkt auf.
 * Ohne Markierung wird jede Zeile nach ihrer Ebene eingerückt (wie bisher).
 */
export function ChapterAccordion({ chapters }: ChapterAccordionProps) {
  const gruppen = kapitelGruppen(chapters)
  const gegliedert = gruppen.length < chapters.length
  return (
    <Accordion type="single" collapsible className="w-full">
      {gruppen.map(({ kopf, unter }, index) => (
        <KapitelEintrag
          key={index}
          value={`chapter-${index}`}
          chapter={kopf}
          einzug={gegliedert ? 0 : Math.max(0, (kopf.level || 1) - 1)}
        >
          {unter.length > 0 ? <Unterkapitel kopf={kopf} unter={unter} /> : null}
        </KapitelEintrag>
      ))}
    </Accordion>
  )
}

function Unterkapitel({ kopf, unter }: { kopf: Chapter; unter: Chapter[] }) {
  return (
    <div className="mt-3 pt-3 border-t border-border">
      <p className="text-xs text-muted-foreground mb-1">Unterkapitel ({unter.length})</p>
      <Accordion type="single" collapsible className="w-full">
        {unter.map((ch, i) => (
          <KapitelEintrag
            key={i}
            value={`sub-${i}`}
            chapter={ch}
            einzug={Math.max(0, ch.level - kopf.level - 1)}
            klein
          />
        ))}
      </Accordion>
    </div>
  )
}

interface KapitelEintragProps {
  value: string;
  chapter: Chapter;
  einzug: number;
  klein?: boolean;
  children?: React.ReactNode;
}

function KapitelEintrag({ value, chapter, einzug, klein, children }: KapitelEintragProps) {
  const titelKlasse = klein ? 'text-sm text-foreground text-balance' : 'text-sm font-medium text-foreground text-balance'
  return (
    <AccordionItem value={value} className={klein ? 'border-b-0' : undefined}>
      <AccordionTrigger className={klein ? 'text-left hover:no-underline py-2' : 'text-left hover:no-underline py-3'}>
        <div className="flex items-baseline justify-between w-full gap-4" style={{ paddingLeft: `${einzug * 1.25}rem` }}>
          <div className="flex items-baseline gap-3 flex-1 min-w-0">
            <span className="text-xs text-muted-foreground font-mono flex-shrink-0">{String(chapter.order).padStart(2, '0')}</span>
            <h3 className={titelKlasse}>{chapter.title}</h3>
          </div>
          <span className="text-xs text-muted-foreground font-mono flex-shrink-0 pr-4">{chapter.startPage ?? '—'}</span>
        </div>
      </AccordionTrigger>
      <AccordionContent>
        <div className="pr-4 pt-2" style={{ paddingLeft: `${einzug * 1.25 + 2.25}rem` }}>
          {chapter.summary ? (
            <p className="text-sm text-muted-foreground leading-relaxed text-pretty">{chapter.summary}</p>
          ) : null}
          {Array.isArray(chapter.keywords) && chapter.keywords.length > 0 && (
            <div className="mt-3 pt-3 border-t border-border">
              <p className="text-xs text-muted-foreground mb-2">Schlüsselwörter:</p>
              <div className="flex flex-wrap gap-1">
                {chapter.keywords.slice(0, 8).map((k) => (
                  <Badge key={k} variant="secondary" className="text-xs">{k}</Badge>
                ))}
              </div>
            </div>
          )}
          {children}
        </div>
      </AccordionContent>
    </AccordionItem>
  )
}

export default ChapterAccordion;
