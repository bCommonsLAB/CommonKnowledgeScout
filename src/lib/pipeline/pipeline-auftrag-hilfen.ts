/**
 * @fileoverview Hilfen des Pipeline-Auftragsbauers (`pipeline-auftrag.ts`, Welle H6c).
 *
 * @module pipeline
 */

import type { MediaKind, JobType } from '@/lib/media-types'

/**
 * Gibt den korrekten Extract-Step-Namen für einen JobType zurück
 */
export function getExtractStepName(jobType: JobType): 'extract_pdf' | 'extract_audio' | 'extract_video' | 'extract_office' | 'extract_image' {
  switch (jobType) {
    case 'audio':
      return 'extract_audio'
    case 'video':
      return 'extract_video'
    case 'office':
      return 'extract_office'
    case 'image':
      return 'extract_image'
    default:
      return 'extract_pdf'
  }
}

/**
 * Gibt einen Standard-MIME-Type für einen MediaKind zurück
 */
export function getMimeTypeForMediaKind(kind: MediaKind): string {
  switch (kind) {
    case 'pdf':
      return 'application/pdf'
    case 'audio':
      return 'audio/*'
    case 'video':
      return 'video/*'
    case 'image':
      return 'image/*'
    case 'markdown':
      return 'text/markdown'
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    case 'xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    case 'pptx':
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    default:
      return 'application/octet-stream'
  }
}
