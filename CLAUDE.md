# Claude Code – Projektkontext CommonKnowledgeScout

Einstiegs-Memory für Claude Code. Was ein Agent bei JEDEM Task wissen muss,
hängt an dieser Datei — direkt oder über die `@`-Importe unten. Das Projekt
wird ausschließlich mit Claude Code entwickelt; frühere Cursor-Konventionen
sind hierher bzw. nach `docs/contracts/` überführt.

## Universelle Agent-Regeln

@AGENTS.md

## Architektur-Contracts (gelten immer)

@docs/contracts/no-silent-fallbacks.md
@docs/contracts/storage-abstraction.md

## Routing-Index: welcher Pfad, welche Regel

**Verbindlich.** Wer eine Datei aus der linken Spalte ändert, liest vorher die
zugehörigen Contracts unter [docs/contracts/](docs/contracts/) — der genannte
Skill fasst sie zusammen. Die ADR-Spalte nennt Entscheidungen, die für diesen
Bereich bereits getroffen sind (`docs/adr/`); Status **Aktiv** heißt bindend,
**Vorgeschlagen** heißt Richtung, aber noch nicht in Kraft.

| Pfad-Muster | Contracts (`docs/contracts/`) | Skill | ADR |
|---|---|---|---|
| `src/lib/external-jobs/**`, `src/app/api/external/jobs/**`, `src/app/api/pipeline/**`, `src/lib/transform/**`, `src/lib/markdown/**` | contracts-story-pipeline, external-jobs-integration-tests, ingest-mongo-only, no-error-as-artifact, frontmatter-single-serializer | `contracts-pipeline` | 0001 |
| `src/lib/storage/**`, `src/app/api/storage/**`, `src/lib/library/speicherort-pruefen.ts` | storage-abstraction, storage-contracts (§11 Zugang endet am Library-Ordner) | `contracts-storage-twin` | 0005, 0011 |
| `src/lib/mcp/storage/**` | storage-abstraction, storage-contracts (§9) | `contracts-storage-twin` | — |
| `src/lib/mcp/**` (Werkzeuge der Brücke außer `storage/`) | no-silent-fallbacks; Konzept [`docs/concepts/mcp-library-betrieb.md`](docs/concepts/mcp-library-betrieb.md); `TOOLSET_VERSION`, `TOOL_NAMES`, `NEU_IN_VERSION` in `tools-info.ts` bei jeder Werkzeug-/Schema-Änderung; neues Werkzeug ⇒ Eintrag mit Stufe und Annotationen in `WERKZEUG_RECHTE` (`werkzeug-rechte.ts`, Stufen erklärt in [`rollen-im-dialog`](docs/concepts/rollen-im-dialog.md)) | — | 0007, 0008 |
| `src/lib/shadow-twin/**`, `src/hooks/use-shadow-twin*` | shadow-twin-architecture, shadow-twin-contracts | `contracts-storage-twin` | — |
| `src/lib/quelle-loeschen/**`, `src/app/api/library/*/quellen/**` | shadow-twin-contracts (§10), no-silent-fallbacks | `contracts-storage-twin` | 0015 |
| `src/lib/ingestion/**` | ingestion-contracts | `contracts-ingestion-chat` | — |
| `src/lib/chat/**`, `src/app/api/chat/**` | chat-contracts, contracts-story-pipeline | `contracts-ingestion-chat` | 0010 |
| `src/lib/pipeline/**` | contracts-story-pipeline | `contracts-pipeline` | 0010 |
| `src/lib/templates/**`, `template-samples/**`, `src/components/templates/**` | templates-contracts, template-structure, media-lifecycle | `contracts-templates-media` | 0003 |
| `src/lib/secretary/**`, `src/app/api/secretary/**` | secretary-contracts, media-lifecycle | `contracts-templates-media` | — |
| `src/components/creation-wizard/**`, `src/components/submissions/**`, `src/lib/submissions/**`, `src/app/api/submissions/**` | ingest-mongo-only, media-lifecycle | `contracts-templates-media` | 0003, 0004 |
| `src/components/library/**` | welle-3-schale-loader-contracts, welle-3-archiv-detail-contracts, welle-3-iii-galerie-chat-contracts, shadow-twin-architecture | `contracts-ui` | 0002 |
| `src/components/settings/**` | welle-3-iv-settings-contracts | `contracts-ui` | — |
| `src/app/page.tsx`, `src/app/layout.tsx`, `src/lib/root-landing.ts` | website-landingpage | `contracts-ui` | 0008 |
| `packages/module-website/**`, `src/lib/website/**`, `src/components/library/website/**` | website-landingpage; Paketgrenze in `tests/unit/packages/module-website/paket-schnitt.test.ts` (kein `next/*`, kein Clerk, kein `@/`, keine Adresszeile); Plan [`startseite-als-embed`](docs/plans/startseite-als-embed.plan.md) | `contracts-ui` | 0007, 0008 |
| `src/types/library.ts`, `src/lib/services/library-service.ts`, `src/components/settings/library/**` | library-config-field | `checklisten-erweiterung` | — |
| `src/lib/library/library-datei*`, `src/lib/library/einstellungen-aus-datei.ts`, `src/lib/library/bibliothek-aus-verzeichnis.ts`, `src/lib/mcp/tools-bibliothek-aus-verzeichnis.ts`, `src/lib/library/config-export.ts`, `src/lib/library/verzeichnis-*.ts`, `src/lib/library/twin-bestand-export.ts`, `scripts/verzeichnis-bestand.ts` | library-datei-format, no-silent-fallbacks; Plan [`library-lebenszyklus`](docs/plans/geplant/library-lebenszyklus.plan.md) | — | **0015 (Akzeptiert)** |
| `src/lib/library/embeddings/**`, `src/lib/library/embedding-bestand.ts`, `src/lib/library/aufbau-*.ts`, `src/lib/ingestion/vorberechnete-einbettung.ts`, `src/lib/ingestion/kapitel-vektoren.ts`, `src/lib/repositories/index-aufbau-vermerk.ts`, `src/lib/library/index-twin.ts`, `src/lib/repositories/index-dokumente-repo.ts` | embedding-datei-format, ingestion-contracts, no-silent-fallbacks | `contracts-ingestion-chat` | **0015 (Akzeptiert)** |
| `src/lib/library/uebersetzungen/**`, `src/lib/library/uebersetzungen-bestand.ts`, `src/lib/library/aufbau-uebersetzungen.ts`, `src/lib/ingestion/uebersetzungen-bewahren.ts` | uebersetzungen-datei-format, no-silent-fallbacks | `contracts-ingestion-chat` | **0015 (Akzeptiert)** |
| `src/lib/library/medien/**`, `src/lib/library/medien-bestand.ts`, `src/lib/library/medien-nachziehen.ts`, `src/lib/library/aufbau-medien*.ts` | library-datei-format (§8), no-silent-fallbacks | — | **0015 (Akzeptiert)** |
| `src/lib/library/veroeffentlichung-*.ts`, `src/lib/repositories/shadow-twin-index-vermerk.ts` | shadow-twin-contracts; Twin-Datei-Contract [`§3.2b`](docs/concepts/twin-datei-contract.md) | `contracts-storage-twin` | **0015 (Akzeptiert)** |
| `src/lib/library/instanzdaten-*.ts`, `src/lib/repositories/instanzdaten-repo.ts`, `src/lib/mcp/tools-instanzdaten.ts`, `scripts/instanzdaten-exportieren.ts` | instanzdaten-export-format, no-silent-fallbacks | — | **0015 (Akzeptiert)** |
| `**/detail-view*.tsx`, `**/registry.ts`, `**/doc-meta-mappers.ts`, `**/validation.ts` | detail-view-type-checklist | `checklisten-erweiterung` | 0010 |
| `src/lib/urheberschaft/**`, `src/app/api/library/*/stueck-ereignisse/**` | no-silent-fallbacks, shadow-twin-contracts; Twin-Datei-Contract [`§3.2d`](docs/concepts/twin-datei-contract.md); Personen nur aus der Sitzung bzw. dem Auftrag, nie aus der Anfrage; E-Mails nie an Besucher oder in `docMetaJson`; ein Register: das Aktions-Protokoll | `contracts-storage-twin` | **0011 (Akzeptiert)**, 0016 |
| `src/lib/freigabe/**`, `src/app/api/library/*/freigabe/**` | media-lifecycle (Freigabe je Datei), no-silent-fallbacks; Twin-Datei-Contract [`§3.2c`](docs/concepts/twin-datei-contract.md); Plan `offline-desktop` §6 F1–F4 | `contracts-templates-media` | 0015 |
| `src/lib/events/**`, `src/app/api/event-job/**`, `src/components/event-monitor/**` | — | — | **0001 (Aktiv)** |
| `src/lib/gallery/**`, `src/app/api/library/*/favorites/**` | welle-3-iii-galerie-chat-contracts | `contracts-ui` | **0002 (Aktiv)** |
| `src/lib/documents/gallery-sort.ts`, `src/lib/documents/stern-filter.ts`, `src/lib/repositories/source-user-states*`, `src/app/api/chat/*/docs/**`, `src/app/api/chat/*/facets/**` | no-silent-fallbacks | — | 0002, **0012 (Akzeptiert)** |
| `src/lib/besucher-passwort/**`, `src/app/api/public/libraries/*/zugang/**` | no-silent-fallbacks, library-datei-format (§4); jeder neue Weg, auf dem Fremde eine öffentliche Library lesen, geht über `loadLibraryChatContext` oder prüft `besucherDarfLesen`; Prüfwert nie an Client, Export oder Brücke | — | — |
| `src/lib/library-access/**`, `src/lib/sammelmeldungen/**`, `src/components/einladung/**`, `src/components/library/dabei/**`, `src/app/api/libraries/*/members/**`, `.../invites/**`, `.../access-request*/**`, `.../website-freigabe/**` | no-silent-fallbacks, website-landingpage (§1b); jede Mail nur an EINE Adresse, nur bei echter Zustandsänderung; Gesammeltes nur über `sammelmeldungen` (Datenbank, nie nur ein Timer); Kreis einer Einladung nur aus `einladung/kreis.ts` (Anzeige = Empfänger); „Wer ist dabei?“ nie mit Adressen | — | 0005, 0008 (Nachtrag 25.12.2026), **0011 (Akzeptiert)**, **0016 (Akzeptiert)** |
| `src/lib/feldpflege/**`, `src/components/library/feldpflege/**`, `src/app/api/libraries/*/me/feldpflege/**`, `src/app/api/library/*/feldpflege/**`, `src/app/api/libraries/*/members/feldpflege/**`, `src/lib/repositories/library-feldpflege.ts`, `src/lib/chat/facet-pflege.ts`, `src/lib/library-access/archiv-recht.ts` | no-silent-fallbacks, shadow-twin-contracts, storage-contracts; erst die Quelldatei mit Versionsschutz, dann Twin, dann Galerie; jeder neue Weg zu Archivinhalten prüft `istArchivGesperrt` | `contracts-storage-twin` | **0011 (Akzeptiert)**, 0015 |
| `src/lib/library-access/zugriffe/**`, `src/app/api/libraries/*/zugriffe/**`, `src/components/library/zugriff/**`, `src/lib/repositories/library-zugriffsstand-repo.ts`, `packages/contracts/src/storage-zugriffe.ts`, `src/lib/storage/nextcloud/**`, `src/lib/storage/onedrive/{zugriffe,berechtigungen}.ts` | zugriffe-anzeigen, storage-contracts (§9, §11), no-silent-fallbacks; ein Fehler nie als „alles passt“; Namen nicht Eingeladener nur an Owner und Co-Creators, Adressen nur an den Owner | `contracts-storage-twin` | **0011 (Akzeptiert)**, 0016 |
| `src/lib/gast-library/**`, `src/lib/repositories/gast-{speicher,platz}-repo.ts`, `src/app/api/account/{gastgeber,gast-libraries}/**`, `src/app/api/libraries/*/gast/**` | storage-contracts (§11 „Speicherort setzen“), no-silent-fallbacks; Erlaubnis nur aus dem Vermerk (`gastZugang`), nie aus der Library; Ordner je Gast nur aus `gast_plaetze` (`pruefePlatz`); Zugangsdaten und Adresse des Gastgebers nie an den Gast; der Gastgeber wird informiert, nicht gefragt | `contracts-storage-twin` | **0017 (Akzeptiert)** |
| `src/lib/graph/**`, `src/app/api/library/*/doc-relations/**` | — | — | 0009 |
| `packages/module-story/**`, `src/components/library/story/**` | welle-3-iii-galerie-chat-contracts, chat-contracts | `contracts-ui` | 0007, 0008 |
| `src/lib/db/**`, `src/lib/mongodb-service.ts`, `src/lib/repositories/**`, `electron/**` | no-silent-fallbacks; Analyse [`mongodb-zu-postgresql`](docs/analysis/mongodb-zu-postgresql-analyse-und-empfehlung.md), Pläne [`offline-desktop`](docs/plans/geplant/offline-desktop.plan.md), [`library-lebenszyklus`](docs/plans/geplant/library-lebenszyklus.plan.md) | — | 0008, **0013 (Akzeptiert)**, **0015 (Akzeptiert)** |
| `src/lib/geraete/**`, `src/app/api/geraete/**`, `src/lib/verbindung/**`, `src/lib/mcp/geraete-*.ts`, `src/app/api/verbindung/**`, `src/lib/db/datenort.ts`, `electron/geraete-bruecke.js`, `src/app/geraet-verbinden/**` | no-silent-fallbacks; Plan [`offline-desktop`](docs/plans/geplant/offline-desktop.plan.md) §6 O4, Zielbild [`zielbild-betriebsarten`](docs/plans/geplant/zielbild-betriebsarten.plan.md), Prüfung [`helfer-schnittstelle-pruefung`](docs/analysis/helfer-schnittstelle-pruefung.md); Geräte-Schlüssel nie an Oberfläche oder Protokoll; neue Fern-Aufrufe nur in `FERN_AUFRUFE` mit Rechteprüfung je Aufruf | — | **0008 (Nachträge 07.12. und 11.12.2026)**, **0015 (Akzeptiert)** |
| `packages/contracts/src/localized-texts.ts`, `src/lib/public-texts/**`, `src/lib/services/public-publishing-*`, `src/lib/chat/localized-schema.ts` | no-silent-fallbacks | — | **0014 (Vorgeschlagen)** |
| `pnpm-workspace.yaml`, `packages/**`, `apps/**`, `next.config.js` | — | — | 0007, 0008 |
| `docs/refactor/**`, `docs/plans/**`, `scripts/welle-pre-merge-check.sh` | refactor-batch-strategy, refactor-naming-konvention, cloud-agent-cost-strategy | — | — |

Steht ein Bereich nicht in der Tabelle, gelten weiterhin die beiden immer
aktiven Contracts oben (`no-silent-fallbacks`, `storage-abstraction`) sowie die
Repo-Konventionen in `AGENTS.md`.

**Pflege:** Neuer Contract oder neues ADR ⇒ Zeile hier ergänzen (und das ADR
zusätzlich in der ADR-Liste in `AGENTS.md` eintragen).

## Querschnitt-Konventionen (Docs)

Wiederkehrende Muster — lesen, statt Referenz-Code komplett zu reverse-engineeren:

- [mongodb-repository-pattern.md](docs/architecture/mongodb-repository-pattern.md) – Repos unter `src/lib/repositories/`
- [api-route-conventions.md](docs/architecture/api-route-conventions.md) – Handler unter `src/app/api/**`
- [file-preview-tab-architecture.md](docs/architecture/file-preview-tab-architecture.md) – Tabs der Datei-Vorschau
- [live-transkription.md](docs/architecture/live-transkription.md) – Diktat live (`src/lib/live-transcription/**`)

## Skills

Skills liegen unter [.claude/skills/](.claude/skills/) und werden anhand ihrer
`description` automatisch geladen, wenn ein Task dazu passt.

**Contract-Skills** — fassen die Regeln eines Bereichs zusammen und verweisen
auf `docs/contracts/` (Zuordnung siehe Routing-Index oben):
`contracts-pipeline`, `contracts-storage-twin`, `contracts-ingestion-chat`,
`contracts-templates-media`, `contracts-ui`, `checklisten-erweiterung`.

**Aufgaben-Skills** — führen eine konkrete Tätigkeit aus:
`archiv-aufraeumen`, `integration-test`, `shadow-twin-verify`,
`website-publishing`, `veranstaltung-aufbereiten`, `webseite-erschliessen`,
`buch-im-agenten` (Entwurf).

## Pläne

Was gemacht ist und was geplant ist, steht in [docs/STAND.md](docs/STAND.md),
je Vorhaben mit Brief. Termine und Reihenfolge setzt der Owner außerhalb des
Repos und nennt sie im Auftrag. Aktive Pläne liegen unter
[docs/plans/](docs/plans/), wartende unter [docs/plans/geplant/](docs/plans/geplant/),
erledigte unter [docs/plans/archiv/](docs/plans/archiv/). Die `status:`-Marker
in den Plan-Dateien sind nicht verlässlich gepflegt — maßgeblich sind
`STAND.md` und der Code.

## Coding-Konventionen

**Benennungskonventionen**
- Verwende Kleinbuchstaben mit Bindestrichen für Verzeichnisse (z. B. `components/auth-wizard`).
- Bevorzuge benannte Exporte für Komponenten.

**TypeScript**
- Bevorzuge `interfaces` statt `types`.
- Vermeide `enums`; nutze stattdessen Maps.

**Schlüsselkonventionen**
- Nutze `nuqs` für die Zustandsverwaltung von URL-Suchparametern.
- Begrenze `use client`: bevorzuge Server-Komponenten und Next.js SSR; nutze es nur
  für Web-API-Zugriffe in kleinen Komponenten, nicht für Datenabruf oder
  Zustandsverwaltung.
- Verwende `pnpm` als Paketmanager.

**State-Management**
- Jotai für atomare Zustandsverwaltung.
- TanStack Query für Server-Zustände.
- React Hook Form + Zod für Formularverwaltung.

**Authentifizierung**
- Clerk für Authentifizierung; Next.js Middleware für Routen-Schutz.

### TypeScript-Linter-Regeln

#### 1. unknown/any in JSX
- Niemals `unknown` oder `any` direkt als JSX-Child verwenden.
- Immer vorher in einen String umwandeln:
  ```tsx
  <pre>{value !== undefined && value !== null ? String(value) : ''}</pre>
  ```
  oder
  ```tsx
  <pre>{typeof value === 'string' ? value : JSON.stringify(value)}</pre>
  ```

#### 2. Type Assertion/Type Guard
- Bei Zugriff auf Properties von `unknown` immer ein Interface und Type Assertion/Type Guard nutzen:
  ```ts
  interface MyType { foo: string }
  const val = obj as MyType;
  ```

#### 3. Fehlerobjekte im catch-Block
- Wenn das Fehlerobjekt nicht verwendet wird: `catch { ... }` statt `catch (error) { ... }`.

### Next.js 13+ App Router Regeln

#### Route Handler Parameter
In Next.js 13+ App Router müssen dynamische Route-Parameter IMMER awaited werden:

```typescript
// ❌ FALSCH
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const id = params.id; // FEHLER!
}

// ✅ RICHTIG
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params; // Params müssen awaited werden!
}
```

#### API Route Pattern
Alle API Routes sollten diesem Pattern folgen:
1. Params als Promise typisieren: `{ params: Promise<{ paramName: string }> }`
2. Params awaiten: `const { paramName } = await params;`
3. Authentifizierung prüfen
4. Request-Body parsen (wenn nötig)
5. Business-Logik ausführen
6. Response zurückgeben

#### Sicherheitsregeln
1. NIEMALS sensible Daten (Tokens, Secrets) an den Client senden
2. Client Secrets immer maskieren: `clientSecret: secret ? '********' : undefined`
3. Token-Status statt Token-Werte zurückgeben

#### Projekt-spezifische Regeln
- LibraryService.getInstance() für Datenbankzugriffe verwenden
- Clerk für Authentifizierung (auth() und currentUser())
- MongoDB für Datenpersistierung
- Immer User-Email statt User-ID verwenden
