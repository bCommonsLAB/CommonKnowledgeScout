import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@clerk/nextjs/server';
// env ungenutzt
import { getSecretaryConfig } from '@/lib/env'
import { korrelationsHeader } from '@/lib/secretary/korrelation'

export async function POST(request: NextRequest) {
  try {
    console.log('[process-text] API-Route aufgerufen');
    
    // Authentifizierung prüfen
    const { userId } = getAuth(request);
    if (!userId) {
      console.error('[process-text] Nicht authentifiziert');
      return NextResponse.json(
        { error: 'Nicht authentifiziert' },
        { status: 401 }
      );
    }

    console.log('[process-text] Authentifiziert als:', userId);

    // Alle Request-Header protokollieren
    const headerObj: Record<string, string> = {};
    request.headers.forEach((value, key) => {
      headerObj[key] = value;
    });
    
    // FormData aus dem Request holen
    const formData = await request.formData();
    const formDataKeys: string[] = [];
    const formDataValues: Record<string, string> = {};
    formData.forEach((value, key) => {
      formDataKeys.push(key);
      formDataValues[key] = typeof value === 'string' ? value.substring(0, 100) : String(value);
    });
    console.log('[process-text] FormData erhalten mit Feldern:', formDataKeys);
    console.log('[process-text] FormData Werte:', formDataValues);

    // Text-Parameter validieren
    const text = (formData.get('text') as string) || '';
    if (!text || text.trim().length === 0) {
      console.error('[process-text] Kein Text-Parameter gefunden oder Text ist leer');
      return NextResponse.json(
        { error: 'Text-Parameter fehlt oder ist leer' },
        { status: 400 }
      );
    }

    // Sprachen
    const targetLanguage = (formData.get('target_language') as string) || (formData.get('targetLanguage') as string) || 'de';
    const sourceLanguage = (formData.get('source_language') as string) || (formData.get('sourceLanguage') as string) || '';

    // Template-Name und Content (beide optional, aber mindestens eins MUSS vorhanden sein)
    const templateName = ((formData.get('template') as string) || '').trim();
    let templateContent = ((formData.get('template_content') as string) || (formData.get('templateContent') as string) || '').trim();
    const libraryId = request.headers.get('X-Library-Id') || '';

    if (!templateName && !templateContent) {
      console.error('[process-text] Weder template noch template_content übergeben');
      return NextResponse.json(
        { error: 'Erforderlich: Entweder template (Name) ODER template_content (String) übergeben' },
        { status: 400 }
      );
    }

    // Standard-Templates: Diese werden direkt an den Secretary Service weitergegeben,
    // ohne MongoDB-Lookup, da sie im Secretary Service selbst definiert sind
    const standardTemplates = ['Besprechung', 'Gedanken', 'Interview', 'Zusammenfassung'];
    const isStandardTemplate = templateName && standardTemplates.includes(templateName);

    // Wenn nur templateName übergeben wurde UND es kein Standard-Template ist, lade Template aus MongoDB
    if (templateName && !templateContent && libraryId && !isStandardTemplate) {
      try {
        const { loadTemplateFromMongoDB, serializeTemplateToMarkdown } = await import('@/lib/templates/template-service-mongodb');
        const { currentUser } = await import('@clerk/nextjs/server');
        const user = await currentUser();
        const userEmail = user?.emailAddresses?.[0]?.emailAddress || '';
        
        if (!userEmail) {
          throw new Error('Benutzer nicht authentifiziert');
        }

        // TODO: Admin-Check implementieren
        const isAdmin = false;
        
        // Mongo zuerst; eingebaute Wizard-Vorlagen (z. B. website-de) liegen nur im Code —
        // gleiches Muster wie in api/templates/[templateId]/config.
        const { getBuiltinCreationTemplate } = await import('@/lib/templates/builtin-creation-templates');
        const template =
          (await loadTemplateFromMongoDB(templateName, libraryId, userEmail, isAdmin)) ??
          getBuiltinCreationTemplate(templateName, libraryId, userEmail);

        if (!template) {
          throw new Error(`Template "${templateName}" nicht gefunden`);
        }

        // Serialisiere Template zu Markdown (ohne creation-Block für Secretary Service)
        templateContent = serializeTemplateToMarkdown(template, false);
        console.log('[process-text] Template aus MongoDB geladen:', templateName);
      } catch (error) {
        console.error('[process-text] Fehler beim Laden des Templates aus MongoDB:', error);
        return NextResponse.json(
          { error: `Fehler beim Laden des Templates: ${error instanceof Error ? error.message : 'Unbekannter Fehler'}` },
          { status: 404 }
        );
      }
    } else if (isStandardTemplate) {
      console.log('[process-text] Standard-Template erkannt, direkt an Secretary Service weitergeben:', templateName);
    }

    // Entferne creation-Block aus template_content, falls vorhanden
    // (Secretary Service unterstützt nur flaches YAML)
    if (templateContent) {
      const { serializeTemplateWithoutCreation } = await import('@/lib/templates/template-service');
      templateContent = serializeTemplateWithoutCreation(templateContent);
    }

    const isTemplateContent = templateContent.length > 0;

    console.log('[process-text] Request-Daten für Secretary Service:', {
      textLength: text.length,
      target_language: targetLanguage,
      template: isTemplateContent ? 'CUSTOM_CONTENT' : templateName,
      templateContentLength: isTemplateContent ? templateContent.length : 0,
      source_language: sourceLanguage || 'nicht angegeben'
    });

    const { baseUrl: secretaryServiceUrl } = getSecretaryConfig();
    
    // FormData für Secretary Service erstellen
    const secretaryFormData = new FormData();
    secretaryFormData.append('text', text);
    secretaryFormData.append('target_language', targetLanguage);
    
    // Template-Parameter: entweder Name oder Content
    if (isTemplateContent) {
      secretaryFormData.append('template_content', templateContent);
    } else {
      secretaryFormData.append('template', templateName);
    }
    
    secretaryFormData.append('use_cache', 'false');
    
    if (sourceLanguage) {
      secretaryFormData.append('source_language', sourceLanguage);
    }
    
    // Trace: Eingehende Client-Parameter in Job-Trace gibt es hier nicht (kein jobId). Wir loggen Server-seitig minimal per Console und Response-Felder
    // Anfrage an den Secretary Service senden
    const response = await fetch(`${secretaryServiceUrl}/transformer/template`, {
      method: 'POST',
      body: secretaryFormData,
      headers: (() => {
        // Welle K1: Library an die Metrik des Secretary (Kennung, kein Inhalt).
        const h: Record<string, string> = { ...korrelationsHeader({ libraryId }), 'Accept': 'application/json' };
        const { apiKey } = getSecretaryConfig();
        if (apiKey) { h['Authorization'] = `Bearer ${apiKey}`; h['X-Secretary-Api-Key'] = apiKey; }
        return h;
      })(),
    });

    console.log('[process-text] Secretary Service Antwort:', {
      status: response.status,
      statusText: response.statusText
    });

    const data = await response.json();
    console.log('[process-text] secretary_request_ack+', { status: response.status, hasData: !!data, keys: data && typeof data === 'object' ? Object.keys(data) : [] });
    console.log('[process-text] Antwortdaten:', JSON.stringify(data).substring(0, 100) + '...');

    if (!response.ok) {
      console.error('[process-text] Secretary Service Fehler:', data);
      return NextResponse.json(
        { error: data.error || 'Fehler beim Transformieren der text-Datei' },
        { status: response.status }
      );
    }

    // Antwort normalisieren: Secretary kann data.text, data.markdown oder data.content liefern
    const secretaryData = (data?.data ?? data) as Record<string, unknown> | undefined
    const structuredData = (secretaryData?.structured_data ?? secretaryData?.structuredData) as Record<string, unknown> | undefined
    const rawMarkdown =
      (typeof secretaryData?.markdown === 'string' ? secretaryData.markdown : null) ||
      (typeof secretaryData?.text === 'string' ? secretaryData.text : null) ||
      (typeof secretaryData?.content === 'string' ? secretaryData.content : null) ||
      ''

    // WICHTIG: Gleiche Logik wie JobWorker (template-body-builder.ts).
    // Wenn Secretary kein Markdown liefert (z.B. content: null vom LLM), Body aus structured_data bauen.
    let markdown = (rawMarkdown || '').trim()
    if (!markdown && structuredData && typeof structuredData === 'object' && templateContent) {
      const { buildTransformationBody } = await import('@/lib/external-jobs/template-body-builder')
      const built = buildTransformationBody({
        meta: structuredData,
        templateContent,
        templateNameForParsing: templateName || 'unknown',
      })
      markdown = built.body || ''
      if (markdown) {
        console.log('[process-text] Markdown aus buildTransformationBody (Strategie:', built.strategy, ')')
      }
    }

    // Wizard erwartet structured_data und markdown. Weitere Secretary-Felder optional mitschicken.
    return NextResponse.json({
      ...secretaryData,
      structured_data: structuredData ?? (secretaryData?.structured_data as Record<string, unknown>) ?? {},
      markdown: markdown || (typeof secretaryData?.markdown === 'string' ? secretaryData.markdown : ''),
    })
  } catch (error) {
    console.error('[process-text] Secretary Service Error:', error);
    return NextResponse.json(
      { error: 'Fehler bei der Verbindung zum Secretary Service' },
      { status: 500 }
    );
  }
} 