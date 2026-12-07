'use client'

import { useLayoutEffect, useState } from 'react'
import { useAtomValue, useSetAtom } from 'jotai'
import { localeAtom } from './locale-atom'
import { browserLocale } from '../locale'
import { ladeWoerterbuch, woerterbuchGeladen } from '../woerterbuch'

interface LocaleGateProps {
	children: React.ReactNode
}

/**
 * Einfaches Gate: Rendert Kinder erst, wenn die gewünschte Locale
 * (aus URL > Cookie > Browser) im Jotai-State gesetzt ist UND ihr Woerterbuch
 * geladen ist (Welle L1: der Browser holt nur die aktive Sprache).
 *
 * Wechselt die Sprache spaeter (anderes `?lang=`), holt das Gate das neue
 * Woerterbuch nach; bis es da ist, bleiben die Texte der alten Sprache stehen
 * (`uebersetze` in `woerterbuch.ts`). Scheitert der Abruf, wirft das Gate: die
 * Seite soll nicht still mit Schluesseln statt Texten weiterlaufen.
 */
export function LocaleGate({ children }: LocaleGateProps) {
	const currentLocale = useAtomValue(localeAtom)
	const setLocale = useSetAtom(localeAtom)
	const [ready, setReady] = useState(false)
	const [fehler, setFehler] = useState<Error | null>(null)

	// Schon beim ersten Zeichnen anfragen, nicht erst im Effekt: so laeuft der
	// Abruf neben dem Aufbau der Seite. Fehler behandelt der Effekt unten (derselbe Abruf).
	useState(() => {
		if (typeof window !== 'undefined') ladeWoerterbuch(browserLocale()).catch(() => undefined)
		return null
	})

	useLayoutEffect(() => {
		const desiredLocale = browserLocale()
		if (currentLocale !== desiredLocale) {
			setLocale(desiredLocale)
		}
		if (woerterbuchGeladen(desiredLocale)) {
			setReady(true)
			return
		}
		let aktiv = true
		ladeWoerterbuch(desiredLocale).then(
			() => { if (aktiv) setReady(true) },
			(grund: unknown) => {
				if (aktiv) setFehler(new Error(`Texte der Sprache "${desiredLocale}" konnten nicht geladen werden: ${grund instanceof Error ? grund.message : String(grund)}`))
			},
		)
		return () => { aktiv = false }
	}, [currentLocale, setLocale])

	if (fehler) throw fehler
	if (!ready) return null
	return <>{children}</>
}
