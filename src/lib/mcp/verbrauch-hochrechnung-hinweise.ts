/**
 * @fileoverview Hinweise in der Antwort von `verbrauch_nachtragen`, Modus
 * `hochrechnen` (Welle K5). Reine Funktion: sagt in Saetzen, worauf die
 * Schaetzung beruht und wo sie groeber ist, als sie sein koennte.
 */

import type { HochrechnungErgebnis } from '@/lib/verbrauch/hochrechnung-lauf'

const liste = (zahlen: Partial<Record<string, number>>): string => Object.entries(zahlen).map(([schritt, n]) => `${schritt}: ${n}`).join(', ')

export function hochrechnungHinweise(vorschau: boolean, e: HochrechnungErgebnis): string[] {
  const hinweise: string[] = ['Alle Betraege sind Schaetzungen (herkunft hochgerechnet): in den Ansichten mit ≈, nie als Messwert.']
  if (vorschau) hinweise.push('Vorschau: nichts geschrieben.')
  if (e.stichprobe.eintraege === 0) {
    hinweise.push('Die Stichprobe ist leer: Auf der Plattform gibt es keinen gemessenen Lauf, also keinen Preis und keine Schaetzung. Erst modus "messwerte" fahren oder Laeufe messen.')
  } else {
    hinweise.push(`Stichprobe plattformweit: ${e.stichprobe.eintraege} gemessene Eintraege aus ${e.stichprobe.librariesMitMesswerten} von ${e.stichprobe.libraries} Libraries. Kurz nach Beginn der Messung ist sie klein — je Posten steht, worauf sein Preis beruht.`)
  }
  if (e.stichprobe.nichtGelesen > 0) hinweise.push(`${e.stichprobe.nichtGelesen} Libraries liessen sich nicht lesen und fehlen in der Stichprobe; der Lauf ist trotzdem gerechnet.`)
  if (e.stichprobe.abgeschnitten > 0) hinweise.push(`${e.stichprobe.abgeschnitten} Libraries haben mehr gemessene Eintraege als die Obergrenze; ihre Stichprobe ist unvollstaendig.`)

  // Preise je Zeichen: was einging, was nicht, und wo deshalb je Stueck gerechnet ist.
  const jeStueck = e.posten.filter((p) => p.rueckfall !== undefined && p.rueckfall !== null)
  if (jeStueck.length > 0) {
    hinweise.push(
      `Je Stueck statt je Zeichen bzw. (Aufnahme) je Sekunde gerechnet (${jeStueck.map((p) => `${p.schritt}: ${p.dokumente} wegen ${p.rueckfall}`).join(', ')}): ` +
      'Ein Preis je Stueck liegt bei langen und kurzen Dokumenten um ein Vielfaches daneben. rueckfallErklaerung am Posten nennt den Grund.',
    )
  }
  // Dauer der Aufnahmen: gespeichert, aus dem Transkript geschaetzt — oder gar nicht.
  const d = e.dauer
  if (e.bestand.dauerAusTranskript > 0 && d.sekundenJeZeichen !== null) {
    hinweise.push(
      `Bei ${e.bestand.dauerAusTranskript} Aufnahmen steht keine Dauer am Transkript: Sie ist aus der LAENGE DES TRANSKRIPTS geschaetzt (mengeAus: transkriptlaenge) — ` +
      `Zeichen mal ${d.sekundenJeZeichen.toFixed(4)} Sekunden je Zeichen, das Sprechtempo der Stichprobe (${d.stichprobe.jobs} gemessene Transkriptionen, ${Math.round(d.stichprobe.sekunden / 60)} Minuten, ${d.stichprobe.zeichen} Zeichen, ${d.stichprobe.libraries} Libraries). ` +
      'Pausen und Musik stehen nicht im Transkript: Die echte Dauer liegt dann HOEHER, Kosten und Energie ebenso.',
    )
  }
  const nichtGezaehlt = Object.values(d.nichtGezaehlt).reduce((s, n) => s + n, 0)
  if (nichtGezaehlt > 0) {
    hinweise.push(`Gemessene Transkriptionen, die NICHT in Sekunden je Zeichen eingehen (${liste(d.nichtGezaehlt)}): ohne Quell-Kennung, ohne zaehlbares Transkript am Twin, nicht vollstaendig gemessen (gescheitert oder aus dem Speicher) bzw. dieselbe Quelle noch einmal — je Quelle zaehlt ein Lauf.`)
  }
  if (e.preiseNichtBenutzt.length > 0) {
    hinweise.push(`${e.preiseNichtBenutzt.length} Preise sind gebildet, aber nicht benutzt: Ihre Stichprobe liegt unter ${e.umfang.mindestJobs} Jobs (preiseNichtBenutzt).`)
  }
  if (e.umfang.eintraegeOhneQuelle > 0) {
    hinweise.push(`${e.umfang.eintraegeOhneQuelle} gemessene Eintraege von Transformation und Einbettung tragen keine Quell-Kennung: Ihr Textumfang ist nicht zaehlbar, sie fehlen im Preis je Zeichen.`)
  }
  if (Object.keys(e.umfang.ohneUmfang).length > 0) {
    hinweise.push(`Gemessene Eintraege mit Quelle, aber ohne zaehlbaren Umfang (${liste(e.umfang.ohneUmfang)}): Transformation — der Twin traegt kein Transkript, oder es steht im alten Aufbau; Einbettung — keine Chunks im Index oder die Zaehlung lief ins Zeitlimit. Sie fehlen im Preis je Zeichen.`)
  }
  if (e.umfang.transkriptAlterAufbau > 0 || e.bestand.transkriptAlterAufbau > 0) {
    hinweise.push(`Transkripte im alten, nach Sprache geschluesselten Aufbau (Stichprobe: ${e.umfang.transkriptAlterAufbau} Jobs, Bestand: ${e.bestand.transkriptAlterAufbau} Quellen): Das Transkript ist da, seine Laenge wird in diesem Aufbau aber nicht gezaehlt — je Stueck gerechnet (rueckfall transkript_alter_aufbau).`)
  }
  if (e.umfang.ausgeschlossenEingang > 0 || e.bestand.eingangNichtTranskript > 0) {
    hinweise.push(`Text-/Markdown-Quellen und Sammeldateien (Stichprobe: ${e.umfang.ausgeschlossenEingang} Jobs ausgeschlossen, Bestand: ${e.bestand.eingangNichtTranskript} Quellen je Stueck): An das Modell geht dort die Datei selbst bzw. der Text der Quellen, nicht ein gespeichertes Transkript — fuer den Preis je Zeichen gibt es keine zaehlbare Bezugsgroesse.`)
  }
  if (e.umfang.indexZeitlimit.eigene) {
    hinweise.push('Die Zaehlung der Chunks im Index DIESER Library hat das Zeitlimit ueberschritten: Wo der Umfang deshalb fehlt, ist die Einbettung je Dokument gerechnet (rueckfall umfang_zeitlimit), und ihre gemessenen Einbettungen fehlen im Preis je Zeichen. Der Lauf ist trotzdem gerechnet.')
  }
  if (e.umfang.indexZeitlimit.fremde > 0) hinweise.push(`In ${e.umfang.indexZeitlimit.fremde} fremden Libraries hat die Zaehlung der Chunks das Zeitlimit ueberschritten; ihre Einbettungen fehlen im Preis je Zeichen.`)
  if (e.umfang.librariesNichtGezaehlt > 0) hinweise.push(`In ${e.umfang.librariesNichtGezaehlt} Libraries liess sich der Textumfang nicht zaehlen; ihre Laeufe fehlen im Preis je Zeichen, der Lauf ist trotzdem gerechnet.`)

  // Modell: aelterer Bestand traegt keines.
  const ohneModell = e.bestand.transformationen - e.bestand.transformationenMitModell
  if (e.bestand.transformationen > 0 && ohneModell > 0) {
    hinweise.push(
      `${ohneModell} von ${e.bestand.transformationen} Transformationen nennen kein Modell (llm_model wird erst seit Werkzeugsatz 2.102.0 gestempelt): ` +
      'Fuer sie gilt der Preis ueber alle Modelle (modell: null). Das heute eingestellte Modell der Library wird nicht angenommen.',
    )
  }
  const ohneModellPreis = e.posten.filter((p) => typeof p.modell === 'string' && p.preisJeModell !== true)
  if (ohneModellPreis.length > 0) {
    hinweise.push(`Fuer ${[...new Set(ohneModellPreis.map((p) => p.modell))].join(', ')} gibt die Stichprobe keinen eigenen Preis her (kein oder unter ${e.umfang.mindestJobs} gemessene Jobs dieses Modells): gerechnet mit dem Preis ueber alle Modelle (preisJeModell: false).`)
  }

  // Gemessene Laeufe ohne Quelle: doppelt geschaetzt oder abgezogen.
  if (e.abgezogen !== null) {
    for (const x of e.abgezogen) {
      hinweise.push(
        `ohneQuelleAbziehen — ${x.schritt}: ${x.abgezogenDokumente} von ${x.vorherDokumente} Stueck abgezogen (${x.gemessenOhneQuelle} gemessene Jobs ohne Quelle), ${x.abgezogenUsd} USD weniger.` +
        (x.anteilig ? ' Bei Seiten, Sekunden und Zeichen ist der Abzug der Durchschnitt des Postens je Stueck.' : '') +
        (x.nichtAbziehbar > 0 ? ` Fuer ${x.nichtAbziehbar} Jobs gab es nichts mehr abzuziehen.` : ''),
      )
    }
    if (e.abgezogen.some((x) => x.schritt === 'transformation' || x.schritt === 'bildanalyse')) {
      hinweise.push('Bei Transformation und Bildanalyse zaehlt der Abzug einen Job als ein Artefakt; ein Job mit mehreren Aufrufen hat mehr erzeugt.')
    }
  } else if (Object.keys(e.gemessenOhneQuelle).length > 0) {
    hinweise.push(
      `Gemessene Eintraege ohne Quell-Kennung (${liste(e.gemessenOhneQuelle)}): Ihre Quellen sind nicht erkennbar und koennen zusaetzlich geschaetzt sein — die Schaetzung ist dann um diese Laeufe zu hoch. ` +
      'Mit ohneQuelleAbziehen: true werden sie je Schritt abgezogen.',
    )
  }
  if (e.bestand.seitenAusTransformation > 0) {
    hinweise.push(
      `Bei ${e.bestand.seitenAusTransformation} PDF stammt die Seitenzahl aus dem Feld pages der Transformation: vom Sprachmodell aus dem Text gelesen, nicht vom Anbieter der Texterkennung abgerechnet.`,
    )
  }
  if (e.bestand.mitTranskript > 0 && e.bestand.mitSeitenzahl === 0 && e.bestand.mitDauer === 0 && e.bestand.dauerAusTranskript === 0) {
    hinweise.push('An keiner Quelle ist eine Seitenzahl oder Dauer gespeichert: Die Extraktion wird je Dokument geschaetzt.')
  }
  if (e.vorgaenger.laeufe.length > 1) hinweise.push(`Es stehen Eintraege mehrerer frueherer Laeufe da (${e.vorgaenger.laeufe.join(', ')}); die Ansichten zaehlen nur den juengsten.`)
  return hinweise
}
