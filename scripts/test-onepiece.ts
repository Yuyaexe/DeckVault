import { hasRemoteMatch } from "next/dist/shared/lib/match-remote-pattern";
import nextConfig from "../next.config";
import { isTrustedImageUrl } from "@/lib/cache/trusted-image-hosts";
import assert from "node:assert/strict";
import test from "node:test";
import {
  addDonCards,
  buildOnepieceCatalog,
  limitlessImageUrl,
  mergeLimitlessPrints,
  parseLimitlessPrints,
  searchOnepieceCards,
  splitOnepieceName,
  type OnepieceApiCard,
} from "../src/features/catalog/services/card-api/onepiece.adapter";
import { getSearchResultVariants } from "../src/features/catalog/services/card-api/variants";
import { resolveOnepieceEntriesBulk, pickOnepieceVariant } from "../src/lib/proxy-print/onepiece-resolve";
import {
  deckEntryResolveKey,
  deckLineWithVariantImage,
  flattenZones,
  parseTextDeckContent,
} from "../src/lib/proxy-print/parse-deck";
import { onepieceAdapter } from "../src/features/catalog/services/card-api/onepiece.adapter";
import { buildProxyPrintSlots } from "../src/lib/proxy-print/resolve-slots";
import { orderedSlotsFromZones } from "../src/lib/proxy-print/parse-deck";

const IMG = "https://optcgapi.com/media/static/Card_Images";

function card(name: string, id: string, imageId: string, setName: string, rarity = "R"): OnepieceApiCard {
  return {
    card_name: name, card_set_id: id, card_image_id: imageId, set_name: setName,
    set_id: "OP-10", rarity, card_image: `${IMG}/${imageId}-${setName.length}.jpg`,
  };
}

const sets = [
  card("Sugar - OP10-065 (SP)", "OP10-065", "OP10-065_p1", "The Azure Sea's Seven"),
  card("Sugar (065)", "OP10-065", "OP10-065", "Royal Blood"),
  card("Monkey.D.Luffy (Dash Pack)", "OP03-070", "OP03-070", "Kingdoms of Intrigue"),
  card("Monkey.D.Luffy", "OP03-070", "OP03-070", "Pillars of Strength"),
];
const promos = [card("Sugar (Judge Pack Vol. 6)", "OP10-065", "OP10-065", "Promotion Cards")];

const don = (name: string, setName: string, image: string) => ({
  card_name: name, set_name: setName, set_id: "PRB-02", card_image_id: "don_1", card_image: `${IMG}/${image}.jpg`,
});
const dons = [
  don("DON!! Card (Usopp) (Gold)", "Premium Booster", "gold"),
  don("DON!! Card (Usopp)", "Premium Booster", "usopp"),
  don("DON!! Card (Double Pack Set Vol. 11) (Luffy and Ace)", "The Time of Battle", "pair"),
  don("DON!! Card (English Version 2nd Anniversary Set)", "One Piece Promotion Cards", "plain"),
];

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (init?.method === "HEAD") return new Response(null, { status: 200 });
  if (url.endsWith("allSetCards/")) return Response.json(sets);
  if (url.endsWith("allPromos/")) return Response.json(promos);
  if (url.endsWith("allDonCards/")) return Response.json(dons);
  return Response.json([]);
}) as typeof fetch;

test("names lose number and art, and keep real parentheses", () => {
  assert.deepEqual(splitOnepieceName("Monkey.D.Luffy (119) (SP) (Gold)"), { name: "Monkey.D.Luffy", label: "SP · Gold" });
  assert.deepEqual(splitOnepieceName("Sugar - OP10-065 (SP)"), { name: "Sugar", label: "SP" });
  assert.deepEqual(splitOnepieceName("Mr.3(Galdino) - PRB02-009 (Alternate Art)"), { name: "Mr.3(Galdino)", label: "Alternate Art" });
  assert.deepEqual(splitOnepieceName("Jinbe - PRB02-007(Alternate Art)"), { name: "Jinbe", label: "Alternate Art" });
  assert.deepEqual(splitOnepieceName("Usopp"), { name: "Usopp", label: null });
});

test("printings are grouped by card number, regular first, with unique ids", () => {
  const catalog = buildOnepieceCatalog([{ cards: sets, promo: false }, { cards: promos, promo: true }]);
  const sugar = catalog.get("OP10-065")!;
  assert.equal(sugar.name, "Sugar");
  assert.deepEqual(sugar.prints.map((p) => p.id), ["OP10-065", "OP10-065_p1~sp", "OP10-065~judge-pack-vol-6"]);
  assert.deepEqual(sugar.prints.map((p) => p.rarity), ["R", "SP", "R"]);
  assert.equal(catalog.get("OP03-070")!.prints[0]!.setName, "Pillars of Strength");
});

test("search accepts name, number and spaces instead of dots", () => {
  const catalog = buildOnepieceCatalog([{ cards: sets, promo: false }]);
  const ids = (q: string) => searchOnepieceCards(catalog, q).map((c) => c.cardId);
  assert.deepEqual(ids("sugar"), ["OP10-065"]);
  assert.deepEqual(ids("op10-065"), ["OP10-065"]);
  assert.deepEqual(ids("monkey d luffy"), ["OP03-070"]);
  assert.deepEqual(ids("zzz"), []);
});

test("quick add offers every printing and reopens the chosen one", async () => {
  const [result] = await onepieceAdapter.search("sugar");
  const variants = getSearchResultVariants(result!, "onepiece");
  assert.equal(variants.length, 3);
  const detail = await onepieceAdapter.getById(variants[1]!.externalId!);
  assert.equal(detail!.imageUrl, variants[1]!.imageUrl);
});

test("a chosen printing is kept by the deck line, one line at a time", async () => {
  const resolve = (text: string) => {
    const zones = parseTextDeckContent(text, "onepiece");
    return buildProxyPrintSlots("onepiece", flattenZones(zones), orderedSlotsFromZones(zones));
  };
  const text = "2 OP10-065 Sugar\n1 OP10-065 Sugar";
  const first = await resolve(text);
  assert.equal(first.slots.length, 3);
  assert.equal(first.slots[0]!.selectedVariantKey, "onepiece:OP10-065");
  const sp = first.slots[0]!.variants.find((v) => v.rarity === "SP")!;
  const next = await resolve(deckLineWithVariantImage(text, "1 OP10-065 Sugar", sp.imageUrl));
  assert.deepEqual(next.slots.map((s) => s.rarity), ["R", "R", "SP"]);
  assert.deepEqual((await resolve("1 OP10-065 Sugar SP")).slots.map((s) => s.rarity), ["SP"]);
});

test("unknown card numbers still get the regular scan", async () => {
  const entries = flattenZones(parseTextDeckContent("1 OP99-001 New Card", "onepiece"));
  const data = (await resolveOnepieceEntriesBulk(entries)).get(deckEntryResolveKey(entries[0]!))!;
  assert.match(pickOnepieceVariant(data.variants, entries[0]!)!.imageUrl, /OP99\/OP99-001_EN\.webp$/);
});

test("prints that only Limitless lists are added once, and missing images are filled", async () => {
  const row = (href: string, set: string, tag: string, slug: string) =>
    `<tr ><td><a ${href}>\n ${set}\n <span class="prints-table-card-number">${tag}</span></a></td>` +
    (slug ? `<td><a href="x?u=https%3A%2F%2Fwww.tcgplayer.com%2Fproduct%2F1%2Fone-piece-card-game-${slug}">$1</a></td></tr>` : "</tr>");
  const html = `<table class="card-prints-versions"><tr><th>Print</th></tr>${[
    row("", "Royal Blood", "", "royal-blood-sugar-065"),
    row('href="/cards/en/OP10-065?v=1"', "The Azure Sea&#039;s Seven", "", "the-azure-seas-seven-sugar-op10-065-sp"),
    row('href="/cards/en/OP10-065?v=2"', "Misc. Promos", "", "promotion-cards-sugar-judge-pack-vol-6"),
    row('href="/cards/en/OP10-065?v=3"', "Prize Cards", "aa", ""),
  ].join("")}</table>`;
  const listed = parseLimitlessPrints(html);
  assert.equal(listed.length, 4);
  assert.equal(listed[1]!.setName, "The Azure Sea's Seven");

  const catalog = buildOnepieceCatalog([
    { cards: sets, promo: false },
    { cards: [{ ...promos[0]!, card_image: null }], promo: true },
  ]);
  const card = await mergeLimitlessPrints(catalog.get("OP10-065")!, listed, async (id, v) => `img/${id}_p${v}`);
  assert.deepEqual(card.prints.map((p) => [p.setName, p.label]), [
    ["Royal Blood", null],
    ["The Azure Sea's Seven", "SP"],
    ["Promotion Cards", "Judge Pack Vol. 6"],
    ["Prize Cards", "Alternate Art"],
  ]);
  assert.equal(card.prints[2]!.imageUrl, "img/OP10-065_p2");
  assert.equal(card.prints[3]!.imageUrl, "img/OP10-065_p3");
});

test("P-000 promos follow the game of the list", () => {
  const game = (text: string, fallback: "onepiece" | "digimon") =>
    flattenZones(parseTextDeckContent(text, fallback))[0]!.game;
  assert.equal(game("1 P-041", "onepiece"), "onepiece");
  assert.equal(game("1 P-041", "digimon"), "digimon");
});

test("DON!! cards are grouped by character, searchable and printable", async () => {
  const catalog = buildOnepieceCatalog([]);
  addDonCards(catalog, dons);
  assert.deepEqual([...catalog.values()].map((c) => [c.name, c.prints.map((p) => p.label)]), [
    ["DON!! Usopp", [null, "Gold"]],
    ["DON!! Luffy and Ace", ["Double Pack Set Vol. 11"]],
    ["DON!!", ["English Version 2nd Anniversary Set"]],
  ]);
  const [found] = await onepieceAdapter.search("don usopp");
  const gold = getSearchResultVariants(found!, "onepiece")[1]!;
  assert.equal((await onepieceAdapter.getById(gold.externalId!))!.imageUrl, `${IMG}/gold.jpg`);

  const zones = parseTextDeckContent(`10 DON!! Usopp | ${gold.imageUrl}\n1 DON!!`, "yugioh");
  const { slots } = await buildProxyPrintSlots("yugioh", flattenZones(zones), orderedSlotsFromZones(zones));
  assert.equal(slots.length, 11);
  assert.equal(slots[0]!.imageUrl, `${IMG}/gold.jpg`);
  // Every DON!! can be picked from any DON!! slot, the listed character first.
  assert.deepEqual(slots[0]!.variants.map((v) => v.label), [
    "DON!! Usopp — Premium Booster",
    "DON!! Usopp — Gold — Premium Booster",
    "DON!! — English Version 2nd Anniversary Set — One Piece Promotion Cards",
    "DON!! Luffy and Ace — Double Pack Set Vol. 11 — The Time of Battle",
  ]);
  assert.equal(slots[10]!.imageUrl, `${IMG}/plain.jpg`);
});

test("every image host of a print is accepted by the image optimizer", () => {
  const patterns = nextConfig.images!.remotePatterns!;
  assert.ok(patterns.length <= 50);
  for (const url of [
    limitlessImageUrl("OP14-060", 2),
    "https://optcgapi.com/media/static/Card_Images/OP14-060.jpg",
    "https://tcgplayer-cdn.tcgplayer.com/product/666528_in_1000x1000.jpg",
    "https://product-images.cardtrader.com/a.jpg",
    "https://images.ygoprodeck.com/images/cards/1.jpg",
  ]) {
    assert.ok(isTrustedImageUrl(url), url);
    assert.ok(hasRemoteMatch([], patterns as never, new URL(url)), url);
  }
  assert.ok(!hasRemoteMatch([], patterns as never, new URL("https://notoptcgapi.com/a.jpg")));
});
