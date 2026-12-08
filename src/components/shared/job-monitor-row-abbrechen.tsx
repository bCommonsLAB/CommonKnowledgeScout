"use client";

/**
 * @fileoverview Knopf „Abbrechen“ einer Zeile im Auftrags-Panel (Welle H4).
 *
 * Nur fuer wartende oder laufende Auftraege; mit Inline-Bestaetigung wie
 * „Loeschen“. Abgebrochen heisst gescheitert, nicht erledigt — der Auftrag
 * steht danach auf „failed“ und laesst sich neu einreihen.
 */
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { Ban, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ks/ui";

export function JobMonitorAbbrechenKnopf({ jobId, onAbort }: { jobId: string; onAbort: (jobId: string) => Promise<void> }) {
  const [bestaetigen, setBestaetigen] = useState(false);
  const [laeuft, setLaeuft] = useState(false);

  const klick = useCallback(async () => {
    if (laeuft) return;
    if (!bestaetigen) {
      setBestaetigen(true);
      return;
    }
    setLaeuft(true);
    try {
      await onAbort(jobId);
      toast.success("Auftrag abgebrochen");
    } catch (err) {
      toast.error(`Abbrechen fehlgeschlagen: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLaeuft(false);
      setBestaetigen(false);
    }
  }, [bestaetigen, jobId, laeuft, onAbort]);

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={() => void klick()}
          onBlur={() => { if (!laeuft) setBestaetigen(false); }}
          disabled={laeuft}
          className={cn(
            "pointer-events-auto inline-flex items-center justify-center rounded p-0.5 hover:bg-muted disabled:opacity-50",
            bestaetigen && "bg-destructive/10",
          )}
          aria-label={bestaetigen ? "Abbrechen bestätigen" : "Auftrag abbrechen"}
        >
          {bestaetigen
            ? <Check className="h-3.5 w-3.5 text-destructive" />
            : <Ban className={cn("h-3.5 w-3.5 text-destructive", laeuft && "animate-pulse")} />}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{bestaetigen ? "Erneut klicken zum Bestätigen" : "Auftrag abbrechen"}</TooltipContent>
    </Tooltip>
  );
}
