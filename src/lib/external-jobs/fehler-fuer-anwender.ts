/**
 * @fileoverview Technische Fehlermeldungen eines Auftrags für Anwender lesbar machen.
 *
 * Der Secretary reicht Fehler seiner Dienste (Mistral, OpenAI, OpenRouter …)
 * als Rohtext durch, z. B. „402 Client Error: Payment Required for url:
 * https://api.mistral.ai/v1/ocr". Für bekannte Fälle steht davor ein Satz,
 * was passiert ist und wer handeln muss; der Rohtext bleibt dahinter erhalten
 * (Diagnose). Unbekannte Meldungen bleiben unverändert — nichts wird geraten.
 *
 * Funktionstest Desktop 13.12.2026, Befund E1a.
 */

/** Bekannte Dienste hinter dem Secretary, erkannt an ihrer Adresse in der Meldung. */
const DIENSTE: Array<{ muster: RegExp; name: string }> = [
  { muster: /api\.mistral\.ai/i, name: 'Mistral' },
  { muster: /openrouter\.ai/i, name: 'OpenRouter' },
  { muster: /api\.openai\.com/i, name: 'OpenAI' },
  { muster: /anthropic\.com/i, name: 'Anthropic' },
]

const VORSATZ = 'Hinweis:'

function dienstIn(meldung: string): string | null {
  return DIENSTE.find((d) => d.muster.test(meldung))?.name ?? null
}

export function fehlerFuerAnwender(meldung: string): string {
  if (meldung.startsWith(VORSATZ)) return meldung // schon übersetzt (z. B. erneut behandelt)
  const dienst = dienstIn(meldung)
  const wer = dienst ? `Der Dienst ${dienst}` : 'Ein Dienst des Secretary'
  let hinweis: string | null = null

  if (/\b402\b|payment required/i.test(meldung)) {
    hinweis = `${wer} hat kein Guthaben mehr oder sein Ausgabenlimit ist erreicht. Bitte den Betreiber des Secretary informieren; danach den Auftrag erneut starten.`
  } else if (/\b429\b|too many requests|rate limit/i.test(meldung)) {
    hinweis = `${wer} ist ausgelastet oder das Kontingent ist erschöpft. Bitte später erneut starten.`
  } else if (/\b(401|403)\b|unauthori[sz]ed|forbidden/i.test(meldung)) {
    hinweis = dienst
      ? `${wer} lehnt den Zugang des Secretary ab. Bitte den Betreiber des Secretary informieren.`
      : 'Der Secretary lehnt den API-Key ab. Bitte unter Einstellungen → Erweitert → Verarbeitung Adresse und Schlüssel prüfen („Verbindung testen").'
  }

  return hinweis ? `${VORSATZ} ${hinweis} (Technisch: ${meldung})` : meldung
}
