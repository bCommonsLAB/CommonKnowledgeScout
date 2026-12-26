/** Bereinigte Auftraege: wer sie gestartet hat, bleibt; Personen-Felder aus dem Ergebnis gehen mit dem Inhalt. */
import { expect, it } from 'vitest'
import { planeInhaltEntfernen } from '@/lib/repositories/external-jobs-inhalt'

it('userEmail bleibt, Urheber-Felder aus dem Transformationsergebnis nicht', () => {
  const plan = planeInhaltEntfernen({
    jobId: 'j1', libraryId: 'lib', status: 'completed', userEmail: 'start@example.org', steps: [{ name: 'ingest_rag', status: 'completed' }],
    cumulativeMeta: { title: 'Geheim', erstellt_von: 'anna@example.org', im_namen_von: 'owner@example.org', quelle_erstellt_von: 'anna@example.org' },
  })
  if (plan.ergebnis !== 'entfernt') throw new Error(plan.ergebnis)
  expect(plan.neu).toMatchObject({ jobId: 'j1', userEmail: 'start@example.org', status: 'completed' })
  expect(JSON.stringify(plan.neu)).not.toMatch(/Geheim|anna@|owner@|erstellt_von/)
})
