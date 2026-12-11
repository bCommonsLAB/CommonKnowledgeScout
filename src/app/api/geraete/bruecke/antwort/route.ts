/**
 * @fileoverview `POST /api/geraete/bruecke/antwort` — Ergebnis eines Auftrags
 * an genau dieses Geraet (Welle H6, E22). Logik: `src/lib/geraete/bruecke-routen.ts`.
 */
import type { NextResponse } from 'next/server'
import { beantworteAntwort } from '@/lib/geraete/bruecke-routen'

export async function POST(request: Request): Promise<NextResponse> {
  return beantworteAntwort(request)
}
