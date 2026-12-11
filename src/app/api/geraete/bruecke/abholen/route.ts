/**
 * @fileoverview `POST /api/geraete/bruecke/abholen` — Long-Poll des Geraets
 * (Welle H6, E22). Logik und Sicherheitsregeln: `src/lib/geraete/bruecke-routen.ts`.
 */
import type { NextResponse } from 'next/server'
import { beantworteAbholen } from '@/lib/geraete/bruecke-routen'

/** Das Abholen haelt die Anfrage bis zu 25 s offen. */
export const maxDuration = 60

export async function POST(request: Request): Promise<NextResponse> {
  return beantworteAbholen(request)
}
