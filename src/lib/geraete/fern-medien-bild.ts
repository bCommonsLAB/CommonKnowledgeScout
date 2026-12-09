/**
 * @fileoverview Fern-Aufruf `medien.bildHochladen`: Bild einer oeffentlichen Datei in die Medienablage (Welle H4b-2).
 *
 * Ein Geraet transkribiert eine PDF- oder Office-Datei einer verbundenen
 * Library selbst (H4b). Die Bilder einer oeffentlichen Datei muessen dorthin,
 * wo Leser sie erreichen: in die Medienablage der Web-Instanz. Die Ablage des
 * Geraets erreicht sonst niemand.
 *
 * Recht `library-mitgestalten`: Es schreibt Gemeinsames der Library, wie
 * Twins und Index. Die Web-Instanz prueft bei jedem Aufruf:
 * - nur die Argumente `quelle`, `bereich`, `inhaltsTyp`, `daten`;
 * - Inhaltstyp aus `BILD_INHALTSTYPEN`, und die ersten Bytes passen dazu;
 * - Groesse 1 Byte bis `BILD_MAX_BYTES`, base64 streng;
 * - den Pfad setzt sie selbst: Hash aus dem Inhalt, Endung aus dem Typ,
 *   Library aus der Rechtepruefung (`uploadImageToScope`).
 *
 * Interne Dateien (E16) erreichen diesen Aufruf nicht: Das Geraet laesst ihre
 * Bilder im Twin-Ordner (F2), und vor jedem Upload steht der Waechter in
 * `uploadBinaryFragment`. Ausnahme seit H4b-4: einzeln freigegebene Bilder
 * einer internen Datei, die der Ingest veroeffentlicht (`interne-medien.ts`,
 * `freigegebene_bilder`). Antwort: `{ ok, adresse, hash, vorhanden }`.
 */
import 'server-only'
import { resolveMediaConfig } from '@/lib/media/create-media-store'
import { AzureStorageService, calculateImageHash } from '@/lib/services/azure-storage-service'
import { FernArgumentFehler, text } from './fern-argumente'
import { libraryAus, type FernEintrag } from './fern-eintrag'
import { BILD_INHALTSTYPEN, BILD_MAX_BYTES, BILD_QUELLE_MUSTER, istBildBereich, istBildInhaltstyp, type BildAntwort } from './medien-bild-format'

const ERLAUBTE_ARGUMENTE = new Set(['quelle', 'bereich', 'inhaltsTyp', 'daten'])
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/

/** Die ersten Bytes je Inhaltstyp: Ein falsch etikettiertes Bild geht nicht durch. */
function passtZumTyp(inhalt: Buffer, typ: string): boolean {
  const kopf = (n: number) => inhalt.subarray(0, n)
  switch (typ) {
    case 'image/jpeg':
      return kopf(3).equals(Buffer.from([0xff, 0xd8, 0xff]))
    case 'image/png':
      return kopf(8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    case 'image/gif':
      return kopf(4).toString('latin1') === 'GIF8'
    case 'image/webp':
      return kopf(4).toString('latin1') === 'RIFF' && inhalt.subarray(8, 12).toString('latin1') === 'WEBP'
    default:
      throw new Error(`Inhaltstyp ${typ} steht in der Liste, hat aber keine Prüfung der ersten Bytes.`)
  }
}

/** base64 streng lesen; die Laenge wird vor dem Dekodieren begrenzt. */
export function bildInhaltLesen(daten: string): Buffer {
  if (daten.length > Math.ceil(BILD_MAX_BYTES / 3) * 4 + 4) {
    throw new FernArgumentFehler(`Das Bild ist größer als ${BILD_MAX_BYTES} Bytes.`)
  }
  if (daten.length % 4 !== 0 || !BASE64.test(daten)) throw new FernArgumentFehler('Argument „daten“ ist kein gültiges base64.')
  const inhalt = Buffer.from(daten, 'base64')
  if (inhalt.length === 0 || inhalt.length > BILD_MAX_BYTES) {
    throw new FernArgumentFehler(`Das Bild muss 1 bis ${BILD_MAX_BYTES} Bytes groß sein.`)
  }
  return inhalt
}

export const FERN_MEDIEN_BILD: Record<string, FernEintrag> = {
  'medien.bildHochladen': {
    recht: 'library-mitgestalten',
    ausfuehren: async (k): Promise<BildAntwort & { ok: true }> => {
      const fremd = Object.keys(k.argumente).filter((name) => !ERLAUBTE_ARGUMENTE.has(name))
      if (fremd.length > 0) throw new FernArgumentFehler(`Unbekannte Argumente für „medien.bildHochladen“: ${fremd.join(', ')}`)
      const quelle = text(k.argumente, 'quelle')
      if (!BILD_QUELLE_MUSTER.test(quelle)) throw new FernArgumentFehler('Argument „quelle“ hat keine gültige Form.')
      const bereich = k.argumente.bereich
      if (!istBildBereich(bereich)) throw new FernArgumentFehler('Argument „bereich“ muss „books“ oder „sessions“ sein.')
      const typ = k.argumente.inhaltsTyp
      if (!istBildInhaltstyp(typ)) {
        throw new FernArgumentFehler(`Inhaltstyp ${JSON.stringify(typ)} nimmt die Medienablage nicht an. Erlaubt: ${Object.keys(BILD_INHALTSTYPEN).join(', ')}.`)
      }
      const inhalt = bildInhaltLesen(text(k.argumente, 'daten'))
      if (!passtZumTyp(inhalt, typ)) throw new FernArgumentFehler(`Der Inhalt ist kein Bild vom Typ ${typ}.`)

      const library = libraryAus(k)
      const ablage = resolveMediaConfig(library.config)
      if (!ablage) throw new FernArgumentFehler(`Die Library ${library.id} hat an der Web-Instanz keine Medienablage.`)
      const dienst = new AzureStorageService(library.config)
      const hash = calculateImageHash(inhalt)
      const endung = BILD_INHALTSTYPEN[typ]
      const vorhanden = await dienst.getImageUrlByHashWithScope(ablage.containerName, library.id, bereich, quelle, hash, endung)
      if (vorhanden) return { ok: true, adresse: vorhanden, hash, vorhanden: true }
      const adresse = await dienst.uploadImageToScope(ablage.containerName, library.id, bereich, quelle, hash, endung, inhalt, typ)
      return { ok: true, adresse, hash, vorhanden: false }
    },
  },
}
