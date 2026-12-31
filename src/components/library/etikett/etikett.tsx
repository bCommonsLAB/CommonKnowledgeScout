'use client'

/** Das Etikett selbst, in Millimetern: Vorschau und Druck zeigen dasselbe. */

import QRCode from 'react-qr-code'
import type { EtikettFormat } from '@/lib/etikett/etikett-formate'

export interface EtikettInhalt {
  adresse: string
  /** z. B. Modell */
  titel: string
  /** z. B. Gerätetyp */
  art?: string
  /** Unterscheidet baugleiche Geräte. */
  kennung: string
  /** Logo der Library (`publicPublishing.logoUrl`), falls eines gesetzt ist. */
  logoUrl?: string
}

/** Rand in mm: zugleich die Ruhezone, die ein QR-Code zum Lesen braucht. */
const RAND = 3

interface EtikettProps {
  inhalt: EtikettInhalt
  format: EtikettFormat
  /** Erst mit geladenem Logo drucken; `false` = nicht ladbar. */
  onLogo?: (geladen: boolean) => void
}

export function Etikett({ inhalt, format, onLogo }: EtikettProps) {
  const code = format.hoehe - 2 * RAND
  return (
    <div
      data-etikett
      className="flex items-center overflow-hidden bg-white text-black shadow"
      style={{ width: `${format.breite}mm`, height: `${format.hoehe}mm`, padding: `${RAND}mm`, gap: '2mm', boxSizing: 'border-box' }}
    >
      <QRCode value={inhalt.adresse} level="M" bgColor="#ffffff" fgColor="#000000" style={{ width: `${code}mm`, height: `${code}mm`, flexShrink: 0 }} />
      <div className="flex min-w-0 flex-1 flex-col justify-center" style={{ height: `${code}mm`, lineHeight: 1.15 }}>
        {inhalt.logoUrl ? (
          // Das Logo gibt nach, wenn der Text Platz braucht (kleine Etiketten, lange Modellnamen).
          // eslint-disable-next-line @next/next/no-img-element
          <img src={inhalt.logoUrl} alt="" onLoad={() => onLogo?.(true)} onError={() => onLogo?.(false)} className="min-h-0 w-full object-contain object-left" style={{ flex: '0 1 auto', maxHeight: '45%', marginBottom: '1mm' }} />
        ) : null}
        <div className="line-clamp-4 shrink-0 break-words font-bold" style={{ fontSize: '8pt' }}>{inhalt.titel}</div>
        {inhalt.art ? <div className="shrink-0" style={{ fontSize: '7pt', marginTop: '0.5mm' }}>{inhalt.art}</div> : null}
        <div className="shrink-0 break-words" style={{ fontSize: '6pt', marginTop: '1mm' }}>{inhalt.kennung}</div>
      </div>
    </div>
  )
}
