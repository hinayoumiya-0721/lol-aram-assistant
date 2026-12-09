import { CONFIG } from '../config.js';
import type { AugmentRarity, ChampionStatic, GameMode, TierGrade } from '../types/domain.js';
import { mapOpggTierNumber } from './opgg-mcp.js';

export class BlockedByWafError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = 'BlockedByWafError';
  }
}

export interface OpggWebAugmentEntry {
  id: number;
  tier: TierGrade;
  rawTier: number;
  rarity: AugmentRarity | null;
  nameZh: string;
  key: string;
  descZh: string;
  performance: number | null;
  popular: number | null;
  iconUrl: string;
}

export interface OpggWebBuildExtracted {
  starterItemIds: number[];
  bootItemIds: number[];
  coreItemIds: number[];
  skillOrder: Array<'Q' | 'W' | 'E' | 'R'>;
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractRscPayload(html: string): string {
  const chunks: string[] = [];
  const regex = /self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    try {
      chunks.push(JSON.parse(`"${match[1]}"`) as string);
    } catch {
      // Skip malformed chunk
    }
  }
  return chunks.join('\n');
}

function extractBalancedJsonObject(source: string, startIdx: number): string | null {
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = startIdx; i < source.length; i++) {
    const ch = source[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;

    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return source.slice(startIdx, i + 1);
    }
  }

  return null;
}

function mapOpggAugmentRarity(raw: unknown): AugmentRarity | null {
  const n = Number(raw);
  if (n === 1) return 'silver';
  if (n === 4) return 'gold';
  if (n === 8) return 'prismatic';
  return null;
}

export function parseOpggAugmentsFromHtml(html: string): OpggWebAugmentEntry[] {
  const rsc = extractRscPayload(html);
  const startIdx = rsc.indexOf('{"data":[{"id":');
  if (startIdx === -1) return [];

  const jsonStr = extractBalancedJsonObject(rsc, startIdx);
  if (!jsonStr) return [];

  let parsed: { data?: any[] };
  try {
    parsed = JSON.parse(jsonStr) as { data?: any[] };
  } catch {
    return [];
  }

  if (!Array.isArray(parsed.data)) return [];

  return parsed.data
    .filter((a) => a && Number.isFinite(Number(a.id)))
    .map((a) => {
      const rawTier = Number(a.tier ?? 5);
      const tier = mapOpggTierNumber(rawTier) ?? 'C';
      return {
        id: Number(a.id),
        tier,
        rawTier,
        rarity: mapOpggAugmentRarity(a.rarity),
        nameZh: String(a.name ?? '').trim(),
        key: String(a.key ?? '').trim(),
        descZh: stripHtmlTags(String(a.desc || a.tooltip || '')),
        performance: Number.isFinite(Number(a.performance)) ? Number(a.performance) : null,
        popular: Number.isFinite(Number(a.popular)) ? Number(a.popular) : null,
        iconUrl: String(a.largeIcon || a.smallIcon || ''),
      };
    });
}

function extractItemIdsInSection(rsc: string, rowMarker: string, nextMarker?: string): number[] {
  const start = rsc.indexOf(rowMarker);
  if (start === -1) return [];
  let end = start + 3500;
  if (nextMarker) {
    const nextIdx = rsc.indexOf(nextMarker, start + rowMarker.length);
    if (nextIdx !== -1 && nextIdx < end) end = nextIdx;
  }
  const slice = rsc.slice(start, end);
  const ids: number[] = [];
  const regex = /"metaType":"item","metaId":(\d+)/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(slice)) !== null) {
    const id = Number(m[1]);
    if (Number.isFinite(id) && id > 0 && !ids.includes(id)) {
      ids.push(id);
    }
  }
  return ids;
}

export function parseOpggBuildFromHtml(html: string): OpggWebBuildExtracted {
  const rsc = extractRscPayload(html);
  const starterItemIds = extractItemIdsInSection(rsc, '"starter_items_0"', '"starter_items_1"');
  const bootItemIds = extractItemIdsInSection(rsc, '"boots_0"', '"boots_1"');
  const coreItemIds = extractItemIdsInSection(rsc, '"core_items_0"', '"core_items_1"');

  const skillOrder: Array<'Q' | 'W' | 'E' | 'R'> = [];
  const skillRegex = /"metaType":"skill","metaId":"[^"]+","extraData":"([QWER])"/g;
  let sm: RegExpExecArray | null;
  while ((sm = skillRegex.exec(rsc)) !== null && skillOrder.length < 3) {
    const key = sm[1] as 'Q' | 'W' | 'E' | 'R';
    if (!skillOrder.includes(key)) skillOrder.push(key);
  }

  return {
    starterItemIds,
    bootItemIds,
    coreItemIds,
    skillOrder,
  };
}

export function getOpggChampionUrl(champ: ChampionStatic, mode: GameMode, subpage: 'build' | 'augments' = 'build'): string {
  const slug = champ.slug;
  if (mode === 'aram-mayhem') {
    return `${CONFIG.opggBaseUrl}/zh-tw/lol/modes/aram-mayhem/${slug}/${subpage}`;
  }
  if (mode === 'aram') {
    return `${CONFIG.opggBaseUrl}/zh-tw/lol/modes/aram/${slug}/build`;
  }
  if (mode === 'arena') {
    return `${CONFIG.opggBaseUrl}/zh-tw/lol/modes/arena/${slug}/build`;
  }
  return `${CONFIG.opggBaseUrl}/zh-tw/lol/champions/${slug}/build`;
}

export class OpggWebProvider {
  private lastRequestAt = 0;

  private async politeThrottle(): Promise<void> {
    const elapsed = Date.now() - this.lastRequestAt;
    if (elapsed < CONFIG.opggMinIntervalMs) {
      await new Promise((resolve) => setTimeout(resolve, CONFIG.opggMinIntervalMs - elapsed));
    }
    this.lastRequestAt = Date.now();
  }

  private async fetchHtml(url: string): Promise<string> {
    await this.politeThrottle();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CONFIG.httpTimeoutMs);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
        redirect: 'follow',
      });

      const text = await res.text();

      // Strictly detect Cloudflare challenge / WAF block — never attempt automated CAPTCHA bypass
      const isCloudflareChallenge =
        res.status === 403 ||
        res.status === 429 ||
        /cf-browser-verification|challenges\.cloudflare\.com|<title>\s*Just a moment/i.test(text);

      if (isCloudflareChallenge) {
        throw new BlockedByWafError(
          `OP.GG Web blocked/rate-limited (HTTP ${res.status}); tripping circuit breaker and falling back.`,
          res.status,
        );
      }

      if (!res.ok) {
        throw new Error(`OP.GG Web HTTP ${res.status} for ${url}`);
      }

      return text;
    } finally {
      clearTimeout(timer);
    }
  }

  async fetchMayhemAugments(champ: ChampionStatic): Promise<OpggWebAugmentEntry[]> {
    const url = getOpggChampionUrl(champ, 'aram-mayhem', 'augments');
    const html = await this.fetchHtml(url);
    return parseOpggAugmentsFromHtml(html);
  }

  async fetchModeBuild(champ: ChampionStatic, mode: GameMode): Promise<OpggWebBuildExtracted> {
    const url = getOpggChampionUrl(champ, mode, 'build');
    const html = await this.fetchHtml(url);
    return parseOpggBuildFromHtml(html);
  }
}
