import https from 'node:https';
import type { GameMode, LivePlayerItem, LivePlayerState } from '../types/domain.js';

const LIVE_CLIENT_AGENT = new https.Agent({
  rejectUnauthorized: false,
  keepAlive: true,
});

export interface LiveAllGameDataRaw {
  activePlayer?: {
    riotId?: string;
    summonerName?: string;
    level?: number;
    currentGold?: number;
  };
  allPlayers?: Array<{
    riotId?: string;
    summonerName?: string;
    championName?: string;
    rawChampionName?: string;
    team?: 'ORDER' | 'CHAOS';
    level?: number;
    scores?: {
      kills?: number;
      deaths?: number;
      assists?: number;
    };
    items?: Array<{
      itemID: number;
      displayName: string;
      price: number;
      count: number;
    }>;
  }>;
  gameData?: {
    gameMode?: string;
    gameTime?: number;
    mapName?: string;
    mapNumber?: number;
  };
}

export interface ParsedLiveGameData {
  gameMode: GameMode;
  rawGameMode: string;
  gameTimeSeconds: number;
  activePlayer: LivePlayerState | null;
  allies: LivePlayerState[];
  enemies: LivePlayerState[];
}

export function mapLiveGameMode(rawMode: string | undefined, lcuHintMode?: GameMode): GameMode {
  const upper = String(rawMode ?? '').toUpperCase();
  if (upper === 'CHERRY') return 'arena';
  if (upper === 'ARAM' || upper === 'KIWI') {
    // Live Client API may report ARAM for both classic ARAM (450) and ARAM: Mayhem (2400)
    if (lcuHintMode === 'aram-mayhem') return 'aram-mayhem';
    if (upper === 'KIWI') return 'aram-mayhem';
    return 'aram';
  }
  if (upper === 'CLASSIC' || upper === 'SWIFTPLAY') return 'sr';
  return lcuHintMode && lcuHintMode !== 'unknown' ? lcuHintMode : 'unknown';
}

/**
 * Extracts normalized champion key from Live Client API rawChampionName
 * e.g. "game_character_displayname_MonkeyKing" -> "MonkeyKing"
 */
export function extractRawChampionKey(rawChampionName?: string): string | undefined {
  if (!rawChampionName) return undefined;
  const match = rawChampionName.match(/game_character_displayname_(.+)$/i);
  return match ? match[1] : undefined;
}

export function parseLiveAllGameData(
  raw: LiveAllGameDataRaw,
  lcuHintMode?: GameMode,
): ParsedLiveGameData | null {
  const allRaw = raw.allPlayers;
  if (!Array.isArray(allRaw) || allRaw.length === 0) return null;

  const activeRiotId = raw.activePlayer?.riotId?.trim().toLowerCase();
  const activeSummoner = raw.activePlayer?.summonerName?.trim().toLowerCase();

  const activeRaw = allRaw.find((p) => {
    if (activeRiotId && p.riotId?.trim().toLowerCase() === activeRiotId) return true;
    if (activeSummoner && p.summonerName?.trim().toLowerCase() === activeSummoner) return true;
    return false;
  });

  const myTeam = activeRaw?.team ?? 'ORDER';

  const players: LivePlayerState[] = allRaw.map((p) => {
    const isActive = p === activeRaw;
    const team: 'ORDER' | 'CHAOS' = p.team === 'CHAOS' ? 'CHAOS' : 'ORDER';
    const items: LivePlayerItem[] = (p.items ?? []).map((it) => ({
      itemID: Number(it.itemID),
      displayName: String(it.displayName ?? ''),
      price: Number(it.price ?? 0),
      count: Number(it.count ?? 1),
    }));

    return {
      riotId: String(p.riotId ?? p.summonerName ?? ''),
      summonerName: String(p.summonerName ?? p.riotId ?? ''),
      championName: String(p.championName ?? ''),
      championSlug: extractRawChampionKey(p.rawChampionName)?.toLowerCase(),
      team,
      isAlly: team === myTeam,
      isActivePlayer: isActive,
      level: Number(p.level ?? 1),
      kills: Number(p.scores?.kills ?? 0),
      deaths: Number(p.scores?.deaths ?? 0),
      assists: Number(p.scores?.assists ?? 0),
      items,
    };
  });

  const activePlayer = players.find((p) => p.isActivePlayer) ?? null;
  const allies = players.filter((p) => p.isAlly);
  const enemies = players.filter((p) => !p.isAlly);

  const rawMode = String(raw.gameData?.gameMode ?? '');
  return {
    gameMode: mapLiveGameMode(rawMode, lcuHintMode),
    rawGameMode: rawMode,
    gameTimeSeconds: Math.floor(Number(raw.gameData?.gameTime ?? 0)),
    activePlayer,
    allies,
    enemies,
  };
}

/**
 * Read-only client for official Riot Live Client Data API (https://127.0.0.1:2999/liveclientdata/allgamedata).
 */
export class LiveClientApi {
  fetchAllGameData(timeoutMs = 1500): Promise<LiveAllGameDataRaw | null> {
    return new Promise((resolve) => {
      const req = https.request(
        {
          hostname: '127.0.0.1',
          port: 2999,
          path: '/liveclientdata/allgamedata',
          method: 'GET',
          agent: LIVE_CLIENT_AGENT,
          timeout: timeoutMs,
          headers: { Accept: 'application/json' },
        },
        (res) => {
          if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
            res.resume();
            resolve(null);
            return;
          }
          const chunks: Buffer[] = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () => {
            try {
              const text = Buffer.concat(chunks).toString('utf8');
              resolve(JSON.parse(text) as LiveAllGameDataRaw);
            } catch {
              resolve(null);
            }
          });
        },
      );

      req.on('timeout', () => {
        req.destroy();
        resolve(null);
      });
      req.on('error', () => resolve(null));
      req.end();
    });
  }
}
