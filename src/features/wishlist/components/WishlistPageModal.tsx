"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Copy, Download, ExternalLink, Globe, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/shared/Modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PublishedWishlists } from "@/features/wishlist/components/PublishedWishlists";
import { desktopErrorMessage } from "@/features/wishlist/desktop-error";
import { buildWishlistHtml, toWishlistCards, wishlistSlug } from "@/features/wishlist/services/wishlist-page";
import type { DemoOwnedCard } from "@/lib/demo/types";
import { useLocale, useT } from "@/lib/i18n/context";
import type { WishlistPagesState } from "@/types/electron";

const LIVE_CHECK_INTERVAL_MS = 5000;
const LIVE_CHECK_LIMIT = 36;

interface PublishedResult {
  slug: string;
  url: string;
  version: string;
  status: "waiting" | "live" | "delayed";
}

/** Mount only while open, so each opening starts from the cards selected at that moment. */
export function WishlistPageModal({
  cards,
  collectionName,
  onClose,
}: {
  cards: DemoOwnedCard[];
  collectionName: string;
  onClose: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const [title, setTitle] = useState(collectionName);
  const [state, setState] = useState<WishlistPagesState | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [result, setResult] = useState<PublishedResult | null>(null);
  const pageCards = useMemo(() => toWishlistCards(cards), [cards]);
  const slug = wishlistSlug(title);
  const replaces = state?.pages.find((page) => page.slug === slug);

  useEffect(() => {
    let mounted = true;
    void window.deckvaultDesktop?.wishlistPages?.getState().then((value) => {
      if (mounted) setState(value);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // GitHub takes a while to put a new page online; tell the user when the link really works.
  const waitingSlug = result?.status === "waiting" ? result.slug : null;
  const waitingVersion = result?.status === "waiting" ? result.version : null;
  useEffect(() => {
    const api = window.deckvaultDesktop?.wishlistPages;
    if (!api || !waitingSlug || !waitingVersion) return;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout>;
    const finish = (status: "live" | "delayed") =>
      setResult((current) => (current?.version === waitingVersion ? { ...current, status } : current));
    const check = async () => {
      attempts += 1;
      const live = await api.isLive({ slug: waitingSlug, version: waitingVersion }).catch(() => false);
      if (cancelled) return;
      if (live) finish("live");
      else if (attempts >= LIVE_CHECK_LIMIT) finish("delayed");
      else timer = setTimeout(() => void check(), LIVE_CHECK_INTERVAL_MS);
    };
    timer = setTimeout(() => void check(), LIVE_CHECK_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [waitingSlug, waitingVersion]);

  const build = () => {
    const generatedAt = new Date();
    return {
      version: generatedAt.toISOString(),
      html: buildWishlistHtml({ title, cards: pageCards, generatedAt, locale }),
    };
  };

  const saveHtml = () => {
    const url = URL.createObjectURL(new Blob([build().html], { type: "text/html;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${slug}.html`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("wishlist.linkCopied"));
    } catch {
      toast.error(t("export.copyFailed"));
    }
  };

  const publish = async () => {
    const api = window.deckvaultDesktop?.wishlistPages;
    if (!api) return;
    setPublishing(true);
    try {
      const { html, version } = build();
      const cardCount = pageCards.reduce((total, card) => total + card.quantity, 0);
      const published = await api.publish({ slug, title: title.trim(), html, cardCount });
      setState(published.state);
      setResult({ slug, url: published.page.url, version, status: "waiting" });
      await copyLink(published.page.url);
    } catch (error) {
      toast.error(desktopErrorMessage(error, t("wishlist.publishFailed")));
    } finally {
      setPublishing(false);
    }
  };

  const invalid = !title.trim() || pageCards.length === 0;

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open && !publishing) onClose();
      }}
      title={t("wishlist.title")}
      description={t("wishlist.description")}
      footer={
        <div className="flex w-full flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={saveHtml} disabled={invalid || publishing}>
            <Download className="mr-2 h-4 w-4" />
            {t("wishlist.saveHtml")}
          </Button>
          {state?.configured && (
            <Button onClick={() => void publish()} disabled={invalid || publishing}>
              {publishing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Globe className="mr-2 h-4 w-4" />}
              {t(replaces ? "wishlist.update" : "wishlist.publish")}
            </Button>
          )}
        </div>
      }
    >
      <div className="min-w-0 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="wishlist-title">{t("wishlist.name")}</Label>
          <Input id="wishlist-title" maxLength={100} value={title} onChange={(event) => setTitle(event.target.value)} />
          {state?.configured && (
            <p className="break-all text-xs text-muted-foreground">
              {state.baseUrl}
              {slug}/
            </p>
          )}
          {replaces && !result && <p className="text-xs text-amber-500">{t("wishlist.replaces")}</p>}
        </div>
        <p className="text-sm text-muted-foreground">
          {t("wishlist.summary", { count: pageCards.length })} {t("wishlist.privacy")}
        </p>
        {result && (
          <div role="status" className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
            <p className="flex items-center gap-2 text-sm font-medium">
              {result.status === "waiting" && <Loader2 className="h-4 w-4 shrink-0 animate-spin" />}
              {t(`wishlist.status.${result.status}`)}
            </p>
            <p className="break-all text-sm">{result.url}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => void copyLink(result.url)}>
                <Copy className="h-4 w-4" />
                {t("wishlist.copyLink")}
              </Button>
              <Button asChild size="sm" variant="outline">
                <a href={result.url} target="_blank" rel="noreferrer">
                  <ExternalLink className="h-4 w-4" />
                  {t("wishlist.openPage")}
                </a>
              </Button>
            </div>
          </div>
        )}
        {state && !state.configured && (
          <p className="rounded-lg border border-border p-3 text-sm">
            {t("wishlist.needsSetup")}{" "}
            <Link href="/settings#wishlist-pages" className="text-primary underline" onClick={onClose}>
              {t("wishlist.openSettings")}
            </Link>
          </p>
        )}
        {state && (
          <PublishedWishlists
            state={state}
            disabled={publishing}
            onChange={(next) => {
              setState(next);
              setResult((current) => (current && next.pages.some((page) => page.slug === current.slug) ? current : null));
            }}
          />
        )}
      </div>
    </Modal>
  );
}
