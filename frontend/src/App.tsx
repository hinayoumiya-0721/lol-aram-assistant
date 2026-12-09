import { useCallback, useEffect, useMemo, useState } from 'react';
import { Radio, RefreshCw, Search, ShieldAlert, Sparkles } from 'lucide-react';
import { AugmentPanel } from './components/AugmentPanel';
import { BuildPanel } from './components/BuildPanel';
import { MatchupPanel } from './components/MatchupPanel';
import { MiniSidebarView } from './components/MiniSidebarView';
import { OverlayBar } from './components/OverlayBar';
import { TopBar } from './components/TopBar';
import { useAssistantData } from './hooks/useAssistantData';
import type { ChampionSummary } from './types/api';
import type { OverlayRuntimeState } from './types/electron';

const QUICK_POPULAR_SLUGS = ['ahri', 'ashe', 'jinx', 'lux', 'ezreal', 'leesin', 'kaisa', 'thresh'];

export function App() {
  const api = window.electronOverlay;
  const isOverlay = Boolean(api);
  const urlMiniParam =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('mini') === '1';

  // Starts null in Electron: rendering a guessed 'full' layout first would flash the
  // 3-panel view inside the 370px mini window until the real state arrives over IPC.
  const [overlayState, setOverlayState] = useState<OverlayRuntimeState | null>(null);

  useEffect(() => {
    if (!api) return;
    document.body.classList.add('overlay-mode');
    let active = true;
    void api.getState().then((s) => {
      if (active) setOverlayState(s);
    });
    const unsub = api.onStateChange((next) => setOverlayState(next));
    return () => {
      active = false;
      unsub();
      document.body.classList.remove('overlay-mode');
    };
  }, [api]);

  const {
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
    manualEnemies,
    loadingGuide,
    error,
    lastQueryMs,
    fetchManualGuide,
    returnToLive,
    handleModeChange,
    handleManualEnemiesChange,
    refreshActiveGuide,
  } = useAssistantData();

  // Notify Electron whenever Riot game phase changes so ChampSelect auto-docks to compact sidebar!
  useEffect(() => {
    void api?.notifyGamePhase(gameState.phase);
  }, [api, gameState.phase]);

  const quickPicks = useMemo(() => {
    const bySlug = new Map(champions.map((c) => [c.slug, c]));
    return QUICK_POPULAR_SLUGS.map((slug) => bySlug.get(slug)).filter(
      (c): c is ChampionSummary => Boolean(c),
    );
  }, [champions]);

  const handleSelectChampion = useCallback(
    (c: ChampionSummary) => void fetchManualGuide(c.id),
    [fetchManualGuide],
  );
  const handleSelectBench = useCallback(
    (id: number) => void fetchManualGuide(id),
    [fetchManualGuide],
  );

  const isMiniMode = urlMiniParam || overlayState?.windowMode === 'mini';
  const overlayReady = !isOverlay || overlayState !== null;
  const openBreakers = (health?.cache.providers ?? []).filter((p) => p.status === 'OPEN');

  return (
    <div
      className={
        isOverlay
          ? 'flex h-screen flex-col overflow-hidden rounded-xl border border-cyan-500/35 bg-[#080C14]/94 text-slate-100 shadow-2xl'
          : isMiniMode
            ? 'mx-auto flex h-screen max-w-[390px] flex-col overflow-hidden border-x border-slate-800 bg-[#080C14] text-slate-100'
            : 'min-h-screen bg-[#080C14] text-slate-100'
      }
    >
      <OverlayBar overlayState={overlayState} />

      {!overlayReady ? null : isMiniMode ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <MiniSidebarView
            wsConnected={wsConnected}
            error={error}
            champions={champions}
            gameState={gameState}
            benchChampions={benchChampions}
            activeGuide={activeGuide}
            isShowingLive={isShowingLive}
            manualOverride={manualOverride}
            selectedMode={selectedMode}
            loadingGuide={loadingGuide}
            ddragonVersion={health?.version}
            onSelectChampion={handleSelectChampion}
            onSelectBench={handleSelectBench}
            onModeChange={handleModeChange}
            onReturnToLive={returnToLive}
            onRefresh={refreshActiveGuide}
          />
        </div>
      ) : (
        <div className={isOverlay ? 'flex-1 overflow-y-auto' : ''}>
          <TopBar
            wsConnected={wsConnected}
            health={health}
            champions={champions}
            gameState={gameState}
            gameStateReceivedAt={gameStateReceivedAt}
            benchChampions={benchChampions}
            activeGuide={activeGuide}
            isShowingLive={isShowingLive}
            manualOverride={manualOverride}
            selectedMode={selectedMode}
            loadingGuide={loadingGuide}
            lastQueryMs={lastQueryMs}
            onSelectChampion={handleSelectChampion}
            onSelectBench={handleSelectBench}
            onModeChange={handleModeChange}
            onReturnToLive={returnToLive}
            onRefresh={refreshActiveGuide}
          />

          <main className="mx-auto max-w-[1600px] px-3 py-3 sm:px-4">
            {error && (
              <div
                role="alert"
                className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-200"
              >
                <span>⚠ {error}</span>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-rose-400/50 bg-rose-500/20 px-2 py-0.5 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/30"
                >
                  <RefreshCw className="h-3 w-3" />
                  重試連線
                </button>
              </div>
            )}

            {openBreakers.length > 0 && (
              <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  部分外部來源冷卻降級中（{openBreakers.map((b) => b.provider).join(', ')}），目前由本機快取／備援引擎持續運作。
                </span>
              </div>
            )}

            {activeGuide ? (
              <div
                aria-busy={loadingGuide}
                className={`grid grid-cols-1 gap-3 transition-opacity lg:grid-cols-12 ${
                  loadingGuide ? 'opacity-70' : ''
                }`}
              >
                {/* Left Column (5 cols): Matchup + Build stacked for 3-second tactical scan */}
                <div className="space-y-3 lg:col-span-5">
                  <MatchupPanel
                    guide={activeGuide}
                    gameState={gameState}
                    champions={champions}
                    manualEnemies={manualEnemies}
                    isShowingLive={isShowingLive}
                    ddragonVersion={health?.version}
                    onManualEnemiesChange={handleManualEnemiesChange}
                  />
                  <BuildPanel guide={activeGuide} />
                </div>

                {/* Right Column (7 cols): Augments + Countdown Quick Search */}
                <div className="lg:col-span-7">
                  <AugmentPanel guide={activeGuide} />
                </div>
              </div>
            ) : (
              /* Empty / Standby Screen when no match is active */
              <div className="mx-auto mt-10 max-w-2xl rounded-2xl border border-slate-800 bg-[#0F1623] p-6 text-center shadow-2xl">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-cyan-500/15 ring-1 ring-cyan-500/40">
                  <Radio className="h-6 w-6 text-cyan-300" />
                </div>
                <h1 className="text-lg font-bold text-white">等待偵測《英雄聯盟》對局中</h1>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  進入 <strong>ARAM / 海克斯大亂鬥選角</strong> 或 <strong>對局開始</strong> 後，本畫面將自動切換並顯示出裝、動態反制裝與海克斯梯度。
                  <br />
                  也可以直接使用上方搜尋欄或點擊下方常用英雄預先測試：
                </p>

                {quickPicks.length > 0 && (
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    {quickPicks.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => void fetchManualGuide(c.id)}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-700/80 bg-[#141D2E] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-cyan-500/60 hover:bg-cyan-500/10 hover:text-white"
                      >
                        <img src={c.iconUrl} alt="" width={20} height={20} className="h-5 w-5 rounded" />
                        <span>{c.nameZh}</span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="mt-6 flex flex-wrap items-center justify-center gap-4 border-t border-slate-800 pt-4 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Search className="h-3.5 w-3.5 text-cyan-400" />
                    支援中文／英文手動查詢
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5 text-fuchsia-400" />
                    海克斯支援空白分隔三選一即時比對
                  </span>
                </div>
              </div>
            )}
          </main>
        </div>
      )}
    </div>
  );
}

export default App;
