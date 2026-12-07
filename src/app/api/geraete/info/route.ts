/**
 * @fileoverview `GET /api/geraete/info` — Kennzeichen einer Web-Instanz, die
 * Geraete verbindet (Welle O4). Offen: Die App prueft damit vor dem
 * Anmelde-Fenster, ob unter der eingegebenen Adresse wirklich eine
 * KnowledgeScout-Web-Instanz antwortet. Enthaelt nichts Geheimes.
 */
import { NextResponse } from 'next/server'
import { GERAETE_INFO } from '@/lib/geraete/geraete-info'

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(GERAETE_INFO, { headers: { 'Cache-Control': 'no-store' } })
}
