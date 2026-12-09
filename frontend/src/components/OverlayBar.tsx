import {
  Eye,
  GripHorizontal,
  Maximize2,
  Minimize2,
  Minus,
  MousePointerClick,
  Power,
} from 'lucide-react';
import type { OverlayRuntimeState } from '../types/electron';

interface OverlayBarProps {
  overlayState: OverlayRuntimeState | null;
}

export function OverlayBar({ overlayState }: OverlayBarProps) {
  const api = window.electronOverlay;
  if (!api || !overlayState) return null;

  const isMini = overlayState.windowMode === 'mini';

  return (
    <div className="overlay-drag flex h-8 shrink-0 select-none items-center justify-between gap-1.5 border-b border-cyan-500/20 bg-[#060A12]/95 px-2 text-[11px] text-slate-300">
      {/* Left: Drag Handle + Mode Label + Hotkey Hints */}
      <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
        <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-cyan-400/80" />
        <span className="shrink-0 font-bold tracking-wide text-cyan-200">
          {isMini ? '側邊小窗' : '懸浮模式'}
        </span>

        {!isMini && (
          <>
            <span
              title="為遵守 Riot Vanguard 不注入畫面規範，LoL 影像設定需選擇「無邊框」才能在遊戲上方顯示"
              className="shrink-0 rounded border border-cyan-500/35 bg-cyan-500/10 px-1.5 py-px text-[10px] font-medium text-cyan-200"
            >
              LoL 需設無邊框
            </span>
            <span className="hidden items-center gap-1.5 text-[10px] text-slate-400 lg:inline-flex">
              <span>
                <kbd className="rounded border border-slate-700 bg-slate-900 px-1 font-mono text-slate-200">
                  {overlayState.hotkeys.toggle}
                </kbd>{' '}
                顯隱
              </span>
              <span>
                <kbd className="rounded border border-slate-700 bg-slate-900 px-1 font-mono text-cyan-300">
                  {overlayState.hotkeys.miniMode}
                </kbd>{' '}
                側邊小窗
              </span>
              <span>
                <kbd className="rounded border border-slate-700 bg-slate-900 px-1 font-mono text-fuchsia-300">
                  {overlayState.hotkeys.search}
                </kbd>{' '}
                秒搜海克斯
              </span>
              <span>
                <kbd className="rounded border border-slate-700 bg-slate-900 px-1 font-mono text-amber-300">
                  {overlayState.hotkeys.clickThrough}
                </kbd>{' '}
                穿透
              </span>
            </span>
          </>
        )}
      </div>

      {/* Right: Mini/Full Switch + Opacity + Click-Through + Hide/Quit */}
      <div className="overlay-no-drag flex shrink-0 items-center gap-1.5">
        {overlayState.clickThrough && (
          <span className="rounded border border-amber-500/50 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
            穿透 ({overlayState.hotkeys.clickThrough})
          </span>
        )}

        {/* Mini / Full Toggle Button */}
        <button
          type="button"
          onClick={() => void api.toggleWindowMode()}
          title={
            isMini
              ? `展開成完整三面板大視窗 (${overlayState.hotkeys.miniMode})`
              : `縮成右側精簡側邊小窗 (${overlayState.hotkeys.miniMode})`
          }
          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold transition ${
            isMini
              ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/50 hover:bg-cyan-500/30'
              : 'bg-slate-800/90 text-slate-200 hover:bg-cyan-500/20 hover:text-cyan-200'
          }`}
        >
          {isMini ? (
            <>
              <Maximize2 className="h-3 w-3" />
              展開
            </>
          ) : (
            <>
              <Minimize2 className="h-3 w-3" />
              側邊小窗
            </>
          )}
        </button>

        {!isMini && (
          <label
            title="調整懸浮窗透明度"
            className="hidden items-center gap-1.5 text-[10px] text-slate-400 md:inline-flex"
          >
            <Eye className="h-3 w-3 text-slate-400" />
            <input
              type="range"
              min={0.45}
              max={1}
              step={0.05}
              value={overlayState.opacity}
              onChange={(e) => void api.setOpacity(Number(e.target.value))}
              className="h-1 w-14 cursor-pointer accent-cyan-400"
            />
            <span className="w-7 font-mono text-slate-300 tabular-nums">
              {Math.round(overlayState.opacity * 100)}%
            </span>
          </label>
        )}

        <button
          type="button"
          onClick={() => void api.toggleClickThrough()}
          title={`切換滑鼠穿透 (${overlayState.hotkeys.clickThrough})`}
          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold transition ${
            overlayState.clickThrough
              ? 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/60'
              : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
          }`}
        >
          <MousePointerClick className="h-3 w-3" />
          {!isMini && '穿透'}
        </button>

        <button
          type="button"
          onClick={() => void api.hide()}
          title={`隱藏至系統托盤 (${overlayState.hotkeys.toggle})`}
          className="inline-flex h-5 w-5 items-center justify-center rounded text-slate-400 transition hover:bg-slate-800 hover:text-white"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => void api.quit()}
          title="完全結束程式"
          className="inline-flex h-5 w-5 items-center justify-center rounded text-slate-400 transition hover:bg-rose-500/25 hover:text-rose-300"
        >
          <Power className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
