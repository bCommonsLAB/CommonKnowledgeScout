# Geplante Pläne

Pläne, die gewollt sind, aber keinen Termin haben. Niemand arbeitet daran,
bis der Owner sie in ein Vorhaben holt (siehe [`docs/STAND.md`](../../STAND.md)).

Der Unterschied zu [`../`](../) (aktiv) und [`../archiv/`](../archiv/)
(erledigt oder gegenstandslos): hier liegt, was noch kommt. Ein Plan wandert
von hier nach `docs/plans/`, sobald ein Vorhaben ihn aufnimmt.

| Plan | Warum geplant, nicht aktiv | Seit |
|---|---|---|
| `audio-namensraum-und-diarisierung_c4f81a37` | Owner-Entscheidung 2026-09-09: Sprecher-Erkennung wird später umgesetzt; kein Vorhaben braucht sie jetzt. Der Plan ist vollständig und die Marker stimmen (0 von 10). | 2026-09-09 |
| `veranstaltungen-ueber-die-bruecke` | Konzept-Entwurf aus der Journalistenschulung (P3a bis P4): sieben Werkzeug-Wellen für die MCP-Brücke plus Skill als Drehbuch, damit ein Agent Ordner mit Audio, PDF, Video und Bildern bis zur Veröffentlichung begleitet. Ausführliche Fassung gehört ins Archiv. P3b (#357) ist gemergt; seit 08.10. vier Wellen (B, E, G, H), **Wellen B, E, G, H am 08.10. gebaut** (2.42.0 zwei Audio-Wege sichtbar und P3a/P6-Optionen; 2.43.0 Sammeldateien anlegen/prüfen, Abhängige über `compositeSources`; 2.44.0 `artefakt_lesen`; Skill `veranstaltung-aufbereiten`) in der gemeinsamen Reihenfolge mit `bruecke-library-betrieb`, Prüfschritt des Menschen bleibt in der KS-Oberfläche; wartet auf den Heartbeat-Prüffall und darauf, dass der Owner es in ein Vorhaben holt. | 2026-10-08 |
| `zusammenarbeit-in-stufen` | ADR 0011 (akzeptiert 16.10.): Co-Creators mit geliehenem Speicherzugang, Urheberschaft am Artefakt, Voreinstellungen Lesen/Eigenes/Mitgestalten, Commons. Owner-Entscheid: **Umsetzung ab 23.10.2026**; löst A4 des Speicher-Plans ab. | 2026-10-16 |
| `bruecke-library-betrieb` | Abgeleitet aus dem Live-Test der Status-Modalität (07./08.10.2026): fünf wiederkehrende Use Cases (Konfigurieren, Messen, Index nachziehen, Bestand prüfen, Läufe bilanzieren) als Brücken-Werkzeuge; seit 08.10. Wellen A bis H nach Allgemeinheit sortiert, gemeinsam mit `veranstaltungen-ueber-die-bruecke`, Entscheidungen Zaun gemeinsam und Abhängigkeit im Twin-Dokument getroffen. **Wellen A, C, D, F am 08.10. gebaut** (2.38.0–2.41.0, Konzept `docs/concepts/mcp-library-betrieb.md`); offen ist der Live-Nachweis über die Brücke. Bleibt hier, bis der Owner den Nachweis geführt hat. | 2026-10-08 |
| `sitzungen-sichten-und-befunde` | Konzept vom 08.11.2026 aus den Altbestands-Läufen der Sitzungsbelege: Chronik `Organisation/SITZUNGEN.md` und Block „Sitzungen" je Bericht als erzeugte Sichten statt handgepflegter Kopien (S1), Sitzungs-Befunde im Abdeckungsscan (S2), Skill kürzen (S3). Owner-Entscheide E1–E4 am 08.11. getroffen, **S1 am 08.11. gebaut** (2.67.0); S2/S3 warten auf die Live-Abnahme von S1 und einen Platz in einem Vorhaben | 2026-11-08 |
| `verbrauch-der-erschliessung` | Kosten einer Library in drei Arten: Erstellen, Befragen, Datenhaltung. Plan über beide Repos (K0 Aufbewahrung bis K7 Sichten), mit Kostenbelegen und gekennzeichneter Hochrechnung des Altbestands. **K0 und K1 am 29.11. gemergt, K2 am 29.11. abgeschlossen** (Tabelle und Preis je Einheit in Abschnitt 3; offen ein Lauf der Bildanalyse); K3–K7 nicht begonnen. Offen: O3, O4, O6–O8. | 2026-11-29 |
