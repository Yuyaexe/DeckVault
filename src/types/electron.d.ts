export {};

export interface LocalUpdateStatus {
  state: "idle" | "building" | "waiting" | "backup" | "installing" | "complete" | "error";
  message: string;
  source?: string;
  log?: string;
  backup?: string;
}

export type DesktopUpdateStatus =
  | { status: "checking" | "current" | "unavailable" | "downloaded" }
  | { status: "downloading"; version?: string; percent: number; bytesPerSecond?: number; transferred?: number; total?: number }
  | { status: "error"; message: string };

export interface PublishedWishlist {
  slug: string;
  title: string;
  url: string;
  cardCount: number;
  publishedAt: string;
}

export interface WishlistPagesState {
  configured: boolean;
  repository: string | null;
  baseUrl: string | null;
  pages: PublishedWishlist[];
}

export interface WishlistPagesApi {
  getState: () => Promise<WishlistPagesState>;
  connect: (input: { repository: string; token: string }) => Promise<WishlistPagesState & { pagesEnabled: boolean }>;
  disconnect: () => Promise<WishlistPagesState>;
  publish: (input: { slug: string; title: string; html: string; cardCount: number }) => Promise<{
    page: PublishedWishlist;
    state: WishlistPagesState;
  }>;
  unpublish: (input: { slug: string }) => Promise<WishlistPagesState>;
  isLive: (input: { slug: string; version: string }) => Promise<boolean>;
}

declare global {
  interface Window {
    deckvaultDesktop?: {
      getAppVersion: () => Promise<string>;
      getLocalUpdate: () => Promise<LocalUpdateStatus>;
      chooseLocalUpdateSource: () => Promise<string | null>;
      startLocalUpdate: () => Promise<void>;
      openLocalUpdateLog: () => Promise<string | undefined>;
      onLocalUpdateStatus: (listener: (status: LocalUpdateStatus) => void) => () => void;
      getCardTraderConfig: () => Promise<{ configured: boolean }>;
      saveCardTraderToken: (token: string) => Promise<{ configured: true }>;
      removeCardTraderToken: () => Promise<{ configured: false }>;
      wishlistPages?: WishlistPagesApi;
      checkForUpdates: () => Promise<{
        status: "development" | "current" | "downloading" | "unavailable";
        version?: string;
      }>;
      onUpdateStatus: (listener: (status: DesktopUpdateStatus) => void) => () => void;
    };
  }
}
