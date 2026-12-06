import { describe, expect, it } from 'vitest'
import { formatiereVergleich, ergebnisZeile } from '../../../scripts/lib/datei-kennungen/bericht'
import { endungVon, normalisierePfad, pfadHash } from '../../../scripts/lib/datei-kennungen/hilfen'
import { liesMessDatei } from '../../../scripts/lib/datei-kennungen/lesen'
import { MESS_FORMAT, type Bestandteile, type MessDatei, type MessEintrag, type MessFehler } from '../../../scripts/lib/datei-kennungen/typen'
import { BEISPIELE_MAX, vergleiche } from '../../../scripts/lib/datei-kennungen/vergleichen'

const BASIS: Bestandteile = {
  nameHash: 'n1', groesse: 10, mtimeMs: 1000, ctimeMs: 2000, birthtimeMs: 500, inode: '42', kopfHash4k: 'k1',
}

function datei(pfad: string, kennung: string, teil: Partial<Bestandteile> = {}, art: 'datei' | 'ordner' = 'datei'): MessEintrag {
  return { pfadHash: pfadHash(pfad), endung: '.txt', art, kennung, bestandteile: { ...BASIS, ...teil } }
}

function messung(eintraege: MessEintrag[], fehler: MessFehler[] = [], abgeschnitten = false): MessDatei {
  return {
    format: MESS_FORMAT, label: 'x', gemessenAm: '2026-12-06T00:00:00.000Z', plattform: 'test',
    maxDateien: 100, abgeschnitten, eintraege, fehler,
  }
}

describe('vergleiche', () => {
  it('zaehlt gleiche Kennungen bei gleichem Pfad', () => {
    const v = vergleiche(messung([datei('a', 'K1'), datei('b', 'K2')]), messung([datei('a', 'K1'), datei('b', 'K2')]))
    expect(v.gleich).toBe(2)
    expect(v.andereKennung).toBe(0)
    expect(ergebnisZeile(v)).toContain('dieselbe Kennung')
  })

  it('nennt den abweichenden Bestandteil der Kennung', () => {
    const v = vergleiche(messung([datei('a', 'K1')]), messung([datei('a', 'K2', { ctimeMs: 3000, inode: '43' })]))
    expect(v.andereKennung).toBe(1)
    expect(Object.keys(v.abweichend).sort()).toEqual(['ctimeMs', 'inode'])
    expect(v.abweichend.ctimeMs.beispiele[0]).toContain('2000 / 3000')
    expect(v.ungeklaert.anzahl).toBe(0)
  })

  it('zaehlt die Erstellzeit nur zur Info, nicht als Grund der Kennung', () => {
    const v = vergleiche(messung([datei('a', 'K1')]), messung([datei('a', 'K1', { birthtimeMs: 999 })]))
    expect(v.gleich).toBe(1)
    expect(v.nurInfo.birthtimeMs.anzahl).toBe(1)
    expect(v.abweichend.birthtimeMs).toBeUndefined()
  })

  it('meldet eine Kennung ohne erklaerenden Bestandteil als ungeklaert', () => {
    const v = vergleiche(messung([datei('a', 'K1')]), messung([datei('a', 'K2')]))
    expect(v.andereKennung).toBe(1)
    expect(v.ungeklaert.anzahl).toBe(1)
  })

  it('wertet bei Ordnern nur Name, Groesse und Zeiten als Grund', () => {
    const v = vergleiche(
      messung([datei('o', 'K1', {}, 'ordner')]),
      messung([datei('o', 'K2', { inode: '99', mtimeMs: 1500 }, 'ordner')]),
    )
    expect(Object.keys(v.abweichend)).toEqual(['mtimeMs'])
    expect(v.nurInfo.inode.anzahl).toBe(1)
  })

  it('zaehlt fehlende Eintraege je Seite und begrenzt die Beispiele', () => {
    const viele = Array.from({ length: 8 }, (_, i) => datei(`l${i}`, `L${i}`, { inode: `${100 + i}` }))
    const v = vergleiche(messung([...viele, datei('a', 'K1')]), messung([datei('a', 'K1'), datei('r', 'R', { inode: '7' })]))
    expect(v.nurLinks.anzahl).toBe(8)
    expect(v.nurLinks.beispiele).toHaveLength(BEISPIELE_MAX)
    expect(v.nurRechts.anzahl).toBe(1)
  })

  it('erkennt Umzug/Umbenennen ueber Inode, Groesse und Aenderungszeit', () => {
    const v = vergleiche(messung([datei('alt', 'K1')]), messung([datei('neu', 'K2', { ctimeMs: 3000 })]))
    expect(v.umgezogen.paare).toBe(1)
    expect(v.umgezogen.andereKennung).toBe(1)
    expect(v.umgezogen.abweichend.ctimeMs.anzahl).toBe(1)
    expect(v.nurLinks.anzahl).toBe(0)
    expect(v.nurRechts.anzahl).toBe(0)
  })

  it('paart mehrdeutige Umzugsschluessel nicht', () => {
    const v = vergleiche(
      messung([datei('a1', 'K1'), datei('a2', 'K2')]),
      messung([datei('b1', 'K3')]),
    )
    expect(v.umgezogen.paare).toBe(0)
    expect(v.nurLinks.anzahl).toBe(2)
    expect(v.nurRechts.anzahl).toBe(1)
  })

  it('zaehlt Fehler je Seite und auf der Gegenseite eigens', () => {
    const fehler: MessFehler = { pfadHash: pfadHash('x'), endung: '.txt', art: 'datei', grund: 'EACCES' }
    const v = vergleiche(messung([datei('a', 'K1')], [fehler]), messung([datei('a', 'K1'), datei('x', 'KX', { inode: '5' })]))
    expect(v.fehlerLinks.anzahl).toBe(1)
    expect(v.fehlerLinks.beispiele[0]).toContain('EACCES')
    expect(v.fehlerGegenseite.anzahl).toBe(1)
    expect(v.nurRechts.anzahl).toBe(0)
    expect(ergebnisZeile(v)).toContain('Abweichungen')
  })

  it('meldet eine Art-Abweichung (Datei gegen Ordner) eigens', () => {
    const v = vergleiche(messung([datei('a', 'K1')]), messung([datei('a', 'K1', {}, 'ordner')]))
    expect(v.artVerschieden.anzahl).toBe(1)
    expect(v.gleich).toBe(0)
  })

  it('nennt eine abgeschnittene Messung unvollstaendig', () => {
    const v = vergleiche(messung([datei('a', 'K1')], [], true), messung([datei('a', 'K1')]))
    expect(ergebnisZeile(v)).toContain('unvollstaendig')
    expect(formatiereVergleich(v, 'L', 'R')).toContain('abgeschnitten')
  })
})

describe('formatiereVergleich', () => {
  it('zeigt Zaehler und Beispiele ohne Klartext-Pfade', () => {
    const v = vergleiche(messung([datei('geheim/ordner/datei.pdf', 'K1')]), messung([datei('geheim/ordner/datei.pdf', 'K2', { mtimeMs: 5 })]))
    const text = formatiereVergleich(v, 'rechner-1', 'rechner-2')
    expect(text).toContain('Andere Kennung (gleicher Pfad): 1')
    expect(text).toContain('mtimeMs: 1x')
    expect(text).not.toContain('geheim')
  })
})

describe('liesMessDatei', () => {
  const ok = JSON.stringify(messung([datei('a', 'K1')]))

  it('liest eine gueltige Messdatei', () => {
    expect(liesMessDatei(ok, 'a.json').eintraege).toHaveLength(1)
  })

  it('wirft bei kaputtem JSON, falschem Format und fehlenden Feldern', () => {
    expect(() => liesMessDatei('{', 'a.json')).toThrow(/a\.json: kein gueltiges JSON/)
    expect(() => liesMessDatei(JSON.stringify({ ...messung([]), format: 'x/9' }), 'a.json')).toThrow(/unbekanntes Format/)
    const kaputt = messung([{ ...datei('a', 'K1'), kennung: 5 as unknown as string }])
    expect(() => liesMessDatei(JSON.stringify(kaputt), 'a.json')).toThrow(/Eintrag 0/)
  })

  it('wirft bei doppeltem Pfad-Hash', () => {
    expect(() => liesMessDatei(JSON.stringify(messung([datei('a', 'K1'), datei('a', 'K2')])), 'a.json')).toThrow(/doppelt/)
  })
})

describe('hilfen', () => {
  it('bildet auf Windows und Unix denselben Pfad-Hash', () => {
    expect(normalisierePfad('a\\b\\c.txt')).toBe('a/b/c.txt')
    expect(pfadHash('a\\b\\c.txt')).toBe(pfadHash('a/b/c.txt'))
  })

  it('zeigt nur uebliche Endungen im Klartext', () => {
    expect(endungVon('Bericht.PDF')).toBe('.pdf')
    expect(endungVon('README')).toBe('')
    expect(endungVon('Name Vorname.v2 final')).toBe('(andere)')
  })
})
