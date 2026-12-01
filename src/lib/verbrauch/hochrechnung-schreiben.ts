/**
 * @fileoverview Posten der Hochrechnung in die gespeicherte Form bringen
 * (Welle K5). Rein, ohne Datenbank; aus `hochrechnung-lauf.ts` ausgelagert.
 */

import type { HochrechnungSchreiben } from '@/lib/repositories/erschliessung-hochrechnung-repo'
import type { HochrechnungPosten } from './hochrechnung-planen'
import { rundeUsd } from './hochrechnung-typen'

export function schreibPosten(p: HochrechnungPosten, lauf: string, datum: string): HochrechnungSchreiben {
  return {
    schritt: p.schritt,
    hochrechnung: {
      lauf, datum, art: p.art, einheit: p.einheit, menge: rundeUsd(p.menge), dokumente: p.dokumente,
      preisJeEinheitUsd: p.preis === null ? 0 : p.preis.preisUsd, kostenUsd: p.kostenUsd, energieWh: p.energieWh, ohneModell: p.ohneModell,
      stichprobe: p.preis === null ? { zeilen: 0, jobs: 0, menge: 0, libraries: 0 } : p.preis.stichprobe,
      // Nur, wo der Posten sie traegt: `modell: null` heisst „nicht vermerkt", ein fehlendes Feld „kein Modell am Bestand".
      ...(p.modell !== undefined ? { modell: p.modell, preisJeModell: p.preisJeModell === true } : {}),
      ...(p.rueckfall !== undefined ? { rueckfall: p.rueckfall } : {}),
      // Nur an Aufnahmen mit geschaetzter Dauer: Die Sekunden sind dann kein gespeicherter Wert der Quelle.
      ...(p.mengeAus !== undefined ? { mengeAus: p.mengeAus } : {}),
      ...(p.abgezogenDokumente !== undefined ? { abgezogenDokumente: p.abgezogenDokumente } : {}),
    },
  }
}
