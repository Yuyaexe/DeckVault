import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildQuickSearchIndex,
  normalizeSearchText,
  searchQuickItems,
  type QuickSearchSource,
} from "../src/lib/search/quick-search";
import type { DemoCard, DemoOwnedCard } from "../src/lib/demo/types";

function card(name: string, extra: Partial<DemoCard> = {}): DemoCard {
  return {
    id: `card-${name}`,
    gameId: "yugioh",
    gameSlug: "yugioh",
    gameName: "Yu-Gi-Oh!",
    externalId: null,
    name,
    setCode: null,
    setName: null,
    collectorNumber: null,
    rarity: null,
    imageUrl: null,
    marketPrice: null,
    ...extra,
  };
}

function owned(id: string, collectionId: string, c: DemoCard): DemoOwnedCard {
  return {
    id,
    collectionId,
    cardId: c.id,
    card: c,
    quantity: 2,
    condition: "NM",
    language: "EN",
    isFoil: false,
    purchasePrice: null,
    notes: null,
    tagIds: [],
  };
}

const source: QuickSearchSource = {
  collections: [
    { id: "c1", name: "Deck Dragão", isDefault: true, isFavorite: false, coverImageUrl: null },
  ],
  ownedCards: [
    owned("o1", "c1", card("Blue-Eyes White Dragon", { setCode: "LOB-EN001", setName: "Legend of Blue Eyes" })),
    owned("o2", "c1", card("Dark Magician")),
    owned("o3", "c1", card("Dragon Shrine")),
  ],
  animeSeries: [
    { id: "s1", name: "Yu-Gi-Oh! GX", slug: "yu-gi-oh-gx", coverImageUrl: null, coverColor: null, isSeeded: false, sortOrder: 0 },
  ],
  animeCharacters: [
    { id: "ch1", seriesId: "s1", name: "Jaden Yuki", imageUrl: null, accentColor: null, isSeeded: false, sortOrder: 0 },
    { id: "orphan", seriesId: "missing", name: "Sem Série", imageUrl: null, accentColor: null, isSeeded: false, sortOrder: 1 },
  ],
  animeCharacterCards: [
    {
      id: "a1",
      characterId: "ch1",
      card: card("Elemental HERO Neos"),
      quantity: 1,
      condition: "NM",
      language: "EN",
      isFoil: false,
      sortOrder: 0,
    } as QuickSearchSource["animeCharacterCards"][number],
  ],
  pages: [{ href: "/settings", label: "Configurações" }],
};

const index = buildQuickSearchIndex(source);

test("normalizes accents, case and punctuation", () => {
  assert.equal(normalizeSearchText("  Dragão-Branco!! "), "dragao branco");
  assert.equal(normalizeSearchText("ブラック・マジシャン"), "ブラック マジシャン");
});

test("empty query returns nothing", () => {
  assert.deepEqual(searchQuickItems(index, "   "), []);
});

test("every word must match, in any order", () => {
  const titles = searchQuickItems(index, "white blue").map((r) => r.title);
  assert.deepEqual(titles, ["Blue-Eyes White Dragon"]);
});

test("title prefix ranks above a match in the middle", () => {
  const titles = searchQuickItems(index, "drag").map((r) => r.title);
  assert.equal(titles[0], "Dragon Shrine");
  assert.ok(titles.includes("Blue-Eyes White Dragon"));
  assert.ok(titles.includes("Deck Dragão"), "accent-free match on the collection name");
});

test("set code finds the card and opens it in its collection", () => {
  const [hit] = searchQuickItems(index, "lob-en001");
  assert.equal(hit?.title, "Blue-Eyes White Dragon");
  assert.deepEqual(hit?.target, { type: "ownedCard", ownedCardId: "o1", collectionId: "c1" });
});

test("anime cards and characters link to the character page", () => {
  const [cardHit] = searchQuickItems(index, "neos");
  assert.equal(cardHit?.kind, "animeCard");
  assert.deepEqual(cardHit?.target, { type: "path", href: "/anime-collection/yu-gi-oh-gx/ch1" });

  const [characterHit] = searchQuickItems(index, "jaden");
  assert.equal(characterHit?.kind, "character");
});

test("characters whose series is gone are skipped", () => {
  assert.deepEqual(searchQuickItems(index, "sem serie"), []);
});

test("pages are searchable and results respect the limit", () => {
  assert.equal(searchQuickItems(index, "config")[0]?.target.type, "path");
  assert.equal(searchQuickItems(index, "d", 2).length, 2);
});
