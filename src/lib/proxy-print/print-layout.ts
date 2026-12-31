import { PDF_COLS, PDF_ROWS } from "@/lib/proxy-print/types";

export const A4_MM = { w: 210, h: 297 };
const GAP_MM = 1.2;

/**
 * grid: lines only between cards. margins: marks around the cards, never on them.
 * corners and full: along the edges of each card.
 */
export const GUIDE_STYLES = ["none", "grid", "margins", "corners", "full"] as const;
export type GuideStyle = (typeof GUIDE_STYLES)[number];

export interface CutGuides {
  style: GuideStyle;
  color: string;
  widthMm: number;
  dashed: boolean;
}

export const GUIDE_WIDTH_MM = { min: 0.05, max: 1, step: 0.05 };
const MARK_MM = 5;
const MARK_OFFSET_MM = 1;

export interface CardBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where each card is cut, in millimetres on an A4 page. Cards are never scaled. */
export function layoutCards(
  card: { w: number; h: number },
  cardsGlued: boolean
): CardBox[] {
  const gap = cardsGlued ? 0 : GAP_MM;
  const left = (A4_MM.w - PDF_COLS * card.w - (PDF_COLS - 1) * gap) / 2;
  const top = (A4_MM.h - PDF_ROWS * card.h - (PDF_ROWS - 1) * gap) / 2;
  return Array.from({ length: PDF_COLS * PDF_ROWS }, (_, i) => ({
    x: left + (i % PDF_COLS) * (card.w + gap),
    y: top + Math.floor(i / PDF_COLS) * (card.h + gap),
    w: card.w,
    h: card.h,
  }));
}

type Line = [x1: number, y1: number, x2: number, y2: number];

/** Guide lines of a page whose first `count` boxes hold a card. */
export function guideLines(boxes: CardBox[], count: number, style: GuideStyle): Line[] {
  const cards = boxes.slice(0, count);
  if (style === "none" || !cards.length) return [];
  if (style === "corners" || style === "full") {
    return cards.flatMap((box) => cardEdgeLines(box, style));
  }

  const columns = cards.slice(0, PDF_COLS);
  const rows = cards.filter((_, i) => i % PDF_COLS === 0);
  const left = columns[0]!.x;
  const right = columns.at(-1)!.x + columns.at(-1)!.w;
  const top = rows[0]!.y;
  const bottom = rows.at(-1)!.y + rows.at(-1)!.h;

  if (style === "grid") {
    // Halfway between neighbours, reaching past the cards so a ruler can follow it.
    const between = (end: number, next: number) => (end + next) / 2;
    return [
      ...columns.slice(1).map((box, i): Line => {
        const x = between(columns[i]!.x + box.w, box.x);
        return [x, top - MARK_MM, x, bottom + MARK_MM];
      }),
      ...rows.slice(1).map((box, i): Line => {
        const y = between(rows[i]!.y + box.h, box.y);
        return [left - MARK_MM, y, right + MARK_MM, y];
      }),
    ];
  }

  const near = MARK_OFFSET_MM;
  const far = MARK_OFFSET_MM + MARK_MM;
  // Glued cards share an edge, which needs one mark only.
  const edges = (values: number[]) => [...new Set(values.map((value) => value.toFixed(3)))].map(Number);
  return [
    ...edges(columns.flatMap((box) => [box.x, box.x + box.w])).flatMap((x): Line[] => [
      [x, top - far, x, top - near],
      [x, bottom + near, x, bottom + far],
    ]),
    ...edges(rows.flatMap((box) => [box.y, box.y + box.h])).flatMap((y): Line[] => [
      [left - far, y, left - near, y],
      [right + near, y, right + far, y],
    ]),
  ];
}

function cardEdgeLines({ x, y, w, h }: CardBox, style: "corners" | "full"): Line[] {
  const right = x + w;
  const bottom = y + h;
  if (style === "full") {
    return [
      [x, y, right, y],
      [right, y, right, bottom],
      [right, bottom, x, bottom],
      [x, bottom, x, y],
    ];
  }
  const corners: Line[] = [
    [x, y, 1, 1],
    [right, y, -1, 1],
    [x, bottom, 1, -1],
    [right, bottom, -1, -1],
  ];
  return corners.flatMap(([cx, cy, dx, dy]): Line[] => [
    [cx, cy, cx + dx * MARK_MM, cy],
    [cx, cy, cx, cy + dy * MARK_MM],
  ]);
}
