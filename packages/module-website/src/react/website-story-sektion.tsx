'use client'

/**
 * Die Story-Sektion der Website-Landingpage (Welle N1, Plan
 * website-story-sektion): der Chat der Library auf der Startseite — EINE
 * Fragebox (R1, 24.11.2026), darunter die Beispielfragen und NUR die juengste
 * Antwort (Owner 08.11.2026: wie eine Suche, nicht wie ein Chat; aeltere Fragen
 * erreicht der Verweis in den Story-Modus). Die Box enthaelt die gestellte Frage
 * und bleibt editierbar; jede angebotene Frage (Beispiel, populaer, Thema,
 * Weiterfrage) fuellt die Box und wird sofort gestellt. „Erst fragen, dann
 * einstellen": kein Dialog beim Betreten, Perspektive nur per Knopf, Belege als Blatt.
 *
 * Komponiert `@ks/module-story`, kopiert nichts aus `StoryRoot`. Der Konversationsblock mit den
 * Karten-Darstellungen (`cards=column|inline`) liegt in `website-story-konversation.tsx`; der
 * Marker `rules=<name>` legt den Regelsatz der Library fuer diese Sektion fest — als Vorgabe: Hat
 * die Library Regelsaetze mit Bezeichnung, waehlt der Besucher die Art der Antwort (`use-antwort-art.ts`).
 *
 * WE3: ohne App-Bindung — den Rest reicht der Gastgeber herein
 * (`WebsiteStoryGastgeber`), jeder Weg hinaus geht ueber `WebsiteNavigation`.
 */

import { useCallback, useMemo, useRef, useState } from 'react'
import { useSetAtom } from 'jotai'
import { useTranslation } from '@ks/i18n/react'
import type { DocCardMeta } from '@ks/contracts'
import { chatReferencesAtom } from '@ks/module-explorer/react'
import { StoryEingabeInline, type Nachricht } from '@ks/module-story/react'
import {
  type HeadingCase,
  type WebsiteSection,
  type SiteThemeResolved,
  storyBloecke,
  eintragsBezeichnung,
  type BezeichnungQuelle,
  type WebsiteNavigation,
} from '..'
import { getEffectiveDocumentNavigationSlug } from '@ks/util'
import { StoryFragenKacheln, WebsiteStorySektionRahmen } from './website-story-sektion-rahmen'
import { StoryBeispiele } from './website-story-beispiele'
import { StoryFrageLeiste } from './website-story-frage-leiste'
import { useStoryVollbild } from './use-story-vollbild'
import { useBildschirmFest } from './use-ueberlagerung'
import { useStoryWeiche } from './use-story-weiche'
import { useFrageAuftrag } from './use-story-frage-auftrag'
import { WebsiteStoryBelege } from './website-story-belege'
import { wegGehen } from './use-website-story-navigation'
import { useBelegDokumente, useWebsiteStory, type BelegeBlatt } from './use-website-story'
import type { WebsiteStoryGastgeber } from './website-story-gastgeber'
import { useStoryTeppich } from './use-story-teppich'
import { useAntwortArt } from './use-antwort-art'
import { StoryStatus } from './website-story-status'
import { StoryEinstellungenZeile } from './website-story-einstellungen'
import { StoryPopulaereFragen } from './website-story-populaer'
import { StoryFruehereFragen } from './website-story-fruehere'
import { StoryWeiche } from './website-story-weiche'
import { WebsiteStoryKonversation } from './website-story-konversation'

export interface WebsiteStorySektionProps {
  libraryId: string
  section: WebsiteSection
  headingCase?: HeadingCase
  theme?: SiteThemeResolved
  /** WE3: was die Sektion von der Seite braucht, auf der sie steht. */
  gastgeber: WebsiteStoryGastgeber
  navigation: WebsiteNavigation
  /** Galerie-Texte der Library (`publicPublishing.gallery`): Bezeichnung der Eintraege (`itemLabel`/`itemLabelPlural`). */
  galleryTexte?: BezeichnungQuelle
}

export function WebsiteStorySektion(p: WebsiteStorySektionProps) {
  const { t } = useTranslation()
  const { gastgeber, navigation } = p
  const art = useAntwortArt(gastgeber.antwortArten, p.libraryId, p.section.rules)
  const s = useWebsiteStory(gastgeber, p.libraryId, p.section.filter, art.regelsatz)
  const setChatReferences = useSetAtom(chatReferencesAtom)
  // Vor der ersten Antwort waehlt der Besucher ihre Art (`use-story-weiche.ts`).
  const { text, setText, gestellt, senden, antwortSchliessen, offen: weiche } = useStoryWeiche(s, art)
  const [perspektiveOffen, setPerspektiveOffen] = useState(false)
  const dialogAuf = gastgeber.perspektiveDialog ? () => setPerspektiveOffen(true) : undefined
  const [blatt, setBlatt] = useState<BelegeBlatt | null>(null)
  const [blattOffen, setBlattOffen] = useState(false)
  const [detail, setDetail] = useState<{ doc: DocCardMeta; page?: number } | null>(null)
  const mitDetail = gastgeber.detail !== undefined
  const dokumentOeffnen = useCallback((doc: DocCardMeta, page?: number) => {
    setBlattOffen(false)
    if (mitDetail) return setDetail({ doc, page })
    const slug = getEffectiveDocumentNavigationSlug(doc)
    if (slug) wegGehen(navigation, { art: 'dokument', slug })
    else console.error('[WebsiteStorySektion] Dokument ohne Slug — nichts zu oeffnen', doc)
  }, [mitDetail, navigation])
  const belegDocs = useBelegDokumente(gastgeber.instanz, p.libraryId, blatt?.references ?? [], s.sessionHeaders)
  const bloecke = useMemo(() => storyBloecke(p.section), [p.section])
  // Bezeichnung der Eintraege (Owner 09.11.2026): „Vortraege" statt „Quellen", einsprachig je Library.
  const bezeichnung = useMemo(() => eintragsBezeichnung(p.galleryTexte, t), [p.galleryTexte, t])

  // 18.11.2026: Frage aus der Themen-Sektion (`layout=topics`) — einmal annehmen, hinaufrollen, stellen.
  const anker = useRef<HTMLDivElement>(null)
  useFrageAuftrag(anker, { laedt: s.loading, fehler: Boolean(s.error), laeuft: s.k.laeuft }, senden, setText)

  const belegeOeffnen = useCallback(
    (antwort: Nachricht) => {
      const references = antwort.belege ?? []
      setBlatt({ references, queryId: antwort.queryId ?? null })
      setBlattOffen(true)
      // Die Galerie laedt die zitierten Dokumente nach (additionalDocs), damit `?doc=` sie findet.
      setChatReferences({ references, queryId: antwort.queryId })
    },
    [setChatReferences],
  )

  // T2/T3: Teppich der Dokumente hinter der Sektion (`use-story-teppich.tsx`).
  const fest = useBildschirmFest(anker)
  const teppich = useStoryTeppich(gastgeber, p.libraryId, s, dokumentOeffnen, p.section.animation ?? 'schwarm', fest)
  // R3: auf dem Telefon laeuft die Frage im Vollbild (`use-story-vollbild.ts`).
  const v = useStoryVollbild(anker, s.k.laeuft, fest, gastgeber.zurueckTaste)
  const platzhalter = p.section.placeholder ?? gastgeber.eingabe.platzhalter
  const anzahl = s.paare.length
  const status = <StoryStatus anzahl={anzahl} filter={p.section.filter} />

  let inhalt, eingabe
  if (s.loading) inhalt = <p className="mt-4 text-sm text-neutral-500">{t('website.story.laden')}</p>
  else if (s.error) inhalt = <p className="mt-4 text-sm text-destructive" role="alert">{s.error}</p>
  else {
    const konversation = s.sichtbar.paar !== null || s.k.laeuft || s.k.fehler
    inhalt = (
      <>
        {weiche && <StoryWeiche libraryId={p.libraryId} instanz={gastgeber.instanz} art={art} frage={text} rahmen={{ perspektive: gastgeber.perspektive, antwortLaenge: s.k.antwortLaenge, filter: p.section.filter }} headers={s.sessionHeaders as Record<string, string>} />}
        {(!v.vollbild || !(konversation || weiche)) && (bloecke.fragen.length > 0 || bloecke.populaer !== null) && (
          <StoryBeispiele eingeklappt={Boolean(konversation) || weiche} frage={gestellt}>
            <StoryFragenKacheln fragen={bloecke.fragen} onFrage={senden} gesperrt={s.k.laeuft} />
            {bloecke.populaer !== null && <StoryPopulaereFragen instanz={gastgeber.instanz} libraryId={p.libraryId} n={bloecke.populaer} onFrage={senden} gesperrt={s.k.laeuft} />}
          </StoryBeispiele>
        )}
        {konversation && (
          <WebsiteStoryKonversation
            libraryId={p.libraryId}
            s={s}
            gastgeber={gastgeber}
            navigation={navigation}
            cards={p.section.cards ?? 'hidden'}
            bezeichnung={bezeichnung}
            markenAnfangsVerborgen={p.section.citationsVisible === false}
            onFrage={senden}
            onBelege={belegeOeffnen}
            onDokument={dokumentOeffnen}
            onGraph={teppich.graphZeigen}
            onAnpassen={dialogAuf}
            onSchliessen={v.vollbild ? undefined : antwortSchliessen}
            artReiter={art.reiter}
          />
        )}
        {!konversation && <StoryFruehereFragen paare={s.paare} fruehere={s.sichtbar.fruehere} navigation={navigation} />}
      </>
    )
    // R5: Im Vollbild ist die Box gross, solange eine neue Frage entsteht — sonst die schmale Zeile ueber der Antwort.
    const rechnet = s.k.laeuft || teppich.rahmen.fragt === true
    const schreibt = v.vollbild && !rechnet && !weiche && (gestellt === undefined || text !== gestellt)
    // Vollbild: Box niedrig beim Rechnen UND ueber der fertigen Antwort (29.11.2026).
    const kompakt = v.vollbild && !schreibt
    // Die Einstellungen stehen IMMER da (Owner 01.12.2026), auf jeder Breite: in der Seite unter der
    // Fragebox, im Vollbild unten am Bildschirm. Wer sie beim Rechnen aendert, startet die Frage neu.
    // Die Zeile ersetzt das Regler-Symbol in der Box. Im Vollbild weicht sie nur dem offenen Dialog.
    const zeile = gastgeber.perspektiveDialog && !(v.vollbild && perspektiveOffen) && <StoryEinstellungenZeile fest={v.vollbild} deckend={!rechnet} perspektive={gastgeber.perspektive} antwortLaenge={s.k.antwortLaenge} onClick={() => setPerspektiveOffen(true)} />
    eingabe = <><StoryEingabeInline className={v.vollbild ? '' : 'mt-6'} gross={schreibt} kompakt={kompakt} onFokus={v.oeffnen} text={text} setText={setText} onSenden={() => senden(text)} laeuft={s.k.laeuft} placeholder={platzhalter} />{zeile}</>
  }

  return (
    <>
      {/* Anker fuer Fragen aus der Themen-Sektion: die Seite rollt hierher. */}
      <div ref={anker} className="scroll-mt-4" style={v.platz}>
        <WebsiteStorySektionRahmen section={p.section} headingCase={p.headingCase} theme={p.theme} status={status} {...teppich.rahmen} eingabe={eingabe} vollbild={v.vollbild} onVollbildZu={v.schliessen}>
          {inhalt}
        </WebsiteStorySektionRahmen>
      </div>
      <StoryFrageLeiste anker={anker} text={platzhalter ?? t('chat.input.askQuestion')} aus={!fest || v.vollbild || s.loading || Boolean(s.error)} />
      {perspektiveOffen && gastgeber.perspektiveDialog?.({ offen: perspektiveOffen, onOpenChange: setPerspektiveOffen, antwortLaenge: { wert: s.k.antwortLaenge, onWahl: s.k.setAntwortLaenge }, antwortArt: art.wahl })}
      {blatt && (
        <WebsiteStoryBelege
          libraryId={p.libraryId}
          offen={blattOffen}
          onOpenChange={setBlattOffen}
          references={blatt.references}
          usedDocs={belegDocs}
          katalogAnzahl={s.katalogAnzahl}
          navigation={navigation}
          markenFarbe={p.theme?.accentInk}
          titel={bezeichnung.blattTitel}
          onDokument={dokumentOeffnen}
        />
      )}
      {detail && gastgeber.detail?.({ doc: detail.doc, page: detail.page, onClose: () => setDetail(null) })}
    </>
  )
}
