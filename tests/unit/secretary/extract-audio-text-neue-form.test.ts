import { describe, expect, it } from 'vitest'
import { extractSecretaryAudioText } from '@/lib/secretary/extract-audio-text'
describe('neue Secretary-Form', () => {
  it('Segmente mit Verlaesslichkeitswerten stoeren nicht, output_text gewinnt', () => {
    const text = extractSecretaryAudioText({ data: {
      output_text: 'Ganzer Text.', language: 'de',
      segments: [
        { segment_id: 0, start: 0, end: 5, text: 'Ganzer', speaker: null, title: null, avg_logprob: -0.2, compression_ratio: 1.1, no_speech_prob: 0.01, confidence: 0.8, quality_source: 'whisper' },
        { segment_id: 1, start: 5, end: 9, text: 'Text.', speaker: null, title: null, avg_logprob: -1.6, compression_ratio: 2.7, no_speech_prob: 0.65, confidence: 0.2, quality_source: 'whisper' },
      ],
      transcription: { text: 'Ganzer Text.' },
    } })
    expect(text).toBe('Ganzer Text.')
  })
})
