/**
 * @fileoverview Secretary Service Adapter - Low-level API Call Functions
 * 
 * @description
 * Low-level adapter functions for calling Secretary Service API endpoints. Provides
 * wrapper functions for PDF processing and template transformation with timeout
 * handling, authentication, and error management. Used by SecretaryServiceClient
 * for actual HTTP requests.
 * 
 * @module secretary
 * 
 * @exports
 * - callPdfProcess: Calls PDF processing endpoint
 * - callTemplateTransform: Calls template transformation endpoint (text-based)
 * - callTextTranslate: Calls text translation endpoint
 * - callTransformerChat: Calls LLM broker chat endpoint
 * - callTemplateExtractFromUrl: Calls template transformation endpoint (URL-based extraction)
 * - PdfProcessParams: Parameters interface for PDF processing
 * - TemplateTransformParams: Parameters interface for template transformation
 * - TextTranslateParams: Parameters interface for text translation
 * - TransformerChatParams: Parameters interface for LLM broker chat
 * - TemplateExtractFromUrlParams: Parameters interface for URL-based template extraction
 * 
 * @usedIn
 * - src/lib/secretary/client.ts: Client uses adapter functions
 * - src/lib/external-jobs/template-run.ts: Template runner uses adapter
 * 
 * @dependencies
 * - @/lib/utils/fetch-with-timeout: Timeout-aware fetch utility with error types
 */

import { fetchWithTimeout, HttpError, NetworkError, TimeoutError } from '@/lib/utils/fetch-with-timeout';
import { erfasseVerbrauchAusAntwort } from '@/lib/verbrauch/erschliessung-erfassen';

export interface PdfProcessParams {
  url: string;
  formData: FormData;
  apiKey?: string;
  timeoutMs?: number;
  /** Kennungen fuer die Metrik des Secretary (`korrelationsHeader`); nie Auth-Header. */
  correlationHeaders?: Record<string, string>;
}

export async function callPdfProcess(params: PdfProcessParams): Promise<Response> {
  // Korrelation zuerst, Pflicht-Header danach: der Caller kann Auth nicht ueberschreiben.
  const headers: Record<string, string> = { ...(params.correlationHeaders ?? {}), 'Accept': 'application/json' };
  if (params.apiKey) { headers['Authorization'] = `Bearer ${params.apiKey}`; headers['X-Secretary-Api-Key'] = params.apiKey; }
  try {
    const res = await fetchWithTimeout(params.url, { method: 'POST', body: params.formData as unknown as BodyInit, headers, timeoutMs: params.timeoutMs });
    if (!res.ok) throw new HttpError(res.status, res.statusText);
    return res;
  } catch (e) {
    if (e instanceof HttpError || e instanceof TimeoutError || e instanceof NetworkError) throw e;
    throw new NetworkError(e instanceof Error ? e.message : String(e));
  }
}

export interface TemplateTransformParams {
  url: string;
  text: string;
  targetLanguage: string;
  templateContent: string;
  sourceLanguage?: string;
  context?: Record<string, unknown>;
  additionalFieldDescriptions?: Record<string, string>;
  useCache?: boolean;
  callbackUrl?: string | null;
  callbackToken?: string | null;
  jobId?: string;
  waitMs?: number;
  apiKey?: string;
  timeoutMs?: number;
  /** Optional: LLM-Modell-ID für Template-Transformation (z.B. 'google/gemini-2.5-flash') */
  model?: string;
  /** Kennungen fuer die Metrik des Secretary (`korrelationsHeader`); nie Auth-Header. */
  correlationHeaders?: Record<string, string>;
  /**
   * Welle H4b-3: Auftrag einer verbundenen Library auf dem Geraet. Statt mit
   * `url` und `apiKey` sendet diese Funktion (Ticket der Web-Instanz oder
   * eigener Secretary, `transformer-vom-geraet.ts`). Der Koerper geht dann
   * ohne `callback_url`, `callback_token`, `wait_ms` und `url`, und ohne
   * Korrelations-Kopfzeilen (das Ticket traegt Library und Auftrag; die
   * Kennung der Quelldatei ist oft ihr Pfad). Den Verbrauch erfasst der
   * Adapter wie im direkten Weg mit `correlationHeaders`.
   */
  geraetSenden?: (koerper: string, kopf: Record<string, string>) => Promise<Response>;
}

/**
 * Ruft den Template-Transform-Endpoint des Secretary Services auf.
 * 
 * WICHTIG: Verwendet JSON statt FormData für große Payloads.
 * 
 * @param p Template-Transform-Parameter
 * @returns Response vom Secretary Service
 */
export async function callTemplateTransform(p: TemplateTransformParams): Promise<Response> {
  // Entferne creation-Block aus template_content, falls vorhanden
  // (Secretary Service unterstützt nur flaches YAML)
  let templateContent = p.templateContent
  if (templateContent) {
    const { serializeTemplateWithoutCreation } = await import('@/lib/templates/template-service')
    templateContent = serializeTemplateWithoutCreation(templateContent)
  }
  
  // JSON-Body erstellen (statt FormData für große Payloads)
  const body: Record<string, unknown> = {
    text: p.text,
    template_content: templateContent,
    source_language: p.sourceLanguage || p.targetLanguage, // Fallback auf targetLanguage wenn nicht gesetzt
    target_language: p.targetLanguage,
    context: p.context || {},
    additional_field_descriptions: p.additionalFieldDescriptions || {},
    use_cache: p.useCache ?? false,
    callback_url: p.callbackUrl ?? null,
    callback_token: p.callbackToken ?? null,
    jobId: p.jobId || undefined,
    wait_ms: p.waitMs ?? 0
  }
  
  // LLM-Modell nur hinzufügen, wenn explizit gesetzt (Secretary Service verwendet sonst Default)
  if (p.model) {
    body.model = p.model
  }
  
  if (p.geraetSenden) {
    // H4b-3: gesperrte Optionen nie mitschicken, auch nicht als null.
    for (const name of ['callback_url', 'callback_token', 'wait_ms', 'url']) delete body[name]
  }
  // Korrelation zuerst, Pflicht-Header danach: der Caller kann Auth nicht ueberschreiben.
  const headers: Record<string, string> = { 
    ...(p.geraetSenden ? {} : p.correlationHeaders ?? {}),
    'Accept': 'application/json',
    'Content-Type': 'application/json'
  }
  if (p.apiKey && !p.geraetSenden) { 
    headers['Authorization'] = `Bearer ${p.apiKey}`
    headers['X-Secretary-Api-Key'] = p.apiKey
  }
  
  try {
    const res = p.geraetSenden
      ? await p.geraetSenden(JSON.stringify(body), headers)
      : await fetchWithTimeout(
      p.url, 
      { 
        method: 'POST', 
        body: JSON.stringify(body), 
        headers, 
        timeoutMs: p.timeoutMs 
      }
    )
    // WICHTIG: Bei HTTP-Fehlern (z.B. 400) den Body lesen, bevor wir den Fehler werfen,
    // damit der Caller die detaillierte Fehlermeldung aus der Response extrahieren kann
    // Welle K4: Verbrauch dieses Aufrufs je Job und Schritt ablegen (nur mit Job-Kennung).
    await erfasseVerbrauchAusAntwort(res, p.correlationHeaders, 'transformation')
    if (!res.ok) {
      // Versuche, Response-Body zu lesen (kann bei manchen Fehlern leer sein)
      let errorMessage: string | undefined
      let responseBody: unknown = undefined
      try {
        const errorData = await res.clone().json().catch(() => null)
        responseBody = errorData
        if (errorData && typeof errorData === 'object' && errorData !== null) {
          // Versuche verschiedene Fehlerfelder zu finden (Secretary Service Format)
          // Format: { status: "error", error: { message: "..." } }
          if ('error' in errorData && typeof errorData.error === 'object' && errorData.error !== null && 'message' in errorData.error) {
            errorMessage = String((errorData.error as { message?: unknown }).message)
          } else if ('error' in errorData) {
            errorMessage = String(errorData.error)
          } else if ('message' in errorData) {
            errorMessage = String(errorData.message)
          }
        }
      } catch {
        // Body konnte nicht gelesen werden, verwende Standard-Fehlermeldung
      }
      throw new HttpError(res.status, res.statusText, errorMessage, responseBody)
    }
    return res
  } catch (e) {
    if (e instanceof HttpError || e instanceof TimeoutError || e instanceof NetworkError) throw e
    throw new NetworkError(e instanceof Error ? e.message : String(e))
  }
}

export interface TextTranslateParams {
  url: string; // URL des Transformer-Endpoints (z.B. `${baseUrl}/transformer/text`)
  text: string;
  sourceLanguage?: string;
  targetLanguage: string;
  useCache?: boolean;
  apiKey?: string;
  timeoutMs?: number;
  /** Kennungen fuer die Metrik des Secretary (`korrelationsHeader`); nie Auth-Header. */
  correlationHeaders?: Record<string, string>;
}

/**
 * Ruft den Text-Translate-Endpoint des Secretary Services auf.
 * 
 * @param p Text-Translate-Parameter
 * @returns Response vom Secretary Service
 */
export async function callTextTranslate(p: TextTranslateParams): Promise<Response> {
  const body = {
    text: p.text,
    source_language: p.sourceLanguage || p.targetLanguage, // Fallback auf targetLanguage wenn nicht gesetzt
    target_language: p.targetLanguage,
    use_cache: p.useCache ?? false,
  }
  
  // Korrelation zuerst, Pflicht-Header danach: der Caller kann Auth nicht ueberschreiben.
  const headers: Record<string, string> = { 
    ...(p.correlationHeaders ?? {}),
    'Accept': 'application/json',
    'Content-Type': 'application/json'
  }
  if (p.apiKey) { 
    headers['Authorization'] = `Bearer ${p.apiKey}`
    headers['X-Secretary-Api-Key'] = p.apiKey
  }
  
  try {
    const res = await fetchWithTimeout(
      p.url, 
      { 
        method: 'POST', 
        body: JSON.stringify(body), 
        headers, 
        timeoutMs: p.timeoutMs 
      }
    )
    // Welle K4: Verbrauch dieses Aufrufs je Job und Schritt ablegen (nur mit Job-Kennung).
    await erfasseVerbrauchAusAntwort(res, p.correlationHeaders, 'uebersetzung')
    if (!res.ok) {
      let errorMessage: string | undefined
      let responseBody: unknown = undefined
      try {
        const errorData = await res.clone().json().catch(() => null)
        responseBody = errorData
        if (errorData && typeof errorData === 'object' && errorData !== null) {
          if ('error' in errorData && typeof errorData.error === 'object' && errorData.error !== null && 'message' in errorData.error) {
            errorMessage = String((errorData.error as { message?: unknown }).message)
          } else if ('error' in errorData) {
            errorMessage = String(errorData.error)
          } else if ('message' in errorData) {
            errorMessage = String(errorData.message)
          }
        }
      } catch {
        // Body konnte nicht gelesen werden
      }
      throw new HttpError(res.status, res.statusText, errorMessage, responseBody)
    }
    return res
  } catch (e) {
    if (e instanceof HttpError || e instanceof TimeoutError || e instanceof NetworkError) throw e
    throw new NetworkError(e instanceof Error ? e.message : String(e))
  }
}

export interface TransformerChatParams {
  url: string; // URL des Chat-Endpoints (z.B. `${baseUrl}/api/transformer/chat`)
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  model?: string;
  provider?: string;
  temperature?: number;
  maxTokens?: number;
  responseFormat?: 'text' | 'json_object';
  schemaJson?: string; // JSON Schema as string (Draft-07)
  schemaId?: string; // Server-known schema identifier
  strict?: boolean; // Schema validation strictness (default: true when structured)
  useCache?: boolean;
  apiKey?: string;
  timeoutMs?: number;
  /** Kennungen fuer die Metrik des Secretary (`korrelationsHeader`); nie Auth-Header. */
  correlationHeaders?: Record<string, string>;
}

/**
 * Ruft den LLM Broker Chat-Endpoint des Secretary Services auf.
 *
 * Verwendet application/json für den Request-Body. Form-encoded Requests
 * werden vom Secretary Service nicht mehr akzeptiert (Werkzeug-Limit 500 kB).
 *
 * @param p Chat-Parameter
 * @returns Response vom Secretary Service
 */
export async function callTransformerChat(p: TransformerChatParams): Promise<Response> {
  const jsonBody: Record<string, unknown> = {
    messages: p.messages,
    use_cache: p.useCache ?? true,
  }

  if (p.model) jsonBody.model = p.model
  if (p.provider) jsonBody.provider = p.provider
  if (p.temperature !== undefined) jsonBody.temperature = p.temperature
  if (p.maxTokens !== undefined) jsonBody.max_tokens = p.maxTokens
  if (p.responseFormat) jsonBody.response_format = p.responseFormat
  if (p.schemaJson) jsonBody.schema_json = p.schemaJson
  if (p.schemaId) jsonBody.schema_id = p.schemaId
  if (p.strict !== undefined) jsonBody.strict = p.strict
  if (p.timeoutMs !== undefined) jsonBody.timeout_ms = p.timeoutMs
  
  // Logging der Parameter für Debugging (ohne sensible Daten)
  console.log('[Secretary Adapter] callTransformerChat Parameters:', {
    url: p.url,
    model: p.model,
    provider: p.provider,
    temperature: p.temperature,
    maxTokens: p.maxTokens,
    responseFormat: p.responseFormat,
    schemaId: p.schemaId,
    strict: p.strict,
    useCache: p.useCache,
    timeoutMs: p.timeoutMs,
    messagesCount: p.messages.length,
    messagesPreview: p.messages.map(m => ({ role: m.role, contentLength: m.content.length, contentPreview: m.content.slice(0, 100) + '...' })),
    schemaJsonLength: p.schemaJson?.length,
    schemaJsonPreview: p.schemaJson ? p.schemaJson.slice(0, 500) + '...' : undefined,
    hasApiKey: !!p.apiKey,
  })
  
  // Korrelation zuerst, Pflicht-Header danach: der Caller kann Auth nicht ueberschreiben.
  const headers: Record<string, string> = {
    ...(p.correlationHeaders ?? {}),
    'Accept': 'application/json',
    'Content-Type': 'application/json',
  }
  
  if (p.apiKey) {
    headers['Authorization'] = `Bearer ${p.apiKey}`
    headers['X-Secretary-Api-Key'] = p.apiKey
  }
  
  try {
    const res = await fetchWithTimeout(
      p.url,
      {
        method: 'POST',
        body: JSON.stringify(jsonBody),
        headers,
        timeoutMs: p.timeoutMs
      }
    )
    
    // Bei HTTP-Fehlern Response-Body lesen für detaillierte Fehlermeldung
    // Welle K4: Verbrauch dieses Aufrufs je Job und Schritt ablegen (nur mit Job-Kennung).
    await erfasseVerbrauchAusAntwort(res, p.correlationHeaders, 'nicht_zugeordnet')
    if (!res.ok) {
      let errorMessage: string | undefined
      let responseBody: unknown = undefined
      try {
        const errorData = await res.clone().json().catch(() => null)
        responseBody = errorData
        if (errorData && typeof errorData === 'object' && errorData !== null) {
          if ('error' in errorData && typeof errorData.error === 'object' && errorData.error !== null) {
            const err = errorData.error as { code?: unknown; message?: unknown }
            // Welle I3: code UND message behalten — der Code (z. B.
            // TEMPLATE_TRANSFORMATION_ERROR) ist der Schluessel fuer die Deutung.
            const code = typeof err.code === 'string' && err.code.trim() ? err.code.trim() : null
            const message = 'message' in err && err.message !== undefined && err.message !== null ? String(err.message) : null
            if (message || code) {
              errorMessage = `${code ? `[${code}] ` : ''}${message ?? ''}`.trim()
            }
          } else if ('error' in errorData) {
            errorMessage = String(errorData.error)
          } else if ('message' in errorData) {
            errorMessage = String(errorData.message)
          }
        }
      } catch {
        // Body konnte nicht gelesen werden - versuche als Text
        try {
          const errorText = await res.clone().text()
          if (errorText) {
            errorMessage = errorText.slice(0, 500)
          }
        } catch {
          // Kein Body verfügbar
        }
      }
      
      // Erweiterte Fehlermeldung mit URL-Info für Debugging
      const enhancedMessage = errorMessage 
        ? `${res.status} ${res.statusText}: ${errorMessage}`
        : `${res.status} ${res.statusText}`
      
      throw new HttpError(res.status, res.statusText, enhancedMessage, responseBody)
    }
    
    return res
  } catch (e) {
    if (e instanceof HttpError || e instanceof TimeoutError || e instanceof NetworkError) throw e
    throw new NetworkError(e instanceof Error ? e.message : String(e))
  }
}

export interface TemplateExtractFromUrlParams {
  url: string;
  templateUrl: string; // URL des Template-Endpoints (z.B. `${baseUrl}/transformer/template`)
  template?: string;
  /** Optional: komplettes Template als YAML/Markdown (MongoDB TemplateDocument serialisiert). */
  templateContent?: string;
  sourceLanguage?: string;
  targetLanguage?: string;
  useCache?: boolean;
  containerSelector?: string;
  apiKey?: string;
  timeoutMs?: number;
  /** Kennungen fuer die Metrik des Secretary (`korrelationsHeader`); nie Auth-Header. */
  correlationHeaders?: Record<string, string>;
}

/**
 * Ruft den Template-Transform-Endpoint des Secretary Services auf, um Daten von einer URL zu extrahieren.
 * 
 * Verwendet FormData (URLSearchParams) für URL-basierte Extraktion.
 * 
 * @param p Template-Extract-Parameter
 * @returns Response vom Secretary Service
 */
export async function callTemplateExtractFromUrl(p: TemplateExtractFromUrlParams): Promise<Response> {
  // URL-Validierung
  try {
    new URL(p.url);
  } catch {
    throw new HttpError(400, 'Ungültiges URL-Format')
  }
  
  // Form-Data für den Secretary Service erstellen
  const formData = new URLSearchParams();
  formData.append('url', p.url);
  formData.append('source_language', p.sourceLanguage || 'en');
  formData.append('target_language', p.targetLanguage || 'en');
  if (p.templateContent && p.templateContent.trim()) {
    // Entferne creation-Block aus template_content, falls vorhanden
    // (Secretary Service unterstützt nur flaches YAML)
    let templateContent = p.templateContent
    if (templateContent) {
      const { serializeTemplateWithoutCreation } = await import('@/lib/templates/template-service')
      templateContent = serializeTemplateWithoutCreation(templateContent)
    }
    formData.append('template_content', templateContent);
  } else {
    formData.append('template', p.template || 'ExtractSessionDataFromWebsite');
  }
  formData.append('use_cache', String(p.useCache ?? false));
  
  // Container-Selector optional hinzufügen
  if (p.containerSelector && p.containerSelector.trim().length > 0) {
    formData.append('container_selector', p.containerSelector.trim());
  }
  
  const headers: Record<string, string> = {
    ...(p.correlationHeaders ?? {}),
    'Accept': 'application/json',
    'Content-Type': 'application/x-www-form-urlencoded',
  };
  
  if (p.apiKey) {
    headers['Authorization'] = `Bearer ${p.apiKey}`;
    headers['X-Secretary-Api-Key'] = p.apiKey;
  }
  
  try {
    const res = await fetchWithTimeout(
      p.templateUrl,
      {
        method: 'POST',
        body: formData.toString(),
        headers,
        timeoutMs: p.timeoutMs
      }
    );
    // Welle K4: Verbrauch dieses Aufrufs je Job und Schritt ablegen (nur mit Job-Kennung).
    await erfasseVerbrauchAusAntwort(res, p.correlationHeaders, 'extraktion')
    if (!res.ok) throw new HttpError(res.status, res.statusText);
    return res;
  } catch (e) {
    if (e instanceof HttpError || e instanceof TimeoutError || e instanceof NetworkError) throw e;
    throw new NetworkError(e instanceof Error ? e.message : String(e));
  }
}


