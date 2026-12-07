/**
 * Takt der Leinwand in Ruhe (Analyse `docs/analysis/ladezeiten-und-nachladen.md`, Welle L3).
 *
 * Bisher zeichnete die Schleife in JEDEM Bildwechsel alle Punkte neu, auch wenn nur das langsame
 * Schweben lief: auf einem schwachen Rechner war er damit dauerhaft ausgelastet (gemessen 99 %).
 * Jetzt gilt:
 *
 * - In Bewegung (Suche, Flug, Storyline, Umbau, Ziehen, wache Physik): jedes Bild, wie bisher.
 * - Hat sich etwas geaendert (neuer Stand vom Baustein, Zoom, Ausschnitt): sofort ein Bild.
 * - In Ruhe mit Schweben: hoechstens `RUHE_BILDER_JE_SEKUNDE` Bilder, und nie mehr als ein
 *   Fuenftel der Zeit mit Zeichnen verbringen — braucht ein Bild lange, wird die Pause laenger.
 * - In Ruhe ohne Bewegung (Wunsch „weniger Bewegung" des Betriebssystems): gar kein Bild.
 *
 * Das Schweben ist langsam (hoechstens rund 7 Pixel je Sekunde, die Drehung der Wolke eine Runde
 * in 12 Minuten): bei 15 Bildern je Sekunde ruecken die Punkte je Bild weniger als einen halben Pixel.
 *
 * Reine Rechnung ohne DOM.
 */

export const RUHE_BILDER_JE_SEKUNDE = 15
const RUHE_BILD_MS = 1000 / RUHE_BILDER_JE_SEKUNDE
/** Die Pause zwischen zwei Ruhe-Bildern ist mindestens so viele Male die Zeichenzeit. */
const RUHE_PAUSE_FAKTOR = 5
/**
 * So viel Zeit darf zwischen zwei Bildern hoechstens als vergangen gelten, wenn die Wolke in Ruhe
 * dreht (`teppich-wolken-buehne.ts`): genug fuer den Ruhe-Takt, kein Sprung nach einer langen Pause.
 */
export const RUHE_SCHRITT_HOECHSTENS_MS = 250

export interface TeppichRuheLage {
  /** Laeuft mehr als das Schweben der Ruhe? (`TeppichSzene.lebhaft`) */
  lebhaft: boolean
  /** Ist Bewegung erlaubt (kein „weniger Bewegung")? */
  bewegung: boolean
  /** Aendert sich mit jedem neuen Stand, Zoom oder Ausschnitt. */
  marke: string
}

export class TeppichRuheTakt {
  private zuletzt = Number.NEGATIVE_INFINITY
  private dauer = 0
  private marke: string | null = null

  /** Soll zum Zeitpunkt `zeit` (ms) gezeichnet werden? */
  faellig(zeit: number, lage: TeppichRuheLage): boolean {
    if (lage.lebhaft || lage.marke !== this.marke) return true
    if (!lage.bewegung) return false
    return zeit - this.zuletzt >= Math.max(RUHE_BILD_MS, this.dauer * RUHE_PAUSE_FAKTOR)
  }

  /** Ein Bild ist gezeichnet: `dauerMs` hat es gebraucht (geglaettet, ein Ausreisser zaehlt nicht voll). */
  gezeichnet(zeit: number, dauerMs: number, marke: string): void {
    this.zuletzt = zeit
    this.marke = marke
    this.dauer = this.dauer === 0 ? dauerMs : this.dauer * 0.7 + dauerMs * 0.3
  }
}
