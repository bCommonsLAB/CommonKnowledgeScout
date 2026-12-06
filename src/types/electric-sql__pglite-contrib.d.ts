// Typen der PGlite-Erweiterungen (ADR 0013, src/lib/db/pglite.ts).
// PGlite liefert sie nur ueber `exports` ("./contrib/*"); die tsconfig nutzt
// `moduleResolution: "node"` und kennt `exports` nicht. Diese Deklaration zeigt
// die Typen auf die Dateien im Paket. Zur Laufzeit gilt weiter `exports`.
declare module '@electric-sql/pglite/contrib/pg_trgm' {
  export { pg_trgm } from '@electric-sql/pglite/dist/contrib/pg_trgm'
}
declare module '@electric-sql/pglite/contrib/unaccent' {
  export { unaccent } from '@electric-sql/pglite/dist/contrib/unaccent'
}
declare module '@electric-sql/pglite/contrib/citext' {
  export { citext } from '@electric-sql/pglite/dist/contrib/citext'
}
declare module '@electric-sql/pglite/contrib/btree_gin' {
  export { btree_gin } from '@electric-sql/pglite/dist/contrib/btree_gin'
}
