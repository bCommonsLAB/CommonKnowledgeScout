/**
 * @fileoverview Datenbank der Desktop-App vor dem Start bereit machen (Welle O3)
 *
 * Laeuft im Main-Prozess, BEVOR der eingebettete Next.js-Server vorbereitet
 * wird: `prepare()` startet ueber `instrumentation.ts` den Jobs-Worker, der
 * sofort Tabellen liest. Darum spielt diese Datei die Migrationen
 * `drizzle/0000…` ein, schliesst die Datenbank wieder und erst danach oeffnet
 * Next.js sie ueber `src/lib/db/postgres.ts`. PGlite haelt einen Datenordner
 * nur in EINER Instanz offen; beide laufen nacheinander, nie gleichzeitig.
 *
 * Der Drizzle-Migrator laeuft in einer Transaktion: Scheitert eine Migration,
 * bleibt die Datenbank auf dem vorherigen Stand (keine halbe Datenbank). Ein
 * zweiter Start spielt nichts doppelt ein (Tabelle `drizzle.__drizzle_migrations`).
 *
 * Erweiterungen und Hauptversion muessen zu `src/lib/db/pglite.ts` passen
 * (TypeScript, hier nicht ladbar). Der Test `tests/unit/electron/datenbank-start.test.ts`
 * vergleicht beide Listen.
 */
const fs = require('fs');
const path = require('path');

/** Hauptversion der gepinnten PGlite-Pakete (E9), wie `PGLITE_HAUPTVERSION` in pglite.ts */
const PGLITE_HAUPTVERSION = '18';

/** Erweiterungen wie in `oeffnePglite` (pglite.ts), in derselben Reihenfolge */
const PGLITE_ERWEITERUNGEN = ['vector', 'pg_trgm', 'unaccent', 'citext', 'btree_gin'];

const PGLITE_PRAEFIX = 'pglite:';

/**
 * Datenordner aus DATABASE_URL. Die Desktop-App spielt Migrationen nur fuer
 * PGlite ein; einen PostgreSQL-Server richtet dessen Betrieb ein.
 * @param {string | undefined} databaseUrl
 * @returns {string}
 */
function pgliteOrdnerAus(databaseUrl) {
  const wert = typeof databaseUrl === 'string' ? databaseUrl.trim() : '';
  if (!wert.startsWith(PGLITE_PRAEFIX) || wert.length === PGLITE_PRAEFIX.length) {
    throw new Error(
      'DATABASE_URL muss in der Desktop-App auf einen Ordner zeigen (pglite:<ordner>). ' +
        'Migrationen fuer einen PostgreSQL-Server spielt dessen Betrieb ein.'
    );
  }
  const ordner = wert.slice(PGLITE_PRAEFIX.length);
  if (ordner.startsWith('memory://')) {
    throw new Error('DATABASE_URL zeigt auf eine fluechtige Datenbank (memory://); die App braucht einen Ordner.');
  }
  return ordner;
}

/**
 * Wie `pruefePgliteHauptversion` in pglite.ts: Ein Ordner einer anderen
 * Hauptversion laesst sich nicht oeffnen, PGlite meldet das nur unklar.
 * @param {string} ordner
 */
function pruefeHauptversion(ordner) {
  const datei = path.join(ordner, 'PG_VERSION');
  if (!fs.existsSync(datei)) return;
  const version = fs.readFileSync(datei, 'utf8').trim();
  if (version !== PGLITE_HAUPTVERSION) {
    throw new Error(
      `Der Datenordner ${ordner} stammt von PostgreSQL ${version}, diese App nutzt PostgreSQL ${PGLITE_HAUPTVERSION}. ` +
        'Ein Wechsel der Hauptversion braucht eine Datenuebernahme.'
    );
  }
}

/**
 * Prueft, dass der Migrationsordner vollstaendig im Paket liegt.
 * @param {string} migrationsOrdner
 * @returns {string[]} Namen der Migrationen laut Journal
 */
function leseJournal(migrationsOrdner) {
  const journal = path.join(migrationsOrdner, 'meta', '_journal.json');
  if (!fs.existsSync(journal)) {
    throw new Error(`Die Migrationen fehlen im Programmpaket (${journal}). Bitte die App neu installieren.`);
  }
  /** @type {{ entries?: Array<{ tag?: unknown }> }} */
  const inhalt = JSON.parse(fs.readFileSync(journal, 'utf8'));
  const tags = (inhalt.entries || []).map((e) => (typeof e.tag === 'string' ? e.tag : ''));
  if (tags.length === 0 || tags.some((t) => t === '')) {
    throw new Error(`Das Migrations-Journal ${journal} ist leer oder unvollstaendig.`);
  }
  for (const tag of tags) {
    if (!fs.existsSync(path.join(migrationsOrdner, `${tag}.sql`))) {
      throw new Error(`Migration ${tag}.sql fehlt im Programmpaket. Bitte die App neu installieren.`);
    }
  }
  return tags;
}

/** Oeffnet PGlite mit denselben Erweiterungen wie pglite.ts. */
async function oeffnePglite(ordner) {
  const [{ PGlite }, { vector }, { pg_trgm }, { unaccent }, { citext }, { btree_gin }] = await Promise.all([
    import('@electric-sql/pglite'),
    import('@electric-sql/pglite-pgvector'),
    import('@electric-sql/pglite/contrib/pg_trgm'),
    import('@electric-sql/pglite/contrib/unaccent'),
    import('@electric-sql/pglite/contrib/citext'),
    import('@electric-sql/pglite/contrib/btree_gin'),
  ]);
  const extensions = { vector, pg_trgm, unaccent, citext, btree_gin };
  return PGlite.create({ dataDir: ordner, extensions });
}

/** Zahl der eingespielten Migrationen; 0, wenn die Tabelle noch nicht existiert. */
async function zaehleEingespielte(client) {
  const tabelle = await client.query("SELECT to_regclass('drizzle.__drizzle_migrations') AS t");
  if (!tabelle.rows[0] || tabelle.rows[0].t === null) return 0;
  const zahl = await client.query('SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations');
  return zahl.rows[0].n;
}

/**
 * Spielt die Migrationen in den PGlite-Ordner ein und schliesst ihn wieder.
 * @param {{ databaseUrl: string | undefined, migrationsOrdner: string, log?: (msg: string) => void }} opts
 * @returns {Promise<{ ordner: string, migrationen: number, vorher: number, nachher: number }>}
 */
async function spieleMigrationenEin({ databaseUrl, migrationsOrdner, log = () => {} }) {
  const ordner = pgliteOrdnerAus(databaseUrl);
  const tags = leseJournal(migrationsOrdner);
  pruefeHauptversion(ordner);
  fs.mkdirSync(ordner, { recursive: true });

  const client = await oeffnePglite(ordner);
  try {
    const vorher = await zaehleEingespielte(client);
    const [{ drizzle }, { migrate }] = await Promise.all([
      import('drizzle-orm/pglite'),
      import('drizzle-orm/pglite/migrator'),
    ]);
    await migrate(drizzle({ client }), { migrationsFolder: migrationsOrdner });
    const nachher = await zaehleEingespielte(client);
    if (nachher !== tags.length) {
      throw new Error(`Nach dem Einspielen stehen ${nachher} von ${tags.length} Migrationen in der Datenbank.`);
    }
    log(`[Datenbank] ${ordner}: ${nachher - vorher} Migration(en) eingespielt, ${nachher} insgesamt`);
    return { ordner, migrationen: tags.length, vorher, nachher };
  } finally {
    await client.close();
  }
}

/**
 * Text fuer den Fehlerdialog: was passiert ist und was die Person tun kann.
 * @param {unknown} err
 * @param {string} logHinweis z. B. Pfad der Log-Datei
 */
function fehlerText(err, logHinweis) {
  const grund = err instanceof Error ? err.message : String(err);
  return [
    'Die Datenbank auf diesem Geraet konnte nicht vorbereitet werden. Die App startet deshalb nicht,',
    'damit nichts mit einer halben Datenbank weiterlaeuft.',
    '',
    `Grund: ${grund}`,
    '',
    logHinweis,
  ].join('\n');
}

module.exports = {
  PGLITE_HAUPTVERSION,
  PGLITE_ERWEITERUNGEN,
  pgliteOrdnerAus,
  pruefeHauptversion,
  leseJournal,
  spieleMigrationenEin,
  fehlerText,
};
