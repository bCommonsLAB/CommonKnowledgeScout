# Job-Worker: Neustart erkennen, verwaiste Jobs neu einreihen

Stand 04.12.2026. Code: `src/lib/external-jobs/worker-herzschlag.ts`,
`src/lib/external-jobs/verwaiste-jobs.ts`, Aufruf im Tick von
`src/lib/external-jobs-worker.ts`.

## Problem

Die Arbeit eines Jobs laeuft in einem Node-Prozess. Stirbt er (Redeploy, Absturz),
bleibt der Job `running` und belegt einen der Plaetze (`JOBS_WORKER_CONCURRENCY`).
Bisher raeumte nur der Reaper (`reapStaleRunning`) auf: nach 30 Minuten ohne
`updatedAt` auf `failed` (`stale_running_reaped`). So lange stand der Pool still.

## Wer haelt den Job

- Jeder Prozess hat eine Kennung (`prozessKennung`, UUID je Prozess). Sie ist auch
  die `workerId` des Workers.
- Der Claim (`claimNextQueuedJob`) setzt `workerId` und `claimedAt` am Job.
- Die Start-Route setzt beim Annehmen (`acquireStartLock`) ihre eigene Kennung:
  Sie arbeitet den Job ab, und das kann eine andere Instanz sein als der Worker,
  der ihn verschickt hat.

## Wann ein Prozess tot ist

Jeder Prozess, der Jobs haelt (Worker oder Start-Route), schreibt alle
`JOBS_WORKER_HEARTBEAT_INTERVAL_MS` (10 s) einen Herzschlag nach
`worker_heartbeats` (`workerId`, `pool`, `pid`, `host`, `lastSeen`; eindeutig je
`workerId`, TTL 7 Tage). Tot ist, wer keinen Herzschlag juenger als
`JOBS_WORKER_HEARTBEAT_DEAD_AFTER_MS` (60 s, mindestens zwei Intervalle) hat.
Gefragt wird ohne Pool-Filter: Ein lebender Prozess einer anderen Instanz gilt
immer als lebendig. Jobs mit `claimedAt` juenger als diese Schwelle werden nicht
geprueft (erster Herzschlag eines frischen Prozesses noch unterwegs).

## Was passiert

Der Worker prueft beim ersten Tick und dann alle `JOBS_WORKER_REAPER_EVERY_N_TICKS`
laufende Jobs seines Pools mit fremder `workerId`. Ist deren Prozess tot:

- **Sicher wiederholbarer Typ** (`NEU_EINREIHBAR`: `translation:translate`,
  `doc-relations:recompute`, `doc-similarity:recompute`, `doc-teppich:recompute`):
  zurueck auf `queued`, `restartRequeues` +1, Start-Sperre und `workerId` weg,
  Trace `requeued_after_restart`. Ab `JOBS_WORKER_RESTART_MAX_REQUEUES` (2)
  Wiederholungen: `failed` mit `worker_restart_giveup`.
- **Alle anderen Typen** bleiben beim 30-Minuten-Reaper. Datei-Jobs ueber den
  Secretary laufen nach dem Absenden ausserhalb des Prozesses weiter und kommen
  per Callback zurueck; overlap-report, golden-set und web-source legen bei
  Wiederholung neue Berichte, Dateien oder Jobs an.

Jobs ohne `workerId` (Altbestand) behandelt nur der Reaper. Der Reaper und der
Hand-Reap ueber die Bruecke (`jobs_aufraeumen`) bleiben unveraendert.

## Grenzen

Ein Prozess, der laenger als die Tot-Schwelle keinen Herzschlag schreiben kann
(Mongo weg, Event-Loop blockiert), aber weiterlebt, gilt als tot; sein Job kann
dann doppelt laufen. Fuer die zugelassenen Typen ist das ein doppelter
Modellaufruf, kein falsches Ergebnis.
