import { EventEmitter } from 'node:events';
import { CONFIG } from '../config.js';
import type { StaticAssetManager } from '../assets/static-assets.js';
import type {
  ChampSelectMember,
  DetectedGameState,
  GameMode,
  LcuCredentials,
  LivePlayerState,
} from '../types/domain.js';
import { LcuClient, mapQueueIdToMode } from './lcu-client.js';
import { LiveClientApi, parseLiveAllGameData } from './live-client.js';
import { detectLcuCredentials } from './lockfile.js';

export class GameStateWatcher extends EventEmitter {
  private readonly liveApi = new LiveClientApi();
  private cachedCreds: LcuCredentials | null = null;
  private lastKnownQueueId: number | null = null;
  private lastKnownLcuMode: GameMode = 'unknown';
  private lastFingerprint = '';
  private timer: NodeJS.Timeout | null = null;
  private currentState: DetectedGameState;

  constructor(private readonly assets: StaticAssetManager) {
    super();
    this.currentState = this.createIdleState();
  }

  private createIdleState(): DetectedGameState {
    return {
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
      updatedAt: Date.now(),
    };
  }

  getState(): DetectedGameState {
    return this.currentState;
  }

  private enrichLivePlayer(player: LivePlayerState): LivePlayerState {
    const champ =
      (player.championSlug ? this.assets.findChampion(player.championSlug) : undefined) ??
      this.assets.findChampion(player.championName);
    if (!champ) return player;
    return {
      ...player,
      championId: champ.id,
      championSlug: champ.slug,
      championNameZh: champ.nameZh,
    };
  }

  async pollOnce(): Promise<DetectedGameState> {
    // 1. Check LCU first (fast read-only queueId + phase detection)
    let lcuPhase: DetectedGameState['phase'] = 'Idle';
    let lcuClient: LcuClient | null = null;

    if (!this.cachedCreds) {
      this.cachedCreds = await detectLcuCredentials();
    }

    if (this.cachedCreds) {
      lcuClient = new LcuClient(this.cachedCreds);
      const phase = await lcuClient.getGameflowPhase();
      if (phase === null) {
        // Client closed or restarted with a new port -> re-detect next cycle
        this.cachedCreds = null;
        lcuClient = null;
      } else {
        lcuPhase = phase;
        const session = await lcuClient.getGameflowSession();
        const qId = session?.gameData?.queue?.id;
        if (typeof qId === 'number') {
          this.lastKnownQueueId = qId;
          this.lastKnownLcuMode = mapQueueIdToMode(qId);
        }
      }
    }

    // 2. Check Live Client Data API (127.0.0.1:2999) — authoritative when InProgress
    const liveRaw = await this.liveApi.fetchAllGameData();
    if (liveRaw) {
      const parsed = parseLiveAllGameData(liveRaw, this.lastKnownLcuMode);
      if (parsed) {
        const allies = parsed.allies.map((p) => this.enrichLivePlayer(p));
        const enemies = parsed.enemies.map((p) => this.enrichLivePlayer(p));
        const active = allies.find((p) => p.isActivePlayer) ?? null;

        const nextState: DetectedGameState = {
          source: 'live-client',
          phase: 'InProgress',
          mode: parsed.gameMode,
          queueId: this.lastKnownQueueId,
          gameTimeSeconds: parsed.gameTimeSeconds,
          myChampionId: active?.championId ?? null,
          myChampionSlug: active?.championSlug ?? null,
          myChampionNameZh: active?.championNameZh ?? active?.championName ?? null,
          allySelect: [],
          enemySelect: [],
          benchChampionIds: [],
          liveAllies: allies,
          liveEnemies: enemies,
          updatedAt: Date.now(),
        };

        this.updateAndEmit(nextState);
        return nextState;
      }
    }

    // 3. If in ChampSelect via LCU, fetch champ select session (incl. ARAM bench!)
    if (lcuClient && lcuPhase === 'ChampSelect') {
      const cs = await lcuClient.getChampSelectSession();
      if (cs) {
        const lockedByCell = new Set<number>();
        for (const group of cs.actions ?? []) {
          for (const action of group) {
            if (action.type === 'pick' && action.completed) {
              lockedByCell.add(action.actorCellId);
            }
          }
        }

        const mapMember = (
          m: { cellId: number; championId: number; championPickIntent?: number },
          team: 'ally' | 'enemy',
        ): ChampSelectMember => {
          const champId = m.championId || m.championPickIntent || 0;
          const champ = champId > 0 ? this.assets.getChampionById(champId) : undefined;
          return {
            cellId: m.cellId,
            championId: champId,
            championNameZh: champ?.nameZh,
            championSlug: champ?.slug,
            isLocalPlayer: m.cellId === cs.localPlayerCellId,
            team,
            lockedIn: m.championId > 0 && (lockedByCell.size === 0 || lockedByCell.has(m.cellId)),
          };
        };

        const allySelect = (cs.myTeam ?? []).map((m) => mapMember(m, 'ally'));
        const enemySelect = (cs.theirTeam ?? []).map((m) => mapMember(m, 'enemy'));
        const me = allySelect.find((m) => m.isLocalPlayer);
        const benchChampionIds = (cs.benchChampions ?? [])
          .map((b) => Number(b.championId))
          .filter((id) => id > 0);

        const nextState: DetectedGameState = {
          source: 'lcu',
          phase: 'ChampSelect',
          mode: this.lastKnownLcuMode,
          queueId: this.lastKnownQueueId,
          gameTimeSeconds: null,
          myChampionId: me?.championId && me.championId > 0 ? me.championId : null,
          myChampionSlug: me?.championSlug ?? null,
          myChampionNameZh: me?.championNameZh ?? null,
          allySelect,
          enemySelect,
          benchChampionIds,
          liveAllies: [],
          liveEnemies: [],
          updatedAt: Date.now(),
        };

        this.updateAndEmit(nextState);
        return nextState;
      }
    }

    // 4. Connected to LCU lobby/idle or no client running
    const idleState: DetectedGameState = {
      ...this.createIdleState(),
      source: lcuClient ? 'lcu' : 'none',
      phase: lcuClient ? lcuPhase : 'Idle',
      mode: lcuClient ? this.lastKnownLcuMode : 'unknown',
      queueId: lcuClient ? this.lastKnownQueueId : null,
    };

    this.updateAndEmit(idleState);
    return idleState;
  }

  private updateAndEmit(next: DetectedGameState): void {
    this.currentState = next;
    // Fingerprint excludes updatedAt & minor gameTime ticks unless items/champions/phase changed
    const fp = JSON.stringify({
      source: next.source,
      phase: next.phase,
      mode: next.mode,
      queueId: next.queueId,
      myChampionId: next.myChampionId,
      allySelect: next.allySelect.map((a) => `${a.cellId}:${a.championId}:${a.lockedIn}`),
      enemySelect: next.enemySelect.map((e) => `${e.cellId}:${e.championId}:${e.lockedIn}`),
      bench: next.benchChampionIds,
      liveEnemies: next.liveEnemies.map((e) => `${e.championId}:${e.items.map((i) => i.itemID).join(',')}`),
    });

    if (fp !== this.lastFingerprint) {
      this.lastFingerprint = fp;
      this.emit('state', next);
    }
  }

  start(intervalMs: number = CONFIG.lcuPollIntervalMs): void {
    if (this.timer) return;
    void this.pollOnce();
    this.timer = setInterval(() => {
      void this.pollOnce();
    }, intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
