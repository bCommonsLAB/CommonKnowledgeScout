/**
 * @fileoverview Seite `/geraet-verbinden/fertig` (Welle O4).
 *
 * Ziel der Weiterleitung nach der Bestaetigung. Die Desktop-App faengt diese
 * Adresse ab und schliesst das Fenster; die Seite selbst zeigt nur einen
 * Hinweis fuer den Fall, dass jemand sie im Browser oeffnet. Der Code in der
 * Adresse nuetzt ohne das Pruefwort der App nichts.
 */
export default function GeraetVerbindenFertigSeite() {
  return (
    <main className="mx-auto max-w-md p-6 space-y-2">
      <h1 className="text-lg font-medium">Fertig</h1>
      <p className="text-sm text-muted-foreground">
        Die Desktop-App übernimmt die Verbindung. Dieses Fenster kann geschlossen werden.
      </p>
    </main>
  )
}
