/**
 * @fileoverview Ablage und Anzeige des Originals im Ingest (Welle Q2, Konzept v6 §2).
 *
 * @description
 * Der Ingest laedt an mehreren Stellen in den Web-Speicher (Folienbilder,
 * Cover, Anhaenge, Original-PDF). Welche davon duerfen, sagt EINE Entscheidung
 * (`src/lib/originale/ablage-entscheidung.ts`); dieses Modul rechnet sie einmal
 * je Ingest aus Library, Frontmatter und Freigabe und haelt die Folgen fuer die
 * Lesersicht an einer Stelle:
 *
 * - `original_display` steht in der Lesersicht, sobald er nicht `copy` ist —
 *   ohne Einstellung bleibt `docMetaJson` wie vor Q2.
 * - Darf das Original einer OEFFENTLICHEN Datei nicht in den Web-Speicher, verlieren `attachments_url`
 *   und `attachments_names` ihre Dateinamen (sie wuerden sonst hochgeladen
 *   bzw. als tote Namen angezeigt). Adressen (`http(s)`) bleiben stehen.
 * - Befunde (process_only + copy, link ohne Adresse) gehen ins Ergebnis.
 *
 * @module ingestion
 */

import type { Freigabe } from '@/lib/freigabe/freigabe'
import { originalEinstellungen, ORIGINAL_DISPLAY_FELD, type OriginalEinstellungen, type OriginalLibraryConfig } from '@/lib/originale/originale'
import {
  darfOriginalInWebSpeicher,
  darfSeitenbilderInWebSpeicher,
  linkZumOriginal,
  originalBefunde,
} from '@/lib/originale/ablage-entscheidung'
import { leseTraegerAdresse } from '@/lib/volltext/traeger-adressen'

export interface OriginaleImIngest {
  einstellungen: OriginalEinstellungen
  /** Freigabe der Datei; bei „intern“ regelt `publiziereInterneMedien` die Lesersicht. */
  freigabe: Freigabe
  /** Original, Anhaenge als Original und Tonspur-Fragment duerfen in den Web-Speicher. */
  originalKopie: boolean
  /** Seiten- und Folienbilder duerfen in den Web-Speicher (O-Q2). */
  seitenbilder: boolean
  /** Adresse des Originals (`original_url`), falls gueltig. */
  originalUrl: string | null
  /** Link zum Original fuer die Anzeige (nur bei `link` und Adresse). */
  link: string | null
  befunde: string[]
}

export function originaleImIngest(args: {
  libraryConfig: OriginalLibraryConfig | undefined
  meta: Record<string, unknown>
  freigabe: Freigabe
  wo: string
}): OriginaleImIngest {
  const einstellungen = originalEinstellungen({ libraryConfig: args.libraryConfig, frontmatter: [args.meta], wo: args.wo })
  const originalUrl = leseTraegerAdresse(args.meta).adresse?.url ?? null
  const frage = { freigabe: args.freigabe, einstellungen }
  return {
    einstellungen,
    freigabe: args.freigabe,
    originalKopie: darfOriginalInWebSpeicher(frage),
    seitenbilder: darfSeitenbilderInWebSpeicher(frage),
    originalUrl,
    link: linkZumOriginal({ einstellungen, originalUrl }),
    befunde: originalBefunde({ einstellungen, originalUrl }),
  }
}

function istAdresse(wert: unknown): boolean {
  return typeof wert === 'string' && /^https?:\/\//i.test(wert.trim())
}

/**
 * Lesersicht vor der Medien-Aufloesung: Werte setzen und Anhaenge zurueckhalten,
 * die nicht hochgeladen werden duerfen. Liefert die zurueckgehaltenen Namen.
 */
export function wendeOriginaleAufLesersichtAn(docMeta: Record<string, unknown>, o: OriginaleImIngest): string[] {
  if (o.einstellungen.display.wert !== 'copy') docMeta[ORIGINAL_DISPLAY_FELD] = o.einstellungen.display.wert
  // Interne Dateien: Anhaenge und Adressen regelt `publiziereInterneMedien` (E16/F3) wie vor Q2.
  if (o.originalKopie || o.freigabe !== 'oeffentlich') return []
  const urls = docMeta.attachments_url
  const namen = Array.isArray(docMeta.attachments_names) ? docMeta.attachments_names : null
  if (typeof urls === 'string' && urls.trim() !== '' && !istAdresse(urls)) {
    delete docMeta.attachments_url
    delete docMeta.attachments_names
    return [urls]
  }
  if (!Array.isArray(urls)) return []
  const zurueck: string[] = []
  const bleibtUrl: unknown[] = []
  const bleibtName: unknown[] = []
  urls.forEach((u, i) => {
    if (istAdresse(u)) {
      bleibtUrl.push(u)
      if (namen) bleibtName.push(namen[i])
    } else {
      zurueck.push(String(u))
    }
  })
  if (zurueck.length === 0) return []
  if (bleibtUrl.length > 0) {
    docMeta.attachments_url = bleibtUrl
    if (namen) docMeta.attachments_names = bleibtName
  } else {
    delete docMeta.attachments_url
    delete docMeta.attachments_names
  }
  return zurueck
}

/**
 * Original-PDF hochladen? (N7 geschlossen.) Bisher schaltete JEDER Wert in `url`
 * den Upload ab — eine unbeabsichtigte Hintertuer. Jetzt entscheidet die
 * Ablage-Regel. Bestandsschutz: Ist weder an der Library noch an der Datei
 * etwas eingestellt und `url` gesetzt, bleibt der Upload aus wie vor Q2; der
 * Hinweis nennt das, damit es nicht still geschieht. Wer die Kopie will,
 * setzt `original_display: copy` ausdruecklich.
 */
export function originalPdfHochladen(args: { originale: OriginaleImIngest; url: unknown }): { hochladen: boolean; hinweis: string | null } {
  const { originale } = args
  if (!originale.originalKopie) return { hochladen: false, hinweis: null }
  const urlGesetzt = typeof args.url === 'string' ? args.url.trim() !== '' : args.url != null
  if (urlGesetzt && originale.einstellungen.display.herkunft === 'vorgabe') {
    return {
      hochladen: false,
      hinweis: 'Original-PDF nicht hochgeladen: url ist gesetzt und original_display nicht eingestellt (Bestandsregel aus der Zeit vor Q2). Mit original_display: copy wird es hochgeladen.',
    }
  }
  return { hochladen: true, hinweis: null }
}
