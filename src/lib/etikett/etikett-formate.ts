/** Papiergrößen für den Etikettendruck; Maße in Millimetern. */
export interface EtikettFormat {
  id: string
  /** Größe des Etiketts. */
  breite: number
  hoehe: number
  /** Papier, falls größer als das Etikett (normaler Drucker). */
  papier?: 'A4'
}

export const ETIKETT_FORMATE: readonly [EtikettFormat, ...EtikettFormat[]] = [
  { id: '62x40', breite: 62, hoehe: 40 },
  { id: '50x30', breite: 50, hoehe: 30 },
  { id: '89x36', breite: 89, hoehe: 36 },
  { id: 'a4', breite: 62, hoehe: 40, papier: 'A4' },
]

/**
 * Druckregeln, solange die Vorschau offen ist: nur das Etikett, in Papiergröße.
 * Die Vorschau hängt direkt unter `body`, alles andere wird ausgeblendet.
 */
export function druckRegeln(f: EtikettFormat): string {
  const seite = f.papier ? `size: ${f.papier}; margin: 10mm;` : `size: ${f.breite}mm ${f.hoehe}mm; margin: 0;`
  return `@page { ${seite} }
@media print {
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; min-height: 0 !important; }
  body > *:not([data-etikett-druck]) { display: none !important; }
  [data-etikett-druck] { position: static !important; display: block !important; padding: 0 !important; background: #fff !important; overflow: visible !important; }
  [data-etikett-druck] [data-nur-bildschirm] { display: none !important; }
  [data-etikett-druck] [data-etikett-rahmen] { display: block !important; padding: 0 !important; margin: 0 !important; border: 0 !important; box-shadow: none !important; background: #fff !important; max-width: none !important; }
  [data-etikett] { box-shadow: none !important; break-inside: avoid; }
}`
}
