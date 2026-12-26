import * as React from "react"
import { UILogger } from "@/lib/debug/logger"
import { Button, Alert, AlertDescription } from '@ks/ui'
import { Upload, AlertTriangle, ArrowLeft, FileStack, Sidebar, LayoutList, Plus, FileX2, History } from "lucide-react"
import { UploadDialog } from "./upload-dialog"
import { StorageProvider } from "@/lib/storage/types"
import { useCallback } from "react"
import { useAtom, useAtomValue } from "jotai"
import { currentFolderIdAtom, folderNavigationAtom } from "@/atoms/library-atom"
import { useActiveLibrary } from "@ks/shell/react"
import { useTranslation } from '@ks/i18n/react'
import { useLibraryRole } from '@ks/module-explorer/react'
import { WerIstDabei } from './dabei/wer-ist-dabei'
import { Breadcrumb } from "./breadcrumb"
import { AudioRecorderClient } from "./audio-recorder-client"
import PdfBulkImportDialog from "./pdf-bulk-import-dialog"
import { SplitPdfPagesButton } from "./split-pdf-pages-button"
import { useFolderNavigation } from "@/hooks/use-folder-navigation"
import { useRouter } from "next/navigation"

interface LibraryHeaderProps {
  provider: StorageProvider | null
  onUploadComplete?: () => void
  error?: string | null
  children?: React.ReactNode
  isTreeVisible?: boolean
  onToggleTree?: () => void
  isCompactList?: boolean
  onToggleCompactList?: () => void
}

export function LibraryHeader({
  provider,
  onUploadComplete,
  error,
  children,
  isTreeVisible,
  onToggleTree,
  isCompactList,
  onToggleCompactList
}: LibraryHeaderProps) {
  const [isUploadOpen, setIsUploadOpen] = React.useState(false)
  const [isPdfBulkOpen, setIsPdfBulkOpen] = React.useState(false)
  const [currentFolderId] = useAtom(currentFolderIdAtom);
  const activeLibrary = useActiveLibrary();
  const folderNav = useAtomValue(folderNavigationAtom);
  const navigateToFolder = useFolderNavigation();
  const router = useRouter();
  const { t } = useTranslation();
  const { isMember } = useLibraryRole(activeLibrary?.id);

  // Aktueller Library-Name (für Root-Ebene)
  const currentLibraryName = React.useMemo(() => {
    return activeLibrary?.label || 'Library';
  }, [activeLibrary]);

  // Kompakter Pfadname (nur aktueller/übergeordneter Ordner), mobil mit Ellipsis
  const compactPathName = React.useMemo(() => {
    if (currentFolderId === 'root') return currentLibraryName;
    const folder = folderNav.folderCache?.[currentFolderId];
    return folder?.metadata?.name ?? '';
  }, [folderNav.folderCache, currentFolderId, currentLibraryName]);

  const parentId = React.useMemo(() => {
    if (currentFolderId === 'root') return null;
    const folder = folderNav.folderCache?.[currentFolderId];
    const pid = folder?.parentId;
    if (pid && pid.length > 0) return pid;
    return 'root';
  }, [folderNav.folderCache, currentFolderId]);

  const handleUploadComplete = useCallback(() => {
    UILogger.info('LibraryHeader', 'Upload completed');
    onUploadComplete?.();
    setIsUploadOpen(false);
  }, [onUploadComplete]);

  const handleUploadClick = useCallback(() => {
    UILogger.info('LibraryHeader', 'Upload button clicked');
    setIsUploadOpen(true);
  }, []);

  const handlePdfBulkClick = useCallback(() => {
    UILogger.info('LibraryHeader', 'PDF bulk button clicked');
    setIsPdfBulkOpen(true);
  }, []);

  return (
    <div className="border-b bg-background flex-shrink-0">
      {error && (
        <Alert variant="destructive" className="m-2">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {/* Telefon: Ordner und „Wer ist dabei?“ in der ersten Zeile, Werkzeuge darunter; sonst reicht die Breite nicht. */}
      <div className="flex flex-wrap items-center gap-x-3 px-4 py-2 sm:flex-nowrap">
        {/* Pfad / Breadcrumb: Desktop voll, mobil kompakt */}
        <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
          <div className="hidden sm:block">
            {children || <Breadcrumb />}
          </div>
          <div className="block sm:hidden text-xs text-muted-foreground truncate" title={compactPathName}>
            <div className="flex items-center gap-2">
              {parentId && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Zurück"
                  title="Zurück"
                  onClick={() => navigateToFolder(parentId)}
                >
                  <ArrowLeft className="h-4 w-4" />
                </Button>
              )}
              <span className="min-w-0 flex-1 truncate">{compactPathName}</span>
              <WerIstDabei libraryId={activeLibrary?.id} />
            </div>
          </div>
        </div>

        {/* Actions rechtsbündig, Icons only */}
        <div className="ml-auto flex items-center gap-1">
          <div className="hidden sm:contents"><WerIstDabei libraryId={activeLibrary?.id} /></div>
          {typeof isTreeVisible === 'boolean' && onToggleTree && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleTree}
              title={isTreeVisible ? 'Tree ausblenden' : 'Tree einblenden'}
              aria-label={isTreeVisible ? 'Tree ausblenden' : 'Tree einblenden'}
              aria-pressed={isTreeVisible}
              className={isTreeVisible ? 'bg-muted' : ''}
            >
              <Sidebar className="h-4 w-4" />
            </Button>
          )}

          {typeof isCompactList === 'boolean' && onToggleCompactList && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleCompactList}
              title={isCompactList ? 'Listenansicht' : 'Kompaktansicht'}
              aria-label={isCompactList ? 'Listenansicht' : 'Kompaktansicht'}
              aria-pressed={isCompactList}
              className={isCompactList ? 'bg-muted' : ''}
            >
              {/* Gleiches Icon; Tooltip unterscheidet */}
              <LayoutList className="h-4 w-4" />
            </Button>
          )}

          {isMember && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => router.push('/library/neues')}
              title={t('neues.titel')}
              aria-label={t('neues.titel')}
            >
              <History className="h-4 w-4" />
            </Button>
          )}

          {isMember && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => router.push('/library/reste')}
              title={t('reste.titel')}
              aria-label={t('reste.titel')}
            >
              <FileX2 className="h-4 w-4" />
            </Button>
          )}

          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              const params = new URLSearchParams()
              if (currentFolderId && currentFolderId !== 'root') {
                params.set('sourceFolderId', currentFolderId)
              }
              const qs = params.toString()
              router.push(qs ? `/library/create?${qs}` : '/library/create')
            }}
            title="Content erstellen"
            aria-label="Content erstellen"
          >
            <Plus className="h-4 w-4" />
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={handleUploadClick}
            title="Datei hochladen"
            aria-label="Datei hochladen"
          >
            <Upload className="h-4 w-4" />
          </Button>

          <Button
            variant="secondary"
            size="icon"
            onClick={handlePdfBulkClick}
            title="Verzeichnis verarbeiten"
            aria-label="Verzeichnis verarbeiten"
          >
            <FileStack className="h-4 w-4" />
          </Button>

          {/*
            PDF-Seiten-zu-Bilder-Button: nur sichtbar, wenn aktuell eine PDF selektiert ist.
            Folgefunktion zur Mistral-OCR-Transkription, legt Phase-1-Seitenbilder im
            Working-Verzeichnis neben der PDF ab. Re-fresht die Liste nach Erfolg.
          */}
          <SplitPdfPagesButton onCompleted={handleUploadComplete} />

          {/* Aufnahme als Icon-Button (mobil/desktop sichtbar) */}
          <AudioRecorderClient 
            onUploadComplete={handleUploadComplete}
          />
        </div>
      </div>

      <UploadDialog
        open={isUploadOpen}
        onOpenChange={(open) => {
          UILogger.info('LibraryHeader', 'Upload dialog state change', { open });
          setIsUploadOpen(open);
        }}
        provider={provider}
        currentFolderId={currentFolderId}
        onSuccess={handleUploadComplete}
      />

      <PdfBulkImportDialog
        open={isPdfBulkOpen}
        onOpenChange={(open) => {
          UILogger.info('LibraryHeader', 'PDF bulk dialog state change', { open });
          setIsPdfBulkOpen(open);
        }}
      />
    </div>
  )
}