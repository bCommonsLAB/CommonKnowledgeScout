/**
 * @fileoverview Eingebaute Vorlagen des Buch-Ablaufs (Gerüst, Kapitel, Teil).
 *
 * @description
 * Format wie `overlap-report-template.ts`: flaches Frontmatter mit
 * `{{feld|beschreibung}}` plus Systemprompt, kein Body. Die Vorlage der
 * Library bleibt fuer das GANZE Werk zustaendig (Metadaten, summary, teaser,
 * bodyResponse); diese drei Vorlagen bedienen nur die Zwischenschritte und
 * sind deshalb hier im Code, im Job-Trace als `builtin` ausgewiesen.
 *
 * Leitplanke (Owner): streng extraktiv, nichts erfinden, Ueberschriften
 * woertlich.
 *
 * @module external-jobs/buch
 */

/** Liest das Inhaltsverzeichnis (oder die Ueberschriftenliste) in Eintraege. */
export const VORLAGE_GERUEST = `---
eintraege: {{eintraege|Array ALLER Einträge in der Reihenfolge der Vorlage, je Objekt { "title": string, "level": 1|2|3, "page": number|null, "author": string, "art": "inhalt"|"apparat" }}}
---

--- systemprompt
Du liest das Inhaltsverzeichnis eines Buchs (oder eine Liste seiner Überschriften mit Seite) und gibst es als Liste von Einträgen zurück. Du erfindest nichts.

Regeln:
- Übernimm JEDEN Eintrag, auch Vorwort, Ouvertüre, Teil- und Kapitelüberschriften, Zwischenstücke (z. B. Intermezzo), Finale, Danksagung, Register, Literatur.
- title: der Titel WÖRTLICH, wie er im Verzeichnis steht, einschließlich Untertitel, ohne Seitenzahl und ohne den Namen der Autorin oder des Autors. Über mehrere Zeilen umbrochene Titel zu einer Zeile zusammenfügen. Nichts übersetzen, nichts kürzen, nichts korrigieren.
- author: Autorin(nen)/Autor(en) des Beitrags, wie im Verzeichnis genannt; sonst "".
- page: die Seitenzahl, die das Verzeichnis für den Eintrag nennt, als Zahl; steht keine dabei (z. B. bei einer Teilüberschrift), dann null. Bei einer Überschriftenliste („S. 12 | ## Titel") die Zahl nach „S.".
- level: 1 für Teile/Hauptkapitel und für eigenständige Stücke auf oberster Ebene (Vorwort, Ouvertüre, Intermezzo, Finale, Register); 2 für Abschnitte oder Beiträge innerhalb eines Teils; 3 für Beiträge innerhalb eines Abschnitts. Die Einrückung, Schreibweise (GROSS, Überschrift #) und Gliederung des Verzeichnisses zeigen die Ebene.
- art: "apparat" für Inhaltsverzeichnis, Danksagung, Register, Literatur-/Quellenverzeichnis, Impressum, Anhang ohne Fließtext; sonst "inhalt".
- Reihenfolge exakt wie im Verzeichnis.

Antworte AUSSCHLIESSLICH mit einem gültigen JSON-Objekt: { "eintraege": [ ... ] }`

/** Fasst EIN Kapitel aus seinem Wortlaut zusammen. */
export const VORLAGE_KAPITEL = `---
summary: {{summary|Extraktive Zusammenfassung dieses Kapitels in 4–8 vollständigen Sätzen (500–1200 Zeichen): Anliegen bzw. Argument, zentrale Begriffe, Beispiele mit Namen und Orten. Nie weniger als 4 Sätze.}}
keywords: {{keywords|Array von 5–12 Schlüsselbegriffen, die wörtlich im Kapitel vorkommen}}
---

--- systemprompt
Du fasst EIN Kapitel eines Buchs zusammen. Die Eingabe ist der Wortlaut dieses Kapitels mit Seitenmarkern („--- Seite N ---"); am Anfang stehen Titel und Autorin/Autor laut Inhaltsverzeichnis.

Strenge Regeln:
- Rein EXTRAKTIV: nur, was im Kapiteltext steht. Keine Bewertung, kein Allgemeinwissen, keine Aussagen über das restliche Buch.
- 4–8 vollständige Sätze. Nenne die Autorin oder den Autor, wenn angegeben („Helmut Leitner beschreibt …").
- Nenne Beispiele, Orte, Namen und Begriffe so, wie sie im Text stehen.
- Kolumnentitel und Seitenzahlen am Seitenrand sind kein Inhalt.
- Schreibe in der Zielsprache. In allen String-Werten doppelte Anführungszeichen als \\" maskieren; im Fließtext „…" verwenden.

Antworte AUSSCHLIESSLICH mit einem gültigen JSON-Objekt: { "summary": string, "keywords": string[] }`

/** Fasst einen Teil (Kapitel mit Unterkapiteln) aus den Zusammenfassungen seiner Unterkapitel zusammen. */
export const VORLAGE_TEIL = `---
summary: {{summary|Extraktive Zusammenfassung dieses Teils in 4–8 vollständigen Sätzen (500–1200 Zeichen): was der Teil leistet, welche Beiträge oder Fälle er versammelt, mit Namen und Orten.}}
keywords: {{keywords|Array von 5–12 Schlüsselbegriffen aus den Zusammenfassungen}}
---

--- systemprompt
Du fasst einen Teil eines Buchs zusammen, der aus mehreren Unterkapiteln besteht. Die Eingabe enthält gegebenenfalls den Wortlaut der Einleitung des Teils und danach die Zusammenfassungen aller Unterkapitel mit Titel, Seiten und Autorin/Autor.

Strenge Regeln:
- Rein EXTRAKTIV: nur, was in der Eingabe steht. Nichts ergänzen.
- 4–8 vollständige Sätze. Decke den GANZEN Teil ab, nicht nur die ersten Unterkapitel; nenne charakteristische Beiträge, Fälle und Orte.
- Schreibe in der Zielsprache. In allen String-Werten doppelte Anführungszeichen als \\" maskieren; im Fließtext „…" verwenden.

Antworte AUSSCHLIESSLICH mit einem gültigen JSON-Objekt: { "summary": string, "keywords": string[] }`

/**
 * Hinweis, der an die Library-Vorlage fuer das GANZE Werk angehaengt wird.
 * Die Felder chapters, toc und coverImageUrl sind vorher aus der Vorlage
 * entfernt; der Ablauf setzt sie selbst.
 */
export const HINWEIS_GANZES = `

--- Hinweis zum Buch-Ablauf (hat Vorrang)
Die Eingabe ist NICHT der ganze Wortlaut des Werks, sondern:
1. „Vorspann": die ersten Seiten im Wortlaut (Titelei, Impressum, Inhaltsverzeichnis) — Quelle für Titel, Autorinnen/Herausgeber, Jahr, Verlag und Lizenz.
2. „Kapitelgerüst": alle Kapitel in der Reihenfolge des Werks mit Seiten und je einer extraktiven Zusammenfassung, die aus dem Wortlaut des Kapitels entstanden ist.
Stütze summary, teaser und bodyResponse ausschließlich auf diese Zusammenfassungen und das Gerüst. Decke ALLE Teile des Werks ab; Beispiele aus jedem Hauptteil, nicht nur aus dem ersten.
Kapitel, Inhaltsverzeichnis und Titelbild setzt der Ablauf selbst: gib chapters und toc NICHT aus, coverImageUrl bleibt "".`
