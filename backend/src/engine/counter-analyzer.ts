import type { StaticAssetManager } from '../assets/static-assets.js';
import type {
  AugmentRecommendation,
  AugmentRarity,
  ChampionGuide,
  ChampionStatic,
  EnemyThreatAnalysis,
  ItemRef,
  KeyAbilityWatch,
  LivePlayerState,
  MatchupAdvice,
  SituationalCategory,
  SituationalItemRec,
  TierGrade,
} from '../types/domain.js';

const HIGH_HEAL_CHAMPS = new Set([
  'drmundo',
  'soraka',
  'aatrox',
  'vladimir',
  'briar',
  'warwick',
  'swain',
  'sylas',
  'yuumi',
  'zac',
  'kayn',
  'samira',
  'nilah',
  'illaoi',
  'darius',
  'hecarim',
  'milio',
  'sona',
  'nami',
  'fiora',
  'olaf',
  'maokai',
  'volibear',
  'belveth',
  'irelia',
  'taric',
]);

const HEAVY_CC_CHAMPS = new Set([
  'morgana',
  'lux',
  'nautilus',
  'blitzcrank',
  'thresh',
  'leona',
  'malzahar',
  'amumu',
  'lissandra',
  'veigar',
  'maokai',
  'ashe',
  'varus',
  'annie',
  'sejuani',
  'alistar',
  'braum',
  'neeko',
  'seraphine',
  'rell',
  'skarner',
  'tf',
  'twistedfate',
  'galio',
  'kennen',
  'fiddlesticks',
]);

const TANK_CHAMPS = new Set([
  'ornn',
  'sion',
  'chogath',
  'drmundo',
  'malphite',
  'rammus',
  'tahmkench',
  'shen',
  'sejuani',
  'amumu',
  'maokai',
  'leona',
  'nautilus',
  'alistar',
  'braum',
  'ksante',
  'zac',
  'skarner',
  'poppy',
  'galio',
  'rell',
  'blitzcrank',
  'thresh',
  'taric',
  'volibear',
]);

const HEAL_ITEM_IDS = new Set([
  3072, // Bloodthirster
  3153, // Blade of the Ruined King
  3065, // Spirit Visage
  6617, // Moonstone Renewer
  6610, // Sundered Sky
  6333, // Death's Dance
  4633, // Riftmaker
  3083, // Warmog's Armor
  3074, // Ravenous Hydra
  3139, // Mercurial Scimitar
]);

const ARMOR_ITEM_IDS = new Set([
  3075, // Thornmail
  3110, // Frozen Heart
  3143, // Randuin's Omen
  6665, // Jak'Sho
  3068, // Sunfire Aegis
  3742, // Dead Man's Plate
  3047, // Plated Steelcaps
  6333, // Death's Dance
  3157, // Zhonya's
  2502, // Unending Despair
]);

const HP_ITEM_IDS = new Set([
  3084, // Heartsteel
  3083, // Warmog's
  3748, // Titanic Hydra
  3053, // Sterak's
  3071, // Black Cleaver
  6665, // Jak'Sho
  2504, // Kaenic Rookern
  3119, // Fimbulwinter
]);

type DamageProfile = 'ap' | 'ad-marksman' | 'ad-fighter' | 'ad-assassin' | 'tank' | 'support';

export function inferChampionProfile(champ: ChampionStatic): DamageProfile {
  const tags = champ.tags;
  if (tags.includes('Marksman')) return 'ad-marksman';
  if (tags.includes('Tank') && !tags.includes('Fighter') && !tags.includes('Mage')) return 'tank';
  if (tags[0] === 'Tank') return 'tank';
  if (tags.includes('Mage')) return 'ap';
  if (tags.includes('Assassin') && !tags.includes('Mage')) return 'ad-assassin';
  if (tags.includes('Fighter')) return 'ad-fighter';
  if (tags.includes('Support')) return 'support';
  return 'ap';
}

interface SituationalTemplate {
  itemId: number;
  category: SituationalCategory;
  defaultNote: string;
}

const SITUATIONAL_BY_PROFILE: Record<DamageProfile, SituationalTemplate[]> = {
  ap: [
    { itemId: 3165, category: 'anti-heal', defaultNote: '敵方高回復時優先出重創' },
    { itemId: 3135, category: 'anti-armor', defaultNote: '敵方前排疊魔防時必出穿透' },
    { itemId: 6653, category: 'anti-hp', defaultNote: '敵方多高血量坦克時出燃燒' },
    { itemId: 3157, category: 'anti-burst', defaultNote: '防敵方刺客／高物傷開戰' },
    { itemId: 3102, category: 'anti-cc', defaultNote: '抵擋關鍵強開／高 AP 爆發' },
  ],
  'ad-marksman': [
    { itemId: 3033, category: 'anti-heal', defaultNote: '敵方高回血時出暴擊重創穿透' },
    { itemId: 3036, category: 'anti-armor', defaultNote: '敵方高護甲坦克時出百分比穿透' },
    { itemId: 3153, category: 'anti-hp', defaultNote: '切敵方高血量前排' },
    { itemId: 3139, category: 'anti-cc', defaultNote: '解除敵方必中硬控／壓制' },
    { itemId: 3156, category: 'anti-ap', defaultNote: '防敵方高 AP 爆發秒殺' },
    { itemId: 3026, category: 'anti-burst', defaultNote: '後期團戰防刺客秒殺' },
  ],
  'ad-fighter': [
    { itemId: 6609, category: 'anti-heal', defaultNote: '敵方高回血陣容補重創' },
    { itemId: 3071, category: 'anti-armor', defaultNote: '幫團隊削弱敵方坦克護甲' },
    { itemId: 3156, category: 'anti-ap', defaultNote: '對抗多 AP 陣容必出魔防盾' },
    { itemId: 6333, category: 'anti-ad', defaultNote: '對抗高物傷爆發進場續戰' },
    { itemId: 3139, category: 'anti-cc', defaultNote: '敵方硬控極多時解控進場' },
  ],
  'ad-assassin': [
    { itemId: 6609, category: 'anti-heal', defaultNote: '敵方高回血時補重創' },
    { itemId: 6694, category: 'anti-armor', defaultNote: '敵方疊護甲時補百分比穿透' },
    { itemId: 3814, category: 'anti-cc', defaultNote: '法術護盾防進場被秒控' },
    { itemId: 3156, category: 'anti-ap', defaultNote: '敵方高 AP 爆發時補魔盾' },
    { itemId: 3026, category: 'anti-burst', defaultNote: '進場換血後保命容錯' },
  ],
  tank: [
    { itemId: 3075, category: 'anti-heal', defaultNote: '反傷＋重創克制敵方回血與射手' },
    { itemId: 2504, category: 'anti-ap', defaultNote: '敵方高 AP／消耗法師時首選魔防' },
    { itemId: 4401, category: 'anti-ap', defaultNote: '對抗持續法傷與高跑速拉扯' },
    { itemId: 3110, category: 'anti-ad', defaultNote: '降攻速克制多普攻射手陣容' },
    { itemId: 3143, category: 'anti-ad', defaultNote: '對抗暴擊射手大幅減傷' },
  ],
  support: [
    { itemId: 3165, category: 'anti-heal', defaultNote: '幫全隊掛上群體重創效果' },
    { itemId: 3222, category: 'anti-cc', defaultNote: '幫隊友秒解關鍵硬控技能' },
    { itemId: 3190, category: 'anti-burst', defaultNote: '團戰群體護盾防爆發進場' },
    { itemId: 3102, category: 'anti-ap', defaultNote: '防敵方遠程先手控制' },
  ],
};

export function analyzeEnemyThreats(
  enemyChamps: ChampionStatic[],
  liveEnemies: LivePlayerState[] = [],
): EnemyThreatAnalysis {
  const healNames: string[] = [];
  const tankNames: string[] = [];
  const ccNames: string[] = [];
  let apCount = 0;
  let adCount = 0;
  let healItems = 0;
  let armorItems = 0;
  let hpItems = 0;

  for (const c of enemyChamps) {
    if (HIGH_HEAL_CHAMPS.has(c.slug)) healNames.push(c.nameZh);
    if (TANK_CHAMPS.has(c.slug) || c.tags.includes('Tank')) tankNames.push(c.nameZh);
    if (HEAVY_CC_CHAMPS.has(c.slug)) ccNames.push(c.nameZh);
    if (c.tags.includes('Mage')) apCount++;
    if (c.tags.includes('Marksman') || c.tags.includes('Fighter') || (c.tags.includes('Assassin') && !c.tags.includes('Mage'))) {
      adCount++;
    }
  }

  for (const p of liveEnemies) {
    for (const item of p.items) {
      if (HEAL_ITEM_IDS.has(item.itemID)) healItems++;
      if (ARMOR_ITEM_IDS.has(item.itemID)) armorItems++;
      if (HP_ITEM_IDS.has(item.itemID)) hpItems++;
    }
  }

  const highHealScore = healNames.length * 2 + healItems;
  const highArmorScore = tankNames.length * 2 + armorItems;
  const highHpScore = tankNames.length * 2 + hpItems;
  const highApScore = apCount * 2;
  const highAdScore = adCount * 2;
  const heavyCcScore = ccNames.length * 2;

  const alerts: string[] = [];
  if (highHealScore >= 2) {
    const who = healNames.slice(0, 2).join('/');
    alerts.push(`敵方高回復${who ? `（${who}）` : ''} → 優先補重創`);
  }
  if (highApScore >= 6) {
    alerts.push(`高魔攻陣容（${apCount} 法傷）→ 優先魔防／女妖`);
  }
  if (highAdScore >= 6) {
    alerts.push(`高物攻陣容（${adCount} 物傷）→ 護甲／沙漏收益極高`);
  }
  if (highArmorScore >= 4 || highHpScore >= 4) {
    const who = tankNames.slice(0, 2).join('/');
    alerts.push(`敵方坦度高${who ? `（${who}）` : ''} → 提前補穿透／百分比傷害`);
  }
  if (heavyCcScore >= 4) {
    const who = ccNames.slice(0, 2).join('/');
    alerts.push(`強開硬控多${who ? `（${who}）` : ''} → 注意站位／水銀／淨化`);
  }

  return {
    enemyCount: enemyChamps.length,
    highHealScore,
    highArmorScore,
    highApScore,
    highAdScore,
    highHpScore,
    heavyCcScore,
    alerts,
  };
}

export function buildSituationalItems(
  champ: ChampionStatic,
  assets: StaticAssetManager,
  opggExtraIds: Array<{ id: number; pickRate?: number | null; winRate?: number | null }>,
  threats?: EnemyThreatAnalysis,
  coreIds: number[] = [],
): SituationalItemRec[] {
  const profile = inferChampionProfile(champ);
  const templates = SITUATIONAL_BY_PROFILE[profile];
  const coreSet = new Set(coreIds);
  const seen = new Set<number>();
  const result: SituationalItemRec[] = [];

  const evaluateHighlight = (cat: SituationalCategory): { highlighted: boolean; reason?: string } => {
    if (!threats || threats.enemyCount === 0) return { highlighted: false };
    if (cat === 'anti-heal' && threats.highHealScore >= 2) {
      return { highlighted: true, reason: '敵方高回復／吸血，強烈建議補重創' };
    }
    if (cat === 'anti-armor' && threats.highArmorScore >= 4) {
      return { highlighted: true, reason: '敵方前排／護甲偏高，優先補穿透' };
    }
    if (cat === 'anti-hp' && threats.highHpScore >= 4) {
      return { highlighted: true, reason: '敵方多高血量坦克，百分比傷害收益高' };
    }
    if (cat === 'anti-ap' && threats.highApScore >= 6) {
      return { highlighted: true, reason: '敵方多 AP 魔傷，補魔防大幅提升容錯' };
    }
    if ((cat === 'anti-ad' || cat === 'anti-burst') && threats.highAdScore >= 6) {
      return { highlighted: true, reason: '敵方高物傷／爆發，保命護甲效益高' };
    }
    if (cat === 'anti-cc' && threats.heavyCcScore >= 4) {
      return { highlighted: true, reason: '敵方硬控極多，建議提早出解控／護盾' };
    }
    return { highlighted: false };
  };

  for (const tpl of templates) {
    if (coreSet.has(tpl.itemId) || seen.has(tpl.itemId)) continue;
    const item = assets.getItem(tpl.itemId);
    if (!item) continue;
    seen.add(tpl.itemId);
    const hl = evaluateHighlight(tpl.category);
    const opggMeta = opggExtraIds.find((x) => x.id === tpl.itemId);
    result.push({
      id: item.id,
      nameZh: item.nameZh,
      nameEn: item.nameEn,
      iconUrl: item.iconUrl,
      goldTotal: item.goldTotal,
      pickRate: opggMeta?.pickRate ?? null,
      winRate: opggMeta?.winRate ?? null,
      category: tpl.category,
      defaultNote: tpl.defaultNote,
      highlighted: hl.highlighted,
      highlightReason: hl.reason,
    });
  }

  // Also include OP.GG popular 4th/5th items if not already listed
  for (const extra of opggExtraIds) {
    if (coreSet.has(extra.id) || seen.has(extra.id)) continue;
    const item = assets.getItem(extra.id);
    if (!item) continue;
    seen.add(extra.id);
    result.push({
      id: item.id,
      nameZh: item.nameZh,
      nameEn: item.nameEn,
      iconUrl: item.iconUrl,
      goldTotal: item.goldTotal,
      pickRate: extra.pickRate ?? null,
      winRate: extra.winRate ?? null,
      category: 'utility',
      defaultNote: 'OP.GG 高勝率延伸裝備',
      highlighted: false,
    });
  }

  // Highlighted counter items first!
  result.sort((a, b) => Number(b.highlighted) - Number(a.highlighted));
  return result.slice(0, 6);
}

const CC_KEYWORDS: Array<{ pattern: RegExp; label: string; score: number }> = [
  { pattern: /壓制|無法解除/i, label: '壓制硬控（務必留距離或水銀）', score: 10 },
  { pattern: /拉向|鉤住|拖曳/i, label: '強開鉤抓（躲小兵後防被秒）', score: 9 },
  { pattern: /擊飛|撞飛|拋向空中/i, label: '範圍擊飛（不可韌性減免）', score: 8 },
  { pattern: /魅惑|嘲諷|使[^。，]{0,8}恐懼|恐懼敵/i, label: '強制位移控制（交閃／躲先手）', score: 8 },
  { pattern: /暈眩|昏迷/i, label: '關鍵暈眩（注意冷卻空窗）', score: 7 },
  { pattern: /禁錮|定身/i, label: '定身先手（防連鎖控制）', score: 6 },
];

export function extractKeyAbilitiesToWatch(enemyChamps: ChampionStatic[]): KeyAbilityWatch[] {
  const candidates: Array<KeyAbilityWatch & { score: number }> = [];

  for (const enemy of enemyChamps) {
    for (const sp of enemy.spells) {
      for (const kw of CC_KEYWORDS) {
        if (kw.pattern.test(sp.description)) {
          const isUlt = sp.key === 'R';
          candidates.push({
            championNameZh: enemy.nameZh,
            key: sp.key,
            name: sp.name,
            cooldown: sp.cooldownBurn ? `${sp.cooldownBurn.split('/')[0]}s` : '-',
            threatNote: kw.label,
            score: kw.score + (isUlt ? 2 : 0),
          });
          break;
        }
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  // Deduplicate by enemy champion so we highlight diverse threats (max 4 skills)
  const picked: KeyAbilityWatch[] = [];
  const perChamp = new Map<string, number>();
  for (const c of candidates) {
    const count = perChamp.get(c.championNameZh) ?? 0;
    if (count >= 1 && picked.length < 3) continue;
    if (count >= 2) continue;
    perChamp.set(c.championNameZh, count + 1);
    picked.push({
      championNameZh: c.championNameZh,
      key: c.key,
      name: c.name,
      cooldown: c.cooldown,
      threatNote: c.threatNote,
    });
    if (picked.length >= 4) break;
  }

  return picked;
}

export function buildMatchupAdvice(
  myChamp: ChampionStatic,
  enemyChamps: ChampionStatic[],
  threats: EnemyThreatAnalysis,
  winRate: number | null,
): MatchupAdvice {
  const keyAbilitiesToWatch = extractKeyAbilitiesToWatch(enemyChamps);
  const profile = inferChampionProfile(myChamp);
  const bullets: string[] = [];

  // Bullet 1: Highest-priority threat from live enemy team
  if (threats.alerts.length > 0) {
    bullets.push(threats.alerts[0]);
  } else if (enemyChamps.length === 0) {
    bullets.push('選角階段敵方陣容尚未公開，進入載入後將自動切換反制建議');
  }

  // Bullet 2: Role-specific ARAM / Mayhem execution reminder
  switch (profile) {
    case 'ap':
      bullets.push('技能空窗拉開距離，優先清線拿推線權並針對敵方後排消耗');
      break;
    case 'ad-marksman':
      bullets.push('團戰盯緊敵方關鍵開戰技交出後再前壓輸出，先打最近前排');
      break;
    case 'ad-assassin':
      bullets.push('等敵方硬控與虛弱交完再雪球進場收割，切忌第一時間正面硬衝');
      break;
    case 'ad-fighter':
      bullets.push('利用雪球與草叢視野切入側翼，注意別與隊友脫節被集火');
      break;
    case 'tank':
      bullets.push('盯緊隊友距離再開戰，血量見底時適時送塔或換血回補裝備');
      break;
    case 'support':
      bullets.push('核心護盾／控制留給突進刺客，隨時幫我方主力輸出拉扯空間');
      break;
  }

  // Bullet 3: Second threat alert or key ability cooldown tip
  if (threats.alerts.length > 1) {
    bullets.push(threats.alerts[1]);
  } else if (keyAbilitiesToWatch.length > 0) {
    const top = keyAbilitiesToWatch[0];
    bullets.push(`重點盯防 ${top.championNameZh} ${top.key}（${top.name}，CD ${top.cooldown}），空窗期反打`);
  } else {
    bullets.push('ARAM 經濟節奏快，身上超過 2500 金幣時找時機換血回補關鍵大裝');
  }

  return {
    winRate,
    keyAbilitiesToWatch,
    bullets: bullets.slice(0, 3),
  };
}

export function inferAugmentSynergyTags(descZh: string, nameZh: string): string[] {
  const text = `${nameZh} ${descZh}`;
  const tags: string[] = [];
  if (/技能加速|冷卻時間|重置/i.test(text)) tags.push('技能急速');
  if (/暴擊/i.test(text)) tags.push('暴擊協同');
  if (/魔法傷害|魔攻|AP/i.test(text)) tags.push('法傷爆發');
  if (/物理傷害|物攻|穿甲/i.test(text)) tags.push('物攻強化');
  if (/命中效果|攻速|普攻/i.test(text)) tags.push('普攻命中');
  if (/治療|護盾|全能吸血|生命回復/i.test(text)) tags.push('續戰治療');
  if (/硬控場|暈眩|擊飛|禁錮|緩速/i.test(text)) tags.push('控制聯動');
  if (/最大生命|雙防|物理防禦|魔法防禦|減傷/i.test(text)) tags.push('坦度生存');
  if (/跑速|衝刺|閃現|位移/i.test(text)) tags.push('機動拉扯');
  if (/金錢|升級|道具/i.test(text)) tags.push('經濟／裝備流');
  return tags.slice(0, 3);
}

/**
 * 100% offline fallback augment ranker using CommunityDragon metadata + champion role tags.
 */
export function buildOfflineFallbackAugments(
  champ: ChampionStatic,
  assets: StaticAssetManager,
): {
  silver: AugmentRecommendation[];
  gold: AugmentRecommendation[];
  prismatic: AugmentRecommendation[];
} {
  const profile = inferChampionProfile(champ);
  const preferredKeywords: Record<DamageProfile, RegExp[]> = {
    ap: [/魔攻|魔法傷害/i, /技能加速|冷卻/i, /技能可以暴擊|暴擊/i, /法力/i],
    'ad-marksman': [/攻速|普攻|命中/i, /暴擊/i, /射程|攻擊距離/i, /物攻/i],
    'ad-fighter': [/生命|治療|護盾/i, /技能加速|冷卻/i, /物攻|全能吸血/i, /韌性|跑速/i],
    'ad-assassin': [/物攻|穿甲|物理傷害/i, /技能加速|冷卻/i, /衝刺|跑速|隱形/i, /斬殺/i],
    tank: [/最大生命|物理防禦|魔法防禦/i, /硬控場|暈眩|禁錮/i, /治療|護盾/i, /燃燒/i],
    support: [/治療|護盾/i, /技能加速|冷卻/i, /友方|隊友/i, /硬控場/i],
  };

  const patterns = preferredKeywords[profile];
  const grouped: Record<AugmentRarity, Array<{ rec: AugmentRecommendation; score: number }>> = {
    silver: [],
    gold: [],
    prismatic: [],
  };

  for (const aug of assets.getAllAugments()) {
    // Prefer ARAM augments or described Arena augments
    const text = `${aug.nameZh} ${aug.descZh} ${aug.descEn}`;
    let score = aug.apiName.startsWith('ARAM_') ? 2 : 0;
    for (const p of patterns) {
      if (p.test(text)) score += 3;
    }
    if (!aug.descZh && score < 2) continue;

    let tier: TierGrade = 'B';
    if (score >= 8) tier = 'S';
    else if (score >= 5) tier = 'A';

    grouped[aug.rarity].push({
      score,
      rec: {
        augmentId: aug.id,
        nameZh: aug.nameZh,
        nameEn: aug.nameEn,
        descZh: aug.descZh || '（離線基本圖鑑資料）',
        rarity: aug.rarity,
        tier,
        winRate: null,
        pickRate: null,
        synergyTags: inferAugmentSynergyTags(aug.descZh, aug.nameZh),
        iconUrl: aug.iconUrl,
        source: 'tag-engine',
      },
    });
  }

  const top = (arr: Array<{ rec: AugmentRecommendation; score: number }>) =>
    arr
      .sort((a, b) => b.score - a.score)
      .slice(0, 15)
      .map((x) => x.rec);

  return {
    silver: top(grouped.silver),
    gold: top(grouped.gold),
    prismatic: top(grouped.prismatic),
  };
}

/**
 * Applies live enemy composition & purchased items onto a (possibly cached) ChampionGuide
 * so situational counter highlights and 3-second matchup advice stay real-time without re-fetching OP.GG.
 */
export function applyLiveContextToGuide(
  guide: ChampionGuide,
  assets: StaticAssetManager,
  enemyChampionIds: number[],
  liveEnemies: LivePlayerState[] = [],
  opggExtraIds: Array<{ id: number; pickRate?: number | null; winRate?: number | null }> = [],
): ChampionGuide {
  const enemyChamps: ChampionStatic[] = [];
  const seenIds = new Set<number>();

  for (const id of enemyChampionIds) {
    if (id <= 0 || seenIds.has(id)) continue;
    const c = assets.getChampionById(id);
    if (c) {
      seenIds.add(id);
      enemyChamps.push(c);
    }
  }
  for (const p of liveEnemies) {
    if (p.championId && !seenIds.has(p.championId)) {
      const c = assets.getChampionById(p.championId);
      if (c) {
        seenIds.add(c.id);
        enemyChamps.push(c);
      }
    }
  }

  const threats = analyzeEnemyThreats(enemyChamps, liveEnemies);
  const coreIds = guide.build.coreItems.map((i) => i.id);
  const situationalItems = buildSituationalItems(
    guide.champion,
    assets,
    opggExtraIds.length > 0
      ? opggExtraIds
      : guide.build.situationalItems.map((i) => ({ id: i.id, pickRate: i.pickRate, winRate: i.winRate })),
    threats,
    coreIds,
  );
  const matchup = buildMatchupAdvice(guide.champion, enemyChamps, threats, guide.build.winRate);

  return {
    ...guide,
    matchup,
    build: {
      ...guide.build,
      situationalItems,
    },
    enemyThreatSummary: threats,
  };
}

export function makeItemRef(itemId: number, assets: StaticAssetManager, fallbackName?: string): ItemRef {
  const item = assets.getItem(itemId);
  return {
    id: itemId,
    nameZh: item?.nameZh ?? fallbackName ?? `裝備 #${itemId}`,
    nameEn: item?.nameEn ?? fallbackName ?? `Item #${itemId}`,
    iconUrl: item?.iconUrl ?? '',
    goldTotal: item?.goldTotal,
  };
}
