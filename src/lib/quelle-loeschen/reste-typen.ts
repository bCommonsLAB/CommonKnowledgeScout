/** Formen der Liste „Reste geloeschter Dateien“, gemeinsam fuer Server und Oberflaeche (ohne Serverteile). */

export interface Rest {
  sourceId: string
  /** `null`: In der Datenbank steht kein Name mehr. */
  name: string | null
  /** Letzte Verarbeitung (ISO); `null` = nicht bekannt. */
  zuletzt: string | null
}

export type ResteListe =
  /** `sicher: false`: Der Speicher hat nicht eindeutig geantwortet; dann wird nichts angeboten. */
  | { sicher: false; grund: string }
  | {
      sicher: true
      reste: Rest[]
      /** Fehlt an ihrem Platz, aber eine gleiche Datei liegt noch im Speicher: wohl verschoben oder umbenannt. */
      vielleichtVerschoben: Array<{ name: string; ort: string }>
      /** Bewusst an eine andere Library uebergeben (Verweis-Datei liegt noch da). */
      uebergeben: number
      /** Der Speicher konnte zu diesen keine klare Auskunft geben. */
      unklar: number
    }
