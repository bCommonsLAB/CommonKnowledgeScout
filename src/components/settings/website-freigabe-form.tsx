"use client"

/**
 * „Website freigeben“ (Teil B, 25.12.2026): Adresse, Website an, ueber den Link
 * sichtbar. Fuer Owner und Co-Creators ueber `/api/libraries/[id]/website-freigabe`;
 * jeder Schalter speichert sofort. Was wer darf, entscheidet der Server.
 */

import * as React from "react"
import { Alert, AlertDescription, Button, Input, Label, Switch } from "@ks/ui"
import type { WebsiteFreigabeEingabe, WebsiteFreigabeStand } from "@/lib/library-access/website-freigabe"

async function ruf(libraryId: string, eingabe?: WebsiteFreigabeEingabe): Promise<WebsiteFreigabeStand> {
  const antwort = await fetch(`/api/libraries/${encodeURIComponent(libraryId)}/website-freigabe`, eingabe
    ? { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(eingabe) }
    : undefined)
  const inhalt: unknown = await antwort.json().catch(() => null)
  if (!antwort.ok) {
    const grund = (inhalt as { error?: unknown } | null)?.error
    throw new Error(typeof grund === "string" ? grund : `Fehler ${antwort.status}`)
  }
  return inhalt as WebsiteFreigabeStand
}

function Schalter({ id, titel, text, an, gesperrt, onWechsel }: {
  id: string; titel: string; text: string; an: boolean; gesperrt: boolean; onWechsel: (an: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border p-4">
      <div className="space-y-0.5">
        <Label htmlFor={id} className="text-base">{titel}</Label>
        <p className="text-sm text-muted-foreground">{text}</p>
      </div>
      <Switch id={id} checked={an} disabled={gesperrt} onCheckedChange={onWechsel} />
    </div>
  )
}

export function WebsiteFreigabeForm({ libraryId }: { libraryId: string }) {
  const [stand, setStand] = React.useState<WebsiteFreigabeStand | null>(null)
  const [adresse, setAdresse] = React.useState("")
  const [fehler, setFehler] = React.useState<string | null>(null)
  const [laeuft, setLaeuft] = React.useState(true)

  const tun = React.useCallback(async (eingabe?: WebsiteFreigabeEingabe) => {
    setLaeuft(true)
    setFehler(null)
    try {
      const neu = await ruf(libraryId, eingabe)
      setStand(neu)
      setAdresse(neu.slugName ?? "")
    } catch (error) {
      setFehler(error instanceof Error ? error.message : String(error))
    } finally {
      setLaeuft(false)
    }
  }, [libraryId])

  React.useEffect(() => { void tun() }, [tun])

  const meldung = fehler ? <Alert variant="destructive"><AlertDescription>{fehler}</AlertDescription></Alert> : null
  if (!stand) return meldung ?? <p className="text-sm text-muted-foreground">Lädt …</p>
  const pfad = stand.slugName ? `/explore/${encodeURIComponent(stand.slugName)}` : null

  return (
    <div className="max-w-2xl space-y-4">
      {meldung}
      <div className="space-y-2 rounded-lg border p-4">
        <Label htmlFor="website-adresse" className="text-base">Adresse</Label>
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">/explore/</span>
          <Input id="website-adresse" value={adresse} disabled={laeuft || !stand.darfAdresse} onChange={(e) => setAdresse(e.target.value)} />
          {stand.darfAdresse && (
            <Button size="sm" disabled={laeuft || !adresse.trim() || adresse.trim() === stand.slugName} onClick={() => void tun({ slugName: adresse.trim() })}>
              Festlegen
            </Button>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          {stand.darfAdresse
            ? "Kleinbuchstaben, Zahlen und Bindestriche, ab 3 Zeichen. Danach ändert sie nur noch der Owner."
            : "Die Adresse steht fest. Ändern kann sie nur der Owner."}
        </p>
      </div>
      <Schalter
        id="website-an" titel="Website anzeigen" an={stand.siteEnabled} gesperrt={laeuft || !stand.slugName}
        text="Unter der Adresse erscheint die Website statt der Galerie." onWechsel={(an) => void tun({ siteEnabled: an })}
      />
      {!stand.isPublic && (
        <Schalter
          id="website-link" titel="Auch für Personen ohne Zugang" an={stand.siteLinkVisible} gesperrt={laeuft || !stand.siteEnabled}
          text="Wer den Link kennt, sieht die offenen Abschnitte, ohne Konto. Statt geschützter Abschnitte steht dort „Zugang anfragen“."
          onWechsel={(an) => void tun({ siteLinkVisible: an })}
        />
      )}
      <p className="text-sm">{stand.isPublic ? "Dieser Raum ist öffentlich. Ist die Website an, sehen alle ihre offenen Abschnitte." : stand.wirkung}</p>
      {pfad && stand.siteEnabled && (
        <p className="flex flex-wrap gap-4 text-sm">
          <a className="underline" href={pfad} target="_blank" rel="noopener noreferrer">Website öffnen</a>
          <a className="underline" href={`${pfad}?ansicht=fremde`} target="_blank" rel="noopener noreferrer">So sehen es Fremde</a>
        </p>
      )}
    </div>
  )
}
