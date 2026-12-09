export type GameMode = 'aram' | 'aram-mayhem' | 'arena' | 'sr' | 'unknown';

export type GamePhase =
  | 'Idle'
  | 'Lobby'
  | 'Matchmaking'
  | 'ReadyCheck'
  | 'ChampSelect'
  | 'InProgress'
  | 'EndOfGame';

export type TierGrade = 'S+' | 'S' | 'A' | 'B' | 'C';
export type AugmentRarity = 'silver' | 'gold' | 'prismatic';
export type ProviderName = 'opgg_web' | 'opgg_mcp' | 'snapshot' | 'local_engine';

export interface ChampionSummary {
  id: number;
  key: string;
  slug: string;
  nameZh: string;
  nameEn: string;
  titleZh: string;
  tags: string[];
  iconUrl: string;
}

export interface ChampSelectMember {
  cellId: number;
  championId: number;
  championNameZh?: string;
  championSlug?: string;
  isLocalPlayer: boolean;
  team: 'ally' | 'enemy';
  lockedIn: boolean;
}

export interface LivePlayerItem {
  itemID: number;
  displayName: string;
  price: number;
  count: number;
}

export interface LivePlayerState {
  riotId: string;
  summonerName: string;
  championName: string;
  championId?: number;
  championSlug?: string;
  championNameZh?: string;
  team: 'ORDER' | 'CHAOS';
  isAlly: boolean;
  isActivePlayer: boolean;
  level: number;
  kills: number;
  deaths: number;
  assists: number;
  items: LivePlayerItem[];
}

export interface DetectedGameState {
  source: 'none' | 'lcu' | 'live-client' | 'manual';
  phase: GamePhase;
  mode: GameMode;
  queueId: number | null;
  gameTimeSeconds: number | null;
  myChampionId: number | null;
  myChampionSlug: string | null;
  myChampionNameZh: string | null;
  allySelect: ChampSelectMember[];
  enemySelect: ChampSelectMember[];
  benchChampionIds: number[];
  liveAllies: LivePlayerState[];
  liveEnemies: LivePlayerState[];
  updatedAt: number;
}

export interface ItemRef {
  id: number;
  nameZh: string;
  nameEn: string;
  iconUrl: string;
  goldTotal?: number;
  pickRate?: number | null;
  winRate?: number | null;
}

export interface SituationalItemRec extends ItemRef {
  category: string;
  defaultNote: string;
  highlighted: boolean;
  highlightReason?: string;
}

export interface KeyAbilityWatch {
  championNameZh: string;
  key: 'Q' | 'W' | 'E' | 'R';
  name: string;
  cooldown: string;
  threatNote: string;
}

export interface EnemyThreatAnalysis {
  enemyCount: number;
  highHealScore: number;
  highArmorScore: number;
  highApScore: number;
  highAdScore: number;
  highHpScore: number;
  heavyCcScore: number;
  alerts: string[];
}

export interface MatchupAdvice {
  opponentId?: number;
  opponentNameZh?: string;
  winRate: number | null;
  keyAbilitiesToWatch: KeyAbilityWatch[];
  bullets: string[];
}

export interface BuildRecommendation {
  winRate: number | null;
  pickRate: number | null;
  tier: TierGrade | null;
  skillOrder: Array<'Q' | 'W' | 'E' | 'R'>;
  starterItems: ItemRef[];
  boots: ItemRef[];
  coreItems: ItemRef[];
  situationalItems: SituationalItemRec[];
}

export interface AugmentRecommendation {
  augmentId: number;
  nameZh: string;
  nameEn: string;
  descZh: string;
  rarity: AugmentRarity;
  tier: TierGrade;
  winRate: number | null;
  pickRate: number | null;
  synergyTags: string[];
  iconUrl: string;
  source: 'opgg' | 'snapshot' | 'tag-engine';
}

export interface ChampionGuide {
  mode: GameMode;
  patch: string;
  champion: ChampionSummary;
  provider: ProviderName;
  providerNote?: string;
  fromCache: boolean;
  stale: boolean;
  fetchedAt: number;
  sourceUrl: string;
  matchup: MatchupAdvice;
  build: BuildRecommendation;
  augments: {
    silver: AugmentRecommendation[];
    gold: AugmentRecommendation[];
    prismatic: AugmentRecommendation[];
  };
  enemyThreatSummary?: EnemyThreatAnalysis;
}

export interface BenchChampionInfo {
  id: number;
  slug: string;
  nameZh: string;
  nameEn: string;
  iconUrl: string;
}

export interface LivePayload {
  type: 'snapshot' | 'update';
  gameState: DetectedGameState;
  guide: ChampionGuide | null;
  benchChampions: BenchChampionInfo[];
  timestamp: number;
}

export interface HealthResponse {
  ok: boolean;
  version: string;
  patch: string;
  championCount: number;
  augmentCount: number;
  lanUrls: string[];
  cache: {
    guideCount: number;
    staticAssetCount: number;
    providers: Array<{
      provider: string;
      status: 'CLOSED' | 'OPEN';
      failCount: number;
      cooldownUntil: number;
      lastError: string | null;
    }>;
  };
}
