/** Einladen ueber die echte Route, in eine beliebige Library. */
import { NextRequest } from 'next/server'
import { GET, POST } from '@/app/api/libraries/[id]/invites/route'
import type { EinladeRolle } from '@/types/library-einladung'
import { als } from './einladung.fixtures'

export async function ladeEin(libraryId: string, wer: string, emails: string[], rolle: EinladeRolle): Promise<void> {
  als(wer)
  const params = { params: Promise.resolve({ id: libraryId }) }
  const url = `http://localhost/api/libraries/${libraryId}/invites`
  const { stand } = (await (await GET(new NextRequest(url), params)).json()) as { stand: string }
  const res = await POST(new NextRequest(url, { method: 'POST', body: JSON.stringify({ personen: emails.map((email) => ({ email })), rolle, stand }) }), params)
  if (res.status !== 200) throw new Error(`Einladen: ${res.status} ${await res.text()}`)
}
