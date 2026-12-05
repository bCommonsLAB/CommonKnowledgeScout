# Lokale Modelle testen (Tests A und C)

Misst, wie gut lokale Modelle in Ollama zwei Kernaufgaben von KnowledgeScout
erledigen, verglichen mit dem heutigen Weg über den Secretary Service:

- **Test A, Template-Transformation:** derselbe Prompt wie im Secretary, Ergebnis
  Feld für Feld gegen die gespeicherte Transformation.
- **Test C, Chatten:** Suche mit einem lokalen Einbettungsmodell und Antworten mit
  einem lokalen Sprachmodell, geprüft mit dem Golden-Set der Library.

Am Produktionscode ändern die Tests nichts. Jeder Test läuft in zwei Schritten:

| Schritt | braucht | schreibt |
|---|---|---|
| 1. Stichprobe ziehen (`a-stichprobe.ts`, `c-stichprobe.ts`) | MongoDB wie `pnpm dev` (`.env`); für die Referenz in C den Secretary | eine JSON-Datei mit Inhalten der Library |
| 2. Lauf (`a-lauf.ts`, `c-lauf.ts`) | nur Ollama, kein Netz | Bericht (`.md`) und Rohdaten (`.json`) |

Alles landet in `lokal-modelle-laeufe/` (gitignoriert). Die Dateien enthalten
Texte der Library: nicht weitergeben, nicht einchecken.

## Vorbereitung

```powershell
ollama pull bge-m3        # Einbettung, ca. 1,2 GB, 1024 Dimensionen, mehrsprachig
ollama pull qwen3:4b      # Sprachmodell, klein
ollama pull gemma3:4b     # Sprachmodell, klein
ollama pull qwen3:8b      # Sprachmodell, mittel (bei 8 GB knapp)
ollama list
```

Die Namen sind Vorschläge; jedes andere Modell aus `ollama list` geht genauso.
Neuere Modelle (z. B. Qwen 3.5) stehen in der Ollama-Bibliothek unter eigenen Namen.

Für längere Kontextfenster bei 8 GB hilft es, Ollama mit diesen Variablen zu starten
(Ollama danach neu starten):

```powershell
setx OLLAMA_FLASH_ATTENTION 1
setx OLLAMA_KV_CACHE_TYPE q8_0
```

**Während eines Laufs `ollama ps` ansehen.** Steht dort nicht `100% GPU`, passt das
Modell mit diesem Kontextfenster nicht in die Grafikkarte und läuft teilweise auf der
CPU. Die Zeiten sind dann deutlich schlechter; das gehört als Befund ins Ergebnis.

## Test A: Template-Transformation

```powershell
# 1. Stichprobe: 5 zufällige Quellen mit Transkript und Transformation dieser Vorlage
pnpm tsx scripts/lokal-modelle/a-stichprobe.ts --libraryId=<id> --userEmail=<owner> --vorlage=<vorlagenname> --anzahl=5

# 2. Lauf mit mehreren Modellen
pnpm tsx scripts/lokal-modelle/a-lauf.ts --stichprobe=lokal-modelle-laeufe/a-stichprobe-<zeit>.json --modelle=qwen3:4b,gemma3:4b,qwen3:8b --kontext=16384
```

Optionen für den Lauf:

- `--kontext`: Kontextfenster in Token. Vorgabe 16384; für 8- bis 9-Mrd.-Modelle bei 8 GB eher 8192.
- `--reserve`: Platz für die Antwort. Vorgabe 2048.
- `--format=json`: nur JSON-Modus wie der Secretary. Ohne die Option bekommt das Modell zusätzlich das Feldschema.
- `--denken=aus`: schaltet den Denkmodus ab (Qwen3), sonst denkt das Modell vor jeder Antwort.
- `--quellen=<id,id>` statt `--anzahl` im ersten Schritt: bestimmte Quellen.

Texte, die nicht ins Kontextfenster passen, werden nicht geschickt und stehen als
„zu lang" im Bericht. Das ist selbst ein Befund: Bei 8 GB passt ein langes Transkript
nicht in einem Stück.

## Test C: Chatten

Braucht ein Golden-Set der Library (wie für `scripts/golden-set-run.ts`).

```powershell
# 1. Abschnitte, Golden-Set und Referenz-Suche (Frage-Vektoren über den Secretary)
pnpm tsx scripts/lokal-modelle/c-stichprobe.ts --libraryId=<id> --userEmail=<owner> --set=<golden-set.json>

# 2a. Nur die Suche: findet bge-m3 dieselben Dokumente wie das Modell der Library?
pnpm tsx scripts/lokal-modelle/c-lauf.ts --stichprobe=lokal-modelle-laeufe/c-stichprobe-<zeit>.json --einbettung=bge-m3

# 2b. Suche und Antworten
pnpm tsx scripts/lokal-modelle/c-lauf.ts --stichprobe=lokal-modelle-laeufe/c-stichprobe-<zeit>.json --einbettung=bge-m3 --modelle=qwen3:4b,gemma3:4b --kontext=8192
```

- Beim ersten Lauf werden alle Abschnitte eingebettet. Die Dauer steht im Bericht,
  hochgerechnet auf 10.000 Abschnitte. Weitere Läufe holen die Vektoren aus dem
  Zwischenspeicher.
- `--ohneReferenz` im ersten Schritt, wenn der Secretary nicht erreichbar ist; dann
  fehlt im Bericht die Vergleichsspalte.
- `--nur=<frage-id,…>` fährt nur einzelne Fragen.
- `--antwortlaenge=kurz|mittel|ausführlich` (Vorgabe wie in der App: ausführlich).
- Die App legt dem Modell bis zu 180.000 Zeichen Quellen vor. Lokal passen nur so viele
  Abschnitte in den Prompt, wie das Kontextfenster erlaubt; der Bericht nennt die Zahl
  je Frage.

Zum Vergleich mit dem Cloud-Modell dasselbe Golden-Set mit
`scripts/golden-set-run.ts` fahren; die Golden-Set-Tabelle ist gleich aufgebaut.

## Lesart der Berichte

- **Test A:**
  - **Abdeckung:** Felder, die die Referenz füllt und das lokale Modell auch.
  - **Kurze Felder gleich:** Klassifizierung, Datum, Titel wortgleich.
  - **Listen-Nähe:** Überschneidung der Schlagworte.
  - **Text-Nähe:** gemeinsame Wörter. Sie sagt nichts über Stil oder Richtigkeit; dafür
    stehen die Felder je Quelle nebeneinander.
- **Test C:**
  - **Suche:** Anteil der erwarteten Dokumente unter den besten 10, 20 oder 40 Abschnitten.
  - **Antworten:** die deterministische Golden-Set-Prüfung (zitierte Dokumente,
    Pflicht-Labels, Verbotslisten), ohne Richter-Modell.
- Die erste Antwort eines Modells enthält die Ladezeit. Sie steht getrennt als
  „erstes Laden".
