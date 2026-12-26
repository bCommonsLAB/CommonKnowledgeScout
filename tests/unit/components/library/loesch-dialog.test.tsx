// @vitest-environment jsdom

/** Loesch-Dialog: fragt nur bei weiteren Spuren, nichts ist angehakt, das Ergebnis nennt Weg, Geblieben und Fehler. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LoeschDialog, type LoeschAuftrag } from '@/components/library/file-list/loesch-dialog'
import { ausserhalbSaetze, fasseZusammen } from '@/components/library/file-list/loesch-texte'
import { loescheEintraege, type LoeschAntwort } from '@/components/library/file-list/quelle-loeschen-request'
import type { SpurenVorschau } from '@/lib/quelle-loeschen/spuren-arten'

const vorschau = (ueber: Partial<SpurenVorschau> = {}): SpurenVorschau => ({
  dateien: 1, selbstverstaendlich: { twins: 1, indexEintraege: 1, auftraege: 2 }, weitere: [{ art: 'antworten', anzahl: 2 }, { art: 'kommentare', anzahl: 1 }],
  nichtPruefbar: [], sammeldateien: [{ name: 'Sammlung.md', ort: '/Ordner/Sammlung.md' }], hinweise: [], papierkorb: { vorhanden: true, tage: 93 }, gesperrt: null, ...ueber,
})
const antwort = (ueber: Partial<LoeschAntwort> = {}): LoeschAntwort => ({ name: 'a.pdf', uebrig: [], mitgeloescht: [], geblieben: [], nichtPruefbar: [], hinweise: [], ...ueber })
const zeige = (v: SpurenVorschau, antworten = [antwort()]) => {
  const loesche = vi.fn<LoeschAuftrag['loesche']>(async () => antworten)
  const zu = vi.fn()
  render(<LoeschDialog auftrag={{ was: '„a.pdf“', pruefe: AUFRUF(v), loesche }} onSchliessen={zu} />)
  return { loesche, zu }
}
const AUFRUF = (v: SpurenVorschau) => async () => v

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('LoeschDialog', () => {
  it('nichts ist angehakt; ohne Haken geht keine Art mit', async () => {
    const { loesche, zu } = zeige(vorschau(), [antwort({ geblieben: [{ art: 'antworten', anzahl: 2 }] })])
    expect(await screen.findByText(/2 gespeicherte Antworten verwenden diese Datei\. Mitlöschen\?/)).toBeTruthy()
    expect(screen.getByText(/fehlen dann auch im Verlauf der Fragenden/)).toBeTruthy()
    expect(screen.getByText(/Sammlung\.md \(\/Ordner\/Sammlung\.md\)/)).toBeTruthy()
    expect(screen.getAllByRole('checkbox').map((c) => c.getAttribute('aria-checked'))).toEqual(['false', 'false'])
    await userEvent.click(screen.getByRole('button', { name: 'Löschen' }))
    expect(loesche).toHaveBeenCalledWith([])
    expect(await screen.findByText(/2 gespeicherte Antworten: nicht ausgewählt/)).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Schließen' }))
    expect(zu).toHaveBeenCalledWith(true)
  })

  it('mit Haken geht genau diese Art mit; Abbrechen loescht nichts', async () => {
    const erster = zeige(vorschau())
    await userEvent.click(await screen.findByRole('checkbox', { name: /Kommentar/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Mit Auswahl löschen' }))
    expect(erster.loesche).toHaveBeenCalledWith(['kommentare'])
    cleanup()
    const zweiter = zeige(vorschau())
    await userEvent.click(await screen.findByRole('button', { name: 'Abbrechen' }))
    expect(zweiter.zu).toHaveBeenCalledWith(false)
    expect(zweiter.loesche).not.toHaveBeenCalled()
  })

  it('keine weiteren Spuren: keine Frage. Nicht pruefbar: genannt. Gesperrt: kein Knopf zum Loeschen', async () => {
    zeige(vorschau({ weitere: [] }))
    expect(await screen.findByText('Weitere Spuren wurden nicht gefunden.')).toBeTruthy()
    expect(screen.queryByRole('checkbox')).toBeNull()
    cleanup()
    zeige(vorschau({ weitere: [], nichtPruefbar: [{ art: 'antworten', grund: 'Datenbank weg' }] }))
    expect(await screen.findByText(/gespeicherte Antworten: Datenbank weg/)).toBeTruthy()
    expect(screen.queryByText('Weitere Spuren wurden nicht gefunden.')).toBeNull()
    cleanup()
    zeige(vorschau({ gesperrt: 'Es läuft noch eine Verarbeitung.' }))
    expect(await screen.findByText('Es läuft noch eine Verarbeitung.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Löschen' })).toBeNull()
  })
})

describe('Meldung nach dem Loeschen', () => {
  it('Teilfehler stehen im Titel und einzeln', () => {
    const z = fasseZusammen([antwort({ uebrig: [{ was: 'medien', grund: 'Ablage weg' }], mitgeloescht: [{ art: 'sterne', anzahl: 1 }] }), antwort({ name: 'b.pdf', fehler: '„b.pdf“ wurde nicht gelöscht: gesperrt' })])
    expect(z).toMatchObject({ titel: 'Gelöscht, aber nicht alles', vollstaendig: false, weg: ['„a.pdf“ (bis auf das oben Genannte)', '1 Stern'] })
    expect(z.fehler).toEqual(['„b.pdf“ wurde nicht gelöscht: gesperrt', 'Bilder und Medien zu „a.pdf“: Ablage weg'])
    expect(fasseZusammen([antwort({ fehler: 'x' })]).titel).toBe('Nicht gelöscht')
  })

  it('nennt immer, was nicht pruefbar ist', () => {
    expect(ausserhalbSaetze({ vorhanden: true, tage: 93 }, false).join(' ')).toMatch(/Papierkorb des Speichers \(93 Tage\).*Zwischenspeicher/)
    expect(ausserhalbSaetze({ vorhanden: false, tage: null }, false)[0]).toMatch(/keinen Papierkorb/)
    expect(ausserhalbSaetze(null, true)[0]).toMatch(/kann noch im Papierkorb/)
  })

  it('Begleitdateien bleiben, wenn die Quelle bleibt; ohne Antwort heisst es „nicht sicher“', async () => {
    const ziele = [{ id: 'q1', name: 'a.pdf' }, { id: 'q2', name: 'a.md' }]
    const holen = vi.fn(async () => new Response(JSON.stringify({ error: 'gesperrt' }), { status: 500 }))
    vi.stubGlobal('fetch', holen)
    expect((await loescheEintraege('lib', ziele, [], true)).map((a) => a.fehler)).toEqual(['„a.pdf“ wurde nicht gelöscht: gesperrt'])
    expect(await loescheEintraege('lib', ziele, [], false)).toHaveLength(2)
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Netz weg') }))
    await waitFor(async () => expect((await loescheEintraege('lib', ziele, [], true))[0].fehler).toMatch(/nicht sicher/))
  })
})
