"use client";

import { useState, useSyncExternalStore } from "react";
import { AlertTriangle, Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { downloadBackup } from "@/features/import/services/backup-export";
import { buildCurrentBackup } from "@/features/import/services/backup-layout";
import { useT } from "@/lib/i18n/context";
import {
  hasUnsavedLocalChanges,
  subscribeToSaveFailures,
} from "@/lib/storage/indexeddb-storage";

/**
 * Shown while a change could not be written to IndexedDB, so it would be
 * lost on close. Cannot be dismissed; it goes away once a write succeeds.
 */
export function StorageFailureBanner() {
  const t = useT();
  const unsaved = useSyncExternalStore(
    subscribeToSaveFailures,
    hasUnsavedLocalChanges,
    () => false
  );
  const [backingUp, setBackingUp] = useState(false);

  if (!unsaved) return null;

  const handleDownload = () => {
    setBackingUp(true);
    try {
      const backup = buildCurrentBackup();
      downloadBackup(backup);
      toast.success(
        t("settings.backupSaved", {
          cards: backup.ownedCards.length,
          collections: backup.collections.length,
          anime: backup.animeCharacterCards.length,
        })
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("settings.backupFailed"));
    } finally {
      setBackingUp(false);
    }
  };

  return (
    <div
      role="alert"
      className="flex shrink-0 flex-wrap items-center gap-2 border-b border-red-500/30 bg-red-500/15 px-3 py-2 text-sm text-red-950 dark:text-red-100 sm:gap-3 sm:px-4"
    >
      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 text-xs font-medium sm:text-sm">{t("storage.saveFailed")}</p>
      <Button size="sm" variant="secondary" className="h-8" disabled={backingUp} onClick={handleDownload}>
        <Download className="h-3.5 w-3.5" />
        {backingUp ? t("settings.downloading") : t("banner.downloadBackup")}
      </Button>
    </div>
  );
}
