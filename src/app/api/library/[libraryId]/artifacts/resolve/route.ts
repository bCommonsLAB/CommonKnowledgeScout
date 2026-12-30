/**
 * @fileoverview API-Route für Artefakt-Auflösung
 * 
 * @description
 * Serverseitige Route zum Auflösen von Shadow-Twin-Artefakten.
 * Nutzt den zentralen artifact-resolver.
 * 
 * @module api/library
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth, currentUser } from '@/lib/auth/server';
import { FileLogger } from '@/lib/debug/logger';
import { getServerProvider } from '@/lib/storage/server-provider';
import { resolveArtifact } from '@/lib/shadow-twin/artifact-resolver';
import { runLibrarySync } from '@/lib/shadow-twin/sync-engine/run-library-sync';
import { archivSperreAntwort } from '@/lib/library-access/archiv-recht'
import { LibraryService } from '@/lib/services/library-service';
import { ShadowTwinService } from '@/lib/shadow-twin/store/shadow-twin-service';
import { isMongoShadowTwinId } from '@/lib/shadow-twin/mongo-shadow-twin-id';
import { parseFrontmatter } from '@/lib/markdown/frontmatter';

/**
 * Lazy-Repair (Welle 5b): Artefakt lag im Storage, aber nicht (vollstaendig) in
 * MongoDB — EIN Engine-Repair im sourceIds-Scope fuehrt Mongo nach (inkl.
 * Adoption doc-loser Quellen). Fehler sind nicht kritisch: die Aufloesung hat
 * bereits ein Ergebnis, der naechste Zugriff versucht es erneut.
 */
async function lazyRepairViaEngine(args: {
  libraryId: string
  userEmail: string
  sourceId: string
  pathLabel: string
}): Promise<void> {
  const { libraryId, userEmail, sourceId, pathLabel } = args
  try {
    const report = await runLibrarySync({
      libraryId, userEmail, mode: 'repair', preset: 'repair', scope: { sourceIds: [sourceId] },
    })
    const executed = Object.values(report.executed).reduce((sum, n) => sum + (n ?? 0), 0)
    if (executed > 0) {
      FileLogger.info('artifacts/resolve', `Lazy-Repair (${pathLabel}): ${executed} Operation(en) ausgefuehrt`, {
        sourceId, errors: report.errors,
      })
    }
    if (report.errors > 0) {
      FileLogger.warn('artifacts/resolve', `Lazy-Repair (${pathLabel}): ${report.errors} Fehler im Report`, {
        sourceId, failed: report.failed,
      })
    }
  } catch (err) {
    FileLogger.warn('artifacts/resolve', `Lazy-Repair (${pathLabel}) fehlgeschlagen (nicht kritisch)`, {
      sourceId, error: err instanceof Error ? err.message : String(err),
    })
  }
}

/**
 * GET /api/library/[libraryId]/artifacts/resolve
 * 
 * Auflösen eines Shadow-Twin-Artefakts.
 * 
 * Query-Parameter:
 * - sourceId: ID der Quelle (Storage-Item-ID)
 * - sourceName: Vollständiger Dateiname der Quelle
 * - parentId: ID des Parent-Verzeichnisses
 * - targetLanguage: Zielsprache (z.B. 'de', 'en')
 * - templateName: Optional: Template-Name (für Transformation)
 * - preferredKind: Optional: 'transcript' oder 'transformation'
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ libraryId: string }> }
) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Nicht authentifiziert' }, { status: 401 });
    }

    const user = await currentUser();
    const userEmail = user?.emailAddresses?.[0]?.emailAddress || '';
    if (!userEmail) {
      return NextResponse.json({ error: 'User-Email unbekannt' }, { status: 400 });
    }

    const { libraryId } = await params;
    const { searchParams } = new URL(request.url);

    const sourceId = searchParams.get('sourceId');
    const sourceName = searchParams.get('sourceName');
    const parentId = searchParams.get('parentId');
    const targetLanguage = searchParams.get('targetLanguage') || 'de';
    const templateName = searchParams.get('templateName') || undefined;
    const preferredKind = searchParams.get('preferredKind') as 'transcript' | 'transformation' | null;

    if (!sourceId || !sourceName || !parentId) {
      return NextResponse.json(
        { error: 'sourceId, sourceName und parentId sind erforderlich' },
        { status: 400 }
      );
    }

    // Lade Library für Mode-Detection
    const library = await LibraryService.getInstance().getLibrary(userEmail, libraryId);
    if (!library) {
      return NextResponse.json({ error: 'Bibliothek nicht gefunden' }, { status: 404 });
    }
    const gesperrt = await archivSperreAntwort(libraryId, userEmail)
    if (gesperrt) return gesperrt

    // Verwende ShadowTwinService für zentrale Artefakt-Auflösung
    // WICHTIG: ShadowTwinService.create() erstellt den Provider nur bei Bedarf
    // (nicht bei Mongo-Modus ohne Fallback), um unnötige Auth-Fehler zu vermeiden
    const resolvedKind = preferredKind || (templateName ? 'transformation' : 'transcript');
    
    try {
      const service = await ShadowTwinService.create({
        library,
        userEmail,
        sourceId,
        sourceName,
        parentId,
      });

      // Versuche zuerst über Service zu lösen
      const serviceResult = await service.getMarkdown({
        kind: resolvedKind,
        targetLanguage,
        templateName,
      });

      if (serviceResult) {
        const fromMongo = isMongoShadowTwinId(serviceResult.id)
        const location = fromMongo ? 'dotFolder' : 'sibling';

        // Wenn das Artefakt NICHT aus MongoDB kommt (z.B. primaryStore='filesystem'),
        // muessen wir es in MongoDB nachfuehren, damit die Uebersicht korrekte Daten zeigt.
        if (!fromMongo) {
          await lazyRepairViaEngine({ libraryId, userEmail, sourceId, pathLabel: 'service-path' })
        }
        
        return NextResponse.json(
          {
            artifact: {
              kind: resolvedKind,
              fileId: serviceResult.id,
              fileName: serviceResult.name,
              location,
            },
          },
          { status: 200 }
        );
      }

      // Kein Artefakt im Service gefunden (z.B. MongoDB bei primaryStore='mongo').
      // WICHTIG: Creation Wizard schreibt nur ins Dateisystem (write-bundle → writeArtifact).
      // Bei Mongo-first Libraries liegen Wizard-Artefakte daher nur im Provider.
      // Provider-Fallback versuchen, bevor wir null zurückgeben.
      try {
        const provider = await getServerProvider(userEmail, libraryId);
        const resolved = await resolveArtifact(provider, {
          sourceItemId: sourceId,
          sourceName,
          parentId,
          targetLanguage,
          templateName,
          preferredKind: preferredKind || undefined,
        });

        if (resolved) {
          // Lazy-Repair: Artefakt im Storage gefunden, aber nicht in MongoDB.
          // WICHTIG: Muss awaited werden, da Next.js fire-and-forget Promises
          // nach Response-Ende abbricht (Serverless-Umgebung). Die Engine findet
          // Twin-Ordner UND Sibling-Artefakte selbst (kein Folder-Lookup noetig).
          await lazyRepairViaEngine({ libraryId, userEmail, sourceId, pathLabel: 'provider-fallback' })

          return NextResponse.json(
            { artifact: resolved },
            { status: 200 }
          );
        }
      } catch (providerError) {
        FileLogger.debug('artifacts/resolve', 'Provider-Fallback fehlgeschlagen (Service hatte null)', {
          providerError: providerError instanceof Error ? providerError.message : String(providerError),
        });
      }

      // Self-Reference für Wizard-Dateien (transformationSource: true):
      // Die Source-Datei selbst ist die Transformation – kein Shadow-Twin nötig.
      try {
        const provider = await getServerProvider(userEmail, libraryId);
        const item = await provider.getItemById(sourceId);
        if (item?.type === 'file') {
          const bin = await provider.getBinary(sourceId);
          const content = await bin.blob.text();
          const { meta } = parseFrontmatter(content);
          if (meta?.transformationSource === true) {
            // Für Transformation und Transcript: Source-Datei als Artefakt zurückgeben
            const kind = (resolvedKind === 'transformation' || resolvedKind === 'transcript')
              ? resolvedKind
              : 'transformation';
            return NextResponse.json(
              {
                artifact: {
                  kind,
                  fileId: sourceId,
                  fileName: sourceName,
                  location: 'sibling' as const,
                },
              },
              { status: 200 }
            );
          }
        }
      } catch (selfRefError) {
        FileLogger.debug('artifacts/resolve', 'Self-Reference-Prüfung fehlgeschlagen', {
          error: selfRefError instanceof Error ? selfRefError.message : String(selfRefError),
        });
      }

      return NextResponse.json({ artifact: null }, { status: 200 });
    } catch (error) {
      // Service-Fehler → Fallback zu Provider-basierter Auflösung (nur wenn Provider verfügbar)
      const serviceError = error instanceof Error ? error.message : String(error);
      FileLogger.warn('artifacts/resolve', 'ShadowTwinService-Fehler, versuche Provider-Fallback', {
        error: serviceError,
      });

      // Provider-Fallback: Nur versuchen, wenn der Fehler nicht auth-bezogen ist
      // Bei Mongo-only Libraries ohne Provider würde getServerProvider fehlschlagen
      try {
        const provider = await getServerProvider(userEmail, libraryId);
        const resolved = await resolveArtifact(provider, {
          sourceItemId: sourceId,
          sourceName,
          parentId,
          targetLanguage,
          templateName,
          preferredKind: preferredKind || undefined,
        });

        if (resolved) {
          return NextResponse.json({ artifact: resolved }, { status: 200 });
        }
      } catch (providerError) {
        // Provider-Fallback fehlgeschlagen - ursprünglichen Service-Fehler melden
        FileLogger.warn('artifacts/resolve', 'Provider-Fallback auch fehlgeschlagen', {
          serviceError,
          providerError: providerError instanceof Error ? providerError.message : String(providerError),
        });
      }

      // Self-Reference für Wizard-Dateien (transformationSource: true) – auch bei Service-Fehler
      try {
        const provider = await getServerProvider(userEmail, libraryId);
        const item = await provider.getItemById(sourceId);
        if (item?.type === 'file') {
          const bin = await provider.getBinary(sourceId);
          const content = await bin.blob.text();
          const { meta } = parseFrontmatter(content);
          if (meta?.transformationSource === true) {
            const kind = (resolvedKind === 'transformation' || resolvedKind === 'transcript')
              ? resolvedKind
              : 'transformation';
            return NextResponse.json(
              {
                artifact: {
                  kind,
                  fileId: sourceId,
                  fileName: sourceName,
                  location: 'sibling' as const,
                },
              },
              { status: 200 }
            );
          }
        }
      } catch (selfRefError) {
        FileLogger.debug('artifacts/resolve', 'Self-Reference-Prüfung fehlgeschlagen (catch-Pfad)', {
          error: selfRefError instanceof Error ? selfRefError.message : String(selfRefError),
        });
      }

      return NextResponse.json({ artifact: null }, { status: 200 });
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    FileLogger.error('artifacts/resolve', 'Fehler bei Artefakt-Auflösung', { error: msg });
    // DB/Netzwerk ist temporär weg → 503 statt generischem 500, damit UI das korrekt einordnen kann.
    if (/Topology is closed|Datenbankverbindung fehlgeschlagen|ECONNRESET|ETIMEDOUT|ECONNREFUSED|EAI_AGAIN|ENOTFOUND/i.test(msg)) {
      return NextResponse.json({ error: msg, code: 'mongo_unavailable' }, { status: 503 });
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

