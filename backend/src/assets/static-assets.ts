import { CONFIG } from '../config.js';
import type { SqliteCacheStore } from '../cache/sqlite-store.js';
import type {
  AramBalanceModifiers,
  AugmentRarity,
  AugmentStatic,
  ChampionSpellStatic,
  ChampionStatic,
  ItemStatic,
} from '../types/domain.js';

interface StaticBundle {
  version: string;
  patch: string;
  champions: ChampionStatic[];
  items: ItemStatic[];
  augments: AugmentStatic[];
}

function stripRiotTags(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/@[A-Za-z0-9_.*]+@/g, '數值')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeCdragonIconUrl(rawPath: string | undefined): string {
  if (!rawPath) return '';
  const cleaned = rawPath.replace(/^\/+/, '').toLowerCase();
  if (cleaned.startsWith('http://') || cleaned.startsWith('https://')) {
    return rawPath;
  }
  if (cleaned.startsWith('lol-game-data/assets/')) {
    const sub = cleaned.replace(/^lol-game-data\/assets\//, '');
    return `${CONFIG.cdragonBaseUrl}/plugins/rcp-be-lol-game-data/global/default/${sub}`;
  }
  const pngPath = cleaned.replace(/\.tex$/, '.png');
  return `${CONFIG.cdragonBaseUrl}/game/${pngPath}`;
}

function parseAugmentRarity(raw: unknown): AugmentRarity {
  if (raw === 0 || raw === '0') return 'silver';
  if (raw === 1 || raw === '1') return 'gold';
  if (raw === 2 || raw === '2') return 'prismatic';
  const s = String(raw ?? '').toLowerCase();
  if (s.includes('prismatic') || s.includes('prism')) return 'prismatic';
  if (s.includes('gold')) return 'gold';
  return 'silver';
}

function normalizeChampionSlug(ddragonKey: string): string {
  // OP.GG uses lowercase champion key (e.g. monkeyking, leesin, drmundo, ksante, aurelionsol)
  return ddragonKey.toLowerCase().replace(/[^a-z0-9]/g, '');
}

async function fetchJson<T>(url: string, timeoutMs: number = CONFIG.httpTimeoutMs): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'lol-aram-assistant/0.1 (local read-only tool)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} for ${url}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export class StaticAssetManager {
  private version = '';
  private patch = '';
  private championsById = new Map<number, ChampionStatic>();
  private championsByKey = new Map<string, ChampionStatic>();
  private championsBySlug = new Map<string, ChampionStatic>();
  private championsList: ChampionStatic[] = [];
  private itemsById = new Map<number, ItemStatic>();
  private augmentsById = new Map<number, AugmentStatic>();
  private augmentsList: AugmentStatic[] = [];
  private initialized = false;

  constructor(private readonly cache: SqliteCacheStore) {}

  getVersion(): string {
    return this.version;
  }

  getPatch(): string {
    return this.patch;
  }

  async ensureLoaded(forceRefresh = false): Promise<{ version: string; patch: string; fromCache: boolean }> {
    if (this.initialized && !forceRefresh) {
      return { version: this.version, patch: this.patch, fromCache: true };
    }

    // 1. Determine latest Riot Data Dragon version (fallback to cached version if offline)
    let latestVersion: string | null = null;
    try {
      const versions = await fetchJson<string[]>(`${CONFIG.ddragonBaseUrl}/api/versions.json`, 6000);
      if (Array.isArray(versions) && versions.length > 0) {
        latestVersion = versions[0];
      }
    } catch {
      // Offline fallback handled below
    }

    const cached = this.cache.getStaticAsset<StaticBundle>('static_bundle_v1', latestVersion ?? undefined);
    if (!forceRefresh && cached && !cached.isExpired) {
      this.hydrate(cached.data);
      return { version: this.version, patch: this.patch, fromCache: true };
    }

    if (!latestVersion && cached) {
      this.hydrate(cached.data);
      return { version: this.version, patch: this.patch, fromCache: true };
    }

    if (!latestVersion) {
      throw new Error('Unable to reach Riot Data Dragon and no cached static assets exist.');
    }

    const shortPatch = latestVersion.split('.').slice(0, 2).join('.');

    // 2. Fetch Data Dragon zh_TW + en_US champions & items in parallel
    const [champFullZh, champEn, itemsZh, itemsEn, augments] = await Promise.all([
      fetchJson<{ data: Record<string, any> }>(
        `${CONFIG.ddragonBaseUrl}/cdn/${latestVersion}/data/zh_TW/championFull.json`,
        15000,
      ),
      fetchJson<{ data: Record<string, any> }>(
        `${CONFIG.ddragonBaseUrl}/cdn/${latestVersion}/data/en_US/champion.json`,
        12000,
      ),
      fetchJson<{ data: Record<string, any> }>(
        `${CONFIG.ddragonBaseUrl}/cdn/${latestVersion}/data/zh_TW/item.json`,
        12000,
      ),
      fetchJson<{ data: Record<string, any> }>(
        `${CONFIG.ddragonBaseUrl}/cdn/${latestVersion}/data/en_US/item.json`,
        12000,
      ),
      this.fetchCommunityDragonAugments().catch(() => [] as AugmentStatic[]),
    ]);

    const champions: ChampionStatic[] = Object.values(champFullZh.data).map((c: any) => {
      const en = champEn.data[c.id];
      const spellKeys: Array<'Q' | 'W' | 'E' | 'R'> = ['Q', 'W', 'E', 'R'];
      const spells: ChampionSpellStatic[] = (c.spells ?? []).slice(0, 4).map((sp: any, idx: number) => {
        const cds: number[] = Array.isArray(sp.cooldown) ? sp.cooldown : [];
        return {
          key: spellKeys[idx] ?? 'Q',
          id: String(sp.id ?? ''),
          name: String(sp.name ?? ''),
          description: stripRiotTags(String(sp.description ?? '')),
          cooldownBurn: String(sp.cooldownBurn ?? ''),
          maxCooldown: cds.length > 0 ? Math.max(...cds) : 0,
        };
      });

      const aramBalance: AramBalanceModifiers | undefined = undefined;
      return {
        id: Number(c.key),
        key: String(c.id),
        slug: normalizeChampionSlug(String(c.id)),
        nameZh: String(c.name),
        nameEn: String(en?.name ?? c.id),
        titleZh: String(c.title ?? ''),
        tags: Array.isArray(c.tags) ? c.tags : [],
        iconUrl: `${CONFIG.ddragonBaseUrl}/cdn/${latestVersion}/img/champion/${c.id}.png`,
        spells,
        aramBalance,
      };
    });

    const items: ItemStatic[] = Object.entries(itemsZh.data).map(([idStr, item]: [string, any]) => {
      const id = Number(idStr);
      const en = itemsEn.data[idStr];
      const tags: string[] = Array.isArray(item.tags) ? item.tags : [];
      const into: string[] = Array.isArray(item.into) ? item.into : [];
      const goldTotal = Number(item.gold?.total ?? 0);
      return {
        id,
        nameZh: String(item.name ?? ''),
        nameEn: String(en?.name ?? item.name ?? ''),
        plaintext: String(item.plaintext ?? ''),
        description: stripRiotTags(String(item.description ?? '')),
        goldTotal,
        tags,
        iconUrl: `${CONFIG.ddragonBaseUrl}/cdn/${latestVersion}/img/item/${id}.png`,
        isBoots: tags.includes('Boots'),
        isCompleted: goldTotal >= 2000 && into.length === 0,
        maps: (item.maps ?? {}) as Record<string, boolean>,
      };
    });

    const bundle: StaticBundle = {
      version: latestVersion,
      patch: shortPatch,
      champions,
      items,
      augments,
    };

    this.cache.setStaticAsset('static_bundle_v1', latestVersion, bundle, CONFIG.staticAssetTtlMs);
    this.hydrate(bundle);
    return { version: this.version, patch: this.patch, fromCache: false };
  }

  private async fetchCommunityDragonAugments(): Promise<AugmentStatic[]> {
    // Fetch BOTH cherry-augments.json (600+ entries including ARAM: Mayhem IDs)
    // AND cdragon/arena/{locale}.json (rich descriptions) and merge them cleanly.
    const [cherryZh, cherryEn, arenaZh, arenaEn] = await Promise.all([
      fetchJson<any[]>(
        `${CONFIG.cdragonBaseUrl}/plugins/rcp-be-lol-game-data/global/zh_tw/v1/cherry-augments.json`,
        15000,
      ).catch(() => [] as any[]),
      fetchJson<any[]>(
        `${CONFIG.cdragonBaseUrl}/plugins/rcp-be-lol-game-data/global/default/v1/cherry-augments.json`,
        15000,
      ).catch(() => [] as any[]),
      fetchJson<{ augments?: any[] }>(`${CONFIG.cdragonBaseUrl}/cdragon/arena/zh_tw.json`, 15000).catch(
        () => ({ augments: [] }),
      ),
      fetchJson<{ augments?: any[] }>(`${CONFIG.cdragonBaseUrl}/cdragon/arena/en_us.json`, 15000).catch(
        () => ({ augments: [] }),
      ),
    ]);

    const merged = new Map<number, AugmentStatic>();

    // Index arena descriptions by id AND normalized apiName (without ARAM_ prefix)
    const arenaZhById = new Map<number, any>();
    const arenaZhByApi = new Map<string, any>();
    const arenaEnById = new Map<number, any>();
    const arenaEnByApi = new Map<string, any>();

    for (const a of arenaZh.augments ?? []) {
      if (a?.id != null) arenaZhById.set(Number(a.id), a);
      if (a?.apiName) arenaZhByApi.set(String(a.apiName).toLowerCase(), a);
    }
    for (const a of arenaEn.augments ?? []) {
      if (a?.id != null) arenaEnById.set(Number(a.id), a);
      if (a?.apiName) arenaEnByApi.set(String(a.apiName).toLowerCase(), a);
    }

    const cherryEnById = new Map<number, any>();
    for (const item of cherryEn) {
      if (item?.id != null) cherryEnById.set(Number(item.id), item);
    }

    // 1. Ingest all 600+ cherry-augments (covers Arena + ARAM: Mayhem)
    for (const a of cherryZh) {
      if (!a || a.id == null) continue;
      const id = Number(a.id);
      const en = cherryEnById.get(id);
      const apiName = String(a.augmentNameId ?? a.id);
      const strippedApi = apiName.replace(/^aram_/i, '').toLowerCase();

      const richZh = arenaZhById.get(id) ?? arenaZhByApi.get(strippedApi);
      const richEn = arenaEnById.get(id) ?? arenaEnByApi.get(strippedApi);

      const nameZh = String(a.nameTRA || richZh?.name || apiName).trim();
      const nameEn = String(en?.nameTRA || richEn?.name || apiName).trim();
      const descZh = stripRiotTags(String(a.summaryDescription || richZh?.desc || ''));
      const descEn = stripRiotTags(String(en?.summaryDescription || richEn?.desc || ''));
      const rarity = parseAugmentRarity(a.rarity ?? richZh?.rarity);
      const iconUrl = normalizeCdragonIconUrl(
        a.augmentSmallIconPath || a.augmentLargeIconPath || richZh?.iconSmall,
      );

      merged.set(id, {
        id,
        apiName,
        nameZh,
        nameEn,
        descZh,
        descEn,
        rarity,
        iconUrl,
        searchText: `${nameZh} ${nameEn} ${apiName} ${descZh} ${descEn}`.toLowerCase(),
      });
    }

    // 2. Add any remaining arena augments not already in cherry-augments
    for (const a of arenaZh.augments ?? []) {
      if (!a || a.id == null || merged.has(Number(a.id))) continue;
      const id = Number(a.id);
      const en = arenaEnById.get(id);
      const apiName = String(a.apiName ?? id);
      const nameZh = String(a.name ?? apiName).trim();
      const nameEn = String(en?.name ?? apiName).trim();
      const descZh = stripRiotTags(String(a.desc ?? ''));
      const descEn = stripRiotTags(String(en?.desc ?? ''));
      const rarity = parseAugmentRarity(a.rarity);
      const iconUrl = normalizeCdragonIconUrl(a.iconSmall || a.iconLarge);

      merged.set(id, {
        id,
        apiName,
        nameZh,
        nameEn,
        descZh,
        descEn,
        rarity,
        iconUrl,
        searchText: `${nameZh} ${nameEn} ${apiName} ${descZh} ${descEn}`.toLowerCase(),
      });
    }

    return [...merged.values()];
  }

  private hydrate(bundle: StaticBundle): void {
    this.version = bundle.version;
    this.patch = bundle.patch;
    this.championsById.clear();
    this.championsByKey.clear();
    this.championsBySlug.clear();
    this.itemsById.clear();
    this.augmentsById.clear();

    this.championsList = bundle.champions;
    for (const c of bundle.champions) {
      this.championsById.set(c.id, c);
      this.championsByKey.set(c.key.toLowerCase(), c);
      this.championsBySlug.set(c.slug, c);
      // Common aliases
      if (c.key === 'MonkeyKing') {
        this.championsBySlug.set('wukong', c);
      }
    }

    for (const item of bundle.items) {
      this.itemsById.set(item.id, item);
    }

    this.augmentsList = bundle.augments;
    for (const aug of bundle.augments) {
      this.augmentsById.set(aug.id, aug);
    }

    this.initialized = true;
  }

  getAllChampions(): ChampionStatic[] {
    return this.championsList;
  }

  getAllAugments(): AugmentStatic[] {
    return this.augmentsList;
  }

  getChampionById(id: number): ChampionStatic | undefined {
    return this.championsById.get(id);
  }

  findChampion(query: string | number): ChampionStatic | undefined {
    if (typeof query === 'number') {
      return this.championsById.get(query);
    }
    const trimmed = query.trim();
    if (!trimmed) return undefined;

    if (/^\d+$/.test(trimmed)) {
      return this.championsById.get(Number(trimmed));
    }

    const lower = trimmed.toLowerCase();
    const compact = lower.replace(/[^a-z0-9\u4e00-\u9fff]/g, '');

    // 1. Exact key / slug match
    const exact = this.championsByKey.get(lower) ?? this.championsBySlug.get(compact);
    if (exact) return exact;

    // 2. Exact Chinese or English display name match
    for (const c of this.championsList) {
      if (
        c.nameZh.toLowerCase() === lower ||
        c.nameEn.toLowerCase() === lower ||
        c.nameEn.toLowerCase().replace(/[^a-z0-9]/g, '') === compact
      ) {
        return c;
      }
    }

    // 3. Prefix / substring match (Chinese or English)
    return this.championsList.find(
      (c) =>
        c.nameZh.includes(trimmed) ||
        c.nameEn.toLowerCase().includes(lower) ||
        c.slug.includes(compact),
    );
  }

  getItem(id: number): ItemStatic | undefined {
    return this.itemsById.get(id);
  }

  getAugment(id: number): AugmentStatic | undefined {
    return this.augmentsById.get(id);
  }

  findAugmentByName(name: string): AugmentStatic | undefined {
    const q = name.trim().toLowerCase();
    if (!q) return undefined;
    return this.augmentsList.find(
      (a) => a.nameEn.toLowerCase() === q || a.nameZh.toLowerCase() === q || a.apiName.toLowerCase() === q,
    );
  }

  searchAugments(query: string, rarity?: AugmentRarity, limit = 25): AugmentStatic[] {
    const q = query.trim().toLowerCase();
    const tokens = q.split(/\s+/).filter(Boolean);

    const pool = rarity ? this.augmentsList.filter((a) => a.rarity === rarity) : this.augmentsList;
    if (tokens.length === 0) return pool.slice(0, limit);

    const scored: Array<{ aug: AugmentStatic; score: number }> = [];
    for (const aug of pool) {
      const allMatch = tokens.every((t) => aug.searchText.includes(t));
      if (!allMatch) continue;

      let score = 1;
      const nameZhLow = aug.nameZh.toLowerCase();
      const nameEnLow = aug.nameEn.toLowerCase();
      if (nameZhLow === q || nameEnLow === q) score += 100;
      else if (nameZhLow.startsWith(q) || nameEnLow.startsWith(q)) score += 50;
      else if (nameZhLow.includes(q) || nameEnLow.includes(q)) score += 25;

      scored.push({ aug, score });
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map((s) => s.aug);
  }
}
