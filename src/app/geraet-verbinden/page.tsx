/**
 * @fileoverview Seite `/geraet-verbinden` der Web-Instanz (Welle O4).
 *
 * Die Desktop-App oeffnet sie in einem eigenen Fenster. Die Middleware
 * verlangt die Anmeldung; danach bestaetigt die Person, dass dieses Geraet
 * fuer sie handeln darf. Die Parameter kommen von der App: `name`
 * (Geraetename), `challenge` (Pruefsumme des Pruefworts), `zustand`.
 */
import { GeraetVerbindenBestaetigen } from '@/components/geraete/geraet-verbinden-bestaetigen'

interface SeitenProps {
  searchParams: Promise<{ name?: string; challenge?: string; zustand?: string }>
}

export default async function GeraetVerbindenSeite({ searchParams }: SeitenProps) {
  const { name, challenge, zustand } = await searchParams
  return (
    <main className="mx-auto max-w-md p-6">
      <GeraetVerbindenBestaetigen geraetName={name ?? ''} challenge={challenge ?? ''} zustand={zustand ?? ''} />
    </main>
  )
}
