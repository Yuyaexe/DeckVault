import { useDataUiStore } from "@/lib/data/ui-store";
import { useDemoStore } from "@/lib/demo/store";
import {
  buildBackupPayload,
  type BackupLayout,
  type DeckVaultBackup,
} from "@/features/import/services/backup-export";

/** A full backup of everything in the local stores right now. */
export function buildCurrentBackup(): DeckVaultBackup {
  const demo = useDemoStore.getState();
  return buildBackupPayload({
    profile: demo.profile,
    collections: demo.collections,
    ownedCards: demo.ownedCards,
    tags: demo.tags,
    animeSeries: demo.animeSeries,
    animeCharacters: demo.animeCharacters,
    animeCharacterCards: demo.animeCharacterCards,
    layout: collectBackupLayout(),
  });
}

/** Binder pockets and card order, read from the stores so a backup keeps them. */
export function collectBackupLayout(): BackupLayout {
  const ui = useDataUiStore.getState();
  return {
    collectionOrder: ui.collectionOrder,
    cardOrderByCollection: ui.cardOrderByCollection,
    binderLayoutByCollection: ui.binderLayoutByCollection,
    animeBinderLayoutByCharacter: useDemoStore.getState().animeBinderLayoutByCharacter ?? {},
  };
}

/**
 * Puts a restored backup's collection order and binder pockets back.
 * Anime pockets are restored with the collection data itself.
 * Without layout (older backups), the current order is kept.
 */
export function applyBackupLayout(layout: BackupLayout | undefined): void {
  if (!layout) return;
  useDataUiStore.setState({
    collectionOrder: layout.collectionOrder,
    cardOrderByCollection: layout.cardOrderByCollection,
    binderLayoutByCollection: layout.binderLayoutByCollection,
  });
}
