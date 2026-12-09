import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  shell,
  Tray,
} from 'electron';
import {
  DEFAULT_PREFS,
  loadPrefs,
  savePrefs,
  type DesktopPrefs,
  type OverlayWindowMode,
} from './prefs';

const BACKEND_PORT = Number(process.env.PORT ?? 3456);
const BACKEND_BASE_URL = `http://127.0.0.1:${BACKEND_PORT}`;
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

/**
 * Paths differ between the dev checkout and the packaged .exe:
 * - dev: everything lives in the project folder (data/ next to backend/ and frontend/).
 * - packaged: backend + frontend ship read-only under resources/, and user data goes to
 *   %APPDATA%/<app name>/ because the folder the .exe runs from may not be writable.
 */
const IS_PACKAGED = app.isPackaged;
const RESOURCES_ROOT = IS_PACKAGED ? process.resourcesPath : PROJECT_ROOT;
const BACKEND_ENTRY = IS_PACKAGED
  ? path.join(RESOURCES_ROOT, 'backend', 'dist', 'index.js')
  : path.join(PROJECT_ROOT, 'backend', 'dist', 'index.js');
const FRONTEND_DIR = IS_PACKAGED
  ? path.join(RESOURCES_ROOT, 'frontend')
  : path.join(PROJECT_ROOT, 'frontend', 'dist');
const DATA_DIR = IS_PACKAGED ? path.join(app.getPath('userData'), 'data') : path.join(PROJECT_ROOT, 'data');
const PREFS_PATH = path.join(DATA_DIR, 'desktop-prefs.json');

const HOTKEYS = {
  toggle: 'Alt+X',
  search: 'Alt+S',
  clickThrough: 'Alt+T',
  miniMode: 'Alt+M',
};

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let backendChild: ChildProcess | null = null;
let isQuitting = false;
let clickThrough = false;
let isApplyingBounds = false;
let lastNotifiedPhase = 'Idle';
let prefs: DesktopPrefs = loadPrefs(PREFS_PATH);

function buildOverlayState() {
  return {
    isOverlay: true as const,
    opacity: prefs.opacity,
    clickThrough,
    windowMode: prefs.windowMode,
    autoMiniOnChampSelect: prefs.autoMiniOnChampSelect,
    hotkeys: HOTKEYS,
  };
}

function broadcastState(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('overlay:state', buildOverlayState());
  }
}

function checkBackendHealth(): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(`${BACKEND_BASE_URL}/api/health`, { timeout: 1200 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function ensureBackendRunning(): Promise<boolean> {
  if (await checkBackendHealth()) {
    return true;
  }

  if (!fs.existsSync(BACKEND_ENTRY)) {
    console.error(`Backend entry not found at ${BACKEND_ENTRY}. Run npm run build:backend first.`);
    return false;
  }

  // Run the backend on Electron's own bundled Node runtime (ELECTRON_RUN_AS_NODE),
  // so users don't need Node.js installed.
  backendChild = spawn(process.execPath, [BACKEND_ENTRY], {
    cwd: path.dirname(path.dirname(BACKEND_ENTRY)),
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      NODE_NO_WARNINGS: '1',
      PORT: String(BACKEND_PORT),
      LOL_ARAM_DATA_DIR: DATA_DIR,
      LOL_ARAM_FRONTEND_DIR: FRONTEND_DIR,
    },
    stdio: 'ignore',
    windowsHide: true,
  });

  backendChild.on('exit', () => {
    backendChild = null;
  });

  for (let i = 0; i < 30; i++) {
    if (await checkBackendHealth()) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 500));
  }

  return false;
}

/**
 * Generates a crisp 16x16 cyan diamond-shield tray icon in memory (zero external icon dependencies).
 */
function createTrayIcon(): Electron.NativeImage {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const dx = Math.abs(x - 7.5);
      const dy = Math.abs(y - 7.5);
      const dist = dx + dy;

      if (dist <= 6.8) {
        const isRim = dist >= 5.2;
        const isCore = dist <= 2.3;
        if (isRim || isCore) {
          buf[idx + 0] = 238; // B
          buf[idx + 1] = 211; // G
          buf[idx + 2] = 34; // R
          buf[idx + 3] = 255; // A
        } else {
          buf[idx + 0] = 28;
          buf[idx + 1] = 16;
          buf[idx + 2] = 11;
          buf[idx + 3] = 245;
        }
      } else {
        buf[idx + 3] = 0;
      }
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

function getBoundsForMode(mode: OverlayWindowMode) {
  const workArea = screen.getPrimaryDisplay().workArea;

  if (mode === 'mini') {
    const width = Math.min(prefs.miniWidth, Math.max(330, workArea.width - 40));
    const height = Math.min(prefs.miniHeight, Math.max(440, workArea.height - 40));
    const x =
      typeof prefs.miniX === 'number' &&
      prefs.miniX >= workArea.x - 40 &&
      prefs.miniX < workArea.x + workArea.width - 120
        ? prefs.miniX
        : Math.round(workArea.x + workArea.width - width - 16);
    const y =
      typeof prefs.miniY === 'number' &&
      prefs.miniY >= workArea.y - 20 &&
      prefs.miniY < workArea.y + workArea.height - 120
        ? prefs.miniY
        : Math.round(workArea.y + (workArea.height - height) / 2);
    return { x, y, width, height };
  }

  const width = Math.min(prefs.width, Math.max(640, workArea.width - 80));
  const height = Math.min(prefs.height, Math.max(440, workArea.height - 80));
  const x =
    typeof prefs.x === 'number' &&
    prefs.x >= workArea.x - 100 &&
    prefs.x < workArea.x + workArea.width - 120
      ? prefs.x
      : Math.round(workArea.x + (workArea.width - width) / 2);
  const y =
    typeof prefs.y === 'number' &&
    prefs.y >= workArea.y - 40 &&
    prefs.y < workArea.y + workArea.height - 120
      ? prefs.y
      : Math.round(workArea.y + (workArea.height - height) / 2);
  return { x, y, width, height };
}

function persistBounds(): void {
  if (!mainWindow || mainWindow.isDestroyed() || isApplyingBounds) return;
  const b = mainWindow.getBounds();
  if (prefs.windowMode === 'mini') {
    prefs = { ...prefs, miniX: b.x, miniY: b.y, miniWidth: b.width, miniHeight: b.height };
  } else {
    prefs = { ...prefs, x: b.x, y: b.y, width: b.width, height: b.height };
  }
  savePrefs(PREFS_PATH, prefs);
}

function applyWindowMode(mode: OverlayWindowMode, showIfHidden = false): void {
  prefs = { ...prefs, windowMode: mode };
  savePrefs(PREFS_PATH, prefs);

  if (mainWindow && !mainWindow.isDestroyed()) {
    const target = getBoundsForMode(mode);
    isApplyingBounds = true;
    mainWindow.setBounds(target, false);
    setTimeout(() => {
      isApplyingBounds = false;
    }, 150);

    if (showIfHidden && !mainWindow.isVisible()) {
      showOverlayInactive();
    }
  }
  broadcastState();
  updateTrayMenu();
}

function setClickThroughMode(enabled: boolean): void {
  clickThrough = enabled;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setIgnoreMouseEvents(enabled, { forward: true });
  }
  broadcastState();
  updateTrayMenu();
}

function hideOverlaySafely(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.setAlwaysOnTop(false);
  mainWindow.setFocusable(false);
  mainWindow.hide();
}

function showOverlayInactive(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  // Keep focusable: false (Win32 WS_EX_NOACTIVATE) and gentle 'pop-up-menu' level
  // so showing the overlay NEVER steals focus or minimizes League!
  mainWindow.setFocusable(false);
  mainWindow.setAlwaysOnTop(true, 'pop-up-menu');
  mainWindow.showInactive();
}

function enableOverlayInputFocus(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (clickThrough) {
    setClickThroughMode(false);
  }
  mainWindow.setFocusable(true);
  mainWindow.setAlwaysOnTop(true, 'pop-up-menu');
  mainWindow.show();
  mainWindow.focus();
}

function toggleOverlayVisibility(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isVisible()) {
    hideOverlaySafely();
  } else {
    showOverlayInactive();
  }
}

function toggleWindowMode(): void {
  const next: OverlayWindowMode = prefs.windowMode === 'mini' ? 'full' : 'mini';
  applyWindowMode(next, true);
}

function openQuickAugmentSearch(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  enableOverlayInputFocus();
  mainWindow.webContents.send('overlay:focus-search');
}

function buildFallbackErrorHtml(reason: string): string {
  const escaped = reason.replace(/[<>&"]/g, '');
  return `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html>
<html lang="zh-Hant">
<body style="margin:0;background:#080C14;color:#e2e8f0;font-family:'Microsoft JhengHei UI',sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;border:1px solid #334155;border-radius:12px;">
  <div style="max-width:320px;padding:24px;text-align:center;">
    <h2 style="margin:0 0 8px;color:#38bdf8;font-size:16px;">無法連線至本機輔助後端</h2>
    <p style="margin:0 0 16px;color:#94a3b8;font-size:12px;line-height:1.6;">${escaped}</p>
    <button onclick="location.href='${BACKEND_BASE_URL}/?overlay=1'" style="background:#0891b2;color:#fff;border:none;border-radius:8px;padding:8px 18px;font-weight:bold;cursor:pointer;">重新連線</button>
  </div>
</body>
</html>`)}`;
}

function createOverlayWindow(): void {
  const bounds = getBoundsForMode(prefs.windowMode);
  mainWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    minWidth: 330,
    minHeight: 420,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: false,
    focusable: false,
    skipTaskbar: true,
    resizable: true,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setOpacity(prefs.opacity);

  mainWindow.on('blur', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setFocusable(false);
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('moved', persistBounds);
  mainWindow.on('resized', persistBounds);

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      hideOverlaySafely();
    }
  });

  mainWindow.webContents.on('did-fail-load', (_e, code, desc) => {
    if (code === -3) return;
    void mainWindow?.loadURL(buildFallbackErrorHtml(`錯誤碼 ${code}: ${desc}`));
  });

  mainWindow.once('ready-to-show', () => {
    showOverlayInactive();
    broadcastState();
  });
}

function updateTrayMenu(): void {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    {
      label: `顯示 / 隱藏懸浮窗 (${HOTKEYS.toggle})`,
      click: () => toggleOverlayVisibility(),
    },
    {
      label: `精簡側邊欄模式 (${HOTKEYS.miniMode})`,
      type: 'checkbox',
      checked: prefs.windowMode === 'mini',
      click: () => toggleWindowMode(),
    },
    {
      label: '選角自動縮為右側小窗',
      type: 'checkbox',
      checked: prefs.autoMiniOnChampSelect,
      click: () => {
        prefs = { ...prefs, autoMiniOnChampSelect: !prefs.autoMiniOnChampSelect };
        savePrefs(PREFS_PATH, prefs);
        broadcastState();
        updateTrayMenu();
      },
    },
    {
      label: `立即搜尋海克斯 (${HOTKEYS.search})`,
      click: () => openQuickAugmentSearch(),
    },
    {
      label: `滑鼠點擊穿透 (${HOTKEYS.clickThrough})`,
      type: 'checkbox',
      checked: clickThrough,
      click: () => setClickThroughMode(!clickThrough),
    },
    { type: 'separator' },
    {
      label: '重置懸浮窗位置與大小',
      click: () => {
        prefs = { ...DEFAULT_PREFS };
        savePrefs(PREFS_PATH, prefs);
        applyWindowMode('mini', true);
      },
    },
    {
      label: '在瀏覽器開啟 Web 版',
      click: () => void shell.openExternal(BACKEND_BASE_URL),
    },
    { type: 'separator' },
    {
      label: '結束 LoL ARAM 輔助',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function setupTray(): void {
  tray = new Tray(createTrayIcon());
  tray.setToolTip(
    `LoL ARAM 戰術輔助 (${HOTKEYS.toggle} 顯隱 | ${HOTKEYS.miniMode} 側邊小窗 | ${HOTKEYS.search} 秒搜海克斯)`,
  );
  tray.on('click', () => toggleOverlayVisibility());
  updateTrayMenu();
}

function registerShortcuts(): void {
  globalShortcut.register(HOTKEYS.toggle, () => toggleOverlayVisibility());
  globalShortcut.register(HOTKEYS.search, () => openQuickAugmentSearch());
  globalShortcut.register(HOTKEYS.clickThrough, () => setClickThroughMode(!clickThrough));
  globalShortcut.register(HOTKEYS.miniMode, () => toggleWindowMode());
}

function registerIpcHandlers(): void {
  ipcMain.handle('overlay:get-state', () => buildOverlayState());

  ipcMain.handle('overlay:set-opacity', (_event, rawValue: unknown) => {
    const val = Math.min(1, Math.max(0.45, Number(rawValue) || 0.94));
    prefs = { ...prefs, opacity: Number(val.toFixed(2)) };
    savePrefs(PREFS_PATH, prefs);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setOpacity(prefs.opacity);
    }
    broadcastState();
    return buildOverlayState();
  });

  ipcMain.handle('overlay:toggle-click-through', () => {
    setClickThroughMode(!clickThrough);
    return buildOverlayState();
  });

  ipcMain.handle('overlay:set-window-mode', (_event, mode: unknown) => {
    const next: OverlayWindowMode = mode === 'mini' ? 'mini' : 'full';
    applyWindowMode(next, false);
    return buildOverlayState();
  });

  ipcMain.handle('overlay:toggle-window-mode', () => {
    toggleWindowMode();
    return buildOverlayState();
  });

  ipcMain.handle('overlay:set-auto-mini', (_event, enabled: unknown) => {
    prefs = { ...prefs, autoMiniOnChampSelect: Boolean(enabled) };
    savePrefs(PREFS_PATH, prefs);
    broadcastState();
    updateTrayMenu();
    return buildOverlayState();
  });

  ipcMain.handle('overlay:game-phase', (_event, phaseRaw: unknown) => {
    const phase = String(phaseRaw ?? 'Idle');
    const prev = lastNotifiedPhase;
    lastNotifiedPhase = phase;

    // Automatically dock into compact side-bar on entering ChampSelect (once per ChampSelect)
    if (phase === 'ChampSelect' && prev !== 'ChampSelect' && prefs.autoMiniOnChampSelect) {
      applyWindowMode('mini', true);
    }
  });

  ipcMain.handle('overlay:request-focus', () => {
    enableOverlayInputFocus();
  });

  ipcMain.handle('overlay:release-focus', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.blur();
      mainWindow.setFocusable(false);
    }
  });

  ipcMain.handle('overlay:hide', () => {
    hideOverlaySafely();
  });

  ipcMain.handle('overlay:quit', () => {
    isQuitting = true;
    app.quit();
  });

  ipcMain.handle('overlay:reset-bounds', () => {
    prefs = { ...DEFAULT_PREFS };
    savePrefs(PREFS_PATH, prefs);
    applyWindowMode(prefs.windowMode, true);
  });

  ipcMain.handle('overlay:open-browser', () => {
    void shell.openExternal(BACKEND_BASE_URL);
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showOverlayInactive();
  });

  app.whenReady().then(async () => {
    registerIpcHandlers();
    setupTray();
    createOverlayWindow();
    registerShortcuts();

    const ready = await ensureBackendRunning();
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (ready) {
        await mainWindow.loadURL(`${BACKEND_BASE_URL}/?overlay=1`);
      } else {
        await mainWindow.loadURL(
          buildFallbackErrorHtml(
            `找不到或無法啟動本機後端服務（Port ${BACKEND_PORT}）。請確認已執行 npm run build。`,
          ),
        );
      }
    }
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    if (backendChild && !backendChild.killed) {
      backendChild.kill();
      backendChild = null;
    }
  });

  app.on('window-all-closed', () => {
    // Keep running in system tray until user chooses Quit
  });
}
