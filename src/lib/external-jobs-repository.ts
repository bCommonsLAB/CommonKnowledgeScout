/**
 * @fileoverview Weiterleitung auf das Repository der Auftraege (Welle P4).
 *
 * Die Klasse `ExternalJobsRepository` liegt seit Welle P4 unter
 * `src/lib/repositories/external-jobs-repository.ts`, mit einer Umsetzung fuer
 * MongoDB und einer fuer PostgreSQL/PGlite (Plan `library-lebenszyklus` §11.8).
 * Diese Datei haelt den alten Pfad fuer die rund hundert Aufrufer; sie greift
 * selbst nicht auf eine Datenbank zu.
 */
export { ExternalJobsRepository, type ReapedJob, type ReapResult } from '@/lib/repositories/external-jobs-repository'
