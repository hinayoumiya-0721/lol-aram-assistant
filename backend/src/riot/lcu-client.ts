import https from 'node:https';
import type { GameMode, GamePhase, LcuCredentials } from '../types/domain.js';

const LOCAL_SELF_SIGNED_AGENT = new https.Agent({
  rejectUnauthorized: false,
  keepAlive: true,
});

export function mapQueueIdToMode(queueId: number | null | undefined): GameMode {
  if (queueId == null) return 'unknown';
  if (queueId === 2400) return 'aram-mayhem';
  if (queueId === 450 || queueId === 930) return 'aram';
  if (queueId >= 1700 && queueId <= 1710) return 'arena';
  if ([400, 420, 430, 440, 480, 490].includes(queueId)) return 'sr';
  return 'unknown';
}

export function normalizeGamePhase(raw: unknown): GamePhase {
  const value = String(raw ?? '').replace(/^"|"$/g, '');
  switch (value) {
    case 'Lobby':
      return 'Lobby';
    case 'Matchmaking':
      return 'Matchmaking';
    case 'ReadyCheck':
      return 'ReadyCheck';
    case 'ChampSelect':
      return 'ChampSelect';
    case 'GameStart':
    case 'InProgress':
    case 'Reconnect':
      return 'InProgress';
    case 'WaitingForStats':
    case 'PreEndOfGame':
    case 'EndOfGame':
      return 'EndOfGame';
    default:
      return 'Idle';
  }
}

export interface LcuChampSelectRaw {
  localPlayerCellId: number;
  myTeam: Array<{
    cellId: number;
    championId: number;
    championPickIntent?: number;
    assignedPosition?: string;
    team?: number;
  }>;
  theirTeam: Array<{
    cellId: number;
    championId: number;
    championPickIntent?: number;
    team?: number;
  }>;
  benchEnabled?: boolean;
  benchChampions?: Array<{ championId: number }>;
  actions?: Array<
    Array<{
      actorCellId: number;
      championId: number;
      completed: boolean;
      type: string;
    }>
  >;
}

export interface LcuGameflowSessionRaw {
  phase?: string;
  gameData?: {
    queue?: {
      id?: number;
      gameMode?: string;
      name?: string;
    };
  };
}

export class LcuClient {
  constructor(private readonly credentials: LcuCredentials) {}

  private requestJson<T>(endpoint: string, timeoutMs = 2000): Promise<T | null> {
    return new Promise((resolve) => {
      const auth = Buffer.from(`riot:${this.credentials.password}`).toString('base64');
      const req = https.request(
        {
          hostname: '127.0.0.1',
          port: this.credentials.port,
          path: endpoint,
          method: 'GET',
          agent: LOCAL_SELF_SIGNED_AGENT,
          timeout: timeoutMs,
          headers: {
            Authorization: `Basic ${auth}`,
            Accept: 'application/json',
          },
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
              resolve(JSON.parse(text) as T);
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

  async getGameflowPhase(): Promise<GamePhase | null> {
    const raw = await this.requestJson<string>('/lol-gameflow/v1/gameflow-phase');
    if (raw == null) return null;
    return normalizeGamePhase(raw);
  }

  async getGameflowSession(): Promise<LcuGameflowSessionRaw | null> {
    return this.requestJson<LcuGameflowSessionRaw>('/lol-gameflow/v1/session');
  }

  async getChampSelectSession(): Promise<LcuChampSelectRaw | null> {
    return this.requestJson<LcuChampSelectRaw>('/lol-champ-select/v1/session');
  }
}
