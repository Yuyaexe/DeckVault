const fs = require("node:fs/promises");
const path = require("node:path");

const CONFIG_FILE = "wishlist-pages.json";
const API = "https://api.github.com";
const REQUEST_TIMEOUT_MS = 30000;
const MAX_HTML_LENGTH = 10 * 1024 * 1024;
/** Written by wishlist-page.ts; proves that a page in the repository came from DeckVault. */
const PAGE_MARKER = '<meta name="generator" content="DeckVault Wishlist">';

/** Accepts "owner/repo" or a github.com link. */
function parseRepository(input) {
  const cleaned = String(input ?? "")
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, "")
    .replace(/\/+$/, "")
    .replace(/\.git$/i, "");
  const match = /^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})$/.exec(cleaned);
  if (!match || match[2] === "." || match[2] === "..") {
    throw new Error("Informe o repositório no formato usuario/repositorio.");
  }
  return { owner: match[1], repo: match[2] };
}

function assertSlug(slug) {
  if (typeof slug !== "string" || slug.length > 60 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new Error("O endereço da página é inválido.");
  }
  return slug;
}

function pageUrl({ owner, repo }, slug) {
  const host = `${owner.toLowerCase()}.github.io`;
  const base = repo.toLowerCase() === host ? "" : `/${repo}`;
  return `https://${host}${base}/${slug}/`;
}

function createWishlistPages({ userDataDirectory, safeStorage, fetchImpl = fetch }) {
  const configPath = path.join(userDataDirectory, CONFIG_FILE);

  async function readConfig() {
    try {
      const parsed = JSON.parse(await fs.readFile(configPath, "utf8"));
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (error) {
      if (error?.code === "ENOENT" || error instanceof SyntaxError) return {};
      throw error;
    }
  }

  async function writeConfig(config) {
    await fs.mkdir(userDataDirectory, { recursive: true });
    const temporary = `${configPath}.tmp`;
    await fs.writeFile(temporary, `${JSON.stringify(config, null, 2)}\n`, "utf8");
    await fs.rename(temporary, configPath);
  }

  function describe(config) {
    return {
      configured: Boolean(config.owner && config.repo && config.token),
      repository: config.owner && config.repo ? `${config.owner}/${config.repo}` : null,
      baseUrl: config.owner && config.repo ? pageUrl(config, "x").slice(0, -2) : null,
      // Addresses are rebuilt from the repository name, so fixing its spelling fixes every link.
      pages: (Array.isArray(config.pages) ? config.pages : []).map((page) =>
        config.owner && config.repo ? { ...page, url: pageUrl(config, page.slug) } : page,
      ),
    };
  }

  function connection(config) {
    if (!config.owner || !config.repo || !config.token) {
      throw new Error("Configure o GitHub Pages nas Configurações antes de publicar.");
    }
    try {
      const token = safeStorage.decryptString(Buffer.from(config.token, "base64"));
      return { owner: config.owner, repo: config.repo, token };
    } catch {
      throw new Error("Não foi possível ler o token salvo. Cole o token de novo nas Configurações.");
    }
  }

  async function request(url, options = {}) {
    try {
      return await fetchImpl(url, { ...options, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch {
      throw new Error("Não foi possível falar com o GitHub. Confira a internet e tente de novo.");
    }
  }

  function github(target, resource, { method = "GET", body, raw = false } = {}) {
    return request(`${API}/repos/${target.owner}/${target.repo}${resource}`, {
      method,
      headers: {
        Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
        Authorization: `Bearer ${target.token}`,
        "User-Agent": "DeckVault",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  }

  function failure(response) {
    if (response.status === 401) return new Error("O GitHub recusou o token. Ele pode ter expirado: gere outro e salve nas Configurações.");
    if (response.status === 403 || response.status === 429) {
      if (response.status === 429 || response.headers.get("x-ratelimit-remaining") === "0") {
        return new Error("O GitHub limitou os pedidos por enquanto. Tente de novo mais tarde.");
      }
      return new Error('O token não tem permissão. Ele precisa de "Contents: Read and write" nesse repositório.');
    }
    if (response.status === 404) return new Error("Repositório não encontrado, ou o token não tem acesso a ele.");
    if (response.status === 409) return new Error("O repositório mudou durante o envio. Tente de novo.");
    return new Error(`O GitHub respondeu com o erro ${response.status}. Tente de novo.`);
  }

  /**
   * GitHub's API ignores upper/lower case in the repository name, but the Pages address does not.
   * Always keep the name exactly as GitHub spells it.
   */
  async function fetchRepository(target) {
    const response = await github(target, "");
    if (!response.ok) throw failure(response);
    const info = await response.json();
    return { info, name: info.full_name ? parseRepository(info.full_name) : { owner: target.owner, repo: target.repo } };
  }

  /** The file's sha, or null when this page does not exist yet. */
  async function findPageSha(target, slug) {
    const response = await github(target, `/contents/${slug}`);
    if (response.status === 404) return null;
    if (!response.ok) throw failure(response);
    const entries = await response.json();
    if (!Array.isArray(entries)) throw new Error(`Já existe um arquivo "${slug}" no repositório. Escolha outro nome.`);
    return entries.find((entry) => entry.name === "index.html")?.sha ?? null;
  }

  async function assertOwnPage(target, slug) {
    const response = await github(target, `/contents/${slug}/index.html`, { raw: true });
    if (!response.ok) throw failure(response);
    if (!(await response.text()).includes(PAGE_MARKER)) {
      throw new Error(`A página "${slug}" já existe e não foi criada pelo DeckVault. Escolha outro nome.`);
    }
  }

  return {
    async getState() {
      return describe(await readConfig());
    },

    async connect({ repository, token } = {}) {
      const parsed = parseRepository(repository);
      const cleanToken = typeof token === "string" ? token.trim() : "";
      if (!cleanToken || /\s/.test(cleanToken)) throw new Error("Informe um token válido do GitHub.");
      if (!safeStorage.isEncryptionAvailable()) {
        throw new Error("O Windows não liberou a criptografia, então o token não foi salvo.");
      }
      const { info, name } = await fetchRepository({ ...parsed, token: cleanToken });
      if (info.private) throw new Error("O repositório precisa ser público para o GitHub Pages gratuito.");
      if (info.archived) throw new Error("Esse repositório está arquivado e não aceita mudanças.");
      if (info.permissions && !info.permissions.push) throw new Error("Essa conta não pode gravar nesse repositório.");

      const config = await readConfig();
      const sameRepository =
        `${config.owner}/${config.repo}`.toLowerCase() === `${parsed.owner}/${parsed.repo}`.toLowerCase();
      const next = {
        ...name,
        token: safeStorage.encryptString(cleanToken).toString("base64"),
        pages: sameRepository && Array.isArray(config.pages) ? config.pages : [],
      };
      await writeConfig(next);
      return { ...describe(next), pagesEnabled: info.has_pages === true };
    },

    /** Forgets the token only; the pages stay online and the list stays here. */
    async disconnect() {
      const config = await readConfig();
      delete config.token;
      await writeConfig(config);
      return describe(config);
    },

    async publish({ slug, title, html, cardCount } = {}) {
      assertSlug(slug);
      if (typeof html !== "string" || !html.includes(PAGE_MARKER)) throw new Error("A página gerada é inválida.");
      if (html.length > MAX_HTML_LENGTH) throw new Error("A lista é grande demais para publicar em uma página.");
      const config = await readConfig();
      const saved = connection(config);
      const { name } = await fetchRepository(saved);
      const target = { ...saved, ...name };
      const pages = describe(config).pages;

      const sha = await findPageSha(target, slug);
      if (sha && !pages.some((page) => page.slug === slug)) await assertOwnPage(target, slug);
      const response = await github(target, `/contents/${slug}/index.html`, {
        method: "PUT",
        body: {
          message: `${sha ? "Update" : "Publish"} wishlist ${slug}`,
          content: Buffer.from(html, "utf8").toString("base64"),
          ...(sha ? { sha } : {}),
        },
      });
      if (!response.ok) throw failure(response);

      const page = {
        slug,
        title: String(title ?? slug).slice(0, 200),
        url: pageUrl(target, slug),
        cardCount: Number.isFinite(cardCount) ? cardCount : 0,
        publishedAt: new Date().toISOString(),
      };
      const next = { ...config, ...name, pages: [page, ...pages.filter((entry) => entry.slug !== slug)] };
      await writeConfig(next);
      return { page, state: describe(next) };
    },

    /** True once the public address serves this exact version. */
    async isLive({ slug, version } = {}) {
      assertSlug(slug);
      const config = await readConfig();
      if (!config.owner || !config.repo || typeof version !== "string" || !version) return false;
      try {
        const response = await request(`${pageUrl(config, slug)}?v=${encodeURIComponent(version)}`, { cache: "no-store" });
        return response.ok && (await response.text()).includes(`content="${version}"`);
      } catch {
        return false;
      }
    },

    async unpublish({ slug } = {}) {
      assertSlug(slug);
      const config = await readConfig();
      const pages = describe(config).pages;
      if (!pages.some((page) => page.slug === slug)) throw new Error("Essa página não está na lista do DeckVault.");
      const target = connection(config);
      const sha = await findPageSha(target, slug);
      if (sha) {
        const response = await github(target, `/contents/${slug}/index.html`, {
          method: "DELETE",
          body: { message: `Remove wishlist ${slug}`, sha },
        });
        if (!response.ok) throw failure(response);
      }
      const next = { ...config, pages: pages.filter((page) => page.slug !== slug) };
      await writeConfig(next);
      return describe(next);
    },
  };
}

function registerWishlistPages({ app, ipcMain, safeStorage, appOrigin }) {
  const service = createWishlistPages({ userDataDirectory: app.getPath("userData"), safeStorage });
  // One at a time: each action reads and rewrites the same config file.
  let queue = Promise.resolve();
  const handle = (channel, action, serial = true) => {
    ipcMain.handle(channel, (event, payload) => {
      if (event.senderFrame !== event.sender.mainFrame || new URL(event.senderFrame.url).origin !== appOrigin) {
        throw new Error("Origem não autorizada.");
      }
      if (!serial) return action(payload);
      const result = queue.then(() => action(payload));
      queue = result.catch(() => {});
      return result;
    });
  };
  handle("wishlist-get-state", () => service.getState());
  handle("wishlist-connect", (payload) => service.connect(payload));
  handle("wishlist-disconnect", () => service.disconnect());
  handle("wishlist-publish", (payload) => service.publish(payload));
  handle("wishlist-unpublish", (payload) => service.unpublish(payload));
  handle("wishlist-is-live", (payload) => service.isLive(payload), false);
}

module.exports = { createWishlistPages, registerWishlistPages, parseRepository, pageUrl, PAGE_MARKER };
