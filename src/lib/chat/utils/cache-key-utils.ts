/**
 * @fileoverview Cache-Key Utilities für Chat-Queries
 * 
 * @description
 * Berechnet den Cache-Hash, unter dem der Server Antworten im Fragen-Log findet (Cache-Check).
 * Die frühere Duplikatsprüfung im Browser (createCacheKey/compareCacheKeys) ist am 19.12.2026
 * entfallen: Sie brach das Absenden einer schon gestellten Frage still ab.
 * 
 * @module chat
 */

import crypto from 'crypto'
import type { Character, AccessPerspective } from '@/lib/chat/constants'

/**
 * Interface für Cache-Hash-Parameter
 * 
 * Alle Felder, die eine Antwort bestimmen; gleiche Felder ergeben denselben Hash.
 */
export interface CacheHashParams {
  libraryId: string
  question: string
  queryType?: 'toc' | 'question'
  answerLength?: string // Antwortlänge-Parameter (Teil des Cache-Hashes)
  targetLanguage?: string
  character?: Character[]
  accessPerspective?: AccessPerspective[]
  socialContext?: string
  genderInclusive?: boolean
  retriever?: string
  facetsSelected?: Record<string, unknown>
  documentCount?: number // Anzahl der Dokumente in der Library (für Cache-Invalidierung bei neuen Dokumenten)
  llmModel?: string
  /** Aufgelöste Antwortregeln der Library (m2) — Teil des Prompts, also Teil des Hashes */
  antwortregeln?: string
  /** Labels und Wörterbuch der Facetten (m3) — bestimmen den Quellen-Header, also Teil des Hashes */
  facettenKontext?: string
}

/**
 * Normalisiert Facetten-Filter für Hash-Berechnung
 * 
 * Konvertiert Record<string, unknown> zu normalisiertem String für konsistente Hash-Berechnung.
 */
function normalizeFacetsForHash(facets?: Record<string, unknown>): string {
  if (!facets || Object.keys(facets).length === 0) return ''
  
  const normalized: Record<string, string[]> = {}
  Object.entries(facets).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      // Normalisiere Array-Werte: zu String, lowercase, sortiert
      normalized[key] = value.map(v => String(v).toLowerCase().trim()).filter(v => v.length > 0).sort()
    } else if (value !== undefined && value !== null) {
      normalized[key] = [String(value).toLowerCase().trim()].filter(v => v.length > 0).sort()
    }
  })
  
  // Sortiere Keys für konsistenten Vergleich
  const sortedKeys = Object.keys(normalized).sort()
  return JSON.stringify(sortedKeys.map(key => ({ [key]: normalized[key] })))
}

/**
 * Erstellt einen SHA-256 Hash aus Cache-relevanten Parametern
 * 
 * Diese Funktion normalisiert alle Werte (lowercase, sortiert Arrays) und berechnet
 * einen Hash für schnelle Cache-Lookups in der Datenbank.
 * 
 * @param params - Parameter für den Cache-Hash
 * @returns SHA-256 Hash als Hex-String
 */
export function createCacheHash(params: CacheHashParams): string {
  // Normalisiere alle Werte zu lowercase und sortiere Arrays
  const normalized: Record<string, string> = {
    libraryId: params.libraryId.toLowerCase().trim(),
    question: params.question.toLowerCase().trim(),
  }
  
  // Füge optionale Felder hinzu (nur wenn vorhanden)
  if (params.queryType) {
    normalized.queryType = params.queryType.toLowerCase()
  }
  if (params.answerLength) {
    normalized.answerLength = params.answerLength.toLowerCase().trim()
  }
  if (params.targetLanguage) {
    normalized.targetLanguage = params.targetLanguage.toLowerCase().trim()
  }
  if (params.socialContext) {
    normalized.socialContext = params.socialContext.toLowerCase().trim()
  }
  if (params.genderInclusive !== undefined) {
    normalized.genderInclusive = String(params.genderInclusive).toLowerCase()
  }
  if (params.retriever) {
    normalized.retriever = params.retriever.toLowerCase().trim()
  }
  // WICHTIG: llmModel ist Teil des Cache-Kontexts.
  // Ohne dieses Feld würden unterschiedliche Modelle den gleichen Hash erzeugen
  // und könnten falsche Cache-Treffer produzieren.
  if (params.llmModel) {
    normalized.llmModel = params.llmModel.toLowerCase().trim()
  }
  if (params.documentCount !== undefined) {
    normalized.documentCount = String(params.documentCount)
  }
  // Antwortregeln (m2): geänderte Regeln oder geändertes Wörterbuch (aufgelöste
  // Legende) dürfen keine alten Antworten aus dem Cache holen. Der aufgelöste
  // Text geht als Ganzes ein; Leerstring zählt wie „keine Regeln".
  if (params.antwortregeln && params.antwortregeln.trim().length > 0) {
    normalized.antwortregeln = params.antwortregeln.trim()
  }
  // Facetten-Kontext (m3): geänderte Labels oder Wörterbuch ändern den Quellen-Header.
  if (params.facettenKontext && params.facettenKontext.trim().length > 0) {
    normalized.facettenKontext = params.facettenKontext.trim()
  }

  // Normalisiere Arrays (sortiert, lowercase)
  // WICHTIG: Leere Arrays werden nicht hinzugefügt (konsistent mit undefined)
  if (params.character && Array.isArray(params.character) && params.character.length > 0) {
    normalized.character = params.character.map(c => String(c).toLowerCase().trim()).filter(c => c.length > 0).sort().join(',')
  }
  if (params.accessPerspective && Array.isArray(params.accessPerspective) && params.accessPerspective.length > 0) {
    normalized.accessPerspective = params.accessPerspective.map(ap => String(ap).toLowerCase().trim()).filter(ap => ap.length > 0).sort().join(',')
  }
  // WICHTIG: Leere Objekte, null und undefined werden nicht hinzugefügt (konsistent behandelt)
  // Prüfe explizit auf leere Objekte, nicht nur auf undefined/null
  if (params.facetsSelected && typeof params.facetsSelected === 'object' && params.facetsSelected !== null && Object.keys(params.facetsSelected).length > 0) {
    normalized.facetsSelected = normalizeFacetsForHash(params.facetsSelected)
  }
  
  // Sortiere Keys für konsistenten Vergleich
  const sortedKeys = Object.keys(normalized).sort()
  const jsonString = JSON.stringify(sortedKeys.map(key => ({ [key]: normalized[key] })))
  
  // Berechne SHA-256 Hash
  return crypto.createHash('sha256').update(jsonString).digest('hex')
}



