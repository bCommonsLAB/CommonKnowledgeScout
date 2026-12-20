/**
 * @fileoverview Abrufe je Host drosseln und gescheiterte Abrufe wiederholen
 * (Welle Q1, Abruf-Praxis vom 19.12.2026).
 *
 * @description
 * EUR-Lex lieferte bei groesseren Stapeln 0 Bytes, in Zehnerstapeln ging es.
 * Deshalb laufen Abrufe an denselben Host hoechstens `gleichzeitigJeHost`
 * zugleich und mit mindestens `abstandMs` zwischen zwei Starts. Verschiedene
 * Hosts laufen unabhaengig.
 *
 * Wiederholt wird nur, was der Abruf selbst als voruebergehend einordnet
 * (`wiederholbar: true`). Wie oft es versucht wurde, steht im Ergebnis — der
 * Aufrufer nennt es am Eintrag.
 *
 * Die Vorgaben (2 gleichzeitig, 1 s Abstand, 3 Versuche nach 5 s und 15 s)
 * sind ausdruecklich und stehen in {@link STANDARD_DROSSEL} und
 * {@link STANDARD_WIEDERHOLUNG}; Aufrufer koennen sie ueberschreiben.
 *
 * @module volltext
 */

import type { OriginalAbruf } from './original-abruf'

export interface DrosselOptionen {
  /** Wie viele Abrufe an denselben Host zugleich laufen duerfen (>= 1). */
  gleichzeitigJeHost: number
  /** Mindestabstand zwischen zwei Starts am selben Host in ms (>= 0). */
  abstandMs: number
}

export const STANDARD_DROSSEL: DrosselOptionen = { gleichzeitigJeHost: 2, abstandMs: 1000 }

export interface WiederholungOptionen {
  /** Versuche insgesamt, der erste eingeschlossen (>= 1). */
  versuche: number
  /** Wartezeit vor Versuch n+1 (n = Zahl der bisherigen Versuche, ab 1). */
  warteMs: (bisherigeVersuche: number) => number
}

export const STANDARD_WIEDERHOLUNG: WiederholungOptionen = {
  versuche: 3,
  warteMs: (n) => (n === 1 ? 5_000 : 15_000),
}

export type Schlafen = (ms: number) => Promise<void>
const schlafen: Schlafen = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

interface HostZustand {
  laufend: number
  letzterStart: number
  warteschlange: Array<() => void>
}

/** Hostname einer Adresse; wirft bei einer ungueltigen Adresse (Traeger-Adressen sind vorab geprueft). */
export function hostVon(url: string): string {
  return new URL(url).host.toLowerCase()
}

/** Drosselt Arbeiten je Host. Eine Instanz je Lauf (z. B. je Ordner von Traegern). */
export class HostDrossel {
  private readonly hosts = new Map<string, HostZustand>()

  constructor(
    private readonly optionen: DrosselOptionen = STANDARD_DROSSEL,
    private readonly jetzt: () => number = Date.now,
    private readonly schlafe: Schlafen = schlafen,
  ) {
    if (!Number.isInteger(optionen.gleichzeitigJeHost) || optionen.gleichzeitigJeHost < 1) {
      throw new Error(`gleichzeitigJeHost muss eine ganze Zahl >= 1 sein, nicht ${optionen.gleichzeitigJeHost}`)
    }
    if (!(optionen.abstandMs >= 0)) throw new Error(`abstandMs muss >= 0 sein, nicht ${optionen.abstandMs}`)
  }

  private zustand(host: string): HostZustand {
    let z = this.hosts.get(host)
    if (!z) {
      z = { laufend: 0, letzterStart: Number.NEGATIVE_INFINITY, warteschlange: [] }
      this.hosts.set(host, z)
    }
    return z
  }

  private async platzNehmen(z: HostZustand): Promise<void> {
    if (z.laufend >= this.optionen.gleichzeitigJeHost) {
      // Der Platz wird beim Freigeben direkt uebergeben (laufend bleibt gleich),
      // damit ihn kein spaeter Kommender dazwischen nimmt.
      await new Promise<void>((resolve) => z.warteschlange.push(resolve))
    } else {
      z.laufend++
    }
    // Abstand zwischen Starts: der Start wird vorgemerkt, bevor gewartet wird,
    // damit zwei Wartende nicht denselben Zeitpunkt nehmen.
    const frei = z.letzterStart + this.optionen.abstandMs
    const start = Math.max(this.jetzt(), frei)
    z.letzterStart = start
    const warten = start - this.jetzt()
    if (warten > 0) await this.schlafe(warten)
  }

  private platzFreigeben(z: HostZustand): void {
    const naechster = z.warteschlange.shift()
    if (naechster) naechster()
    else z.laufend--
  }

  /** Fuehrt `arbeit` aus, sobald der Host der Adresse Platz hat. */
  async durch<T>(url: string, arbeit: () => Promise<T>): Promise<T> {
    const z = this.zustand(hostVon(url))
    await this.platzNehmen(z)
    try {
      return await arbeit()
    } finally {
      this.platzFreigeben(z)
    }
  }
}

export type MitVersuchen<T extends OriginalAbruf> = T & { versuche: number }

/**
 * Ruft `abruf` gedrosselt auf und wiederholt, solange das Ergebnis
 * `wiederholbar` ist und Versuche uebrig sind. Jeder Versuch geht erneut
 * durch die Drossel.
 */
export async function abrufMitWiederholung(
  url: string,
  abruf: (url: string) => Promise<OriginalAbruf>,
  drossel: HostDrossel,
  optionen: WiederholungOptionen = STANDARD_WIEDERHOLUNG,
  schlafe: Schlafen = schlafen,
): Promise<MitVersuchen<OriginalAbruf>> {
  if (!Number.isInteger(optionen.versuche) || optionen.versuche < 1) {
    throw new Error(`versuche muss eine ganze Zahl >= 1 sein, nicht ${optionen.versuche}`)
  }
  for (let versuch = 1; ; versuch++) {
    const ergebnis = await drossel.durch(url, () => abruf(url))
    if (ergebnis.ok || !ergebnis.wiederholbar || versuch >= optionen.versuche) {
      return { ...ergebnis, versuche: versuch }
    }
    await schlafe(optionen.warteMs(versuch))
  }
}
