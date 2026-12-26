/**
 * Tuerschild (Owner 25.12.2026): Geschuetzte Abschnitte verlassen den Server nur
 * mit Lesezugang — ueber keine Route, kein Nebenfeld, keine Uebersetzung.
 * Rechte echt gegen die Mongo-Attrappe.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn(), doc: { wert: null as unknown } }))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/repositories/vector-repo', () => ({
  getByFileIds: async () => new Map([['datei-1', h.doc.wert]]),
  getMetaByFileId: async () => h.doc.wert,
  getCollectionNameForLibrary: () => 'attrappe',
}))
vi.mock('@/lib/repositories/index-meta-lesen', () => ({ countMetaDocs: async () => 1, findMetaDocBySlug: async () => h.doc.wert, listMetaDocsForSlugScan: async () => [] }))
vi.mock('@/lib/repositories/index-ort', () => ({ indexOrtFuer: () => ({ art: 'attrappe' }) }))

import { invalidateLibraryContextCache } from '@/lib/chat/loader'
import { GET as docMeta } from '@/app/api/chat/[libraryId]/doc-meta/route'
import { GET as docBySlug } from '@/app/api/chat/[libraryId]/doc-by-slug/route'
import { GET as docTranslations } from '@/app/api/library/[libraryId]/doc-translations/route'
import { CO, LESERIN, LIB, MITWIRKEND, MODERATION, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const FREMD = 'fremd@example.org'
const params = { params: Promise.resolve({ libraryId: LIB }) }
const seite = (schutz: string, wort = 'GEHEIM') => [
  '<!-- section layout=text-only -->', 'OFFEN', '<!-- /section -->',
  `<!-- section layout=image-left${schutz} -->`, `## ${wort}`, `![${wort}](https://bild.example/${wort}.png)`, `[l](https://link.example/${wort})`, '<!-- /section -->',
  '<!-- section layout=story -->', '## FRAGEN', '<!-- questions -->', '- FRAGEN?', '<!-- /section -->',
].join('\n')
const SCHUTZ = ' sichtbar=teilnehmende'

function dokument(felder: Record<string, unknown> = {}): void {
  h.doc.wert = {
    fileId: 'datei-1', fileName: 'start.md', chapters: [{ title: 'GEHEIM', summary: 'GEHEIM' }],
    docMetaJson: {
      detailViewType: 'website', title: 'Start', slug: 'start', publication: { status: 'published' }, hero_title: 'KOPF',
      markdown: seite(SCHUTZ), summary: 'GEHEIM', media_urls: ['https://bild.example/GEHEIM.png'], unbekanntes_feld: 'GEHEIM',
      translations: { gallery: { en: { title: 'Start EN', summary: 'GEHEIM' } }, detail: { en: { markdown: seite(SCHUTZ), summary: 'GEHEIM' }, it: { markdown: seite('') } } },
      translationOverrides: { en: { sections: [{ text: 'GEHEIM' }] } }, translationMachine: { en: 'GEHEIM' },
      ...felder,
    },
  }
}
function als(email: string | null): void {
  h.auth.mockResolvedValue({ userId: email ? 'user-1' : null })
  h.currentUser.mockResolvedValue(email ? { emailAddresses: [{ emailAddress: email }] } : null)
}
const holen = async (zusatz = '') => docMeta(new NextRequest(`http://localhost/api/chat/${LIB}/doc-meta?fileId=datei-1${zusatz}`), params)
const holenSlug = async () => docBySlug(new NextRequest(`http://localhost/api/chat/${LIB}/doc-by-slug?slug=start`), params)
const anlegen = (isPublic: boolean) => rollenAnlegen({}, {
  publicPublishing: { isPublic, siteEnabled: true, siteLinkVisible: !isPublic, slugName: 'raum', publicName: 'Raum' },
  chat: { embeddings: { dimensions: 1024 }, vectorStore: { collectionName: 'doc_meta_lib_a' } },
})

beforeEach(() => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  for (const art of ['log', 'warn'] as const) vi.spyOn(console, art).mockImplementation(() => {})
  invalidateLibraryContextCache(LIB)
  dokument()
})

describe('oeffentliche Library: nur markierte Abschnitte', () => {
  beforeEach(async () => { await anlegen(true) })

  it.each([null, FREMD])('%s: nichts Geschuetztes in doc-meta und doc-by-slug, Fragen bleiben', async (email) => {
    als(email)
    for (const antwort of [await holen(), await holenSlug()]) {
      expect(antwort.status).toBe(200)
      const text = await antwort.text()
      expect(text).not.toContain('GEHEIM')
      expect(text).toContain('OFFEN')
      expect(text).toContain('KOPF')
      expect(text).toContain('FRAGEN')
    }
  })

  it('Uebersetzung ohne das Attribut oeffnet nichts: der Text entfaellt, das Original gilt', async () => {
    als(null)
    const { docMetaJson } = await (await holen()).json()
    expect(docMetaJson.translations.detail.it).not.toHaveProperty('markdown')
    expect(docMetaJson.translations.detail.en.markdown).toContain('OFFEN')
    expect(docMetaJson.translations.gallery.en).toEqual({ title: 'Start EN' })
  })

  it.each([OWNER, CO, MODERATION, MITWIRKEND, LESERIN])('%s mit Lesezugang: alles', async (email) => {
    als(email)
    expect(await (await holen()).text()).toContain('GEHEIM')
    expect(await (await holenSlug()).text()).toContain('GEHEIM')
  })

  it('Uebersetzungs-Reiter: Fremde 403, Leserin ja', async () => {
    const rufen = () => docTranslations(new NextRequest(`http://localhost/api/library/${LIB}/doc-translations?fileId=datei-1`), params)
    als(FREMD)
    expect((await rufen()).status).toBe(403)
    als(LESERIN)
    expect((await rufen()).status).toBe(200)
  })

  it('Seite ohne Attribut: Antwort unveraendert', async () => {
    dokument({ markdown: seite(''), translations: undefined })
    als(null)
    const { docMetaJson, chapters } = await (await holen()).json()
    expect(docMetaJson.markdown).toBe(seite(''))
    expect(docMetaJson.unbekanntes_feld).toBe('GEHEIM')
    expect(chapters).toHaveLength(1)
  })

  it('vertippter Schutz: lieber gar kein Text, laut gemeldet', async () => {
    const fehler = vi.spyOn(console, 'error').mockImplementation(() => {})
    dokument({ markdown: seite(' sichtbar=teilnemende') })
    als(null)
    const text = await (await holen()).text()
    expect(text).not.toMatch(/GEHEIM|OFFEN/)
    expect(fehler).toHaveBeenCalled()
  })
})

describe('Wir-Raum ueber den Link', () => {
  beforeEach(async () => { await anlegen(false) })

  it.each([null, FREMD])('%s: auch Fragen ohne Attribut geschuetzt, auch in der Uebersetzung', async (email) => {
    dokument({ banner_tag: 'BANNERTAG', contact_email: 'kontakt@example.org' })
    als(email)
    const text = await (await holen()).text()
    expect(text).not.toMatch(/GEHEIM|FRAGEN|BANNERTAG|kontakt@/)
    expect(text).toContain('OFFEN')
    expect(JSON.parse(text).docMetaJson.banner_hidden).toBe(true)
    expect([401, 404]).toContain((await holenSlug()).status)
  })

  it('Leserin sieht alles; mit ansicht=fremde sieht auch der Owner nur die Fassung der Fremden', async () => {
    als(LESERIN)
    expect(await (await holen()).text()).toMatch(/GEHEIM[\s\S]*FRAGEN/)
    als(OWNER)
    expect(await (await holen('&ansicht=fremde')).text()).not.toMatch(/GEHEIM|FRAGEN/)
    expect((await holen('&ansicht=anders')).status).toBe(400)
  })
})
