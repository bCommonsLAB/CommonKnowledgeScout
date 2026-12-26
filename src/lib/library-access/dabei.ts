/**
 * „Wer ist dabei?“ (Owner 26.12.2026): alle Personen einer Library mit Namen und
 * Rolle, fuer alle, die selbst dabei sind (auch Gaeste). Wer nicht dabei ist,
 * bekommt 404, auch bei oeffentlichen Libraries: keine Namen, keine Anzahl.
 * E-Mail-Adressen verlassen den Server nicht; einzige Ausnahme ist die Adresse,
 * die jemand bei der eigenen, noch offenen Einladung selbst eingegeben hat.
 */

import 'server-only'
import { normalizeEmail } from '@/lib/auth/user-email'
import { listAccessRequestsForLibrary } from '@/lib/repositories/library-access-repo'
import { satzAusGast, satzAusMitglied, satzAusWechsel, type EinladungsSatz } from '@/lib/repositories/library-einladungen-repo'
import { alsOffeneEinladung } from '@/lib/repositories/library-rollenwechsel'
import { canReadLibrary, listMembers } from '@/lib/repositories/library-members-repo'
import { LibraryService } from '@/lib/services/library-service'
import type { Dabei, DabeiPerson, DabeiRolle, OffeneEinladung } from '@/types/library-dabei'
import type { EinladeRolle, Einwand } from '@/types/library-einladung'
import { EinladungFehler } from './einladung/fehler'
import { einladeRecht } from './einladung/recht'
import { darfZuruecknehmen } from './einladung/zurueckziehen'
import { verlangeClerkNamen } from './mitglieder-fuer-begleitung'
import { ordnerZugriff } from './zugriffe/ordner-zugriff'

/** Interner Eintrag mit Adressen; geht nie hinaus. */
export interface Eintrag {
  email: string
  rolle: DabeiRolle
  begleitet: boolean
  von: string | null
  offen: boolean
  seit: Date
  eingeladenAls?: string
  einwaende: Einwand[]
  satz: EinladungsSatz | null
}

export const REIHENFOLGE: Readonly<Record<DabeiRolle, number>> = { owner: 0, 'co-creator': 1, moderator: 2, contributor: 3, reader: 4 }

/** Alle Personen der Library, dann die offenen Einladungen. Auch Grundlage von „Wer hat Zugriff?“ (`zugriffe/`). */
export async function eintraege(libraryId: string, owner: string): Promise<Eintrag[]> {
  const [mitglieder, gaeste] = await Promise.all([listMembers(libraryId), listAccessRequestsForLibrary(libraryId)])
  const alle: Eintrag[] = [{ email: owner, rolle: 'owner', begleitet: false, von: null, offen: false, seit: new Date(0), einwaende: [], satz: null }]
  // Eine angebotene neue Rolle steht zusaetzlich bei den offenen Einladungen; die alte gilt weiter.
  const angebote = mitglieder.flatMap((m) => alsOffeneEinladung(m) ?? [])
  const wechsel = new Map(mitglieder.map((m) => [m.rollenwechsel?.id, satzAusWechsel(m)]))
  for (const m of [...mitglieder, ...angebote]) {
    const status = m.status ?? 'active'
    if (status === 'declined' || m.role === 'owner') continue
    alle.push({
      email: normalizeEmail(m.userEmail), rolle: m.role, begleitet: m.prozessbegleitung === true, // Sehr alte Eintraege tragen nicht, wer eingeladen hat.
      von: m.addedBy ? normalizeEmail(m.addedBy) : null,
      offen: status === 'pending', seit: new Date(m.addedAt), eingeladenAls: m.eingeladenAls, einwaende: m.einwaende ?? [], satz: (m.einladungId && wechsel.get(m.einladungId)) || satzAusMitglied(m),
    })
  }
  for (const g of gaeste) {
    const eingeladen = g.source === 'moderatorInvite'
    // Offene Selbst-Anfragen sind keine Einladungen; sie stehen unter „Zugriffsanfragen“.
    if (g.status === 'rejected' || (g.status === 'pending' && !eingeladen)) continue
    alle.push({
      email: normalizeEmail(g.userEmail), rolle: 'reader', begleitet: false, von: eingeladen && g.invitedBy ? normalizeEmail(g.invitedBy) : null,
      offen: g.status === 'pending', seit: new Date(g.requestedAt), eingeladenAls: g.eingeladenAls, einwaende: g.einwaende ?? [], satz: satzAusGast(g),
    })
  }
  // Wer schon als Gast las und dann Mitglied wurde, zaehlt einmal: Owner vor Mitglied vor Gast.
  const einmal = (liste: Eintrag[]) => liste.filter((e, i) => liste.findIndex((f) => f.email === e.email) === i)
  const dabei = einmal(alle.filter((e) => !e.offen))
  return [...dabei, ...einmal(alle.filter((e) => e.offen))]
}

export async function werIstDabei(libraryId: string, anfragend: string): Promise<Dabei> {
  const ich = normalizeEmail(anfragend)
  if (!(await canReadLibrary(libraryId, ich))) throw new EinladungFehler('Bibliothek nicht gefunden', 404)
  const gefunden = await LibraryService.getInstance().findOwnerEmailForLibraryId(libraryId)
  if (!gefunden) throw new Error(`Owner der Library ${libraryId} nicht gefunden`)
  const recht = await einladeRecht(libraryId, ich)
  const alle = (await eintraege(libraryId, normalizeEmail(gefunden))).filter((e) => !e.offen || recht)
  const namen = await verlangeClerkNamen([...new Set(alle.flatMap((e) => [e.email, ...(e.von ? [e.von] : []), ...e.einwaende.map((w) => w.von)]))])
  const name = (email: string): string | null => namen.get(normalizeEmail(email)) ?? null

  // Moderation erfaehrt nicht, wer den Ordner direkt oeffnen kann.
  const imOrdner = recht && recht.als !== 'moderator' ? await ordnerZugriff(libraryId, alle.map((e) => e.email)) : new Map<string, never>()

  const gemeinsam = (e: Eintrag) => ({
    name: name(e.email) ?? e.eingeladenAls ?? null,
    eingeladenVon: e.von ? { name: name(e.von) } : null,
    ...(recht && e.satz && darfZuruecknehmen(e.satz, recht, ich) ? { einladungId: e.satz.id, ...(imOrdner.has(e.email) ? { oeffnetOrdner: imOrdner.get(e.email) } : {}) } : {}),
    ...(e.einwaende.length > 0 && (recht?.als === 'owner' || e.von === ich)
      ? { einwaende: e.einwaende.map((w) => ({ von: name(w.von), grund: w.grund, zeit: new Date(w.zeit).toISOString() })) } : {}),
  })
  const personen: DabeiPerson[] = alle.filter((e) => !e.offen)
    .map((e) => ({ ...gemeinsam(e), rolle: e.rolle, begleitet: e.begleitet, ich: e.email === ich }))
    .sort((a, b) => REIHENFOLGE[a.rolle] - REIHENFOLGE[b.rolle] || Number(a.name === null) - Number(b.name === null) || (a.name ?? '').localeCompare(b.name ?? ''))
  const offen: OffeneEinladung[] = alle.filter((e) => e.offen)
    .sort((a, b) => b.seit.getTime() - a.seit.getTime())
    .map((e) => ({ ...gemeinsam(e), rolle: e.rolle as EinladeRolle, seit: e.seit.toISOString(),
      ...(e.satz && e.von !== ich && e.email !== ich && !e.einwaende.some((w) => normalizeEmail(w.von) === ich) ? { einwandId: e.satz.id } : {}),
      ...(e.von === ich ? { adresse: e.email } : {}) }))
  return { personen, offen: recht ? offen : null, darfEinladen: recht !== null }
}
