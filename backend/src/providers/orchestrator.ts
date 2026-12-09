import { CONFIG } from '../config.js';
import type { StaticAssetManager } from '../assets/static-assets.js';
import type { SqliteCacheStore } from '../cache/sqlite-store.js';
import {
  applyLiveContextToGuide,
  buildMatchupAdvice,
  buildOfflineFallbackAugments,
  buildSituationalItems,
  inferAugmentSynergyTags,
  inferChampionProfile,
  makeItemRef,
} from '../engine/counter-analyzer.js';
import type {
  AugmentRarity,
  AugmentRecommendation,
  ChampionGuide,
  ChampionStatic,
  GameMode,
  ItemRef,
  LivePlayerState,
  ProviderName,
  TierGrade,
} from '../types/domain.js';
import { mapOpggTierNumber, OpggMcpProvider, type OpggMcpAramAnalysis } from './opgg-mcp.js';
import { BlockedByWafError, getOpggChampionUrl, OpggWebProvider } from './opgg-web.js';

interface CachedBaseGuide {
  provider: ProviderName;
  providerNote?: string;
  sourceUrl: string;
  winRate: number | null;
  pickRate: number | null;
  tier: TierGrade | null;
  skillOrder: Array<'Q' | 'W' | 'E' | 'R'>;
  starterItems: ItemRef[];
  boots: ItemRef[];
  coreItems: ItemRef[];
  extraItemStats: Array<{ id: number; pickRate?: number | null; winRate?: number | null }>;
  augments: {
    silver: AugmentRecommendation[];
    gold: AugmentRecommendation[];
    prismatic: AugmentRecommendation[];
  };
}

export interface GuideRequestOptions {
  champion: ChampionStatic;
  mode: GameMode;
  enemyChampionIds?: number[];
  liveEnemies?: LivePlayerState[];
  forceRefresh?: boolean;
}

const DEFAULT_FALLBACK_BUILDS: Record<
  ReturnType<typeof inferChampionProfile>,
  { starter: number[]; boots: number[]; core: number[] }
> = {
  ap: { starter: [3802, 2031], boots: [3020], core: [6655, 4645, 3089] },
  'ad-marksman': { starter: [1036, 2031], boots: [3006], core: [6672, 3031, 3094] },
  'ad-fighter': { starter: [3112, 2031], boots: [3111], core: [6610, 3071, 3053] },
  'ad-assassin': { starter: [3134, 2031], boots: [3158], core: [3142, 6692, 6694] },
  tank: { starter: [3112, 2031], boots: [3111], core: [3084, 3068, 2502] },
  support: { starter: [3802, 2031], boots: [3158], core: [6617, 3107, 3504] },
};

const TIER_ORDER: Record<TierGrade, number> = {
  'S+': 0,
  S: 1,
  A: 2,
  B: 3,
  C: 4,
};

export class StatsOrchestrator {
  private readonly mcp = new OpggMcpProvider();
  private readonly web = new OpggWebProvider();
  private readonly inFlight = new Map<string, Promise<CachedBaseGuide>>();

  constructor(
    private readonly assets: StaticAssetManager,
    private readonly cache: SqliteCacheStore,
  ) {}

  async getGuide(options: GuideRequestOptions): Promise<ChampionGuide> {
    const mode: GameMode = options.mode === 'unknown' ? 'aram-mayhem' : options.mode;
    const patch = this.assets.getPatch() || 'latest';
    const champ = options.champion;

    // 1. Check SQLite 24h cache first (Stale-While-Revalidate)
    const cached = this.cache.getGuide<CachedBaseGuide>(mode, patch, champ.id, 0, [
      'opgg_mcp',
      'opgg_web',
      'snapshot',
      'local_engine',
    ]);

    if (cached && !options.forceRefresh) {
      if (cached.isExpired) {
        // Trigger non-blocking background refresh while returning stale cache immediately (<5ms)
        void this.fetchAndCacheBaseGuide(champ, mode, patch).catch(() => {});
      }
      return this.finalizeGuide(
        champ,
        mode,
        patch,
        cached.payload,
        true,
        cached.isExpired,
        cached.fetchedAt,
        options.enemyChampionIds ?? [],
        options.liveEnemies ?? [],
      );
    }

    // 2. Single-Flight deduplication so parallel calls don't spam OP.GG
    const flightKey = `${mode}:${patch}:${champ.id}`;
    let promise = this.inFlight.get(flightKey);
    if (!promise) {
      promise = this.fetchAndCacheBaseGuide(champ, mode, patch).finally(() => {
        this.inFlight.delete(flightKey);
      });
      this.inFlight.set(flightKey, promise);
    }

    const freshBase = await promise;
    return this.finalizeGuide(
      champ,
      mode,
      patch,
      freshBase,
      false,
      false,
      Date.now(),
      options.enemyChampionIds ?? [],
      options.liveEnemies ?? [],
    );
  }

  private async fetchAndCacheBaseGuide(
    champ: ChampionStatic,
    mode: GameMode,
    patch: string,
  ): Promise<CachedBaseGuide> {
    const notes: string[] = [];
    const sourceUrl = getOpggChampionUrl(champ, mode, mode === 'aram-mayhem' ? 'augments' : 'build');

    // === A. Fetch Build Data (Tier 1: Official OP.GG MCP -> Tier 2: OP.GG Web -> Tier 4: Offline Engine) ===
    let mcpAnalysis: OpggMcpAramAnalysis | null = null;
    let buildProvider: ProviderName = 'local_engine';

    const mcpHealth = this.cache.getProviderHealth('opgg_mcp');
    if (mcpHealth.status === 'CLOSED') {
      try {
        mcpAnalysis = await this.mcp.fetchAramAnalysis(champ);
        this.cache.recordProviderSuccess('opgg_mcp');
        buildProvider = 'opgg_mcp';
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.cache.recordProviderFailure('opgg_mcp', msg, CONFIG.circuitBreakerCooldownMs);
        notes.push(`OP.GG MCP 暫時不可用（${msg.slice(0, 60)}）`);
      }
    } else {
      notes.push('OP.GG MCP 冷卻中，已自動降級');
    }

    let starterItems: ItemRef[] = [];
    let boots: ItemRef[] = [];
    let coreItems: ItemRef[] = [];
    let skillOrder: Array<'Q' | 'W' | 'E' | 'R'> = ['Q', 'W', 'E'];
    let extraItemStats: Array<{ id: number; pickRate?: number | null; winRate?: number | null }> = [];
    let winRate: number | null = null;
    let pickRate: number | null = null;
    let tier: TierGrade | null = null;

    if (mcpAnalysis) {
      winRate = mcpAnalysis.winRate;
      pickRate = mcpAnalysis.pickRate;
      tier = mcpAnalysis.tier;
      skillOrder = mcpAnalysis.skillOrder;
      starterItems = (mcpAnalysis.starterItems?.ids ?? []).map((id, idx) =>
        makeItemRef(id, this.assets, mcpAnalysis!.starterItems?.names[idx]),
      );
      boots = (mcpAnalysis.boots?.ids ?? []).map((id, idx) =>
        makeItemRef(id, this.assets, mcpAnalysis!.boots?.names[idx]),
      );
      coreItems = (mcpAnalysis.coreItems?.ids ?? []).map((id, idx) =>
        makeItemRef(id, this.assets, mcpAnalysis!.coreItems?.names[idx]),
      );
      extraItemStats = mcpAnalysis.situationalItemIds;
    }

    // If MCP didn't return items, try Tier 2 OP.GG Web SSR (unless circuit-broken)
    if (coreItems.length === 0) {
      const webHealth = this.cache.getProviderHealth('opgg_web');
      if (webHealth.status === 'CLOSED') {
        try {
          const webBuild = await this.web.fetchModeBuild(champ, mode);
          this.cache.recordProviderSuccess('opgg_web');
          if (webBuild.coreItemIds.length > 0) {
            buildProvider = 'opgg_web';
            starterItems = webBuild.starterItemIds.map((id) => makeItemRef(id, this.assets));
            boots = webBuild.bootItemIds.map((id) => makeItemRef(id, this.assets));
            coreItems = webBuild.coreItemIds.map((id) => makeItemRef(id, this.assets));
            if (webBuild.skillOrder.length > 0) skillOrder = webBuild.skillOrder;
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const openNow = err instanceof BlockedByWafError;
          this.cache.recordProviderFailure('opgg_web', msg, CONFIG.circuitBreakerCooldownMs, openNow);
          notes.push(openNow ? 'OP.GG 網頁觸發限流／Cloudflare，已啟動熔斷降級' : `OP.GG 網頁擷取失敗`);
        }
      }
    }

    // Final Tier 4 Offline Build Fallback (never blank!)
    if (coreItems.length === 0) {
      const profile = inferChampionProfile(champ);
      const fb = DEFAULT_FALLBACK_BUILDS[profile];
      starterItems = fb.starter.map((id) => makeItemRef(id, this.assets));
      boots = fb.boots.map((id) => makeItemRef(id, this.assets));
      coreItems = fb.core.map((id) => makeItemRef(id, this.assets));
      notes.push('出裝已降級為本機離線推薦模板');
    }

    // === B. Fetch Augments (for ARAM: Mayhem / Arena) ===
    let augments: CachedBaseGuide['augments'] = { silver: [], gold: [], prismatic: [] };
    if (mode === 'aram-mayhem' || mode === 'arena') {
      augments = await this.fetchAugmentsWithFallback(champ, notes);
    }

    const baseGuide: CachedBaseGuide = {
      provider: buildProvider,
      providerNote: notes.length > 0 ? notes.join('；') : undefined,
      sourceUrl,
      winRate,
      pickRate,
      tier,
      skillOrder,
      starterItems,
      boots,
      coreItems,
      extraItemStats,
      augments,
    };

    // Only persist to 24h cache when we got real OP.GG data (shorter 10m TTL for pure offline fallback)
    const ttlMs = buildProvider === 'local_engine' ? 10 * 60 * 1000 : CONFIG.guideCacheTtlMs;
    this.cache.setGuide({
      provider: buildProvider,
      mode,
      patch,
      championId: champ.id,
      opponentId: 0,
      payload: baseGuide,
      ttlMs,
    });

    return baseGuide;
  }

  private async fetchAugmentsWithFallback(
    champ: ChampionStatic,
    notes: string[],
  ): Promise<{
    silver: AugmentRecommendation[];
    gold: AugmentRecommendation[];
    prismatic: AugmentRecommendation[];
  }> {
    // Tier 1 for Mayhem Augments: OP.GG Web SSR (/zh-tw/lol/modes/aram-mayhem/{slug}/augments)
    // Contains ALL tiers 0..5 (S+/S/A/B/C) with localized names, performance, popularity & icons!
    const webHealth = this.cache.getProviderHealth('opgg_web');
    if (webHealth.status === 'CLOSED') {
      try {
        const webEntries = await this.web.fetchMayhemAugments(champ);
        if (webEntries.length > 0) {
          this.cache.recordProviderSuccess('opgg_web');
          return this.groupAugments(
            webEntries
              .map((entry): AugmentRecommendation | null => {
                const cd = this.assets.getAugment(entry.id);
                const rarity = entry.rarity ?? cd?.rarity;
                if (!rarity) return null;
                const nameZh = entry.nameZh || cd?.nameZh || entry.key;
                if (!nameZh) return null;
                const descZh = entry.descZh || cd?.descZh || '';
                return {
                  augmentId: entry.id,
                  nameZh,
                  nameEn: cd?.nameEn ?? entry.key ?? nameZh,
                  descZh,
                  rarity,
                  tier: entry.tier,
                  winRate: entry.performance, // OP.GG performance score (0..100)
                  pickRate: entry.popular,
                  synergyTags: inferAugmentSynergyTags(descZh, nameZh),
                  iconUrl: entry.iconUrl || cd?.iconUrl || '',
                  source: 'opgg',
                };
              })
              .filter((x): x is AugmentRecommendation => x !== null),
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const openNow = err instanceof BlockedByWafError;
        this.cache.recordProviderFailure('opgg_web', msg, CONFIG.circuitBreakerCooldownMs, openNow);
        notes.push(
          openNow
            ? 'OP.GG 海克斯頁面觸發 Cloudflare／限流，已熔斷並自動切換備援'
            : 'OP.GG 海克斯頁面擷取失敗，已切換備援',
        );
      }
    } else {
      notes.push('OP.GG 網頁熔斷冷卻中，海克斯使用備援來源');
    }

    // Tier 2 Fallback: Official OP.GG MCP `lol_list_aram_augments` (zero Cloudflare)
    const mcpHealth = this.cache.getProviderHealth('opgg_mcp');
    if (mcpHealth.status === 'CLOSED') {
      try {
        const mcpAugs = await this.mcp.fetchAramAugmentsFallback(champ.id);
        if (mcpAugs.length > 0) {
          notes.push('海克斯已由 OP.GG 官方 MCP 備援提供');
          return this.groupAugments(
            mcpAugs
              .map((a): AugmentRecommendation | null => {
                const cd = this.assets.getAugment(a.id);
                if (!cd) return null;
                const cleanDesc = a.desc.replace(/<[^>]+>/g, '').trim();
                return {
                  augmentId: a.id,
                  nameZh: a.name || cd.nameZh,
                  nameEn: cd.nameEn,
                  descZh: cleanDesc || cd.descZh,
                  rarity: cd.rarity,
                  tier: mapOpggTierNumber(a.tier) ?? 'B',
                  winRate: a.performance,
                  pickRate: a.popular,
                  synergyTags: inferAugmentSynergyTags(cleanDesc, a.name || cd.nameZh),
                  iconUrl: cd.iconUrl,
                  source: 'opgg',
                };
              })
              .filter((x): x is AugmentRecommendation => x !== null),
          );
        }
      } catch {
        // Fall through to Tier 4 offline tag engine
      }
    }

    // Tier 4 Offline Fallback: CommunityDragon + Role Tag Synergy Engine
    notes.push('海克斯已切換為本機 CommunityDragon 離線協同評分引擎');
    return buildOfflineFallbackAugments(champ, this.assets);
  }

  private groupAugments(list: AugmentRecommendation[]): {
    silver: AugmentRecommendation[];
    gold: AugmentRecommendation[];
    prismatic: AugmentRecommendation[];
  } {
    const sortFn = (a: AugmentRecommendation, b: AugmentRecommendation) => {
      const td = TIER_ORDER[a.tier] - TIER_ORDER[b.tier];
      if (td !== 0) return td;
      return (b.winRate ?? 0) - (a.winRate ?? 0);
    };

    const byRarity: Record<AugmentRarity, AugmentRecommendation[]> = {
      silver: [],
      gold: [],
      prismatic: [],
    };
    const seen = new Set<number>();

    for (const item of list) {
      if (seen.has(item.augmentId)) continue;
      seen.add(item.augmentId);
      byRarity[item.rarity].push(item);
    }

    byRarity.silver.sort(sortFn);
    byRarity.gold.sort(sortFn);
    byRarity.prismatic.sort(sortFn);
    return byRarity;
  }

  private finalizeGuide(
    champ: ChampionStatic,
    mode: GameMode,
    patch: string,
    base: CachedBaseGuide,
    fromCache: boolean,
    stale: boolean,
    fetchedAt: number,
    enemyChampionIds: number[],
    liveEnemies: LivePlayerState[],
  ): ChampionGuide {
    const coreIds = base.coreItems.map((i) => i.id);
    const initialGuide: ChampionGuide = {
      mode,
      patch,
      champion: champ,
      provider: base.provider,
      providerNote: base.providerNote,
      fromCache,
      stale,
      fetchedAt,
      sourceUrl: base.sourceUrl,
      matchup: buildMatchupAdvice(champ, [], {
        enemyCount: 0,
        highHealScore: 0,
        highArmorScore: 0,
        highApScore: 0,
        highAdScore: 0,
        highHpScore: 0,
        heavyCcScore: 0,
        alerts: [],
      }, base.winRate),
      build: {
        winRate: base.winRate,
        pickRate: base.pickRate,
        tier: base.tier,
        skillOrder: base.skillOrder,
        starterItems: base.starterItems,
        boots: base.boots,
        coreItems: base.coreItems,
        situationalItems: buildSituationalItems(champ, this.assets, base.extraItemStats, undefined, coreIds),
      },
      augments: base.augments,
    };

    return applyLiveContextToGuide(initialGuide, this.assets, enemyChampionIds, liveEnemies, base.extraItemStats);
  }
}
