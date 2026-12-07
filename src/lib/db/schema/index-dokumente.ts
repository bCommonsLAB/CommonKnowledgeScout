/**
 * @fileoverview Tabelle `index_dokumente`: der Index je Library (Welle P6).
 *
 * In MongoDB eine Sammlung je Library (`doc_meta__<libraryId>`, Name aus
 * `config.chat.vectorStore.collectionName`) mit drei Arten von Dokumenten:
 * Meta-Dokument je Datei (`kind: 'meta'`, `_id` `<fileId>-meta`), Abschnitte
 * (`chunk`) und Kapitel-Zusammenfassungen (`chapterSummary`). Hier eine
 * Tabelle mit Spalte `library_id`, eine Zeile je Dokument.
 *
 * Spalte wird, wonach jede Abfrage filtert (Library, Art, Datei, Kennung);
 * das uebrige Dokument bleibt JSON in der Form des MongoDB-Dokuments
 * (`daten`, ohne `_id` und ohne Vektor). Facetten, Suche und Galerie lesen
 * es ueber JSON-Pfade (`index-filter-sql.ts`). Uebersetzungen und ihre
 * Korrekturen liegen im Meta-Dokument unter `docMetaJson`, wie in MongoDB.
 *
 * Der Vektor steht in einer eigenen Spalte `vector` (pgvector, 4 Byte je
 * Wert) OHNE feste Dimension: Jede Library rechnet mit ihrem Modell, die
 * Dimension steht je Zeile daneben (`dimension`). Werte werden nie gekuerzt
 * oder umgerechnet; eine Suche ueber Zeilen verschiedener Dimension ist in
 * pgvector ein Fehler („different vector dimensions"), kein stilles Ergebnis.
 * Ein Naeherungs-Suchindex (HNSW) braucht eine feste Dimension und ist darum
 * nicht Teil dieser Tabelle (Plan §11.10).
 */
import { customType, index, integer, jsonb, pgTable, primaryKey, text } from 'drizzle-orm/pg-core'

/** pgvector `vector` ohne Dimension; im Treiber als Text `[1,2,3]`. */
export const vektor = customType<{ data: number[]; driverData: string }>({
  dataType: () => 'vector',
  toDriver: (werte) => `[${werte.join(',')}]`,
  fromDriver: (text) => JSON.parse(text) as number[],
})

export const indexDokumente = pgTable(
  'index_dokumente',
  {
    libraryId: text('library_id').notNull(),
    /** `_id` des MongoDB-Dokuments (`<fileId>-meta`, `<fileId>-<n>`, …). */
    id: text('id').notNull(),
    /** `meta` | `chunk` | `chapterSummary`. */
    kind: text('kind').notNull(),
    fileId: text('file_id').notNull(),
    daten: jsonb('daten').notNull(),
    embedding: vektor('embedding'),
    dimension: integer('dimension'),
  },
  (t) => [
    primaryKey({ name: 'index_dokumente_pk', columns: [t.libraryId, t.id] }),
    index('index_dokumente_art').on(t.libraryId, t.kind),
    index('index_dokumente_datei').on(t.libraryId, t.fileId),
  ],
)
