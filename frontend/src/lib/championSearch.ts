import type { ChampionSummary } from '../types/api';

/**
 * Ranked champion search over zh / en / slug.
 * Prefix matches rank above substring matches, so "an" finds 安妮 / Annie before Lucian.
 */
export function searchChampions(
  champions: ChampionSummary[],
  rawQuery: string,
  limit: number,
  excludeIds?: ReadonlySet<number>,
): ChampionSummary[] {
  const query = rawQuery.trim();
  if (!query) return [];
  const q = query.toLowerCase();

  const scored: Array<{ c: ChampionSummary; score: number }> = [];
  for (const c of champions) {
    if (excludeIds?.has(c.id)) continue;
    const en = c.nameEn.toLowerCase();
    let score = -1;
    if (c.nameZh === query || en === q || c.slug === q) score = 0;
    else if (c.nameZh.startsWith(query) || en.startsWith(q) || c.slug.startsWith(q)) score = 1;
    else if (c.nameZh.includes(query) || en.includes(q) || c.slug.includes(q)) score = 2;
    else if (c.titleZh?.includes(query)) score = 3;
    if (score >= 0) scored.push({ c, score });
  }
  scored.sort((a, b) => a.score - b.score);
  return scored.slice(0, limit).map((s) => s.c);
}
