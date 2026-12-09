import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
// Packaged builds (Electron .exe) point these at a writable per-user folder / bundled resources.
export const DATA_DIR = process.env.LOL_ARAM_DATA_DIR || path.join(PROJECT_ROOT, 'data');
export const FRONTEND_DIST_DIR =
  process.env.LOL_ARAM_FRONTEND_DIR || path.join(PROJECT_ROOT, 'frontend', 'dist');
export const CACHE_DB_PATH = path.join(DATA_DIR, 'cache.db');

export const CONFIG = {
  port: Number(process.env.PORT ?? 3456),
  host: process.env.HOST ?? '0.0.0.0',

  // Cache TTLs (milliseconds)
  guideCacheTtlMs: 24 * 60 * 60 * 1000, // 24 hours
  staticAssetTtlMs: 24 * 60 * 60 * 1000, // 24 hours

  // Rate limiting & circuit breaker for external providers
  opggMinIntervalMs: 1500, // Polite rate limit: at least 1.5s between requests
  circuitBreakerCooldownMs: 15 * 60 * 1000, // 15 min cooldown after 403/429/Cloudflare challenge
  httpTimeoutMs: 10000,

  // Local Riot polling intervals
  lcuPollIntervalMs: 1500,
  liveClientPollIntervalMs: 2500,

  // Riot Live Client Data API (official read-only localhost endpoint)
  liveClientBaseUrl: 'https://127.0.0.1:2999',

  // Static official / community asset CDNs
  ddragonBaseUrl: 'https://ddragon.leagueoflegends.com',
  cdragonBaseUrl: 'https://raw.communitydragon.org/latest',

  // OP.GG endpoints
  opggBaseUrl: 'https://op.gg',
  opggMcpUrl: 'https://mcp-api.op.gg/mcp',

  // Common Riot installation paths as fallback when process command line is unavailable
  lockfileFallbackPaths: [
    'C:\\Riot Games\\League of Legends\\lockfile',
    'D:\\Riot Games\\League of Legends\\lockfile',
    'E:\\Riot Games\\League of Legends\\lockfile',
    'C:\\Program Files\\Riot Games\\League of Legends\\lockfile',
  ],
} as const;
