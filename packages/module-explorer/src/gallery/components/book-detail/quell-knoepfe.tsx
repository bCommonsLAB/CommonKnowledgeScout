"use client";

/**
 * Knoepfe im Kopf der Buchansicht und die Fundstelle in den Metadaten
 * (Welle Q2, Konzept v6 §2). Vorher stand der Knopf zu `url` zweimal in
 * `book-detail.tsx` (mit und ohne Cover); jetzt einmal hier, dazu:
 *
 * - „Original öffnen“ bei `original_display: link` (Adresse `original_url`),
 *   nur wenn sie nicht schon der `url`-Knopf ist.
 * - die Fundstelle (`source`, `source_url`), immer wenn bekannt.
 */

import * as React from "react";
import { ExternalLink, FileText, Globe, Landmark } from "lucide-react";
import { useTranslation } from "@ks/i18n/react";
import type { BookDetailData } from "../../../doc-meta/book-detail-mapper";
import { fundstelleBeschriftung } from "../../../doc-meta/original-anzeige";
import { classifyReference } from "../../lib/reference-format";

const KNOPF = "inline-flex items-center min-h-11 gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors text-sm font-medium sm:min-h-0";

export function QuellKnoepfe({ data }: { data: BookDetailData }) {
  const { t } = useTranslation();
  const urlIsPdf = data.url ? classifyReference(data.url) === "pdf" : false;
  const original = data.original_url && data.original_url !== data.url ? data.original_url : undefined;
  if (!data.url && !original) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {original && (
        <a href={original} target="_blank" rel="noopener noreferrer" className={KNOPF}>
          <FileText className="w-4 h-4" />
          {t("original.openOriginal")}
          <ExternalLink className="w-3 h-3" />
        </a>
      )}
      {data.url && (
        <a href={data.url} target="_blank" rel="noopener noreferrer" className={KNOPF}>
          {urlIsPdf ? <FileText className="w-4 h-4" /> : <Globe className="w-4 h-4" />}
          {urlIsPdf ? "PDF öffnen" : "Quelle öffnen"}
          <ExternalLink className="w-3 h-3" />
        </a>
      )}
    </div>
  );
}

/** Fundstelle in den Metadaten: Name, mit Link, wenn die Adresse bekannt ist. */
export function Fundstelle({ data }: { data: BookDetailData }) {
  const { t } = useTranslation();
  const beschriftung = fundstelleBeschriftung({ fundstelleName: data.source, fundstelleUrl: data.source_url });
  if (!beschriftung) return null;
  return (
    <span className="inline-flex items-center gap-1">
      <Landmark className="w-3 h-3" aria-hidden />
      {t("original.source")}:{" "}
      {data.source_url ? (
        <a href={data.source_url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
          {beschriftung}
        </a>
      ) : (
        beschriftung
      )}
    </span>
  );
}
