/**
 * @fileoverview Grenze des Library-Ordners in OneDrive.
 *
 * @description
 * Eine OneDrive-Kennung sagt nichts ueber ihren Ort: Mit dem Zugang des
 * Owners ist jedes Element des Laufwerks erreichbar. Hier wird festgestellt,
 * ob ein Element im Library-Ordner liegt — ueber die Kennungen der
 * Elternordner bis zum Library-Ordner, nicht ueber Pfade oder Namen. Damit
 * gelten Umbenennen und Verschieben von Ordnern sofort. Elemente aus einem
 * anderen Laufwerk gehoeren nie dazu. Was sich nicht klaeren laesst, wird
 * abgelehnt.
 *
 * Bestaetigte Kennungen gelten kurz weiter (`BESTAETIGT_MS`), damit Listen und
 * Bildergalerien keine zusaetzlichen Abfragen je Element brauchen. Loeschen,
 * Verschieben und Umbenennen pruefen mit `frisch: true` immer neu.
 *
 * @module storage/onedrive
 */

import { ausserhalbDerLibrary, LibraryGrenzeFehler } from '../library-grenze'
import { StorageError } from '../types'

/** Der Library-Ordner (oder die Laufwerkswurzel, wenn kein Ordner eingetragen ist). */
export interface OneDriveBasis {
  id: string
  driveId: string
  /** Kein Ordner eingetragen: Die Library ist das ganze Laufwerk. */
  ganzesLaufwerk: boolean
}

/** Was Graph ueber den Ort eines Elements sagt. */
export interface OneDriveOrt {
  id: string
  parentReference?: { id?: string; driveId?: string }
  /** Gesetzt, wenn das Element eine Verknuepfung auf einen geteilten Ordner ist. */
  remoteItem?: { id?: string; parentReference?: { driveId?: string } }
}

/** So lange gilt eine Bestaetigung ohne neue Abfrage. */
export const BESTAETIGT_MS = 2 * 60 * 1000
const BESTAETIGT_MAX = 5000
/** OneDrive erlaubt 400 Zeichen je Pfad; tiefer kann kein echter Ordner liegen. */
const MAX_TIEFE = 200

/** Prueft die Form, bevor die Kennung in eine Adresse eingesetzt wird. */
export function pruefeOneDriveKennung(id: string, provider: string): string {
  if (!/^[A-Za-z0-9!_-]+$/.test(id)) {
    throw new LibraryGrenzeFehler(`Kennung "${id.slice(0, 60)}" ist keine OneDrive-Kennung.`, 'INVALID_ID', provider)
  }
  return id
}

/**
 * Graph schreibt Laufwerks- und Elementkennungen privater Konten uneinheitlich
 * (Gross-/Kleinschreibung, fehlende fuehrende Null). Kennungen aus
 * Geschaeftskonten werden Zeichen fuer Zeichen verglichen.
 */
function gleich(a: string | undefined, b: string): boolean {
  const einheitlich = (k: string) => (/^[0-9a-f]{8,}(![0-9a-z]+)?$/i.test(k) ? k.toLowerCase().replace(/^0+/, '') : k)
  return a !== undefined && einheitlich(a) === einheitlich(b)
}

export class OneDriveGrenze {
  private basis: Promise<OneDriveBasis> | null = null
  private readonly bestaetigt = new Map<string, number>()
  private readonly laufend = new Map<string, Promise<void>>()

  constructor(
    private readonly provider: string,
    private readonly ladeBasis: () => Promise<OneDriveBasis>,
    /** Liest den Ort eines Elements; wirft, wenn es ihn nicht nennen kann. */
    private readonly ladeOrt: (id: string) => Promise<OneDriveOrt>,
  ) {}

  /** Der Library-Ordner; ein Fehlschlag wird nicht gemerkt. */
  holeBasis(): Promise<OneDriveBasis> {
    if (!this.basis) {
      const lauf = this.ladeBasis()
      this.basis = lauf
      lauf.catch(() => { if (this.basis === lauf) this.basis = null })
    }
    return this.basis
  }

  /** Wirft, wenn das Element nicht nachweislich im Library-Ordner liegt (der Ordner selbst zaehlt dazu). */
  async pruefe(id: string, optionen: { frisch?: boolean } = {}): Promise<void> {
    if (id === 'root') return
    pruefeOneDriveKennung(id, this.provider)
    if (optionen.frisch) return this.steigeAuf(id, true, new Set())
    return this.pruefeGemerkt(id, new Set())
  }

  /** Wie `pruefe`, wenn das Element schon gelesen ist: spart die erste Abfrage. */
  async pruefeGelesen(ort: OneDriveOrt): Promise<void> {
    if (this.istBestaetigt(ort.id)) return
    await this.pruefeOrt(ort, false, new Set())
  }

  /** Loeschen, Verschieben und Umbenennen: frisch geprueft und nie der Library-Ordner selbst. */
  async pruefeVeraenderung(id: string): Promise<void> {
    await this.pruefe(id, { frisch: true })
    if (await this.istBasis(id)) {
      throw new LibraryGrenzeFehler('Der Ordner der Library selbst kann nicht geloescht, verschoben oder umbenannt werden.', 'ROOT_PROTECTED', this.provider)
    }
  }

  /**
   * Merkt Elemente, die Graph als Inhalt eines geprueften Ordners geliefert hat.
   * Rueckgabe: nur, was wirklich zur Library gehoert. Eintraege aus einem anderen
   * Laufwerk fallen heraus (mit Vermerk im Protokoll).
   */
  async merkeInhalt<T extends OneDriveOrt>(inhalt: readonly T[]): Promise<T[]> {
    if (inhalt.length === 0) return []
    const { driveId } = await this.holeBasis()
    const eigene = inhalt.filter((o) => o.parentReference?.driveId === undefined || gleich(o.parentReference.driveId, driveId))
    if (eigene.length < inhalt.length) {
      console.warn('[OneDriveProvider] Eintraege aus einem anderen Laufwerk ausgelassen', { anzahl: inhalt.length - eigene.length })
    }
    // Eine Verknuepfung auf einen geteilten Ordner bleibt sichtbar, fuehrt aber nicht hinaus.
    for (const eintrag of eigene) if (!eintrag.remoteItem) this.merke(eintrag.id)
    return eigene
  }

  /** Ist das Element der Library-Ordner selbst? */
  async istBasis(id: string): Promise<boolean> {
    return id === 'root' || gleich(id, (await this.holeBasis()).id)
  }

  vergiss(id: string): void {
    this.bestaetigt.delete(id)
  }

  private merke(id: string): void {
    this.bestaetigt.delete(id)
    this.bestaetigt.set(id, Date.now() + BESTAETIGT_MS)
    if (this.bestaetigt.size <= BESTAETIGT_MAX) return
    const aeltester = this.bestaetigt.keys().next()
    if (!aeltester.done) this.bestaetigt.delete(aeltester.value)
  }

  private istBestaetigt(id: string): boolean {
    const bis = this.bestaetigt.get(id)
    if (bis === undefined) return false
    if (bis > Date.now()) return true
    this.bestaetigt.delete(id)
    return false
  }

  /** Gleichzeitige Pruefungen desselben Ordners teilen sich eine Abfrage. */
  private async pruefeGemerkt(id: string, besucht: Set<string>): Promise<void> {
    if (this.istBestaetigt(id)) return
    const laufend = this.laufend.get(id)
    if (laufend) return laufend
    const lauf = this.steigeAuf(id, false, besucht).finally(() => this.laufend.delete(id))
    this.laufend.set(id, lauf)
    return lauf
  }

  private async steigeAuf(id: string, frisch: boolean, besucht: Set<string>): Promise<void> {
    if (gleich(id, (await this.holeBasis()).id)) return
    let ort: OneDriveOrt
    try {
      ort = await this.ladeOrt(id)
    } catch (error) {
      // Das angefragte Element selbst: der Grund (nicht gefunden, abgemeldet) hilft weiter.
      // Ein Elternordner ohne Auskunft: die Zugehoerigkeit bleibt ungeklaert.
      if (besucht.size === 0 || (error instanceof StorageError && error.code !== 'NOT_FOUND')) throw error
      throw ausserhalbDerLibrary(this.provider)
    }
    await this.pruefeOrt(ort, frisch, besucht)
  }

  private async pruefeOrt(ort: OneDriveOrt, frisch: boolean, besucht: Set<string>): Promise<void> {
    const basis = await this.holeBasis()
    if (gleich(ort.id, basis.id)) return
    const { id: elternId, driveId } = ort.parentReference ?? {}
    if (ort.remoteItem || !elternId || !gleich(driveId, basis.driveId)) throw ausserhalbDerLibrary(this.provider)
    besucht.add(ort.id)
    if (!basis.ganzesLaufwerk && !gleich(elternId, basis.id)) {
      if (besucht.has(elternId) || besucht.size >= MAX_TIEFE) throw ausserhalbDerLibrary(this.provider)
      if (frisch) await this.steigeAuf(elternId, true, besucht)
      else await this.pruefeGemerkt(elternId, besucht)
    }
    this.merke(ort.id)
  }
}
