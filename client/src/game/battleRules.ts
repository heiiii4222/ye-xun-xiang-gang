// ============================================================
// 夜巡香港 — 戰鬥規則純邏輯（v0.9.11 穩定收口第二期）
// ============================================================
// 由 App.tsx 逐字搬出：Battle 狀態形狀、打斷判定、成功率、
// 意圖／警戒狀態機、反擊範圍、分層提示。唔掂 React／Three／
// DOM（站位型別都搬埋入嚟，Battle3D 只負責回報站位），
// verify-baseline 直接 import 驗證，改平衡先跑一次。
// ============================================================

import {
  COMPANIONS,
  KEY_CHOICES,
  WEAKNESS_LABEL,
  type EnemyIntent,
  type LocationDef,
} from "./content";
import { isEquippedId } from "./growth";
import { hasTalent, type GameState } from "./save";
import { DEDUCTION_THRESHOLDS, FOCUS_MAX, TRAM_PERIOD } from "./balance";
import type { DropResult } from "./equipment";
import { stanceMods, stanceResonance, type StanceId } from "./stance";

/** 3D 戰鬥站位：Battle3D 回報，規則喺呢度用（band + cover + 距離）。 */
export type BattleBand = "near" | "mid" | "far";
export type BattleCover = "none" | "scaffold" | "tram";
export interface BattleZone {
  band: BattleBand;
  cover: BattleCover;
  dist: number;
  /** 炸毛預警窗口（蓄力爆發且怨靈條 ≥70）：撲擊打斷／探線索加成 */
  warning?: boolean;
}

// ---------- 戰鬥 ----------
export interface Battle {
  loc: LocationDef;
  resentment: number;
  truth: number;
  courageLeft: number;
  turn: number;
  revealed: boolean;
  specialLeft: number;
  burstShieldUsed: boolean;
  log: string[];
  over: null | "truth" | "hard" | "retreat";
  rewardText: string;
  /** 今場結案掉落（結案卡逐件出掉落卡；撤退係空） */
  drops: DropResult[];
  // 難度升級機制
  focus: number;
  phase2: boolean;
  streakKind: string | null;
  streak: number;
  weaknessHits: number;
  guardTurns: number;
  cluesRevealed: number;
  deductionsDone: number;
  deductionsCorrect: number;
  pendingDeduction: boolean;
  revisit: boolean;
  altNight: boolean;
  revisitState: "none" | "blackout" | "maze";
  clueSkillCooldown: number;
  dodgeCooldown: number;
  /** 職業獨有線索解法（每場一次） */
  classSolutionUsed: boolean;
  /** 記者查證：下一次推理排除一個錯選項 */
  eliminateNext: boolean;
  /** 分層提示已睇到第幾層（0-3，防卡死，免費） */
  hintLevel: number;
  /** 天光警戒最高去到第幾級（結算獎勵加成） */
  alertPeak: number;
  /** 調查失敗保底計數：連續失敗 3 次必揭線索 */
  investigateFails: number;
  /** 香港夜間規律推理（每場一次） */
  nightRuleUsed: boolean;
  pendingNightRule: boolean;
  /** 黑貓私心共鳴：第一次安撫成功戳中私心，真相額外 +6（每場一次） */
  secretEchoed: boolean;
  /** 首案守護：第一宗案未結案前，反擊 −1、調查保底提早、新手唔使刷支線都完成到 */
  firstCase: boolean;
  /** 關鍵抉擇今場嘅邊：私心／信任（未到抉擇案就 null） */
  keyChoiceSide: "private" | "trust" | null;
  /** 信任配角場外守護：擋一次蓄力爆發（信任抉擇後果，場面承受） */
  companionShield: boolean;
  /** 警戒狀態機降溫餘波去到邊回合（留意→搜查→封鎖→降溫餘波→返時鐘階段） */
  alertCooldownUntil: number;
  /** 後果可見一句明確回應（配角親口講，戰鬥橫額顯示） */
  consequenceLine: string | null;
  /** 第一關鍵抉擇中段代價兌現咗未（45 分鐘內見代價） */
  consequenceBeatDone: boolean;
  // 半即時 ATB：怨靈今次蓄力嘅意圖固定，出手後先轉下一個；
  // 玩家招式嘅打斷／安撫／閃避狀態記低，怨靈行動條滿出手嗰陣一併結算。
  enemyIntent: EnemyIntent;
  enemyInterrupted: boolean;
  enemySootheOk: boolean;
  /** 免下一次反擊：閃避無敵幀／調查抽身／答啱推理共用同一保護 */
  dodgeWindow: boolean;
  /** 怨氣歸零但保留最後答題：答完先結案（真相儲滿就真相結局，唔係照硬贏） */
  finalQuestion: boolean;
  lastKind: string | null;
  /** 連鎖：連續換招層數（0-3），2 層以上有連鎖加成 */
  chain: number;
  /** 街頭雜魚快戰（15-30 秒）：低怨氣、真相門檻 40、ATB 加速、細獎勵 */
  quick: boolean;
  /** 已用主動技 id（每場每個一次） */
  activesUsed: string[];
  /** 已用夜巡技法 id（每場每招一次，v0.19.0 三線共用工具） */
  techniquesUsed: string[];
  /** 屏息潛行（潛行類參考）：冷卻循環數；潛行後下一次調查真相加成 */
  stealthCooldown: number;
  stealthBonus: boolean;
  /** 燈火噪音暴露值 0-100（v0.9.12 合併招牌機制）：燈火同噪音共用一條值，
   *  開燈／嘈吵招式推高，熄燈／潛行／安撫拉低；分隱蔽／微光／暴露／眾目四級。 */
  exposure: number;
  /** 燈火開關：開燈照得清（調查／攻擊加成）但暴露升；熄燈安撫穩、反擊輕，但調查難 */
  lampOn: boolean;
  /** 今場暴露最高去到幾多（隱蔽結案獎勵／眾目稀有加成） */
  exposurePeak: number;
}

// FOCUS_MAX 喺 game/balance.ts

/** 打斷判定（全遊戲唯一標準，UI 文案同結算共用，Gemini 統一規則）：
 *  攻擊（任何命中，唔使弱點）、安撫成功、專屬技、主動技、線索必殺、職業解法、閃避
 *  統一打斷怨靈意圖嘅特殊效果——蓄力爆發降返正常反擊、吸取膽量唔加傷唔回怨氣；
 *  調查同安撫失敗唔打斷。遮蔽真相嘅真相 −4 只喺調查嗰招觸發，調查本身唔打斷。 */
export function interruptsBurst(kind: string, sootheOk: boolean): boolean {
  if (kind === "soothe") return sootheOk;
  return (
    kind === "attack" ||
    kind === "special" ||
    kind === "active" ||
    kind === "clue-skill" ||
    kind === "class-solution" ||
    kind === "dodge"
  );
}

// ---------- 燈火噪音暴露（v0.9.12：燈火更漏 × 噪音暴露合併） ----------
// 一條暴露值同時食燈火同噪音：開燈每回合 +6、熄燈 −6；招式噪音另計，
// 三更之後夜深人靜，聲傳得遠，正噪音 ×1.5。掩體入面正增幅減半。
// 四級取捨唔係齋罰：暴露高 = 線索照得清（調查加成）但反擊痛、眾目引增援；
// 暴露低 = 安撫穩、反擊輕，成場隱蔽結案仲有獎勵。更漏（一至五更）
// 同天光警戒並行：更漏管噪音傳播，警戒管天光升溫，兩條時鐘唔重疊。
export type ExposureTier = 0 | 1 | 2 | 3;
export const EXPOSURE_TIER_LABEL = ["隱蔽", "微光", "暴露", "眾目"] as const;
export function exposureTier(v: number): ExposureTier {
  return v >= 85 ? 3 : v >= 60 ? 2 : v >= 30 ? 1 : 0;
}
export function nightWatchFor(turn: number): { index: number; label: string } {
  const index = Math.min(4, Math.floor((Math.max(1, turn) - 1) / 3));
  return { index, label: ["一更", "二更", "三更", "四更", "五更"][index] ?? "五更" };
}
/** 招式噪音表（唯一標準，UI 提示同結算共用）：攻擊最嘈、安撫最靜、潛行降暴露 */
export function noiseFor(kind: string, turn: number): number {
  const base =
    kind === "attack" ? 10
    : kind === "special" || kind === "active" || kind === "clue-skill" || kind === "class-solution" ? 8
    : kind === "investigate" ? 4
    : kind === "dodge" ? 3
    : kind === "soothe" ? 2
    : kind === "stealth" ? -25
    : 0; // 夜巡技法暴露變化係寫明嘅實際總數，唔再疊噪音（見 applyExposure exactDelta）
  // 三更起夜深人靜：正噪音傳得遠 ×1.5（降暴露嘅潛行唔受影響）
  return base > 0 && nightWatchFor(turn).index >= 2 ? Math.ceil(base * 1.5) : base;
}
export function exposureMods(
  exposure: number,
  lampOn: boolean,
  stance: StanceId = "balanced",
  resonance = false,
) {
  const tier = exposureTier(exposure);
  const sm = stanceMods(stance, exposure, lampOn, resonance);
  return {
    tier,
    /** 反擊修正：暴露 +1、眾目 +2；熄燈暗處難捉 −1；再加打法修正 */
    counter: (tier >= 2 ? tier - 1 : 0) + (lampOn ? 0 : -1) + sm.counter,
    /** 調查成功率修正：開燈 +8／熄燈 −8，暴露越高線索越照得清（每級 +3） */
    investigateChance: (lampOn ? 8 : -8) + tier * 3 + sm.investigateChance,
    /** 調查真相修正：燈下睇得清 */
    investigateTruth: (lampOn ? 4 : 0) + tier * 2 + sm.investigateTruth,
    /** 安撫成功率修正：熄燈 +8、隱蔽 +4；眾目圍觀 −10 */
    sootheChance: (lampOn ? 0 : 8) + (tier === 0 ? 4 : tier === 3 ? -10 : 0) + sm.sootheChance,
    /** 攻擊修正：開燈照住弱點 +3，再加打法修正（熄燈潛行 −3 等） */
    attack: (lampOn ? 3 : 0) + sm.attack,
  };
}

/** 玩家打法共鳴（裝備／天賦）：戰鬥結算同顯示共用，唔使逐處重計 */
export function gameStanceResonance(game: GameState): boolean {
  return stanceResonance(game.stance, game.equippedSlots, game.equippedTalents);
}
/** 每招結算後推暴露值：噪音 + 燈火 tick，跨級出 log，首次衝入眾目引增援。
 *  推理／夜間規律定格唔經呢度（靜靜諗嘢唔加噪音）。 */
export function applyExposure(
  b: Battle,
  kind: string,
  inCover: boolean,
  stance: StanceId = "balanced",
  exactDelta?: number,
): void {
  const before = exposureTier(b.exposure);
  // 打法暴露升降：提燈／眾目升得快、熄燈潛行跌得快（掩體減半照舊）。
  // 夜巡技法傳 exactDelta：顯示幾多就變幾多，唔疊噪音／燈火 tick／
  // 打法升降，掣面數字同結算永遠對得上；跨級 log 同增援照舊。
  let delta =
    exactDelta ??
    noiseFor(kind, b.turn) +
      (b.lampOn ? 6 : -6) +
      stanceMods(stance, b.exposure, b.lampOn).exposureDelta;
  if (exactDelta === undefined && inCover && delta > 0) delta = Math.ceil(delta / 2);
  b.exposure = Math.max(0, Math.min(100, b.exposure + delta));
  b.exposurePeak = Math.max(b.exposurePeak, b.exposure);
  const after = exposureTier(b.exposure);
  if (after > before) {
    b.log.push(
      after === 3
        ? `燈火噪音衝入「眾目」（暴露 ${b.exposure}）：街坊圍埋嚟、更夫敲鑼，怪事借勢，怨氣 +6、反擊 +2、安撫 −10%——熄燈加屏息潛行先降得返落嚟。`
        : `燈火噪音升到「${EXPOSURE_TIER_LABEL[after]}」（暴露 ${b.exposure}）：${after === 2 ? "怪事完全鎖定你，反擊 +1；但燈下線索照得更清，調查有加成。" : "你嘅燈火同聲浪開始俾怪事留意。"}想降返就熄燈、安撫或者屏息潛行。`,
    );
    if (after === 3) b.resentment = Math.min(b.loc.resentment, b.resentment + 6);
  } else if (after < before) {
    b.log.push(
      `燈火噪音降返「${EXPOSURE_TIER_LABEL[after]}」（暴露 ${b.exposure}）：${after === 0 ? "你完全融入夜色，安撫 +4%，成場守得住隱蔽結案有獎勵。" : "怪事冇咁鎖定你，反擊壓力細返。"}`,
    );
  }
}

/** 調查成功率：掣面顯示同判定共用同一條式（知識真生效，唔係裝飾數字） */
export function investigateChance(
  game: GameState,
  stats: { knowledge: number },
  battle?: { exposure: number; lampOn: boolean },
): number {
  const lamp = battle
    ? exposureMods(battle.exposure, battle.lampOn, game.stance, gameStanceResonance(game)).investigateChance
    : 0;
  return Math.max(
    5,
    Math.min(
      85,
      lamp +
        35 +
      stats.knowledge * 3 +
      (game.skills.includes("p8") ? 10 : 0) +
      (hasTalent(game, "t-clue-nose") ? 5 : 0) +
      (hasTalent(game, "t-everyone-waits") ? -10 : 0) + // Keystone 代價
        (isEquippedId(game.equippedSlots, "newspaper") ? 10 + (game.equipLevels["newspaper"] ?? 0) * 4 : 0),
    ),
  );
}

// 安撫成功率：顯示同判定共用同一條式；真相 ≥85 保底必成，唔會臨門一腳俾骰仔玩死
export function sootheChance(
  game: GameState,
  stats: { knowledge: number },
  battle: Pick<Battle, "truth" | "revealed" | "guardTurns" | "loc"> &
    Partial<Pick<Battle, "exposure" | "lampOn">>,
  zone?: BattleZone,
): number {
  if (battle.truth >= 85) return 100;
  const lamp = exposureMods(battle.exposure ?? 20, battle.lampOn ?? true, game.stance, gameStanceResonance(game)).sootheChance;
  const weakVoice = battle.revealed && battle.guardTurns === 0 && battle.loc.weakness === "voice";
  // 3D 站位：貼身安撫聲到心到 +10%，拉太遠把聲散咗 −15%
  const zoneAdj = zone?.band === "near" ? 10 : zone?.band === "far" ? -15 : 0;
  return Math.max(
    5,
    Math.min(
      100,
      zoneAdj +
        lamp +
        35 +
      stats.knowledge * 4 +
      (game.classId === "medium" ? 10 : 0) + // 通靈師職業特性：安撫成功率 +10%
      (game.skills.includes("m1") ? 15 : 0) +
      (game.skills.includes("m9") ? 10 : 0) +
      (hasTalent(game, "t-warmth") ? 5 : 0) +
      (hasTalent(game, "t-no-retreat") ? -10 : 0) + // Keystone 代價
      (isEquippedId(game.equippedSlots, "menu") ? 10 + (game.equipLevels["menu"] ?? 0) * 4 : 0) +
      (isEquippedId(game.equippedSlots, "tram-bell") ? 8 + (game.equipLevels["tram-bell"] ?? 0) * 2 : 0) +
        (weakVoice ? 25 : 0),
    ),
  );
}
// DEDUCTION_THRESHOLDS 喺 game/balance.ts

export function intentFor(loc: LocationDef, turn: number, phase2: boolean): EnemyIntent {
  const base = loc.intentPattern[(turn - 1) % loc.intentPattern.length] ?? "approach";
  if (phase2 && base === "approach" && turn % 2 === 0) return "drain";
  return base;
}

// 天光警戒升溫（唔係硬 Game Over）：天光之後怪事躁啲，但線索更清楚、獎勵更高。
// 警戒 0 平靜 → 1 天邊泛白 → 2 警戒升溫 → 3 天光警戒（封頂，唔會無限加傷）
export function alertLevelFor(loc: LocationDef, turn: number): number {
  const dawnStart = loc.ruleId === "last-train" ? 8 : 11;
  if (turn < dawnStart) return 0;
  return Math.min(3, Math.floor((turn - dawnStart) / 3) + 1);
}
export const ALERT_LABEL = ["夜深平靜", "天邊泛白", "警戒升溫", "天光警戒"] as const;

// 警戒階段狀態機（唔係齋改名，係真轉換）：
//   留意（時鐘 Lv.0）→ 搜查（Lv.1）→ 封鎖（Lv.2-3）
//   搜查／封鎖期間安撫成功、推理答啱、夜間規律答啱 → 降溫餘波（2 回合）
//   封鎖期間電車掩體回合 → 降溫餘波（1 回合）
//   降溫餘波完 → 返去時鐘當下階段（留意／搜查／封鎖），時鐘照行，唔取消警戒。
// 每階段玩法唔同：搜查調查加成；封鎖反擊最高但安撫怨氣效果減半（逼你換打法）；
// 降溫餘波反擊退一級、調查照有加成，係喘氣同追真相嘅窗口。獎勵按時鐘最高級計，唔受降溫影響。
export type AlertPhase = "watch" | "search" | "lockdown" | "cooldown";
export const ALERT_PHASE: Record<AlertPhase, { label: string; shape: string }> = {
  watch: { label: "留意", shape: "○" },
  search: { label: "搜查", shape: "◐" },
  lockdown: { label: "封鎖", shape: "⬢" },
  cooldown: { label: "降溫餘波", shape: "◑" },
};
export function alertPhaseFor(loc: LocationDef, turn: number, cooldownUntil: number): AlertPhase {
  const level = effectiveAlert(loc, turn);
  if (level >= 1 && turn <= cooldownUntil) return "cooldown";
  return level === 0 ? "watch" : level === 1 ? "search" : "lockdown";
}
export function alertMods(loc: LocationDef, turn: number, cooldownUntil: number) {
  const level = effectiveAlert(loc, turn);
  const phase = alertPhaseFor(loc, turn, cooldownUntil);
  return {
    level,
    phase,
    counter: phase === "cooldown" ? Math.max(0, level - 1) : level,
    investigate: phase === "watch" ? 0 : phase === "cooldown" ? 2 : level * 2,
    sootheResScale: phase === "lockdown" ? 0.5 : 1,
  };
}
/** 反擊傷害範圍（提示數字同實際結算共用同一條式，ChatGPT P0）：
 *  意圖橫額嘅預計膽量損失同 applyEnemyCounter 嘅擲骰都由呢度出，
 *  改平衡只改一處，提示永遠唔會同實際傷害對唔上。 */
export function counterRange(
  game: GameState,
  b: Pick<Battle, "loc" | "turn" | "phase2" | "firstCase" | "alertCooldownUntil"> &
    Partial<Pick<Battle, "exposure" | "lampOn">>,
  zone: BattleZone,
  kind: string,
): { normal: [number, number]; burst: [number, number]; drain: [number, number] } {
  const mods = alertMods(b.loc, b.turn, b.alertCooldownUntil);
  const atk =
    b.loc.attack +
    (b.phase2 ? 1 : 0) +
    mods.counter +
    exposureMods(b.exposure ?? 20, b.lampOn ?? true, game.stance, gameStanceResonance(game)).counter +
    (b.loc.ruleId === "long-road" && kind === "investigate" ? 1 : 0);
  const reduce =
    (game.skills.includes("p2") ? 1 : 0) +
    (game.skills.includes("m12") ? 1 : 0) +
    (b.firstCase ? 1 : 0);
  const zoneAdj = zone.band === "near" ? 2 : zone.band === "far" ? -2 : 0;
  const raw: [number, number] = [atk - reduce + zoneAdj, atk + 2 - reduce + zoneAdj];
  const coverHalf = (d: number) =>
    zone.cover !== "none" ? Math.max(1, Math.ceil(d / 2)) : Math.max(1, d);
  return {
    normal: [coverHalf(raw[0]), coverHalf(raw[1])],
    // 未打斷又唔入掩體：max(1, raw) ×2；打斷／入掩體／配角守護就係 normal
    burst: [Math.max(1, raw[0]) * 2, Math.max(1, raw[1]) * 2],
    drain: [coverHalf(Math.max(1, raw[0]) + 2), coverHalf(Math.max(1, raw[1]) + 2)],
  };
}
export const fmtRange = (r: [number, number]) => (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`);

/** 進入降溫餘波：只喺搜查／封鎖先觸發；回傳有冇轉換，log 講明邊度去邊度。 */
export function enterAlertCooldown(b: Battle, reason: string, turns: number): boolean {
  const level = effectiveAlert(b.loc, b.turn);
  if (level < 1 || b.turn <= b.alertCooldownUntil) return false;
  const from = ALERT_PHASE[alertPhaseFor(b.loc, b.turn, b.alertCooldownUntil)].label;
  b.alertCooldownUntil = b.turn + turns;
  b.focus = Math.min(FOCUS_MAX, b.focus + 1);
  b.log.push(
    `警戒狀態機：${from} → 降溫餘波（${reason}）。未來 ${turns} 回合反擊退一級、調查真相照有 +2，專注 +1；餘波完會返去時鐘階段，警戒唔會消失。`,
  );
  return true;
}
/** 第一關鍵抉擇（南固臺×陳婆婆）代價唔等下一宗：今案中段（第 6 回合或執念形態）兌現一部分，
 *  成個流程序章→首案→證詞→第二案約 45 分鐘內一定見到代價／回應。 */
export function maybeFirstChoiceBeat(b: Battle, courageCap: number) {
  if (b.loc.id !== "namkoo" || !b.keyChoiceSide || b.consequenceBeatDone) return;
  if (b.turn < 6 && !b.phase2) return;
  b.consequenceBeatDone = true;
  if (b.keyChoiceSide === "private") {
    b.resentment = Math.min(b.loc.resentment, b.resentment + 6);
    b.log.push(
      "第一關鍵抉擇代價（今案中段兌現，唔使等下一宗）：山邊傳嚟陳婆婆把聲，佢仲企喺街口等你。怪事聽到「等唔到」三個字，怨氣 +6——你推開嘅人，已經變成今案嘅壓力。",
    );
  } else {
    b.courageLeft = Math.max(b.courageLeft, Math.min(courageCap, b.courageLeft + 3));
    b.focus = Math.min(FOCUS_MAX, b.focus + 1);
    b.log.push(
      "第一關鍵抉擇回應（今案中段兌現）：鐵閘外傳嚟陳婆婆把聲：「黑貓，我喺度等你，慢慢查。」膽量 +3、專注 +1——即場犧牲嘅夜巡幣，換到有人等嘅底氣。",
    );
  }
}

// 幽靈電車×警戒連動：每 5 回合冷青電車經過一次，車身做流動掩體，
// 嗰回合天光警戒凍結升溫（警戒時鐘停一回合，之後照升，唔係取消警戒）。
// TRAM_PERIOD 喺 game/balance.ts
export const tramPassTurn = (turn: number) => turn % TRAM_PERIOD === 0;
export function effectiveAlert(loc: LocationDef, turn: number): number {
  return alertLevelFor(loc, Math.max(1, turn - Math.floor(turn / TRAM_PERIOD)));
}

// 分層提示防卡死：第 1 層方向、第 2 層戰術、第 3 層直接講下一步（免費，唔罰）
// 配角會用自己口吻俾分層提示（講規律同心態，唔講推理答案）；
// 如果關鍵抉擇揀咗私心推開配角，今案就冇配角提示——後果場面承受，通用提示照有。
export function layeredHint(b: Battle, game: GameState): string {
  const generic = genericHint(b, game);
  const comp = COMPANIONS.find((c) => c.caseIds.includes(b.loc.id));
  if (!comp) return generic;
  const kc = KEY_CHOICES.find((k) => k.locId === b.loc.id);
  const side = kc ? game.keyChoices[kc.id] : undefined;
  if (side === "private") {
    return `${comp.name}俾你推開咗，今案冇佢嘅提示（關鍵抉擇後果）。${generic}`;
  }
  const layer = Math.min(2, b.hintLevel);
  const voice = comp.hints[layer];
  return side === "trust"
    ? `${voice}（${comp.name}喺場外等你，信任守護${b.companionShield ? "仲喺度" : "已用"}。）${generic}`
    : `${voice}${generic}`;
}

export function genericHint(b: Battle, game: GameState): string {
  const intent = b.enemyIntent;
  const adaptThreshold = b.loc.ruleId === "maze" ? 1 : 2;
  const adapted = b.streakKind !== null && b.streak >= adaptThreshold;
  const nextThreshold = DEDUCTION_THRESHOLDS[b.deductionsDone];
  if (b.hintLevel === 0) {
    if (!b.revealed) return "提示（一）方向：你仲未睇穿弱點。先調查或者用職業解法／特殊技揭示弱點，之後先打得痛。";
    if (b.truth < 30) return "提示（一）方向：真相仲好少，硬打只會硬贏。調查同安撫先儲到真相，推理答啱仲有獎勵。";
    return "提示（一）方向：留意意圖預告嘅顏色同形狀，蓄力爆發（▲）要打斷，遮蔽真相（◆）嗰回合唔好硬查。";
  }
  if (b.hintLevel === 1) {
    if (b.exposure >= 85) return "提示（二）戰術：暴露衝入「眾目」，反擊 +2、安撫 −10%。撳「熄燈」再屏息潛行，暴露即刻跌返落嚟；開住燈連打只會越打越嘈。";
    if (b.exposure >= 60) return "提示（二）戰術：暴露去到「暴露」級，反擊 +1，但燈下調查有加成——想追真相就趁而家查，想穩陣就熄燈安撫降暴露。";
    if (adapted) return `提示（二）戰術：怪事已經適應你連用「${b.streakKind}」，下一招換第二種，破適應仲有專注獎勵；閃避／特殊技都可以重置適應。`;
    if (b.focus <= 0) return "提示（二）戰術：專注用晒。攻擊可以回復專注，唔好企喺度捱打。";
    if (intent === "burst") return "提示（二）戰術：怨靈蓄力爆發緊——蓄力期間搖桿走入竹棚／電車站掩體或者拉遠，黑貓定格嗰陣用弱點攻擊／安撫打斷佢條，閃避無敵幀都避到。";
    if (intent === "veil") return "提示（二）戰術：今回合遮蔽真相，調查減半。改用攻擊或者安撫，順便破適應。";
    return `提示（二）戰術：弱點係「${WEAKNESS_LABEL[b.loc.weakness]}」，圍住弱點打；真相去到 ${nextThreshold ?? 100} 就會觸發推理。`;
  }
  const sol = b.loc.classSolutions[game.classId];
  if (!b.classSolutionUsed) return `提示（三）下一步：直接用職業獨有解法「${sol.name}」——${sol.desc}。呢招唔俾反擊，仲重置怪事適應。`;
  if (b.cluesRevealed >= 2 && b.clueSkillCooldown === 0) return `提示（三）下一步：用線索必殺「${b.loc.clueSkill.name}」，${b.loc.clueSkill.desc}，唔俾反擊。`;
  if (b.focus <= 0) return "提示（三）下一步：撳攻擊回復專注，下一回合再調查儲真相。";
  if (intent === "burst" && b.dodgeCooldown === 0) return "提示（三）下一步：撳閃避無敵幀避開蓄力爆發，或者用弱點攻擊打斷。";
  return "提示（三）下一步：調查儲真相去觸發推理；推理嗰陣記住街坊證詞，排除最戲劇化、最唔合常理嗰個選項。";
}
