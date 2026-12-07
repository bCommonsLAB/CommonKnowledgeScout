/**
 * @fileoverview `POST /api/geraete/fern` — Fern-Route fuer verbundene Geraete
 * (Welle O4). Logik und Sicherheitsregeln: `src/lib/geraete/fern-route.ts`.
 */
import type { NextResponse } from 'next/server'
import { beantworteFernAufruf } from '@/lib/geraete/fern-route'

export async function POST(request: Request): Promise<NextResponse> {
  return beantworteFernAufruf(request)
}
