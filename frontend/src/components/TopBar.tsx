import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  Radio,
  RefreshCw,
  Search,
  Smartphone,
  Sparkles,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  BenchChampionInfo,
  ChampionGuide,
  ChampionSummary,
  DetectedGameState,
  GameMode,
  HealthResponse,
} from '../types/api';
import { useGameClock } from '../hooks/useGameClock';
import { searchChampions } from '../lib/championSearch';

interface TopBarProps {
  wsConnected: boolean;
  health: HealthResponse | null;
  champions: ChampionSummary[];
  gameState: DetectedGameState;
  gameStateReceivedAt: number;
  benchChampions: BenchChampionInfo[];
  activeGuide: ChampionGuide | null;
  isShowingLive: boolean;
  manualOverride: boolean;
  selectedMode: GameMode;
  loadingGuide: boolean;
  lastQueryMs: number | null;
  onSelectChampion: (champ: ChampionSummary) => void;
  onSelectBench: (champId: number) => void;
  onModeChange: (mode: GameMode) => void;
  onReturnToLive: () => void;
  onRefresh: () => void;
}

const MODE_OPTIONS: Array<{ id: GameMode; label: string }> = [
  { id: 'aram-mayhem', label: '海克斯大亂鬥' },
  { id: 'aram', label: '極地大亂鬥' },
];

function formatGameTime(sec: number | null): string {
  if (sec == null) return '';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function tierBadgeClass(tier: string | null): string {
  switch (tier) {
    case 'S+':
      return 'bg-rose-500/20 text-rose-300 border-rose-500/50';
    case 'S':
      return 'bg-amber-500/20 text-amber-300 border-amber-500/50';
    case 'A':
      return 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50';
    case 'B':
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50';
    default:
      return 'bg-slate-700/40 text-slate-300 border-slate-600/50';
  }
}

/** Isolated so the once-per-second clock tick re-renders only this pill, not the whole header. */
const PhasePill = memo(function PhasePill({
  gameState,
  receivedAt,
}: {
  gameState: DetectedGameState;
  receivedAt: number;
}) {
  const inProgress = gameState.phase === 'InProgress';
  const gameTime = useGameClock(gameState.gameTimeSeconds, receivedAt, inProgress);

  let info: { label: string; dot: string; pill: string };
  if (inProgress) {
    info = {
      label: `對局中 ${formatGameTime(gameTime)}`,
      dot: 'bg-emerald-400 animate-pulse',
      pill: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
    };
  } else if (gameState.phase === 'ChampSelect') {
    info = {
      label: '選角中',
      dot: 'bg-amber-400 animate-pulse',
      pill: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
    };
  } else if (gameState.source === 'lcu') {
    info = {
      label: `客戶端 ${gameState.phase}`,
      dot: 'bg-cyan-400',
      pill: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300',
    };
  } else {
    info = {
      label: '待命／手動查詢',
      dot: 'bg-slate-500',
      pill: 'border-slate-700 bg-slate-800/70 text-slate-300',
    };
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tabular-nums ${info.pill}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${info.dot}`} />
      {info.label}
    </span>
  );
});

export function TopBar({
  wsConnected,
  health,
  champions,
  gameState,
  gameStateReceivedAt,
  benchChampions,
  activeGuide,
  isShowingLive,
  manualOverride,
  selectedMode,
  loadingGuide,
  lastQueryMs,
  onSelectChampion,
  onSelectBench,
  onModeChange,
  onReturnToLive,
  onRefresh,
}: TopBarProps) {
  const [query, setQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [showLanInfo, setShowLanInfo] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const lanRef = useRef<HTMLDivElement>(null);

  const filteredChampions = useMemo(
    () => (query.trim() ? searchChampions(champions, query, 10) : champions.slice(0, 12)),
    [champions, query],
  );

  // Close LAN popover on outside click / Escape
  useEffect(() => {
    if (!showLanInfo) return;
    const onPointer = (e: PointerEvent) => {
      if (!lanRef.current?.contains(e.target as Node)) setShowLanInfo(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowLanInfo(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [showLanInfo]);

  const handlePick = (c: ChampionSummary) => {
    onSelectChampion(c);
    setQuery('');
    setHighlightIdx(0);
    setDropdownOpen(false);
    inputRef.current?.blur();
  };

  const showDropdown = dropdownOpen && filteredChampions.length > 0;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#0B101C]/95 backdrop-blur-md">
      {/* Row 1: Tactical Status + Champion Manual Search + Mode Toggle */}
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 sm:px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-cyan-500/15 ring-1 ring-cyan-500/40">
              <Sparkles className="h-4 w-4 text-cyan-300" />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-bold tracking-wide text-slate-100">ARAM 戰術輔助</div>
              <div className="font-mono text-[10px] text-slate-400">
                Patch {health?.patch ?? activeGuide?.patch ?? '--'}
              </div>
            </div>
          </div>

          {/* Live Phase Pill */}
          <PhasePill gameState={gameState} receivedAt={gameStateReceivedAt} />

          {/* Return to live button if user is browsing manually while a match is live */}
          {manualOverride && gameState.myChampionId && (
            <button
              type="button"
              onClick={onReturnToLive}
              className="inline-flex items-center gap-1 rounded-full border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
            >
              <Radio className="h-3 w-3" />
              回到對局英雄（{gameState.myChampionNameZh}）
            </button>
          )}
        </div>

        {/* Center/Right Controls: Mode Selector + Manual Champion Autocomplete */}
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          {/* Mode Switch */}
          <div className="inline-flex rounded-lg border border-slate-800 bg-[#080C14] p-0.5" role="group">
            {MODE_OPTIONS.map((m) => {
              const active = selectedMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    if (!active) onModeChange(m.id);
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                    active
                      ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {/* Champion Search Autocomplete */}
          <div className="relative w-full min-w-[200px] sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              role="combobox"
              aria-expanded={showDropdown}
              aria-autocomplete="list"
              onMouseDown={() => void window.electronOverlay?.requestFocus()}
              onFocus={() => setDropdownOpen(true)}
              onBlur={() => setDropdownOpen(false)}
              onChange={(e) => {
                setQuery(e.target.value);
                setHighlightIdx(0);
                setDropdownOpen(true);
              }}
              onKeyDown={(e) => {
                const n = filteredChampions.length;
                if (e.key === 'ArrowDown' && n > 0) {
                  e.preventDefault();
                  setDropdownOpen(true);
                  setHighlightIdx((i) => (i + 1) % n);
                } else if (e.key === 'ArrowUp' && n > 0) {
                  e.preventDefault();
                  setHighlightIdx((i) => (i - 1 + n) % n);
                } else if (e.key === 'Enter' && n > 0 && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  handlePick(filteredChampions[Math.min(highlightIdx, n - 1)]);
                } else if (e.key === 'Escape') {
                  setQuery('');
                  setDropdownOpen(false);
                  inputRef.current?.blur();
                }
              }}
              placeholder="手動查英雄（阿璃 / Ahri）..."
              className="w-full rounded-lg border border-slate-700/80 bg-[#0F1623] py-1.5 pl-8 pr-7 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500/70 focus:outline-none focus:ring-1 focus:ring-cyan-500/40"
            />
            {query && (
              <button
                type="button"
                aria-label="清除"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setQuery('');
                  setHighlightIdx(0);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}

            {showDropdown && (
              <div
                role="listbox"
                className="absolute right-0 z-40 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-slate-700 bg-[#0E1522] shadow-2xl"
              >
                {filteredChampions.map((c, idx) => (
                  <button
                    key={c.id}
                    type="button"
                    role="option"
                    aria-selected={idx === highlightIdx}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handlePick(c);
                    }}
                    onMouseEnter={() => setHighlightIdx(idx)}
                    className={`flex w-full items-center gap-2.5 px-2.5 py-1.5 text-left text-xs transition ${
                      idx === highlightIdx ? 'bg-cyan-500/15' : ''
                    }`}
                  >
                    <img
                      src={c.iconUrl}
                      alt=""
                      loading="lazy"
                      width={24}
                      height={24}
                      className="h-6 w-6 rounded border border-slate-700 object-cover"
                    />
                    <span className="font-semibold text-slate-100">{c.nameZh}</span>
                    <span className="text-[11px] text-slate-400">{c.nameEn}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* LAN / Phone Access Popover */}
          <div className="relative" ref={lanRef}>
            <button
              type="button"
              onClick={() => setShowLanInfo((v) => !v)}
              aria-expanded={showLanInfo}
              aria-label="第二螢幕／手機區網連線位址"
              title="第二螢幕／手機區網連線位址"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-[#0F1623] text-slate-400 transition hover:border-slate-700 hover:text-cyan-300"
            >
              <Smartphone className="h-4 w-4" />
            </button>
            {showLanInfo && (
              <div className="absolute right-0 z-40 mt-1.5 w-64 rounded-lg border border-slate-700 bg-[#0E1522] p-3 text-xs shadow-2xl">
                <div className="mb-1.5 font-semibold text-slate-200">手機／平板瀏覽（同 Wi-Fi）</div>
                {health?.lanUrls && health.lanUrls.length > 0 ? (
                  <div className="space-y-1">
                    {health.lanUrls.map((u) => (
                      <div
                        key={u}
                        className="rounded bg-[#080C14] px-2 py-1 font-mono text-[11px] text-cyan-300 select-all"
                      >
                        {u}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-slate-400">尚未偵測到區網 IP</div>
                )}
              </div>
            )}
          </div>

          {/* WS Connection Indicator */}
          <div
            role="status"
            title={wsConnected ? '即時推播已連線' : '即時推播重連中'}
            aria-label={wsConnected ? '即時推播已連線' : '即時推播重連中'}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${
              wsConnected
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-400'
            }`}
          >
            {wsConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          </div>
        </div>
      </div>

      {/* Row 2: Active Champion Tactical Strip + ARAM Bench Quick-Compare */}
      {activeGuide && (
        <div className="border-t border-slate-800/70 bg-[#0D1320]">
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4">
            <div className="flex items-center gap-3">
              <img
                src={activeGuide.champion.iconUrl}
                alt={activeGuide.champion.nameZh}
                width={40}
                height={40}
                className="h-10 w-10 rounded-lg border border-cyan-500/40 object-cover shadow"
              />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold text-white">
                    {activeGuide.champion.nameZh}
                  </span>
                  <span className="text-xs text-slate-400">{activeGuide.champion.nameEn}</span>
                  {activeGuide.build.tier && (
                    <span
                      className={`rounded border px-1.5 py-px text-[11px] font-bold ${tierBadgeClass(
                        activeGuide.build.tier,
                      )}`}
                    >
                      {activeGuide.build.tier} 級
                    </span>
                  )}
                  {isShowingLive ? (
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                      AUTO LIVE
                    </span>
                  ) : (
                    <span className="rounded bg-slate-700/60 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                      手動預覽
                    </span>
                  )}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-400 tabular-nums">
                  {activeGuide.build.winRate != null && (
                    <span>
                      勝率 <strong className="text-emerald-300">{activeGuide.build.winRate}%</strong>
                    </span>
                  )}
                  {activeGuide.build.pickRate != null && (
                    <span>
                      登場率 <strong className="text-slate-200">{activeGuide.build.pickRate}%</strong>
                    </span>
                  )}
                  <span className="text-slate-500">
                    來源: {activeGuide.provider}
                    {activeGuide.fromCache ? ' (24h 快取)' : ' (即時抓取)'}
                    {lastQueryMs != null && !isShowingLive ? ` · ${lastQueryMs}ms` : ''}
                  </span>
                </div>
              </div>
            </div>

            {/* Bench Quick Switcher (shown during ARAM ChampSelect) + Action buttons */}
            <div className="flex flex-wrap items-center gap-2">
              {benchChampions.length > 0 && (
                <div className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#080C14] px-2 py-1">
                  <span className="text-[11px] font-semibold text-slate-400">備用席秒查:</span>
                  {benchChampions.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onSelectBench(b.id)}
                      title={`切換查看 ${b.nameZh}`}
                      className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] transition ${
                        activeGuide.champion.id === b.id
                          ? 'bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-500/50'
                          : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      <img src={b.iconUrl} alt="" width={16} height={16} className="h-4 w-4 rounded-sm" />
                      <span>{b.nameZh}</span>
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={onRefresh}
                disabled={loadingGuide}
                title="略過 24h 快取重新抓取 OP.GG"
                className="inline-flex items-center gap-1 rounded-md border border-slate-700/80 bg-[#141D2E] px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:border-cyan-500/50 hover:text-cyan-200 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingGuide ? 'animate-spin' : ''}`} />
                強制刷新
              </button>

              <a
                href={activeGuide.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-slate-700/80 bg-[#141D2E] px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:border-cyan-500/50 hover:text-cyan-200"
              >
                OP.GG
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>

          {activeGuide.providerNote && (
            <div className="border-t border-amber-500/20 bg-amber-500/10 px-4 py-1 text-[11px] text-amber-200">
              ⚠ {activeGuide.providerNote}
            </div>
          )}
        </div>
      )}
    </header>
  );
}
