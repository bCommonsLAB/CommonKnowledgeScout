/**
 * Takt der Leinwand in Ruhe (Analyse `docs/analysis/ladezeiten-und-nachladen.md`, Welle L3).
 *
 * Bisher zeichnete die Schleife in JEDEM Bildwechsel alle Punkte neu, auch wenn nur das langsame
 * Schweben lief: auf einem schwachen Rechner war er damit dauerhaft ausgelastet (gemessen 99 %).
 * Jetzt gilt:
 *
 * - In Bewegung (Suche, Flug, Storyline, Umbau, Ziehen, wache Physik): jedes Bild, wie bisher.
 * - Hat sich etwas geaendert (neuer Stand vom Baustein, Zoom, Ausschnitt): sofort ein Bild.
 * - In Ruhe mit Schweben: hoechstens `RUHE_BILDER_JE_SEKUNDE` Bilder, und nie mehr als rund ein
 *   Fuenftel der Zeit mit Zeichnen verbringen — braucht ein Bild lange, wird die Pause laenger
 *   (bis zu einer Sekunde). Was ein Bild kostet, zeigt nicht nur die Zeit im Zeichen-Code: Der
 *   Browser fuellt die Flaeche erst danach. Kommt der naechste Bildwechsel spaet, zaehlt dieser
 *   Abstand als Aufwand (`bildwechsel`).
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
 * Laengste Pause zwischen zwei Ruhe-Bildern. Zugleich die Zeit, die zwischen zwei Bildern hoechstens
 * als vergangen gilt, wenn die Wolke in Ruhe dreht (`teppich-wolken-buehne.ts`): genug fuer den
 * Ruhe-Takt, kein Sprung nach einer langen Pause.
 */
export const RUHE_SCHRITT_HOECHSTENS_MS = 1000
/** Kommt der Bildwechsel nach einem Bild spaeter als so (anderthalb Bilder bei 60 Hz), war das Bild teuer. */
const SPAET_MS = 25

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
  /** Das letzte Bild wartet noch auf den naechsten Bildwechsel (seine eigentliche Messung). */
  private offen = false

  /** Soll zum Zeitpunkt `zeit` (ms) gezeichnet werden? */
  faellig(zeit: number, lage: TeppichRuheLage): boolean {
    if (lage.lebhaft || lage.marke !== this.marke) return true
    if (!lage.bewegung) return false
    return zeit - this.zuletzt >= Math.min(RUHE_SCHRITT_HOECHSTENS_MS, Math.max(RUHE_BILD_MS, this.dauer * RUHE_PAUSE_FAKTOR))
  }

  /**
   * Zu Beginn JEDES Bildwechsels aufrufen. Kam er nach einem Bild spaet, hat das Bild den Rechner
   * so lange belegt — auch wenn das Zeichnen selbst schnell zurueckkam. Eine lange Luecke (Reiter
   * im Hintergrund) ist keine Messung und zaehlt hoechstens mit der laengsten Pause.
   */
  bildwechsel(zeit: number): void {
    if (!this.offen) return
    this.offen = false
    const abstand = zeit - this.zuletzt
    if (abstand > SPAET_MS) this.dauer = Math.max(this.dauer, Math.min(abstand, RUHE_SCHRITT_HOECHSTENS_MS / RUHE_PAUSE_FAKTOR))
  }

  /** Ein Bild ist gezeichnet: `dauerMs` hat es gebraucht (geglaettet, ein Ausreisser zaehlt nicht voll). */
  gezeichnet(zeit: number, dauerMs: number, marke: string): void {
    this.zuletzt = zeit
    this.marke = marke
    this.offen = true
    this.dauer = this.dauer === 0 ? dauerMs : this.dauer * 0.7 + dauerMs * 0.3
  }
}
