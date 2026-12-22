"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { AnimeCharacter } from "@/features/anime-collection/types";
import { CharacterBubble } from "@/features/anime-collection/components/CharacterBubble";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useT } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

export interface CharacterWheelProps {
  characters: AnimeCharacter[];
  activeCharacterId: string;
  seriesSlug: string;
  seriesName: string;
  /** Card ids currently being dragged (empty when not dragging). */
  draggedCardIds?: string[];
  onDropCardsOnCharacter?: (targetCharacterId: string, cardIds: string[]) => void;
}

export function CharacterWheel({
  characters,
  activeCharacterId,
  seriesSlug,
  seriesName,
  draggedCardIds = [],
  onDropCardsOnCharacter,
}: CharacterWheelProps) {
  const t = useT();
  const router = useRouter();
  const scrollRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const [fitsInView, setFitsInView] = useState(true);
  const [hoverTargetId, setHoverTargetId] = useState<string | null>(null);

  const isDragging = draggedCardIds.length > 0;

  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    const row = rowRef.current;
    if (!scroller || !row) return;

    const measure = () => {
      // Compare natural row width (no artificial padding) to the viewport.
      const contentWidth = row.scrollWidth;
      const nextFits = contentWidth <= scroller.clientWidth + 1;
      setFitsInView(nextFits);

      if (nextFits) {
        scroller.scrollLeft = 0;
        return;
      }

      const active = row
        .querySelector<HTMLElement>('[aria-current="true"]')
        ?.closest<HTMLElement>('[role="listitem"]');
      if (!active) return;

      const scrollerRect = scroller.getBoundingClientRect();
      const activeRect = active.getBoundingClientRect();
      const activeCenter =
        scroller.scrollLeft +
        (activeRect.left - scrollerRect.left) +
        activeRect.width / 2;
      const nextLeft = activeCenter - scroller.clientWidth / 2;
      const maxScrollLeft = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
      scroller.scrollLeft = Math.min(maxScrollLeft, Math.max(0, nextLeft));
    };

    measure();
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(scroller);
    resizeObserver.observe(row);

    return () => resizeObserver.disconnect();
  }, [activeCharacterId, characters.length]);

  useEffect(() => {
    if (!isDragging) setHoverTargetId(null);
  }, [isDragging]);

  if (characters.length <= 1) return null;

  return (
    <div
      ref={scrollRef}
      role="list"
      aria-label={t("anime.switchCharacter")}
      className={cn(
        "character-wheel-scroll mx-auto mb-6 w-full max-w-5xl pb-2",
        fitsInView ? "overflow-x-hidden" : "overflow-x-auto"
      )}
    >
      <div
        ref={rowRef}
        className={cn(
          "flex w-max items-end gap-4",
          fitsInView ? "mx-auto" : "min-w-full justify-start"
        )}
      >
        {characters.map((character, index) => {
          const selected = character.id === activeCharacterId;
          const canDrop =
            isDragging &&
            character.id !== activeCharacterId &&
            !!onDropCardsOnCharacter;
          const dropHover = canDrop && hoverTargetId === character.id;

          return (
            <div
              key={character.id}
              role="listitem"
              className={cn(
                "shrink-0 rounded-full transition-all",
                dropHover && "ring-2 ring-primary ring-offset-2 ring-offset-background scale-105"
              )}
              onDragOver={
                canDrop
                  ? (e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      setHoverTargetId(character.id);
                    }
                  : undefined
              }
              onDragLeave={
                canDrop
                  ? () => {
                      setHoverTargetId((id) => (id === character.id ? null : id));
                    }
                  : undefined
              }
              onDrop={
                canDrop
                  ? (e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setHoverTargetId(null);
                      onDropCardsOnCharacter?.(character.id, draggedCardIds);
                    }
                  : undefined
              }
            >
              <Tooltip delayDuration={200}>
                <TooltipTrigger asChild>
                  <div>
                    <CharacterBubble
                      name={character.name}
                      imageUrl={character.imageUrl}
                      seriesSlug={seriesSlug}
                      seriesName={seriesName}
                      accentColor={character.accentColor}
                      variant="wheel"
                      selected={selected || dropHover}
                      showName={false}
                      index={index}
                      onClick={() => {
                        if (isDragging) return;
                        router.push(
                          `/anime-collection/${seriesSlug}/${character.id}`,
                          { scroll: false }
                        );
                      }}
                    />
                  </div>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  {canDrop
                    ? t("anime.dropOnCharacter", { count: draggedCardIds.length })
                    : character.name}
                </TooltipContent>
              </Tooltip>
            </div>
          );
        })}
      </div>
    </div>
  );
}
