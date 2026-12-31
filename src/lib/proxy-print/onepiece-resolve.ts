import {
  isDonCard,
  isLimitlessImageAvailable,
  limitlessImageUrl,
  loadCompleteOnepieceCard,
  loadOnepieceCatalog,
  searchOnepieceCards,
  type OnepieceCard,
  type OnepieceCatalog,
  type OnepiecePrint,
} from "@/features/catalog/services/card-api/onepiece.adapter";
import { mapPool } from "@/lib/proxy-print/map-pool";
import { deckEntryResolveKey } from "@/lib/proxy-print/parse-deck";
import { isUserUploadedCustomImage } from "@/lib/proxy-print/preview-image";
import type { DeckEntry, ProxyCardVariant } from "@/lib/proxy-print/types";

const CARD_ID = /^(?:(?:OP|ST|EB|PRB)\d{2}|P)-\d{3}$/i;

function singleVariant(key: string, name: string, imageUrl: string): ProxyCardVariant {
  return { key, label: name, rarity: null, setName: null, setCode: null, imageUrl };
}

function printToVariant(print: OnepiecePrint, imageUrl: string): ProxyCardVariant {
  return {
    key: `onepiece:${print.id}`,
    label: [print.setName, print.label].filter(Boolean).join(" — ") || print.name,
    rarity: print.rarity,
    setName: print.setName,
    setCode: isDonCard(print) ? null : print.cardId,
    imageUrl,
  };
}

function findCard(catalog: OnepieceCatalog, entry: DeckEntry): OnepieceCard | null {
  if (CARD_ID.test(entry.key)) return catalog.get(entry.key.toUpperCase()) ?? null;
  return searchOnepieceCards(catalog, entry.key)[0] ?? null;
}

/** Any DON!! fits any deck, so every one is offered: the listed character's first. */
function donVariants(catalog: OnepieceCatalog, card: OnepieceCard): ProxyCardVariant[] {
  const others = [...catalog.values()]
    .filter((other) => isDonCard(other) && other.cardId !== card.cardId)
    .sort((a, b) => a.name.localeCompare(b.name));
  return [card, ...others].flatMap((don) =>
    don.prints.flatMap((print) =>
      print.imageUrl
        ? [{
            ...printToVariant(print, print.imageUrl),
            label: [print.name, print.label, print.setName].filter(Boolean).join(" — "),
          }]
        : []
    )
  );
}

async function cardVariants(card: OnepieceCard): Promise<ProxyCardVariant[]> {
  const [regular, ...others] = card.prints;
  const cdnUrl = limitlessImageUrl(card.cardId);
  // That scan of the regular print is sharper, but new sets may be missing there.
  const useCdn =
    regular && !regular.label && !regular.promo && regular.imageId === card.cardId
      ? await isLimitlessImageAvailable(cdnUrl)
      : false;
  const regularUrl = useCdn ? cdnUrl : regular?.imageUrl;

  const variants = others.flatMap((print) =>
    print.imageUrl ? [printToVariant(print, print.imageUrl)] : []
  );
  if (regular && regularUrl) variants.unshift(printToVariant(regular, regularUrl));
  return variants.length
    ? variants
    : [singleVariant("default", card.name, cdnUrl)];
}

export function pickOnepieceVariant(
  variants: ProxyCardVariant[],
  entry: DeckEntry
): ProxyCardVariant | null {
  const hint = entry.artHint?.toLowerCase();
  const wanted =
    hint === "sp"
      ? variants.find((variant) => variant.rarity === "SP")
      : hint === "aa" || hint === "alt" || hint === "fa"
        ? variants.find((variant) => /alternate art|parallel|full art/i.test(variant.label))
        : hint && /^p\d+$/.test(hint)
          ? variants.find((variant) => new RegExp(`_${hint}(?:~|$)`, "i").test(variant.key))
          : undefined;
  return wanted ?? variants[0] ?? null;
}

export async function resolveOnepieceEntriesBulk(
  entries: DeckEntry[]
): Promise<Map<string, { name: string; variants: ProxyCardVariant[] }>> {
  const resolved = new Map<string, { name: string; variants: ProxyCardVariant[] }>();
  const toResolve: DeckEntry[] = [];

  for (const entry of entries) {
    if (isUserUploadedCustomImage(entry.customImageUrl)) {
      resolved.set(deckEntryResolveKey(entry), {
        name: entry.name,
        variants: [singleVariant("custom", entry.name, entry.customImageUrl!)],
      });
    } else {
      toResolve.push(entry);
    }
  }
  if (!toResolve.length) return resolved;

  // Without the catalog the deck still prints, with the regular art only.
  const catalog = await loadOnepieceCatalog().catch((error) => {
    console.error("One Piece catalog", error);
    return null;
  });

  await mapPool(toResolve, 8, async (entry) => {
    const found = catalog ? findCard(catalog, entry) : null;
    if (found) {
      const card = await loadCompleteOnepieceCard(found);
      resolved.set(deckEntryResolveKey(entry), {
        // Keep the name typed in the list; a bare number gets the catalog name.
        name: CARD_ID.test(entry.name) ? `${card.cardId} ${card.name}` : entry.name,
        variants: isDonCard(card) ? donVariants(catalog!, card) : await cardVariants(card),
      });
      return;
    }
    resolved.set(deckEntryResolveKey(entry), {
      name: entry.name,
      variants: CARD_ID.test(entry.key)
        ? [singleVariant("default", entry.name, limitlessImageUrl(entry.key))]
        : [],
    });
  });

  return resolved;
}
