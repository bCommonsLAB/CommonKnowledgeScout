/**
 * Speicher der Bruecken-Auftraege im Speicher, fuer Tests (Welle H6). Gleiche
 * Regeln wie die MongoDB-Umsetzung: Abholen nimmt den aeltesten wartenden,
 * nicht abgelaufenen Auftrag genau dieses Geraets und markiert ihn sofort.
 */
import type { AntwortStand, BrueckenAuftraegeSpeicher, BrueckenAuftrag, GeraeteHerzschlag } from '@/lib/repositories/bruecken-auftraege-speicher'

export function fakeBrueckenSpeicher(): BrueckenAuftraegeSpeicher & { auftraege: BrueckenAuftrag[]; schlaege: Map<string, GeraeteHerzschlag> } {
  const auftraege: BrueckenAuftrag[] = []
  const schlaege = new Map<string, GeraeteHerzschlag>()
  return {
    auftraege,
    schlaege,
    async einstellen(a) { auftraege.push({ ...a }) },
    async lesen(id) { const a = auftraege.find((x) => x.auftragId === id); return a ? { ...a } : null },
    async abholen(kennung, jetzt) {
      const a = auftraege
        .filter((x) => x.geraetKennung === kennung && x.zustand === 'wartend' && x.ablaufAm > jetzt)
        .sort((x, y) => x.angelegtAm.getTime() - y.angelegtAm.getTime())[0]
      if (!a) return null
      a.zustand = 'abgeholt'
      a.abgeholtAm = jetzt
      return { ...a }
    },
    async antworten(id, kennung, text, jetzt): Promise<AntwortStand> {
      const a = auftraege.find((x) => x.auftragId === id)
      if (!a) return 'unbekannt'
      if (a.geraetKennung !== kennung) return 'fremd'
      if (a.zustand === 'abgelaufen' || a.ablaufAm <= jetzt) return 'abgelaufen'
      if (a.zustand !== 'abgeholt') return 'nicht-abgeholt'
      a.zustand = 'fertig'
      a.ergebnisText = text
      a.fertigAm = jetzt
      return 'angenommen'
    },
    async aufgeben(id, jetzt) {
      const a = auftraege.find((x) => x.auftragId === id)
      if (a && (a.zustand === 'wartend' || a.zustand === 'abgeholt')) { a.zustand = 'abgelaufen'; a.fertigAm = jetzt }
    },
    async herzschlag(s) { schlaege.set(s.geraetKennung, { ...s }) },
    async herzschlaege(email) { return [...schlaege.values()].filter((s) => s.userEmail === email) },
  }
}
