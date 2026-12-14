/**
 * @fileoverview Jede Antwort der Bruecke nennt die Tuer, durch die sie kam (14.12.2026).
 *
 * @description
 * Mehrere Web-Instanzen koennen dieselbe Datenbank und denselben Secretary
 * teilen (Lastverteilung, zweite Domaene fuer eine Library). Fuer den Agenten
 * ist das dasselbe Haus mit zwei Eingaengen — er muss aber wissen, welchen er
 * gerade nimmt. Die Tuer ist der Host, an den der Client die Anfrage geschickt
 * hat, nicht `NEXT_PUBLIC_APP_URL`: Diese Variable wird beim Bauen ins Image
 * eingesetzt und waere auf jeder Instanz desselben Images gleich.
 *
 * Wo sie steht: als Feld `tuer` in jeder Antwort, die ein JSON-Objekt ist,
 * immer in `_meta.tuer`, bei Fehlern als Zusatz im Text; dazu im Hinweis des
 * Servers (`instructions` im initialize-Handshake).
 *
 * @module mcp
 */

import type { WerkzeugErgebnis } from './ausgefuehrt-auf'

/**
 * Host der Anfrage, wie der Client ihn sieht. Hinter dem Proxy (Dokploy/Traefik)
 * steht er in `x-forwarded-host`, sonst im `host`-Kopf; die URL der Anfrage
 * traegt ihn in jedem Fall (Next setzt sie aus dem Host-Kopf).
 */
export function tuerAusAnfrage(request: Request): string {
  const weitergeleitet = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  if (weitergeleitet) return weitergeleitet.toLowerCase()
  const host = request.headers.get('host')?.trim()
  if (host) return host.toLowerCase()
  return new URL(request.url).host.toLowerCase()
}

/** Hinweis des Servers an den Agenten, steht im initialize-Handshake. */
export function tuerHinweis(tuer: string): string {
  return (
    `Diese KnowledgeScout-Bruecke ist die Tuer ${tuer}. ` +
    'Andere Tueren (Domaenen) koennen dieselbe Datenbank teilen; jede Antwort nennt ihre Tuer im Feld tuer. ' +
    'Bei mehreren verbundenen KnowledgeScout-Bruecken vor schreibenden Aufrufen pruefen, ob es die gewuenschte Tuer ist.'
  )
}

function alsObjekt(text: string): Record<string, unknown> | null {
  try {
    const roh: unknown = JSON.parse(text)
    return roh !== null && typeof roh === 'object' && !Array.isArray(roh) ? (roh as Record<string, unknown>) : null
  } catch {
    // Klartext-Antwort: bleibt, wie sie ist; die Tuer steht in `_meta`.
    return null
  }
}

/** Traegt die Tuer in ein Werkzeug-Ergebnis ein (Form wie `mitAusgefuehrtAuf`). */
export function mitTuer(ergebnis: WerkzeugErgebnis, tuer: string): WerkzeugErgebnis {
  const meta = { ...(ergebnis._meta ?? {}), tuer }
  const [erstes, ...rest] = ergebnis.content
  if (ergebnis.content.length !== 1 || erstes.type !== 'text' || typeof erstes.text !== 'string') {
    return { ...ergebnis, _meta: meta }
  }
  if (ergebnis.isError) {
    return { ...ergebnis, content: [{ ...erstes, text: `${erstes.text} [Tür: ${tuer}]` }, ...rest], _meta: meta }
  }
  const objekt = alsObjekt(erstes.text)
  if (!objekt) return { ...ergebnis, _meta: meta }
  const text = JSON.stringify({ ...objekt, tuer }, null, 2)
  return { ...ergebnis, content: [{ ...erstes, text }], _meta: meta }
}
