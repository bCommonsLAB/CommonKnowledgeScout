# Datei-Kennungen messen (Z2, Büro-Mode)

Frage: Bekommt dieselbe Datei auf zwei Rechnern am selben NAS dieselbe
Kennung, und bleibt die Kennung stabil, wenn man Dateien umbenennt, verschiebt,
bearbeitet oder kopiert? Im Büro-Mode hängen die Twins an dieser Kennung
(siehe Zielbild Betriebsarten, Punkt Z2).

Die Werkzeuge **lesen nur**. Geschrieben wird allein die Ausgabedatei. Darin
steht kein Dateiname im Klartext, nur Hashes, die Dateiendung und die Zahlen,
aus denen die Kennung entsteht.

## Vorbereitung (auf jedem Rechner)

- Ein Checkout dieses Repos mit `pnpm install` (nur zum Ausführen der Skripte).
- Ein **Testordner** auf dem NAS mit etwa 20 echten Dateien (PDF, Markdown,
  Bild, eine leere Datei) und zwei Unterordnern, einer davon `ziel`. Nicht den
  echten Bestand nehmen, weil in Ablauf B Dateien geändert werden.
- Ein lokaler Ordner für die Messdateien, außerhalb des Testordners:

```powershell
New-Item -ItemType Directory -Force C:\temp\z2
```

Wichtig: Messungen nur machen, wenn niemand sonst im Testordner arbeitet.
Ist die Ausgabe mit `ACHTUNG ... abgeschnitten` markiert, die Messung mit
höherem `--max=` wiederholen (Vorgabe 5000 Dateien).

## A) Dieselben Dateien von Rechner 1 und Rechner 2

Auf Rechner 1 (Laufwerksbuchstabe und Ordner anpassen):

```powershell
pnpm tsx scripts/datei-kennungen-messen.ts --ordner="Z:\Testordner" --ausgabe="C:\temp\z2\rechner1.json" --label=rechner1
```

Auf Rechner 2, derselbe Ordner:

```powershell
pnpm tsx scripts/datei-kennungen-messen.ts --ordner="Z:\Testordner" --ausgabe="C:\temp\z2\rechner2.json" --label=rechner2
```

Die Datei `rechner2.json` nach `C:\temp\z2` auf Rechner 1 kopieren (Mail, USB,
gemeinsamer Ordner außerhalb des Testordners — sie enthält keine Namen). Dann
auf Rechner 1:

```powershell
pnpm tsx scripts/datei-kennungen-vergleichen.ts --links="C:\temp\z2\rechner1.json" --rechts="C:\temp\z2\rechner2.json"
```

## B) Auf Rechner 1: Umbenennen, Verschieben, Bearbeiten, Kopieren

Zuerst messen (die Dateinamen unten durch echte Namen aus dem Testordner ersetzen):

```powershell
pnpm tsx scripts/datei-kennungen-messen.ts --ordner="Z:\Testordner" --ausgabe="C:\temp\z2\b-vorher.json" --label=b-vorher
```

Umbenennen:

```powershell
Rename-Item "Z:\Testordner\a.pdf" "a-neu.pdf"
```

In einen anderen Ordner verschieben:

```powershell
Move-Item "Z:\Testordner\b.pdf" "Z:\Testordner\ziel\b.pdf"
```

Bearbeiten und speichern (hier als Text; zusätzlich eine Datei einmal mit dem
echten Programm öffnen, ändern und speichern, z. B. Word — manche Programme
speichern über eine Zwischendatei, das ändert die Datei-Nummer):

```powershell
Add-Content "Z:\Testordner\c.md" "neue Zeile"
```

Kopieren:

```powershell
Copy-Item "Z:\Testordner\d.pdf" "Z:\Testordner\d-kopie.pdf"
```

Wieder messen und vergleichen:

```powershell
pnpm tsx scripts/datei-kennungen-messen.ts --ordner="Z:\Testordner" --ausgabe="C:\temp\z2\b-nachher.json" --label=b-nachher
```

```powershell
pnpm tsx scripts/datei-kennungen-vergleichen.ts --links="C:\temp\z2\b-vorher.json" --rechts="C:\temp\z2\b-nachher.json"
```

## C) Dasselbe auf der lokalen Platte (Vergleich)

Den Testordner lokal kopieren, dann Ablauf B mit dem lokalen Pfad wiederholen:

```powershell
Copy-Item "Z:\Testordner" "C:\temp\z2-lokal" -Recurse
```

```powershell
pnpm tsx scripts/datei-kennungen-messen.ts --ordner="C:\temp\z2-lokal" --ausgabe="C:\temp\z2\c-vorher.json" --label=c-vorher
```

Dann dieselben Änderungen wie in B (mit `C:\temp\z2-lokal` statt `Z:\Testordner`),
und danach:

```powershell
pnpm tsx scripts/datei-kennungen-messen.ts --ordner="C:\temp\z2-lokal" --ausgabe="C:\temp\z2\c-nachher.json" --label=c-nachher
```

```powershell
pnpm tsx scripts/datei-kennungen-vergleichen.ts --links="C:\temp\z2\c-vorher.json" --rechts="C:\temp\z2\c-nachher.json"
```

## So liest man das Ergebnis

1. **A** ist bestanden, wenn die Zeile `ERGEBNIS` sagt, dass alle Einträge
   dieselbe Kennung haben. Gibt es „Andere Kennung", zeigt die Liste darunter,
   WELCHER Bestandteil abweicht (`inode`, `ctimeMs`, `mtimeMs` …) — meist ist
   es einer, und der erklärt, warum das NAS die Kennung je Rechner anders bildet.
2. **B** gegen **C** halten: Was auf der lokalen Platte schon die Kennung
   ändert (Umbenennen ändert sie immer, weil der Name eingeht), ist normal; nur
   was **auf dem NAS zusätzlich** abweicht, ist ein NAS-Problem. Unter „Umgezogen
   oder umbenannt" steht, ob die Datei trotz neuem Pfad wiedererkannt wurde und
   welcher Bestandteil ihre Kennung geändert hat.
3. `UNGEKLAERT`, `Fehler` und `abgeschnitten` sind keine Entwarnung, sondern
   offene Punkte: erst klären (Zugriffsrechte, `--max` erhöhen), dann bewerten.
