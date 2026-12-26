/**
 * @fileoverview Gemeinsamer Eingang der Routen unter `quellen/`: Person aus der
 * Sitzung, Library, Recht (Owner und Co-Creators), Speicher. Gaeste bekommen
 * weder Vorschau noch Liste.
 *
 * @module quelle-loeschen
 */
import 'server-only'
import { NextResponse } from 'next/server'
import { sitzungsPerson } from '@/lib/auth/sitzungs-email'
import { FileLogger } from '@/lib/debug/logger'
import { mitgestaltenRechtAntwort } from '@/lib/library-access/mitgestalten-recht'
import { LibraryService } from '@/lib/services/library-service'
import { grenzStatus } from '@/lib/storage/library-grenze'
import { getServerProvider } from '@/lib/storage/server-provider'
import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import { MitloeschenFehler } from './spuren-arten'

export interface QuellenZugang { library: Library; userEmail: string; provider: StorageProvider }

/** Fuehrt `tun` mit geprueftem Zugang aus; `pruefe` wirft vorher bei einer ungueltigen Anfrage. */
export async function mitQuellenZugang<T>(
  libraryId: string, was: string, lies: () => T | null, tun: (zugang: QuellenZugang, eingabe: T) => Promise<unknown>,
): Promise<NextResponse> {
  try {
    const { email } = await sitzungsPerson()
    if (!email) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 })
    const abgelehnt = await mitgestaltenRechtAntwort(email, libraryId, was)
    if (abgelehnt) return abgelehnt
    const eingabe = lies()
    if (eingabe === null) return NextResponse.json({ error: 'Es fehlt die Angabe, um welche Datei es geht.' }, { status: 400 })
    const library = await LibraryService.getInstance().getLibrary(email, libraryId)
    if (!library) return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 })
    const provider = await getServerProvider(email, libraryId)
    return NextResponse.json(await tun({ library, userEmail: email, provider }, eingabe))
  } catch (error) {
    const meldung = error instanceof Error ? error.message : String(error)
    if (error instanceof MitloeschenFehler) return NextResponse.json({ error: meldung }, { status: 400 })
    FileLogger.error('api/quellen', `${was} fehlgeschlagen`, { libraryId, error: meldung })
    return NextResponse.json({ error: meldung }, { status: grenzStatus(error) ?? 500 })
  }
}

/** Kennung einer Datei oder eines Ordners; der Hauptordner zaehlt nicht. */
export const istKennung = (wert: unknown): wert is string => typeof wert === 'string' && wert !== '' && wert !== 'root'
