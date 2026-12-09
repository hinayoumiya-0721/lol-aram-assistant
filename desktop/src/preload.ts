import { contextBridge, ipcRenderer } from 'electron';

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

contextBridge.exposeInMainWorld('electronOverlay', {
  isOverlay: true,
  getState: (): Promise<OverlayRuntimeState> => ipcRenderer.invoke('overlay:get-state'),
  setOpacity: (value: number): Promise<OverlayRuntimeState> =>
    ipcRenderer.invoke('overlay:set-opacity', value),
  toggleClickThrough: (): Promise<OverlayRuntimeState> =>
    ipcRenderer.invoke('overlay:toggle-click-through'),
  setWindowMode: (mode: OverlayWindowMode): Promise<OverlayRuntimeState> =>
    ipcRenderer.invoke('overlay:set-window-mode', mode),
  toggleWindowMode: (): Promise<OverlayRuntimeState> =>
    ipcRenderer.invoke('overlay:toggle-window-mode'),
  setAutoMiniOnChampSelect: (enabled: boolean): Promise<OverlayRuntimeState> =>
    ipcRenderer.invoke('overlay:set-auto-mini', enabled),
  notifyGamePhase: (phase: string): Promise<void> =>
    ipcRenderer.invoke('overlay:game-phase', phase),
  requestFocus: (): Promise<void> => ipcRenderer.invoke('overlay:request-focus'),
  releaseFocus: (): Promise<void> => ipcRenderer.invoke('overlay:release-focus'),
  hide: (): Promise<void> => ipcRenderer.invoke('overlay:hide'),
  quit: (): Promise<void> => ipcRenderer.invoke('overlay:quit'),
  resetBounds: (): Promise<void> => ipcRenderer.invoke('overlay:reset-bounds'),
  openInBrowser: (): Promise<void> => ipcRenderer.invoke('overlay:open-browser'),
  onStateChange: (cb: (state: OverlayRuntimeState) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, state: OverlayRuntimeState) => cb(state);
    ipcRenderer.on('overlay:state', handler);
    return () => ipcRenderer.removeListener('overlay:state', handler);
  },
  onFocusSearch: (cb: () => void) => {
    const handler = () => cb();
    ipcRenderer.on('overlay:focus-search', handler);
    return () => ipcRenderer.removeListener('overlay:focus-search', handler);
  },
});
