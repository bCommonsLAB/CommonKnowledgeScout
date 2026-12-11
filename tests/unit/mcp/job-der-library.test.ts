/**
 * Welle H6b: `job_status` mit optionaler `libraryId`. Ohne sie sucht die
 * Web-Instanz nur bei sich und sagt bei einem unbekannten Auftrag, dass eine
 * Buero-Library `libraryId` braucht; mit ihr muss der Auftrag dazu gehoeren.
 */
import { describe, expect, it } from 'vitest'
import { JOB_LIBRARY_ID, UNBEKANNT_HINWEIS, pruefeJobDerLibrary } from '@/lib/mcp/job-der-library'

describe('job_status und die Library des Auftrags', () => {
  it('libraryId ist optional', () => {
    expect(JOB_LIBRARY_ID.safeParse(undefined).success).toBe(true)
    expect(JOB_LIBRARY_ID.safeParse('').success).toBe(false)
  })

  it('ein fremder Auftrag ist ein Fehler, ein passender oder ohne Angabe nicht', () => {
    expect(() => pruefeJobDerLibrary('j1', 'andere', 'buero')).toThrow(/Job j1 gehört nicht zur Library buero/)
    expect(() => pruefeJobDerLibrary('j1', 'buero', 'buero')).not.toThrow()
    expect(() => pruefeJobDerLibrary('j1', 'andere', undefined)).not.toThrow()
  })

  it('der Hinweis bei unbekanntem Auftrag nennt den Weg fuer Buero-Libraries', () => {
    expect(UNBEKANNT_HINWEIS).toMatch(/Büro-Library.*libraryId/)
  })
})
