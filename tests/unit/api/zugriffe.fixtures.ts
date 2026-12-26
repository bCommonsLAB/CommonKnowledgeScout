/** Gemeinsames fuer „Wer hat Zugriff?“: Library auf einer Nextcloud-Verbindung, nachgebauter Provider. */
import { vi } from 'vitest'
import type { ZugriffEintrag, ZugriffeErgebnis, ZugriffeTeilweise } from '@/lib/storage/types'
import { LibraryService } from '@/lib/services/library-service'
import type { Library } from '@/types/library'
import { attrappe } from '../db/mongo-attrappe'
import { einrichten } from './einladung.fixtures'
import { LIB, OWNER } from './rollen-routen.fixtures'

export const z = { liesZugriffe: vi.fn<() => Promise<ZugriffeErgebnis>>(), getProvider: vi.fn() }
export const fabrikAttrappe = () => ({
  getServerStorageFactory: () => ({ setApiBaseUrl: vi.fn(), setUserEmail: vi.fn(), setLibraries: vi.fn(), getProvider: z.getProvider }),
})

export const eintrag = (art: ZugriffEintrag['art'], name: string | null, email: string | null = null, recht: ZugriffEintrag['recht'] = 'aendern'): ZugriffEintrag =>
  ({ art, kennung: `kennung-${name ?? email ?? art}`, name, email, recht, herkunft: 'ordner' })

export const ergebnis = (eintraege: ZugriffEintrag[] = [], ueber: Partial<ZugriffeTeilweise> = {}): ZugriffeTeilweise => ({
  art: 'teilweise', speicher: 'nextcloud', eintraege, luecken: [], kontoName: 'Ona Konto',
  ordner: { name: 'Garten', besitz: 'verbindung', besitzerName: null, besitzerKennung: null, verbindungDarf: 'aendern' },
  adresse: { url: 'https://cloud.example.com/index.php/f/77', nurOwner: false }, ...ueber,
})

export const staende = () => attrappe.sammlung('library_zugriffsstand').docs

export async function aendereLibrary(ueber: Partial<Library>): Promise<void> {
  const service = LibraryService.getInstance()
  const alle = await service.getUserLibraries(OWNER)
  await service.updateUserLibraries(OWNER, alle.map((l) => (l.id === LIB ? { ...l, ...ueber } : l)), 'Owner')
}

export async function bereite(isPublic = false): Promise<void> {
  await einrichten({ publicPublishing: { publicName: 'Garten', isPublic, slugName: 'garten' } })
  await aendereLibrary({ type: 'nextcloud', path: '/Ablage/Garten', storageConnectionId: 'v-1' })
  z.liesZugriffe.mockReset().mockResolvedValue(ergebnis())
  z.getProvider.mockReset().mockResolvedValue({ name: 'Nachbau', liesZugriffe: z.liesZugriffe })
}
