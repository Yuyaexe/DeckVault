import assert from "node:assert/strict";
import test from "node:test";
import { A4_MM, guideLines, GUIDE_STYLES, layoutCards } from "@/lib/proxy-print/print-layout";
import { CARD_SIZE_PRESETS } from "@/lib/proxy-print/types";

const layouts = Object.values(CARD_SIZE_PRESETS).flatMap((card) =>
  [true, false].map((glued) => ({ card, glued, boxes: layoutCards(card, glued) }))
);

test("cards keep their real size, stay on the page and never overlap", () => {
  for (const { card, glued, boxes } of layouts) {
    assert.equal(boxes.length, 9);
    for (const box of boxes) {
      assert.deepEqual([box.w, box.h], [card.w, card.h]);
      assert.ok(box.x >= 0 && box.y >= 0);
      assert.ok(box.x + box.w <= A4_MM.w && box.y + box.h <= A4_MM.h);
    }
    const gap = glued ? 0 : 1.2;
    assert.ok(Math.abs(boxes[1]!.x - boxes[0]!.x - card.w - gap) < 1e-9);
    assert.ok(Math.abs(boxes[3]!.y - boxes[0]!.y - card.h - gap) < 1e-9);
  }
});

test("every guide stays on the page", () => {
  for (const { boxes } of layouts)
    for (const style of GUIDE_STYLES)
      for (const count of [1, 2, 4, 9])
        for (const [x1, y1, x2, y2] of guideLines(boxes, count, style)) {
          assert.ok(Math.min(x1, x2) >= 0 && Math.max(x1, x2) <= A4_MM.w);
          assert.ok(Math.min(y1, y2) >= 0 && Math.max(y1, y2) <= A4_MM.h);
        }
});

test("grid only has lines between cards", () => {
  for (const { boxes } of layouts) {
    const lines = guideLines(boxes, 9, "grid");
    assert.equal(lines.length, 4);
    const vertical = lines.filter(([x1, , x2]) => x1 === x2).map(([x]) => x);
    assert.equal(vertical.length, 2);
    vertical.forEach((x, i) => {
      assert.ok(x >= boxes[i]!.x + boxes[i]!.w - 1e-9 && x <= boxes[i + 1]!.x + 1e-9);
    });
  }
  assert.equal(guideLines(layouts[0]!.boxes, 1, "grid").length, 0);
  assert.equal(guideLines(layouts[0]!.boxes, 2, "grid").length, 1);
});

test("margin marks never touch a card", () => {
  for (const { glued, boxes } of layouts) {
    const lines = guideLines(boxes, 9, "margins");
    assert.equal(lines.length, glued ? 16 : 24);
    for (const [x1, y1, x2, y2] of lines)
      for (const box of boxes) {
        const apart =
          Math.max(x1, x2) < box.x - 0.5 || Math.min(x1, x2) > box.x + box.w + 0.5 ||
          Math.max(y1, y2) < box.y - 0.5 || Math.min(y1, y2) > box.y + box.h + 0.5;
        assert.ok(apart);
      }
  }
});
