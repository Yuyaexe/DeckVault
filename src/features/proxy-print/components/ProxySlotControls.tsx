"use client";

import { Eye, ImagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ProxyPrintSlot } from "@/lib/proxy-print/types";
import { useT } from "@/lib/i18n/context";

export interface SlotHandlers {
  onSlotEdit: (slot: ProxyPrintSlot) => void;
  onSlotCycle: (slot: ProxyPrintSlot) => void;
  onSlotPreview: (slot: ProxyPrintSlot) => void;
}

/** Click area and hover buttons of a card; needs a `group relative` parent. */
export function ProxySlotControls({
  slot,
  onSlotEdit,
  onSlotCycle,
  onSlotPreview,
}: { slot: ProxyPrintSlot } & SlotHandlers) {
  const t = useT();
  const hasVariants = slot.variants.length > 1;
  const opensPicker = slot.game === "pokemon" || (slot.game === "onepiece" && hasVariants);

  return (
    <>
      <button
        type="button"
        className="absolute inset-0 z-0 cursor-pointer"
        onClick={() => (opensPicker ? onSlotEdit(slot) : onSlotCycle(slot))}
        aria-label={opensPicker ? t("proxyPrint.choosePrint") : hasVariants ? t("proxyPrint.cycleVariant") : slot.name}
        title={slot.setLine ?? slot.name}
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex justify-end gap-0.5 p-0.5 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100">
        <Button
          type="button"
          variant="secondary"
          size="icon"
          className="pointer-events-auto h-5 w-5 shrink-0"
          onClick={() => onSlotPreview(slot)}
          aria-label={`Preview ${slot.name}`}
          title={`Preview ${slot.name}`}
        >
          <Eye className="h-3 w-3" />
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="icon"
          className="pointer-events-auto h-5 w-5 shrink-0"
          onClick={() => onSlotEdit(slot)}
          aria-label={t("proxyPrint.customImage")}
        >
          <ImagePlus className="h-3 w-3" />
        </Button>
      </div>
    </>
  );
}
