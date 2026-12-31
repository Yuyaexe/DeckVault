import type { CardApiAdapter } from "./types";
import { yugiohAdapter } from "./yugioh.adapter";
import { pokemonAdapter } from "./pokemon.adapter";
import { digimonAdapter } from "./digimon.adapter";
import { riftboundAdapter } from "./riftbound.adapter";
import { onepieceAdapter } from "./onepiece.adapter";

const adapters: Record<string, CardApiAdapter> = {
  yugioh: yugiohAdapter,
  pokemon: pokemonAdapter,
  digimon: digimonAdapter,
  riftbound: riftboundAdapter,
  onepiece: onepieceAdapter,
};

const SUPPORTED_GAMES = ["yugioh", "pokemon", "digimon", "riftbound", "onepiece"] as const;

export function getCardAdapter(gameSlug: string): CardApiAdapter | null {
  return adapters[gameSlug] ?? null;
}

export function isApiSupported(gameSlug: string): boolean {
  return SUPPORTED_GAMES.includes(gameSlug as (typeof SUPPORTED_GAMES)[number]);
}

export function isQuickAddSupported(gameSlug: string): boolean {
  return isApiSupported(gameSlug);
}
