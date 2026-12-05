# ADR 0016 — Co-Creators: eigener Speicherzugang als wählbare Stufe je Library

- **Status**: Akzeptiert (Owner 05.12.2026), Umsetzung geplant (Wellen A1–A3)
- **Datum**: 2026-12-05
- **Entscheider**: Repo-Owner
- **Ergänzt**: [ADR 0011](0011-zusammenarbeit-in-stufen.md). ADR 0011 nennt die
  eigene Speicher-Verbindung je Mitglied „eine spätere, höhere Stufe“; dieses
  ADR legt sie fest. Der geliehene Zugang nach ADR 0011 bleibt gültig.
- **Plan**: [`plans/geplant/library-lebenszyklus.plan.md`](../plans/geplant/library-lebenszyklus.plan.md), Abschnitt 6a, UC15

## Kontext

Wer in der Web-Instanz mitgestalten soll, braucht heute zwei Dinge, die
nichts voneinander wissen: die Mitgliedschaft in der Instanz und die
Freigabe des Ordners im Speicher. Laufen die beiden auseinander, hat jemand
Rechte in der Instanz, aber keinen Ordner, oder umgekehrt. Der Owner hat
dafür erwogen, Clerk ganz durch die Anmeldung beim Speicher zu ersetzen, und
das dann eingegrenzt: Clerk bleibt für alle, die sich nur ausweisen müssen.

## Entscheidung

- **Clerk bleibt vorerst die einzige Anmeldung**, für alle Rollen (lesen,
  kommentieren, Sterne, mitgestalten). Sitzungen, Konten und verknüpfte
  Identitäten bleiben bei Clerk. Die Anmeldung bleibt hinter `src/lib/auth`
  austauschbar und wird durch eine selbst betriebene Anmeldung abgelöst
  (Modus `selbst` nach dem Muster NatureScout; Plan `library-lebenszyklus`,
  E18, Wellen L1–L2). Die Regeln dieses ADR gelten dann unverändert mit
  dem neuen Konto.
- **Je Library wählbar, wie Co-Creators in den Speicher schreiben:**
  - `geliehen` — mit dem Speicherzugang des Owners, sichtbar und bewusst
    (ADR 0011). Einzige Möglichkeit bei einem Ordner im Dateisystem des
    Servers, den man nicht teilen kann.
  - `eigen` — mit dem eigenen Speicher-Konto der Person (OneDrive, Nextcloud).
    Das Konto ist kein zweiter Login, sondern ein **Zugangsnachweis**, den die
    Person in ihrem Clerk-Konto verbindet.
- **Bei `eigen` gilt:** Mitgestalten = Einladung in der Instanz **und** ein
  eigenes Speicher-Konto, das den Ordner schreibend erreicht. Die
  Prüfstelle aus ADR 0011 prüft beides beim Annehmen der Einladung und bei
  schreibenden Zugriffen (Ergebnis kurz zwischengespeichert). Wird die
  Ordnerfreigabe entzogen, endet das Mitgestalten von selbst; Lesen und
  Kommentieren bleiben.
- Fehlt bei `eigen` der Nachweis, wird **nicht** still auf den geliehenen
  Zugang ausgewichen: Die Instanz sagt, was fehlt (no-silent-fallbacks).
- Urheberschaft am Artefakt (`erstellt_von`, `im_namen_von`) bleibt wie in
  ADR 0011; bei `eigen` entfällt `im_namen_von`.

## Begründung

- Bei `eigen` ist die Ordnerfreigabe die maßgebliche Hürde. Die Instanz prüft
  sie, statt sie nachzubilden; die zwei Hürden können nicht mehr
  auseinanderlaufen.
- Geschrieben wird mit dem Zugang der Person; der Speicher zeigt die richtige
  Urheberschaft.
- Clerk zu behalten spart eigene Sitzungen, ein eigenes Konten-Register und
  das Verknüpfen mehrerer Identitäten.
- `geliehen` bleibt nötig für Ordner ohne Freigabe-Funktion und für den
  niederschwelligen Einstieg, den ADR 0011 wollte.

## Konsequenzen

- Neues Feld je Library (Zugangsart der Co-Creators), nach
  `library-config-field`.
- Speicher-Verbindung je Person (nicht nur je Library); für Nextcloud über
  den Login-Flow v2 statt App-Passwort von Hand.
- Das Provider-Interface bekommt eine Prüfung „erreicht Ordner schreibend“.
- Hintergrund-Jobs laufen bei `eigen` mit dem Zugang der auslösenden Person
  (Refresh-Token nötig).
- Bestehende Co-Creators bleiben auf `geliehen`, bis der Owner eine Library
  umstellt; dann werden sie aufgefordert, ihr Konto zu verbinden.
- Desktop (Räume Me und We) ist nicht betroffen: kein Clerk; im Raum We ist
  die Ordnerfreigabe ohnehin die einzige Hürde (ADR 0015).
