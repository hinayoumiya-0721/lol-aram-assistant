import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { CACHE_DB_PATH, CONFIG } from '../config.js';
import type { GameMode, ProviderName } from '../types/domain.js';

export interface GuideCacheEntry<T> {
  cacheKey: string;
  provider: ProviderName;
  mode: GameMode;
  patch: string;
  championId: number;
  opponentId: number;
  payload: T;
  fetchedAt: number;
  expiresAt: number;
  isExpired: boolean;
}

export interface StaticAssetCacheEntry<T> {
  assetName: string;
  patch: string;
  data: T;
  updatedAt: number;
  expiresAt: number;
  isExpired: boolean;
}

export interface ProviderHealthRecord {
  provider: string;
  status: 'CLOSED' | 'OPEN';
  failCount: number;
  cooldownUntil: number;
  lastError: string | null;
}

export class SqliteCacheStore {
  private readonly db: DatabaseSync;

  constructor(dbPath: string = CACHE_DB_PATH) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;

      CREATE TABLE IF NOT EXISTS champion_guide_cache (
        cache_key     TEXT PRIMARY KEY,
        provider      TEXT NOT NULL,
        mode          TEXT NOT NULL,
        patch         TEXT NOT NULL,
        champion_id   INTEGER NOT NULL,
        opponent_id   INTEGER NOT NULL DEFAULT 0,
        payload_json  TEXT NOT NULL,
        fetched_at    INTEGER NOT NULL,
        expires_at    INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_guide_lookup
        ON champion_guide_cache (mode, patch, champion_id, opponent_id);

      CREATE TABLE IF NOT EXISTS static_asset_cache (
        asset_name    TEXT PRIMARY KEY,
        patch         TEXT NOT NULL,
        payload_json  TEXT NOT NULL,
        updated_at    INTEGER NOT NULL,
        expires_at    INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS provider_health (
        provider       TEXT PRIMARY KEY,
        status         TEXT NOT NULL,
        fail_count     INTEGER NOT NULL DEFAULT 0,
        cooldown_until INTEGER NOT NULL DEFAULT 0,
        last_error     TEXT
      );
    `);
  }

  static makeGuideKey(
    mode: GameMode,
    patch: string,
    championId: number,
    opponentId: number = 0,
    provider: ProviderName = 'opgg_web',
  ): string {
    return `${mode}:${patch}:${championId}:${opponentId}:${provider}`;
  }

  getGuide<T>(
    mode: GameMode,
    patch: string,
    championId: number,
    opponentId: number = 0,
    preferredProviders: ProviderName[] = ['opgg_web', 'opgg_mcp', 'snapshot'],
  ): GuideCacheEntry<T> | null {
    const stmt = this.db.prepare(`
      SELECT cache_key, provider, mode, patch, champion_id, opponent_id, payload_json, fetched_at, expires_at
      FROM champion_guide_cache
      WHERE mode = ? AND patch = ? AND champion_id = ? AND opponent_id = ?
      ORDER BY fetched_at DESC
    `);

    const rows = stmt.all(mode, patch, championId, opponentId) as Array<{
      cache_key: string;
      provider: ProviderName;
      mode: GameMode;
      patch: string;
      champion_id: number;
      opponent_id: number;
      payload_json: string;
      fetched_at: number;
      expires_at: number;
    }>;

    if (rows.length === 0) return null;

    // Prefer providers in priority order
    const sorted = rows.sort((a, b) => {
      const ia = preferredProviders.indexOf(a.provider);
      const ib = preferredProviders.indexOf(b.provider);
      const pa = ia === -1 ? 999 : ia;
      const pb = ib === -1 ? 999 : ib;
      if (pa !== pb) return pa - pb;
      return b.fetched_at - a.fetched_at;
    });

    const row = sorted[0];
    const now = Date.now();
    return {
      cacheKey: row.cache_key,
      provider: row.provider,
      mode: row.mode,
      patch: row.patch,
      championId: row.champion_id,
      opponentId: row.opponent_id,
      payload: JSON.parse(row.payload_json) as T,
      fetchedAt: row.fetched_at,
      expiresAt: row.expires_at,
      isExpired: now > row.expires_at,
    };
  }

  setGuide<T>(params: {
    provider: ProviderName;
    mode: GameMode;
    patch: string;
    championId: number;
    opponentId?: number;
    payload: T;
    ttlMs?: number;
  }): void {
    const now = Date.now();
    const ttlMs = params.ttlMs ?? CONFIG.guideCacheTtlMs;
    const opponentId = params.opponentId ?? 0;
    const cacheKey = SqliteCacheStore.makeGuideKey(
      params.mode,
      params.patch,
      params.championId,
      opponentId,
      params.provider,
    );

    const stmt = this.db.prepare(`
      INSERT INTO champion_guide_cache (
        cache_key, provider, mode, patch, champion_id, opponent_id, payload_json, fetched_at, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(cache_key) DO UPDATE SET
        payload_json = excluded.payload_json,
        fetched_at   = excluded.fetched_at,
        expires_at   = excluded.expires_at
    `);

    stmt.run(
      cacheKey,
      params.provider,
      params.mode,
      params.patch,
      params.championId,
      opponentId,
      JSON.stringify(params.payload),
      now,
      now + ttlMs,
    );
  }

  getStaticAsset<T>(assetName: string, expectedPatch?: string): StaticAssetCacheEntry<T> | null {
    const stmt = this.db.prepare(`
      SELECT asset_name, patch, payload_json, updated_at, expires_at
      FROM static_asset_cache
      WHERE asset_name = ?
    `);
    const row = stmt.get(assetName) as
      | {
          asset_name: string;
          patch: string;
          payload_json: string;
          updated_at: number;
          expires_at: number;
        }
      | undefined;

    if (!row) return null;
    const now = Date.now();
    const patchMismatch = Boolean(expectedPatch && row.patch !== expectedPatch);
    return {
      assetName: row.asset_name,
      patch: row.patch,
      data: JSON.parse(row.payload_json) as T,
      updatedAt: row.updated_at,
      expiresAt: row.expires_at,
      isExpired: patchMismatch || now > row.expires_at,
    };
  }

  setStaticAsset<T>(
    assetName: string,
    patch: string,
    data: T,
    ttlMs: number = CONFIG.staticAssetTtlMs,
  ): void {
    const now = Date.now();
    const stmt = this.db.prepare(`
      INSERT INTO static_asset_cache (asset_name, patch, payload_json, updated_at, expires_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(asset_name) DO UPDATE SET
        patch        = excluded.patch,
        payload_json = excluded.payload_json,
        updated_at   = excluded.updated_at,
        expires_at   = excluded.expires_at
    `);
    stmt.run(assetName, patch, JSON.stringify(data), now, now + ttlMs);
  }

  getProviderHealth(provider: string): ProviderHealthRecord {
    const stmt = this.db.prepare(`
      SELECT provider, status, fail_count, cooldown_until, last_error
      FROM provider_health
      WHERE provider = ?
    `);
    const row = stmt.get(provider) as
      | {
          provider: string;
          status: 'CLOSED' | 'OPEN';
          fail_count: number;
          cooldown_until: number;
          last_error: string | null;
        }
      | undefined;

    if (!row) {
      return {
        provider,
        status: 'CLOSED',
        failCount: 0,
        cooldownUntil: 0,
        lastError: null,
      };
    }

    // Auto-close circuit breaker once cooldown expires
    if (row.status === 'OPEN' && Date.now() >= row.cooldown_until) {
      return {
        provider: row.provider,
        status: 'CLOSED',
        failCount: row.fail_count,
        cooldownUntil: 0,
        lastError: row.last_error,
      };
    }

    return {
      provider: row.provider,
      status: row.status,
      failCount: row.fail_count,
      cooldownUntil: row.cooldown_until,
      lastError: row.last_error,
    };
  }

  recordProviderFailure(
    provider: string,
    error: string,
    cooldownMs: number = CONFIG.circuitBreakerCooldownMs,
    openImmediately: boolean = false,
  ): ProviderHealthRecord {
    const prev = this.getProviderHealth(provider);
    const failCount = prev.failCount + 1;
    const shouldOpen = openImmediately || failCount >= 2;
    const status: 'CLOSED' | 'OPEN' = shouldOpen ? 'OPEN' : 'CLOSED';
    const cooldownUntil = shouldOpen ? Date.now() + cooldownMs : 0;

    const stmt = this.db.prepare(`
      INSERT INTO provider_health (provider, status, fail_count, cooldown_until, last_error)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(provider) DO UPDATE SET
        status         = excluded.status,
        fail_count     = excluded.fail_count,
        cooldown_until = excluded.cooldown_until,
        last_error     = excluded.last_error
    `);
    stmt.run(provider, status, failCount, cooldownUntil, error);

    return { provider, status, failCount, cooldownUntil, lastError: error };
  }

  recordProviderSuccess(provider: string): void {
    const stmt = this.db.prepare(`
      INSERT INTO provider_health (provider, status, fail_count, cooldown_until, last_error)
      VALUES (?, 'CLOSED', 0, 0, NULL)
      ON CONFLICT(provider) DO UPDATE SET
        status         = 'CLOSED',
        fail_count     = 0,
        cooldown_until = 0,
        last_error     = NULL
    `);
    stmt.run(provider);
  }

  getSummary(): { guideCount: number; staticAssetCount: number; providers: ProviderHealthRecord[] } {
    const guideRow = this.db.prepare('SELECT COUNT(*) as cnt FROM champion_guide_cache').get() as { cnt: number };
    const assetRow = this.db.prepare('SELECT COUNT(*) as cnt FROM static_asset_cache').get() as { cnt: number };
    const providerRows = this.db
      .prepare('SELECT provider, status, fail_count, cooldown_until, last_error FROM provider_health')
      .all() as Array<{
      provider: string;
      status: 'CLOSED' | 'OPEN';
      fail_count: number;
      cooldown_until: number;
      last_error: string | null;
    }>;

    return {
      guideCount: Number(guideRow?.cnt ?? 0),
      staticAssetCount: Number(assetRow?.cnt ?? 0),
      providers: providerRows.map((r) => ({
        provider: r.provider,
        status: r.status === 'OPEN' && Date.now() >= r.cooldown_until ? 'CLOSED' : r.status,
        failCount: r.fail_count,
        cooldownUntil: r.cooldown_until,
        lastError: r.last_error,
      })),
    };
  }

  close(): void {
    this.db.close();
  }
}
