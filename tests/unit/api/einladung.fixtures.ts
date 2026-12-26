/** Gemeinsames fuer die Einladungs-Tests (26.12.2026): erfundene Personen, Mails und Konten ersetzt. */
import { vi } from 'vitest'
import { NextRequest } from 'next/server'
import { attrappe } from '../db/mongo-attrappe'
import { BEGLEITUNG, CO, LESERIN, LIB, MITWIRKEND, MODERATION, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

export const FREMD = 'fremd@example.org'
export const NEU = 'neu@example.org'
/** LESERIN hat bewusst keinen Namen im Konto. */
export const NAMEN: Record<string, string> = { [OWNER]: 'Ona Owner', [CO]: 'Coco Creator', [BEGLEITUNG]: 'Bea Gleitung', [MODERATION]: 'Mo Deration', [MITWIRKEND]: 'Mit Wirkend' }
const konto = (email: string) => ({ emailAddresses: [{ emailAddress: email }], firstName: NAMEN[email] ?? null })

export const h = { auth: vi.fn(), currentUser: vi.fn(), getUserList: vi.fn(), mail: vi.fn() }
export const authAttrappe = () => ({
  auth: h.auth, currentUser: h.currentUser, clerkClient: async () => ({ users: { getUserList: h.getUserList } }),
})

export const idParams = { params: Promise.resolve({ id: LIB }) }
export const anfrage = (body?: object, methode = body ? 'POST' : 'GET') =>
  new NextRequest(`http://localhost/api/libraries/${LIB}/x`, { method: methode, ...(body ? { body: JSON.stringify(body) } : {}) })

export function als(email: string | null): void {
  h.auth.mockResolvedValue({ userId: email ? `u-${email}` : null })
  h.currentUser.mockResolvedValue(email ? konto(email) : null)
}

/** Ergebnis der ersten Person, dazu der Status der Antwort. */
export async function ersteAntwort(res: Response): Promise<{ status: number; ergebnis?: string; grund?: string; mailVersendet?: boolean }> {
  const daten = (await res.clone().json()) as { personen?: Array<{ ergebnis: string; grund?: string; mailVersendet?: boolean }> }
  return { status: res.status, ...(daten.personen?.[0] ?? {}) }
}
/** Als waere eine gute Stunde vergangen: alles Gesammelte geht hinaus. */
export async function nachEinerStunde(): Promise<number> {
  // Erst hier laden: Das Modul haengt an der Anmelde-Attrappe, die diese Datei braucht.
  const { sendeFaelligeEinladungsInfos } = await import('@/lib/library-access/einladung/sammel-info')
  return sendeFaelligeEinladungsInfos(new Date(Date.now() + 61 * 60_000))
}
export const mails = (art?: string) => h.mail.mock.calls.filter(([a]) => !art || a === art).map(([, m]) => m as { To: Array<{ Email: string }>; TextPart: string; HTMLPart: string; Subject: string })
export const empfaenger = (art?: string) => mails(art).map((m) => m.To.map((t) => t.Email).join()).sort()
export const personenEreignisse = () => attrappe.sammlung('aktions_protokoll').docs.map((d) => d.personenEreignis).filter(Boolean)

export async function einrichten(config: Record<string, unknown> = {}): Promise<void> {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.example.org')
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.clearAllMocks()
  h.mail.mockResolvedValue(true)
  h.getUserList.mockImplementation(async ({ emailAddress }: { emailAddress: string[] }) => ({ data: emailAddress.map(konto) }))
  await rollenAnlegen({}, { publicPublishing: { publicName: 'Mein Raum' }, ...config })
  for (const d of attrappe.sammlung('library_members').docs) d.addedBy = OWNER
}
