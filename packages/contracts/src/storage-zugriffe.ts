/**
 * @fileoverview Wer kann den Library-Ordner direkt im Speicher oeffnen?
 *
 * @description
 * Optionale Faehigkeit eines Providers fuer die Seite „Wer hat Zugriff?“
 * (`docs/contracts/zugriffe-anzeigen.md`). Gelesen werden nur Freigaben, nie
 * Inhalte; nichts wird im Speicher veraendert.
 *
 * „Vollstaendig“ gibt es als Ergebnis bewusst nicht: Mitglieder von Gruppen,
 * Empfaenger von Links und die Verwaltung des Speichers sieht kein Provider.
 * Was er nicht einordnen kann, nennt er in `luecken`, statt es wegzulassen.
 *
 * @module contracts
 */

export type ZugriffArt = 'person' | 'gruppe' | 'team' | 'link' | 'extern'
export type ZugriffRecht = 'lesen' | 'aendern'

/** Wort-Schluessel fuer die Oberflaeche; die Woerter selbst stehen in `@ks/i18n`. */
export type ZugriffSpeicher = 'nextcloud' | 'onedrive' | 'rechner'

export interface ZugriffEintrag {
  art: ZugriffArt
  /** Kennung im Speicher, nur zum Auseinanderhalten; geht nie an die Oberflaeche. Nie der Schluessel eines Links. */
  kennung: string
  name: string | null
  /** Nur, was der Speicher ausdruecklich als E-Mail-Adresse nennt; sonst `null`, nie geraten. */
  email: string | null
  recht: ZugriffRecht
  herkunft: 'ordner' | 'uebergeordnet'
}

export interface ZugriffOrdner {
  /** Name des Library-Ordners; `null` = der ganze Speicher. */
  name: string | null
  /** Gehoert der Ordner dem Konto, mit dem die Library verbunden ist? */
  besitz: 'verbindung' | 'andere' | 'unbekannt'
  /** Name im Speicher, wenn der Ordner einem anderen Konto gehoert. */
  besitzerName: string | null
  /** Kennung dieses Kontos in derselben Form wie bei den Eintraegen; `null` = nicht bekannt oder das eigene Konto. */
  besitzerKennung: string | null
  /** Was das verbundene Konto im Ordner darf; `null` = nicht feststellbar. */
  verbindungDarf: ZugriffRecht | null
}

export type ZugriffLuecke = 'unbekannte_art'
export type ZugriffFehlerGrund = 'nicht_erreichbar' | 'abgelehnt' | 'ordner_fehlt' | 'unerwartete_antwort'

export interface ZugriffeTeilweise {
  art: 'teilweise'
  speicher: ZugriffSpeicher
  eintraege: ZugriffEintrag[]
  ordner: ZugriffOrdner
  /** Name des verbundenen Kontos im Speicher; unter ihm wird gespeichert. */
  kontoName: string | null
  luecken: ZugriffLuecke[]
  /** Seite des Speichers, auf der man Freigaben aendert. `nurOwner`: die Adresse kann Persoenliches enthalten. */
  adresse: { url: string; nurOwner: boolean } | null
}

export interface ZugriffeNichtMoeglich {
  art: 'nicht_moeglich'
  speicher: ZugriffSpeicher
  grund: 'rechner' | 'keine_auskunft'
}

export interface ZugriffeFehler {
  art: 'fehler'
  speicher: ZugriffSpeicher
  grund: ZugriffFehlerGrund
}

export type ZugriffeErgebnis = ZugriffeTeilweise | ZugriffeNichtMoeglich | ZugriffeFehler

/** Optionale Faehigkeit: der Provider liest, fuer wen der Library-Ordner freigegeben ist. */
export interface StorageZugriffe {
  /** Erwartete Stoerungen kommen als `fehler` zurueck, nie als leere Liste. */
  liesZugriffe(): Promise<ZugriffeErgebnis>
}

/** Feature-Detection fuer {@link StorageZugriffe}. */
export function supportsZugriffe<T extends object>(provider: T): provider is T & StorageZugriffe {
  return typeof (provider as { liesZugriffe?: unknown }).liesZugriffe === 'function'
}
