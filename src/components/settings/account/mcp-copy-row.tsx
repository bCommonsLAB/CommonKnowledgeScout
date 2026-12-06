"use client"

/**
 * @fileoverview Eine Zeile „Bezeichnung + Wert + Kopieren" fuer einmalig angezeigte Zugangsdaten.
 */

import { useState } from "react"
import { Button } from '@ks/ui'

export function CopyRow({ label, value, onError }: { label: string; value: string; onError: (m: string) => void }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      onError(`„${label}“ konnte nicht kopiert werden — bitte von Hand markieren und kopieren.`)
    }
  }
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="flex items-start gap-2">
        <code className="flex-1 rounded bg-muted px-2 py-1.5 text-xs break-all select-all">{value}</code>
        <Button variant="outline" size="sm" onClick={copy}>
          {copied ? "Kopiert" : "Kopieren"}
        </Button>
      </div>
    </div>
  )
}
