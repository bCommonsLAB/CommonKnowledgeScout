// @vitest-environment jsdom
/**
 * Der Browser laedt nur die aktive Sprache (Welle L1, Analyse
 * `docs/analysis/ladezeiten-und-nachladen.md`): Bisher steckten alle fuenf
 * Woerterbuecher im Code, den jede Seite zuerst laedt.
 *
 * Geprueft wird: das Nachladen selbst, der Wechsel der Sprache zur Laufzeit
 * (alte Texte bleiben stehen, bis die neuen da sind), und per Waechter, dass
 * kein Browser-Code wieder alle Woerterbuecher fest einbindet.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'jotai'
import { LocaleGate, useApplyLocale, useTranslation } from '@ks/i18n/react'
import {
  geladeneSprachen, ladeWoerterbuch, leereWoerterbuecherFuerTests, uebersetze, woerterbuchGeladen,
} from '../../../packages/i18n/src/woerterbuch'

const WURZEL = join(__dirname, '..', '..', '..')

function setzeSprachCookie(sprache: string): void {
  document.cookie = `locale=${sprache}; path=/`
}

beforeEach(() => {
  leereWoerterbuecherFuerTests()
  window.history.replaceState(null, '', '/')
  setzeSprachCookie('de')
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('Woerterbuecher nachladen', () => {
  it('Deutsch allein: genau ein Woerterbuch', async () => {
    await ladeWoerterbuch('de')
    expect(geladeneSprachen()).toEqual(['de'])
    expect(uebersetze('de', 'common.save')).toBe('Speichern')
  })

  it('eine andere Sprache bringt nur sich und Deutsch als Rueckfall mit', async () => {
    await ladeWoerterbuch('it')
    expect(geladeneSprachen()).toEqual(['de', 'it'])
    expect(woerterbuchGeladen('it')).toBe(true)
    expect(woerterbuchGeladen('fr')).toBe(false)
    expect(uebersetze('it', 'common.save')).toBe('Salva')
    // Nur auf Deutsch vorhanden: Rueckfall wie bisher.
    expect(uebersetze('it', 'common.imageSource')).toBe('Bildquelle')
  })

  it('ohne geladenes Woerterbuch: Schluessel und eine laute Meldung, einmal je Sprache', () => {
    const fehler = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(uebersetze('fr', 'common.save')).toBe('common.save')
    expect(uebersetze('fr', 'common.cancel')).toBe('common.cancel')
    expect(fehler).toHaveBeenCalledTimes(1)
    expect(String(fehler.mock.calls[0][0])).toContain('"fr" ist nicht geladen')
  })
})

function Probe() {
  const { t, locale } = useTranslation()
  const anwenden = useApplyLocale()
  return (
    <div>
      <span data-testid="text">{t('common.save')}</span>
      <span data-testid="sprache">{locale}</span>
      {/* Wie `LocaleProvider` bei einem neuen `?lang=`: Cookie steht schon, der State zieht nach. */}
      <button onClick={() => { setzeSprachCookie('it'); anwenden('it') }}>wechseln</button>
    </div>
  )
}

describe('LocaleGate und Sprachwechsel zur Laufzeit', () => {
  it('zeichnet erst mit geladenem Woerterbuch und holt beim Wechsel nur die neue Sprache', async () => {
    const { container } = render(<Provider><LocaleGate><Probe /></LocaleGate></Provider>)
    // Vor dem Laden steht nichts da, auch kein Schluessel.
    expect(container.textContent).toBe('')

    expect((await screen.findByTestId('text')).textContent).toBe('Speichern')
    expect(geladeneSprachen()).toEqual(['de'])

    await act(async () => { fireEvent.click(screen.getByText('wechseln')) })
    expect((await screen.findByText('Salva')).getAttribute('data-testid')).toBe('text')
    expect(screen.getByTestId('sprache').textContent).toBe('it')
    expect(geladeneSprachen()).toEqual(['de', 'it'])
  })

  it('bis das neue Woerterbuch da ist, bleiben die alten Texte stehen (kein Schluessel blitzt auf)', async () => {
    const fehler = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    render(<Provider><LocaleGate><Probe /></LocaleGate></Provider>)
    await screen.findByText('Speichern')

    // Ohne `await` dazwischen: das Nachladen kann noch nicht fertig sein.
    act(() => { fireEvent.click(screen.getByText('wechseln')) })
    expect(woerterbuchGeladen('it')).toBe(false)
    expect(screen.getByTestId('sprache').textContent).toBe('it')
    expect(screen.getByTestId('text').textContent).toBe('Speichern')

    await screen.findByText('Salva')
    expect(fehler).not.toHaveBeenCalled()
  })
})

/** Alle .ts/.tsx-Dateien unter einem Ordner, ohne node_modules und Build-Ausgaben. */
function quellen(ordner: string): string[] {
  const aus: string[] = []
  for (const name of readdirSync(ordner)) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue
    const pfad = join(ordner, name)
    if (statSync(pfad).isDirectory()) aus.push(...quellen(pfad))
    else if (/\.tsx?$/.test(name)) aus.push(pfad)
  }
  return aus
}
const kurz = (pfad: string) => relative(WURZEL, pfad).split(sep).join('/')

describe('Waechter: kein Browser-Code bindet alle Woerterbuecher fest ein', () => {
  const paket = join(WURZEL, 'packages', 'i18n', 'src')

  it('nur core.ts importiert die Woerterbuch-Dateien fest', () => {
    // `import type` (types.ts) zaehlt nicht: der Typ verschwindet beim Uebersetzen.
    const fest = quellen(paket)
      .filter((p) => /^import\s+(?!type\s)[^\n]*translations\/[a-z]+\.json['"]/m.test(readFileSync(p, 'utf8')))
      .map(kurz)
    expect(fest).toEqual(['packages/i18n/src/core.ts'])
  })

  it('der Browser-Teil des Pakets (react/, woerterbuch.ts, locale.ts) holt nichts aus core.ts', () => {
    const browser = [...quellen(join(paket, 'react')), join(paket, 'woerterbuch.ts'), join(paket, 'locale.ts'), join(paket, 'uebersetzen.ts')]
    const verstoesse = browser.filter((p) => /from\s+['"]\.{1,2}\/core['"]/.test(readFileSync(p, 'utf8'))).map(kurz)
    expect(verstoesse).toEqual([])
  })

  it('ausserhalb des Pakets holt nur das Embed `t` oder `getTranslations` aus @ks/i18n', () => {
    // Beide Funktionen ziehen alle fuenf Woerterbuecher mit. Client-Code nimmt
    // `useTranslation` aus @ks/i18n/react. Server-Code darf sie nutzen — dann
    // hier ausdruecklich eintragen.
    const erlaubt = ['packages/embed/src/embed-locale.tsx']
    const verstoesse = [...quellen(join(WURZEL, 'src')), ...quellen(join(WURZEL, 'packages'))]
      .filter((p) => !p.startsWith(paket))
      .filter((p) => {
        const treffer = readFileSync(p, 'utf8').match(/import\s*\{([^}]*)\}\s*from\s*['"]@ks\/i18n['"]/g) ?? []
        return treffer.some((zeile) => /[{,]\s*(t|getTranslations)\s*[,}]/.test(zeile))
      })
      .map(kurz)
    expect(verstoesse).toEqual(erlaubt)
  })
})
