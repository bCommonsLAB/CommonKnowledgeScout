/**
 * „Wer ist das?“: Owner und Co-Creators sagen von Hand, zu wem ein Konto im
 * Speicher gehoert, wenn der Speicher keine E-Mail nennt. Reine Anzeige: Eine
 * Zuordnung vergibt nie ein Recht, weder hier noch im Speicher, und wird
 * nirgends sonst als Nachweis gelesen. Vorschlaege nach Namen gibt es nicht.
 */

import 'server-only'
import { createHash } from 'crypto'
import type { Eintrag } from '@/lib/library-access/dabei'
import { EinladungFehler } from '@/lib/library-access/einladung/fehler'
import { speichereZuordnung, type Zugriffsstand, type ZuordnungVonHand } from '@/lib/repositories/library-zugriffsstand-repo'

/** `mitglied: null` heisst „Niemand von hier“. */
export interface KlaerenEingabe { person: string; mitglied: string | null }

/** Verweis fuer die Oberflaeche; Kennung und Adresse selbst bleiben auf dem Server. */
export function verweis(stand: Pick<Zugriffsstand, 'salz'>, art: 'konto' | 'mitglied', wert: string): string {
  return createHash('sha256').update(JSON.stringify([stand.salz, art, wert])).digest('hex').slice(0, 24)
}

/**
 * Was von den Zuordnungen noch gilt. Wer erst nach der Zuordnung dazukam, war
 * damals nicht gemeint: „Niemand von hier“ ist dann wieder offen, und eine
 * entfernte, spaeter neu eingeladene Person erbt nichts.
 */
export function gueltigeZuordnungen(alle: ZuordnungVonHand[], personen: Array<Pick<Eintrag, 'email' | 'seit'>>): ZuordnungVonHand[] {
  // Sehr alte Mitglieder tragen kein Datum (NaN); sie waren schon vorher da.
  const kamSpaeter = (p: Pick<Eintrag, 'seit'>, z: ZuordnungVonHand) => p.seit.getTime() > new Date(z.am).getTime()
  return alle.filter((z) => (z.email === null
    ? !personen.some((p) => kamSpaeter(p, z))
    : personen.some((p) => p.email === z.email && !kamSpaeter(p, z))))
}

export function leseEingabe(body: unknown): KlaerenEingabe {
  const { person, mitglied } = (body !== null && typeof body === 'object' ? body : {}) as { person?: unknown; mitglied?: unknown }
  if (typeof person !== 'string' || !person || (mitglied !== null && (typeof mitglied !== 'string' || !mitglied))) {
    throw new EinladungFehler('Bitte wähle aus, wer das ist.', 400)
  }
  return { person, mitglied: mitglied as string | null }
}

export async function klaere(stand: Zugriffsstand | null, personen: Eintrag[], eingabe: KlaerenEingabe, von: string): Promise<void> {
  const geaendert = () => new EinladungFehler('An der Liste hat sich gerade etwas geändert. Bitte noch einmal ansehen.', 409)
  if (stand?.ergebnis?.art !== 'teilweise') throw geaendert()
  // Nennt der Speicher eine Adresse, zaehlt nur sie.
  const konto = stand.ergebnis.eintraege.find((e) => (e.art === 'person' || e.art === 'extern') && !e.email && verweis(stand, 'konto', e.kennung) === eingabe.person)
  const mitglied = eingabe.mitglied === null ? null : personen.find((p) => verweis(stand, 'mitglied', p.email) === eingabe.mitglied)
  if (!konto || mitglied === undefined) throw geaendert()
  const gespeichert = await speichereZuordnung(stand._id, stand.ort, { kennung: konto.kennung, email: mitglied?.email ?? null, von, am: new Date() })
  if (!gespeichert) throw geaendert()
}
