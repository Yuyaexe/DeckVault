import { create } from "zustand";

interface QuickSearchState {
  open: boolean;
  setOpen: (open: boolean) => void;
  toggle: () => void;
}

/** Whether the Ctrl+K quick search is open; shared by the shortcut and the sidebar button. */
export const useQuickSearchStore = create<QuickSearchState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
  toggle: () => set((s) => ({ open: !s.open })),
}));
