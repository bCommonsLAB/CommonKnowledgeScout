/** Zeitgeber der Sammelstelle (26.12.2026): laeuft ohne Zutun, einmal je Prozess, nicht ohne Mail-Betrieb. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ website: vi.fn(async () => 0), einladung: vi.fn(async () => 0) }))
vi.mock('@/lib/website/website-meldung', () => ({ sendeFaelligeWebsiteMeldungen: h.website }))
vi.mock('@/lib/library-access/einladung/sammel-info', () => ({ sendeFaelligeEinladungsInfos: h.einladung }))

import { sammelmeldungenBeiBedarf, starteSammelmeldungen } from '@/lib/sammelmeldungen/zeitgeber'

beforeEach(() => { vi.useFakeTimers(); vi.spyOn(console, 'info').mockImplementation(() => {}) })
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

it('startet einmal und sieht jede Minute nach, auch wenn der Jobs-Worker zusätzlich anstößt', () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  expect(starteSammelmeldungen()).toBe(true)
  expect(starteSammelmeldungen()).toBe(false)
  vi.advanceTimersByTime(60_000)
  for (let i = 0; i < 5; i += 1) sammelmeldungenBeiBedarf()
  expect(h.einladung).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(60_000)
  expect(h.einladung).toHaveBeenCalledTimes(2)
  expect(h.website).toHaveBeenCalledTimes(2)
})
