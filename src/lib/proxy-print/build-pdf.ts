import { jsPDF } from "jspdf";
import {
  CARDS_PER_PAGE,
  CARD_SIZE_PRESETS,
  type CardSizePreset,
} from "@/lib/proxy-print/types";
import { guideLines, layoutCards, type CutGuides } from "@/lib/proxy-print/print-layout";
import { upscaleImageDataUrl, type UpscaleMethod } from "@/lib/proxy-print/upscale";

async function blobToDataUrl(blob: Blob): Promise<string | null> {
  return await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

export async function loadImageDataUrl(remote: string): Promise<string | null> {
  try {
    const fetchUrl =
      remote.startsWith("blob:") ||
      remote.startsWith("data:") ||
      remote.startsWith("/")
        ? remote
        : `/api/proxy-image?url=${encodeURIComponent(remote)}`;
    const res = await fetch(fetchUrl);
    if (!res.ok) return null;
    const blob = await res.blob();
    return blobToDataUrl(blob);
  } catch {
    return null;
  }
}

function imageFormatFromDataUrl(dataUrl: string): "JPEG" | "PNG" | "WEBP" {
  if (dataUrl.startsWith("data:image/png")) return "PNG";
  if (dataUrl.startsWith("data:image/webp")) return "WEBP";
  return "JPEG";
}

function placeholderDataUrl(cw: number, ch: number, label: string): string {
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.fillStyle = "#dcdcdc";
  ctx.fillRect(0, 0, cw, ch);
  ctx.fillStyle = "#3c3c3c";
  ctx.font = "12px sans-serif";
  ctx.fillText(label.slice(0, 28), 8, ch / 2);
  return canvas.toDataURL("image/jpeg", 0.92);
}

export interface BuildPdfProgress {
  current: number;
  total: number;
}

export async function buildProxyPdf(options: {
  imageUrls: string[];
  cardSize: CardSizePreset;
  cardsGlued: boolean;
  upscale?: UpscaleMethod;
  guides?: CutGuides;
  onProgress?: (p: BuildPdfProgress) => void;
  signal?: AbortSignal;
}): Promise<Blob> {
  const { imageUrls, cardSize, cardsGlued, upscale = "none", guides } = options;
  const { onProgress, signal } = options;
  const card = CARD_SIZE_PRESETS[cardSize];
  const boxes = layoutCards(card, cardsGlued);

  // Copies of a card share one download and one processed image.
  const imageCache = new Map<string, string>();
  const getCardImage = async (remote: string, label: string): Promise<string> => {
    const cached = imageCache.get(remote);
    if (cached) return cached;
    const original = await loadImageDataUrl(remote);
    if (!original) return placeholderDataUrl(card.w * 4, card.h * 4, label);
    const prepared = await upscaleImageDataUrl(original, card.w, upscale).catch((error) => {
      console.error("Upscale card image", error);
      return original;
    });
    imageCache.set(remote, prepared);
    return prepared;
  };

  // Real millimetres: printing at 100% gives real card sizes.
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });

  for (let start = 0; start < imageUrls.length; start += CARDS_PER_PAGE) {
    if (start > 0) pdf.addPage("a4", "portrait");
    const page = imageUrls.slice(start, start + CARDS_PER_PAGE);

    for (const [i, remote] of page.entries()) {
      const { x, y, w, h } = boxes[i]!;
      const dataUrl = await getCardImage(remote, `Card ${start + i + 1}`);
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      pdf.addImage(
        dataUrl,
        imageFormatFromDataUrl(dataUrl),
        x,
        y,
        w,
        h,
        undefined,
        "FAST"
      );
      onProgress?.({ current: start + i + 1, total: imageUrls.length });
    }

    // After every image, so a neighbour never covers a guide.
    if (guides && guides.style !== "none") {
      pdf.setDrawColor(guides.color);
      pdf.setLineWidth(guides.widthMm);
      pdf.setLineDashPattern(guides.dashed ? [1, 1] : [], 0);
      for (const [x1, y1, x2, y2] of guideLines(boxes, page.length, guides.style)) {
        pdf.line(x1, y1, x2, y2);
      }
    }
  }

  pdf.setProperties({ title: "DeckVault Proxies" });
  return pdf.output("blob");
}

export function previewLayoutText(
  cardSize: CardSizePreset,
  cardsGlued: boolean,
  locale: "en" | "pt-BR"
): string {
  const { w, h } = CARD_SIZE_PRESETS[cardSize];
  const layout =
    locale === "pt-BR"
      ? cardsGlued
        ? "coladas"
        : "separadas"
      : cardsGlued
        ? "glued"
        : "separated";
  return locale === "pt-BR"
    ? `Grelha 3×3 A4 — carta ~${w} × ${h} mm (${layout})`
    : `3×3 A4 grid — card ~${w} × ${h} mm (${layout})`;
}
