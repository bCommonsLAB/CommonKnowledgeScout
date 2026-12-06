// drizzle-kit: Migrationen der Probe erzeugen (nicht der App).
//   pnpm exec drizzle-kit generate --config drizzle.config.mjs
export default {
  dialect: 'postgresql',
  schema: './drizzle-schema.mjs',
  out: './drizzle',
}
