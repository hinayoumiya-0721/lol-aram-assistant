import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronRight,
  Crosshair,
  Crown,
  Flame,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Swords,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  AugmentRarity,
  BenchChampionInfo,
  ChampionGuide,
  ChampionSummary,
  DetectedGameState,
  GameMode,
  TierGrade,
} from '../types/api';
import { useAugmentSearch, type RarityFilter } from '../lib/augmentSearch';
import { searchChampions } from '../lib/championSearch';

interface MiniSidebarViewProps {
  wsConnected: boolean;
  error: string | null;
  champions: ChampionSummary[];
  gameState: DetectedGameState;
  benchChampions: BenchChampionInfo[];
  activeGuide: ChampionGuide | null;
  isShowingLive: boolean;
  manualOverride: boolean;
  selectedMode: GameMode;
  loadingGuide: boolean;
  ddragonVersion?: string;
  onSelectChampion: (champ: ChampionSummary) => void;
  onSelectBench: (champId: number) => void;
  onModeChange: (mode: GameMode) => void;
  onReturnToLive: () => void;
  onRefresh: () => void;
}

type MiniTab = 'overview' | 'augments' | 'matchup';

const TIER_BADGE: Record<TierGrade, string> = {
  'S+': 'border-rose-500/60 bg-rose-500/20 text-rose-200',
  S: 'border-amber-500/50 bg-amber-500/20 text-amber-200',
  A: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200',
  B: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  C: 'border-slate-700 bg-slate-800/80 text-slate-400',
};

const RARITY_BAR: Record<AugmentRarity, string> = {
  prismatic: 'bg-gradient-to-b from-fuchsia-400 via-purple-400 to-cyan-400',
  gold: 'bg-amber-400',
  silver: 'bg-slate-400',
};

const RARITY_LABEL: Record<AugmentRarity, { text: string; cls: string }> = {
  prismatic: { text: '稜鏡', cls: 'text-fuchsia-300 bg-fuchsia-500/15 border-fuchsia-500/35' },
  gold: { text: '金色', cls: 'text-amber-300 bg-amber-500/15 border-amber-500/35' },
  silver: { text: '銀色', cls: 'text-slate-300 bg-slate-700/40 border-slate-600/50' },
};

const SKILL_COLOR: Record<string, string> = {
  Q: 'border-cyan-500/60 bg-cyan-500/20 text-cyan-200',
  W: 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200',
  E: 'border-amber-500/60 bg-amber-500/20 text-amber-200',
  R: 'border-purple-500/60 bg-purple-500/20 text-purple-200',
};

const QUICK_SLUGS = ['ahri', 'ashe', 'jinx', 'lux', 'ezreal', 'leesin'];

export function MiniSidebarView({
  wsConnected,
  error,
  champions,
  gameState,
  benchChampions,
  activeGuide,
  isShowingLive,
  manualOverride,
  selectedMode,
  loadingGuide,
  ddragonVersion,
  onSelectChampion,
  onSelectBench,
  onModeChange,
  onReturnToLive,
  onRefresh,
}: MiniSidebarViewProps) {
  const [tab, setTab] = useState<MiniTab>('overview');
  const [showChampSearch, setShowChampSearch] = useState(false);
  const [champQuery, setChampQuery] = useState('');
  const [augSearch, setAugSearch] = useState('');
  const [rarityFilter, setRarityFilter] = useState<RarityFilter>('all');

  const augInputRef = useRef<HTMLInputElement>(null);
  const champInputRef = useRef<HTMLInputElement>(null);
  const augSearchRef = useRef(augSearch);
  augSearchRef.current = augSearch;

  // Alt+S from Electron or "/" hotkey -> jump directly to Augments tab & focus search!
  useEffect(() => {
    const jumpToAugSearch = () => {
      setTab('augments');
      setTimeout(() => {
        augInputRef.current?.focus();
        augInputRef.current?.select();
      }, 20);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (e.key === '/' && !isInput) {
        e.preventDefault();
        jumpToAugSearch();
      } else if (e.key === 'Escape' && document.activeElement === augInputRef.current) {
        if (augSearchRef.current) {
          setAugSearch('');
        } else {
          augInputRef.current?.blur();
          void window.electronOverlay?.hide();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    const unsub = window.electronOverlay?.onFocusSearch(jumpToAugSearch);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unsub?.();
    };
  }, []);

  const filteredChampions = useMemo(
    () => (champQuery.trim() ? searchChampions(champions, champQuery, 8) : champions.slice(0, 8)),
    [champions, champQuery],
  );

  const {
    sorted: allAugments,
    results: filteredAugments,
    isMultiCompare,
    isStale,
  } = useAugmentSearch(activeGuide, augSearch, rarityFilter, 'all', 2);

  const champById = useMemo(() => new Map(champions.map((c) => [c.id, c])), [champions]);
  const champBySlug = useMemo(() => new Map(champions.map((c) => [c.slug, c])), [champions]);
  const quickPicks = useMemo(
    () =>
      QUICK_SLUGS.map((slug) => champBySlug.get(slug)).filter(
        (c): c is ChampionSummary => Boolean(c),
      ),
    [champions],
  );

  const phaseBadge = useMemo(() => {
    if (gameState.phase === 'ChampSelect') {
      return { text: '選角中', cls: 'border-amber-500/40 bg-amber-500/15 text-amber-300', dot: 'bg-amber-400 animate-pulse' };
    }
    if (gameState.phase === 'InProgress') {
      return { text: '對局中', cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300', dot: 'bg-emerald-400 animate-pulse' };
    }
    return { text: '待命', cls: 'border-slate-700 bg-slate-800/70 text-slate-400', dot: 'bg-slate-500' };
  }, [gameState.phase]);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#080C14]/95 text-slate-100">
      {/* Connection / error strip (the full-size TopBar isn't rendered in mini mode) */}
      {(!wsConnected || error) && (
        <div
          role="alert"
          className="flex shrink-0 items-center gap-1.5 border-b border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-200"
        >
          {!wsConnected && <WifiOff className="h-3 w-3 shrink-0" />}
          <span className="min-w-0 flex-1 truncate" title={error ?? undefined}>
            {error ?? '即時推播重連中…'}
          </span>
        </div>
      )}

      {/* Compact Sticky Hero + Mode Header */}
      <div className="shrink-0 border-b border-slate-800/90 bg-[#0C1220] px-2.5 py-2">
        <div className="flex items-center justify-between gap-2">
          {activeGuide ? (
            <div className="flex min-w-0 items-center gap-2">
              <img
                src={activeGuide.champion.iconUrl}
                alt={activeGuide.champion.nameZh}
                className="h-9 w-9 shrink-0 rounded-lg border border-cyan-500/40 object-cover"
              />
              <div className="min-w-0 leading-tight">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-bold text-white">
                    {activeGuide.champion.nameZh}
                  </span>
                  {activeGuide.build.tier && (
                    <span
                      className={`shrink-0 rounded border px-1 py-px font-mono text-[10px] font-bold ${
                        TIER_BADGE[activeGuide.build.tier]
                      }`}
                    >
                      {activeGuide.build.tier}
                    </span>
                  )}
                  {activeGuide.build.winRate != null && (
                    <span className="shrink-0 font-mono text-[11px] font-bold text-emerald-300 tabular-nums">
                      {activeGuide.build.winRate}%
                    </span>
                  )}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[10px]">
                  <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-px ${phaseBadge.cls}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${phaseBadge.dot}`} />
                    {phaseBadge.text}
                  </span>
                  <span className="text-slate-400">
                    {isShowingLive ? '自動鎖定' : '手動預覽'}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-cyan-300" />
              <span className="text-xs font-bold text-white">ARAM 側邊輔助</span>
              <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-px text-[10px] ${phaseBadge.cls}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${phaseBadge.dot}`} />
                {phaseBadge.text}
              </span>
            </div>
          )}

          {/* Right Mini Tools */}
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() =>
                onModeChange(selectedMode === 'aram-mayhem' ? 'aram' : 'aram-mayhem')
              }
              title="切換 海克斯大亂鬥 / 極地大亂鬥"
              className="rounded border border-cyan-500/35 bg-cyan-500/15 px-1.5 py-1 text-[10px] font-bold text-cyan-200 transition hover:bg-cyan-500/25"
            >
              {selectedMode === 'aram-mayhem' ? '海克斯' : 'ARAM'}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowChampSearch((v) => !v);
                setTimeout(() => {
                  void window.electronOverlay?.requestFocus();
                  champInputRef.current?.focus();
                }, 20);
              }}
              title="手動切換英雄"
              className={`inline-flex h-6 w-6 items-center justify-center rounded border transition ${
                showChampSearch
                  ? 'border-cyan-500/60 bg-cyan-500/20 text-cyan-200'
                  : 'border-slate-700/80 bg-[#131C2E] text-slate-300 hover:text-white'
              }`}
            >
              <Search className="h-3.5 w-3.5" />
            </button>
            {activeGuide && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={loadingGuide}
                title="強制重新抓取 OP.GG"
                className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-700/80 bg-[#131C2E] text-slate-300 transition hover:text-cyan-200 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${loadingGuide ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>
        </div>

        {/* Return to live hero chip if previewing another hero during match/champ-select */}
        {manualOverride && gameState.myChampionId && (
          <button
            type="button"
            onClick={onReturnToLive}
            className="mt-1.5 flex w-full items-center justify-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
          >
            <Radio className="h-3 w-3" />
            切回我方對局英雄（{gameState.myChampionNameZh}）
          </button>
        )}

        {/* Inline Champion Quick Switcher */}
        {showChampSearch && (
          <div className="relative mt-2">
            <input
              ref={champInputRef}
              type="text"
              value={champQuery}
              onMouseDown={() => void window.electronOverlay?.requestFocus()}
              onChange={(e) => setChampQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && filteredChampions.length > 0 && !e.nativeEvent.isComposing) {
                  onSelectChampion(filteredChampions[0]);
                  setChampQuery('');
                  setShowChampSearch(false);
                } else if (e.key === 'Escape') {
                  setShowChampSearch(false);
                }
              }}
              placeholder="輸入中文或英文切換英雄..."
              className="w-full rounded-md border border-cyan-500/50 bg-[#080C14] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none"
            />
            <div className="mt-1 max-h-44 overflow-y-auto rounded-md border border-slate-700/90 bg-[#0D1422] shadow-xl">
              {filteredChampions.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onSelectChampion(c);
                    setChampQuery('');
                    setShowChampSearch(false);
                  }}
                  className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs hover:bg-cyan-500/15"
                >
                  <img src={c.iconUrl} alt="" className="h-5 w-5 rounded" />
                  <span className="font-semibold text-white">{c.nameZh}</span>
                  <span className="text-[10px] text-slate-400">{c.nameEn}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ARAM Bench Quick-Compare Strip (Auto-shows during ARAM / Mayhem ChampSelect!) */}
        {benchChampions.length > 0 && (
          <div className="mt-2 rounded-lg border border-slate-800 bg-[#080C14] p-1.5">
            <div className="mb-1 text-[10px] font-bold text-slate-400">
              備用席一鍵秒查（點擊預覽出裝與海克斯）
            </div>
            <div className="flex flex-wrap gap-1">
              {benchChampions.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onSelectBench(b.id)}
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium transition ${
                    activeGuide?.champion.id === b.id
                      ? 'bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/60'
                      : 'bg-slate-800/80 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  <img src={b.iconUrl} alt="" className="h-4 w-4 rounded-sm" />
                  <span>{b.nameZh}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Main Content */}
      {!activeGuide ? (
        <div className="flex flex-1 flex-col items-center justify-center p-4 text-center">
          <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 ring-1 ring-cyan-500/40">
            <Radio className="h-5 w-5 text-cyan-300" />
          </div>
          <div className="text-sm font-bold text-white">等待選角／對局偵測</div>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
            進入 ARAM／海克斯選角會自動切英雄顯示於右側，或先點下方英雄預覽：
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            {quickPicks.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectChampion(c)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-[#121B2B] px-2 py-1 text-xs font-semibold text-slate-200 hover:border-cyan-500/60 hover:text-white"
              >
                <img src={c.iconUrl} alt="" className="h-4 w-4 rounded-sm" />
                {c.nameZh}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* 3-Tab Switcher */}
          <div className="grid shrink-0 grid-cols-3 border-b border-slate-800 bg-[#0B101C] p-1">
            {(
              [
                { id: 'overview', label: '出裝總覽', icon: Swords },
                { id: 'augments', label: `海克斯 (${allAugments.length})`, icon: Flame },
                { id: 'matchup', label: '反制對局', icon: Crosshair },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-xs font-bold transition ${
                    active
                      ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Scrollable Tab Body */}
          <div className={`min-h-0 flex-1 overflow-y-auto p-2.5 ${loadingGuide ? 'opacity-65' : ''}`}>
            {/* === TAB 1: OVERVIEW (2-second ChampSelect Glance!) === */}
            {tab === 'overview' && (
              <div className="flex flex-col gap-2.5">
                {/* Skill Order + Starter + Boots */}
                <div className="rounded-lg border border-slate-800/90 bg-[#0F1623] p-2.5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-400">主副技能</span>
                    <div className="flex items-center gap-1">
                      {activeGuide.build.skillOrder.map((k, idx) => (
                        <div key={`${k}-${idx}`} className="flex items-center gap-0.5">
                          <span
                            className={`inline-flex h-5 w-5 items-center justify-center rounded border font-mono text-[11px] font-bold ${
                              SKILL_COLOR[k] ?? 'border-slate-600 bg-slate-800 text-slate-200'
                            }`}
                          >
                            {k}
                          </span>
                          {idx < activeGuide.build.skillOrder.length - 1 && (
                            <ChevronRight className="h-3 w-3 text-slate-500" />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-slate-800/80 pt-2">
                    <div>
                      <div className="mb-1 text-[10px] text-slate-400">起手裝備</div>
                      <div className="flex items-center gap-1.5">
                        {activeGuide.build.starterItems.map((it, idx) => (
                          <img
                            key={`${it.id}-${idx}`}
                            src={it.iconUrl}
                            alt={it.nameZh}
                            title={it.nameZh}
                            className="h-7 w-7 rounded border border-slate-700"
                          />
                        ))}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="mb-1 text-[10px] text-slate-400">推薦鞋子</div>
                      <div className="flex justify-end gap-1.5">
                        {activeGuide.build.boots.map((it, idx) => (
                          <div key={`${it.id}-${idx}`} className="flex items-center gap-1">
                            <img
                              src={it.iconUrl}
                              alt={it.nameZh}
                              title={it.nameZh}
                              className="h-7 w-7 rounded border border-slate-700"
                            />
                            <span className="text-[11px] font-medium text-slate-200">
                              {it.nameZh}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Core 3 Items */}
                <div className="rounded-lg border border-cyan-500/30 bg-[#0E182A] p-2.5">
                  <div className="mb-2 text-[11px] font-bold text-cyan-300">核心三件套</div>
                  <div className="flex items-center justify-between gap-1">
                    {activeGuide.build.coreItems.map((it, idx) => (
                      <div key={`${it.id}-${idx}`} className="flex min-w-0 flex-1 items-center gap-1">
                        <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
                          <img
                            src={it.iconUrl}
                            alt={it.nameZh}
                            title={it.nameZh}
                            className="h-10 w-10 rounded-lg border border-cyan-400/60"
                          />
                          <span className="w-full truncate text-[11px] font-semibold text-slate-100">
                            {it.nameZh}
                          </span>
                        </div>
                        {idx < activeGuide.build.coreItems.length - 1 && (
                          <ChevronRight className="mb-4 h-3.5 w-3.5 shrink-0 text-cyan-500/70" />
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Highlighted Dynamic Counter Items (if any active threats) */}
                {activeGuide.build.situationalItems.some((i) => i.highlighted) && (
                  <div className="rounded-lg border border-emerald-500/45 bg-emerald-500/10 p-2.5">
                    <div className="mb-1.5 flex items-center gap-1 text-[11px] font-bold text-emerald-300">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      本場推薦反制裝
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {activeGuide.build.situationalItems
                        .filter((i) => i.highlighted)
                        .map((it) => (
                          <div key={it.id} className="flex items-center gap-2">
                            <img
                              src={it.iconUrl}
                              alt={it.nameZh}
                              className="h-7 w-7 shrink-0 rounded border border-emerald-400/60"
                            />
                            <div className="min-w-0 flex-1 leading-tight">
                              <div className="truncate text-xs font-bold text-white">
                                {it.nameZh}
                              </div>
                              <div className="truncate text-[10px] text-emerald-200/90">
                                {it.highlightReason ?? it.defaultNote}
                              </div>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                {/* Top 8 Must-Pick Augments Preview */}
                {allAugments.length > 0 && (
                  <div className="rounded-lg border border-slate-800/90 bg-[#0F1623] p-2.5">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="flex items-center gap-1 text-[11px] font-bold text-fuchsia-300">
                        <Flame className="h-3.5 w-3.5" />
                        必拿海克斯 Top 8
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setTab('augments');
                          setTimeout(() => augInputRef.current?.focus(), 20);
                        }}
                        className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200"
                      >
                        秒搜全部 →
                      </button>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {allAugments.slice(0, 8).map(({ aug }) => (
                        <div
                          key={aug.augmentId}
                          title={aug.descZh}
                          className="flex shrink-0 items-center gap-2 rounded-md border border-slate-800/90 bg-[#0A0F1A] px-2 py-1.5"
                        >
                          <div className={`h-6 w-1 shrink-0 rounded-full ${RARITY_BAR[aug.rarity]}`} />
                          {aug.iconUrl && (
                            <img
                              src={aug.iconUrl}
                              alt=""
                              className="h-6 w-6 shrink-0 rounded border border-slate-700"
                            />
                          )}
                          <span
                            className={`shrink-0 rounded border px-1 py-px font-mono text-[10px] font-extrabold ${
                              TIER_BADGE[aug.tier]
                            }`}
                          >
                            {aug.tier}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-xs font-bold text-slate-100">
                            {aug.nameZh}
                          </span>
                          {aug.winRate != null && (
                            <span className="shrink-0 font-mono text-[10px] font-semibold text-cyan-300 tabular-nums">
                              {aug.winRate.toFixed(1)}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Compact 3-second Tips */}
                <div className="rounded-lg border border-slate-800/90 bg-[#0F1623] p-2.5">
                  <div className="mb-1.5 text-[11px] font-bold text-slate-400">3 秒重點</div>
                  <ul className="space-y-1">
                    {activeGuide.matchup.bullets.map((b, i) => (
                      <li key={i} className="text-[11px] leading-snug text-slate-200">
                        <span className="mr-1 font-mono font-bold text-cyan-400">{i + 1}.</span>
                        {b}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* === TAB 2: AUGMENTS + 15s COUNTDOWN QUICK SEARCH === */}
            {tab === 'augments' && (
              <div className="flex flex-col gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fuchsia-400" />
                  <input
                    ref={augInputRef}
                    type="text"
                    value={augSearch}
                    onMouseDown={() => void window.electronOverlay?.requestFocus()}
                    onChange={(e) => setAugSearch(e.target.value)}
                    placeholder="秒搜海克斯（空白分隔三張比對）..."
                    className="w-full rounded-lg border border-fuchsia-500/45 bg-[#0A0F1A] py-1.5 pl-8 pr-7 text-xs text-white placeholder:text-slate-500 focus:border-fuchsia-400 focus:outline-none"
                  />
                  {augSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setAugSearch('');
                        augInputRef.current?.focus();
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {isMultiCompare && (
                  <div className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-[11px] font-semibold text-rose-200">
                    ⚡ 三選一比對：已依最高梯度排序（命中 {filteredAugments.length}）
                  </div>
                )}

                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { id: 'all', label: '全部' },
                      { id: 'prismatic', label: '稜鏡' },
                      { id: 'gold', label: '金色' },
                      { id: 'silver', label: '銀色' },
                    ] as const
                  ).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setRarityFilter(r.id)}
                      className={`rounded border py-1 text-[11px] font-semibold transition ${
                        rarityFilter === r.id
                          ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                          : 'border-slate-800 bg-[#0B101C] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>

                {filteredAugments.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
                    找不到符合「{augSearch}」的海克斯
                  </div>
                ) : (
                  <div className={`flex flex-col gap-2 transition-opacity ${isStale ? 'opacity-70' : ''}`}>
                    {filteredAugments.slice(0, 35).map((aug, idx) => {
                      const rm = RARITY_LABEL[aug.rarity];
                      const isWinner = isMultiCompare && idx === 0;
                      return (
                        <div
                          key={aug.augmentId}
                          className={`flex shrink-0 items-start gap-2 rounded-lg border p-2 ${
                            isWinner
                              ? 'border-rose-400/70 bg-rose-950/20'
                              : 'border-slate-800/90 bg-[#0D1422]'
                          }`}
                        >
                          <div className={`w-1 shrink-0 self-stretch rounded-full ${RARITY_BAR[aug.rarity]}`} />
                          {aug.iconUrl && (
                            <img
                              src={aug.iconUrl}
                              alt=""
                              loading="lazy"
                              className="h-8 w-8 shrink-0 rounded border border-slate-700"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <div className="flex min-w-0 items-center gap-1">
                                {isWinner && (
                                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-rose-500 px-1 py-px text-[10px] font-black text-white">
                                    <Crown className="h-2.5 w-2.5" />
                                    首選
                                  </span>
                                )}
                                <span
                                  className={`shrink-0 rounded border px-1 py-px font-mono text-[10px] font-extrabold ${
                                    TIER_BADGE[aug.tier]
                                  }`}
                                >
                                  {aug.tier}
                                </span>
                                <span className="truncate text-xs font-bold text-white">
                                  {aug.nameZh}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <span className={`rounded border px-1 py-px text-[9px] font-semibold ${rm.cls}`}>
                                  {rm.text}
                                </span>
                                {aug.winRate != null && (
                                  <span className="font-mono text-[10px] font-semibold text-cyan-300 tabular-nums">
                                    {aug.winRate.toFixed(1)}
                                  </span>
                                )}
                              </div>
                            </div>
                            {aug.descZh && (
                              <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-400">
                                {aug.descZh}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* === TAB 3: MATCHUP / LIVE ENEMIES / ALL SITUATIONAL ITEMS === */}
            {tab === 'matchup' && (
              <div className="flex flex-col gap-2.5">
                {(activeGuide.enemyThreatSummary?.alerts ?? []).length > 0 && (
                  <div className="flex flex-col gap-1">
                    {activeGuide.enemyThreatSummary!.alerts.map((al, i) => (
                      <div
                        key={i}
                        className="flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-[11px] font-semibold text-amber-200"
                      >
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                        <span>{al}</span>
                      </div>
                    ))}
                  </div>
                )}

                {activeGuide.matchup.keyAbilitiesToWatch.length > 0 && (
                  <div className="rounded-lg border border-rose-500/25 bg-rose-950/15 p-2.5">
                    <div className="mb-1.5 flex items-center gap-1 text-[11px] font-bold text-rose-300">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      關鍵防範技能
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {activeGuide.matchup.keyAbilitiesToWatch.map((sk, idx) => (
                        <div key={idx} className="flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <span className="font-bold text-white">{sk.championNameZh}</span>{' '}
                            <span className="rounded bg-rose-500/25 px-1 font-mono text-[10px] font-bold text-rose-200">
                              {sk.key}
                            </span>{' '}
                            <span className="text-slate-300">{sk.name}</span>
                            <div className="text-[10px] text-slate-400">{sk.threatNote}</div>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] text-slate-300 tabular-nums">
                            {sk.cooldown}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* All Situational Items */}
                <div className="rounded-lg border border-slate-800 bg-[#0F1623] p-2.5">
                  <div className="mb-2 text-[11px] font-bold text-slate-300">情境反制裝備清單</div>
                  <div className="flex flex-col gap-1.5">
                    {activeGuide.build.situationalItems.map((item) => (
                      <div
                        key={item.id}
                        className={`flex items-center gap-2 rounded-md border p-1.5 ${
                          item.highlighted
                            ? 'border-emerald-400/50 bg-emerald-500/10'
                            : 'border-slate-800 bg-[#0A0F1A]'
                        }`}
                      >
                        <img src={item.iconUrl} alt={item.nameZh} className="h-7 w-7 shrink-0 rounded" />
                        <div className="min-w-0 flex-1 leading-tight">
                          <div className="flex items-center gap-1">
                            {item.highlighted && (
                              <span className="rounded bg-emerald-500/25 px-1 text-[9px] font-bold text-emerald-200">
                                ★反制
                              </span>
                            )}
                            <span className="truncate text-xs font-bold text-white">{item.nameZh}</span>
                          </div>
                          <div className="truncate text-[10px] text-slate-400">
                            {item.highlightReason ?? item.defaultNote}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Live Enemies */}
                {isShowingLive && gameState.liveEnemies.length > 0 && (
                  <div className="rounded-lg border border-slate-800 bg-[#0F1623] p-2.5">
                    <div className="mb-1.5 text-[11px] font-bold text-slate-400">敵方即時裝備</div>
                    <div className="flex flex-col gap-1.5">
                      {gameState.liveEnemies.map((enemy, idx) => {
                        const cMeta = enemy.championId ? champById.get(enemy.championId) : undefined;
                        return (
                          <div
                            key={`${enemy.riotId}-${idx}`}
                            className="flex items-center justify-between gap-2 rounded bg-[#0A0F1A] px-2 py-1"
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              {cMeta && (
                                <img src={cMeta.iconUrl} alt="" className="h-5 w-5 shrink-0 rounded" />
                              )}
                              <span className="truncate text-xs font-semibold text-slate-100">
                                {enemy.championNameZh ?? enemy.championName}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-0.5">
                              {enemy.items.slice(0, 6).map((it, i) => (
                                <img
                                  key={`${it.itemID}-${i}`}
                                  src={`https://ddragon.leagueoflegends.com/cdn/${ddragonVersion ?? `${activeGuide.patch}.1`}/img/item/${it.itemID}.png`}
                                  alt={it.displayName}
                                  title={it.displayName}
                                  loading="lazy"
                                  onError={(ev) => {
                                    ev.currentTarget.style.display = 'none';
                                  }}
                                  className="h-4 w-4 rounded-sm border border-slate-700"
                                />
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
