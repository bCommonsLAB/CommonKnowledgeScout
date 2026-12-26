/**
 * @fileoverview Library Access Check API Route
 * 
 * @description
 * API endpoint for checking if the current user has access to a library.
 * Returns access status and request information.
 * 
 * RATE LIMITING PROTECTION:
 * - In-Memory Cache für 10 Sekunden (verhindert zu viele Clerk-API-Calls)
 * - Retry-Logic mit exponential backoff für Clerk Rate Limits
 * - Reduziertes Logging während des normalen Betriebs
 * 
 * @module api
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth, currentUser } from '@/lib/auth/server';
import { ladeAnfrageZiel } from '@/lib/library-access/anfrage-ziel';
import { getRequestHost } from '@ks/shell';
import { getAccessRequestByUserAndLibrary } from '@/lib/repositories/library-access-repo';
import { canReadLibrary, isModeratorOrOwner } from '@/lib/repositories/library-members-repo';
// D4-Fix: Cache ausgelagert, damit Statusaenderungen ihn invalidieren koennen
import { getCachedResult, setCachedResult } from '@/lib/library-access/access-check-cache';

// Helper: Clerk-Aufruf mit Retry-Logic
async function getCurrentUserWithRetry(maxRetries = 3, retryDelay = 1000): Promise<ReturnType<typeof currentUser>> {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await currentUser();
    } catch (error) {
      const isRateLimit = error && typeof error === 'object' && 'status' in error && error.status === 429;
      
      if (!isRateLimit || attempt === maxRetries) {
        throw error;
      }
      
      // Exponential backoff für Rate Limits
      const delay = retryDelay * Math.pow(2, attempt - 1);
      console.warn(`[API] Clerk Rate Limit, Retry ${attempt}/${maxRetries} nach ${delay}ms`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  throw new Error('Max retries exceeded');
}

/**
 * GET /api/libraries/[id]/access-check
 * Prüft ob aktueller Benutzer Zugriff auf Library hat
 * 
 * CACHING: Ergebnisse werden 10 Sekunden gecacht, um Rate Limiting zu vermeiden
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: libraryId } = await params;

    // Library laden: oeffentlich, oder Wir-Raum mit Website ueber den Link (BR8)
    const ziel = await ladeAnfrageZiel(libraryId, getRequestHost(request));

    if (!ziel) {
      return NextResponse.json(
        { error: 'Library nicht gefunden oder nicht öffentlich' },
        { status: 404 }
      );
    }

    // Oeffentlich ohne requiresAuth: jeder hat Zugriff; ueber den Link nie (BR8).
    // Das Tuerschild fragt nach den geschuetzten Abschnitten: dort zaehlt der Lesezugang.
    const fuerTuerschild = request.nextUrl.searchParams.get('fuer') === 'tuerschild';
    if (!ziel.anfrageNoetig && !fuerTuerschild) {
      return NextResponse.json({
        hasAccess: true,
      });
    }

    // Prüfe Authentifizierung mit Retry-Logic
    let userId: string | null = null;
    let userEmail: string | null = null;
    
    try {
      const authResult = await auth();
      userId = authResult.userId;
      
      if (!userId) {
        return NextResponse.json({
          hasAccess: false,
          requiresAuth: true,
          message: 'Bitte melden Sie sich an',
        });
      }

      // Versuche userEmail mit Retry-Logic zu holen
      const user = await getCurrentUserWithRetry();
      if (!user?.emailAddresses?.[0]?.emailAddress) {
        return NextResponse.json({
          hasAccess: false,
          requiresAuth: true,
          message: 'Keine E-Mail-Adresse gefunden',
        });
      }

      userEmail = user.emailAddresses[0].emailAddress;
      
      // Prüfe Cache mit vollständigem Key
      const cachedResult = getCachedResult(libraryId, userEmail);
      if (cachedResult) {
        return NextResponse.json(cachedResult);
      }
    } catch (error) {
      // Rate Limit Error behandeln
      const isRateLimit = error && typeof error === 'object' && 'status' in error && error.status === 429;
      if (isRateLimit) {
        console.error('[API] Clerk Rate Limit Error beim Access-Check:', {
          libraryId,
          userId: userId || 'unknown',
          error: error instanceof Error ? error.message : String(error),
        });
        // Bei Rate Limit: Gib generische Antwort zurück (kein Zugriff, aber nicht kritisch)
        return NextResponse.json({
          hasAccess: false,
          requiresAuth: true,
          message: 'Rate Limit erreicht. Bitte versuchen Sie es in wenigen Sekunden erneut.',
          rateLimited: true,
        }, { status: 429 });
      }
      throw error;
    }

    if (!userEmail) {
      return NextResponse.json({
        hasAccess: false,
        requiresAuth: true,
        message: 'Keine E-Mail-Adresse gefunden',
      });
    }

    // Prüfe ob Benutzer Owner oder Moderator ist
    const isOwnerOrModerator = await isModeratorOrOwner(libraryId, userEmail);
    if (isOwnerOrModerator) {
      const result = {
        hasAccess: true,
        isOwnerOrModerator: true,
      };
      setCachedResult(libraryId, userEmail, result);
      return NextResponse.json(result);
    }

    // Lesezugang: aktives Mitglied jeder Rolle oder freigegebene Anfrage
    // (Sicherheitswelle 20.12.2026; vorher nur die Anfrage — Co-Creators kamen
    // nur durch den Fehler im Owner-Teil von isModeratorOrOwner durch).
    const hasAccess = await canReadLibrary(libraryId, userEmail);
    if (hasAccess) {
      const result = {
        hasAccess: true,
        status: 'approved' as const,
      };
      setCachedResult(libraryId, userEmail, result);
      return NextResponse.json(result);
    }

    // Prüfe ob es eine offene Anfrage gibt
    const accessRequest = await getAccessRequestByUserAndLibrary(libraryId, userEmail);
    if (accessRequest) {
      const result = {
        hasAccess: false,
        status: accessRequest.status,
        requestId: accessRequest.id,
      };
      setCachedResult(libraryId, userEmail, result);
      return NextResponse.json(result);
    }

    // Kein Zugriff, keine Anfrage
    const result = {
      hasAccess: false,
      status: undefined,
      message: 'Kein Zugriff. Bitte stellen Sie eine Anfrage.',
    };
    setCachedResult(libraryId, userEmail, result);
    return NextResponse.json(result);
  } catch (error) {
    console.error('[API] Fehler beim Prüfen des Zugriffs:', error);
    
    // Rate Limit Error separat behandeln
    const isRateLimit = error && typeof error === 'object' && 'status' in error && error.status === 429;
    if (isRateLimit) {
      return NextResponse.json({
        hasAccess: false,
        requiresAuth: true,
        message: 'Rate Limit erreicht. Bitte versuchen Sie es in wenigen Sekunden erneut.',
        rateLimited: true,
      }, { status: 429 });
    }
    
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unbekannter Fehler' },
      { status: 500 }
    );
  }
}
