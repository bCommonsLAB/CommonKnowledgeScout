# Souverän by design, not by trust — Gegenprüfung

Stand 05.12.2026. Gegenprüfung (Devil's Advocate) zum Ziel des Owners:
**KnowledgeScout souverän, lokal und in der Cloud, Offline First.** Bezug:
[ADR 0015](../adr/0015-datei-ist-die-wahrheit.md),
[ADR 0016](../adr/0016-co-creators-eigener-speicherzugang-waehlbar.md),
Plan [`library-lebenszyklus`](../plans/geplant/library-lebenszyklus.plan.md).

**Maßstab:** „Souverän by design“ heißt: Eine Library und eine Instanz
funktionieren **nachweisbar** ohne einen bestimmten Anbieter, den man nicht
selbst ersetzen kann. „By trust“ heißt: Es funktioniert, solange man einem
Anbieter vertraut. Jede Abhängigkeit unten ist danach eingestuft.

## 1. Bestand: Abhängigkeiten heute

| Abhängigkeit | Wofür | Anbieter | Ersetzbar heute? |
|---|---|---|---|
| Clerk | Anmeldung (Server) | US-Dienst | nur im Desktop (`KS_AUTH_MODE=lokal`, O1) |
| Azure Blob | Medien (Server) | US-Konzern, EU-Region möglich | ja, `KS_MEDIA_MODE=lokal` (O2) |
| OneDrive | Library-Ordner | US-Konzern | ja, Nextcloud oder lokal |
| MongoDB | Datenbank (Server) | SSPL-Lizenz, nicht OSI-Open-Source | geplant: PGlite (Desktop), E12 |
| OpenRouter | Sprachmodelle | US-Router | Modell wählbar, Router nicht |
| Voyage / OpenAI Embeddings | Vektorsuche (`voyage-3-large`, `text-embedding-3-large`) | US, proprietär | **nein** |
| Mistral OCR | PDF-Texterkennung | EU | über Secretary |
| Secretary-Dienst | Transkription, OCR, Transformation | eigener Dienst | selbst betreibbar? zu prüfen |
| Claude über MCP | Arbeiten über die Brücke | US | MCP ist offen, jeder MCP-Client geht |
| GitHub, electron-updater | Code, Desktop-Updates | US | Spiegel möglich |
| Mailjet | Mails (bereits Abhängigkeit) | EU | ja |

Lizenz: Code AGPL-3.0-only, gut. `next-auth` steht bereits in den
Abhängigkeiten, wird aber nicht benutzt.

## 2. Schwachstellen

### S1 — Die Wahrheit liegt beim Speicher-Anbieter
„Die Datei ist die Wahrheit“ verschiebt die Souveränitätsfrage auf den
Ordner. Liegt er in OneDrive, liegt die Wahrheit bei Microsoft (US-Recht,
CLOUD Act). **Forderung:** Nextcloud und lokaler Ordner sind gleichwertig,
nicht Ausweichlösung. Jede Funktion muss ohne OneDrive gehen. OneDrive bleibt
erlaubt, ist aber kein Standard.

### S2 — Embeddings binden an einen US-Anbieter (kritisch)
Die Vektoren kommen von Voyage bzw. OpenAI. Auch wenn sie als Datei im Ordner
liegen (E10), braucht **jede Suchanfrage** einen Vektor vom selben Modell.
Folgen:
- Offline gibt es keine Vektorsuche; UC7 „lokal stöbern und fragen“ geht
  nicht offline.
- Die Embedding-Dateien taugen nur mit diesem Anbieter; fällt er weg oder
  ändert er das Modell, sind sie wertlos.
**Forderung:** Ein **offenes Embedding-Modell** (offene Gewichte, lokal auf
Desktop und Server lauffähig, mehrsprachig) als Standard. Proprietäre Modelle
nur als Wahl je Library. Ohne das ist „Offline First“ für die Suche nicht
glaubwürdig. → E19

### S3 — Antworten und Erschließen brauchen das Netz
E2 sagt es offen: Fragen beantworten braucht ein Sprachmodell übers Netz,
heute über OpenRouter (US). Erschließen braucht den Secretary-Dienst.
**Forderung:** Ehrlich definieren, was „Offline First“ umfasst (Lesen,
Stöbern, Suchen, Bearbeiten), und für den Rest einen souveränen Weg:
Sprachmodell-Anbieter je Library wählbar, darunter ein EU-Anbieter direkt
(ohne US-Router) und ein lokales Modell auf dem Desktop. Secretary muss als
eigener Dienst selbst betreibbar und dokumentiert sein. → E20

### S4 — Clerk ist die Identität im Raum Us
ADR 0016 hat Clerk gerade als „einzige Anmeldung“ festgeschrieben. Das ist
bequem, aber „by trust“. Belege, dass es anders geht:
- **NatureScout** (bCommonsLAB) ist von Clerk auf **Auth.js** umgezogen:
  selbst betrieben, Benutzer in der eigenen Datenbank, Anmeldung per Passwort,
  6-stelligem Mail-Code und Einladungs-Token, Mails über Mailjet (EU).
  Kein externer Identitätsanbieter.
- KnowledgeScout hat seit O1 eine Auth-Schicht (`src/lib/auth`) mit
  austauschbarem Modus; Clerk steckt nur in 5 Dateien plus einer Route.
**Vorsicht beim Übernehmen:** NatureScout nutzt Auth.js v4, und dort steht
`secret: process.env.NEXTAUTH_SECRET || 'temporary-secret-for-development-only'`
— ein stiller Fallback auf ein bekanntes Geheimnis. Fehlt die Variable in
Produktion, sind Sitzungen fälschbar. Das darf so nicht mitkommen (und sollte
in NatureScout behoben werden).
**Forderung:** KnowledgeScout spricht für die Anmeldung einen Standard
(OpenID Connect) oder einen eigenen Modus, nie anbieterspezifische APIs
außerhalb `src/lib/auth`. Ziel offen halten: Modus `selbst` nach dem Muster
NatureScout, optional OIDC gegen einen europäischen oder selbst betriebenen
Anbieter (z. B. Nextcloud als OIDC-Anbieter, was zu ADR 0016 passt). → E18

### S5 — MongoDB ist nicht Open Source im strengen Sinn
Der Server bleibt nach E12 vorerst auf MongoDB (SSPL). Für eine
Open-Source-Anwendung ist das angreifbar, und gehostetes MongoDB läuft oft
bei US-Anbietern. ADR 0015 macht den Wechsel billig (Neuaufbau aus dem
Ordner). **Forderung:** E12 nicht unbefristet offen lassen; spätestens mit
Stufe 3 entscheiden. Bis dahin: selbst betriebenes MongoDB, kein Atlas als
Voraussetzung.

### S6 — Dateiformate müssen offen beschrieben sein
Ist die Datei die Wahrheit, aber nur KnowledgeScout kann sie lesen, ist das
Bindung über das Format. Markdown mit flachem Frontmatter ist gut.
**Forderung:** `library.json`, Embedding-Dateien und Personen-Dateien
bekommen eine **veröffentlichte Spezifikation mit Versionsfeld** (im Repo,
Contract). Eine fremde Software muss sie lesen können. → Teil von Stufe 1

### S7 — Wer den Server betreibt, kommt an die Ordner
Die Web-Instanz hält Speicher-Zugänge (Owner, bei ADR 0016 `eigen` auch
Co-Creators). Der Betreiber kann damit Ordner lesen. Das ist „by trust“.
**Forderung:** Zugänge so eng wie möglich (nur der Library-Ordner, nicht das
ganze Laufwerk), sichtbar und widerrufbar; die eigene Instanz muss für
Dritte in kurzer Zeit aufsetzbar sein (Docker, Doku, keine fest verdrahteten
bCommonsLAB-Adressen). Wer dem Betreiber nicht traut, betreibt selbst oder
bleibt im Raum Me/We.

### S8 — Inhalte im geteilten Ordner sind Klartext
Im Raum We liegen Twins, Embeddings und Personen-Dateien unverschlüsselt beim
Speicher-Anbieter. Mit Nextcloud im eigenen Haus ist das tragbar, mit
OneDrive nicht souverän. **Forderung:** Bedrohungsmodell je Raum aufschreiben;
Verschlüsselung (z. B. Nextcloud Ende-zu-Ende) als spätere Option nicht
verbauen.

### S9 — Urheberschaft in Dateien ist nur behauptet
`erstellt_von` in einer Datei kann jede Person mit Schreibzugang setzen. Im
Raum We gibt es keine Instanz, die prüft. **Forderung:** für den Anfang
akzeptieren und so benennen; signierte Artefakte als spätere Stufe offen
halten.

### S10 — Updates und Brücke
Desktop-Updates kommen über GitHub. Ein kompromittiertes Update trifft alle
Geräte. **Forderung:** signierte Builds, Update abschaltbar. Die Brücke
(UC10) darf nichts Claude-Spezifisches voraussetzen; jedes MCP-fähige
Programm, auch mit lokalem Modell, muss sie nutzen können.

## 3. Nachweis statt Versprechen

„By design“ braucht einen Beleg, der bei jeder Änderung läuft:

**Souveränitäts-Probe (CI):** Eine Instanz startet mit
`KS_AUTH_MODE` ohne Clerk, `KS_MEDIA_MODE=lokal`, einem lokalen
Library-Ordner, PGlite, einem offenen Embedding-Modell und ohne jede
Variable eines US-Dienstes; sie baut eine Beispiel-Library aus dem Ordner
auf und beantwortet eine Suche. Bricht die Probe, ist eine neue Bindung
entstanden. Die Probe wächst mit den Stufen: zuerst nur Aufbau aus dem
Ordner (Stufe 2), dann Suche (mit E19), dann Antworten mit lokalem Modell.

## 4. Was das für den Plan heißt

- Entscheide E18–E21 im Plan `library-lebenszyklus` (Abschnitt 8),
  getroffen am 05.12.2026: Anmeldung selbst betrieben (E18); Embeddings je
  Library wählbar, mehrere Sätze mit Kopf nebeneinander (E19, löst S2 ohne
  Zwang zu einem Modell); Offline-Versprechen von KnowledgeScout mit
  sichtbarer Volltextsuche (E20); Probe ab Stufe 2 (E21).
- S3 wird geteilt: Was KnowledgeScout verspricht, steht in E20; was der
  Secretary-Dienst leistet, wird in eigener Sitzung behandelt.
- Die Souveränitäts-Probe wird Teil von Stufe 2.
- ADR 0016 bleibt, Clerk ist dort aber „vorerst“; die Anmeldung bleibt
  austauschbar (E18).
