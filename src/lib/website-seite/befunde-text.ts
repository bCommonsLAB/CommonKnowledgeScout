/**
 * @fileoverview Befunde einer Website-Seite im Klartext (Welle BR4).
 *
 * @description
 * Reine Funktionen: machen aus `SeitenPruefung` bzw. dem Ergebnis des
 * Veroeffentlichens Zeilen fuer Menschen, ohne Fachwoerter der Bruecke.
 * Client- und serverfaehig (keine Imports mit I/O, nur Typen).
 *
 * @module website-seite
 */

import type { SeitenPruefung } from './seite-pruefen'

export interface BefundZeile {
  art: 'fehler' | 'warnung' | 'hinweis' | 'ok'
  text: string
}

/** Zeilen der Pruefung: Fehler zuerst, dann Warnungen, Bilder, publizierter Stand. */
export function befundeAlsZeilen(p: Pick<SeitenPruefung, 'fehler' | 'warnungen' | 'bilder' | 'publiziert' | 'fremde'>): BefundZeile[] {
  const zeilen: BefundZeile[] = []
  for (const t of p.fehler) zeilen.push({ art: 'fehler', text: t })
  for (const t of p.warnungen) zeilen.push({ art: 'warnung', text: t })
  for (const b of p.bilder) {
    if (b.stand === 'im-blob') zeilen.push({ art: 'ok', text: `Bild „${b.name}“ ist veröffentlicht.` })
    else if (b.imStorage) zeilen.push({ art: 'hinweis', text: `Bild „${b.name}“ ist noch nicht veröffentlicht; beim Veröffentlichen der Seite wird es aus web/images/ mitveröffentlicht.` })
  }
  if (p.fremde && p.fremde.ausgeblendet.length > 0) {
    zeilen.push({ art: 'hinweis', text: p.fremde.offen.length > 0 ? `Fremde sehen: ${p.fremde.offen.join(', ')}.` : 'Fremde sehen nur den Kopf der Seite.' })
    for (const t of p.fremde.ausgeblendet) zeilen.push({ art: 'hinweis', text: t })
  }
  if (p.publiziert) {
    const s = p.publiziert.seite
    zeilen.push({ art: 'hinweis', text: `Veröffentlichte Fassung: ${s.sektionen.length} Sektion(en).` })
    for (const t of s.fehler) zeilen.push({ art: 'fehler', text: `Veröffentlichte Fassung: ${t}` })
    for (const t of s.warnungen) zeilen.push({ art: 'warnung', text: `Veröffentlichte Fassung: ${t}` })
    const h = p.publiziert.veroeffentlichung.hinweis
    if (h) zeilen.push({ art: 'hinweis', text: h })
  } else {
    zeilen.push({ art: 'hinweis', text: 'Diese Seite ist noch nicht veröffentlicht.' })
  }
  if (p.fehler.length === 0 && p.warnungen.length === 0) zeilen.unshift({ art: 'ok', text: 'Keine Fehler, keine Warnungen — die Seite kann veröffentlicht werden.' })
  return zeilen
}
