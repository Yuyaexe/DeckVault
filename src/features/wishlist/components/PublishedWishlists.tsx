"use client";

import { useState } from "react";
import { Copy, ExternalLink, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { desktopErrorMessage } from "@/features/wishlist/desktop-error";
import { useLocale, useT } from "@/lib/i18n/context";
import type { WishlistPagesState } from "@/types/electron";

export function PublishedWishlists({
  state,
  onChange,
  disabled = false,
}: {
  state: WishlistPagesState;
  onChange: (state: WishlistPagesState) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  if (state.pages.length === 0) return null;

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("wishlist.linkCopied"));
    } catch {
      toast.error(t("export.copyFailed"));
    }
  };

  const remove = async (slug: string) => {
    const api = window.deckvaultDesktop?.wishlistPages;
    if (!api) return;
    setRemoving(slug);
    try {
      onChange(await api.unpublish({ slug }));
      toast.success(t("wishlist.removed"));
    } catch (error) {
      toast.error(desktopErrorMessage(error, t("wishlist.removeFailed")));
    } finally {
      setRemoving(null);
      setConfirming(null);
    }
  };

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">{t("wishlist.published")}</h3>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {state.pages.map((page) => (
          <li key={page.slug} className="space-y-2 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{page.title}</p>
                <p className="text-xs text-muted-foreground">
                  {t("wishlist.publishedInfo", {
                    count: page.cardCount,
                    date: new Date(page.publishedAt).toLocaleDateString(locale),
                  })}
                </p>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button type="button" size="icon" variant="ghost" title={t("wishlist.copyLink")} aria-label={t("wishlist.copyLink")} onClick={() => void copy(page.url)}>
                  <Copy className="h-4 w-4" />
                </Button>
                <Button asChild size="icon" variant="ghost">
                  <a href={page.url} target="_blank" rel="noreferrer" title={t("wishlist.openPage")} aria-label={t("wishlist.openPage")}>
                    <ExternalLink className="h-4 w-4" />
                  </a>
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  title={t("wishlist.takeDown")}
                  aria-label={t("wishlist.takeDown")}
                  disabled={disabled || !state.configured || removing != null}
                  onClick={() => setConfirming(page.slug)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
            {confirming === page.slug && (
              <div className="space-y-2 rounded-md bg-muted/40 p-2">
                <p className="text-xs">{t("wishlist.takeDownConfirm")}</p>
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant="destructive" disabled={removing != null} onClick={() => void remove(page.slug)}>
                    {removing === page.slug && <Loader2 className="h-4 w-4 animate-spin" />}
                    {t("wishlist.takeDown")}
                  </Button>
                  <Button type="button" size="sm" variant="outline" disabled={removing != null} onClick={() => setConfirming(null)}>
                    {t("common.cancel")}
                  </Button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
