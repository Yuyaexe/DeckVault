/**
 * Canonical allowlist for remote card/anime image hosts.
 * Match by exact hostname or registrable suffix (never substring).
 */
export const TRUSTED_IMAGE_HOST_SUFFIXES = [
  "ygoprodeck.com",
  "limitlesstcg.com",
  "digimoncard.io",
  "digimoncard.com",
  "world.digimoncard.com",
  "dbs-cardgame.com",
  "pokemontcg.io",
  "pokemoncard.io",
  "scrydex.com",
  "tcgdex.net",
  "digitaloceanspaces.com",
  "cardtrader.com",
  "product-images.cardtrader.com",
  "tcgplayer.com",
  "static.wikia.nocookie.net",
  "wikia.nocookie.net",
  "wikimedia.org",
  "upload.wikimedia.org",
  "images.rifthunt.com",
  "optcgapi.com",
] as const;

/**
 * Hostnames for Next.js `images.remotePatterns`: each suffix and its subdomains,
 * the same hosts isTrustedImageHost accepts. A host only in one of the two lists
 * would show N/A, because the image optimizer refuses it. Next allows 50 patterns.
 */
export const TRUSTED_IMAGE_REMOTE_HOSTNAMES: string[] = TRUSTED_IMAGE_HOST_SUFFIXES.filter(
  (host) => !TRUSTED_IMAGE_HOST_SUFFIXES.some((suffix) => host.endsWith(`.${suffix}`))
).flatMap((suffix) => [suffix, `**.${suffix}`]);

export function isTrustedImageHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return TRUSTED_IMAGE_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`)
  );
}

export function isTrustedImageUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return false;
    return isTrustedImageHost(url.hostname);
  } catch {
    return false;
  }
}
