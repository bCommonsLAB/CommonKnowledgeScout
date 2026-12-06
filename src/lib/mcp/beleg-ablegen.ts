/**
 * @fileoverview Weg B: hochgeladenen Beleg ablegen und die Sitzung abschliessen.
 *
 * @description
 * Derselbe Ablauf wie das Werkzeug `sitzung_abschliessen` (Archivpflege-
 * Sperre, `schliesseSitzungAb`, Protokoll) — nur dass der Beleg als Datei
 * kam (`beleg-upload.ts`) und die E8-Grenze durch
 * {@link BELEG_UPLOAD_MAX_BYTES} ersetzt ist. Das Ergebnis ist das von
 * `sitzung_abschliessen`, erweitert um die Pruefsumme der angekommenen
 * Bytes: der Aufrufer vergleicht `upload.sha256` mit `beleg.sha256`.
 *
 * @module mcp
 */

import { schliesseSitzungAb } from '@/lib/agent-view/sitzungen-register/abschluss/abschluss-dienst'
import { BELEG_UPLOAD_MAX_BYTES, type AbschlussErgebnis } from '@/lib/agent-view/sitzungen-register/abschluss/abschluss-typen'
import { leseAbschlussEingabe } from '@/lib/agent-view/sitzungen-register/abschluss/eingabe-lesen'
import { pruefeArchivpflege } from './archivpflege'
import type { BelegUpload } from './beleg-upload'
import { mitProtokoll } from './protokoll'
import { abschlussPorts } from './sitzung-abschluss-ports'
import { requireLibrary, requireProvider } from './tool-shared'

/** Name im Aktions-Protokoll (kein Werkzeug der Bruecke, sondern die Upload-Adresse). */
export const BELEG_UPLOAD_PROTOKOLL_NAME = 'beleg_hochladen'

export interface BelegAblageErgebnis extends AbschlussErgebnis {
  upload: { bytes: number; sha256: string }
}

export async function legeBelegAb(upload: BelegUpload, userEmail: string): Promise<BelegAblageErgebnis> {
  const { roh } = upload
  return mitProtokoll(
    {
      werkzeug: BELEG_UPLOAD_PROTOKOLL_NAME,
      libraryId: roh.libraryId,
      akteur: userEmail,
      begruendung: `Beleg einer Sitzung (${roh.quelle}) als Datei hochgeladen und abgeschlossen`,
      pfad: roh.vorhabenPfad,
      folderId: roh.vorhabenFolderId,
    },
    async () => {
      const library = await requireLibrary(userEmail, roh.libraryId)
      pruefeArchivpflege(library, 'sitzung_abschliessen')
      const eingabe = leseAbschlussEingabe({ ...roh, libraryId: library.id }, { textGrenzeBytes: BELEG_UPLOAD_MAX_BYTES })
      const provider = await requireProvider(userEmail, roh.libraryId)
      const ports = abschlussPorts({ library, userEmail, provider, jetzt: () => new Date().toISOString() })
      const ergebnis = await schliesseSitzungAb(eingabe, ports)
      return { ...ergebnis, upload: { bytes: upload.bytes, sha256: upload.sha256 } }
    },
  )
}
