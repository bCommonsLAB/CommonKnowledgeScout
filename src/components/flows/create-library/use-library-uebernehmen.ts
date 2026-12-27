"use client"

/** Eine gerade angelegte Library in die Oberflaeche uebernehmen und zur aktiven machen. */

import { useCallback } from "react"
import { useSetAtom } from "jotai"
import { useLibraries, useSetActiveLibraryId, useSetLibraries } from "@ks/shell/react"
import { currentFolderIdAtom, folderItemsAtom, folderNavigationAtom, lastLoadedFolderAtom } from "@/atoms/library-atom"
import type { ClientLibrary } from "@/types/library"

export function useLibraryUebernehmen(): (neu: ClientLibrary) => void {
  const libraries = useLibraries()
  const setLibraries = useSetLibraries()
  const setActiveLibraryId = useSetActiveLibraryId()
  const setFolderNav = useSetAtom(folderNavigationAtom)
  const setFolderItems = useSetAtom(folderItemsAtom)
  const setLastLoadedFolder = useSetAtom(lastLoadedFolderAtom)
  const setCurrentFolderId = useSetAtom(currentFolderIdAtom)
  return useCallback((neu) => {
    setLibraries([...libraries, neu])
    // Ordner-Zustand der alten Library SYNCHRON vor dem Wechsel leeren (sonst Race beim ersten Laden).
    setFolderNav((state) => ({ ...state, folderCache: {} }))
    setFolderItems([])
    setLastLoadedFolder(null)
    setCurrentFolderId("root")
    setActiveLibraryId(neu.id)
  }, [libraries, setLibraries, setActiveLibraryId, setFolderNav, setFolderItems, setLastLoadedFolder, setCurrentFolderId])
}
