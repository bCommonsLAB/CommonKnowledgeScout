/**
 * @fileoverview Rechte an den Vorlagen einer Library fuer die App-Routen
 * `src/app/api/templates/**` (Sicherheitswelle „Rollen-Rest", 20.12.2026).
 *
 * Owner-Entscheid 20.12.2026: Vorlagen gehoeren zum Begleiten (Stufe
 * `einrichten`, `docs/concepts/rollen-im-dialog.md`), wie auf der Bruecke
 * `vorlage_schreiben` und `vorlage_uebernehmen`. Seit BR6 kommen Owner und
 * Prozessbegleitung durch (`darfEinrichten`, dieselbe Pruefung wie die Weiche
 * fuer `einrichten`).
 *
 * Lesen darf, wer die Library lesen darf (`getLibrary`: Owner, Mitglieder
 * jeder Rolle, freigegebene Zugriffsanfrage). Bei einer oeffentlichen Library
 * darf zusaetzlich jede angemeldete Person lesen: Der Erfassungs-Assistent
 * fuer Einreichungen (ADR 0004) braucht Vorlage und `creation`-Block.
 *
 * Vorher pruefte keine der Routen eine Stufe: Schreiben verlangte nur den
 * Speicher-Zugang (`getServerProvider`, also Lesezugang), Lesen gar nichts.
 */

import 'server-only'
import { NextResponse } from 'next/server'
import { besucherDarfLesen } from '@/lib/besucher-passwort/besucher-zugang'
import { LibraryService } from '@/lib/services/library-service'
import { darfEinrichten } from '@/lib/repositories/library-prozessbegleitung'
import { einrichtenFehlertext } from '@/lib/library-access/einrichten-recht'

export type VorlagenStufe = 'lesen' | 'einrichten'

async function darfLesen(userEmail: string, libraryId: string): Promise<boolean> {
  const service = LibraryService.getInstance()
  if (await service.getLibrary(userEmail, libraryId)) return true
  const oeffentlich = await service.getPublicLibraryById(libraryId)
  if (!oeffentlich || oeffentlich.config?.publicPublishing?.isPublic !== true) return false
  return besucherDarfLesen(oeffentlich)
}

/** True, wenn die Person die Vorlagen der Library mit dieser Stufe erreicht. */
export async function hatVorlagenStufe(stufe: VorlagenStufe, userEmail: string, libraryId: string): Promise<boolean> {
  switch (stufe) {
    case 'lesen':
      return darfLesen(userEmail, libraryId)
    case 'einrichten':
      return darfEinrichten(libraryId, userEmail)
    default: {
      const unbekannt: never = stufe
      throw new Error(`Unbekannte Stufe fuer Vorlagen: ${String(unbekannt)}`)
    }
  }
}

/**
 * Fuer Route-Handler: `null`, wenn die Person darf; sonst die Antwort (403).
 * Beim Schreiben ohne Lesezugang bleibt es bei „kein Zugriff“, damit die
 * Existenz der Library nicht verraten wird.
 */
export async function vorlagenRechtAntwort(stufe: VorlagenStufe, userEmail: string, libraryId: string): Promise<NextResponse | null> {
  if (await hatVorlagenStufe(stufe, userEmail, libraryId)) return null
  if (stufe === 'einrichten' && (await darfLesen(userEmail, libraryId))) {
    return NextResponse.json(
      {
        error: einrichtenFehlertext('Vorlagen anlegen, ändern und löschen'),
        code: 'stufe_einrichten',
      },
      { status: 403 },
    )
  }
  return NextResponse.json({ error: 'Kein Zugriff auf diese Library' }, { status: 403 })
}
