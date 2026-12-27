/**
 * „Wer hat Zugriff?“ aus Personen der Library und letztem Stand der Freigaben.
 * Was jemand nicht sehen darf, kommt hier gar nicht erst in die Antwort.
 */

import type { Eintrag } from '@/lib/library-access/dabei'
import type { Zugriffsstand, ZuordnungVonHand } from '@/lib/repositories/library-zugriffsstand-repo'
import type { NichtSichtbar, OrdnerBesitz, OrdnerMarke, ZugriffeAnsicht, ZugriffeVoll, ZugriffZeile } from '@/types/library-zugriffe'
import type { DabeiRolle } from '@/types/library-dabei'
import type { ZugriffeTeilweise } from '@/lib/storage/types'
import { hinweisEinfach, hinweisVoll, sichtbarerName } from './hinweis'
import { gueltigeZuordnungen, verweis } from './klaeren'
import { ordneZu, type Zuordnung } from './zuordnung'

const TAG_MS = 24 * 60 * 60 * 1000
/** Nach einem Fehlversuch prueft das blosse Oeffnen der Seite so lange nicht erneut. */
const NACH_FEHLER_MS = 10 * 60 * 1000

export interface AnsichtEingabe {
  raum: string
  owner: string
  /** Gast-Library (ADR 0017): Konto, in dessen Speicher die Dateien liegen; sonst `null`. */
  gastgeber: string | null
  ich: string
  /** Personen und offene Einladungen, in Reihenfolge der Anzeige. */
  eintraege: Eintrag[]
  name: (email: string) => string | null
  stand: Zugriffsstand | null
  sicht: 'voll' | 'einfach'
  /** Gibt es Freigaben, die man fragen kann? */
  pruefbar: boolean
  jetzt?: Date
}

export function baueAnsicht(e: AnsichtEingabe): ZugriffeAnsicht {
  const ergebnis = e.stand?.ergebnis?.art === 'teilweise' ? e.stand.ergebnis : null
  const zuordnungen = gueltigeZuordnungen(e.stand?.zuordnungen ?? [], e.eintraege)
  const z = ordneZu(ergebnis?.eintraege ?? [], new Set(e.eintraege.map((p) => p.email)), zuordnungen)
  const besitzer = e.gastgeber ? { name: e.name(e.gastgeber), kennung: null, email: e.eintraege.some((p) => p.email === e.gastgeber) ? e.gastgeber : null } : fremderBesitzer(ergebnis, zuordnungen)
  const besitz: OrdnerBesitz = e.gastgeber ? 'andere' : ergebnis?.ordner.besitz === 'verbindung' ? 'owner' : ergebnis?.ordner.besitz ?? 'unbekannt'
  const gemeinsam = {
    raum: e.raum,
    owner: { name: e.name(e.owner), ich: e.owner === e.ich },
    zugangVon: { name: e.name(e.gastgeber ?? e.owner), gast: e.gastgeber !== null },
    speicher: e.stand?.ergebnis?.speicher ?? e.stand?.fehler?.speicher ?? ('unbekannt' as const),
    geprueftAm: e.stand?.geprueftAm && e.pruefbar ? new Date(e.stand.geprueftAm).toISOString() : null,
  }
  const mitAdressen = e.owner === e.ich
  if (e.sicht === 'einfach') {
    return {
      ...gemeinsam, sicht: 'einfach', ordner: { besitz }, hinweis: hinweisEinfach(e.stand, z),
      personen: e.eintraege.filter((p) => !p.offen).map((p) => ({ name: e.name(p.email), ich: p.email === e.ich, rolle: p.rolle })),
      nichtSichtbar: nichtSichtbar(z, ergebnis?.luecken.length ?? 0, e.pruefbar, () => ({})),
    }
  }
  const mitwirkend = e.eintraege.filter((p) => p.rolle === 'co-creator' && !p.offen)
  const speichernd = mitwirkend.find((p) => p.email === e.ich)?.email ?? mitwirkend[0]?.email ?? e.owner
  const adresse = ergebnis?.adresse
  const alle = zeilen(e, z, besitz, besitzer, mitAdressen)
  return {
    ...gemeinsam, sicht: 'voll',
    hinweis: hinweisVoll(e.stand, z, mitAdressen),
    ordner: { name: ergebnis?.ordner.name ?? null, besitz, besitzerName: besitzer ? (besitzer.email ? e.name(besitzer.email) : null) ?? sichtbarerName(besitzer.name, mitAdressen) : null },
    speichern: { person: { name: e.name(speichernd), ich: speichernd === e.ich }, konto: sichtbarerName(ergebnis?.kontoName ?? null, mitAdressen) ?? e.name(e.gastgeber ?? e.owner) },
    zeilen: alle,
    auswahl: alle.some((p) => p.klaeren.length > 0) ? auswahl(e) : [],
    nichtSichtbar: nichtSichtbar(z, ergebnis?.luecken.length ?? 0, e.pruefbar, (name) => ({ name: sichtbarerName(name, mitAdressen) })),
    freigabeAdresse: adresse && !e.gastgeber && (mitAdressen || !adresse.nurOwner) ? adresse.url : null,
    pruefbar: e.pruefbar,
    pruefungFaellig: e.pruefbar && faellig(e.stand, e.jetzt ?? new Date()),
  }
}

/** Gehoert der Ordner einem anderen Konto: wem, und wer das hier ist (`undefined` = noch nicht geklaert). */
interface Besitzer { name: string | null; kennung: string | null; email: string | null | undefined }

function fremderBesitzer(ergebnis: ZugriffeTeilweise | null, zuordnungen: ZuordnungVonHand[]): Besitzer | null {
  if (ergebnis?.ordner.besitz !== 'andere') return null
  const { besitzerName: name, besitzerKennung: kennung } = ergebnis.ordner
  return { name, kennung, email: kennung ? zuordnungen.find((a) => a.kennung === kennung)?.email : undefined }
}

function faellig(stand: Zugriffsstand | null, jetzt: Date): boolean {
  if (stand?.fehler && jetzt.getTime() - new Date(stand.fehler.am).getTime() < NACH_FEHLER_MS) return false
  return !stand?.geprueftAm || jetzt.getTime() - new Date(stand.geprueftAm).getTime() > TAG_MS
}

function nichtSichtbar(z: Zuordnung, luecken: number, pruefbar: boolean, gruppe: (name: string | null) => { name?: string | null }): NichtSichtbar[] {
  const liste: NichtSichtbar[] = z.gruppen.map((g) => ({ art: 'gruppe', ...gruppe(g.name) }))
  // Ohne Namen sind mehrere Gruppen derselbe Satz: einmal genuegt.
  const gruppen = liste.filter((g, i) => liste.findIndex((h) => JSON.stringify(h) === JSON.stringify(g)) === i)
  return [
    ...gruppen,
    ...(z.links.length > 0 ? [{ art: 'link' as const, aendern: z.links.includes('aendern') }] : []),
    ...(luecken > 0 ? [{ art: 'unbekannte_art' as const }] : []),
    // Geprueft wird der ganze Ordner, nicht jeder Teil darin.
    ...(pruefbar ? [{ art: 'teile' as const }] : []),
    { art: 'technik' },
  ]
}

function zeilen(e: AnsichtEingabe, z: Zuordnung, besitz: OrdnerBesitz, besitzer: Besitzer | null, mitAdressen: boolean): ZugriffZeile[] {
  const teil = e.stand?.ergebnis?.art === 'teilweise' ? e.stand.ergebnis : null
  /** Der Ordner gehoert dem Konto, mit dem gefragt wurde: Nur dann ist die Liste der Freigaben vollstaendig. */
  const eigenerOrdner = teil?.ordner.besitz === 'verbindung'
  /** Ohne Eintrag nur dann eine Aussage, wenn die Liste im eigenen Ordner gelesen ist und niemand unzugeordnet blieb. */
  const ohneEintrag = (rolle: DabeiRolle, offen: boolean): OrdnerMarke =>
    !teil || !eigenerOrdner || teil.luecken.length > 0 || z.fremde.some((f) => f.ungeklaert) ? 'unbekannt' : (rolle === 'co-creator' || rolle === 'owner') && !offen ? 'nur_raum' : 'kein_zugriff'
  const ordnerVon = (p: Eintrag): OrdnerMarke => {
    if (besitzer?.email === p.email) return 'gehoert'
    if (p.rolle === 'owner') return besitz === 'owner' ? 'gehoert' : e.gastgeber ? z.bekannt.get(p.email) ?? ohneEintrag(p.rolle, p.offen) : teil?.ordner.verbindungDarf ?? 'unbekannt'
    return z.bekannt.get(p.email) ?? ohneEintrag(p.rolle, p.offen)
  }
  const ref = (art: 'konto' | 'mitglied', wert: string) => {
    if (!e.stand) throw new Error('Verweis ohne Stand')
    return verweis(e.stand, art, wert)
  }
  const klaeren = (k: { name: string | null; kennung: string }, gewaehlt?: string | null) =>
    ({ konto: ref('konto', k.kennung), name: sichtbarerName(k.name, mitAdressen), ...(gewaehlt === undefined ? {} : { gewaehlt }) })
  const fremd = { art: 'person' as const, ich: false, eingeladenVon: null, klaeren: [] }
  return [
    ...e.eintraege.map((p): ZugriffZeile => ({
      art: 'person', name: e.name(p.email) ?? p.eingeladenAls ?? null, ich: p.email === e.ich,
      raum: p.offen ? 'offen' : p.rolle, ordner: ordnerVon(p), eingeladenVon: p.von ? { name: e.name(p.von) } : null,
      klaeren: [...z.vonHand, ...(besitzer?.kennung ? [{ ...besitzer, kennung: besitzer.kennung }] : [])].filter((k) => k.email === p.email).map((k) => klaeren(k, ref('mitglied', p.email))),
    })),
    ...(besitzer && !besitzer.email ? [{
      ...fremd, name: sichtbarerName(besitzer.name, mitAdressen), raum: besitzer.email === null ? 'nicht_eingeladen' as const : 'ungeklaert' as const, ordner: 'gehoert' as const,
      klaeren: besitzer.kennung ? [klaeren({ name: besitzer.name, kennung: besitzer.kennung }, besitzer.email)] : [],
    }] : []),
    ...z.fremde.map((f): ZugriffZeile => ({
      ...fremd, name: sichtbarerName(f.name, mitAdressen), raum: f.ungeklaert ? 'ungeklaert' : 'nicht_eingeladen', ordner: f.recht,
      ...(mitAdressen && f.email ? { adresse: f.email } : {}),
      klaeren: [klaeren(f, f.niemand ? null : undefined)],
    })),
    ...z.gruppen.map((g): ZugriffZeile => ({ ...fremd, art: 'gruppe', name: sichtbarerName(g.name, mitAdressen), raum: 'nicht_eingeladen', ordner: g.recht })),
  ]
}

/** Auswahl fuer „Wer ist das?“: alle, die dabei oder eingeladen sind. */
function auswahl(e: AnsichtEingabe): ZugriffeVoll['auswahl'] {
  const { stand } = e
  if (!stand) return []
  return e.eintraege.map((p) => ({ mitglied: verweis(stand, 'mitglied', p.email), name: e.name(p.email) ?? p.eingeladenAls ?? null, ich: p.email === e.ich, raum: p.offen ? 'offen' : p.rolle }))
}
