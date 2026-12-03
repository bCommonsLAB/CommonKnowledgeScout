# File-Preview: Tab-Architektur

> Wo die Tabs der Datei-Vorschau leben — nach dem Welle-3-II-Refactor. Diese
> Notiz verhindert das haeufige Missverstaendnis, Tabs wuerden in
> `file-preview.tsx` gerendert.

## Regel

**Die View-Komponenten besitzen ihr eigenes Tab-Rendering.** Jede
`src/components/library/file-preview/views/*-view.tsx` rendert ihre eigenen
`<Tabs>/<TabsList>/<TabsTrigger>/<TabsContent>` (Shadcn). Die Eltern-Komponente
`src/components/library/file-preview.tsx` rendert **keine** Tabs selbst — sie
haelt nur den aktiven Tab-State (`infoTab`) und reicht ihn ueber die
`PreviewViewProps` an die jeweilige View durch.

```
file-preview.tsx (PreviewContent)
  ├─ useState<PreviewInfoTab>("original")   ← State lebt hier
  └─ <ImageView … infoTab setInfoTab />     ← View rendert die Tabs
        └─ <Tabs value={infoTab} …>
             <TabsList> … <TabsTrigger value="diva-info"> …
             <TabsContent value="diva-info"> …
```

## Einen neuen Tab hinzufuegen

1. **Union erweitern**: `PreviewInfoTab` in
   `src/components/library/file-preview/views/view-props.ts`.
2. **Inline-Union angleichen**: den `useState`-Typ in `file-preview.tsx`
   (`PreviewContent`) — er muss zu `PreviewInfoTab` kompatibel bleiben, sonst
   passt die `setInfoTab`-Signatur in `PreviewViewProps` nicht.
3. **Tab im passenden View einhaengen**: `TabsTrigger` + `TabsContent` in der
   zustaendigen `*-view.tsx` (z. B. Bilder → `image-view.tsx`,
   nicht in `file-preview.tsx`).
4. Optional: Sichtbarkeit konditional (Beispiel: der `diva-info`-Tab erscheint
   nur bei gesetztem Library-Flag **und** einem Treffer).

## Referenz

- DIVA-Info-Tab: `image-view.tsx` (Trigger + `TabsContent`), Daten via
  `use-diva-supplier-data.ts`, Inhalt in `views/diva-supplier-data-view.tsx`.
- Korrektur-Tab (P3b, nur Audio mit Transkript): `audio-view.tsx` (Trigger +
  `TabsContent value="correction"`), Inhalt in `views/audio-correction/`
  (`audio-correction-tab.tsx`, Listen, Begleitquellen, Hook
  `use-audio-correction.ts`). Routen: `api/library/[libraryId]/transcript-correction`
  (GET Zustand, POST Schreiben) und `…/suggest` (Secretary P2). Kern in
  `src/lib/transkript-korrektur/`, gemeinsam mit der Bruecke
  `transkript_korrigieren`. „ueberholt" im Reiter Transformation wird aus
  `revised_at` gegen den Stand der Transformation abgeleitet, kein Feld.
- Unter-Reiter „Uebersetzungen" (28.11.2026): KEIN Tab der Datei-Vorschau, sondern
  ein Unter-Reiter der Transformation in `job-report-tab.tsx` (neben Kapitel und
  Medien), sichtbar im Modus `metaOnly`. Inhalt in
  `job-report-tab/translations/` (`translations-tab.tsx`, Sprachleiste, Zeile,
  Status-Zeichen), Hook `use-doc-translations.ts`. Route:
  `api/library/[libraryId]/doc-translations` (GET Zustand; POST `save`, `discard`,
  `keep`, `retranslate`). Kern in `src/lib/doc-translations/`: Der Seitentext wird
  je Abschnitt gezeigt (Sektions-Bloecke, sonst Ueberschriften der Ebene 1 und 2).
  Hand-Korrekturen liegen in `docMetaJson.translationOverrides.<locale>`, getrennt
  von der maschinellen Fassung (`translationMachine`), und werden vom Job
  `phase-translations` nach jedem Neu-Uebersetzen wieder eingesetzt; beim
  Neu-Einlesen bleiben sie erhalten. „ueberholt" wird aus dem Fingerabdruck des
  Originals (`translationSource`) abgeleitet, kein gespeicherter Status.
  Story-Vorschau (03.12.2026): Sprachumschalter `story-preview-language-bar.tsx`
  ueber der Vorschau; mit gewaehlter Sprache setzt `doc-translations/preview.ts`
  die wirksamen Uebersetzungen ein (Fehlendes bleibt im Original und wird
  genannt). „Korrigieren" springt per `TranslationFocus` in den Unter-Reiter und
  oeffnet die Zeile. Bruecke: `uebersetzungen_lesen`, `uebersetzung_korrigieren`
  (`src/lib/mcp/tools-uebersetzung-korrigieren.ts`), derselbe Dienst.
- Reset-Verhalten: `PreviewContent` setzt `infoTab` bei `item.id`-Wechsel zurueck
  auf `"original"` — verschwindende Tabs bleiben so nicht „haengen".
