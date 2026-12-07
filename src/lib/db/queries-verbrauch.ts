/**
 * Fragen eines Monats fuer die Verbrauchsseite (10.11.2026): nur die Felder,
 * aus denen Kosten und Energie gerechnet werden, dazu das Sprachmodell und die Art
 * des Eintrags. Themenuebersichten (`toc`) zaehlen mit (Owner 04.12.2026): Sie
 * sind eine Frage an das Sprachmodell wie jede andere und kosten oft am meisten;
 * die Liste kennzeichnet sie. Unbeantwortete Eintraege bleiben draussen.
 */

import 'server-only'
import { fragenSpeicher } from './queries-repo'
import type { VerbrauchZeile } from '@/lib/verbrauch/rechnen'

/** Obergrenze je Monat; wird sie erreicht, sagt die Antwort das (`abgeschnitten`). */
export const VERBRAUCH_MAX_ZEILEN = 20000

export async function listVerbrauchZeilen(args: { libraryId: string; von: Date; bis: Date }): Promise<{ zeilen: VerbrauchZeile[]; abgeschnitten: boolean }> {
  const rows = await (await fragenSpeicher()).verbrauchZeilen(args.libraryId, args.von, args.bis, VERBRAUCH_MAX_ZEILEN)
  return { zeilen: rows, abgeschnitten: rows.length >= VERBRAUCH_MAX_ZEILEN }
}
