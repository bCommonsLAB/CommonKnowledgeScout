'use client'

/**
 * src/components/library/gallery/document-card/session-card.tsx
 *
 * SessionCard fuer detailViewType='session'.
 *
 * Aus document-card.tsx ausgegliedert (Welle 3-III-a, Schritt 1/N).
 *
 * YouTube-artiges Layout:
 * - Vollflaechiges Hintergrundbild (coverImage) mit Gradient-Overlay
 * - OBEN: Kurztitel + Sprecher + Organisation
 * - UNTEN: Datum links + Track-Badge rechts
 * - Hover-Effekte: Scale, Schatten, Linie unten
 * - Fallback ohne Bild: Blau-Cyan Gradient
 *
 * Verhalten 1:1 portiert — keine Logik-Aenderung.
 */

import React from 'react'
import { useGalleryHost } from '../../contexts/gallery-host-context'
import { Calendar } from 'lucide-react'
import type { DocCardMeta } from '../../lib/types'
import { SpeakerOrAuthorIcons } from '../speaker-icons'
import { SourceStarsBadge } from '../source-stars-badge'
import { SourceCommentsBadge } from '../source-comments-badge'

export interface SessionCardProps {
  doc: DocCardMeta
  onClick: () => void
  libraryId?: string
  onToggleFavorite?: (fileId: string) => void | Promise<void>
}

export function SessionCard({ doc, onClick, libraryId, onToggleFavorite }: SessionCardProps) {
  const { Bild } = useGalleryHost()
  // Thumbnail bevorzugen fuer Galerie-Performance, Fallback auf Original
  const displayImageUrl = doc.coverThumbnailUrl || doc.coverImageUrl

  // Sprecher-Namen als kommagetrennte Liste
  const speakerNames = Array.isArray(doc.speakers) && doc.speakers.length > 0
    ? doc.speakers.join(', ')
    : undefined

  // Datum formatieren (falls vorhanden)
  const formattedDate = doc.date
    ? new Date(doc.date).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric', year: 'numeric' })
    : undefined

  return (
    // Raster statt fester Hoehe (Befund 04.12.2026, Telefon fr): 16:9 ist die
    // MINDEST-Hoehe (Platzhalter in derselben Zelle); bricht ein uebersetzter Titel
    // um, waechst die Karte mit, statt die untere Zeile (Raum) zu ueberdecken.
    <article
      className='group relative grid overflow-hidden bg-muted rounded-lg shadow-md transition-all duration-300 hover:shadow-xl hover:scale-[1.02] cursor-pointer'
      onClick={onClick}
    >
      <div aria-hidden className='col-start-1 row-start-1 aspect-[16/9]' />
      {/* Hintergrundbild: Thumbnail bevorzugt fuer bessere Performance */}
      {displayImageUrl ? (
        <Bild
          src={displayImageUrl}
          alt={doc.shortTitle || doc.title || doc.fileName || 'Session'}
          fill
          className='object-cover transition-transform duration-500 group-hover:scale-105'
          loading='lazy'
          unoptimized
        />
      ) : (
        // Fallback: Blau-Cyan Gradient wenn kein Bild vorhanden
        <div className='absolute inset-0 bg-gradient-to-br from-blue-400 to-cyan-600' />
      )}

      {/* Blende: Sehr dezent, damit das Cover klarer sichtbar bleibt */}
      <div className='absolute inset-0 bg-gradient-to-b from-black/20 via-black/10 to-black/30' />

      {/* Content Container */}
      <div className='relative col-start-1 row-start-1 flex flex-col justify-between gap-3 p-4'>
        {/* OBEN: Sterne/Kommentare + Jahr in einer eigenen Zeile, darunter Titel +
            Sprecher-Namen. Frueher lagen die Sterne absolut ueber dem Titel und
            verdeckten seinen Anfang (Befund 09.12.2026); die Zeile verschwindet,
            wenn nichts darin steht. */}
        <div className='flex flex-col gap-2'>
          <div className='flex items-center gap-1.5 empty:hidden'>
            <SourceStarsBadge
              libraryId={libraryId}
              fileId={doc.fileId}
              isFavorite={doc.isFavorite === true}
              favoriteCount={doc.favoriteCount}
              favoriteVoters={doc.favoriteVoters}
              onToggleFavorite={onToggleFavorite}
              variant='light'
            />
            <SourceCommentsBadge
              libraryId={libraryId}
              fileId={doc.fileId}
              commentCount={doc.commentCount}
              variant='light'
            />
            {doc.year ? (
              <div className='ml-auto rounded-full px-2 py-0.5 text-xs font-semibold backdrop-blur-sm bg-black/30 text-white'>
                {String(doc.year)}
              </div>
            ) : null}
          </div>
          <div>
            <h3 className='text-lg font-semibold leading-tight text-white drop-shadow-lg line-clamp-2'>
              {doc.shortTitle || doc.title || doc.fileName || 'Session'}
            </h3>
            {speakerNames && (
              <p className='text-sm text-white/90 mt-1 drop-shadow-lg line-clamp-1'>
                {speakerNames}
              </p>
            )}
          </div>
        </div>

        {/* UNTEN: Speaker-Icons + Datum/Track */}
        <div className='flex flex-col gap-1'>
          <SpeakerOrAuthorIcons doc={doc} compact />
          <div className='flex items-end justify-between gap-2'>
            <span className='shrink-0 text-xs text-white/80 drop-shadow-lg flex items-center gap-1'>
              {formattedDate && (
                <>
                  <Calendar className='w-3 h-3' />
                  {formattedDate}
                </>
              )}
            </span>
            {doc.track && (
              <div className='min-w-0 truncate rounded-full px-2.5 py-1 text-xs font-medium backdrop-blur-sm bg-white/20 text-white'>
                {doc.trackLabel || doc.track}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Hover-Linie unten */}
      <div className='absolute inset-x-0 bottom-0 h-1 bg-primary scale-x-0 group-hover:scale-x-100 transition-transform duration-300 origin-left' />
    </article>
  )
}
