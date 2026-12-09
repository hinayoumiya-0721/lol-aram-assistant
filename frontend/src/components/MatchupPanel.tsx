import { useMemo, useState } from 'react';
import { AlertTriangle, Crosshair, Plus, ShieldAlert, X } from 'lucide-react';
import type { ChampionGuide, ChampionSummary, DetectedGameState } from '../types/api';
import { searchChampions } from '../lib/championSearch';

interface MatchupPanelProps {
  guide: ChampionGuide;
  gameState: DetectedGameState;
  champions: ChampionSummary[];
  manualEnemies: ChampionSummary[];
  isShowingLive: boolean;
  /** Full Data Dragon version (e.g. "15.24.1"); falls back to `${guide.patch}.1`. */
  ddragonVersion?: string;
  onManualEnemiesChange: (enemies: ChampionSummary[]) => void;
}

export function MatchupPanel({
  guide,
  gameState,
  champions,
  manualEnemies,
  isShowingLive,
  ddragonVersion,
  onManualEnemiesChange,
}: MatchupPanelProps) {
  const [enemyQuery, setEnemyQuery] = useState('');
  const [showAddEnemy, setShowAddEnemy] = useState(false);

  const champById = useMemo(() => {
    const m = new Map<number, ChampionSummary>();
    for (const c of champions) m.set(c.id, c);
    return m;
  }, [champions]);

  const enemySuggestions = useMemo(
    () => searchChampions(champions, enemyQuery, 6, new Set(manualEnemies.map((e) => e.id))),
    [champions, enemyQuery, manualEnemies],
  );

  const addEnemy = (c: ChampionSummary) => {
    if (manualEnemies.length >= 5) return;
    onManualEnemiesChange([...manualEnemies, c]);
    setEnemyQuery('');
  };

  const itemIconBase = `https://ddragon.leagueoflegends.com/cdn/${ddragonVersion ?? `${guide.patch}.1`}/img/item`;

  const hasLiveEnemies = isShowingLive && gameState.liveEnemies.length > 0;
  const alerts = guide.enemyThreatSummary?.alerts ?? [];

  return (
    <section className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-3.5 shadow-lg">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Crosshair className="h-4 w-4 text-rose-400" />
          <h2 className="text-sm font-bold tracking-wide text-slate-100">對局應對重點</h2>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
            3 秒速讀
          </span>
        </div>

        {/* Manual enemy simulator button when not in live InProgress */}
        {!hasLiveEnemies && (
          <button
            type="button"
            onClick={() => setShowAddEnemy((v) => !v)}
            className="inline-flex items-center gap-1 rounded border border-slate-700/80 bg-[#141D2E] px-2 py-0.5 text-[11px] text-slate-300 transition hover:border-cyan-500/50 hover:text-cyan-200"
          >
            <Plus className="h-3 w-3" />
            模擬敵方 ({manualEnemies.length}/5)
          </button>
        )}
      </div>

      {/* Simulated Enemy Bar (for testing counter highlights before entering game) */}
      {!hasLiveEnemies && (showAddEnemy || manualEnemies.length > 0) && (
        <div className="mb-3 rounded-lg border border-slate-800 bg-[#090D16] p-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {manualEnemies.map((e) => (
              <span
                key={e.id}
                className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 text-[11px] text-rose-200"
              >
                <img src={e.iconUrl} alt={e.nameZh} className="h-4 w-4 rounded-sm" />
                {e.nameZh}
                <button
                  type="button"
                  aria-label={`移除 ${e.nameZh}`}
                  onClick={() =>
                    onManualEnemiesChange(manualEnemies.filter((x) => x.id !== e.id))
                  }
                  className="ml-0.5 text-rose-300/70 hover:text-rose-200"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}

            {manualEnemies.length < 5 && (
              <div className="relative min-w-[140px] flex-1">
                <input
                  type="text"
                  value={enemyQuery}
                  onMouseDown={() => void window.electronOverlay?.requestFocus()}
                  onChange={(e) => setEnemyQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing && enemySuggestions[0]) {
                      e.preventDefault();
                      addEnemy(enemySuggestions[0]);
                    } else if (e.key === 'Escape') {
                      setEnemyQuery('');
                    }
                  }}
                  placeholder="加入敵方英雄測試反制裝..."
                  className="w-full rounded border border-slate-700/70 bg-[#0F1623] px-2 py-1 text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-cyan-500/60 focus:outline-none"
                />
                {enemySuggestions.length > 0 && (
                  <div className="absolute left-0 z-20 mt-1 w-full rounded-md border border-slate-700 bg-[#0E1522] shadow-xl">
                    {enemySuggestions.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => addEnemy(c)}
                        className="flex w-full items-center gap-2 px-2 py-1 text-left text-xs hover:bg-cyan-500/15"
                      >
                        <img src={c.iconUrl} alt={c.nameZh} className="h-4 w-4 rounded-sm" />
                        <span className="text-slate-100">{c.nameZh}</span>
                        <span className="text-[10px] text-slate-400">{c.nameEn}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* High-Contrast Threat Alert Chips */}
      {alerts.length > 0 && (
        <div className="mb-2.5 flex flex-wrap gap-1.5">
          {alerts.map((alert, idx) => (
            <div
              key={idx}
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-xs font-semibold text-amber-200"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>{alert}</span>
            </div>
          ))}
        </div>
      )}

      {/* 3-Second Scannable Bullets */}
      <ul className="space-y-1.5">
        {guide.matchup.bullets.map((bullet, idx) => (
          <li
            key={idx}
            className="flex items-start gap-2 rounded-lg bg-[#141D2E]/80 px-2.5 py-2 text-[13px] leading-snug text-slate-100"
          >
            <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-cyan-500/20 font-mono text-[10px] font-bold text-cyan-300">
              {idx + 1}
            </span>
            <span>{bullet}</span>
          </li>
        ))}
      </ul>

      {/* Key Enemy Abilities to Watch */}
      {guide.matchup.keyAbilitiesToWatch.length > 0 && (
        <div className="mt-3">
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rose-300">
            <ShieldAlert className="h-3.5 w-3.5" />
            關鍵防範技能
          </div>
          <div className="grid gap-1.5">
            {guide.matchup.keyAbilitiesToWatch.map((sk, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-2 rounded-lg border border-rose-500/20 bg-rose-950/20 px-2.5 py-1.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-100">{sk.championNameZh}</span>
                    <span className="rounded bg-rose-500/25 px-1.5 py-px font-mono text-[11px] font-bold text-rose-200">
                      {sk.key}
                    </span>
                    <span className="truncate font-medium text-slate-200">{sk.name}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">{sk.threatNote}</div>
                </div>
                <span className="shrink-0 rounded border border-slate-700 bg-[#080C14] px-1.5 py-0.5 font-mono text-[11px] text-slate-300 tabular-nums">
                  CD {sk.cooldown}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Live Enemy Lineup & Items Strip (when InProgress via Live Client Data API) */}
      {hasLiveEnemies && (
        <div className="mt-3 border-t border-slate-800/80 pt-2.5">
          <div className="mb-1.5 text-[11px] font-semibold text-slate-400">
            敵方即時陣容與裝備（Live Client 自動同步）
          </div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-1">
            {gameState.liveEnemies.map((enemy, idx) => {
              const cMeta = enemy.championId ? champById.get(enemy.championId) : undefined;
              return (
                <div
                  key={`${enemy.riotId}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-md border border-slate-800/80 bg-[#0A0F1A] px-2 py-1"
                >
                  <div className="flex items-center gap-2">
                    {cMeta ? (
                      <img
                        src={cMeta.iconUrl}
                        alt={cMeta.nameZh}
                        className="h-6 w-6 rounded border border-rose-500/40"
                      />
                    ) : (
                      <div className="h-6 w-6 rounded bg-slate-800" />
                    )}
                    <div className="leading-tight">
                      <div className="text-xs font-semibold text-slate-100">
                        {enemy.championNameZh ?? enemy.championName}
                      </div>
                      <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                        Lv.{enemy.level} · {enemy.kills}/{enemy.deaths}/{enemy.assists}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {enemy.items.slice(0, 6).map((it, i) => (
                      <img
                        key={`${it.itemID}-${i}`}
                        src={`${itemIconBase}/${it.itemID}.png`}
                        loading="lazy"
                        width={20}
                        height={20}
                        alt={it.displayName}
                        title={it.displayName}
                        onError={(ev) => {
                          (ev.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                        className="h-5 w-5 rounded border border-slate-700 bg-slate-900"
                      />
                    ))}
                    {enemy.items.length === 0 && (
                      <span className="text-[10px] text-slate-600">尚未出裝</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
