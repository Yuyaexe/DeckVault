import type { AnimeCharacter, AnimeSeries } from "@/features/anime-collection/types";
import type { AnimeCharacterCard, DemoCollection, DemoOwnedCard } from "@/lib/demo/types";

export type QuickSearchKind =
  | "card"
  | "animeCard"
  | "collection"
  | "character"
  | "series"
  | "page";

export interface QuickSearchItem {
  /** Unique across all kinds. */
  key: string;
  kind: QuickSearchKind;
  title: string;
  subtitle: string;
  /** normalizeSearchText(title), kept so typing does not re-normalize every item. */
  titleKey: string;
  /** Lowercased, accent-free text the query is matched against. */
  haystack: string;
  /** What choosing the item does. */
  target:
    | { type: "ownedCard"; ownedCardId: string; collectionId: string }
    | { type: "collection"; collectionId: string }
    | { type: "path"; href: string };
}

export interface QuickSearchPage {
  href: string;
  label: string;
}

export interface QuickSearchSource {
  collections: DemoCollection[];
  ownedCards: DemoOwnedCard[];
  animeSeries: AnimeSeries[];
  animeCharacters: AnimeCharacter[];
  animeCharacterCards: AnimeCharacterCard[];
  pages: QuickSearchPage[];
}

/**
 * Lowercase, without Latin accents, punctuation collapsed to spaces.
 * Recomposes afterwards so marks of other scripts (Japanese dakuten) stay attached.
 */
export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")
    .trim();
}

function joinParts(parts: (string | null | undefined)[]): string {
  return parts.filter((part): part is string => Boolean(part && part.trim())).join(" · ");
}

/** Flattens the local data into searchable entries. Build once per data change. */
export function buildQuickSearchIndex(source: QuickSearchSource): QuickSearchItem[] {
  const items: QuickSearchItem[] = [];
  const push = (item: Omit<QuickSearchItem, "titleKey">) => {
    items.push({ ...item, titleKey: normalizeSearchText(item.title) });
  };
  const collectionName = new Map(source.collections.map((c) => [c.id, c.name]));
  const seriesById = new Map(source.animeSeries.map((s) => [s.id, s]));
  const characterById = new Map(source.animeCharacters.map((c) => [c.id, c]));

  for (const page of source.pages) {
    push({
      key: `page:${page.href}`,
      kind: "page",
      title: page.label,
      subtitle: "",
      haystack: normalizeSearchText(page.label),
      target: { type: "path", href: page.href },
    });
  }

  for (const collection of source.collections) {
    push({
      key: `collection:${collection.id}`,
      kind: "collection",
      title: collection.name,
      subtitle: "",
      haystack: normalizeSearchText(collection.name),
      target: { type: "collection", collectionId: collection.id },
    });
  }

  for (const owned of source.ownedCards) {
    const { card } = owned;
    push({
      key: `card:${owned.id}`,
      kind: "card",
      title: card.name,
      subtitle: joinParts([
        collectionName.get(owned.collectionId),
        card.setName ?? card.setCode,
        card.collectorNumber,
        `×${owned.quantity}`,
      ]),
      haystack: normalizeSearchText(
        [card.name, card.setName, card.setCode, card.collectorNumber, card.gameName].join(" ")
      ),
      target: { type: "ownedCard", ownedCardId: owned.id, collectionId: owned.collectionId },
    });
  }

  for (const series of source.animeSeries) {
    push({
      key: `series:${series.id}`,
      kind: "series",
      title: series.name,
      subtitle: "",
      haystack: normalizeSearchText(series.name),
      target: { type: "path", href: `/anime-collection/${series.slug}` },
    });
  }

  for (const character of source.animeCharacters) {
    const series = seriesById.get(character.seriesId);
    if (!series) continue;
    push({
      key: `character:${character.id}`,
      kind: "character",
      title: character.name,
      subtitle: series.name,
      haystack: normalizeSearchText(`${character.name} ${series.name}`),
      target: { type: "path", href: `/anime-collection/${series.slug}/${character.id}` },
    });
  }

  for (const entry of source.animeCharacterCards) {
    const character = characterById.get(entry.characterId);
    const series = character ? seriesById.get(character.seriesId) : undefined;
    if (!character || !series) continue;
    push({
      key: `animeCard:${entry.id}`,
      kind: "animeCard",
      title: entry.card.name,
      subtitle: joinParts([character.name, series.name, `×${entry.quantity}`]),
      haystack: normalizeSearchText(
        [entry.card.name, entry.card.setName, entry.card.setCode, character.name].join(" ")
      ),
      target: { type: "path", href: `/anime-collection/${series.slug}/${character.id}` },
    });
  }

  return items;
}

/** Lower is better; null when some query word is missing. */
function matchScore(item: QuickSearchItem, words: string[], phrase: string): number | null {
  const title = item.titleKey;
  for (const word of words) {
    if (!item.haystack.includes(word)) return null;
  }
  if (title === phrase) return 0;
  if (title.startsWith(phrase)) return 1;
  if (title.split(" ").some((part) => part.startsWith(words[0]!))) return 2;
  if (title.includes(phrase)) return 3;
  return 4;
}

const KIND_ORDER: Record<QuickSearchKind, number> = {
  collection: 0,
  card: 1,
  character: 2,
  series: 3,
  animeCard: 4,
  page: 5,
};

/** Best matches first; every word of the query must appear. Empty query → no results. */
export function searchQuickItems(
  items: QuickSearchItem[],
  query: string,
  limit = 40
): QuickSearchItem[] {
  const phrase = normalizeSearchText(query);
  if (!phrase) return [];
  const words = phrase.split(" ");

  const scored: { item: QuickSearchItem; score: number }[] = [];
  for (const item of items) {
    const score = matchScore(item, words, phrase);
    if (score != null) scored.push({ item, score });
  }

  scored.sort(
    (a, b) =>
      a.score - b.score ||
      KIND_ORDER[a.item.kind] - KIND_ORDER[b.item.kind] ||
      a.item.title.length - b.item.title.length ||
      a.item.title.localeCompare(b.item.title)
  );

  return scored.slice(0, limit).map((entry) => entry.item);
}
