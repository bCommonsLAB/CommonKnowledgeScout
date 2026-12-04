/**
 * ADR 0013: Fassungen der Veroeffentlichungs-Texte bleiben beim Speichern
 * erhalten und lassen sich feldweise setzen und loeschen — derselbe Merge
 * fuer Formular-Route und Bruecke.
 */
import { describe, expect, it } from 'vitest'
import {
  geaenderteFelder, mergePublicPublishing, validierePublicPublishing, type PublicPublishing,
} from '@/lib/services/public-publishing-validation'
import { normalizeChatConfig } from '@/lib/chat/config'
import { wendeVariantenAn } from '@/lib/mcp/konfiguration-varianten'

const alt: PublicPublishing = {
  slugName: 'cop', publicName: 'COP Climate Conferences', description: 'Sessions of the COP', isPublic: true,
  localized: { fr: { publicName: 'Conférences climat COP' } },
  gallery: { headline: 'Discover', menuLabel: 'Sessions', localized: { fr: { headline: 'Découvrez', menuLabel: 'Séances' } } },
  mitreden: { headline: 'Join', href: '/x', localized: { de: { headline: 'Mitreden' } } },
}

describe('mergePublicPublishing mit Fassungen', () => {
  it('ein Formular-Speichern ohne Fassungen laesst alle Fassungen stehen', () => {
    const neu = mergePublicPublishing(alt, { gallery: { headline: 'Discover the sessions' } }, 'COP')
    expect(neu.localized).toEqual(alt.localized)
    expect(neu.gallery).toEqual({ headline: 'Discover the sessions', menuLabel: 'Sessions', localized: alt.gallery?.localized })
    expect(neu.mitreden?.localized).toEqual({ de: { headline: 'Mitreden' } })
    expect(validierePublicPublishing(neu)).toBeNull()
  })

  it('setzt Fassungen feldweise und loescht mit ""', () => {
    const neu = mergePublicPublishing(alt, {
      fassungen: {
        fr: { gallery: { menuLabel: '' , filterDescription: 'Filtrer par thème' }, publicName: '' },
        it: { story: { topicsTitle: 'Temi' } },
      },
    }, 'COP')
    expect(neu.localized).toBeUndefined()
    expect(neu.gallery?.localized).toEqual({ fr: { headline: 'Découvrez', filterDescription: 'Filtrer par thème' } })
    expect(neu.story).toEqual({ localized: { it: { topicsTitle: 'Temi' } } })
    // showOnHomepage/requiresAuth/siteEnabled meldet die Vorlage hier nur, weil `alt` sie nicht traegt.
    const geaendert = geaenderteFelder(alt, neu).filter((f) => !['showOnHomepage', 'requiresAuth', 'siteEnabled'].includes(f))
    expect(geaendert).toEqual(['gallery', 'story', 'localized'])
  })

  it('weist ein unbekanntes Feld in einer Fassung ab', () => {
    const kaputt = { ...alt, mitreden: { ...alt.mitreden, localized: { fr: { href: '/y' } } } } as PublicPublishing
    expect(validierePublicPublishing(kaputt)).toMatch(/mitreden\.localized\.fr\.href/)
  })
})

describe('Chat-Schema behaelt Fassungen', () => {
  it('Chat-Texte, Facetten, Woerterbuch und Regelsaetze tragen `localized` durch die Normalisierung', () => {
    const chat = normalizeChatConfig({
      placeholder: 'Ask', localized: { fr: { placeholder: 'Demandez' } },
      antwortregelnVarianten: { kurz: { text: 'R', label: 'Short', localized: { fr: { label: 'Court' } } } },
      gallery: { facets: [{ metaKey: 'themes', label: 'Theme', type: 'string[]', localized: { fr: { label: 'Thème' } },
        werte: [{ wert: 'gender', label: 'Gender', localized: { fr: { label: 'Genre' } } }] }] },
    })
    expect(chat.localized).toEqual({ fr: { placeholder: 'Demandez' } })
    expect(chat.antwortregelnVarianten?.kurz).toEqual({ text: 'R', label: 'Short', localized: { fr: { label: 'Court' } } })
    const themes = chat.gallery.facets.find((f) => f.metaKey === 'themes')
    expect(themes?.localized).toEqual({ fr: { label: 'Thème' } })
    expect(themes?.werte?.[0].localized).toEqual({ fr: { label: 'Genre' } })
  })

  it('weist eine unbekannte Sprache ab', () => {
    expect(() => normalizeChatConfig({ localized: { pt: { placeholder: 'x' } } })).toThrow(/pt: unbekannte Sprache/)
  })
})

describe('Bezeichnungen der Regelsaetze ueber die Bruecke', () => {
  it('Text-Update laesst Fassungen stehen, Bezeichnungs-Update merged sie feldweise', () => {
    const roh = { kurz: { text: 'R', label: 'Short', localized: { fr: { label: 'Court', description: 'Un paragraphe' } } } }
    const nachText = wendeVariantenAn(roh, { kurz: 'R2' }, undefined)
    expect(nachText.varianten.kurz).toEqual({ text: 'R2', label: 'Short', localized: roh.kurz.localized })
    const nachLabel = wendeVariantenAn(roh, undefined, { kurz: { label: 'Short', localized: { fr: { description: '' }, de: { label: 'Kurz' } } } })
    expect(nachLabel.varianten.kurz).toEqual({ text: 'R', label: 'Short', localized: { fr: { label: 'Court' }, de: { label: 'Kurz' } } })
    expect(nachLabel.geaendert).toEqual(['bezeichnungen.kurz'])
  })
})
