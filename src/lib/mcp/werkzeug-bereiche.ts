/**
 * @fileoverview Aufgabenbereiche der MCP-Bruecke (Vorhaben 5, Welle BR2).
 *
 * Grundsatz: Ein Schluessel darf nie mehr als die Person im Browser (BR1,
 * `werkzeug-rechte.ts`). Er darf WENIGER, wenn die Person es so einstellt:
 * Jeder Schluessel traegt eine Auswahl von Bereichen, und die Bruecke
 * registriert nur deren Werkzeuge (`bereichs-umschlag.ts`). Was nicht
 * registriert ist, sieht der Agent nicht und kann es nicht aufrufen.
 *
 * Sieben Bereiche (Owner-Entscheid E1, 20.12.2026: „Messen und auswerten“
 * geht in „Library einrichten“ auf). Jedes Werkzeug gehoert zu genau einem
 * Bereich; die Zuordnung steht als Spalte `bereich` in `WERKZEUG_RECHTE`.
 * Texte („darf …“, „schlimmstenfalls …“) stehen NUR hier — Bruecke,
 * `bruecke_info` und die Seite „Mein Zugang“ lesen dieselbe Quelle.
 *
 * Ohne Abhaengigkeiten, damit Repo, Service, Routen und UI sie teilen.
 */
import type { WerkzeugStufe } from './werkzeug-rechte'

export const BEREICH_IDS = [
  'nachschlagen',
  'aufnehmen',
  'ordnen',
  'veroeffentlichen',
  'entfernen',
  'einrichten',
  'archivpflege',
] as const
export type BereichId = (typeof BEREICH_IDS)[number]

export interface BereichText {
  id: BereichId
  titel: string
  /** Satz „darf …“ (ohne das Wort „darf“). */
  darf: string
  /** Satz „schlimmstenfalls …“ (ohne das Wort). */
  schlimmstenfalls: string
  /** Hoechste Stufe, die ein Werkzeug dieses Bereichs verlangen darf (Riegel-Test). */
  rolle: Exclude<WerkzeugStufe, 'person'>
  /** Hinweis fuer die Auswahl (Warnsatz, Pflicht, Bedingung). */
  hinweis?: string
}

export const BEREICHE: readonly BereichText[] = [
  {
    id: 'nachschlagen',
    titel: 'Nachschlagen',
    darf: 'Ordner, Dateien, Dokumente, Vorlagen, Jobs und Prüfberichte lesen, Fragen an die Library stellen',
    schlimmstenfalls: 'nichts; eine gestellte Frage landet im Fragen-Log',
    rolle: 'lesen',
    hinweis: 'Immer dabei: Ohne Lesen kann ein Agent nichts sinnvoll tun.',
  },
  {
    id: 'aufnehmen',
    titel: 'Inhalte aufnehmen',
    darf: 'Dateien, Webseiten und Playlists erschließen, transformieren, Transkripte korrigieren, Jobs steuern',
    schlimmstenfalls: 'Kosten für Sprachmodelle; vorhandene Transformationen werden ersetzt',
    rolle: 'mitgestalten',
  },
  {
    id: 'ordnen',
    titel: 'Dateien ordnen',
    darf: 'Ordner und Dateien anlegen, schreiben, verschieben, kopieren, umbenennen, als Kopie samt Aufbereitung in eine andere Library geben',
    schlimmstenfalls: 'Inhalte werden überschrieben (mit Versionsprüfung)',
    rolle: 'mitgestalten',
  },
  {
    id: 'veroeffentlichen',
    titel: 'Veröffentlichen',
    darf: 'publizieren, Felder setzen, Freigabe wechseln, Website-Bilder veröffentlichen, übersetzen',
    schlimmstenfalls: 'Inhalte werden nach außen sichtbar',
    rolle: 'mitgestalten',
  },
  {
    id: 'entfernen',
    titel: 'Entfernen',
    darf: 'löschen, Quellen verwerfen, aus dem Index nehmen, depublizieren, Jobs aufräumen, Antworten verwerfen',
    schlimmstenfalls: 'nicht oder nur schwer rückgängig zu machen',
    rolle: 'mitgestalten',
    hinweis: 'Bei neuen Schlüsseln aus. Nur einschalten, wenn der Agent wirklich löschen soll.',
  },
  {
    id: 'einrichten',
    titel: 'Library einrichten',
    darf: 'Libraries anlegen und konfigurieren, Vorlagen, Speicher-Verbindung, Library-Datei, Instanzdaten; '
      + 'messen: Golden Set, Fragen-Log, Nachbarn und Teppich',
    schlimmstenfalls: 'ändert, wie die ganze Library arbeitet; Kosten für Rechenläufe',
    rolle: 'owner',
  },
  {
    id: 'archivpflege',
    titel: 'Archivpflege',
    darf: 'Stand, Themen, Berichte und das Sitzungs-Register eines Wissensarchivs pflegen',
    schlimmstenfalls: 'schreibt Archiv-Strukturen, nur in Archiv-Libraries',
    rolle: 'mitgestalten',
    hinweis: 'Nur wirksam, wenn du eine Library mit Archivpflege hast.',
  },
]

/** Pflichtbereich jeder Auswahl (siehe Hinweis oben). */
export const PFLICHT_BEREICH: BereichId = 'nachschlagen'

export const ZUSCHNITT_IDS = ['nur-lesen', 'redaktion', 'archivarbeit', 'alles'] as const
export type ZuschnittId = (typeof ZUSCHNITT_IDS)[number]

export interface Zuschnitt {
  id: ZuschnittId
  titel: string
  fuer: string
  bereiche: readonly BereichId[]
}

/**
 * Zuschnitte als Vorauswahl. „Redaktion“ ist die Vorgabe neuer Schluessel
 * (E4) und enthaelt „Dateien ordnen“: Eine Website-Seite entsteht mit
 * `datei_anlegen` (Schulung Tag 1, Schritt 6; Skill website-publishing).
 */
export const ZUSCHNITTE: readonly Zuschnitt[] = [
  { id: 'nur-lesen', titel: 'Nur lesen', fuer: 'Recherche, Kollegin, die nur nachschlägt', bereiche: ['nachschlagen'] },
  {
    id: 'redaktion',
    titel: 'Redaktion',
    fuer: 'Galerie und Website pflegen (Vorgabe)',
    bereiche: ['nachschlagen', 'aufnehmen', 'ordnen', 'veroeffentlichen'],
  },
  {
    id: 'archivarbeit',
    titel: 'Archivarbeit',
    fuer: 'ein Wissensarchiv aufräumen und fortschreiben',
    bereiche: ['nachschlagen', 'aufnehmen', 'ordnen', 'veroeffentlichen', 'archivpflege'],
  },
  { id: 'alles', titel: 'Alles', fuer: 'wie bisher, alle Werkzeuge', bereiche: BEREICH_IDS },
]

export const VORGABE_ZUSCHNITT: ZuschnittId = 'redaktion'

export function istBereichId(wert: unknown): wert is BereichId {
  return typeof wert === 'string' && (BEREICH_IDS as readonly string[]).includes(wert)
}

export function bereichText(id: BereichId): BereichText {
  const text = BEREICHE.find((b) => b.id === id)
  if (!text) throw new Error(`Bereich ohne Text: ${id}`)
  return text
}

export function zuschnitt(id: ZuschnittId): Zuschnitt {
  const z = ZUSCHNITTE.find((x) => x.id === id)
  if (!z) throw new Error(`Unbekannter Zuschnitt: ${id}`)
  return z
}

/**
 * Prueft eine Bereichsauswahl und bringt sie in feste Reihenfolge. Wirft bei
 * unbekanntem Bereich, leerer Liste oder fehlendem Pflichtbereich — kein
 * stilles Ergaenzen oder Weglassen.
 */
export function normalisiereBereiche(wert: unknown): BereichId[] {
  if (!Array.isArray(wert) || wert.length === 0) throw new Error('Bereiche fehlen: mindestens „Nachschlagen“ wählen')
  const unbekannt = wert.filter((b) => !istBereichId(b))
  if (unbekannt.length > 0) throw new Error(`Unbekannte Bereiche: ${unbekannt.map(String).join(', ')} (gültig: ${BEREICH_IDS.join(', ')})`)
  const gewaehlt = new Set(wert as BereichId[])
  if (!gewaehlt.has(PFLICHT_BEREICH)) throw new Error('Der Bereich „Nachschlagen“ ist Pflicht: Ohne Lesen kann ein Agent nichts sinnvoll tun')
  return BEREICH_IDS.filter((b) => gewaehlt.has(b))
}

/** Der Zuschnitt, der genau dieser Auswahl entspricht; `null` = eigene Auswahl. */
export function zuschnittFuer(bereiche: readonly BereichId[]): ZuschnittId | null {
  const schluessel = [...bereiche].sort().join(',')
  return ZUSCHNITTE.find((z) => [...z.bereiche].sort().join(',') === schluessel)?.id ?? null
}
