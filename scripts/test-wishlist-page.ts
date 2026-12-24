import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  buildWishlistHtml,
  toWishlistCards,
  wishlistSlug,
  WISHLIST_PAGE_MARKER,
} from "../src/features/wishlist/services/wishlist-page";
import type { DemoOwnedCard } from "../src/lib/demo/types";

const { createWishlistPages, parseRepository, pageUrl, PAGE_MARKER } = createRequire(import.meta.url)(
  "../electron/wishlist-pages.cjs"
);

function owned(name: string, extra: Partial<DemoOwnedCard["card"]> = {}, quantity = 1): DemoOwnedCard {
  return {
    id: name, quantity, purchasePrice: 987.65, notes: "nota secreta", tagIds: [],
    card: {
      id: name, gameSlug: "yugioh", gameName: "Yu-Gi-Oh!", externalId: "1", name,
      setCode: "LOB", setName: "Legend", collectorNumber: "LOB-001", rarity: "Ultra Rare",
      imageUrl: "https://images.ygoprodeck.com/images/cards/1.jpg", marketPrice: 432.1, ...extra,
    },
  } as unknown as DemoOwnedCard;
}

const page = (cards: DemoOwnedCard[], title = "Lista") =>
  buildWishlistHtml({ title, cards: toWishlistCards(cards), generatedAt: new Date("2026-12-24T12:00:00Z"), locale: "pt-BR" });

test("copies are merged and only public https images are kept", () => {
  const cards = toWishlistCards([
    owned("B", { imageUrl: "data:image/png;base64,AA" }),
    owned("A", {}, 2),
    owned("A", {}, 1),
    owned("A", { rarity: "Common" }),
  ]);
  assert.deepEqual(cards.map((c) => [c.name, c.rarity, c.quantity]), [["A", "Ultra Rare", 3], ["A", "Common", 1], ["B", "Ultra Rare", 1]]);
  assert.equal(cards[0].image, "https://images.ygoprodeck.com/images/cards_small/1.jpg");
  assert.equal(cards[2].image, null);
});

test("prices and notes never reach the public page", () => {
  const html = page([owned("A")]);
  for (const secret of ["987.65", "432.1", "nota secreta"]) assert.equal(html.includes(secret), false);
});

test("card text and title cannot inject HTML", () => {
  const html = page([owned("</script><img src=x onerror=alert(1)>")], '<b>"x"</b>');
  assert.equal(html.includes("<img src=x"), false);
  assert.equal(html.includes("<b>"), false);
  const json = /id="data">(.*?)<\/script>/.exec(html)![1];
  assert.equal(JSON.parse(json).cards[0].name, "</script><img src=x onerror=alert(1)>");
});

test("slugs are safe for any title", () => {
  assert.equal(wishlistSlug("Minha Coleção #1!"), "minha-colecao-1");
  assert.equal(wishlistSlug("遊戯王"), "wishlist");
  assert.match(wishlistSlug(`${"a".repeat(59)} b`), /^a{59}$/);
});

test("repository names and page addresses", () => {
  assert.deepEqual(parseRepository("https://github.com/Foo/wishlists.git"), { owner: "Foo", repo: "wishlists" });
  for (const bad of ["foo", "foo/bar/baz", "foo/..", "../x"]) assert.throws(() => parseRepository(bad));
  assert.equal(pageUrl({ owner: "Foo", repo: "wishlists" }, "a"), "https://foo.github.io/wishlists/a/");
  assert.equal(pageUrl({ owner: "Foo", repo: "Foo.github.io" }, "a"), "https://foo.github.io/a/");
  assert.equal(PAGE_MARKER, WISHLIST_PAGE_MARKER);
});

/** Small in-memory GitHub: enough of the contents API to publish, update and delete. */
function fakeGithub() {
  const files = new Map<string, { sha: string; text: string }>();
  const calls: string[] = [];
  let sha = 0;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const fetchImpl = async (url: string, options: RequestInit = {}) => {
    const method = options.method ?? "GET";
    const headers = options.headers as Record<string, string>;
    calls.push(`${method} ${url}`);
    if (headers.Authorization !== "Bearer good") return json({}, 401);
    const resource = url.replace(/^https:\/\/api\.github\.com\/repos\/foo\/lists/i, "");
    if (resource === "") return json({ full_name: "Foo/lists", private: false, archived: false, has_pages: true, permissions: { push: true } });
    const file = resource.replace("/contents/", "");
    const current = files.get(file);
    if (method === "GET") {
      if (headers.Accept.includes("raw")) return current ? new Response(current.text) : json({}, 404);
      const inside = files.get(`${file}/index.html`);
      return inside ? json([{ name: "index.html", sha: inside.sha }]) : json({}, 404);
    }
    const body = JSON.parse(String(options.body));
    if (current && body.sha !== current.sha) return json({}, 409);
    if (method === "DELETE") files.delete(file);
    else files.set(file, { sha: String(++sha), text: Buffer.from(body.content, "base64").toString("utf8") });
    return json({});
  };
  return { files, calls, fetchImpl };
}

test("connect, publish, update and take offline", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "deckvault-wishlist-"));
  const github = fakeGithub();
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (text: string) => Buffer.from([...text].reverse().join("")),
    decryptString: (data: Buffer) => [...data.toString()].reverse().join(""),
  };
  const service = createWishlistPages({ userDataDirectory: directory, safeStorage, fetchImpl: github.fetchImpl });
  const html = page([owned("Dragão")]);
  try {
    await assert.rejects(service.publish({ slug: "lista", title: "Lista", html }), /Configure/);
    await assert.rejects(service.connect({ repository: "Foo/lists", token: "bad" }), /recusou o token/);
    assert.equal((await service.getState()).configured, false);

    const state = await service.connect({ repository: "Foo/lists", token: " good " });
    assert.equal(state.pagesEnabled, true);
    assert.equal(JSON.stringify(state).includes("good"), false);
    assert.equal((await readFile(path.join(directory, "wishlist-pages.json"), "utf8")).includes("good"), false);

    const { page: published } = await service.publish({ slug: "lista", title: "Lista", html, cardCount: 1 });
    assert.equal(published.url, "https://foo.github.io/lists/lista/");
    assert.equal(github.files.get("lista/index.html")!.text, html);

    const updated = page([owned("Outra")]);
    const second = await service.publish({ slug: "lista", title: "Lista", html: updated, cardCount: 1 });
    assert.equal(second.state.pages.length, 1);
    assert.equal(github.files.get("lista/index.html")!.text, updated);

    github.files.set("site/index.html", { sha: "x", text: "<h1>outro site</h1>" });
    await assert.rejects(service.publish({ slug: "site", title: "Site", html }), /não foi criada pelo DeckVault/);
    await assert.rejects(service.unpublish({ slug: "site" }), /não está na lista/);
    await assert.rejects(service.publish({ slug: "../x", title: "x", html }), /inválido/);
    assert.equal(github.files.get("site/index.html")!.text, "<h1>outro site</h1>");

    const after = await service.unpublish({ slug: "lista" });
    assert.deepEqual(after.pages, []);
    assert.equal(github.files.has("lista/index.html"), false);

    // The Pages address is case-sensitive, so links must use GitHub's own spelling.
    const respelled = await service.connect({ repository: "foo/LISTS", token: "good" });
    assert.equal(respelled.baseUrl, "https://foo.github.io/lists/");
    const file = path.join(directory, "wishlist-pages.json");
    const oldPage = { slug: "velha", title: "Velha", url: "https://foo.github.io/LISTS/velha/", cardCount: 1, publishedAt: "" };
    await writeFile(file, JSON.stringify({ ...JSON.parse(await readFile(file, "utf8")), repo: "LISTS", pages: [oldPage] }));
    const healed = await service.publish({ slug: "lista", title: "Lista", html, cardCount: 1 });
    assert.deepEqual(healed.state.pages.map((p: { url: string }) => p.url), [
      "https://foo.github.io/lists/lista/",
      "https://foo.github.io/lists/velha/",
    ]);

    const disconnected = await service.disconnect();
    assert.equal(disconnected.configured, false);
    assert.equal(disconnected.repository, "Foo/lists");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
