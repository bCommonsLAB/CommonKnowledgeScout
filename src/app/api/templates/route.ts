/**
 * @fileoverview Templates API Route - MongoDB Template Management
 * 
 * @description
 * API route handler for template CRUD operations.
 * ADR 0015: Geschrieben wird zuerst die Datei `templates/<name>.md` im
 * Library-Ordner, danach der abgeleitete Eintrag in der Datenbank
 * (`template-schreibweg.ts`). Gelesen wird aus der Datenbank.
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth, currentUser } from '@/lib/auth/server'
import { listTemplatesFromMongoDB } from '@/lib/templates/template-service-mongodb'
import { VorlagenDateiKonflikt, aendereVorlage, legeVorlageAn, loescheVorlage } from '@/lib/templates/template-schreibweg'
import { getServerProvider } from '@/lib/storage/server-provider'
import { TemplateRepository } from '@/lib/repositories/template-repo'
import {
  isBuiltinDefaultTemplateName,
  listBuiltinDefaultTemplates,
  toBuiltinTemplateDocument,
} from '@/lib/templates/default-templates'
import { TemplateIntegrityError } from '@/lib/templates/template-integrity'
import { vorlagenRechtAntwort } from '@/lib/templates/vorlagen-recht'

/**
 * Mappt einen Konsistenz-Contract-Verstoss auf HTTP 422 und einen Konflikt mit
 * der Datei in templates/ auf 409 (sonst null). ADR 0015: Die Datei ist die
 * Wahrheit — eine ausserhalb geaenderte Datei wird nicht still ersetzt.
 */
function integrityErrorResponse(error: unknown): NextResponse | null {
  if (error instanceof VorlagenDateiKonflikt) {
    return NextResponse.json({ error: error.message, code: 'vorlagen_datei_konflikt' }, { status: 409 })
  }
  if (!(error instanceof TemplateIntegrityError)) return null
  return NextResponse.json(
    { error: error.message, details: error.errors, warnings: error.warnings },
    { status: 422 }
  )
}

/**
 * Hilfsfunktion zum Abrufen der Benutzer-E-Mail-Adresse
 */
async function getUserEmail(): Promise<string | null> {
  const { userId } = await auth()
  if (!userId) {
    return null
  }
  
  const user = await currentUser()
  if (!user?.emailAddresses?.length) {
    return null
  }
  
  return user.emailAddresses[0].emailAddress
}

/**
 * GET /api/templates
 * Lädt alle Templates einer Library
 */
export async function GET(request: NextRequest) {
  try {
    const userEmail = await getUserEmail()
    if (!userEmail) {
      return NextResponse.json(
        { error: 'Nicht authentifiziert' },
        { status: 401 }
      )
    }

    const searchParams = request.nextUrl.searchParams
    const libraryId = searchParams.get('libraryId')
    
    if (!libraryId) {
      return NextResponse.json(
        { error: 'libraryId ist erforderlich' },
        { status: 400 }
      )
    }

    const verweigert = await vorlagenRechtAntwort('lesen', userEmail, libraryId)
    if (verweigert) return verweigert

    // TODO: Admin-Check implementieren
    const isAdmin = false
    
    const templates = await listTemplatesFromMongoDB(libraryId, userEmail, isAdmin)

    // F11: Standard-Vorlagen (im Code persistiert) immer mitliefern —
    // zuerst in der Liste, mit builtin-Flag (read-only fuer Clients).
    // Namens-Kollisionen kann es nicht geben: POST/PUT/DELETE blocken
    // die reservierten Namen.
    const builtins = listBuiltinDefaultTemplates().map(t => ({
      ...toBuiltinTemplateDocument(t, libraryId),
      builtin: true,
    }))

    return NextResponse.json({ templates: [...builtins, ...templates] })
  } catch (error) {
    console.error('[API][Templates] Fehler beim Laden:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unbekannter Fehler' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/templates
 * Erstellt ein neues Template
 */
export async function POST(request: NextRequest) {
  try {
    const userEmail = await getUserEmail()
    if (!userEmail) {
      return NextResponse.json(
        { error: 'Nicht authentifiziert' },
        { status: 401 }
      )
    }

    const body = await request.json()
    const { name, libraryId, metadata, systemprompt, markdownBody, creation } = body
    
    if (!name || !libraryId) {
      return NextResponse.json(
        { error: 'name und libraryId sind erforderlich' },
        { status: 400 }
      )
    }

    const verweigert = await vorlagenRechtAntwort('einrichten', userEmail, libraryId)
    if (verweigert) return verweigert

    // F11: Reservierte Standard-Vorlagen-Namen sind nicht ueberschreibbar
    if (isBuiltinDefaultTemplateName(name)) {
      return NextResponse.json(
        { error: `"${name}" ist eine eingebaute Standard-Vorlage und kann nicht überschrieben werden` },
        { status: 409 }
      )
    }

    // Prüfe, ob Template bereits existiert
    const exists = await TemplateRepository.exists(name, libraryId)
    if (exists) {
      return NextResponse.json(
        { error: `Template "${name}" existiert bereits` },
        { status: 409 }
      )
    }

    // Erst die Datei in templates/, dann die Datenbank (template-schreibweg.ts).
    const provider = await getServerProvider(userEmail, libraryId)
    const template = await legeVorlageAn({
      provider,
      libraryId,
      userEmail,
      inhalt: {
        name,
        metadata: metadata || { fields: [], rawFrontmatter: '' },
        systemprompt: systemprompt || '',
        markdownBody: markdownBody || '',
        creation,
      },
    })
    
    return NextResponse.json({ template })
  } catch (error) {
    const integrity = integrityErrorResponse(error)
    if (integrity) return integrity
    console.error('[API][Templates] Fehler beim Erstellen:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unbekannter Fehler' },
      { status: 500 }
    )
  }
}

/**
 * PUT /api/templates
 * Aktualisiert ein bestehendes Template
 */
export async function PUT(request: NextRequest) {
  try {
    const userEmail = await getUserEmail()
    if (!userEmail) {
      return NextResponse.json(
        { error: 'Nicht authentifiziert' },
        { status: 401 }
      )
    }

    const body = await request.json()
    const { templateId, libraryId, metadata, systemprompt, markdownBody, creation } = body
    
    if (!templateId || !libraryId) {
      return NextResponse.json(
        { error: 'templateId und libraryId sind erforderlich' },
        { status: 400 }
      )
    }

    const verweigert = await vorlagenRechtAntwort('einrichten', userEmail, libraryId)
    if (verweigert) return verweigert

    // F11: Standard-Vorlagen sind read-only
    if (isBuiltinDefaultTemplateName(templateId) || String(templateId).startsWith('builtin:')) {
      return NextResponse.json(
        { error: 'Eingebaute Standard-Vorlagen können nicht bearbeitet werden' },
        { status: 409 }
      )
    }

    // TODO: Admin-Check implementieren
    const isAdmin = false

    const updates: Partial<{
      metadata: typeof metadata
      systemprompt: string
      markdownBody: string
      creation: typeof creation
    }> = {}
    
    if (metadata !== undefined) updates.metadata = metadata
    if (systemprompt !== undefined) updates.systemprompt = systemprompt
    if (markdownBody !== undefined) updates.markdownBody = markdownBody
    if (creation !== undefined) updates.creation = creation

    const provider = await getServerProvider(userEmail, libraryId)
    const template = await aendereVorlage({ provider, templateId, libraryId, userEmail, updates, isAdmin })
    
    if (!template) {
      return NextResponse.json(
        {
          error: 'Template nicht gefunden oder keine Berechtigung',
          hint: 'Prüfe, ob templateId und libraryId korrekt sind. Bei älteren Templates kann ein Neuspeichern (Löschen + Neu anlegen) helfen.',
        },
        { status: 404 }
      )
    }
    
    return NextResponse.json({ template })
  } catch (error) {
    const integrity = integrityErrorResponse(error)
    if (integrity) return integrity
    console.error('[API][Templates] Fehler beim Aktualisieren:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unbekannter Fehler' },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/templates
 * Löscht ein Template
 */
export async function DELETE(request: NextRequest) {
  try {
    const userEmail = await getUserEmail()
    if (!userEmail) {
      return NextResponse.json(
        { error: 'Nicht authentifiziert' },
        { status: 401 }
      )
    }

    const searchParams = request.nextUrl.searchParams
    const templateId = searchParams.get('templateId')
    const libraryId = searchParams.get('libraryId')
    
    if (!templateId || !libraryId) {
      return NextResponse.json(
        { error: 'templateId und libraryId sind erforderlich' },
        { status: 400 }
      )
    }

    const verweigert = await vorlagenRechtAntwort('einrichten', userEmail, libraryId)
    if (verweigert) return verweigert

    // F11: Standard-Vorlagen sind read-only
    if (isBuiltinDefaultTemplateName(templateId) || templateId.startsWith('builtin:')) {
      return NextResponse.json(
        { error: 'Eingebaute Standard-Vorlagen können nicht gelöscht werden' },
        { status: 409 }
      )
    }

    // TODO: Admin-Check implementieren
    const isAdmin = false

    const provider = await getServerProvider(userEmail, libraryId)
    const deleted = await loescheVorlage({ provider, templateId, libraryId, userEmail, isAdmin })
    
    if (!deleted) {
      return NextResponse.json(
        { error: 'Template nicht gefunden oder keine Berechtigung' },
        { status: 404 }
      )
    }
    
    return NextResponse.json({ success: true })
  } catch (error) {
    const integrity = integrityErrorResponse(error)
    if (integrity) return integrity
    console.error('[API][Templates] Fehler beim Löschen:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unbekannter Fehler' },
      { status: 500 }
    )
  }
}

