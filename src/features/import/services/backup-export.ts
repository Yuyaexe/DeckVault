import type {
  AnimeCharacterCard,
  DemoCollection,
  DemoOwnedCard,
  DemoProfile,
  DemoTag,
} from "@/lib/demo/types";
import type {
  AnimeCharacter,
  AnimeSeries,
} from "@/features/anime-collection/types";
export const BACKUP_VERSION = "1.0" as const;
export const ANIME_BACKUP_KIND = "anime-collection" as const;

/** Binder pockets: card ids, with null for an empty pocket. */
export type BinderSlotLayout = (string | null)[];

/**
 * Card organization that lives outside the main collection data.
 * Optional so backups made before it existed still restore.
 */
export interface BackupLayout {
  collectionOrder: string[];
  cardOrderByCollection: Record<string, string[]>;
  binderLayoutByCollection: Record<string, BinderSlotLayout>;
  animeBinderLayoutByCharacter: Record<string, BinderSlotLayout>;
}

export interface AnimeCollectionBackup {
  version: typeof BACKUP_VERSION;
  kind: typeof ANIME_BACKUP_KIND;
  exportedAt: string;
  animeSeries: AnimeSeries[];
  animeCharacters: AnimeCharacter[];
  animeCharacterCards: AnimeCharacterCard[];
  animeBinderLayoutByCharacter?: Record<string, BinderSlotLayout>;
}

export interface DeckVaultBackup {
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  profile: DemoProfile;
  collections: DemoCollection[];
  ownedCards: DemoOwnedCard[];
  tags: DemoTag[];
  animeSeries: AnimeSeries[];
  animeCharacters: AnimeCharacter[];
  animeCharacterCards: AnimeCharacterCard[];
  layout?: BackupLayout;
}

function isIdList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((id) => typeof id === "string");
}

function isSlotLayout(value: unknown): value is BinderSlotLayout {
  return Array.isArray(value) && value.every((id) => id === null || typeof id === "string");
}

function pickRecord<T>(value: unknown, isEntry: (entry: unknown) => entry is T): Record<string, T> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, T> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (isEntry(entry)) result[key] = entry;
  }
  return result;
}

/** Anime binder pockets from a backup; malformed entries are dropped. */
export function normalizeAnimeBinderLayout(value: unknown): Record<string, BinderSlotLayout> {
  return pickRecord(value, isSlotLayout);
}

/** Keeps only well-formed layout data; returns undefined when the backup has none. */
export function normalizeBackupLayout(value: unknown): BackupLayout | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  return {
    collectionOrder: isIdList(raw.collectionOrder) ? raw.collectionOrder : [],
    cardOrderByCollection: pickRecord(raw.cardOrderByCollection, isIdList),
    binderLayoutByCollection: pickRecord(raw.binderLayoutByCollection, isSlotLayout),
    animeBinderLayoutByCharacter: normalizeAnimeBinderLayout(raw.animeBinderLayoutByCharacter),
  };
}

/** Defaults for older backups / CT imports without Anime Collection. */
export function defaultAnimeBackupFields(): Pick<
  DeckVaultBackup,
  "animeSeries" | "animeCharacters" | "animeCharacterCards"
> {
  return {
    animeSeries: [],
    animeCharacters: [],
    animeCharacterCards: [],
  };
}

export function normalizeAnimeCharacterCards(
  cards: AnimeCharacterCard[] | undefined | null
): AnimeCharacterCard[] {
  const byCharacter = new Map<string, number>();
  return (cards ?? []).map((entry) => {
    const order = entry.sortOrder ?? byCharacter.get(entry.characterId) ?? 0;
    byCharacter.set(entry.characterId, order + 1);
    return {
      ...entry,
      sortOrder: order,
      condition: entry.condition ?? "NM",
      language: entry.language ?? "EN",
      isFoil: entry.isFoil ?? false,
    };
  });
}

export function resolveAnimeBackupFields(
  partial: Partial<
    Pick<DeckVaultBackup, "animeSeries" | "animeCharacters" | "animeCharacterCards">
  >
): Pick<DeckVaultBackup, "animeSeries" | "animeCharacters" | "animeCharacterCards"> {
  const defaults = defaultAnimeBackupFields();
  return {
    animeSeries:
      Array.isArray(partial.animeSeries) && partial.animeSeries.length > 0
        ? partial.animeSeries
        : defaults.animeSeries,
    animeCharacters:
      Array.isArray(partial.animeCharacters) && partial.animeCharacters.length > 0
        ? partial.animeCharacters
        : defaults.animeCharacters,
    animeCharacterCards: normalizeAnimeCharacterCards(partial.animeCharacterCards),
  };
}

export function buildBackupPayload(
  data: Omit<DeckVaultBackup, "version" | "exportedAt">
): DeckVaultBackup {
  return {
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    ...data,
    ...resolveAnimeBackupFields(data),
  };
}

export function isAnimeCollectionBackup(raw: unknown): raw is AnimeCollectionBackup {
  if (!raw || typeof raw !== "object") return false;
  const obj = raw as AnimeCollectionBackup;
  return obj.kind === ANIME_BACKUP_KIND && obj.version === BACKUP_VERSION;
}

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadBackup(backup: DeckVaultBackup) {
  const date = backup.exportedAt.slice(0, 10);
  downloadJson(`deckvault_backup_${date}.json`, backup);
}

