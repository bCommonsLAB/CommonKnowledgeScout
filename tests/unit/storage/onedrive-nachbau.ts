/** Nachgebautes Graph-Laufwerk fuer Tests: Elemente mit Eltern, ohne Netz. */
import { OneDriveProvider } from '@/lib/storage/onedrive-provider'
import type { ClientLibrary } from '@/types/library'

export interface Element { id: string; name: string; eltern: string | null; laufwerk?: string; ordner?: boolean; pfadKodiert?: boolean; /** Verknuepfung in dieses Laufwerk */ ziel?: string }
export interface Aufruf { methode: string; pfad: string; body: unknown }

const LAUFWERK = 'laufwerk-eigen'

export class GraphNachbau {
  readonly elemente = new Map<string, Element>()
  readonly aufrufe: Aufruf[] = []
  /** Kennungen, zu denen Graph die Auskunft verweigert. */
  readonly gesperrt = new Set<string>()

  constructor(liste: Element[]) {
    for (const e of liste) this.elemente.set(e.id, { ...e })
  }

  private pfad(id: string): string {
    const e = this.elemente.get(id)
    if (!e || e.eltern === null) return ''
    return `${this.pfad(e.eltern)}/${e.name}`
  }

  private alsJson(e: Element) {
    const elternPfad = e.eltern ? this.pfad(e.eltern) : ''
    return {
      id: e.id, name: e.name, size: 3, lastModifiedDateTime: '2026-01-01T00:00:00Z', eTag: '"v1"',
      ...(e.ordner ? { folder: { childCount: 0 } } : { file: { mimeType: 'text/plain' } }),
      parentReference: {
        driveId: e.laufwerk ?? LAUFWERK,
        ...(e.eltern ? { id: e.eltern, path: `/drive/root:${e.pfadKodiert ? encodeURI(elternPfad) : elternPfad}` } : {}),
      },
      ...(e.ziel ? { remoteItem: { id: 'FERN', parentReference: { driveId: e.ziel } } } : {}),
      '@microsoft.graph.downloadUrl': 'https://download.example/x',
    }
  }

  readonly fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input))
    const rest = url.pathname.replace('/v1.0/me/drive', '')
    const methode = init?.method ?? 'GET'
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body
    this.aufrufe.push({ methode, pfad: decodeURIComponent(rest), body })
    const antwort = (wert: unknown, status = 200) => new Response(JSON.stringify(wert), { status })
    const fehlt = () => antwort({ error: { message: 'itemNotFound' } }, 404)

    const perPfad = /^\/root:(\/.*)$/.exec(rest)
    if (perPfad && !rest.endsWith(':/content')) {
      const gesucht = decodeURIComponent(perPfad[1])
      const treffer = [...this.elemente.values()].find((e) => this.pfad(e.id) === gesucht)
      return treffer ? antwort(this.alsJson(treffer)) : fehlt()
    }
    const teile = /^\/(?:root|items\/([^/:]+))(?::\/([^/]+):)?(\/children|\/content)?$/.exec(rest)
    if (!teile) return antwort({ error: { message: `Nachbau kennt ${rest} nicht` } }, 400)
    const id = teile[1] ? decodeURIComponent(teile[1]) : 'WURZEL'
    const e = this.elemente.get(id)
    if (this.gesperrt.has(id)) return antwort({ error: { message: 'accessDenied' } }, 403)
    if (!e) return fehlt()
    const neu = (name: string, ordner: boolean) => {
      const element: Element = { id: `NEU${this.elemente.size}`, name, eltern: id, ordner }
      this.elemente.set(element.id, element)
      return antwort(this.alsJson(element), 201)
    }
    if (teile[2]) return neu(decodeURIComponent(teile[2]), false)
    if (teile[3] === '/children') {
      if (methode === 'POST') return neu((body as { name: string }).name, true)
      return antwort({ value: [...this.elemente.values()].filter((k) => k.eltern === id).map((k) => this.alsJson(k)) })
    }
    if (teile[3] === '/content' && methode === 'GET') return new Response('abc')
    if (methode === 'DELETE') { this.elemente.delete(id); return new Response(null, { status: 204 }) }
    if (methode === 'PATCH') {
      const aenderung = body as { name?: string; parentReference?: { id: string } }
      if (aenderung.name) e.name = aenderung.name
      if (aenderung.parentReference) e.eltern = aenderung.parentReference.id
    }
    return antwort(this.alsJson(e))
  }

  /** Veraendernde Aufrufe — bei einem abgewiesenen Zugriff muss die Liste leer sein. */
  get veraendert(): Aufruf[] {
    return this.aufrufe.filter((a) => a.methode !== 'GET')
  }
}

export function verbundenerProvider(path: string): OneDriveProvider {
  const library: ClientLibrary = { id: 'lib-od', label: 'Test', type: 'onedrive', path, isEnabled: true, config: {} }
  const provider = new OneDriveProvider(library)
  Object.assign(provider, {
    accessToken: 't', refreshToken: 'r', tokenExpiry: Date.now() + 3_600_000, authenticated: true, MIN_REQUEST_DELAY_MS: 0,
  })
  return provider
}
