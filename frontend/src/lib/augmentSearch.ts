import { useDeferredValue, useMemo } from 'react';
import type { AugmentRarity, AugmentRecommendation, ChampionGuide, TierGrade } from '../types/api';

export type RarityFilter = 'all' | AugmentRarity;
export type TierFilter = 'all' | 'S+' | 'S' | 'A' | 'B';

export const TIER_RANK: Record<TierGrade, number> = {
  'S+': 0,
  S: 1,
  A: 2,
  B: 3,
  C: 4,
};

export function compareAugments(a: AugmentRecommendation, b: AugmentRecommendation): number {
  const td = TIER_RANK[a.tier] - TIER_RANK[b.tier];
  if (td !== 0) return td;
  return (b.winRate ?? 0) - (a.winRate ?? 0);
}

interface IndexedAugment {
  aug: AugmentRecommendation;
  /** Lower-cased name fields (zh / en / tags) — matched first. */
  names: string;
  /** Lower-cased description — weaker match. */
  desc: string;
}

type AugmentIndex = Record<RarityFilter, IndexedAugment[]>;

const EMPTY_INDEX: AugmentIndex = { all: [], prismatic: [], gold: [], silver: [] };

function buildIndex(augments: ChampionGuide['augments'] | undefined): AugmentIndex {
  if (!augments) return EMPTY_INDEX;
  const build = (list: AugmentRecommendation[]): IndexedAugment[] =>
    [...list].sort(compareAugments).map((aug) => ({
      aug,
      names: [aug.nameZh, aug.nameEn, ...aug.synergyTags].join('\u0000').toLowerCase(),
      desc: aug.descZh.toLowerCase(),
    }));
  return {
    all: build([...augments.prismatic, ...augments.gold, ...augments.silver]),
    prismatic: build(augments.prismatic),
    gold: build(augments.gold),
    silver: build(augments.silver),
  };
}

/** Split by space, comma, or slash -> enables 3-card compare mode (e.g. "靈光 雙刀 火狐"). */
function tokenize(search: string): string[] {
  return search
    .toLowerCase()
    .split(/[\s,，/、]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function filterAugments(
  index: AugmentIndex,
  tokens: string[],
  rarity: RarityFilter,
  tier: TierFilter,
  perTokenLimit: number,
): AugmentRecommendation[] {
  let pool = index[rarity];

  if (tier !== 'all') {
    pool = pool.filter(({ aug }) =>
      tier === 'B' ? TIER_RANK[aug.tier] <= TIER_RANK.B : aug.tier === tier,
    );
  }

  if (tokens.length === 0) return pool.map((e) => e.aug);

  // Name hits rank above description-only hits; within each group the tier order is kept.
  const rankedHits = (token: string) => {
    const nameHits: AugmentRecommendation[] = [];
    const descHits: AugmentRecommendation[] = [];
    for (const entry of pool) {
      if (entry.names.includes(token)) nameHits.push(entry.aug);
      else if (entry.desc.includes(token)) descHits.push(entry.aug);
    }
    return { nameHits, descHits };
  };

  if (tokens.length >= 2) {
    // Multi-card compare: for EACH keyword take its best matches (name hits preferred),
    // deduplicate, then rank all candidates together.
    const matched = new Map<number, AugmentRecommendation>();
    for (const token of tokens) {
      const { nameHits, descHits } = rankedHits(token);
      for (const h of (nameHits.length > 0 ? nameHits : descHits).slice(0, perTokenLimit)) {
        matched.set(h.augmentId, h);
      }
    }
    return [...matched.values()].sort(compareAugments);
  }

  const { nameHits, descHits } = rankedHits(tokens[0]);
  return [...nameHits, ...descHits];
}

/**
 * Augment list + quick search shared by the full AugmentPanel and the mini sidebar.
 * Sorting and lower-casing happen once per guide; filtering is deferred so typing stays smooth.
 */
export function useAugmentSearch(
  guide: ChampionGuide | null,
  searchText: string,
  rarity: RarityFilter,
  tier: TierFilter = 'all',
  perTokenLimit = 3,
) {
  const index = useMemo(() => buildIndex(guide?.augments), [guide?.augments]);
  const deferredSearch = useDeferredValue(searchText);
  const tokens = useMemo(() => tokenize(deferredSearch), [deferredSearch]);

  const results = useMemo(
    () => filterAugments(index, tokens, rarity, tier, perTokenLimit),
    [index, tokens, rarity, tier, perTokenLimit],
  );

  return {
    /** All augments sorted by tier, then score. */
    sorted: index.all,
    totalCount: index.all.length,
    results,
    isMultiCompare: tokens.length >= 2,
    /** True while the visible results still reflect an older search string. */
    isStale: searchText !== deferredSearch,
  };
}
