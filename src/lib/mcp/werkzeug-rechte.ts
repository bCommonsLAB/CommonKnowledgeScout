/**
 * @fileoverview Recht und Art je Werkzeug der MCP-Bruecke (Vorhaben 5, Welle BR1).
 *
 * EINE Tabelle fuer alle Werkzeuge aus `TOOL_NAMES`. Die Weiche
 * (`geraete-weiche.ts`) liest daraus bei JEDER Library, welches Recht ein
 * Aufruf braucht, und setzt die vier MCP-Hinweise (Annotationen). In den
 * Werkzeug-Dateien stehen keine Annotationen mehr: eine Quelle.
 *
 * Grundsatz: Ein Schluessel darf nie mehr als die Person im Browser. BR2:
 * Er darf weniger — Spalte `bereich` ordnet jedes Werkzeug genau einem
 * Aufgabenbereich zu (`werkzeug-bereiche.ts`); der Schluessel waehlt Bereiche.
 *
 * Die Stufen, erklaert wie Rollen in einem Gespraech
 * (`docs/concepts/rollen-im-dialog.md`):
 * - `person`: an keine Library gebunden (eigenes Konto, Libraries auflisten).
 * - `lesen` (Zuhoeren): jede Person mit Zugang zur Library.
 * - `mitgestalten` (Mitreden): Inhalt aufnehmen, korrigieren, ordnen,
 *   veroeffentlichen, entfernen. Owner und Co-Creators, gleichberechtigt.
 * - `einrichten` (Begleiten): wie die Library arbeitet — Facetten, Regeln,
 *   Vorlagen, Index und Nachbarn neu aufbauen, Golden Set. Ein Dienst am Gespraech, kein
 *   Vorrang. Bis es die Rolle „Prozessbegleitung“ gibt, nur der Owner.
 * - `owner` (Gastgeben): Speicher, Zugaenge, Adresse, Instanzdaten.
 *
 * Werkzeuge mit `libraryId` (und weiteren Library-Feldern, `LIBRARY_FELDER`)
 * werden an jeder genannten Library geprueft; `person`-Werkzeuge mit einem
 * solchen Feld mit `lesen`. Optionen mit Zusatzrecht (`quelle_suchen`
 * mit `nachrechnen`, `familie_uebergeben` mit `verwerfen`, `veroeffentlichung_setzen`
 * mit anderen Feldern als der Website-Freigabe) prueft das Werkzeug.
 */
import { BEREICH_IDS, type BereichId } from './werkzeug-bereiche'

/** Was ein Aufruf an einer Library braucht. */
export type LibraryStufe = 'lesen' | 'mitgestalten' | 'einrichten' | 'owner'
/** Stufe eines Werkzeugs; `person` = an keine Library gebunden. */
export type WerkzeugStufe = 'person' | LibraryStufe

/** Die vier Hinweise der MCP-Spezifikation, alle gesetzt. */
export interface WerkzeugArt {
  readOnlyHint: boolean
  destructiveHint: boolean
  idempotentHint: boolean
  openWorldHint: boolean
}

export interface WerkzeugEintrag {
  stufe: WerkzeugStufe
  art: WerkzeugArt
  /** Aufgabenbereich (BR2); nur Werkzeuge der Bereiche des Schluessels werden registriert. */
  bereich: BereichId
}

/** Argumente, die eine Library benennen; die Weiche prueft jede davon. */
export const LIBRARY_FELDER = ['libraryId', 'vonLibraryId', 'nachLibraryId', 'zielLibraryId', 'quellLibraryId'] as const

const art = (readOnlyHint: boolean, destructiveHint: boolean, idempotentHint: boolean, openWorldHint = false): WerkzeugArt =>
  ({ readOnlyHint, destructiveHint, idempotentHint, openWorldHint })

/** Liest nur. */
const L = art(true, false, true)
/** Liest nur, ruft Seiten im Netz ab. */
const LN = art(true, false, true, true)
/** Schreibt, umkehrbar; ein zweiter gleicher Aufruf aendert noch einmal etwas (oder scheitert). */
const S = art(false, false, false)
/** Schreibt, umkehrbar; ein zweiter gleicher Aufruf aendert nichts mehr (setzen, publizieren). */
const SI = art(false, false, true)
/** Schreibt, holt Inhalte aus dem Netz. */
const SN = art(false, false, false, true)
/** Unumkehrbar: der vorige Zustand ist ohne Kopie verloren. */
const U = art(false, true, false)
/** Unumkehrbar, ein zweiter gleicher Aufruf aendert nichts mehr (loeschen, ueberschreiben mit Version). */
const UI = art(false, true, true)

/**
 * Werkzeuge der Stufe `lesen`, die trotzdem etwas ablegen: Wer zuhoert, darf
 * fragen. `frage_stellen` schreibt einen Eintrag ins Fragen-Log, wie der
 * Galerie-Chat. Der Riegel-Test laesst sonst kein schreibendes `lesen` zu.
 */
export const LESEN_MIT_BEITRAG: ReadonlySet<string> = new Set(['frage_stellen'])

const e = (stufe: WerkzeugStufe, a: WerkzeugArt, bereich: BereichId): WerkzeugEintrag => ({ stufe, art: a, bereich })
const [NS, AU, OR, VO, EN, EI, AP] = BEREICH_IDS

export const WERKZEUG_RECHTE: ReadonlyMap<string, WerkzeugEintrag> = new Map<string, WerkzeugEintrag>([
  // An keine Library gebunden.
  ['bibliotheken_auflisten', e('person', L, NS)],
  ['bruecke_info', e('person', L, NS)],
  ['video_anmeldung_lesen', e('person', L, NS)],
  ['speicher_verbindungen_auflisten', e('person', L, NS)],
  ['speicher_verbindung_testen', e('person', SI, EI)],
  ['bibliothek_anlegen', e('person', S, EI)],
  ['quelle_suchen', e('person', SI, AU)],
  // Zuhoeren: lesen, fragen, Regeln und Kosten einsehen.
  ['ordner_listen', e('lesen', L, NS)],
  ['pfad_aufloesen', e('lesen', L, NS)],
  ['datei_lesen', e('lesen', L, NS)],
  ['stat', e('lesen', L, NS)],
  ['datei_binaer_lesen', e('lesen', L, NS)],
  ['speicher_info', e('lesen', L, NS)],
  ['korrekturen_lesen', e('lesen', L, NS)],
  ['vorlagen_auflisten', e('lesen', L, NS)],
  ['vorlage_lesen', e('lesen', L, NS)],
  ['transformation_vorbereiten', e('lesen', L, NS)],
  ['uebersetzungen_lesen', e('lesen', L, NS)],
  ['seite_pruefen', e('lesen', L, NS)],
  ['bilder_auflisten', e('lesen', L, NS)],
  ['veroeffentlichung_lesen', e('lesen', L, NS)],
  ['job_status', e('lesen', L, NS)],
  ['job_liste', e('lesen', L, NS)],
  ['dokument_lesen', e('lesen', L, NS)],
  ['dokumente_auflisten', e('lesen', L, NS)],
  ['bestand_pruefen', e('lesen', L, NS)],
  ['batch_bilanz', e('lesen', L, NS)],
  ['konfiguration_lesen', e('lesen', L, NS)],
  ['frage_stellen', e('lesen', S, NS)],
  ['verbrauch_messwerte_lesen', e('lesen', L, NS)],
  ['erschliessung_verbrauch_lesen', e('lesen', L, NS)],
  ['sammeldatei_pruefen', e('lesen', L, NS)],
  ['abhaengige_dokumente', e('lesen', L, NS)],
  ['seite_lesen', e('lesen', LN, NS)],
  ['artefakt_lesen', e('lesen', L, NS)],
  ['bibliothek_pruefen', e('lesen', L, NS)],
  ['aenderungen_seit', e('lesen', L, NS)],
  ['sitzungen_auflisten', e('lesen', L, AP)],
  ['protokoll_lesen', e('lesen', L, NS)],
  ['verzeichnis_pruefen', e('lesen', L, NS)],
  ['abdeckung_lesen', e('lesen', L, NS)],
  ['twins_pruefen', e('lesen', L, NS)],
  // Mitreden: Inhalt aufnehmen, korrigieren, ordnen, veroeffentlichen, entfernen.
  ['familie_umziehen', e('mitgestalten', S, OR)],
  ['familie_uebergeben', e('mitgestalten', S, OR)], // BR7: Kopie; verwerfen = owner von A (uebergabe-rechte.ts)
  ['quelle_verwerfen', e('mitgestalten', U, EN)],
  ['ordner_erstellen', e('mitgestalten', S, OR)],
  ['ordner_umbenennen', e('mitgestalten', S, OR)],
  ['datei_schreiben', e('mitgestalten', UI, OR)],
  ['datei_patchen', e('mitgestalten', U, OR)],
  ['datei_anlegen', e('mitgestalten', S, OR)],
  ['datei_binaer_anlegen', e('mitgestalten', S, OR)],
  ['datei_von_adresse_holen', e('mitgestalten', SN, AU)],
  ['ordner_anlegen', e('mitgestalten', SI, OR)],
  ['verschieben', e('mitgestalten', S, OR)],
  ['kopieren', e('mitgestalten', S, OR)],
  ['loeschen', e('mitgestalten', UI, EN)],
  ['verwaisten_twin_loeschen', e('mitgestalten', UI, EN)],
  ['quelle_erschliessen', e('mitgestalten', U, AU)],
  ['korrektur_melden', e('mitgestalten', SI, AU)],
  ['transkript_korrigieren', e('mitgestalten', U, AU)],
  ['transformation_starten', e('mitgestalten', S, AU)],
  ['transformation_vorlegen', e('mitgestalten', S, AU)],
  ['dokument_publizieren', e('mitgestalten', SI, VO)],
  ['dokument_depublizieren', e('mitgestalten', SI, EN)],
  ['dokument_uebersetzen', e('mitgestalten', S, VO)],
  ['uebersetzung_korrigieren', e('mitgestalten', SI, VO)],
  ['dokument_felder_setzen', e('mitgestalten', SI, VO)],
  ['freigabe_wechseln', e('mitgestalten', U, VO)],
  ['bild_veroeffentlichen', e('mitgestalten', SI, VO)],
  ['jobs_aufraeumen', e('mitgestalten', UI, EN)],
  ['job_abbrechen', e('mitgestalten', SI, AU)],
  ['teppich_berechnen', e('mitgestalten', SI, EI)],
  ['index_entfernen', e('mitgestalten', SI, EN)],
  ['batch_neustart', e('mitgestalten', S, AU)],
  ['fragen_log', e('mitgestalten', L, EI)],
  ['frage_log_lesen', e('mitgestalten', L, EI)],
  ['antworten_verwerfen', e('mitgestalten', SI, EN)],
  ['sammeldatei_anlegen', e('mitgestalten', S, AU)],
  ['webseite_erschliessen', e('mitgestalten', SN, AU)],
  // Welle Q1: Erschliessen ist Mitreden; holt das Original aus dem Netz.
  // Unumkehrbar wie quelle_erschliessen: erzwingen ersetzt ein vorhandenes Transkript.
  ['volltext_erschliessen', e('mitgestalten', art(false, true, false, true), AU)],
  ['transkript_umhaengen', e('mitgestalten', SI, AU)],
  ['playlist_erschliessen', e('mitgestalten', SN, AU)],
  ['speicher_pruefen', e('mitgestalten', L, EI)],
  ['abdeckung_scannen', e('mitgestalten', SI, AU)],
  ['twins_synchronisieren', e('mitgestalten', U, AU)],
  // 25.12.2026: Co-Creators setzen nur siteEnabled, siteLinkVisible und einen leeren slugName
  // (prueft das Werkzeug je Feld, `website-freigabe.ts`); alles Uebrige bleibt Owner-Sache.
  ['veroeffentlichung_setzen', e('mitgestalten', SI, EI)],
  // Archivpflege (nur Libraries mit archivpflege: true, siehe archivpflege.ts).
  ['sichten_regenerieren', e('mitgestalten', SI, AP)],
  ['erschliessung_block_schreiben', e('mitgestalten', SI, AP)],
  ['sitzungen_block_schreiben', e('mitgestalten', SI, AP)],
  ['sitzungen_melden', e('mitgestalten', S, AP)],
  ['sitzung_setzen', e('mitgestalten', SI, AP)],
  ['sitzungen_importieren', e('mitgestalten', S, AP)],
  ['sitzung_abschliessen', e('mitgestalten', S, AP)],
  ['sitzung_eintragen', e('mitgestalten', S, AP)],
  ['stand_setzen', e('mitgestalten', SI, AP)],
  ['themen_setzen', e('mitgestalten', SI, AP)],
  // Begleiten: wie die Library arbeitet.
  ['konfiguration_setzen', e('einrichten', SI, EI)],
  ['vorlage_schreiben', e('einrichten', SI, EI)],
  ['vorlage_uebernehmen', e('einrichten', S, EI)],
  ['bibliothek_texte_uebersetzen', e('einrichten', S, EI)],
  ['golden_set_fahren', e('einrichten', S, EI)],
  ['nachbarn_berechnen', e('einrichten', SI, EI)],
  ['index_aktualisieren', e('einrichten', S, EI)],
  // Gastgeben: Speicher, Zugaenge, Adresse, Instanzdaten, Library-Datei.
  ['verbrauch_nachtragen', e('owner', S, EI)],
  ['speicher_verbindung_zuweisen', e('owner', SI, EI)],
  ['adresse_setzen', e('owner', SI, EI)],
  ['verzeichnis_schreiben', e('owner', U, EI)],
  ['instanzdaten_exportieren', e('owner', S, EI)],
  ['bibliothek_aus_verzeichnis', e('owner', S, EI)],
  ['instanzdaten_importieren', e('owner', U, EI)],
])
