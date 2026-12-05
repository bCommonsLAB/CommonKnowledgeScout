/**
 * @fileoverview Test C, Schritt 2: Chatten mit lokaler Einbettung und lokalem Sprachmodell.
 *
 * @description
 * Liest eine Stichprobe aus `c-stichprobe.ts` und misst zwei Dinge:
 * 1. Suche: Bettet alle Abschnitte und jede Frage mit dem lokalen
 *    Einbettungsmodell ein (z. B. bge-m3) und prueft, wie viele erwartete
 *    Dokumente unter den besten 10/20/40 Abschnitten liegen — neben der
 *    Rangfolge des Referenzmodells der Library, falls exportiert.
 * 2. Antwort: Jedes genannte Sprachmodell beantwortet die Fragen aus den lokal
 *    gefundenen Abschnitten; die Pruefung ist die deterministische Ebene des
 *    Golden-Set-Laeufers (zitierte Dokumente, Pflicht-Labels, Verbotslisten).
 *
 * Braucht nur Ollama — kein MongoDB, kein Secretary, kein Netz.
 *
 * @usage
 *   pnpm tsx scripts/lokal-modelle/c-lauf.ts --stichprobe=<datei.json> --einbettung=bge-m3 \
 *     [--modelle=qwen3:4b,gemma3:4b] [--kontext=8192] [--reserve=1500] [--temperatur=0.3] \
 *     [--antwortlaenge=ausführlich] [--denken=an|aus] [--nur=frage1,frage2] [--ollama=...] [--out=lokal-modelle-laeufe]
 *
 *   Ohne `--modelle` laeuft nur die Suche.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { ANSWER_LENGTH_DEFAULT, ANSWER_LENGTH_VALUES, type AnswerLength } from '@/lib/chat/constants'
import { einbetten, pruefeModelle } from '@/lib/lokal-modelle/ollama-client'
import { besteTreffer, normalisiereVektor, trefferquote } from '@/lib/lokal-modelle/vektorsuche'
import { alsQuellen, parseStichprobeC } from '@/lib/lokal-modelle/stichprobe'
import { arg, ausgabeOrdner, denkenArg, ollamaUrl, pflichtArg, zahlArg, zeitstempel } from './argumente'
import { betteLokalEin } from './c-einbettung'
import { beantworte, type AntwortErgebnis } from './c-antwort'
import { berichtC, K_WERTE, type SuchErgebnis } from './c-bericht'

/** So viele Abschnitte kommen als Kandidaten in die Quellenwahl. */
const KANDIDATEN = 100

async function main(): Promise<void> {
  const stichprobe = parseStichprobeC(JSON.parse(await readFile(pflichtArg('stichprobe'), 'utf8')))
  const einbettModell = pflichtArg('einbettung')
  const modelle = arg('modelle')?.split(',').map((s) => s.trim()).filter(Boolean) ?? []
  const antwortlaenge = (arg('antwortlaenge') ?? ANSWER_LENGTH_DEFAULT) as AnswerLength
  if (!ANSWER_LENGTH_VALUES.includes(antwortlaenge)) throw new Error(`--antwortlaenge muss eines von ${ANSWER_LENGTH_VALUES.join(', ')} sein`)
  const einst = {
    ollama: ollamaUrl(),
    kontext: zahlArg('kontext', 8192),
    reserve: zahlArg('reserve', 1500),
    temperatur: Number(arg('temperatur') ?? '0.3'),
    antwortlaenge,
    denken: denkenArg(),
  }
  if (!Number.isFinite(einst.temperatur)) throw new Error('--temperatur ist keine Zahl')
  const nur = arg('nur')?.split(',').map((s) => s.trim()).filter(Boolean)
  const fragen = nur ? stichprobe.set.fragen.filter((f) => nur.includes(f.id)) : stichprobe.set.fragen
  if (fragen.length === 0) throw new Error('Keine Fragen ausgewaehlt (--nur passt auf keine ID)')
  await pruefeModelle(einst.ollama, [einbettModell, ...modelle])

  const ordner = ausgabeOrdner()
  await mkdir(ordner, { recursive: true })
  const quellen = alsQuellen(stichprobe.abschnitte)
  console.log(`[c-lauf] ${quellen.length} Abschnitte, ${fragen.length} Fragen, Einbettung ${einbettModell}`)
  const einbettung = await betteLokalEin({ ollama: einst.ollama, modell: einbettModell, libraryId: stichprobe.libraryId, quellen, ordner })
  console.log(`[c-lauf] Einbettung ${einbettung.ausSpeicher ? 'aus Zwischenspeicher' : `in ${Math.round(einbettung.dauerMs / 1000)} s`}, Dimension ${einbettung.dimension}`)

  const suche: SuchErgebnis[] = []
  const kandidatenJeFrage = new Map<string, typeof quellen>()
  for (const frage of fragen) {
    const [qv] = await einbetten(einst.ollama, einbettModell, [frage.frage], 60_000)
    const treffer = besteTreffer(normalisiereVektor(qv), einbettung.vektoren, KANDIDATEN)
    const kandidaten = treffer.map((t) => ({ ...quellen[t.index], score: t.score }))
    kandidatenJeFrage.set(frage.id, kandidaten)
    const erwartet = frage.erwarteteDokumente.map((d) => stichprobe.kennungZuFileId[d[stichprobe.set.kennungFeld]])
    if (erwartet.some((id) => !id)) throw new Error(`Frage ${frage.id}: Kennung ohne fileId in der Stichprobe`)
    const lokal = kandidaten.map((k) => k.fileId ?? '')
    const referenz = stichprobe.referenzRangfolge?.[frage.id]
    suche.push({
      frageId: frage.id,
      lokal: K_WERTE.map((k) => trefferquote(lokal, erwartet, k)),
      referenz: referenz ? K_WERTE.map((k) => trefferquote(referenz, erwartet, k)) : undefined,
    })
  }

  const antworten: Record<string, Array<{ frageId: string } & AntwortErgebnis>> = {}
  for (const modell of modelle) {
    antworten[modell] = []
    for (const [i, frage] of fragen.entries()) {
      const r = await beantworte({ ...einst, modell, frage, kandidaten: kandidatenJeFrage.get(frage.id) ?? [], stichprobe })
      const ok = r.ergebnis?.deterministisch.bestanden
      console.log(`[c-lauf] ${modell} ${i + 1}/${fragen.length} ${frage.id}: ${r.status}${r.status === 'ok' ? (ok ? ', bestanden' : ', nicht bestanden') : ''}`)
      antworten[modell].push({ frageId: frage.id, ...r })
    }
  }

  const name = `c-ergebnis-${zeitstempel()}`
  const roh = { einst, einbettModell, einbettung: { dimension: einbettung.dimension, dauerMs: einbettung.dauerMs }, suche, antworten }
  await writeFile(path.join(ordner, `${name}.json`), JSON.stringify(roh, null, 2), 'utf8')
  const md = berichtC({ stichprobe, fragen, einbettModell, einbettung, suche, antworten, einst })
  await writeFile(path.join(ordner, `${name}.md`), md, 'utf8')
  console.log(`[c-lauf] Bericht: ${path.join(ordner, `${name}.md`)}`)
}

main().catch((err) => {
  console.error('[c-lauf] Fehler:', err instanceof Error ? err.message : err)
  process.exitCode = 1
})
