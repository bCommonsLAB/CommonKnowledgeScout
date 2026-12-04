# ADR 0013 — Library-Texte je Oberflächensprache

- **Status**: Vorgeschlagen (gebaut 04.12.2026, wartet auf Abnahme durch den Owner)
- **Datum**: 2026-12-04
- **Kontext**: Eine Library mit übersetzten Dokumenten zeigt bei französischer
  Oberfläche trotzdem englische Überschrift, Filter-Namen, Menüpunkt und
  Chat-Platzhalter. Diese Texte sind Einstellungen der Library, je Feld ein
  einziger String, und ließen sich bisher nur überschreiben, nicht übersetzen.

## Entscheidung

**Grundfassung bleibt, Fassungen liegen daneben.** Jede Textgruppe, die ein
Owner für Besucher einstellt, behält ihre bisherigen Felder als
Grundfassung. Daneben steht `localized`: je Oberflächensprache (`en`, `de`,
`it`, `fr`, `es`) ein Teilobjekt derselben Felder.

```jsonc
"gallery": {
  "headline": "Discover the sessions of COP31",
  "localized": { "fr": { "headline": "Découvrez les sessions de la COP31" } }
}
```

Gruppen und übersetzbare Felder (eine Liste: `LOCALIZED_FIELDS` in
`packages/contracts/src/localized-texts.ts`):

| Gruppe | Ort | Felder |
|---|---|---|
| `publicPublishing` | `publicPublishing.localized` | `publicName`, `description` |
| `gallery` | `publicPublishing.gallery.localized` | headline, subtitle, description, filterDescription, menuLabel, moreLinkLabel, itemLabel, itemLabelPlural |
| `story` | `publicPublishing.story.localized` | headline, subtitle, intro, topicsTitle, topicsIntro |
| `mitreden` | `publicPublishing.mitreden.localized` | headline, text, buttonLabel (`href` bleibt einsprachig) |
| `chat` | `chat.localized` | placeholder, maxCharsWarningMessage, footerText |
| `facet` | `chat.gallery.facets[].localized` | label |
| `facetValue` | `chat.gallery.facets[].werte[].localized` | label, bedeutung |
| `answerRuleSet` | `chat.antwortregelnVarianten.<name>.localized` | label, description |

**Ausspielung.** Gilt die nicht-leere Fassung der gewählten Sprache (Cookie
`locale`, sonst `Accept-Language`), sonst die Grundfassung (`pickLocalized`).
Das ist der Vertrag, kein stiller Rückfall: eine Library ohne Fassungen läuft
unverändert. Aufgelöst wird **auf dem Server** in den Routen, die Besuchern
Library-Daten liefern (`/api/public/libraries/[slug]`,
`/api/library/explore-by-slug/[slug]`, `/api/chat/[id]/config`,
`/api/chat/[id]/facets`); das Embed schickt seine Sprache als
`Accept-Language`. Die Einstellungen bekommen weiter die Rohform mit
`localized`, damit das Formular nichts überschreibt. Client-Komponenten, die
die Rohform aus dem eigenen Library-Atom lesen (TopNav, Galerie-Texte,
Mitreden-Band, Website, Story-Kopf), wählen mit derselben Funktion;
sie ist idempotent.

**Was gleich bleibt.** `metaKey` und `wert` einer Facette sind kanonisch:
Filter-Adressen, Mongo-Abfragen und Index ändern sich nicht. Übersetzt
werden nur Bezeichnung und Bedeutung. Ob ein Regelsatz als „Art der Antwort"
zur Wahl steht, entscheidet die Grundfassung seiner Bezeichnung.

**Schreibwege.** Unbekannte Sprache, unbekanntes Feld oder Nicht-Text wird
abgewiesen (`pruefeLocalized`, Zod `localizedSchema`). Brücke:
`veroeffentlichung_setzen` mit `fassungen` (nach Sprache gegliedert,
feldweise, `""` löscht eine Fassung), `konfiguration_setzen` mit
`chat.localized`, `localized` in `facetten` und in `bezeichnungen`. Formular
und Brücke teilen den Merge; ein Speichern ohne Fassungen lässt die
gespeicherten stehen.

## Verworfen

- **`{ en, de, … }` je Feld** (Feld wird Objekt): bricht jeden Leser, der
  heute einen String erwartet, und jede bestehende Library.
- **Auflösen nur im Client**: die anonymen Routen lieferten dann alle
  Sprachen aus, und jede Lesestelle müsste die Sprache kennen.
- **Eigene Übersetzungs-Collection**: zweite Quelle neben der
  Library-Konfiguration, Export und Kopie einer Library verlören die Fassungen.

## Folgen

- Eine Library lässt sich ganz übersetzen, ohne dass sich für Libraries
  ohne Fassungen etwas ändert.
- Die Galerie-Filter zeigen die Bezeichnung eines Wörterbuch-Werts (`label`)
  statt des rohen Werts — auch in der Grundsprache.
- Bearbeiten: ein eigener Bereich „Sprachfassungen" unter Einstellungen →
  Veröffentlichung (Route `api/libraries/[id]/text-fassungen`) zeigt je
  Sprache alle Texte mit Grundtext und Fassung; er ersetzt Fassungsfelder an
  jedem einzelnen Formularfeld (Veröffentlichung, Facetten-Editor), die
  dadurch unverändert bleiben und die Fassungen nur durchreichen.
- Übersetzen in einem Zug: Brücke `bibliothek_texte_uebersetzen` (vorhandene
  Fassungen bleiben ohne `ueberschreiben: true`, `probelauf` listet nur).
