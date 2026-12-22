/**
 * @fileoverview Eine Quelle samt Familie in eine andere Library geben — der
 * EINE Weg fuer Bruecke und App (Vorhaben 5, Welle BR7; ADR 0007).
 *
 * `familie_uebergeben` (Bruecke) und die Route
 * `POST /api/library/[libraryId]/in-library-kopieren` (App) rufen beide
 * {@link uebergibFamilieAlsPerson}. Hier liegen: Eingabe pruefen, Rechte
 * (`pruefeUebergabeRechte`), Ports, Protokoll in BEIDEN Libraries. Der Ablauf
 * selbst bleibt in `shadow-twin/transfer-family.ts`.
 *
 * Protokoll: ein Eintrag in A (auch eine Ablehnung steht dort) und, sobald die
 * Rechte stehen, ein Eintrag in B — beide mit derselben Begruendung und dem Kanal.
 *
 * @module uebergabe
 */
import 'server-only'
import { bestimmeSlugs } from '@/lib/library-adresse/slug'
import { mitProtokoll } from '@/lib/mcp/protokoll'
import { resolveFolderIdByPath, resolveItemByPath } from '@/lib/mcp/resolve-folder'
import { requireProvider } from '@/lib/mcp/tool-shared'
import { LibraryService } from '@/lib/services/library-service'
import { uebergibFamilie, type TransferErgebnis } from '@/lib/shadow-twin/transfer-family'
import type { Herkunft } from '@/lib/shadow-twin/verweis-datei'
import { nimmKopieAuf, type Aufnahme } from './kopie-aufnehmen'
import { bauePorts } from './uebergabe-ports'
import { pruefeUebergabeRechte } from './uebergabe-rechte'

export interface UebergabeAuftrag {
  userEmail: string
  vonLibraryId: string
  /** Genau eines: sourceId ODER quellPfad. */
  sourceId?: string
  quellPfad?: string
  nachLibraryId: string
  /** Genau eines: nachOrdnerId ODER nachOrdnerPfad. Die oberste Ebene ist `nachOrdnerId: 'root'`. */
  nachOrdnerId?: string
  nachOrdnerPfad?: string
  herkunft: Herkunft
  vorschau: boolean
  /** P3: die Kopie gleich in Galerie und Suche von B aufnehmen (nur diese Quelle). */
  aufnehmen: boolean
  /** Sprache der Transformation fuer die Aufnahme; Pflicht, wenn `aufnehmen`. */
  sprache?: string
  begruendung: string
  kanal: 'bruecke' | 'app'
}

export interface UebergabeAntwort extends TransferErgebnis {
  hinweis: string
  /** Nur gesetzt, wenn `aufnehmen` verlangt war. */
  aufnahme?: Aufnahme
}

/** Slug der Ziel-Library — nur fuer eigene Libraries bestimmbar (wie bibliotheken_auflisten). */
async function slugDerZielLibrary(userEmail: string, nachLibraryId: string): Promise<string | null> {
  const eigene = bestimmeSlugs(await LibraryService.getInstance().getUserLibraries(userEmail))
  const eintrag = eigene.find((s) => s.libraryId === nachLibraryId)
  if (eintrag === undefined) return null // geteilte Library: Verweis ohne @-Adresse, Name und Pfad stehen drin
  return eintrag.slug
}

export async function uebergibFamilieAlsPerson(a: UebergabeAuftrag): Promise<UebergabeAntwort> {
  const vorschau = a.vorschau ? { modus: 'vorschau' as const } : {}
  const kopf = { werkzeug: 'familie_uebergeben', akteur: a.userEmail, begruendung: a.begruendung, kanal: a.kanal, ...vorschau }
  return mitProtokoll(
    { ...kopf, libraryId: a.vonLibraryId, ...(a.sourceId ? { sourceId: a.sourceId } : {}), ...(a.quellPfad ? { pfad: a.quellPfad } : {}) },
    async () => {
      if ((a.sourceId === undefined) === (a.quellPfad === undefined)) throw new Error('Genau eines: sourceId ODER quellPfad')
      if ((a.nachOrdnerId === undefined) === (a.nachOrdnerPfad === undefined)) throw new Error('Genau eines: nachOrdnerId ODER nachOrdnerPfad')
      if (a.aufnehmen && !a.sprache) throw new Error('aufnehmen braucht die Sprache der Transformation (z. B. "de")')
      const { von, nach } = await pruefeUebergabeRechte({ userEmail: a.userEmail, vonLibraryId: a.vonLibraryId, nachLibraryId: a.nachLibraryId, herkunft: a.herkunft })
      return mitProtokoll(
        { ...kopf, libraryId: a.nachLibraryId, ...(a.nachOrdnerPfad ? { pfad: a.nachOrdnerPfad } : {}), ...(a.nachOrdnerId ? { folderId: a.nachOrdnerId } : {}) },
        async () => {
          const providerVon = await requireProvider(a.userEmail, a.vonLibraryId)
          const providerNach = await requireProvider(a.userEmail, a.nachLibraryId)
          const sourceId = a.sourceId ?? (await resolveItemByPath(providerVon, a.quellPfad as string, 'file')).id
          const zielOrdnerId = a.nachOrdnerId ?? (await resolveFolderIdByPath(providerNach, a.nachOrdnerPfad as string))
          const slugNach = await slugDerZielLibrary(a.userEmail, a.nachLibraryId)
          const ergebnis = await uebergibFamilie({
            von: { libraryId: a.vonLibraryId, libraryName: von.label, provider: providerVon },
            nach: { libraryId: a.nachLibraryId, libraryName: nach.label, provider: providerNach },
            sourceId, zielOrdnerId, herkunft: a.herkunft, vorschau: a.vorschau,
          }, bauePorts({ userEmail: a.userEmail, von, providerVon, slugNach }))
          const aufnahme = a.aufnehmen && !a.vorschau
            ? { aufnahme: await nimmKopieAuf({ userEmail: a.userEmail, nachLibraryId: a.nachLibraryId, zielOrdnerId, ergebnis, sprache: a.sprache as string }) }
            : {}
          return {
            ...ergebnis,
            ...aufnahme,
            hinweis: ergebnis.vorschau
              ? 'Nur Plan — mit vorschau: false ausfuehren.'
              : a.aufnehmen
                ? 'Danach in beiden Libraries abdeckung_scannen (Teilbaum). Die Aufnahme in Galerie und Suche laeuft als Job (aufnahme.jobId, job_status).'
                : 'Danach in beiden Libraries abdeckung_scannen (Teilbaum). In Galerie und Suche der Ziel-Library steht die Kopie erst mit '
                  + 'aufnehmen: true bei der Uebergabe oder nach index_aktualisieren (Owner oder Prozessbegleitung der Ziel-Library).',
          }
        },
      )
    },
  )
}
