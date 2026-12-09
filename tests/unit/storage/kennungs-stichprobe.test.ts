/**
 * Welle H3b, Baustein 3: Kennungspruefung per Stichprobe. Die Pfad-Kennung
 * ist an einer Stelle gebildet; die Pruefung findet gleich, abweichend
 * (Unicode-Normalform, Gross-/Kleinschreibung), fehlend und ohne Pfad und
 * gibt nur `gleich` und `leer` fuer genau diesen Ordner frei.
 */
import { describe, expect, it } from 'vitest'
import { kennungAusRelativemPfad, relativerPfadAusKennung } from '@/lib/storage/pfad-kennung'
import { pruefeKennungen, pruefungGibtFrei, waehleStichprobe, type OrdnerLesen } from '@/lib/storage/kennungs-stichprobe'

const k = kennungAusRelativemPfad

/**
 * Ordnerbaum im Speicher: Ordner sind Objekte, Dateien `true`. Der Produktivcode
 * baut Pfade mit `path.join`; unter Windows kommen sie mit Backslashes
 * (`\nas\Vortraege`). Die Attrappe trennt darum an beiden Trennern, wie `fs.readdir`.
 */
type Baum = { [name: string]: Baum | true }
function leserAus(wurzel: string, baum: Baum): OrdnerLesen {
  const teileVon = (pfad: string) => pfad.split(/[\\/]/).filter(Boolean)
  const wurzelTeile = teileVon(wurzel)
  return async (ordner) => {
    const teile = teileVon(ordner)
    if (wurzelTeile.some((t, i) => teile[i] !== t)) return null
    let knoten: Baum | true = baum
    for (const teil of teile.slice(wurzelTeile.length)) {
      if (knoten === true || !(teil in knoten)) return null
      knoten = knoten[teil]
    }
    return knoten === true ? null : Object.keys(knoten)
  }
}

const BAUM: Baum = { Vortraege: { 'Müller.pdf': true, 'a.mp3': true }, 'Notiz.md': true, Ordner: {} }

describe('Pfad-Kennung', () => {
  it('hin und zurueck gleich; root, Hash und Twin-Kennung haben keinen Pfad', () => {
    expect(relativerPfadAusKennung(k('Vortraege/a.mp3'))).toBe('Vortraege/a.mp3')
    expect(k('')).toBe('root')
    expect(relativerPfadAusKennung('root')).toBeNull()
    expect(relativerPfadAusKennung('Xk3_aB-cdEfGhIjKlMnOpQr')).toBeNull()
    expect(relativerPfadAusKennung('mongo-shadow-twin:abc')).toBeNull()
    expect(relativerPfadAusKennung(k('../geheim'))).toBeNull()
  })
})

describe('Stichprobe', () => {
  const lesen = leserAus('/nas', BAUM)

  it('gleich: alle Namen gleich, Ziel ist eine Datei', async () => {
    const p = await pruefeKennungen('/nas', [k('Vortraege/Müller.pdf'), k('Notiz.md')], lesen)
    expect(p).toMatchObject({ ergebnis: 'gleich', pfad: '/nas', zahlen: { stichprobe: 2, gleich: 2 } })
    expect(pruefungGibtFrei(p, '/nas')).toBe(true)
    expect(pruefungGibtFrei(p, '/anderer')).toBe(false)
  })

  it('abweichend: anderer Unicode oder andere Schreibweise sperrt, auch wenn andere gleich sind', async () => {
    const nfd = k('Vortraege/Müller.pdf'.normalize('NFD'))
    const p = await pruefeKennungen('/nas', [k('Notiz.md'), nfd, k('vortraege/a.mp3')], lesen)
    expect(p.zahlen).toMatchObject({ gleich: 1, abweichend: 2 })
    expect(p.ergebnis).toBe('abweichend')
    expect(p.meldung).toMatch(/anders als die Web-Instanz.*nichts geschrieben/)
    expect(pruefungGibtFrei(p, '/nas')).toBe(false)
  })

  it('nicht gefunden: falscher Ordner sperrt; ein Ordner ist keine Datei', async () => {
    const p = await pruefeKennungen('/nas', [k('Anderes/x.pdf'), k('Ordner')], lesen)
    expect(p).toMatchObject({ ergebnis: 'nicht-gefunden', zahlen: { fehlend: 2 } })
    expect(p.meldung).toMatch(/richtige Ordner/)
  })

  it('nicht pruefbar: nur Kennungen ohne Pfad sperren', async () => {
    const p = await pruefeKennungen('/nas', ['Xk3_aB-cdEfGhIjKlMnOpQr', 'mongo-shadow-twin:1'], lesen)
    expect(p).toMatchObject({ ergebnis: 'nicht-pruefbar', zahlen: { ohnePfad: 2 } })
    expect(pruefungGibtFrei(p, '/nas')).toBe(false)
  })

  it('leer: kein Dokument im Index gibt frei, mit Hinweis auf die naechste Pruefung', async () => {
    const p = await pruefeKennungen('/nas', [], lesen)
    expect(p.ergebnis).toBe('leer')
    expect(pruefungGibtFrei(p, '/nas')).toBe(true)
  })

  it('ohne Pruefung ist nichts frei; die Auswahl verteilt sich ueber den Index', () => {
    expect(pruefungGibtFrei(undefined, '/nas')).toBe(false)
    const auswahl = waehleStichprobe(Array.from({ length: 100 }, (_, i) => i), 5)
    expect(auswahl).toEqual([0, 20, 40, 60, 80])
  })
})
