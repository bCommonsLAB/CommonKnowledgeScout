# --- Build Stage ---
FROM node:22-alpine AS builder

WORKDIR /app

# Build-Args für Umgebungsvariablen definieren
ARG NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
ARG CLERK_SECRET_KEY
ARG NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
ARG NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up
ARG NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL=/
ARG NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL=/
ARG MONGODB_URI
ARG MONGODB_DATABASE_NAME
ARG MONGODB_COLLECTION_NAME

# Umgebungsvariablen setzen (mit Dummy-Werten als Fallback für den Build)
ENV NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=${NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:-dummy_pk_test_placeholder}
ENV CLERK_SECRET_KEY=${CLERK_SECRET_KEY:-dummy_sk_test_placeholder}
ENV NEXT_PUBLIC_CLERK_SIGN_IN_URL=${NEXT_PUBLIC_CLERK_SIGN_IN_URL:-/sign-in}
ENV NEXT_PUBLIC_CLERK_SIGN_UP_URL=${NEXT_PUBLIC_CLERK_SIGN_UP_URL:-/sign-up}
# DEPRECATED: NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL und NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL werden nicht mehr verwendet
ENV MONGODB_URI=${MONGODB_URI:-mongodb://localhost:27017/dummy}
ENV MONGODB_DATABASE_NAME=${MONGODB_DATABASE_NAME:-dummy}
ENV MONGODB_COLLECTION_NAME=${MONGODB_COLLECTION_NAME:-dummy}

# Anmelde-Modus (Welle O1, ADR 0013): Das Server-Image laeuft mit Clerk.
# Ohne KS_AUTH_MODE startet die Anmelde-Schicht nicht (kein stiller Standard).
ENV KS_AUTH_MODE=clerk
# Medienablage (Welle O2): Das Server-Image legt Medien in Azure Blob ab.
ENV KS_MEDIA_MODE=azure
# Datenhaltung (Welle P1): Der Server bleibt auf MongoDB (E12).
ENV KS_DB_MODE=mongodb

# Build-Zeit Flag setzen
ENV NEXT_RUNTIME=build

# pnpm installieren
RUN corepack enable && corepack prepare pnpm@9.15.3 --activate

# Python und MkDocs für Dokumentations-Build installieren
# Verwende --break-system-packages, da wir in einem isolierten Docker-Container sind
RUN apk add --no-cache python3 py3-pip && \
    pip3 install --break-system-packages --no-cache-dir mkdocs-material mkdocs-print-site-plugin

# Nur die notwendigen Dateien kopieren
COPY package.json pnpm-lock.yaml ./
# COPY .npmrc ./  # entfernt, da nicht vorhanden
RUN pnpm install --frozen-lockfile

# Restlichen Code kopieren
COPY . .

# Footer-Dateien vor Docs-Build sichern (MkDocs überschreibt public/docs komplett)
RUN mkdir -p /tmp/footer-backup && \
    if [ -d "/app/public/docs/footer" ]; then \
      cp -r /app/public/docs/footer /tmp/footer-backup/; \
    fi

# Dokumentation bauen (muss vor Next.js Build passieren, damit public/docs vorhanden ist)
RUN pnpm docs:build || echo "Warnung: Docs-Build fehlgeschlagen, fahre fort..."

# Footer-Dateien nach Docs-Build wiederherstellen
RUN if [ -d "/tmp/footer-backup/footer" ]; then \
      mkdir -p /app/public/docs/footer && \
      cp -r /tmp/footer-backup/footer/* /app/public/docs/footer/; \
    fi

# Next.js Build
RUN pnpm build

# --- Runtime Stage ---
FROM node:22-alpine AS runner

WORKDIR /app

# Runtime-Umgebungsvariablen
ARG NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
ARG CLERK_SECRET_KEY
ARG NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
ARG NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up
ARG NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL=/
ARG NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL=/
ARG MONGODB_URI
ARG MONGODB_DATABASE_NAME
ARG MONGODB_COLLECTION_NAME

# Umgebungsvariablen setzen (zur Runtime die echten Werte verwenden)
ENV NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=${NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY}
ENV CLERK_SECRET_KEY=${CLERK_SECRET_KEY}
ENV NEXT_PUBLIC_CLERK_SIGN_IN_URL=${NEXT_PUBLIC_CLERK_SIGN_IN_URL}
ENV NEXT_PUBLIC_CLERK_SIGN_UP_URL=${NEXT_PUBLIC_CLERK_SIGN_UP_URL}
# DEPRECATED: NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL und NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL werden nicht mehr verwendet
ENV MONGODB_URI=${MONGODB_URI}
ENV MONGODB_DATABASE_NAME=${MONGODB_DATABASE_NAME}
ENV MONGODB_COLLECTION_NAME=${MONGODB_COLLECTION_NAME}

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_RUNTIME=runtime
# Anmelde-Modus (Welle O1, ADR 0013): Prod und Kundenserver laufen mit Clerk.
# Ausdruecklich gesetzt; eine Umgebungsvariable im Deployment ueberschreibt ihn.
ENV KS_AUTH_MODE=clerk
# Medienablage (Welle O2): Prod und Kundenserver legen Medien in Azure Blob ab.
# Ausdruecklich gesetzt; ohne KS_MEDIA_MODE scheitert jeder Medienzugriff laut.
ENV KS_MEDIA_MODE=azure
# Datenhaltung (Welle P1): Prod und Kundenserver bleiben auf MongoDB (E12).
# Ausdruecklich gesetzt; ohne KS_DB_MODE scheitern Vorlagen, Sprachmodelle und Verbrauch laut.
ENV KS_DB_MODE=mongodb

# pnpm installieren
RUN corepack enable && corepack prepare pnpm@9.15.3 --activate

# Nur die notwendigen Dateien kopieren
COPY --from=builder /app/package.json ./
COPY --from=builder /app/pnpm-lock.yaml ./
COPY --from=builder /app/next.config.js ./next.config.js
COPY --from=builder /app/.next ./.next
# Public-Ordner kopieren (inkl. Markdown-Dateien für Footer)
# Verwende --chown für korrekte Berechtigungen
# Footer-Dateien wurden bereits im Builder-Stage nach dem Docs-Build wiederhergestellt
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder /app/node_modules ./node_modules
# Erweiterungs-Bausteine der MCP-Bruecke: `/api/account/mcp-extension` liest
# manifest.json und server/proxy.js zur LAUFZEIT von der Platte
# (process.cwd() + extensions/) und baut daraus das .mcpb-Bundle. Ohne diese
# Zeile existiert der Ordner im Image nicht, und der Download scheitert erst
# beim Nutzer mit ENOENT — im Repo und im Builder ist alles da, nur hier nicht
# (Live-Befund 28.08.2026). Nicht entfernen, ohne die Route mit umzustellen.
COPY --from=builder /app/extensions ./extensions

# Migrationen der PostgreSQL-Datenhaltung (ADR 0013): migrationsOrdner() in
# src/lib/db/postgres.ts liest sie zur LAUFZEIT aus process.cwd() + drizzle/.
COPY --from=builder /app/drizzle ./drizzle

# Optional: falls du eine .env.production hast
# COPY .env.production .env

EXPOSE 3000

# Startbefehl
CMD ["pnpm", "start"] 