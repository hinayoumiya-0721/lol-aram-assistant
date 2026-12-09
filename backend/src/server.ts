import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import type { WebSocket } from 'ws';
import { StaticAssetManager } from './assets/static-assets.js';
import { SqliteCacheStore } from './cache/sqlite-store.js';
import { CONFIG, FRONTEND_DIST_DIR } from './config.js';
import { StatsOrchestrator } from './providers/orchestrator.js';
import { GameStateWatcher } from './riot/game-watcher.js';
import type { AugmentRarity, ChampionGuide, DetectedGameState, GameMode } from './types/domain.js';

export interface LiveBroadcastPayload {
  type: 'snapshot' | 'update';
  gameState: DetectedGameState;
  guide: ChampionGuide | null;
  benchChampions: Array<{ id: number; slug: string; nameZh: string; nameEn: string; iconUrl: string }>;
  timestamp: number;
}

function getLanUrls(port: number): string[] {
  const urls: string[] = [];
  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) {
    for (const net of entries ?? []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${port}`);
      }
    }
  }
  return urls;
}

function parseModeParam(raw: unknown): GameMode {
  const s = String(raw ?? '').toLowerCase();
  if (s === 'aram' || s === 'aram-mayhem' || s === 'arena' || s === 'sr') {
    return s;
  }
  return 'aram-mayhem';
}

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

export interface AppServerContext {
  app: FastifyInstance;
  cache: SqliteCacheStore;
  assets: StaticAssetManager;
  orchestrator: StatsOrchestrator;
  watcher: GameStateWatcher;
  closeAll: () => Promise<void>;
}

export async function createAppServer(options?: {
  dbPath?: string;
  startWatcher?: boolean;
  skipAssetSync?: boolean;
}): Promise<AppServerContext> {
  const cache = new SqliteCacheStore(options?.dbPath);
  const assets = new StaticAssetManager(cache);
  const orchestrator = new StatsOrchestrator(assets, cache);
  const watcher = new GameStateWatcher(assets);

  if (!options?.skipAssetSync) {
    await assets.ensureLoaded();
  }

  const app = Fastify({ logger: false });
  await app.register(cors, { origin: true });
  await app.register(websocket);

  const wsClients = new Set<WebSocket>();
  let latestGuide: ChampionGuide | null = null;

  async function buildLivePayload(
    state: DetectedGameState,
    type: 'snapshot' | 'update',
  ): Promise<LiveBroadcastPayload> {
    let guide: ChampionGuide | null = null;

    if (state.myChampionId) {
      const champ = assets.getChampionById(state.myChampionId);
      if (champ) {
        const enemyIds =
          state.liveEnemies.length > 0
            ? state.liveEnemies.map((e) => e.championId ?? 0).filter((id) => id > 0)
            : state.enemySelect.map((e) => e.championId).filter((id) => id > 0);

        try {
          guide = await orchestrator.getGuide({
            champion: champ,
            mode: state.mode === 'unknown' ? 'aram-mayhem' : state.mode,
            enemyChampionIds: enemyIds,
            liveEnemies: state.liveEnemies,
          });
        } catch {
          guide = latestGuide;
        }
      }
    }

    latestGuide = guide;

    const benchChampions = state.benchChampionIds
      .map((id) => assets.getChampionById(id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c))
      .map((c) => ({
        id: c.id,
        slug: c.slug,
        nameZh: c.nameZh,
        nameEn: c.nameEn,
        iconUrl: c.iconUrl,
      }));

    return {
      type,
      gameState: state,
      guide,
      benchChampions,
      timestamp: Date.now(),
    };
  }

  function broadcast(payload: LiveBroadcastPayload): void {
    const serialized = JSON.stringify(payload);
    for (const sock of wsClients) {
      if (sock.readyState === sock.OPEN) {
        sock.send(serialized);
      }
    }
  }

  watcher.on('state', (nextState: DetectedGameState) => {
    void buildLivePayload(nextState, 'update').then(broadcast).catch(() => {});
  });

  // === REST API ===

  app.get('/api/health', async () => {
    const summary = cache.getSummary();
    return {
      ok: true,
      version: assets.getVersion(),
      patch: assets.getPatch(),
      championCount: assets.getAllChampions().length,
      augmentCount: assets.getAllAugments().length,
      cache: summary,
      lanUrls: getLanUrls(CONFIG.port),
      gamePhase: watcher.getState().phase,
      gameSource: watcher.getState().source,
    };
  });

  app.get('/api/champions', async () => {
    const list = assets
      .getAllChampions()
      .map((c) => ({
        id: c.id,
        key: c.key,
        slug: c.slug,
        nameZh: c.nameZh,
        nameEn: c.nameEn,
        titleZh: c.titleZh,
        tags: c.tags,
        iconUrl: c.iconUrl,
      }))
      .sort((a, b) => a.nameEn.localeCompare(b.nameEn));
    return { patch: assets.getPatch(), champions: list };
  });

  app.get('/api/live', async () => {
    const state = watcher.getState();
    return buildLivePayload(state, 'snapshot');
  });

  app.get<{
    Querystring: {
      champ?: string;
      mode?: string;
      enemies?: string;
      refresh?: string;
    };
  }>('/api/guide', async (request, reply) => {
    const { champ: champQuery, mode: modeParam, enemies: enemiesParam, refresh } = request.query;
    if (!champQuery) {
      return reply.code(400).send({ error: 'Missing required query parameter: champ' });
    }

    const champ = assets.findChampion(champQuery);
    if (!champ) {
      return reply.code(404).send({ error: `Champion not found: ${champQuery}` });
    }

    const mode = parseModeParam(modeParam);
    const enemyIds: number[] = [];
    if (enemiesParam) {
      for (const token of enemiesParam.split(',')) {
        const ec = assets.findChampion(token.trim());
        if (ec) enemyIds.push(ec.id);
      }
    }

    // If user didn't pass explicit enemies AND we are currently in a live game with enemies, reuse them!
    const liveState = watcher.getState();
    const useLiveEnemies =
      enemyIds.length === 0 && liveState.myChampionId === champ.id ? liveState.liveEnemies : [];

    const guide = await orchestrator.getGuide({
      champion: champ,
      mode,
      enemyChampionIds: enemyIds,
      liveEnemies: useLiveEnemies,
      forceRefresh: refresh === '1' || refresh === 'true',
    });

    return { guide };
  });

  app.get<{
    Querystring: { q?: string; rarity?: string; limit?: string };
  }>('/api/augments/search', async (request) => {
    const q = request.query.q ?? '';
    const rarityRaw = request.query.rarity;
    const rarity: AugmentRarity | undefined =
      rarityRaw === 'silver' || rarityRaw === 'gold' || rarityRaw === 'prismatic'
        ? rarityRaw
        : undefined;
    const limit = Math.min(Math.max(Number(request.query.limit ?? 30) || 30, 1), 100);
    return {
      query: q,
      augments: assets.searchAugments(q, rarity, limit),
    };
  });

  // === Live WebSocket ===
  app.get('/ws/live', { websocket: true }, (socket) => {
    wsClients.add(socket);

    void buildLivePayload(watcher.getState(), 'snapshot')
      .then((payload) => {
        if (socket.readyState === socket.OPEN) {
          socket.send(JSON.stringify(payload));
        }
      })
      .catch(() => {});

    socket.on('message', (rawMsg) => {
      try {
        const parsed = JSON.parse(String(rawMsg)) as { type?: string };
        if (parsed.type === 'ping') {
          socket.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
        } else if (parsed.type === 'poll') {
          void watcher.pollOnce().then((st) => buildLivePayload(st, 'snapshot')).then((p) => {
            if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(p));
          });
        }
      } catch {
        // Ignore malformed WS messages
      }
    });

    socket.on('close', () => {
      wsClients.delete(socket);
    });
  });

  // === Serve built frontend/dist (for LAN / production / Electron without Vite dev server) ===
  const frontendDistDir = FRONTEND_DIST_DIR;
  app.setNotFoundHandler(async (request, reply) => {
    if (request.url.startsWith('/api/') || request.url.startsWith('/ws/')) {
      return reply.code(404).send({ error: 'Not found' });
    }
    if (!fs.existsSync(frontendDistDir)) {
      return reply.code(404).send({
        error: 'Frontend build not found. Run Vite dev server or build frontend/dist.',
      });
    }

    const reqPath = request.url.split('?')[0] ?? '/';
    const cleanRel = reqPath.replace(/^\/+/, '');
    const candidate = path.resolve(frontendDistDir, cleanRel || 'index.html');
    const safeCandidate = candidate.startsWith(frontendDistDir) ? candidate : path.join(frontendDistDir, 'index.html');
    const filePath =
      fs.existsSync(safeCandidate) && !fs.statSync(safeCandidate).isDirectory()
        ? safeCandidate
        : path.join(frontendDistDir, 'index.html');

    const ext = path.extname(filePath).toLowerCase();
    const contentType = CONTENT_TYPES[ext] ?? 'application/octet-stream';
    reply.code(200).type(contentType);
    return fs.createReadStream(filePath);
  });

  if (options?.startWatcher !== false) {
    watcher.start();
  }

  return {
    app,
    cache,
    assets,
    orchestrator,
    watcher,
    closeAll: async () => {
      watcher.stop();
      for (const sock of wsClients) {
        sock.close();
      }
      wsClients.clear();
      await app.close();
      cache.close();
    },
  };
}
