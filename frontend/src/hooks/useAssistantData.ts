import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BenchChampionInfo,
  ChampionGuide,
  ChampionSummary,
  DetectedGameState,
  GameMode,
  HealthResponse,
  LivePayload,
} from '../types/api';

const EMPTY_GAME_STATE: DetectedGameState = {
  source: 'none',
  phase: 'Idle',
  mode: 'unknown',
  queueId: null,
  gameTimeSeconds: null,
  myChampionId: null,
  myChampionSlug: null,
  myChampionNameZh: null,
  allySelect: [],
  enemySelect: [],
  benchChampionIds: [],
  liveAllies: [],
  liveEnemies: [],
  updatedAt: 0,
};

const HEALTH_POLL_MS = 30_000;
const RECONNECT_BASE_MS = 1_000;
const RECONNECT_MAX_MS = 10_000;

export function useAssistantData() {
  const [wsConnected, setWsConnected] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [champions, setChampions] = useState<ChampionSummary[]>([]);
  const [gameState, setGameState] = useState<DetectedGameState>(EMPTY_GAME_STATE);
  /** Local (client clock) timestamp of when gameState was last received — used to tick the in-game clock. */
  const [gameStateReceivedAt, setGameStateReceivedAt] = useState(() => Date.now());
  const [benchChampions, setBenchChampions] = useState<BenchChampionInfo[]>([]);
  const [liveGuide, setLiveGuide] = useState<ChampionGuide | null>(null);

  // Manual override mode (allows searching any champion / previewing bench champions)
  const [manualOverride, setManualOverride] = useState(false);
  const [manualGuide, setManualGuide] = useState<ChampionGuide | null>(null);
  const [selectedMode, setSelectedMode] = useState<GameMode>('aram-mayhem');
  const [manualEnemies, setManualEnemies] = useState<ChampionSummary[]>([]);
  const [loadingGuide, setLoadingGuide] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastQueryMs, setLastQueryMs] = useState<number | null>(null);

  const guideAbortRef = useRef<AbortController | null>(null);
  const championsLoadedRef = useRef(false);

  const applyLivePayload = useCallback((payload: LivePayload) => {
    setGameState(payload.gameState);
    setGameStateReceivedAt(Date.now());
    setBenchChampions(payload.benchChampions ?? []);
    if (payload.guide) {
      setLiveGuide(payload.guide);
      if (payload.gameState.mode !== 'unknown') {
        setSelectedMode(payload.gameState.mode);
      }
    } else if (payload.gameState.phase === 'Idle' || payload.gameState.phase === 'Lobby') {
      setLiveGuide(null);
    }
  }, []);

  const loadHealth = useCallback(async () => {
    try {
      const res = await fetch('/api/health');
      if (res.ok) setHealth((await res.json()) as HealthResponse);
    } catch {
      // Backend unreachable; WS indicator already reflects this.
    }
  }, []);

  /** Loads static data. Safe to call repeatedly: champions are only fetched until they succeed once. */
  const loadStaticData = useCallback(async () => {
    const tasks: Promise<unknown>[] = [loadHealth()];
    if (!championsLoadedRef.current) {
      tasks.push(
        fetch('/api/champions').then(async (res) => {
          if (!res.ok) return;
          const data = (await res.json()) as { champions: ChampionSummary[] };
          setChampions(data.champions);
          championsLoadedRef.current = true;
        }),
      );
    }
    await Promise.all(tasks);
  }, [loadHealth]);

  // Initial load (live state arrives via the WS snapshot on connect)
  useEffect(() => {
    loadStaticData().catch(() => {
      setError('無法連線至本機後端服務（請確認 backend 已啟動於 3456 埠）');
    });
  }, [loadStaticData]);

  // Keep provider circuit-breaker status fresh
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadHealth();
    }, HEALTH_POLL_MS);
    return () => window.clearInterval(id);
  }, [loadHealth]);

  // Connect live WebSocket with auto-reconnect (exponential backoff)
  useEffect(() => {
    let disposed = false;
    let reconnectTimer: number | null = null;
    let attempts = 0;
    let ws: WebSocket | null = null;

    function scheduleReconnect() {
      if (disposed || reconnectTimer !== null) return;
      const delay = Math.min(RECONNECT_BASE_MS * 2 ** attempts, RECONNECT_MAX_MS);
      attempts += 1;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delay);
    }

    function connect() {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${proto}//${window.location.host}/ws/live`);
      ws = socket;

      socket.onopen = () => {
        attempts = 0;
        setWsConnected(true);
        setError(null);
        // Backend may have started after the page loaded: fill in anything missing.
        void loadStaticData().catch(() => {});
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as LivePayload | { type: 'pong' };
          if (msg.type === 'snapshot' || msg.type === 'update') {
            applyLivePayload(msg);
          }
        } catch {
          // Ignore malformed payloads
        }
      };

      socket.onclose = () => {
        setWsConnected(false);
        scheduleReconnect();
      };

      socket.onerror = () => {
        socket.close();
      };
    }

    // Reconnect immediately when the tab/overlay becomes visible again
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (ws && ws.readyState === WebSocket.OPEN) return;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      attempts = 0;
      if (!ws || ws.readyState === WebSocket.CLOSED) connect();
    };
    document.addEventListener('visibilitychange', onVisible);

    connect();
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisible);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [applyLivePayload, loadStaticData]);

  // Abort any in-flight guide request on unmount
  useEffect(() => () => guideAbortRef.current?.abort(), []);

  const fetchManualGuide = useCallback(
    async (
      champQuery: string | number,
      modeOverride?: GameMode,
      enemiesOverride?: ChampionSummary[],
      forceRefresh = false,
    ) => {
      const mode = modeOverride ?? selectedMode;
      const enemies = enemiesOverride ?? manualEnemies;

      // Only the latest request may update state: cancel any older one so a slow
      // response can never overwrite a newer selection.
      guideAbortRef.current?.abort();
      const controller = new AbortController();
      guideAbortRef.current = controller;

      setLoadingGuide(true);
      setError(null);
      const t0 = performance.now();
      try {
        const params = new URLSearchParams({ champ: String(champQuery), mode });
        if (enemies.length > 0) {
          params.set('enemies', enemies.map((e) => e.id).join(','));
        }
        if (forceRefresh) {
          params.set('refresh', '1');
        }
        const res = await fetch(`/api/guide?${params.toString()}`, { signal: controller.signal });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error ?? `HTTP ${res.status}`);
        }
        const data = (await res.json()) as { guide: ChampionGuide };
        if (controller.signal.aborted) return;
        setManualGuide(data.guide);
        setManualOverride(true);
        setSelectedMode(mode);
        setLastQueryMs(Math.round(performance.now() - t0));
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : '查詢失敗');
      } finally {
        if (guideAbortRef.current === controller) {
          guideAbortRef.current = null;
          setLoadingGuide(false);
        }
      }
    },
    [selectedMode, manualEnemies],
  );

  const returnToLive = useCallback(() => {
    guideAbortRef.current?.abort();
    guideAbortRef.current = null;
    setLoadingGuide(false);
    setManualOverride(false);
    setError(null);
  }, []);

  const activeGuide = manualOverride ? manualGuide : liveGuide ?? manualGuide;
  const isShowingLive = !manualOverride && Boolean(liveGuide);

  const handleModeChange = useCallback(
    (nextMode: GameMode) => {
      setSelectedMode(nextMode);
      const targetChamp = activeGuide?.champion;
      if (targetChamp) {
        void fetchManualGuide(targetChamp.id, nextMode, manualEnemies, false);
      }
    },
    [activeGuide, fetchManualGuide, manualEnemies],
  );

  const handleManualEnemiesChange = useCallback(
    (nextEnemies: ChampionSummary[]) => {
      setManualEnemies(nextEnemies);
      const targetChamp = activeGuide?.champion;
      if (targetChamp) {
        void fetchManualGuide(targetChamp.id, selectedMode, nextEnemies, false);
      }
    },
    [activeGuide, fetchManualGuide, selectedMode],
  );

  const refreshActiveGuide = useCallback(() => {
    const targetChamp = activeGuide?.champion;
    if (!targetChamp) return;
    void fetchManualGuide(
      targetChamp.id,
      activeGuide.mode === 'unknown' ? selectedMode : activeGuide.mode,
      manualEnemies,
      true,
    );
  }, [activeGuide, fetchManualGuide, selectedMode, manualEnemies]);

  return {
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
  };
}
