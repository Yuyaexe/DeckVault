import type { CardApiAdapter, CardDetail, CardSearchResult, CatalogSearchOptions } from "./types";

const API = "https://optcgapi.com/api";
const CATALOG_PATHS = ["allSetCards/", "allSTCards/", "allPromos/", "allDonCards/"] as const;
const HEADERS = { Accept: "application/json", "User-Agent": "DeckVault/0.2" };
const CATALOG_TTL_MS = 24 * 60 * 60 * 1000;
const PARTIAL_CATALOG_TTL_MS = 60 * 1000;
const REQUEST_TIMEOUT_MS = 20_000;

/** Characters whose real name is printed in parentheses, e.g. "Mr.3(Galdino)". */
const NAME_PARENTHESES =
  /^(?:Bentham|Zala|Galdino|Daz\.Bonez|Mikita|Marianne|Babe|Gem|Drophy|Navy)$/i;
const CARD_NUMBER = /^(?:(?:OP|ST|EB|PRB)\d{2}|P)-\d{3}/i;

export interface OnepieceApiCard {
  card_name: string;
  set_name: string | null;
  set_id: string | null;
  rarity: string | null;
  card_set_id: string;
  card_image_id: string | null;
  card_image: string | null;
  card_color?: string | null;
  card_type?: string | null;
}

export interface OnepiecePrint {
  /** Stable id of this printing; the plain card number is not unique across promos. */
  id: string;
  cardId: string;
  imageId: string;
  name: string;
  /** "Alternate Art", "SP", "Judge Pack Vol. 6"… null for the regular print. */
  label: string | null;
  setCode: string | null;
  setName: string | null;
  rarity: string | null;
  imageUrl: string | null;
  color: string | null;
  type: string | null;
  promo: boolean;
  /** Set and full product name as TCGplayer writes them; identifies the print on Limitless. */
  productSet: string;
  productName: string;
}

export interface OnepieceCard {
  cardId: string;
  name: string;
  /** Regular print first. */
  prints: OnepiecePrint[];
}

export interface OnepieceApiDon {
  card_name: string;
  set_name: string | null;
  set_id: string | null;
  card_image_id: string | null;
  card_image: string | null;
}

export type OnepieceCatalog = Map<string, OnepieceCard>;

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function squash(value: string): string {
  return normalize(value).replace(/ /g, "");
}

/** The API packs number, art and event into the name: "Luffy (119) (SP) (Gold)". */
export function splitOnepieceName(raw: string): { name: string; label: string | null } {
  const labels: string[] = [];
  const collect = (whole: string, inner: string) => {
    const text = inner.trim();
    if (NAME_PARENTHESES.test(text)) return whole;
    if (text && !/^\d+$/.test(text) && !CARD_NUMBER.test(text)) labels.push(text);
    return " ";
  };
  const name = raw
    .replace(/\(([^()]*)\)/g, collect)
    .replace(/\[([^[\]]*)\]/g, collect)
    .replace(/\s+-\s+(?:(?:OP|ST|EB|PRB)\d{2}|P)-\d{3}(?=\s|$)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return { name: name || raw.trim(), label: labels.join(" · ") || null };
}

/** Parentheses of a DON!! card that name the release or finish instead of the character. */
const DON_RELEASE =
  /\b(?:Gold|Foil|Alternate Art|Manga|Vol\.?|Set|Pack|Collection|Anniversary|Edition|Championship|Tournament|Regional|CS|Day|Fest|Event|Promo|Winner|Participa\w+|\d{4})\b/i;

/** DON!! cards have no number, so they are grouped by the character on them. */
export function addDonCards(catalog: OnepieceCatalog, cards: OnepieceApiDon[]): void {
  const usedIds = new Set<string>();
  const added = new Set<OnepieceCard>();

  for (const card of cards) {
    if (!card.card_name) continue;
    const parts = [...card.card_name.matchAll(/[([]([^()[\]]*)[)\]]/g)].map((match) => match[1]!.trim());
    const character = parts.find((part) => part && !DON_RELEASE.test(part));
    const label = parts.filter((part) => part && part !== character).join(" · ") || null;
    const name = character ? `DON!! ${character}` : "DON!!";
    const cardId = normalize(name).replace(/ /g, "-").toUpperCase();
    const base = `${cardId}~${normalize([label, card.set_name].filter(Boolean).join(" ")).replace(/ /g, "-")}`;
    let id = base;
    for (let copy = 2; usedIds.has(id); copy += 1) id = `${base}-${copy}`;
    usedIds.add(id);

    const entry = catalog.get(cardId) ?? { cardId, name, prints: [] };
    entry.prints.push({
      id,
      cardId,
      imageId: id,
      name,
      label,
      setCode: card.set_id?.replace(/^([A-Z]+)-(\d+)$/i, "$1$2") ?? null,
      setName: card.set_name ?? null,
      rarity: "DON",
      imageUrl: card.card_image || null,
      color: null,
      type: "DON!!",
      promo: card.set_id === "P",
      productSet: "",
      productName: squash(card.card_name),
    });
    catalog.set(cardId, entry);
    added.add(entry);
  }
  for (const entry of added) entry.prints.sort((a, b) => printOrder(a) - printOrder(b));
}

export function isDonCard(card: Pick<OnepieceCard, "cardId">): boolean {
  return /^DON(?:-|$)/.test(card.cardId);
}

/** SP and Treasure Rare printings keep the original rarity in the API. */
function printRarity(rarity: string | null, label: string | null): string | null {
  const parts = label?.split(" · ") ?? [];
  if (parts.some((part) => /^SPR?$/i.test(part))) return "SP";
  if (parts.some((part) => /^TR$/i.test(part))) return "TR";
  return rarity?.trim() || null;
}

function printOrder(print: OnepiecePrint): number {
  return (print.label ? 4 : 0) + (print.promo ? 2 : 0) + (print.imageId === print.cardId ? 0 : 1);
}

/** Single printings have typos in the API; the other printings outvote them. */
function mostCommonName(prints: OnepiecePrint[]): string {
  const counts = new Map<string, number>();
  for (const { name } of prints) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].reduce((best, next) => (next[1] > best[1] ? next : best))[0];
}

export function buildOnepieceCatalog(
  sources: { cards: OnepieceApiCard[]; promo: boolean }[]
): OnepieceCatalog {
  const catalog: OnepieceCatalog = new Map();
  const usedIds = new Set<string>();

  for (const { cards, promo } of sources) {
    for (const card of cards) {
      const cardId = card.card_set_id?.toUpperCase().match(CARD_NUMBER)?.[0];
      if (!cardId || !card.card_name) continue;

      const { name, label } = splitOnepieceName(card.card_name);
      const imageId = card.card_image_id || card.card_set_id;
      const slug = (value: string) => normalize(value).replace(/ /g, "-");
      let id = label ? `${imageId}~${slug(label)}` : imageId;
      if (usedIds.has(id)) id = `${id}~${slug(card.set_name ?? "")}`;
      if (usedIds.has(id)) continue;
      usedIds.add(id);

      const entry = catalog.get(cardId) ?? { cardId, name, prints: [] };
      entry.prints.push({
        id,
        cardId,
        imageId,
        name,
        label,
        setCode: card.set_id?.replace(/^([A-Z]+)-(\d+)$/i, "$1$2") ?? null,
        setName: card.set_name ?? null,
        rarity: printRarity(card.rarity, label),
        imageUrl: card.card_image || null,
        color: card.card_color ?? null,
        type: card.card_type ?? null,
        promo,
        productSet: squash(card.set_name ?? ""),
        productName: squash(card.card_name),
      });
      catalog.set(cardId, entry);
    }
  }

  for (const entry of catalog.values()) {
    entry.prints.sort((a, b) => printOrder(a) - printOrder(b));
    entry.name = mostCommonName(entry.prints);
  }
  return catalog;
}

export function searchOnepieceCards(catalog: OnepieceCatalog, query: string): OnepieceCard[] {
  const normalizedQuery = normalize(query);
  if (!normalizedQuery) return [];
  const terms = normalizedQuery.split(" ");
  const matches: { card: OnepieceCard; score: number }[] = [];

  for (const card of catalog.values()) {
    const name = normalize(card.name);
    const haystack = `${name} ${normalize(card.cardId)}`;
    if (!terms.every((term) => haystack.includes(term))) continue;
    const score =
      name === normalizedQuery || normalize(card.cardId) === normalizedQuery
        ? 0
        : name.startsWith(normalizedQuery) ? 1 : name.includes(normalizedQuery) ? 2 : 3;
    matches.push({ card, score });
  }

  return matches
    .sort((a, b) =>
      a.score - b.score ||
      a.card.name.localeCompare(b.card.name) ||
      a.card.cardId.localeCompare(b.card.cardId))
    .map(({ card }) => card);
}

let cached: { catalog: OnepieceCatalog; expiresAt: number } | null = null;
let inflight: Promise<OnepieceCatalog> | null = null;

async function fetchCards<T>(path: string): Promise<T[]> {
  const response = await fetch(`${API}/${path}`, {
    headers: HEADERS,
    // About 4 MB in total: kept in memory below, over the size Next caches per fetch.
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`One Piece catalog returned HTTP ${response.status}`);
  const payload: unknown = await response.json();
  if (!Array.isArray(payload)) throw new Error("One Piece catalog returned an invalid response");
  return payload as T[];
}

async function downloadCatalog(): Promise<OnepieceCatalog> {
  const settled = await Promise.allSettled(
    CATALOG_PATHS.map((path) => fetchCards<OnepieceApiCard & OnepieceApiDon>(path))
  );
  const failed = settled.find((result) => result.status === "rejected");

  if (failed && cached) {
    cached.expiresAt = Date.now() + PARTIAL_CATALOG_TTL_MS;
    return cached.catalog;
  }
  if (settled[0].status === "rejected") throw settled[0].reason;

  const catalog = buildOnepieceCatalog(
    settled.slice(0, 3).map((result, index) => ({
      cards: result.status === "fulfilled" ? result.value : [],
      promo: CATALOG_PATHS[index] === "allPromos/",
    }))
  );
  if (settled[3]?.status === "fulfilled") addDonCards(catalog, settled[3].value);
  cached = {
    catalog,
    expiresAt: Date.now() + (failed ? PARTIAL_CATALOG_TTL_MS : CATALOG_TTL_MS),
  };
  return catalog;
}

/** Whole catalog, downloaded once a day and searched in memory. */
export async function loadOnepieceCatalog(): Promise<OnepieceCatalog> {
  if (cached && cached.expiresAt > Date.now()) return cached.catalog;
  inflight ??= downloadCatalog().finally(() => {
    inflight = null;
  });
  return inflight;
}

const LIMITLESS_PAGE = "https://onepiece.limitlesstcg.com/cards/en";
const LIMITLESS_CDN = "https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/one-piece";
const LIMITLESS_TAGS: Record<string, string> = {
  aa: "Alternate Art",
  fa: "Full Art",
  manga: "Manga",
  wanted: "Wanted Poster",
  serial: "Serial Number",
  jr: "Jolly Roger Foil",
};
const cdnAvailability = new Set<string>();

export interface LimitlessPrint {
  /** 0 is the regular print; it is also the number in the image file name. */
  version: number;
  setName: string;
  tag: string | null;
  product: string | null;
}

export function limitlessImageUrl(cardId: string, version = 0, language = "EN"): string {
  const id = cardId.toUpperCase();
  return `${LIMITLESS_CDN}/${id.split("-")[0]}/${id}${version ? `_p${version}` : ""}_${language}.webp`;
}

export async function isLimitlessImageAvailable(url: string): Promise<boolean> {
  if (cdnAvailability.has(url)) return true;
  try {
    const response = await fetch(url, {
      method: "HEAD",
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (response.ok) cdnAvailability.add(url);
    return response.ok;
  } catch {
    return false;
  }
}

async function findLimitlessImage(cardId: string, version: number): Promise<string | null> {
  for (const language of ["EN", "JP"]) {
    const url = limitlessImageUrl(cardId, version, language);
    if (await isLimitlessImageAvailable(url)) return url;
  }
  return null;
}

export function parseLimitlessPrints(html: string): LimitlessPrint[] {
  const table = html.split('class="card-prints-versions"')[1]?.split("</table>")[0] ?? "";
  return [...table.matchAll(/<tr[\s\S]*?<\/tr>/g)].flatMap(([row]) => {
    const setName = row.match(/<a[^>]*>\s*([^<]*?)\s*<span/)?.[1];
    if (!setName) return [];
    return [{
      version: Number(row.match(/\?v=(\d+)/)?.[1] ?? 0),
      setName: setName.replace(/&#0?39;/g, "'").replace(/&amp;/g, "&"),
      tag: row.match(/card-number">\s*([^<]*?)\s*</)?.[1] || null,
      product: row.match(/product%2F\d+%2F([a-z0-9-]+)/i)?.[1] ?? null,
    }];
  });
}

function findPrintByProduct(prints: OnepiecePrint[], product: string): OnepiecePrint | undefined {
  const target = squash(product);
  const exact = prints.find(
    (print) => target === `onepiececardgame${print.productSet}${print.productName}`
  );
  if (exact) return exact;
  // Same product filed under another set name.
  const byName = prints.filter((print) => target.endsWith(print.productName));
  return byName.length === 1 ? byName[0] : undefined;
}

/** Adds the prints only Limitless lists (prize cards…) and images missing from the API. */
export async function mergeLimitlessPrints(
  card: OnepieceCard,
  listed: LimitlessPrint[],
  findImage: (cardId: string, version: number) => Promise<string | null> = findLimitlessImage
): Promise<OnepieceCard> {
  const images = new Map<string, string>();
  const extras: OnepiecePrint[] = [];

  await Promise.all(listed.map(async (item) => {
    // The regular print is always in the catalog already.
    if (item.version === 0) return;
    const known = item.product ? findPrintByProduct(card.prints, item.product) : undefined;
    if (known?.imageUrl) return;
    const imageUrl = await findImage(card.cardId, item.version);
    if (!imageUrl) return;
    if (known) {
      images.set(known.id, imageUrl);
      return;
    }
    const regular = card.prints[0]!;
    extras.push({
      ...regular,
      id: `${card.cardId}~limitless-${item.version}`,
      imageId: `${card.cardId}~limitless-${item.version}`,
      label: item.tag ? LIMITLESS_TAGS[item.tag] ?? item.tag : null,
      setCode: null,
      setName: item.setName,
      imageUrl,
      promo: true,
      productSet: "",
      productName: item.product ? squash(item.product) : "",
    });
  }));

  if (!images.size && !extras.length) return card;
  extras.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
  return {
    ...card,
    prints: [
      ...card.prints.map((print) => {
        const imageUrl = images.get(print.id);
        return imageUrl ? { ...print, imageUrl } : print;
      }),
      ...extras,
    ],
  };
}

const completeCards = new Map<string, { card: OnepieceCard; expiresAt: number }>();

/** Card with every known print. Falls back to the catalog prints when Limitless is down. */
export async function loadCompleteOnepieceCard(card: OnepieceCard): Promise<OnepieceCard> {
  if (isDonCard(card)) return card;
  const known = completeCards.get(card.cardId);
  if (known && known.expiresAt > Date.now()) return known.card;
  try {
    const response = await fetch(`${LIMITLESS_PAGE}/${card.cardId}`, {
      headers: { Accept: "text/html", "User-Agent": HEADERS["User-Agent"] },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return card;
    const complete = await mergeLimitlessPrints(card, parseLimitlessPrints(await response.text()));
    completeCards.set(card.cardId, { card: complete, expiresAt: Date.now() + CATALOG_TTL_MS });
    return complete;
  } catch {
    return card;
  }
}

function mapPrint(print: OnepiecePrint, name: string): CardSearchResult {
  return {
    externalId: print.id,
    name,
    setCode: print.setCode,
    setName: print.setName,
    collectorNumber: isDonCard(print) ? null : print.cardId,
    rarity: print.rarity,
    edition: print.label,
    imageUrl: print.imageUrl,
    price: null,
    metadata: { type: print.type, color: print.color, variantLabel: print.label },
  };
}

function mapCard(card: OnepieceCard, print = card.prints[0]!): CardSearchResult {
  const primary = mapPrint(print, card.name);
  return {
    ...primary,
    metadata: {
      ...primary.metadata,
      onepiecePrints: card.prints.map((item) => mapPrint(item, card.name)),
    },
  };
}

export const onepieceAdapter: CardApiAdapter = {
  gameSlug: "onepiece",

  async search(query: string, _options?: CatalogSearchOptions): Promise<CardSearchResult[]> {
    return searchOnepieceCards(await loadOnepieceCatalog(), query).map((card) => mapCard(card));
  },

  async getById(externalId: string): Promise<CardDetail | null> {
    const cardId =
      externalId.toUpperCase().match(CARD_NUMBER)?.[0] ?? externalId.split("~")[0]!;
    const stored = (await loadOnepieceCatalog()).get(cardId);
    if (!stored) return null;
    const card = await loadCompleteOnepieceCard(stored);
    const print =
      card.prints.find((item) => item.id === externalId) ??
      card.prints.find((item) => item.imageId === externalId.split("~")[0]);
    return { ...mapCard(card, print), gameSlug: "onepiece" };
  },
};
