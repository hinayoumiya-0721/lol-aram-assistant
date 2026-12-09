import { CONFIG } from '../config.js';
import type { ChampionStatic, TierGrade } from '../types/domain.js';

export interface OpggMcpItemGroup {
  ids: number[];
  names: string[];
  play: number;
  win: number;
  pickRate: number;
}

export interface OpggMcpAramAnalysis {
  championName: string;
  winRate: number | null; // 0..100 percentage
  pickRate: number | null; // 0..100 percentage
  kda: number | null;
  tier: TierGrade | null;
  rank: number | null;
  starterItems: OpggMcpItemGroup | null;
  boots: OpggMcpItemGroup | null;
  coreItems: OpggMcpItemGroup | null;
  situationalItemIds: Array<{ id: number; pickRate: number; winRate: number | null }>;
  skillOrder: Array<'Q' | 'W' | 'E' | 'R'>;
  skillLevels: string[];
}

export interface OpggMcpAugmentItem {
  id: number;
  name: string;
  desc: string;
  tier: number;
  performance: number;
  popular: number;
}

/**
 * Parses OP.GG MCP's compact dataclass DSL:
 *   class Foo: a,b
 *   Foo("bar",[1,2],None)
 * into plain JavaScript objects/arrays/primitives.
 */
export function parseOpggDataclassText(text: string): Record<string, any> | null {
  const schemas = new Map<string, string[]>();
  const lines = text.split(/\r?\n/);
  const bodyLines: string[] = [];

  for (const line of lines) {
    const m = line.match(/^class\s+([A-Za-z0-9_]+)\s*:\s*(.*)$/);
    if (m) {
      const fields = m[2]
        .split(',')
        .map((f) => f.trim())
        .filter(Boolean);
      schemas.set(m[1], fields);
    } else if (line.trim()) {
      bodyLines.push(line);
    }
  }

  const input = bodyLines.join('\n').trim();
  if (!input) return null;

  let pos = 0;

  function skipWs(): void {
    while (pos < input.length && /\s/.test(input[pos])) pos++;
  }

  function parseString(): string {
    const quote = input[pos++]; // " or '
    let out = '';
    while (pos < input.length) {
      const ch = input[pos++];
      if (ch === '\\' && pos < input.length) {
        const next = input[pos++];
        if (next === 'n') out += '\n';
        else if (next === 't') out += '\t';
        else if (next === 'r') out += '\r';
        else out += next;
      } else if (ch === quote) {
        break;
      } else {
        out += ch;
      }
    }
    return out;
  }

  function parseArray(): any[] {
    pos++; // '['
    const arr: any[] = [];
    skipWs();
    while (pos < input.length && input[pos] !== ']') {
      arr.push(parseValue());
      skipWs();
      if (input[pos] === ',') {
        pos++;
        skipWs();
      }
    }
    if (input[pos] === ']') pos++;
    return arr;
  }

  function parseValue(): any {
    skipWs();
    if (pos >= input.length) return null;
    const ch = input[pos];

    if (ch === '"' || ch === "'") return parseString();
    if (ch === '[') return parseArray();

    // Number (int or float, optional leading minus)
    if (ch === '-' || (ch >= '0' && ch <= '9')) {
      const start = pos;
      if (input[pos] === '-') pos++;
      while (pos < input.length && /[0-9.eE+-]/.test(input[pos])) pos++;
      const num = Number(input.slice(start, pos));
      return Number.isNaN(num) ? null : num;
    }

    // Identifier: None, True, False, or ClassName(...)
    const idStart = pos;
    while (pos < input.length && /[A-Za-z0-9_]/.test(input[pos])) pos++;
    const ident = input.slice(idStart, pos);

    if (ident === 'None' || ident === 'null') return null;
    if (ident === 'True' || ident === 'true') return true;
    if (ident === 'False' || ident === 'false') return false;

    skipWs();
    if (input[pos] === '(') {
      pos++; // '('
      const args: any[] = [];
      skipWs();
      while (pos < input.length && input[pos] !== ')') {
        args.push(parseValue());
        skipWs();
        if (input[pos] === ',') {
          pos++;
          skipWs();
        }
      }
      if (input[pos] === ')') pos++;

      const fields = schemas.get(ident);
      if (!fields) {
        return { _type: ident, args };
      }
      const obj: Record<string, any> = {};
      for (let i = 0; i < fields.length; i++) {
        obj[fields[i]] = i < args.length ? args[i] : null;
      }
      return obj;
    }

    return ident;
  }

  const parsed = parseValue();
  return parsed && typeof parsed === 'object' ? parsed : null;
}

export function toOpggMcpChampionName(champ: ChampionStatic): string {
  // Convert "Lee Sin" -> "LEE_SIN", "K'Sante" -> "KSANTE", "MonkeyKing" -> "WUKONG"
  if (champ.key === 'MonkeyKing') return 'WUKONG';
  if (champ.key === 'Nunu') return 'NUNU';
  if (champ.key === 'Renata') return 'RENATA';
  return champ.nameEn
    .replace(/['’.]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
}

export function mapOpggTierNumber(tier: number | null | undefined): TierGrade | null {
  if (tier == null || !Number.isFinite(tier)) return null;
  if (tier <= 0) return 'S+';
  if (tier === 1) return 'S';
  if (tier === 2) return 'A';
  if (tier === 3) return 'B';
  return 'C';
}

function parseItemGroup(raw: any): OpggMcpItemGroup | null {
  if (!raw || !Array.isArray(raw.ids)) return null;
  return {
    ids: raw.ids.map(Number).filter((n: number) => Number.isFinite(n) && n > 0),
    names: Array.isArray(raw.ids_names) ? raw.ids_names.map(String) : [],
    play: Number(raw.play ?? 0),
    win: Number(raw.win ?? 0),
    pickRate: Number(raw.pick_rate ?? 0),
  };
}

export class OpggMcpProvider {
  private async callTool(name: string, args: Record<string, unknown>): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CONFIG.httpTimeoutMs);
    try {
      const res = await fetch(CONFIG.opggMcpUrl, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          'User-Agent': 'LoLAramAssistant/0.1',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: {
            name,
            arguments: {
              ...args,
              client_app: 'LoLAramAssistant/0.1',
            },
          },
        }),
      });

      if (!res.ok) {
        throw new Error(`OP.GG MCP HTTP ${res.status}`);
      }

      const json = (await res.json()) as {
        error?: { message?: string };
        result?: { isError?: boolean; content?: Array<{ text?: string }> };
      };
      if (json.error) {
        throw new Error(`OP.GG MCP RPC error: ${json.error.message ?? 'unknown'}`);
      }
      const text = json.result?.content?.[0]?.text ?? '';
      if (json.result?.isError || !text) {
        throw new Error(`OP.GG MCP tool error: ${text.slice(0, 200)}`);
      }
      return text;
    } finally {
      clearTimeout(timer);
    }
  }

  async fetchAramAnalysis(champ: ChampionStatic): Promise<OpggMcpAramAnalysis> {
    const championEnum = toOpggMcpChampionName(champ);
    const rawText = await this.callTool('lol_get_champion_analysis', {
      game_mode: 'aram',
      champion: championEnum,
      position: 'mid',
      lang: 'zh_TW',
      desired_output_fields: [
        'champion',
        'data.summary.average_stats.{win_rate,pick_rate,tier,rank,kda}',
        'data.starter_items.{ids[],ids_names[],pick_rate,play,win}',
        'data.boots.{ids[],ids_names[],pick_rate,play,win}',
        'data.core_items.{ids[],ids_names[],pick_rate,play,win}',
        'data.fourth_items[].{ids[],ids_names[],pick_rate,play,win}',
        'data.fifth_items[].{ids[],ids_names[],pick_rate,play,win}',
        'data.skill_masteries.{ids[],pick_rate,play,win}',
        'data.skills.{order[],pick_rate,play,win}',
      ],
    });

    const parsed = parseOpggDataclassText(rawText);
    const data = parsed?.data;
    if (!data) {
      throw new Error(`Unexpected OP.GG MCP analysis payload for ${championEnum}`);
    }

    const avg = data.summary?.average_stats ?? {};
    const toPct = (v: unknown): number | null => {
      const n = Number(v);
      if (!Number.isFinite(n)) return null;
      return n <= 1 ? Number((n * 100).toFixed(2)) : Number(n.toFixed(2));
    };

    const situationalSeen = new Set<number>();
    const situationalItemIds: Array<{ id: number; pickRate: number; winRate: number | null }> = [];
    for (const list of [data.fourth_items, data.fifth_items]) {
      if (!Array.isArray(list)) continue;
      for (const entry of list) {
        const g = parseItemGroup(entry);
        if (!g || g.ids.length === 0) continue;
        const id = g.ids[0];
        if (situationalSeen.has(id)) continue;
        situationalSeen.add(id);
        situationalItemIds.push({
          id,
          pickRate: g.pickRate <= 1 ? Number((g.pickRate * 100).toFixed(1)) : g.pickRate,
          winRate: g.play > 0 ? Number(((g.win / g.play) * 100).toFixed(1)) : null,
        });
      }
    }

    const rawSkillOrder: unknown[] = Array.isArray(data.skill_masteries?.ids)
      ? data.skill_masteries.ids
      : [];
    const skillOrder = rawSkillOrder
      .map((s) => String(s).toUpperCase())
      .filter((s): s is 'Q' | 'W' | 'E' | 'R' => ['Q', 'W', 'E', 'R'].includes(s));

    const skillLevels = Array.isArray(data.skills?.order) ? data.skills.order.map(String) : [];

    return {
      championName: String(parsed?.champion ?? champ.nameZh),
      winRate: toPct(avg.win_rate),
      pickRate: toPct(avg.pick_rate),
      kda: Number.isFinite(Number(avg.kda)) ? Number(avg.kda) : null,
      tier: mapOpggTierNumber(avg.tier),
      rank: Number.isFinite(Number(avg.rank)) ? Number(avg.rank) : null,
      starterItems: parseItemGroup(data.starter_items),
      boots: parseItemGroup(data.boots),
      coreItems: parseItemGroup(data.core_items),
      situationalItemIds,
      skillOrder: skillOrder.length > 0 ? skillOrder : ['Q', 'W', 'E'],
      skillLevels,
    };
  }

  /**
   * Fallback ARAM augments endpoint via official OP.GG MCP (note: MCP returns tier 3+ augments;
   * primary ARAM: Mayhem full S+/S/A/B/C augment list comes from OP.GG Web SSR).
   */
  async fetchAramAugmentsFallback(championId: number): Promise<OpggMcpAugmentItem[]> {
    const rawText = await this.callTool('lol_list_aram_augments', {
      champion_id: championId,
      lang: 'zh_TW',
      desired_output_fields: ['champion_id', 'lang', 'data.augments[].{id,name,desc,tier,performance,popular}'],
    });

    const parsed = parseOpggDataclassText(rawText);
    const list = parsed?.data?.augments;
    if (!Array.isArray(list)) return [];

    return list
      .filter((a: any) => a && Number.isFinite(Number(a.id)))
      .map((a: any) => ({
        id: Number(a.id),
        name: String(a.name ?? ''),
        desc: String(a.desc ?? ''),
        tier: Number(a.tier ?? 4),
        performance: Number(a.performance ?? 0),
        popular: Number(a.popular ?? 0),
      }));
  }
}
