import { ChevronRight, ShieldCheck, Sparkles, Swords } from 'lucide-react';
import type { ChampionGuide, ItemRef } from '../types/api';

interface BuildPanelProps {
  guide: ChampionGuide;
}

function ItemTile({ item, emphasize = false }: { item: ItemRef; emphasize?: boolean }) {
  return (
    <div
      title={`${item.nameZh} (${item.nameEn})${item.goldTotal ? ` · ${item.goldTotal}G` : ''}`}
      className="group flex flex-col items-center gap-1 text-center"
    >
      <div
        className={`relative overflow-hidden rounded-lg border ${
          emphasize
            ? 'h-11 w-11 border-cyan-400/60 bg-slate-900 shadow-[0_0_12px_rgba(34,211,238,0.18)]'
            : 'h-9 w-9 border-slate-700 bg-slate-900'
        }`}
      >
        {item.iconUrl ? (
          <img
            src={item.iconUrl}
            alt={item.nameZh}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center font-mono text-[10px] text-slate-400">
            {item.id}
          </div>
        )}
      </div>
      <span
        className={`max-w-[74px] truncate text-[11px] leading-tight ${
          emphasize ? 'font-semibold text-slate-100' : 'text-slate-300'
        }`}
      >
        {item.nameZh}
      </span>
    </div>
  );
}

const SKILL_COLOR: Record<string, string> = {
  Q: 'border-cyan-500/60 bg-cyan-500/20 text-cyan-200',
  W: 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200',
  E: 'border-amber-500/60 bg-amber-500/20 text-amber-200',
  R: 'border-purple-500/60 bg-purple-500/20 text-purple-200',
};

export function BuildPanel({ guide }: BuildPanelProps) {
  const { build } = guide;
  const highlightedSituational = build.situationalItems.filter((i) => i.highlighted);
  const standardSituational = build.situationalItems.filter((i) => !i.highlighted);

  return (
    <section className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-3.5 shadow-lg">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Swords className="h-4 w-4 text-cyan-400" />
          <h2 className="text-sm font-bold tracking-wide text-slate-100">推薦出裝與技能</h2>
        </div>

        {/* Skill Priority Keycaps */}
        <div className="flex items-center gap-1">
          <span className="mr-1 text-[11px] text-slate-400">主副點法</span>
          {build.skillOrder.map((key, idx) => (
            <div key={`${key}-${idx}`} className="flex items-center gap-1">
              <span
                className={`inline-flex h-6 w-6 items-center justify-center rounded border font-mono text-xs font-bold ${
                  SKILL_COLOR[key] ?? 'border-slate-600 bg-slate-800 text-slate-200'
                }`}
              >
                {key}
              </span>
              {idx < build.skillOrder.length - 1 && (
                <ChevronRight className="h-3 w-3 text-slate-500" />
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Starter + Boots Row */}
      <div className="mb-3 grid grid-cols-2 gap-2.5">
        <div className="rounded-lg border border-slate-800/90 bg-[#0A0F1A] p-2.5">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            起手裝備
          </div>
          <div className="flex flex-wrap items-start gap-2.5">
            {build.starterItems.map((item, idx) => (
              <ItemTile key={`${item.id}-${idx}`} item={item} />
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-slate-800/90 bg-[#0A0F1A] p-2.5">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            推薦鞋子
          </div>
          <div className="flex flex-wrap items-start gap-2.5">
            {build.boots.map((item, idx) => (
              <ItemTile key={`${item.id}-${idx}`} item={item} />
            ))}
          </div>
        </div>
      </div>

      {/* Core 3 Items */}
      <div className="mb-3 rounded-lg border border-cyan-500/25 bg-gradient-to-r from-[#0E182A] to-[#0B1220] p-3">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
            核心三件套
          </span>
          <span className="text-[10px] text-slate-400">OP.GG 高勝率出裝路徑</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {build.coreItems.map((item, idx) => (
            <div key={`${item.id}-${idx}`} className="flex items-center gap-2">
              <ItemTile item={item} emphasize />
              {idx < build.coreItems.length - 1 && (
                <ChevronRight className="mb-4 h-4 w-4 text-cyan-500/60" />
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Situational / Dynamic Counter Items */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            情境反制裝
          </div>
          {highlightedSituational.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              <Sparkles className="h-2.5 w-2.5" />
              已依敵方陣容自動高亮 {highlightedSituational.length} 項
            </span>
          )}
        </div>

        <div className="space-y-1.5">
          {/* Highlighted Counter Items First */}
          {highlightedSituational.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-2.5 rounded-lg border border-emerald-400/50 bg-emerald-500/10 px-2.5 py-2 shadow-[0_0_15px_rgba(16,185,129,0.12)]"
            >
              <img
                src={item.iconUrl}
                alt={item.nameZh}
                className="h-9 w-9 shrink-0 rounded-md border border-emerald-400/60"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="rounded bg-emerald-500/25 px-1.5 py-px text-[10px] font-bold text-emerald-200">
                    ★ 推薦反制
                  </span>
                  <span className="truncate text-xs font-bold text-white">{item.nameZh}</span>
                  {item.goldTotal && (
                    <span className="font-mono text-[10px] text-emerald-300/80 tabular-nums">
                      {item.goldTotal}G
                    </span>
                  )}
                </div>
                <div className="mt-0.5 text-[11px] font-medium text-emerald-200/95">
                  {item.highlightReason ?? item.defaultNote}
                </div>
              </div>
            </div>
          ))}

          {/* Standard Situational Options */}
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {standardSituational.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-2 rounded-lg border border-slate-800/90 bg-[#0A0F1A] px-2 py-1.5"
              >
                <img
                  src={item.iconUrl}
                  alt={item.nameZh}
                  className="h-8 w-8 shrink-0 rounded border border-slate-700"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-slate-200">{item.nameZh}</div>
                  <div className="truncate text-[10px] text-slate-400">{item.defaultNote}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
