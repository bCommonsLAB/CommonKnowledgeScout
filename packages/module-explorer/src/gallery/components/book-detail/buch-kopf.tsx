"use client";

/**
 * Kopf der Buchansicht (Owner 22.12.2026, Telefon): der Titel ueber die ganze Breite, darunter
 * links das Titelbild und rechts daneben alles Uebrige — Eckdaten, Fundstelle und Knoepfe.
 * Vorher stand der Titel in der schmalen Spalte neben dem Bild und die Metadaten in einer
 * eigenen Karte darunter; auf dem Telefon ging damit der halbe erste Bildschirm verloren.
 */

import type { ComponentType, ReactNode } from "react";
import { Badge } from "@ks/ui";
import { Calendar, FileText, MapPin, Tag } from "lucide-react";
import type { BookDetailData } from "../../../doc-meta/book-detail-mapper";
import type { GalleryImageProps } from "../../contexts/gallery-host-context";
import { QuellKnoepfe, Fundstelle } from "./quell-knoepfe";

function Eckdatum({ children }: { children: ReactNode }) {
  return <Badge variant="outline" className="text-xs">{children}</Badge>;
}

export function BuchKopf({ data, Bild }: { data: BookDetailData; Bild: ComponentType<GalleryImageProps> }) {
  const title = data.title || "—";
  const authors = Array.isArray(data.authors) ? data.authors : [];
  const topics = Array.isArray(data.topics) ? data.topics : [];
  return (
    <header className="mb-5" data-buch-kopf>
      <h1 className="text-xl font-bold leading-snug text-foreground break-words text-balance sm:text-2xl">{title}</h1>
      {authors.length > 0 && <p className="mt-1 text-sm text-muted-foreground sm:text-base">{authors.join(", ")}</p>}
      <div className="mt-3 flex items-start gap-4">
        {data.coverImageUrl && (
          <div className="flex h-[156px] w-[104px] shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-secondary sm:h-[204px] sm:w-[136px]">
            <Bild src={data.coverImageUrl} alt={title} width={136} height={204} className="h-full w-full object-cover" unoptimized />
          </div>
        )}
        {/* min-w-0: sonst waechst die Spalte auf schmalen Rahmen (Mobil, Embed) an langen Woertern ueber das Panel hinaus. */}
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {data.year !== undefined && <Eckdatum><Calendar className="mr-1 h-3 w-3" />{String(data.year)}</Eckdatum>}
            {data.pages !== undefined && <Eckdatum><FileText className="mr-1 h-3 w-3" />{String(data.pages)} Seiten</Eckdatum>}
            {data.region && <Eckdatum><MapPin className="mr-1 h-3 w-3" />{data.region}</Eckdatum>}
            {data.docType && <Eckdatum>{String(data.docType)}</Eckdatum>}
            {data.language && <Eckdatum>{String(data.language).toUpperCase()}</Eckdatum>}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground empty:hidden">
            <Fundstelle data={data} />
            {data.commercialStatus && <span>Status: {data.commercialStatus}</span>}
            {data.issue && <span>Ausgabe: {String(data.issue)}</span>}
          </div>
          <QuellKnoepfe data={data} />
        </div>
      </div>
      {topics.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <Tag className="h-3 w-3 text-muted-foreground" aria-label="Themen" />
          {topics.map((t) => (<Badge key={t} variant="secondary" className="text-xs">{t}</Badge>))}
        </div>
      )}
    </header>
  );
}
