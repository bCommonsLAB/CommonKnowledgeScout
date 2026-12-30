/**
 * Den Kreis gesammelt informieren (Owner 26.12.2026): Die erste Einladung einer
 * Library oeffnet ein Fenster von 60 Minuten. Danach bekommt jede Person EINE Mail
 * mit allen Einladungen des Fensters, auch von verschiedenen Einladenden.
 *
 * Gemerkt wird nur, WER informiert werden soll (der im Dialog gezeigte Kreis) und
 * die Kennung der Einladung. Alles andere wird beim Versand frisch gelesen:
 * Zurueckgezogenes entfaellt, und wer nicht mehr dabei ist, bekommt nichts.
 */

import 'server-only'
import { verlangeClerkNamen } from '@/lib/library-access/mitglieder-fuer-begleitung'
import { findeEinladung, vermerkeInformiert, type EinladungsSatz } from '@/lib/repositories/library-einladungen-repo'
import { mailSchonGesendet } from '@/lib/repositories/mail-log-repo'
import { merkeSammelmeldung, vermerkeErledigt, type Sammelmeldung } from '@/lib/repositories/sammelmeldungen-repo'
import { sendeFaellige, type SammelErgebnis } from '@/lib/sammelmeldungen/versand'
import { LibraryService } from '@/lib/services/library-service'
import { kreisHeute } from './kreis'
import { INFO_MAIL, sendeSammelInfo } from './mails'

export const FENSTER_MS = 60 * 60_000
/** Eine Einladung wird erst gemerkt, dann angelegt; so jung kann sie noch fehlen. */
const NOCH_IM_ENTSTEHEN_MS = 2 * 60_000

interface Eintrag {
  einladungId: string
  /** Adressen des Kreises, den die einladende Person gesehen hat. */
  fuer: string[]
  am: string
}

export async function merkeEinladungsInfo(libraryId: string, einladungId: string, fuer: string[], jetzt: Date): Promise<void> {
  if (fuer.length === 0) return
  await merkeSammelmeldung({ art: 'einladung', libraryId, eintrag: { einladungId, fuer, am: jetzt.toISOString() } satisfies Eintrag, faelligAb: new Date(jetzt.getTime() + FENSTER_MS) })
}

/** Was von den Eintraegen noch gilt; zurueckgezogene und abgelehnte Einladungen entfallen. */
async function lies(m: Sammelmeldung<Eintrag>): Promise<{ gueltig: Array<{ satz: EinladungsSatz; fuer: string[] }>; fehlt: Set<string> }> {
  // Dieselbe Kennung zweimal: Zwei haben im selben Moment denselben Gast eingeladen, eine Einladung gilt.
  const einmal = new Map<string, string[]>()
  for (const e of m.eintraege) einmal.set(e.einladungId, [...(einmal.get(e.einladungId) ?? []), ...e.fuer])
  const gelesen = await Promise.all([...einmal].map(async ([id, fuer]) => ({ id, fuer, satz: await findeEinladung(m.libraryId, id) })))
  return {
    gueltig: gelesen.flatMap(({ satz, fuer }) => (satz && satz.status !== 'beendet' ? [{ satz, fuer }] : [])),
    fehlt: new Set(gelesen.flatMap(({ id, satz }) => (satz ? [] : [id]))),
  }
}

async function sende(m: Sammelmeldung<Eintrag>, jetzt: Date): Promise<SammelErgebnis> {
  const { gueltig, fehlt } = await lies(m)
  if (m.eintraege.some((e) => fehlt.has(e.einladungId) && jetzt.getTime() - Date.parse(e.am) < NOCH_IM_ENTSTEHEN_MS)) return { warten: NOCH_IM_ENTSTEHEN_MS }
  if (gueltig.length === 0) return 'nichts'

  const library = await LibraryService.getInstance().getLibraryById(m.libraryId)
  if (!library) {
    console.warn('[einladung] Library geloescht, niemand mehr zu informieren:', { libraryId: m.libraryId })
    return 'nichts'
  }
  const libraryName = library.config?.publicPublishing?.publicName || library.label
  const { owner, rollen } = await kreisHeute(m.libraryId)
  const namen = await verlangeClerkNamen([...new Set(gueltig.flatMap(({ satz }) => [satz.email, satz.eingeladenVon]))])
  const zeilenFuer = (email: string) => gueltig
    .filter(({ satz, fuer }) => fuer.includes(email) && satz.eingeladenVon !== email && satz.email !== email)
    .map(({ satz }) => satz)
  const empfaenger = [...rollen.keys()].filter((email) => zeilenFuer(email).length > 0)

  // Vor dem Versand festhalten: Der Knopf „Einwand äußern“ gilt, sobald die Mail ankommt.
  const vermerke = async (hinaus: ReadonlySet<string>) => {
    for (const { satz } of gueltig) {
      const an = empfaenger.filter((email) => zeilenFuer(email).includes(satz))
      if (an.length > 0) await vermerkeInformiert(satz, an.map((email) => ({ email, versendet: hinaus.has(email) })))
    }
  }
  const hinaus = new Set(m.erledigt ?? [])
  await vermerke(hinaus)
  let alle = true
  for (const email of empfaenger) {
    if (hinaus.has(email)) continue
    const mailSchluessel = JSON.stringify([m._id, email])
    // Brach ein Versuch zwischen Mail und Vermerk ab, weiss es das Mail-Protokoll.
    const ok = (await mailSchonGesendet(INFO_MAIL, 'mailSchluessel', mailSchluessel)) || (await sendeSammelInfo({
      an: email, istOwner: email === owner, libraryId: m.libraryId, libraryName, mailSchluessel,
      einladungen: zeilenFuer(email).map((satz) => ({
        id: satz.id, rolle: satz.rolle, feldpflege: satz.feldpflege, nachricht: satz.nachricht,
        einladend: { email: satz.eingeladenVon, name: namen.get(satz.eingeladenVon) ?? null },
        eingeladen: { email: satz.email, name: namen.get(satz.email) ?? satz.eingeladenAls ?? null },
      })),
    }))
    if (ok) {
      hinaus.add(email)
      await vermerkeErledigt(m, email)
    } else alle = false
  }
  await vermerke(hinaus)
  return alle ? (empfaenger.length > 0 ? 'gesendet' : 'nichts') : 'gescheitert'
}

export const sendeFaelligeEinladungsInfos = (jetzt: Date = new Date()): Promise<number> =>
  sendeFaellige<Eintrag>('einladung', (m) => sende(m, jetzt), jetzt)
