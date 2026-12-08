/**
 * @fileoverview Einstellungen → Verbindung → Web-Instanz (Welle O4).
 *
 * Nur in einer Instanz mit der Faehigkeit `webInstanzVerbinden` (Desktop-App)
 * in Navigation und Uebersicht sichtbar. Der Bereich laedt erst hier, nicht
 * mit der App.
 */
import { VerbindungBereich } from "@/components/settings/verbindung/verbindung-bereich"

export default function VerbindungSeite() {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">Web-Instanz</h3>
        <p className="text-sm text-muted-foreground">
          Diese App arbeitet lokal. Zusätzlich kann sie sich mit einer Web-Instanz verbinden, an der du mitarbeitest.
          Dann siehst du hier auch die Bibliotheken, die dort für dich freigegeben sind. Die Bibliotheken auf diesem
          Gerät bleiben, wie sie sind.
        </p>
      </div>
      <VerbindungBereich />
    </div>
  )
}
