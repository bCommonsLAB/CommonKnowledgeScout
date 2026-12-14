/**
 * @fileoverview Weiche der MCP-Bruecke: Web-Instanz oder Geraet (Welle H6, B3).
 *
 * EINE Stelle, nicht in jedem Werkzeug: Die Route der Web-Instanz legt diesen
 * Umschlag um `server.registerTool`, bevor `registerKnowledgeScoutTools` die
 * Werkzeuge registriert. Auf dem Geraet (In-Memory-Server des Abholers) fehlt
 * der Umschlag; dort laeuft jedes Werkzeug direkt.
 *
 * Regel: Library vom Speichertyp `helfer` und Werkzeug auf `GERAETE_WERKZEUGE`
 * → Recht des Werkzeugs pruefen (Lesen oder Mitgestalten, H6b), Geraet waehlen
 * (`geraete-wahl.ts`), Auftrag einstellen, auf die Antwort warten. Sonst wie
 * bisher an der Web-Instanz. Kein Ausweichen: Scheitert Wahl oder Warten,
 * kommt ein Fehler mit Klartext, nie eine Ausfuehrung an der Web-Instanz.
 * Jede Antwort traegt `ausgefuehrtAuf` (`ausgefuehrt-auf.ts`).
 *
 * B7: Traegt ein weitergeleiteter Aufruf eine `begruendung`, schreibt die
 * Web-Instanz sie ins Aktions-Protokoll, ergaenzt um `ausgefuehrtAuf`.
 *
 * 14.12.2026: Jede Antwort traegt zusaetzlich die Tuer (Host der Anfrage,
 * `tuer.ts`), damit der Agent bei mehreren Domaenen weiss, welche er nimmt.
 */
import 'server-only'
import { z } from 'zod'
import type { McpServer, RegisteredTool } from '@modelcontextprotocol/sdk/server/mcp.js'
import { aufAntwortWarten, auftragEinstellen } from '@/lib/geraete/bruecke-auftrag'
import { libraryMitRecht } from '@/lib/geraete/fern-rechte'
import { protokolliereAktion } from '@/lib/repositories/aktions-protokoll-repo'
import { mitAusgefuehrtAuf, ortAlsText, istWerkzeugErgebnis, type AusgefuehrtAuf, type WerkzeugErgebnis } from './ausgefuehrt-auf'
import { geraeteDerPerson, waehleGeraet } from './geraete-wahl'
import { BUERO_SPEICHERTYP, GERAETE_WERKZEUGE, type GeraeteRecht } from './geraete-werkzeuge'
import { currentMcpTuer } from './request-context'
import { errorResult, mcpUserEmail } from './tool-shared'
import { mitTuer } from './tuer'

/** So lange wartet die Weiche auf das Geraet (MCP-Clients brechen nach rund 60 s ab). */
export const WEICHE_ZEITLIMIT_MS = 50_000

export const GERAET_PARAMETER = z.string().trim().min(1).optional().describe(
  'Nur bei Büro-Libraries (Dateien bei den Helfern) und nur, wenn mehrere Geräte online sind: ' +
    'Kennung oder Name des Geräts, das den Aufruf ausführt (siehe bruecke_info → geraete).',
)

/** Was die Weiche von aussen braucht; Tests geben Stummel. */
export interface WeicheDienste {
  /** Speichertyp der Library, wenn die Person sie mit diesem Recht erreicht; sonst wirft er. */
  speichertyp(userEmail: string, libraryId: string, recht: GeraeteRecht): Promise<string>
  geraete: typeof geraeteDerPerson
  einstellen: typeof auftragEinstellen
  warten(auftragId: string): Promise<string>
  protokollieren: typeof protokolliereAktion
}

/** Recht wie die Fern-Route; ohne Recht ein Fehler mit Klartext, nie eine Ausfuehrung. */
async function speichertypMitRecht(userEmail: string, libraryId: string, recht: GeraeteRecht): Promise<string> {
  const library = await libraryMitRecht(recht === 'lesen' ? 'library-lesen' : 'library-mitgestalten', userEmail, libraryId)
  if (library) return library.type
  throw new Error(recht === 'lesen'
    ? `Bibliothek nicht gefunden oder kein Zugriff: ${libraryId}`
    : `Das darfst du in der Library ${libraryId} nicht: Mitgestalten ist Besitzerin und Co-Creators vorbehalten.`)
}

const STANDARD: WeicheDienste = {
  speichertyp: speichertypMitRecht,
  geraete: geraeteDerPerson,
  einstellen: auftragEinstellen,
  warten: (auftragId) => aufAntwortWarten(auftragId, WEICHE_ZEITLIMIT_MS),
  protokollieren: protokolliereAktion,
}

type Rueckruf = (...args: unknown[]) => unknown
interface WerkzeugKonfig { inputSchema?: unknown; [k: string]: unknown }

/** Haengt `geraet` an das Eingabe-Schema eines weitergeleiteten Werkzeugs. */
export function mitGeraetParameter(name: string, schema: unknown): unknown {
  if (schema instanceof z.ZodObject) return schema.extend({ geraet: GERAET_PARAMETER })
  if (schema !== null && typeof schema === 'object' && !('_def' in schema) && !('_zod' in schema)) {
    return { ...(schema as Record<string, unknown>), geraet: GERAET_PARAMETER }
  }
  throw new Error(`Werkzeug ${name} steht auf GERAETE_WERKZEUGE, hat aber kein erweiterbares Eingabe-Schema.`)
}

async function ergebnisVom(text: string): Promise<WerkzeugErgebnis> {
  const roh: unknown = JSON.parse(text)
  if (!istWerkzeugErgebnis(roh)) throw new Error('Das Gerät hat eine Antwort in unbekannter Form geliefert.')
  return roh
}

async function weiterleiten(name: string, recht: GeraeteRecht, argumente: Record<string, unknown>, d: WeicheDienste, rueckruf: () => Promise<unknown>): Promise<WerkzeugErgebnis> {
  const { geraet, ...rest } = argumente
  const libraryId = rest.libraryId
  if (typeof libraryId !== 'string') {
    // Nur bei optionaler Library (job_status ohne libraryId): an der Web-Instanz, das Werkzeug sagt den Rest.
    if (geraet !== undefined) throw new Error('Der Parameter geraet braucht libraryId.')
    return mitAusgefuehrtAuf((await rueckruf()) as WerkzeugErgebnis, 'web')
  }
  const userEmail = mcpUserEmail()
  // Recht VOR der Weiterleitung (E22): Lesen oder Mitgestalten je Werkzeug.
  const typ = await d.speichertyp(userEmail, libraryId, recht)
  if (typ !== BUERO_SPEICHERTYP) {
    if (geraet !== undefined) throw new Error('Der Parameter geraet gilt nur für Büro-Libraries (Dateien bei den Helfern).')
    return mitAusgefuehrtAuf((await rueckruf()) as WerkzeugErgebnis, 'web')
  }
  const g = waehleGeraet(await d.geraete(userEmail), libraryId, typeof geraet === 'string' ? geraet : undefined)
  const ort: AusgefuehrtAuf = { geraet: g.geraetName, kennung: g.kennung }
  const auftragId = await d.einstellen({ geraetKennung: g.kennung, userEmail, libraryId, werkzeug: name, argumente: rest })
  const ergebnis = await ergebnisVom(await d.warten(auftragId))
  if (typeof rest.begruendung === 'string') {
    await d.protokollieren({
      werkzeug: name, libraryId, akteur: userEmail, kanal: 'bruecke', begruendung: rest.begruendung,
      status: ergebnis.isError ? 'fehler' : 'ok', ausgefuehrtAuf: ortAlsText(ort),
      ...(typeof rest.pfad === 'string' ? { pfad: rest.pfad } : {}),
      ...(typeof rest.sourceId === 'string' ? { sourceId: rest.sourceId } : {}),
      ...(typeof rest.folderId === 'string' ? { folderId: rest.folderId } : {}),
    })
  }
  return mitAusgefuehrtAuf(ergebnis, ort)
}

/** Ein Werkzeug, das nicht ueber das Geraet laeuft, scheitert an einer Buero-Library: Grund dazuschreiben. */
async function hinweisBeiBueroLibrary(name: string, ergebnis: WerkzeugErgebnis, argumente: unknown, d: WeicheDienste): Promise<WerkzeugErgebnis> {
  const libraryId = (argumente as { libraryId?: unknown } | null)?.libraryId
  const erstes = ergebnis.content[0]
  if (!ergebnis.isError || typeof libraryId !== 'string' || erstes?.type !== 'text' || typeof erstes.text !== 'string') return ergebnis
  // Nur fuer den Zusatz im Text; der urspruengliche Fehler bleibt in jedem Fall.
  const typ = await d.speichertyp(mcpUserEmail(), libraryId, 'lesen').catch((e: unknown) => {
    console.warn('[Weiche] Speichertyp fuer den Fehlerhinweis nicht lesbar', { werkzeug: name, fehler: e instanceof Error ? e.message : String(e) })
    return null
  })
  if (typ !== BUERO_SPEICHERTYP) return ergebnis
  const text = `${erstes.text} — ${name} läuft bei einer Büro-Library nicht über das Gerät (nicht auf der Liste der Geräte-Werkzeuge).`
  return { ...ergebnis, content: [{ ...erstes, text }, ...ergebnis.content.slice(1)] }
}

/** Tuer aus dem Request-Kontext eintragen; ohne Tuer (Tests ohne Route) bleibt das Ergebnis. */
function mitTuerAusKontext(ergebnis: WerkzeugErgebnis): WerkzeugErgebnis {
  const tuer = currentMcpTuer()
  return tuer === null ? ergebnis : mitTuer(ergebnis, tuer)
}

/** Legt den Umschlag um `registerTool`; gibt denselben Server zurueck. */
export function mitGeraeteWeiche(server: McpServer, d: WeicheDienste = STANDARD): McpServer {
  const original = server.registerTool.bind(server) as unknown as (name: string, konfig: WerkzeugKonfig, cb: Rueckruf) => RegisteredTool
  const ersetzt = (name: string, konfig: WerkzeugKonfig, cb: Rueckruf): RegisteredTool => {
    const recht = GERAETE_WERKZEUGE.get(name)
    if (recht === undefined) {
      return original(name, konfig, async (...args: unknown[]) => {
        // Auch ein geworfener Fehler bekommt Ort und Tuer (sonst formt ihn das SDK ohne beides).
        const ergebnis = await Promise.resolve()
          .then(() => cb(...args) as Promise<WerkzeugErgebnis>)
          .catch((error: unknown) => errorResult(error) as WerkzeugErgebnis)
        return mitTuerAusKontext(mitAusgefuehrtAuf(await hinweisBeiBueroLibrary(name, ergebnis, args.length > 1 ? args[0] : null, d), 'web'))
      })
    }
    const neu = { ...konfig, inputSchema: mitGeraetParameter(name, konfig.inputSchema) }
    return original(name, neu, async (argumente: unknown, ...rest: unknown[]) => {
      const args = argumente as Record<string, unknown>
      try {
        return mitTuerAusKontext(await weiterleiten(name, recht, args, d, async () => {
          const ohne = { ...args }
          delete ohne.geraet
          return cb(ohne, ...rest)
        }))
      } catch (error) {
        return mitTuerAusKontext(mitAusgefuehrtAuf(errorResult(error), 'web'))
      }
    })
  }
  ;(server as unknown as { registerTool: typeof ersetzt }).registerTool = ersetzt
  return server
}
