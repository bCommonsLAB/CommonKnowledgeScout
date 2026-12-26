/**
 * @fileoverview Secretary PDF Processing API Route - PDF Transformation Endpoint
 * 
 * @description
 * API endpoint for processing PDF files via Secretary Service. Creates external jobs
 * for PDF extraction, handles authentication, job creation, and triggers Secretary
 * Service processing. Supports batch processing, policy configuration, and callback
 * URL setup.
 * 
 * @module secretary
 * 
 * @exports
 * - POST: Creates PDF processing job and triggers Secretary Service
 * 
 * @usedIn
 * - Next.js framework: Route handler for /api/secretary/process-pdf
 * - src/components/library: Library components call this endpoint
 * 
 * @dependencies
 * - @/lib/auth/server: Authentication utilities
 * - @/lib/external-jobs-repository: Job repository for job creation
 * - @/lib/secretary/client: Secretary Service client
 * - @/lib/processing/phase-policy: Policy configuration
 * - @/lib/events/job-event-bus: Event bus for status updates
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAuth, currentUser } from '@/lib/auth/server';
import { FileLogger } from '@/lib/debug/logger';
import crypto from 'crypto';
import { ExternalJobsRepository } from '@/lib/external-jobs-repository';
import { getJobEventBus } from '@/lib/events/job-event-bus';
import type { ExternalJob } from '@/types/external-job';
import { legacyToPolicies, type PhasePolicies } from '@/lib/processing/phase-policy';
import { mitgestaltenRechtAntwort } from '@/lib/library-access/mitgestalten-recht';

export async function POST(request: NextRequest) {
  try {
    const { userId } = getAuth(request);
    if (!userId) return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 });

    const user = await currentUser();
    const userEmail = user?.emailAddresses?.[0]?.emailAddress || '';
    if (!userEmail) return NextResponse.json({ error: 'Benutzer-E-Mail nicht verfügbar' }, { status: 403 });
    const libraryId = request.headers.get('x-library-id') || request.headers.get('X-Library-Id') || '';
    if (!libraryId) return NextResponse.json({ error: 'X-Library-Id erforderlich' }, { status: 400 });
    const verweigert = await mitgestaltenRechtAntwort(userEmail, libraryId, 'Verarbeitungen starten');
    if (verweigert) return verweigert;

    const formData = await request.formData();

    const targetLanguage = (formData.get('targetLanguage') as string) || 'de';
    // Globaler Default: mistral_ocr (wenn nichts gesetzt ist)
    const extractionMethod = (formData.get('extractionMethod') as string) || 'mistral_ocr';
    
    // Parameter-Namen fuer Mistral OCR (Hard-Rename auf neue Secretary-API):
    // - includeOcrImages:    Mistral-OCR-erkannte eingebettete Bilder als ZIP
    // - includePreviewPages: Vorschau-Seiten-Renderings (~360 px) im pages.zip (preview_NNN.jpg)
    // - includeHighResPages: HighRes-Seiten-Renderings (200 DPI) im pages.zip (page_NNN.jpeg)
    // includeImages bleibt nur als Rueckwaertskompat fuer den Standard-Endpoint.
    const includeOcrImagesRaw = formData.get('includeOcrImages') as string | null;
    const includePreviewPagesRaw = formData.get('includePreviewPages') as string | null;
    const includeHighResPagesRaw = formData.get('includeHighResPages') as string | null;
    const includeImagesRaw = formData.get('includeImages') as string | null; // Rückwärtskompatibilität

    // Bei Mistral OCR: alle drei Bild-Flags standardmaessig true (kann ueberschrieben werden).
    const isMistralOcr = extractionMethod === 'mistral_ocr';
    const includeOcrImages = includeOcrImagesRaw !== null
      ? includeOcrImagesRaw === 'true'
      : (isMistralOcr ? true : (includeImagesRaw === 'true'));
    const includePreviewPages = includePreviewPagesRaw !== null
      ? includePreviewPagesRaw === 'true'
      : (isMistralOcr ? true : false);
    const includeHighResPages = includeHighResPagesRaw !== null
      ? includeHighResPagesRaw === 'true'
      : (isMistralOcr ? true : false);

    // Fuer Rueckwaertskompat: includeImages bleibt fuer Standard-Endpoint.
    const includeImages = includeImagesRaw !== null ? includeImagesRaw === 'true' : false;
    
    const useCache = (formData.get('useCache') as string) ?? 'true';

    const policiesFromClient: PhasePolicies | undefined = (() => {
      try {
        const raw = formData.get('policies') as string | null;
        return raw ? (JSON.parse(raw) as PhasePolicies) : undefined;
      } catch {
        return undefined;
      }
    })();
    const policies = policiesFromClient || legacyToPolicies({ doExtractPDF: true });

    const repo = new ExternalJobsRepository();
    const jobId = crypto.randomUUID();
    const jobSecret = crypto.randomBytes(24).toString('base64url');
    const jobSecretHash = repo.hashSecret(jobSecret);

    const file = formData.get('file') as File | null;
    const originalItemId = (formData.get('originalItemId') as string) || undefined;
    const parentId = (formData.get('parentId') as string) || undefined;

    // Upload-free Job Creation (Wizard/Storage-first):
    // Wenn kein `file` im Request enthalten ist, akzeptieren wir Name/MimeType separat,
    // damit das Job-UI & Tracing sinnvolle Werte hat. Die Binärdaten werden dann vom Worker
    // über `originalItemId` aus dem Storage geladen.
    const fileNameFromForm = (formData.get('fileName') as string) || undefined;
    const mimeTypeFromForm = (formData.get('mimeType') as string) || undefined;

    const correlation: ExternalJob['correlation'] = {
      jobId,
      libraryId,
      source: {
        mediaType: 'pdf',
        mimeType: file?.type || mimeTypeFromForm || 'application/pdf',
        name: file?.name || fileNameFromForm,
        itemId: originalItemId,
        parentId,
      },
      options: {
        targetLanguage,
        extractionMethod,
        includeOcrImages, // Mistral OCR Bilder als Base64
        includePreviewPages, // Vorschau-Renderings im pages.zip (preview_NNN.jpg)
        includeHighResPages, // HighRes-Renderings im pages.zip (page_NNN.jpeg, 200 DPI)
        includeImages: includeImages, // Rückwärtskompatibilität für Standard-Endpoint
        useCache: useCache === 'true',
      },
      batchId: (formData.get('batchId') as string) || undefined,
      batchName: (formData.get('batchName') as string) || undefined,
    };

    const job: ExternalJob = {
      jobId,
      jobSecretHash,
      job_type: 'pdf',
      operation: 'extract',
      worker: 'secretary',
      status: 'queued',
      libraryId,
      userEmail,
      correlation,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    await repo.create(job);

    const phases = { extract: policies.extract !== 'ignore', template: policies.metadata !== 'ignore', ingest: policies.ingest !== 'ignore' };
    // Cover-Bild-Generierung aus FormData lesen
    const generateCoverImage = formData.get('generateCoverImage') === 'true'
    const coverImagePrompt = (formData.get('coverImagePrompt') as string) || undefined
    
    await repo.initializeSteps(jobId, [
      { name: 'extract_pdf', status: 'pending' },
      { name: 'transform_template', status: 'pending' },
      { name: 'ingest_rag', status: 'pending' },
    ], {
      targetLanguage,
      extractionMethod,
      includeOcrImages,
      includePreviewPages,
      includeHighResPages,
      includeImages, // Rückwärtskompatibilität
      useCache: useCache === 'true',
      template: (formData.get('template') as string) || undefined,
      phases,
      policies,
      // Cover-Bild-Generierung
      generateCoverImage,
      coverImagePrompt,
    });

    // Trace initialisieren und Eingangsparameter protokollieren
    try {
      await repo.initializeTrace(jobId);
      await repo.traceAddEvent(jobId, {
        name: 'process_pdf_submit',
        attributes: {
          libraryId,
          fileName: correlation.source?.name,
          extractionMethod,
          targetLanguage,
          includeOcrImages,
          includePreviewPages,
          includeHighResPages,
          includeImages, // Rückwärtskompatibilität
          useCache: useCache === 'true',
          template: (formData.get('template') as string) || undefined,
          phases,
        }
      });
    } catch {}

    FileLogger.info('process-pdf', 'Job angelegt (queued, worker übernimmt)', { jobId, libraryId, userEmail });

    try {
      getJobEventBus().emitUpdate(userEmail, {
        type: 'job_update',
        jobId,
        status: 'queued',
        progress: 0,
        message: 'queued',
        updatedAt: new Date().toISOString(),
        jobType: job.job_type,
        fileName: correlation.source?.name,
        sourceItemId: originalItemId,
      });
    } catch {}

    await repo.appendLog(jobId, { phase: 'enqueued', message: 'Job enqueued; worker will start it' } as unknown as Record<string, unknown>);
    return NextResponse.json({ status: 'accepted', job: { id: jobId } });
            } catch {
    return NextResponse.json({ error: 'Unerwarteter Fehler' }, { status: 500 });
  }
} 