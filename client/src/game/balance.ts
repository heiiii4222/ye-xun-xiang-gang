// ============================================================
// 夜巡香港 — 數值常數集中地（v0.9.10 穩定收口）
// ============================================================
// 之前散喺 App.tsx 嘅平衡數值全部搬嚟呢度，值一模一樣、
// 玩法冇改。之後調數值只改呢個檔，scripts/verify-baseline.ts
// 會驗證關鍵值同不變式（例如推理門檻遞增、分解價跟稀有度
// 遞增），改錯即刻知，唔使試玩先發現。
// 內容數據（案件／技能／裝備本身嘅數字）仍然喺 content.ts；
// 呢度只放跨系統共用嘅規則常數。
// ============================================================

import type { Rarity } from "./content";

/** 背包格數：已擁有 + 未辨識一齊計。12 件裝備得 10 格，
 *  逼玩家揀邊啲套裝留低；圖鑑記錄（everOwned）唔受分解影響。 */
export const BAG_CAPACITY = 10;

/** 分解換幣打底價（跟稀有度）；強化等級每級再 +10，
 *  強化咗嘅唔會白分解（見 App dismantleValue）。 */
export const DISMANTLE_BASE: Record<Rarity, number> = {
  common: 15,
  rare: 35,
  legendary: 90,
};
export const DISMANTLE_PER_LEVEL = 10;

/** 裝備掉落保底：連續 DROP_PITY_MAX-1 宗結案冇掉落，
 *  下一宗（第 DROP_PITY_MAX 宗）必掉。 */
export const DROP_PITY_MAX = 3;

/** 戰鬥專注上限（攻擊回復、調查／安撫消耗）。 */
export const FOCUS_MAX = 4;

/** 推理觸發真相門檻：真相去到 30／55／80 各觸發一次推理。 */
export const DEDUCTION_THRESHOLDS: readonly number[] = [30, 55, 80];

/** 幽靈電車週期（回合）：每 5 回合經過一次做流動掩體，
 *  嗰回合天光警戒凍結升溫。 */
export const TRAM_PERIOD = 5;

/** 裝備加權分：唔同用途效果單位唔同，先用 scale 歸一化，
 *  再用 weight 反映用途價值（調查／推理喺呢隻遊戲最值錢）。 */
export const EQUIP_FAMILY_SCALE: Record<string, number> = {
  調查: 10, 安撫: 10, 攻擊: 5, 膽量: 3, 知識: 2, 運氣: 2, 推理: 6, 特殊技: 1, 結案幣: 10,
};
export const EQUIP_FAMILY_WEIGHT: Record<string, number> = {
  調查: 1.5, 推理: 1.4, 安撫: 1.35, 攻擊: 1.25, 特殊技: 1.6,
  知識: 1.15, 膽量: 1.1, 運氣: 0.9, 結案幣: 0.8,
};
