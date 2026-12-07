/**
 * @fileoverview LLM Models API Route
 * 
 * @description
 * API Route für LLM-Modell-Konfigurationen. Gibt alle aktiven Modelle zurück,
 * sortiert nach order-Feld.
 * 
 * @route GET /api/llm-models
 * 
 * @returns Array von aktiven LLM-Modellen
 */

import { NextResponse, type NextRequest } from 'next/server'
import { getAllLlmModels } from '@/lib/db/llm-models-repo'

/**
 * GET /api/llm-models[?libraryId=…]
 * 
 * Gibt alle aktiven LLM-Modelle zurück, sortiert nach order-Feld. Mit
 * `libraryId` die fuer diese Library geltenden (verbundene Library: die ihrer
 * Web-Instanz, Welle H2).
 */
export async function GET(request: NextRequest) {
  try {
    const libraryId = request.nextUrl.searchParams.get('libraryId')
    const models = await getAllLlmModels(libraryId ? { libraryId } : undefined)
    return NextResponse.json(models)
  } catch (error) {
    console.error('[api/llm-models] Fehler beim Laden der Modelle:', error)
    return NextResponse.json(
      { error: 'Fehler beim Laden der LLM-Modelle' },
      { status: 500 }
    )
  }
}
















