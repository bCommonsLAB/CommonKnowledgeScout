/** Nachgebaute Nextcloud fuer die Freigaben-Abfrage: Ordner-Angaben und Freigaben je Pfad, ohne Netz. */
export interface Freigabe { [feld: string]: unknown }

let nummer = 0
export const freigabe = (share_type: number, permissions: number, ueber: Freigabe = {}): Freigabe => ({ id: String(++nummer), share_type, permissions, share_with: null, share_with_displayname: '', token: null, ...ueber })
export const person = (uid: string, name: string, permissions: number, mail?: string) =>
  freigabe(0, permissions, { share_with: uid, share_with_displayname: name, share_with_displayname_unique: mail ?? uid })

export class NextcloudNachbau {
  /** Eigenschaften des Ordners, wie sie WebDAV nennt. */
  ordner: Record<string, string> = { fileid: '77', permissions: 'RGDNVCK', 'owner-id': 'anna', 'owner-display-name': 'Anna' }
  freigaben: Record<string, Freigabe[]> = {}
  ordnerStatus = 207
  /** Status je Pfad statt einer Antwort. */
  freigabenStatus: Record<string, number> = {}
  roh: string | null = null
  readonly aufrufe: Array<{ methode: string; url: URL; tiefe: string | null; anmeldung: string | null }> = []

  readonly fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input))
    const kopf = new Headers(init?.headers)
    this.aufrufe.push({ methode: init?.method ?? 'GET', url, tiefe: kopf.get('Depth'), anmeldung: kopf.get('Authorization') })
    if (init?.method === 'PROPFIND') return new Response(this.ordnerXml(), { status: this.ordnerStatus })
    if (!url.pathname.endsWith('/ocs/v2.php/apps/files_sharing/api/v1/shares')) throw new Error(`Nachbau kennt ${url.pathname} nicht`)
    const pfad = url.searchParams.get('path') ?? ''
    const status = this.freigabenStatus[pfad] ?? 200
    if (this.roh !== null) return new Response(this.roh, { status })
    return Response.json({ ocs: { meta: { status: status === 200 ? 'ok' : 'failure', statuscode: status }, data: status === 200 ? this.freigaben[pfad] ?? [] : [] } }, { status })
  }

  get pfade(): string[] {
    return this.aufrufe.filter((a) => a.methode === 'GET').map((a) => a.url.searchParams.get('path') ?? '')
  }

  private ordnerXml(): string {
    const praefix = (n: string) => (n === 'mount-type' ? 'nc' : 'oc')
    const prop = Object.entries(this.ordner).map(([n, v]) => `<${praefix(n)}:${n}>${v}</${praefix(n)}:${n}>`).join('')
    return `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns" xmlns:nc="http://nextcloud.org/ns"><d:response><d:href>/x/</d:href><d:propstat><d:prop>${prop}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`
  }
}
