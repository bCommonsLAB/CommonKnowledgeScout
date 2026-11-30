"use client"

/**
 * Kopf der Datenhaltung auf der Konto-Seite „Kosten" (Welle K6, Figma A):
 * Betrag des Monats aus den Belegen mit dem Weg zu den Belegen, Stand des
 * Schnappschusses und der Knopf „Schnappschuss jetzt nehmen" (nur im
 * laufenden Monat — einen vergangenen kann man nicht nachmessen).
 */

import Link from "next/link"
import { Button } from "@ks/ui"
import { datumText, zahl } from "@/lib/verbrauch/admin-darstellung"
import { monatsBetragText } from "@/lib/verbrauch/admin-datenhaltung"
import type { DatenhaltungMonat as Monat } from "@/types/admin-datenhaltung"
import { useSchnappschussNehmen } from "./use-kosten"

const AUSLOESER: Record<NonNullable<Monat["schnappschuss"]>["ausloeser"], string> = {
  automatisch: "automatisch",
  admin: "von Hand",
}

export function DatenhaltungMonat({ daten, monatName, laufend }: { daten: Monat; monatName: string; laufend: boolean }) {
  const nehmen = useSchnappschussNehmen()
  const s = daten.schnappschuss
  return (
    <div className="space-y-2 rounded-md border p-4 text-sm">
      <p>
        <span className="font-medium">{monatsBetragText(daten, monatName)}</span>
        {" · "}
        <Link href={`/settings/account/kosten/belege?month=${daten.monat}`} className="underline hover:no-underline">Belege ansehen →</Link>
      </p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-muted-foreground">
        <span>
          {s
            ? `Schnappschuss der Größen vom ${datumText(s.genommenAm)} (${AUSLOESER[s.ausloeser]}).`
            : laufend
              ? "Für diesen Monat gibt es noch keinen Schnappschuss der Größen — ohne ihn wird nichts verteilt."
              : "Für diesen Monat gibt es keinen Schnappschuss der Größen. Er lässt sich nicht nachmessen; der Monat bleibt unverteilt."}
        </span>
        {laufend && (
          <Button type="button" variant="outline" size="sm" disabled={nehmen.isPending} onClick={() => nehmen.mutate()}>
            {nehmen.isPending ? "Misst…" : s ? "Schnappschuss neu nehmen" : "Schnappschuss jetzt nehmen"}
          </Button>
        )}
      </div>
      {nehmen.isError && <p className="text-destructive" role="alert">Schnappschuss gescheitert: {nehmen.error.message}</p>}
      {s && s.unvollstaendig && (
        <div className="space-y-1 text-destructive" role="alert">
          <p>
            Der Schnappschuss ist unvollständig ({zahl(s.versuche)}. Versuch): {zahl(s.fehler.length)} Sammlungen waren nicht lesbar.
            Aus ihm wird nicht verteilt — eine fehlende Sammlung zählte sonst still als 0 Bytes.
            {laufend ? " Bitte neu nehmen." : " Der Monat bleibt unverteilt; er lässt sich nicht nachmessen."}
          </p>
          <ul className="list-disc pl-5 text-xs">
            {s.fehler.map((f) => <li key={f.name}>{f.name}: {f.grund}</li>)}
          </ul>
        </div>
      )}
      {s && s.mehrfachBeansprucht > 0 && (
        <p className="text-destructive">{zahl(s.mehrfachBeansprucht)} Sammlungen lassen sich nicht eindeutig einer Library zuordnen (von mehreren genannt oder gleiches Namensende); sie stehen unter „verwaist“.</p>
      )}
    </div>
  )
}
