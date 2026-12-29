// ============================================================
// 夜巡香港 — 夜巡打法模擬（v0.16.1）
// ============================================================
// 用法：bun scripts/simulate-stances.ts [--runs 1000] [--seed 20261229]
//       [--level 7] [--json]
// 4 打法 × 4 流派 × 6 主案敵人 × N 場，全部經
// game/battleCore.ts 同一套結算（開戰／招式／反擊／推理／
// 結案），ATB period／pushback 同 App 共用，唔抄公式。
// 同一格（流派×敵人×場次）四種打法共用同一种子起點
// （common random numbers），減少抽樣噪音扮打法差距。
//
// 場景（跑之前定死）：Lv.10（10 技能點啱啱學滿流派 10 技）、
// 六宗真相結案後異色夜巡重訪（怨氣 ×1.2×1.3、反擊 +2、
// 停電／鬼打牆由種子決定）、
// 證詞齊、冇奶茶／夜市 buff、冇保留真相、裝備強化 Lv.1、
// 非均衡打法換上共鳴裝備（玩家配裝一部分）。
// 玩家政策：同一套 competent policy 四打法共用——
// 夜間規律／職業解法早用、線索必殺／主動／專屬技適時用、
// 主招按弱點／意圖／打法權重揀、避開已適應招式、
// 站位近打中查、蓄力未打斷入掩體；推理／規律答啱率 80%。
// 燈火：提燈長開、潛行長熄、眾目暴露 <80 開燈推高、
// 均衡跟招式開熄（安撫熄燈、暴露 ≥85 熄燈）。
// 夜巡技法（v0.19.0，三線共用）：政策按打法用工具——
// 眾目睇穿弱點後借聲傳話推入強勢級、非眾目暴露 ≥95
// 兼膽量過半以下潮聲定心、提燈／均衡暴露 ≥95 燈影交鋒
// 熄燈沉返夜色。技法唔打斷
// 蓄力，蓄力預警嗰陣唔用（照走掩體／打斷招）。
//
// 指標（跑之前定死）：score = 100×真相率 + 55×硬贏率
//   + 10×平均剩膽量比例（撤退計 0）− 0.4×平均回合。
// 判死線（顧問共識）：同一打法獨佔最佳 ≥5/6 敵人類型
//   或者 ≥20/24 格 = 主導判死（並列最佳只作打和參考，
//   天花板格打和唔當主導）；至少 3 種打法各有
//   ≥1 格獨佔最佳（領先第二名 >1 分）先算 PASS；
//   均衡冇任何一格入到最佳 1 分內 = 預設打法死亡警告。
//
// v0.19.0 審計判線（yuk 定「先審計後做 B 技能」）：
// - 飽和格 = 四種打法真相率全部 ≥99% 嘅格。真相貼天花板，
//   score 差主要剩膽量／回合噪音，嗰格分唔出打法好壞，
//   並列最佳唔可以當「有主場」證據。
// - 有效格 = 非飽和格。特色打法（提燈／潛行／眾目）喺
//   有效格獨佔＋並列最佳合共 0 格 = FAIL（冇有效主場）；
//   原始 24 格並列數照報，唔俾飽和格遮住。
// - 飽和格 >8/24：證據唔夠，唔可以寫 PASS——最多寫
//   「未 PASS（飽和格太多）」加有效格逐項，唔當平衡定案。
// ============================================================

import { LOCATIONS, type ClassId, type LocationDef } from "../client/src/game/content";
import { EQUIP_SLOT, emptyEquippedSlots, type EquippedSlots } from "../client/src/game/growth";
import { newGame, type GameState } from "../client/src/game/save";
import { derivedStats } from "../client/src/game/progression";
import { advanceAtb, pushbackEnemyAtb } from "../client/src/game/engine";
import { exposureTier, sootheChance, type Battle, type BattleZone } from "../client/src/game/battleRules";
import {
  battleActionPushback,
  battleEnemyPeriod,
  battlePlayerPeriod,
  createBattle,
  finishBattleCore,
  resolveBattleAction,
  resolveDeduction,
  resolveEnemyStrike,
  resolveNightRule,
  toggleBattleLamp,
  type BattleActionKind,
  type BattleOutcome,
  type BattleStats,
} from "../client/src/game/battleCore";
import { STANCES, stanceResonance, type StanceId } from "../client/src/game/stance";

// ---------- CLI ----------
const args = process.argv.slice(2);
const argNum = (name: string, fallback: number) => {
  const i = args.indexOf(name);
  const v = i >= 0 ? Number(args[i + 1]) : NaN;
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : fallback;
};
const RUNS = argNum("--runs", 1000);
const SEED = argNum("--seed", 20261229);
const LEVEL = argNum("--level", 10);
const JSON_OUT = args.includes("--json");
const REASONING_ACCURACY = 0.8;

// ---------- 固定種子 RNG（mulberry32） ----------
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function seedFor(enemyIdx: number, buildIdx: number, run: number): number {
  return (
    (SEED ^
      Math.imul(enemyIdx + 1, 0x9e3779b9) ^
      Math.imul(buildIdx + 1, 0x85ebca6b) ^
      Math.imul(run + 1, 0xc2b2ae35)) >>>
    0
  );
}

// ---------- 四個流派（同等級、同技能數、同裝備槽數） ----------
interface BuildDef {
  id: string;
  name: string;
  classId: ClassId;
  skills: string[];
  activeId: string;
  talentsUnlocked: string[];
  talentsEquipped: string[];
  equipment: Record<string, string>; // slot -> equip id（均衡原裝）
}
const BUILDS: BuildDef[] = [
  {
    id: "assault-patrol",
    name: "強攻夜巡",
    classId: "patrol",
    skills: ["p1", "p2", "p3", "p5", "p14", "p4", "p6", "p8", "p9", "p10"],
    activeId: "p10",
    talentsUnlocked: ["t-alley-feet", "t-cover-hand", "t-startle", "t-no-retreat"],
    talentsEquipped: ["t-cover-hand", "t-startle", "t-no-retreat"],
    equipment: { bell: "tram-bell", claw: "newspaper", cloak: "paper-phone", charm: "city-key" },
  },
  {
    id: "soothe-medium",
    name: "安撫通靈",
    classId: "medium",
    skills: ["m1", "m3", "m4", "m6", "m14", "m2", "m5", "m8", "m9", "m10"],
    activeId: "m10",
    talentsUnlocked: ["t-warmth", "t-tip-off", "t-tea-network", "t-everyone-waits"],
    talentsEquipped: ["t-warmth", "t-tea-network", "t-everyone-waits"],
    equipment: { bell: "menu", claw: "newspaper", cloak: "old-ticket", charm: "bookmark" },
  },
  {
    id: "investigate-reporter",
    name: "查證記者",
    classId: "reporter",
    skills: ["r1", "r2", "r4", "r6", "r14", "r3", "r5", "r8", "r9", "r10"],
    activeId: "r10",
    talentsUnlocked: ["t-clue-nose", "t-cross-notes", "t-scene-restore", "t-truth-instinct"],
    talentsEquipped: ["t-cross-notes", "t-scene-restore", "t-truth-instinct"],
    equipment: { bell: "postcard", claw: "newspaper", cloak: "paper-phone", charm: "compass" },
  },
  {
    id: "chain-medium",
    name: "連鎖靈視",
    classId: "medium",
    skills: ["m1", "m3", "m4", "m2", "m5", "m11", "m12", "m13", "m7", "m15"],
    activeId: "m15",
    talentsUnlocked: ["t-clue-nose", "t-cross-notes", "t-alley-feet", "t-cover-hand", "t-warmth"],
    talentsEquipped: ["t-cross-notes", "t-cover-hand", "t-warmth"],
    equipment: { bell: "tram-bell", claw: "torch", cloak: "amulet", charm: "bookmark" },
  },
];

// 非均衡打法換共鳴裝備入對應槽（配裝一部分，均衡保持原裝）
const RESONANCE_SWAP: Partial<Record<StanceId, string>> = {
  lamp: "torch",
  shadow: "amulet",
  crowd: "postcard",
};

function makeGame(build: BuildDef, stance: StanceId): GameState {
  const slots: EquippedSlots = emptyEquippedSlots();
  for (const [slot, id] of Object.entries(build.equipment)) {
    slots[slot as keyof EquippedSlots] = id;
  }
  const owned = new Set(Object.values(build.equipment));
  const swap = RESONANCE_SWAP[stance];
  if (swap) {
    const slot = EQUIP_SLOT[swap];
    if (slot) slots[slot] = swap;
    owned.add(swap);
  }
  const cleared: Record<string, "truth" | "hard"> = {};
  for (const loc of LOCATIONS) cleared[loc.id] = "truth";
  const game: GameState = {
    ...newGame(`模擬${build.name}`, build.classId),
    level: LEVEL,
    coins: 500,
    skills: [...build.skills],
    cleared,
    equipment: [...owned],
    equipped: slots.bell,
    battles: 30,
    truthEndings: LOCATIONS.length,
    questsDone: LOCATIONS.map((l) => l.testimonyQuestId),
    equipLevels: Object.fromEntries([...owned].map((id) => [id, 1])),
    keyChoices: { "kc-namkoo": "trust", "kc-kowloon": "trust", "kc-tuenmun": "trust" },
    evidence: ["kc-namkoo", "kc-kowloon", "kc-tuenmun"],
    delayedApplied: ["kc-namkoo", "kc-kowloon", "kc-tuenmun"],
    firstCaseSlice: {
      spots: ["yellow-line", "wet-footprints", "old-timetable"],
      spirit: ["waiting-silhouette", "guard-taboo"],
      choice: "guard-taboo",
    },
    equippedSlots: slots,
    activeSlots: [build.activeId, null],
    talents: [...build.talentsUnlocked],
    equippedTalents: [...build.talentsEquipped],
    altNight: true,
    stance,
  };
  return game;
}

// ---------- 玩家政策（四打法共用同一套） ----------
interface Decision {
  kind: BattleActionKind;
  zone: BattleZone;
  activeId?: string;
  lampOn: boolean;
}

function chooseAction(game: GameState, stats: BattleStats, battle: Battle, enemyAtb: number): Decision {
  const truthGoal = game.skills.includes("m4") ? 80 : 100;
  const intent = battle.enemyIntent;
  const adaptThreshold = battle.loc.ruleId === "maze" ? 1 : 2;
  const adaptedKind = battle.streak >= adaptThreshold ? battle.streakKind : null;
  const warning = intent === "burst" && enemyAtb >= 70;
  const lampFor = (kind: BattleActionKind): boolean => {
    if (kind === "technique") return battle.lampOn;
    if (game.stance === "lamp") return true;
    if (game.stance === "shadow") return false;
    if (game.stance === "crowd") return battle.exposure < 80;
    return kind !== "soothe" && kind !== "stealth" && battle.exposure < 85;
  };
  const zoneFor = (kind: BattleActionKind): BattleZone => {
    if (kind === "investigate")
      return intent === "burst"
        ? { band: "mid", cover: "scaffold", dist: 5, warning }
        : { band: "mid", cover: "none", dist: 5.8, warning };
    if (kind === "soothe") return { band: "near", cover: "none", dist: 2, warning };
    if (kind === "attack")
      return battle.courageLeft > stats.courage * 0.3 ||
        (battle.revealed && battle.loc.weakness === "light")
        ? { band: "near", cover: "none", dist: 2, warning }
        : { band: "mid", cover: "none", dist: 5.8, warning };
    if (kind === "dodge" || kind === "stealth")
      return { band: "far", cover: "scaffold", dist: 9 };
    return { band: "mid", cover: "none", dist: 5.8, warning };
  };
  const decide = (kind: BattleActionKind, activeId?: string): Decision => ({
    kind,
    zone: zoneFor(kind),
    activeId,
    lampOn: lampFor(kind),
  });

  // 夜巡技法政策（四打法共用工具、按打法揀用法，唔打斷蓄力所以預警唔用）
  const techReady = (id: string) =>
    !battle.techniquesUsed.includes(id) && battle.focus > 0 && intent !== "burst";
  if (game.stance === "crowd" && battle.turn <= 3 && battle.exposure < 55 && battle.revealed && techReady("borrow-voice"))
    return decide("technique", "borrow-voice");
  if (game.stance !== "crowd" && battle.exposure >= 95 && battle.courageLeft < stats.courage * 0.5 && techReady("tide-calm"))
    return decide("technique", "tide-calm");
  if ((game.stance === "lamp" || game.stance === "balanced") && battle.exposure >= 95 && battle.lampOn && techReady("lamp-shadow"))
    return decide("technique", "lamp-shadow");
  if (!battle.nightRuleUsed && battle.turn <= 2) return decide("night-rule");
  if (battle.exposure >= 90 && battle.stealthCooldown === 0 && battle.focus > 0 && game.stance !== "crowd")
    return decide("stealth");
  if (
    !battle.classSolutionUsed &&
    battle.turn <= 3 &&
    (game.classId !== "patrol" || battle.resentment > 60 || battle.truth >= 70 || intent === "burst")
  )
    return decide("class-solution");
  const clueEffect = battle.loc.clueSkill.effect;
  if (
    battle.cluesRevealed >= 2 &&
    battle.clueSkillCooldown === 0 &&
    (clueEffect === "claw"
      ? battle.resentment > 55 || battle.truth >= truthGoal - 25
      : clueEffect === "unlock"
        ? !battle.revealed || battle.resentment > 50
        : battle.resentment <= 40 || battle.truth <= 70 || intent === "burst")
  )
    return decide("clue-skill");
  const activeId = game.activeSlots.find(
    (id): id is string => id !== null && !battle.activesUsed.includes(id),
  );
  if (
    activeId &&
    (activeId === "p10"
      ? battle.resentment > 60 || battle.truth >= 70 || intent === "burst"
      : battle.turn >= 3 || intent === "burst" || battle.truth >= 55)
  )
    return decide("active", activeId);
  if (
    battle.specialLeft > 0 &&
    (game.classId === "patrol"
      ? (!battle.revealed && battle.resentment > 55) || battle.truth >= 70 || intent === "burst"
      : !battle.revealed ||
        intent === "burst" ||
        (game.classId === "medium" && battle.truth < 65) ||
        (game.classId === "reporter" &&
          (battle.courageLeft < stats.courage * 0.55 || battle.truth < 70)))
  )
    return decide("special");
  if (battle.focus <= 0) return decide("attack");

  const soothePct = sootheChance(game, stats, battle, { band: "near", cover: "none", dist: 2 });
  if (
    intent === "burst" &&
    battle.courageLeft < stats.courage * 0.3 &&
    battle.dodgeCooldown === 0 &&
    soothePct < 60
  )
    return decide("dodge");

  // 主招權重：打法傾向 + 弱點 + 意圖 + 局勢，避開已適應招式
  const tier = exposureTier(battle.exposure);
  const w: Record<string, number> =
    game.stance === "lamp"
      ? { investigate: 3, soothe: 1, attack: 1.5 }
      : game.stance === "shadow"
        ? { investigate: 1, soothe: 3, attack: 0.5 }
        : game.stance === "crowd"
          ? tier >= 2
            ? { investigate: 3, soothe: 0.5, attack: 2 }
            : { investigate: 1, soothe: 1, attack: 1.5 }
          : { investigate: 2, soothe: 2, attack: 1 };
  if (battle.revealed && battle.guardTurns === 0) {
    if (battle.loc.weakness === "object") w.investigate = (w.investigate ?? 0) + 2;
    if (battle.loc.weakness === "voice") w.soothe = (w.soothe ?? 0) + 2;
    if (battle.loc.weakness === "light") w.attack = (w.attack ?? 0) + 1;
  }
  if (intent === "veil") w.investigate = -10;
  if (intent === "burst" || intent === "drain") {
    w.investigate = -10;
    if (soothePct >= 55) w.soothe = (w.soothe ?? 0) + 1;
    else w.attack = (w.attack ?? 0) + 2;
  }
  if (battle.truth >= 85) w.soothe = (w.soothe ?? 0) + 5;
  if (battle.truth >= truthGoal - 18) {
    w.investigate = (w.investigate ?? 0) + 2;
    w.soothe = (w.soothe ?? 0) + 2;
    w.attack = (w.attack ?? 0) - 2;
  }
  if (battle.truth < truthGoal - 35) w.attack = (w.attack ?? 0) - 1;
  if (battle.resentment <= 40 && battle.truth < truthGoal - 15) {
    w.attack = (w.attack ?? 0) - 5;
    w.investigate = (w.investigate ?? 0) + 1;
    w.soothe = (w.soothe ?? 0) + 1;
  }
  if (battle.courageLeft < stats.courage * 0.35) {
    w.soothe = (w.soothe ?? 0) + 2;
    w.attack = (w.attack ?? 0) - 1;
  }
  if (adaptedKind && adaptedKind in w) w[adaptedKind] = -10;
  if (battle.lastKind && battle.lastKind in w) w[battle.lastKind] = (w[battle.lastKind] ?? 0) - 0.5;

  const order: BattleActionKind[] = ["investigate", "soothe", "attack"];
  let best: BattleActionKind = "attack";
  let bestW = -Infinity;
  for (const kind of order) {
    const weight = w[kind] ?? 0;
    if (weight > bestW) {
      bestW = weight;
      best = kind;
    }
  }
  return decide(best);
}

function zoneForStrike(game: GameState, stats: BattleStats, battle: Battle): BattleZone {
  if (battle.dodgeWindow) return { band: "mid", cover: "none", dist: 5.8 };
  const intent = battle.enemyIntent;
  if (
    intent === "burst" &&
    !battle.enemyInterrupted &&
    !battle.companionShield &&
    !(game.skills.includes("p3") && !battle.burstShieldUsed)
  )
    return { band: "far", cover: "scaffold", dist: 9 };
  if (intent === "drain" && !battle.enemyInterrupted && !battle.enemySootheOk)
    return { band: "far", cover: "scaffold", dist: 9 };
  if (intent === "veil" && battle.lastKind === "investigate")
    return { band: "mid", cover: "scaffold", dist: 5 };
  if (battle.courageLeft < stats.courage * 0.35)
    return { band: "far", cover: "scaffold", dist: 9 };
  return { band: "mid", cover: "none", dist: 5.8 };
}

// ---------- 單場模擬（ATB 事件循環） ----------
interface SimResult {
  outcome: BattleOutcome;
  timeout: boolean;
  turns: number;
  actions: number;
  enemyStrikes: number;
  seconds: number;
  courageLeft: number;
  courageCap: number;
  truth: number;
  exposurePeak: number;
  xp: number;
  coins: number;
  drops: number;
  fallbacks: number;
}

function simulateOne(game: GameState, loc: LocationDef, seed: number): SimResult {
  const stats = derivedStats(game);
  const rng = mulberry32(seed);
  let battle = createBattle(game, stats, loc, { rng, allCleared: true }).battle;
  battle.log = [];
  let atb = { player: 0, enemy: 0 };
  let actions = 0;
  let enemyStrikes = 0;
  let seconds = 0;
  let fallbacks = 0;
  let outcome: BattleOutcome | null = null;

  while (!outcome && actions < 48 && seconds < 240) {
    if (battle.pendingDeduction) {
      const ded = battle.loc.deductions[battle.deductionsDone];
      const choice = ded
        ? rng() < REASONING_ACCURACY
          ? ded.correctIndex
          : (ded.correctIndex + 1) % ded.options.length
        : 0;
      const res = resolveDeduction(game, stats, battle, choice);
      battle = res.battle;
      battle.log = [];
      outcome = res.outcome;
      atb = { ...atb, enemy: Math.min(atb.enemy, 70) }; // 推理定格完結封頂 70（同 App）
      continue;
    }
    if (battle.pendingNightRule) {
      const rule = battle.loc.nightRule;
      const choice =
        rng() < REASONING_ACCURACY ? rule.correctIndex : (rule.correctIndex + 1) % rule.options.length;
      const res = resolveNightRule(game, stats, battle, choice);
      battle = res.battle;
      battle.log = [];
      outcome = res.outcome;
      continue;
    }
    if (atb.player >= 100) {
      const decision = chooseAction(game, stats, battle, atb.enemy);
      if (decision.lampOn !== battle.lampOn) battle = toggleBattleLamp(battle);
      atb = {
        player: decision.kind === "night-rule" ? atb.player : 0,
        enemy: pushbackEnemyAtb(atb.enemy, battleActionPushback(game, decision.kind)),
      };
      if (decision.kind !== "night-rule") actions += 1;
      let res = resolveBattleAction(game, stats, battle, decision.kind, decision.zone, decision.activeId, rng);
      if (res.status === "rejected" || res.status === "noop") {
        fallbacks += 1;
        res = resolveBattleAction(
          game, stats, battle, "attack", { band: "mid", cover: "none", dist: 5.8 }, undefined, rng,
        );
      }
      battle = res.battle;
      battle.log = [];
      outcome = res.outcome;
      continue;
    }
    const step = advanceAtb(atb, 0.1, {
      playerPeriod: battlePlayerPeriod(game, battle),
      enemyPeriod: battleEnemyPeriod(battle),
    });
    atb = step.state;
    seconds += 0.1;
    if (step.enemyStruck) {
      enemyStrikes += 1;
      const res = resolveEnemyStrike(game, stats, battle, zoneForStrike(game, stats, battle), rng);
      battle = res.battle;
      battle.log = [];
      outcome = res.outcome;
    }
  }

  const timeout = outcome === null;
  const finalOutcome: BattleOutcome = outcome ?? "retreat";
  const finish = finishBattleCore(game, stats, battle, finalOutcome, rng);
  return {
    outcome: finalOutcome,
    timeout,
    turns: battle.turn,
    actions,
    enemyStrikes,
    seconds,
    courageLeft: Math.max(0, battle.courageLeft),
    courageCap: stats.courage,
    truth: battle.truth,
    exposurePeak: battle.exposurePeak,
    xp: finish.xpGain,
    coins: finish.coinGain,
    drops: finish.drops.length,
    fallbacks,
  };
}

// ---------- 聚合 ----------
interface Agg {
  n: number;
  truth: number;
  hard: number;
  retreat: number;
  timeout: number;
  turns: number;
  actions: number;
  enemyStrikes: number;
  seconds: number;
  courageFrac: number;
  truthEnd: number;
  exposurePeak: number;
  xp: number;
  coins: number;
  drops: number;
  fallbacks: number;
}
const emptyAgg = (): Agg => ({
  n: 0, truth: 0, hard: 0, retreat: 0, timeout: 0, turns: 0, actions: 0,
  enemyStrikes: 0, seconds: 0, courageFrac: 0, truthEnd: 0, exposurePeak: 0,
  xp: 0, coins: 0, drops: 0, fallbacks: 0,
});
function addResult(agg: Agg, r: SimResult) {
  agg.n += 1;
  agg[r.outcome] += 1;
  if (r.timeout) agg.timeout += 1;
  agg.turns += r.turns;
  agg.actions += r.actions;
  agg.enemyStrikes += r.enemyStrikes;
  agg.seconds += r.seconds;
  agg.courageFrac += r.outcome === "retreat" ? 0 : r.courageLeft / r.courageCap;
  agg.truthEnd += r.truth;
  agg.exposurePeak += r.exposurePeak;
  agg.xp += r.xp;
  agg.coins += r.coins;
  agg.drops += r.drops;
  agg.fallbacks += r.fallbacks;
}
function scoreOf(agg: Agg): number {
  return (
    100 * (agg.truth / agg.n) +
    55 * (agg.hard / agg.n) +
    10 * (agg.courageFrac / agg.n) -
    0.4 * (agg.turns / agg.n)
  );
}
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const num = (x: number, d = 2) => x.toFixed(d);

const stanceIds = STANCES.map((s) => s.id);
const cells = new Map<string, Agg>(); // stance|build|enemy
const byStance = new Map<StanceId, Agg>(stanceIds.map((id) => [id, emptyAgg()]));
const started = Date.now();

for (let b = 0; b < BUILDS.length; b++) {
  const build = BUILDS[b]!;
  for (const stance of stanceIds) {
    const game = makeGame(build, stance);
    for (let e = 0; e < LOCATIONS.length; e++) {
      const loc = LOCATIONS[e]!;
      const cell = emptyAgg();
      for (let run = 0; run < RUNS; run++) {
        const result = simulateOne(game, loc, seedFor(e, b, run));
        addResult(cell, result);
        addResult(byStance.get(stance)!, result);
      }
      cells.set(`${stance}|${build.id}|${loc.id}`, cell);
    }
  }
}
const elapsedSec = (Date.now() - started) / 1000;

// ---------- 判讀 ----------
interface CellVerdict {
  build: string;
  enemy: string;
  scores: Record<string, number>;
  truthRates: Record<string, number>;
  /** 飽和格：四打法真相率全部 ≥99%，分唔出打法好壞 */
  saturated: boolean;
  soleBest: StanceId | null;
  sharedBest: StanceId[];
}
const verdicts: CellVerdict[] = [];
const soleCounts = new Map<StanceId, number>(stanceIds.map((id) => [id, 0]));
const sharedCounts = new Map<StanceId, number>(stanceIds.map((id) => [id, 0]));
/** 有效格（非飽和）獨佔／並列：審計判線用呢個，唔俾天花板格充數 */
const effSoleCounts = new Map<StanceId, number>(stanceIds.map((id) => [id, 0]));
const effSharedCounts = new Map<StanceId, number>(stanceIds.map((id) => [id, 0]));
for (const build of BUILDS) {
  for (const loc of LOCATIONS) {
    const scores: Record<string, number> = {};
    const truthRates: Record<string, number> = {};
    for (const stance of stanceIds) {
      const cell = cells.get(`${stance}|${build.id}|${loc.id}`)!;
      scores[stance] = scoreOf(cell);
      truthRates[stance] = cell.truth / cell.n;
    }
    const saturated = stanceIds.every((id) => (truthRates[id] ?? 0) >= 0.99);
    const sorted = [...stanceIds].sort((a, b2) => (scores[b2] ?? 0) - (scores[a] ?? 0));
    const best = sorted[0]!;
    const second = sorted[1]!;
    const soleBest = (scores[best] ?? 0) - (scores[second] ?? 0) > 1 ? best : null;
    const sharedBest = stanceIds.filter((id) => (scores[best] ?? 0) - (scores[id] ?? 0) <= 1);
    if (soleBest) soleCounts.set(soleBest, (soleCounts.get(soleBest) ?? 0) + 1);
    for (const id of sharedBest) sharedCounts.set(id, (sharedCounts.get(id) ?? 0) + 1);
    if (!saturated) {
      if (soleBest) effSoleCounts.set(soleBest, (effSoleCounts.get(soleBest) ?? 0) + 1);
      for (const id of sharedBest) effSharedCounts.set(id, (effSharedCounts.get(id) ?? 0) + 1);
    }
    verdicts.push({ build: build.name, enemy: loc.name, scores, truthRates, saturated, soleBest, sharedBest });
  }
}
const saturatedCells = verdicts.filter((v) => v.saturated).length;
const effectiveCells = verdicts.length - saturatedCells;
/** 特色打法（非均衡）有效格獨佔＋並列 0 格 = 冇有效主場，審計 FAIL */
const featuredIds = stanceIds.filter((id) => id !== "balanced");
const featuredNoHome = featuredIds.filter(
  (id) => (effSoleCounts.get(id) ?? 0) + (effSharedCounts.get(id) ?? 0) === 0,
);
const saturationBlocksPass = saturatedCells > 8;
const totalCells = verdicts.length;
const enemySoleCounts = new Map<StanceId, number>(stanceIds.map((id) => [id, 0]));
for (const loc of LOCATIONS) {
  const scores = stanceIds.map((id) => {
    const agg = emptyAgg();
    for (const build of BUILDS) {
      const cell = cells.get(`${id}|${build.id}|${loc.id}`)!;
      for (const k of Object.keys(agg) as (keyof Agg)[]) agg[k] += cell[k];
    }
    return { id, score: scoreOf(agg) };
  }).sort((a, b) => b.score - a.score);
  if ((scores[0]?.score ?? 0) - (scores[1]?.score ?? 0) > 1)
    enemySoleCounts.set(scores[0]!.id, (enemySoleCounts.get(scores[0]!.id) ?? 0) + 1);
}
const dominant = stanceIds.filter(
  (id) => (enemySoleCounts.get(id) ?? 0) >= 5 || (soleCounts.get(id) ?? 0) >= 20,
);
const soleWinners = stanceIds.filter((id) => (soleCounts.get(id) ?? 0) >= 1);
const balancedDead = (sharedCounts.get("balanced") ?? 0) === 0;
// v0.19.0 審計判線：飽和格 >8 唔可寫 PASS；特色打法有效格 0 格最佳/並列即 FAIL
const pass =
  dominant.length === 0 &&
  soleWinners.length >= 3 &&
  !saturationBlocksPass &&
  featuredNoHome.length === 0;

if (JSON_OUT) {
  console.log(JSON.stringify({
    runs: RUNS, seed: SEED, level: LEVEL, elapsedSec,
    byStance: Object.fromEntries([...byStance].map(([id, agg]) => [id, { ...agg, score: scoreOf(agg) }])),
    cells: Object.fromEntries([...cells].map(([k, agg]) => [k, { ...agg, score: scoreOf(agg) }])),
    verdicts, soleCounts: Object.fromEntries(soleCounts), sharedCounts: Object.fromEntries(sharedCounts),
    effSoleCounts: Object.fromEntries(effSoleCounts), effSharedCounts: Object.fromEntries(effSharedCounts),
    saturatedCells, effectiveCells, featuredNoHome, saturationBlocksPass,
    dominant, soleWinners, balancedDead, pass, enemySoleCounts: Object.fromEntries(enemySoleCounts),
  }, null, 2));
  process.exit(0);
}

const stanceName = (id: StanceId) => STANCES.find((s) => s.id === id)?.name ?? id;
console.log(`夜巡打法模擬：4 打法 × 4 流派 × 6 敵人 × ${RUNS} 場 = ${4 * 4 * 6 * RUNS} 場`);
console.log(`場景 Lv.${LEVEL} 異色夜巡重訪、種子 ${SEED}、推理答啱率 ${REASONING_ACCURACY * 100}%、耗時 ${num(elapsedSec, 1)} 秒`);
console.log(`共鳴核實：${BUILDS.map((build) => stanceIds.map((id) => {
  const g = makeGame(build, id);
  return `${build.name}/${stanceName(id)}${id === "balanced" ? "—" : stanceResonance(id, g.equippedSlots, g.equippedTalents) ? "共鳴" : "無共鳴!"}`;
}).join(" ")).join("；")}`);
console.log("");
console.log("== 總覽（每打法 24 格合計） ==");
for (const id of stanceIds) {
  const agg = byStance.get(id)!;
  console.log(
    `${stanceName(id)}：score ${num(scoreOf(agg))}｜真相 ${pct(agg.truth / agg.n)} 硬贏 ${pct(agg.hard / agg.n)} 撤退 ${pct(agg.retreat / agg.n)}` +
    `｜平均回合 ${num(agg.turns / agg.n)} 行動 ${num(agg.actions / agg.n)} 怨靈出手 ${num(agg.enemyStrikes / agg.n)}` +
    `｜剩膽量 ${pct(agg.courageFrac / agg.n)} 暴露峰值 ${num(agg.exposurePeak / agg.n, 0)}` +
    `｜經驗 ${num(agg.xp / agg.n, 0)} 幣 ${num(agg.coins / agg.n, 0)} 掉落 ${num(agg.drops / agg.n)}` +
    (agg.timeout ? `｜超時 ${agg.timeout}` : "") + (agg.fallbacks ? `｜政策 fallback ${agg.fallbacks}` : ""),
  );
}
console.log("");
console.log("== 逐敵人（4 流派合計 score） ==");
for (const loc of LOCATIONS) {
  const parts = stanceIds.map((id) => {
    const agg = emptyAgg();
    for (const build of BUILDS) {
      const cell = cells.get(`${id}|${build.id}|${loc.id}`)!;
      for (const k of Object.keys(agg) as (keyof Agg)[]) agg[k] += cell[k];
    }
    return `${stanceName(id)} ${num(scoreOf(agg))}（真相 ${pct(agg.truth / agg.n)}）`;
  });
  console.log(`${loc.name}（${loc.weakness}）：${parts.join("｜")}`);
}
console.log("");
console.log("== 逐流派（6 敵人合計 score） ==");
for (const build of BUILDS) {
  const parts = stanceIds.map((id) => {
    const agg = emptyAgg();
    for (const loc of LOCATIONS) {
      const cell = cells.get(`${id}|${build.id}|${loc.id}`)!;
      for (const k of Object.keys(agg) as (keyof Agg)[]) agg[k] += cell[k];
    }
    return `${stanceName(id)} ${num(scoreOf(agg))}（真相 ${pct(agg.truth / agg.n)}）`;
  });
  console.log(`${build.name}：${parts.join("｜")}`);
}
console.log("");
console.log(`== 逐格最佳（${totalCells} 格，獨佔 = 領先第二名 >1 分） ==`);
for (const v of verdicts) {
  const scoreText = stanceIds.map((id) => `${stanceName(id)} ${num(v.scores[id] ?? 0)}`).join("｜");
  console.log(`${v.build} × ${v.enemy}：${scoreText} → ${v.soleBest ? `獨佔最佳 ${stanceName(v.soleBest)}` : `並列 ${v.sharedBest.map(stanceName).join("/")}`}${v.saturated ? "（飽和格：四打法真相率 ≥99%，唔計主場證據）" : ""}`);
}
console.log("");
console.log("== 判讀 ==");
for (const id of stanceIds) {
  console.log(`${stanceName(id)}：獨佔最佳 ${soleCounts.get(id)} 格、敵人類型獨佔 ${enemySoleCounts.get(id)}/6、並列最佳 ${sharedCounts.get(id)}/${totalCells} 格；有效格（非飽和 ${effectiveCells} 格）獨佔 ${effSoleCounts.get(id)}、並列 ${effSharedCounts.get(id)}`);
}
console.log(`飽和格 ${saturatedCells}/${totalCells}（四打法真相率全部 ≥99%）、有效格 ${effectiveCells} 格`);
if (saturationBlocksPass)
  console.log(`✗ 飽和格 ${saturatedCells} > 8：證據唔夠分打法好壞，唔可以寫 PASS`);
else console.log(`✓ 飽和格 ${saturatedCells} ≤ 8，證據量過判線`);
if (featuredNoHome.length > 0)
  console.log(`✗ 特色打法有效格 0 格最佳/並列即 FAIL：${featuredNoHome.map(stanceName).join("、")} 喺 ${effectiveCells} 格有效格入面冇主場（原始並列數俾飽和格充咗數）`);
else console.log("✓ 特色打法（提燈／潛行／眾目）有效格各有最佳/並列主場");
if (dominant.length > 0) console.log(`✗ 主導判死：${dominant.map(stanceName).join("、")} 獨佔最佳 ≥5/6 敵人或 ≥20/24 格`);
else console.log("✓ 冇打法主導（獨佔最佳未達 5/6 敵人／20 格）");
console.log(`${soleWinners.length >= 3 ? "✓" : "✗"} 獨佔最佳打法 ${soleWinners.length} 種（${soleWinners.map(stanceName).join("、") || "冇"}），門檻 ≥3 種`);
if (balancedDead) console.log("⚠ 均衡死亡警告：冇任何一格入到最佳 1 分內，預設打法冇人會揀");
else console.log(`✓ 均衡未死：${sharedCounts.get("balanced")} 格並列最佳（有效格並列 ${effSharedCounts.get("balanced")} 格）`);
console.log(pass && !balancedDead ? "結論：PASS（冇主導、至少 3 種打法有主場、均衡未死、飽和格 ≤8、特色打法有效格有主場）" : "結論：未 PASS，見上面逐項（飽和格 >8 唔可寫 PASS）");
