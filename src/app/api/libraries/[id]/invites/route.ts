/**
 * @fileoverview Einladungen einer Library (Owner 26.12.2026).
 *
 * GET: was der Dialog VOR dem Absenden zeigt (erlaubte Rollen, wer informiert
 * wird). POST: einladen, der einzige Weg fuer alle Rollen. Rechte in
 * `einladung/recht.ts`: Owner, aktive Co-Creators, Moderation (nur Gaeste).
 *
 * @module api
 */

import { NextRequest } from 'next/server'
import { ladeEin, pruefeEinladungsEingabe } from '@/lib/library-access/einladung/einladen'
import { alsVorschau, informierterKreis } from '@/lib/library-access/einladung/kreis'
import { kannFeldpflegeVergeben, verlangeEinladeRecht } from '@/lib/library-access/einladung/recht'
import { mitAnmeldung } from '@/lib/library-access/einladung/route-hilfe'

type Kontext = { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, { params }: Kontext) {
  const { id: libraryId } = await params
  return mitAnmeldung('Die Liste der Informierten laden', async (person) => {
    const recht = await verlangeEinladeRecht(libraryId, person.email)
    return alsVorschau(await informierterKreis(libraryId, person.email), recht, await kannFeldpflegeVergeben(libraryId, recht))
  })
}

/** Body: `{ personen: [{ email, name? }], rolle, stand, nachricht?, feldpflege? }`; Ergebnis je Person. `stand` aus GET. 409 mit `vorschau`, wenn sich der Kreis geaendert hat. */
export async function POST(request: NextRequest, { params }: Kontext) {
  const { id: libraryId } = await params
  return mitAnmeldung('Das Einladen', async (einladend) => {
    // Erst das Recht: Fremde erfahren nichts ueber Eingaben oder Bestand.
    await verlangeEinladeRecht(libraryId, einladend.email)
    return ladeEin({ libraryId, einladend, eingabe: pruefeEinladungsEingabe(await request.json().catch(() => null)) })
  })
}
