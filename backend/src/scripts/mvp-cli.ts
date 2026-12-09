import { StaticAssetManager } from '../assets/static-assets.js';
import { SqliteCacheStore } from '../cache/sqlite-store.js';
import { StatsOrchestrator } from '../providers/orchestrator.js';
import { GameStateWatcher } from '../riot/game-watcher.js';
import type {
  AugmentRecommendation,
  ChampionGuide,
  DetectedGameState,
  GameMode,
} from '../types/domain.js';

const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  magenta: '\x1b[35m',
  gray: '\x1b[90m',
};

function parseArgs(argv: string[]) {
  const args: {
    watch: boolean;
    detect: boolean;
    champ?: string;
    mode: GameMode;
    enemies: string[];
    search?: string;
    refresh: boolean;
    json: boolean;
  } = {
    watch: false,
    detect: false,
    mode: 'aram-mayhem',
    enemies: [],
    refresh: false,
    json: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--watch' || a === '-w') args.watch = true;
    else if (a === '--detect' || a === '-d') args.detect = true;
    else if (a === '--refresh') args.refresh = true;
    else if (a === '--json') args.json = true;
    else if ((a === '--champ' || a === '-c') && argv[i + 1]) args.champ = argv[++i];
    else if ((a === '--mode' || a === '-m') && argv[i + 1]) {
      const m = argv[++i].toLowerCase();
      if (m === 'aram' || m === 'aram-mayhem' || m === 'arena' || m === 'sr') {
        args.mode = m;
      }
    } else if ((a === '--enemies' || a === '-e') && argv[i + 1]) {
      args.enemies = argv[++i]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    } else if ((a === '--search' || a === '-s') && argv[i + 1]) {
      args.search = argv[++i];
    }
  }
  return args;
}

function formatModeLabel(mode: GameMode): string {
  switch (mode) {
    case 'aram':
      return '極地大亂鬥 (ARAM)';
    case 'aram-mayhem':
      return '海克斯大亂鬥 (ARAM: Mayhem)';
    case 'arena':
      return '競技場 (Arena)';
    case 'sr':
      return '召喚峽谷 (SR)';
    default:
      return '未判定模式';
  }
}

function formatTier(tier: string): string {
  if (tier === 'S+') return `${C.red}${C.bold}[S+]${C.reset}`;
  if (tier === 'S') return `${C.yellow}${C.bold}[S] ${C.reset}`;
  if (tier === 'A') return `${C.cyan}[A] ${C.reset}`;
  if (tier === 'B') return `${C.green}[B] ${C.reset}`;
  return `${C.gray}[${tier}] ${C.reset}`;
}

function printAugmentBucket(title: string, color: string, list: AugmentRecommendation[], limit = 6): void {
  if (list.length === 0) return;
  console.log(`\n  ${color}${C.bold}${title}${C.reset} ${C.dim}(共 ${list.length} 個，顯示前 ${Math.min(limit, list.length)})${C.reset}`);
  for (const aug of list.slice(0, limit)) {
    const score = aug.winRate != null ? `${C.dim}效能 ${aug.winRate.toFixed(1)}${C.reset}` : '';
    const tags = aug.synergyTags.length > 0 ? ` ${C.cyan}[${aug.synergyTags.join(' / ')}]${C.reset}` : '';
    console.log(`    ${formatTier(aug.tier)} ${C.bold}${aug.nameZh}${C.reset} ${C.dim}(${aug.nameEn})${C.reset} ${score}${tags}`);
  }
}

function printGuide(guide: ChampionGuide, augmentSearch?: string): void {
  const cacheBadge = guide.fromCache
    ? `${C.green}CACHE HIT${guide.stale ? ' (STALE)' : ''}${C.reset}`
    : `${C.yellow}LIVE FETCH${C.reset}`;

  console.log('\n' + '═'.repeat(76));
  console.log(
    `${C.bold}${C.cyan}${guide.champion.nameZh} (${guide.champion.nameEn})${C.reset}  │  ` +
      `${formatModeLabel(guide.mode)}  │  Patch ${guide.patch}  │  ${cacheBadge} (${guide.provider})`,
  );
  if (guide.build.winRate != null || guide.build.tier) {
    console.log(
      `${C.dim}勝率:${C.reset} ${C.bold}${guide.build.winRate ?? '-'}%${C.reset}  ` +
        `${C.dim}登場率:${C.reset} ${guide.build.pickRate ?? '-'}%  ` +
        `${C.dim}梯度:${C.reset} ${guide.build.tier ?? '-'}  ` +
        `${C.dim}原站:${C.reset} ${guide.sourceUrl}`,
    );
  }
  if (guide.providerNote) {
    console.log(`${C.yellow}ℹ 來源狀態：${guide.providerNote}${C.reset}`);
  }
  console.log('═'.repeat(76));

  // Panel 1: Matchup (3-second scan)
  console.log(`\n${C.bold}[1] 對局應對重點 (3 秒速讀)${C.reset}`);
  for (const b of guide.matchup.bullets) {
    console.log(`  • ${b}`);
  }
  if (guide.matchup.keyAbilitiesToWatch.length > 0) {
    console.log(`  ${C.red}${C.bold}關鍵防範技能：${C.reset}`);
    for (const sk of guide.matchup.keyAbilitiesToWatch) {
      console.log(`    ⚠ ${C.bold}${sk.championNameZh} [${sk.key}] ${sk.name}${C.reset} (CD ${sk.cooldown}) — ${sk.threatNote}`);
    }
  }

  // Panel 2: Build + Highlighted Situational Counters
  console.log(`\n${C.bold}[2] 推薦出裝與點法${C.reset}`);
  console.log(`  ${C.dim}技能主副：${C.reset}${C.bold}${guide.build.skillOrder.join(' > ')}${C.reset}`);
  console.log(
    `  ${C.dim}起手裝備：${C.reset}${guide.build.starterItems.map((i) => i.nameZh).join(' + ') || '-'}`,
  );
  console.log(
    `  ${C.dim}推薦鞋子：${C.reset}${guide.build.boots.map((i) => i.nameZh).join(' / ') || '-'}`,
  );
  console.log(
    `  ${C.dim}核心三件：${C.reset}${C.bold}${C.cyan}${guide.build.coreItems.map((i) => i.nameZh).join(' → ') || '-'}${C.reset}`,
  );
  console.log(`  ${C.dim}情境反制裝：${C.reset}`);
  for (const sit of guide.build.situationalItems) {
    if (sit.highlighted) {
      console.log(`    ${C.green}${C.bold}★ [推薦反制] ${sit.nameZh}${C.reset} — ${C.green}${sit.highlightReason}${C.reset}`);
    } else {
      console.log(`    • ${sit.nameZh} ${C.dim}— ${sit.defaultNote}${C.reset}`);
    }
  }

  // Panel 3: Augments (Silver / Gold / Prismatic) + Quick Search
  const totalAugs =
    guide.augments.silver.length + guide.augments.gold.length + guide.augments.prismatic.length;
  if (totalAugs > 0) {
    console.log(`\n${C.bold}[3] 海克斯增幅裝置推薦 (共 ${totalAugs} 項)${C.reset}`);

    if (augmentSearch) {
      const q = augmentSearch.trim().toLowerCase();
      const all = [...guide.augments.prismatic, ...guide.augments.gold, ...guide.augments.silver];
      const hits = all.filter(
        (a) =>
          a.nameZh.toLowerCase().includes(q) ||
          a.nameEn.toLowerCase().includes(q) ||
          a.descZh.toLowerCase().includes(q),
      );
      console.log(`  ${C.magenta}🔍 關鍵字篩選「${augmentSearch}」命中 ${hits.length} 項：${C.reset}`);
      for (const hit of hits.slice(0, 10)) {
        const rarityBadge =
          hit.rarity === 'prismatic'
            ? `${C.magenta}[稜鏡]${C.reset}`
            : hit.rarity === 'gold'
              ? `${C.yellow}[金色]${C.reset}`
              : `${C.gray}[銀色]${C.reset}`;
        console.log(
          `    ${rarityBadge} ${formatTier(hit.tier)} ${C.bold}${hit.nameZh}${C.reset} (${hit.nameEn})` +
            (hit.winRate != null ? ` — 效能 ${hit.winRate.toFixed(1)}` : ''),
        );
        if (hit.descZh) console.log(`      ${C.dim}${hit.descZh.slice(0, 110)}${C.reset}`);
      }
    } else {
      printAugmentBucket('◆ 稜鏡階級 (Prismatic)', C.magenta, guide.augments.prismatic, 5);
      printAugmentBucket('◆ 金色階級 (Gold)', C.yellow, guide.augments.gold, 5);
      printAugmentBucket('◆ 銀色階級 (Silver)', C.gray, guide.augments.silver, 5);
    }
  }

  console.log('');
}

function printGameState(state: DetectedGameState, assets: StaticAssetManager): void {
  console.log(
    `\n${C.bold}${C.cyan}📡 對局偵測狀態${C.reset} │ 來源: ${state.source} │ 階段: ${C.bold}${state.phase}${C.reset} │ ` +
      `模式: ${formatModeLabel(state.mode)}${state.queueId ? ` (queueId=${state.queueId})` : ''}`,
  );
  if (state.myChampionNameZh) {
    console.log(`  我方英雄：${C.bold}${state.myChampionNameZh}${C.reset}`);
  }
  if (state.benchChampionIds.length > 0) {
    const benchNames = state.benchChampionIds
      .map((id) => assets.getChampionById(id)?.nameZh ?? `#${id}`)
      .join('、');
    console.log(`  ARAM 備用席：${benchNames}`);
  }
  if (state.liveEnemies.length > 0) {
    const enemyLine = state.liveEnemies
      .map((e) => `${e.championNameZh ?? e.championName}(${e.items.length}裝)`)
      .join('、');
    console.log(`  敵方即時陣容：${enemyLine}`);
  } else if (state.enemySelect.some((e) => e.championId > 0)) {
    const enemyLine = state.enemySelect
      .filter((e) => e.championId > 0)
      .map((e) => e.championNameZh ?? `#${e.championId}`)
      .join('、');
    console.log(`  敵方已選英雄：${enemyLine}`);
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const cache = new SqliteCacheStore();
  const assets = new StaticAssetManager(cache);
  const orchestrator = new StatsOrchestrator(assets, cache);

  const t0 = Date.now();
  const assetMeta = await assets.ensureLoaded();
  if (!args.json) {
    console.log(
      `${C.dim}✓ 靜態資源就緒：Patch ${assetMeta.version}（${assets.getAllChampions().length} 英雄 / ${assets.getAllAugments().length} 海克斯，${assetMeta.fromCache ? 'SQLite 快取' : '遠端同步'}，${Date.now() - t0}ms）${C.reset}`,
    );
  }

  // Mode 1: Manual champion query (for offline / no-game testing)
  if (args.champ) {
    const champ = assets.findChampion(args.champ);
    if (!champ) {
      console.error(`找不到英雄「${args.champ}」，請輸入中文名或英文名（例如：阿璃 / Ahri / Lee Sin）`);
      cache.close();
      process.exit(1);
    }

    const enemyIds: number[] = [];
    for (const eName of args.enemies) {
      const ec = assets.findChampion(eName);
      if (ec) enemyIds.push(ec.id);
    }

    const qStart = Date.now();
    const guide = await orchestrator.getGuide({
      champion: champ,
      mode: args.mode,
      enemyChampionIds: enemyIds,
      forceRefresh: args.refresh,
    });

    if (args.json) {
      console.log(JSON.stringify(guide, null, 2));
    } else {
      printGuide(guide, args.search);
      console.log(`${C.dim}⏱ 查詢耗時：${Date.now() - qStart}ms | 快取紀錄總數：${cache.getSummary().guideCount}${C.reset}`);
    }
    cache.close();
    return;
  }

  // Mode 2: Live continuous watch (LCU + Live Client Data API)
  const watcher = new GameStateWatcher(assets);

  const handleState = async (state: DetectedGameState) => {
    printGameState(state, assets);
    if (state.myChampionId) {
      const champ = assets.getChampionById(state.myChampionId);
      if (champ) {
        const enemyIds =
          state.liveEnemies.length > 0
            ? state.liveEnemies.map((e) => e.championId ?? 0).filter((id) => id > 0)
            : state.enemySelect.map((e) => e.championId).filter((id) => id > 0);
        const guide = await orchestrator.getGuide({
          champion: champ,
          mode: state.mode === 'unknown' ? args.mode : state.mode,
          enemyChampionIds: enemyIds,
          liveEnemies: state.liveEnemies,
        });
        printGuide(guide, args.search);
      }
    } else if (state.source === 'none') {
      console.log(
        `${C.dim}提示：目前未偵測到進行中的《英雄聯盟》客戶端或對局。可用手動測試模式：npm run mvp -- --champ 阿璃 --mode aram-mayhem${C.reset}`,
      );
    }
  };

  if (args.watch) {
    console.log(`${C.green}▶ 啟動即時對局監聽（LCU + Live Client 127.0.0.1:2999），按 Ctrl+C 結束...${C.reset}`);
    watcher.on('state', (st: DetectedGameState) => {
      void handleState(st);
    });
    watcher.start();
    process.on('SIGINT', () => {
      watcher.stop();
      cache.close();
      process.exit(0);
    });
    return;
  }

  // Default / --detect: single poll
  const state = await watcher.pollOnce();
  await handleState(state);
  cache.close();
}

main().catch((err) => {
  console.error('MVP CLI Error:', err);
  process.exit(1);
});
