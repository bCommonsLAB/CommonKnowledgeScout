/**
 * Einladen, eine oder mehrere Personen (Owner 26.12.2026): Die Einladung geht
 * sofort hinaus, der Kreis wird gesammelt informiert (`sammel-info.ts`). EIN Weg fuer alle Rollen und alle
 * Einladenden. Wiederholte und gleichzeitige Versuche loesen keine Mails aus.
 */

import 'server-only'
import crypto from 'crypto'
import { normalizeEmail } from '@/lib/auth/user-email'
import { merkeGastEinladung } from '@/lib/gast-library/meldungen'
import { verlangeClerkNamen } from '@/lib/library-access/mitglieder-fuer-begleitung'
import { ERNEUT_SENDEN_NACH_MS } from '@/lib/repositories/library-einladung-token'
import { gastEintraege, legeGastEinladungAn, legeMitgliedEinladungAn, neueEinladungsId } from '@/lib/repositories/library-einladungen-repo'
import { getMember } from '@/lib/repositories/library-members-repo'
import { bieteRolleAn } from '@/lib/repositories/library-rollenwechsel'
import { mailGesendetSeit } from '@/lib/repositories/mail-log-repo'
import { LibraryService } from '@/lib/services/library-service'
import { meldePersonenEreignis } from '@/lib/urheberschaft/personen-ereignis'
import { MAX_NACHRICHT, MAX_PERSONEN, type EinladenAntwort, type EinladeRolle, type EinladungJePerson } from '@/types/library-einladung'
import type { LibraryMember } from '@/types/library-members'
import { EinladungFehler } from './fehler'
import { alsVorschau, informierterKreis, type InformierterKreis } from './kreis'
import { EINLADUNGS_MAIL, sendeEinladung, type MailPerson } from './mails'
import { kannFeldpflegeVergeben, verlangeEinladeRecht, type EinladeRecht } from './recht'
import { merkeEinladungsInfo } from './sammel-info'

const ROLLEN: ReadonlySet<string> = new Set<EinladeRolle>(['reader', 'co-creator', 'contributor', 'moderator'])
/** Nach einer Ablehnung durch die eingeladene Person fruehestens so viel spaeter neu. */
const NACH_ABLEHNUNG_MS = 24 * 60 * 60_000

export interface PersonEingabe {
  email: string
  name?: string
}

export interface EinladungsEingabe {
  /** Wie eingegeben; geprueft wird je Person, damit eine falsche Zeile die anderen nicht aufhaelt. */
  personen: unknown[]
  rolle: EinladeRolle
  /** Zusatz „Feldpflege“; nur mit Rolle `contributor`. */
  feldpflege: boolean
  nachricht?: string
  /** Kennzeichen des Kreises, den die einladende Person gesehen hat. */
  stand: string
}

function kurzerText(wert: unknown, feld: string, max: number): string | undefined {
  if (wert === undefined || wert === null) return undefined
  if (typeof wert !== 'string') throw new EinladungFehler(`${feld} muss ein Text sein`, 400)
  const text = wert.trim()
  if (text.length > max) throw new EinladungFehler(`${feld}: höchstens ${max} Zeichen`, 400)
  return text || undefined
}

export function pruefeEinladungsEingabe(roh: unknown): EinladungsEingabe {
  const e = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  if (!Array.isArray(e.personen) || e.personen.length === 0) throw new EinladungFehler('Bitte mindestens eine E-Mail-Adresse angeben', 400)
  if (e.personen.length > MAX_PERSONEN) throw new EinladungFehler(`Bitte höchstens ${MAX_PERSONEN} Personen auf einmal einladen`, 400)
  if (typeof e.rolle !== 'string' || !ROLLEN.has(e.rolle)) throw new EinladungFehler('Unbekannte Rolle', 400)
  if (typeof e.stand !== 'string' || !e.stand) throw new EinladungFehler('Bitte zuerst ansehen, wer informiert wird', 400)
  if (e.feldpflege !== undefined && typeof e.feldpflege !== 'boolean') throw new EinladungFehler('feldpflege muss true oder false sein', 400)
  if (e.feldpflege && e.rolle !== 'contributor') throw new EinladungFehler('Feldpflege gibt es nur für Mitwirkende', 400)
  return { personen: e.personen, rolle: e.rolle as EinladeRolle, feldpflege: e.feldpflege === true, nachricht: kurzerText(e.nachricht, 'Nachricht', MAX_NACHRICHT), stand: e.stand }
}

const rohText = (roh: unknown, feld: 'email' | 'name'): unknown => (roh && typeof roh === 'object' ? (roh as Record<string, unknown>)[feld] : undefined)

function pruefePerson(roh: unknown): PersonEingabe {
  const adresse = rohText(roh, 'email')
  const email = typeof adresse === 'string' ? normalizeEmail(adresse) : ''
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) throw new EinladungFehler('Das ist keine gültige E-Mail-Adresse.', 400, undefined, 'ungueltig')
  try {
    const name = kurzerText(rohText(roh, 'name'), 'Name', 100)
    // Der Name erscheint bei anderen; Adressen sollen dort nie stehen.
    if (name?.includes('@')) throw new EinladungFehler('Bitte einen Namen angeben, keine E-Mail-Adresse', 400)
    return { email, name }
  } catch (error) {
    if (error instanceof EinladungFehler) throw new EinladungFehler(error.message, 400, undefined, 'ungueltig')
    throw error
  }
}

/** Was gibt es zu dieser Person schon? Wirft, wenn nicht (noch einmal) eingeladen werden soll. */
async function pruefeBestand(libraryId: string, email: string, rolle: EinladeRolle, recht: EinladeRecht, jetzt: number): Promise<{ mitglied: LibraryMember | null; vorigerGast: string | null }> {
  const mitglied = await getMember(libraryId, email)
  const gast = await gastEintraege(libraryId, email)
  const status = mitglied ? mitglied.status ?? 'active' : null
  if (status === 'pending' || gast.some((g) => g.status === 'pending' && g.source === 'moderatorInvite')) {
    throw new EinladungFehler('Diese Person ist schon eingeladen, die Einladung ist noch offen.', 409, undefined, 'schonEingeladen')
  }
  if (status === 'active' && (recht.als !== 'owner' || rolle === 'reader' || rolle === mitglied?.role)) throw new EinladungFehler('Diese Person ist schon dabei.', 409, undefined, 'schonDabei')
  if (mitglied?.rollenwechsel) throw new EinladungFehler('Dieser Person ist schon eine neue Rolle angeboten. Sie hat noch nicht geantwortet.', 409, undefined, 'schonEingeladen')
  if (rolle === 'reader') {
    if (gast.some((g) => g.status === 'approved')) throw new EinladungFehler('Diese Person ist schon als Gast dabei.', 409, undefined, 'schonDabei')
    if (gast.some((g) => g.status === 'pending')) throw new EinladungFehler('Diese Person hat selbst um Zugang gebeten. Bitte unter „Zugriffsanfragen“ entscheiden.', 409)
  }
  const abgelehnt = [
    status === 'declined' ? mitglied?.declinedAt : mitglied?.rollenwechselAbgelehntAm,
    ...gast.filter((g) => g.source === 'moderatorInvite' && g.status === 'rejected' && !g.withdrawn).map((g) => g.reviewedAt),
  ].some((zeit) => zeit !== undefined && jetzt - new Date(zeit).getTime() < NACH_ABLEHNUNG_MS)
  if (abgelehnt) throw new EinladungFehler('Diese Person hat die Einladung gerade abgelehnt. Bitte frühestens morgen neu einladen.', 429)
  return { mitglied, vorigerGast: gast[0]?.id ?? null }
}

interface Rahmen {
  libraryId: string
  libraryName: string
  einladend: MailPerson
  recht: EinladeRecht
  kreis: InformierterKreis
  eingabe: EinladungsEingabe
  namen: ReadonlyMap<string, string>
}

async function ladeEineEin(r: Rahmen, person: PersonEingabe): Promise<{ mailVersendet: boolean }> {
  const { libraryId, einladend, recht, kreis } = r
  const { rolle, nachricht, feldpflege } = r.eingabe
  const { email } = person
  if (email === einladend.email) throw new EinladungFehler('Sie können sich nicht selbst einladen.', 400)
  if (email === kreis.owner) throw new EinladungFehler('Diese Person ist schon dabei.', 409, undefined, 'schonDabei')
  const jetzt = new Date()
  const { mitglied, vorigerGast } = await pruefeBestand(libraryId, email, rolle, recht, jetzt.getTime())
  // Zurueckziehen und sofort neu einladen soll die Person nicht mit Mails ueberhaeufen.
  if (await mailGesendetSeit(EINLADUNGS_MAIL, email, { libraryId, rolle }, new Date(jetzt.getTime() - ERNEUT_SENDEN_NACH_MS))) {
    throw new EinladungFehler('Diese Person wurde gerade erst eingeladen. Bitte in zehn Minuten noch einmal versuchen.', 429)
  }
  const name = r.namen.get(email) ?? person.name ?? null
  const inviteToken = crypto.randomBytes(32).toString('base64url')
  const id = neueEinladungsId(rolle, libraryId, email, vorigerGast)
  const angaben = { ...(feldpflege ? { feldpflege } : {}), ...(nachricht ? { nachricht } : {}), ...(person.name ? { eingeladenAls: person.name } : {}) }
  const neu = { id, libraryId, email, von: einladend.email, inviteToken, angaben }
  // Zuerst vormerken: Gelingt das nicht, gibt es auch keine Einladung, von der niemand erfaehrt.
  await merkeEinladungsInfo(libraryId, id, kreis.personen.map((p) => p.email), jetzt)
  await merkeGastEinladung(libraryId, rolle)
  // Wer schon mitarbeitet, behaelt die alte Rolle, bis die neue angenommen ist.
  const satz = rolle === 'reader' ? await legeGastEinladungAn(neu, jetzt)
    : mitglied && (mitglied.status ?? 'active') === 'active' ? await bieteRolleAn(neu, rolle, mitglied, jetzt)
    : await legeMitgliedEinladungAn(neu, rolle, mitglied, jetzt)
  if (!satz) throw new EinladungFehler('Diese Person wurde gerade schon eingeladen.', 409, undefined, 'schonEingeladen')
  const mailVersendet = await sendeEinladung({ libraryId, libraryName: r.libraryName, einladend, eingeladen: { email, name }, rolle, feldpflege, nachricht }, inviteToken)
  await meldePersonenEreignis(libraryId, einladend.email, { aktion: 'eingeladen', email, rolle, ...(name ? { name } : {}) })
  return { mailVersendet }
}

/** Laedt alle genannten Personen ein, eine nach der anderen; was bei einer scheitert, haelt die uebrigen nicht auf. */
export async function ladeEin(args: { libraryId: string; einladend: MailPerson; eingabe: EinladungsEingabe }): Promise<EinladenAntwort> {
  const { libraryId, eingabe } = args
  const einladend = { ...args.einladend, email: normalizeEmail(args.einladend.email) }
  const recht = await verlangeEinladeRecht(libraryId, einladend.email)
  if (!recht.rollen.includes(eingabe.rolle)) throw new EinladungFehler('In dieser Rolle lädt nur der Owner ein.', 403)
  const library = await LibraryService.getInstance().getLibraryById(libraryId)
  if (!library) throw new EinladungFehler('Bibliothek nicht gefunden', 404)
  const feldpflegeMoeglich = await kannFeldpflegeVergeben(libraryId, recht)
  if (eingabe.feldpflege && !feldpflegeMoeglich) throw new EinladungFehler('In dieser Library ist kein Feld zum Pflegen freigegeben.', 400)
  const kreis = await informierterKreis(libraryId, einladend.email)
  if (kreis.stand !== eingabe.stand) {
    throw new EinladungFehler('Es hat sich geändert, wer informiert wird. Bitte die Liste noch einmal ansehen und dann erneut senden.', 409, alsVorschau(kreis, recht, feldpflegeMoeglich))
  }

  const personen: EinladungJePerson[] = []
  const gueltig = new Map<string, PersonEingabe>()
  for (const roh of eingabe.personen) {
    try {
      const person = pruefePerson(roh)
      // Dieselbe Adresse zweimal in der Liste zaehlt einmal.
      if (!gueltig.has(person.email)) gueltig.set(person.email, person)
    } catch (error) {
      if (!(error instanceof EinladungFehler)) throw error
      personen.push({ email: String(rohText(roh, 'email') ?? '').slice(0, 200), ergebnis: 'ungueltig', grund: error.message })
    }
  }
  const namen = await verlangeClerkNamen([...gueltig.keys()])
  const rahmen: Rahmen = { libraryId, libraryName: library.config?.publicPublishing?.publicName || library.label, einladend, recht, kreis, eingabe, namen }
  for (const person of gueltig.values()) {
    try {
      personen.push({ email: person.email, ergebnis: 'eingeladen', ...(await ladeEineEin(rahmen, person)) })
    } catch (error) {
      if (error instanceof EinladungFehler) personen.push({ email: person.email, ergebnis: error.ergebnis ?? 'nichtMoeglich', grund: error.message })
      else {
        console.error('[einladung] Eine Person nicht eingeladen:', { libraryId, fehler: error instanceof Error ? error.message : String(error) })
        personen.push({ email: person.email, ergebnis: 'fehler', grund: 'Das hat nicht geklappt. Bitte später noch einmal versuchen.' })
      }
    }
  }
  const eingeladen = personen.filter((p) => p.ergebnis === 'eingeladen').map((p) => p.email)
  // Ueber die eigene neue Rolle wird niemand zusaetzlich informiert.
  return { personen, werdenInformiert: kreis.personen.filter((k) => eingeladen.some((email) => email !== k.email)).length }
}
