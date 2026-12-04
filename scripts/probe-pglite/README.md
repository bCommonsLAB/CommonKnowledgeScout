# PGlite-Probe (Welle O0)

Messwerkzeug für die Frage, ob PGlite die Datenbank der Desktop-App trägt.
Kein Produktcode. Ergebnis und Bewertung:
[`docs/analysis/pglite-probe.md`](../../docs/analysis/pglite-probe.md).

Der Ordner hat eigene Abhängigkeiten und ein eigenes `pnpm-lock.yaml`; er ist
kein Paket des Workspace. Deshalb mit `--ignore-workspace` installieren:

```bash
cd scripts/probe-pglite
pnpm install --ignore-workspace
```

| Skript | Was es misst |
|---|---|
| `erweiterungen.mjs` | PostgreSQL-Version, Erweiterungen und ihre Versionen, Rauchtests, Starteinstellungen |
| `messen.mjs` | `doc_chunks` füllen; Platz, Arbeitsspeicher, Einfügen, HNSW-Aufbau, Vektorsuche mit und ohne Index, Facetten |
| `nachtragen.mjs` | Dokumente in einen fertigen Index nachtragen, löschen, `VACUUM` |
| `grenze.mjs` | Grenze des WebAssembly-Speichers und was an ihr passiert |
| `drizzle-probe.mjs` | Drizzle-Schema (`drizzle-schema.mjs`) auf PGlite, über pglite-socket und optional gegen einen Server |
| `electron-probe.mjs` | PGlite im Electron-Hauptprozess und in einem `worker_thread` |

Gemeinsame Teile: `gemeinsam.mjs` (Öffnen, Speicher, Zeitmessung),
`treiber.mjs` (PGlite oder postgres.js), `daten-erzeugen.mjs` (synthetische
Dokumente), `abfragen.mjs` und `messen-abfragen.mjs` (SQL und Messung).

Varianten: `--variante halfvec2048 | vector1024 | halfvec1024`, Größe mit
`--docs` und `--abschnitte` (Voreinstellung 5.000 × 40). Gegen einen
PostgreSQL-Server laufen `messen.mjs --treiber postgres` und Teil C von
`drizzle-probe.mjs`, wenn `DATABASE_URL=postgres://…` gesetzt ist.

Datenordner und Protokolle entstehen unter `daten/` (nicht im Repo, bis 4 GB
je Variante); die Ergebnisse als JSON unter `ergebnisse/`.

Electron vom Repo-Wurzelordner aus starten (nutzt das Electron der App):

```bash
node_modules/electron/dist/electron scripts/probe-pglite/electron-probe.mjs
```
