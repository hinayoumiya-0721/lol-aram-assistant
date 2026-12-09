import { describe, expect, it } from 'vitest';
import { SqliteCacheStore } from '../cache/sqlite-store.js';
import { analyzeEnemyThreats, buildSituationalItems } from '../engine/counter-analyzer.js';
import { parseOpggDataclassText, toOpggMcpChampionName } from '../providers/opgg-mcp.js';
import { parseOpggAugmentsFromHtml, parseOpggBuildFromHtml } from '../providers/opgg-web.js';
import { mapQueueIdToMode } from '../riot/lcu-client.js';
import { parseLiveAllGameData } from '../riot/live-client.js';
import {
  extractLockfilePathsFromRiotInstalls,
  parseLeagueCommandLine,
  parseLockfileContent,
} from '../riot/lockfile.js';
import type { ChampionStatic, ItemStatic } from '../types/domain.js';

describe('LCU & Live Client detection', () => {
  it('parses lockfile format correctly', () => {
    const creds = parseLockfileContent('LeagueClient:12345:54321:secretToken_123:https');
    expect(creds).toEqual({
      pid: 12345,
      port: 54321,
      password: 'secretToken_123',
      protocol: 'https',
      source: 'lockfile',
    });
  });

  it('parses LeagueClientUx.exe command line args correctly', () => {
    const cmd =
      '"D:\\Riot Games\\LeagueClientUx.exe" --remoting-auth-token=AbC_123-xyz --app-port=61234 --region=TW2';
    const creds = parseLeagueCommandLine(cmd, 8888);
    expect(creds).toEqual({
      pid: 8888,
      port: 61234,
      password: 'AbC_123-xyz',
      protocol: 'https',
      source: 'process',
    });
  });

  it('extracts League lockfile paths from RiotClientInstalls.json without spawning processes', () => {
    const sample = JSON.stringify({
      associated_client: {
        'D:/Games/League of Legends/': 'C:/Riot Games/Riot Client/RiotClientServices.exe',
        'C:/Riot Games/VALORANT/live/': 'C:/Riot Games/Riot Client/RiotClientServices.exe',
      },
    });
    const paths = extractLockfilePathsFromRiotInstalls(sample);
    expect(paths).toHaveLength(1);
    expect(paths[0].toLowerCase()).toContain('league of legends');
    expect(paths[0].toLowerCase()).toContain('lockfile');
  });

  it('maps Riot queueIds to ARAM / ARAM: Mayhem / Arena / SR', () => {
    expect(mapQueueIdToMode(450)).toBe('aram');
    expect(mapQueueIdToMode(2400)).toBe('aram-mayhem');
    expect(mapQueueIdToMode(1700)).toBe('arena');
    expect(mapQueueIdToMode(420)).toBe('sr');
    expect(mapQueueIdToMode(99999)).toBe('unknown');
  });

  it('parses Live Client allgamedata and preserves ARAM: Mayhem hint from LCU', () => {
    const parsed = parseLiveAllGameData(
      {
        activePlayer: { riotId: 'Player#TW2', level: 11 },
        gameData: { gameMode: 'ARAM', gameTime: 425.7 },
        allPlayers: [
          {
            riotId: 'Player#TW2',
            championName: '阿璃',
            rawChampionName: 'game_character_displayname_Ahri',
            team: 'ORDER',
            level: 11,
            scores: { kills: 5, deaths: 2, assists: 9 },
            items: [{ itemID: 6655, displayName: '盧登回音', price: 2850, count: 1 }],
          },
          {
            riotId: 'Enemy#TW2',
            championName: '蒙多醫生',
            rawChampionName: 'game_character_displayname_DrMundo',
            team: 'CHAOS',
            level: 11,
            scores: { kills: 3, deaths: 4, assists: 6 },
            items: [{ itemID: 3083, displayName: '好戰者鎧甲', price: 3100, count: 1 }],
          },
        ],
      },
      'aram-mayhem',
    );

    expect(parsed).not.toBeNull();
    expect(parsed!.gameMode).toBe('aram-mayhem');
    expect(parsed!.gameTimeSeconds).toBe(425);
    expect(parsed!.activePlayer?.championSlug).toBe('ahri');
    expect(parsed!.enemies).toHaveLength(1);
    expect(parsed!.enemies[0].championSlug).toBe('drmundo');
    expect(parsed!.enemies[0].items[0].itemID).toBe(3083);
  });
});

describe('OP.GG MCP & Web SSR parsers', () => {
  it('parses OP.GG MCP dataclass payload cleanly', () => {
    const sample = `class LolGetChampionAnalysis: champion,data
class Data: summary,core_items,skill_masteries
class Summary: average_stats
class AverageStats: win_rate,pick_rate,tier
class CoreItems: ids,ids_names,play,win,pick_rate
class SkillMasteries: ids,play,win,pick_rate

LolGetChampionAnalysis("阿璃",Data(Summary(AverageStats(0.52,0.1,2)),CoreItems([6655,4646,4645],["盧登回音","雷霆風暴","黯影之炎"],14508,7213,0.14),SkillMasteries(["Q","W","E"],70556,37106,0.7)))`;

    const parsed = parseOpggDataclassText(sample);
    expect(parsed?.champion).toBe('阿璃');
    expect(parsed?.data?.summary?.average_stats?.win_rate).toBe(0.52);
    expect(parsed?.data?.core_items?.ids).toEqual([6655, 4646, 4645]);
    expect(parsed?.data?.skill_masteries?.ids).toEqual(['Q', 'W', 'E']);
  });

  it('converts champion names to OP.GG MCP UPPER_SNAKE_CASE', () => {
    const mk = { id: 62, key: 'MonkeyKing', slug: 'monkeyking', nameZh: '悟空', nameEn: 'Wukong', titleZh: '', tags: [], iconUrl: '', spells: [] };
    const ls = { id: 64, key: 'LeeSin', slug: 'leesin', nameZh: '李星', nameEn: 'Lee Sin', titleZh: '', tags: [], iconUrl: '', spells: [] };
    expect(toOpggMcpChampionName(mk)).toBe('WUKONG');
    expect(toOpggMcpChampionName(ls)).toBe('LEE_SIN');
  });

  it('extracts ARAM: Mayhem augments from Next.js RSC HTML payload', () => {
    const inner = '6c:["$","$L6d",null,{"data":[{"id":3150,"tier":0,"performance":89.42,"popular":4.11,"name":"升級雷霆風暴","key":"Upgrade_Stormsurge","largeIcon":"https://cdn/1.png","rarity":4,"desc":"<passive>強化</passive>傷害"},{"id":1030,"tier":0,"performance":94.69,"popular":3.25,"name":"靈光一閃","key":"ARAM_Eureka","largeIcon":"https://cdn/2.png","rarity":8,"desc":"獲得技能加速"}]}]';
    const fakeHtml = `<script>self.__next_f.push([1,${JSON.stringify(inner)}])</script>`;

    const augs = parseOpggAugmentsFromHtml(fakeHtml);
    expect(augs).toHaveLength(2);
    expect(augs[0]).toMatchObject({ id: 3150, tier: 'S+', rarity: 'gold', nameZh: '升級雷霆風暴' });
    expect(augs[1]).toMatchObject({ id: 1030, tier: 'S+', rarity: 'prismatic', nameZh: '靈光一閃' });
  });

  it('extracts starter, boots, and core items from OP.GG RSC HTML payload', () => {
    const inner =
      '"starter_items_0",{"metaType":"item","metaId":2031},{"metaType":"item","metaId":3802},"starter_items_1",' +
      '"boots_0",{"metaType":"item","metaId":3020},"boots_1",' +
      '"core_items_0",{"metaType":"item","metaId":6655},{"metaType":"item","metaId":4646},{"metaType":"item","metaId":4645},"core_items_1"';
    const fakeHtml = `<script>self.__next_f.push([1,${JSON.stringify(inner)}])</script>`;

    const build = parseOpggBuildFromHtml(fakeHtml);
    expect(build.starterItemIds).toEqual([2031, 3802]);
    expect(build.bootItemIds).toEqual([3020]);
    expect(build.coreItemIds).toEqual([6655, 4646, 4645]);
  });
});

describe('SQLite Cache & Circuit Breaker', () => {
  it('stores, retrieves, and manages circuit breaker state in SQLite', () => {
    const store = new SqliteCacheStore(':memory:');
    store.setGuide({
      provider: 'opgg_mcp',
      mode: 'aram-mayhem',
      patch: '16.23',
      championId: 103,
      payload: { test: 'ok' },
      ttlMs: 60_000,
    });

    const hit = store.getGuide<{ test: string }>('aram-mayhem', '16.23', 103);
    expect(hit).not.toBeNull();
    expect(hit!.payload.test).toBe('ok');
    expect(hit!.isExpired).toBe(false);

    const tripped = store.recordProviderFailure('opgg_web', 'HTTP 403 Cloudflare', 60_000, true);
    expect(tripped.status).toBe('OPEN');
    expect(store.getProviderHealth('opgg_web').status).toBe('OPEN');

    store.recordProviderSuccess('opgg_web');
    expect(store.getProviderHealth('opgg_web').status).toBe('CLOSED');
    store.close();
  });
});

describe('Live Enemy Counter Analyzer', () => {
  it('highlights anti-heal and anti-tank items when facing high heal + tanky enemies', () => {
    const ahri: ChampionStatic = {
      id: 103, key: 'Ahri', slug: 'ahri', nameZh: '阿璃', nameEn: 'Ahri', titleZh: '', tags: ['Mage', 'Assassin'], iconUrl: '', spells: [],
    };
    const enemies: ChampionStatic[] = [
      { id: 36, key: 'DrMundo', slug: 'drmundo', nameZh: '蒙多醫生', nameEn: 'Dr. Mundo', titleZh: '', tags: ['Fighter', 'Tank'], iconUrl: '', spells: [] },
      { id: 16, key: 'Soraka', slug: 'soraka', nameZh: '索拉卡', nameEn: 'Soraka', titleZh: '', tags: ['Support', 'Mage'], iconUrl: '', spells: [] },
      { id: 111, key: 'Nautilus', slug: 'nautilus', nameZh: '諾提勒斯', nameEn: 'Nautilus', titleZh: '', tags: ['Tank', 'Support'], iconUrl: '', spells: [] },
    ];

    const fakeItems = new Map<number, ItemStatic>([
      [3165, { id: 3165, nameZh: '黑魔禁書', nameEn: 'Morellonomicon', plaintext: '', description: '', goldTotal: 2950, tags: [], iconUrl: '', isBoots: false, isCompleted: true, maps: {} }],
      [3135, { id: 3135, nameZh: '虛空之杖', nameEn: 'Void Staff', plaintext: '', description: '', goldTotal: 3000, tags: [], iconUrl: '', isBoots: false, isCompleted: true, maps: {} }],
      [6653, { id: 6653, nameZh: '黎安卓的折磨', nameEn: 'Liandry', plaintext: '', description: '', goldTotal: 3000, tags: [], iconUrl: '', isBoots: false, isCompleted: true, maps: {} }],
    ]);
    const mockAssets = { getItem: (id: number) => fakeItems.get(id) } as any;

    const threats = analyzeEnemyThreats(enemies, []);
    expect(threats.highHealScore).toBeGreaterThanOrEqual(4);
    expect(threats.highArmorScore).toBeGreaterThanOrEqual(4);

    const situational = buildSituationalItems(ahri, mockAssets, [], threats, [6655, 4646, 4645]);
    const antiHeal = situational.find((i) => i.id === 3165);
    const antiTank = situational.find((i) => i.id === 3135);
    expect(antiHeal?.highlighted).toBe(true);
    expect(antiTank?.highlighted).toBe(true);
  });
});
