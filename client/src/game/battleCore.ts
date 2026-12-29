// ============================================================
// 夜巡香港 — 戰鬥結算核心（v0.16.1 打法模擬前置抽取）
// ============================================================
// 開戰／玩家招式／怨靈反擊／推理／夜間規律／燈火開關／
// 結案獎勵全部喺呢度，純函數零 React/DOM：App 只負責
// lock、音效、setState 同存檔寫入；scripts/simulate-stances.ts
// 用同一套結算加固定種子跑打法模擬，唔抄公式。
// 所有隨機位經 rng 注入（預設 Math.random，玩法數值不變）：
// 調查／安撫擲骰、攻擊傷害、反擊傷害、重訪形態、掉落。
// ============================================================

import {
  COMPANIONS,
  FIRST_CASE_SLICE,
  KEY_CHOICES,
  LOCATIONS,
  SKILLS,
  type LocationDef,
} from "./content";
import { isEquippedId } from "./growth";
import { actionRejected } from "./engine";
import { marketItemById } from "./nightMarket";
import { hasTalent, type GameState } from "./save";
import {
  firstCaseChoiceDef,
  firstCaseClearReward,
  firstCaseEvaluation,
  firstCaseRewardText,
} from "./firstCase";
import { DEDUCTION_THRESHOLDS, DROP_PITY_MAX, FOCUS_MAX } from "./balance";
import {
  applyDrop,
  caseDropChance,
  dropResultText,
  pickDropId,
  quickDropChance,
  type DropResult,
} from "./equipment";
import { clamp100, gainXp } from "./progression";
import {
  ALERT_LABEL,
  ALERT_PHASE,
  alertMods,
  alertPhaseFor,
  applyExposure,
  counterRange,
  effectiveAlert,
  enterAlertCooldown,
  exposureMods,
  gameStanceResonance,
  intentFor,
  interruptsBurst,
  investigateChance,
  layeredHint,
  maybeFirstChoiceBeat,
  sootheChance,
  tramPassTurn,
  type Battle,
  type BattleZone,
} from "./battleRules";
import { stanceById } from "./stance";
import { techniqueById, techniqueUnlocked, unlockedTechniques } from "./technique";

export type BattleRng = () => number;
export interface BattleStats {
  courage: number;
  knowledge: number;
  luck: number;
}
export type BattleOutcome = "truth" | "hard" | "retreat";
export type BattleActionKind =
  | "attack"
  | "investigate"
  | "soothe"
  | "special"
  | "flee"
  | "clue-skill"
  | "dodge"
  | "stealth"
  | "class-solution"
  | "night-rule"
  | "active"
  | "technique";

export interface CreateBattleOptions {
  choiceSideOverride?: "private" | "trust";
  quick?: boolean;
  /** 異色夜巡閘門（六宗全破）；唔俾就由存檔推算 */
  allCleared?: boolean;
  rng?: BattleRng;
}
export interface CreateBattleResult {
  battle: Battle;
  /** 延遲後果即場派嘅夜巡幣（App 寫入存檔） */
  delayedCoinGain: number;
  delayedIds: string[];
  consumedTeaBuff: boolean;
  consumedMarketBuff: boolean;
}
export interface FinishBattleResult {
  battle: Battle;
  game: GameState;
  drops: DropResult[];
  xpGain: number;
  coinGain: number;
}
export interface BattleStepResult {
  battle: Battle;
  outcome: BattleOutcome | null;
  status: "resolved" | "outcome" | "rejected" | "noop";
  rejectedMessage?: string;
}

/** 注入 rng 嘅整數擲骰（同 progression.rand 同一分佈） */
export function randInt(rng: BattleRng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

// ---------- ATB 節奏（App 計時同模擬共用同一把尺） ----------
export function battlePlayerPeriod(game: GameState, battle: Battle): number {
  return battle.quick ? 1.7 : game.classId === "patrol" ? 2.85 : game.classId === "medium" ? 3.1 : 3.0;
}
export function battleEnemyPeriod(battle: Battle): number {
  const alertNow = effectiveAlert(battle.loc, battle.turn);
  return battle.quick
    ? 2.4 + (battle.enemyIntent === "burst" ? 0.5 : 0)
    : (battle.firstCase ? 5.2 : battle.loc.boss ? 3.3 : 3.7) *
        (battle.phase2 ? 0.88 : 1) *
        (1 - 0.05 * alertNow) +
        (battle.enemyIntent === "burst" ? 0.7 : 0);
}
/** 出招推後怨靈條（打斷節奏）；夜間規律定格唔推、唔耗行動條 */
export function battleActionPushback(game: GameState, kind: BattleActionKind): number {
  return kind === "special" || kind === "clue-skill" || kind === "class-solution" || kind === "active"
    ? 25
    : kind === "technique"
      ? 15
      : kind === "attack" || kind === "soothe"
        ? 12
        : kind === "stealth"
          ? 30
          : kind === "dodge"
            ? 10 + (hasTalent(game, "t-cover-hand") ? 10 : 0)
            : kind === "investigate"
              ? 5
              : 0;
}

export function createBattle(
  game: GameState,
  stats: BattleStats,
  locIn: LocationDef,
  opts: CreateBattleOptions = {},
): CreateBattleResult {
  const { choiceSideOverride, quick = false, rng = Math.random } = opts;
  const allCleared = opts.allCleared ?? LOCATIONS.every((l) => game.cleared[l.id]);
  const revisit = !quick && game.cleared[locIn.id] === "truth";
  const revisitState: Battle["revisitState"] = revisit
    ? rng() < 0.5
      ? "blackout"
      : "maze"
    : "none";
  const altNight = !quick && game.altNight && allCleared;
  const loc: LocationDef = {
    ...locIn,
    resentment: Math.round(
      locIn.resentment * (revisit ? 1.2 : 1) * (altNight ? 1.3 : 1),
    ),
    attack: locIn.attack + (revisit ? 1 : 0) + (altNight ? 1 : 0),
    intentPattern:
      revisitState === "maze"
        ? [...locIn.intentPattern.slice(3), ...locIn.intentPattern.slice(0, 3)]
        : locIn.intentPattern,
  };
  if (quick) {
    // 雜魚戰：街頭雜魚影，15-30 秒打完，唔影響主線進度
    loc.name = "街頭雜魚影";
    loc.enemyName = "雜魚影";
    loc.district = `${locIn.district} · 街頭`;
    loc.ruleName = "街頭快戰";
    loc.ruleDesc = "雜魚影冇乜執念：真相儲到 40 或者怨氣歸零就打散，15–30 秒搞掂。";
    loc.deepGoal = "打散阻路嘅雜魚影，唔使查佢身世。";
    loc.taboo = "冇禁忌，快手搞掂就得。";
    loc.resentment = 42;
    loc.attack = 3;
    loc.intro = "街角竄出一團雜魚影，冇乜執念，純粹阻路。快手打散佢，15-30 秒搞掂，攞少少經驗同夜巡幣。";
  }
  // 上一宗結局影響後續：真相結局檔案互通，硬贏怨氣未散
  const idx = LOCATIONS.findIndex((l) => l.id === loc.id);
  const prev = idx > 0 ? LOCATIONS[idx - 1] : undefined;
  const prevEnding = !quick && prev ? game.cleared[prev.id] : undefined;
  if (!revisit && prevEnding === "hard") loc.resentment += 10;
  // 關鍵犧牲選擇後果（場面承受）：私心真相快但怨氣更旺、冇配角提示；
  // 信任犧牲夜巡幣（唔夠就今場膽量 −3），換配角場外守護 + 分層提示。
  const kc = quick ? undefined : KEY_CHOICES.find((k) => k.locId === loc.id);
  const keyChoiceSide: Battle["keyChoiceSide"] =
    kc && !game.cleared[loc.id]
      ? (choiceSideOverride ?? game.keyChoices[kc.id] ?? null)
      : null;
  const firstCase = !quick && loc.id === "choihung" && !game.cleared[loc.id];
  const sliceChoice = firstCase ? firstCaseChoiceDef(game) : null;
  if (sliceChoice)
    loc.resentment = Math.max(1, loc.resentment + sliceChoice.resentmentDelta);
  if (keyChoiceSide === "private") loc.resentment += 12;
  const testimony = !quick && game.questsDone.includes(loc.testimonyQuestId);
  const retained = quick || revisit ? 0 : (game.retainedTruth[loc.id] ?? 0);
  let startTruth = quick ? 10 : (game.skills.includes("r1") ? 8 : 0) + (game.skills.includes("m8") ? 6 : 0) + (hasTalent(game, "t-scene-restore") ? 5 : 0) + retained;
  if (!revisit && prevEnding === "truth") startTruth += 6;
  if (testimony) startTruth += 6;
  if (sliceChoice) startTruth += sliceChoice.truthBonus;
  if (keyChoiceSide === "private") startTruth += 10;
  // 非對稱代價延遲兌現：上一宗關鍵抉擇嘅後果，今宗入場先兌現（私心代價／信任回報）
  const delayedLogs: string[] = [];
  const delayedNow = quick ? [] : KEY_CHOICES.filter((k) => {
    const kIdx = LOCATIONS.findIndex((l) => l.id === k.locId);
    return (
      idx === kIdx + 1 &&
      game.keyChoices[k.id] &&
      !game.delayedApplied.includes(k.id) &&
      !revisit
    );
  });
  let delayedCoins = 0;
  for (const k of delayedNow) {
    if (game.keyChoices[k.id] === "private") {
      loc.resentment += 8;
      delayedLogs.push(`（後果融入今案調查，唔另開場面）${k.privateDelayed}後果回應：${k.privateDelayedResponse}`);
    } else {
      startTruth += 8;
      delayedCoins += 45;
      delayedLogs.push(`（後果融入今案調查，唔另開場面）${k.trustDelayed}後果回應：${k.trustDelayedResponse}`);
    }
  }
  if (altNight && game.keyChoices["kc-tuenmun"] === "private") {
    loc.resentment += 8;
    delayedLogs.push("異色夜巡：強叔嗰晚等到天光嘅事，怪事仲記得，怨氣 +8。私心嘅延遲代價，通關之後都跟住黑貓。");
  }
  const delayedIds = delayedNow.map((k) => k.id);
  const revealed =
    game.skills.includes("r4") ||
    game.classId === "patrol" ||
    Boolean(sliceChoice?.revealWeakness);
  const teaBuff = game.teaBuff;
  // 更樓夜市小食：下一場一次性 buff，同奶茶分開計可以疊加，
  // 開戰即消耗（結算唔寫返，見 finishBattle）。
  const marketItem = marketItemById(game.market.buff);
  const marketFx = marketItem?.effects ?? {};
  const retreats = game.retreatStreak[loc.id] ?? 0;
  const battle: Battle = {
    loc,
    resentment: loc.resentment,
    truth: startTruth + (marketFx.truth ?? 0),
    courageLeft:
      stats.courage +
      (teaBuff ? 5 : 0) +
      (marketFx.courage ?? 0) +
      (retreats >= 2 ? 4 : 0) -
      (keyChoiceSide === "trust" && choiceSideOverride && game.coins < 30 ? 3 : 0),
    turn: 1,
    revealed: revealed || Boolean(marketFx.revealWeakness),
    specialLeft:
      (game.skills.includes("m2") ? 2 : 1) + (game.skills.includes("p15") ? 1 : 0) + (isEquippedId(game.equippedSlots, "city-key") ? 1 : 0),
    burstShieldUsed: false,
    log: [
      revisit
        ? revisitState === "blackout"
          ? `重訪「${loc.name}」——今晚停電，成個場黑晒，強光弱點加成失效，但調查真相額外 +6。回聲重演，怪事比上次更強，獎勵同掉落都更高。`
          : `重訪「${loc.name}」——今晚鬼打牆，怪事意圖次序完全唔同。回聲重演，怪事比上次更強，獎勵同掉落都更高。`
        : loc.intro,
      ...(altNight ? ["異色夜巡：怪事怨氣同反擊大幅提升，獎勵雙倍。黑貓頸圈泛住異色光。"] : []),
      `本案規則「${loc.ruleName}」：${loc.ruleDesc}`,
      "燈火噪音：一更起更，提燈入場（暴露 20）。開燈調查／攻擊照得清但暴露每回合升；熄燈安撫穩、反擊輕但調查難。攻擊最嘈、安撫最靜、屏息潛行降暴露；三更後夜深聲傳得遠，噪音 ×1.5 計。暴露衝入「眾目」會引街坊圍觀增援，成場守住「隱蔽」結案有獎勵。燈火掣喺暴露條隔籬，隨時開熄唔耗行動條。",
      `夜巡技法（三線共用工具，唔係門檻）：${unlockedTechniques(Object.keys(game.cleared).length).map((t) => `「${t.name}」${t.effect}`).join("；")}。每場每招一次、專注 −1，喺「更多招式」入面；唔用都過到任何主線。`,
      ...(game.stance !== "balanced" ? [`夜巡打法「${stanceById(game.stance).name}」生效${gameStanceResonance(game) ? "（共鳴中）" : ""}：${stanceById(game.stance).benefit}。代價：${stanceById(game.stance).cost}。打法喺成長頁免費切換，戰鬥入面換唔到。`] : []),
      "半即時 ATB：黑貓同怨靈行動條即時增長，黑貓滿條即定格揀招；蓄力期間左半拖曳走位、右半拖曳轉鏡頭，怨靈蓄力預警嗰陣走入竹棚／電車站掩體或者拉遠，定格用右下圓掣攻擊／閃避／技能或者下面招式打斷佢條。",
      ...(prevEnding === "truth" && !revisit
        ? ["上一宗真相結局檔案互通，入場真相 +6。"]
        : prevEnding === "hard" && !revisit
          ? ["上一宗硬贏怨氣未散，呢宗怪事怨氣 +10。"]
          : []),
      ...(testimony ? [`街坊證詞在手，入場真相 +6，推理有提示。`] : []),
      ...(retained > 0 ? [`上一更線索保留，入場真相 +${retained}，唔使由頭查。`] : []),
      `要查清：${loc.deepGoal}`,
      ...(firstCase
        ? [
            "首案守護：反擊 −1、調查真相 +3，慢慢查，撤退唔扣嘢。",
            sliceChoice
              ? `第一案垂直切片完成：3 調查位禁忌三線索齊、2 靈視開齊，你揀咗「${sliceChoice.label}」。${sliceChoice.outcomeTitle}：${sliceChoice.outcome}入場真相 +${sliceChoice.truthBonus}、怨氣 ${sliceChoice.resentmentDelta > 0 ? "+" : ""}${sliceChoice.resentmentDelta}${sliceChoice.focusBonus ? `、專注 +${sliceChoice.focusBonus}` : ""}${sliceChoice.revealWeakness ? "、弱點已揭示" : ""}；線索必殺「${loc.clueSkill.name}」已解鎖。結案兌現：真相結局再派${firstCaseRewardText(sliceChoice.clearReward.truth)}，硬贏派${firstCaseRewardText(sliceChoice.clearReward.hard)}。`
              : `禁忌記住：${loc.taboo}調查揭線索嗰陣，留意腳步聲停喺第幾下。`,
          ]
        : []),
      ...(kc && keyChoiceSide
        ? [
            keyChoiceSide === "private" ? kc.privateScene : kc.trustScene,
            keyChoiceSide === "private"
              ? `關鍵抉擇後果（私心，非對稱：即時得益、延遲代價）：入場真相 +10，但怪事怨氣 +12，${COMPANIONS.find((c) => c.id === kc.companionId)?.name ?? "配角"}今案唔會俾提示；代價未完——下一宗案調查入面兌現（怨氣 +8），唔另開後果場面。永久證據「${kc.evidencePrivate.name}」已入檔案，唔可以刪。`
              : `關鍵抉擇後果（信任，非對稱：即時犧牲、延遲回報）：你犧牲咗${choiceSideOverride ? (game.coins >= 30 ? " 30 夜巡幣" : "僅有嘅夜巡幣，入場膽量 −3") : "時間同夜巡幣"}，換${COMPANIONS.find((c) => c.id === kc.companionId)?.name ?? "配角"}喺場外等你——蓄力爆發嗰陣佢會叫你一聲，擋一次爆發；下一宗案調查入面仲有延遲回報（夜巡幣 +45、真相 +8），唔另開後果場面。永久證據「${kc.evidenceTrust.name}」已入檔案。`,
          ]
        : []),
      ...delayedLogs,
      ...(() => {
        const comp = COMPANIONS.find((c) => c.caseIds.includes(loc.id));
        const memory = comp ? game.companionMemory[comp.id] : undefined;
        return comp && memory
          ? [`${comp.name}記得你之前嘅選擇（「${memory}」），出發前特登提你：「黑貓，呢宗案同你私心有關，唔好自己死頂，記得返嚟飲奶茶。」`]
          : comp
            ? [`${comp.name}（${comp.role}）同呢宗案有關，未同佢傾過偈。${comp.meetHint}`]
            : [];
      })(),
      ...(teaBuff ? ["茶餐廳奶茶生效：今場膽量 +5。"] : []),
      ...(marketItem
        ? [`更樓夜市「${marketItem.name}」生效：${marketItem.effectText.replace("下一場戰鬥", "今場")}。`]
        : []),
      ...(retreats >= 2
        ? [`連敗提示：你喺呢宗案撤退咗 ${retreats} 次，街坊打氣膽量 +4。線索唔會永久錯過——證詞支線之後做都得，調查連續失敗 3 次必揭線索。卡關撳分層提示，已經幫你開到第 2 層。`]
        : []),
      ...(revealed || marketFx.revealWeakness ? [`黑貓瞳孔一縮，你一眼睇穿：${loc.weaknessHint}`] : []),
      ...(game.skills.includes("r1") ? ["翻過舊報紙，入場真相 +8。"] : []),
    ],
    over: null,
    rewardText: "",
    drops: [],
    focus: (game.skills.includes("r8") ? 4 : 3) + (hasTalent(game, "t-startle") ? 1 : 0) + (sliceChoice?.focusBonus ?? 0) + (marketFx.focus ?? 0),
    phase2: false,
    streakKind: null,
    streak: 0,
    weaknessHits: 0,
    guardTurns: 0,
    cluesRevealed: sliceChoice ? FIRST_CASE_SLICE.spots.length : 0,
    deductionsDone: 0,
    deductionsCorrect: 0,
    pendingDeduction: false,
    revisit,
    altNight,
    revisitState,
    clueSkillCooldown: 0,
    dodgeCooldown: 0,
    classSolutionUsed: false,
    eliminateNext: false,
    hintLevel: (game.retreatStreak[loc.id] ?? 0) >= 2 ? 1 : 0,
    alertPeak: 0,
    investigateFails: 0,
    nightRuleUsed: false,
    pendingNightRule: false,
    secretEchoed: false,
    firstCase,
    keyChoiceSide,
    companionShield: keyChoiceSide === "trust",
    alertCooldownUntil: 0,
    consequenceLine:
      delayedNow[0] && game.keyChoices[delayedNow[0].id]
        ? game.keyChoices[delayedNow[0].id] === "private"
          ? delayedNow[0].privateDelayedResponse
          : delayedNow[0].trustDelayedResponse
        : kc && keyChoiceSide
          ? keyChoiceSide === "private"
            ? kc.privateResponse
            : kc.trustResponse
          : null,
    consequenceBeatDone: false,
    enemyIntent: intentFor(loc, 1, false),
    enemyInterrupted: false,
    enemySootheOk: false,
    dodgeWindow: false,
    finalQuestion: false,
    lastKind: null,
    chain: 0,
    quick,
    activesUsed: [],
    techniquesUsed: [],
    stealthCooldown: 0,
    stealthBonus: false,
    exposure: quick ? 10 : 20,
    lampOn: true,
    exposurePeak: quick ? 10 : 20,
  };
  return {
    battle,
    delayedCoinGain: delayedCoins,
    delayedIds,
    consumedTeaBuff: teaBuff,
    consumedMarketBuff: Boolean(marketItem),
  };
}

export function finishBattleCore(
  game: GameState,
  stats: BattleStats,
  b: Battle,
  outcome: BattleOutcome,
  rng: BattleRng = Math.random,
): FinishBattleResult {
  const firstClear = !game.cleared[b.loc.id];
  let rewardText = "";
  let delayedFinaleLog: string[] = [];
  let dropResults: DropResult[] = [];
  let rewardXp = 0;
  let rewardCoins = 0;
  // 紙紮手機：結案夜巡幣 +10%（強化每級再 +2%）
  const phoneMult =
    isEquippedId(game.equippedSlots, "paper-phone")
      ? 1.1 + (game.equipLevels["paper-phone"] ?? 0) * 0.02
      : 1;
  // 奶茶／夜市增益喺開戰時已消耗，結算唔可以寫返
  let next: GameState = {
    ...game,
    battles: game.battles + 1,
    teaBuff: false,
    market: { ...game.market, buff: null },
  };
  if (b.quick && outcome !== "retreat") {
    const archiveMult = game.classId === "reporter" ? 1.15 : 1; // 記者檔案獎勵加成 +15%
    const xpGain = Math.round((outcome === "truth" ? 24 : 18) * archiveMult * (hasTalent(game, "t-tea-network") ? 1.1 : 1));
    const coinGain = Math.round((outcome === "truth" ? 20 : 14) * archiveMult * phoneMult * (hasTalent(game, "t-tip-off") ? 1.1 : 1));
    const { state, leveled } = gainXp(next, xpGain);
    next = { ...state, coins: state.coins + coinGain };
    // 雜魚快戰掉落：細機率，唔出傳聞遺物；重複照樣轉強化／換幣
    if (rng() * 100 < quickDropChance(stats.luck ?? 5)) {
      const applied = applyDrop(next, pickDropId({ allowLegendary: false, ownedIds: game.equipment, equipLevels: game.equipLevels }, rng));
      next = applied.state;
      dropResults = [applied.result];
    }
    rewardText =
      `雜魚影打散！${archiveMult > 1 ? "記者檔案獎勵 +15%！" : ""}經驗 +${xpGain}、夜巡幣 +${coinGain}` +
      (dropResults.length ? `。${dropResults.map(dropResultText).join("；")}` : "") +
      (leveled ? `。升級！而家 Lv.${next.level}，技能點 +${leveled}。` : "。");
    return {
      battle: { ...b, log: [...b.log, "雜魚影散成一陣夜霧，街道回復平靜。"], over: outcome, rewardText, drops: dropResults },
      game: next,
      drops: dropResults,
      xpGain,
      coinGain,
    };
  }
  if (outcome === "retreat") {
    const retained = b.quick ? 0 : Math.min(20, Math.floor(b.truth * 0.3));
    if (retained > (next.retainedTruth[b.loc.id] ?? 0)) {
      next = { ...next, retainedTruth: { ...next.retainedTruth, [b.loc.id]: retained } };
    }
    next = {
      ...next,
      retreatStreak: {
        ...next.retreatStreak,
        [b.loc.id]: (next.retreatStreak[b.loc.id] ?? 0) + 1,
      },
    };
    rewardText = `退返燈光之下，失敗唔扣任何嘢${retained > 0 ? `，線索保留（再入場真相 +${retained}）` : ""}。撳下面即刻再查，15 秒內返到戰場。`;
  } else {
    let xpGain = Math.round(b.loc.xp * (outcome === "truth" ? 1 : 0.6) * (firstClear ? 1 : 0.5));
    let coinGain = Math.round(b.loc.coins * (outcome === "truth" ? 1 : 0.6) * (firstClear ? 1 : 0.5));
    if (outcome === "truth" && game.skills.includes("m6")) {
      xpGain = Math.round(xpGain * 1.5);
      coinGain = Math.round(coinGain * 1.5);
    }
    if (game.skills.includes("r3")) {
      xpGain = Math.round(xpGain * 1.3);
      coinGain = Math.round(coinGain * 1.3);
    }
    if (outcome === "truth" && game.skills.includes("r6")) xpGain += 40;
    if (outcome === "truth" && game.skills.includes("r12")) xpGain += 20;
    if (game.skills.includes("r15")) {
      xpGain = Math.round(xpGain * 1.2);
      coinGain = Math.round(coinGain * 1.2);
    }
    const perfectDeduction = b.deductionsCorrect >= b.loc.deductions.length;
    if (perfectDeduction) {
      xpGain = Math.round(xpGain * 1.25);
      coinGain = Math.round(coinGain * 1.25);
    }
    if (b.revisit) {
      xpGain = Math.round(xpGain * 1.4);
      coinGain = Math.round(coinGain * 1.4);
    }
    if (b.altNight) {
      xpGain *= 2;
      coinGain *= 2;
    }
    // 天光警戒升溫之下完成案件，獎勵按警戒級別加成（風險換回報，唔係硬罰）
    if (b.alertPeak > 0) {
      xpGain = Math.round(xpGain * (1 + b.alertPeak * 0.1));
      coinGain = Math.round(coinGain * (1 + b.alertPeak * 0.1));
    }
    // 燈火噪音跨場結算：成場守住隱蔽（暴露峰值 <30）獎勵 +10%；
    // 眾目之下結案唔罰獎勵，改稀有掉落加成（高風險高回報）
    const stealthClear = b.exposurePeak < 30;
    if (stealthClear) {
      xpGain = Math.round(xpGain * 1.1);
      coinGain = Math.round(coinGain * 1.1);
    }
    if (game.classId === "reporter") {
      // 記者職業特性：檔案獎勵加成，結案經驗同夜巡幣 +15%（同技能加成疊加）
      xpGain = Math.round(xpGain * 1.15);
      coinGain = Math.round(coinGain * 1.15);
    }
    const innerTruth = outcome === "truth" && perfectDeduction;
    coinGain = Math.round(coinGain * phoneMult * (hasTalent(game, "t-tip-off") ? 1.1 : 1));
    if (hasTalent(game, "t-tea-network")) xpGain = Math.round(xpGain * 1.1);
    // 第一案選擇結案兌現：守／破禁忌獎勵唔同，只喺首通派一次，
    // 撤退同重訪都唔會重派（firstClear 先成立）。
    const sliceClearBonus =
      firstClear && b.loc.id === FIRST_CASE_SLICE.caseId
        ? firstCaseClearReward(game.firstCaseSlice.choice, outcome)
        : null;
    if (sliceClearBonus) {
      xpGain += sliceClearBonus.xp;
      coinGain += sliceClearBonus.coins;
    }
    rewardXp = xpGain;
    rewardCoins = coinGain;
    // 裝備掉落：首通必掉招牌裝備，仲有半機率額外擲多件；
    // 之後結案按掉落率擲池，連續冇掉落夠保底就必掉。
    // 稀有加成：真相結局／推理全對／異色／Boss／警戒越高，法器同遺物越易出。
    const rarityBonus =
      (outcome === "truth" ? 6 : 0) +
      (perfectDeduction ? 6 : 0) +
      (b.altNight ? 8 : 0) +
      (b.loc.boss ? 6 : 0) +
      b.alertPeak * 3 +
      (b.exposurePeak >= 85 ? 4 : 0); // 眾目之下結案，稀有掉落加成
    const dropChance = caseDropChance(stats.luck ?? 5, {
      revisit: b.revisit,
      altNight: b.altNight,
      truth: outcome === "truth",
      perfect: perfectDeduction,
      alertPeak: b.alertPeak,
    });
    const pityGuaranteed = next.dropPity >= DROP_PITY_MAX - 1;
    const dropIds: string[] = [];
    if (firstClear) {
      dropIds.push(b.loc.dropId);
      if (rng() * 100 < dropChance / 2) {
        dropIds.push(pickDropId({ signatureId: b.loc.dropId, rarityBonus, ownedIds: game.equipment, equipLevels: game.equipLevels }, rng));
      }
    } else if (pityGuaranteed || rng() * 100 < dropChance) {
      dropIds.push(pickDropId({ signatureId: b.loc.dropId, rarityBonus, ownedIds: game.equipment, equipLevels: game.equipLevels }, rng));
    }
    const { state, leveled } = gainXp(next, xpGain);
    next = {
      ...state,
      coins: state.coins + coinGain,
      cleared: {
        ...state.cleared,
        [b.loc.id]: outcome === "truth" ? "truth" : state.cleared[b.loc.id] ?? "hard",
      },
      dropPity: dropIds.length > 0 ? 0 : Math.min(DROP_PITY_MAX, state.dropPity + 1),
      truthEndings: state.truthEndings + (outcome === "truth" && firstClear ? 1 : 0),
      innerTruths:
        innerTruth && !state.innerTruths.includes(b.loc.id)
          ? [...state.innerTruths, b.loc.id]
          : state.innerTruths,
      retainedTruth: Object.fromEntries(
        Object.entries(state.retainedTruth).filter(([id]) => id !== b.loc.id),
      ),
      retreatStreak: Object.fromEntries(
        Object.entries(state.retreatStreak).filter(([id]) => id !== b.loc.id),
      ),
    };
    // 掉落逐件套入（新裝備／重複強化／滿級換幣，順序結算）
    for (const id of dropIds) {
      const applied = applyDrop(next, id);
      next = applied.state;
      dropResults.push(applied.result);
    }
    // 終章關鍵抉擇延遲兌現（冇下一宗，結案嗰陣兌現；私心代價跟去異色夜巡）
    const finaleKc = KEY_CHOICES.find((k) => k.locId === b.loc.id);
    if (
      b.loc.id === "tuenmun" && firstClear && finaleKc &&
      game.keyChoices[finaleKc.id] && !game.delayedApplied.includes(finaleKc.id)
    ) {
      const side = game.keyChoices[finaleKc.id];
      if (side === "trust") next = { ...next, coins: next.coins + 45 };
      next = { ...next, delayedApplied: [...new Set([...next.delayedApplied, finaleKc.id])] };
      delayedFinaleLog = [
        side === "trust" ? finaleKc.trustDelayed : finaleKc.privateDelayed,
        `後果回應：${side === "trust" ? finaleKc.trustDelayedResponse : finaleKc.privateDelayedResponse}`,
      ];
    }
    rewardText =
      (innerTruth ? "裏真相達成！" : perfectDeduction ? "推理全對，獎勵 +25%！" : "") +
      (b.altNight ? "異色夜巡獎勵雙倍！" : "") +
      (b.alertPeak > 0 ? `天光警戒 Lv.${b.alertPeak} 之下完成，獎勵 +${b.alertPeak * 10}%！` : "") +
      (stealthClear ? "隱蔽結案：成場暴露守喺 30 以下，獎勵 +10%！" : b.exposurePeak >= 85 ? "眾目之下結案：稀有掉落加成已計。" : "") +
      (game.classId === "reporter" ? "記者檔案獎勵 +15%！" : "") +
      (sliceClearBonus
        ? (() => {
            const evaluation = firstCaseEvaluation({
              choiceId: game.firstCaseSlice.choice,
              outcome,
              deductionsCorrect: b.deductionsCorrect,
              deductionsTotal: b.loc.deductions.length,
            });
            return `第一案選擇兌現（${firstCaseChoiceDef(game)?.outcomeTitle ?? "第七下抉擇"}）：${firstCaseRewardText(sliceClearBonus)}已計入總數。評價 ${evaluation.grade}（${evaluation.score} 分）「${evaluation.title}」：${evaluation.feedback}`;
          })()
        : "") +
      `經驗 +${xpGain}、夜巡幣 +${coinGain}` +
      (pityGuaranteed && !firstClear && dropResults.length ? "（保底掉落！）" : "") +
      (dropResults.length
        ? `。${dropResults.map(dropResultText).join("；")}`
        : `。今次冇裝備掉落，保底進度 ${next.dropPity}/${DROP_PITY_MAX}（連續 ${DROP_PITY_MAX - 1} 宗冇掉，下一宗必掉）`) +
      (leveled ? `。升級！而家 Lv.${next.level}，技能點 +${leveled}，去技能樹點啦。` : "。");
  }
  const innerTruthLog =
    outcome === "truth" && b.deductionsCorrect >= b.loc.deductions.length ? [b.loc.innerTruth] : [];
  const secretCount = LOCATIONS.filter((l) => next.cleared[l.id]).length;
  const secretLog =
    outcome !== "retreat" && firstClear
      ? [
          `黑貓私心檔案（${secretCount}/${LOCATIONS.length}）：${b.loc.catSecret}`,
          ...(b.loc.id === "tuenmun" && outcome === "truth"
            ? [
                (() => {
                  const trustCount = Object.values(next.keyChoices).filter((v) => v === "trust").length;
                  const privateCount = Object.values(next.keyChoices).filter((v) => v === "private").length;
                  const names =
                    COMPANIONS.filter((c) => next.companionMemory[c.id]).map((c) => c.name).join("、") ||
                    "茶餐廳盞燈";
                  if (trustCount >= 2)
                    return `霧散嗰陣，總站盞燈亮住，${names}都喺度等黑貓返嚟。關鍵抉擇 ${trustCount} 次揀信任——黑貓終於明：俾人等唔係負擔，係有人願意企喺燈下面。夜巡唔再係驚冇人等，係陪成條街過夜。`;
                  if (privateCount >= 2)
                    return `霧散嗰陣，黑貓自己企喺總站，鈴鐺響咗一聲，冇人應。關鍵抉擇 ${privateCount} 次揀私心，佢查清咗所有怪事，唯獨未查清自己嗰句「驚冇人等」。茶餐廳盞燈仲亮住——下一次，試下俾人等。`;
                  return `霧散嗰陣，黑貓諗起${names}——原來已經有人等緊佢返去。夜巡唔再係驚冇人等，係陪成條街過夜。`;
                })(),
              ]
            : []),
        ]
      : [];
  const sliceChoice =
    b.loc.id === FIRST_CASE_SLICE.caseId && firstClear ? firstCaseChoiceDef(game) : null;
  const firstCaseEndingLog = sliceChoice
    ? [
        outcome === "retreat"
          ? `第一案選擇保留：「${sliceChoice.label}」唔會因撤退而改，${sliceChoice.outcomeTitle}等你再入案兌現。`
          : outcome === "truth"
            ? sliceChoice.endingTruth
            : sliceChoice.endingHard,
      ]
    : [];
  return {
    battle: {
      ...b,
      log: [...b.log, ...innerTruthLog, ...delayedFinaleLog, ...firstCaseEndingLog, ...secretLog],
      over: outcome,
      rewardText:
        sliceChoice && outcome === "retreat"
          ? `${sliceChoice.outcomeTitle}未兌現：撤退唔派結案獎勵，選擇保留，再入案打完先派。${rewardText}`
          : rewardText,
      drops: dropResults,
    },
    game: next,
    drops: dropResults,
    xpGain: rewardXp,
    coinGain: rewardCoins,
  };
}

// 半即時 ATB：怨靈行動條滿先出手，結算用返原本反擊邏輯——
// 蓄力爆發打斷／掩體／配角守護、吸取膽量、遮蔽真相全部保留，
// 只係出手時機由「玩家每招之後」變成「怨靈條滿嗰刻」，站位以嗰刻為準。
export function applyEnemyCounter(
  game: GameState,
  b: Battle,
  zone: BattleZone,
  kind: string,
  interrupted: boolean,
  sootheOk: boolean,
  rng: BattleRng = Math.random,
): void {
  const loc = b.loc;
  const intent = b.enemyIntent;
  const inCover = zone.cover !== "none";
  if (b.dodgeWindow) {
    b.dodgeWindow = false;
    b.log.push("怨靈行動條滿，出手——但黑貓有免反擊保護（閃避無敵幀／答啱推理定住佢），成下避開晒，膽量冇扣！");
    return;
  }
  // 警戒狀態機：反擊按階段計（降溫餘波退一級），唔係硬 Game Over。
  // 傷害喺 counterRange 預告範圍入面擲，提示數字同實際永遠對得上。
  const range = counterRange(game, b, zone, kind);
  let dmg = randInt(rng, range.normal[0], range.normal[1]);
  const coverName = zone.cover === "scaffold" ? "竹棚掩體" : "電車站掩體";
  if (intent === "burst") {
    if (game.skills.includes("p3") && !b.burstShieldUsed) {
      b.burstShieldUsed = true;
      dmg = 0;
      b.log.push("怨氣爆發！但你鐵膽頂住，毫髮無損。");
    } else if (interrupted) {
      b.log.push(`你打斷咗蓄力爆發！只受正常反擊，膽量 −${dmg}${inCover ? `（${coverName}擋咗一半）` : ""}。`);
      b.courageLeft -= dmg;
    } else if (b.companionShield) {
      b.companionShield = false;
      const comp = COMPANIONS.find((c) => c.caseIds.includes(loc.id));
      b.log.push(
        `蓄力爆發就嚟到——場外傳嚟${comp?.name ?? "街坊"}把聲：「黑貓，左邊！」你即刻閃開，爆發擦身而過，只受正常反擊膽量 −${dmg}。信任守護用咗，佢仲喺出面等你。`,
      );
      b.courageLeft -= dmg;
    } else if (inCover) {
      b.courageLeft -= dmg;
      b.log.push(`蓄力爆發冇打斷，但你縮喺${coverName}後面，爆發俾掩體擋住大半！膽量 −${dmg}。走位都係一種打斷。`);
    } else {
      dmg = randInt(rng, range.burst[0], range.burst[1]);
      b.courageLeft -= dmg;
      b.log.push(`蓄力爆發冇打斷，成個場都震一震！膽量 −${dmg}。下次走入竹棚／電車站掩體，或者拉遠距離。`);
    }
  } else if (intent === "drain") {
    if (interrupted || sootheOk) {
      // 統一打斷規則：打斷招式阻止吸取，只受正常反擊，怨氣唔回復
      b.courageLeft -= dmg;
      b.log.push(`${loc.enemyName}想吸你膽量俾你打斷咗，只受正常反擊膽量 −${dmg}，怨氣冇回復。`);
    } else {
      dmg = randInt(rng, range.drain[0], range.drain[1]);
      b.courageLeft -= dmg;
      b.resentment = Math.min(loc.resentment, b.resentment + 8);
      b.log.push(`${loc.enemyName}吸取你嘅膽量！膽量 −${dmg}${inCover ? `（${coverName}擋咗一半）` : ""}，怨氣回復 8。`);
    }
  } else if (intent === "veil" && kind === "investigate") {
    b.courageLeft -= dmg;
    if (inCover) {
      b.log.push(`真相俾遮蔽，但你喺${coverName}後面護住線索，真相冇散，膽量 −${dmg}。`);
    } else {
      b.truth = Math.max(0, b.truth - 4);
      b.log.push(`真相俾遮蔽，線索散咗啲：真相 −4，膽量 −${dmg}。`);
    }
  } else {
    b.courageLeft -= dmg;
    b.log.push(
      inCover
        ? `${loc.enemyName}逼近，但${coverName}擋住大半，膽量 −${dmg}。`
        : zone.band === "far"
          ? `${loc.enemyName}逼近，你拉開距離卸咗力，膽量 −${dmg}。`
          : zone.band === "near"
            ? `${loc.enemyName}貼身逼近，膽量 −${dmg}。企咁近係有代價嘅。`
            : `${loc.enemyName}逼近，膽量 −${dmg}。`,
    );
  }
}

export function resolveEnemyStrike(
  game: GameState,
  stats: BattleStats,
  battle: Battle,
  zone: BattleZone,
  rng: BattleRng = Math.random,
): BattleStepResult {
  const b: Battle = { ...battle, log: [...battle.log], activesUsed: [...battle.activesUsed] };
  applyEnemyCounter(game, b, zone, b.lastKind ?? "attack", b.enemyInterrupted, b.enemySootheOk, rng);
  b.enemyInterrupted = false;
  b.enemySootheOk = false;
  b.lastKind = null;
  b.enemyIntent = intentFor(b.loc, b.turn, b.phase2);
  maybeFirstChoiceBeat(b, stats.courage);
  if (b.courageLeft <= 0) {
    b.courageLeft = 0;
    b.log.push("膽量見底，黑貓退返燈光之下。今晚唔得，聽晚再查。");
    return { battle: b, outcome: "retreat", status: "outcome" };
  }
  return { battle: b, outcome: null, status: "resolved" };
}

export function resolveBattleAction(
  game: GameState,
  stats: BattleStats,
  battle: Battle,
  kind: BattleActionKind,
  zoneIn?: BattleZone,
  activeId?: string,
  rng: BattleRng = Math.random,
): BattleStepResult {
  // 撤退永遠退得（v0.9.1 固定撤退）：推理／規律定格期間都唔困住玩家，
  // 線索同選擇保留、唔扣嘢；其他招先受定格限制。
  if (battle.over) return { battle, outcome: null, status: "noop" };
  if (kind !== "flee" && (battle.pendingDeduction || battle.pendingNightRule))
    return { battle, outcome: null, status: "noop" };
  // 統一行動結果：出唔到招要講明原因入 log，唔靜靜雞冇反應。
  const rejectBattle = (
    code: "already-done" | "locked" | "not-enough" | "cooldown" | "invalid",
    message: string,
  ): BattleStepResult => {
    const rejected = actionRejected(code, message);
    return {
      battle: { ...battle, log: [...battle.log, rejected.message] },
      outcome: null,
      status: "rejected",
      rejectedMessage: rejected.message,
    };
  };
  if ((kind === "investigate" || kind === "soothe") && battle.focus <= 0) {
    return rejectBattle("not-enough", "專注唔夠：調查／安撫要 1 專注，先攻擊回復專注再試。");
  }
  if (kind === "night-rule" && battle.nightRuleUsed) {
    return rejectBattle("already-done", "夜間規律今場已經推理過，唔可以重複用。");
  }
  if (kind === "special" && battle.specialLeft <= 0) {
    return rejectBattle("already-done", "職業專屬技今場已經用晒，換其他招啦。");
  }
  if (kind === "active") {
    const act = SKILLS.find((sk) => sk.id === activeId && sk.tag === "主動");
    if (!act || !game.skills.includes(act.id) || !game.activeSlots.includes(act.id)) {
      return rejectBattle("locked", "呢招主動技未入配裝槽，去成長頁技能配裝入槽先用得。");
    }
    if (battle.activesUsed.includes(act.id)) {
      return rejectBattle("already-done", `主動技「${act.name}」今場已經用過，每場只可以用一次。`);
    }
  }
  if (kind === "dodge" && battle.dodgeCooldown > 0) {
    return rejectBattle("cooldown", `閃避冷卻緊（剩 ${battle.dodgeCooldown} 循環），等一等先再閃。`);
  }
  if (kind === "dodge" && battle.focus <= 0) {
    return rejectBattle("not-enough", "專注唔夠：閃避要 1 專注，先攻擊回復專注。");
  }
  if (kind === "stealth" && battle.stealthCooldown > 0) {
    return rejectBattle("cooldown", `屏息潛行冷卻緊（剩 ${battle.stealthCooldown} 循環），怪事仲記得你陣味，等一等。`);
  }
  if (kind === "stealth" && battle.focus <= 0) {
    return rejectBattle("not-enough", "專注唔夠：屏息潛行要 1 專注，先攻擊回復專注。");
  }
  if (kind === "technique") {
    const tech = activeId ? techniqueById(activeId) : undefined;
    if (!tech) {
      return rejectBattle("invalid", "夜巡技法唔成立，揀返借聲傳話／燈影交鋒／潮聲定心。");
    }
    if (!techniqueUnlocked(tech.id, Object.keys(game.cleared).length)) {
      return rejectBattle("locked", `夜巡技法「${tech.name}」未解鎖：結 ${tech.unlockCleared} 宗案之後自動識，唔使做任何一條主線。`);
    }
    if (battle.techniquesUsed.includes(tech.id)) {
      return rejectBattle("already-done", `夜巡技法「${tech.name}」今場已經用過，每場只可以用一次。`);
    }
    if (battle.focus <= 0) {
      return rejectBattle("not-enough", "專注唔夠：夜巡技法要 1 專注，先攻擊回復專注。");
    }
  }
  if (kind === "clue-skill" && battle.cluesRevealed < 2) {
    return rejectBattle("locked", "線索必殺未解鎖：先調查揭露 2 條線索。");
  }
  if (kind === "clue-skill" && battle.clueSkillCooldown > 0) {
    return rejectBattle("cooldown", `線索必殺冷卻緊（剩 ${battle.clueSkillCooldown} 回合）。`);
  }
  if (kind === "class-solution" && battle.classSolutionUsed) {
    return rejectBattle("already-done", "職業解法今場已經用過，每場只可以用一次。");
  }
  const b: Battle = { ...battle, log: [...battle.log], activesUsed: [...battle.activesUsed], techniquesUsed: [...battle.techniquesUsed] };
  const loc = b.loc;
  const truthGoal = battle.quick ? 40 : game.skills.includes("m4") ? 80 : 100;
  const intent = b.enemyIntent; // ATB：今次蓄力意圖固定，怨靈出手後先轉下一個
  const adaptThreshold = loc.ruleId === "maze" ? 1 : 2;
  const adapt = b.streakKind === kind && b.streak >= adaptThreshold ? 0.5 : 1;
  const weakActive = b.revealed && b.guardTurns === 0;
  let skipCounter = false;
  let techniqueExposureDelta: number | null = null;
  let interrupted = false;
  let sootheOk = false;
  const tramTurn = tramPassTurn(b.turn); // 電車時間表分支窗口
  // 3D 站位：近打（攻擊 +6、安撫 +10%、反擊 +2）、中查（調查真相 +4）、
  // 遠避（反擊 −2、攻擊減半、安撫 −15%）；掩體（竹棚／電車到站時嘅電車站）
  // 反擊減半兼擋蓄力爆發，但掩體後調查視線受阻，真相減半。
  const zone: BattleZone = zoneIn ?? { band: "mid", cover: "none", dist: 5 };
  const inCover = zone.cover !== "none";
  const mods = alertMods(loc, b.turn, b.alertCooldownUntil);

  if (kind === "night-rule") {
    if (b.nightRuleUsed) {
      return { battle, outcome: null, status: "noop" };
    }
    b.nightRuleUsed = true;
    b.pendingNightRule = true;
    b.log.push(`黑貓豎起耳仔，諗起香港夜間規律「${loc.nightRule.title}」：${loc.nightRule.rhythm}`);
    return { battle: b, outcome: null, status: "resolved" };
  }
  if (kind === "flee") {
    b.log.push("黑貓尾巴一捲，你決定今晚到此為止，退返燈光之下。");
    return { battle: b, outcome: "retreat", status: "outcome" };
  }
  if (adapt < 1) b.log.push(`怪事適應咗你嘅手法，同一招連用第 ${adaptThreshold + 1} 次，效果減半！換招啦。`);
  const breaksAdapt =
    b.streakKind !== null && b.streakKind !== kind && b.streak >= adaptThreshold &&
    (kind === "attack" || kind === "investigate" || kind === "soothe");
  if (breaksAdapt) {
    b.focus = Math.min(FOCUS_MAX, b.focus + 1);
    b.log.push("破適應！你突然換招，怪事反應唔切，專注 +1。適應係可以反制嘅。");
  }

  if (kind === "attack") {
    b.focus = Math.min(FOCUS_MAX, b.focus + 1);
    let dmg = Math.max(1, randInt(rng, 9, 15) + (game.skills.includes("p9") ? 4 : 0) + (hasTalent(game, "t-no-retreat") ? 6 : 0) + (hasTalent(game, "t-truth-instinct") ? -4 : 0) + (isEquippedId(game.equippedSlots, "torch") ? 3 + (game.equipLevels["torch"] ?? 0) * 2 : 0) + (isEquippedId(game.equippedSlots, "neon-lamp") ? 5 + (game.equipLevels["neon-lamp"] ?? 0) * 2 : 0));
    const notes: string[] = [];
    if (weakActive && loc.weakness === "light" && b.revisitState !== "blackout") {
      dmg += 14 + (loc.ruleId === "last-train" ? 6 : 0);
      b.weaknessHits += 1;
      interrupted = true;
      dmg = Math.max(1, Math.round(dmg * adapt));
      notes.push("電筒強光直照弱點");
    } else {
      if (b.phase2 && !b.revealed) {
        dmg = Math.round(dmg * 0.6);
        notes.push("執念形態未睇穿弱點，攻擊大打折扣，先調查揭示弱點");
      }
      dmg = Math.max(1, Math.round(dmg * adapt));
      notes.push("你揮爪逼退怪事");
    }
    if (zone.band === "near") {
      dmg += 6;
      notes.push("貼身出爪額外 −6，但企咁近反擊更痛（+2）");
    } else if (zone.band === "far") {
      dmg = Math.max(1, Math.round(dmg / 2));
      notes.push("拉得太遠爪風到唔到，攻擊減半，想打痛就走近啲");
    }
    if (tramTurn) {
      dmg += 4;
      notes.push("電車掩體下出爪，怪事俾車身擋住視線，額外 −4");
    }
    if (zone.warning) {
      dmg += 6;
      notes.push("炸毛預警撲擊打斷！黑貓毛都豎起，成隻撲過去打斷蓄力，額外 −6");
    }
    const atkMod = exposureMods(b.exposure, b.lampOn, game.stance, gameStanceResonance(game)).attack;
    if (atkMod !== 0) {
      dmg = Math.max(1, dmg + atkMod);
      notes.push(atkMod > 0 ? `燈火／打法照住弱點，額外 −${atkMod}（但攻擊最嘈，暴露升得快）` : `打法收力，攻擊 ${atkMod}`);
    }
    b.log.push(`${notes.join("；")}。怨氣 −${dmg}。`);
    b.resentment = Math.max(0, b.resentment - dmg);
    b.truth = clamp100(b.truth + 3 + (game.skills.includes("r9") ? 3 : 0));
  } else if (kind === "investigate") {
    b.focus -= 1;
    const stealthObs = b.stealthBonus;
    b.stealthBonus = false;
    const chance = investigateChance(game, stats, b);
    if (rng() * 100 < chance) {
      b.investigateFails = 0;
      let gain =
        8 +
        Math.min(stats.knowledge, 9) +
        (game.skills.includes("p6") ? 6 : 0) +
        (loc.ruleId === "lamp-guard" ? 4 : 0) +
        (loc.ruleId === "long-road" ? 4 : 0) +
        (b.revisitState === "blackout" ? 6 : 0) +
        (b.firstCase ? 3 : 0) +
        (game.classId === "medium" ? 3 : 0) + // 通靈師職業特性：調查真相額外 +3
        (hasTalent(game, "t-truth-instinct") ? 8 : 0) + // Keystone 真相直覺
        mods.investigate + // 警戒階段加成（搜查／封鎖／降溫餘波）
        exposureMods(b.exposure, b.lampOn, game.stance, gameStanceResonance(game)).investigateTruth + // 燈下睇得清＋打法
        (tramTurn ? 4 : 0) +
        (stealthObs ? 8 : 0); // 屏息潛行後觀察：怪事唔知你喺度，睇得最清
      if (weakActive && loc.weakness === "object") {
        gain += 10;
        b.weaknessHits += 1;
      }
      if (zone.band === "mid") gain += 4; // 中距離睇得最清
      if (zone.warning) gain += 6; // 炸毛預警探線索：蓄力嗰陣執念最露，冒險探多格
      if (intent === "veil") gain = Math.round(gain * 0.5);
      gain = Math.round(gain * adapt);
      if (inCover) gain = Math.max(1, Math.round(gain / 2)); // 掩體後視線受阻
      b.truth = clamp100(b.truth + gain);
      if (tramTurn) b.log.push("電車時間表分支：掩體下調查，真相額外 +4。");
      if (stealthObs) b.log.push("屏息觀察：怪事以為你走咗，你喺暗處睇清成個動作，真相額外 +8。");
      if (zone.band === "mid" && !inCover) b.log.push("中距離係最佳觀察位，調查真相額外 +4。");
      if (zone.warning) b.log.push("炸毛預警探線索：蓄力嗰陣執念最露，黑貓冒險探多格，真相額外 +6（但調查唔打斷蓄力，小心爆發）。");
      if (inCover) b.log.push("掩體後調查視線受阻，真相減半；想查清就行出掩體去中距離。");
      if (!b.revealed) {
        b.revealed = true;
        b.log.push(`調查成功！真相 +${gain}。你睇穿咗：${loc.weaknessHint}`);
      } else {
        b.log.push(`調查成功，線索拼埋一齊，真相 +${gain}。`);
      }
      const clue = loc.clues[b.cluesRevealed];
      if (clue) {
        b.cluesRevealed += 1;
        b.log.push(clue);
        if (b.cluesRevealed === 2 && b.clueSkillCooldown === 0) {
          b.log.push(`線索拼埋一齊，解鎖線索必殺「${loc.clueSkill.name}」：${loc.clueSkill.desc}（冷卻 4 回合）`);
        }
      }
    } else {
      b.investigateFails += 1;
      b.truth = clamp100(b.truth + 4);
      b.log.push("調查未有突破，但都摸到少少邊，真相 +4。");
      if (b.investigateFails >= (b.firstCase ? 2 : 3)) {
        // 線索唔永久錯過：連續失敗保底揭一條線索
        b.investigateFails = 0;
        b.revealed = true;
        b.truth = clamp100(b.truth + 8);
        const clue = loc.clues[b.cluesRevealed];
        if (clue) {
          b.cluesRevealed += 1;
          b.log.push(clue);
        }
        b.log.push(`黑貓唔死心，逐格逐格嗅，終於搵到線索：真相 +8，弱點揭示。線索唔會永久錯過。`);
      }
      if (game.skills.includes("r2")) {
        skipCounter = true;
        b.log.push("交叉核實：你及時抽身，怪事捉你唔到。");
      }
    }
  } else if (kind === "soothe") {
    b.focus -= 1;
    const chance = sootheChance(game, stats, b, zone); // 真相 ≥85 保底 100%；近 +10%、遠 −15%
    if (rng() * 100 < chance) {
      sootheOk = true;
      interrupted = true;
      if (weakActive && loc.weakness === "voice") b.weaknessHits += 1;
      const resDown = Math.round(20 * adapt * mods.sootheResScale); // 封鎖期間安撫怨氣減半
      const gain = Math.round((12 + (game.skills.includes("m3") ? 8 : 0) + (hasTalent(game, "t-everyone-waits") ? 10 : 0)) * adapt);
      b.resentment = Math.max(0, b.resentment - resDown);
      b.truth = clamp100(b.truth + gain);
      b.courageLeft = Math.min(stats.courage, b.courageLeft + 1);
      b.log.push(
        `你用街坊嘅講法慢慢安撫，怨氣 −${resDown}、真相 +${gain}、膽量 +1。${b.truth - gain >= 85 ? "真相已達 85，安撫保底必成。" : ""}${mods.phase === "lockdown" ? "（封鎖期間安撫怨氣效果減半，但成功可以降溫。）" : ""}`,
      );
      if (tramTurn) {
        b.focus = Math.min(FOCUS_MAX, b.focus + 1);
        b.log.push("電車時間表分支：掩體下安撫，專注 +1。");
      }
      enterAlertCooldown(b, "安撫成功", 2);
      if (b.exposure > 0) {
        b.exposure = Math.max(0, b.exposure - 8);
        b.log.push(`安撫聲浪平復落嚟，燈火噪音暴露 −8（而家 ${b.exposure}）。`);
      }
      if (!b.secretEchoed) {
        b.secretEchoed = true;
        b.truth = clamp100(b.truth + 6);
        b.log.push(`私心共鳴：怪事等緊嘅嘢，黑貓都等過。嗰種「驚冇人等」嘅感覺一撞埋，真相 +6。${loc.catSecret}`);
      }
    } else {
      const up = loc.ruleId === "lamp-guard" ? 8 : 4;
      b.resentment = Math.min(loc.resentment, b.resentment + up);
      b.log.push(`安撫唔成功，怪事躁咗少少，怨氣 +${up}。`);
    }
  } else if (kind === "special") {
    if (b.specialLeft <= 0) {
      return { battle, outcome: null, status: "noop" };
    }
    b.specialLeft -= 1;
    skipCounter = true;
    interrupted = true;
    b.focus = Math.min(FOCUS_MAX, b.focus + 1);
    if (game.classId === "patrol") {
      b.revealed = true;
      b.resentment = Math.max(0, b.resentment - 10);
      b.log.push(`電筒巡邏！強光掃場，怨氣 −10。弱點：${loc.weaknessHint}`);
    } else if (game.classId === "medium") {
      b.revealed = true;
      b.truth = clamp100(b.truth + 22);
      b.log.push(`鈴鐺輕響，你靜心聆聽回聲，真相 +22。弱點：${loc.weaknessHint}`);
    } else {
      b.courageLeft = Math.min(stats.courage, b.courageLeft + 6);
      b.truth = clamp100(b.truth + 10);
      b.log.push("街坊俾料又打氣：膽量回復 6、真相 +10。");
    }
  }

  if (kind === "active") {
    const act = SKILLS.find((sk) => sk.id === activeId && sk.tag === "主動");
    if (!act || !game.skills.includes(act.id) || !game.activeSlots.includes(act.id) || b.activesUsed.includes(act.id)) {
      return { battle, outcome: null, status: "noop" };
    }
    b.activesUsed = [...b.activesUsed, act.id];
    skipCounter = true;
    interrupted = true;
    if (act.id === "p10") {
      b.revealed = true;
      b.resentment = Math.max(0, b.resentment - 26);
      b.log.push(`主動技「強光爆發」！電筒全功率掃場，怨氣 −26，弱點揭示：${loc.weaknessHint}`);
    } else if (act.id === "m10") {
      b.truth = clamp100(b.truth + 18);
      b.focus = Math.min(FOCUS_MAX, b.focus + 2);
      b.log.push("主動技「回聲共鳴」！鈴聲同怪事回聲撞埋，真相 +18、專注 +2。");
    } else if (act.id === "r10") {
      b.truth = clamp100(b.truth + 12);
      b.courageLeft = Math.min(stats.courage, b.courageLeft + 4);
      b.eliminateNext = true;
      b.log.push("主動技「獨家快門」！閃光燈影低關鍵一格，真相 +12、膽量 +4，下次推理排除一個錯選項。");
    } else {
      // m15 靈視衝擊：連鎖 2 層以上額外爆發
      const chainBurst = b.chain >= 2;
      b.truth = clamp100(b.truth + 14 + (chainBurst ? 10 : 0));
      b.resentment = Math.max(0, b.resentment - 12 - (chainBurst ? 10 : 0));
      b.log.push(
        `主動技「靈視衝擊」！黑貓開眼直望執念核心，真相 +${14 + (chainBurst ? 10 : 0)}、怨氣 −${12 + (chainBurst ? 10 : 0)}${chainBurst ? "（連鎖爆發！）" : "（連鎖 2 層以上用會更勁）"}。`,
      );
    }
  }
  if (kind === "dodge") {
    if (b.dodgeCooldown > 0 || b.focus <= 0) {
      return { battle, outcome: null, status: "noop" };
    }
    b.focus -= 1;
    b.dodgeCooldown = 3;
    skipCounter = true;
    interrupted = true;
    b.dodgeWindow = true;
    b.log.push("黑貓閃避！身影一閃，無敵幀避開下一次怨靈行動（專注 −1，閃避冷卻 2 循環）。");
  }
  if (kind === "stealth") {
    if (b.stealthCooldown > 0 || b.focus <= 0) {
      return { battle, outcome: null, status: "noop" };
    }
    b.focus -= 1;
    b.stealthCooldown = 4; // 用完即減 1，實際冷卻 3 循環（同閃避同一把尺）
    b.stealthBonus = true;
    // 潛行唔打斷、唔免疫：怨靈照出手，企邊度好重要（同閃避分工）
    const cooled = enterAlertCooldown(b, "屏息潛行", 2);
    b.log.push(
      `黑貓屏息潛行：收起鈴鐺、貼住牆影，存在感降到最低（專注 -1，冷卻 3 循環）。下一次調查真相額外 +8${cooled ? "，警戒入降溫餘波" : ""}。但潛行唔打斷蓄力——蓄力嗰陣用，要先入掩體或者拉遠。`,
    );
  }
  if (kind === "clue-skill") {
    if (b.clueSkillCooldown > 0 || b.cluesRevealed < 2) {
      return { battle, outcome: null, status: "noop" };
    }
    b.clueSkillCooldown = 5;
    skipCounter = true;
    interrupted = true;
    const eff = loc.clueSkill.effect;
    if (eff === "claw") {
      b.resentment = Math.max(0, b.resentment - 20);
      b.log.push(`線索技能「${loc.clueSkill.name}」！跟住濕腳印出爪，怨氣 −20。`);
    } else if (eff === "talisman") {
      b.truth = clamp100(b.truth + 15);
      b.focus = Math.min(FOCUS_MAX, b.focus + 2);
      b.log.push(`線索技能「${loc.clueSkill.name}」！燒符續上線索，真相 +15、專注 +2。`);
    } else if (eff === "answer") {
      b.resentment = Math.max(0, b.resentment - 20);
      b.truth = clamp100(b.truth + 12);
      b.log.push(`線索技能「${loc.clueSkill.name}」！你應咗一句「返嚟喇」，怨氣 −20、真相 +12。`);
    } else if (eff === "unlock") {
      b.revealed = true;
      b.guardTurns = 0;
      b.weaknessHits = 0;
      b.resentment = Math.max(0, b.resentment - 15);
      b.log.push(`線索技能「${loc.clueSkill.name}」！舊鎖匙開咗執念之鎖，弱點揭示、封鎖解除、怨氣 −15。`);
    } else if (eff === "rest") {
      b.courageLeft = Math.min(stats.courage, b.courageLeft + 8);
      b.focus = Math.min(FOCUS_MAX, b.focus + 2);
      b.log.push(`線索技能「${loc.clueSkill.name}」！坐低休息，膽量 +8、專注 +2。`);
    } else {
      b.truth = clamp100(b.truth + 18);
      b.log.push(`線索技能「${loc.clueSkill.name}」！鈴聲入面叫出站名，真相 +18。`);
    }
  }

  if (kind === "technique") {
    const tech = activeId ? techniqueById(activeId) : undefined;
    if (!tech || b.techniquesUsed.includes(tech.id) || b.focus <= 0) {
      return { battle, outcome: null, status: "noop" };
    }
    b.techniquesUsed = [...b.techniquesUsed, tech.id];
    b.focus -= 1;
    // 技法唔打斷蓄力、唔免疫反擊：係工具唔係保命技，企位照重要
    // 暴露變化係寫明嘅實際總數（exactDelta），唔再疊噪音／燈火 tick
    if (tech.id === "borrow-voice") {
      b.truth = clamp100(b.truth + 10);
      techniqueExposureDelta = 26;
      b.log.push(`夜巡技法「借聲傳話」！你嗌街坊幫口，邊個見過怪事即刻有人應：真相 +10，但成條街都望過嚟，暴露 +26（去到 ${Math.min(100, b.exposure + 26)}）——眾目借勢入微光借勢、下一招入暴露級，其他打法就要捱反擊更痛。唔打斷蓄力。`);
    } else if (tech.id === "lamp-shadow") {
      b.lampOn = !b.lampOn;
      if (b.lampOn) {
        b.truth = clamp100(b.truth + 8);
        techniqueExposureDelta = 0;
        b.log.push("夜巡技法「燈影交鋒」！燈火一挑照清成個場，真相 +8，今招暴露不變（唔打斷蓄力）。");
      } else {
        techniqueExposureDelta = -18;
        b.log.push(`夜巡技法「燈影交鋒」！燈火一收，黑貓沉返入夜色，暴露 −18（去到 ${Math.max(0, b.exposure - 18)}，唔打斷蓄力）。`);
      }
    } else {
      techniqueExposureDelta = -16;
      b.courageLeft = Math.min(stats.courage, b.courageLeft + 4);
      b.focus = Math.min(FOCUS_MAX, b.focus + 1);
      b.log.push(`夜巡技法「潮聲定心」！聽住遠處潮聲定一定：暴露 −16（去到 ${Math.max(0, b.exposure - 16)}）、膽量 +4、專注 +1。唔打斷蓄力。`);
    }
  }

  if (kind === "class-solution") {
    if (b.classSolutionUsed) {
      return { battle, outcome: null, status: "noop" };
    }
    b.classSolutionUsed = true;
    skipCounter = true;
    interrupted = true;
    const sol = loc.classSolutions[game.classId];
    b.log.push(`職業解法「${sol.name}」：${sol.log}`);
    if (game.classId === "patrol") {
      const dmg = weakActive && loc.weakness === "light" ? 22 : 14;
      b.revealed = true;
      b.resentment = Math.max(0, b.resentment - dmg);
      b.focus = Math.min(FOCUS_MAX, b.focus + 1);
      b.log.push(`強光定位，怨氣 −${dmg}、專注 +1，弱點揭示。`);
    } else if (game.classId === "medium") {
      b.revealed = true;
      b.truth = clamp100(b.truth + 14);
      const clue = loc.clues[b.cluesRevealed];
      if (clue) {
        b.cluesRevealed += 1;
        b.log.push(clue);
      }
      b.log.push("回聲入面聽到關鍵一句，真相 +14，弱點揭示。");
    } else {
      b.truth = clamp100(b.truth + 8);
      b.focus = Math.min(FOCUS_MAX, b.focus + 2);
      b.eliminateNext = true;
      b.log.push("查證完成，真相 +8、專注 +2；下一次推理會排除一個錯選項。");
    }
  }

  if (kind === "dodge" || kind === "stealth" || kind === "special" || kind === "clue-skill" || kind === "class-solution" || kind === "technique") {
    // 反制適應：呢幾招重置怪事嘅適應記憶
    b.streakKind = null;
    b.streak = 0;
  } else if (kind === b.streakKind) b.streak += 1;
  else {
    b.streakKind = kind;
    b.streak = 1;
  }
  // 連鎖系統：連續用唔同招式疊層（攻擊／調查／安撫／專屬／主動／必殺），
  // 重複同一招斷鏈；2 層以上每招有連鎖加成，連鎖節點令加成加倍。
  {
    const chainKinds = ["attack", "investigate", "soothe", "special", "active", "clue-skill", "class-solution", "technique"];
    if (chainKinds.includes(kind)) {
      if (b.lastKind && b.lastKind !== kind && chainKinds.includes(b.lastKind)) {
        b.chain = Math.min(3, b.chain + 1);
      } else if (b.lastKind === kind) {
        if (b.chain > 0) b.log.push("連鎖斷咗：同一招連用，怪事睇穿你節奏。換招先疊到連鎖。");
        b.chain = 0;
      }
      if (b.chain >= 2) {
        const mult = game.skills.some((id) => ["p13", "m13", "r13"].includes(id)) ? 2 : 1;
        const tGain = 3 * b.chain * mult;
        const rDown = 2 * b.chain * mult;
        b.truth = clamp100(b.truth + tGain);
        b.resentment = Math.max(0, b.resentment - rDown);
        b.log.push(`連鎖 ×${b.chain}！招式一環扣一環，真相 +${tGain}、怨氣 −${rDown}${mult > 1 ? "（連鎖節點加倍）" : ""}。`);
      }
    }
  }
  if (b.weaknessHits >= (loc.ruleId === "thick-fog" ? 1 : 2) && b.guardTurns === 0) {
    b.guardTurns = 2;
    b.weaknessHits = 0;
    b.log.push("怪事護住弱點！未來 2 回合弱點加成失效，換個打法。");
  }

  maybeFirstChoiceBeat(b, stats.courage);
  // 階段二：執念形態
  if (!b.phase2 && (b.resentment <= loc.resentment / 2 || b.truth >= 50)) {
    b.phase2 = true;
    if (loc.boss) b.resentment = Math.min(loc.resentment, b.resentment + 20);
    b.log.push(
      loc.boss
        ? "霧氣倒灌，尾燈進入執念形態！怨氣回復 20，反擊更狠，意圖更陰險。"
        : "怪事進入執念形態！反擊更狠，意圖開始變招。",
    );
  }

  if (b.truth >= truthGoal) {
    b.log.push(loc.truthEnding);
    return { battle: b, outcome: "truth", status: "outcome" };
  }
  if (b.resentment <= 0) {
    // 怨氣歸零保留最後答題：已賺到嘅推理（真相跨門檻）或者只剩最後一題，
    // 唔好俾硬贏即刻截走——答完先結案，答啱儲滿真相仲可以真相結局。
    const nextThreshold = DEDUCTION_THRESHOLDS[b.deductionsDone];
    const earnedQuestion =
      b.deductionsDone < loc.deductions.length &&
      (b.deductionsDone === loc.deductions.length - 1 ||
        (nextThreshold !== undefined && b.truth >= nextThreshold));
    if (earnedQuestion && !b.finalQuestion) {
      b.finalQuestion = true;
      b.pendingDeduction = true;
      b.dodgeWindow = true; // 答題期間唔俾反擊偷襲
      b.log.push(
        "怨氣散晒，怪事就嚟退——但最後一條推理仲未答，黑貓撳住檔案唔放：保留最後答題，答啱真相 +10 兼免反擊，儲滿真相就真相結案；答完未滿，先照硬贏結案。",
      );
      return { battle: b, outcome: null, status: "resolved" };
    }
    b.log.push(loc.hardEnding);
    return { battle: b, outcome: "hard", status: "outcome" };
  }

  // 燈火噪音結算：呢招嘅噪音 + 燈火 tick 推暴露（結案招唔計，唔會臨門引增援）
  applyExposure(b, kind, inCover, game.stance, techniqueExposureDelta ?? undefined);

  // 打斷蓄力統一判定：唔理各招入面點寫，最後以 interruptsBurst 為準
  interrupted = interruptsBurst(kind, sootheOk);
  if (intent === "burst") {
    b.log.push(
      interrupted
        ? "▲ 打斷成立：呢招打斷咗蓄力爆發，怨靈出手嗰陣只剩正常反擊（唔會 ×2）。"
        : "▲ 呢招唔打斷：蓄力爆發仲喺度——走入掩體／拉遠，或者下一招用攻擊／安撫成功／專屬技／主動技／必殺／職業解法／閃避打斷。",
    );
  } else if (intent === "drain") {
    b.log.push(
      interrupted
        ? "▼ 打斷成立：吸取膽量俾呢招阻止，怨靈出手只剩正常反擊，怨氣唔會回復。"
        : "▼ 呢招唔打斷：吸取膽量仲喺度，怨靈出手反擊 +2、怨氣回復 8——下一招用打斷招式阻止佢。",
    );
  } else if (intent === "veil" && kind === "investigate") {
    b.log.push(
      inCover
        ? "◆ 遮蔽真相：掩體後調查真相減半，但線索護得住，怨靈出手唔會再抹走真相。"
        : "◆ 遮蔽真相：調查真相減半，怨靈出手仲會抹走真相 4——入掩體調查就護得住線索。",
    );
  }
  // ATB：招式即時結算，怨靈等行動條滿先出手；打斷／安撫狀態記低到時一併結算。
  if (interrupted) b.enemyInterrupted = true;
  if (sootheOk) b.enemySootheOk = true;
  if (skipCounter && kind === "investigate") b.dodgeWindow = true;
  b.lastKind = kind;

  // 推理抉擇：真相跨過門檻，定格整理線索（ATB 暫停，唔俾怨靈趁機出手）
  const threshold = DEDUCTION_THRESHOLDS[b.deductionsDone];
  if (!b.quick && threshold !== undefined && b.truth >= threshold && b.deductionsDone < loc.deductions.length) {
    b.pendingDeduction = true;
    b.log.push("線索夠多喇——停一停，推理下件事嘅真相。答啱有獎勵，答錯會俾怪事反撲。");
    return { battle: b, outcome: null, status: "resolved" };
  }

  if (tramTurn) {
    b.log.push(
      "叮叮——幽靈電車冷青車身喺身邊滑過，做咗你嘅流動掩體：警戒時鐘凍結一回合，升溫推遲。喘口氣，下一回合再查。",
    );
    // 電車時間表分支：封鎖期間電車到站，直接入降溫餘波 1 回合
    if (mods.phase === "lockdown") enterAlertCooldown(b, "封鎖期間電車掩體到站", 1);
  }
  {
    const alertNow = effectiveAlert(loc, b.turn + 1);
    if (alertNow > b.alertPeak) {
      b.alertPeak = alertNow;
      const nextPhase = ALERT_PHASE[alertPhaseFor(loc, b.turn + 1, b.alertCooldownUntil)].label;
      b.log.push(
        `警戒狀態機升溫：時鐘去到 Lv.${alertNow}（${ALERT_LABEL[alertNow]}），階段「${nextPhase}」——怪事反擊 +${alertNow}，但天光之下線索更清楚（調查真相額外 +${alertNow * 2}），完成案件獎勵 +${alertNow * 10}%。安撫成功或者推理答啱可以入降溫餘波，唔會突然 Game Over。`,
      );
    }
    if (b.alertCooldownUntil === b.turn && effectiveAlert(loc, b.turn + 1) >= 1) {
      b.log.push(
        `警戒狀態機：降溫餘波完，返去「${ALERT_PHASE[alertPhaseFor(loc, b.turn + 1, 0)].label}」。時鐘一直行緊，唔好鬆懈。`,
      );
    }
  }
  if (b.clueSkillCooldown > 0) b.clueSkillCooldown -= 1;
  if (b.dodgeCooldown > 0) b.dodgeCooldown -= 1;
  if (b.stealthCooldown > 0) b.stealthCooldown -= 1;
  if (loc.ruleId === "sea-wind" && b.turn % 3 === 0 && b.focus < FOCUS_MAX) {
    b.focus += 1;
    b.log.push("海風吹過，黑貓精神一振，專注 +1。");
  }
  if (b.guardTurns > 0) b.guardTurns -= 1;
  b.turn += 1;
  maybeFirstChoiceBeat(b, stats.courage);
  if (b.courageLeft <= 0) {
    b.courageLeft = 0;
    b.log.push("膽量見底，黑貓退返燈光之下。今晚唔得，聽晚再查。");
    return { battle: b, outcome: "retreat", status: "outcome" };
  }
  return { battle: b, outcome: null, status: "resolved" };
}

export function resolveDeduction(
  game: GameState,
  stats: BattleStats,
  battle: Battle,
  choiceIdx: number,
): BattleStepResult {
  const b: Battle = { ...battle, log: [...battle.log], pendingDeduction: false };
  const ded = b.loc.deductions[b.deductionsDone];
  b.deductionsDone += 1;
  b.eliminateNext = false;
  if (ded && choiceIdx === ded.correctIndex) {
    b.deductionsCorrect += 1;
    const bookmarkBonus = (isEquippedId(game.equippedSlots, "bookmark") ? 6 : 0) + (hasTalent(game, "t-cross-notes") ? 4 : 0);
    b.truth = clamp100(b.truth + 10 + bookmarkBonus);
    b.revealed = true;
    b.focus = Math.min(FOCUS_MAX, b.focus + 2);
    b.courageLeft = Math.min(stats.courage, b.courageLeft + 2);
    b.log.push(`推理正確！${ded.explain}真相 +${10 + bookmarkBonus}、專注 +2、膽量 +2。`);
    b.dodgeWindow = true; // 答啱推理免反擊：怪事俾真相定住，下一次出手成下避開
    b.log.push("答啱推理免反擊：怪事俾真相定住，下一次反擊成下免除，唔扣膽量。");
    enterAlertCooldown(b, "推理答啱", 2);
  } else if (ded) {
    b.truth = Math.max(0, b.truth - 5);
    b.courageLeft -= 2;
    b.log.push(`推理錯咗……${ded.explain}真相 −5、膽量 −2，怪事趁機逼近。`);
  }
  const truthGoal = battle.quick ? 40 : game.skills.includes("m4") ? 80 : 100;
  if (b.truth >= truthGoal) {
    b.log.push(b.loc.truthEnding);
    return { battle: b, outcome: "truth", status: "outcome" };
  }
  if (b.finalQuestion && b.resentment <= 0) {
    // 最後答題答完、真相未滿：照硬贏結案，唔再拖
    b.log.push("最後答題答完，真相未儲滿——怪事怨氣已散，今宗照硬贏結案，檔案留返重訪再追。");
    b.log.push(b.loc.hardEnding);
    return { battle: b, outcome: "hard", status: "outcome" };
  }
  if (b.guardTurns > 0) b.guardTurns -= 1;
  if (b.alertCooldownUntil === b.turn && effectiveAlert(b.loc, b.turn + 1) >= 1) {
    b.log.push(`警戒狀態機：降溫餘波完，返去「${ALERT_PHASE[alertPhaseFor(b.loc, b.turn + 1, 0)].label}」。`);
  }
  b.turn += 1;
  maybeFirstChoiceBeat(b, stats.courage);
  b.alertPeak = Math.max(b.alertPeak, effectiveAlert(b.loc, b.turn));
  if (b.courageLeft <= 0) {
    b.courageLeft = 0;
    b.log.push("膽量見底，黑貓退返燈光之下。");
    return { battle: b, outcome: "retreat", status: "outcome" };
  }
  return { battle: b, outcome: null, status: "resolved" };
}

export function resolveNightRule(
  game: GameState,
  stats: BattleStats,
  battle: Battle,
  choiceIdx: number,
): BattleStepResult {
  void stats;
  const b: Battle = { ...battle, log: [...battle.log], pendingNightRule: false };
  const rule = b.loc.nightRule;
  if (choiceIdx === rule.correctIndex) {
    b.truth = clamp100(b.truth + 12);
    b.focus = Math.min(FOCUS_MAX, b.focus + 1);
    b.revealed = true;
    b.log.push(`夜間規律推理正確！${rule.explain}真相 +12、專注 +1，弱點揭示。香港嘅夜晚有自己嘅時刻表，怪事都跟住行。`);
    b.dodgeWindow = true; // 答啱推理免反擊（同三重推理同一標準）
    b.log.push("答啱推理免反擊：下一次反擊成下免除，唔扣膽量。");
    enterAlertCooldown(b, "夜間規律答啱", 1);
  } else {
    b.truth = Math.max(0, b.truth - 3);
    b.log.push(`夜間規律推理錯咗……${rule.explain}真相 −3，但規律記低咗，下次唔會再錯。`);
  }
  const truthGoal = battle.quick ? 40 : game.skills.includes("m4") ? 80 : 100;
  if (b.truth >= truthGoal) {
    b.log.push(b.loc.truthEnding);
    return { battle: b, outcome: "truth", status: "outcome" };
  }
  return { battle: b, outcome: null, status: "resolved" };
}

/** 燈火開關：隨時開熄、唔耗行動條，係暴露管理嘅主要決策掣 */
export function toggleBattleLamp(battle: Battle): Battle {
  const lampOn = !battle.lampOn;
  return {
    ...battle,
    lampOn,
    log: [
      ...battle.log,
      lampOn
        ? "黑貓撳著燈火：燈下調查 +8%、真相額外 +4、攻擊 +3，但暴露每回合 +6，怪事越嚟越鎖定你。"
        : "黑貓熄咗燈火，融入夜色：安撫 +8%、反擊 −1、暴露每回合 −6，但調查 −8%（摸黑查線索難啲）。",
    ],
  };
}

export function useBattleHint(game: GameState, battle: Battle): Battle {
  const b: Battle = { ...battle, log: [...battle.log] };
  b.log.push(layeredHint(b, game));
  b.hintLevel = Math.min(3, b.hintLevel + 1);
  return b;
}
