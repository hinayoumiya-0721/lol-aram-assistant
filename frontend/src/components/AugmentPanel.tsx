import { memo, useEffect, useRef, useState } from 'react';
import { Crown, Flame, Search, Sparkles, X } from 'lucide-react';
import type { AugmentRarity, AugmentRecommendation, ChampionGuide, TierGrade } from '../types/api';
import { useAugmentSearch, type RarityFilter, type TierFilter } from '../lib/augmentSearch';

interface AugmentPanelProps {
  guide: ChampionGuide;
}

const RARITY_META: Record<
  AugmentRarity,
  { label: string; border: string; badge: string; bar: string }
> = {
  prismatic: {
    label: '稜鏡',
    border: 'border-fuchsia-500/35 hover:border-fuchsia-400/60',
    badge: 'border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-300',
    bar: 'bg-gradient-to-b from-fuchsia-400 via-purple-400 to-cyan-400',
  },
  gold: {
    label: '金色',
    border: 'border-amber-500/30 hover:border-amber-400/60',
    badge: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    bar: 'bg-amber-400',
  },
  silver: {
    label: '銀色',
    border: 'border-slate-700/80 hover:border-slate-500/70',
    badge: 'border-slate-600/60 bg-slate-700/30 text-slate-300',
    bar: 'bg-slate-400',
  },
};

const TIER_STYLES: Record<TierGrade, string> = {
  'S+': 'border-rose-500/60 bg-rose-500/20 text-rose-200 shadow-[0_0_10px_rgba(244,63,94,0.28)]',
  S: 'border-amber-500/50 bg-amber-500/20 text-amber-200',
  A: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200',
  B: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  C: 'border-slate-700 bg-slate-800/80 text-slate-400',
};

const MAX_VISIBLE = 45;

const AugmentCard = memo(function AugmentCard({
  aug,
  rankBadge,
}: {
  aug: AugmentRecommendation;
  rankBadge?: number;
}) {
  const rarity = RARITY_META[aug.rarity];
  return (
    <div
      className={`relative flex shrink-0 items-start gap-3 rounded-lg border bg-[#0B101C] p-3 transition ${
        rankBadge === 1
          ? 'border-rose-400/70 bg-rose-950/15 shadow-[0_0_18px_rgba(244,63,94,0.16)]'
          : rarity.border
      }`}
    >
      {/* Left rarity color strip */}
      <div className={`w-1 shrink-0 self-stretch rounded-full ${rarity.bar}`} />

      {/* Augment Icon */}
      <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-slate-700/80 bg-[#070A12]">
        {aug.iconUrl ? (
          <img
            src={aug.iconUrl}
            alt=""
            loading="lazy"
            decoding="async"
            width={44}
            height={44}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-slate-600">
            <Sparkles className="h-4 w-4" />
          </div>
        )}
      </div>

      {/* Main Content */}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            {rankBadge === 1 && (
              <span className="inline-flex items-center gap-0.5 rounded bg-rose-500 px-1.5 py-0.5 text-[10px] font-black text-white">
                <Crown className="h-2.5 w-2.5" />
                首選
              </span>
            )}
            <span
              className={`inline-flex min-w-[28px] items-center justify-center rounded border px-1.5 py-0.5 font-mono text-[11px] font-extrabold leading-none ${
                TIER_STYLES[aug.tier]
              }`}
            >
              {aug.tier}
            </span>
            <span className="truncate text-sm font-bold text-white">{aug.nameZh}</span>
            <span className="hidden truncate text-xs text-slate-500 sm:inline">
              {aug.nameEn}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${rarity.badge}`}>
              {rarity.label}
            </span>
            {aug.winRate != null && (
              <span
                title="OP.GG 英雄海克斯效能評分"
                className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none text-cyan-300 tabular-nums"
              >
                {aug.winRate.toFixed(1)}
              </span>
            )}
          </div>
        </div>

        {/* Synergy Tags */}
        {aug.synergyTags.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {aug.synergyTags.map((tag) => (
              <span
                key={tag}
                className="rounded bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-medium leading-none text-cyan-300/90"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}

        {/* Description */}
        {aug.descZh && (
          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-400">
            {aug.descZh}
          </p>
        )}
      </div>
    </div>
  );
});

export function AugmentPanel({ guide }: AugmentPanelProps) {
  const [searchText, setSearchText] = useState('');
  const [rarityFilter, setRarityFilter] = useState<RarityFilter>('all');
  const [tierFilter, setTierFilter] = useState<TierFilter>('all');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchTextRef = useRef(searchText);
  searchTextRef.current = searchText;

  // Global "/" shortcut AND Electron Alt+S IPC event to jump straight into Augment quick-search!
  useEffect(() => {
    const focusSearch = () => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if (e.key === '/' && !isInput) {
        e.preventDefault();
        focusSearch();
      } else if (e.key === 'Escape' && document.activeElement === searchInputRef.current) {
        if (searchTextRef.current) {
          setSearchText('');
        } else {
          searchInputRef.current?.blur();
          void window.electronOverlay?.hide();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const unsubIpc = window.electronOverlay?.onFocusSearch(focusSearch);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unsubIpc?.();
    };
  }, []);

  const {
    totalCount,
    results: filteredList,
    isMultiCompare,
    isStale,
  } = useAugmentSearch(guide, searchText, rarityFilter, tierFilter);

  return (
    <section className="flex h-full flex-col rounded-xl border border-slate-800/90 bg-[#0F1623] p-3.5 shadow-lg">
      {/* Header */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Flame className="h-4 w-4 text-fuchsia-400" />
          <h2 className="text-sm font-bold tracking-wide text-slate-100">海克斯增幅裝置推薦</h2>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
            共 {totalCount} 項
          </span>
        </div>
        <span className="text-[11px] text-slate-400">
          按 <kbd className="rounded border border-slate-700 bg-[#080C14] px-1.5 py-px font-mono text-[10px] text-cyan-300">/</kbd> 秒搜 · 空白分隔可一次比對三選一
        </span>
      </div>

      {/* Ultra-Fast Countdown Quick Search Bar */}
      <div className="relative mb-2.5">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fuchsia-400" />
        <input
          ref={searchInputRef}
          type="text"
          value={searchText}
          onMouseDown={() => void window.electronOverlay?.requestFocus()}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="倒數秒查海克斯（例：靈光  或  輸入三張比對：靈光 雙刀 火狐）..."
          className="w-full rounded-lg border border-fuchsia-500/40 bg-[#080C14] py-2 pl-9 pr-9 text-sm text-white placeholder:text-slate-500 shadow-inner focus:border-fuchsia-400 focus:outline-none focus:ring-2 focus:ring-fuchsia-500/30"
        />
        {searchText && (
          <button
            type="button"
            aria-label="清除搜尋"
            onClick={() => {
              setSearchText('');
              searchInputRef.current?.focus();
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Multi-Compare Mode Banner */}
      {isMultiCompare && (
        <div className="mb-2.5 flex items-center justify-between rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-200">
          <span className="font-semibold">
            ⚡ 三選一即時比對模式（已依 S+ → C 與效能分排序，優先選最高梯度）
          </span>
          <span className="font-mono text-[11px] text-rose-300">
            命中 {filteredList.length} 項
          </span>
        </div>
      )}

      {/* Rarity + Tier Filter Bar */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {/* Rarity Tabs */}
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'all', label: `全部 (${totalCount})`, activeClass: 'bg-slate-700 text-white border-slate-500' },
              {
                id: 'prismatic',
                label: `稜鏡 (${guide.augments.prismatic.length})`,
                activeClass: 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/60',
              },
              {
                id: 'gold',
                label: `金色 (${guide.augments.gold.length})`,
                activeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/60',
              },
              {
                id: 'silver',
                label: `銀色 (${guide.augments.silver.length})`,
                activeClass: 'bg-slate-500/25 text-slate-100 border-slate-400/60',
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRarityFilter(tab.id)}
              className={`rounded-md border px-2 py-1 text-xs font-semibold transition tabular-nums ${
                rarityFilter === tab.id
                  ? tab.activeClass
                  : 'border-slate-800 bg-[#0A0F1A] text-slate-400 hover:border-slate-700 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tier Quick Pills */}
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'all', label: '全梯度' },
              { id: 'S+', label: 'S+' },
              { id: 'S', label: 'S' },
              { id: 'A', label: 'A' },
              { id: 'B', label: 'B+' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTierFilter(t.id)}
              className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold transition ${
                tierFilter === t.id
                  ? 'bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-500/50'
                  : 'bg-[#0A0F1A] text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Augment Cards List */}
      {totalCount === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 bg-[#090D16] p-8 text-center">
          <Sparkles className="mb-2 h-6 w-6 text-slate-600" />
          <div className="text-sm font-semibold text-slate-300">目前模式無海克斯增幅裝置</div>
          <div className="mt-1 text-xs text-slate-500">
            切換上方模式為「海克斯大亂鬥」即可查看完整稜鏡／金／銀海克斯梯度
          </div>
        </div>
      ) : filteredList.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 bg-[#090D16] p-8 text-center">
          <div className="text-sm font-semibold text-slate-300">
            找不到符合「{searchText}」的海克斯
          </div>
          <button
            type="button"
            onClick={() => {
              setSearchText('');
              setRarityFilter('all');
              setTierFilter('all');
            }}
            className="mt-2 rounded-md border border-slate-700 bg-slate-800 px-3 py-1 text-xs text-slate-200 hover:bg-slate-700"
          >
            清除篩選條件
          </button>
        </div>
      ) : (
        <div className="min-h-[320px] flex-1 overflow-y-auto pr-1.5 lg:max-h-[calc(100vh-280px)]">
          <div className={`flex flex-col gap-2.5 transition-opacity ${isStale ? 'opacity-70' : ''}`}>
            {filteredList.slice(0, MAX_VISIBLE).map((aug, idx) => (
              <AugmentCard
                key={aug.augmentId}
                aug={aug}
                rankBadge={isMultiCompare && idx === 0 ? 1 : undefined}
              />
            ))}
            {filteredList.length > MAX_VISIBLE && (
              <div className="py-1 text-center text-[11px] text-slate-500">
                另有 {filteredList.length - MAX_VISIBLE} 項未顯示，輸入關鍵字或切換篩選以縮小範圍
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
