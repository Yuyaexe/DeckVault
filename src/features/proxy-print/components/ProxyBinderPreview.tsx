"use client";

import { memo, useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Layers, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardInspectDialog } from "@/components/shared/CardInspectDialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RarityBadge } from "@/components/shared/RarityBadge";
import { isInlineImageUrl, previewImageSrc, resolvePreviewImageSrc } from "@/lib/proxy-print/preview-image";
import {
  CARDS_PER_PAGE,
  SLOTS_PER_SPREAD,
  type CardSizePreset,
  type ProxyCardVariant,
  type ProxyPrintSlot,
} from "@/lib/proxy-print/types";
import { ProxySheetPreview, SHEET_ZOOMS } from "@/features/proxy-print/components/ProxySheetPreview";
import {
  ProxySlotControls,
  type SlotHandlers,
} from "@/features/proxy-print/components/ProxySlotControls";
import { useDataUiStore } from "@/lib/data/ui-store";
import { useT } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";
import { isTrustedImageUrl } from "@/lib/cache/trusted-image-hosts";
import { PokemonSearchPanel } from "@/features/catalog/components/PokemonSearchPanel";
import { pokemonPrintImage, pokemonPrintLabel } from "@/features/catalog/services/pokemon-search";
import { useAppData } from "@/hooks/useAppData";
import { passcodeFromYgoImageUrl } from "@/lib/yugioh/lookup";
import { DEMO_GAMES, type DemoOwnedCard } from "@/lib/demo/types";
import { GAME_LABELS } from "@/lib/proxy-print/types";

export type SlotUpdate = {
  imageUrl: string;
  selectedVariantKey: string | null;
  rarity: string | null;
  setLine: string | null;
  variantLabel?: string | null;
};

interface ProxyBinderPreviewProps {
  slots: ProxyPrintSlot[];
  cardSize: CardSizePreset;
  cardsGlued: boolean;
  spreadIndex: number;
  onSpreadChange: (index: number) => void;
  onSlotUpdate?: (slotId: string, update: SlotUpdate, sourceQuery: string | null) => void;
}

/** Long lists (all DON!! cards) get a text filter. */
const VARIANT_FILTER_MIN = 24;

function variantFields(variant: ProxyCardVariant): SlotUpdate {
  return {
    imageUrl: variant.imageUrl,
    selectedVariantKey: variant.key,
    rarity: variant.rarity,
    setLine: [variant.setName, variant.setCode].filter(Boolean).join(" · ") || null,
    variantLabel: variant.label,
  };
}

function cycleVariant(slot: ProxyPrintSlot): SlotUpdate | null {
  if (slot.variants.length <= 1) return null;
  const idx = Math.max(
    0,
    slot.variants.findIndex((v) => v.key === slot.selectedVariantKey)
  );
  const next = slot.variants[(idx + 1) % slot.variants.length];
  return variantFields(next);
}

function proxySlotToOwnedCard(slot: ProxyPrintSlot): DemoOwnedCard {
  const selectedVariant =
    slot.variants.find((variant) => variant.key === slot.selectedVariantKey) ?? null;
  const [setLineName, setLineCode] = (slot.setLine ?? "").split(" · ");
  const yugiohPasscode =
    slot.game === "yugioh"
      ? passcodeFromYgoImageUrl(slot.imageUrl) ??
        (/^\d+$/.test(slot.entryKey) ? slot.entryKey : null)
      : null;
  const pokemonExternalId =
    slot.game === "pokemon" && slot.selectedVariantKey?.startsWith("pokemon:")
      ? slot.selectedVariantKey.slice("pokemon:".length)
      : null;
  const onepieceExternalId =
    slot.game === "onepiece" && slot.selectedVariantKey?.startsWith("onepiece:")
      ? slot.selectedVariantKey.slice("onepiece:".length)
      : null;
  const externalId =
    yugiohPasscode ??
    pokemonExternalId ??
    onepieceExternalId ??
    (slot.game === "digimon" || slot.game === "onepiece" || slot.game === "dragonball" || slot.game === "riftbound"
      ? slot.entryKey
      : null);
  const game = DEMO_GAMES.find((item) => item.slug === slot.game);
  const previewId = `proxy-preview:${slot.slotId}`;

  return {
    id: previewId,
    collectionId: "proxy-preview",
    cardId: previewId,
    card: {
      id: previewId,
      gameId: game?.id ?? `proxy-${slot.game}`,
      gameSlug: slot.game,
      gameName: game?.name ?? GAME_LABELS[slot.game],
      externalId,
      name: slot.game === "onepiece" ? slot.name.replace(slot.entryKey, "").trim() || slot.name : slot.name,
      setCode: selectedVariant?.setCode ?? setLineCode ?? null,
      setName: selectedVariant?.setName ?? setLineName ?? null,
      collectorNumber: null,
      rarity: slot.rarity,
      imageUrl: slot.imageUrl,
      marketPrice: null,
    },
    quantity: 1,
    condition: "NM",
    language: "EN",
    isFoil: false,
    purchasePrice: null,
    notes: null,
    tagIds: [],
  };
}

const BinderThumb = memo(function BinderThumb({
  src,
  alt,
}: {
  src: string | null;
  alt: string;
}) {
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(() =>
    src ? previewImageSrc(src) : null
  );
  const [failed, setFailed] = useState(false);
  const [triedDirectFallback, setTriedDirectFallback] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    setTriedDirectFallback(false);
    setResolvedSrc(src ? previewImageSrc(src) : null);

    void resolvePreviewImageSrc(src).then((next) => {
      if (!cancelled) setResolvedSrc(next);
    });

    return () => {
      cancelled = true;
    };
  }, [src]);

  if (!resolvedSrc || failed) {
    return (
      <div className="flex h-full items-center justify-center bg-muted/40 px-1 text-center text-[10px] text-muted-foreground">
        {alt}
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={resolvedSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      className="pointer-events-none absolute inset-0 h-full w-full object-contain p-0.5"
      onError={() => {
        if (
          !triedDirectFallback &&
          src &&
          isTrustedImageUrl(src) &&
          resolvedSrc?.startsWith("/api/proxy-image?")
        ) {
          setTriedDirectFallback(true);
          setResolvedSrc(src);
          return;
        }
        setFailed(true);
      }}
    />
  );
});

const BinderSlot = memo(function BinderSlot({
  slot,
  ...handlers
}: { slot: ProxyPrintSlot } & SlotHandlers) {
  return (
    <div className="group flex min-h-0 flex-col gap-0.5">
      <div
        className={cn(
          "relative min-h-0 w-full flex-1 overflow-hidden rounded-md bg-stone-900/10 shadow-sm ring-1 ring-stone-900/10",
          "dark:bg-stone-950/40 dark:ring-stone-100/10"
        )}
      >
        <BinderThumb src={slot.imageUrl} alt={slot.name} />
        <ProxySlotControls slot={slot} {...handlers} />
        {slot.variants.length > 1 ? (
          <span className="pointer-events-none absolute bottom-0.5 right-0.5 flex items-center gap-0.5 rounded bg-black/70 px-1 py-0.5 text-[9px] font-medium tabular-nums text-white">
            <Layers className="h-2.5 w-2.5" aria-hidden />
            {slot.variants.length}
          </span>
        ) : null}
      </div>

      <div
        className={cn(
          "flex w-full shrink-0 flex-col gap-0 rounded-md bg-zinc-900/90 px-1 py-0.5 text-left ring-1 ring-white/5",
          "dark:bg-zinc-950/90"
        )}
      >
        <div className="flex items-center gap-1">
          {slot.rarity ? (
            <RarityBadge rarity={slot.rarity} gameSlug={slot.game} size="sm" />
          ) : (
            <span className="h-3 w-4" />
          )}
          <p className="min-w-0 flex-1 truncate text-[8px] font-medium leading-tight text-white/80">
            {slot.name}
          </p>
        </div>
      </div>
    </div>
  );
});

function BinderPage({
  pageSlots,
  side,
  ...handlers
}: {
  pageSlots: (ProxyPrintSlot | null)[];
  side: "left" | "right";
} & SlotHandlers) {
  return (
    <div
      className={cn(
        "relative flex min-h-0 min-w-0 flex-1 flex-col p-1.5 sm:p-2",
        "bg-gradient-to-br from-stone-100 via-stone-50 to-stone-200/90",
        "dark:from-stone-800 dark:via-stone-900 dark:to-stone-950",
        side === "left"
          ? "rounded-t-xl md:rounded-l-2xl md:rounded-tr-none"
          : "rounded-b-xl md:rounded-r-2xl md:rounded-bl-none"
      )}
    >
      <div className="grid min-h-0 flex-1 grid-cols-3 grid-rows-3 gap-1 sm:gap-1.5">
        {pageSlots.map((slot, index) => {
          if (!slot) {
            return (
              <div
                key={`empty-${side}-${index}`}
                className="flex min-h-0 flex-col gap-0.5 rounded-md border border-dashed border-stone-400/25 bg-stone-500/5 dark:border-stone-600/30 dark:bg-stone-950/20"
              />
            );
          }
          return (
            <BinderSlot
              key={slot.slotId}
              slot={slot}
              {...handlers}
            />
          );
        })}
      </div>
    </div>
  );
}

export const ProxyBinderPreview = memo(function ProxyBinderPreview({
  slots: allSlots,
  cardSize,
  cardsGlued,
  spreadIndex: requestedSpread,
  onSpreadChange,
  onSlotUpdate,
}: ProxyBinderPreviewProps) {
  const t = useT();
  const { profile } = useAppData();
  const view = useDataUiStore((s) => s.proxyPreviewView);
  const setView = useDataUiStore((s) => s.setProxyPreviewView);
  const guides = useDataUiStore((s) => s.proxyGuides);
  const upscale = useDataUiStore((s) => s.proxyUpscale);
  const [zoomStep, setZoomStep] = useState(0);
  // The PDF skips cards without an image, which moves the next ones up.
  const slots = view === "sheet" ? allSlots.filter((slot) => slot.imageUrl) : allSlots;
  const [editSlotId, setEditSlotId] = useState<string | null>(null);
  const [previewSlotId, setPreviewSlotId] = useState<string | null>(null);
  const [urlDraft, setUrlDraft] = useState("");
  const [draftVariantKey, setDraftVariantKey] = useState<string | null>(null);

  const editSlot = slots.find((s) => s.slotId === editSlotId) ?? null;
  const [variantQuery, setVariantQuery] = useState("");
  const hasEditVariants = (editSlot?.variants.length ?? 0) > 1;
  const variantWords = variantQuery.toLowerCase().split(/\s+/).filter(Boolean);
  const shownVariants = (editSlot?.variants ?? []).filter((variant) =>
    variantWords.every((word) => variant.label.toLowerCase().includes(word))
  );
  const previewSlot = slots.find((s) => s.slotId === previewSlotId) ?? null;
  const previewOwnedCard = previewSlot ? proxySlotToOwnedCard(previewSlot) : null;

  const emitSlotUpdate = useCallback(
    (slot: ProxyPrintSlot, update: SlotUpdate) => {
      onSlotUpdate?.(slot.slotId, update, slot.sourceQuery);
    },
    [onSlotUpdate]
  );

  useEffect(() => {
    if (!editSlot) return;
    setDraftVariantKey(editSlot.selectedVariantKey);
    setUrlDraft(editSlot.imageUrl?.startsWith("blob:") ? "" : (editSlot.imageUrl ?? ""));
  }, [editSlot, editSlotId]);

  const activeVariantLabel =
    editSlot?.variants.find((v) => v.key === draftVariantKey)?.label ??
    editSlot?.variantLabel ??
    editSlot?.name;

  const totalSpreads = Math.max(1, Math.ceil(slots.length / SLOTS_PER_SPREAD));
  const spreadIndex = Math.min(requestedSpread, totalSpreads - 1);
  const spreadStart = spreadIndex * SLOTS_PER_SPREAD;
  const spreadSlots = slots.slice(spreadStart, spreadStart + SLOTS_PER_SPREAD);

  const leftPage: (ProxyPrintSlot | null)[] = Array.from({ length: CARDS_PER_PAGE }, (_, i) =>
    spreadSlots[i] ?? null
  );
  const rightPage: (ProxyPrintSlot | null)[] = Array.from({ length: CARDS_PER_PAGE }, (_, i) =>
    spreadSlots[i + CARDS_PER_PAGE] ?? null
  );

  const onSpread = spreadSlots.filter(Boolean).length;

  const openEdit = useCallback((slot: ProxyPrintSlot) => {
    setVariantQuery("");
    setEditSlotId(slot.slotId);
    setDraftVariantKey(slot.selectedVariantKey);
    setUrlDraft(slot.imageUrl?.startsWith("blob:") ? "" : (slot.imageUrl ?? ""));
  }, []);

  const closeEdit = useCallback(() => {
    setEditSlotId(null);
    setDraftVariantKey(null);
    setUrlDraft("");
  }, []);

  const handleSave = useCallback(() => {
    if (!editSlot || !onSlotUpdate) return;

    const url = urlDraft.trim();
    const matchedVariant = draftVariantKey
      ? editSlot.variants.find((v) => v.key === draftVariantKey)
      : null;

    if (matchedVariant && matchedVariant.imageUrl === url) {
      emitSlotUpdate(editSlot, variantFields(matchedVariant));
    } else if (isInlineImageUrl(url)) {
      emitSlotUpdate(editSlot, {
        imageUrl: url,
        selectedVariantKey: "custom",
        rarity: editSlot.rarity,
        setLine: editSlot.setLine,
      });
    }

    closeEdit();
  }, [closeEdit, draftVariantKey, editSlot, emitSlotUpdate, onSlotUpdate, urlDraft]);

  const applyCustomImage = useCallback(
    (imageUrl: string) => {
      if (!editSlot || !onSlotUpdate) return;
      emitSlotUpdate(editSlot, {
        imageUrl,
        selectedVariantKey: "custom",
        rarity: editSlot.rarity,
        setLine: editSlot.setLine,
      });
      closeEdit();
    },
    [closeEdit, editSlot, emitSlotUpdate, onSlotUpdate]
  );

  const handleFile = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          applyCustomImage(reader.result);
        }
      };
      reader.onerror = () => {
        applyCustomImage(URL.createObjectURL(file));
      };
      reader.readAsDataURL(file);
    },
    [applyCustomImage]
  );

  const handleSlotCycle = useCallback(
    (slot: ProxyPrintSlot) => {
      if (!onSlotUpdate) return;
      const next = cycleVariant(slot);
      if (next) emitSlotUpdate(slot, next);
    },
    [emitSlotUpdate, onSlotUpdate]
  );

  const slotHandlers: SlotHandlers = {
    onSlotEdit: openEdit,
    onSlotCycle: handleSlotCycle,
    onSlotPreview: (slot) => setPreviewSlotId(slot.slotId),
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted-foreground">
        <div className="flex items-center gap-1">
          {(["sheet", "binder"] as const).map((option) => (
            <Button
              key={option}
              type="button"
              variant={view === option ? "secondary" : "ghost"}
              size="sm"
              className="h-7 px-2 text-xs"
              aria-pressed={view === option}
              onClick={() => setView(option)}
            >
              {t(`proxyPrint.view.${option}`)}
            </Button>
          ))}
          {view === "sheet" &&
            ([
              [ZoomOut, "proxyPrint.zoomOut", -1],
              [ZoomIn, "proxyPrint.zoomIn", 1],
            ] as const).map(([Icon, label, step]) => (
              <Button
                key={label}
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                disabled={SHEET_ZOOMS[zoomStep + step] === undefined}
                aria-label={t(label)}
                title={t(label)}
                onClick={() => setZoomStep(zoomStep + step)}
              >
                <Icon className="h-4 w-4" />
              </Button>
            ))}
        </div>
        <span className="tabular-nums">
          {t("proxyPrint.spreadCount", { onSpread, total: slots.length })}
        </span>
      </div>

      {view === "sheet" ? (
        <ProxySheetPreview
          slots={spreadSlots}
          cardSize={cardSize}
          cardsGlued={cardsGlued}
          guides={guides}
          zoom={SHEET_ZOOMS[zoomStep]!}
          upscale={upscale}
          {...slotHandlers}
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col justify-center">
          <div className="flex h-full min-h-[360px] w-full flex-col rounded-xl shadow-2xl ring-1 ring-black/20 md:min-h-0 md:flex-row md:rounded-2xl">
            <BinderPage
              pageSlots={leftPage}
              side="left"
              {...slotHandlers}
            />
            <div
              className="relative h-2 w-full shrink-0 bg-gradient-to-r from-amber-950 via-amber-900 to-amber-950 md:h-auto md:w-3 md:bg-gradient-to-b lg:w-4"
              aria-hidden
            />
            <BinderPage
              pageSlots={rightPage}
              side="right"
              {...slotHandlers}
            />
          </div>
        </div>
      )}

      {totalSpreads > 1 && (
        <div className="mt-3 flex items-center justify-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-8 w-8"
            disabled={spreadIndex === 0}
            onClick={() => onSpreadChange(spreadIndex - 1)}
            aria-label={t("binder.previous")}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-xs tabular-nums text-muted-foreground">
            {t("binder.pageOf", { current: spreadIndex + 1, total: totalSpreads })}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-8 w-8"
            disabled={spreadIndex >= totalSpreads - 1}
            onClick={() => onSpreadChange(spreadIndex + 1)}
            aria-label={t("binder.next")}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}

      <Dialog open={Boolean(editSlot)} onOpenChange={(open) => !open && closeEdit()}>
        <DialogContent className={editSlot?.game === "pokemon"
          ? "sm:max-w-5xl max-h-[94dvh] overflow-y-auto"
          : hasEditVariants ? "sm:max-w-3xl max-h-[94dvh] overflow-y-auto" : "sm:max-w-md"}>
          <DialogHeader>
            <DialogTitle>{t(editSlot?.game === "pokemon"
              ? "pokemonSearch.choosePrint"
              : hasEditVariants ? "proxyPrint.choosePrint" : "proxyPrint.customImageTitle")}</DialogTitle>
            <DialogDescription>{activeVariantLabel}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {editSlot?.game === "pokemon" && <PokemonSearchPanel key={editSlot.slotId} initialQuery={editSlot.name}
              onSelect={(card) => {
                const imageUrl = pokemonPrintImage(card);
                if (!imageUrl) return;
                setDraftVariantKey(`pokemon:${card.externalId}`);
                setUrlDraft(imageUrl);
                emitSlotUpdate(editSlot, {
                  imageUrl, selectedVariantKey: `pokemon:${card.externalId}`, rarity: card.rarity,
                  setLine: pokemonPrintLabel(card), variantLabel: `${card.name} — ${pokemonPrintLabel(card)}`,
                });
                closeEdit();
              }} />}
            {editSlot && hasEditVariants ? (
              <div className="space-y-2">
                <Label>
                  {t("proxyPrint.pickVariant")} ({shownVariants.length})
                </Label>
                {editSlot.variants.length > VARIANT_FILTER_MIN && (
                  <Input
                    value={variantQuery}
                    onChange={(event) => setVariantQuery(event.target.value)}
                    placeholder={t("proxyPrint.filterVariants")}
                    aria-label={t("proxyPrint.filterVariants")}
                  />
                )}
                <div className="grid max-h-[55dvh] grid-cols-2 gap-2 overflow-y-auto p-1 sm:grid-cols-4">
                  {shownVariants.map((variant) => (
                    <button
                      key={variant.key}
                      type="button"
                      aria-pressed={draftVariantKey === variant.key}
                      className={cn(
                        "flex flex-col gap-1.5 rounded-lg border p-1.5 text-left transition-colors hover:border-primary/60 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                        draftVariantKey === variant.key
                          ? "border-primary bg-primary/10"
                          : "border-border/60"
                      )}
                      onClick={() => {
                        emitSlotUpdate(editSlot, variantFields(variant));
                        closeEdit();
                      }}
                    >
                      <span className="relative block aspect-[63/88] w-full overflow-hidden rounded-md bg-muted/40">
                        <BinderThumb src={variant.imageUrl} alt={variant.label} />
                      </span>
                      <span className="flex items-start gap-1.5">
                        {variant.rarity ? (
                          <RarityBadge rarity={variant.rarity} gameSlug={editSlot.game} size="sm" />
                        ) : null}
                        <span className="line-clamp-3 min-w-0 flex-1 break-words text-xs leading-4">
                          {variant.label}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="proxy-custom-url">{t("proxyPrint.customImageUrl")}</Label>
              <Input
                id="proxy-custom-url"
                value={urlDraft}
                onChange={(e) => {
                  setUrlDraft(e.target.value);
                  setDraftVariantKey(null);
                }}
                placeholder="https://…"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="proxy-custom-file">{t("proxyPrint.customImageFile")}</Label>
              <Input
                id="proxy-custom-file"
                type="file"
                accept="image/*"
                onChange={(e) => {
                  handleFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeEdit}>
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              disabled={!isInlineImageUrl(urlDraft.trim())}
              onClick={handleSave}
            >
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CardInspectDialog
        card={previewOwnedCard}
        open={previewOwnedCard != null}
        onOpenChange={(open) => {
          if (!open) setPreviewSlotId(null);
        }}
        currency={profile.currency}
        readOnly
      />
    </div>
  );
});
