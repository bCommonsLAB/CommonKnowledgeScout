/**
 * @fileoverview Wer steht als Urheber an einem Stueck? (ADR 0011 Punkt 2, ADR 0016)
 *
 * @module urheberschaft
 */

import 'server-only'
import { LOCAL_OWNER_EMAIL } from '@/lib/auth/local-owner'
import { normalizeEmail } from '@/lib/auth/user-email'
import { brauchtMongoForm } from '@/lib/db/umsetzung'
import { FileLogger } from '@/lib/debug/logger'
import { frontmatterDerTwins } from '@/lib/freigabe/freigabe-twin'
import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import { createMarkdownWithFrontmatter } from '@/lib/markdown/compose'
import { patchFrontmatter } from '@/lib/markdown/frontmatter-patch'
import { getShadowTwinsBySourceIds } from '@/lib/repositories/shadow-twin-repo'
import { LibraryService } from '@/lib/services/library-service'
import type { StorageProvider } from '@/lib/storage/types'
import { ERSTELLT_VON, IM_NAMEN_VON, QUELLE_ERSTELLT_VON, URHEBER_NACHGETRAGEN, leseUrheberFelder } from './felder'
import { istTechnischerPfad } from './ereignis'
import { sucheHochlader } from './quelle-urheber'

export interface Urheber {
  /** `null` nur auf dem Desktop ohne Anmeldung: Der feste lokale Besitzer ist ein Platzhalter, keine Person. */
  erstelltVon: string | null
  /** Besitzer, mit dessen Speicherzugang gearbeitet wurde; `null` = eigener Zugang. */
  imNamenVon: string | null
}

/**
 * Person einer schreibenden Handlung. Heute arbeitet jede Person ausser dem
 * Besitzer mit dessen Speicherzugang (ADR 0016, Modus `geliehen`). Ausnahme
 * `helfer`: Dort liegt der Ordner bei der Person selbst.
 */
export async function urheberDerHandlung(library: { id: string; type: string }, userEmail: string): Promise<Urheber> {
  const erstelltVon = normalizeEmail(userEmail)
  if (!erstelltVon) throw new Error('Urheberschaft: handelnde Person ohne E-Mail')
  if (erstelltVon === LOCAL_OWNER_EMAIL) return { erstelltVon: null, imNamenVon: null }
  if (library.type === 'helfer') return { erstelltVon, imNamenVon: null }
  const owner = await LibraryService.getInstance().findOwnerEmailForLibraryId(library.id)
  if (!owner) {
    // Kein Rateversuch: `erstellt_von` stimmt, `im_namen_von` bleibt „nicht bekannt“.
    FileLogger.warn('urheberschaft', 'Besitzer der Library nicht gefunden — im_namen_von bleibt leer', { libraryId: library.id })
    return { erstelltVon, imNamenVon: null }
  }
  const besitzer = normalizeEmail(owner)
  return { erstelltVon, imNamenVon: besitzer === erstelltVon ? null : besitzer }
}

/** Hochlader laut Protokoll; `null` = nicht bekannt. Ein Lesefehler wird geloggt, nicht geworfen. */
export async function hochladerLautProtokoll(libraryId: string, sourceId: string): Promise<string | null> {
  try {
    if (!brauchtMongoForm()) return null // Desktop: keine Protokoll-Sammlung (ereignisse-schreiben.ts)
    const { ereignisLeser } = await import('@/lib/repositories/aktions-protokoll-repo')
    return await sucheHochlader(sourceId, ereignisLeser(libraryId))
  } catch (error) {
    FileLogger.warn('urheberschaft', 'Hochlader nicht ermittelbar — gilt als nicht bekannt', {
      libraryId, sourceId, fehler: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/** Kennung und Name einer Quelldatei. */
export interface Quelle {
  id: string
  name: string
}

async function ausDerMarkdownQuelle(quelle: Quelle, provider: StorageProvider): Promise<string | null> {
  if (!/\.mdx?$/i.test(quelle.name)) return null
  try {
    const { blob } = await provider.getBinary(quelle.id)
    return leseUrheberFelder(parseFrontmatter(await blob.text()).meta)[ERSTELLT_VON] ?? null
  } catch (error) {
    FileLogger.warn('urheberschaft', 'Frontmatter der Quelle nicht lesbar', {
      sourceId: quelle.id, fehler: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * Wer hat die Quelle hochgeladen? Eine Markdown-Quelle sagt es selbst, sonst
 * der bestehende Twin, sonst das Protokoll. `null` = nicht bekannt.
 */
export async function urheberDerQuelle(args: { libraryId: string; quelle: Quelle; provider: StorageProvider | null }): Promise<string | null> {
  const { libraryId, quelle, provider } = args
  const ausDatei = provider ? await ausDerMarkdownQuelle(quelle, provider) : null
  if (ausDatei) return ausDatei
  const doc = (await getShadowTwinsBySourceIds({ libraryId, sourceIds: [quelle.id] })).get(quelle.id)
  for (const twin of frontmatterDerTwins(doc)) {
    const wert = leseUrheberFelder(twin.frontmatter)[QUELLE_ERSTELLT_VON]
    if (wert) return wert
  }
  return hochladerLautProtokoll(libraryId, quelle.id)
}

/** Die Felder eines selbst erstellten Stuecks; ohne geliehenen Zugang fehlt `im_namen_von`. */
export function felderDesUrhebers(urheber: Urheber): Record<string, string> {
  if (!urheber.erstelltVon) return {}
  return { [ERSTELLT_VON]: urheber.erstelltVon, ...(urheber.imNamenVon ? { [IM_NAMEN_VON]: urheber.imNamenVon } : {}) }
}

/**
 * Personen an einem Twin eintragen, den ein Weg OHNE Writer-Stempel erzeugt
 * (Bildanalyse, Bild-Sammelanalyse). Setzt alle drei Felder neu wie der Stempel.
 */
export async function mitPersonenAmTwin(markdown: string, args: {
  library: { id: string; type: string }; userEmail: string; quelle: Quelle; provider: StorageProvider
}): Promise<string> {
  const urheber = await urheberDerHandlung(args.library, args.userEmail)
  return patchFrontmatter(markdown, {
    [ERSTELLT_VON]: urheber.erstelltVon,
    [URHEBER_NACHGETRAGEN]: null,
    [IM_NAMEN_VON]: urheber.imNamenVon,
    [QUELLE_ERSTELLT_VON]: await urheberDerQuelle({ libraryId: args.library.id, quelle: args.quelle, provider: args.provider }),
  })
}

/**
 * NEUE Markdown-Datei einer Person: traegt `erstellt_von`/`im_namen_von` ein,
 * soweit die Datei sie nicht schon nennt. Alles andere bleibt Zeichen fuer
 * Zeichen, wie die Person es geschrieben hat: Der Text kommt von aussen, und
 * ein Neuschreiben koennte YAML verlieren, das unser Parser nicht kennt. Die
 * Zeilen selbst schreibt der eine Serializer (frontmatter-single-serializer).
 */
export function mitUrheberImMarkdown(roh: string, urheber: Urheber): string {
  // Ohne BOM am Anfang: Sonst haelt der Parser den Kopf fuer Text, und die Adressen gingen mit ihm in die Galerie.
  const text = roh.replace(/^\uFEFF/, '')
  const vorhanden = leseUrheberFelder(parseFrontmatter(text).meta)
  if (vorhanden[ERSTELLT_VON] || !urheber.erstelltVon) return text
  const block = createMarkdownWithFrontmatter('', felderDesUrhebers(urheber))
  const kopf = /^---\r?\n/.exec(text)
  // Nur ein geschlossener Block ist Frontmatter; eine Trennlinie am Anfang ist keiner.
  if (kopf && /\r?\n---\s*(\r?\n|$)/.test(text.slice(kopf[0].length - 1))) {
    const zeilen = block.replace(/^---\n/, '').replace(/---\n$/, '')
    return kopf[0] + zeilen + text.slice(kopf[0].length)
  }
  return block + text
}

/** Gilt die Regel oben fuer diese Datei? (Markdown, nicht in der technischen Ablage.) */
export function istMarkdownEinerPerson(pfad: string): boolean {
  return /\.mdx?$/i.test(pfad) && !istTechnischerPfad(pfad)
}
