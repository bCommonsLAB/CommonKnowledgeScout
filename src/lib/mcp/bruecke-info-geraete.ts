/**
 * @fileoverview Geraete der Person fuer `bruecke_info` (Welle H6, B6).
 *
 * Nennt je verbundenem Geraet Name, Kennung, ob es online ist, den letzten
 * Kontakt und die Buero-Libraries, fuer die es beim letzten Abholen einen
 * gepruefen Ordner gemeldet hat. Scheitert das Lesen, steht der Fehler im
 * Feld, statt einer leeren Liste (kein stilles „keine Geraete“).
 */
import 'server-only'
import { LibraryService } from '@/lib/services/library-service'
import { geraeteDerPerson } from './geraete-wahl'
import { GERAETE_WERKZEUGE } from './geraete-werkzeuge'

export interface GeraeteInfo {
  geraete?: Array<{
    name: string
    kennung: string
    online: boolean
    letzterKontakt: string | null
    libraries: Array<{ id: string; name: string | null }>
  }>
  fehler?: string
  werkzeugeAufDemGeraet: string[]
  hinweis: string
}

export async function geraeteFuerInfo(userEmail: string): Promise<GeraeteInfo> {
  const basis = {
    werkzeugeAufDemGeraet: [...GERAETE_WERKZEUGE.keys()],
    hinweis:
      'Bei Büro-Libraries (Dateien bei den Helfern) laufen diese Werkzeuge auf einem verbundenen Gerät; ' +
      'die Antwort nennt es in ausgefuehrtAuf. Sind mehrere Geräte online, mit dem Parameter geraet wählen.',
  }
  try {
    const geraete = await geraeteDerPerson(userEmail)
    const namen = new Map((await LibraryService.getInstance().getUserLibraries(userEmail)).map((l) => [l.id, l.label]))
    return {
      ...basis,
      geraete: geraete.map((g) => ({
        name: g.geraetName,
        kennung: g.kennung,
        online: g.online,
        letzterKontakt: g.letzterKontakt ? g.letzterKontakt.toISOString() : null,
        libraries: g.libraries.map((id) => ({ id, name: namen.get(id) ?? null })),
      })),
    }
  } catch (error) {
    return { ...basis, fehler: `Geräte nicht lesbar: ${error instanceof Error ? error.message : String(error)}` }
  }
}
