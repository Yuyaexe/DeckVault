import type { DemoOwnedCard } from "@/lib/demo/types";
import type { AppLocale } from "@/lib/i18n/types";

/** Checked by electron/wishlist-pages.cjs before a page is overwritten. Keep both equal. */
export const WISHLIST_PAGE_MARKER = '<meta name="generator" content="DeckVault Wishlist">';

/** Only what the public page shows: never price paid, notes, tags or ids. */
export interface WishlistPageCard {
  name: string;
  game: string;
  set: string;
  number: string;
  rarity: string;
  quantity: number;
  image: string | null;
}

const TEXT = {
  "pt-BR": {
    lang: "pt-BR",
    wanted: "Cartas que eu procuro",
    search: "Buscar carta, set ou código",
    allGames: "Todos os jogos",
    allRarities: "Todas as raridades",
    count: "{shown} de {total} cartas",
    empty: "Nenhuma carta encontrada nesta lista.",
    generated: "Lista gerada em",
    noScript: "Ative o JavaScript para ver a lista.",
  },
  en: {
    lang: "en",
    wanted: "Cards I am looking for",
    search: "Search card, set or code",
    allGames: "All games",
    allRarities: "All rarities",
    count: "{shown} of {total} cards",
    empty: "No cards found in this list.",
    generated: "List generated on",
    noScript: "Turn on JavaScript to see the list.",
  },
} as const;

export function wishlistSlug(title: string): string {
  const slug = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "");
  return slug || "wishlist";
}

/** Public https images only; local files and data URLs would not open for other people. */
function publicImage(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    if (parsed.hostname === "images.ygoprodeck.com") {
      parsed.pathname = parsed.pathname.replace(/^\/images\/cards\//, "/images/cards_small/");
    }
    return parsed.href;
  } catch {
    return null;
  }
}

export function toWishlistCards(cards: DemoOwnedCard[]): WishlistPageCard[] {
  const merged = new Map<string, WishlistPageCard>();
  for (const { card, quantity } of cards) {
    const entry: WishlistPageCard = {
      name: card.name,
      game: card.gameName,
      set: card.setName ?? "",
      number: card.collectorNumber ?? card.setCode ?? "",
      rarity: card.rarity ?? "",
      quantity,
      image: publicImage(card.imageUrl),
    };
    const key = JSON.stringify([entry.game, entry.name, entry.set, entry.number, entry.rarity]);
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, entry);
      continue;
    }
    existing.quantity += quantity;
    existing.image ??= entry.image;
  }
  return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** JSON inside a <script>: "<" is escaped so card text can never close the tag. */
function scriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

const STYLE = `
:root{color-scheme:dark;--bg:#121318;--panel:#1c1e26;--line:#30333f;--text:#f1f2f6;--muted:#a5a9b8;--accent:#8ea2ff}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header,main,footer{max-width:1120px;margin:0 auto;padding:0 16px}
header{padding-top:28px}
h1{margin:0;font-size:1.7rem;line-height:1.2;overflow-wrap:anywhere}
.sub{margin:4px 0 0;color:var(--muted)}
.bar{position:sticky;top:0;z-index:1;background:var(--bg);border-bottom:1px solid var(--line);margin-top:16px}
.bar form{max-width:1120px;margin:0 auto;padding:12px 16px;display:flex;flex-wrap:wrap;gap:8px}
input,select{height:44px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--text);font:inherit;padding:0 12px;min-width:0}
input{flex:1 1 260px}
select{flex:0 1 200px}
input:focus-visible,select:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
#count{margin:14px 0;color:var(--muted);font-size:.9rem}
ul{list-style:none;margin:0;padding:0;display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}
li{background:var(--panel);border:1px solid var(--line);border-radius:10px;overflow:hidden;display:flex;flex-direction:column}
li[hidden]{display:none}
.art{position:relative;aspect-ratio:59/86;background:#0c0d11;display:grid;place-items:center;color:var(--muted);font-size:.85rem;text-align:center}
.art img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
.qty{position:absolute;right:6px;top:6px;background:var(--accent);color:#0c0d11;font-weight:700;font-size:.85rem;border-radius:6px;padding:1px 7px}
.info{padding:10px;font-size:.82rem;color:var(--muted);overflow-wrap:anywhere}
.info strong{display:block;color:var(--text);font-size:.95rem;line-height:1.3;margin-bottom:3px}
#empty{padding:40px 0;text-align:center;color:var(--muted)}
footer{padding-top:28px;padding-bottom:28px;color:var(--muted);font-size:.85rem}
@media(max-width:480px){ul{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}select{flex:1 1 130px}}
`;

const SCRIPT = `
(function(){
var data=JSON.parse(document.getElementById("data").textContent),cards=data.cards,text=data.text;
var list=document.getElementById("list"),query=document.getElementById("q"),game=document.getElementById("game"),rarity=document.getElementById("rarity");
function norm(s){return s.normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").normalize("NFC").toLowerCase().replace(/[^\\p{L}\\p{N}\\p{M}]+/gu," ").trim()}
function el(tag,cls,value){var n=document.createElement(tag);if(cls)n.className=cls;if(value)n.textContent=value;return n}
function fill(select,key,all){
  var values=Array.from(new Set(cards.map(function(c){return c[key]}).filter(Boolean))).sort();
  select.add(new Option(all,""));
  values.forEach(function(v){select.add(new Option(v,v))});
  select.hidden=values.length<2;
}
fill(game,"game",text.allGames);fill(rarity,"rarity",text.allRarities);
var rows=cards.map(function(c){
  var li=el("li"),art=el("div","art",c.name);
  if(c.image){var img=el("img");img.loading="lazy";img.decoding="async";img.alt="";img.onerror=function(){img.remove()};img.src=c.image;art.append(img)}
  if(c.quantity>1)art.append(el("span","qty","\\u00d7"+c.quantity));
  var info=el("div","info");
  info.append(el("strong","",c.name));
  [c.set,c.number,c.rarity].filter(Boolean).forEach(function(v){info.append(el("div","",v))});
  li.append(art,info);list.append(li);
  return {li:li,card:c,hay:" "+norm([c.name,c.set,c.number,c.rarity,c.game].join(" "))};
});
function update(){
  var words=norm(query.value).split(" ").filter(Boolean),shown=0;
  rows.forEach(function(r){
    var ok=(!game.value||r.card.game===game.value)&&(!rarity.value||r.card.rarity===rarity.value)&&words.every(function(w){return r.hay.includes(w)});
    r.li.hidden=!ok;if(ok)shown++;
  });
  document.getElementById("count").textContent=text.count.replace("{shown}",shown).replace("{total}",rows.length);
  document.getElementById("empty").hidden=shown>0;
}
document.getElementById("form").addEventListener("submit",function(e){e.preventDefault()});
[query,game,rarity].forEach(function(n){n.addEventListener("input",update)});
update();
})();
`;

/** One self-contained page: search and filters work offline, only the photos need internet. */
export function buildWishlistHtml(input: {
  title: string;
  cards: WishlistPageCard[];
  generatedAt: Date;
  locale: AppLocale;
}): string {
  const text = input.locale === "pt-BR" ? TEXT["pt-BR"] : TEXT.en;
  const title = escapeHtml(input.title.trim() || "Wishlist");
  const date = input.generatedAt.toLocaleDateString(text.lang, { dateStyle: "long" });
  const data = scriptJson({ cards: input.cards, text });

  return `<!DOCTYPE html>
<html lang="${text.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex">
${WISHLIST_PAGE_MARKER}
<meta name="deckvault-version" content="${input.generatedAt.toISOString()}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${text.wanted}: ${input.cards.length}">
<title>${title}</title>
<style>${STYLE}</style>
</head>
<body>
<header><h1>${title}</h1><p class="sub">${text.wanted}</p></header>
<div class="bar"><form id="form" role="search">
<input id="q" type="search" autocomplete="off" placeholder="${text.search}" aria-label="${text.search}">
<select id="game" aria-label="${text.allGames}"></select>
<select id="rarity" aria-label="${text.allRarities}"></select>
</form></div>
<main>
<noscript>${text.noScript}</noscript>
<p id="count" role="status"></p>
<ul id="list"></ul>
<p id="empty" hidden>${text.empty}</p>
</main>
<footer>${text.generated} ${escapeHtml(date)} · DeckVault</footer>
<script type="application/json" id="data">${data}</script>
<script>${SCRIPT}</script>
</body>
</html>
`;
}
