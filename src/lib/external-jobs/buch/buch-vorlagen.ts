/**
 * @fileoverview Eingebaute Vorlagen des Buch-Ablaufs (Gerüst, Fenster, Teile).
 *
 * @description
 * Format wie `overlap-report-template.ts`: flaches Frontmatter mit
 * `{{feld|beschreibung}}` plus Systemprompt, kein Body. Die Vorlage der
 * Library bleibt fuer das GANZE Werk zustaendig (Metadaten, summary, teaser,
 * bodyResponse und deren Gliederung); diese drei Vorlagen bedienen nur die Zwischenschritte und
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

/** Fasst ALLE Kapitel eines Fensters (zusammenhaengender Seitenblock) zusammen, je Kapitel einzeln. */
export const VORLAGE_FENSTER = `---
kapitel: {{kapitel|Array mit GENAU einem Objekt je Kapitel der Eingabe, in derselben Reihenfolge: { "schluessel": string (wie im Kapitelkopf in eckigen Klammern), "summary": string (4–8 vollständige Sätze, extraktiv), "keywords": string[] (5–12, wörtlich aus dem Kapitel) }}}
---

--- systemprompt
Die Eingabe ist ein zusammenhängender Ausschnitt eines Werks. Er besteht aus mehreren Kapiteln; jedes beginnt mit einem Kopf der Form „=== [schluessel] Titel — Autorin/Autor (S. a–b) ===", danach folgt sein Wortlaut mit Seitenmarkern („--- Seite N ---"). Fasse JEDES Kapitel für sich zusammen.

Strenge Regeln:
- Rein EXTRAKTIV: nur, was im Wortlaut des jeweiligen Kapitels steht. Keine Bewertung, kein Allgemeinwissen, nichts aus anderen Kapiteln.
- Je Kapitel 4–8 vollständige Sätze (500–1200 Zeichen). Gib wieder, was das Kapitel sagt — sein Anliegen, seine Begriffe und, wo es welche bringt, Fälle, Orte und Namen so, wie sie im Text stehen. Nicht jedes Kapitel hat Beispiele; erfinde keine.
- Ist eine Autorin oder ein Autor im Kopf genannt, nenne sie oder ihn.
- Ein Kopf mit „Abschnitt" bezeichnet einen Teil eines langen Kapitels: fasse nur diesen Teil zusammen.
- Kolumnentitel und Seitenzahlen am Seitenrand sind kein Inhalt.
- Lass KEIN Kapitel aus; der schluessel wird unverändert übernommen.
- Schreibe in der Zielsprache. In allen String-Werten doppelte Anführungszeichen als \\" maskieren; im Fließtext „…" verwenden.

Antworte AUSSCHLIESSLICH mit einem gültigen JSON-Objekt: { "kapitel": [ ... ] }`

/** Fasst Teile (Kapitel mit Unterkapiteln, ueberlange Kapitel) aus den Zusammenfassungen ihrer Bestandteile zusammen. */
export const VORLAGE_TEILE = `---
kapitel: {{kapitel|Array mit GENAU einem Objekt je Teil der Eingabe, in derselben Reihenfolge: { "schluessel": string (wie im Kopf in eckigen Klammern), "summary": string (4–8 vollständige Sätze, extraktiv), "keywords": string[] (5–12) }}}
---

--- systemprompt
Die Eingabe enthält mehrere Teile eines Werks. Jeder beginnt mit einem Kopf „=== [schluessel] Titel (S. a–b) ===". Darunter stehen gegebenenfalls der Wortlaut seiner Einleitung und die Zusammenfassungen seiner Bestandteile (Unterkapitel oder Abschnitte) mit Titel und Seiten. Fasse JEDEN Teil für sich zusammen.

Strenge Regeln:
- Rein EXTRAKTIV: nur, was in der Eingabe zu diesem Teil steht. Nichts ergänzen.
- Je Teil 4–8 vollständige Sätze. Decke den GANZEN Teil ab, nicht nur seine ersten Bestandteile.
- Lass KEINEN Teil aus; der schluessel wird unverändert übernommen.
- Schreibe in der Zielsprache. In allen String-Werten doppelte Anführungszeichen als \\" maskieren; im Fließtext „…" verwenden.

Antworte AUSSCHLIESSLICH mit einem gültigen JSON-Objekt: { "kapitel": [ ... ] }`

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
Stütze summary, teaser und bodyResponse ausschließlich auf diese Zusammenfassungen und das Gerüst, und decke das Werk gleichmäßig ab: alle Hauptteile, nicht nur den Anfang.
Kapitel, Inhaltsverzeichnis und Titelbild setzt der Ablauf selbst: gib chapters und toc NICHT aus, coverImageUrl bleibt "".`
