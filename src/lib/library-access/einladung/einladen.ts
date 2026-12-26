/**
 * Einladen (Owner 26.12.2026): Die Einladung geht sofort hinaus, der Kreis wird
 * informiert und kann Einwaende aeussern. EIN Weg fuer alle Rollen und alle
 * Einladenden. Wiederholte und gleichzeitige Versuche loesen keine Mails aus.
 */

import 'server-only'
import crypto from 'crypto'
import { normalizeEmail } from '@/lib/auth/user-email'
import { verlangeClerkNamen } from '@/lib/library-access/mitglieder-fuer-begleitung'
import { ERNEUT_SENDEN_NACH_MS, gastEintraege, legeGastEinladungAn, legeMitgliedEinladungAn, vermerkeInformiert } from '@/lib/repositories/library-einladungen-repo'
import { getMember } from '@/lib/repositories/library-members-repo'
import { mailGesendetSeit } from '@/lib/repositories/mail-log-repo'
import { LibraryService } from '@/lib/services/library-service'
import { meldePersonenEreignis } from '@/lib/urheberschaft/personen-ereignis'
import { MAX_NACHRICHT, type EinladeRolle } from '@/types/library-einladung'
import type { LibraryMember } from '@/types/library-members'
import { EinladungFehler } from './fehler'
import { alsVorschau, informierterKreis } from './kreis'
import { EINLADUNGS_MAIL, informiereKreis, sendeEinladung, type EinladungsMail, type MailPerson } from './mails'
import { verlangeEinladeRecht, type EinladeRecht } from './recht'

const ROLLEN: ReadonlySet<string> = new Set<EinladeRolle>(['reader', 'co-creator', 'contributor', 'moderator'])
/** Nach einer Ablehnung durch die eingeladene Person fruehestens so viel spaeter neu. */
const NACH_ABLEHNUNG_MS = 24 * 60 * 60_000

export interface EinladungsEingabe {
  email: string
  rolle: EinladeRolle
  name?: string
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
  const email = typeof e.email === 'string' ? normalizeEmail(e.email) : ''
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) throw new EinladungFehler('Bitte eine gültige E-Mail-Adresse angeben', 400)
  if (typeof e.rolle !== 'string' || !ROLLEN.has(e.rolle)) throw new EinladungFehler('Unbekannte Rolle', 400)
  if (typeof e.stand !== 'string' || !e.stand) throw new EinladungFehler('Bitte zuerst ansehen, wer informiert wird', 400)
  const name = kurzerText(e.name, 'Name', 100)
  // Der Name erscheint bei anderen; Adressen sollen dort nie stehen.
  if (name?.includes('@')) throw new EinladungFehler('Bitte einen Namen angeben, keine E-Mail-Adresse', 400)
  return { email, rolle: e.rolle as EinladeRolle, name, nachricht: kurzerText(e.nachricht, 'Nachricht', MAX_NACHRICHT), stand: e.stand }
}

/** Was gibt es zu dieser Person schon? Wirft, wenn nicht (noch einmal) eingeladen werden soll. */
async function pruefeBestand(libraryId: string, { email, rolle }: EinladungsEingabe, recht: EinladeRecht, jetzt: number): Promise<{ mitglied: LibraryMember | null; vorigerGast: string | null }> {
  const mitglied = await getMember(libraryId, email)
  const gast = await gastEintraege(libraryId, email)
  const status = mitglied ? mitglied.status ?? 'active' : null
  if (status === 'pending' || gast.some((g) => g.status === 'pending' && g.source === 'moderatorInvite')) {
    throw new EinladungFehler('Diese Person ist schon eingeladen, die Einladung ist noch offen.', 409)
  }
  if (status === 'active' && (recht.als !== 'owner' || rolle === 'reader' || rolle === mitglied?.role)) throw new EinladungFehler('Diese Person ist schon dabei.', 409)
  if (rolle === 'reader') {
    if (gast.some((g) => g.status === 'approved')) throw new EinladungFehler('Diese Person ist schon als Gast dabei.', 409)
    if (gast.some((g) => g.status === 'pending')) throw new EinladungFehler('Diese Person hat selbst um Zugang gebeten. Bitte unter „Zugriffsanfragen“ entscheiden.', 409)
  }
  const abgelehnt = [
    status === 'declined' ? mitglied?.declinedAt : undefined,
    ...gast.filter((g) => g.source === 'moderatorInvite' && g.status === 'rejected').map((g) => g.reviewedAt),
  ].some((zeit) => zeit !== undefined && jetzt - new Date(zeit).getTime() < NACH_ABLEHNUNG_MS)
  if (abgelehnt) throw new EinladungFehler('Diese Person hat die Einladung gerade abgelehnt. Bitte frühestens morgen neu einladen.', 429)
  return { mitglied, vorigerGast: gast[0]?.id ?? null }
}

export async function ladeEin(args: { libraryId: string; einladend: MailPerson; eingabe: EinladungsEingabe }) {
  const { libraryId, eingabe } = args
  const einladend = { ...args.einladend, email: normalizeEmail(args.einladend.email) }
  const recht = await verlangeEinladeRecht(libraryId, einladend.email)
  if (!recht.rollen.includes(eingabe.rolle)) throw new EinladungFehler('In dieser Rolle lädt nur der Owner ein.', 403)
  if (eingabe.email === einladend.email) throw new EinladungFehler('Sie können sich nicht selbst einladen.', 400)
  const library = await LibraryService.getInstance().getLibraryById(libraryId)
  if (!library) throw new EinladungFehler('Bibliothek nicht gefunden', 404)

  const kreis = await informierterKreis(libraryId, einladend.email)
  if (eingabe.email === kreis.owner) throw new EinladungFehler('Diese Person ist schon dabei.', 409)
  const jetzt = new Date()
  const { mitglied, vorigerGast } = await pruefeBestand(libraryId, eingabe, recht, jetzt.getTime())
  // Zurueckziehen und sofort neu einladen soll den Kreis nicht mit Mails ueberhaeufen.
  if (await mailGesendetSeit(EINLADUNGS_MAIL, eingabe.email, { libraryId, rolle: eingabe.rolle }, new Date(jetzt.getTime() - ERNEUT_SENDEN_NACH_MS))) {
    throw new EinladungFehler('Diese Person wurde gerade erst eingeladen. Bitte in zehn Minuten noch einmal versuchen.', 429)
  }
  if (kreis.stand !== eingabe.stand) {
    throw new EinladungFehler('Es hat sich geändert, wer informiert wird. Bitte die Liste noch einmal ansehen und dann erneut senden.', 409, alsVorschau(kreis, recht))
  }

  const name = (await verlangeClerkNamen([eingabe.email])).get(eingabe.email) ?? eingabe.name ?? null
  const inviteToken = crypto.randomBytes(32).toString('base64url')
  const angaben = {
    informiert: kreis.personen.map((p) => ({ email: p.email, versendet: false })),
    ...(eingabe.nachricht ? { nachricht: eingabe.nachricht } : {}),
    ...(eingabe.name ? { eingeladenAls: eingabe.name } : {}),
  }
  const neu = { libraryId, email: eingabe.email, von: einladend.email, inviteToken, angaben }
  const satz = eingabe.rolle === 'reader' ? await legeGastEinladungAn(neu, vorigerGast, jetzt) : await legeMitgliedEinladungAn(neu, eingabe.rolle, mitglied, jetzt)
  if (!satz) throw new EinladungFehler('Diese Person wurde gerade schon eingeladen.', 409)

  const mail: EinladungsMail = {
    libraryId, libraryName: library.config?.publicPublishing?.publicName || library.label,
    einladend, eingeladen: { email: eingabe.email, name }, rolle: eingabe.rolle, nachricht: eingabe.nachricht,
  }
  const [mailVersendet, informiert] = await Promise.all([sendeEinladung(mail, inviteToken), informiereKreis(mail, satz.id, kreis.personen)])
  await vermerkeInformiert(satz, informiert)
  await meldePersonenEreignis(libraryId, einladend.email, { aktion: 'eingeladen', email: eingabe.email, rolle: eingabe.rolle, ...(name ? { name } : {}) })
  return { einladungId: satz.id, mailVersendet, informiert: informiert.length, nichtErreicht: informiert.filter((i) => !i.versendet).length }
}
