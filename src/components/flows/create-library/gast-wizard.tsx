"use client"

/** Gast-Library anlegen (ADR 0017): Name, Inhalt und was man vorher wissen sollte. Den Ordner legt der Server an. */

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useMutation } from "@tanstack/react-query"
import { Alert, AlertDescription, Button, DialogDescription, DialogFooter, DialogHeader, DialogTitle, toast } from "@ks/ui"
import { rufe } from "@/components/einladung/anfrage"
import { LEERE_ANTWORTEN, type WizardAntworten } from "@/lib/library-setup/wizard-antworten"
import type { GastgeberAngebot, GastLibraryAngelegt, GastLibraryEingabe } from "@/types/gast-library"
import { SchrittGrundlagen } from "./schritt-grundlagen"
import { gastgeberName } from "./speicher-wahl"
import { useLibraryUebernehmen } from "./use-library-uebernehmen"

interface Props {
  gastgeber: GastgeberAngebot
  onZurueck: () => void
  onCreated?: (libraryId: string) => void
}

export function GastWizard({ gastgeber, onZurueck, onCreated }: Props) {
  const router = useRouter()
  const uebernehmen = useLibraryUebernehmen()
  const [antworten, setAntworten] = useState<WizardAntworten>(LEERE_ANTWORTEN)
  const bei = gastgeberName(gastgeber)
  const person = gastgeber.name ?? "Diese Person"
  const name = antworten.name.trim()
  const anlegen = useMutation({
    mutationFn: () => rufe<GastLibraryAngelegt>("/api/account/gast-libraries", "POST", { gastgeber: gastgeber.kennung, name, inhaltstyp: antworten.inhaltstyp } satisfies GastLibraryEingabe),
    onSuccess: ({ library }) => {
      uebernehmen(library)
      toast({ title: "Library angelegt", description: `„${library.label}“ gehört dir. ${person} wird informiert.` })
      onCreated?.(library.id)
      router.push("/library")
    },
  })
  return (
    <>
      <DialogHeader>
        <DialogTitle>Neue Library als Gast bei {bei}</DialogTitle>
        <DialogDescription>Die Library gehört dir. Die Dateien liegen im Speicher von {bei}.</DialogDescription>
      </DialogHeader>
      <div className="max-h-[60vh] space-y-5 overflow-y-auto pr-1">
        <SchrittGrundlagen antworten={antworten} setze={(patch) => setAntworten((alt) => ({ ...alt, ...patch }))} libraries={[]} />
        <Alert>
          <AlertDescription className="space-y-2 text-[15px]">
            <p className="font-medium">Gut zu wissen</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>{person} kann deine Dateien sehen, ändern und löschen.</li>
              <li>Im Speicher steht bei deinen Dateien der Name von {bei}. In KnowledgeScout steht dein Name.</li>
              <li>{person} erfährt, wenn du die Library anlegst, sie veröffentlichst, dort andere einlädst oder sie löschst.</li>
              <li>{person} kann den Zugang beenden. Dann kommst du hier nicht mehr an die Dateien. Hebe Wichtiges auch woanders auf.</li>
            </ul>
          </AlertDescription>
        </Alert>
      </div>
      {anlegen.error ? <p role="alert" className="text-[15px] text-destructive">{anlegen.error.message}</p> : null}
      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" disabled={anlegen.isPending} onClick={onZurueck}>Zurück</Button>
        <Button type="button" className="h-auto min-h-10 whitespace-normal" disabled={!name || !antworten.inhaltstyp || anlegen.isPending} onClick={() => anlegen.mutate()}>
          {anlegen.isPending ? "Wird angelegt …" : `Library anlegen und ${gastgeber.name ?? "Bescheid geben"}${gastgeber.name ? " informieren" : ""}`}
        </Button>
      </DialogFooter>
    </>
  )
}
