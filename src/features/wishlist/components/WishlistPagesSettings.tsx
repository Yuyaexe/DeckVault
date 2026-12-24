"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PublishedWishlists } from "@/features/wishlist/components/PublishedWishlists";
import { desktopErrorMessage } from "@/features/wishlist/desktop-error";
import { useT } from "@/lib/i18n/context";
import type { WishlistPagesState } from "@/types/electron";

/** GitHub Pages connection. The token goes straight to Electron and never enters the app's stores. */
export function WishlistPagesSettings() {
  const t = useT();
  const [state, setState] = useState<WishlistPagesState | null>(null);
  const [repository, setRepository] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [pagesDisabled, setPagesDisabled] = useState(false);

  useEffect(() => {
    let mounted = true;
    void window.deckvaultDesktop?.wishlistPages?.getState().then((value) => {
      if (!mounted) return;
      setState(value);
      setRepository(value.repository ?? "");
    });
    return () => {
      mounted = false;
    };
  }, []);

  if (!state) return null;

  const connect = async () => {
    const api = window.deckvaultDesktop?.wishlistPages;
    if (!api) return;
    setBusy(true);
    try {
      const { pagesEnabled, ...next } = await api.connect({ repository, token });
      setState(next);
      setRepository(next.repository ?? "");
      setToken("");
      setPagesDisabled(!pagesEnabled);
      toast.success(t("wishlist.connected"));
    } catch (error) {
      toast.error(desktopErrorMessage(error, t("wishlist.connectFailed")));
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    const api = window.deckvaultDesktop?.wishlistPages;
    if (!api) return;
    setBusy(true);
    try {
      setState(await api.disconnect());
      setPagesDisabled(false);
      toast.success(t("wishlist.disconnected"));
    } catch (error) {
      toast.error(desktopErrorMessage(error, t("wishlist.connectFailed")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="wishlist-pages" className="space-y-3 border-t border-border pt-6">
      <div>
        <h2 className="text-base font-semibold sm:text-lg">{t("wishlist.settingsTitle")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("wishlist.settingsHint")}</p>
      </div>
      <p className="break-all text-sm font-medium">
        {state.configured
          ? t("wishlist.statusConfigured", { repository: state.repository ?? "" })
          : t("wishlist.statusNotConfigured")}
      </p>
      {!state.configured && (
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>
            <a className="text-primary underline" href="https://github.com/new" target="_blank" rel="noreferrer">
              {t("wishlist.step1Link")}
            </a>{" "}
            {t("wishlist.step1")}
          </li>
          <li>{t("wishlist.step2")}</li>
          <li>
            <a className="text-primary underline" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">
              {t("wishlist.step3Link")}
            </a>{" "}
            {t("wishlist.step3")}
          </li>
        </ol>
      )}
      {pagesDisabled && (
        <p role="status" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          {t("wishlist.pagesDisabled")}
        </p>
      )}
      <div className="space-y-2">
        <Label htmlFor="wishlist-repository">{t("wishlist.repository")}</Label>
        <Input
          id="wishlist-repository"
          autoComplete="off"
          spellCheck={false}
          value={repository}
          onChange={(event) => setRepository(event.target.value)}
          placeholder={t("wishlist.repositoryPlaceholder")}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="wishlist-token">{t("wishlist.token")}</Label>
        <Input
          id="wishlist-token"
          type="password"
          autoComplete="off"
          value={token}
          onChange={(event) => setToken(event.target.value)}
          placeholder={state.configured ? t("wishlist.tokenReplacePlaceholder") : t("wishlist.tokenPlaceholder")}
        />
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" variant="outline" disabled={busy || !repository.trim() || !token.trim()} onClick={() => void connect()}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {t("wishlist.connect")}
        </Button>
        {state.configured && (
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void disconnect()}>
            {t("wishlist.disconnect")}
          </Button>
        )}
      </div>
      <PublishedWishlists state={state} onChange={setState} disabled={busy} />
    </section>
  );
}
