/**
 * @fileoverview Geteilter Zugang zu einer Library (Mitglied oder genehmigte Anfrage).
 *
 * @description
 * Eine Faehigkeit statt einer zweiten Umsetzung (`library-lebenszyklus.plan.md`
 * §11.3): `library_members` und `library_access_requests` gibt es nur in
 * MongoDB (§11.2 „nein“). `LibraryService` fragt zuerst `moeglich(libraryId)`
 * und prueft erst dann den Zugang. Die Frage geht je Library an die Umsetzung,
 * damit sie sich spaeter je Library anders beantworten laesst (Zielbild
 * Betriebsarten §11, Leitplanke 2) — heute: MongoDB ja, SQL nein.
 *
 * Eigene Datei statt Import aus `library-members-repo`/`library-access-repo`,
 * weil beide `LibraryService` importieren (zirkulaere Abhaengigkeit).
 */

import 'server-only'
import { getCollection } from '@/lib/mongodb-service'
import { buildCaseInsensitiveEmailRegex } from '@/lib/auth/user-email'
import { waehleUmsetzung } from '@/lib/db/umsetzung'

export interface GeteilterZugang {
  /** Kann es zu dieser Library geteilten Zugang (Mitglieder, Zugriffsanfragen) geben? */
  moeglich(libraryId: string): boolean
  /** Aktive Mitgliedschaft (jede Rolle) oder genehmigte Anfrage = darf LESEN. Wirft, wenn `moeglich` nein sagt. */
  hatZugang(libraryId: string, normalizedEmail: string): Promise<boolean>
  /**
   * Aktive Mitgliedschaft mit Rolle `co-creator` = darf MITGESTALTEN (ADR 0011).
   * Leserinnen und Mitglieder anderer Rollen: nein (E14). Wirft, wenn `moeglich` nein sagt.
   */
  istCoCreator(libraryId: string, normalizedEmail: string): Promise<boolean>
  /**
   * Aktive Mitgliedschaft mit Rolle `co-creator` UND Zusatz `prozessbegleitung`
   * = darf EINRICHTEN (Vorhaben 5, BR6). Wirft, wenn `moeglich` nein sagt.
   */
  begleitet(libraryId: string, normalizedEmail: string): Promise<boolean>
  /**
   * Aktive Mitgliedschaft mit Rolle `contributor` UND Zusatz `feldpflege`
   * (ADR 0011, Nachtrag 30.12.2026). Wirft, wenn `moeglich` nein sagt.
   */
  pflegtFelder(libraryId: string, normalizedEmail: string): Promise<boolean>
}

/** Alte Eintraege ohne status-Feld gelten als aktiv (Abwaertskompatibilitaet). */
const AKTIV = { $or: [{ status: 'active' }, { status: { $exists: false } }] }

/** Aktives Mitglied, erst exakt, dann fuer alte Datensaetze ohne Beachtung der Gross-/Kleinschreibung. */
async function aktivesMitglied(
  libraryId: string,
  normalizedEmail: string,
  rolle?: 'co-creator' | 'contributor',
  zusatz?: 'prozessbegleitung' | 'feldpflege',
): Promise<boolean> {
  const membersCol = await getCollection('library_members')
  const filter = { libraryId, ...AKTIV, ...(rolle ? { role: rolle } : {}), ...(zusatz ? { [zusatz]: true } : {}) }
  const member =
    (await membersCol.findOne({ ...filter, userEmail: normalizedEmail })) ??
    (await membersCol.findOne({ ...filter, userEmail: { $regex: buildCaseInsensitiveEmailRegex(normalizedEmail) } }))
  return member !== null
}

const mongoGeteilterZugang = (): GeteilterZugang => ({
  moeglich: () => true,
  async hatZugang(libraryId, normalizedEmail) {
    if (await aktivesMitglied(libraryId, normalizedEmail)) return true
    const accessCol = await getCollection('library_access_requests')
    const accessRequest = await accessCol.findOne({ libraryId, userEmail: normalizedEmail, status: 'approved' })
    return !!accessRequest
  },
  istCoCreator: (libraryId, normalizedEmail) => aktivesMitglied(libraryId, normalizedEmail, 'co-creator'),
  begleitet: (libraryId, normalizedEmail) => aktivesMitglied(libraryId, normalizedEmail, 'co-creator', 'prozessbegleitung'),
  pflegtFelder: (libraryId, normalizedEmail) => aktivesMitglied(libraryId, normalizedEmail, 'contributor', 'feldpflege'),
})

/** SQL kennt keine Mitglieder und Zugriffsanfragen (§11.2): kein geteilter Zugang. */
const ohneGeteiltenZugang = (): GeteilterZugang => {
  const nichtMoeglich = async (libraryId: string): Promise<boolean> => {
    throw new Error(
      `Geteilter Zugang zu Library ${libraryId} ist in dieser Datenhaltung nicht moeglich: ` +
        'library_members und library_access_requests haben keine SQL-Umsetzung (Plan library-lebenszyklus §11.2).',
    )
  }
  return { moeglich: () => false, hatZugang: nichtMoeglich, istCoCreator: nichtMoeglich, begleitet: nichtMoeglich, pflegtFelder: nichtMoeglich }
}

/**
 * Verbundene Library (Welle H2): Ob die Person sie lesen darf, entscheidet die
 * Web-Instanz bei JEDEM Aufruf (Fern-Route, Recht `library-lesen`); der
 * Steckbrief kam schon nur mit diesem Recht. Auf dem Geraet gibt es keine
 * zweite, eigene Pruefung, die davon abweichen koennte. Dasselbe gilt fuer
 * Mitgestalten: Jeder schreibende Fern-Aufruf traegt das Recht
 * `library-mitgestalten` und wird an der Web-Instanz geprueft (Welle H3).
 *
 * Einrichten (BR6) dagegen NICHT: Die Fern-Route kennt kein Recht
 * `library-einrichten`, die Web-Instanz prueft es also nicht. Darum sagt das
 * Geraet hier ausdruecklich nein — an einer verbundenen Library richtet nur
 * ein, wem sie gehoert (Owner-Pruefpunkt im PR von BR6).
 *
 * Feldpflege ebenso: Das Geraet kennt den Zusatz nicht und sagt nein.
 */
const zugangUeberWebInstanz = (): GeteilterZugang => ({
  moeglich: () => true,
  hatZugang: async () => true,
  istCoCreator: async () => true,
  begleitet: async () => false,
  pflegtFelder: async () => false,
})

/** Umsetzung nach `KS_DB_MODE`; fuer eine verbundene Library die Pruefung der Web-Instanz. */
export function geteilterZugang(libraryId?: string): Promise<GeteilterZugang> {
  return waehleUmsetzung(
    { mongodb: mongoGeteilterZugang, postgres: ohneGeteiltenZugang, webInstanz: zugangUeberWebInstanz },
    libraryId === undefined ? undefined : { libraryId },
  )
}
