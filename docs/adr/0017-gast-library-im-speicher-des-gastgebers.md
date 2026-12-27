# ADR 0017 — Gast-Library: eigene Library im Speicher eines Gastgebers

- **Status**: Akzeptiert (Owner 27.12.2026), gebaut (Fall 1)
- **Datum**: 2026-12-27
- **Entscheider**: Repo-Owner
- **Ergänzt**: [ADR 0011](0011-zusammenarbeit-in-stufen.md) (geliehener Zugang
  innerhalb einer Library) und [ADR 0016](0016-co-creators-eigener-speicherzugang-waehlbar.md)

## Kontext

Wer eine eigene Library anlegen wollte, brauchte bisher einen eigenen Speicher
und dafür ein App-Passwort. Für Schulungen und zum Ausprobieren ist das zu viel.
Eine Speicher-Verbindung gehört aber genau einem Konto, und eine Library durfte
nur die Verbindung ihres eigenen Kontos nutzen.

## Entscheidung

Beim Anlegen gibt es drei Fälle. Dieses ADR regelt den ersten; die anderen folgen.

| Fall | Dateien liegen | Zugang | Gastgeber wird informiert |
|---|---|---|---|
| 1 Gast | beim Gastgeber, eigener Ordner | der des Gastgebers | ja |
| 2 Gemeinsamer Ordner (geplant) | im geteilten Ordner | der des Gastgebers | ja |
| 3 Eigener Speicher (geplant: „Mit Nextcloud anmelden“) | im eigenen Speicher | der eigene | nein |

1. **Die Library gehört dem Gast.** Der Gastgeber hat in ihr keine Rolle.
2. **Der Gastgeber schaltet es einmal ein** und legt einen Ordner fest. Danach
   dürfen alle aktiven Co-Creators seiner Libraries Gast sein. Der Ordner darf
   in keiner seiner Libraries liegen; deren Mitglieder sähen sonst die Dateien.
   Darin hat **jede Person einen eigenen Ordner** (`gast_ordner`), ihre Libraries
   liegen darunter. Den Namen legt der Gastgeber fest, sonst gilt der Name der
   Person. Eine Änderung gilt für neue Libraries, Vorhandenes wird nicht verschoben.
3. **Informieren statt zustimmen.** Der Gastgeber bekommt eine Mail beim
   Anlegen, wenn Fremde etwas sehen können, wenn weitere Personen eingeladen
   werden (gesammelt, nur Anzahl und Rolle) und beim Löschen.
4. **Der Gastgeber kann beenden**, jederzeit und sofort wirksam. Dateien bleiben
   liegen, Veröffentlichtes bleibt sichtbar, der Gast bekommt eine Mail.
5. **Die Erlaubnis ist ein Vermerk auf dem Server** (`gast_vermerke`), nicht ein
   Feld der Library: genau eine Library, ein Owner, eine Verbindung, ein Ordner.
   Geprüft wird beim Speichern der Library und bei jedem Zugriff an EINER Stelle
   (`gastZugang`). Den Vermerk legt nur `legeGastLibraryAn` an.
6. **Der Gast sieht nie** Konto, Adresse oder Bezeichnung der Verbindung.
7. **Vorerst nur Nextcloud.** Bei OneDrive arbeitet auch der Browser mit den
   Zugangsdaten der Verbindung; die dürfen nicht zum Gast.

## Folgen

- Im Speicher steht als Bearbeiter der Gastgeber; er kann die Dateien sehen,
  ändern und löschen. Der Dialog sagt das vor dem Anlegen.
- Der Gastgeber ist ein eigener Datensatz (`art: 'konto'`). Ein anderer Träger
  oder eine Grenze (Anzahl, Laufzeit) lässt sich später ergänzen.
- Offen: Umziehen vom Gast-Ordner in den eigenen Speicher samt Dateien.
- Ohne MongoDB (Desktop-App) gibt es keine Gäste.
