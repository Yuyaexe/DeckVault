"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import {
  FileText,
  FolderOpen,
  Layers,
  Search,
  Sparkles,
  Tv,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useCollectionUIStore } from "@/features/collection/stores/collection-ui.store";
import { useDataUiStore } from "@/lib/data/ui-store";
import { useDemoStore } from "@/lib/demo/store";
import { useT } from "@/lib/i18n/context";
import { appNavItems } from "@/lib/navigation";
import {
  buildQuickSearchIndex,
  searchQuickItems,
  type QuickSearchItem,
  type QuickSearchKind,
} from "@/lib/search/quick-search";
import { useQuickSearchStore } from "@/lib/search/quick-search-store";
import { cn } from "@/lib/utils";

const KIND_ICON: Record<QuickSearchKind, LucideIcon> = {
  card: Layers,
  animeCard: Sparkles,
  collection: FolderOpen,
  character: UserRound,
  series: Tv,
  page: FileText,
};

/** Ctrl+K (Cmd+K on Mac) opens a search over cards, collections, Anime and pages. */
export function QuickSearchDialog() {
  const open = useQuickSearchStore((s) => s.open);
  const setOpen = useQuickSearchStore((s) => s.setOpen);
  const toggle = useQuickSearchStore((s) => s.toggle);
  const t = useT();

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">{t("quickSearch.title")}</DialogTitle>
        <DialogDescription className="sr-only">{t("quickSearch.hint")}</DialogDescription>
        {/* Mounted only while open, so the index is built when it is needed. */}
        {open && <QuickSearchPanel onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function QuickSearchPanel({ onDone }: { onDone: () => void }) {
  const t = useT();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const collections = useDemoStore((s) => s.collections);
  const ownedCards = useDemoStore((s) => s.ownedCards);
  const animeSeries = useDemoStore((s) => s.animeSeries);
  const animeCharacters = useDemoStore((s) => s.animeCharacters);
  const animeCharacterCards = useDemoStore((s) => s.animeCharacterCards);

  const index = useMemo(
    () =>
      buildQuickSearchIndex({
        collections,
        ownedCards,
        animeSeries,
        animeCharacters,
        animeCharacterCards,
        pages: appNavItems.map((item) => ({ href: item.href, label: t(item.labelKey) })),
      }),
    [collections, ownedCards, animeSeries, animeCharacters, animeCharacterCards, t]
  );

  const results = useMemo(() => searchQuickItems(index, query), [index, query]);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const choose = (item: QuickSearchItem) => {
    const { target } = item;
    onDone();
    if (target.type === "path") {
      router.push(target.href);
      return;
    }
    useDataUiStore.getState().setActiveCollectionId(target.collectionId);
    useDemoStore.getState().setActiveCollection(target.collectionId);
    if (target.type === "ownedCard") {
      useCollectionUIStore.getState().openCardInspect(target.ownedCardId);
    }
    router.push("/collection");
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((i) => (results.length ? (i + 1) % results.length : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((i) => (results.length ? (i - 1 + results.length) % results.length : 0));
    } else if (event.key === "Enter") {
      const item = results[activeIndex];
      if (item) {
        event.preventDefault();
        choose(item);
      }
    }
  };

  return (
    <div className="flex max-h-[70dvh] flex-col">
      <div className="relative border-b border-border">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          autoFocus
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={onKeyDown}
          placeholder={t("quickSearch.placeholder")}
          aria-label={t("quickSearch.placeholder")}
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls="quick-search-results"
          aria-activedescendant={results[activeIndex] ? `quick-search-${activeIndex}` : undefined}
          className="h-12 w-full bg-transparent pl-11 pr-12 text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>

      <div ref={listRef} id="quick-search-results" role="listbox" className="min-h-0 flex-1 overflow-y-auto p-2">
        {!query.trim() ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t("quickSearch.hint")}</p>
        ) : results.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">
            {t("quickSearch.empty", { query: query.trim() })}
          </p>
        ) : (
          results.map((item, i) => {
            const Icon = KIND_ICON[item.kind];
            const active = i === activeIndex;
            return (
              <button
                key={item.key}
                id={`quick-search-${i}`}
                data-index={i}
                type="button"
                role="option"
                aria-selected={active}
                onMouseMove={() => setActiveIndex(i)}
                onClick={() => choose(item)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm",
                  active ? "bg-accent text-accent-foreground" : "hover:bg-accent/50"
                )}
              >
                <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{item.title}</span>
                  {item.subtitle && (
                    <span className="block truncate text-xs text-muted-foreground">{item.subtitle}</span>
                  )}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {t(`quickSearch.kind.${item.kind}`)}
                </span>
              </button>
            );
          })
        )}
      </div>

      <div className="hidden border-t border-border px-4 py-2 text-xs text-muted-foreground sm:block">
        {t("quickSearch.keys")}
      </div>
    </div>
  );
}
