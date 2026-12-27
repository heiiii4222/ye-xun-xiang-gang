// ============================================================
// 夜巡香港 — 裝備／背包／掉落純邏輯（v0.9.11 穩定收口第二期）
// ============================================================
// 由 App.tsx 逐字搬出，邏輯同數值一字未改。呢度唔掂 React／
// Three／DOM，bun 可以直接 import 驗證（verify-baseline）。
// 套裝／效果表係顯示同結算共用嘅單一來源：改效果只改呢度，
// 掉落卡、裝備欄、三圍同戰鬥結算唔會各講各話。
// ============================================================

import { EQUIPMENT, RARITY_LABEL, type Rarity } from "./content";
import { EQUIP_SLOT, isEquippedId } from "./growth";
import type { GameState } from "./save";
import {
  BAG_CAPACITY,
  DISMANTLE_BASE,
  DISMANTLE_PER_LEVEL,
  EQUIP_FAMILY_SCALE,
  EQUIP_FAMILY_WEIGHT,
} from "./balance";

// ---------- 裝備套裝／效果比較／背包 ----------
// 套裝：集齊一對就生效，唔使裝備（derivedStats 同 UI 共用呢張表，
// 唔會顯示一套計另一套）。分解其中一件，套裝即刻失效，UI 會寫明。
export const EQUIP_SETS = [
  { id: "set-nightwatch", name: "守夜套裝", items: ["torch", "amulet"], bonusText: "膽量 +3", fx: { courage: 3, knowledge: 0, luck: 0 } },
  { id: "set-archive", name: "檔案套裝", items: ["newspaper", "compass"], bonusText: "知識 +2", fx: { courage: 0, knowledge: 2, luck: 0 } },
  { id: "set-neighbour", name: "街坊套裝", items: ["menu", "old-ticket"], bonusText: "運氣 +2", fx: { courage: 0, knowledge: 0, luck: 2 } },
  { id: "set-longroad", name: "城寨長路套裝", items: ["city-key", "bookmark"], bonusText: "膽量 +2、知識 +2", fx: { courage: 2, knowledge: 2, luck: 0 } },
] as const;

/** 每件裝備嘅實際效果（跟強化等級）：掉落即時比較同裝備欄共用，
 *  數字必須同戰鬥結算嗰啲式一致，唔可以顯示一套打另一套。 */
export const EQUIP_EFFECT: Record<string, { family: string; value: (lv: number) => number; text: (lv: number) => string }> = {
  "old-ticket": { family: "運氣", value: (lv) => 1 + lv, text: (lv) => `運氣 +${1 + lv}` },
  compass: { family: "知識", value: (lv) => 1 + lv, text: (lv) => `知識 +${1 + lv}` },
  amulet: { family: "膽量", value: (lv) => 2 + lv, text: (lv) => `膽量上限 +${2 + lv}` },
  torch: { family: "攻擊", value: (lv) => 3 + lv * 2, text: (lv) => `攻擊傷害 +${3 + lv * 2}` },
  newspaper: { family: "調查", value: (lv) => 10 + lv * 4, text: (lv) => `調查成功率 +${10 + lv * 4}%` },
  menu: { family: "安撫", value: (lv) => 10 + lv * 4, text: (lv) => `安撫成功率 +${10 + lv * 4}%` },
  postcard: { family: "知識", value: (lv) => 1 + lv, text: (lv) => `知識 +${1 + lv}` },
  "city-key": { family: "特殊技", value: () => 1, text: () => "特殊技次數 +1" },
  bookmark: { family: "推理", value: () => 6, text: () => "推理答啱真相額外 +6" },
  "paper-phone": { family: "結案幣", value: (lv) => 10 + lv * 2, text: (lv) => `結案夜巡幣 +${10 + lv * 2}%` },
  "tram-bell": { family: "安撫", value: (lv) => 8 + lv * 2, text: (lv) => `安撫成功率 +${8 + lv * 2}%` },
  "neon-lamp": { family: "攻擊", value: (lv) => 5 + lv * 2, text: (lv) => `攻擊傷害 +${5 + lv * 2}` },
};

export function equipEffectText(id: string, lv: number): string {
  return EQUIP_EFFECT[id]?.text(lv) ?? EQUIPMENT.find((e) => e.id === id)?.bonus ?? "";
}

/**
 * 裝備加權評分：唔同用途唔可以直接比數字，先按用途基準歸一
 * 並用平方根壓縮（後期強化唔會爆分），再乘用途權重
 * （調查／推理喺呢隻遊戲最值錢），加稀有度、強化
 * 同套裝協同。分數只係建議，唔取代玩家打法；同用途比較仍然
 * 用返實際效果差，唔會俾加權分呃。
 */
// 用途歸一化／權重數值喺 game/balance.ts（EQUIP_FAMILY_SCALE／WEIGHT）
export function equipWeightedScore(id: string, lv: number, ownedIds: string[] = []): number {
  const def = EQUIPMENT.find((e) => e.id === id);
  const effect = EQUIP_EFFECT[id];
  if (!def || !effect) return 0;
  const scale = EQUIP_FAMILY_SCALE[effect.family] ?? 1;
  const weight = EQUIP_FAMILY_WEIGHT[effect.family] ?? 1;
  const rarityBonus = def.rarity === "legendary" ? 5 : def.rarity === "rare" ? 2 : 0;
  const set = EQUIP_SETS.find((x) => (x.items as readonly string[]).includes(id));
  const setMatesOwned = set
    ? set.items.filter((item) => item !== id && ownedIds.includes(item)).length
    : 0;
  const setBonus = setMatesOwned > 0 ? 3 : 0;
  return Math.round(
    (Math.sqrt(effect.value(lv) / scale) * weight * 10 + rarityBonus + lv * 0.7 + setBonus) * 10,
  ) / 10;
}

/** 即時比較結論：同用途先判強弱，唔同用途老實講睇打法，唔扮有客觀答案 */
export function compareVerdict(
  candidateId: string,
  candidateLv: number,
  equippedId: string | null,
  equippedLv: number,
  ownedIds: string[] = [],
): string {
  const candidateScore = equipWeightedScore(candidateId, candidateLv, ownedIds);
  if (!equippedId)
    return `而家未裝備任何嘢，裝上即刻生效（加權分 ${candidateScore}）。`;
  if (candidateId === equippedId) return `就係而家裝備緊嗰件（加權分 ${candidateScore}）。`;
  const a = EQUIP_EFFECT[candidateId];
  const b = EQUIP_EFFECT[equippedId];
  if (!a || !b) return "唔同用途，睇你打法揀。";
  const equippedScore = equipWeightedScore(equippedId, equippedLv, ownedIds);
  if (a.family !== b.family) {
    const diff = Math.round((candidateScore - equippedScore) * 10) / 10;
    if (diff >= 2)
      return `唔同用途（${a.family} vs ${b.family}），加權分 ${candidateScore} 對 ${equippedScore}，呢件整體較值，建議換上；鍾意原本打法就保留。`;
    if (diff <= -2)
      return `唔同用途（${a.family} vs ${b.family}），加權分 ${candidateScore} 對 ${equippedScore}，現裝備整體較值，呢件留嚟套裝或者分解。`;
    return `唔同用途（${a.family} vs ${b.family}），加權分 ${candidateScore} 對 ${equippedScore} 好接近，睇你打法：查真相、安撫定硬打。`;
  }
  const diff = a.value(candidateLv) - b.value(equippedLv);
  if (diff > 0) return `同係${a.family}，呢件勁 ${diff}（加權分 ${candidateScore} 對 ${equippedScore}），值得換上。`;
  if (diff < 0) return `同係${a.family}，呢件弱 ${-diff}（加權分 ${candidateScore} 對 ${equippedScore}），留嚟分解或者等強化。`;
  return `同係${a.family}，效果打和（加權分 ${candidateScore} 對 ${equippedScore}），睇套裝同稀有度揀。`;
}

/** 背包格數：已擁有 + 未辨識一齊計。12 件裝備得 10 格，
 *  逼玩家揀邊啲套裝留低；圖鑑記錄（everOwned）唔受分解影響。 */
// BAG_CAPACITY 喺 game/balance.ts（上面 re-export 保持舊路徑）
export function bagCount(g: Pick<GameState, "equipment" | "unidentified">): number {
  return g.equipment.length + g.unidentified.length;
}

/** 分解換幣：稀有度打底，強化等級每級 +10（強化咗嘅唔會白分解） */
export function dismantleValue(rarity: Rarity, lv: number): number {
  return DISMANTLE_BASE[rarity] + lv * DISMANTLE_PER_LEVEL;
}

/** 辨識未辨識裝備（免費）：揭曉入袋，多出嘅份數轉強化，
 *  滿級多出嘅份數換幣；傳聞遺物自動鎖定；未裝備任何嘢就自動裝上。 */
export function identifyEquipment(
  state: GameState,
  equipId: string,
): { state: GameState; coins: number; level: number } | null {
  const copies = state.unidentified.filter((id) => id === equipId).length;
  const def = EQUIPMENT.find((e) => e.id === equipId);
  if (!def || copies === 0 || state.equipment.includes(equipId)) return null;
  const level = Math.min(5, copies - 1);
  const excess = Math.max(0, copies - 1 - 5);
  const coins = excess * RARITY_LABEL[def.rarity].dupCoins;
  return {
    state: {
      ...state,
      unidentified: state.unidentified.filter((id) => id !== equipId),
      equipment: [...state.equipment, equipId],
      equipLevels: level > 0 ? { ...state.equipLevels, [equipId]: level } : state.equipLevels,
      equippedSlots: (() => {
        const slot = EQUIP_SLOT[equipId];
        return slot && state.equippedSlots[slot] === null
          ? { ...state.equippedSlots, [slot]: equipId }
          : state.equippedSlots;
      })(),
      equipped:
        state.equipped ??
        (EQUIP_SLOT[equipId] && state.equippedSlots[EQUIP_SLOT[equipId]!] === null
          ? equipId
          : state.equipped),
      lockedEquipment:
        def.rarity === "legendary" && !state.lockedEquipment.includes(equipId)
          ? [...state.lockedEquipment, equipId]
          : state.lockedEquipment,
      everOwned: state.everOwned.includes(equipId) ? state.everOwned : [...state.everOwned, equipId],
      coins: state.coins + coins,
    },
    coins,
    level,
  };
}

/** 分解一件已擁有裝備：裝備中同鎖定嘅分解唔到（保護，唔會誤刪） */
export function dismantleEquipment(
  state: GameState,
  equipId: string,
): { state: GameState; coins: number } | null {
  const def = EQUIPMENT.find((e) => e.id === equipId);
  if (!def || !state.equipment.includes(equipId)) return null;
  if (isEquippedId(state.equippedSlots, equipId) || state.lockedEquipment.includes(equipId)) return null;
  const coins = dismantleValue(def.rarity, state.equipLevels[equipId] ?? 0);
  const equipLevels = { ...state.equipLevels };
  delete equipLevels[equipId];
  return {
    state: {
      ...state,
      equipment: state.equipment.filter((id) => id !== equipId),
      equipLevels,
      coins: state.coins + coins,
    },
    coins,
  };
}

/** 分解未辨識裝備（唔辨識都分解得，成疊份數一齊換幣） */
export function dismantleUnidentified(
  state: GameState,
  equipId: string,
): { state: GameState; coins: number; copies: number } | null {
  const def = EQUIPMENT.find((e) => e.id === equipId);
  const copies = state.unidentified.filter((id) => id === equipId).length;
  if (!def || copies === 0) return null;
  const coins = dismantleValue(def.rarity, 0) * copies;
  return {
    state: {
      ...state,
      unidentified: state.unidentified.filter((id) => id !== equipId),
      coins: state.coins + coins,
    },
    coins,
    copies,
  };
}

/** 一鍵分解／清背包：分解全部未鎖定、未裝備嘅裝備同未辨識裝備；
 *  rarityFilter 有值就只分解嗰級（一鍵分解街坊日常），冇值就清背包。 */
export function clearBackpack(
  state: GameState,
  rarityFilter?: Rarity,
): { state: GameState; count: number; coins: number } {
  let next = state;
  let count = 0;
  let coins = 0;
  for (const id of [...state.equipment]) {
    const def = EQUIPMENT.find((e) => e.id === id);
    if (!def || (rarityFilter && def.rarity !== rarityFilter)) continue;
    const r = dismantleEquipment(next, id);
    if (r) { next = r.state; count += 1; coins += r.coins; }
  }
  for (const id of [...new Set(state.unidentified)]) {
    const def = EQUIPMENT.find((e) => e.id === id);
    if (!def || (rarityFilter && def.rarity !== rarityFilter)) continue;
    const r = dismantleUnidentified(next, id);
    if (r) { next = r.state; count += r.copies; coins += r.coins; }
  }
  return { state: next, count, coins };
}

/** 預覽一鍵分解／清背包會分解幾多件換幾多幣（撳之前睇清楚） */
export function clearBackpackPreview(
  state: GameState,
  rarityFilter?: Rarity,
): { count: number; coins: number; protectedCount: number } {
  const r = clearBackpack(state, rarityFilter);
  const protectedCount =
    state.equipment.filter(
      (id) => isEquippedId(state.equippedSlots, id) || state.lockedEquipment.includes(id),
    ).length;
  return { count: r.count, coins: r.coins, protectedCount };
}

export function toggleEquipLock(state: GameState, equipId: string): GameState {
  if (!state.equipment.includes(equipId)) return state;
  return {
    ...state,
    lockedEquipment: state.lockedEquipment.includes(equipId)
      ? state.lockedEquipment.filter((id) => id !== equipId)
      : [...state.lockedEquipment, equipId],
  };
}

// ---------- 裝備掉落系統 ----------
// 首通必掉招牌裝備；之後結案按運氣擲掉落（真相結局／推理全對／重訪／
// 異色夜巡／天光警戒全部加成），雜魚快戰細機率掉普通同法器。
// 掉落池權重跟稀有度，招牌裝備喺自己案件 ×3（定點刷）。
// 新裝備先係未辨識（只知稀有度顏色），辨識免費揭曉先入袋比較；
// 重複掉落：未滿級自動強化 +1，滿級換夜巡幣，刷裝備永遠有進度。
// 背包爆滿（BAG_CAPACITY 格）：新裝備自動分解換幣，寫明邊件換幾多，
// 唔會靜靜雞唔見；圖鑑記錄照入 everOwned。
// 保底：連續 DROP_PITY_MAX-1 宗結案冇掉落，下一宗（第 DROP_PITY_MAX 宗）必掉。
// DROP_PITY_MAX 喺 game/balance.ts

export interface DropResult {
  id: string;
  rarity: Rarity;
  kind: "unidentified" | "upgrade" | "coins" | "bagfull";
  /** upgrade：強化後等級；coins／bagfull：換到嘅夜巡幣；unidentified：而家有幾份 */
  amount: number;
}

/** 結案掉落率（顯示同擲骰共用同一條式，唔會顯示一套結算另一套） */
export function caseDropChance(
  luck: number,
  opts: { revisit?: boolean; altNight?: boolean; truth?: boolean; perfect?: boolean; alertPeak?: number } = {},
): number {
  return Math.min(
    90,
    10 +
      luck * 4 +
      (opts.revisit ? 15 : 0) +
      (opts.altNight ? 10 : 0) +
      (opts.truth ? 10 : 0) +
      (opts.perfect ? 10 : 0) +
      (opts.alertPeak ?? 0) * 5,
  );
}

/** 雜魚快戰掉落率：細機率，只出街坊日常同夜巡法器 */
export function quickDropChance(luck: number): number {
  return Math.min(40, 12 + luck * 2);
}

/**
 * 掉落加權抽取：稀有度打底，真相／異色／Boss 加稀有權重，
 * 本案招牌 ×3；再按玩家持有狀態調整——未擁有略加、套裝差一件
 * 集齊明顯加、已擁有減、滿級重複大幅減。唔保證出邊件，
 * 只係令掉落更貼近玩家而家需要，保底機制照舊。
 */
export function pickDropId(opts: {
  signatureId?: string;
  rarityBonus?: number;
  allowLegendary?: boolean;
  ownedIds?: string[];
  equipLevels?: Record<string, number>;
}, rng: () => number = Math.random): string {
  const bonus = opts.rarityBonus ?? 0;
  const owned = new Set(opts.ownedIds ?? []);
  const pool = EQUIPMENT.filter((e) => opts.allowLegendary !== false || e.rarity !== "legendary");
  const weights = pool.map((e) => {
    let w = RARITY_LABEL[e.rarity].weight;
    if (e.rarity === "rare") w += bonus;
    if (e.rarity === "legendary") w += bonus / 2;
    if (opts.signatureId && e.id === opts.signatureId) w *= 3;
    const set = EQUIP_SETS.find((x) => (x.items as readonly string[]).includes(e.id));
    const setMateOwned = set?.items.some((item) => item !== e.id && owned.has(item));
    if (!owned.has(e.id)) w *= 1.15;
    if (setMateOwned && !owned.has(e.id)) w *= 1.6;
    if (owned.has(e.id)) w *= (opts.equipLevels?.[e.id] ?? 0) >= 5 ? 0.25 : 0.55;
    return Math.max(0.1, w);
  });
  const total = weights.reduce((a, w) => a + w, 0);
  let roll = rng() * total;
  for (let i = 0; i < pool.length; i += 1) {
    roll -= weights[i] ?? 0;
    if (roll <= 0) return pool[i]!.id;
  }
  return pool[pool.length - 1]!.id;
}

/** 將一件掉落套入狀態：已擁有就強化／換幣；未擁有就入未辨識
 *  （背包爆滿就自動分解換幣，唔唔見）。回傳新狀態同掉落結果。 */
export function applyDrop(state: GameState, equipId: string): { state: GameState; result: DropResult } {
  const def = EQUIPMENT.find((e) => e.id === equipId) ?? EQUIPMENT[0]!;
  const everOwned = state.everOwned.includes(def.id)
    ? state.everOwned
    : [...state.everOwned, def.id];
  if (state.equipment.includes(def.id)) {
    const lv = state.equipLevels[def.id] ?? 0;
    if (lv < 5) {
      return {
        state: { ...state, everOwned, equipLevels: { ...state.equipLevels, [def.id]: lv + 1 } },
        result: { id: def.id, rarity: def.rarity, kind: "upgrade", amount: lv + 1 },
      };
    }
    const coins = RARITY_LABEL[def.rarity].dupCoins;
    return {
      state: { ...state, everOwned, coins: state.coins + coins },
      result: { id: def.id, rarity: def.rarity, kind: "coins", amount: coins },
    };
  }
  // 背包爆滿處理：新裝備唔入袋，自動分解換幣，結果寫明邊件換幾多
  if (bagCount(state) >= BAG_CAPACITY) {
    const coins = dismantleValue(def.rarity, 0);
    return {
      state: { ...state, everOwned, coins: state.coins + coins },
      result: { id: def.id, rarity: def.rarity, kind: "bagfull", amount: coins },
    };
  }
  const unidentified = [...state.unidentified, def.id];
  return {
    state: { ...state, everOwned, unidentified },
    result: {
      id: def.id,
      rarity: def.rarity,
      kind: "unidentified",
      amount: unidentified.filter((id) => id === def.id).length,
    },
  };
}

export function dropResultText(r: DropResult): string {
  const def = EQUIPMENT.find((e) => e.id === r.id);
  const name = def?.name ?? r.id;
  const rarity = RARITY_LABEL[r.rarity].name;
  if (r.kind === "unidentified")
    return `掉落【${rarity}】未辨識裝備${r.amount > 1 ? `（第 ${r.amount} 份，辨識嗰陣轉強化）` : ""}，撳掉落卡或者去技能頁裝備欄免費辨識`;
  if (r.kind === "bagfull")
    return `背包爆滿（${BAG_CAPACITY} 格），掉落【${rarity}】「${name}」自動分解換 ${r.amount} 夜巡幣，唔會唔見；去技能頁分解／清背包騰位`;
  if (r.kind === "upgrade") return `掉落【${rarity}】「${name}」（重複，自動強化到 +${r.amount}）`;
  return `掉落【${rarity}】「${name}」（重複兼滿級，換 ${r.amount} 夜巡幣）`;
}
