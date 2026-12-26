> „Wer hat Zugriff?“ – was die Seite zeigt, wem, und was sie nie behauptet
>
> **Gilt für:** `src/lib/library-access/zugriffe/**`, `src/app/api/libraries/[id]/zugriffe/**`, `src/components/library/zugriff/**`, `src/lib/repositories/library-zugriffsstand-repo.ts`, `src/lib/storage/zugriffe-fehler.ts`, `src/lib/storage/nextcloud/**`, `src/lib/storage/onedrive/{zugriffe,berechtigungen}.ts`, `packages/contracts/src/storage-zugriffe.ts`

# Zugriffe anzeigen

Die Seite `/library/zugriff` stellt nebeneinander, wer im Raum dabei ist und
wer den Ordner direkt im Speicher öffnen kann.

## §1 Fähigkeit `StorageZugriffe` (optional)

- `liesZugriffe()` antwortet `teilweise`, `nicht_moeglich` oder `fehler`, immer mit
  Grund. „Vollständig“ gibt es bewusst nicht: Gruppen, Links und die Verwaltung des
  Speichers bleiben unsichtbar.
- Aufrufer prüfen `supportsZugriffe(provider)`. Die Oberfläche fragt nie
  `library.type`; Speichername und Adresse zur Freigabe liefert der Provider.
- Gelesen werden nur Freigaben und Eigenschaften des Library-Ordners und die
  Freigaben seiner Elternordner, nie Inhalte (storage-contracts §11 bleibt). Nichts
  wird angelegt, geändert oder entzogen. Keine neuen Rechte beim Anbieter.
- Was der Provider nicht versteht, meldet er als Lücke `unbekannte_art`. Links
  liefern nur ihr Recht, nie Adresse oder Token.

## §2 Ein Fehler ist nie „alles passt“

- Grün nur, wenn die letzte Prüfung gelang, der Ordner dem verbundenen Konto gehört,
  es weder Lücken noch Gruppen oder Links gibt und jede Person zugeordnet ist.
- Nach einem Fehlversuch bleibt der alte Stand mit seinem Datum; ohne alten Stand
  sagt die Seite das klar.
- „kein Zugriff“ und „nur über diesen Raum“ stehen nur da, wenn das belegt ist,
  sonst „wissen wir nicht“.

## §3 Zuordnen

Nur bei genau gleicher E-Mail, die der Speicher selbst nennt. Nie nach Namen, nie nach
Anmeldenamen. Ohne Treffer: mit Adresse „nicht eingeladen“, ohne Adresse „nicht
zugeordnet“. Nie automatisch einladen oder entziehen.

## §4 Wer bekommt was (entscheidet der Server)

| | Owner | Co-Creators | alle anderen Rollen | Fremde |
|---|---|---|---|---|
| Namen nicht Eingeladener, Gruppen | ja | ja | nur die Anzahl | 401/404 |
| E-Mail nicht Eingeladener | ja | nein (auch nicht als Name) | nein | – |
| Kennungen des Speichers | nein | nein | nein | – |
| Prüfen (`POST`) | ja | ja | 403 | 401/404 |

## §5 Stand (`library_zugriffsstand`)

- Ein Dokument je Library, jede Prüfung ersetzt das vorige ganz. Gebunden an den
  Speicherort: Zieht die Library um, gilt der Stand nicht mehr.
- `deleteLibrary` löscht ihn mit.
- Nie in `library.json`, Export, Website, Embed, Protokoll oder Logs. Logs nennen
  Library-ID und Grund, keine Namen und keine Fehlertexte des Speichers.
- Geprüft wird auf Knopfdruck und beim Öffnen durch Owner oder Co-Creator, wenn der
  Stand älter als 24 Stunden ist (nach einem Fehlversuch frühestens nach 10
  Minuten). Kein Hintergrundlauf, keine Mails.

## §6 Entfernen

Kann jemand, der entfernt wird, den Ordner laut Stand weiter direkt öffnen, nennt der
Dialog das (`oeffnetOrdner`). Das Feld geht nur an Personen, die entfernen dürfen.

## Tests

`tests/unit/api/zugriffe-{route,stand}.test.ts` (Rollen an der Antwort),
`tests/unit/storage/{nextcloud,onedrive}-zugriffe.test.ts` (Nachbauten),
`tests/unit/components/library/zugriff-seite.test.tsx`.
