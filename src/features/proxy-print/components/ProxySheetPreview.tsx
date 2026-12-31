"use client";

import { memo, useEffect, useState } from "react";
import {
  ProxySlotControls,
  type SlotHandlers,
} from "@/features/proxy-print/components/ProxySlotControls";
import { loadImageDataUrl } from "@/lib/proxy-print/build-pdf";
import { resolvePreviewImageSrc } from "@/lib/proxy-print/preview-image";
import {
  A4_MM,
  guideLines,
  layoutCards,
  type CardBox,
  type CutGuides,
} from "@/lib/proxy-print/print-layout";
import {
  CARDS_PER_PAGE,
  CARD_SIZE_PRESETS,
  type CardSizePreset,
  type ProxyPrintSlot,
} from "@/lib/proxy-print/types";
import { upscaleImageDataUrl, type UpscaleMethod } from "@/lib/proxy-print/upscale";
import { cn } from "@/lib/utils";

/** Thinner lines vanish on a fitted sheet, although they print fine; zoomed in, they are real. */
const MIN_VISIBLE_GUIDE_MM = 0.5;

const MAX_CACHED_IMAGES = 80;

/** Sheet width per zoom step: fitted, full width, close enough to judge the upscaling. */
export const SHEET_ZOOMS = [0, 1, 3] as const;

const upscaledImages = new Map<string, Promise<string | null>>();

/** The same enlarged image the PDF gets. */
function loadUpscaledImage(src: string, cardWidthMm: number, method: UpscaleMethod) {
  const key = `${method}|${cardWidthMm}|${src}`;
  const known = upscaledImages.get(key);
  if (known) return known;
  if (upscaledImages.size >= MAX_CACHED_IMAGES) upscaledImages.clear();
  const image = loadImageDataUrl(src)
    .then((dataUrl) => (dataUrl ? upscaleImageDataUrl(dataUrl, cardWidthMm, method) : null))
    .catch(() => null);
  upscaledImages.set(key, image);
  void image.then((result) => {
    if (!result) upscaledImages.delete(key);
  });
  return image;
}

const SheetImage = memo(function SheetImage({
  url,
  alt,
  cardWidthMm,
  upscale,
}: {
  url: string;
  alt: string;
  cardWidthMm: number;
  upscale: UpscaleMethod;
}) {
  const [shown, setShown] = useState<{ url: string; src: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const src = await resolvePreviewImageSrc(url);
      if (cancelled) return;
      if (!src) {
        setShown(null);
        return;
      }
      // The original fills the gap while the enlarged one is made.
      setShown((current) => (current?.url === url ? current : { url, src }));
      const enlarged = upscale === "none" ? null : await loadUpscaledImage(src, cardWidthMm, upscale);
      if (!cancelled) setShown({ url, src: enlarged ?? src });
    })();
    return () => {
      cancelled = true;
    };
  }, [url, cardWidthMm, upscale]);

  if (!shown) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={shown.src}
      alt={alt}
      decoding="async"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
});

function SheetPage({
  slots,
  boxes,
  guides,
  zoom,
  upscale,
  handlers,
}: {
  slots: ProxyPrintSlot[];
  boxes: CardBox[];
  guides: CutGuides;
  zoom: number;
  upscale: UpscaleMethod;
  handlers: SlotHandlers;
}) {
  return (
    <div
      data-print-sheet
      className="relative shrink-0 overflow-hidden bg-white shadow-lg"
      style={{
        aspectRatio: `${A4_MM.w} / ${A4_MM.h}`,
        width: zoom ? `${zoom * 100}%` : `min(100cqw, 100cqh * ${A4_MM.w} / ${A4_MM.h})`,
      }}
    >
      {slots.map((slot, i) => {
        const box = boxes[i]!;
        return (
          <div
            key={slot.slotId}
            className="group absolute"
            style={{
              left: `${(box.x / A4_MM.w) * 100}%`,
              top: `${(box.y / A4_MM.h) * 100}%`,
              width: `${(box.w / A4_MM.w) * 100}%`,
              height: `${(box.h / A4_MM.h) * 100}%`,
            }}
          >
            <SheetImage
              url={slot.imageUrl!}
              alt={slot.name}
              cardWidthMm={box.w}
              upscale={upscale}
            />
            <ProxySlotControls slot={slot} {...handlers} />
          </div>
        );
      })}
      {guides.style !== "none" && (
        <svg
          viewBox={`0 0 ${A4_MM.w} ${A4_MM.h}`}
          className="pointer-events-none absolute inset-0 h-full w-full"
          stroke={guides.color}
          strokeWidth={Math.max(MIN_VISIBLE_GUIDE_MM / (1 + zoom * 2), guides.widthMm)}
          strokeDasharray={guides.dashed ? "1 1" : undefined}
          aria-hidden
        >
          {guideLines(boxes, slots.length, guides.style).map(([x1, y1, x2, y2], line) => (
            <line key={line} x1={x1} y1={y1} x2={x2} y2={y2} />
          ))}
        </svg>
      )}
    </div>
  );
}

/** The A4 pages of the PDF, drawn with the same layout and guides. */
export function ProxySheetPreview({
  slots,
  cardSize,
  cardsGlued,
  guides,
  zoom,
  upscale,
  ...handlers
}: {
  /** Printed cards of the pages shown, in PDF order. */
  slots: ProxyPrintSlot[];
  cardSize: CardSizePreset;
  cardsGlued: boolean;
  guides: CutGuides;
  zoom: number;
  upscale: UpscaleMethod;
} & SlotHandlers) {
  const boxes = layoutCards(CARD_SIZE_PRESETS[cardSize], cardsGlued);
  const pages = Array.from({ length: Math.ceil(slots.length / CARDS_PER_PAGE) }, (_, page) =>
    slots.slice(page * CARDS_PER_PAGE, (page + 1) * CARDS_PER_PAGE)
  );

  return (
    <div
      className={cn(
        "flex min-h-[360px] flex-1 gap-3 overflow-auto md:min-h-0",
        zoom ? "flex-col" : "items-center justify-center"
      )}
    >
      {pages.map((page, i) => (
        <div
          key={i}
          className={cn(!zoom && "flex h-full min-w-0 flex-1 items-center justify-center")}
          style={zoom ? undefined : { containerType: "size" }}
        >
          <SheetPage
            slots={page}
            boxes={boxes}
            guides={guides}
            zoom={zoom}
            upscale={upscale}
            handlers={handlers}
          />
        </div>
      ))}
    </div>
  );
}
