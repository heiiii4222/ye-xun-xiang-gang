// ============================================================
// 夜巡香港 — 夜巡打法（v0.16.0 戰鬥成長：燈火配裝）
// ============================================================
// 方向 B 第一期：暴露值唔再只係戰鬥入面一條條，係配裝核心。
// 玩家喺成長頁揀打法（免費切換、戰鬥外先換得），打法綁燈火
// 開熄同暴露級別：提燈查案／熄燈潛行／眾目借勢各有強勢狀態
// 同明碼實價嘅代價，均衡係舊玩法原封不動（舊存檔預設）。
// 裝備／天賦共鳴：裝啱指定裝備或者天賦，打法再勁一截，
// 令技能、裝備、天賦同燈火噪音第一次真係扣埋一齊。
// 純函數零 React/DOM，battleRules 同 UI 共用同一條式，
// 掣面數字同結算永遠對得上；verify-baseline 直接 import。
// ============================================================

import { isEquippedId, type EquippedSlots } from "./growth";

export type StanceId = "balanced" | "lamp" | "shadow" | "crowd";

export interface StanceDef {
  id: StanceId;
  name: string;
  glyph: string;
  tagline: string;
  benefit: string;
  cost: string;
  /** 共鳴條件講法（裝備或者天賦，任一成立） */
  resonanceHint: string;
  resonanceText: string;
}

export const STANCES: readonly StanceDef[] = [
  {
    id: "balanced",
    name: "均衡夜巡",
    glyph: "◐",
    tagline: "燈火開熄自己話事，唔偏科",
    benefit: "冇額外加成，暴露規則同之前完全一樣",
    cost: "冇代價，亦冇打法紅利",
    resonanceHint: "均衡打法冇共鳴",
    resonanceText: "—",
  },
  {
    id: "lamp",
    name: "提燈查案",
    glyph: "◆",
    tagline: "開住燈查到水落石出",
    benefit: "開燈時調查成功率 +6%、調查真相 +4、攻擊 +2",
    cost: "開燈暴露每招額外 +3 升得快；安撫成功率 −5%；熄燈調查再 −4%",
    resonanceHint: "裝備強光電筒／夜巡霓虹燈，或者天賦「線索嗅覺」生效",
    resonanceText: "共鳴：開燈調查再 +3%、真相再 +2",
  },
  {
    id: "shadow",
    name: "熄燈潛行",
    glyph: "●",
    tagline: "融入夜色，聲到心到",
    benefit: "熄燈時安撫成功率 +8%、反擊 −1、暴露每招額外 −4 跌得快",
    cost: "攻擊 −3；開燈調查 −4%（燈光太搶眼，潛行節奏亂晒）",
    resonanceHint: "裝備平安符／舊車票，或者天賦「掩體熟手」生效",
    resonanceText: "共鳴：熄燈安撫再 +4%",
  },
  {
    id: "crowd",
    name: "眾目借勢",
    glyph: "▲",
    tagline: "越多人睇，怪事越唔敢亂嚟——定係越敢？",
    benefit: "暴露「微光」級開始借勢：攻擊 +2、調查真相 +3；去到「暴露／眾目」級：攻擊 +4、調查真相 +6、調查成功率 +4%",
    cost: "暴露級起反擊 +1、安撫 −8%（微光級安撫 −4%）；暴露升幅每招額外 +3，成場好難守隱蔽結案",
    resonanceHint: "裝備紙紮手機／海風明信片，或者天賦「街坊報料」生效",
    resonanceText: "共鳴：暴露級起攻擊再 +2、調查真相再 +3",
  },
];

export function stanceById(id: StanceId): StanceDef {
  return STANCES.find((s) => s.id === id) ?? STANCES[0]!;
}

/** 存檔驗證：未知打法返均衡（舊存檔冇呢欄都係均衡，玩法不變） */
export function normalizeStance(raw: unknown): StanceId {
  return raw === "lamp" || raw === "shadow" || raw === "crowd" || raw === "balanced"
    ? raw
    : "balanced";
}

const RESONANCE_EQUIP: Record<StanceId, readonly string[]> = {
  balanced: [],
  lamp: ["torch", "neon-lamp"],
  shadow: ["amulet", "old-ticket"],
  crowd: ["paper-phone", "postcard"],
};
const RESONANCE_TALENT: Record<StanceId, string | null> = {
  balanced: null,
  lamp: "t-clue-nose",
  shadow: "t-cover-hand",
  crowd: "t-tip-off",
};

/** 共鳴判定：指定裝備裝備中，或者指定天賦生效中，任一成立。 */
export function stanceResonance(
  stance: StanceId,
  equippedSlots: EquippedSlots,
  equippedTalents: readonly string[],
): boolean {
  if (stance === "balanced") return false;
  if (RESONANCE_EQUIP[stance].some((id) => isEquippedId(equippedSlots, id))) return true;
  const talent = RESONANCE_TALENT[stance];
  return talent !== null && equippedTalents.includes(talent);
}

export interface StanceMods {
  investigateChance: number;
  investigateTruth: number;
  sootheChance: number;
  attack: number;
  counter: number;
  /** 每招暴露額外升降（applyExposure 用，掩體減半照舊） */
  exposureDelta: number;
}

/** 打法修正（唯一標準）：battleRules 嘅成功率／反擊／暴露
 *  同 App 攻擊／調查真相結算、成長頁同戰鬥芯片顯示共用。 */
export function stanceMods(
  stance: StanceId,
  exposure: number,
  lampOn: boolean,
  resonance = false,
): StanceMods {
  const zero: StanceMods = {
    investigateChance: 0,
    investigateTruth: 0,
    sootheChance: 0,
    attack: 0,
    counter: 0,
    exposureDelta: 0,
  };
  const tier = exposure >= 85 ? 3 : exposure >= 60 ? 2 : exposure >= 30 ? 1 : 0;
  switch (stance) {
    case "lamp":
      return {
        ...zero,
        investigateChance: lampOn ? 6 + (resonance ? 3 : 0) : -4,
        investigateTruth: lampOn ? 4 + (resonance ? 2 : 0) : 0,
        sootheChance: -5,
        attack: lampOn ? 2 : 0,
        exposureDelta: lampOn ? 3 : 0,
      };
    case "shadow":
      return {
        ...zero,
        investigateChance: lampOn ? -4 : 0,
        sootheChance: lampOn ? 0 : 8 + (resonance ? 4 : 0),
        attack: -3,
        counter: lampOn ? 0 : -1,
        exposureDelta: lampOn ? 0 : -4,
      };
    case "crowd":
      // v0.19.0 審計後調整：舊版未入暴露級（60）雙罰 −2/−2，
      // 短戰升唔切就成場蝕底，有效格 0 主場。改做微光級（30）
      // 開始半效借勢、隱蔽級唔罰攻查（代價改做暴露升得快、
      // 安撫受壓、守唔到隱蔽結案），暴露級全效不變。
      return tier >= 2
        ? {
            ...zero,
            investigateChance: 4,
            investigateTruth: 6 + (resonance ? 3 : 0),
            sootheChance: -8,
            attack: 4 + (resonance ? 2 : 0),
            counter: 1,
            exposureDelta: 3,
          }
        : tier === 1
          ? {
              ...zero,
              investigateChance: 2,
              investigateTruth: 3,
              sootheChance: -4,
              attack: 2,
              exposureDelta: 3,
            }
          : {
              ...zero,
              exposureDelta: 3,
            };
    default:
      return zero;
  }
}

/** 戰鬥芯片／成長頁一句：而家呢個狀態打法俾緊乜、扣緊乜。 */
export function stanceStatusText(
  stance: StanceId,
  exposure: number,
  lampOn: boolean,
  resonance = false,
): string {
  const def = stanceById(stance);
  if (stance === "balanced") return `${def.glyph} ${def.name}`;
  const mods = stanceMods(stance, exposure, lampOn, resonance);
  const parts: string[] = [];
  if (mods.investigateChance) parts.push(`調查${mods.investigateChance > 0 ? "+" : ""}${mods.investigateChance}%`);
  if (mods.investigateTruth) parts.push(`真相${mods.investigateTruth > 0 ? "+" : ""}${mods.investigateTruth}`);
  if (mods.sootheChance) parts.push(`安撫${mods.sootheChance > 0 ? "+" : ""}${mods.sootheChance}%`);
  if (mods.attack) parts.push(`攻擊${mods.attack > 0 ? "+" : ""}${mods.attack}`);
  if (mods.counter) parts.push(`反擊${mods.counter > 0 ? "+" : ""}${mods.counter}`);
  return `${def.glyph} ${def.name}${resonance ? "·共鳴" : ""}${parts.length ? `（${parts.join("、")}）` : ""}`;
}
