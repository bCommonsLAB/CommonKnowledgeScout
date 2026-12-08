/**
 * @fileoverview Fern-Aufruf `secretary.zugang` (Owner-Entscheid E10, 08.12.2026).
 *
 * Im Buero-Modus ruft jedes Geraet den Secretary selbst auf, damit die
 * Web-Instanz nicht belastet wird. Beim Verbinden holt die App dafuer je
 * Library Adresse und Schluessel; niemand tippt ihn ab.
 *
 * - Recht `library-mitgestalten`: Auftraege kosten Geld; Leserinnen bekommen
 *   keinen Schluessel (403 aus der Fern-Route, bevor dieser Eintrag laeuft).
 * - Quelle ist allein `resolveLibrarySecretaryConfig`. Nur ein EIGENER
 *   Zugang der Library geht hinaus. Nutzt die Library den Zugang der
 *   Web-Instanz (Server-Umgebung), bleibt der an der Web-Instanz: Er gehoert
 *   dem Betrieb, nicht der Library, und gaelte fuer alle Libraries.
 * - Ins Protokoll kommt nur, DASS uebergeben wurde (Library, Geraet), nie
 *   Adresse mit Schluessel oder der Schluessel selbst.
 *
 * Sperren (Uebergang, E10 Punkt 2): den Schluessel der Library tauschen;
 * Geraete holen den neuen beim naechsten Abruf der Liste. Ein widerrufenes
 * Geraet bekommt nichts mehr (401).
 */
import 'server-only'
import { resolveLibrarySecretaryConfig } from '@/lib/external-jobs/secretary-url'
import { libraryAus, type FernEintrag } from './fern-eintrag'
import type { SecretaryZugangAntwort } from './secretary-zugang-typen'

const OHNE_EIGENEN =
  'Diese Library nutzt den Secretary der Web-Instanz und hat keinen eigenen Zugang. ' +
  'Für Aufträge auf diesem Gerät: unter Einstellungen → Verbindung einen eigenen Secretary eintragen, ' +
  'oder die Besitzerin trägt an der Web-Instanz einen Zugang für die Library ein.'

export const FERN_SECRETARY: Record<string, FernEintrag> = {
  'secretary.zugang': {
    recht: 'library-mitgestalten',
    ausfuehren: async (k): Promise<SecretaryZugangAntwort> => {
      const library = libraryAus(k)
      const { override, source } = resolveLibrarySecretaryConfig(library)
      const adresse = override.overrideBaseUrl?.trim() ?? ''
      const schluessel = override.overrideApiKey?.trim() ?? ''
      if (source !== 'library-custom' || adresse === '' || schluessel === '') {
        console.info('[Fern-Route] Secretary-Zugang nicht übergeben: Library ohne eigenen Zugang', {
          libraryId: library.id, geraet: k.person.kennung,
        })
        return { ok: true, zugang: null, grund: 'library-ohne-eigenen-zugang', meldung: OHNE_EIGENEN }
      }
      console.info('[Fern-Route] Secretary-Zugang übergeben', { libraryId: library.id, geraet: k.person.kennung, art: 'library' })
      return { ok: true, zugang: { adresse, schluessel, art: 'library' } }
    },
  },
}
