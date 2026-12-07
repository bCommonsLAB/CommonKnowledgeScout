/**
 * @fileoverview Tabelle `geraete_schluessel` (Welle O4, H1).
 *
 * Ein Eintrag je Geraet, das sich mit dieser Web-Instanz verbunden hat (oder
 * gerade verbindet). Gespeichert sind nur Pruefwerte (SHA-256), nie der
 * Schluessel oder der Einmal-Code selbst. Solange das Geraet den Code noch
 * nicht eingeloest hat, ist `schluessel_hash` leer; danach sind die Felder des
 * Codes leer.
 *
 * Ein Schema fuer beide Faelle (Zielbild Betriebsarten §11, Leitplanke 3): Die
 * Tabelle braucht nur eine Web-Instanz; auf dem Geraet bleibt sie leer.
 */
import { index, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'

export const geraeteSchluessel = pgTable(
  'geraete_schluessel',
  {
    /** Oeffentliche Kennung (16 Hex-Zeichen), zum Anzeigen und Widerrufen. */
    kennung: text('kennung').primaryKey(),
    userEmail: text('user_email').notNull(),
    geraetName: text('geraet_name').notNull(),
    /** SHA-256 des Schluessels; `null`, bis das Geraet den Code eingeloest hat. */
    schluesselHash: text('schluessel_hash'),
    /** SHA-256 des Einmal-Codes; `null` nach dem Einloesen. */
    codeHash: text('code_hash'),
    /** Pruefsumme des Pruefworts der App (PKCE, S256); `null` nach dem Einloesen. */
    challenge: text('challenge'),
    codeGueltigBis: timestamp('code_gueltig_bis', { withTimezone: true, mode: 'date' }),
    angelegtAm: timestamp('angelegt_am', { withTimezone: true, mode: 'date' }).notNull(),
    zuletztBenutzt: timestamp('zuletzt_benutzt', { withTimezone: true, mode: 'date' }),
  },
  (t) => [
    index('geraete_schluessel_user_email').on(t.userEmail),
    uniqueIndex('geraete_schluessel_schluessel_hash').on(t.schluesselHash),
    uniqueIndex('geraete_schluessel_code_hash').on(t.codeHash),
  ],
)
