/**
 * @fileoverview External Jobs Template Run - Template Transformation Execution
 * 
 * @description
 * Executes template transformation via Secretary Service. Calls the template transformer
 * endpoint with extracted text and template content, normalizes the structured data response,
 * and returns frontmatter metadata. Handles response parsing and error cases.
 * 
 * @module external-jobs
 * 
 * @exports
 * - runTemplateTransform: Executes template transformation
 * 
 * @usedIn
 * - src/app/api/external/jobs/[jobId]/route.ts: Job callback uses template runner
 * 
 * @dependencies
 * - @/lib/secretary/adapter: Secretary Service adapter for API calls
 * - @/lib/env: Environment helpers for Secretary config
 * - @/lib/external-jobs-repository: Job repository for logging
 * - @/lib/external-jobs-log-buffer: Log buffering
 * - @/types/external-jobs: Template run types
 */

import type { TemplateRunArgs, TemplateRunResult, Frontmatter } from '@/types/external-jobs'
import { bufferLog } from '@/lib/external-jobs-log-buffer'
import { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { callTemplateTransform } from '@/lib/secretary/adapter'
import { modelFromTemplateResponse } from '@/lib/external-jobs/template-response-model'
import { getSecretaryConfig } from '@/lib/env'
import { jobKorrelationsHeader } from '@/lib/external-jobs/job-korrelation'
import { validateCompositeContextWindow } from '@/lib/external-jobs/composite-context-window'
import { ausfuehrungsOrt } from '@/lib/external-jobs/ausfuehrungs-ort'
import { transformerSenderVomGeraet } from '@/lib/external-jobs/transformer-vom-geraet'

/**
 * Beschreibt die FORM einer Transformer-Antwort fuer die Fehlermeldung.
 *
 * Bewusst ohne Inhalte (PII/Groesse) und ohne das `request`-Echo — das ist
 * unsere eigene Eingabe und sagt ueber den Fehler nichts. Was zaehlt: welche
 * Schluessel kamen zurueck, gab es `data`, was steckte in `structured_data`,
 * und hat Secretary selbst eine Fehlermeldung mitgeschickt.
 */
/** `error: { code, message }` an der Wurzel oder unter `data` — als ein Satz. */
function findeFehlerKlartext(wurzel: Record<string, unknown>): string | null {
  const kandidaten = [wurzel['error'], (wurzel['data'] as Record<string, unknown> | undefined)?.['error']]
  for (const k of kandidaten) {
    if (!k || typeof k !== 'object') continue
    const o = k as Record<string, unknown>
    const message = typeof o['message'] === 'string' ? o['message'].trim() : ''
    const code = typeof o['code'] === 'string' ? o['code'].trim() : ''
    // Welle I3 (Owner 11.10.2026): keine Kuerzung mehr — die Meldung des
    // Dienstes ist das einzige, was den Fehlschlag erklaert. Begrenzt wird
    // erst beim Lesen (job-fehler-details, MAX_TEXT), nicht beim Schreiben.
    if (message || code) return `${code ? `[${code}] ` : ''}${message}`
  }
  return null
}

/**
 * Antwort ohne das `request`-Echo — fuer Trace-Vorschauen (Welle I3). Das Echo
 * ist unsere eigene Eingabe und verdraengte in der 500-Zeichen-Vorschau genau
 * den Teil, der den Fehler erklaert (`data.error.message`).
 */
export function antwortOhneEcho(data: unknown): unknown {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return data
  const { request: _echo, ...ohneEcho } = data as Record<string, unknown>
  void _echo
  return ohneEcho
}

/**
 * Fehlertext einer Nicht-OK-Antwort des Secretary. Secretary-Hand-off 11.10.2026
 * (`handover-ks-transformer-fehlerstatus.md`): Der Transformer antwortet jetzt HTTP 400 mit
 * `error: { code, message }` — ein Objekt. `String(error)` ergab „[object Object]" und die
 * Meldung des Dienstes („… is not a valid model ID") ging verloren.
 */
export function fehlerTextAusAntwort(status: number, statusText: string, data: unknown): string {
  const kopf = `HTTP ${status}: ${statusText}`
  if (typeof data === 'string') return `${kopf}. Response: ${data.substring(0, 500)}`
  if (!data || typeof data !== 'object') return kopf
  const wurzel = data as Record<string, unknown>
  const klartext = findeFehlerKlartext(wurzel)
  if (klartext) return klartext
  for (const feld of ['error', 'message', 'detail'] as const) {
    const wert = wurzel[feld]
    if (typeof wert === 'string' && wert.trim()) return wert
    if (wert !== undefined && wert !== null && typeof wert !== 'object') return String(wert)
    if (wert && typeof wert === 'object') return `${kopf}. ${feld}: ${JSON.stringify(wert).substring(0, 500)}`
  }
  return `${kopf}. Response: ${JSON.stringify(data).substring(0, 500)}`
}

export function beschreibeAntwort(data: unknown): string {
  if (data === null || typeof data !== 'object') {
    return `Antwort war kein Objekt (${data === null ? 'null' : typeof data}).`
  }
  const wurzel = data as Record<string, unknown>
  const teile: string[] = [`Schluessel: [${Object.keys(wurzel).join(', ')}]`]

  // Prod-Befund 10.10.2026: Der Secretary antwortet HTTP 200 / status "success" und steckt den
  // eigentlichen Grund in `data.error.message` („deepseek/… is not a valid model ID"). Der stand
  // zwar im 1200-Zeichen-Auszug unten, aber hinter dem Echo — und wurde abgeschnitten. Zuerst
  // der Klartext, dann die Struktur.
  const fehler = findeFehlerKlartext(wurzel)
  if (fehler) teile.push(`Ursache laut Secretary: ${fehler}`)

  // Secretary meldet Fehler teils im Klartext neben `status: "success"`.
  for (const feld of ['status', 'message', 'error', 'detail'] as const) {
    const wert = wurzel[feld]
    if (typeof wert === 'string' && wert.trim() !== '') {
      teile.push(`${feld}="${wert.slice(0, 200)}"`)
    }
  }

  // Live-Befund 28.08.2026, zweiter Anlauf: Die Antwort trug ein
  // `error`-Feld — und der Fehlschlag kam nach 360 ms, also lange bevor ein
  // LLM gearbeitet haette. Die erste Fassung dieser Beschreibung hat es
  // trotzdem verschwiegen, weil sie nur STRINGS ausgab; ein
  // `error: { code, message }` fiel durchs Raster.
  //
  // Deshalb jetzt: alles ausser dem `request`-Echo woertlich mitgeben. Das
  // Echo ist unsere eigene Eingabe und der einzige Teil, der nichts erklaert
  // — alles andere ist Signal, auch wenn wir seine Form nicht kennen.
  const { request: _echo, ...ohneEcho } = wurzel
  void _echo
  try {
    const auszug = JSON.stringify(ohneEcho)
    teile.push(`Antwort ohne request-Echo: ${auszug.length > 1200 ? `${auszug.slice(0, 1200)}…` : auszug}`)
  } catch {
    // Zirkulaere oder nicht serialisierbare Antwort — die Schluesselliste
    // oben bleibt trotzdem die beste verfuegbare Aussage.
    teile.push('Antwort ohne request-Echo: nicht serialisierbar.')
  }

  const inhalt = wurzel['data']
  if (inhalt === undefined) {
    teile.push('KEIN `data`-Feld in der Antwort.')
  } else if (inhalt === null || typeof inhalt !== 'object') {
    teile.push(`\`data\` ist ${inhalt === null ? 'null' : typeof inhalt}, kein Objekt.`)
  } else {
    const d = inhalt as Record<string, unknown>
    teile.push(`data-Schluessel: [${Object.keys(d).join(', ')}]`)
    const sd = d['structured_data']
    if (sd === undefined) {
      teile.push('KEIN `data.structured_data`.')
    } else if (sd === null) {
      teile.push('`data.structured_data` ist null — das LLM hat vermutlich kein gueltiges JSON geliefert (haeufig, wenn das Template nicht zum Dokument passt).')
    } else if (Array.isArray(sd)) {
      teile.push(`\`data.structured_data\` ist ein Array mit ${sd.length} Eintraegen — erwartet wird ein Objekt.`)
    } else if (typeof sd === 'object') {
      teile.push(`\`data.structured_data\` ist ein leeres Objekt (${Object.keys(sd as object).length} Schluessel).`)
    } else {
      teile.push(`\`data.structured_data\` ist ${typeof sd}, erwartet wird ein Objekt.`)
    }
  }
  return teile.join(' ')
}

function normalizeStructuredData(raw: unknown): Frontmatter | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  const out: Record<string, unknown> = { ...r }
  // shortTitle Varianten bereinigen
  const cand = (r['shortTitle'] ?? r['shortTitel'] ?? r['shortTitlel']) as unknown
  if (typeof cand === 'string') {
    const cleaned = cand.replace(/[.!?]+$/g, '').trim()
    out['shortTitle'] = cleaned.length > 40 ? cleaned.slice(0, 40) : cleaned
  }
  delete out['shortTitel']
  delete out['shortTitlel']
  return out as Frontmatter
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0
}

export async function runTemplateTransform(args: TemplateRunArgs): Promise<TemplateRunResult> {
  const { ctx, extractedText, templateContent, targetLanguage, llmModel, context, secretaryUrlConfig } = args
  const repo = new ExternalJobsRepository()
  const jobId = ctx.jobId
  // Welle H4b-3: Auftrag einer verbundenen Library auf dem Geraet. Der Secretary
  // kommt dann ueber ein Ticket der Web-Instanz (oder den eigenen des Geraets),
  // nie ueber Adresse und Schluessel dieser Instanz oder der Library.
  const ort = await ausfuehrungsOrt(ctx.job.libraryId)
  const aufDemGeraet = ort.art === 'geraet'
  const envConfig = getSecretaryConfig()
  // Library-spezifische Overrides haben Vorrang vor ENV-Variablen (Desktop-Modus)
  const baseUrl = secretaryUrlConfig?.overrideBaseUrl || envConfig.baseUrl
  const apiKey = aufDemGeraet ? undefined : secretaryUrlConfig?.overrideApiKey || envConfig.apiKey
  const transformerUrl = aufDemGeraet ? 'geraet:/api/transformer/template' : `${baseUrl}/transformer/template`
  const geraetSenden = ort.art === 'geraet'
    ? transformerSenderVomGeraet({
        ort: ort.ort,
        auftrag: jobId,
        pfad: '/api/transformer/template',
        timeoutMs: Number(process.env.EXTERNAL_TEMPLATE_TIMEOUT_MS || process.env.EXTERNAL_REQUEST_TIMEOUT_MS || 600000),
        beiWeg: (weg) => repo.traceAddEvent(jobId, {
          spanId: 'template',
          name: 'geraet_secretary_weg',
          message: weg.art === 'ticket-web-instanz' ? 'Vorlage mit Ticket der Web-Instanz' : 'Vorlage beim eigenen Secretary dieses Geräts',
          attributes: { weg: weg.art, pfad: '/api/transformer/template', webInstanz: ort.ort.adresse },
        }),
      })
    : undefined

  // Berechne Content-Length des Requests (JSON: text + template_content + andere Felder)
  const textLength = (extractedText || '').length
  const templateLength = templateContent.length
  // JSON-Overhead: JSON-Struktur, Keys, Escaping, andere Felder
  // Geschätzt: ~300 Bytes für JSON-Struktur + Escaping-Overhead für große Strings
  const jsonOverhead = Math.ceil((textLength + templateLength) * 0.1) // ~10% für JSON-Escaping
  const estimatedContentLength = textLength + templateLength + jsonOverhead + 300
  
  try { 
    await repo.traceAddEvent(jobId, { 
      spanId: 'template', 
      name: 'template_request_start', 
      attributes: { 
        url: transformerUrl, 
        method: 'POST', 
        targetLanguage, 
        useCache: false,
        // Befund 11.10.2026: ohne dieses Feld war im Job nicht zu sehen, ob das Library-Modell
        // oder der Secretary-Default lief. null = kein Modell mitgegeben (Secretary-Default).
        llmModel: llmModel ?? null,
        templateContentLen: templateContent.length,
        extractedTextLen: textLength,
        estimatedContentLength
      } 
    }) 
  } catch {}
  
  // Frühe Validierung: Prüfe ob extrahierter Text vorhanden ist
  // Wenn kein Text und keine URL vorhanden, würde der Secretary Service einen 400-Fehler zurückgeben.
  // Bessere UX: Fehler hier mit aussagekräftiger Meldung werfen.
  if (!extractedText || extractedText.trim().length === 0) {
    const errorMessage = 'Kein extrahierter Text vorhanden. Die Template-Transformation benötigt Quelltext aus Phase 1 (Extraktion). ' +
      'Mögliche Ursachen: (1) Die Quelldatei ist leer oder enthält keinen lesbaren Text, ' +
      '(2) Die PDF-Extraktion hat keinen Text geliefert (z.B. bei reinen Bild-PDFs ohne OCR), ' +
      '(3) Sie versuchen eine bereits transformierte Datei (.de.md) erneut zu transformieren - verwenden Sie stattdessen die Original-Quelldatei.'
    
    bufferLog(jobId, { 
      phase: 'transform_validation_error', 
      message: errorMessage,
      extractedTextLength: extractedText?.length || 0
    })
    
    try { 
      await repo.traceAddEvent(jobId, { 
        spanId: 'template', 
        name: 'template_validation_failed', 
        attributes: { 
          error: 'empty_extracted_text',
          extractedTextLength: extractedText?.length || 0
        } 
      }) 
    } catch {}
    
    return {
      metadata: null,
      status: 400,
      statusText: 'BAD REQUEST',
      error: errorMessage
    }
  }

  // Frühe Validierung für Composite-Kontexte:
  // Verhindert LLM-Aufrufe mit unvollständigem/inkonsistentem Source-Fenster.
  const compositeValidation = validateCompositeContextWindow(extractedText)
  if (!compositeValidation.ok) {
    bufferLog(jobId, {
      phase: 'transform_validation_error',
      message: compositeValidation.message,
      extractedTextLength: extractedText.length,
    })

    try {
      await repo.traceAddEvent(jobId, {
        spanId: 'template',
        name: 'template_validation_failed',
        attributes: {
          error: 'invalid_composite_context_window',
          extractedTextLength: extractedText.length,
          details: compositeValidation.message,
        },
      })
    } catch {}

    return {
      metadata: null,
      status: 400,
      statusText: 'BAD REQUEST',
      error: compositeValidation.message,
    }
  }
  
  try {
    const resp = await callTemplateTransform({ 
      url: transformerUrl, 
      text: extractedText, 
      targetLanguage, 
      templateContent, 
      // Explizit deaktivieren, damit kein impliziter Service-Default greift.
      useCache: false,
      apiKey, 
      timeoutMs: Number(process.env.EXTERNAL_TEMPLATE_TIMEOUT_MS || process.env.EXTERNAL_REQUEST_TIMEOUT_MS || 600000),
      // LLM-Modell nur übergeben, wenn explizit gesetzt (Secretary Service verwendet sonst Default)
      model: llmModel,
      // Quelldatei-Kontext (Dateiname, Pfad, Datum etc.) für präzisere Metadaten-Extraktion
      context: context || {},
      // Welle K1: Library, Job und Quelldatei an die Metrik des Secretary.
      correlationHeaders: jobKorrelationsHeader(ctx.job),
      geraetSenden,
    })
    
    const data: unknown = await resp.json().catch((parseError) => {
      const errorMsg = `Fehler beim Parsen der Transformer-Antwort: ${parseError instanceof Error ? parseError.message : String(parseError)}`
      bufferLog(jobId, { 
        phase: 'transform_meta_error', 
        message: errorMsg
      })
      // Werfe Fehler, damit er im Trace-Event erfasst wird
      const error = new Error(errorMsg) as Error & { status?: number; statusText?: string }
      error.status = resp.status
      error.statusText = resp.statusText
      throw error
    })
    
    if (resp.ok && data && typeof data === 'object' && !Array.isArray(data)) {
      const d = (data as { data?: unknown }).data as { structured_data?: unknown } | undefined
      const structuredRaw = d?.structured_data
      const normalized = normalizeStructuredData(structuredRaw)
      if (normalized) {
        // GUARD: Der Secretary-Extraktor kann bei ungueltigem LLM-JSON die Fehlermeldung
        // IN das structured_data schreiben (z.B. title/bodyInText = "Fehler bei der
        // Extraktion: ... Content-Snippet: {...}"). Diese darf NICHT als gueltiges Artefakt
        // persistiert werden — sonst landet eine (mehrfach maskierte) Fehlermeldung als
        // Transformation. Konservativ: mind. 2 spezifische Marker in EINEM Feld.
        const extractionErrorMarkers = ['Fehler bei der Extraktion', 'Content-Snippet:', 'konnte nicht geparst werden', 'JSON konnte nicht']
        const isExtractionError = Object.values(normalized).some(
          (v) => typeof v === 'string' && extractionErrorMarkers.filter((m) => v.includes(m)).length >= 2
        )
        if (isExtractionError) {
          const errorMsg = 'Secretary lieferte eine Extraktions-Fehlermeldung als structured_data (ungueltiges LLM-JSON) — Job fehlschlagen statt ein kaputtes Artefakt zu persistieren'
          bufferLog(jobId, { phase: 'transform_meta_failed', message: errorMsg })
          const error = new Error(errorMsg) as Error & { status?: number; statusText?: string; responseData?: unknown }
          error.status = resp.status
          error.statusText = resp.statusText
          error.responseData = data
          throw error
        }

        // Debug/Trace: Wir loggen NUR Keys + Längen, keine Inhalte (PII/Größe).
        // Ziel: sichtbar machen, ob Secretary z.B. `intro`, `worum`, `was` etc. tatsächlich liefert.
        try {
          const keys = Object.keys(normalized)
          const keysLimited = keys.slice(0, 50)
          const expectedBodyKeys = ['bodyInText', 'intro', 'worum', 'was', 'warum', 'wer', 'umsetzungsgrad', 'vorteile', 'bestpraxis', 'cta'] as const
          const keyPresence: Record<string, boolean> = {}
          const valueLengths: Record<string, number> = {}
          for (const k of expectedBodyKeys) {
            const v = normalized[k]
            keyPresence[k] = isNonEmptyString(v)
            valueLengths[k] = typeof v === 'string' ? v.length : 0
          }
          await repo.traceAddEvent(jobId, {
            spanId: 'template',
            name: 'template_response_structured_data',
            attributes: {
              keysCount: keys.length,
              keys: keysLimited,
              keysTruncated: keys.length > keysLimited.length,
              hasBodyInText: keyPresence.bodyInText,
              hasIntro: keyPresence.intro,
              hasWorum: keyPresence.worum,
              hasWas: keyPresence.was,
              hasWarum: keyPresence.warum,
              hasWer: keyPresence.wer,
              hasUmsetzungsgrad: keyPresence.umsetzungsgrad,
              hasVorteile: keyPresence.vorteile,
              hasBestpraxis: keyPresence.bestpraxis,
              hasCta: keyPresence.cta,
              bodyInTextLen: valueLengths.bodyInText,
              introLen: valueLengths.intro,
              worumLen: valueLengths.worum,
              wasLen: valueLengths.was,
              warumLen: valueLengths.warum,
              werLen: valueLengths.wer,
              umsetzungsgradLen: valueLengths.umsetzungsgrad,
              vorteileLen: valueLengths.vorteile,
              bestpraxisLen: valueLengths.bestpraxis,
              ctaLen: valueLengths.cta,
              // Extra: um zu sehen, ob Secretary überhaupt structured_data geliefert hat
              structuredDataType: structuredRaw === null ? 'null' : Array.isArray(structuredRaw) ? 'array' : typeof structuredRaw,
            }
          })
        } catch {
          // Trace-Logging darf die Pipeline nicht brechen
        }
        bufferLog(jobId, { phase: 'transform_meta', message: 'Metadaten via Template berechnet' })
        // Modell nur, wenn die Antwort es nennt — nie das angefragte oder eingestellte (K5-Nachtrag 2.102.0).
        return { meta: normalized, llmModel: modelFromTemplateResponse(data) }
      } else {
        // Secretary Service hat erfolgreich geantwortet, aber kein gültiges structured_data zurückgegeben
        //
        // Live-Befund 28.08.2026: Hier stand ein blindes
        // `JSON.stringify(data).substring(0, 500)`. Die Antwort beginnt aber
        // mit `{"status":"success","request":{…}}` — einem Echo UNSERER
        // eigenen Anfrage samt Volltext. Die 500 Zeichen waren damit restlos
        // vom Echo belegt, und die eine Frage, auf die es ankommt, blieb
        // unbeantwortet: Gab es `data` ueberhaupt? Was stand darin?
        //
        // Ein Fehler, der laut fehlschlaegt, aber nichts verraet, ist nur die
        // halbe Miete. Deshalb jetzt die STRUKTUR statt eines Praefixes.
        const errorMsg = `Transformer lieferte kein gültiges structured_data. ${beschreibeAntwort(data)}`
        bufferLog(jobId, { phase: 'transform_meta_failed', message: errorMsg })
        
        // Werfe Fehler mit Response-Details, damit er im Trace-Event erfasst wird
        const error = new Error(errorMsg) as Error & { 
          status?: number
          statusText?: string
          responseData?: unknown
        }
        error.status = resp.status
        error.statusText = resp.statusText
        error.responseData = data
        throw error
      }
    }
    
    // HTTP-Status nicht OK, aber Response erhalten: Fehlermeldung aus dem Body lesen.
    const errorText = fehlerTextAusAntwort(resp.status, resp.statusText, data)
    const responseData: unknown = data

    // Extrahiere Max-Content-Length aus Response-Headers (falls vorhanden)
    const maxContentLength = resp.headers.get('x-max-content-length') 
      || resp.headers.get('x-content-length-max')
      || resp.headers.get('content-length-max')
      || (resp.status === 413 ? 'Limit überschritten (HTTP 413)' : 'unbekannt')
    
    // Erweitertes Error-Objekt mit strukturierten Informationen für phase-template.ts
    const error = new Error(errorText) as Error & {
      status?: number
      statusText?: string
      contentLength?: number
      maxContentLength?: string
      extractedTextLen?: number
      templateContentLen?: number
      is413Error?: boolean
      responseData?: unknown
    }
    error.status = resp.status
    error.statusText = resp.statusText
    error.contentLength = estimatedContentLength
    error.maxContentLength = maxContentLength
    error.extractedTextLen = textLength
    error.templateContentLen = templateLength
    error.is413Error = resp.status === 413
    error.responseData = responseData // Speichere Response-Daten für Debugging
    
    throw error
  } catch (error) {
    // Fehler beim HTTP-Request (Network, Timeout, HttpError, etc.)
    // Erweitere Error-Objekt mit strukturierten Informationen für phase-template.ts
    if (error instanceof Error) {
      const errorMessage = error.message
      const is413Error = errorMessage.includes('413') || errorMessage.includes('REQUEST ENTITY TOO LARGE')
      
      // Erweitertes Error-Objekt mit strukturierten Informationen
      const enhancedError = error as Error & {
        status?: number
        statusText?: string
        contentLength?: number
        maxContentLength?: string
        extractedTextLen?: number
        templateContentLen?: number
        is413Error?: boolean
        errorType?: string
        url?: string
        responseData?: unknown
      }
      
      // Wenn es ein HttpError ist, extrahiere responseBody (falls vorhanden)
      // HttpError hat jetzt ein responseBody-Feld (siehe fetch-with-timeout.ts)
      if ('status' in error && 'statusText' in error) {
        // HttpError hat möglicherweise responseBody
        const httpError = error as { responseBody?: unknown }
        if (httpError.responseBody) {
          enhancedError.responseData = httpError.responseBody
          
          // Extrahiere Fehlermeldung aus responseBody, falls vorhanden
          // Secretary Service Format: { status: "error", error: { message: "..." } }
          if (typeof httpError.responseBody === 'object' && httpError.responseBody !== null) {
            const body = httpError.responseBody as Record<string, unknown>
            if ('error' in body && typeof body.error === 'object' && body.error !== null && 'message' in body.error) {
              const errorMsg = String((body.error as { message?: unknown }).message)
              // Überschreibe error.message mit der detaillierten Fehlermeldung
              enhancedError.message = errorMsg
            }
          }
        }
      }
      
      // Wenn Error bereits erweitert wurde (z.B. von HttpError), diese Properties übernehmen
      if (!enhancedError.contentLength) {
        enhancedError.contentLength = estimatedContentLength
        enhancedError.extractedTextLen = textLength
        enhancedError.templateContentLen = templateLength
        enhancedError.is413Error = is413Error
        enhancedError.errorType = error.name
        enhancedError.url = transformerUrl
      }
      
      throw enhancedError
    }
    
    // Nicht-Error-Objekte weiterwerfen
    throw error
  }
}


