/**
 * @fileoverview Hinweise in den Einstellungen fuer Co-Creators (Vorhaben 5, BR6).
 *
 * `GeteiltHinweis`: Banner oben — ohne Zusatz „Einstellungen liegen beim
 * Owner“, mit Zusatz Prozessbegleitung „du haeltst den Rahmen“.
 * `OwnerSeiteGesperrt`: statt einer Gastgeben-Seite ein Satz, wer das macht.
 * Die Rolle kommt vom Server (`accessRole`, `prozessbegleitung`), nie aus
 * dem Speichertyp.
 */

"use client"

import Link from "next/link"
import { Info, Lock } from "lucide-react"
import { mitgestaltenGroup } from "./settings-nav-gruppen"

export function GeteiltHinweis({ begleitet }: { begleitet: boolean }) {
  return (
    <div className="bg-blue-50 dark:bg-blue-950/30 border-b border-blue-200 dark:border-blue-800 px-6 py-4">
      <div className="flex items-start gap-3 max-w-3xl">
        <Info className="h-5 w-5 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
        <div>
          <p className="text-sm font-medium text-blue-900 dark:text-blue-100">
            {begleitet ? "Geteilte Bibliothek · Prozessbegleitung" : "Geteilte Bibliothek"}
          </p>
          <p className="text-sm text-blue-700 dark:text-blue-300 mt-1">
            {begleitet
              ? "Du redest mit und hältst zusätzlich den Rahmen: Themen (Facetten), Regeln für den Chat, Vorlagen und die Suche. Dazu gibst du die Website frei und entscheidest über Zugriffsanfragen. Alles Übrige macht die Gastgeberin (Owner)."
              : "Diese Bibliothek wird von einem anderen Benutzer verwaltet. Sie arbeiten im Archiv, in Explore und Story mit, geben die Website frei und entscheiden über Zugriffsanfragen. Alle anderen Einstellungen ändert der Owner."}
          </p>
          <p className="mt-2 flex flex-wrap gap-4 text-sm">
            {mitgestaltenGroup.items.map((i) => (
              <Link key={i.href} href={i.href} className="font-medium text-blue-900 underline dark:text-blue-100">{i.title}</Link>
            ))}
          </p>
        </div>
      </div>
    </div>
  )
}

export function OwnerSeiteGesperrt() {
  return (
    <div className="flex items-start gap-3 rounded-md border p-4 max-w-2xl">
      <Lock className="h-5 w-5 text-muted-foreground mt-0.5 shrink-0" />
      <div className="space-y-1">
        <p className="text-sm font-medium">Das macht die Gastgeberin (Owner).</p>
        <p className="text-sm text-muted-foreground">
          Diese Seite gehört zum Gastgeben: Speicher, Zugänge, Adresse, Personen und Veröffentlichen.
          Als Prozessbegleitung pflegst du Themen, Regeln, Vorlagen und die Suche — links in der Navigation.
        </p>
      </div>
    </div>
  )
}
