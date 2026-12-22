"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight, Search, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAppProfile } from "@/hooks/useAppProfile";
import { appNavItems } from "@/lib/navigation";
import { useT } from "@/lib/i18n/context";
import { useDataUiStore } from "@/lib/data/ui-store";
import { useQuickSearchStore } from "@/lib/search/quick-search-store";

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
}

export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const pathname = usePathname();
  const { profile } = useAppProfile();
  const t = useT();
  const appSidebarWidth = useDataUiStore((s) => s.appSidebarWidth);
  const setAppSidebarWidth = useDataUiStore((s) => s.setAppSidebarWidth);
  const [displayWidth, setDisplayWidth] = useState(appSidebarWidth);
  const [resizing, setResizing] = useState(false);
  const resizeWidthRef = useRef(appSidebarWidth);
  const asideRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!resizing) {
      setDisplayWidth(appSidebarWidth);
      resizeWidthRef.current = appSidebarWidth;
    }
  }, [appSidebarWidth, resizing]);

  useEffect(() => {
    if (!resizing) return;

    const onPointerMove = (event: PointerEvent) => {
      const left = asideRef.current?.getBoundingClientRect().left ?? 0;
      const nextWidth = Math.min(360, Math.max(180, event.clientX - left));
      resizeWidthRef.current = nextWidth;
      setDisplayWidth(nextWidth);
    };

    const finishResize = () => {
      setResizing(false);
      setAppSidebarWidth(resizeWidthRef.current);
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
    };

    document.body.style.setProperty("cursor", "col-resize");
    document.body.style.setProperty("user-select", "none");
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", finishResize, { once: true });
    window.addEventListener("pointercancel", finishResize, { once: true });

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", finishResize);
      window.removeEventListener("pointercancel", finishResize);
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
    };
  }, [resizing, setAppSidebarWidth]);

  return (
    <aside
      ref={asideRef}
      className={cn(
        "relative flex h-full shrink-0 flex-col border-r border-border bg-card",
        !resizing && "transition-[width] duration-150"
      )}
      style={{ width: collapsed ? 68 : displayWidth }}
    >
      {!collapsed && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize navigation sidebar"
          tabIndex={0}
          onPointerDown={(event) => {
            event.preventDefault();
            resizeWidthRef.current = displayWidth;
            setResizing(true);
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            const delta = event.key === "ArrowRight" ? 20 : -20;
            setAppSidebarWidth(appSidebarWidth + delta);
          }}
          className={cn(
            "group absolute inset-y-0 -right-1 z-30 w-2 cursor-col-resize touch-none outline-none",
            "after:absolute after:inset-y-0 after:left-1/2 after:w-px after:-translate-x-1/2 after:bg-border",
            "hover:after:w-0.5 hover:after:bg-primary/70 focus-visible:after:w-0.5 focus-visible:after:bg-primary",
            resizing && "after:w-0.5 after:bg-primary"
          )}
        >
          <span className="absolute left-1/2 top-1/2 h-12 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-muted-foreground/20 opacity-0 transition-opacity group-hover:opacity-100" />
        </div>
      )}
      <div className="flex h-14 items-center gap-2 border-b border-border px-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary">
          <Sparkles className="h-4 w-4 text-primary-foreground" />
        </div>
        {!collapsed && <span className="font-semibold tracking-tight">DeckVault</span>}
        <Button
          variant="ghost"
          size="icon"
          className={cn("ml-auto h-7 w-7", collapsed && "ml-0")}
          onClick={onToggle}
          aria-label={collapsed ? t("sidebar.expand") : t("sidebar.collapse")}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </Button>
      </div>

      <nav className="flex-1 space-y-1 p-3">
        <QuickSearchButton collapsed={collapsed} />
        {appNavItems.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const content = (
            <Link
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all duration-150",
                active
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <item.icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span>{t(item.labelKey)}</span>}
            </Link>
          );

          if (collapsed) {
            return (
              <Tooltip key={item.href} delayDuration={0}>
                <TooltipTrigger asChild>{content}</TooltipTrigger>
                <TooltipContent side="right">{t(item.labelKey)}</TooltipContent>
              </Tooltip>
            );
          }

          return <div key={item.href}>{content}</div>;
        })}
      </nav>

      <div className="border-t border-border p-3">
        <div className={cn("flex items-center gap-3 rounded-lg px-2 py-2", collapsed && "justify-center")}>
          <Avatar className="h-8 w-8">
            <AvatarFallback className="bg-primary/20 text-xs text-primary">
              {profile.displayName.slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{profile.displayName}</p>
              <p className="truncate text-xs text-muted-foreground">{t("sidebar.collector")}</p>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

function QuickSearchButton({ collapsed }: { collapsed: boolean }) {
  const t = useT();
  const setOpen = useQuickSearchStore((s) => s.setOpen);
  const button = (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label={t("quickSearch.title")}
      aria-keyshortcuts="Control+K"
      className="mb-2 flex w-full items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <Search className="h-4 w-4 shrink-0" />
      {!collapsed && (
        <>
          <span className="flex-1 text-left">{t("quickSearch.open")}</span>
          <kbd className="rounded border bg-muted px-1.5 text-[10px] font-medium">Ctrl K</kbd>
        </>
      )}
    </button>
  );

  if (!collapsed) return button;
  return (
    <Tooltip delayDuration={0}>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="right">{t("quickSearch.title")} (Ctrl+K)</TooltipContent>
    </Tooltip>
  );
}
