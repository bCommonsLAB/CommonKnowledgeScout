/**
 * @fileoverview Recht und Art je Werkzeug der MCP-Bruecke (Vorhaben 5, Welle BR1).
 *
 * EINE Tabelle fuer alle Werkzeuge aus `TOOL_NAMES`. Die Weiche
 * (`geraete-weiche.ts`) liest daraus bei JEDER Library, welches Recht ein
 * Aufruf braucht, und setzt die vier MCP-Hinweise (Annotationen). In den
 * Werkzeug-Dateien stehen keine Annotationen mehr: eine Quelle.
 *
 * Grundsatz: Ein Schluessel darf nie mehr als die Person im Browser.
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
 * solchen Feld mit `lesen`. Was ein Werkzeug nur mit einer Option zusaetzlich
 * braucht (`quelle_suchen` mit `nachrechnen`), prueft das Werkzeug selbst.
 */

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

const e = (stufe: WerkzeugStufe, a: WerkzeugArt): WerkzeugEintrag => ({ stufe, art: a })

export const WERKZEUG_RECHTE: ReadonlyMap<string, WerkzeugEintrag> = new Map<string, WerkzeugEintrag>([
  // An keine Library gebunden.
  ['bibliotheken_auflisten', e('person', L)],
  ['bruecke_info', e('person', L)],
  ['video_anmeldung_lesen', e('person', L)],
  ['speicher_verbindungen_auflisten', e('person', L)],
  ['speicher_verbindung_testen', e('person', SI)],
  ['bibliothek_anlegen', e('person', S)],
  ['quelle_suchen', e('person', SI)],
  // Zuhoeren: lesen, fragen, Regeln und Kosten einsehen.
  ['ordner_listen', e('lesen', L)],
  ['pfad_aufloesen', e('lesen', L)],
  ['datei_lesen', e('lesen', L)],
  ['stat', e('lesen', L)],
  ['datei_binaer_lesen', e('lesen', L)],
  ['speicher_info', e('lesen', L)],
  ['korrekturen_lesen', e('lesen', L)],
  ['vorlagen_auflisten', e('lesen', L)],
  ['vorlage_lesen', e('lesen', L)],
  ['transformation_vorbereiten', e('lesen', L)],
  ['uebersetzungen_lesen', e('lesen', L)],
  ['seite_pruefen', e('lesen', L)],
  ['bilder_auflisten', e('lesen', L)],
  ['veroeffentlichung_lesen', e('lesen', L)],
  ['job_status', e('lesen', L)],
  ['job_liste', e('lesen', L)],
  ['dokument_lesen', e('lesen', L)],
  ['dokumente_auflisten', e('lesen', L)],
  ['bestand_pruefen', e('lesen', L)],
  ['batch_bilanz', e('lesen', L)],
  ['konfiguration_lesen', e('lesen', L)],
  ['frage_stellen', e('lesen', S)],
  ['verbrauch_messwerte_lesen', e('lesen', L)],
  ['erschliessung_verbrauch_lesen', e('lesen', L)],
  ['sammeldatei_pruefen', e('lesen', L)],
  ['abhaengige_dokumente', e('lesen', L)],
  ['seite_lesen', e('lesen', LN)],
  ['artefakt_lesen', e('lesen', L)],
  ['bibliothek_pruefen', e('lesen', L)],
  ['aenderungen_seit', e('lesen', L)],
  ['sitzungen_auflisten', e('lesen', L)],
  ['protokoll_lesen', e('lesen', L)],
  ['verzeichnis_pruefen', e('lesen', L)],
  ['abdeckung_lesen', e('lesen', L)],
  ['twins_pruefen', e('lesen', L)],
  // Mitreden: Inhalt aufnehmen, korrigieren, ordnen, veroeffentlichen, entfernen.
  ['familie_umziehen', e('mitgestalten', S)],
  ['quelle_verwerfen', e('mitgestalten', U)],
  ['ordner_erstellen', e('mitgestalten', S)],
  ['ordner_umbenennen', e('mitgestalten', S)],
  ['datei_schreiben', e('mitgestalten', UI)],
  ['datei_patchen', e('mitgestalten', U)],
  ['datei_anlegen', e('mitgestalten', S)],
  ['datei_binaer_anlegen', e('mitgestalten', S)],
  ['datei_von_adresse_holen', e('mitgestalten', SN)],
  ['ordner_anlegen', e('mitgestalten', SI)],
  ['verschieben', e('mitgestalten', S)],
  ['kopieren', e('mitgestalten', S)],
  ['loeschen', e('mitgestalten', UI)],
  ['quelle_erschliessen', e('mitgestalten', U)],
  ['korrektur_melden', e('mitgestalten', SI)],
  ['transkript_korrigieren', e('mitgestalten', U)],
  ['transformation_starten', e('mitgestalten', S)],
  ['transformation_vorlegen', e('mitgestalten', S)],
  ['dokument_publizieren', e('mitgestalten', SI)],
  ['dokument_depublizieren', e('mitgestalten', SI)],
  ['dokument_uebersetzen', e('mitgestalten', S)],
  ['uebersetzung_korrigieren', e('mitgestalten', SI)],
  ['dokument_felder_setzen', e('mitgestalten', SI)],
  ['freigabe_wechseln', e('mitgestalten', U)],
  ['bild_veroeffentlichen', e('mitgestalten', SI)],
  ['jobs_aufraeumen', e('mitgestalten', UI)],
  ['job_abbrechen', e('mitgestalten', SI)],
  ['teppich_berechnen', e('mitgestalten', SI)],
  ['index_entfernen', e('mitgestalten', SI)],
  ['batch_neustart', e('mitgestalten', S)],
  ['fragen_log', e('mitgestalten', L)],
  ['frage_log_lesen', e('mitgestalten', L)],
  ['antworten_verwerfen', e('mitgestalten', SI)],
  ['sammeldatei_anlegen', e('mitgestalten', S)],
  ['webseite_erschliessen', e('mitgestalten', SN)],
  // Welle Q1: Erschliessen ist Mitreden; holt das Original aus dem Netz.
  // Unumkehrbar wie quelle_erschliessen: erzwingen ersetzt ein vorhandenes Transkript.
  ['volltext_erschliessen', e('mitgestalten', art(false, true, false, true))],
  ['transkript_umhaengen', e('mitgestalten', SI)],
  ['playlist_erschliessen', e('mitgestalten', SN)],
  ['speicher_pruefen', e('mitgestalten', L)],
  ['abdeckung_scannen', e('mitgestalten', SI)],
  ['twins_synchronisieren', e('mitgestalten', U)],
  // Archivpflege (nur Libraries mit archivpflege: true, siehe archivpflege.ts).
  ['sichten_regenerieren', e('mitgestalten', SI)],
  ['erschliessung_block_schreiben', e('mitgestalten', SI)],
  ['sitzungen_block_schreiben', e('mitgestalten', SI)],
  ['sitzungen_melden', e('mitgestalten', S)],
  ['sitzung_setzen', e('mitgestalten', SI)],
  ['sitzungen_importieren', e('mitgestalten', S)],
  ['sitzung_abschliessen', e('mitgestalten', S)],
  ['sitzung_eintragen', e('mitgestalten', S)],
  ['stand_setzen', e('mitgestalten', SI)],
  ['themen_setzen', e('mitgestalten', SI)],
  // Begleiten: wie die Library arbeitet.
  ['konfiguration_setzen', e('einrichten', SI)],
  ['vorlage_schreiben', e('einrichten', SI)],
  ['vorlage_uebernehmen', e('einrichten', S)],
  ['bibliothek_texte_uebersetzen', e('einrichten', S)],
  ['golden_set_fahren', e('einrichten', S)],
  ['nachbarn_berechnen', e('einrichten', SI)],
  ['index_aktualisieren', e('einrichten', S)],
  // Gastgeben: Speicher, Zugaenge, Adresse, Instanzdaten, Library-Datei.
  ['familie_uebergeben', e('owner', S)],
  ['veroeffentlichung_setzen', e('owner', SI)],
  ['verbrauch_nachtragen', e('owner', S)],
  ['speicher_verbindung_zuweisen', e('owner', SI)],
  ['adresse_setzen', e('owner', SI)],
  ['verzeichnis_schreiben', e('owner', U)],
  ['instanzdaten_exportieren', e('owner', S)],
  ['bibliothek_aus_verzeichnis', e('owner', S)],
  ['instanzdaten_importieren', e('owner', U)],
])
