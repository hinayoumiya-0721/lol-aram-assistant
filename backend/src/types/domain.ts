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

export interface AramBalanceModifiers {
  dmgDealt: number; // e.g., 1.05 means +5% damage dealt
  dmgTaken: number; // e.g., 0.95 means -5% damage taken
  healing?: number;
  shielding?: number;
  abilityHaste?: number;
  attackSpeed?: number;
  tenacity?: number;
}

export interface ChampionSpellStatic {
  key: 'Q' | 'W' | 'E' | 'R';
  id: string;
  name: string;
  description: string;
  cooldownBurn: string;
  maxCooldown: number;
}

export interface ChampionStatic {
  id: number;
  key: string; // e.g. "MonkeyKing" or "Ahri"
  slug: string; // lowercase URL slug e.g. "wukong" / "ahri"
  nameZh: string;
  nameEn: string;
  titleZh: string;
  tags: string[]; // e.g. ["Mage", "Assassin"]
  iconUrl: string;
  spells: ChampionSpellStatic[];
  aramBalance?: AramBalanceModifiers;
}

export interface ItemStatic {
  id: number;
  nameZh: string;
  nameEn: string;
  plaintext: string;
  description: string;
  goldTotal: number;
  tags: string[];
  iconUrl: string;
  isBoots: boolean;
  isCompleted: boolean;
  maps: Record<string, boolean>;
}

export interface AugmentStatic {
  id: number;
  apiName: string;
  nameZh: string;
  nameEn: string;
  descZh: string;
  descEn: string;
  rarity: AugmentRarity;
  iconUrl: string;
  searchText: string; // Pre-lowercased concatenated searchable string
}

export interface LcuCredentials {
  pid: number;
  port: number;
  password: string;
  protocol: string;
  source: 'process' | 'lockfile';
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

export type SituationalCategory =
  | 'anti-heal'
  | 'anti-armor'
  | 'anti-ap'
  | 'anti-ad'
  | 'anti-hp'
  | 'anti-cc'
  | 'anti-burst'
  | 'utility';

export interface SituationalItemRec extends ItemRef {
  category: SituationalCategory;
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
  alerts: string[]; // Short alerts e.g. ["敵方高回復 (蒙多/吸血鬼)", "高魔傷陣容 (4 AP)"]
}

export interface MatchupAdvice {
  opponentId?: number;
  opponentNameZh?: string;
  winRate: number | null;
  keyAbilitiesToWatch: KeyAbilityWatch[];
  bullets: string[]; // Max 3 concise bullets for 3-second scanning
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
  champion: ChampionStatic;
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
