import fs from 'node:fs/promises';
import path from 'node:path';
import { CONFIG } from '../config.js';
import type { LcuCredentials } from '../types/domain.js';

const RIOT_INSTALLS_JSON_PATHS = [
  'C:\\ProgramData\\Riot Games\\RiotClientInstalls.json',
  'D:\\ProgramData\\Riot Games\\RiotClientInstalls.json',
];

export function parseLockfileContent(raw: string): LcuCredentials | null {
  const parts = raw.trim().split(':');
  if (parts.length < 5) return null;
  const pid = Number(parts[1]);
  const port = Number(parts[2]);
  const password = parts[3];
  const protocol = parts[4] || 'https';
  if (!Number.isFinite(port) || port <= 0 || !password) return null;
  return {
    pid: Number.isFinite(pid) ? pid : 0,
    port,
    password,
    protocol,
    source: 'lockfile',
  };
}

export function parseLeagueCommandLine(commandLine: string, pid = 0): LcuCredentials | null {
  const portMatch = commandLine.match(/--app-port=(\d+)/);
  const tokenMatch = commandLine.match(/--remoting-auth-token=([\w-]+)/);
  if (!portMatch || !tokenMatch) return null;
  const port = Number(portMatch[1]);
  if (!Number.isFinite(port) || port <= 0) return null;
  return {
    pid,
    port,
    password: tokenMatch[1],
    protocol: 'https',
    source: 'process',
  };
}

/**
 * Extracts League of Legends installation directories from RiotClientInstalls.json
 * (pure file read — zero child processes, never steals Windows focus or interrupts fullscreen games).
 */
export function extractLockfilePathsFromRiotInstalls(jsonText: string): string[] {
  try {
    const parsed = JSON.parse(jsonText) as {
      associated_client?: Record<string, string>;
    };
    const dirs = Object.keys(parsed.associated_client ?? {});
    const lockfiles: string[] = [];
    for (const dir of dirs) {
      if (/league of legends/i.test(dir)) {
        lockfiles.push(path.join(dir, 'lockfile'));
      }
    }
    return lockfiles;
  } catch {
    return [];
  }
}

async function discoverDynamicLockfilePaths(): Promise<string[]> {
  const found: string[] = [];
  for (const metaPath of RIOT_INSTALLS_JSON_PATHS) {
    try {
      const content = await fs.readFile(metaPath, 'utf8');
      found.push(...extractLockfilePathsFromRiotInstalls(content));
    } catch {
      // Ignore missing metadata file
    }
  }
  return found;
}

/**
 * Discovers local League Client Update (LCU) read-only credentials via pure filesystem reads.
 * IMPORTANT: Never spawns PowerShell / WMI child processes on a polling timer, because spawning
 * console processes on Windows can interrupt / minimize Exclusive Fullscreen games.
 */
export async function detectLcuCredentials(customLockfilePath?: string): Promise<LcuCredentials | null> {
  const dynamicPaths = await discoverDynamicLockfilePaths();

  const candidates = [
    ...(customLockfilePath ? [customLockfilePath] : []),
    ...(process.env.LOL_LOCKFILE_PATH ? [process.env.LOL_LOCKFILE_PATH] : []),
    ...dynamicPaths,
    ...CONFIG.lockfileFallbackPaths,
  ];

  const seen = new Set<string>();
  for (const filePath of candidates) {
    const normalized = path.normalize(filePath).toLowerCase();
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    try {
      const content = await fs.readFile(filePath, 'utf8');
      const creds = parseLockfileContent(content);
      if (creds) return creds;
    } catch {
      // Try next candidate
    }
  }

  return null;
}
