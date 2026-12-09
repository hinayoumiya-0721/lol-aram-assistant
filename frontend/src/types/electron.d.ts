export type OverlayWindowMode = 'full' | 'mini';

export interface OverlayRuntimeState {
  isOverlay: true;
  opacity: number;
  clickThrough: boolean;
  windowMode: OverlayWindowMode;
  autoMiniOnChampSelect: boolean;
  hotkeys: {
    toggle: string;
    search: string;
    clickThrough: string;
    miniMode: string;
  };
}

export interface ElectronOverlayApi {
  isOverlay: true;
  getState: () => Promise<OverlayRuntimeState>;
  setOpacity: (value: number) => Promise<OverlayRuntimeState>;
  toggleClickThrough: () => Promise<OverlayRuntimeState>;
  setWindowMode: (mode: OverlayWindowMode) => Promise<OverlayRuntimeState>;
  toggleWindowMode: () => Promise<OverlayRuntimeState>;
  setAutoMiniOnChampSelect: (enabled: boolean) => Promise<OverlayRuntimeState>;
  notifyGamePhase: (phase: string) => Promise<void>;
  requestFocus: () => Promise<void>;
  releaseFocus: () => Promise<void>;
  hide: () => Promise<void>;
  quit: () => Promise<void>;
  resetBounds: () => Promise<void>;
  openInBrowser: () => Promise<void>;
  onStateChange: (cb: (state: OverlayRuntimeState) => void) => () => void;
  onFocusSearch: (cb: () => void) => () => void;
}

declare global {
  interface Window {
    electronOverlay?: ElectronOverlayApi;
  }
}
