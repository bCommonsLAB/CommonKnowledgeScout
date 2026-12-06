'use client'

/**
 * Verbrauchsseite der aktiven Library im Archiv: `/library/verbrauch`.
 *
 * Owner 04.12.2026: „Verbrauch" steht fuer JEDE Library im Menue, nicht nur
 * fuer oeffentliche. Die oeffentliche Seite `/explore/<slug>/verbrauch` findet
 * ihre Library ueber das Kuerzel und die oeffentliche Schnittstelle — das geht
 * bei einer nicht oeffentlichen Library nicht. Hier kommt die Library deshalb
 * aus dem Atom (aktive Library); die Zahlen liefern dieselben Routen
 * `/api/chat/<libraryId>/verbrauch*`, die angemeldeten Mitgliedern auch
 * nicht oeffentliche Libraries zeigen.
 *
 * Nur der Montagepunkt — die Ansicht liegt in `components/library/verbrauch`.
 */

import { Suspense } from 'react'
import Link from 'next/link'
import { useActiveLibraryId, useLibraries } from '@ks/shell/react'
import { VerbrauchAnsicht } from '@/components/library/verbrauch/verbrauch-ansicht'

export default function LibraryVerbrauchPage() {
  const activeLibraryId = useActiveLibraryId()
  const libraries = useLibraries()
  const activeLibrary = libraries.find((library) => library.id === activeLibraryId)

  // Leere Liste = der Bootstrap laedt noch; er setzt Liste und Auswahl in
  // EINEM Schritt. Erst danach heisst eine leere Auswahl wirklich „keine".
  // (Wer keine Library hat, sieht den Menuepunkt nicht: Creator ohne Library
  // leitet der Bootstrap nach /start, alle anderen haben ihn nicht im Menue.)
  if (libraries.length === 0) {
    return <p className="p-6 text-sm text-muted-foreground">Libraries werden geladen …</p>
  }

  if (!activeLibraryId) {
    return (
      <p className="p-6 text-sm text-muted-foreground">
        Keine Library ausgewählt. Bitte zuerst im{' '}
        <Link href="/library" className="underline">
          Archiv
        </Link>{' '}
        eine Library öffnen.
      </p>
    )
  }

  if (!activeLibrary) {
    return (
      <p className="p-6 text-sm text-muted-foreground">
        Die ausgewählte Library ist nicht in deiner Liste. Bitte im Archiv eine Library wählen.
      </p>
    )
  }

  return (
    // Der Archiv-Rahmen begrenzt die Hoehe; die Seite rollt in sich.
    <div className="h-full overflow-y-auto">
      <Suspense fallback={null}>
        <VerbrauchAnsicht
          quelle={{ art: 'library', libraryId: activeLibrary.id, label: activeLibrary.label }}
        />
      </Suspense>
    </div>
  )
}
