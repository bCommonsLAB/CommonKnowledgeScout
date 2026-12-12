/**
 * Kleines Buch nach dem Muster des Testfalls vom 12.12.2026 (Sammelband,
 * Inhaltsverzeichnis im Format „Autorin | Seite" mit umbrochenen Titeln,
 * gedruckte Seite = PDF-Seite − 1, Kolumnentitel auf jeder Folgeseite).
 * Erfundene Personen und Titel; nur die FORM ist dem Testfall nachgebildet.
 */
import type { VerzeichnisEintrag } from '@/lib/external-jobs/buch/buch-geruest'

function seite(nr: number, text: string): string {
  return `--- Seite ${nr} ---\n${text}\n`
}

const prosa = (satz: string, n = 6) => Array.from({ length: n }, () => satz).join(' ')

export const BUCH_TRANSKRIPT = [
  seite(1, 'Anna Beispiel (Hg.)\n\n# Das Gemeinsame\n\n# MUSTER DES TEILENS'),
  seite(2, 'Impressum\n\nDieses Werk erscheint unter CC BY-SA 3.0.\n\n![img-0.jpeg](https://blob.example/cc-logo.jpeg)\n\n1. Auflage 2015'),
  seite(3, '# Inhalt\n\nBerta Vorne | 3\n\nVorwort\n\nOUVERTÜRE | 4\n\n# KAPITEL I – BEGRÜNDEN\n\nCarl Muster | 5\n\nMit Mustern arbeiten.\n\nEine Einführung\n\n»Doras Gesetz« – Prinzipien\n\nfür gemeinsame Institutionen | 7'),
  seite(4, '# KAPITEL II – GESTALTEN\n\n## Langlebige Commons\n\nEmil Wald | 8\nDie Wälder im Tal.\nÜber Erinnerung\n\nFrida Fluss | 10\nWasser in eigener Verantwortung\n\nSachregister | 12'),
  seite(5, 'Vorwort\n\n' + prosa('Mit den Grundlagen der Commons beschäftigen wir uns seit Langem.')),
  seite(6, 'OUVERTÜRE\n\n' + prosa('Im Tal existiert seit Jahrhunderten ein System von Kanälen.')),
  seite(7, 'KAPITEL I – BEGRÜNDEN\n\nCarl Muster\n\n# Mit Mustern arbeiten. Eine Einführung\n\n' + prosa('Muster helfen, wiederkehrende Lösungen zu beschreiben.')),
  seite(8, 'Carl Muster – Mit Mustern arbeiten\n7\n\n' + prosa('Eine Mustersprache verbindet die Muster untereinander.')),
  seite(9, '# »Doras Gesetz« – Prinzipien für gemeinsame Institutionen\n\n' + prosa('Klar definierte Grenzen sind das erste Prinzip.')),
  seite(10, 'KAPITEL II – GESTALTEN\n\nLanglebige Commons\n\nEmil Wald\n\n# Die Wälder im Tal. Über Erinnerung\n\n' + prosa('Die Gemeinschaftswälder werden seit Generationen gemeinsam bewirtschaftet.')),
  seite(11, 'Emil Wald – Die Wälder im Tal\n10\n\n' + prosa('Erinnerung und Identität halten die Wälder zusammen.')),
  seite(12, 'Frida Fluss\n\n# Wasser in eigener Verantwortung\n\n' + prosa('Nach dem Wasserkrieg verwalten Nachbarschaften ihr Wasser selbst.')),
  seite(13, 'Sachregister\n\nAllmende 5, 7\nWasser 12'),
].join('\n')

/** Antwort, wie sie der Gerüst-Aufruf fuer dieses Verzeichnis liefern soll. */
export const VERZEICHNIS_ANTWORT: VerzeichnisEintrag[] = [
  { title: 'Vorwort', level: 1, page: 3, author: 'Berta Vorne', art: 'inhalt' },
  { title: 'OUVERTÜRE', level: 1, page: 4, author: '', art: 'inhalt' },
  { title: 'KAPITEL I – BEGRÜNDEN', level: 1, page: null, author: '', art: 'inhalt' },
  { title: 'Mit Mustern arbeiten. Eine Einführung', level: 2, page: 5, author: 'Carl Muster', art: 'inhalt' },
  { title: '»Doras Gesetz« – Prinzipien für gemeinsame Institutionen', level: 2, page: 7, author: '', art: 'inhalt' },
  { title: 'KAPITEL II – GESTALTEN', level: 1, page: null, author: '', art: 'inhalt' },
  { title: 'Langlebige Commons', level: 2, page: null, author: '', art: 'inhalt' },
  { title: 'Die Wälder im Tal. Über Erinnerung', level: 3, page: 8, author: 'Emil Wald', art: 'inhalt' },
  { title: 'Wasser in eigener Verantwortung', level: 3, page: 10, author: 'Frida Fluss', art: 'inhalt' },
  { title: 'Sachregister', level: 1, page: 12, author: '', art: 'apparat' },
]
