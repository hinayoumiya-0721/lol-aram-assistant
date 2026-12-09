import fs from 'node:fs';
import path from 'node:path';

export type OverlayWindowMode = 'full' | 'mini';

export interface DesktopPrefs {
  x?: number;
  y?: number;
  width: number;
  height: number;
  miniX?: number;
  miniY?: number;
  miniWidth: number;
  miniHeight: number;
  windowMode: OverlayWindowMode;
  autoMiniOnChampSelect: boolean;
  opacity: number;
}

export const DEFAULT_PREFS: DesktopPrefs = {
  width: 1120,
  height: 760,
  miniWidth: 370,
  miniHeight: 740,
  windowMode: 'full',
  autoMiniOnChampSelect: true,
  opacity: 0.94,
};

export function loadPrefs(prefsPath: string): DesktopPrefs {
  try {
    const raw = fs.readFileSync(prefsPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DesktopPrefs>;
    return {
      x: typeof parsed.x === 'number' ? parsed.x : undefined,
      y: typeof parsed.y === 'number' ? parsed.y : undefined,
      width:
        typeof parsed.width === 'number' && parsed.width >= 600 && parsed.width <= 3840
          ? parsed.width
          : DEFAULT_PREFS.width,
      height:
        typeof parsed.height === 'number' && parsed.height >= 440 && parsed.height <= 2160
          ? parsed.height
          : DEFAULT_PREFS.height,
      miniX: typeof parsed.miniX === 'number' ? parsed.miniX : undefined,
      miniY: typeof parsed.miniY === 'number' ? parsed.miniY : undefined,
      miniWidth:
        typeof parsed.miniWidth === 'number' && parsed.miniWidth >= 330 && parsed.miniWidth <= 600
          ? parsed.miniWidth
          : DEFAULT_PREFS.miniWidth,
      miniHeight:
        typeof parsed.miniHeight === 'number' && parsed.miniHeight >= 420 && parsed.miniHeight <= 1600
          ? parsed.miniHeight
          : DEFAULT_PREFS.miniHeight,
      windowMode: parsed.windowMode === 'mini' ? 'mini' : 'full',
      autoMiniOnChampSelect:
        typeof parsed.autoMiniOnChampSelect === 'boolean'
          ? parsed.autoMiniOnChampSelect
          : DEFAULT_PREFS.autoMiniOnChampSelect,
      opacity:
        typeof parsed.opacity === 'number' && parsed.opacity >= 0.45 && parsed.opacity <= 1
          ? parsed.opacity
          : DEFAULT_PREFS.opacity,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(prefsPath: string, prefs: DesktopPrefs): void {
  try {
    fs.mkdirSync(path.dirname(prefsPath), { recursive: true });
    fs.writeFileSync(prefsPath, JSON.stringify(prefs, null, 2), 'utf8');
  } catch {
    // Non-fatal
  }
}
