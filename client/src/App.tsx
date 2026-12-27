import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { api } from "./api";
import {
  CLASSES,
  COMPANIONS,
  DAILY_EVENTS,
  DEDUCTION_LINKS,
  EQUIPMENT,
  FIRST_CASE_SLICE,
  INTENT_LABEL,
  KEY_CHOICES,
  LEVEL_CAP,
  LOCATIONS,
  RARITY_LABEL,
  RESPEC_COST,
  SKILLS,
  SKILL_BRANCHES,
  STRUCTURE_180,
  WEAKNESS_LABEL,
  xpForLevel,
  type ClassId,
  type EnemyIntent,
  type FirstCaseChoiceId,
  type LocationDef,
  type Rarity,
} from "./game/content";
import {
  EQUIP_SLOTS,
  EQUIP_SLOT,
  GROWTH_PURPOSES,
  TALENTS,
  TALENT_EQUIP_MAX,
  TALENT_FAMILIES,
  emptyEquippedSlots,
  equippedIds,
  growthInventory,
  growthValidationIssues,
  isEquippedId,
  normalizeActiveSlots,
  normalizeEquippedSlots,
  normalizeTalents,
  talentById,
  talentPointsTotal,
  talentUnlockable,
  toggleActiveSlot,
  toggleEquipSlot,
  toggleEquippedTalent,
  type EquippedSlots,
  type GrowthPurpose,
} from "./game/growth";
import {
  actionEffectsText,
  actionOk,
  actionRejected,
  actionResultText,
  advanceAtb,
  armCooldown,
  clampedInt,
  CURRENT_SAVE_VERSION,
  duplicateIds,
  inspectSaveVersion,
  missingRefs,
  repairSubset,
  frameDeltaSeconds,
  knownIdEnum,
  knownIdNumbers,
  knownIds,
  LOOP_CLEAR_STREAK,
  LOOP_DETAILS,
  loopChoiceCorrect,
  makeLoopRound,
  matchClueLink,
  pushbackEnemyAtb,
  STREET_EVENT_MIN_GAP_MS,
  STREET_EVENT_QUIET_AFTER_DIALOG_MS,
  pickStreetEvent,
  streetEventProtection,
  streetEventSchedule,
  tryAcquireCooldown,
  type ActionResult,
  type ActionSuccess,
  type LoopRound,
} from "./game/engine";
import { World3D, type WorldMarker } from "./game/World3D";
import { CHANGELOG, GAME_VERSION } from "./game/changelog";
import {
  ensureAudioContext,
  playFirstCaseCue,
  setAmbientScene,
  unlockAmbient,
} from "./game/ambient";
import { Battle3D, BATTLE_PRESETS, type BattleZone } from "./game/Battle3D";
import { CASE_POS, COLLECTIBLES, PLAYER_START, SIDE_QUESTS, STREET_EVENTS, isCoreQuest, type SideQuestDef, type StreetEventDef } from "./game/quests";
import {
  applyMainlineBFact,
  MAINLINE_B_CH1,
  MAINLINE_B_CH2,
  mainlineBCh2Progress,
  mainlineBCurrentChapter,
  mainlineBNextStepText,
  mainlineBNextTarget,
  mainlineBProgress,
  normalizeMainlineBFacts,
  type MainlineBFact,
} from "./game/mainlineB";
import choihungImg from "./assets/choihung-neon.webp";
import namkooImg from "./assets/namkoo-neon.webp";
import tuenmunImg from "./assets/tuenmun-neon.webp";
import wahfuImg from "./assets/wahfu-cat.webp";
import kowloonImg from "./assets/kowloon-cat.webp";
import cuhkImg from "./assets/cuhk-cat.webp";
import heroImg from "./assets/hero-sticker.webp";
import catPatrolImg from "./assets/cat-patrol-sticker.webp";
import catMediumImg from "./assets/cat-medium-sticker.webp";
import catReporterImg from "./assets/cat-reporter-sticker.webp";

const CLASS_PORTRAIT: Record<ClassId, string> = {
  patrol: catPatrolImg,
  medium: catMediumImg,
  reporter: catReporterImg,
};
const CLASS_OUTFIT: Record<ClassId, string> = {
  patrol: "巡邏外套＋電筒",
  medium: "符籙披肩＋鈴鐺",
  reporter: "相機＋記者證＋帽",
};

const LOC_IMAGES: Record<string, string> = {
  choihung: choihungImg,
  namkoo: namkooImg,
  wahfu: wahfuImg,
  kowloon: kowloonImg,
  cuhk: cuhkImg,
  tuenmun: tuenmunImg,
};

// ---------- 存檔（版本號 + 遷移） ----------
interface GameState {
  version: number;
  name: string;
  classId: ClassId;
  level: number;
  xp: number;
  skillPoints: number;
  coins: number;
  skills: string[];
  cleared: Record<string, "truth" | "hard">;
  equipment: string[];
  equipped: string | null;
  daily: { date: string; done: boolean; streak: number; lastDate: string };
  battles: number;
  truthEndings: number;
  questsDone: string[];
  collected: string[];
  equipLevels: Record<string, number>;
  pos: { x: number; z: number };
  anomaliesDone: string[];
  prologueSeen: boolean;
  streetEventsSeen: string[];
  innerTruths: string[];
  teaBuff: boolean;
  altNight: boolean;
  /** 已接支線（跨更保留，唔每日重置） */
  acceptedQuests: string[];
  /** 撤退後保留嘅調查進度：下更再查同一宗，入場真相加返 */
  retainedTruth: Record<string, number>;
  soundOn: boolean;
  /** 連續撤退次數（連敗提示用，贏一場清零） */
  retreatStreak: Record<string, number>;
  /** 常駐配角記住嘅選擇：companionId -> 玩家揀過嘅選項文字 */
  companionMemory: Record<string, string>;
  /** 關鍵犧牲選擇（全遊戲 3 個）：choiceId -> 私心／信任，揀咗唔可以改，全程追蹤 */
  keyChoices: Record<string, "private" | "trust">;
  /** 永久證據：關鍵抉擇揀完即刻入檔案（choiceId 列表），唔可以刪，圖鑑同結局引用 */
  evidence: string[];
  /** 延遲後果已兌現嘅關鍵抉擇（choiceId 列表）：私心代價／信任回報下一宗先兌現 */
  delayedApplied: string[];
  /** 巡夜記憶：垂直地標錨點已到訪（竹棚／貓道高處），圖鑑逐個記錄 */
  patrolMemories: string[];
  /** 電車時間表分支已完成（key = 香港日期:班次階段），每日每階段一次，唔刷獎勵 */
  tramBranches: string[];
  /** 裝備掉落保底：連續結案冇掉落次數，夠 DROP_PITY_MAX-1 下一宗必掉 */
  dropPity: number;
  /** 鎖定裝備：分解／一鍵分解／清背包都唔會郁佢（傳聞遺物辨識嗰陣自動鎖） */
  lockedEquipment: string[];
  /** 未辨識裝備（equip id，可重複）：新掉落先入呢度，辨識免費揭曉；
   *  同一件多過一份，辨識嗰陣多出嘅份數自動轉強化。佔背包格。 */
  unidentified: string[];
  /** 曾經擁有過嘅裝備：分解咗圖鑑記錄都唔會消失（收集進度唔倒退） */
  everOwned: string[];
  /** 第一案垂直切片進度：3 調查位、2 靈視、二選一結果，跨更保留 */
  firstCaseSlice: {
    spots: string[];
    spirit: string[];
    choice: FirstCaseChoiceId | null;
  };
  /** 尾班車循環（異常循環參考）：每日出到循環一次派獎，之後練習唔派 */
  loopPatrol: { date: string; cleared: boolean; best: number; clears: number };
  /** 線索連線板（貓偵探參考）：已連啱嘅連線 id，獎勵只派一次 */
  deductionLinks: string[];
  /** 夜巡筆記碎片（α 新內容）：已拾起嘅碎片 id，圖鑑可重溫，
   *  集齊拼返完整一頁派一次獎勵。舊存檔冇呢欄，遷移補空陣列，
   *  存檔格式維持 v2。 */
  noteFragments: string[];
  /** 主線 B「失物與回聲」事實記錄（v0.9.7）：只存做咗乜
   *  （接任務／攞失物／聽回聲／交還），步驟由事實推算；
   *  舊存檔冇呢欄，遷移補空，存檔格式維持 v2。 */
  mainlineB: string[];
  /** 成長大更新（v0.9.8）：裝備四槽（鈴／爪／披風／護符）。
   *  equipped 保留做舊版相容欄，永遠同步四槽第一件；
   *  結算一律睇 equippedSlots。舊存檔遷移自動入槽，格式維持 v2。 */
  equippedSlots: EquippedSlots;
  /** 技能配裝：2 個主動技槽（已學主動技先入得，戰鬥只出入槽嗰兩招） */
  activeSlots: (string | null)[];
  /** 天賦已解鎖（3 系×4，逐層鏈；點數由等級＋結案數推導唔另存） */
  talents: string[];
  /** 天賦已裝備（同時最多 3 個，Keystone 最多 1 個＝被動位） */
  equippedTalents: string[];
}

/** 天賦生效判定：裝備咗先生效，解鎖咗唔裝唔生效（UI 寫明） */
function hasTalent(g: Pick<GameState, "equippedTalents">, id: string): boolean {
  return g.equippedTalents.includes(id);
}
/** 舊版相容欄同步：equipped = 四槽第一件（俾舊存檔讀者睇） */
function syncLegacyEquipped(slots: EquippedSlots): string | null {
  return equippedIds(slots)[0] ?? null;
}

// 垂直地標錨點：全部喺現有竹棚／貓道高處，唔加新地圖；企到高處先觸發巡夜記憶。
const PATROL_ANCHORS = [
  { id: "anchor-scaffold", x: -9.5, z: 54, y: 3.25, label: "竹棚平台錨點", hint: "出生點西邊▲竹棚平台上面",
    memory: "企上竹棚平台，成條街嘅招牌次序一覽無遺：邊塊先熄、邊塊後熄，黑貓全部記低。巡夜唔止行地面，仲要識睇高處。" },
  { id: "anchor-catwest", x: -9.5, z: 34, y: 2.6, label: "西貓道錨點", hint: "西邊貓道中段（簷篷木板路）",
    memory: "西貓道上面望落去，彩虹站入口嘅人流同腳步聲方向分得清清楚楚。黑貓喺簷篷邊留低一個爪印。" },
  { id: "anchor-bridge", x: 9.5, z: 18, y: 2.6, label: "天橋貓道錨點", hint: "東邊貓道北端，望住夜巡天橋招牌",
    memory: "企喺貓道望天橋，橋底光帶同電車路軌成一條線。黑貓記低：迷路嗰陣，抬頭搵天橋招牌就搵得返方向。" },
  { id: "anchor-cateast", x: 9.5, z: 2, y: 2.6, label: "東貓道錨點", hint: "東邊貓道南段，近南固臺街口",
    memory: "東貓道南段聽到山邊舊宅盞燈嘅電流聲。黑貓豎起耳仔，將呢個高度嘅風聲記入巡夜記憶。" },
  { id: "anchor-catsouth", x: 9.5, z: -30, y: 2.6, label: "南貓道錨點", hint: "南邊貓道中段，望住城寨記憶巷口",
    memory: "南貓道上面，記憶巷嘅市集聲好似近咗。黑貓望住巷口盞燈，記低邊個檔口先收、邊個後收。" },
] as const;

// 電車時間表分支：46 秒一班（同街道幽靈電車同步），邊個階段去站牌，分支就唔同。
type TramPhase = "arriving" | "passing" | "departing" | "waiting";
const TRAM_PHASE_LABEL: Record<TramPhase, string> = {
  arriving: "駛入中", passing: "經過中", departing: "離站入霧", waiting: "等下一班",
};
const TRAM_BRANCHES: Record<TramPhase, { desc: string; choices: { label: string; outcome: string; xp: number; coins: number }[] }> = {
  arriving: {
    desc: "遠處傳嚟叮叮聲，冷青車身駛入街道。時間表寫住：呢班車經過嗰陣，車身會做流動掩體。",
    choices: [
      { label: "借電車掩體，跟車行一段查街角", outcome: "你貼住冷青車身行，怪事嘅視線俾車身擋住，街角嘅痕跡睇得一清二楚。掩體唔止戰鬥有用，行街都用得着。", xp: 18, coins: 0 },
      { label: "企定站牌，記低呢班車嘅時間", outcome: "你記低到站時間同車尾取消站名。香港夜晚嘅規律，電車時間表係其中一頁。", xp: 12, coins: 10 },
    ],
  },
  passing: {
    desc: "幽靈電車正喺身邊經過，冷青車窗入面坐滿望住前面嘅影。呢個時刻，夜間規律計時凍結。",
    choices: [
      { label: "借掩體過街，順便睇清車窗入面", outcome: "車身擋住成條街嘅目光，你安全過街，仲睇到車窗入面嘅影輕輕點頭。呢班車，載緊返唔到屋企嘅人。", xp: 20, coins: 0 },
      { label: "喺站牌下面搖鈴送行", outcome: "鈴聲入面，叮叮聲慢慢遠去，好似終於到站。街坊話，嗰晚之後路軌靜咗好多。", xp: 14, coins: 14 },
    ],
  },
  departing: {
    desc: "電車離站入霧，尾燈越嚟越細。車尾掛住一塊牌，寫住一個取消咗嘅站名。",
    choices: [
      { label: "跳上貓道，追住尾燈睇清楚站名", outcome: "霧散之前你睇清站名，同檔案入面一宗舊案對得上。追車唔係為咗上車，係為咗記低佢去邊。", xp: 24, coins: 0 },
      { label: "唔追，記低離站時間同方向", outcome: "你企定記低晒。檔案入面，電車時間表又完整咗一格，之後查案用得着。", xp: 16, coins: 8 },
    ],
  },
  waiting: {
    desc: "路軌靜晒，下一班車未到。站牌時間表寫住班次，強叔話夜車停低唔係壞咗，係等人。",
    choices: [
      { label: "睇時間表，計下下一班幾時到", outcome: "你計好班次：46 秒一班，經過嗰陣有掩體。之後入案，你會記得邊回合電車到。", xp: 12, coins: 0 },
      { label: "陪站牌等車，聽街坊講尾班車", outcome: "等車嘅街坊講起尾班車傳聞，你記低咗，仲收到一封夜巡幣利是。等人嘅時間，唔係浪費。", xp: 18, coins: 8 },
    ],
  },
};

// 街頭異變互動點：自由行唔空洞，查一次有 lore + 小獎勵
const ANOMALIES = [
  {
    id: "anom-sign", x: -8.6, z: 30, label: "異變：閃爍霓虹招牌",
    title: "異變 — 閃爍霓虹招牌",
    body: "飲品機上面塊招牌閃到好似打摩斯密碼。你數住節奏：三短、三長、三短——唔係求救，係隔籬舖雪櫃壓縮機嘅電流聲。招牌即刻唔閃喇，好似俾你睇穿咗唔好意思。",
    xp: 16, coins: 10,
  },
  {
    id: "anom-paper", x: 8.6, z: -14, label: "異變：紙紮店櫥窗",
    title: "異變 — 紙紮店櫥窗",
    body: "紙紮店櫥窗入面，紙紮手機、紙紮跑車排到整整齊齊。最入面有一部紙紮霓虹招牌，寫住「夜巡」兩個字——你唔記得自己訂過。店主瞓咗，聽朝先問。符紙喺櫥窗邊輕輕郁，好似同你打招呼。",
    xp: 18, coins: 8,
  },
  {
    id: "anom-news", x: -8.6, z: -34, label: "異變：無人報紙檔",
    title: "異變 — 無人報紙檔",
    body: "報紙檔冇人，頭版日期係聽日。你拎起一份，頭版標題寫住你個名同「今晚夜巡順利」。你放低報紙，眨一眨眼，日期變返今日。可能係印刷錯誤，可能唔係。",
    xp: 20, coins: 12,
  },
  {
    id: "anom-lift", x: 8.6, z: 44, label: "異變：自己開閂嘅升降機",
    title: "異變 — 自己開閂嘅升降機",
    body: "大廈升降機門自己開咗，入面冇人，樓層燈停喺一個唔存在嘅樓層。黑貓望住入面，鈴鐺輕響——門慢慢閂返，好似俾你睇穿咗。",
    xp: 24, coins: 14,
  },
  {
    id: "anom-well", x: -8.6, z: -58, label: "異變：封咗嘅古井",
    title: "異變 — 封咗嘅古井",
    body: "後巷盡頭有一口封咗嘅古井，井蓋上面放住一碗清水，水面映住嘅月亮，比天上面嗰個圓。你飲咗一啖——係普通嘅水，但好甜。",
    xp: 28, coins: 16,
  },
  {
    id: "anom-phone", x: 8.6, z: 58, label: "異變：響緊嘅公用電話",
    title: "異變 — 響緊嘅公用電話",
    body: "公用電話響個不停，你跳上去用爪㩒住聽筒。入面傳嚟海浪聲，同埋一句好遠嘅「返嚟食飯喇」。你輕輕應咗一句，電話就停咗。",
    xp: 26, coins: 18,
  },
] as const;

// 夜巡筆記碎片（α）：前任夜巡黑貓留低嘅筆記散落街道同貓道，
// 第一案結案後開放。拾起即讀一頁、入圖鑑可重溫；集齊 8 頁拼返
// 完整筆記，派一次獎勵。內容伏筆主線「失物與回聲」：失物會留
// 低回聲，等主人返嚟拎。
const NOTE_FRAGMENTS = [
  {
    id: "note-1", x: -5.5, z: 58, title: "第一頁 · 唔好應",
    hint: "街道北端街口，近公用電話對面行人路",
    body: "「夜巡第一規矩：聽到有人嗌你個名，唔好即刻應。失物會學主人把聲，喺街口等你回頭。等三秒，聲散咗，先好行。」字跡好舊，紙邊有爪痕。",
  },
  {
    // α 修復：舊座標 z=44 唔喺任何貓道上面，提示話高處但標記
    // 喺地面，搵極都搵唔到。搬去東邊貓道（z 20..0）北段真位置。
    id: "note-2", x: 9.5, z: 14, title: "第二頁 · 失物有回聲",
    hint: "東邊貓道北段（簷篷木板路高處，爬斜坡上去）",
    body: "「唔見咗嘅嘢唔會即刻消失。鎖匙、雨傘、車票，跌喺邊度，嗰度就留低回聲，夜晚重播主人搵佢嗰句說話。聽到重播，唔好驚，記低位置。」",
  },
  {
    id: "note-3", x: -6, z: 22, title: "第三頁 · 等緊一個人",
    hint: "深夜茶餐廳對面嘅行人路邊",
    body: "「每件失物都等緊一個人返嚟拎。等得耐，回聲會變成怪事；有人記得佢等緊邊個，怪事就安息。夜巡嘅工作，係幫失物記住。」",
  },
  {
    // α 修復：舊座標 x=5.5 貼住泊車碰撞盒邊，企埋去俾車推開，
    // 拾起掣時出時唔出。移東少少去行人路邊，離開車身範圍。
    id: "note-4", x: 6.2, z: 6, title: "第四頁 · 數腳步聲",
    hint: "街道中段，電車路軌東邊行人路",
    body: "「巡街嗰陣數腳步聲：自己四隻腳，街坊兩隻腳。如果數到多咗一對，唔好停，行去有燈嘅地方。嗰對腳步，係一件失物跟緊你，想你帶佢返屋企。」",
  },
  {
    // α 修復：舊座標 z=-14 唔喺西邊貓道（z 44..24）範圍，
    // 搬去貓道南段真位置，避開錨點／碎片 z=34 唔重疊。
    id: "note-5", x: -9.5, z: 28, title: "第五頁 · 高處聽得清",
    hint: "西邊貓道南段（簷篷木板路高處，爬斜坡上去）",
    body: "「地面聽到嘅回聲好亂，貓道上面聽得清邊件失物喺邊度喊。搵唔到嘅時候，爬高啲。成條街嘅失物，喺高處一覽無遺。」",
  },
  {
    id: "note-6", x: 6, z: -24, title: "第六頁 · 唔好追尾燈",
    hint: "城寨記憶巷口以南嘅行人路",
    body: "「尾班車尾燈上面掛住嘅，唔係站名，係一件失物嘅名字。唔好追，追到都拎唔返。記低個名，聽晚去站牌等，佢會自己落車。」",
  },
  {
    id: "note-7", x: -5.5, z: -44, title: "第七頁 · 留低爪印",
    hint: "街道南段，古井後巷入口附近",
    body: "「查完一宗案，喺原地留低爪印。唔係威風，係俾下一隻夜巡貓知：呢度有人嚟過，呢件失物有人記得。爪印係夜巡嘅簽名。」",
  },
  {
    // α 修復：舊座標 z=-58 唔喺南邊貓道（z -20..-40）範圍，
    // 搬去貓道尾段真位置，避開支線街坊 z=-38 唔搶掣。
    id: "note-8", x: 9.5, z: -35, title: "第八頁 · 俾下一隻貓",
    hint: "南邊貓道尾段（簷篷木板路高處，爬斜坡上去）",
    body: "「如果你讀到呢頁，即係我已經唔喺度。唔使搵我，幫我記住呢條街每一件失物等緊邊個。有人記得，就有人等——咁就夠。」最後一行，係一隻好細嘅爪印。",
  },
] as const;

function newGame(name: string, classId: ClassId): GameState {
  return {
    version: CURRENT_SAVE_VERSION,
    name,
    classId,
    level: 1,
    xp: 0,
    skillPoints: 1,
    coins: 20,
    skills: [],
    cleared: {},
    equipment: [],
    equipped: null,
    daily: { date: "", done: false, streak: 0, lastDate: "" },
    battles: 0,
    truthEndings: 0,
    questsDone: [],
    collected: [],
    equipLevels: {},
    pos: { ...PLAYER_START },
    anomaliesDone: [],
    prologueSeen: false,
    streetEventsSeen: [],
    innerTruths: [],
    teaBuff: false,
    altNight: false,
    acceptedQuests: [],
    retainedTruth: {},
    soundOn: true,
    retreatStreak: {},
    companionMemory: {},
    keyChoices: {},
    evidence: [],
    delayedApplied: [],
    patrolMemories: [],
    tramBranches: [],
    dropPity: 0,
    lockedEquipment: [],
    unidentified: [],
    everOwned: [],
    firstCaseSlice: { spots: [], spirit: [], choice: null },
    loopPatrol: { date: "", cleared: false, best: 0, clears: 0 },
    deductionLinks: [],
    noteFragments: [],
    mainlineB: [],
    equippedSlots: emptyEquippedSlots(),
    activeSlots: [null, null],
    talents: [],
    equippedTalents: [],
  };
}

// ---------- 存檔試開 + ID 一致性載入檢查 ----------
// 三種存檔（server 存檔／本機三槽備份／匯出碼）全部經同一個入口試開：
// tryOpenSaveText 解析 JSON → migrateWithReport 逐欄重建 + 跨欄位 ID
// 一致性修復，回傳修復報告。邊種存檔壞、修咗乜，唔使估，報告寫明。
interface SaveOpenResult {
  game: GameState;
  /** 載入時自動修復嘅 ID 唔一致（正常存檔係空陣列） */
  repairs: string[];
  /** 原存檔版本（0 = 最早期冇版本欄）同遷移路徑，UI 逐行報告 */
  fromVersion: number;
  toVersion: number;
  migrations: string[];
}

/** 試開詳細結果：成功帶遷移報告；失敗分清未來版／版本唔啱／
 *  損毀，UI 講明原因，唔會當壞檔咁用舊進度覆寫未來版存檔。 */
export type SaveOpenDetailed =
  | ({ ok: true } & SaveOpenResult)
  | { ok: false; code: "future-version" | "invalid-version" | "corrupt"; message: string };

export function migrateWithReportDetailed(raw: unknown): SaveOpenDetailed {
  const versionCheck = inspectSaveVersion(raw);
  if (!versionCheck.ok) {
    return { ok: false, code: versionCheck.code, message: versionCheck.message };
  }
  const s = raw as Partial<GameState>;
  if (!s.classId || !CLASSES.some((c) => c.id === s.classId)) {
    return {
      ok: false,
      code: "corrupt",
      message: "存檔冇有效職業，開啟唔到，唔會覆寫現有進度。",
    };
  }
  const base = newGame(
    typeof s.name === "string" && s.name.trim() ? s.name.trim().slice(0, 12) : "夜巡者",
    s.classId,
  );
  const num = clampedInt;
  const repairs: string[] = [];
  const skillIds = new Set(SKILLS.map((k) => k.id));
  const locIds = new Set(LOCATIONS.map((l) => l.id));
  const equipIds = new Set(EQUIPMENT.map((e) => e.id));
  const questIds = new Set(SIDE_QUESTS.map((q) => q.id));
  const collectIds = new Set(COLLECTIBLES.map((c) => c.id));
  const anomalyIds = new Set(ANOMALIES.map((a) => a.id));
  const eventIds = new Set(STREET_EVENTS.map((e) => e.id));
  const keyChoiceIds = new Set(KEY_CHOICES.map((k) => k.id));
  const anchorIds = new Set(PATROL_ANCHORS.map((a) => a.id));
  const linkIds = new Set(DEDUCTION_LINKS.map((l) => l.id));
  const noteIds = new Set(NOTE_FRAGMENTS.map((n) => n.id));
  // id 陣列欄位：清走未知／重複 id，並且報告，唔靜靜雞吞咗
  const ids = (value: unknown, known: ReadonlySet<string>, label: string): string[] => {
    const kept = knownIds(value, known);
    if (Array.isArray(value) && value.length !== kept.length) {
      repairs.push(`${label}有 ${value.length - kept.length} 個唔存在或重複嘅 id，已清走`);
    }
    return kept;
  };
  const equipment = ids(s.equipment, equipIds, "裝備");
  const cleared = knownIdEnum(s.cleared, locIds, ["truth", "hard"] as const);
  const questsDone = ids(s.questsDone, questIds, "支線完成記錄");
  const keyChoices = knownIdEnum(s.keyChoices, keyChoiceIds, ["private", "trust"] as const);
  const choiceIds = new Set(Object.keys(keyChoices));

  // 跨欄位一致性（欄位之間互相引用嘅 id，唔一致就修復 + 報告）：
  // 1. 已裝備必須係已擁有裝備；v0.9.8 四槽逐槽驗證，
  // 舊存檔單件 equipped 自動放入佢自己個槽
  let legacyEquipped: string | null = null;
  if (typeof s.equipped === "string") {
    if (equipment.includes(s.equipped)) legacyEquipped = s.equipped;
    else repairs.push(`已裝備「${s.equipped}」唔喺擁有裝備入面，已卸下`);
  }
  const slotsNorm = normalizeEquippedSlots(s.equippedSlots, legacyEquipped, equipment);
  repairs.push(...slotsNorm.repairs);
  const equippedSlots = slotsNorm.slots;
  const equipped = syncLegacyEquipped(equippedSlots);
  // 2. 裝備強化等級只可以屬於已擁有裝備（未擁有就預先 +5 係幽靈引用）
  const equipLevelsAll = knownIdNumbers(s.equipLevels, equipIds, 0, 5);
  const equipLevels = Object.fromEntries(
    Object.entries(equipLevelsAll).filter(([id]) => equipment.includes(id)),
  );
  const ghostLevels = Object.keys(equipLevelsAll).length - Object.keys(equipLevels).length;
  if (ghostLevels > 0) repairs.push(`${ghostLevels} 件未擁有裝備嘅強化等級已清走`);
  // 3. 裏真相必須係真相結案嘅案件
  const innerRaw = ids(s.innerTruths, locIds, "裏真相記錄");
  const inner = repairSubset(
    innerRaw,
    new Set(Object.entries(cleared).filter(([, v]) => v === "truth").map(([id]) => id)),
  );
  if (inner.removed.length > 0)
    repairs.push(`裏真相 ${inner.removed.join("、")} 未以真相結案，已清走`);
  // 4. 永久證據同關鍵抉擇必須一對一（揀咗必有證據，有證據必揀過）
  const evidenceRaw = Array.isArray(s.evidence) ? ids(s.evidence, keyChoiceIds, "永久證據") : [];
  const evidence = repairSubset(evidenceRaw, choiceIds);
  if (evidence.removed.length > 0)
    repairs.push(`永久證據 ${evidence.removed.join("、")} 冇對應關鍵抉擇，已清走`);
  const missingEvidence = [...choiceIds].filter((id) => !evidence.kept.includes(id));
  if (missingEvidence.length > 0)
    repairs.push(`關鍵抉擇 ${missingEvidence.join("、")} 欠永久證據，已補返入檔案`);
  // 5. 延遲後果兌現記錄必須有對應關鍵抉擇
  const delayedRaw = ids(s.delayedApplied, keyChoiceIds, "延遲後果記錄");
  const delayed = repairSubset(delayedRaw, choiceIds);
  if (delayed.removed.length > 0)
    repairs.push(`延遲後果 ${delayed.removed.join("、")} 冇對應關鍵抉擇，已清走`);
  // 6. 已接支線唔應該同時係已完成（完成咗就唔再係進行中）
  const acceptedRaw = ids(s.acceptedQuests, questIds, "已接支線");
  const accepted = repairSubset(
    acceptedRaw,
    new Set([...questIds].filter((id) => !questsDone.includes(id))),
  );
  if (accepted.removed.length > 0)
    repairs.push(`${accepted.removed.length} 條已完成支線仲掛住「進行中」，已清走`);
  // 7. 異色夜巡要六案全結先開到
  const allClearedSave = LOCATIONS.every((l) => cleared[l.id]);
  if (s.altNight === true && !allClearedSave)
    repairs.push("異色夜巡未通關就開咗，已關返（通關後再開）");
  // 8. 鎖定只可以屬於已擁有裝備；舊存檔冇呢欄，傳聞遺物自動鎖返保護
  const lockedRaw = Array.isArray(s.lockedEquipment)
    ? ids(s.lockedEquipment, equipIds, "鎖定裝備")
    : EQUIPMENT.filter((e) => e.rarity === "legendary" && equipment.includes(e.id)).map((e) => e.id);
  const locked = repairSubset(lockedRaw, new Set(equipment));
  if (locked.removed.length > 0)
    repairs.push(`${locked.removed.length} 件未擁有裝備嘅鎖定記錄已清走`);
  // 9. 未辨識裝備：未知 id 清走，重複份數保留（辨識嗰陣轉強化），封頂 20 份
  const unidentifiedRaw = Array.isArray(s.unidentified) ? s.unidentified : [];
  const unidentified = unidentifiedRaw
    .filter((id): id is string => typeof id === "string" && equipIds.has(id) && !equipment.includes(id))
    .slice(0, 20);
  if (unidentifiedRaw.length !== unidentified.length)
    repairs.push(`未辨識裝備有 ${unidentifiedRaw.length - unidentified.length} 份唔成立（未知／已擁有），已清走`);
  // 10. 圖鑑記錄：已擁有同未辨識嘅都算曾經攞過，分解咗都唔消失
  const everOwned = [
    ...new Set([
      ...ids(s.everOwned, equipIds, "裝備圖鑑記錄"),
      ...equipment,
      ...unidentified,
    ]),
  ];
  // 11. 第一案垂直切片：調查位／靈視只收已知 id；未查齊 3 位 + 開齊
  // 2 靈視就已經有選擇，係唔成立嘅進度，清走選擇俾玩家跟次序再揀。
  const sliceRaw =
    s.firstCaseSlice && typeof s.firstCaseSlice === "object" ? s.firstCaseSlice : null;
  const sliceSpots = ids(
    sliceRaw?.spots,
    new Set(FIRST_CASE_SLICE.spots.map((spot) => spot.id)),
    "第一案調查位",
  );
  const sliceSpirit = ids(
    sliceRaw?.spirit,
    new Set(FIRST_CASE_SLICE.spirit.map((spirit) => spirit.id)),
    "第一案靈視",
  );
  const sliceChoiceRaw = sliceRaw?.choice;
  const sliceChoice =
    (sliceChoiceRaw === "guard-taboo" || sliceChoiceRaw === "answer-seventh") &&
    sliceSpots.length === FIRST_CASE_SLICE.spots.length &&
    sliceSpirit.length === FIRST_CASE_SLICE.spirit.length
      ? sliceChoiceRaw
      : null;
  if (sliceChoiceRaw && !sliceChoice)
    repairs.push("第一案選擇未完成 3 調查位 + 2 靈視就已記錄，已清走俾你跟次序再揀");

  // 驗證原則：逐欄位重建，唔 spread 未驗證嘅存檔物件入狀態——
  // 未知欄位丟棄、未知 id 過濾（engine.knownIds）、數值 clamp、
  // 跨欄位 id 一致性修復（上面 1-7）。舊版存檔缺嘅新欄位由 base
  // 預設補齊，呢個就係遷移；version 永遠寫返當前版。
  // 12. 成長配裝：主動技槽只收已學主動技；天賦鏈／點數／裝備上限驗證
  const learnedSkills = ids(s.skills, skillIds, "技能");
  const activeNorm = normalizeActiveSlots(s.activeSlots, learnedSkills);
  repairs.push(...activeNorm.repairs);
  const talentNorm = normalizeTalents(
    s.talents,
    s.equippedTalents,
    talentPointsTotal(num(s.level, 1, 1, LEVEL_CAP), Object.keys(cleared).length),
  );
  repairs.push(...talentNorm.repairs);

  const game: GameState = {
    ...base,
    version: CURRENT_SAVE_VERSION,
    name: base.name,
    level: num(s.level, 1, 1, LEVEL_CAP),
    xp: num(s.xp, 0, 0, 100000),
    skillPoints: num(s.skillPoints, 0, 0, 99),
    coins: num(s.coins, 0, 0, 999999),
    battles: num(s.battles, 0, 0, 999999),
    truthEndings: num(s.truthEndings, 0, 0, LOCATIONS.length),
    skills: learnedSkills,
    cleared,
    equipment,
    equipped,
    equippedSlots,
    activeSlots: activeNorm.slots,
    talents: talentNorm.unlocked,
    equippedTalents: talentNorm.equipped,
    daily:
      s.daily && typeof s.daily === "object"
        ? {
            date: typeof s.daily.date === "string" ? s.daily.date : "",
            done: s.daily.done === true,
            streak: num(s.daily.streak, 0, 0, 9999),
            lastDate: typeof s.daily.lastDate === "string" ? s.daily.lastDate : "",
          }
        : base.daily,
    questsDone,
    collected: ids(s.collected, collectIds, "收集記錄"),
    equipLevels,
    anomaliesDone: ids(s.anomaliesDone, anomalyIds, "異變記錄"),
    prologueSeen: s.prologueSeen === true || (typeof s.battles === "number" && s.battles > 0),
    streetEventsSeen: ids(s.streetEventsSeen, eventIds, "街頭事件記錄"),
    innerTruths: inner.kept,
    teaBuff: s.teaBuff === true,
    altNight: s.altNight === true && allClearedSave,
    acceptedQuests: accepted.kept,
    retainedTruth: knownIdNumbers(s.retainedTruth, locIds, 0, 20),
    soundOn: s.soundOn !== false,
    retreatStreak: knownIdNumbers(s.retreatStreak, locIds, 0, 99),
    companionMemory:
      s.companionMemory && typeof s.companionMemory === "object"
        ? Object.fromEntries(
            Object.entries(s.companionMemory).filter(
              ([id, v]) => COMPANIONS.some((c) => c.id === id) && typeof v === "string",
            ),
          )
        : {},
    keyChoices,
    evidence: [...evidence.kept, ...missingEvidence],
    delayedApplied: delayed.kept,
    patrolMemories: ids(s.patrolMemories, anchorIds, "巡夜記憶"),
    tramBranches: Array.isArray(s.tramBranches)
      ? [...new Set(s.tramBranches.filter((k) => typeof k === "string" && /^\d{4}-\d{2}-\d{2}:(arriving|passing|departing|waiting)$/.test(k)))].slice(-28)
      : [],
    dropPity: num(s.dropPity, 0, 0, 99),
    lockedEquipment: locked.kept,
    unidentified,
    everOwned,
    firstCaseSlice: { spots: sliceSpots, spirit: sliceSpirit, choice: sliceChoice },
    loopPatrol:
      s.loopPatrol && typeof s.loopPatrol === "object"
        ? {
            date:
              typeof s.loopPatrol.date === "string" &&
              /^\d{4}-\d{2}-\d{2}$/.test(s.loopPatrol.date)
                ? s.loopPatrol.date
                : "",
            cleared: s.loopPatrol.cleared === true,
            best: num(s.loopPatrol.best, 0, 0, LOOP_CLEAR_STREAK),
            clears: num(s.loopPatrol.clears, 0, 0, 9999),
          }
        : base.loopPatrol,
    // 連線只可以屬於已結案案件：未結案就連咗係幽靈進度，清走
    deductionLinks: repairSubset(
      ids(s.deductionLinks, linkIds, "線索連線記錄"),
      new Set(
        DEDUCTION_LINKS.filter((l) => cleared[l.locId]).map((l) => l.id),
      ),
    ).kept,
    // 夜巡筆記碎片：舊存檔冇呢欄補空陣列；未知／重複 id 清走並報告
    noteFragments: ids(s.noteFragments, noteIds, "夜巡筆記碎片記錄"),
    // 主線 B 事實：舊存檔補空；未知／重複清走，唔成立嘅組合
    // （交還咗但未接）由 normalize 補返前置事實，唔卡關。
    mainlineB: (() => {
      const normalized = normalizeMainlineBFacts(s.mainlineB);
      if (Array.isArray(s.mainlineB)) {
        // 只計真係清走嘅未知／重複；補返前置事實令陣列變長
        // 唔係清走，唔好計到負數（audit P2）。
        const knownUnique = new Set(
          s.mainlineB.filter((f) => typeof f === "string" && normalized.includes(f as MainlineBFact)),
        ).size;
        const removed = s.mainlineB.length - knownUnique;
        if (removed > 0)
          repairs.push(`主線 B 記錄有 ${removed} 個唔存在或重複嘅事實，已清走`);
        if (normalized.length > knownUnique)
          repairs.push("主線 B 記錄缺前置事實，已按進度補返，唔會卡關");
      }
      return normalized;
    })(),
    pos:
      s.pos &&
      typeof s.pos.x === "number" &&
      Number.isFinite(s.pos.x) &&
      typeof s.pos.z === "number" &&
      Number.isFinite(s.pos.z)
        ? { x: Math.max(-27, Math.min(27, s.pos.x)), z: Math.max(-70, Math.min(72, s.pos.z)) }
        : base.pos,
  };
  return {
    ok: true,
    game,
    repairs,
    fromVersion: versionCheck.fromVersion,
    toVersion: versionCheck.toVersion,
    migrations: versionCheck.migrations,
  };
}

export function migrateWithReport(raw: unknown): SaveOpenResult | null {
  const opened = migrateWithReportDetailed(raw);
  return opened.ok ? opened : null;
}

export function migrate(raw: unknown): GameState | null {
  return migrateWithReport(raw)?.game ?? null;
}

/** 三種存檔共用試開入口（詳細版）：JSON 字串 → 版本檢查 →
 *  逐級遷移 → ID 一致性修復報告。未來版／損毀分清回傳，唔 throw。 */
export function tryOpenSaveTextDetailed(text: string): SaveOpenDetailed {
  try {
    return migrateWithReportDetailed(JSON.parse(text));
  } catch {
    return {
      ok: false,
      code: "corrupt",
      message: "存檔內容解析唔到（可能截斷或者貼漏），開啟唔到，唔會覆寫現有進度。",
    };
  }
}

/** 三種存檔共用試開入口：成功回傳遷移結果，失敗回傳 null。 */
export function tryOpenSaveText(text: string): SaveOpenResult | null {
  const opened = tryOpenSaveTextDetailed(text);
  return opened.ok ? opened : null;
}

/** 遷移 + 修復一句報告：載入提示同存檔頁試開共用同一講法。 */
export function saveOpenReportText(opened: SaveOpenResult): string {
  const parts: string[] = [];
  if (opened.migrations.length > 0) {
    parts.push(
      `存檔已由 v${opened.fromVersion} 遷移去 v${opened.toVersion}（${opened.migrations.join("；")}）`,
    );
  }
  if (opened.repairs.length > 0) {
    parts.push(
      `載入檢查修復咗 ${opened.repairs.length} 處 ID 唔一致：${opened.repairs.join("；")}`,
    );
  }
  return parts.length > 0 ? `${parts.join("。")}。` : "";
}

/** 第一案垂直切片完成定義：3 調查位 + 2 靈視 + 已二選一，先入得戰鬥。 */
export function firstCaseSliceComplete(state: GameState): boolean {
  return (
    state.firstCaseSlice.spots.length === FIRST_CASE_SLICE.spots.length &&
    state.firstCaseSlice.spirit.length === FIRST_CASE_SLICE.spirit.length &&
    state.firstCaseSlice.choice !== null
  );
}

export function firstCaseChoiceDef(state: GameState) {
  return FIRST_CASE_SLICE.choices.find((c) => c.id === state.firstCaseSlice.choice) ?? null;
}

/** 第一案節奏五段：由現有進度推導而家第幾段（0 聽聲 → 4 入案）。
 *  每段得一個目標，做完先開下一段，唔使新存檔欄位。 */
export function firstCaseStageIndex(state: GameState): number {
  const slice = state.firstCaseSlice;
  if (slice.spots.length === 0) return 0;
  if (slice.spots.length < FIRST_CASE_SLICE.spots.length) return 1;
  if (slice.spirit.length < FIRST_CASE_SLICE.spirit.length) return 2;
  if (!slice.choice) return 3;
  return 4;
}

export type FirstCaseReward = { xp: number; coins: number };

export function firstCaseRewardText(reward: FirstCaseReward): string {
  return actionEffectsText(reward);
}

/** 選擇結案兌現：真相／硬贏唔同獎勵，揀之前同結案卡共用同一份數字。 */
export function firstCaseClearReward(
  choiceId: FirstCaseChoiceId | null,
  outcome: "truth" | "hard",
): FirstCaseReward | null {
  const choice = FIRST_CASE_SLICE.choices.find((c) => c.id === choiceId);
  return choice ? choice.clearReward[outcome] : null;
}

/**
 * 第一案下一步指引：一句講明去邊、做咩、撳邊度。
 * tracker、調查對話同卷宗共用，唔會三處講三個版本。
 */
export function firstCaseNextStep(state: GameState): {
  stageIndex: number;
  action: string;
  targetLabel: string;
} {
  const slice = state.firstCaseSlice;
  const stageIndex = firstCaseStageIndex(state);
  if (state.cleared[FIRST_CASE_SLICE.caseId]) {
    return {
      stageIndex: 4,
      action: "第一案已結案，去圖鑑睇選擇評價同已兌現獎勵",
      targetLabel: "圖鑑",
    };
  }
  const nextSpot = FIRST_CASE_SLICE.spots.find((spot) => !slice.spots.includes(spot.id));
  if (nextSpot) {
    return {
      stageIndex,
      action: `跟橙金帶去${nextSpot.guideLabel}，撳「查線索 ${slice.spots.length + 1}/3」`,
      targetLabel: nextSpot.guideLabel,
    };
  }
  const nextSpirit = FIRST_CASE_SLICE.spirit.find((spirit) => !slice.spirit.includes(spirit.id));
  if (nextSpirit) {
    return {
      stageIndex,
      action: `跟橙金帶返彩虹站入口，撳卷宗開${nextSpirit.label}（${slice.spirit.length + 1}/2）`,
      targetLabel: "彩虹站入口卷宗",
    };
  }
  if (!slice.choice) {
    return {
      stageIndex,
      action: "跟橙金帶返彩虹站入口卷宗，睇清入場效果同結案獎勵先二選一",
      targetLabel: "彩虹站入口卷宗",
    };
  }
  const choice = firstCaseChoiceDef(state);
  return {
    stageIndex,
    action: `跟橙金帶返彩虹站入口卷宗，撳「入案調查」承受「${choice?.label ?? "你嘅選擇"}」`,
    targetLabel: "彩虹站入口卷宗",
  };
}

/**
 * 第一案狀態機防卡：五段係明確狀態，任何進度都推導到一個狀態，
 * 唔會出現「冇下一步」嘅死位。前置未齊就標 blocked 並俾回復路徑；
 * 每個狀態都有卷宗保底入口，行唔到去調查位都唔會卡死。
 */
export function firstCaseMachine(state: GameState): {
  stageIndex: number;
  stageId: string;
  status: "ready" | "blocked" | "done";
  currentLabel: string;
  nextLabel: string;
  blockedReason: string | null;
  recovery: string;
} {
  const slice = state.firstCaseSlice;
  const stageIndex = firstCaseStageIndex(state);
  const stage = FIRST_CASE_SLICE.stages[stageIndex]!;
  const nextLabel =
    stageIndex + 1 < FIRST_CASE_SLICE.stages.length
      ? FIRST_CASE_SLICE.stages[stageIndex + 1]!.label
      : "結案";
  if (state.cleared[FIRST_CASE_SLICE.caseId]) {
    return {
      stageIndex: 4,
      stageId: "done",
      status: "done",
      currentLabel: "已結案",
      nextLabel: "檔案",
      blockedReason: null,
      recovery: "第一案已結案，選擇同獎勵記錄喺圖鑑，唔使再行五段。",
    };
  }
  const duplicated =
    new Set(slice.spots).size !== slice.spots.length ||
    new Set(slice.spirit).size !== slice.spirit.length;
  let blockedReason: string | null = null;
  if (duplicated) blockedReason = "進度有重複記錄";
  else if (slice.spirit.length > 0 && slice.spots.length < FIRST_CASE_SLICE.spots.length)
    blockedReason = "靈視開咗但禁忌三線索未齊";
  else if (
    slice.choice &&
    (slice.spots.length < FIRST_CASE_SLICE.spots.length ||
      slice.spirit.length < FIRST_CASE_SLICE.spirit.length)
  )
    blockedReason = "已記錄選擇但前置未齊";
  const recoveryByStage = [
    "保底：去彩虹站入口開卷宗，調查位 1 可以直接喺卷宗查，獎勵照派。",
    "保底：下一個調查位喺卷宗可以直接查，唔使喺街道搵位，獎勵照派。",
    "保底：靈視掣就喺卷宗入面，逐次開，開完即時派獎勵。",
    "保底：二選一喺卷宗入面，兩個選擇嘅入場效果同結案獎勵都寫明先揀。",
    "保底：入案掣喺卷宗最底；撤退唔扣嘢，選擇同線索保留，再入案照樣兌現獎勵。",
  ];
  return {
    stageIndex,
    stageId: stage.id,
    status: blockedReason ? "blocked" : "ready",
    currentLabel: stage.label,
    nextLabel,
    blockedReason,
    recovery: blockedReason
      ? `唔使重開：跟下一步補返前置就得，已經攞到嘅獎勵唔會收返。${recoveryByStage[stageIndex]}`
      : recoveryByStage[stageIndex]!,
  };
}

/** 第一案三級提示：方向 → 精確下一步 → 保底回復，逐級講多啲，唔一次塞爆。 */
export function firstCaseHints(state: GameState): [string, string, string] {
  const machine = firstCaseMachine(state);
  const stage = FIRST_CASE_SLICE.stages[machine.stageIndex]!;
  const next = firstCaseNextStep(state);
  const rewardHint =
    machine.stageIndex < 2
      ? `查完即時派${firstCaseRewardText(FIRST_CASE_SLICE.spots[state.firstCaseSlice.spots.length]?.reward ?? { xp: 0, coins: 0 })}。`
      : machine.stageIndex === 2
        ? `開完即時派${firstCaseRewardText(FIRST_CASE_SLICE.spirit[state.firstCaseSlice.spirit.length]?.reward ?? { xp: 0, coins: 0 })}。`
        : machine.stageIndex === 3
          ? `守禁忌真相結案派${firstCaseRewardText(FIRST_CASE_SLICE.choices[0].clearReward.truth)}；破禁忌派${firstCaseRewardText(FIRST_CASE_SLICE.choices[1].clearReward.truth)}，但入場怨氣 +10。`
          : "打完按你嘅選擇兌現結案獎勵；撤退唔派但唔扣嘢，選擇保留。";
  return [
    `提示一（方向）：而家係第${machine.stageIndex + 1}段「${stage.label}」，目標係${stage.goal}。`,
    `提示二（精確）：${next.action}。${rewardHint}`,
    `提示三（保底）：${machine.blockedReason ? `狀態異常：${machine.blockedReason}。` : ""}${machine.recovery}`,
  ];
}

/** 選擇評價（揀之前）：風險／回報分級，唔扮有唯一正解。 */
export function firstCaseChoiceProfile(choiceId: FirstCaseChoiceId): {
  style: string;
  risk: number;
  reward: number;
  verdict: string;
} {
  return choiceId === "guard-taboo"
    ? {
        style: "穩陣陪等型",
        risk: 2,
        reward: 3,
        verdict: "入場怨氣低、專注多一格，適合先求穩陣結案；結案回報較少。",
      }
    : {
        style: "冒險共鳴型",
        risk: 5,
        reward: 5,
        verdict: "入場怨氣高但弱點即刻揭示，真相結案回報最高；適合有把握打斷蓄力嗰陣揀。",
      };
}

/** 結案評價：線索／靈視齊全打底，真相結局、推理命中同選擇風險一齊計。 */
export function firstCaseEvaluation(input: {
  choiceId: FirstCaseChoiceId | null;
  outcome: "truth" | "hard";
  deductionsCorrect: number;
  deductionsTotal: number;
}): { grade: string; score: number; title: string; feedback: string } {
  const profile = input.choiceId ? firstCaseChoiceProfile(input.choiceId) : null;
  const deductionRatio =
    input.deductionsTotal > 0
      ? Math.max(0, Math.min(1, input.deductionsCorrect / input.deductionsTotal))
      : 0;
  const score = Math.round(
    40 +
      (input.outcome === "truth" ? 30 : 15) +
      deductionRatio * 20 +
      (profile ? profile.risk * 2 : 0),
  );
  const grade = score >= 92 ? "S" : score >= 80 ? "A" : score >= 65 ? "B" : "C";
  const title =
    grade === "S"
      ? "第七下交代得清清楚楚"
      : grade === "A"
        ? "線索同選擇都對得上"
        : grade === "B"
          ? "查到大半，檔案仲有位補"
          : "逼退咗怪事，真相未齊";
  const feedback =
    input.outcome === "truth"
      ? deductionRatio >= 1
        ? "三線索、兩靈視、三重推理全部對上，呢個就係完整閉環。"
        : `真相結局達成，推理中 ${input.deductionsCorrect}/${input.deductionsTotal}；重訪答齊可以追裏真相。`
      : `硬贏結案，推理中 ${input.deductionsCorrect}/${input.deductionsTotal}；選擇獎勵照派，重訪儲滿真相可以改寫檔案。`;
  return { grade, score, title, feedback };
}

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
const EQUIP_FAMILY_SCALE: Record<string, number> = {
  調查: 10, 安撫: 10, 攻擊: 5, 膽量: 3, 知識: 2, 運氣: 2, 推理: 6, 特殊技: 1, 結案幣: 10,
};
const EQUIP_FAMILY_WEIGHT: Record<string, number> = {
  調查: 1.5, 推理: 1.4, 安撫: 1.35, 攻擊: 1.25, 特殊技: 1.6,
  知識: 1.15, 膽量: 1.1, 運氣: 0.9, 結案幣: 0.8,
};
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
export const BAG_CAPACITY = 10;
export function bagCount(g: Pick<GameState, "equipment" | "unidentified">): number {
  return g.equipment.length + g.unidentified.length;
}

/** 分解換幣：稀有度打底，強化等級每級 +10（強化咗嘅唔會白分解） */
const DISMANTLE_BASE: Record<Rarity, number> = { common: 15, rare: 35, legendary: 90 };
export function dismantleValue(rarity: Rarity, lv: number): number {
  return DISMANTLE_BASE[rarity] + lv * 10;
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

/** 內容資料 ID 一致性檢查：id 唔重複、互相引用嘅 id 全部存在。
 *  內容改版加新案件／支線嗰陣，引用錯 id 會喺呢度現形，
 *  唔使等玩家存檔讀到幽靈引用先知。空陣列 = 全部一致。 */
export function contentIdIssues(): string[] {
  const issues: string[] = [];
  const locIds = new Set(LOCATIONS.map((l) => l.id));
  const questIds = new Set(SIDE_QUESTS.map((q) => q.id));
  const equipIds = new Set(EQUIPMENT.map((e) => e.id));
  const companionIds = new Set(COMPANIONS.map((c) => c.id));
  const classIds = new Set(CLASSES.map((c) => c.id));
  const dupCheck = (label: string, list: readonly { id: string }[]) => {
    const dup = duplicateIds(list.map((x) => x.id));
    if (dup.length > 0) issues.push(`${label} id 重複：${dup.join("、")}`);
  };
  dupCheck("案件", LOCATIONS);
  dupCheck("技能", SKILLS);
  dupCheck("裝備", EQUIPMENT);
  dupCheck("支線", SIDE_QUESTS);
  dupCheck("收集點", COLLECTIBLES);
  dupCheck("街頭事件", STREET_EVENTS);
  dupCheck("關鍵抉擇", KEY_CHOICES);
  dupCheck("配角", COMPANIONS);
  dupCheck("異變", ANOMALIES);
  dupCheck("巡夜錨點", PATROL_ANCHORS);
  dupCheck("線索連線", DEDUCTION_LINKS);
  dupCheck("夜巡筆記碎片", NOTE_FRAGMENTS);
  // α 拾取防回歸：筆記碎片唔准貼住支線街坊（互動優先帶寬
  // 1.5 米內會搶掣）或者互相重疊，唔好再出拾起掣唔觸發。
  for (const n of NOTE_FRAGMENTS) {
    for (const q of SIDE_QUESTS) {
      if (Math.hypot(n.x - q.pos.x, n.z - q.pos.z) <= 1.5)
        issues.push(`夜巡筆記碎片「${n.title}」太貼支線「${q.title}」，互動掣會搶位`);
    }
    for (const other of NOTE_FRAGMENTS) {
      if (other.id > n.id && Math.hypot(n.x - other.x, n.z - other.z) <= 3)
        issues.push(`夜巡筆記碎片「${n.title}」同「${other.title}」太接近`);
    }
  }
  // 主線 B 三個點唔准貼住支線／案件／筆記（互動半徑 4.6 米，
  // 貼太近會搶掣，α 嗰課唔好重演喺主線上面）。
  for (const p of [MAINLINE_B_CH1.board, MAINLINE_B_CH1.lost, MAINLINE_B_CH1.echo]) {
    for (const q of SIDE_QUESTS) {
      if (Math.hypot(p.x - q.pos.x, p.z - q.pos.z) <= 4.5)
        issues.push(`主線 B「${p.label}」太貼支線「${q.title}」，互動掣會搶位`);
    }
    for (const loc of LOCATIONS) {
      const cp = CASE_POS[loc.id];
      if (cp && Math.hypot(p.x - cp.x, p.z - cp.z) <= 4.5)
        issues.push(`主線 B「${p.label}」太貼案件「${loc.name}」，互動掣會搶位`);
    }
    for (const n of NOTE_FRAGMENTS) {
      if (Math.hypot(p.x - n.x, p.z - n.z) <= 4.5)
        issues.push(`主線 B「${p.label}」太貼筆記碎片「${n.title}」，互動掣會搶位`);
    }
  }
  const refCheck = (label: string, refs: readonly (string | undefined)[], known: ReadonlySet<string>) => {
    const missing = missingRefs(refs, known);
    if (missing.length > 0) issues.push(`${label}引用唔存在嘅 id：${missing.join("、")}`);
  };
  refCheck("案件證詞支線", LOCATIONS.map((l) => l.testimonyQuestId), questIds);
  refCheck("案件掉落裝備", LOCATIONS.map((l) => l.dropId), equipIds);
  refCheck("案件座標", LOCATIONS.map((l) => (CASE_POS[l.id] ? l.id : `欠座標:${l.id}`)), locIds);
  refCheck("案件場景圖", LOCATIONS.map((l) => (LOC_IMAGES[l.id] ? l.id : `欠場景圖:${l.id}`)), locIds);
  refCheck("關鍵抉擇案件", KEY_CHOICES.map((k) => k.locId), locIds);
  refCheck("關鍵抉擇配角", KEY_CHOICES.map((k) => k.companionId), companionIds);
  refCheck("配角支線", COMPANIONS.flatMap((c) => c.questIds), questIds);
  refCheck("配角案件", COMPANIONS.flatMap((c) => c.caseIds), locIds);
  refCheck("支線前置", SIDE_QUESTS.map((q) => q.requiresQuestId), questIds);
  refCheck("支線回扣案件", SIDE_QUESTS.map((q) => q.echoCaseId), locIds);
  refCheck("支線職業", SIDE_QUESTS.map((q) => q.classId), classIds);
  refCheck(
    "支線獎勵裝備",
    SIDE_QUESTS.flatMap((q) => [
      ...q.choices.map((c) => c.equipmentId),
      q.collectReward?.equipmentId,
    ]),
    equipIds,
  );
  refCheck("收集點支線", COLLECTIBLES.map((c) => c.questId), questIds);
  refCheck("技能職業", SKILLS.map((k) => k.classId), classIds);
  for (const b of SKILL_BRANCHES) {
    const nodes = SKILLS.filter((k) => k.classId === b.classId && k.branch === b.branch);
    const tiers = nodes.map((n) => n.tier).sort((x, y) => x - y).join(",");
    if (tiers !== "1,2,3,4,5")
      issues.push(`技能分支「${b.branch}」層數唔齊（${tiers || "冇節點"}）`);
  }
  // 分支逐一走查（Claude）：每個分支都要有出口、每個選項都要行得通——
  // 推理／規律題正確選項喺範圍內、支線／每日／電車分支每個選擇都有
  // 結果文字（揀完有得返出嚟）、裝備全部有稀有度同來源（掉落池攞得到）。
  for (const loc of LOCATIONS) {
    for (const [i, d] of loc.deductions.entries()) {
      if (d.options.length < 2 || d.correctIndex < 0 || d.correctIndex >= d.options.length)
        issues.push(`案件「${loc.name}」推理 ${i + 1} 選項或正確答案唔成立`);
    }
    const nr = loc.nightRule;
    if (nr.options.length < 2 || nr.correctIndex < 0 || nr.correctIndex >= nr.options.length)
      issues.push(`案件「${loc.name}」夜間規律題選項或正確答案唔成立`);
    if (loc.clues.length === 0) issues.push(`案件「${loc.name}」冇線索，調查分支無出口`);
  }
  const choiceCheck = (
    label: string,
    choices: readonly { label: string; outcome: string }[],
  ) => {
    if (choices.length === 0) issues.push(`${label}冇任何選擇，分支無出口`);
    for (const c of choices) {
      if (!c.label.trim() || !c.outcome.trim())
        issues.push(`${label}有選擇欠標籤或結果文字`);
    }
  };
  for (const q of SIDE_QUESTS) choiceCheck(`支線「${q.title}」`, q.choices);
  for (const d of DAILY_EVENTS) choiceCheck(`每日事件「${d.title}」`, d.choices);
  for (const [phase, branch] of Object.entries(TRAM_BRANCHES))
    choiceCheck(`電車分支「${phase}」`, branch.choices);
  for (const e of EQUIPMENT) {
    if (!RARITY_LABEL[e.rarity]) issues.push(`裝備「${e.name}」稀有度唔成立`);
    if (!e.source.trim()) issues.push(`裝備「${e.name}」冇來源說明，玩家唔知邊度掉`);
    if (!EQUIP_EFFECT[e.id]) issues.push(`裝備「${e.name}」冇效果比較資料，掉落卡比較唔到`);
  }
  refCheck("套裝裝備", EQUIP_SETS.flatMap((s) => [...s.items]), equipIds);
  // 成長盤點驗證：69 項分類齊全、冇死節點、四槽唔疊加爆數值
  issues.push(
    ...growthValidationIssues(
      Object.fromEntries(Object.entries(EQUIP_EFFECT).map(([id, e]) => [id, e.family])),
    ),
  );
  refCheck("線索連線案件", DEDUCTION_LINKS.map((l) => l.locId), locIds);
  for (const link of DEDUCTION_LINKS) {
    const loc = LOCATIONS.find((l) => l.id === link.locId);
    if (!loc) continue;
    const [a, b] = link.clues;
    if (a === b || a < 0 || b < 0 || a >= loc.clues.length || b >= loc.clues.length)
      issues.push(`線索連線「${link.title}」線索 index 唔成立（${a},${b}）`);
    if (!link.insight.trim()) issues.push(`線索連線「${link.title}」欠檔案註解`);
  }
  for (const loc of LOCATIONS) {
    const n = DEDUCTION_LINKS.filter((l) => l.locId === loc.id).length;
    if (n !== 2) issues.push(`案件「${loc.name}」線索連線要有 2 對，而家 ${n} 對`);
  }
  if (LOOP_DETAILS.length < 6) issues.push("尾班車循環細節太少，場景會重複到悶");
  dupCheck("尾班車循環細節", LOOP_DETAILS);
  for (const d of LOOP_DETAILS) {
    if (d.normal === d.anomaly || !d.tell.trim())
      issues.push(`尾班車循環細節「${d.id}」正常／異常版本分唔開或者欠講解`);
  }
  // 第一案垂直切片規格鎖定：五段節奏、3 調查位、2 靈視、2 選擇、2 結果。
  if (FIRST_CASE_SLICE.stages.length !== 5)
    issues.push(`第一案節奏要有 5 段，而家 ${FIRST_CASE_SLICE.stages.length} 段`);
  dupCheck("第一案段落", FIRST_CASE_SLICE.stages);
  for (const stage of FIRST_CASE_SLICE.stages) {
    if (!stage.label.trim() || !stage.goal.trim())
      issues.push(`第一案段落「${stage.id}」欠名稱或目標`);
  }
  if (!locIds.has(FIRST_CASE_SLICE.caseId))
    issues.push(`第一案垂直切片引用唔存在嘅案件：${FIRST_CASE_SLICE.caseId}`);
  if (FIRST_CASE_SLICE.spots.length !== 3)
    issues.push(`第一案垂直切片要有 3 個調查位，而家 ${FIRST_CASE_SLICE.spots.length} 個`);
  if (FIRST_CASE_SLICE.spirit.length !== 2)
    issues.push(`第一案垂直切片要有 2 次靈視，而家 ${FIRST_CASE_SLICE.spirit.length} 次`);
  if (FIRST_CASE_SLICE.choices.length !== 2)
    issues.push(`第一案垂直切片要有 2 個選擇，而家 ${FIRST_CASE_SLICE.choices.length} 個`);
  dupCheck("第一案調查位", FIRST_CASE_SLICE.spots);
  dupCheck("第一案靈視", FIRST_CASE_SLICE.spirit);
  dupCheck("第一案選擇", FIRST_CASE_SLICE.choices);
  for (const spot of FIRST_CASE_SLICE.spots) {
    if (!spot.label.trim() || !spot.guideLabel.trim() || !spot.action.trim() || !spot.clueTitle.trim() || !spot.clue.trim())
      issues.push(`第一案調查位「${spot.id}」欠標籤、行動或禁忌線索`);
    if (spot.reward.xp <= 0 || spot.reward.coins <= 0)
      issues.push(`第一案調查位「${spot.id}」完成獎勵要大過零，線索先有即時回報`);
  }
  for (const spirit of FIRST_CASE_SLICE.spirit) {
    if (!spirit.label.trim() || !spirit.reveal.trim() || !spirit.effectText.trim())
      issues.push(`第一案靈視「${spirit.id}」欠揭示或效果文字`);
    if (spirit.reward.xp <= 0 || spirit.reward.coins <= 0)
      issues.push(`第一案靈視「${spirit.id}」完成獎勵要大過零，揭示先有即時回報`);
  }
  for (const choice of FIRST_CASE_SLICE.choices) {
    if (
      !choice.label.trim() ||
      !choice.desc.trim() ||
      !choice.outcomeTitle.trim() ||
      !choice.outcome.trim() ||
      !choice.endingTruth.trim() ||
      !choice.endingHard.trim() ||
      !choice.rewardNote.trim()
    )
      issues.push(`第一案選擇「${choice.id}」欠結果或結案後果文字`);
    if (
      choice.clearReward.truth.xp <= 0 ||
      choice.clearReward.truth.coins <= 0 ||
      choice.clearReward.hard.xp <= 0 ||
      choice.clearReward.hard.coins <= 0 ||
      choice.clearReward.truth.xp < choice.clearReward.hard.xp ||
      choice.clearReward.truth.coins < choice.clearReward.hard.coins
    )
      issues.push(`第一案選擇「${choice.id}」結案獎勵唔成立：真相要唔少過硬贏，兩邊都要大過零`);
  }
  return issues;
}

// 三圍 = Base（職業）+ Skill（技能樹）+ Equipment，永遠即時計，唔永久累加
function derivedStats(g: GameState) {
  const cls = CLASSES.find((c) => c.id === g.classId) ?? CLASSES[0]!;
  let courage = cls.base.courage + (g.level - 1);
  let knowledge = cls.base.knowledge + Math.floor((g.level - 1) / 2);
  let luck = cls.base.luck + Math.floor((g.level - 1) / 3);
  const equipLvOf = (id: string) => g.equipLevels[id] ?? 0;
  for (const sk of SKILLS) {
    if (!g.skills.includes(sk.id) || !sk.fx) continue;
    courage += sk.fx.courage ?? 0;
    knowledge += sk.fx.knowledge ?? 0;
    luck += sk.fx.luck ?? 0;
  }
  // 四槽同時生效；同用途強件同槽，唔會疊加爆數值（growth.ts 驗證守住）
  if (isEquippedId(g.equippedSlots, "amulet")) courage += 2 + equipLvOf("amulet");
  if (isEquippedId(g.equippedSlots, "compass")) knowledge += 1 + equipLvOf("compass");
  if (isEquippedId(g.equippedSlots, "old-ticket")) luck += 1 + equipLvOf("old-ticket");
  if (isEquippedId(g.equippedSlots, "postcard")) knowledge += 1 + equipLvOf("postcard");
  // 法器組合（套裝）：集齊一對就生效，唔使裝備；分解一件即失效
  for (const set of EQUIP_SETS) {
    if (set.items.every((id) => g.equipment.includes(id))) {
      courage += set.fx.courage;
      knowledge += set.fx.knowledge;
      luck += set.fx.luck;
    }
  }
  return { courage, knowledge, luck };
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
const DROP_PITY_MAX = 3;

interface DropResult {
  id: string;
  rarity: Rarity;
  kind: "unidentified" | "upgrade" | "coins" | "bagfull";
  /** upgrade：強化後等級；coins／bagfull：換到嘅夜巡幣；unidentified：而家有幾份 */
  amount: number;
}

/** 結案掉落率（顯示同擲骰共用同一條式，唔會顯示一套結算另一套） */
function caseDropChance(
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
function quickDropChance(luck: number): number {
  return Math.min(40, 12 + luck * 2);
}

/**
 * 掉落加權抽取：稀有度打底，真相／異色／Boss 加稀有權重，
 * 本案招牌 ×3；再按玩家持有狀態調整——未擁有略加、套裝差一件
 * 集齊明顯加、已擁有減、滿級重複大幅減。唔保證出邊件，
 * 只係令掉落更貼近玩家而家需要，保底機制照舊。
 */
function pickDropId(opts: {
  signatureId?: string;
  rarityBonus?: number;
  allowLegendary?: boolean;
  ownedIds?: string[];
  equipLevels?: Record<string, number>;
}): string {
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
  let roll = Math.random() * total;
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

function dropResultText(r: DropResult): string {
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

function hkToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hong_Kong" }).format(new Date());
}

function gainXp(g: GameState, amount: number): { state: GameState; leveled: number } {
  let { level, xp, skillPoints } = g;
  xp += amount;
  let leveled = 0;
  while (level < LEVEL_CAP && xp >= xpForLevel(level)) {
    xp -= xpForLevel(level);
    level += 1;
    skillPoints += 1;
    leveled += 1;
  }
  if (level >= LEVEL_CAP) xp = Math.min(xp, xpForLevel(LEVEL_CAP));
  return { state: { ...g, level, xp, skillPoints }, leveled };
}

/**
 * 統一獎勵行動：經驗（連升級）+ 夜巡幣一次結算，回傳
 * ActionResult<GameState>。支線／事件／每日／電車／異變／
 * 第一案全部經呢度派獎，顯示文字用 actionEffectsText，
 * 唔再每處自己 gainXp + 加幣 + 拼升級字串。
 */
function grantAction(
  state: GameState,
  xp: number,
  coins: number,
  message: string,
  notes: string[] = [],
): ActionSuccess<GameState> {
  const { state: next, leveled } = gainXp(state, xp);
  return actionOk(
    { ...next, coins: next.coins + coins },
    message,
    { xp, coins, leveled, level: next.level, notes },
  );
}

const clamp100 = (n: number) => Math.max(0, Math.min(100, n));
const rand = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));

// ---------- 戰鬥 ----------
interface Battle {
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
  /** 屏息潛行（潛行類參考）：冷卻循環數；潛行後下一次調查真相加成 */
  stealthCooldown: number;
  stealthBonus: boolean;
}

const FOCUS_MAX = 4;

/** 打斷判定（全遊戲唯一標準，UI 文案同結算共用，Gemini 統一規則）：
 *  攻擊（任何命中，唔使弱點）、安撫成功、專屬技、主動技、線索必殺、職業解法、閃避
 *  統一打斷怨靈意圖嘅特殊效果——蓄力爆發降返正常反擊、吸取膽量唔加傷唔回怨氣；
 *  調查同安撫失敗唔打斷。遮蔽真相嘅真相 −4 只喺調查嗰招觸發，調查本身唔打斷。 */
function interruptsBurst(kind: string, sootheOk: boolean): boolean {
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

/** 調查成功率：掣面顯示同判定共用同一條式（知識真生效，唔係裝飾數字） */
function investigateChance(game: GameState, stats: { knowledge: number }): number {
  return Math.min(
    85,
    35 +
      stats.knowledge * 3 +
      (game.skills.includes("p8") ? 10 : 0) +
      (hasTalent(game, "t-clue-nose") ? 5 : 0) +
      (hasTalent(game, "t-everyone-waits") ? -10 : 0) + // Keystone 代價
      (isEquippedId(game.equippedSlots, "newspaper") ? 10 + (game.equipLevels["newspaper"] ?? 0) * 4 : 0),
  );
}

// 安撫成功率：顯示同判定共用同一條式；真相 ≥85 保底必成，唔會臨門一腳俾骰仔玩死
function sootheChance(
  game: GameState,
  stats: { knowledge: number },
  battle: Pick<Battle, "truth" | "revealed" | "guardTurns" | "loc">,
  zone?: BattleZone,
): number {
  if (battle.truth >= 85) return 100;
  const weakVoice = battle.revealed && battle.guardTurns === 0 && battle.loc.weakness === "voice";
  // 3D 站位：貼身安撫聲到心到 +10%，拉太遠把聲散咗 −15%
  const zoneAdj = zone?.band === "near" ? 10 : zone?.band === "far" ? -15 : 0;
  return Math.max(
    5,
    Math.min(
      100,
      zoneAdj +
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
const DEDUCTION_THRESHOLDS = [30, 55, 80];

function intentFor(loc: LocationDef, turn: number, phase2: boolean): EnemyIntent {
  const base = loc.intentPattern[(turn - 1) % loc.intentPattern.length] ?? "approach";
  if (phase2 && base === "approach" && turn % 2 === 0) return "drain";
  return base;
}

// 天光警戒升溫（唔係硬 Game Over）：天光之後怪事躁啲，但線索更清楚、獎勵更高。
// 警戒 0 平靜 → 1 天邊泛白 → 2 警戒升溫 → 3 天光警戒（封頂，唔會無限加傷）
function alertLevelFor(loc: LocationDef, turn: number): number {
  const dawnStart = loc.ruleId === "last-train" ? 8 : 11;
  if (turn < dawnStart) return 0;
  return Math.min(3, Math.floor((turn - dawnStart) / 3) + 1);
}
const ALERT_LABEL = ["夜深平靜", "天邊泛白", "警戒升溫", "天光警戒"] as const;

// 警戒階段狀態機（唔係齋改名，係真轉換）：
//   留意（時鐘 Lv.0）→ 搜查（Lv.1）→ 封鎖（Lv.2-3）
//   搜查／封鎖期間安撫成功、推理答啱、夜間規律答啱 → 降溫餘波（2 回合）
//   封鎖期間電車掩體回合 → 降溫餘波（1 回合）
//   降溫餘波完 → 返去時鐘當下階段（留意／搜查／封鎖），時鐘照行，唔取消警戒。
// 每階段玩法唔同：搜查調查加成；封鎖反擊最高但安撫怨氣效果減半（逼你換打法）；
// 降溫餘波反擊退一級、調查照有加成，係喘氣同追真相嘅窗口。獎勵按時鐘最高級計，唔受降溫影響。
type AlertPhase = "watch" | "search" | "lockdown" | "cooldown";
const ALERT_PHASE: Record<AlertPhase, { label: string; shape: string }> = {
  watch: { label: "留意", shape: "○" },
  search: { label: "搜查", shape: "◐" },
  lockdown: { label: "封鎖", shape: "⬢" },
  cooldown: { label: "降溫餘波", shape: "◑" },
};
function alertPhaseFor(loc: LocationDef, turn: number, cooldownUntil: number): AlertPhase {
  const level = effectiveAlert(loc, turn);
  if (level >= 1 && turn <= cooldownUntil) return "cooldown";
  return level === 0 ? "watch" : level === 1 ? "search" : "lockdown";
}
function alertMods(loc: LocationDef, turn: number, cooldownUntil: number) {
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
function counterRange(
  game: GameState,
  b: Pick<Battle, "loc" | "turn" | "phase2" | "firstCase" | "alertCooldownUntil">,
  zone: BattleZone,
  kind: string,
): { normal: [number, number]; burst: [number, number]; drain: [number, number] } {
  const mods = alertMods(b.loc, b.turn, b.alertCooldownUntil);
  const atk =
    b.loc.attack +
    (b.phase2 ? 1 : 0) +
    mods.counter +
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
const fmtRange = (r: [number, number]) => (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`);

/** 進入降溫餘波：只喺搜查／封鎖先觸發；回傳有冇轉換，log 講明邊度去邊度。 */
function enterAlertCooldown(b: Battle, reason: string, turns: number): boolean {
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
function maybeFirstChoiceBeat(b: Battle, courageCap: number) {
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
const TRAM_PERIOD = 5;
const tramPassTurn = (turn: number) => turn % TRAM_PERIOD === 0;
function effectiveAlert(loc: LocationDef, turn: number): number {
  return alertLevelFor(loc, Math.max(1, turn - Math.floor(turn / TRAM_PERIOD)));
}

// 意圖預告音效（顏色＋形狀＋聲音三合一）：WebAudio 合成，唔使音檔
let audioCtx: AudioContext | null = null;
function playIntentCue(intent: EnemyIntent, enabled: boolean) {
  if (!enabled || typeof window === "undefined") return;
  try {
    audioCtx = ensureAudioContext();
    if (!audioCtx) return;
    if (audioCtx.state === "suspended") void audioCtx.resume();
    const t0 = audioCtx.currentTime;
    const tone = (freq: number, at: number, dur: number, type: OscillatorType, slideTo?: number) => {
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0 + at);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + at + dur);
      gain.gain.setValueAtTime(0.0001, t0 + at);
      gain.gain.exponentialRampToValueAtTime(0.045, t0 + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t0 + at);
      osc.stop(t0 + at + dur + 0.05);
    };
    if (intent === "burst") { tone(880, 0, 0.12, "square"); tone(880, 0.16, 0.12, "square"); }
    else if (intent === "veil") tone(392, 0, 0.35, "triangle", 196);
    else if (intent === "drain") tone(196, 0, 0.4, "sawtooth", 130);
    else tone(330, 0, 0.18, "sine");
  } catch {
    /* 音效開唔到唔影響遊戲 */
  }
}

// 稀有度音效（顏色＋聲音一齊分級，唔使睇字都知出咗咩級）：
// 街坊日常一聲低音、夜巡法器兩聲上行、傳聞遺物四音琶音加閃爍尾音。
// 掉落到手同辨識揭曉都播；分解係硬幣聲。全部 WebAudio 合成，唔使音檔。
function playDropCue(rarity: Rarity, enabled: boolean) {
  if (!enabled || typeof window === "undefined") return;
  try {
    audioCtx = ensureAudioContext();
    if (!audioCtx) return;
    if (audioCtx.state === "suspended") void audioCtx.resume();
    const t0 = audioCtx.currentTime;
    const tone = (freq: number, at: number, dur: number, type: OscillatorType, vol = 0.05) => {
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0 + at);
      gain.gain.setValueAtTime(0.0001, t0 + at);
      gain.gain.exponentialRampToValueAtTime(vol, t0 + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t0 + at);
      osc.stop(t0 + at + dur + 0.05);
    };
    if (rarity === "common") {
      tone(523, 0, 0.16, "sine");
    } else if (rarity === "rare") {
      tone(659, 0, 0.16, "sine");
      tone(880, 0.12, 0.24, "sine");
    } else {
      tone(784, 0, 0.18, "triangle", 0.06);
      tone(988, 0.11, 0.18, "triangle", 0.06);
      tone(1175, 0.22, 0.22, "triangle", 0.06);
      tone(1568, 0.34, 0.42, "sine", 0.055);
      try { navigator.vibrate?.([30, 40, 60]); } catch { /* 唔支援就算 */ }
    }
  } catch {
    /* 音效開唔到唔影響遊戲 */
  }
}

function playDismantleCue(enabled: boolean) {
  if (!enabled || typeof window === "undefined") return;
  try {
    audioCtx = ensureAudioContext();
    if (!audioCtx) return;
    if (audioCtx.state === "suspended") void audioCtx.resume();
    const t0 = audioCtx.currentTime;
    [1319, 1760].forEach((freq, i) => {
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(freq, t0 + i * 0.07);
      gain.gain.setValueAtTime(0.0001, t0 + i * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.022, t0 + i * 0.07 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.07 + 0.14);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t0 + i * 0.07);
      osc.stop(t0 + i * 0.07 + 0.2);
    });
  } catch {
    /* 音效開唔到唔影響遊戲 */
  }
}

// 分層提示防卡死：第 1 層方向、第 2 層戰術、第 3 層直接講下一步（免費，唔罰）
// 配角會用自己口吻俾分層提示（講規律同心態，唔講推理答案）；
// 如果關鍵抉擇揀咗私心推開配角，今案就冇配角提示——後果場面承受，通用提示照有。
function layeredHint(b: Battle, game: GameState): string {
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

function genericHint(b: Battle, game: GameState): string {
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

// ---------- 本機三槽輪替存檔（校驗 + 損毀自動讀前槽）----------
// 每次寫入輪去下一槽，最新槽損毀（校驗唔過／解析失敗）就自動讀返前一槽並提示，
// 唔會因為一次寫壞就成個進度冇晒。Server 存檔照行，三槽係本機保險。
const SLOT_PREFIX = "ye-xun-xiang-gang-save-slot-";
const LEGACY_SAVE_KEY = "ye-xun-xiang-gang-save-v1";
export interface SlotInfo {
  slot: number;
  savedAt: number;
  seq: number;
  status: "ok" | "corrupt" | "empty";
  /** 試開呢槽時自動修復嘅 ID 唔一致（冇就空） */
  repairs?: string[];
  /** 原存檔版本同遷移路徑（舊槽遷移報告） */
  fromVersion?: number;
  migrations?: string[];
  /** 試開失敗原因（未來版／損毀分清，唔當普通壞槽） */
  openError?: string;
}
function checksum(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
function readSlots(): (SlotInfo & { game: GameState | null })[] {
  const out: (SlotInfo & { game: GameState | null })[] = [];
  for (let slot = 0; slot < 3; slot++) {
    try {
      const raw = window.localStorage.getItem(SLOT_PREFIX + slot);
      if (!raw) {
        out.push({ slot, savedAt: 0, seq: 0, status: "empty", game: null });
        continue;
      }
      const parsed = JSON.parse(raw) as {
        savedAt?: number; seq?: number; checksum?: string; state?: string;
      };
      const savedAt = typeof parsed.savedAt === "number" ? parsed.savedAt : 0;
      const seq = typeof parsed.seq === "number" ? parsed.seq : 0;
      if (typeof parsed.state !== "string" || parsed.checksum !== checksum(parsed.state)) {
        out.push({ slot, savedAt, seq, status: "corrupt", game: null });
        continue;
      }
      // 試開：同 server／匯出碼共用入口，遷移 + ID 修復報告一齊返；
      // 未來版槽標明原因，讀檔跳過但唔當損毀咁靜靜雞覆寫。
      const opened = tryOpenSaveTextDetailed(parsed.state);
      out.push({
        slot, savedAt, seq,
        status: opened.ok ? "ok" : "corrupt",
        game: opened.ok ? opened.game : null,
        repairs: opened.ok ? opened.repairs : [],
        fromVersion: opened.ok ? opened.fromVersion : undefined,
        migrations: opened.ok ? opened.migrations : [],
        openError: opened.ok ? undefined : opened.message,
      });
    } catch {
      // JSON 截斷都盡量撈返 seq/savedAt，判斷係咪最新槽損毀
      let seq = 0;
      let savedAt = 0;
      try {
        const raw = window.localStorage.getItem(SLOT_PREFIX + slot) ?? "";
        seq = Number(/"seq"\s*:\s*(\d+)/.exec(raw)?.[1] ?? 0);
        savedAt = Number(/"savedAt"\s*:\s*(\d+)/.exec(raw)?.[1] ?? 0);
      } catch {
        /* 撈唔到就當未知序號 */
      }
      out.push({ slot, savedAt, seq, status: "corrupt", game: null });
    }
  }
  return out;
}

type Tab = "world" | "quests" | "skills" | "codex" | "daily" | "save";

export function App() {
  const queryClient = useQueryClient();
  const saveQuery = useQuery({ queryKey: ["save"], queryFn: () => api.getSave({}) });
  const [game, setGame] = useState<GameState | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<Tab>("world");
  // 面板常駐用：記住上一個面板分頁，返探索嗰陣 section 唔卸載，
  // 捲動位置同展開狀態原封不動，切返嚟唔使由頭碌過
  const [panelTab, setPanelTab] = useState<Tab | null>(null); // 未入過面板就唔預先 render，行街嗰陣唔白做
  useEffect(() => {
    if (tab !== "world") setPanelTab(tab);
  }, [tab]);
  const [battle, setBattle] = useState<Battle | null>(null);
  const [battleNonce, setBattleNonce] = useState(0);
  const [dialog, setDialog] = useState<{
    title: string;
    body: string;
    quest?: SideQuestDef;
    event?: StreetEventDef;
    hub?: boolean;
    /** 主線 B 失物招領板對話（接任務／唔理住／交還） */
    mainlineBBoard?: boolean;
    caseLoc?: LocationDef;
    outcome?: string;
    tramPhase?: TramPhase;
    /** 對話主掣文字：講明下一步去邊，唔好淨係「繼續夜巡」 */
    actionLabel?: string;
  } | null>(null);
  const dialogRef = useRef<typeof dialog>(null);
  dialogRef.current = dialog;
  // 街道靈視開眼狀態（World3D 回報）：環境音切去 spirit 場景
  const [spiritAmbient, setSpiritAmbient] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  // 重載搵到舊進度：一次過彈「搵到進度」繼續卡，唔好靜靜雞入返街道
  // 令新試玩者唔知自己喺邊一案（試玩意見 E 項）。新角色唔彈。
  const [savePrompt, setSavePrompt] = useState(false);
  const [tramPhase, setTramPhase] = useState<TramPhase>("waiting");
  const [lock, setLock] = useState(false);
  const [notice, setNotice] = useState("");
  // 拾取 toast（v0.9.1 唔遮掣）：街道左邊細彈，唔遮互動掣同
  // 右下動作掣；對話／戰鬥開住就排隊（最多 3 條逐個出），
  // 唔同 modal 搶畫面，排隊期間唔倒數過期。
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  const pendingToastRef = useRef<string[]>([]);
  const toastRef = useRef<typeof toast>(null);
  toastRef.current = toast;
  const battleOpenRef = useRef(false);
  battleOpenRef.current = Boolean(battle);
  function showToast(text: string) {
    if (dialogRef.current || battleOpenRef.current || toastRef.current) {
      if (pendingToastRef.current.length < 3) pendingToastRef.current.push(text);
      return;
    }
    setToast({ text, key: Date.now() });
    try { navigator.vibrate?.(25); } catch { /* 唔支援震動就算 */ }
  }
  useEffect(() => {
    // 對話／戰鬥開住就唔倒數：收埋等閂咗先出，唔遮正文又唔過期
    if (!toast || dialog || battle) return;
    const t = setTimeout(() => {
      const next = pendingToastRef.current.shift();
      setToast(next ? { text: next, key: Date.now() } : null);
    }, 3400);
    return () => clearTimeout(t);
  }, [toast, dialog, battle]);
  const [prologueStep, setPrologueStep] = useState(0);
  const [stickerSel, setStickerSel] = useState<string | null>(null);
  // 尾班車循環（異常循環參考）：進行中一輪嘅暫態，唔入存檔；
  // 出到循環先寫 loopPatrol 派每日獎勵。錯咗即刻講明邊度唔同。
  const [loopRun, setLoopRun] = useState<{
    round: LoopRound;
    streak: number;
    feedback: string;
    done: boolean;
  } | null>(null);
  const loopGuard = useRef<LoopRound | null>(null); // 已結算回合（防連撳重複結算，唔靠時鐘）
  // 線索連線板（貓偵探參考）：揀緊邊宗案、揀咗邊兩條線索
  const [boardLocId, setBoardLocId] = useState<string | null>(null);
  const [boardSel, setBoardSel] = useState<number[]>([]);
  const [boardMsg, setBoardMsg] = useState("");
  const boardGuard = useRef("");
  // 技能樹預設只展開本職，其他職業摺埋（45 節點一次過出係文字牆）
  const [skillClassOpen, setSkillClassOpen] = useState<Record<string, boolean>>({});
  // 成長大更新（v0.9.8）：清單（Claude 盤點）／技能配裝／裝備四槽／天賦
  const [growthTab, setGrowthTab] = useState<"list" | "skills" | "equip" | "talents">("list");
  const [growthPurpose, setGrowthPurpose] = useState<GrowthPurpose | "全部">("全部");
  const [growthSearch, setGrowthSearch] = useState("");
  const [growthSelected, setGrowthSelected] = useState<string | null>(null);
  // 分解兩步確認：第一撳上膛（顯示換幾多幣），第二撳先真分解，防誤刪
  // 主線 B 追蹤：玩家自己揀先追蹤，唔自動搶導航目標（暫態，
  // 唔入存檔；接任務嗰陣自動開，交還完成自動閂，任務頁可切換）。
  const [trackMainlineB, setTrackMainlineB] = useState(false);
  const [armDismantle, setArmDismantle] = useState<string | null>(null);
  const [armClear, setArmClear] = useState<"common" | "all" | null>(null);

  // 裝備操作（掉落卡即時比較嗰度同技能頁裝備欄共用）：全部函數式更新
  // 內部再驗，連撳唔會重複辨識／分解／換幣；鎖定同裝備中永遠分解唔到。
  function equipAction(
    kind: "identify" | "equip" | "lock" | "dismantle" | "dismantle-unidentified" | "clear-common" | "clear-all",
    equipId?: string,
  ): ActionResult<GameState> {
    if (!game) return actionRejected("invalid", "未有角色，裝備操作做唔到。");
    const def = equipId ? EQUIPMENT.find((e) => e.id === equipId) : undefined;
    if (kind === "identify" && equipId && def) {
      const r = identifyEquipment(game, equipId);
      if (!r) {
        const rejected = actionRejected<GameState>(
          "already-done",
          `「${def.name}」已經辨識咗或者唔喺未辨識背包入面，唔會重複入袋。`,
        );
        setNotice(rejected.message);
        return rejected;
      }
      setGame(r.state);
      playDropCue(def.rarity, game.soundOn);
      const set = EQUIP_SETS.find((s) => (s.items as readonly string[]).includes(equipId));
      const setNote = set
        ? set.items.every((id) => r.state.equipment.includes(id))
          ? `集齊${set.name}（${set.bonusText}）生效！`
          : `係${set.name}其中一件，差「${EQUIPMENT.find((e) => (set.items as readonly string[]).includes(e.id) && e.id !== equipId)?.name}」集齊（${set.bonusText}）。`
        : "";
      const result = actionOk(
        r.state,
        `辨識成功：【${RARITY_LABEL[def.rarity].name}】「${def.name}」${r.level > 0 ? ` +${r.level}` : ""}（${equipEffectText(def.id, r.level)}）。${setNote}${def.rarity === "legendary" ? "傳聞遺物已自動鎖定，分解唔到。" : ""}`,
        { coins: r.coins },
      );
      setNotice(
        result.effects.coins
          ? `${result.message}多出份數換 ${result.effects.coins} 夜巡幣。`
          : result.message,
      );
      return result;
    }
    if (kind === "equip" && equipId && def) {
      const slotName = EQUIP_SLOTS.find((x) => x.id === EQUIP_SLOT[equipId])?.name ?? "";
      const wasEquipped = isEquippedId(game.equippedSlots, equipId);
      const apply = (g: GameState): GameState => {
        if (!g.equipment.includes(equipId)) return g;
        const slots = toggleEquipSlot(g.equippedSlots, equipId);
        return { ...g, equippedSlots: slots, equipped: syncLegacyEquipped(slots) };
      };
      setGame((g) => (g ? apply(g) : g));
      const result = actionOk(
        apply(game),
        wasEquipped
          ? `已卸下「${def.name}」（${slotName}槽空出嚟）。`
          : `已裝備「${def.name}」去${slotName}槽（${equipEffectText(def.id, game.equipLevels[def.id] ?? 0)}），同槽舊件自動換落嚟。`,
      );
      setNotice(result.message);
      return result;
    }
    if (kind === "lock" && equipId && def) {
      const willLock = !game.lockedEquipment.includes(equipId);
      setGame((g) => (g ? toggleEquipLock(g, equipId) : g));
      const result = actionOk(
        toggleEquipLock(game, equipId),
        willLock
          ? `已鎖定「${def.name}」：分解、一鍵分解同清背包都唔會郁佢。`
          : `已解鎖「${def.name}」：而家分解得（分解前會再確認）。`,
      );
      setNotice(result.message);
      return result;
    }
    if (kind === "dismantle" && equipId && def) {
      const r = dismantleEquipment(game, equipId);
      if (!r) {
        const rejected = actionRejected<GameState>(
          "locked",
          isEquippedId(game.equippedSlots, equipId)
            ? `「${def.name}」裝備緊，卸下先分解得。`
            : `「${def.name}」鎖定咗，解鎖先分解得。`,
        );
        setNotice(rejected.message);
        return rejected;
      }
      setGame(r.state);
      playDismantleCue(game.soundOn);
      const set = EQUIP_SETS.find((s) => (s.items as readonly string[]).includes(equipId));
      const result = actionOk(
        r.state,
        `已分解「${def.name}」。背包 ${bagCount(r.state)}/${BAG_CAPACITY}。${set ? `${set.name}（${set.bonusText}）而家唔齊，套裝失效；之後掉落池仲會再出。` : ""}圖鑑記錄保留。`,
        { coins: r.coins },
      );
      setNotice(`已分解「${def.name}」，換 ${result.effects.coins} 夜巡幣。背包 ${bagCount(r.state)}/${BAG_CAPACITY}。${set ? `${set.name}（${set.bonusText}）而家唔齊，套裝失效；之後掉落池仲會再出。` : ""}圖鑑記錄保留。`);
      return result;
    }
    if (kind === "dismantle-unidentified" && equipId) {
      const r = dismantleUnidentified(game, equipId);
      if (!r) {
        const rejected = actionRejected<GameState>(
          "already-done",
          "呢份未辨識裝備已經唔喺背包入面，唔會重複分解換幣。",
        );
        setNotice(rejected.message);
        return rejected;
      }
      setGame(r.state);
      playDismantleCue(game.soundOn);
      const result = actionOk(
        r.state,
        `已分解 ${r.copies} 份未辨識【${def ? RARITY_LABEL[def.rarity].name : ""}】裝備。背包 ${bagCount(r.state)}/${BAG_CAPACITY}。`,
        { coins: r.coins },
      );
      setNotice(
        `已分解 ${r.copies} 份未辨識【${def ? RARITY_LABEL[def.rarity].name : ""}】裝備，換 ${result.effects.coins} 夜巡幣。背包 ${bagCount(r.state)}/${BAG_CAPACITY}。`,
      );
      return result;
    }
    if (kind === "clear-common" || kind === "clear-all") {
      const r = clearBackpack(game, kind === "clear-common" ? "common" : undefined);
      if (r.count === 0) {
        const rejected = actionRejected<GameState>(
          "already-done",
          "冇嘢分解得：未鎖定、未裝備嘅裝備已經清晒。",
        );
        setNotice(rejected.message);
        return rejected;
      }
      setGame(r.state);
      playDismantleCue(game.soundOn);
      const result = actionOk(
        r.state,
        `${kind === "clear-common" ? "一鍵分解街坊日常" : "清背包"}完成：分解 ${r.count} 件。背包 ${bagCount(r.state)}/${BAG_CAPACITY}（鎖定同裝備中嘅冇郁）。圖鑑記錄保留。`,
        { coins: r.coins },
      );
      setNotice(
        `${kind === "clear-common" ? "一鍵分解街坊日常" : "清背包"}完成：分解 ${r.count} 件，換 ${result.effects.coins} 夜巡幣。背包 ${bagCount(r.state)}/${BAG_CAPACITY}（鎖定同裝備中嘅冇郁）。圖鑑記錄保留。`,
      );
      return result;
    }
    const rejected = actionRejected<GameState>("invalid", "裝備操作唔成立，冇改到任何進度。");
    setNotice(rejected.message);
    return rejected;
  }
  const lastSaved = useRef("");
  const gameRef = useRef<GameState | null>(null);
  gameRef.current = game;
  // 存檔佇列：同一時間只送一個，失敗保留待送 + 退避重試，唔會假標已存；
  // 同步寫本機備份，閂 app／斷網／未登入都救得返，開返揀較新嗰份。
  const saveQueue = useRef<{ pending: string | null; pendingEpoch: number; saving: boolean; retry: number }>({
    pending: null,
    pendingEpoch: 0,
    saving: false,
    retry: 0,
  });
  // 存檔世代：重開／匯入／新角色都 +1，舊世代待送存檔同重試 timer
  // 一律作廢，唔會喺刪除之後先送到 server 令舊檔復活。
  const saveEpochRef = useRef(0);
  // 未來版 server 存檔保護：讀到新過當前版嘅存檔就封鎖寫入，
  // 唔俾本機舊進度同步上去覆寫佢；匯入／刪除先解除。
  const saveWriteBlockedRef = useRef(false);
  // 存檔操作串行鏈：putSave 同 deleteSave 排隊逐個做，保證次序——
  // 刪除前送出嘅存檔先完成、刪除後先輪到新角色存檔，唔會互相覆蓋。
  const saveChainRef = useRef<Promise<unknown>>(Promise.resolve());
  function enqueueSaveOp(op: () => Promise<void>): Promise<void> {
    const run = saveChainRef.current.then(op, op);
    saveChainRef.current = run.catch(() => undefined);
    return run;
  }
  function queueSave(text: string) {
    if (saveWriteBlockedRef.current) return;
    saveQueue.current.pending = text;
    saveQueue.current.pendingEpoch = saveEpochRef.current;
  }
  const prologueStartPos = useRef<{ x: number; z: number } | null>(null);
  // 隨機街頭事件冷卻（統一冷卻）：cooldownUntil 係冷卻截止、
  // nextAt 係下次最早彈出排程，兩個都存 ref 跨分頁／對話／
  // 戰鬥保留。切畫面唔重新擲等待，排程過期返街道都至少安靜
  // 15 秒先彈，唔連續打斷探索。
  const streetEventCooldownUntil = useRef(0);
  const streetEventNextAt = useRef(0);
  // 事件主線保護：上次主線動作／上次移動時間，timer 到期嗰陣
  // 重新檢查，近主線目標／啱啱抉擇完／行緊都延後，唔彈全屏打斷。
  const lastMainlineAtRef = useRef(0);
  const lastMovedAtRef = useRef(0);
  const lastPosRef = useRef<{ x: number; z: number } | null>(null);
  const prevDialogRef = useRef<typeof dialog>(null);
  // 連點防護：支線／事件／委託／抉擇快速連撳唔會重複俾獎勵或者重複扣幣
  const actionGuard = useRef(0);
  // 連續快撳防重複觸發（Claude）：答題掣喺 state 更新前俾人連撳兩下，
  // 第二下要用同一個 key 擋走，唔可以重複結算獎勵／掉落。
  const answerGuard = useRef("");
  // 第一案即時獎勵防重：調查位／靈視／選擇每樣只派一次，
  // 連撳喺 state 更新前都擋得住；重開／匯入／新角色會清走。
  const firstCaseGuard = useRef(new Set<string>());
  const [slotInfo, setSlotInfo] = useState<SlotInfo[]>([]);
  // 存檔連續驗證：每次寫槽即刻讀返校驗，每分鐘再全槽校驗一次；損毀自動重寫新槽。
  const [lastVerifiedAt, setLastVerifiedAt] = useState<number | null>(null);
  const verifyNoticeShown = useRef(false);
  // 三槽輪替：記住上次寫邊槽同序號，下次寫下一槽；寫入節流（效能 P0）：
  // 行路改位置唔使密密寫槽，最多 4 秒一次，閂 app 前強制寫。
  const slotRef = useRef<{ slot: number; seq: number; lastWriteAt: number; pendingText: string | null; timer: number }>({
    slot: -1, seq: 0, lastWriteAt: 0, pendingText: null, timer: 0,
  });
  const lastCoreRef = useRef("");
  function writeLocalBackup(text: string, force = false) {
    const r = slotRef.current;
    const now = Date.now();
    if (!force && now - r.lastWriteAt < 4000) {
      r.pendingText = text;
      if (!r.timer) {
        const epoch = saveEpochRef.current;
        r.timer = window.setTimeout(() => {
          r.timer = 0;
          // 重開／匯入之後舊世代待寫槽作廢，唔好寫返舊進度入新槽
          if (epoch !== saveEpochRef.current) {
            r.pendingText = null;
            return;
          }
          if (r.pendingText) {
            const t = r.pendingText;
            r.pendingText = null;
            writeLocalBackup(t, true);
          }
        }, 4000 - (now - r.lastWriteAt));
      }
      return;
    }
    r.pendingText = null;
    r.lastWriteAt = now;
    // 寫入即驗證：寫完讀返嚟對校驗碼，唔過就即刻寫下一槽，唔等下次開 game 先發現。
    for (let attempt = 0; attempt < 2; attempt++) {
      r.slot = (r.slot + 1) % 3;
      r.seq += 1;
      try {
        window.localStorage.setItem(
          SLOT_PREFIX + r.slot,
          JSON.stringify({ savedAt: now, seq: r.seq, checksum: checksum(text), state: text }),
        );
        const back = window.localStorage.getItem(SLOT_PREFIX + r.slot);
        const parsed = back ? (JSON.parse(back) as { checksum?: string; state?: string }) : null;
        if (parsed?.state === text && parsed.checksum === checksum(text)) {
          setLastVerifiedAt(Date.now());
          break;
        }
      } catch {
        /* 本機儲存滿／唔俾用就跳過，server 存檔照行 */
        break;
      }
    }
    setSlotInfo(readSlots().map(({ game: _g, ...info }) => info));
  }
  async function flushSave() {
    const q = saveQueue.current;
    if (q.saving || !q.pending) return;
    if (q.pendingEpoch !== saveEpochRef.current) {
      q.pending = null;
      return;
    }
    const text = q.pending;
    const epoch = q.pendingEpoch;
    q.pending = null;
    q.saving = true;
    try {
      await enqueueSaveOp(async () => {
        if (epoch !== saveEpochRef.current) return;
        const r = await api.putSave({ state: text });
        if (epoch !== saveEpochRef.current) return;
        if (!r.ok) {
          setNotice("未登入狀態玩緊，進度已存本機備份；登入後會自動同步，或者用匯出碼備份。");
        } else {
          lastSaved.current = text;
          q.retry = 0;
        }
      });
    } catch {
      // 失敗唔標已存：保留待送，退避重試；本機備份已經喺度。
      // 世代已變（重開／匯入）就唔重試舊檔。
      if (epoch === saveEpochRef.current) {
        if (!q.pending) queueSave(text);
        q.retry += 1;
        setNotice("存檔去唔到 server，進度已存本機備份，網絡返嚟會自動重試，唔使驚唔見。");
        window.setTimeout(() => {
          if (epoch === saveEpochRef.current) void flushSave();
        }, Math.min(15000, 2000 * q.retry));
      }
    } finally {
      q.saving = false;
      if (q.pending && q.retry === 0) void flushSave();
    }
  }
  // 重開清狀態：全部暫態（戰鬥／對話／分頁／教學／toast／存檔佇列／
  // 待寫槽 timer）一次清晒，新角色唔會繼承舊角色嘅畫面同待送存檔。
  function clearLocalSlots() {
    try {
      window.localStorage.removeItem(LEGACY_SAVE_KEY);
      for (let i = 0; i < 3; i++) window.localStorage.removeItem(SLOT_PREFIX + i);
    } catch {
      /* 清唔到都唔阻流程，server 存檔照行 */
    }
  }
  function resetTransientState() {
    saveEpochRef.current += 1;
    setBattle(null);
    setDialog(null);
    setTab("world");
    setTramPhase("waiting");
    setLock(false);
    setToast(null);
    pendingToastRef.current = [];
    setPrologueStep(0);
    prologueStartPos.current = null;
    streetEventCooldownUntil.current = 0;
    streetEventNextAt.current = 0;
    lastMainlineAtRef.current = 0;
    lastMovedAtRef.current = 0;
    lastPosRef.current = null;
    setSavePrompt(false);
    // 未來版封鎖唔喺度解除：只有玩家明確匯入／刪除先解封，
    // 開新角色唔會靜靜雞覆寫未來版 server 存檔。
    prevDialogRef.current = null;
    setStickerSel(null);
    setLoopRun(null);
    setBoardLocId(null);
    setBoardSel([]);
    setBoardMsg("");
    boardGuard.current = "";
    setSlotInfo([]);
    setLastVerifiedAt(null);
    verifyNoticeShown.current = false;
    actionGuard.current = 0;
    answerGuard.current = "";
    firstCaseGuard.current.clear();
    setSpiritAmbient(false);
    lastSaved.current = "";
    lastCoreRef.current = "";
    saveQueue.current.pending = null;
    saveQueue.current.retry = 0;
    if (slotRef.current.timer) window.clearTimeout(slotRef.current.timer);
    slotRef.current = { slot: -1, seq: 0, lastWriteAt: 0, pendingText: null, timer: 0 };
  }
  function guardAction(): boolean {
    const acquired = tryAcquireCooldown(actionGuard.current, Date.now(), 700);
    actionGuard.current = acquired.lastAtMs;
    return acquired.ok;
  }

  useEffect(() => {
    if (loaded || saveQuery.isPending) return;
    let serverState: GameState | null = null;
    let serverAt = 0;
    let serverCorrupt = false;
    let serverFutureMessage = "";
    let serverReport = "";
    let serverNeedsRewrite = false;
    if (saveQuery.data?.state) {
      // 試開 server 存檔（同本機槽／匯出碼共用入口）：舊版逐級
      // 遷移 + 報告；未來版封鎖寫入，唔俾本機舊進度覆寫佢。
      const opened = tryOpenSaveTextDetailed(saveQuery.data.state);
      if (opened.ok) {
        serverState = opened.game;
        serverReport = saveOpenReportText(opened);
        serverNeedsRewrite = opened.migrations.length > 0 || opened.repairs.length > 0;
      } else if (opened.code === "future-version") {
        serverFutureMessage = opened.message;
        saveWriteBlockedRef.current = true;
      } else {
        serverCorrupt = true;
      }
      serverAt = saveQuery.data.updated_at ? Date.parse(saveQuery.data.updated_at) : 0;
    }
    // 三槽：揀序號最新而且校驗通過嗰槽；最新槽損毀就自動讀返前一槽並提示
    const slots = readSlots();
    setSlotInfo(slots.map(({ game: _g, ...info }) => info));
    const valid = slots.filter((x) => x.status === "ok" && x.game);
    const newestValid = valid.sort((a, b) => b.seq - a.seq || b.savedAt - a.savedAt)[0];
    const newestAny = [...slots].sort((a, b) => b.seq - a.seq || b.savedAt - a.savedAt)[0];
    // 損毀槽：序號新過有效槽，或者序號撈唔到（可能係最新槽截斷到連 seq 都冇）
    const corruptSlot =
      slots.find((x) => x.status === "corrupt" && x.seq === 0) ??
      (newestAny?.status === "corrupt" ? newestAny : undefined);
    const fellBack = Boolean(
      corruptSlot && newestValid && (corruptSlot.seq > newestValid.seq || corruptSlot.seq === 0),
    );
    if (newestValid) {
      slotRef.current.slot = newestValid.slot;
      slotRef.current.seq = Math.max(newestValid.seq, newestAny?.seq ?? 0);
    }
    let localState: GameState | null = newestValid?.game ?? null;
    let localAt = newestValid?.savedAt ?? 0;
    let localReport = newestValid
      ? saveOpenReportText({
          game: newestValid.game!,
          repairs: newestValid.repairs ?? [],
          fromVersion: newestValid.fromVersion ?? CURRENT_SAVE_VERSION,
          toVersion: CURRENT_SAVE_VERSION,
          migrations: newestValid.migrations ?? [],
        })
      : "";
    if (!localState) {
      // 舊版單槽備份遷移：試開讀到就用，之後寫入自動入三槽
      try {
        const raw = window.localStorage.getItem(LEGACY_SAVE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { savedAt?: number; state?: string };
          if (typeof parsed.state === "string") {
            const opened = tryOpenSaveText(parsed.state);
            localState = opened?.game ?? null;
            localReport = opened ? saveOpenReportText(opened) : "";
            localAt = typeof parsed.savedAt === "number" ? parsed.savedAt : 0;
          }
        }
      } catch {
        /* 舊備份壞咗就用 server 嗰份 */
      }
    }
    // 揀較新嗰份：本機明顯新過 server（斷網期間玩咗）就用本機，之後自動同步返上 server
    if (localState && (!serverState || localAt > serverAt + 1000)) {
      setGame(localState);
      lastSaved.current = "";
      lastCoreRef.current = "";
      if (fellBack)
        setNotice(
          `最新存檔槽（槽 ${"ABC"[corruptSlot!.slot]}）校驗唔過，可能損毀咗。已經自動讀返前一槽（槽 ${"ABC"[newestValid!.slot]}）嘅進度，冇唔見嘢，之後會輪替寫新槽。`,
        );
      else if (serverFutureMessage)
        setNotice(
          `${serverFutureMessage}而家用本機備份進度玩住，server 寫入已封鎖，唔會覆寫未來版存檔。${localReport}`,
        );
      else if (serverCorrupt)
        setNotice("Server 存檔讀唔到，已經用本機三槽備份接返進度，同步緊。" + localReport);
      else if (serverState && JSON.stringify(localState) !== JSON.stringify(serverState))
        setNotice("搵返本機備份進度（新過 server 存檔），已經幫你接返，同步緊。" + localReport);
      else if (localReport) setNotice(localReport);
    } else if (serverState) {
      setGame(serverState);
      lastSaved.current = serverNeedsRewrite ? "" : JSON.stringify(serverState);
      lastCoreRef.current = serverNeedsRewrite
        ? ""
        : JSON.stringify({ ...serverState, pos: undefined });
      if (fellBack)
        setNotice(
          `最新本機存檔槽（槽 ${"ABC"[corruptSlot!.slot]}）校驗唔過，可能損毀咗。Server 存檔完整，已經用 server 進度，唔使驚。${serverReport}`,
        );
      else if (serverNeedsRewrite) {
        // 遷移／修復咗就唔好當已同步：下次存檔寫返新版上 server
        lastSaved.current = "";
        lastCoreRef.current = "";
        setNotice(serverReport);
      }
    } else if (fellBack && localState) {
      setGame(localState);
      lastSaved.current = "";
      lastCoreRef.current = "";
      setNotice(
        `最新存檔槽（槽 ${"ABC"[corruptSlot!.slot]}）校驗唔過，可能損毀咗。已經自動讀返前一槽（槽 ${"ABC"[newestValid!.slot]}）嘅進度。`,
      );
    }
    {
      const chosen =
        localState && (!serverState || localAt > serverAt + 1000)
          ? localState
          : serverState ?? (fellBack ? localState : null);
      if (chosen) {
        lastMainlineAtRef.current = Date.now();
        lastPosRef.current = { ...chosen.pos };
        const hasProgress =
          Object.keys(chosen.cleared).length > 0 ||
          chosen.level > 1 ||
          chosen.battles > 0 ||
          chosen.questsDone.length > 0 ||
          chosen.firstCaseSlice.spots.length > 0 ||
          chosen.firstCaseSlice.spirit.length > 0 ||
          chosen.firstCaseSlice.choice !== null;
        if (hasProgress) setSavePrompt(true);
      }
    }
    if (!localState && !serverState && serverFutureMessage) {
      setNotice(
        `${serverFutureMessage}本機冇可用備份；開新角色之前 server 寫入會保持封鎖，唔會覆寫未來版存檔。`,
      );
    }
    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, saveQuery.isPending, saveQuery.data]);

  useEffect(() => {
    if (!loaded || !game) return;
    const text = JSON.stringify(game);
    if (text === lastSaved.current) return;
    writeLocalBackup(text);
    // 效能 P0：淨係位置變咗就唔密密打 server（本機三槽已記低，閂 app 前強制同步）
    const core = JSON.stringify({ ...game, pos: undefined });
    if (core === lastCoreRef.current) return;
    lastCoreRef.current = core;
    queueSave(text);
    const t = setTimeout(() => void flushSave(), 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, loaded]);

  // 閂 app／切去後台之前即刻送出待存進度（本機備份已經同步寫好，雙重保險）
  useEffect(() => {
    const flush = () => {
      const g = gameRef.current;
      if (g && JSON.stringify(g) !== lastSaved.current) {
        const text = JSON.stringify(g);
        writeLocalBackup(text, true);
        queueSave(text);
      }
      void flushSave();
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 存檔連續驗證：玩緊嗰陣每分鐘校驗三槽；最新槽損毀就即刻用而家進度重寫新槽，
  // 唔使等閂 app 重開先救。提示只出一次，唔騷擾玩家。
  useEffect(() => {
    if (!loaded) return;
    const verify = () => {
      const slots = readSlots();
      setSlotInfo(slots.map(({ game: _g, ...info }) => info));
      const valid = slots.filter((x) => x.status === "ok");
      const newest = [...slots].sort((a, b) => b.seq - a.seq || b.savedAt - a.savedAt)[0];
      if (valid.length > 0) setLastVerifiedAt(Date.now());
      const g = gameRef.current;
      if (g && newest?.status === "corrupt" && valid.length > 0) {
        writeLocalBackup(JSON.stringify(g), true);
        if (!verifyNoticeShown.current) {
          verifyNoticeShown.current = true;
          setNotice("存檔連續驗證發現最新槽損毀，已經即刻用而家進度重寫新槽，進度冇唔見。");
        }
      }
    };
    verify();
    const t = window.setInterval(verify, 300_000); // 全槽校驗唔使每分鐘，寫入時已即刻校驗
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  // 跨分頁衝突：另一個分頁寫咗更新嘅存檔槽，提示玩家唔好兩邊同時玩，
  // 舊分頁繼續玩有機會覆寫新進度（試玩意見）。只提示，唔自動覆蓋而家進度。
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (!e.key?.startsWith(SLOT_PREFIX) || !e.newValue) return;
      try {
        const seq = (JSON.parse(e.newValue) as { seq?: number }).seq ?? 0;
        if (seq > slotRef.current.seq) {
          slotRef.current.seq = seq;
          setNotice("另一個分頁啱啱存咗更新嘅進度。為免互相覆寫，建議淨係用一個分頁玩，呢個分頁重新載入就會跟返最新進度。");
        }
      } catch { /* 解析唔到就唔提示 */ }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const stats = useMemo(() => (game ? derivedStats(game) : null), [game]);

  // 對話閂咗就入安靜期：隨機事件嗰個閂咗要隔足成個冷卻，
  // 其他對話（卷宗／支線）閂咗都至少安靜一陣，先俾玩家行返去做嘢。
  useEffect(() => {
    const prev = prevDialogRef.current;
    prevDialogRef.current = dialog;
    if (prev && !dialog) {
      const queuedToast = pendingToastRef.current.shift();
      if (queuedToast && !toastRef.current) {
        setToast({ text: queuedToast, key: Date.now() });
      } else if (queuedToast) {
        pendingToastRef.current.unshift(queuedToast);
      }
      // 閂卷宗／關鍵抉擇／結案對話 = 主線動作，之後 75 秒唔彈街頭事件
      if (prev.caseLoc || prev.outcome) lastMainlineAtRef.current = Date.now();
      const gap = prev.event
        ? STREET_EVENT_MIN_GAP_MS
        : STREET_EVENT_QUIET_AFTER_DIALOG_MS;
      streetEventCooldownUntil.current = armCooldown(
        Date.now(),
        streetEventCooldownUntil.current,
        gap,
      );
      // 已排程嘅下次事件唔早過冷卻截止；未排程就等入街道先排
      if (streetEventNextAt.current > 0) {
        streetEventNextAt.current = Math.max(
          streetEventNextAt.current,
          streetEventCooldownUntil.current,
        );
      }
    }
  }, [dialog]);

  const prevBattleRef = useRef<Battle | null>(null);
  useEffect(() => {
    if (prevBattleRef.current && !battle) lastMainlineAtRef.current = Date.now();
    prevBattleRef.current = battle;
  }, [battle]);

  useEffect(() => {
    // 首 45 分鐘唔塞爆：隨機街頭事件等首案完成先開始。
    // 主線保護（試玩意見）：timer 到期唔係即彈，要用最新位置重新
    // 檢查——主線目標 22 米內、啱啱處理完主線 75 秒內、或者玩家
    // 仲行緊，一律延後再檢查，唔丟棄、唔重擲完整等待。
    if (!game || tab !== "world" || battle || dialog || savePrompt || mapOpen || !game.prologueSeen || !game.cleared["choihung"]) return;
    const schedule = streetEventSchedule(
      Date.now(),
      streetEventCooldownUntil.current,
      Math.random(),
      streetEventNextAt.current,
    );
    streetEventNextAt.current = schedule.nextAtMs;
    let timer = 0;
    const attempt = () => {
      const g = gameRef.current;
      if (!g || !g.cleared["choihung"]) return;
      const main = LOCATIONS.find((l) => !g.cleared[l.id]) ?? null;
      let mainlineDistanceM = Number.POSITIVE_INFINITY;
      if (main) {
        const nextSpot =
          main.id === FIRST_CASE_SLICE.caseId
            ? FIRST_CASE_SLICE.spots.find((spot) => !g.firstCaseSlice.spots.includes(spot.id))
            : undefined;
        const target = nextSpot ?? CASE_POS[main.id];
        if (target) mainlineDistanceM = Math.hypot(g.pos.x - target.x, g.pos.z - target.z);
      }
      const protection = streetEventProtection({
        nowMs: Date.now(),
        mainlineDistanceM,
        lastMainlineAtMs: lastMainlineAtRef.current,
        lastMovedAtMs: lastMovedAtRef.current,
      });
      if (protection.protected) {
        streetEventNextAt.current = Date.now() + protection.retryAfterMs;
        timer = window.setTimeout(attempt, protection.retryAfterMs);
        return;
      }
      const ev = pickStreetEvent(STREET_EVENTS, g.streetEventsSeen, Math.random());
      if (ev) {
        streetEventNextAt.current = 0;
        streetEventCooldownUntil.current = armCooldown(
          Date.now(),
          streetEventCooldownUntil.current,
          STREET_EVENT_MIN_GAP_MS,
        );
        setDialog({ title: ev.title, body: ev.body, event: ev });
      }
    };
    timer = window.setTimeout(attempt, schedule.delayMs);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.prologueSeen, game?.cleared, tab, battle, dialog, savePrompt, mapOpen]);

  // 首 5 分鐘零文字教學：一次一規則，做啱就自動去下一步，唔使讀說明書。
  useEffect(() => {
    if (!game || game.prologueSeen || tab !== "world") return;
    if (!prologueStartPos.current) prologueStartPos.current = { ...game.pos };
    const start = prologueStartPos.current;
    const moved = Math.hypot(game.pos.x - start.x, game.pos.z - start.z);
    if (prologueStep === 0 && moved > 4) setPrologueStep(1);
    const casePos = CASE_POS["choihung"];
    if (
      prologueStep === 1 &&
      casePos &&
      Math.hypot(game.pos.x - casePos.x, game.pos.z - casePos.z) < 13
    ) {
      setPrologueStep(2);
    }
  }, [game, prologueStep, tab]);

  // 環境音：街道雨聲／靈視微光／戰鬥低鳴／選單細雨，跟 soundOn 一齊開關。
  // 第一次撳掣或者按鍵先 unlock（瀏覽器 autoplay 規矩），唔會一開 app 就出聲。
  useEffect(() => {
    const unlock = () => unlockAmbient();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      setAmbientScene("off");
    };
  }, []);
  useEffect(() => {
    if (!game || !game.soundOn) {
      setAmbientScene("off");
      return;
    }
    setAmbientScene(
      battle && !battle.over
        ? "battle"
        : tab !== "world" || dialog || battle?.over
          ? "menu"
          : spiritAmbient
            ? "spirit"
            : "street",
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(game), game?.soundOn, Boolean(battle), battle?.over, tab, Boolean(dialog), spiritAmbient]);

  if (!loaded || saveQuery.isPending) {
    // 首屏載入骨架：同標題畫面同一版式（標題／hero panel／控制區
    // 分開，安全區規則照跟），開始掣一開 app 就見到，載入完唔跳位。
    return (
      <div aria-busy="true" aria-label="夜巡香港載入緊" className="relative h-dvh overflow-hidden bg-[#16264d] text-white">
        <SafeAreaTopScrim backgroundColor="#16264d" />
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(90%_60%_at_80%_0%,rgba(242,80,110,0.22),transparent_55%),radial-gradient(90%_55%_at_10%_10%,rgba(46,196,216,0.18),transparent_55%),linear-gradient(180deg,#1b3260,#16264d)]" />
        <main className="relative layer-hud mx-auto flex h-dvh w-full max-w-xl flex-col px-5 pb-safe pt-safe">
          <div className="flex min-h-0 flex-1 flex-col gap-3 py-3">
            <div className="shrink-0">
              <p className="neon-cyan-text text-xs font-black tracking-[0.45em]">CAT PATROL · HK GHOST RPG</p>
              <h1 className="neon-title flicker mt-1.5 font-serif text-5xl font-black leading-none sm:text-6xl [@media(max-height:560px)]:text-4xl">
                夜巡香港
              </h1>
              <div aria-hidden className="mt-3 max-w-md space-y-2 [@media(max-height:560px)]:hidden">
                <div className="h-3.5 w-11/12 animate-pulse rounded bg-white/15" />
                <div className="h-3.5 w-3/4 animate-pulse rounded bg-white/10" />
              </div>
            </div>
            <div
              data-title-hero-panel
              aria-hidden
              className="relative flex min-h-[150px] flex-1 items-center justify-center overflow-hidden rounded-[24px] border-[3px] border-[#6b4226] bg-[linear-gradient(180deg,#243a6e,#16264d)] shadow-[0_5px_0_rgba(74,44,26,0.6)]"
            >
              <p role="status" className="animate-pulse px-4 text-center text-sm font-bold text-white/80">
                街燈亮起，載入緊你嘅檔案…
              </p>
            </div>
            <div data-title-controls className="shrink-0">
              <button
                type="button"
                disabled
                aria-label="開始序章，第一晚，載入緊檔案"
                className="btn-neon pulse-glow clip-corner min-h-14 w-full px-4 text-xl"
              >
                開始序章 — 第一晚
              </button>
              <div aria-hidden className="mt-2.5 flex flex-wrap justify-center gap-1.5 [@media(max-height:560px)]:hidden">
                {["黑貓主角", "3D 開放街道", "意圖預告戰鬥", "推理抉擇"].map((t) => (
                  <span key={t} className="glass rounded-md px-2 py-1 text-[11px] font-black tracking-wider text-cyan-100/70">{t}</span>
                ))}
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (!game || !stats) {
    return (
      <CreateCharacter
        notice={notice}
        onCreate={(name, classId) => {
          // 新角色由零開始：清晒舊暫態同舊世代待送存檔先入遊戲
          resetTransientState();
          clearLocalSlots();
          setNotice("");
          setGame(newGame(name, classId));
          setTab("world");
        }}
      />
    );
  }

  const cls = CLASSES.find((c) => c.id === game.classId) ?? CLASSES[0]!;
  const unlocked = (loc: LocationDef) => {
    if (game.cleared[loc.id]) return true;
    const idx = LOCATIONS.findIndex((l) => l.id === loc.id);
    if (idx <= 0) return true;
    const prev = LOCATIONS[idx - 1];
    return prev ? Boolean(game.cleared[prev.id]) : false;
  };
  const allCleared = LOCATIONS.every((l) => game.cleared[l.id]);

  const currentGame: GameState = game;
  // 第一案垂直切片操作：五段次序鎖定（調查位逐個 → 靈視逐次 →
  // 二選一，揀咗唔可以改）。每步完成即時派獎勵（經驗＋夜巡幣，
  // guard 防連撳重派）＋專屬音效＋toast 講明下一步，線索、選擇、
  // 後果、獎勵形成閉環，唔使等結案先知做啱咗。
  function toggleSound() {
    unlockAmbient();
    setGame((g) => (g ? { ...g, soundOn: !g.soundOn } : g));
  }
  function recordFirstCaseSpot(spotId: string): ActionResult<GameState> {
    const spot = FIRST_CASE_SLICE.spots.find((x) => x.id === spotId);
    const nextSpot = FIRST_CASE_SLICE.spots.find(
      (x) => !currentGame.firstCaseSlice.spots.includes(x.id),
    );
    if (
      !spot ||
      currentGame.cleared[FIRST_CASE_SLICE.caseId] ||
      nextSpot?.id !== spotId ||
      firstCaseGuard.current.has(`spot:${spotId}`)
    )
      return actionRejected("already-done", "呢條線索已經記錄咗，獎勵唔會重派。");
    firstCaseGuard.current.add(`spot:${spotId}`);
    const granted = grantAction(
      currentGame,
      spot.reward.xp,
      spot.reward.coins,
      `線索入袋：${spot.clueTitle}`,
    );
    const next: GameState = {
      ...granted.data,
      prologueSeen: true,
      firstCaseSlice: {
        ...granted.data.firstCaseSlice,
        spots: [...granted.data.firstCaseSlice.spots, spotId],
      },
    };
    setGame(next);
    playFirstCaseCue("clue", currentGame.soundOn);
    showToast(
      `線索 ${next.firstCaseSlice.spots.length}/3 入袋 · ${actionEffectsText(granted.effects)} — 下一步：${next.firstCaseSlice.spots.length < 3 ? `查線索 ${next.firstCaseSlice.spots.length + 1}/3` : "開靈視"}`,
    );
    return { ...granted, data: next };
  }
  function useFirstCaseSpirit(spiritId: string): ActionResult<GameState> {
    const spirit = FIRST_CASE_SLICE.spirit.find((x) => x.id === spiritId);
    const nextSpirit = FIRST_CASE_SLICE.spirit.find(
      (x) => !currentGame.firstCaseSlice.spirit.includes(x.id),
    );
    if (
      !spirit ||
      currentGame.cleared[FIRST_CASE_SLICE.caseId] ||
      currentGame.firstCaseSlice.spots.length !== FIRST_CASE_SLICE.spots.length ||
      nextSpirit?.id !== spiritId ||
      firstCaseGuard.current.has(`spirit:${spiritId}`)
    )
      return actionRejected("locked", "靈視要跟次序開：先查齊 3 個調查位，再逐次開靈視。");
    firstCaseGuard.current.add(`spirit:${spiritId}`);
    const granted = grantAction(
      currentGame,
      spirit.reward.xp,
      spirit.reward.coins,
      `${spirit.label}完成`,
    );
    const next: GameState = {
      ...granted.data,
      firstCaseSlice: {
        ...granted.data.firstCaseSlice,
        spirit: [...granted.data.firstCaseSlice.spirit, spiritId],
      },
    };
    setGame(next);
    playFirstCaseCue("spirit", currentGame.soundOn);
    showToast(
      `${spirit.label}完成 · ${actionEffectsText(granted.effects)} — 下一步：${next.firstCaseSlice.spirit.length < 2 ? "開靈視二" : "守／破禁忌二選一"}`,
    );
    return { ...granted, data: next };
  }
  function chooseFirstCase(choiceId: FirstCaseChoiceId) {
    const choice = FIRST_CASE_SLICE.choices.find((c) => c.id === choiceId);
    if (
      !choice ||
      currentGame.cleared[FIRST_CASE_SLICE.caseId] ||
      currentGame.firstCaseSlice.choice ||
      currentGame.firstCaseSlice.spots.length !== FIRST_CASE_SLICE.spots.length ||
      currentGame.firstCaseSlice.spirit.length !== FIRST_CASE_SLICE.spirit.length ||
      firstCaseGuard.current.has("choice")
    )
      return;
    firstCaseGuard.current.add("choice");
    const next: GameState = {
      ...currentGame,
      firstCaseSlice: { ...currentGame.firstCaseSlice, choice: choiceId },
    };
    setGame(next);
    playFirstCaseCue(choiceId === "guard-taboo" ? "guard" : "answer", currentGame.soundOn);
    showToast(
      `已揀「${choice.label}」· 結案真相再派${firstCaseRewardText(choice.clearReward.truth)} — 下一步：入案調查`,
    );
  }

  function startBattle(locIn: LocationDef, choiceSideOverride?: "private" | "trust", quick = false) {
    if (!game || !stats) return;
    answerGuard.current = ""; // 新一場答題防重重新計，唔好誤擋重打
    const revisit = !quick && game.cleared[locIn.id] === "truth";
    const revisitState: Battle["revisitState"] = revisit
      ? Math.random() < 0.5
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
    if (delayedNow.length > 0) {
      const ids = delayedNow.map((k) => k.id);
      setGame((g) =>
        g
          ? {
              ...g,
              coins: g.coins + delayedCoins,
              delayedApplied: [...new Set([...g.delayedApplied, ...ids])],
            }
          : g,
      );
    }
    const revealed =
      game.skills.includes("r4") ||
      game.classId === "patrol" ||
      Boolean(sliceChoice?.revealWeakness);
    const teaBuff = game.teaBuff;
    setBattleNonce((n) => n + 1);
    const retreats = game.retreatStreak[loc.id] ?? 0;
    if (teaBuff) setGame((g) => (g ? { ...g, teaBuff: false } : g));
    setBattle({
      loc,
      resentment: loc.resentment,
      truth: startTruth,
      courageLeft:
        stats.courage +
        (teaBuff ? 5 : 0) +
        (retreats >= 2 ? 4 : 0) -
        (keyChoiceSide === "trust" && choiceSideOverride && game.coins < 30 ? 3 : 0),
      turn: 1,
      revealed,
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
        ...(retreats >= 2
          ? [`連敗提示：你喺呢宗案撤退咗 ${retreats} 次，街坊打氣膽量 +4。線索唔會永久錯過——證詞支線之後做都得，調查連續失敗 3 次必揭線索。卡關撳分層提示，已經幫你開到第 2 層。`]
          : []),
        ...(revealed ? [`黑貓瞳孔一縮，你一眼睇穿：${loc.weaknessHint}`] : []),
        ...(game.skills.includes("r1") ? ["翻過舊報紙，入場真相 +8。"] : []),
      ],
      over: null,
      rewardText: "",
      drops: [],
      focus: (game.skills.includes("r8") ? 4 : 3) + (hasTalent(game, "t-startle") ? 1 : 0) + (sliceChoice?.focusBonus ?? 0),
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
      stealthCooldown: 0,
      stealthBonus: false,
    });
  }

  // 關鍵犧牲選擇：揀咗即刻入案承受後果，選擇寫入存檔全程追蹤，唔可以改
  function chooseKeyChoice(loc: LocationDef, side: "private" | "trust") {
    if (!game || !guardAction()) return;
    const kc = KEY_CHOICES.find((k) => k.locId === loc.id);
    if (!kc || game.keyChoices[kc.id]) return;
    const comp = COMPANIONS.find((c) => c.id === kc.companionId);
    setGame((g) =>
      g
        ? {
            ...g,
            coins: side === "trust" ? Math.max(0, g.coins - 30) : g.coins,
            keyChoices: { ...g.keyChoices, [kc.id]: side },
            evidence: [...new Set([...g.evidence, kc.id])],
            companionMemory: comp
              ? {
                  ...g.companionMemory,
                  [comp.id]:
                    side === "private"
                      ? `關鍵抉擇「${kc.title}」揀咗私心，推開咗${comp.name}自己去查`
                      : `關鍵抉擇「${kc.title}」揀咗信任，犧牲夜巡幣等${comp.name}陪行`,
                }
              : g.companionMemory,
          }
        : g,
    );
    setDialog(null);
    startBattle(loc, side);
  }

  function finishBattle(b: Battle, outcome: "truth" | "hard" | "retreat"): Battle {
    if (!game) return b;
    const firstClear = !game.cleared[b.loc.id];
    let rewardText = "";
    let delayedFinaleLog: string[] = [];
    let dropResults: DropResult[] = [];
    // 紙紮手機：結案夜巡幣 +10%（強化每級再 +2%）
    const phoneMult =
      isEquippedId(game.equippedSlots, "paper-phone")
        ? 1.1 + (game.equipLevels["paper-phone"] ?? 0) * 0.02
        : 1;
    // 奶茶增益喺開戰時已消耗，結算唔可以寫返 true
    let next: GameState = { ...game, battles: game.battles + 1, teaBuff: false };
    if (b.quick && outcome !== "retreat") {
      const archiveMult = game.classId === "reporter" ? 1.15 : 1; // 記者檔案獎勵加成 +15%
      const xpGain = Math.round((outcome === "truth" ? 24 : 18) * archiveMult * (hasTalent(game, "t-tea-network") ? 1.1 : 1));
      const coinGain = Math.round((outcome === "truth" ? 20 : 14) * archiveMult * phoneMult * (hasTalent(game, "t-tip-off") ? 1.1 : 1));
      const { state, leveled } = gainXp(next, xpGain);
      next = { ...state, coins: state.coins + coinGain };
      // 雜魚快戰掉落：細機率，唔出傳聞遺物；重複照樣轉強化／換幣
      if (Math.random() * 100 < quickDropChance(stats?.luck ?? 5)) {
        const applied = applyDrop(next, pickDropId({ allowLegendary: false, ownedIds: game.equipment, equipLevels: game.equipLevels }));
        next = applied.state;
        dropResults = [applied.result];
      }
      rewardText =
        `雜魚影打散！${archiveMult > 1 ? "記者檔案獎勵 +15%！" : ""}經驗 +${xpGain}、夜巡幣 +${coinGain}` +
        (dropResults.length ? `。${dropResults.map(dropResultText).join("；")}` : "") +
        (leveled ? `。升級！而家 Lv.${next.level}，技能點 +${leveled}。` : "。");
      if (dropResults.length)
        playDropCue(
          dropResults.some((d) => d.rarity === "legendary")
            ? "legendary"
            : dropResults.some((d) => d.rarity === "rare")
              ? "rare"
              : "common",
          game.soundOn,
        );
      setGame(next);
      return { ...b, log: [...b.log, "雜魚影散成一陣夜霧，街道回復平靜。"], over: outcome, rewardText, drops: dropResults };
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
      // 裝備掉落：首通必掉招牌裝備，仲有半機率額外擲多件；
      // 之後結案按掉落率擲池，連續冇掉落夠保底就必掉。
      // 稀有加成：真相結局／推理全對／異色／Boss／警戒越高，法器同遺物越易出。
      const rarityBonus =
        (outcome === "truth" ? 6 : 0) +
        (perfectDeduction ? 6 : 0) +
        (b.altNight ? 8 : 0) +
        (b.loc.boss ? 6 : 0) +
        b.alertPeak * 3;
      const dropChance = caseDropChance(stats?.luck ?? 5, {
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
        if (Math.random() * 100 < dropChance / 2) {
          dropIds.push(pickDropId({ signatureId: b.loc.dropId, rarityBonus, ownedIds: game.equipment, equipLevels: game.equipLevels }));
        }
      } else if (pityGuaranteed || Math.random() * 100 < dropChance) {
        dropIds.push(pickDropId({ signatureId: b.loc.dropId, rarityBonus, ownedIds: game.equipment, equipLevels: game.equipLevels }));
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
      if (dropResults.length)
        playDropCue(
          dropResults.some((d) => d.rarity === "legendary")
            ? "legendary"
            : dropResults.some((d) => d.rarity === "rare")
              ? "rare"
              : "common",
          game.soundOn,
        );
    }
    setGame(next);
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
      ...b,
      log: [...b.log, ...innerTruthLog, ...delayedFinaleLog, ...firstCaseEndingLog, ...secretLog],
      over: outcome,
      rewardText:
        sliceChoice && outcome === "retreat"
          ? `${sliceChoice.outcomeTitle}未兌現：撤退唔派結案獎勵，選擇保留，再入案打完先派。${rewardText}`
          : rewardText,
      drops: dropResults,
    };
  }

  // 半即時 ATB：怨靈行動條滿先出手，結算用返原本反擊邏輯——
  // 蓄力爆發打斷／掩體／配角守護、吸取膽量、遮蔽真相全部保留，
  // 只係出手時機由「玩家每招之後」變成「怨靈條滿嗰刻」，站位以嗰刻為準。
  function applyEnemyCounter(
    b: Battle,
    zone: BattleZone,
    kind: string,
    interrupted: boolean,
    sootheOk: boolean,
  ) {
    if (!game) return;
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
    let dmg = rand(range.normal[0], range.normal[1]);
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
        dmg = rand(range.burst[0], range.burst[1]);
        b.courageLeft -= dmg;
        b.log.push(`蓄力爆發冇打斷，成個場都震一震！膽量 −${dmg}。下次走入竹棚／電車站掩體，或者拉遠距離。`);
      }
    } else if (intent === "drain") {
      if (interrupted || sootheOk) {
        // 統一打斷規則：打斷招式阻止吸取，只受正常反擊，怨氣唔回復
        b.courageLeft -= dmg;
        b.log.push(`${loc.enemyName}想吸你膽量俾你打斷咗，只受正常反擊膽量 −${dmg}，怨氣冇回復。`);
      } else {
        dmg = rand(range.drain[0], range.drain[1]);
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

  function enemyStrike(zone: BattleZone) {
    if (!battle || battle.over || battle.pendingDeduction || battle.pendingNightRule || lock || !game || !stats) return;
    setLock(true);
    const b: Battle = { ...battle, log: [...battle.log] };
    applyEnemyCounter(b, zone, b.lastKind ?? "attack", b.enemyInterrupted, b.enemySootheOk);
    b.enemyInterrupted = false;
    b.enemySootheOk = false;
    b.lastKind = null;
    b.enemyIntent = intentFor(b.loc, b.turn, b.phase2);
    maybeFirstChoiceBeat(b, stats.courage);
    if (b.courageLeft <= 0) {
      b.courageLeft = 0;
      b.log.push("膽量見底，黑貓退返燈光之下。今晚唔得，聽晚再查。");
      setBattle(finishBattle(b, "retreat"));
      setLock(false);
      return;
    }
    setBattle(b);
    setTimeout(() => setLock(false), 320);
  }

  function battleAction(kind: "attack" | "investigate" | "soothe" | "special" | "flee" | "clue-skill" | "dodge" | "stealth" | "class-solution" | "night-rule" | "active", zoneIn?: BattleZone, activeId?: string) {
    // 撤退永遠退得（v0.9.1 固定撤退）：推理／規律定格期間都唔困住玩家，
    // 線索同選擇保留、唔扣嘢；其他招先受定格限制。
    if (!battle || battle.over || lock || !game || !stats) return;
    if (kind !== "flee" && (battle.pendingDeduction || battle.pendingNightRule)) return;
    // 統一行動結果：出唔到招要講明原因入 log，唔靜靜雞冇反應。
    const rejectBattle = (
      code: "already-done" | "locked" | "not-enough" | "cooldown" | "invalid",
      message: string,
    ) => {
      const rejected = actionRejected(code, message);
      setBattle({ ...battle, log: [...battle.log, rejected.message] });
      setLock(false);
    };
    if ((kind === "investigate" || kind === "soothe") && battle.focus <= 0) {
      rejectBattle("not-enough", "專注唔夠：調查／安撫要 1 專注，先攻擊回復專注再試。");
      return;
    }
    if (kind === "night-rule" && battle.nightRuleUsed) {
      rejectBattle("already-done", "夜間規律今場已經推理過，唔可以重複用。");
      return;
    }
    if (kind === "special" && battle.specialLeft <= 0) {
      rejectBattle("already-done", "職業專屬技今場已經用晒，換其他招啦。");
      return;
    }
    if (kind === "active") {
      const act = SKILLS.find((sk) => sk.id === activeId && sk.tag === "主動");
      if (!act || !game.skills.includes(act.id) || !game.activeSlots.includes(act.id)) {
        rejectBattle("locked", "呢招主動技未入配裝槽，去成長頁技能配裝入槽先用得。");
        return;
      }
      if (battle.activesUsed.includes(act.id)) {
        rejectBattle("already-done", `主動技「${act.name}」今場已經用過，每場只可以用一次。`);
        return;
      }
    }
    if (kind === "dodge" && battle.dodgeCooldown > 0) {
      rejectBattle("cooldown", `閃避冷卻緊（剩 ${battle.dodgeCooldown} 循環），等一等先再閃。`);
      return;
    }
    if (kind === "dodge" && battle.focus <= 0) {
      rejectBattle("not-enough", "專注唔夠：閃避要 1 專注，先攻擊回復專注。");
      return;
    }
    if (kind === "stealth" && battle.stealthCooldown > 0) {
      rejectBattle("cooldown", `屏息潛行冷卻緊（剩 ${battle.stealthCooldown} 循環），怪事仲記得你陣味，等一等。`);
      return;
    }
    if (kind === "stealth" && battle.focus <= 0) {
      rejectBattle("not-enough", "專注唔夠：屏息潛行要 1 專注，先攻擊回復專注。");
      return;
    }
    if (kind === "clue-skill" && battle.cluesRevealed < 2) {
      rejectBattle("locked", "線索必殺未解鎖：先調查揭露 2 條線索。");
      return;
    }
    if (kind === "clue-skill" && battle.clueSkillCooldown > 0) {
      rejectBattle("cooldown", `線索必殺冷卻緊（剩 ${battle.clueSkillCooldown} 回合）。`);
      return;
    }
    if (kind === "class-solution" && battle.classSolutionUsed) {
      rejectBattle("already-done", "職業解法今場已經用過，每場只可以用一次。");
      return;
    }
    setLock(true);
    const b: Battle = { ...battle, log: [...battle.log] };
    const loc = b.loc;
    const truthGoal = battle?.quick ? 40 : game.skills.includes("m4") ? 80 : 100;
    const intent = b.enemyIntent; // ATB：今次蓄力意圖固定，怨靈出手後先轉下一個
    const adaptThreshold = loc.ruleId === "maze" ? 1 : 2;
    const adapt = b.streakKind === kind && b.streak >= adaptThreshold ? 0.5 : 1;
    const weakActive = b.revealed && b.guardTurns === 0;
    let skipCounter = false;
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
        setLock(false);
        return;
      }
      b.nightRuleUsed = true;
      b.pendingNightRule = true;
      b.log.push(`黑貓豎起耳仔，諗起香港夜間規律「${loc.nightRule.title}」：${loc.nightRule.rhythm}`);
      setBattle(b);
      setLock(false);
      return;
    }
    if (kind === "flee") {
      b.log.push("黑貓尾巴一捲，你決定今晚到此為止，退返燈光之下。");
      setBattle(finishBattle(b, "retreat"));
      setLock(false);
      return;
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
      let dmg = Math.max(1, rand(9, 15) + (game.skills.includes("p9") ? 4 : 0) + (hasTalent(game, "t-no-retreat") ? 6 : 0) + (hasTalent(game, "t-truth-instinct") ? -4 : 0) + (isEquippedId(game.equippedSlots, "torch") ? 3 + (game.equipLevels["torch"] ?? 0) * 2 : 0) + (isEquippedId(game.equippedSlots, "neon-lamp") ? 5 + (game.equipLevels["neon-lamp"] ?? 0) * 2 : 0));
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
      b.log.push(`${notes.join("；")}。怨氣 −${dmg}。`);
      b.resentment = Math.max(0, b.resentment - dmg);
      b.truth = clamp100(b.truth + 3 + (game.skills.includes("r9") ? 3 : 0));
    } else if (kind === "investigate") {
      b.focus -= 1;
      const stealthObs = b.stealthBonus;
      b.stealthBonus = false;
      const chance = investigateChance(game, stats);
      if (Math.random() * 100 < chance) {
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
      if (Math.random() * 100 < chance) {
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
        setLock(false);
        return;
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
        setLock(false);
        return;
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
        setLock(false);
        return;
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
        setLock(false);
        return;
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
        setLock(false);
        return;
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

    if (kind === "class-solution") {
      if (b.classSolutionUsed) {
        setLock(false);
        return;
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

    if (kind === "dodge" || kind === "stealth" || kind === "special" || kind === "clue-skill" || kind === "class-solution") {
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
      const chainKinds = ["attack", "investigate", "soothe", "special", "active", "clue-skill", "class-solution"];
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
      setBattle(finishBattle(b, "truth"));
      setLock(false);
      return;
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
        setBattle(b);
        setLock(false);
        return;
      }
      b.log.push(loc.hardEnding);
      setBattle(finishBattle(b, "hard"));
      setLock(false);
      return;
    }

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
      setBattle(b);
      setLock(false);
      return;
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
      setBattle(finishBattle(b, "retreat"));
      setLock(false);
      return;
    }
    setBattle(b);
    setTimeout(() => setLock(false), 350);
  }

  function useHint() {
    if (!battle || battle.over || !game || !guardAction()) return;
    const b: Battle = { ...battle, log: [...battle.log] };
    b.log.push(layeredHint(b, game));
    b.hintLevel = Math.min(3, b.hintLevel + 1);
    setBattle(b);
  }

  function answerDeduction(choiceIdx: number) {
    if (!battle || !battle.pendingDeduction || battle.over || !game || !stats) return;
    const guardKey = `ded:${battle.loc.id}:${battle.turn}:${battle.deductionsDone}`;
    if (answerGuard.current === guardKey) return;
    answerGuard.current = guardKey;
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
    const truthGoal = battle?.quick ? 40 : game.skills.includes("m4") ? 80 : 100;
    if (b.truth >= truthGoal) {
      b.log.push(b.loc.truthEnding);
      setBattle(finishBattle(b, "truth"));
      return;
    }
    if (b.finalQuestion && b.resentment <= 0) {
      // 最後答題答完、真相未滿：照硬贏結案，唔再拖
      b.log.push("最後答題答完，真相未儲滿——怪事怨氣已散，今宗照硬贏結案，檔案留返重訪再追。");
      b.log.push(b.loc.hardEnding);
      setBattle(finishBattle(b, "hard"));
      return;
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
      setBattle(finishBattle(b, "retreat"));
      return;
    }
    setBattle(b);
  }

  function answerNightRule(choiceIdx: number) {
    if (!battle || !battle.pendingNightRule || battle.over || !game || !stats) return;
    const guardKey = `night:${battle.loc.id}:${battle.turn}`;
    if (answerGuard.current === guardKey) return;
    answerGuard.current = guardKey;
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
    const truthGoal = battle?.quick ? 40 : game.skills.includes("m4") ? 80 : 100;
    if (b.truth >= truthGoal) {
      b.log.push(b.loc.truthEnding);
      setBattle(finishBattle(b, "truth"));
      return;
    }
    setBattle(b);
  }

  const today = hkToday();
  const dailyDone = game.daily.date === today && game.daily.done;
  const dailyEvent =
    DAILY_EVENTS[
      [...today].reduce((a, ch) => a + ch.charCodeAt(0), 0) % DAILY_EVENTS.length
    ] ?? DAILY_EVENTS[0]!;

  function doDaily(choiceIdx: number) {
    if (dailyDone || !guardAction()) return;
    const choice = dailyEvent.choices[choiceIdx];
    if (!choice) return;
    const mult = game!.skills.includes("p4") ? 1.5 : 1;
    const xpGain = Math.round(choice.xp * mult);
    const coinGain = Math.round(choice.coins * mult);
    const yesterday = new Date(`${today}T00:00:00`);
    yesterday.setDate(yesterday.getDate() - 1);
    const yStr = yesterday.toISOString().slice(0, 10);
    const streak = game!.daily.lastDate === yStr ? game!.daily.streak + 1 : 1;
    const result = grantAction(game!, xpGain, coinGain, choice.outcome, [
      `連續夜巡 ${streak} 晚`,
    ]);
    setGame({
      ...result.data,
      daily: { date: today, done: true, streak, lastDate: today },
    });
    setNotice(actionResultText(result));
  }

  // ---------- 尾班車循環（異常循環參考） ----------
  const loopClearedToday =
    game.loopPatrol.date === today && game.loopPatrol.cleared;
  function startLoop() {
    loopGuard.current = null;
    setLoopRun({
      round: makeLoopRound(Math.random, null),
      streak: 0,
      feedback: "記住正常月台係點：有細節唔同就回頭，全部正常就照行。連續啱 7 次出到循環。",
      done: false,
    });
  }
  function chooseLoop(choice: "forward" | "back") {
    if (!loopRun || loopRun.done) return;
    if (loopGuard.current === loopRun.round) return; // 同一回合連撳唔重複結算
    loopGuard.current = loopRun.round;
    const { round, streak } = loopRun;
    if (!loopChoiceCorrect(round, choice)) {
      const tell = round.anomalyId
        ? (LOOP_DETAILS.find((d) => d.id === round.anomalyId)?.tell ?? "")
        : "今回合全部細節正常，照行就得，唔使回頭。";
      setLoopRun({
        round: makeLoopRound(Math.random, round.anomalyId),
        streak: 0,
        feedback: `判斷錯咗，循環重置。${tell}唔罰，記住呢個位再嚟。`,
        done: false,
      });
      // 最佳連續入存檔（唔派獎，純記錄）
      if (streak > game!.loopPatrol.best) {
        setGame((g) =>
          g ? { ...g, loopPatrol: { ...g.loopPatrol, best: streak } } : g,
        );
      }
      return;
    }
    const nextStreak = streak + 1;
    if (nextStreak >= LOOP_CLEAR_STREAK) {
      const firstToday = !loopClearedToday;
      const xpGain = firstToday ? 60 + game!.level * 6 : 0;
      const coinGain = firstToday ? 40 + game!.level * 4 : 0;
      const result = grantAction(
        game!,
        xpGain,
        coinGain,
        firstToday
          ? "出到循環喇！第七下嗰格依然留空，你冇應、冇追，月台回復正常。觀察力就係夜巡嘅基本功。"
          : "又出到循環。今晚獎勵已經攞過，呢輪當練習——手感保持得好好。",
      );
      setGame({
        ...result.data,
        loopPatrol: {
          date: today,
          cleared: true,
          best: LOOP_CLEAR_STREAK,
          clears: game!.loopPatrol.clears + (firstToday ? 1 : 0),
        },
      });
      setNotice(actionResultText(result));
      setLoopRun({ round, streak: nextStreak, feedback: result.message, done: true });
      return;
    }
    setLoopRun({
      round: makeLoopRound(Math.random, round.anomalyId),
      streak: nextStreak,
      feedback: round.hasAnomaly
        ? `啱！你回頭避開咗異常（${LOOP_DETAILS.find((d) => d.id === round.anomalyId)?.tell ?? ""}）連續 ${nextStreak}/${LOOP_CLEAR_STREAK}。`
        : `啱！全部正常，照行。連續 ${nextStreak}/${LOOP_CLEAR_STREAK}。`,
      done: false,
    });
  }

  // ---------- 線索連線板（貓偵探參考） ----------
  function toggleBoardClue(locId: string, clueIdx: number) {
    const loc = LOCATIONS.find((l) => l.id === locId);
    if (!loc || !game!.cleared[locId]) return;
    if (boardLocId !== locId) {
      setBoardLocId(locId);
      setBoardSel([clueIdx]);
      setBoardMsg("揀多一條線索，睇下連唔連得埋。");
      return;
    }
    if (boardSel.includes(clueIdx)) {
      setBoardSel(boardSel.filter((i) => i !== clueIdx));
      setBoardMsg("");
      return;
    }
    if (boardSel.length === 0) {
      setBoardSel([clueIdx]);
      setBoardMsg("揀多一條線索，睇下連唔連得埋。");
      return;
    }
    const first = boardSel[0]!;
    const links = DEDUCTION_LINKS.filter((l) => l.locId === locId);
    const hit = matchClueLink(links.map((l) => l.clues), first, clueIdx);
    setBoardSel([]);
    if (hit < 0) {
      setBoardMsg("呢兩條線索未連得埋——唔罰，再諗下邊兩條講緊同一件事。");
      return;
    }
    const link = links[hit]!;
    if (game!.deductionLinks.includes(link.id)) {
      setBoardMsg(`「${link.title}」已經連過喇，紅線仲喺板上面。`);
      return;
    }
    if (boardGuard.current === link.id) return; // 連撳防重派同一條連線
    boardGuard.current = link.id;
    const result = grantAction(game!, link.xp, link.coins, `連線成立「${link.title}」：${link.insight}`);
    setGame({
      ...result.data,
      deductionLinks: [...result.data.deductionLinks, link.id],
    });
    setBoardMsg(actionResultText(result));
    setNotice(actionResultText(result));
  }

  // ---------- 主線 / 支線 ----------
  const mainLoc = LOCATIONS.find((l) => !game.cleared[l.id]) ?? null;
  const questAvailable = (q: SideQuestDef) =>
    !game.questsDone.includes(q.id) &&
    (!q.classId || q.classId === game.classId) &&
    (!q.requiresQuestId || game.questsDone.includes(q.requiresQuestId));
  // 第一案單一目標（試玩意見）：未結案之前街道只出當前一個目標——
  // 查線索嗰陣只有下一個調查位，查齊先出卷宗標記；支線／收集／
  // 異變／雜魚／據點／電車站／未解鎖案件全部收起，唔同第一案搶
  // 注意力。結案之後先一次過開放返成條街。
  const firstCaseActive = !game.cleared[FIRST_CASE_SLICE.caseId];
  // 主線 B「失物與回聲」第一章：第一案結案後開放，玩家自己接；
  // 失物同回聲不分先後，α 筆記選收唔擋。狀態由事實推算。
  const mbProgress = mainlineBProgress(game.mainlineB, !firstCaseActive);
  const mb2Progress = mainlineBCh2Progress(game.mainlineB, !firstCaseActive);
  const mbChapter = mainlineBCurrentChapter(game.mainlineB);
  const mbTarget = mainlineBNextTarget(game.mainlineB, !firstCaseActive, game.pos);
  const mbTracked = trackMainlineB && mbTarget !== null && !firstCaseActive;
  const markers: WorldMarker[] = [
    ...(firstCaseActive && firstCaseStageIndex(game) < 2
      ? []
      : LOCATIONS.filter((loc) => !firstCaseActive || loc.id === FIRST_CASE_SLICE.caseId).map((loc) => {
      const pos = CASE_POS[loc.id] ?? { x: 0, z: 0, label: loc.name };
      const isMain = mainLoc?.id === loc.id;
      const open = unlocked(loc);
      return {
        id: `case:${loc.id}`,
        x: pos.x,
        z: pos.z,
        color: !open ? "#5a6486" : isMain ? "#ffd23c" : "#3ec98f",
        label: !open
          ? `${pos.label}（未解鎖）`
          : loc.id === FIRST_CASE_SLICE.caseId && !game.cleared[loc.id]
            ? firstCaseStageIndex(game) < 2
              ? "彩虹站入口卷宗（先查線索）"
              : firstCaseStageIndex(game) === 2
                ? `開卷宗：靈視 ${game.firstCaseSlice.spirit.length}/2`
                : firstCaseStageIndex(game) === 3
                  ? "開卷宗：守／破禁忌二選一"
                  : "開卷宗：入案調查"
            : `調查：${loc.name}`,
        kind: (!open ? "locked" : isMain ? "main" : "side") as WorldMarker["kind"],
      };
      })),
    // 第一案五段節奏：街道同一時間只出下一個調查位嘅青色「查」符，
    // 查完先出下一個，唔俾三個位一齊搶注意力；導引光帶指住同一個位。
    ...(!game.cleared[FIRST_CASE_SLICE.caseId]
      ? FIRST_CASE_SLICE.spots.flatMap((spot, i) =>
          spot.id ===
          FIRST_CASE_SLICE.spots.find((s) => !game.firstCaseSlice.spots.includes(s.id))?.id
            ? [
                {
                  id: `firstcase:${spot.id}`,
                  x: spot.x,
                  z: spot.z,
                  color: "#2ee6d8",
                  label: `查線索 ${i + 1}/3：${spot.guideLabel}`,
                  kind: "investigate" as const,
                },
              ]
            : [],
        )
      : []),
    ...(firstCaseActive ? [] : SIDE_QUESTS.filter(questAvailable)).map((q) => {
      const comp = COMPANIONS.find((c) => c.questIds.includes(q.id));
      return {
        id: `quest:${q.id}`,
        x: q.pos.x,
        z: q.pos.z,
        color: comp
          ? "#ffb02e"
          : q.id.startsWith("sq-chain")
            ? "#c77dff"
            : isCoreQuest(q)
              ? "#ffd23c"
              : "#2ec4d8",
        label: comp
          ? `常駐街坊${comp.name}：${q.markerLabel}`
          : isCoreQuest(q)
            ? `回扣支線：${q.markerLabel}`
            : q.markerLabel,
        kind: "side" as const,
      };
    }),
    ...(firstCaseActive ? [] : [{
      id: "hub:cafe",
      x: 8.5,
      z: 22,
      color: "#3ec98f",
      label: "深夜茶餐廳（據點）",
      kind: "side" as const,
    }]),
    ...(firstCaseActive ? [] : ANOMALIES.filter((a) => !game.anomaliesDone.includes(a.id))).map((a) => ({
      id: `anomaly:${a.id}`,
      x: a.x,
      z: a.z,
      color: "#c77dff",
      label: a.label,
      kind: "anomaly" as const,
    })),
    ...(firstCaseActive ? [] : COLLECTIBLES.filter(
      (c) =>
        !game.collected.includes(c.id) &&
        !game.questsDone.includes(c.questId),
    ).map((c) => ({
      id: `collect:${c.id}`,
      x: c.x,
      z: c.z,
      color: c.questId === "sq-shards" ? "#f2506e" : "#ffd23c",
      label: c.label,
      kind: "collect" as const,
    }))),
    // 夜巡筆記碎片（α）：第一案結案後開放，薄荷色紙頁標記散佈
    // 街道同貓道；拾起即讀，入圖鑑重溫，集齊拼返完整筆記。
    ...(firstCaseActive ? [] : NOTE_FRAGMENTS.filter(
      (n) => !game.noteFragments.includes(n.id),
    ).map((n) => ({
      id: `note:${n.id}`,
      x: n.x,
      z: n.z,
      color: "#7fe0c3",
      label: `拾起夜巡筆記碎片 · ${n.title}`,
      kind: "collect" as const,
    }))),
    // 主線 B「失物與回聲」：招領板第一案結案後常駐（玩家自己
    // 接，唔自動搶追蹤）；第一章失物／回聲、第二章三條線索
    // 都係接咗先出、不分先後；兩章都完成先收起，唔留幽靈標記。
    ...(firstCaseActive || mb2Progress.state === "completed"
      ? []
      : [
          {
            id: "mainlineb:board",
            x: MAINLINE_B_CH1.board.x,
            z: MAINLINE_B_CH1.board.z,
            color: "#ffd23c",
            label:
              mbChapter === 2
                ? mb2Progress.state === "ready-to-decide"
                  ? "返招領板：寫名定留白（主線 B 第二章）"
                  : mb2Progress.accepted
                    ? `失物招領板（主線 B 第二章 ${mb2Progress.cluesDone}/3）`
                    : "失物招領板：主線 B 第二章「未寫名嘅失物」"
                : mbProgress.state === "ready-to-return"
                  ? "返失物招領板交還銅鎖匙（主線 B）"
                  : mbProgress.accepted
                    ? "失物招領板（主線 B 進行中）"
                    : "失物招領板：主線 B「失物與回聲」",
            kind: "main" as const,
          },
          ...(mbChapter === 1 && mbProgress.accepted && !mbProgress.hasLost
            ? [
                {
                  id: "mainlineb:lost",
                  x: MAINLINE_B_CH1.lost.x,
                  z: MAINLINE_B_CH1.lost.z,
                  color: "#ffb02e",
                  label: MAINLINE_B_CH1.lost.label,
                  kind: "main" as const,
                },
              ]
            : []),
          ...(mbChapter === 1 && mbProgress.accepted && !mbProgress.hasEcho
            ? [
                {
                  id: "mainlineb:echo",
                  x: MAINLINE_B_CH1.echo.x,
                  z: MAINLINE_B_CH1.echo.z,
                  color: "#2ec4d8",
                  label: MAINLINE_B_CH1.echo.label,
                  kind: "main" as const,
                },
              ]
            : []),
          ...(mbChapter === 2 && mb2Progress.accepted && !mb2Progress.hasTicket
            ? [
                {
                  id: "mainlineb:ticket",
                  x: MAINLINE_B_CH2.ticket.x,
                  z: MAINLINE_B_CH2.ticket.z,
                  color: "#ffb02e",
                  label: MAINLINE_B_CH2.ticket.label,
                  kind: "main" as const,
                },
              ]
            : []),
          ...(mbChapter === 2 && mb2Progress.accepted && !mb2Progress.hasAnnouncement
            ? [
                {
                  id: "mainlineb:announcement",
                  x: MAINLINE_B_CH2.announcement.x,
                  z: MAINLINE_B_CH2.announcement.z,
                  color: "#2ec4d8",
                  label: MAINLINE_B_CH2.announcement.label,
                  kind: "main" as const,
                },
              ]
            : []),
          ...(mbChapter === 2 && mb2Progress.accepted && !mb2Progress.hasWitness
            ? [
                {
                  id: "mainlineb:witness",
                  x: MAINLINE_B_CH2.witness.x,
                  z: MAINLINE_B_CH2.witness.z,
                  color: "#3ec98f",
                  label: MAINLINE_B_CH2.witness.label,
                  kind: "main" as const,
                },
              ]
            : []),
        ]),
    // 支線完成場景痕跡：做完嘅支線位置留低小燈 + 貓爪印環，返去睇得返，唔係做完就消失
    ...(firstCaseActive ? [] : SIDE_QUESTS.filter((q) => game.questsDone.includes(q.id))).map((q) => ({
      id: `trace:${q.id}`,
      x: q.pos.x,
      z: q.pos.z,
      color: "#ffb02e",
      label: `場景痕跡：${q.title}`,
      kind: "trace" as const,
    })),
    // 雜魚影企行車線邊，唔企路軌上面，亦唔同泊車位重疊。
    ...(firstCaseActive ? [] : [
      { id: "quick:1", x: -4.3, z: 2 },
      { id: "quick:2", x: -4.5, z: -16 },
      { id: "quick:3", x: 4.3, z: 36 },
    ].map((q) => ({
      id: q.id,
      x: q.x,
      z: q.z,
      color: "#9a6ae0",
      label: "雜魚影（15-30 秒快戰）",
      kind: "anomaly" as const,
    }))),
    ...(firstCaseActive ? [] : [{
      // 電車站牌企行人路邊，唔企出馬路／路軌範圍。
      id: "tram:stop",
      x: 6.1,
      z: 12,
      color: "#00d5e8",
      label: `電車站牌（時間表：${TRAM_PHASE_LABEL[tramPhase]}）`,
      kind: "tram" as const,
    }]),
  ];

  function interact(markerId: string) {
    if (markerId.startsWith("quick:")) {
      // 雜魚戰跟當前主線地區（試玩：喺灣仔打雜魚，背景寫彩虹邨隧道）；
      // 場景用街道版，唔入月台佈景。
      const base = LOCATIONS.find((l) => !game!.cleared[l.id]) ?? LOCATIONS[LOCATIONS.length - 1];
      if (base) startBattle(base, undefined, true);
      return;
    }
    if (markerId.startsWith("firstcase:")) {
      const spot = FIRST_CASE_SLICE.spots.find((x) => x.id === markerId.slice(10));
      if (!spot || game!.cleared[FIRST_CASE_SLICE.caseId]) return;
      const already = game!.firstCaseSlice.spots.includes(spot.id);
      const granted = already ? null : recordFirstCaseSpot(spot.id);
      const grantedOk = granted?.ok ? granted : null;
      const doneCount = game!.firstCaseSlice.spots.length + (grantedOk ? 1 : 0);
      const nextState: GameState = grantedOk
        ? grantedOk.data
        : game!;
      const next = firstCaseNextStep(nextState);
      setDialog({
        title: `${spot.clueTitle}（線索 ${doneCount}/3）`,
        body:
          `${spot.action}。${spot.clue}` +
          (grantedOk
            ? `【即時獎勵】${actionEffectsText(grantedOk.effects)}，已入袋。`
            : "【已記錄】呢條線索之前查過，獎勵已經派咗，唔會重派。") +
          `【下一步】${next.action}。`,
        actionLabel: doneCount >= FIRST_CASE_SLICE.spots.length
          ? "跟橙金帶返入口開靈視"
          : `跟橙金帶去下一個調查位（${doneCount + 1}/3）`,
      });
      return;
    }
    if (markerId.startsWith("anomaly:")) {
      const a = ANOMALIES.find((x) => x.id === markerId.slice(8));
      if (!a || game!.anomaliesDone.includes(a.id)) return;
      const result = grantAction(
        game!,
        a.xp + (game!.skills.includes("p12") ? 6 : 0),
        a.coins + (game!.skills.includes("r11") ? 5 : 0),
        a.body,
      );
      setGame({
        ...result.data,
        anomaliesDone: [...result.data.anomaliesDone, a.id],
      });
      setDialog({ title: a.title, body: actionResultText(result) });
      return;
    }
    if (markerId.startsWith("case:")) {
      const loc = LOCATIONS.find((l) => l.id === markerId.slice(5));
      if (!loc) return;
      if (!unlocked(loc)) {
        setDialog({
          title: loc.name,
          body: "呢宗案件未解鎖。先完成上一宗主線案件，街道深處嘅傳聞先會浮現。跟住金色標記行啦。",
        });
        return;
      }
      // 教學第三步做啱咗（撳查入卷宗）就自動完成引導，唔使再撳出發。
      if (!game!.prologueSeen) setGame({ ...game!, prologueSeen: true });
      setDialog({
        title: `案件卷宗：${loc.name}`,
        body: loc.rumor,
        caseLoc: loc,
      });
      return;
    }
    if (markerId === "hub:cafe") {
      setDialog({
        title: "深夜茶餐廳 — 夜巡據點",
        body: `阿昌見到黑貓入嚟，已經斟好奶茶。「${game!.name}，今晚查到邊？案件牆上面貼滿街坊傳聞，飲杯奶茶，下一場膽量 +5。」${game!.companionMemory["achang"] ? `佢仲記得你之前嘅選擇（「${game!.companionMemory["achang"]}」），笑住話：「黑貓做事，我放心。」` : "阿昌係常駐街坊，你嘅選擇佢會記住，之後主案會提起返。"}你而家有夜巡幣 ${game!.coins}${game!.teaBuff ? "，奶茶效果已經生效緊" : ""}。`,
        hub: true,
      });
      return;
    }
    if (markerId.startsWith("note:")) {
      const frag = NOTE_FRAGMENTS.find((n) => n.id === markerId.slice(5));
      if (!frag || game!.noteFragments.includes(frag.id)) return;
      const noteFragments = [...game!.noteFragments, frag.id];
      const complete = noteFragments.length >= NOTE_FRAGMENTS.length;
      // 每頁小獎勵；集齊拼返完整筆記再派一次大獎勵，唔重複刷
      const result = grantAction(
        game!,
        complete ? 94 : 14,
        complete ? 60 : 0,
        frag.body,
      );
      setGame({ ...result.data, noteFragments });
      setDialog({
        title: `夜巡筆記碎片 ${noteFragments.length}/${NOTE_FRAGMENTS.length} — ${frag.title}`,
        body:
          `${frag.body}【已入圖鑑】呢頁筆記記低咗，去圖鑑「夜巡筆記碎片」隨時重溫。` +
          (complete
            ? `【拼合完成】八頁碎片拼返一本完整筆記，係前任夜巡黑貓留低嘅。最後一頁下面，一行新字慢慢浮現：「失物與回聲，下一章由你寫。」主線 B 第一章已經喺失物招領板等緊你（深夜茶餐廳以北），去「任務」頁可以追蹤。${actionEffectsText(result.effects)}，已入袋。`
            : `仲差 ${NOTE_FRAGMENTS.length - noteFragments.length} 頁，散喺街道同貓道上面，薄荷色紙頁標記就係。${actionEffectsText(result.effects)}。`),
        actionLabel: complete ? "收好完整筆記，繼續夜巡" : "收好呢頁，繼續搵碎片",
      });
      return;
    }
    if (markerId.startsWith("collect:")) {
      const item = COLLECTIBLES.find((c) => c.id === markerId.slice(8));
      if (!item || game!.collected.includes(item.id)) return;
      const quest = SIDE_QUESTS.find((q) => q.id === item.questId);
      const collected = [...game!.collected, item.id];
      const questItems = COLLECTIBLES.filter((c) => c.questId === item.questId);
      const gotCount = questItems.filter((c) => collected.includes(c.id)).length;
      const need = quest?.collectNeed ?? questItems.length;
      if (quest && gotCount >= need && !game!.questsDone.includes(quest.id)) {
        const r = quest.collectReward ?? { xp: 50, coins: 30 };
        const result = grantAction(game!, r.xp, r.coins, `支線完成：${quest.title}`);
        const base: GameState = {
          ...result.data,
          collected,
          questsDone: [...result.data.questsDone, quest.id],
        };
        const applied = r.equipmentId ? applyDrop(base, r.equipmentId) : null;
        if (applied) playDropCue(applied.result.rarity, game!.soundOn);
        setGame(applied ? applied.state : base);
        setDialog({
          title: `支線完成：${quest.title}`,
          body:
            (quest.id === "sq-shards"
              ? "6 塊霓虹碎片拼返一塊完整招牌，寫住「夜巡」兩個字，掛返喺茶餐廳門口。成條街都亮咗。"
              : "平安符全部貼返原位，街道好似靜咗少少。街坊留低咗謝禮俾你。") +
            `${actionEffectsText(result.effects)}${applied ? `。${dropResultText(applied.result)}` : ""}。場景痕跡已留低喺委託位置，返去睇得返。`,
        });
      } else {
        setGame({ ...game!, collected });
        showToast(`拾起${item.questId === "sq-shards" ? "霓虹碎片" : "平安符"}（${gotCount}/${need}）— 繼續喺街道同貓道搵`);
      }
      return;
    }
    if (markerId.startsWith("trace:")) {
      const q = SIDE_QUESTS.find((x) => x.id === markerId.slice(6));
      if (!q) return;
      setDialog({
        title: `場景痕跡 — ${q.title}`,
        body: `呢度留低咗你幫過街坊嘅痕跡：盞小燈仲亮住，地面有黑貓爪印環。${q.giver}嗰陣嘅事，成條街都記得。${q.echoNote ? `回扣主線：${q.echoNote}。` : "街坊小委託，順手做完，痕跡留低俾之後嘅夜巡者睇。"}`,
      });
      return;
    }
    if (markerId === "tram:stop") {
      const branch = TRAM_BRANCHES[tramPhase];
      const doneToday = game!.tramBranches.includes(`${hkToday()}:${tramPhase}`);
      setDialog({
        title: `電車站牌 — 時間表分支（${TRAM_PHASE_LABEL[tramPhase]}）`,
        body: `${branch.desc}電車 46 秒一班，邊個階段嚟站牌，分支就唔同；每個階段每日只結算一次${doneToday ? "（呢個階段今日已經做過，再揀只會重溫，冇獎勵）" : ""}。`,
        tramPhase,
      });
      return;
    }
    if (markerId === "mainlineb:board") {
      const p = mainlineBProgress(game!.mainlineB, !firstCaseActive);
      const p2 = mainlineBCh2Progress(game!.mainlineB, !firstCaseActive);
      if (p.state === "locked" || p2.state === "completed") return;
      if (mainlineBCurrentChapter(game!.mainlineB) === 2) {
        setDialog({
          title: MAINLINE_B_CH2.title,
          body:
            p2.state === "ready-to-decide"
              ? "三條線索拼埋一齊：尾班車票冇寫站名，因為主人每晚都喺唔同站落車搵嘢；廣播多咗嗰站，係佢心入面嗰個站；牆腳舊爪印，係前任夜巡貓留低嘅——佢嗰陣冇幫呢件失物寫名。而家到你揀：寫低個名，等佢有個稱呼；定留白，等佢自己開口講。兩樣都唔會錯，唔會鎖死之後嘅路。"
              : p2.accepted
                ? `未寫名嘅啟事仲喺度，上面得一個空格。${mainlineBNextStepText(game!.mainlineB, !firstCaseActive)}`
                : "銅鎖匙嗰張啟事下面，多咗一張新嘅：成張紙得一個空格，冇寫失物係乜，冇寫主人係邊個。空格下面一行細字：「我唔記得自己叫乜。邊個執到我，唔好幫我作名住——先聽我講完。」字跡同第一章嗰張，一模一樣。",
          mainlineBBoard: true,
        });
        return;
      }
      const alphaNote =
        game!.noteFragments.length >= NOTE_FRAGMENTS.length
          ? "你拼齊嘅夜巡筆記入面，前任黑貓寫過：「每件失物都等緊一個人返嚟拎。」呢張啟事，正正就係嗰種失物。"
          : `夜巡筆記碎片（已拾 ${game!.noteFragments.length}/${NOTE_FRAGMENTS.length} 頁）係選收伏筆，唔集齊都做得呢章，唔擋主線。`;
      setDialog({
        title: MAINLINE_B_CH1.title,
        body:
          p.state === "ready-to-return"
            ? `銅鎖匙喺你爪入面，街口嗰把重播嘅聲你都聽清楚咗：主人每晚返嚟嗌「鎖匙跌咗喺邊度呀」，嗌到把聲留低咗喺街口。而家兩樣齊晒，可以交還。${alphaNote}`
            : p.accepted
              ? `啟事仲喺度：一把銅鎖匙，匙柄刻住「返嚟」兩個字，冇日期，冇聯絡方法。${mainlineBNextStepText(game!.mainlineB, !firstCaseActive)}${alphaNote}`
              : `招領板上面貼住一張冇日期嘅啟事：「遺失銅鎖匙一把，匙柄刻住『返嚟』。每晚街口有人嗌我，嗌到我唔敢應。邊個執到，唔使俾返我住——先幫我記住，我等緊邊個。」字跡同夜巡筆記入面嗰隻爪，好似。${alphaNote}`,
        mainlineBBoard: true,
      });
      return;
    }
    if (markerId === "mainlineb:lost" || markerId === "mainlineb:echo") {
      const isLost = markerId === "mainlineb:lost";
      const fact: MainlineBFact = isLost ? "mb1-lost-key" : "mb1-echo-voice";
      const applied = applyMainlineBFact(game!.mainlineB, fact);
      if (!applied.added) return; // 已做過，獎勵唔重派
      const reward = isLost ? MAINLINE_B_CH1.rewards.lost : MAINLINE_B_CH1.rewards.echo;
      const result = grantAction(game!, reward.xp, reward.coins, isLost ? "攞到銅鎖匙" : "聽清街口回聲");
      const nextFacts = applied.facts;
      const p = mainlineBProgress(nextFacts, !firstCaseActive);
      setGame({ ...result.data, mainlineB: nextFacts });
      setDialog({
        title: isLost ? "失物 — 排水渠邊嘅銅鎖匙" : "回聲 — 街口重播嘅聲音",
        body:
          (isLost
            ? "排水渠邊，銅鎖匙俾一塊濕葉遮住一半，匙柄真係刻住「返嚟」。你用爪勾起佢嗰陣，鎖匙輕輕震咗一下，好似等咗好耐，終於有人記得佢跌喺邊。筆記第二頁寫過：失物跌喺邊度，嗰度就留低回聲。"
            : "街口冇人，但把聲準時重播：「鎖匙跌咗喺邊度呀——」嗌完，停三秒，又嗌。唔係求救，係一個人每晚返嚟搵嘢，搵到把聲自己留低咗。你企定聽完第三次，把聲細咗：佢知道有人聽緊。筆記第一頁寫過：聽到有人嗌，唔好即刻應，等三秒。") +
          `【即時獎勵】${actionEffectsText(result.effects)}，已入袋。【下一步】${mainlineBNextStepText(nextFacts, !firstCaseActive)}`,
        actionLabel:
          p.state === "ready-to-return"
            ? "兩樣齊晒，返招領板交還"
            : isLost
              ? "收好鎖匙，去聽街口回聲"
              : "記低把聲，去搵銅鎖匙",
      });
      return;
    }
    if (
      markerId === "mainlineb:ticket" ||
      markerId === "mainlineb:announcement" ||
      markerId === "mainlineb:witness"
    ) {
      const clue =
        markerId === "mainlineb:ticket"
          ? {
              fact: "mb2-ticket" as MainlineBFact,
              title: "失物 — 長櫈底嘅尾班車票",
              body: "長櫈底壓住一張尾班車票，站名嗰格係空嘅，日期嗰格都係空嘅，得票尾有一行細字：「唔好追尾燈。記低個名，聽晚去站牌等。」同筆記第五頁寫嘅一模一樣。你用爪勾起張票，票身暖暖地，好似啱啱有人坐過。",
            }
          : markerId === "mainlineb:announcement"
            ? {
                fact: "mb2-announcement" as MainlineBFact,
                title: "回聲 — 多咗一站嘅廣播",
                body: "霧入面冇車，但廣播準時響起：「下一站——」跟住停咗好耐，先細細聲補多個站名，係地圖上面冇嘅站。廣播完，霧入面有人輕輕講：「嗰度就係我落車嘅地方。」你冇應，企定聽完，霧散咗少少。",
              }
            : {
                fact: "mb2-witness" as MainlineBFact,
                title: "見證 — 牆腳嘅舊爪印",
                body: "牆腳有一排舊爪印，由招領板方向一路行到呢度，停喺一張褪色海報下面。海報寫住「失物招領」四個字，下面個空格俾雨淋到化晒。爪印旁邊刻咗一行字：「佢未講完，我唔寫名。——前任夜巡」原來唔寫名，係一種等法。",
              };
      const applied = applyMainlineBFact(game!.mainlineB, clue.fact);
      if (!applied.added) return; // 已查過，獎勵唔重派
      const reward = MAINLINE_B_CH2.rewards.clue;
      const result = grantAction(game!, reward.xp, reward.coins, clue.title);
      const p2 = mainlineBCh2Progress(applied.facts, !firstCaseActive);
      setGame({ ...result.data, mainlineB: applied.facts });
      setDialog({
        title: `${clue.title}（線索 ${p2.cluesDone}/3）`,
        body:
          clue.body +
          `【即時獎勵】${actionEffectsText(result.effects)}，已入袋。【下一步】${mainlineBNextStepText(applied.facts, !firstCaseActive)}`,
        actionLabel:
          p2.state === "ready-to-decide"
            ? "三條線索齊晒，返招領板二選一"
            : "記低線索，去查下一條",
      });
      return;
    }
    if (markerId.startsWith("quest:")) {
      const q = SIDE_QUESTS.find((x) => x.id === markerId.slice(6));
      if (!q) return;
      setDialog({ title: `支線：${q.title}`, body: q.dialogBody, quest: q });
    }
  }

  // 主線 B 招領板選擇：接任務／唔理住（延後唔懲罰）／交還。
  // 全部經 applyMainlineBFact 寫事實，冪等防重派；接咗先開追蹤，
  // 唔自動搶導航——追唔追蹤永遠係玩家自己揀。
  function chooseMainlineB(
    action:
      | "accept"
      | "defer"
      | "return"
      | "accept2"
      | "defer2"
      | "named"
      | "unnamed",
  ) {
    if (!guardAction()) return;
    if (action === "defer2") {
      const applied = applyMainlineBFact(game!.mainlineB, "mb2-deferred");
      if (applied.added) setGame({ ...game!, mainlineB: applied.facts });
      setDialog({
        title: MAINLINE_B_CH2.title,
        body: "你冇掂張空白啟事。未寫名嘅失物等得耐唔怕，最怕有人亂幫佢作名——而家至少有你記得個空格喺邊。隨時返嚟接第二章都得，唔會消失，唔扣任何嘢。",
        actionLabel: "繼續夜巡，遲啲再嚟",
      });
      return;
    }
    if (action === "accept2") {
      const applied = applyMainlineBFact(game!.mainlineB, "mb2-accepted");
      if (applied.added) setGame({ ...game!, mainlineB: applied.facts });
      setTrackMainlineB(true);
      setDialog({
        title: MAINLINE_B_CH2.title,
        body: `你喺空格下面留低一個爪印：呢件失物，有人聽緊。${mainlineBNextStepText(applied.facts, !firstCaseActive)}橙金帶而家跟主線 B 第二章行；想改返跟案件，去「任務」頁撳「改追蹤案件」就得。`,
        actionLabel: "跟橙金帶去查三條線索",
      });
      return;
    }
    if (action === "named" || action === "unnamed") {
      const p2 = mainlineBCh2Progress(game!.mainlineB, !firstCaseActive);
      if (p2.state !== "ready-to-decide") return;
      const fact: MainlineBFact =
        action === "named" ? "mb2-named" : "mb2-unnamed";
      const applied = applyMainlineBFact(game!.mainlineB, fact);
      if (!applied.added) return;
      const reward =
        action === "named"
          ? MAINLINE_B_CH2.rewards.named
          : MAINLINE_B_CH2.rewards.unnamed;
      const result = grantAction(
        game!,
        reward.xp,
        reward.coins,
        action === "named" ? "幫失物寫名" : "留白等失物自己講",
      );
      setGame({ ...result.data, mainlineB: applied.facts });
      setTrackMainlineB(false);
      setDialog({
        title: "主線 B · 第二章完成「未寫名嘅失物」",
        body:
          (action === "named"
            ? "你喺空格上面慢慢寫低：「等尾班車嘅人。」寫完嗰刻，遠處廣播響起，今次冇多一站，尾班車準時入站，車門開咗一陣，又閂返。招領板下面多咗一行字：「有名字，就有人叫得返我。多謝。」"
            : "你冇寫名，淨係喺空格下面留低爪印，寫咗一句：「我聽緊，你慢慢講。」嗰晚廣播多咗嗰站，站名比之前清楚咗少少，好似有人試緊開口。招領板下面多咗一行字：「唔作名，先係記得我。多謝你等。」") +
          `【章節獎勵】${actionEffectsText(result.effects)}，已入袋。呢個選擇只會記低，唔會鎖死之後嘅結局方向。橙金帶改返跟案件主線行。`,
        actionLabel: "收好爪印，繼續夜巡",
      });
      return;
    }
    if (action === "defer") {
      const applied = applyMainlineBFact(game!.mainlineB, "mb1-deferred");
      if (applied.added) setGame({ ...game!, mainlineB: applied.facts });
      setDialog({
        title: MAINLINE_B_CH1.title,
        body: "你冇撕走張啟事，淨係記低咗位置。失物等得耐唔怕，最怕冇人記得——而家至少有你記得。隨時返嚟接都得，唔會消失，唔扣任何嘢。",
        actionLabel: "繼續夜巡，遲啲再嚟",
      });
      return;
    }
    if (action === "accept") {
      const applied = applyMainlineBFact(game!.mainlineB, "mb1-accepted");
      if (applied.added) setGame({ ...game!, mainlineB: applied.facts });
      setTrackMainlineB(true);
      setDialog({
        title: MAINLINE_B_CH1.title,
        body: `你喺啟事下面留低一個爪印：呢件失物，有人跟緊。${mainlineBNextStepText(applied.facts, !firstCaseActive)}橙金帶而家跟主線 B 行；想改返跟案件，去「任務」頁撳「改追蹤案件」就得。`,
        actionLabel: "跟橙金帶去搵失物同回聲",
      });
      return;
    }
    // 交還：兩樣齊先入到呢度（掣只喺 ready-to-return 出），
    // 事實冪等保證獎勵只派一次。
    const p = mainlineBProgress(game!.mainlineB, !firstCaseActive);
    if (p.state !== "ready-to-return") return;
    const applied = applyMainlineBFact(game!.mainlineB, "mb1-returned");
    if (!applied.added) return;
    const reward = MAINLINE_B_CH1.rewards.returned;
    const result = grantAction(game!, reward.xp, reward.coins, "交還銅鎖匙");
    setGame({ ...result.data, mainlineB: applied.facts });
    setTrackMainlineB(false);
    setDialog({
      title: "主線 B · 第一章完成「失物與回聲」",
      body:
        "你將銅鎖匙掛返招領板，喺啟事下面寫低主人把聲等緊嘅說話：「我返嚟喇。」嗰晚街口冇再重播。主人冇出現，鎖匙第二朝唔見咗，板上面多咗一行新字：「多謝你記得。仲有一件失物，未寫名。」下面貼住一張新啟事，成張得一個空格——第二章，而家就可以接。" +
        `【章節獎勵】${actionEffectsText(result.effects)}，已入袋。橙金帶改返跟案件主線行。`,
      actionLabel: "收好爪印，繼續夜巡",
    });
  }

  function chooseQuest(choiceIdx: number) {
    if (!guardAction()) return;
    const q = dialog?.quest;
    const choice = q?.choices[choiceIdx];
    if (!q || !choice) return;
    if (q.type === "collect") {
      // 接委託：唔俾獎勵（防重複刷），收集齊先一次過結算；進度跨更保留
      if (!game!.acceptedQuests.includes(q.id)) {
        setGame({ ...game!, acceptedQuests: [...game!.acceptedQuests, q.id] });
      }
      const got = COLLECTIBLES.filter(
        (c) => c.questId === q.id && game!.collected.includes(c.id),
      ).length;
      setDialog({ title: q.title, body: `${choice.outcome}而家已收集 ${got}/${q.collectNeed ?? 5}。` });
      return;
    }
    const result = grantAction(game!, choice.xp, choice.coins, choice.outcome);
    const comp = COMPANIONS.find((c) => c.questIds.includes(q.id));
    const base: GameState = {
      ...result.data,
      questsDone: [...result.data.questsDone, q.id],
      companionMemory: comp
        ? { ...result.data.companionMemory, [comp.id]: choice.label }
        : result.data.companionMemory,
    };
    const applied = choice.equipmentId ? applyDrop(base, choice.equipmentId) : null;
    if (applied) playDropCue(applied.result.rarity, game!.soundOn);
    setGame(applied ? applied.state : base);
    setDialog({
      title: `支線完成：${q.title}`,
      body:
        `${choice.outcome}${comp ? ` ${comp.name}記住咗你嘅選擇（「${choice.label}」），之後喺主案會提起返。` : ""}（${actionEffectsText(result.effects)}` +
        (applied ? `。${dropResultText(applied.result)}` : "") +
        "）場景痕跡已留低：返去嗰個位置，會見到小燈同黑貓爪印環，撳嚟睇得返呢段事。",
    });
  }

  function chooseEvent(choiceIdx: number) {
    if (!guardAction()) return;
    const ev = dialog?.event;
    const choice = ev?.choices[choiceIdx];
    if (!ev || !choice) return;
    const seen = game!.streetEventsSeen.includes(ev.id);
    const xpGain = seen ? Math.round(choice.xp / 2) : choice.xp;
    const coinGain = seen ? Math.round(choice.coins / 2) : choice.coins;
    const result = grantAction(game!, xpGain, coinGain, choice.outcome, [
      seen ? "重遇事件獎勵減半" : "新事件記入圖鑑",
    ]);
    setGame({
      ...result.data,
      streetEventsSeen: seen
        ? result.data.streetEventsSeen
        : [...result.data.streetEventsSeen, ev.id],
    });
    setDialog({ title: ev.title, body: actionResultText(result) });
  }

  function chooseTramBranch(choiceIdx: number) {
    if (!guardAction()) return;
    const phase = dialog?.tramPhase;
    if (!phase) return;
    const choice = TRAM_BRANCHES[phase].choices[choiceIdx];
    if (!choice) return;
    const key = `${hkToday()}:${phase}`;
    if (game!.tramBranches.includes(key)) {
      setDialog({ title: `電車時間表分支（${TRAM_PHASE_LABEL[phase]}）`, body: `${choice.outcome}（今日呢個階段已經結算過，今次係重溫，冇獎勵。等下一個階段再嚟，分支會唔同。）` });
      return;
    }
    const result = grantAction(game!, choice.xp, choice.coins, choice.outcome);
    setGame({
      ...result.data,
      tramBranches: [...result.data.tramBranches, key].slice(-28),
    });
    setDialog({
      title: `電車時間表分支完成（${TRAM_PHASE_LABEL[phase]}）`,
      body: actionResultText(result),
    });
  }

  function reachAnchor(anchorId: string) {
    const anchor = PATROL_ANCHORS.find((a) => a.id === anchorId);
    if (!anchor) return;
    setGame((g) => {
      if (!g || g.patrolMemories.includes(anchorId)) return g;
      const { state } = gainXp(g, 10);
      return { ...state, patrolMemories: [...state.patrolMemories, anchorId] };
    });
  }

  function chooseHub(action: "tea" | "wall" | "lore") {
    if (action === "tea" && !guardAction()) return;
    if (action === "tea") {
      if (game!.teaBuff) {
        setDialog({ title: "深夜茶餐廳", body: "奶茶效果已經生效緊，下一場戰鬥膽量 +5。飲多杯唔會疊加，留返啲夜巡幣啦。", hub: true });
        return;
      }
      if (game!.coins < 30) {
        setDialog({ title: "深夜茶餐廳", body: "夜巡幣唔夠 30。老闆話：「唔緊要，查完案件返嚟再飲。」", hub: true });
        return;
      }
      setGame({
        ...game!,
        coins: game!.coins - 30,
        teaBuff: true,
        companionMemory: game!.companionMemory["achang"]
          ? game!.companionMemory
          : { ...game!.companionMemory, achang: "喺茶餐廳飲咗阿昌斟嘅奶茶" },
      });
      setDialog({ title: "深夜茶餐廳", body: "熱奶茶落肚，黑貓成身暖晒。下一場戰鬥膽量 +5。阿昌記住咗：黑貓返嚟飲奶茶，唔係淨係查案。", hub: true });
      return;
    }
    if (action === "wall") {
      const clearedCount = LOCATIONS.filter((l) => game!.cleared[l.id]).length;
      const truthCount = LOCATIONS.filter((l) => game!.cleared[l.id] === "truth").length;
      setDialog({
        title: "案件牆",
        body: `案件牆上面貼住你嘅進度：主線 ${clearedCount}/${LOCATIONS.length} 宗完成，真相結局 ${truthCount} 宗，裏真相 ${game!.innerTruths.length} 宗。支線完成 ${game!.questsDone.length} 個，街頭事件遇過 ${game!.streetEventsSeen.length}/${STREET_EVENTS.length} 件。${mainLoc ? `下一宗係「${mainLoc.name}」，建議 Lv.${mainLoc.recommendedLevel}，規則係「${mainLoc.ruleName}」。` : "主線全部完成，可以開異色夜巡挑戰更高難度獎勵雙倍。"}`,
        hub: true,
      });
      return;
    }
    const lore = [
      "阿昌講：「以前呢條街有間涼茶舖，招牌熄唔到，街坊話係舖頭記得每一位客。」",
      "阿昌講：「黑貓夜巡唔係第一隻。好耐以前，都有隻黑貓戴住鈴鐺守呢條街，後來冇人等佢，佢就唔見咗。你唔同，你有我哋等。」",
      "阿昌講：「傳聞唔使驚，驚嘅係冇人記得。記低佢，就係夜巡嘅工作。邊個等邊個，我全部記得。」",
    ];
    setDialog({
      title: "聽阿昌講故",
      body: lore[Math.floor(Math.random() * lore.length)] ?? lore[0]!,
      hub: true,
    });
  }

  const firstCaseStage =
    mainLoc?.id === FIRST_CASE_SLICE.caseId && !game.cleared[FIRST_CASE_SLICE.caseId]
      ? {
          spots: game.firstCaseSlice.spots.length,
          spirit: game.firstCaseSlice.spirit.length,
          choice: game.firstCaseSlice.choice,
          index: firstCaseStageIndex(game),
          nextSpot:
            FIRST_CASE_SLICE.spots.find(
              (spot) => !game.firstCaseSlice.spots.includes(spot.id),
            ) ?? null,
        }
      : null;
  const trackerTitle = firstCaseStage
    ? `第一案 第${["一", "二", "三", "四", "五"][firstCaseStage.index]}段「${FIRST_CASE_SLICE.stages[firstCaseStage.index]?.label}」${firstCaseStage.index + 1}/5`
    : mbTracked
      ? mbChapter === 2
        ? `${MAINLINE_B_CH2.title} ${mb2Progress.cluesDone}/3`
        : `${MAINLINE_B_CH1.title} ${mbProgress.stepsDone}/3`
      : mainLoc
        ? `調查「${mainLoc.name}」`
        : game.altNight
          ? "異色夜巡"
          : "自由夜巡";
  const testimonyQuest = mainLoc
    ? SIDE_QUESTS.find((q) => q.id === mainLoc.testimonyQuestId)
    : undefined;
  const testimonyPending =
    testimonyQuest && !game.questsDone.includes(testimonyQuest.id) && questAvailable(testimonyQuest)
      ? testimonyQuest
      : null;
  const trackerNext = firstCaseStage
    ? `下一步：${firstCaseNextStep(game).action}`
    : mbTracked && mbTarget
      ? `下一步：跟橙金帶去${mbTarget.label}`
      : mainLoc
        ? `下一步：跟金光柱去${CASE_POS[mainLoc.id]?.label ?? mainLoc.district}，近到撳「調查」開卷宗`
        : "下一步：自由夜巡，或者去茶餐廳睇案件牆";
  const trackerDesc = mbTracked
    ? mbChapter === 2
      ? `${mainlineBNextStepText(game.mainlineB, !firstCaseActive)}${trackerNext}。車票 ${mb2Progress.hasTicket ? "✓" : "○"} · 廣播 ${mb2Progress.hasAnnouncement ? "✓" : "○"} · 爪印 ${mb2Progress.hasWitness ? "✓" : "○"}；三條線索不分先後，齊晒先二選一。想改返跟案件，去「任務」頁切換追蹤。`
      : `${mainlineBNextStepText(game.mainlineB, !firstCaseActive)}${trackerNext}。失物 ${mbProgress.hasLost ? "✓" : "○"} · 回聲 ${mbProgress.hasEcho ? "✓" : "○"} · 交還 ${mbProgress.returned ? "✓" : "○"}；筆記碎片 ${game.noteFragments.length}/${NOTE_FRAGMENTS.length} 頁係選收，唔擋呢章。想改返跟案件，去「任務」頁切換追蹤。`
    : mainLoc
      ? mainLoc.id === "namkoo" && !game.keyChoices["kc-namkoo"]
      ? "跟金光柱去南固臺卷宗——第一關鍵抉擇喺嗰度，諗清楚先揀。"
      : firstCaseStage
        ? `${FIRST_CASE_SLICE.stages[firstCaseStage.index]?.goal}。${trackerNext}。每步完成即時派經驗同夜巡幣；二選一入場效果即刻承受，結案再按真相／硬贏兌現唔同獎勵。行唔到去調查位都可以喺卷宗直接查，唔扣獎勵。`
      : `跟金光柱去${CASE_POS[mainLoc.id]?.label ?? mainLoc.district}睇卷宗（建議 Lv.${mainLoc.recommendedLevel}）。${
          testimonyPending
            ? `導引跟主線行；證詞支線「${testimonyPending.title}」係順路先做（金燈籠），入案真相 +6，唔做都入得案。`
            : "證詞已齊，可以入案。"
        }`
    : game.altNight
      ? "異色夜巡：重訪案件獎勵雙倍。去茶餐廳飲杯奶茶先。"
      : "六宗主線完成。去「任務」開異色夜巡，或者做支線、追裏真相。";

  return (
    // 直欄 flex：世界區 flex-1、分頁欄 shrink-0 各佔各，底部圓掣同
    // 搖桿永遠喺分頁欄上面，唔再靠扣 3.5rem 估高度（safe-area 一加
    // 就重疊）。其他分頁喺自己嘅捲動區入面捲。
    <div className="flex h-dvh flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      {/* 街道常駐唔拆：切分頁只係收起（active=false 停 render），
          返嚟鏡頭／位置／貼圖全部原封不動，唔使重建成條街 */}
      <main
        className={`relative isolate min-h-0 w-full flex-1 ${tab === "world" ? "" : "hidden"}`}
        aria-hidden={tab !== "world"}
      >
          <World3D
            markers={markers}
            startPos={game.pos}
            classId={game.classId}
            altNight={game.altNight && allCleared}
            trackerTitle={trackerTitle}
            trackerDesc={trackerDesc}
            trackerNext={trackerNext}
            trackerProgress={
              firstCaseStage
                ? { current: firstCaseStage.index, labels: FIRST_CASE_SLICE.stages.map((stage) => stage.label) }
                : undefined
            }
            soundOn={game.soundOn}
            onToggleSound={toggleSound}
            onSpiritChange={setSpiritAmbient}
            onMapOpenChange={setMapOpen}
            playerLine={`${game.name} · ${cls.name} Lv.${game.level} · 夜巡幣 ${game.coins}${game.skillPoints > 0 ? ` · 技能點 ${game.skillPoints} 未用` : ""}`}
            xpRatio={Math.min(1, game.xp / xpForLevel(game.level))}
            hearts={Math.max(1, Math.min(5, Math.ceil((stats?.courage ?? 24) / 6)))}
            guidePos={
              // 導引同一時間只跟一個目標，唔俾支線搶走金光柱；
              // 第一案先逐個指調查位；主線 B 要玩家自己揀追蹤先跟，
              // 唔自動搶案件導航。
              firstCaseStage?.nextSpot
                ? {
                    x: firstCaseStage.nextSpot.x,
                    z: firstCaseStage.nextSpot.z,
                    label: firstCaseStage.nextSpot.guideLabel,
                  }
                : mbTracked && mbTarget
                  ? { x: mbTarget.x, z: mbTarget.z, label: mbTarget.label }
                  : mainLoc
                    ? { x: (CASE_POS[mainLoc.id] ?? { x: 0, z: 0 }).x, z: (CASE_POS[mainLoc.id] ?? { x: 0, z: 0 }).z, label: CASE_POS[mainLoc.id]?.label ?? mainLoc.name }
                    : { x: 8.5, z: 22, label: "深夜茶餐廳" }
            }
            guideIsMain={Boolean(mainLoc) || mbTracked}
            spiritSecs={9 + (game.skills.includes("p11") ? 4 : 0) + (game.skills.includes("m11") ? 2 : 0) + (hasTalent(game, "t-alley-feet") ? 3 : 0)}
            spiritCost={game.skills.includes("m11") ? 10 : 20}
            paused={Boolean(battle || dialog || savePrompt || tab !== "world")}
            active={tab === "world" && !battle}
            nightRule={
              // 首案完成前唔出規律信號芯片，頭 5 分鐘只睇金光柱。
              mainLoc && game.cleared["choihung"]
                ? { title: mainLoc.nightRule.title, signal: mainLoc.nightRule.signal, stages: mainLoc.nightRule.stages }
                : undefined
            }
            focusObjective={!game.cleared[FIRST_CASE_SLICE.caseId]}
            hideStartHint={!game.prologueSeen}
            anchors={game.cleared[FIRST_CASE_SLICE.caseId] ? PATROL_ANCHORS.map((a) => ({
              id: a.id, x: a.x, z: a.z, y: a.y, label: a.label, memory: a.memory,
              found: game.patrolMemories.includes(a.id),
            })) : []}
            onAnchor={reachAnchor}
            onTramPhase={setTramPhase}
            onInteract={interact}
            onPosSave={(x, z) => {
              const last = lastPosRef.current;
              if (!last || Math.hypot(x - last.x, z - last.z) > 0.2) {
                lastMovedAtRef.current = Date.now();
                lastPosRef.current = { x, z };
              }
              setGame((g) =>
                g && (Math.abs(g.pos.x - x) > 0.35 || Math.abs(g.pos.z - z) > 0.35)
                  ? { ...g, pos: { x, z } }
                  : g,
              );
            }}
          />
          {!game.prologueSeen && (
            <div
              role="status"
              aria-label={
                [
                  "教學一：左半屏拖曳移動，右半屏拖曳轉鏡頭。桌面按住 WASD 或方向鍵行，唔係逐下撳；亦可雙擊地面行過去。行幾步會自動下一步。",
                  "教學二：跟橙金帶行去青色查符，箭嘴向目標流動。",
                  "教學三：行近青色查符撳查，第一案五段逐段行，先完成第一段「聽聲」。",
                ][prologueStep]
              }
              className="glass glass-pink rise-in pointer-events-none absolute inset-x-3 top-[9.9rem] layer-panel mx-auto flex max-w-md items-center gap-2 px-2.5 py-2" style={{ borderRadius: 16, borderWidth: 2, background: "rgba(255,240,243,.9)" }}
            >
              <span aria-hidden className="flex shrink-0 flex-col items-center gap-1">
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-lg font-serif text-base font-black"
                  style={{
                    background: ["rgba(46,196,216,.14)", "rgba(255,210,60,.16)", "rgba(242,80,110,.16)"][prologueStep],
                    color: ["#2ec4d8", "#ffd23c", "#ff5ca8"][prologueStep],
                    boxShadow: `inset 0 0 0 1px ${["#2ec4d888", "#ffd23c88", "#f2506e88"][prologueStep]}, 0 0 22px ${["rgba(46,196,216,.35)", "rgba(255,210,60,.4)", "rgba(242,80,110,.4)"][prologueStep]}`,
                  }}
                >
                  {["行", "◆", "查"][prologueStep]}
                </span>
                <span className="flex gap-1">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className={`h-1.5 w-2 rounded-full ${i <= prologueStep ? "bg-[#f2506e]" : "bg-[#6b4226]/20"}`} />
                  ))}
                </span>
              </span>
              <div className="min-w-0 flex-1">
                <p className="whitespace-nowrap font-serif text-sm font-black leading-tight">
                  {["左拖行 · 右拖鏡頭", "跟橙金帶去青色查符", "近到撳「查」"][prologueStep]}
                </p>
                <p className="mt-0.5 truncate text-[11px] font-bold text-[#8a6a52]">
                  {["WASD 行 · 雙擊地面都得", "跟箭嘴行 · 距離睇任務卡", "第一段「聽聲」：數到第六下"][prologueStep]}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {prologueStep < 2 ? (
                  <button type="button" onClick={() => setPrologueStep(prologueStep + 1)} className="btn-neon clip-corner pointer-events-auto min-h-11 px-4 text-sm">
                    下一步
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setGame({ ...game, prologueSeen: true })}
                    className="btn-neon pulse-glow clip-corner pointer-events-auto min-h-11 px-4 text-sm"
                  >
                    出發
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setGame({ ...game, prologueSeen: true })}
                  className="btn-ghost pointer-events-auto min-h-11 rounded-lg px-3 text-xs"
                >
                  跳過
                </button>
              </div>
            </div>
          )}
      </main>
      {/* 面板同樣常駐：切返嚟捲動位置保留，唔使由頭碌過 */}
      <main
        className={`mx-auto min-h-0 w-full max-w-xl flex-1 overflow-y-auto px-4 pb-6 lg:max-w-3xl ${tab === "world" ? "hidden" : ""}`}
        aria-hidden={tab === "world"}
      >
        {/* 角色狀態列 — 霓虹 HUD */}
        <header className="pt-4">
          <div className="glass clip-corner px-4 py-3">
            <div className="flex items-center gap-3">
              <img
                src={CLASS_PORTRAIT[game.classId]}
                loading="lazy"
                decoding="async"
                alt={`黑貓${cls.name}立繪（${CLASS_OUTFIT[game.classId]}）`}
                className="h-12 w-12 shrink-0 rounded-lg object-cover object-top"
                style={{ boxShadow: `0 0 0 1px ${CLASS_ACCENT[game.classId].hex}88, 0 0 14px ${CLASS_ACCENT[game.classId].hex}55` }}
              />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-black tracking-[0.25em] text-cyan-300">
                  {cls.name} · {cls.title}
                </p>
                <h1 className="truncate font-serif text-xl font-black leading-tight">{game.name}</h1>
              </div>
              <div className="shrink-0 text-right">
                <p className="neon-pink-text font-serif text-2xl font-black leading-none">Lv.{game.level}</p>
                <p className="mt-1 text-xs font-bold text-[#ffd23c]">夜巡幣 {game.coins}</p>
              </div>
            </div>
            <div
              className="mt-3 h-2 overflow-hidden rounded-full bg-white/10"
              role="progressbar"
              aria-label="經驗進度"
              aria-valuenow={game.xp}
              aria-valuemax={xpForLevel(game.level)}
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#f2506e] via-[#9a6ae0] to-[#2ec4d8] shadow-[0_0_12px_rgba(242,80,110,0.8)] transition-all"
                style={{ width: `${Math.min(100, (game.xp / xpForLevel(game.level)) * 100)}%` }}
              />
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs font-bold">
              <span className="rounded-md border border-pink-400/40 bg-pink-500/10 px-2 py-1" title="戰鬥膽量上限">膽量 {stats.courage}（上限）</span>
              <span className="rounded-md border border-cyan-300/40 bg-cyan-400/10 px-2 py-1" title="調查成功率同安撫成功率">知識 {stats.knowledge}（調查 {investigateChance(game, stats)}%）</span>
              <span className="rounded-md border border-purple-300/40 bg-purple-400/10 px-2 py-1" title="結案裝備掉落率（真相結局／重訪／異色再加成）；保底進度喺技能頁裝備欄">運氣 {stats.luck}（結案掉落 {caseDropChance(stats.luck)}% · 保底 {game.dropPity}/{DROP_PITY_MAX}）</span>
              <span className="px-1 text-[var(--dim)]">經驗 {game.xp}/{xpForLevel(game.level)}</span>
              {game.skillPoints > 0 && (
                <button
                  type="button"
                  onClick={() => setTab("skills")}
                  className="btn-cyan ml-auto rounded-md px-2.5 py-1 text-xs"
                >
                  技能點 {game.skillPoints} 未用 →
                </button>
              )}
            </div>
          </div>
          {notice && (
            <p role="status" className="glass glass-pink clip-corner rise-in mt-3 p-3 text-sm leading-relaxed">
              {notice}
            </p>
          )}
        </header>

        {panelTab === "quests" && (
          <section aria-label="主線支線任務" className="mt-5 space-y-5">
            {(() => {
              // 180 分鐘結構鎖定：內容預算固定，進度按已完成段落估算，唔靠灌水湊時長
              const clearedN = LOCATIONS.filter((l) => game.cleared[l.id]).length;
              const testimonyN = LOCATIONS.filter((l) => game.questsDone.includes(l.testimonyQuestId)).length;
              const doneMin: Record<string, number> = {
                prologue: 8, // 入到任務頁即係序章揀完職業，唔好再寫未開始
                cases: Math.round((clearedN * 104) / LOCATIONS.length),
                testimony: testimonyN * 5,
                // 後果場面壓到約 8 分鐘（即場承受 5 + 融入下一案調查兌現 3）
                consequence: Math.round(
                  (Object.keys(game.keyChoices).length / KEY_CHOICES.length) * 5 +
                    (game.delayedApplied.length / KEY_CHOICES.length) * 3,
                ),
                street: Math.min(
                  18,
                  game.anomaliesDone.length * 2 + Math.floor(game.collected.length / 2) + game.patrolMemories.length,
                ),
                finale: clearedN === LOCATIONS.length ? 12 : 0,
              };
              const totalDone = STRUCTURE_180.reduce((acc, seg) => acc + (doneMin[seg.id] ?? 0), 0);
              return (
                <div className="glass clip-corner p-4">
                  <h2 className="font-serif text-lg font-black">
                    <span className="neon-cyan-text">夜巡進度</span>
                    <span className="ml-2 text-sm font-normal text-white/60">
                      主線完成 {clearedN}/{LOCATIONS.length} 宗 · 成個故事大約三個鐘，唔使一次過打晒
                    </span>
                  </h2>
                  <div
                    className="mt-2 h-2 overflow-hidden rounded-full bg-white/10"
                    role="progressbar"
                    aria-label="夜巡進度"
                    aria-valuenow={totalDone}
                    aria-valuemax={180}
                  >
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#2ec4d8] to-[#3ec98f]"
                      style={{ width: `${Math.min(100, (totalDone / 180) * 100)}%` }}
                    />
                  </div>
                  <ul className="mt-2.5 space-y-1 text-sm">
                    {STRUCTURE_180.map((seg) => (
                      <li key={seg.id} className="flex items-center justify-between gap-2">
                        <span className={(doneMin[seg.id] ?? 0) >= seg.minutes ? "text-[#3ec98f]" : "text-white/80"}>
                          {(doneMin[seg.id] ?? 0) >= seg.minutes ? "✓ " : "○ "}
                          {seg.label}
                        </span>
                        <span className="shrink-0 font-bold text-white/60">
                          {(doneMin[seg.id] ?? 0) >= seg.minutes ? "完成" : (doneMin[seg.id] ?? 0) > 0 ? "進行中" : "未開始"}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs leading-relaxed text-white/55">
                    支線唔卡主線：街坊小委託隨時做都得；關鍵抉擇嘅代價會喺之後嘅案件入面慢慢兌現，揀之前諗清楚邊個代價你承受得起。
                  </p>
                  <div className="mt-3 rounded-xl border border-[#ffc23c]/35 bg-[#ffc23c]/6 px-3 py-2.5">
                    <p className="text-[11px] font-black tracking-[0.25em] text-[#ffc23c]">
                      開局路線
                    </p>
                    <ol className="mt-1.5 space-y-1 text-sm">
                      {[
                        { label: "序章引導（3 步，跳過都得）", done: game.prologueSeen },
                        { label: "首案彩虹站 — 五段節奏：聽聲→查證→靈視→抉擇→入案，首案守護唔使刷支線", done: Boolean(game.cleared["choihung"]) },
                        { label: "回扣支線攞證詞（跟金燈籠同地面金光點行）", done: testimonyN >= 1 },
                        { label: "街頭異變／可爬竹棚上貓道（▲金箭嘴），高處有巡夜記憶錨點 ◇", done: game.anomaliesDone.length >= 1 || game.patrolMemories.length >= 1 },
                        { label: "第二案南固臺 — 第一關鍵抉擇，約 45 分鐘內見到代價", done: Boolean(game.keyChoices["kc-namkoo"]) },
                        { label: "完成南固臺 — 第一小時內入到第二宗", done: Boolean(game.cleared["namkoo"]) },
                      ].map((step) => (
                        <li key={step.label} className={step.done ? "text-[#3ec98f]" : "text-white/80"}>
                          {step.done ? "✓ " : "○ "}
                          {step.label}
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              );
            })()}
            <div>
              <h2 className="font-serif text-xl font-black"><span className="neon-pink-text">主線任務鏈</span></h2>
              <ol className="mt-3 space-y-2">
                {LOCATIONS.map((loc, i) => {
                  const done = game.cleared[loc.id];
                  const isMain = mainLoc?.id === loc.id;
                  return (
                    <li key={loc.id} className={`glass clip-corner flex items-center gap-3 p-3.5 ${isMain ? "glass-pink" : ""}`}>
                      <span aria-hidden className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-serif font-bold ${done ? "bg-emerald-500 text-white shadow-[0_0_14px_rgba(46,230,168,0.7)]" : isMain ? "bg-gradient-to-r from-[#f2506e] to-[#9a6ae0] text-[var(--on-accent)]" : "bg-[#141a30] text-white/40"}`}>
                        {done ? "✓" : i + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-bold">{loc.name}{loc.boss ? "（Boss）" : ""}</p>
                        <p className="text-sm text-[var(--dim)]">
                          {done === "truth" ? "真相結局已達成" : done ? "已逼退怪事，可再查真相結局" : isMain ? `進行中 — 去「探索」跟金色標記行去${CASE_POS[loc.id]?.label}` : "未解鎖 — 完成上一宗先"}
                        </p>
                      </div>
                      <span className="shrink-0 text-sm text-[var(--dim)]">經驗 {loc.xp}</span>
                    </li>
                  );
                })}
              </ol>
              {!mainLoc && (
                <div className="glass clip-corner mt-3 p-4" style={{ borderColor: "rgba(242,80,110,.6)" }}>
                  <p className="font-serif font-black">主線六宗案件全部完成</p>
                  <p className="mt-1 text-sm leading-relaxed text-white/75">
                    通關後解鎖「異色夜巡」：重訪案件怪事怨氣 +30%、反擊 +1，獎勵雙倍，黑貓頸圈同眼睛變異色。
                    重訪仲會隨機停電或者鬼打牆，推理全對追裏真相。
                  </p>
                  <button
                    type="button"
                    aria-pressed={game.altNight}
                    onClick={() => setGame({ ...game, altNight: !game.altNight })}
                    className={`${game.altNight ? "btn-neon pulse-glow" : "btn-ghost"} clip-corner mt-3 min-h-12 w-full px-4`}
                  >
                    {game.altNight ? "異色夜巡進行中 — 撳此關閉" : "開啟異色夜巡（獎勵雙倍）"}
                  </button>
                </div>
              )}
            </div>
            <div className="glass glass-pink clip-corner p-4">
              <h2 className="font-serif text-xl font-black">
                <span className="neon-pink-text">
                  {mbChapter === 2 ? MAINLINE_B_CH2.title : MAINLINE_B_CH1.title}
                </span>
                <span className="ml-2 text-sm font-normal text-white/60">
                  {mbProgress.state === "locked"
                    ? "第一案結案後開放"
                    : mb2Progress.state === "completed"
                      ? "兩章完成 ✓"
                      : mbChapter === 2
                        ? mb2Progress.state === "ready-to-decide"
                          ? "可以二選一"
                          : mb2Progress.accepted
                            ? `進行中 ${mb2Progress.cluesDone}/3`
                            : mb2Progress.state === "deferred"
                              ? "已延後，隨時可接"
                              : "第二章可接 · 自己決定"
                        : mbProgress.state === "ready-to-return"
                          ? "可以交還"
                          : mbProgress.accepted
                            ? `進行中 ${mbProgress.stepsDone}/3`
                            : mbProgress.state === "deferred"
                              ? "已延後，隨時可接"
                              : "可接 · 自己決定"}
                </span>
              </h2>
              <div
                className="mt-2 flex gap-1.5"
                role="img"
                aria-label={`主線 B 進度：第一章${mbProgress.returned ? "完成" : "未完成"}，第二章線索 ${mb2Progress.cluesDone}/3${mb2Progress.ending ? "，已完成" : ""}`}
              >
                {[0, 1, 2].map((i) => (
                  <span
                    key={`ch1-${i}`}
                    aria-hidden
                    className="h-2 flex-1 rounded-full"
                    style={{
                      background:
                        mbProgress.stepsDone > i
                          ? "#f2506e"
                          : "rgba(107,66,38,.25)",
                    }}
                  />
                ))}
                {[0, 1, 2].map((i) => (
                  <span
                    key={`ch2-${i}`}
                    aria-hidden
                    className="h-2 flex-1 rounded-full"
                    style={{
                      background:
                        mb2Progress.cluesDone > i
                          ? "#2ec4d8"
                          : "rgba(107,66,38,.25)",
                    }}
                  />
                ))}
              </div>
              <p className="mt-1 text-xs font-bold text-white/60">
                第一章「失物與回聲」{mbProgress.returned ? "✓" : `${mbProgress.stepsDone}/3`}
                {" · "}第二章「未寫名嘅失物」
                {mb2Progress.ending
                  ? mb2Progress.ending === "named"
                    ? "✓ 已寫名"
                    : "✓ 已留白"
                  : mbChapter === 2
                    ? `${mb2Progress.cluesDone}/3`
                    : "未開"}
              </p>
              {mbChapter === 1 ? (
                <>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
                    失物招領板上面一張冇日期嘅啟事：一把刻住「返嚟」嘅銅鎖匙，同一個每晚喺街口重播嘅聲音。
                    失物同回聲不分先後，齊晒先交還；夜巡筆記碎片（{game.noteFragments.length}/{NOTE_FRAGMENTS.length} 頁）係選收伏筆，唔集齊都做得，唔擋主線。
                  </p>
                  <ul className="mt-2.5 space-y-1 text-sm">
                    <li className={mbProgress.accepted ? "text-[#3ec98f]" : "text-white/80"}>
                      {mbProgress.accepted ? "✓" : "○"} 喺失物招領板接任務（{MAINLINE_B_CH1.board.hint}）
                    </li>
                    <li className={mbProgress.hasLost ? "text-[#3ec98f]" : "text-white/80"}>
                      {mbProgress.hasLost ? "✓" : "○"} 搵返銅鎖匙（{MAINLINE_B_CH1.lost.hint}）
                    </li>
                    <li className={mbProgress.hasEcho ? "text-[#3ec98f]" : "text-white/80"}>
                      {mbProgress.hasEcho ? "✓" : "○"} 聽清街口回聲（{MAINLINE_B_CH1.echo.hint}）
                    </li>
                    <li className={mbProgress.returned ? "text-[#3ec98f]" : "text-white/80"}>
                      {mbProgress.returned ? "✓" : "○"} 返招領板交還，寫低主人等緊嘅說話
                    </li>
                  </ul>
                </>
              ) : (
                <>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
                    第一章完成，招領板多咗一張得一個空格嘅啟事：一件未寫名嘅失物，唔好幫佢作名住，先聽佢講完。
                    三條線索不分先後，齊晒返招領板二選一——寫名定留白，兩樣都完成，唔鎖結局。
                  </p>
                  <ul className="mt-2.5 space-y-1 text-sm">
                    <li className={mb2Progress.accepted ? "text-[#3ec98f]" : "text-white/80"}>
                      {mb2Progress.accepted ? "✓" : "○"} 喺失物招領板接第二章（{MAINLINE_B_CH2.board.hint}）
                    </li>
                    <li className={mb2Progress.hasTicket ? "text-[#3ec98f]" : "text-white/80"}>
                      {mb2Progress.hasTicket ? "✓" : "○"} 搵尾班車票（{MAINLINE_B_CH2.ticket.hint}）
                    </li>
                    <li className={mb2Progress.hasAnnouncement ? "text-[#3ec98f]" : "text-white/80"}>
                      {mb2Progress.hasAnnouncement ? "✓" : "○"} 聽多咗一站嘅廣播（{MAINLINE_B_CH2.announcement.hint}）
                    </li>
                    <li className={mb2Progress.hasWitness ? "text-[#3ec98f]" : "text-white/80"}>
                      {mb2Progress.hasWitness ? "✓" : "○"} 查牆腳舊爪印（{MAINLINE_B_CH2.witness.hint}）
                    </li>
                    <li className={mb2Progress.ending ? "text-[#3ec98f]" : "text-white/80"}>
                      {mb2Progress.ending
                        ? mb2Progress.ending === "named"
                          ? "✓ 已幫佢寫名：「等尾班車嘅人」"
                          : "✓ 已留白，等佢自己講"
                        : "○ 返招領板二選一：寫名定留白"}
                    </li>
                  </ul>
                </>
              )}
              <p className="mt-2 text-sm font-bold">
                下一步：{mainlineBNextStepText(game.mainlineB, !firstCaseActive)}
              </p>
              {mbProgress.state !== "locked" &&
                mb2Progress.state !== "completed" && (
                  <button
                    type="button"
                    aria-pressed={mbTracked}
                    onClick={() => {
                      setTrackMainlineB(!trackMainlineB);
                      if (!trackMainlineB) setTab("world");
                    }}
                    className={`${mbTracked ? "btn-ghost" : "btn-neon"} clip-corner mt-3 min-h-12 w-full px-4`}
                  >
                    {mbTracked
                      ? "改追蹤案件（橙金帶跟返主線案件）"
                      : mbChapter === 2
                        ? mb2Progress.accepted
                          ? "追蹤主線 B 第二章，去探索跟橙金帶行"
                          : "追蹤失物招領板，去探索接第二章"
                        : mbProgress.accepted
                          ? "追蹤主線 B，去探索跟橙金帶行"
                          : "追蹤失物招領板，去探索接任務"}
                  </button>
                )}
            </div>
            <div>
              <h2 className="font-serif text-xl font-black"><span className="neon-cyan-text">精選回扣支線</span><span className="ml-2 text-sm font-normal text-white/60">約 8 條線・質素優先</span></h2>
              <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
                主案做深，支線精選：6 條證詞支線逐宗回扣主案（金色標記），加連鎖怪談三部曲同職業專屬線。
                先做回扣支線攞證詞，入案真相 +6、推理有提示。支線進度跨更保留，閂 game 聽晚再做都喺度，唔會每日重置。
                其餘街坊小委託喺下面，順手做有獎勵，唔做唔卡主線。
              </p>
              <ul className="mt-3 space-y-2">
                {[...SIDE_QUESTS]
                  .sort((a, b) => Number(isCoreQuest(b)) - Number(isCoreQuest(a)))
                  .map((q, qi, arr) => {
                  const done = game.questsDone.includes(q.id);
                  const classLocked = q.classId && q.classId !== game.classId;
                  const chainLocked = q.requiresQuestId && !game.questsDone.includes(q.requiresQuestId);
                  const showStreetDivider =
                    !isCoreQuest(q) && (qi === 0 || isCoreQuest(arr[qi - 1]!));
                  return (
                    <>
                    {showStreetDivider && (
                      <li key="street-divider" className="pt-3">
                        <h3 className="font-serif text-lg font-black"><span className="neon-cyan-text">街坊小委託</span><span className="ml-2 text-sm font-normal text-white/60">可選・順手做</span></h3>
                      </li>
                    )}
                    <li key={q.id} className={`glass clip-corner p-3.5 ${classLocked || chainLocked ? "opacity-55" : ""}`} style={{ borderLeft: `3px solid ${q.id.startsWith("sq-chain") ? "#c77dff" : isCoreQuest(q) ? "#ffd23c" : "#2ec4d8"}` }}>
                      <p className="font-bold">{done ? "✓ " : ""}{q.title}
                        <span className="ml-2 text-xs font-normal text-[var(--dim)]">{q.giver}</span>
                        {q.classId && (
                          <span className="ml-2 rounded bg-[#ffd23c]/15 px-1.5 py-0.5 text-[11px] font-black text-[#ffd23c]">
                            {CLASSES.find((c) => c.id === q.classId)?.name}專屬{classLocked ? "（你嘅職業接唔到）" : ""}
                          </span>
                        )}
                        {chainLocked && (
                          <span className="ml-2 rounded bg-[#c77dff]/15 px-1.5 py-0.5 text-[11px] font-black text-[#d8b4fe]">
                            連鎖未解鎖
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-sm leading-relaxed text-[var(--dim)]">{q.desc}</p>
                      {q.echoNote && (
                        <p className="mt-1.5 rounded-lg border border-[#ffd23c]/45 bg-[#ffd23c]/10 px-2.5 py-1.5 text-xs font-bold text-[#ffe9a3]">
                          回扣主線：{q.echoNote}
                          {q.echoCaseId ? `（${LOCATIONS.find((l) => l.id === q.echoCaseId)?.name}）` : ""}
                        </p>
                      )}
                      {!done && game.acceptedQuests.includes(q.id) && (
                        <p className="mt-1 text-xs font-black text-[#3ec98f]">已接・進度跨更保留，聽晚再做都得</p>
                      )}
                      {done && (
                        <p className="mt-1 text-xs font-black text-[#ffb02e]">場景痕跡已留低喺街道嗰個位置（小燈 + 貓爪印環），返去撳嚟睇得返。</p>
                      )}
                      {q.type === "collect" && !done && (
                        <p className="mt-1 text-sm font-bold">
                          收集進度：
                          {COLLECTIBLES.filter((c) => c.questId === q.id && game.collected.includes(c.id)).length}
                          /{q.collectNeed ?? 5}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-[var(--dim)]">
                        獎勵：{q.type === "collect"
                          ? `經驗 ${q.collectReward?.xp}、夜巡幣 ${q.collectReward?.coins}${q.collectReward?.equipmentId ? `、裝備「${EQUIPMENT.find((e) => e.id === q.collectReward?.equipmentId)?.name}」` : ""}`
                          : `經驗 ${Math.min(...q.choices.map((c) => c.xp))}–${Math.max(...q.choices.map((c) => c.xp))}（視乎選擇）`}
                      </p>
                    </li>
                    </>
                  );
                })}
              </ul>
            </div>
            <h2 className="font-serif text-xl font-black">案件檔案<span className="ml-2 text-sm font-normal text-white/60">列表模式・唔行街都打得</span></h2>
            <p className="text-sm leading-relaxed text-[var(--dim)]">
              唔想行街可以直接喺度開案件。怪事會預告意圖、進入執念形態、適應你嘅手法；
              調查儲線索答推理，儲滿真相先解完整結局。獎勵比以前高，挑戰都高。
              全部傳聞經虛構化，現實唔好闖入探靈。
            </p>
            {LOCATIONS.map((loc) => {
              const open = unlocked(loc);
              const cleared = game.cleared[loc.id];
              return (
                <article
                  key={loc.id}
                  className="overflow-hidden glass clip-corner shadow-sm"
                >
                  <div className="relative">
                    <img
                      src={LOC_IMAGES[loc.id]}
                      loading="lazy"
                      decoding="async"
                      alt={`${loc.name}夜景插圖`}
                      className={`loc-sticker h-52 w-full object-cover ${open ? "" : "opacity-40 grayscale"}`}
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-4 pt-10 text-white">
                      <p className="text-xs opacity-80">
                        {loc.district} · {loc.era}
                        {loc.boss ? " · BOSS 關" : ""}
                      </p>
                      <h2 className="font-serif text-2xl font-black [text-shadow:2px_2px_0_rgba(74,44,26,0.9)]">{loc.name}</h2>
                    </div>
                    {cleared && (
                      <span className="absolute right-3 top-3 talisman rounded-md px-2.5 py-1 text-xs">
                        {cleared === "truth" ? "真相結局 ✓" : "已逼退 · 未查清"}
                      </span>
                    )}
                  </div>
                  <div className="p-4">
                    <p className="text-sm leading-relaxed">{loc.rumor}</p>
                    <p className="mt-2 text-sm text-[var(--dim)]">{loc.taboo}</p>
                    <p className="mt-2 text-sm">
                      怪事：<b>{loc.enemyName}</b> · 建議 Lv.{loc.recommendedLevel} · 獎勵經驗 {loc.xp}
                    </p>
                    <p className="mt-1 text-xs font-bold text-white/70">
                      難度漸進：{"★".repeat(LOCATIONS.findIndex((l) => l.id === loc.id) + 1)}
                      {"☆".repeat(LOCATIONS.length - LOCATIONS.findIndex((l) => l.id === loc.id) - 1)}
                      {" "}第 {LOCATIONS.findIndex((l) => l.id === loc.id) + 1} 章 · 本章要查清：{loc.deepGoal}
                    </p>
                    <p className="mt-1.5 rounded-lg border border-[#9a6ae0]/50 bg-[#9a6ae0]/10 px-2.5 py-1.5 text-xs font-bold text-[#e3c8ff]">
                      本案規則「{loc.ruleName}」：{loc.ruleDesc}
                    </p>
                    {(() => {
                      const sig = EQUIPMENT.find((e) => e.id === loc.dropId);
                      const chance = caseDropChance(stats.luck, {
                        revisit: cleared === "truth",
                        altNight: game.altNight,
                      });
                      return (
                        <p className="mt-1.5 rounded-lg border border-[#3ec98f]/50 bg-[#3ec98f]/10 px-2.5 py-1.5 text-xs font-bold text-[#b8f5dd]">
                          裝備掉落：{cleared
                            ? `結案掉落率約 ${chance}%（真相結局再 +10%），招牌「${sig?.name}」【${sig ? RARITY_LABEL[sig.rarity].name : ""}】喺本案權重 ×3`
                            : `首通必掉招牌「${sig?.name}」【${sig ? RARITY_LABEL[sig.rarity].name : ""}】（${sig?.bonus}），另有機會額外掉多件`}
                          ；新裝備先係未辨識，辨識免費；重複掉落自動強化 +1，滿級換夜巡幣。背包 {bagCount(game)}/{BAG_CAPACITY} 格，爆滿新掉落自動分解換幣。保底 {game.dropPity}/{DROP_PITY_MAX}。
                        </p>
                      );
                    })()}
                    {game.innerTruths.includes(loc.id) ? (
                      <p className="mt-1.5 text-xs font-black text-[#ffd23c]">裏真相已達成 ✓</p>
                    ) : (
                      <p className="mt-1.5 text-xs font-bold text-white/60">
                        裏真相門檻：三重推理全對（{loc.deductions.length}/{loc.deductions.length}）＋真相結局，兩樣齊先解鎖裏真相頁；錯一題今場就冇，重訪再追。
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={!open}
                      onClick={() => setDialog({ title: `案件卷宗：${loc.name}`, body: loc.rumor, caseLoc: loc })}
                      className="mt-3 min-h-12 w-full rounded-xl btn-neon px-4 disabled:opacity-40"
                    >
                      {open
                        ? cleared
                          ? cleared === "truth"
                            ? "再次夜巡（重溫案件）"
                            : "再查一次，追真相結局"
                          : "開始夜巡調查"
                        : "未解鎖 — 先完成上一宗案件"}
                    </button>
                  </div>
                </article>
              );
            })}
            <p className="glass rounded-2xl border-dashed p-4 text-sm text-white/65">
              之後更新預告：高街、華富邨後山、九龍塘夜話……新案件跟「肥尾講故」出片節奏加入，投票勝方會入 game 做下一關。
            </p>
          </section>
        )}

        {panelTab === "skills" && (
          <section aria-label="技能樹" className="mt-5">
            <div className="mb-5 glass clip-corner p-4">
              <h2 className="font-serif text-lg font-black"><span className="neon-cyan-text">成長進度</span></h2>
              <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
                Lv.{game.level}（上限 {LEVEL_CAP}）· 經驗 {game.xp}/{xpForLevel(game.level)}。
                每升一級：技能點 +1、膽量 +1；每 2 級知識 +1、每 3 級運氣 +1。
                主線支線都俾經驗同裝備，成長主要解鎖新區域同新選擇，唔係齋堆攻擊。
              </p>
              <ul className="mt-2 space-y-1 text-sm">
                <li>{game.cleared["choihung"] ? "✓" : "○"} 完成彩虹站 → 解鎖南固臺</li>
                <li>{game.cleared["wahfu"] ? "✓" : "○"} 完成華富邨 → 解鎖城寨記憶巷</li>
                <li>{game.cleared["cuhk"] ? "✓" : "○"} 完成辮子路 → 解鎖屯門公路 Boss</li>
                <li>{allCleared ? "✓" : "○"} 六宗主線全破 → 解鎖異色夜巡（獎勵雙倍）</li>
                <li>{game.level >= 6 ? "✓" : "○"} 升到 Lv.6 → 夠膽量挑戰 Boss（建議）</li>
                <li>{game.everOwned.length >= 5 ? "✓" : "○"} 收集 5 件裝備入圖鑑（而家 {game.everOwned.length} 件，分解咗都計），集齊法器套裝有額外加成</li>
              </ul>
            </div>
            {/* 頂部摘要（Gemini）：一眼睇晒配裝狀態 */}
            <div className="glass clip-corner mb-4 p-3.5" aria-label="成長摘要">
              <p className="text-sm font-black leading-relaxed">
                技能點 {game.skillPoints} · 天賦點{" "}
                {talentPointsTotal(game.level, Object.keys(game.cleared).length) - game.talents.length}/
                {talentPointsTotal(game.level, Object.keys(game.cleared).length)} 未用 ·
                主動技槽 {game.activeSlots.filter(Boolean).length}/2 ·
                裝備槽 {equippedIds(game.equippedSlots).length}/4 ·
                天賦裝備 {game.equippedTalents.length}/{TALENT_EQUIP_MAX}
                {game.equippedTalents.some((id) => talentById(id)?.keystone) ? "（Keystone 生效中）" : ""}
              </p>
              <p className="mt-1 text-xs font-bold text-[var(--dim)]">
                配裝：{game.activeSlots.map((id) => SKILLS.find((sk) => sk.id === id)?.name ?? "空槽").join("＋")}
                {" · "}
                {EQUIP_SLOTS.map((slot) => {
                  const id = game.equippedSlots[slot.id];
                  return `${slot.name}：${id ? EQUIPMENT.find((e) => e.id === id)?.name : "空"}`;
                }).join(" · ")}
              </p>
              <div className="mt-3 grid grid-cols-4 gap-1.5" role="tablist" aria-label="成長分頁">
                {(
                  [
                    ["list", "成長清單"],
                    ["skills", "技能配裝"],
                    ["equip", "裝備四槽"],
                    ["talents", "天賦"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={growthTab === id}
                    aria-label={`成長分頁${label}`}
                    onClick={() => setGrowthTab(id)}
                    className={`min-h-11 rounded-xl px-1 text-sm font-black ${growthTab === id ? "btn-neon" : "btn-ghost"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {growthTab === "list" && (() => {
              const inventory = growthInventory();
              const statusOf = (item: (typeof inventory)[number]): string =>
                item.kind === "skill"
                  ? game.skills.includes(item.id)
                    ? game.activeSlots.includes(item.id) ? "已學 · 入槽" : "已學"
                    : "未學"
                  : item.kind === "equipment"
                    ? isEquippedId(game.equippedSlots, item.id)
                      ? "裝備中"
                      : game.equipment.includes(item.id) ? "背包中" : "未擁有"
                    : game.equippedTalents.includes(item.id)
                      ? "天賦生效中"
                      : game.talents.includes(item.id) ? "已解鎖未裝" : "未解鎖";
              const visible = inventory.filter(
                (item) =>
                  (growthPurpose === "全部" || item.purpose === growthPurpose) &&
                  (growthSearch.trim() === "" ||
                    item.name.includes(growthSearch.trim()) ||
                    item.desc.includes(growthSearch.trim())),
              );
              const selected = inventory.find((item) => item.id === growthSelected) ?? null;
              // 預覽（Claude/Gemini）：假設裝上嗰件計三圍差值，唔寫存檔
              const preview = (() => {
                if (!selected || selected.kind !== "equipment" || !stats) return null;
                if (isEquippedId(game.equippedSlots, selected.id))
                  return "而家裝備緊，效果已計入三圍。";
                const hypo = derivedStats({
                  ...game,
                  equippedSlots: toggleEquipSlot(game.equippedSlots, selected.id),
                });
                const parts = [
                  hypo.courage !== stats.courage ? `膽量 ${stats.courage}→${hypo.courage}` : "",
                  hypo.knowledge !== stats.knowledge ? `知識 ${stats.knowledge}→${hypo.knowledge}` : "",
                  hypo.luck !== stats.luck ? `運氣 ${stats.luck}→${hypo.luck}` : "",
                ].filter(Boolean);
                return parts.length > 0
                  ? `預覽裝上：${parts.join("、")}（未確認，唔會寫入存檔）`
                  : "預覽裝上：三圍不變，效果喺戰鬥結算（調查／安撫／攻擊等），未確認唔寫存檔。";
              })();
              return (
                <div aria-label="成長清單">
                  <h2 className="font-serif text-xl font-bold">成長清單 · 按目的搵</h2>
                  <p className="mt-1 text-sm text-[var(--dim)]">
                    全部 {inventory.length} 項成長（45 技能＋12 裝備＋12 天賦）逐項分類，
                    未分類 0 項。撳目的篩選、搜尋名、撳項目睇詳情——三下到詳情。
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5" aria-label="按目的篩選">
                    {(["全部", ...GROWTH_PURPOSES] as const).map((purpose) => (
                      <button
                        key={purpose}
                        type="button"
                        aria-pressed={growthPurpose === purpose}
                        aria-label={`篩選目的${purpose}`}
                        onClick={() => setGrowthPurpose(purpose)}
                        className={`min-h-10 rounded-full px-3.5 text-sm font-black ${growthPurpose === purpose ? "btn-cyan" : "btn-ghost"}`}
                      >
                        {purpose}
                        {purpose !== "全部" ? ` ${inventory.filter((i) => i.purpose === purpose).length}` : ""}
                      </button>
                    ))}
                  </div>
                  <label className="mt-3 block text-sm font-black">
                    搜尋成長項目
                    <input
                      type="search"
                      value={growthSearch}
                      onChange={(e) => setGrowthSearch(e.target.value)}
                      placeholder="例如：安撫、靈視、鈴"
                      aria-label="搜尋成長項目"
                      className="glass mt-1 min-h-11 w-full rounded-xl px-3 text-base"
                    />
                  </label>
                  {selected && (
                    <div className="glass glass-pink clip-corner mt-3 p-3.5" aria-label={`成長詳情${selected.name}`}>
                      <p className="font-black">
                        {selected.name}
                        <span className="ml-2 rounded bg-[#2ec4d8]/20 px-1.5 py-0.5 text-[11px] font-black text-[#0e7d99]">
                          {selected.purpose} · {statusOf(selected)}
                        </span>
                      </p>
                      <p className="mt-1 text-sm leading-relaxed">{selected.desc}</p>
                      <p className="mt-1 text-xs font-bold text-[var(--dim)]">來源：{selected.source}</p>
                      {preview && <p className="mt-1 text-sm font-black">{preview}</p>}
                      <button
                        type="button"
                        aria-label="去配裝頁處理呢項"
                        onClick={() =>
                          setGrowthTab(
                            selected.kind === "skill" ? "skills" : selected.kind === "equipment" ? "equip" : "talents",
                          )
                        }
                        className="btn-neon mt-2 min-h-11 w-full rounded-xl px-3 text-sm"
                      >
                        去{selected.kind === "skill" ? "技能配裝" : selected.kind === "equipment" ? "裝備四槽" : "天賦"}頁處理
                      </button>
                    </div>
                  )}
                  <ul className="mt-3 space-y-1.5" aria-label="成長項目列表">
                    {visible.map((item) => (
                      <li key={`${item.kind}-${item.id}`}>
                        <button
                          type="button"
                          aria-label={`睇成長項目${item.name}詳情`}
                          aria-pressed={growthSelected === item.id}
                          onClick={() => setGrowthSelected(item.id)}
                          className="glass clip-corner flex min-h-12 w-full items-center gap-2 px-3 py-2 text-left"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-black">{item.name}</span>
                            <span className="block truncate text-xs font-bold text-[var(--dim)]">
                              {item.purpose} · {item.source}
                            </span>
                          </span>
                          <span className="shrink-0 rounded-full bg-[#f2b83c]/25 px-2 py-1 text-xs font-black">
                            {statusOf(item)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {visible.length === 0 && (
                    <p className="mt-3 text-sm font-bold text-[var(--dim)]">
                      搵唔到符合嘅項目，試下清走搜尋或者揀「全部」。
                    </p>
                  )}
                </div>
              );
            })()}

            {growthTab === "skills" && (
              <>
            <div className="glass clip-corner mb-5 p-3.5" aria-label="技能配裝">
              <h2 className="font-serif text-lg font-black">技能配裝 · 2 主動槽</h2>
              <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
                戰鬥只出入槽嘅主動技（每場一次）。已學主動技撳入槽，兩格滿嗰陣新入嘅換走第一格；
                再撳已入槽嘅就卸下。被動技能學咗即生效，唔使入槽。
              </p>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                {game.activeSlots.map((id, i) => (
                  <p key={i} className="rounded-xl border-2 border-[#6b4226]/40 bg-white/60 px-3 py-2 text-sm font-black" aria-label={`主動技槽${i + 1}`}>
                    槽 {i + 1}：{id ? SKILLS.find((sk) => sk.id === id)?.name : "空"}
                  </p>
                ))}
              </div>
              {SKILLS.filter((sk) => sk.tag === "主動").map((sk) => {
                const learned = game.skills.includes(sk.id);
                const slotted = game.activeSlots.includes(sk.id);
                return (
                  <button
                    key={sk.id}
                    type="button"
                    disabled={!learned}
                    aria-label={`${slotted ? "卸下主動技" : "入槽主動技"}${sk.name}`}
                    aria-pressed={slotted}
                    onClick={() =>
                      setGame((g) =>
                        g && g.skills.includes(sk.id)
                          ? { ...g, activeSlots: toggleActiveSlot(g.activeSlots, sk.id) }
                          : g,
                      )
                    }
                    className={`mt-1.5 min-h-11 w-full rounded-xl px-3 text-left text-sm font-black disabled:opacity-45 ${slotted ? "btn-neon" : "btn-ghost"}`}
                  >
                    {slotted ? "✓ 入槽" : learned ? "入槽" : "未學"} · {sk.name}——{sk.desc}
                  </button>
                );
              })}
            </div>
            <h2 className="font-serif text-xl font-bold">
              技能樹 · 三職業九分支
            </h2>
            <p className="mt-1 text-sm text-[var(--dim)]">
              每職業 3 分支、每分支 5 節點逐層解鎖；<b>跨系混搭</b>——其他職業分支都學得。
              可用技能點：<b>{game.skillPoints}</b>（已學 {game.skills.length} 個）。
              主動技入戰鬥按鈕、探索技能強化靈視同街道、連鎖節點強化連續換招。
              洗點平價：{RESPEC_COST} 夜巡幣全重置，隨便試混搭。
            </p>
            {CLASSES.map((c) => (
              <details key={c.id} className="mt-6" open={skillClassOpen[c.id] ?? c.id === game.classId} onToggle={(e) => setSkillClassOpen((v) => ({ ...v, [c.id]: (e.target as HTMLDetailsElement).open }))}>
                <summary className="cursor-pointer list-none">
                <h3 className="font-serif text-lg font-black">
                  {c.name}
                  {c.id === game.classId ? (
                    <span className="ml-2 rounded bg-[#f2506e]/25 px-2 py-0.5 text-xs font-black text-[#ffb3c2]">本職</span>
                  ) : (
                    <span className="ml-2 rounded bg-[#2ec4d8]/20 px-2 py-0.5 text-xs font-black text-[#7ce7f5]">跨系可學</span>
                  )}
                  <span className="ml-2 text-xs font-bold text-white/50">撳開／收起</span>
                </h3>
                </summary>
                {SKILL_BRANCHES.filter((b) => b.classId === c.id).map((b) => {
                  const nodes = SKILLS.filter((sk) => sk.classId === c.id && sk.branch === b.branch)
                    .sort((x, y) => x.tier - y.tier);
                  const learned = nodes.filter((n) => game.skills.includes(n.id)).length;
                  return (
                    <div key={b.branch} className="mt-3">
                      <p className="text-sm font-black">
                        {b.branch}分支
                        <span className="ml-2 font-normal text-white/55">{b.desc} · {learned}/5</span>
                      </p>
                      <ol className="relative mt-2 space-y-2">
                        <span aria-hidden className="absolute bottom-5 left-[19px] top-5 w-0.5 bg-gradient-to-b from-[#2ec4d8] via-[#9a6ae0] to-[#f2506e] opacity-50" />
                        {nodes.map((skill, i) => {
                          const owned = game.skills.includes(skill.id);
                          const prev = nodes[i - 1];
                          const unlockedNode = !prev || game.skills.includes(prev.id);
                          const canLearn = !owned && game.skillPoints > 0 && unlockedNode;
                          const kindColor =
                            skill.kind === "線索" ? "#ffd23c" : skill.kind === "生存" ? "#2ec4d8" : "#3ec98f";
                          return (
                            <li key={skill.id} className="relative flex items-stretch gap-2.5 pl-0.5">
                              <span
                                aria-hidden
                                className={`layer-hud flex h-10 w-10 shrink-0 items-center justify-center self-center rounded-full font-serif text-base font-black ${
                                  owned
                                    ? "bg-gradient-to-br from-[#f2506e] to-[#9a6ae0] text-white shadow-[0_0_16px_rgba(242,80,110,0.8)]"
                                    : canLearn
                                      ? "node-pulse bg-[#0a2a3a] text-[#2ec4d8]"
                                      : "bg-[#141a30] text-white/35"
                                }`}
                                style={{ border: `2px solid ${owned ? "#ff5ca8" : canLearn ? "#2ec4d8" : "#26305a"}` }}
                              >
                                {owned ? "✓" : skill.tier}
                              </span>
                              <div
                                className={`glass clip-corner flex flex-1 items-center gap-2.5 p-3 ${owned ? "glass-pink" : ""} ${!owned && !unlockedNode ? "opacity-55" : ""}`}
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="font-black">
                                    {skill.name}
                                    <span
                                      className="ml-2 rounded px-1.5 py-0.5 text-[11px] font-black"
                                      style={{ background: `${kindColor}22`, color: kindColor }}
                                    >
                                      {skill.kind}型
                                    </span>
                                    {skill.tag && (
                                      <span className="ml-1.5 rounded bg-[#9a6ae0]/25 px-1.5 py-0.5 text-[11px] font-black text-[#e3c8ff]">
                                        {skill.tag === "主動" ? "✦ 主動技" : skill.tag === "探索" ? "◎ 探索" : "∞ 連鎖"}
                                      </span>
                                    )}
                                    {skill.classId !== game.classId && (
                                      <span className="ml-1.5 rounded bg-[#2ec4d8]/20 px-1.5 py-0.5 text-[11px] font-black text-[#7ce7f5]">跨系</span>
                                    )}
                                  </p>
                                  <p className="mt-0.5 text-sm text-white/70">{skill.desc}</p>
                                  {!owned && !unlockedNode && prev && (
                                    <p className="mt-0.5 text-xs text-white/45">先學上一層「{prev.name}」</p>
                                  )}
                                </div>
                                {!owned && (
                                  <button
                                    type="button"
                                    disabled={!canLearn}
                                    aria-label={`學習技能${skill.name}（${c.name}${b.branch}分支第 ${skill.tier} 層）`}
                                    onClick={() =>
                                      // 函數式更新 + 內部再驗：連續快撳唔會重複學或扣到負技能點
                                      setGame((g) =>
                                        g && !g.skills.includes(skill.id) && g.skillPoints > 0
                                          ? {
                                              ...g,
                                              skills: [...g.skills, skill.id],
                                              skillPoints: g.skillPoints - 1,
                                              // 新學主動技有空槽就自動入槽，唔使學完仲要搵配裝
                                              activeSlots:
                                                skill.tag === "主動" && g.activeSlots.includes(null)
                                                  ? toggleActiveSlot(g.activeSlots, skill.id)
                                                  : g.activeSlots,
                                            }
                                          : g,
                                      )
                                    }
                                    className="btn-cyan min-h-11 shrink-0 rounded-xl px-3.5"
                                  >
                                    學習
                                  </button>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  );
                })}
              </details>
            ))}
            <button
              type="button"
              disabled={game.skills.length === 0 || game.coins < RESPEC_COST}
              onClick={() =>
                setGame((g) =>
                  g && g.skills.length > 0 && g.coins >= RESPEC_COST
                    ? {
                        ...g,
                        coins: g.coins - RESPEC_COST,
                        skillPoints: g.skillPoints + g.skills.length,
                        skills: [],
                        activeSlots: [null, null],
                      }
                    : g,
                )
              }
              className="mt-5 min-h-12 w-full glass px-4 font-bold disabled:opacity-40"
            >
              平價洗點：重置全部技能（{RESPEC_COST} 夜巡幣，退返 {game.skills.length} 點）
            </button>
              </>
            )}

            {growthTab === "equip" && (
              <>
            <div className="glass clip-corner p-3.5" aria-label="裝備四槽">
              <h2 className="font-serif text-lg font-black">裝備四槽 · 鈴／爪／披風／護符</h2>
              <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
                四槽同時生效；每件裝備固定一個槽，同用途強件同槽（攻擊兩件同爪槽、安撫兩件同鈴槽），
                唔會疊加爆數值。固定裝備冇隨機詞綴，強化同套裝照舊。
              </p>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                {EQUIP_SLOTS.map((slot) => {
                  const id = game.equippedSlots[slot.id];
                  const def = id ? EQUIPMENT.find((e) => e.id === id) : undefined;
                  return (
                    <div key={slot.id} className="rounded-xl border-2 border-[#6b4226]/40 bg-white/60 px-3 py-2" aria-label={`${slot.name}槽`}>
                      <p className="text-sm font-black">
                        {slot.name}槽：{def ? `${def.name}${(game.equipLevels[def.id] ?? 0) > 0 ? ` +${game.equipLevels[def.id]}` : ""}` : "空"}
                      </p>
                      <p className="text-xs font-bold text-[var(--dim)]">
                        {def ? equipEffectText(def.id, game.equipLevels[def.id] ?? 0) : slot.desc}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
            <h3 className="mt-8 font-serif text-lg font-black">
              <span className="neon-pink-text">裝備背包</span>
              <span className="ml-2 text-sm font-normal text-white/60">
                背包 {bagCount(game)}/{BAG_CAPACITY} 格 · 圖鑑 {game.everOwned.length}/{EQUIPMENT.length} 件 · 夜巡幣強化 +1 至 +5
              </span>
            </h3>
            <div className="glass clip-corner mt-3 p-3.5 text-sm leading-relaxed">
              <p className="font-black">
                背包 {bagCount(game)}/{BAG_CAPACITY} 格
                <span aria-hidden className="ml-2 inline-flex gap-1 align-middle">
                  {Array.from({ length: BAG_CAPACITY }, (_, i) => (
                    <span key={i} className={`h-2.5 w-2.5 rounded-[3px] border border-[#6b4226]/50 ${i < bagCount(game) ? "bg-[#f2b83c]" : "bg-[#6b4226]/15"}`} />
                  ))}
                </span>
                {bagCount(game) >= BAG_CAPACITY ? (
                  <span className="ml-2 font-black text-[#c2185b]">背包爆滿！新掉落會自動分解換幣（唔會唔見），分解或者清背包騰位先入到新裝備。</span>
                ) : bagCount(game) >= BAG_CAPACITY - 2 ? (
                  <span className="ml-2 font-bold text-[#a85e00]">就爆滿，鎖定想留嘅，其餘可以一鍵分解。</span>
                ) : null}
              </p>
              <p className="mt-2 font-black">掉落點計</p>
              <p className="mt-1 text-[var(--dim)]">
                首通案件必掉該案招牌裝備；之後結案掉落率 {caseDropChance(stats.luck)}%（運氣 {stats.luck}，真相結局 +10%、推理全對 +10%、重訪 +15%、異色夜巡 +10%），
                雜魚快戰 {quickDropChance(stats.luck)}%。稀有度三級（邊框顏色＋音效一齊分）：
                {(Object.keys(RARITY_LABEL) as Rarity[]).map((r) => (
                  <span key={r} className="ml-1.5 rounded px-1.5 py-0.5 text-[11px] font-black text-white" style={{ background: RARITY_LABEL[r].color }}>
                    {RARITY_LABEL[r].name}
                  </span>
                ))}
                。新裝備先係未辨識（只知稀有度），辨識免費揭曉，掉落卡即刻同現裝備比較。
                重複掉落自動強化 +1，滿級換夜巡幣（{RARITY_LABEL.common.dupCoins}／{RARITY_LABEL.rare.dupCoins}／{RARITY_LABEL.legendary.dupCoins}）。
                分解換幣 {dismantleValue("common", 0)}／{dismantleValue("rare", 0)}／{dismantleValue("legendary", 0)}（強化每級再 +10）；
                🔒鎖定同裝備中嘅分解唔到，傳聞遺物辨識嗰陣自動鎖定。分解咗圖鑑記錄保留，掉落池仲會再出。
              </p>
              <p className="mt-2 font-black" aria-label={`裝備保底進度 ${game.dropPity}/${DROP_PITY_MAX}`}>
                保底進度 {game.dropPity}/{DROP_PITY_MAX}
                <span aria-hidden className="ml-2 inline-flex gap-1 align-middle">
                  {Array.from({ length: DROP_PITY_MAX }, (_, i) => (
                    <span key={i} className={`h-2.5 w-2.5 rotate-45 rounded-[2px] ${i < game.dropPity ? "bg-[#f2b83c]" : "bg-[#6b4226]/25"}`} />
                  ))}
                </span>
                <span className="ml-2 text-xs font-bold text-[var(--dim)]">
                  {game.dropPity >= DROP_PITY_MAX - 1 ? "下一宗結案必掉裝備！" : `連續 ${DROP_PITY_MAX - 1} 宗結案冇掉落，下一宗必掉`}
                </span>
              </p>
              {(() => {
                const commonPreview = clearBackpackPreview(game, "common");
                const allPreview = clearBackpackPreview(game);
                return (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      aria-label={`一鍵分解街坊日常裝備，${commonPreview.count} 件換 ${commonPreview.coins} 夜巡幣`}
                      disabled={commonPreview.count === 0}
                      onClick={() => {
                        if (armClear === "common") {
                          setArmClear(null);
                          equipAction("clear-common");
                        } else setArmClear("common");
                      }}
                      className="btn-ghost min-h-11 flex-1 rounded-xl px-3 text-sm disabled:opacity-40"
                    >
                      {armClear === "common"
                        ? `確認一鍵分解 ${commonPreview.count} 件街坊日常換 ${commonPreview.coins} 幣？`
                        : `一鍵分解街坊日常（${commonPreview.count} 件 · ${commonPreview.coins} 幣）`}
                    </button>
                    <button
                      type="button"
                      aria-label={`清背包，分解全部未鎖定未裝備裝備，${allPreview.count} 件換 ${allPreview.coins} 夜巡幣`}
                      disabled={allPreview.count === 0}
                      onClick={() => {
                        if (armClear === "all") {
                          setArmClear(null);
                          equipAction("clear-all");
                        } else setArmClear("all");
                      }}
                      className="btn-ghost min-h-11 flex-1 rounded-xl px-3 text-sm disabled:opacity-40"
                    >
                      {armClear === "all"
                        ? `確認清背包：分解 ${allPreview.count} 件換 ${allPreview.coins} 幣？（鎖定同裝備中 ${allPreview.protectedCount} 件唔郁）`
                        : `清背包（分解 ${allPreview.count} 件 · ${allPreview.coins} 幣）`}
                    </button>
                    {armClear && (
                      <button
                        type="button"
                        aria-label="取消分解"
                        onClick={() => setArmClear(null)}
                        className="btn-cyan min-h-11 rounded-xl px-3 text-sm"
                      >
                        取消
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>

            {game.unidentified.length > 0 && (
              <>
                <h4 className="mt-5 font-serif font-black">未辨識裝備（{game.unidentified.length} 份，佔背包格）</h4>
                <ul className="mt-2 space-y-2">
                  {[...new Set(game.unidentified)].map((id) => {
                    const def = EQUIPMENT.find((e) => e.id === id);
                    if (!def) return null;
                    const copies = game.unidentified.filter((x) => x === id).length;
                    const rc = RARITY_LABEL[def.rarity];
                    return (
                      <li key={id} className="glass clip-corner p-3" style={{ borderColor: rc.color }}>
                        <p className="font-bold">
                          ？ 未辨識裝備{copies > 1 ? ` ×${copies}` : ""}
                          <span className="ml-1.5 rounded px-1.5 py-0.5 align-middle text-[11px] font-black text-white" style={{ background: rc.color }}>
                            {rc.name}
                          </span>
                        </p>
                        <p className="mt-0.5 text-sm text-[var(--dim)]">
                          邊框同音效話你知稀有度，係乜要辨識先知。辨識免費{copies > 1 ? `，多出 ${copies - 1} 份自動轉強化` : ""}；唔想要可以直接分解換幣。
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            aria-label={`辨識未辨識${rc.name}裝備`}
                            onClick={() => equipAction("identify", id)}
                            className="btn-neon min-h-10 flex-1 rounded-xl px-3 text-sm"
                          >
                            🔍 辨識（免費）
                          </button>
                          <button
                            type="button"
                            aria-label={`分解未辨識${rc.name}裝備換夜巡幣`}
                            onClick={() => {
                              if (armDismantle === `u:${id}`) {
                                setArmDismantle(null);
                                equipAction("dismantle-unidentified", id);
                              } else setArmDismantle(`u:${id}`);
                            }}
                            className="btn-ghost min-h-10 rounded-xl px-3 text-sm"
                          >
                            {armDismantle === `u:${id}`
                              ? `確認分解換 ${dismantleValue(def.rarity, 0) * copies} 幣？`
                              : `分解換 ${dismantleValue(def.rarity, 0) * copies} 幣`}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}

            <div className="glass clip-corner mt-5 p-3.5">
              <h4 className="font-serif font-black">法器套裝（集齊一對生效，唔使裝備；分解一件即失效）</h4>
              <ul className="mt-2 space-y-1.5 text-sm leading-relaxed">
                {EQUIP_SETS.map((set) => {
                  const have = set.items.filter((id) => game.equipment.includes(id));
                  const missing = set.items.filter((id) => !game.equipment.includes(id));
                  return (
                    <li key={set.id}>
                      <b>{have.length >= 2 ? "✓" : "○"} {set.name}</b>（
                      {set.items
                        .map((id) => `${game.equipment.includes(id) ? "✓" : "○"}${EQUIPMENT.find((e) => e.id === id)?.name ?? id}`)
                        .join("＋")}
                      ）：{set.bonusText}
                      {have.length >= 2
                        ? " — 生效中"
                        : missing.length > 0
                          ? ` — 差「${missing.map((id) => EQUIPMENT.find((e) => e.id === id)?.name ?? id).join("、")}」（${missing.map((id) => EQUIPMENT.find((e) => e.id === id)?.source ?? "").join("；")}）`
                          : ""}
                    </li>
                  );
                })}
              </ul>
            </div>

            {game.equipment.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--dim)]">背包未有已辨識裝備。完成第一宗案件必掉招牌裝備（未辨識，辨識免費），之後結案同雜魚快戰都有機會掉落。</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {EQUIPMENT.filter((e) => game.equipment.includes(e.id)).map((e) => {
                  const lv = game.equipLevels[e.id] ?? 0;
                  const locked = game.lockedEquipment.includes(e.id);
                  const set = EQUIP_SETS.find((x) => (x.items as readonly string[]).includes(e.id));
                  const setHave = set ? set.items.filter((id) => game.equipment.includes(id)).length : 0;
                  return (
                    <li key={e.id} className="glass clip-corner p-3" style={{ borderColor: RARITY_LABEL[e.rarity].color }}>
                      <div className="flex items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="font-bold">
                            {e.name}{lv > 0 ? ` +${lv}` : ""}
                            <span className="ml-1.5 rounded px-1.5 py-0.5 align-middle text-[11px] font-black text-white" style={{ background: RARITY_LABEL[e.rarity].color }}>
                              {RARITY_LABEL[e.rarity].name}
                            </span>{" "}
                            <span className="text-sm font-normal text-[#ff5ca8]">{equipEffectText(e.id, lv)}</span>
                            {locked && <span className="ml-1 align-middle text-xs" aria-label="已鎖定">🔒</span>}
                          </p>
                          <p className="text-sm text-[var(--dim)]">{e.desc}</p>
                          {set && (
                            <p className="mt-0.5 text-xs font-bold text-[var(--dim)]">
                              {set.name} {setHave}/2{setHave >= 2 ? `（集齊，${set.bonusText}生效）` : `（差「${EQUIPMENT.find((x) => (set.items as readonly string[]).includes(x.id) && !game.equipment.includes(x.id))?.name ?? ""}」集齊，${set.bonusText}）`}
                            </p>
                          )}
                          {!isEquippedId(game.equippedSlots, e.id) && (() => {
                            const slotId = EQUIP_SLOT[e.id];
                            const occupant = slotId ? game.equippedSlots[slotId] : null;
                            const slotName = EQUIP_SLOTS.find((x) => x.id === slotId)?.name ?? "";
                            return (
                              <p className="mt-0.5 text-xs font-bold text-[var(--dim)]" aria-label={`比較${e.name}同${slotName}槽現裝備`}>
                                {slotName}槽 vs 現裝備{occupant ? `「${EQUIPMENT.find((x) => x.id === occupant)?.name}」${equipEffectText(occupant, game.equipLevels[occupant] ?? 0)}` : "（空槽，裝上即生效）"}：{compareVerdict(e.id, lv, occupant, occupant ? (game.equipLevels[occupant] ?? 0) : 0, game.equipment)}
                              </p>
                            );
                          })()}
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          aria-label={`${isEquippedId(game.equippedSlots, e.id) ? "卸下" : "裝備"}${e.name}`}
                          onClick={() => equipAction("equip", e.id)}
                          className="btn-neon min-h-10 flex-1 rounded-xl px-3 text-sm disabled:opacity-40"
                        >
                          {isEquippedId(game.equippedSlots, e.id)
                            ? `✓ ${EQUIP_SLOTS.find((x) => x.id === EQUIP_SLOT[e.id])?.name}槽裝備中（撳卸下）`
                            : `裝去${EQUIP_SLOTS.find((x) => x.id === EQUIP_SLOT[e.id])?.name}槽`}
                        </button>
                        <button
                          type="button"
                          aria-label={`強化${e.name}`}
                          disabled={lv >= 5 || game.coins < 30 * (lv + 1)}
                          onClick={() =>
                            // 函數式更新 + 內部再驗：連續快撳唔會重複扣幣或升過 +5
                            setGame((g) => {
                              if (!g || !g.equipment.includes(e.id)) return g;
                              const cur = g.equipLevels[e.id] ?? 0;
                              const cost = 30 * (cur + 1);
                              if (cur >= 5 || g.coins < cost) return g;
                              return {
                                ...g,
                                coins: g.coins - cost,
                                equipLevels: { ...g.equipLevels, [e.id]: cur + 1 },
                              };
                            })
                          }
                          className="btn-ghost min-h-10 rounded-xl px-3 text-sm disabled:opacity-40"
                        >
                          {lv >= 5 ? "強化滿級" : `強化 +${lv + 1}（${30 * (lv + 1)} 幣）`}
                        </button>
                        <button
                          type="button"
                          aria-label={`${locked ? "解鎖" : "鎖定"}${e.name}`}
                          aria-pressed={locked}
                          onClick={() => equipAction("lock", e.id)}
                          className="btn-ghost min-h-10 rounded-xl px-3 text-sm"
                        >
                          {locked ? "🔒 已鎖定" : "🔓 鎖定"}
                        </button>
                        <button
                          type="button"
                          aria-label={`分解${e.name}換夜巡幣`}
                          disabled={isEquippedId(game.equippedSlots, e.id) || locked}
                          title={isEquippedId(game.equippedSlots, e.id) ? "裝備緊，卸下先分解得" : locked ? "鎖定咗，解鎖先分解得" : undefined}
                          onClick={() => {
                            if (armDismantle === e.id) {
                              setArmDismantle(null);
                              equipAction("dismantle", e.id);
                            } else setArmDismantle(e.id);
                          }}
                          className="btn-ghost min-h-10 rounded-xl px-3 text-sm disabled:opacity-40"
                        >
                          {isEquippedId(game.equippedSlots, e.id)
                            ? "裝備中唔分解得"
                            : locked
                              ? "鎖定唔分解得"
                              : armDismantle === e.id
                                ? `確認分解換 ${dismantleValue(e.rarity, lv)} 幣？`
                                : `分解換 ${dismantleValue(e.rarity, lv)} 幣`}
                        </button>
                        {armDismantle === e.id && (
                          <button
                            type="button"
                            aria-label={`取消分解${e.name}`}
                            onClick={() => setArmDismantle(null)}
                            className="btn-cyan min-h-10 rounded-xl px-3 text-sm"
                          >
                            取消
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
              </>
            )}

            {growthTab === "talents" && (() => {
              const total = talentPointsTotal(game.level, Object.keys(game.cleared).length);
              const available = total - game.talents.length;
              return (
                <div aria-label="天賦">
                  <h2 className="font-serif text-xl font-bold">天賦 · 查案／行動／街坊</h2>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
                    天賦點 {available}/{total} 未用（每升 2 級 +1、每結一宗案 +1）。
                    逐系逐層解鎖，每個 1 點；同時裝備最多 {TALENT_EQUIP_MAX} 個，
                    第 4 層 Keystone 改規則有代價，同時最多 1 個（被動位）。
                    裝備咗先生效，洗點免費全退。
                  </p>
                  {TALENT_FAMILIES.map((family) => (
                    <div key={family} className="mt-4">
                      <h3 className="font-serif text-lg font-black">{family}系</h3>
                      <ul className="mt-2 space-y-1.5">
                        {TALENTS.filter((t) => t.family === family).map((t) => {
                          const unlocked = game.talents.includes(t.id);
                          const equipped = game.equippedTalents.includes(t.id);
                          const canUnlock = !unlocked && available > 0 && talentUnlockable(t.id, game.talents);
                          return (
                            <li key={t.id} className={`glass clip-corner p-3 ${equipped ? "glass-pink" : ""}`}>
                              <p className="font-black">
                                第 {t.tier} 層 · {t.name}
                                {t.keystone && (
                                  <span className="ml-2 rounded bg-[#f2506e]/25 px-1.5 py-0.5 text-[11px] font-black text-[#c2185b]">
                                    Keystone
                                  </span>
                                )}
                                <span className="ml-2 text-xs font-bold text-[var(--dim)]">
                                  {equipped ? "生效中" : unlocked ? "已解鎖未裝" : "未解鎖"}
                                </span>
                              </p>
                              <p className="mt-0.5 text-sm">好處：{t.benefit}</p>
                              {t.cost && <p className="mt-0.5 text-sm font-black text-[#c2185b]">代價：{t.cost}</p>}
                              {!unlocked && !talentUnlockable(t.id, game.talents) && (
                                <p className="mt-0.5 text-xs font-bold text-[var(--dim)]">先解鎖同系上一層</p>
                              )}
                              <div className="mt-2 flex gap-1.5">
                                {!unlocked ? (
                                  <button
                                    type="button"
                                    disabled={!canUnlock}
                                    aria-label={`解鎖天賦${t.name}`}
                                    onClick={() =>
                                      setGame((g) => {
                                        if (!g) return g;
                                        const tot = talentPointsTotal(g.level, Object.keys(g.cleared).length);
                                        if (g.talents.length >= tot || !talentUnlockable(t.id, g.talents)) return g;
                                        return { ...g, talents: [...g.talents, t.id] };
                                      })
                                    }
                                    className="btn-cyan min-h-11 flex-1 rounded-xl px-3 text-sm disabled:opacity-40"
                                  >
                                    解鎖（1 天賦點）
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    aria-label={`${equipped ? "卸下天賦" : "裝備天賦"}${t.name}`}
                                    aria-pressed={equipped}
                                    onClick={() =>
                                      setGame((g) => {
                                        if (!g) return g;
                                        const next = toggleEquippedTalent(g.equippedTalents, g.talents, t.id);
                                        return next ? { ...g, equippedTalents: next } : g;
                                      })
                                    }
                                    className={`min-h-11 flex-1 rounded-xl px-3 text-sm font-black ${equipped ? "btn-neon" : "btn-ghost"}`}
                                  >
                                    {equipped ? "✓ 生效中（撳卸下）" : "裝備天賦"}
                                  </button>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                  <button
                    type="button"
                    disabled={game.talents.length === 0}
                    aria-label="免費重置全部天賦"
                    onClick={() => setGame((g) => (g ? { ...g, talents: [], equippedTalents: [] } : g))}
                    className="btn-ghost mt-5 min-h-12 w-full rounded-xl px-4 font-bold disabled:opacity-40"
                  >
                    免費重置天賦（退返 {game.talents.length} 點）
                  </button>
                </div>
              );
            })()}
          </section>
        )}

        {panelTab === "codex" && (
          <section aria-label="檔案圖鑑" className="mt-5 space-y-4">
            <h2 className="font-serif text-xl font-black"><span className="neon-cyan-text">傳聞檔案圖鑑</span></h2>
            <p className="text-sm text-[var(--dim)]">
              已查案件 {Object.keys(game.cleared).length}/{LOCATIONS.length} · 真相結局 {game.truthEndings} ·
              裏真相 {game.innerTruths.length}/{LOCATIONS.length} · 裝備圖鑑 {game.everOwned.length}/{EQUIPMENT.length}（背包 {bagCount(game)}/{BAG_CAPACITY} 格）·
              總夜巡 {game.battles} 場
            </p>
            {(() => {
              // 怪談貼紙簿：進度變貼紙拼貼——結案、異變、收集、錨點、抉擇、
              // 街坊、裝備各一張；真相結局金邊、裏真相彩邊，未攞到係灰影未貼上。
              type Sticker = {
                id: string; glyph: string; name: string; got: boolean;
                tier: "gold" | "rainbow" | "plain"; desc: string; hint: string; color: string;
              };
              const stickers: Sticker[] = [
                ...LOCATIONS.map((loc) => ({
                  id: `case-${loc.id}`,
                  glyph: "巡",
                  name: loc.name,
                  got: Boolean(game.cleared[loc.id]),
                  tier: (game.innerTruths.includes(loc.id)
                    ? "rainbow"
                    : game.cleared[loc.id] === "truth"
                      ? "gold"
                      : "plain") as Sticker["tier"],
                  desc: game.innerTruths.includes(loc.id)
                    ? "裏真相貼紙：三重推理全對，怪事真正安息。"
                    : game.cleared[loc.id] === "truth"
                      ? "真相貼紙：證物齊全結案。"
                      : "硬贏貼紙：怪事退咗，檔案未齊——儲滿真相再查一次可以升級金邊。",
                  hint: `去街道跟金光柱調查「${loc.name}」，或者開靈視搵線索。`,
                  color: "#f2506e",
                })),
                ...ANOMALIES.map((a) => ({
                  id: a.id,
                  glyph: "異",
                  name: a.title.replace("異變 — ", ""),
                  got: game.anomaliesDone.includes(a.id),
                  tier: "plain" as const,
                  desc: a.body,
                  hint: "街道紫色紙符標記，開靈視偵測最近線索會指向佢。",
                  color: "#9a6ae0",
                })),
                {
                  id: "set-talisman", glyph: "符", name: "平安符全套",
                  got: COLLECTIBLES.filter((c) => c.questId === "sq-talisman" && game.collected.includes(c.id)).length >= 5,
                  tier: "gold" as const,
                  desc: "五張平安符貼返原位，街道靜咗少少。",
                  hint: `已拾 ${COLLECTIBLES.filter((c) => c.questId === "sq-talisman" && game.collected.includes(c.id)).length}/5，黃色紙符散佈街道，開靈視搵。`,
                  color: "#f2b83c",
                },
                {
                  id: "set-shards", glyph: "霓", name: "霓虹招牌拼圖",
                  got: COLLECTIBLES.filter((c) => c.questId === "sq-shards" && game.collected.includes(c.id)).length >= 6,
                  tier: "rainbow" as const,
                  desc: "六塊霓虹碎片拼返「夜巡」招牌，掛喺茶餐廳門口。",
                  hint: `已拾 ${COLLECTIBLES.filter((c) => c.questId === "sq-shards" && game.collected.includes(c.id)).length}/6，碎片喺貓道高處，爬竹棚上貓道搵。`,
                  color: "#2ec4d8",
                },
                {
                  id: "set-notes", glyph: "頁", name: "夜巡筆記（完整）",
                  got: game.noteFragments.length >= NOTE_FRAGMENTS.length,
                  tier: "rainbow" as const,
                  desc: "八頁碎片拼返前任夜巡黑貓嘅完整筆記：「失物與回聲，下一章由你寫。」主線 B 第一章喺失物招領板接，筆記唔集齊都做得。",
                  hint: `已拾 ${game.noteFragments.length}/${NOTE_FRAGMENTS.length} 頁，薄荷色紙頁散佈街道同貓道，第一案結案後開放；圖鑑下面逐頁有位置提示。`,
                  color: "#7fe0c3",
                },
                ...PATROL_ANCHORS.map((a) => ({
                  id: `anchor-${a.id}`,
                  glyph: "◆",
                  name: a.label,
                  got: game.patrolMemories.includes(a.id),
                  tier: "plain" as const,
                  desc: a.memory,
                  hint: `${a.hint}（小地圖 ◇，企到高處先觸發）。`,
                  color: "#3ec98f",
                })),
                ...KEY_CHOICES.map((kc) => {
                  const side = game.keyChoices[kc.id];
                  return {
                    id: `kc-${kc.id}`,
                    glyph: side === "trust" ? "等" : side === "private" ? "獨" : "抉",
                    name: kc.title,
                    got: Boolean(side),
                    tier: (side === "trust" ? "gold" : "plain") as Sticker["tier"],
                    desc: side
                      ? `後果回應：${side === "trust" ? kc.trustResponse : kc.privateResponse}永久證據「${side === "trust" ? kc.evidenceTrust.name : kc.evidencePrivate.name}」已入檔案。`
                      : "未到抉擇時刻。",
                    hint: "入指定案件之前，諗清楚俾唔俾人等你。",
                    color: "#ffb02e",
                  };
                }),
                ...COMPANIONS.map((c) => ({
                  id: `comp-${c.id}`,
                  glyph: c.name.slice(0, 1),
                  name: c.name,
                  got: Boolean(game.companionMemory[c.id]),
                  tier: "plain" as const,
                  desc: game.companionMemory[c.id]
                    ? `${c.trait}佢記住咗你嘅選擇：「${game.companionMemory[c.id]}」`
                    : c.trait,
                  hint: c.meetHint,
                  color: "#ff8fab",
                })),
                {
                  id: "loop-clear", glyph: "循", name: "尾班車循環",
                  got: game.loopPatrol.clears >= 1,
                  tier: (game.loopPatrol.clears >= 3 ? "gold" : "plain") as "gold" | "plain",
                  desc: `出到循環 ${game.loopPatrol.clears} 晚：第七下留空，你冇應、冇追，靠觀察行返出嚟。`,
                  hint: "去委託頁玩尾班車循環：細節唔同就回頭、全部正常就照行，連續啱 7 次。",
                  color: "#2ec4d8",
                },
                {
                  id: "board-links", glyph: "連", name: "線索連線板",
                  got: game.deductionLinks.length >= 1,
                  tier: (game.deductionLinks.length >= DEDUCTION_LINKS.length ? "rainbow" : game.deductionLinks.length >= 6 ? "gold" : "plain") as Sticker["tier"],
                  desc: `已連 ${game.deductionLinks.length}/${DEDUCTION_LINKS.length} 對線索，紅線將檔案講通晒。`,
                  hint: "結案之後去圖鑑線索連線板，揀兩條講緊同一件事嘅線索連埋。",
                  color: "#c2185b",
                },
                ...EQUIPMENT.map((e) => ({
                  id: `equip-${e.id}`,
                  glyph: "器",
                  name: e.name,
                  got: game.everOwned.includes(e.id),
                  tier: (e.rarity === "legendary" ? "gold" : "plain") as "gold" | "plain",
                  desc: `【${RARITY_LABEL[e.rarity].name}】${e.desc}（${e.bonus}）來源：${e.source}。`,
                  hint: `【${RARITY_LABEL[e.rarity].name}】來源：${e.source}。新掉落先係未辨識，辨識免費；重複掉落自動強化 +1；分解咗貼紙都保留。`,
                  color: RARITY_LABEL[e.rarity].color,
                })),
              ];
              const gotN = stickers.filter((s) => s.got).length;
              const sel = stickers.find((s) => s.id === stickerSel) ?? stickers.find((s) => s.got) ?? stickers[0];
              const rots = ["-2.5deg", "1.8deg", "-1.2deg", "2.6deg", "-3deg", "1.2deg"];
              return (
                <div className="glass clip-corner p-4">
                  <h3 className="font-serif font-black">
                    <span className="neon-pink-text">怪談貼紙簿</span>
                    <span className="ml-2 text-sm font-normal text-white/60">
                      已貼 {gotN}/{stickers.length} · 撳貼紙睇詳情
                    </span>
                  </h3>
                  <div
                    className="mt-3 grid grid-cols-3 gap-2.5 rounded-2xl p-3 sm:grid-cols-4"
                    style={{
                      background:
                        "repeating-linear-gradient(0deg, rgba(107,66,38,.07) 0 2px, transparent 2px 26px), linear-gradient(160deg,#fffaf0,#ffeecb)",
                      border: "2px dashed rgba(107,66,38,.45)",
                    }}
                    role="group"
                    aria-label="怪談貼紙簿拼貼"
                  >
                    {stickers.map((s, i) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setStickerSel(s.id)}
                        aria-pressed={sel?.id === s.id}
                        aria-label={s.got ? `貼紙：${s.name}，已貼上` : `貼紙：${s.name}，未貼上`}
                        className="flex min-h-24 flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-2 text-center transition-transform"
                        style={{
                          transform: `rotate(${rots[i % rots.length]}) scale(${sel?.id === s.id ? 1.06 : 1})`,
                          background: s.got ? "#fff6e3" : "rgba(138,106,82,.14)",
                          border:
                            s.tier === "rainbow" && s.got
                              ? "3px solid transparent"
                              : `3px solid ${s.got ? (s.tier === "gold" ? "#f2b83c" : "#6b4226") : "rgba(107,66,38,.35)"}`,
                          backgroundImage:
                            s.tier === "rainbow" && s.got
                              ? "linear-gradient(#fff6e3,#fff6e3), linear-gradient(120deg,#f2506e,#f2b83c,#3ec98f,#2ec4d8,#9a6ae0)"
                              : undefined,
                          backgroundOrigin: "border-box",
                          backgroundClip: s.tier === "rainbow" && s.got ? "padding-box, border-box" : undefined,
                          boxShadow: s.got
                            ? "0 3px 0 rgba(74,44,26,.45), 0 8px 16px rgba(6,12,32,.25)"
                            : "none",
                          opacity: s.got ? 1 : 0.62,
                        }}
                      >
                        <span
                          aria-hidden
                          className="flex h-10 w-10 items-center justify-center rounded-full font-serif text-lg font-black"
                          style={{
                            background: s.got ? s.color : "rgba(107,66,38,.25)",
                            color: s.got ? "#fff" : "#8a6a52",
                            border: "2.5px solid #6b4226",
                            textShadow: s.got ? "1px 1px 0 rgba(74,44,26,.5)" : "none",
                          }}
                        >
                          {s.got ? s.glyph : "？"}
                        </span>
                        <span className="w-full truncate text-[11px] font-black leading-tight text-[#4a2c1a]">
                          {s.got ? s.name : "未貼上"}
                        </span>
                        <span className="text-[9px] font-bold leading-none text-[#8a6a52]">
                          {s.got
                            ? s.tier === "rainbow"
                              ? "彩邊 · 裏真相級"
                              : s.tier === "gold"
                                ? "金邊"
                                : "已貼上"
                            : "灰影待貼"}
                        </span>
                      </button>
                    ))}
                  </div>
                  {sel && (
                    <div
                      role="status"
                      className="mt-3 rounded-xl px-3 py-2.5 text-sm leading-relaxed"
                      style={{ background: "rgba(255,246,227,.75)", border: "2px solid rgba(107,66,38,.4)", color: "#4a2c1a" }}
                    >
                      <b>{sel.got ? sel.name : `${sel.name}（未貼上）`}</b>
                      <span className="block">{sel.got ? sel.desc : `點攞：${sel.hint}`}</span>
                    </div>
                  )}
                </div>
              );
            })()}
            <div className="glass clip-corner p-4" aria-label="線索連線板">
              <h3 className="font-serif font-black">
                <span className="neon-pink-text">線索連線板</span>
                <span className="ml-2 text-sm font-normal text-white/60">
                  已連 {game.deductionLinks.length}/{DEDUCTION_LINKS.length} 對
                </span>
              </h3>
              <p className="mt-1 text-sm leading-relaxed">
                貓偵探做法：結案之後，將兩條講緊同一件事嘅線索用紅線連埋，揭一層檔案註解兼有獎勵（每對只派一次）。連錯冇罰；未結案嘅線索唔會喺度劇透。
              </p>
              {boardMsg && (
                <p role="status" className="mt-2 rounded-xl bg-[#f2506e]/12 px-3 py-2.5 text-sm font-bold leading-relaxed">
                  {boardMsg}
                </p>
              )}
              <div className="mt-3 space-y-3">
                {LOCATIONS.map((loc) => {
                  const clearedCase = Boolean(game.cleared[loc.id]);
                  const links = DEDUCTION_LINKS.filter((l) => l.locId === loc.id);
                  const doneLinks = links.filter((l) => game.deductionLinks.includes(l.id));
                  return (
                    <article
                      key={loc.id}
                      className="rounded-2xl px-3 py-3"
                      style={{ background: "rgba(255,246,227,.65)", border: "2px solid rgba(107,66,38,.35)" }}
                      aria-label={`線索連線板：${loc.name}`}
                    >
                      <p className="font-black">
                        {loc.name}
                        <span className="ml-2 text-xs font-bold">
                          {clearedCase ? `已連 ${doneLinks.length}/${links.length} 對` : "未結案，線索未上板"}
                        </span>
                      </p>
                      {clearedCase ? (
                        <>
                          <div className="mt-2 grid gap-2">
                            {loc.clues.map((clue, idx) => {
                              const selected = boardLocId === loc.id && boardSel.includes(idx);
                              const linked = doneLinks.some((l) => l.clues.includes(idx));
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  aria-pressed={selected}
                                  aria-label={`線索 ${idx + 1}：${clue}${linked ? "（已連線）" : ""}`}
                                  onClick={() => toggleBoardClue(loc.id, idx)}
                                  className="min-h-11 rounded-xl px-3 py-2 text-left text-sm leading-relaxed transition-transform active:scale-[0.99]"
                                  style={{
                                    background: selected ? "#ffd3de" : "#fff6e3",
                                    border: selected ? "3px solid #c2185b" : linked ? "3px solid #3ec98f" : "2.5px solid #6b4226",
                                    color: "#4a2c1a",
                                    boxShadow: "0 3px 0 rgba(74,44,26,.4)",
                                  }}
                                >
                                  <b>{selected ? "◆ 已揀 · " : linked ? "● 已連 · " : ""}線索 {idx + 1}</b>
                                  <span className="block">{clue}</span>
                                </button>
                              );
                            })}
                          </div>
                          {doneLinks.map((l) => (
                            <p key={l.id} className="mt-2 rounded-xl bg-[#3ec98f]/15 px-3 py-2 text-sm leading-relaxed">
                              <b>紅線 · {l.title}</b>
                              <span className="block">{l.insight}</span>
                            </p>
                          ))}
                        </>
                      ) : (
                        <p className="mt-1 text-sm">查完呢宗案返嚟，線索先會上板連線。</p>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
            <div className="glass clip-corner p-4">
              <h3 className="font-serif font-black"><span className="neon-pink-text">收集圖鑑</span></h3>
              <ul className="mt-2 space-y-1.5 text-sm">
                <li>平安符：{COLLECTIBLES.filter((c) => c.questId === "sq-talisman" && game.collected.includes(c.id)).length}/5</li>
                <li>霓虹碎片（貓道）：{COLLECTIBLES.filter((c) => c.questId === "sq-shards" && game.collected.includes(c.id)).length}/6</li>
                <li>街頭異變：{game.anomaliesDone.length}/{ANOMALIES.length}</li>
                <li>隨機街頭事件：{game.streetEventsSeen.length}/{STREET_EVENTS.length}</li>
                <li>支線完成：{game.questsDone.length}/{SIDE_QUESTS.length}（含職業專屬同連鎖怪談；完成位置留低場景痕跡小燈）</li>
                <li>巡夜記憶錨點：{game.patrolMemories.length}/{PATROL_ANCHORS.length}（竹棚／貓道高處 ◇）</li>
                <li>電車時間表分支：{game.tramBranches.length} 次（駛入／經過／離站／等車，每階段每日一次）</li>
                <li>尾班車循環：累計出到 {game.loopPatrol.clears} 晚（最佳連續 {game.loopPatrol.best}/{LOOP_CLEAR_STREAK}，去委託頁玩）</li>
                <li>線索連線：{game.deductionLinks.length}/{DEDUCTION_LINKS.length} 對（結案後喺上面連線板連）</li>
                <li>夜巡筆記碎片：{game.noteFragments.length}/{NOTE_FRAGMENTS.length} 頁（薄荷色紙頁，街道同貓道；集齊拼返完整筆記）</li>
              </ul>
              <h4 className="mt-3 font-serif font-bold">法器組合</h4>
              <ul className="mt-1.5 space-y-1 text-sm text-white/80">
                {EQUIP_SETS.map((set) => {
                  const have = set.items.filter((id) => game.equipment.includes(id)).length;
                  return (
                    <li key={set.id}>
                      {have >= 2 ? "✓" : "○"} {set.name}（{set.items.map((id) => EQUIPMENT.find((e) => e.id === id)?.name ?? id).join("＋")}）：{set.bonusText}
                      {have >= 2 ? " — 生效中" : ` — 而家 ${have}/2，集齊先生效（分解一件即失效）`}
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="glass clip-corner p-4" style={{ borderColor: "rgba(0,213,232,.5)" }}>
              <h3 className="font-serif font-black"><span className="neon-cyan-text">巡夜記憶 — 垂直地標錨點</span>
                <span className="ml-2 text-sm font-normal text-white/60">{game.patrolMemories.length}/{PATROL_ANCHORS.length}</span>
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-white/75">
                錨點全部喺現有竹棚同貓道高處（小地圖 ◇，未到訪空心青、到訪後實心金）。企到高處先觸發，地面行過唔算。
              </p>
              <ul className="mt-2 space-y-2 text-sm leading-relaxed">
                {PATROL_ANCHORS.map((a) => (
                  <li key={a.id} className={game.patrolMemories.includes(a.id) ? "text-white/90" : "text-white/45"}>
                    <b>{game.patrolMemories.includes(a.id) ? "◆" : "◇"} {a.label}：</b>
                    {game.patrolMemories.includes(a.id) ? a.memory : `未到訪 — ${a.hint}。`}
                  </li>
                ))}
              </ul>
            </div>
            <div className="glass clip-corner p-4" style={{ borderColor: "rgba(127,224,195,.6)" }}>
              <h3 className="font-serif font-black"><span className="text-[#0c7a55]">夜巡筆記碎片</span>
                <span className="ml-2 text-sm font-normal text-white/60">{game.noteFragments.length}/{NOTE_FRAGMENTS.length} 頁</span>
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-white/75">
                前任夜巡黑貓留低嘅筆記，八頁散落街道同貓道（薄荷色紙頁標記，第一案結案後開放）。
                拾起即讀一頁，集齊拼返完整筆記。
                {game.noteFragments.length >= NOTE_FRAGMENTS.length
                  ? "八頁齊晒——「失物與回聲，下一章由你寫。」"
                  : `仲差 ${NOTE_FRAGMENTS.length - game.noteFragments.length} 頁。`}
              </p>
              <ul className="mt-2 space-y-2 text-sm leading-relaxed">
                {NOTE_FRAGMENTS.map((n) => (
                  <li key={n.id} className={game.noteFragments.includes(n.id) ? "text-white/90" : "text-white/45"}>
                    <b>{game.noteFragments.includes(n.id) ? "▣" : "▢"} {n.title}：</b>
                    {game.noteFragments.includes(n.id) ? n.body : `未拾起 — ${n.hint}。`}
                  </li>
                ))}
              </ul>
            </div>
            <div className="glass clip-corner p-4" style={{ borderColor: "rgba(255,176,46,.55)" }}>
              <h3 className="font-serif font-black"><span className="text-[#ffb02e]">黑貓私心檔案</span>
                <span className="ml-2 text-sm font-normal text-white/60">
                  {LOCATIONS.filter((l) => game.cleared[l.id]).length}/{LOCATIONS.length} 頁
                </span>
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-white/75">
                黑貓嘅私心弱點係驚冇人等佢。每宗案嘅怪事都等緊某個人，逐宗結案，逐頁揭開黑貓點解夜巡。
                戰鬥中第一次安撫成功會觸發私心共鳴，真相 +6。
              </p>
              <ul className="mt-2 space-y-2 text-sm leading-relaxed">
                {LOCATIONS.map((loc, i) => (
                  <li key={loc.id} className={game.cleared[loc.id] ? "text-white/90" : "text-white/45"}>
                    <b>第 {i + 1} 頁 · {loc.name}：</b>
                    {game.cleared[loc.id] ? loc.catSecret : "未揭開 — 結案後先睇到。"}
                  </li>
                ))}
              </ul>
            </div>
            <div className="glass clip-corner p-4" style={{ borderColor: "rgba(255,176,46,.6)" }}>
              <h3 className="font-serif font-black"><span className="text-[#ffb02e]">關鍵抉擇</span>
                <span className="ml-2 text-sm font-normal text-white/60">
                  {Object.keys(game.keyChoices).length}/{KEY_CHOICES.length} 已定 · 信任 {Object.values(game.keyChoices).filter((v) => v === "trust").length} · 私心 {Object.values(game.keyChoices).filter((v) => v === "private").length}
                </span>
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-white/75">
                黑貓私心（驚冇人等，寧願自己死頂）vs 配角信任（犧牲時間同夜巡幣，俾人陪行）。
                非對稱代價：私心即時得益、延遲代價下一宗兌現；信任即時犧牲、延遲回報下一宗兌現。
                揀完永久證據即刻入檔案，唔可以刪，結局會按信任／私心次數回扣。
              </p>
              <ul className="mt-2 space-y-2 text-sm leading-relaxed">
                {KEY_CHOICES.map((kc) => {
                  const side = game.keyChoices[kc.id];
                  const comp = COMPANIONS.find((c) => c.id === kc.companionId);
                  const loc = LOCATIONS.find((l) => l.id === kc.locId);
                  return (
                    <li key={kc.id} className={side ? "text-white/90" : "text-white/50"}>
                      <b>{kc.title}</b>
                      <span className="text-white/55">（{loc?.name} · {comp?.name}）</span>
                      <span className="block">
                        {side === "trust"
                          ? `揀咗信任：犧牲夜巡幣等${comp?.name}陪行，佢喺場外守護你。`
                          : side === "private"
                            ? `揀咗私心：推開${comp?.name}自己去查，真相快但一個人面對。`
                            : unlocked(loc!)
                              ? "就快要揀——入案之前，諗清楚俾唔俾人等你。"
                              : "未到嗰宗案，抉擇仲喺前面等緊你。"}
                      </span>
                      {side && game.evidence.includes(kc.id) && (
                        <span className="mt-1 block rounded-lg border border-[#ffd23c]/45 bg-[#ffd23c]/10 px-2.5 py-1.5 text-[#ffe9a3]">
                          後果回應：{side === "trust" ? kc.trustResponse : kc.privateResponse}
                          <span className="block">永久證據「{side === "trust" ? kc.evidenceTrust.name : kc.evidencePrivate.name}」：</span>
                          {side === "trust" ? kc.evidenceTrust.desc : kc.evidencePrivate.desc}
                          <span className="block font-black">
                            {game.delayedApplied.includes(kc.id)
                              ? side === "trust"
                                ? "延遲回報已兌現（夜巡幣 +45、真相 +8）。"
                                : "延遲代價已兌現（下一宗怨氣 +8）。"
                              : side === "trust"
                                ? "延遲回報未兌現：下一宗案入場兌現（夜巡幣 +45、真相 +8）。"
                                : "延遲代價未兌現：下一宗案入場兌現（怨氣 +8）。"}
                          </span>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="glass clip-corner p-4">
              <h3 className="font-serif font-black"><span className="neon-cyan-text">常駐街坊</span>
                <span className="ml-2 text-sm font-normal text-white/60">記得你嘅選擇</span>
              </h3>
              <ul className="mt-2 space-y-2.5 text-sm leading-relaxed">
                {COMPANIONS.map((c) => (
                  <li key={c.id}>
                    <b className="text-[#ffb02e]">{c.name}</b>
                    <span className="text-white/60">（{c.role}）</span>
                    <span className="block text-white/80">{c.trait}</span>
                    <span className="block font-bold text-[#3ec98f]">
                      {game.companionMemory[c.id]
                        ? `記住咗你嘅選擇：「${game.companionMemory[c.id]}」`
                        : `未遇見 — ${c.meetHint}`}
                    </span>
                    {(() => {
                      const kc = KEY_CHOICES.find((k) => k.companionId === c.id);
                      const side = kc ? game.keyChoices[kc.id] : undefined;
                      return side ? (
                        <span className={`block font-black ${side === "trust" ? "text-[#ffb02e]" : "text-[#c77dff]"}`}>
                          {side === "trust"
                            ? `信任狀態：${c.name}會喺場外等你，分層提示同守護都開通。`
                            : `信任狀態：你推開過${c.name}，佢唔會嬲，但嗰宗案冇佢提示。`}
                        </span>
                      ) : null;
                    })()}
                  </li>
                ))}
              </ul>
              <h4 className="mt-3 font-serif font-bold">香港夜間規律檔案</h4>
              <ul className="mt-1.5 space-y-1 text-sm text-white/80">
                {LOCATIONS.map((loc) => (
                  <li key={loc.id}>
                    {game.cleared[loc.id] ? "✓" : "○"} {loc.nightRule.title}（{loc.name}）
                    {unlocked(loc)
                      ? `：${loc.nightRule.rhythm}三段預告 ◐${loc.nightRule.stages[0]} ◑${loc.nightRule.stages[1]} ●${loc.nightRule.stages[2]}`
                      : "：未解鎖"}
                  </li>
                ))}
              </ul>
            </div>
            {LOCATIONS.map((loc) => {
              const cleared = game.cleared[loc.id];
              return (
                <article key={loc.id} className="glass clip-corner p-4">
                  <h3 className="font-serif font-bold">{loc.name}</h3>
                  {cleared === "truth" ? (
                    <>
                      <p className="mt-2 text-sm leading-relaxed">{loc.codexPage}</p>
                      {game.innerTruths.includes(loc.id) ? (
                        <p className="mt-2 rounded-lg border border-[#ffd23c]/50 bg-[#ffd23c]/10 p-2.5 text-sm leading-relaxed text-[#ffe9a3]">
                          {loc.innerTruth}
                        </p>
                      ) : (
                        <p className="mt-2 text-xs text-white/55">推理全對再達成真相結局，可以解鎖裏真相頁。</p>
                      )}
                    </>
                  ) : cleared === "hard" ? (
                    <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
                      你逼退咗怪事，但檔案仲差一頁。儲滿真相再打一次，先解鎖完整檔案。
                    </p>
                  ) : (
                    <p className="mt-2 text-sm text-[var(--dim)]">未查嘅案件。完成調查後呢度會多一頁檔案。</p>
                  )}
                  {loc.id === FIRST_CASE_SLICE.caseId &&
                    firstCaseChoiceDef(game) &&
                    (() => {
                      const choice = firstCaseChoiceDef(game)!;
                      return (
                        <div className="mt-2 rounded-lg border border-[#0e7d99]/45 bg-[#dff7f2]/80 p-2.5 text-sm leading-relaxed">
                          <p className="font-black text-[#0b4a5c]">
                            第一案五段記錄：聽聲→查證→靈視→抉擇→入案 · {choice.outcomeTitle}
                          </p>
                          <p className="mt-0.5 text-[#315b66]">
                            你揀咗「{choice.label}」。{choice.outcome}
                          </p>
                          <p className="mt-1 font-bold text-[#315b66]">
                            評價：{firstCaseChoiceProfile(choice.id).style}（風險 {firstCaseChoiceProfile(choice.id).risk}/5 · 回報 {firstCaseChoiceProfile(choice.id).reward}/5）。
                            {cleared
                              ? `結案獎勵已兌現：${firstCaseRewardText(choice.clearReward[cleared === "truth" ? "truth" : "hard"])}。`
                              : `待兌現：真相結案派${firstCaseRewardText(choice.clearReward.truth)}／硬贏派${firstCaseRewardText(choice.clearReward.hard)}。`}
                          </p>
                          {cleared && (
                            <p className="mt-1 font-bold text-[#315b66]">
                              {cleared === "truth" ? choice.endingTruth : choice.endingHard}
                            </p>
                          )}
                        </div>
                      );
                    })()}
                </article>
              );
            })}
            <h3 className="pt-2 font-serif text-lg font-bold">
              裝備圖鑑
              <span className="ml-2 text-sm font-normal text-white/60">{game.everOwned.length}/{EQUIPMENT.length} 件 · 背包 {bagCount(game)}/{BAG_CAPACITY} 格（分解咗圖鑑記錄保留）</span>
            </h3>
            <ul className="grid grid-cols-2 gap-3">
              {EQUIPMENT.map((e) => {
                const owned = game.equipment.includes(e.id);
                const seen = game.everOwned.includes(e.id);
                const unidentified = game.unidentified.includes(e.id);
                const set = EQUIP_SETS.find((x) => (x.items as readonly string[]).includes(e.id));
                return (
                  <li key={e.id} className="glass clip-corner p-3" style={{ borderColor: RARITY_LABEL[e.rarity].color }}>
                    <p className="font-bold">
                      {unidentified && !owned ? "？ 未辨識" : seen ? e.name : "？？？"}
                      {owned && (game.equipLevels[e.id] ?? 0) > 0 ? ` +${game.equipLevels[e.id]}` : ""}
                      <span className="ml-1.5 rounded px-1.5 py-0.5 align-middle text-[11px] font-black text-white" style={{ background: RARITY_LABEL[e.rarity].color }}>
                        {RARITY_LABEL[e.rarity].name}
                      </span>
                      {game.lockedEquipment.includes(e.id) && <span className="ml-1 align-middle text-xs" aria-label="已鎖定">🔒</span>}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
                      {unidentified && !owned
                        ? "喺背包未辨識，去技能頁裝備欄免費辨識。"
                        : seen
                          ? `${e.desc}（${equipEffectText(e.id, game.equipLevels[e.id] ?? 0)}）${owned ? (isEquippedId(game.equippedSlots, e.id) ? " · 裝備中" : " · 背包中") : " · 已分解（記錄保留，掉落池仲會再出）"}`
                          : "未獲得。新掉落先係未辨識，辨識免費。"}
                      {set && <span className="block">{set.name}（{set.bonusText}）</span>}
                      <span className="block">來源：{e.source}</span>
                    </p>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {panelTab === "daily" && (
          <section aria-label="每日夜巡" className="mt-5">
            <h2 className="font-serif text-xl font-black"><span className="neon-cyan-text">每日夜巡委託</span></h2>
            <p className="mt-1 text-sm text-[var(--dim)]">
              低壓力委託，唔綁主線、唔做都唔罰。香港時間每日更新一個街坊小事件，順手做有經驗同夜巡幣。連續夜巡：{game.daily.streak} 晚（斷咗重新計過）。
            </p>
            <article className="mt-4 glass clip-corner p-4">
              <h3 className="font-serif text-lg font-bold">{dailyEvent.title}</h3>
              <p className="mt-2 leading-relaxed">{dailyEvent.story}</p>
              {dailyDone ? (
                <p className="mt-4 rounded-xl bg-[#f2506e]/15 p-3 font-bold">
                  今晚委託完成，聽晚再嚟。唔做都冇所謂，主線等緊你。
                </p>
              ) : (
                <div className="mt-4 space-y-2">
                  {dailyEvent.choices.map((c, i) => (
                    <button
                      key={c.label}
                      type="button"
                      onClick={() => doDaily(i)}
                      className="min-h-12 w-full rounded-xl btn-neon px-4 text-left"
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              )}
            </article>

            <article className="mt-4 glass clip-corner p-4" aria-label="同類對照">
              <h3 className="font-serif text-lg font-bold">同行筆記 · 對照完借咗乜</h3>
              <p className="mt-1 text-sm leading-relaxed">
                對照過同類遊戲嘅做法，借玩法骨架、唔抄內容，全部改寫入返夜巡自己嘅案件世界：
              </p>
              <ul className="mt-2 space-y-2 text-sm leading-relaxed">
                <li><b>《零點夜巡》式異常循環</b> → 下面「尾班車循環」：同一月台重複行、細節變咗就回頭。唔同嘅係唔卡主線、錯咗講明邊度唔同，每日一次獎勵。</li>
                <li><b>《Paranormal HK》式潛行</b> → 戰鬥「屏息潛行」（更多招式入面）：收起存在感降警戒、下次調查真相 +8。唔同嘅係唔做全程躲藏，入 ATB 同閃避分工——潛行唔打斷蓄力。</li>
                <li><b>《Cat Meoir》式貓偵探</b> → 圖鑑「線索連線板」：結案後將兩條線索連埋揭檔案註解。唔同嘅係唔劇透未結案，連錯冇罰。</li>
              </ul>
            </article>

            <article className="mt-4 glass clip-corner p-4" aria-label="尾班車循環">
              <h3 className="font-serif text-lg font-bold">
                尾班車循環
                <span className="ml-2 text-sm font-normal">
                  {loopClearedToday ? "今晚已出到循環 ✓" : "今晚未出到循環"} · 最佳連續 {game.loopPatrol.best}/{LOOP_CLEAR_STREAK} · 累計出到 {game.loopPatrol.clears} 晚
                </span>
              </h3>
              <p className="mt-1 text-sm leading-relaxed">
                同一個月台行完又行：場景有細節唔同咗就<b>即刻回頭</b>，全部正常就<b>照行</b>。
                連續判斷啱 {LOOP_CLEAR_STREAK} 次出到循環，每日第一次有經驗 +{60 + game.level * 6}、夜巡幣 +{40 + game.level * 4}；之後練習唔派獎。判斷錯唔罰，會講明邊度唔同，循環由頭嚟過。
              </p>
              <details className="mt-2 rounded-xl border border-[rgba(107,66,38,.4)] px-3 py-2">
                <summary className="cursor-pointer text-sm font-black">正常月台應該係點（隨時翻查）</summary>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed">
                  {LOOP_DETAILS.map((d) => (
                    <li key={d.id}>{d.normal}</li>
                  ))}
                </ul>
              </details>
              {!loopRun ? (
                <button
                  type="button"
                  onClick={startLoop}
                  className="btn-neon mt-3 min-h-12 w-full rounded-xl px-4"
                  aria-label="入尾班車循環，連續判斷啱七次出到循環"
                >
                  入循環（連續啱 {LOOP_CLEAR_STREAK} 次）
                </button>
              ) : (
                <div className="mt-3">
                  <p className="flex items-center gap-1.5" aria-label={`循環連續判斷啱 ${loopRun.streak} 次，目標 ${LOOP_CLEAR_STREAK} 次`}>
                    {Array.from({ length: LOOP_CLEAR_STREAK }, (_, i) => (
                      <span
                        key={i}
                        aria-hidden
                        className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-black"
                        style={{
                          background: i < loopRun.streak ? "#3ec98f" : "rgba(138,106,82,.18)",
                          color: i < loopRun.streak ? "#fff" : "#8a6a52",
                          border: "2.5px solid #6b4226",
                        }}
                      >
                        {i + 1}
                      </span>
                    ))}
                    <span className="ml-1 text-sm font-black">連續 {loopRun.streak}/{LOOP_CLEAR_STREAK}</span>
                  </p>
                  {!loopRun.done && (
                    <ul className="mt-3 space-y-2" aria-label="今回合月台場景">
                      {loopRun.round.details.map((d) => (
                        <li
                          key={d.id}
                          className="rounded-xl px-3 py-2.5 text-[15px] leading-relaxed"
                          style={{ background: "rgba(255,246,227,.8)", border: "2px solid rgba(107,66,38,.35)" }}
                        >
                          {d.text}
                        </li>
                      ))}
                    </ul>
                  )}
                  <p role="status" className="mt-3 rounded-xl bg-[#2ec4d8]/15 px-3 py-2.5 text-sm font-bold leading-relaxed">
                    {loopRun.feedback}
                  </p>
                  {loopRun.done ? (
                    <button
                      type="button"
                      onClick={startLoop}
                      className="btn-cyan mt-3 min-h-12 w-full rounded-xl px-4"
                      aria-label="再玩一輪尾班車循環練習"
                    >
                      再玩一輪（練習，唔派獎）
                    </button>
                  ) : (
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => chooseLoop("forward")}
                        className="btn-cyan min-h-14 rounded-xl px-3"
                        aria-label="全部正常，照行去月台尾"
                      >
                        ● 照行去月台尾
                        <span className="btn-sub block text-[11px] font-normal opacity-80">全部細節正常先揀</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => chooseLoop("back")}
                        className="btn-neon min-h-14 rounded-xl px-3"
                        aria-label="有細節唔同，即刻回頭"
                      >
                        ▲ 即刻回頭
                        <span className="btn-sub block text-[11px] font-normal opacity-90">有一個細節唔同就揀</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </article>
          </section>
        )}

        {panelTab === "save" && (
          <SavePanel
            game={game}
            slots={slotInfo}
            lastVerifiedAt={lastVerifiedAt}
            onImport={(g, report) => {
              saveWriteBlockedRef.current = false; // 玩家明確匯入，先解封
              // 匯入即換世代：舊戰鬥／對話／待送存檔全部清走，
              // 唔俾舊進度喺匯入之後先送到 server 蓋返轉頭
              resetTransientState();
              clearLocalSlots();
              setGame(g);
              setNotice("存檔匯入成功，歡迎返嚟夜巡。" + report);
              setTab("world");
            }}
            onDelete={() => {
              saveWriteBlockedRef.current = false; // 玩家明確刪除，先解封
              // 重開清狀態：先清全部暫態同本機三槽，再經串行鏈刪 server
              // （排喺之前已送出嘅 putSave 之後，舊檔唔會刪完又復活；
              //  之後新角色嘅存檔排喺刪除之後，唔會俾刪除誤殺）
              resetTransientState();
              setNotice("");
              clearLocalSlots();
              queryClient.setQueryData(["save"], { state: null, updated_at: null });
              setGame(null);
              void enqueueSaveOp(async () => {
                let lastError: unknown = null;
                for (let attempt = 0; attempt < 3; attempt++) {
                  try {
                    await api.deleteSave({});
                    return;
                  } catch (e) {
                    lastError = e;
                    await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
                  }
                }
                void lastError;
                setNotice(
                  "本機進度已清，但 server 存檔刪除失敗：重新開 app 可能會讀返舊檔。網絡好返之後入存檔頁再刪一次，或者匯入新存檔覆蓋。",
                );
              });
            }}
          />
        )}
      </main>

      {/* 底部導航 — 奶油貼紙欄 */}
      <nav
        aria-label="主選單"
        className="relative layer-controls shrink-0 border-t-[3px] border-[#6b4226] bg-[#fff6e3] pb-safe shadow-[0_-6px_24px_rgba(6,12,32,0.45)]"
      >
        <div className="mx-auto grid max-w-xl grid-cols-6">
          {(
            [
              ["world", "探索", "M12 3l2.2 5.6L20 11l-5.8 2.4L12 19l-2.2-5.6L4 11l5.8-2.4z"],
              ["quests", mainLoc ? "任務" : "任務", "M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"],
              ["skills", "成長", "M12 3v6m0 0l-5 4m5-4l5 4M7 13v4m10-4v4M5 21h4m6 0h4"],
              ["daily", dailyDone ? "委託 ✓" : "委託", "M4 6h16v14H4zM4 6l8 6 8-6"],
              ["codex", "圖鑑", "M6 3h13v18H6zM6 3v18M10 8h6M10 12h6"],
              ["save", "存檔", "M5 3h11l3 3v15H5zM8 3v5h8V3M8 21v-7h8v7"],
            ] as [Tab, string, string][]
          ).map(([id, label, path]) => {
            const active = tab === id;
            const badge =
              id === "skills" && game.skillPoints > 0
                ? String(game.skillPoints)
                : id === "quests" && mainLoc
                  ? "!"
                  : null;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => setTab(id)}
                className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-black tracking-wider ${
                  active ? "text-[#c23a5e]" : "text-[#8a6a52]"
                }`}
              >
                {active && (
                  <span aria-hidden className="absolute inset-x-3 top-1 h-1 rounded-full bg-[#f2506e]" />
                )}
                <svg
                  aria-hidden
                  viewBox="0 0 24 24"
                  className="h-5 w-5"
                  fill="none"
                  stroke={active ? "#f2506e" : "currentColor"}
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d={path} />
                </svg>
                {label}
                {badge && (
                  <span className="absolute right-2 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full border-2 border-[#6b4226] bg-[#f2506e] px-1 text-[10px] font-black text-white">
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {savePrompt && !battle && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="搵到進度"
          className="fixed inset-0 layer-panel flex items-end justify-center bg-[#101e3e]/75 p-4 pb-safe backdrop-blur-sm sm:items-center"
        >
          <div className="glass glass-pink clip-corner rise-in w-full max-w-md p-5 text-[var(--ink)]">
            <p className="text-[11px] font-black tracking-[0.3em] text-[#c23a5e]">夜巡檔案 · 存檔入口</p>
            <h2 className="mt-1 font-serif text-2xl font-black">搵到進度</h2>
            <p className="mt-2 leading-relaxed">
              {game.name} · {cls.name} Lv.{game.level}，已完成 {LOCATIONS.filter((l) => game.cleared[l.id]).length}/{LOCATIONS.length} 宗主線，
              夜巡幣 {game.coins}。
              {mainLoc
                ? mainLoc.id === FIRST_CASE_SLICE.caseId
                  ? `第一案進行中：${trackerTitle}，${trackerNext}。`
                  : `下一宗係「${mainLoc.name}」（${mainLoc.district}），建議 Lv.${mainLoc.recommendedLevel}。`
                : "主線全部完成，可以自由夜巡或者開異色夜巡。"}
            </p>
            <div className="mt-4 space-y-2">
              <button
                type="button"
                autoFocus
                onClick={() => {
                  lastMainlineAtRef.current = Date.now();
                  setSavePrompt(false);
                  setTab("world");
                }}
                className="btn-neon clip-corner min-h-12 w-full px-4"
              >
                繼續夜巡
              </button>
              <button
                type="button"
                onClick={() => {
                  setSavePrompt(false);
                  setTab("quests");
                }}
                className="btn-ghost min-h-11 w-full rounded-xl px-4"
              >
                {game.cleared[FIRST_CASE_SLICE.caseId] ? "去任務頁睇卷宗／重玩案件" : "去任務頁睇第一案卷宗"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSavePrompt(false);
                  setTab("save");
                }}
                className="btn-ghost min-h-11 w-full rounded-xl px-4"
              >
                存檔管理（匯出／匯入／清除）
              </button>
            </div>
          </div>
        </div>
      )}

      {dialog && (
        <div role="dialog" aria-label={dialog.title} className="fixed inset-0 layer-panel flex items-end justify-center bg-[#101e3e]/75 p-4 pb-safe backdrop-blur-sm sm:items-center">
          <div className="glass glass-pink clip-corner rise-in relative max-h-[88dvh] w-full max-w-xl overflow-y-auto p-5 pr-12 text-[var(--text)] [scrollbar-gutter:stable]">
            <span aria-hidden className="talisman vertical-sign pointer-events-none absolute right-2 top-2 flex items-center px-1.5 py-3 text-sm">夜巡檔案</span>
            <p className="text-[11px] font-black tracking-[0.3em] text-cyan-300">CAT PATROL · 記錄</p>
            <h2 className="mt-1 pr-10 font-serif text-xl font-black">{dialog.title}</h2>
            <p className="mt-2 leading-relaxed text-white/90">{dialog.body}</p>
            {dialog.caseLoc ? (
              <div className="mt-3 space-y-2 text-sm leading-relaxed">
                {(() => {
                  const loc = dialog.caseLoc;
                  const chapter = LOCATIONS.findIndex((l) => l.id === loc.id) + 1;
                  const tq = SIDE_QUESTS.find((q) => q.id === loc.testimonyQuestId);
                  const hasTestimony = game.questsDone.includes(loc.testimonyQuestId);
                  const sol = loc.classSolutions[game.classId];
                  const retreats = game.retreatStreak[loc.id] ?? 0;
                  const retained = game.retainedTruth[loc.id] ?? 0;
                  return (
                    <>
                      <p className="rounded-lg border border-[#9a6ae0]/50 bg-[#9a6ae0]/10 px-3 py-2 font-bold text-[#e3c8ff]">
                        第 {chapter} 章 · 難度 {"★".repeat(chapter)}{"☆".repeat(LOCATIONS.length - chapter)}
                        {" "}· 建議 Lv.{loc.recommendedLevel}（你 Lv.{game.level}）· 規則「{loc.ruleName}」：{loc.ruleDesc}
                      </p>
                      <p><b className="text-[#ffd23c]">本章要查清：</b>{loc.deepGoal}</p>
                      <p className="rounded-lg border border-[#ff5c8a]/50 bg-[#ff5c8a]/10 px-3 py-2 font-bold text-[#ffc2cd]">
                        {loc.taboo}
                        {loc.id === FIRST_CASE_SLICE.caseId && !game.cleared[loc.id]
                          ? "第一案分五段逐段行：聽聲→查證→靈視→抉擇→入案，做完一段先開下一段。"
                          : ""}
                      </p>
                      {loc.id === FIRST_CASE_SLICE.caseId &&
                        (!game.cleared[loc.id] || game.firstCaseSlice.choice) &&
                        (() => {
                          const slice = game.firstCaseSlice;
                          const chosen = firstCaseChoiceDef(game);
                          const spotsDone = slice.spots.length === FIRST_CASE_SLICE.spots.length;
                          const spiritDone = slice.spirit.length === FIRST_CASE_SLICE.spirit.length;
                          const stageIdx = game.cleared[loc.id] ? 5 : firstCaseStageIndex(game);
                          const nextSpotId = FIRST_CASE_SLICE.spots.find(
                            (s) => !slice.spots.includes(s.id),
                          )?.id;
                          const nextSpiritId = FIRST_CASE_SLICE.spirit.find(
                            (s) => !slice.spirit.includes(s.id),
                          )?.id;
                          return (
                            <section
                              aria-label="第一案五段節奏：聽聲、查證、靈視、抉擇、入案"
                              className="rounded-xl border-2 border-[#0e7d99]/60 bg-[#dff7f2]/80 p-3"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <h3 className="font-serif text-base font-black text-[#0b4a5c]">
                                  第一案五段：{FIRST_CASE_SLICE.stages.map((s) => s.label).join(" → ")}
                                </h3>
                                <span className="rounded-full border border-[#0e7d99]/50 bg-white/70 px-2 py-0.5 text-xs font-black text-[#0b4a5c]">
                                  {stageIdx >= 5
                                    ? "五段完成"
                                    : `第${["一", "二", "三", "四", "五"][stageIdx]}段「${FIRST_CASE_SLICE.stages[stageIdx]?.label}」${stageIdx + 1}/5`}
                                </span>
                              </div>
                              <ol aria-label="第一案五段進度" className="mt-2 flex gap-1">
                                {FIRST_CASE_SLICE.stages.map((stage, i) => (
                                  <li
                                    key={stage.id}
                                    aria-current={i === stageIdx ? "step" : undefined}
                                    className={`flex-1 rounded-lg border px-1 py-1 text-center text-[11px] font-black leading-tight ${
                                      i < stageIdx
                                        ? "border-[#0e7d99]/40 bg-[#0e7d99]/15 text-[#0b4a5c]"
                                        : i === stageIdx
                                          ? "border-[#f2b83c] bg-[#fff3cf] text-[#7a4a00]"
                                          : "border-[#0e7d99]/20 bg-white/50 text-[#315b66]/60"
                                    }`}
                                  >
                                    {i < stageIdx ? "✓ " : `${i + 1} `}
                                    {stage.label}
                                  </li>
                                ))}
                              </ol>
                              <p className="mt-1.5 text-xs font-bold leading-relaxed text-[#315b66]">
                                {stageIdx >= 5
                                  ? "五段行完，第七下嘅約定已經交代清楚。"
                                  : `呢段目標：${FIRST_CASE_SLICE.stages[stageIdx]?.goal}。做完先開下一段，唔使一次過睇晒全部。`}
                              </p>
                              {stageIdx < 5 && (
                                <>
                                  <p role="status" className="mt-1.5 rounded-lg border border-[#f2b83c]/70 bg-[#fff3cf]/90 px-2.5 py-1.5 text-xs font-black leading-relaxed text-[#7a4a00]">
                                    下一步：{firstCaseNextStep(game).action}
                                    <span className="block font-bold">
                                      狀態：{firstCaseMachine(game).currentLabel} → {firstCaseMachine(game).nextLabel}
                                      {firstCaseMachine(game).blockedReason
                                        ? `（${firstCaseMachine(game).blockedReason}，跟下一步補返就得）`
                                        : "（唔會卡死，卷宗有保底入口）"}
                                    </span>
                                  </p>
                                  <details className="mt-1.5 rounded-lg border border-[#0e7d99]/30 bg-white/60 px-2.5 py-1.5 text-xs font-bold leading-relaxed text-[#315b66]">
                                    <summary className="cursor-pointer font-black text-[#0b4a5c]">三級提示（方向 → 精確 → 保底）</summary>
                                    <ol className="mt-1 list-decimal space-y-1 pl-5">
                                      {firstCaseHints(game).map((hint) => (
                                        <li key={hint}>{hint}</li>
                                      ))}
                                    </ol>
                                  </details>
                                </>
                              )}
                              <div className="mt-2.5 space-y-2">
                                {FIRST_CASE_SLICE.spots.map((spot, i) => {
                                  const done = slice.spots.includes(spot.id);
                                  return done ? (
                                    <div
                                      key={spot.id}
                                      className="rounded-lg border border-[#0e7d99]/35 bg-white/75 px-3 py-2"
                                    >
                                      <p className="font-black text-[#0b4a5c]">
                                        ✓ 調查位 {i + 1}/3 · {spot.clueTitle}
                                      </p>
                                      <p className="mt-0.5 leading-relaxed text-[#315b66]">{spot.clue}</p>
                                      <p className="mt-1 text-xs font-black text-[#0c7a55]">
                                        即時獎勵已派：{firstCaseRewardText(spot.reward)}
                                      </p>
                                    </div>
                                  ) : spot.id === nextSpotId ? (
                                    <button
                                      key={spot.id}
                                      type="button"
                                      onClick={() => recordFirstCaseSpot(spot.id)}
                                      className="btn-ghost min-h-12 w-full rounded-xl px-3 py-2 text-left"
                                    >
                                      調查位 {i + 1}/3：{spot.label}
                                      <span className="block text-xs font-bold opacity-80">
                                        {spot.action}（跟橙金帶去青色「查線索」符，或者喺卷宗直接查）· 完成即時派{firstCaseRewardText(spot.reward)}
                                      </span>
                                    </button>
                                  ) : (
                                    <p
                                      key={spot.id}
                                      className="rounded-lg border border-[#0e7d99]/20 bg-white/50 px-3 py-2 font-bold text-[#315b66]/60"
                                    >
                                      調查位 {i + 1}/3：查完上一個先開
                                    </p>
                                  );
                                })}
                              </div>
                              {stageIdx < 2 ? (
                                <p className="mt-3 rounded-lg border border-[#0e7d99]/20 bg-white/50 px-3 py-2 text-xs font-bold text-[#315b66]/70">
                                  第三段「靈視」同第四段「抉擇」查齊三線索先開，唔使而家諗。
                                </p>
                              ) : (
                              <div className="mt-3 space-y-2">
                                <p className="font-black text-[#0b4a5c]">
                                  第三段「靈視」揭示 {slice.spirit.length}/2
                                </p>
                                {FIRST_CASE_SLICE.spirit.map((spirit) => {
                                  const done = slice.spirit.includes(spirit.id);
                                  return done ? (
                                    <div
                                      key={spirit.id}
                                      className="rounded-lg border border-[#9a6ae0]/45 bg-[#f1eaff]/85 px-3 py-2"
                                    >
                                      <p className="font-black text-[#4b2a7a]">✓ {spirit.label}</p>
                                      <p className="mt-0.5 leading-relaxed text-[#4b3a66]">{spirit.reveal}</p>
                                      <p className="mt-1 text-xs font-black text-[#4b2a7a]">
                                        {spirit.effectText}
                                      </p>
                                      <p className="mt-1 text-xs font-black text-[#0c7a55]">
                                        即時獎勵已派：{firstCaseRewardText(spirit.reward)}
                                      </p>
                                    </div>
                                  ) : spirit.id === nextSpiritId && spotsDone ? (
                                    <button
                                      key={spirit.id}
                                      type="button"
                                      onClick={() => useFirstCaseSpirit(spirit.id)}
                                      className="btn-cyan min-h-12 w-full px-3 py-2 text-left"
                                    >
                                      開{spirit.label}
                                      <span className="block text-xs font-bold opacity-80">
                                        黑貓開眼，睇第七下停頓入面嘅嘢 · 完成即時派{firstCaseRewardText(spirit.reward)}
                                      </span>
                                    </button>
                                  ) : (
                                    <p
                                      key={spirit.id}
                                      className="rounded-lg border border-[#9a6ae0]/25 bg-white/50 px-3 py-2 font-bold text-[#4b3a66]/60"
                                    >
                                      {spirit.label}：開完上一次先開
                                    </p>
                                  );
                                })}
                              </div>
                              )}
                              {stageIdx < 3 ? null : (
                              <div className="mt-3 space-y-2">
                                <p className="font-black text-[#0b4a5c]">
                                  第四段「抉擇」：二選一，兩個結果
                                </p>
                                {chosen ? (
                                  <div className="rounded-lg border-2 border-[#f2b83c] bg-[#fff3cf] px-3 py-2">
                                    <p className="font-black text-[#7a4a00]">
                                      已揀：{chosen.label}
                                    </p>
                                    <p className="mt-0.5 font-black text-[#7a4a00]">{chosen.outcomeTitle}</p>
                                    <p className="mt-0.5 leading-relaxed text-[#6b4a1f]">{chosen.outcome}</p>
                                    <p className="mt-1 text-xs font-black text-[#7a4a00]">
                                      {chosen.desc}。揀咗唔可以改，入案即刻承受。
                                    </p>
                                    <p className="mt-1 text-xs font-black leading-relaxed text-[#7a4a00]">
                                      評價：{firstCaseChoiceProfile(chosen.id).style}（風險 {firstCaseChoiceProfile(chosen.id).risk}/5 · 回報 {firstCaseChoiceProfile(chosen.id).reward}/5）。{firstCaseChoiceProfile(chosen.id).verdict}
                                      <span className="block">
                                        待兌現：真相結案派{firstCaseRewardText(chosen.clearReward.truth)}；硬贏派{firstCaseRewardText(chosen.clearReward.hard)}。撤退唔派但選擇保留。
                                      </span>
                                    </p>
                                  </div>
                                ) : (
                                  FIRST_CASE_SLICE.choices.map((choice) => (
                                    <button
                                      key={choice.id}
                                      type="button"
                                      disabled={!spiritDone}
                                      onClick={() => chooseFirstCase(choice.id)}
                                      className="btn-neon min-h-13 w-full px-3 py-2 text-left disabled:opacity-45"
                                    >
                                      {choice.label}
                                      <span className="block text-xs font-bold opacity-90">
                                        {choice.outcomeTitle} · {choice.desc}
                                      </span>
                                      <span className="block text-xs font-black opacity-95">
                                        {firstCaseChoiceProfile(choice.id).style}（風險 {firstCaseChoiceProfile(choice.id).risk}/5 · 回報 {firstCaseChoiceProfile(choice.id).reward}/5）
                                        · 結案真相派{firstCaseRewardText(choice.clearReward.truth)}／硬贏派{firstCaseRewardText(choice.clearReward.hard)}
                                      </span>
                                      <span className="block text-xs font-bold opacity-85">
                                        {choice.rewardNote}
                                      </span>
                                    </button>
                                  ))
                                )}
                              </div>
                              )}
                            </section>
                          );
                        })()}
                      {/* 降噪：規律／配角／警戒／證詞詳情摺起，想睇先開，唔好入案前塞爆。 */}
                      <details className="rounded-lg border border-white/15 bg-white/5 px-3 py-2">
                        <summary className="cursor-pointer font-black">卷宗詳情（規律 · 證詞 · 警戒，想睇先開）</summary>
                        <div className="mt-2 space-y-2">
                      <p className="rounded-lg border border-[#3ec98f]/45 bg-[#3ec98f]/10 px-3 py-2 text-[#b8f5dd]">
                        <b>香港夜間規律「{loc.nightRule.title}」：</b>{loc.nightRule.rhythm}
                        <span className="mt-1 block">三段預告（街道上逐段出現，留意次序）：</span>
                        <span className="block">◐ 遠兆：{loc.nightRule.stages[0]}</span>
                        <span className="block">◑ 近兆：{loc.nightRule.stages[1]}</span>
                        <span className="block">● 規律時刻：{loc.nightRule.stages[2]}</span>
                        戰鬥中可以用「夜間規律」推理一次，答啱真相 +12、專注 +1。
                      </p>
                      {(() => {
                        const comp = COMPANIONS.find((c) => c.caseIds.includes(loc.id));
                        if (!comp) return null;
                        const memory = game.companionMemory[comp.id];
                        return (
                          <p className="rounded-lg border border-[#ffb02e]/50 bg-[#ffb02e]/10 px-3 py-2 text-[#ffe1b3]">
                            <b>常駐街坊{comp.name}（{comp.role}）：</b>
                            {memory
                              ? `佢記得你嘅選擇（「${memory}」），話呢宗案同你私心有關，叫你唔好死頂，查完返去飲奶茶。`
                              : `未同佢傾過偈。${comp.meetHint}佢會記住你嘅選擇，之後主案提起返。`}
                          </p>
                        );
                      })()}
                      <p className="rounded-lg border border-[#ff2244]/45 bg-[#ff2244]/8 px-3 py-2 text-[#ffc2cd]">
                        <b>警戒狀態機：</b>留意 ○ → 搜查 ◐ → 封鎖 ⬢（時鐘推住升，封鎖安撫怨氣減半）；
                        搜查／封鎖期間安撫成功、推理答啱入降溫餘波 ◑ 2 回合（反擊退一級），餘波完返時鐘階段。
                        電車每 5 回合到站係分支窗口：攻擊 +4／調查 +4／安撫降溫。
                      </p>
                      <p className="text-xs font-bold text-white/60">
                        黑貓私心檔案：{LOCATIONS.filter((l) => game.cleared[l.id]).length}/{LOCATIONS.length} 頁已揭開
                        {game.cleared[loc.id] ? "（呢宗嗰頁喺圖鑑睇得返）" : "（結案後揭開呢宗嗰頁）"}
                      </p>
                      <p>
                        <b className="text-cyan-200">回扣證詞：</b>
                        {hasTestimony
                          ? `已齊（${loc.testimonyHint}）入場真相 +6，推理有提示。`
                          : `未做精選回扣支線「${tq?.title}」（${tq?.giver}）。先做證詞入場真相 +6；唔做都入得，線索唔會永久錯過，之後補做再重查都得。`}
                      </p>
                      <p>
                        <b className="text-[#ff5ca8]">你嘅職業解法：</b>「{sol.name}」— {sol.desc}。三種職業查法唔同，呢招係你獨有。
                      </p>
                        </div>
                      </details>
                      {retained > 0 && (
                        <p className="font-bold text-[#3ec98f]">上一更調查記錄跨更保留：入場真相 +{retained}。</p>
                      )}
                      {retreats >= 2 && (
                        <p className="rounded-lg border border-[#ffb02e]/60 bg-[#ffb02e]/10 px-3 py-2 font-bold text-[#ffd9a3]">
                          連敗提示：你撤退咗 {retreats} 次。今場街坊打氣膽量 +4，分層提示開到第 2 層；先做回扣證詞、飲杯奶茶，或者升一級再嚟都得，唔會扣嘢。
                        </p>
                      )}
                      <details className="rounded-lg border border-white/15 bg-white/5 px-3 py-2">
                        <summary className="cursor-pointer font-black">分層提示（卡關先開，免費唔罰）</summary>
                        <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-white/85">
                          <li>方向：先揭示弱點，調查儲真相去 30／55／80 觸發三重推理。</li>
                          <li>戰術：意圖 ▲ 蓄力要打斷、◆ 遮蔽唔好硬查；連用同一招會俾怪事適應減半，換招破適應有專注獎勵。</li>
                          <li>下一步：用職業解法「{sol.name}」開局，之後圍住弱點（{WEAKNESS_LABEL[loc.weakness]}）打。</li>
                        </ol>
                      </details>
                      {(() => {
                        const kc = KEY_CHOICES.find((k) => k.locId === loc.id);
                        const side = kc ? game.keyChoices[kc.id] : undefined;
                        if (kc && !side && !game.cleared[loc.id]) {
                          const comp = COMPANIONS.find((c) => c.id === kc.companionId);
                          return (
                            <div className="rounded-xl border border-[#ffb02e]/70 bg-[#ffb02e]/10 p-3">
                              <p className="font-serif font-black text-[#ffb02e]">{kc.title}</p>
                              <p className="mt-1 leading-relaxed text-white/90">{kc.dilemma}</p>
                              {kc.id === "kc-namkoo" && (
                                <p className="mt-1.5 rounded-lg border border-[#3ec98f]/55 bg-[#3ec98f]/10 px-2.5 py-1.5 text-xs font-black text-[#b8f5dd]">
                                  第一關鍵抉擇：代價唔使等下一宗。序章→首案→證詞→呢宗，約 45 分鐘內就見到——
                                  私心即場怨氣 +12、冇婆婆提示，今案中段婆婆等候嘅後果再兌現一部分（怨氣 +6）；
                                  信任即場犧牲 30 夜巡幣，婆婆嘅回應同守護即場見到。
                                </p>
                              )}
                              <p className="mt-1.5 text-xs font-bold text-white/70">
                                全遊戲得 3 個關鍵抉擇，揀咗唔可以改，永久證據即刻入檔案，圖鑑同結局全程追蹤。
                                非對稱代價——私心：即時得益（入場真相 +10），但怨氣 +12、今案冇{comp?.name}提示，
                                下一宗案入場再兌現延遲代價（怨氣 +8）；永久證據「{kc.evidencePrivate.name}」。
                                信任：即時犧牲 30 夜巡幣（你而家 {game.coins} 幣{game.coins < 30 ? "，唔夠就入場膽量 −3" : ""}），
                                {comp?.name}場外守護擋一次蓄力爆發 + 分層提示，下一宗案兌現延遲回報（夜巡幣 +45、真相 +8）；
                                永久證據「{kc.evidenceTrust.name}」。
                              </p>
                              <button
                                type="button"
                                onClick={() => chooseKeyChoice(loc, "private")}
                                className="clip-corner mt-2.5 min-h-13 w-full bg-gradient-to-br from-[#9a6ae0] to-[#5b2ee5] px-4 py-2.5 text-left font-black text-white shadow-[0_0_16px_rgba(168,85,247,0.55)] transition active:scale-[0.99]"
                              >
                                {kc.privateLabel}
                                <span className="block text-xs font-normal opacity-90">即時得益，延遲代價下一宗兌現 · 永久證據入檔案</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => chooseKeyChoice(loc, "trust")}
                                className="clip-corner mt-2 min-h-13 w-full bg-gradient-to-br from-[#ffb02e] to-[#ff7a1a] px-4 py-2.5 text-left font-black text-[#2b1a00] shadow-[0_0_16px_rgba(255,176,46,0.55)] transition active:scale-[0.99]"
                              >
                                {kc.trustLabel}
                                <span className="block text-xs font-normal opacity-85">即時犧牲，延遲回報下一宗兌現 · 永久證據入檔案</span>
                              </button>
                            </div>
                          );
                        }
                        return (
                          <>
                            {kc && side && !game.cleared[loc.id] && (
                              <p className="rounded-lg border border-[#ffb02e]/50 bg-[#ffb02e]/10 px-3 py-2 font-bold text-[#ffe1b3]">
                                關鍵抉擇已定：{side === "private" ? "私心（入場真相 +10、怨氣 +12、冇配角提示）" : "信任（配角場外守護 + 分層提示）"}，唔可以改。
                              </p>
                            )}
                            {loc.id === FIRST_CASE_SLICE.caseId && !game.cleared[loc.id] && (
                              <p className="rounded-lg border border-[#3ec98f]/50 bg-[#3ec98f]/10 px-3 py-2 font-bold text-[#b8f5dd]">
                                首案守護：新手唔使刷支線都完成到呢宗——反擊 −1、調查保底提早、調查真相 +3。撤退唔扣嘢，線索同選擇跨更保留。
                              </p>
                            )}
                            {loc.id === FIRST_CASE_SLICE.caseId &&
                            !game.cleared[loc.id] &&
                            !firstCaseSliceComplete(game) ? (
                              <button
                                type="button"
                                disabled
                                aria-label={`未到第五段入案：而家第${firstCaseStageIndex(game) + 1}段「${FIRST_CASE_SLICE.stages[firstCaseStageIndex(game)]?.label}」，調查位 ${game.firstCaseSlice.spots.length}/3，靈視 ${game.firstCaseSlice.spirit.length}/2`}
                                className="btn-neon clip-corner min-h-14 w-full px-4 text-base opacity-50"
                              >
                                第五段「入案」未開：先行完前面四段
                                <span className="block text-xs font-bold opacity-90">
                                  而家第{["一", "二", "三", "四", "五"][firstCaseStageIndex(game)]}段「
                                  {FIRST_CASE_SLICE.stages[firstCaseStageIndex(game)]?.label}」：
                                  {FIRST_CASE_SLICE.stages[firstCaseStageIndex(game)]?.goal}
                                </span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setDialog(null);
                                  startBattle(loc);
                                }}
                                className="btn-neon pulse-glow clip-corner min-h-14 w-full px-4 text-lg"
                              >
                                入案調查：{loc.enemyName}
                              </button>
                            )}
                          </>
                        );
                      })()}
                      <button type="button" onClick={() => setDialog(null)} className="btn-ghost min-h-11 w-full rounded-xl px-4">
                        先準備下，遲啲再入案
                      </button>
                    </>
                  );
                })()}
              </div>
            ) : dialog.mainlineBBoard ? (
              <div className="mt-4 space-y-2">
                {mbChapter === 2 ? (
                  <>
                    <p className="rounded-lg border border-[#ffd23c]/45 bg-[#ffd23c]/10 px-3 py-2 text-sm font-bold text-[#ffe9a3]">
                      車票 {mb2Progress.hasTicket ? "✓ 已搵" : "○ 未搵"} · 廣播 {mb2Progress.hasAnnouncement ? "✓ 已聽" : "○ 未聽"} · 爪印 {mb2Progress.hasWitness ? "✓ 已查" : "○ 未查"}
                      <span className="block text-xs font-normal opacity-90">
                        三條線索不分先後，齊晒先二選一；寫名同留白獎勵等值，唔鎖結局。
                      </span>
                    </p>
                    {mb2Progress.state === "ready-to-decide" ? (
                      <>
                        <button type="button" onClick={() => chooseMainlineB("named")} className="btn-neon pulse-glow clip-corner min-h-12 w-full px-4 text-left">
                          幫佢寫名：「等尾班車嘅人」
                          <span className="block text-xs font-bold opacity-90">獎勵 經驗 {MAINLINE_B_CH2.rewards.named.xp} · 夜巡幣 {MAINLINE_B_CH2.rewards.named.coins}</span>
                        </button>
                        <button type="button" onClick={() => chooseMainlineB("unnamed")} className="btn-cyan clip-corner min-h-12 w-full px-4 text-left">
                          留白，寫「我聽緊，你慢慢講」
                          <span className="block text-xs font-bold opacity-90">獎勵 經驗 {MAINLINE_B_CH2.rewards.unnamed.xp} · 夜巡幣 {MAINLINE_B_CH2.rewards.unnamed.coins}</span>
                        </button>
                      </>
                    ) : mb2Progress.accepted ? (
                      <button
                        type="button"
                        onClick={() => {
                          setTrackMainlineB(true);
                          setDialog(null);
                        }}
                        className="btn-neon clip-corner min-h-12 w-full px-4 text-left"
                      >
                        追蹤主線 B 第二章，跟橙金帶去下一條線索
                      </button>
                    ) : (
                      <>
                        <button type="button" onClick={() => chooseMainlineB("accept2")} className="btn-neon clip-corner min-h-12 w-full px-4 text-left">
                          接下第二章：聽未寫名嘅失物講完
                        </button>
                        <button type="button" onClick={() => chooseMainlineB("defer2")} className="btn-ghost min-h-11 w-full rounded-xl px-4">
                          唔理住，記低位置遲啲再嚟
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <p className="rounded-lg border border-[#ffd23c]/45 bg-[#ffd23c]/10 px-3 py-2 text-sm font-bold text-[#ffe9a3]">
                      失物 {mbProgress.hasLost ? "✓ 銅鎖匙已攞" : "○ 未搵"} · 回聲 {mbProgress.hasEcho ? "✓ 已聽清" : "○ 未聽"} · 交還 {mbProgress.returned ? "✓" : "○ 未交還"}
                      <span className="block text-xs font-normal opacity-90">
                        兩樣不分先後，齊晒先交還；筆記碎片 {game.noteFragments.length}/{NOTE_FRAGMENTS.length} 頁選收，唔擋主線。
                      </span>
                    </p>
                    {mbProgress.state === "ready-to-return" ? (
                      <button type="button" onClick={() => chooseMainlineB("return")} className="btn-neon pulse-glow clip-corner min-h-12 w-full px-4 text-left">
                        交還銅鎖匙，寫低主人等緊嘅說話
                      </button>
                    ) : mbProgress.accepted ? (
                      <button
                        type="button"
                        onClick={() => {
                          setTrackMainlineB(true);
                          setDialog(null);
                        }}
                        className="btn-neon clip-corner min-h-12 w-full px-4 text-left"
                      >
                        追蹤主線 B，跟橙金帶去下一個目標
                      </button>
                    ) : (
                      <>
                        <button type="button" onClick={() => chooseMainlineB("accept")} className="btn-neon clip-corner min-h-12 w-full px-4 text-left">
                          接下主線 B：幫失物記住等緊邊個
                        </button>
                        <button type="button" onClick={() => chooseMainlineB("defer")} className="btn-ghost min-h-11 w-full rounded-xl px-4">
                          唔理住，記低位置遲啲再嚟
                        </button>
                      </>
                    )}
                  </>
                )}
                <button type="button" onClick={() => setDialog(null)} className="btn-ghost min-h-11 w-full rounded-xl px-4">
                  離開招領板，繼續夜巡
                </button>
              </div>
            ) : dialog.quest ? (
              <div className="mt-4 space-y-2">
                {dialog.quest.echoNote && (
                  <p className="rounded-lg border border-[#ffd23c]/45 bg-[#ffd23c]/10 px-3 py-2 text-sm font-bold text-[#ffe9a3]">
                    精選回扣支線：{dialog.quest.echoNote}。做完入主案有證詞加成。
                  </p>
                )}
                {dialog.quest.choices.map((c, i) => (
                  <button key={c.label} type="button" onClick={() => chooseQuest(i)} className="btn-neon clip-corner min-h-12 w-full px-4 text-left">
                    {c.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    const q = dialog.quest!;
                    if (!game.acceptedQuests.includes(q.id)) {
                      setGame({ ...game, acceptedQuests: [...game.acceptedQuests, q.id] });
                    }
                    showToast(`已接支線「${q.title}」— 進度跨更保留`);
                    setDialog(null);
                  }}
                  className="btn-ghost min-h-11 w-full rounded-xl px-4"
                >
                  先接下，跨更保留，遲啲再辦
                </button>
              </div>
            ) : dialog.event ? (
              <div className="mt-4 space-y-2">
                {dialog.event.choices.map((c, i) => (
                  <button key={c.label} type="button" onClick={() => chooseEvent(i)} className="btn-neon clip-corner min-h-12 w-full px-4 text-left">
                    {c.label}
                  </button>
                ))}
                {/* 分支出口（Claude 走查）：每個對話分支都要有得唔揀就走 */}
                <button type="button" onClick={() => setDialog(null)} className="btn-ghost min-h-11 w-full rounded-xl px-4">
                  唔理住，繼續夜巡
                </button>
              </div>
            ) : dialog.tramPhase ? (
              <div className="mt-4 space-y-2">
                {TRAM_BRANCHES[dialog.tramPhase].choices.map((c, i) => (
                  <button key={c.label} type="button" onClick={() => chooseTramBranch(i)} className="clip-corner min-h-12 w-full px-4 text-left font-black text-[#03222b]" style={{ background: "linear-gradient(92deg,#00d5e8,#3ec98f)", boxShadow: "0 0 16px rgba(0,213,232,0.5)" }}>
                    {c.label}
                  </button>
                ))}
                <button type="button" onClick={() => setDialog(null)} className="btn-ghost min-h-11 w-full rounded-xl px-4">
                  唔揀住，等下一班車
                </button>
              </div>
            ) : dialog.hub ? (
              <div className="mt-4 space-y-2">
                <button type="button" onClick={() => chooseHub("tea")} className="btn-neon clip-corner min-h-12 w-full px-4 text-left">
                  飲杯奶茶（30 夜巡幣，下一場膽量 +5）
                </button>
                <button type="button" onClick={() => chooseHub("wall")} className="btn-ghost min-h-12 w-full rounded-xl px-4 text-left">
                  睇案件牆（進度同下一宗提示）
                </button>
                <button type="button" onClick={() => chooseHub("lore")} className="btn-ghost min-h-12 w-full rounded-xl px-4 text-left">
                  聽阿昌講故
                </button>
                <button type="button" onClick={() => setDialog(null)} className="btn-ghost min-h-11 w-full rounded-xl px-4">
                  出返去夜巡
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setDialog(null)} className="btn-neon clip-corner mt-4 min-h-12 w-full px-4">
                {dialog.actionLabel ?? "繼續夜巡"}
              </button>
            )}
          </div>
        </div>
      )}

      {toast && !battle && !dialog && (
        <div
          key={toast.key}
          role="status"
          className="pointer-events-none fixed bottom-[calc(11.75rem+env(safe-area-inset-bottom))] left-3 layer-toast flex max-w-[56%] justify-start"
        >
          <p className="talisman clip-corner rise-in max-w-md px-3.5 py-2 text-left text-[13px] font-black leading-snug shadow-[0_0_24px_rgba(255,210,60,0.55)]">
            {toast.text}
          </p>
        </div>
      )}

      {battle && (
        <BattleView
          key={battleNonce}
          battle={battle}
          game={game}
          stats={stats}
          lock={lock}
          onAction={battleAction}
          onEnemyStrike={enemyStrike}
          onDeduction={answerDeduction}
          onNightRule={answerNightRule}
          onHint={useHint}
          onToggleSound={toggleSound}
          onEquipAction={equipAction}
          onClose={() => { setBattle(null); setDialog(null); setTab("world"); }}
          onRetry={() => {
            // 失敗無縫重試：一撳即刻再入同一宗，線索保留、膽量回滿，唔使行返去卷宗。
            const loc = LOCATIONS.find((l) => l.id === battle.loc.id);
            if (loc) startBattle(loc);
          }}
        />
      )}
    </div>
  );
}

const CLASS_ACCENT: Record<ClassId, { hex: string; glyph: string; tagline: string }> = {
  patrol: { hex: "#0e7d99", glyph: "巡", tagline: "強光開路，膽量行先" },
  medium: { hex: "#8a5ab0", glyph: "聽", tagline: "聽回聲，查真相最快" },
  reporter: { hex: "#b97a00", glyph: "查", tagline: "街坊線人，檔案專家" },
};

// 序章：先撞鬼，後揀職業 — 你點應付第一隻怪事，就係你嘅職業
const PROLOGUE_CHOICES: {
  classId: ClassId;
  label: string;
  outcome: string;
}[] = [
  {
    classId: "patrol",
    label: "用爪㩒著電筒，強光照過去",
    outcome:
      "強光一照，影子散開，腳步聲退返入霧入面。黑貓企定冇走，尾巴豎到直一直——街尾更樓嘅燈亮起，好似認得你。呢種膽量，係「夜巡員」嘅料，巡邏外套同電筒就係你嘅裝扮。",
  },
  {
    classId: "medium",
    label: "豎起耳仔，靜心聽佢講乜",
    outcome:
      "頸圈鈴鐺輕輕一響，你聽到回聲入面有一句說話：「……等我……返屋企……」影子停低，望住你。聽得明怪事心事嘅黑貓，係「通靈師」嘅天賦，符籙披肩同鈴鐺就係你嘅裝扮。",
  },
  {
    classId: "reporter",
    label: "即刻影相，跑去問茶餐廳伙計",
    outcome:
      "伙計探頭出嚟：「黑貓又嚟查嘢？呢條街夜晚成日咁㗎，入嚟飲杯奶茶，我講俾你聽。」線索同人情，係「記者」嘅武器，相機、記者證同帽就係你嘅裝扮。",
  },
];

/**
 * 遊戲更新日誌（v0.9.1 新增）：標題畫面同存檔頁共用。
 * 每版寫齊版本／日期／標題／新增／修復／調整／已知問題／存檔相容，
 * 最新版預設展開，舊版撳先開，手機直版一欄睇晒。
 */
function ChangelogPanel() {
  const [openVersion, setOpenVersion] = useState<string>(GAME_VERSION);
  const sections: { key: "added" | "fixed" | "adjusted" | "knownIssues"; label: string }[] = [
    { key: "added", label: "新增" },
    { key: "fixed", label: "修復" },
    { key: "adjusted", label: "調整" },
    { key: "knownIssues", label: "已知問題" },
  ];
  return (
    <section aria-label={`遊戲更新日誌，而家係 ${GAME_VERSION}`} className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h2 className="font-serif text-xl font-black">
          <span className="neon-cyan-text">更新日誌</span>
        </h2>
        <p className="text-sm font-black text-[#ffe9a3] [text-shadow:1px_1px_0_rgba(74,44,26,0.9),0_2px_8px_rgba(0,0,0,0.7)]">而家係 {GAME_VERSION}</p>
      </div>
      {CHANGELOG.map((entry) => {
        const open = openVersion === entry.version;
        return (
          <article key={entry.version} className="glass clip-corner p-4">
            <button
              type="button"
              aria-expanded={open}
              aria-label={`${open ? "收起" : "展開"} ${entry.version} 更新日誌：${entry.title}`}
              onClick={() => setOpenVersion(open ? "" : entry.version)}
              className="flex min-h-11 w-full items-center gap-2 text-left"
            >
              <span className="talisman shrink-0 rounded-md px-2 py-1 text-sm">
                {entry.version}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-serif font-black leading-snug">{entry.title}</span>
                <span className="block text-xs font-bold opacity-70">{entry.date}</span>
              </span>
              <span aria-hidden className="shrink-0 text-sm font-black">
                {open ? "▾ 收起" : "▸ 展開"}
              </span>
            </button>
            {open && (
              <div className="mt-2 space-y-3 text-sm leading-relaxed">
                {sections
                  .filter(({ key }) => entry[key].length > 0)
                  .map(({ key, label }) => (
                  <div key={key}>
                    <h3 className="font-black">{label}</h3>
                    <ul className="mt-1 list-disc space-y-1 pl-5">
                      {entry[key].map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </div>
                ))}
                <div>
                  <h3 className="font-black">存檔相容</h3>
                  <p className="mt-1">{entry.saveCompat}</p>
                </div>
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}

function CreateCharacter({
  notice,
  onCreate,
}: {
  notice: string;
  onCreate: (name: string, classId: ClassId) => void;
}) {
  const [stage, setStage] = useState<"title" | "encounter" | "outcome" | "create" | "changelog">("title");
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<ClassId>("patrol");
  const outcome = PROLOGUE_CHOICES.find((c) => c.classId === picked);

  return (
    <div className="relative min-h-dvh overflow-x-clip bg-[#16264d] text-white">
      <SafeAreaTopScrim backgroundColor="#16264d" />
      {/* 安全區規則（engine HERO_EYE_BAND）：標題 stage 唔用 fixed
          全屏 hero 墊底——舊版闊屏／矮屏開始掣正正壓住黑貓雙眼。
          hero 改 in-flow panel（下面 data-title-hero-panel），控制區
          喺 panel 之外，結構上永遠唔重疊；其餘 stage 先用全屏底圖。 */}
      {stage !== "title" && (
        <>
          <img
            src={heroImg}
            fetchPriority="high"
            decoding="async"
            alt="Q 版圓身黑貓大眼腮紅，戴紅頸圈金鈴鐺，坐喺暖燈香港夜街 diorama 街心，遠處有綠色電車"
            className="fixed inset-0 h-full w-full bg-[#16264d] object-cover object-[center_38%]"
          />
          <div aria-hidden className="fixed inset-0 bg-gradient-to-b from-[#16264d]/35 via-transparent to-[#16264d]/88" />
          <span
            aria-hidden
            className="vertical-sign neon-pink-text flicker pointer-events-none fixed right-3 top-16 layer-chip hidden font-serif text-lg font-black sm:block"
          >
            夜巡・香港怪談
          </span>
        </>
      )}

      <main
        className={`relative layer-hud mx-auto flex w-full max-w-xl flex-col px-5 pb-safe pt-safe ${
          stage === "title" ? "h-dvh" : "min-h-dvh"
        }`}
      >
        {stage === "title" && (
          <div className="rise-in flex min-h-0 flex-1 flex-col gap-3 py-3">
            <div className="shrink-0">
              <p className="neon-cyan-text text-xs font-black tracking-[0.45em]">
                CAT PATROL · HK GHOST RPG
              </p>
              <h1 className="neon-title mt-1.5 font-serif text-5xl font-black leading-none sm:text-6xl [@media(max-height:560px)]:text-4xl">
                夜巡香港
              </h1>
              <p className="mt-2 max-w-md leading-relaxed text-white/90 [text-shadow:0_1px_10px_rgba(0,0,0,0.9)] [@media(max-height:560px)]:hidden">
                你係一隻純黑貓，逐晚調查香港傳聞。儲線索、答推理，解開每宗怪事。
              </p>
              {notice && (
                <p role="status" className="glass mt-2 max-w-md p-3 text-sm font-bold leading-relaxed">
                  {notice}
                </p>
              )}
            </div>
            {/* hero panel：flex-1 填滿標題同控制區之間，矮屏自動縮，
                雙眼帶完整落喺 panel 入面（object-position 同 engine
                HERO_OBJECT_POSITION_Y=0.58 同步，harness 逐尺寸驗）。 */}
            <div
              data-title-hero-panel
              className="relative min-h-[150px] flex-1 overflow-hidden rounded-[24px] border-[3px] border-[#6b4226] shadow-[0_5px_0_rgba(74,44,26,0.6),0_16px_34px_rgba(6,12,32,0.45)]"
            >
              <img
                src={heroImg}
                fetchPriority="high"
                decoding="async"
                alt="Q 版圓身黑貓大眼腮紅，戴紅頸圈金鈴鐺，坐喺暖燈香港夜街 diorama 街心，遠處有綠色電車"
                className="absolute inset-0 h-full w-full bg-[#16264d] object-cover object-[center_58%]"
              />
              <span
                aria-hidden
                className="vertical-sign neon-pink-text pointer-events-none absolute right-3 top-3 hidden px-1.5 py-2 font-serif text-base font-black min-[600px]:block"
              >
                夜巡・香港怪談
              </span>
            </div>
            {/* 控制區喺 panel 之外，唔 sticky 唔 overlay，永遠唔遮眼 */}
            <div data-title-controls className="shrink-0">
              <button
                type="button"
                onClick={() => setStage("encounter")}
                className="btn-neon pulse-glow clip-corner min-h-14 w-full px-4 text-xl"
              >
                開始序章 — 第一晚
              </button>
              <p className="mt-2 text-center text-xs text-white/85 [@media(max-height:560px)]:hidden">
                序章約 1 分鐘：先撞鬼，後揀職業
              </p>
              <div className="mt-2.5 flex flex-wrap justify-center gap-1.5 text-[11px] font-black tracking-wider [@media(max-height:560px)]:hidden">
                {["黑貓主角", "3D 開放街道", "意圖預告戰鬥", "推理抉擇"].map((t) => (
                  <span key={t} className="glass rounded-md px-2 py-1 text-cyan-100">{t}</span>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setStage("changelog")}
                aria-label={`睇遊戲更新日誌，而家係 ${GAME_VERSION}`}
                className="btn-ghost mt-2.5 min-h-11 w-full rounded-xl px-4 text-sm"
              >
                更新日誌 · {GAME_VERSION}（今版修咗乜）
              </button>
            </div>
          </div>
        )}

        {stage === "changelog" && (
          <div className="rise-in flex-1 overflow-y-auto py-4">
            <ChangelogPanel />
            <button
              type="button"
              onClick={() => setStage("title")}
              className="btn-neon clip-corner mt-4 min-h-12 w-full px-4"
            >
              返標題畫面
            </button>
          </div>
        )}

        {stage === "encounter" && (
          <div className="rise-in flex flex-1 flex-col justify-center py-4">
            <p className="text-[11px] font-black tracking-[0.35em] text-[#ffd23c]">序章 · 凌晨一點</p>
            <div className="glass glass-pink clip-corner mt-2 p-5">
              <h2 className="font-serif text-2xl font-black">你第一次撞鬼</h2>
              <p className="mt-2 leading-relaxed text-white/90">
                雨啱啱停，暖黃街燈喺濕地拉出長長倒影。你係一隻圓碌碌嘅純黑貓，紅頸圈鈴鐺輕響，
                行過後巷口，聽到腳步聲跟住你——你停，佢停；你行，佢行。
                轉頭，巷尾企住一個冇影嘅人形，面朝住你，貓毛即刻炸起。你會點做？
              </p>
            </div>
            <div className="mt-3 space-y-2">
              {PROLOGUE_CHOICES.map((c) => (
                <button
                  key={c.classId}
                  type="button"
                  onClick={() => {
                    setPicked(c.classId);
                    setStage("outcome");
                  }}
                  className="glass clip-corner min-h-14 w-full px-4 text-left font-bold transition active:scale-[0.99]"
                  style={{ borderColor: `${CLASS_ACCENT[c.classId].hex}88` }}
                >
                  <span
                    aria-hidden
                    className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded-md font-serif font-black"
                    style={{ background: `${CLASS_ACCENT[c.classId].hex}26`, color: CLASS_ACCENT[c.classId].hex }}
                  >
                    {CLASS_ACCENT[c.classId].glyph}
                  </span>
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {stage === "outcome" && outcome && (
          <div className="rise-in flex flex-1 flex-col justify-center py-4">
            <div className="glass clip-corner p-5" style={{ borderColor: `${CLASS_ACCENT[picked].hex}99` }}>
              <p className="text-[11px] font-black tracking-[0.35em]" style={{ color: CLASS_ACCENT[picked].hex }}>
                你嘅反應，決定咗你嘅路
              </p>
              <p className="mt-2 leading-relaxed text-white/92">{outcome.outcome}</p>
            </div>
            <button
              type="button"
              onClick={() => setStage("create")}
              className="btn-neon pulse-glow clip-corner mt-4 min-h-14 w-full px-4 text-lg"
            >
              天光之前，登記做黑貓夜巡者
            </button>
            <button
              type="button"
              onClick={() => setStage("encounter")}
              className="btn-ghost mt-2 min-h-11 w-full rounded-xl px-4 text-sm"
            >
              返轉頭，試下另一種應付方法
            </button>
          </div>
        )}

        {stage === "create" && (
          <div className="rise-in pb-2 pt-6">
            <p className="neon-cyan-text text-[11px] font-black tracking-[0.4em]">CAT PATROL · 登記</p>
            <h2 className="neon-title mt-1 font-serif text-4xl font-black">夜巡者檔案</h2>

            <label htmlFor="hero-name" className="mt-6 block font-black">
              你隻黑貓嘅名
            </label>
            <input
              id="hero-name"
              value={name}
              maxLength={12}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：阿夜（黑貓）"
              className="glass mt-2 min-h-13 w-full rounded-xl px-4 py-3 text-base text-white placeholder:text-white/40"
            />
            <h3 className="mt-6 font-serif text-xl font-black">
              揀你嘅職業
              <span className="ml-2 text-sm font-normal text-white/65">序章反應已幫你預選，可改</span>
            </h3>
            <div className="mt-3 space-y-3" role="radiogroup" aria-label="職業選擇">
              {CLASSES.map((c) => {
                const accent = CLASS_ACCENT[c.id];
                const active = picked === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setPicked(c.id)}
                    className="glass clip-corner w-full p-4 text-left transition active:scale-[0.99]"
                    style={
                      active
                        ? { borderColor: accent.hex, boxShadow: `0 0 26px ${accent.hex}66, inset 0 1px 0 rgba(255,255,255,.1)` }
                        : undefined
                    }
                  >
                    <span className="relative -mx-4 -mt-4 mb-3 block overflow-hidden bg-[#2a3a66]">
                      <img
                        src={CLASS_PORTRAIT[c.id]}
                        loading="eager"
                        decoding="async"
                        alt={`黑貓${c.name}貼紙繪本立繪，裝扮係${CLASS_OUTFIT[c.id]}`}
                        className="aspect-[16/10] w-full object-cover object-[center_30%]"
                      />
                      <span aria-hidden className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#fff6e3] to-transparent" />
                      <span
                        className="absolute bottom-2 left-4 rounded-md px-2 py-0.5 text-[11px] font-black"
                        style={{ background: `${accent.hex}2e`, color: accent.hex, boxShadow: `inset 0 0 0 1px ${accent.hex}88` }}
                      >
                        裝扮：{CLASS_OUTFIT[c.id]}
                      </span>
                    </span>
                    <span className="flex items-center gap-3">
                      <span
                        aria-hidden
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg font-serif text-2xl font-black"
                        style={{ background: `${accent.hex}22`, color: accent.hex, boxShadow: `inset 0 0 0 1px ${accent.hex}88` }}
                      >
                        {accent.glyph}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-serif text-lg font-black leading-tight">
                          {c.name}
                          <span className="ml-2 text-sm font-normal text-white/60">{c.title}</span>
                        </span>
                        <span className="block text-xs font-bold" style={{ color: accent.hex }}>
                          {accent.tagline}
                        </span>
                      </span>
                      {active && <span className="shrink-0 text-sm font-black" style={{ color: accent.hex }}>已揀 ✓</span>}
                    </span>
                    <span className="mt-2 block text-sm leading-relaxed text-white/80">{c.desc}</span>
                    <span className="mt-3 grid grid-cols-3 gap-2 text-center text-xs font-bold">
                      {(
                        [
                          ["膽量", c.base.courage],
                          ["知識", c.base.knowledge],
                          ["運氣", c.base.luck],
                        ] as [string, number][]
                      ).map(([label, v]) => (
                        <span key={label} className="rounded-md bg-white/6 px-2 py-1.5">
                          {label} <b style={{ color: accent.hex }}>{v}</b>
                          <span className="mt-1 block h-1 overflow-hidden rounded-full bg-white/12">
                            <span className="block h-full rounded-full" style={{ width: `${(v / 15) * 100}%`, background: accent.hex }} />
                          </span>
                        </span>
                      ))}
                    </span>
                    <span className="mt-2 block text-sm text-white/85">
                      專屬技「{c.specialName}」：{c.specialDesc}
                    </span>
                  </button>
                );
              })}
              <div className="glass rounded-2xl border-dashed p-4 text-sm text-white/65">
                <span className="font-black text-white">法師學徒</span> — 之後更新加入，敬請期待。
              </div>
            </div>

            <div className="sticky bottom-0 layer-controls -mx-5 mt-6 bg-gradient-to-t from-[#16264d] via-[#16264d]/92 to-transparent px-5 pb-safe pt-6">
              <button
                type="button"
                onClick={() => onCreate(name.trim() || "阿夜", picked)}
                className="btn-neon pulse-glow clip-corner min-h-14 w-full px-4 text-xl"
              >
                踏入暖燈夜街
              </button>
              <p className="mt-1.5 text-center text-xs text-white/60">名唔填都得，預設叫「阿夜」。</p>
            </div>
            <p className="mt-4 text-xs leading-relaxed text-white/60">
              遊戲入面嘅地點同傳聞經虛構化處理，講明係街坊傳聞，唔影射真實人物。
              請勿喺現實闖入私人範圍、路軌或危險地點探靈。
            </p>
          </div>
        )}
      </main>
    </div>
  );
}

function BattleView({
  battle,
  game,
  stats,
  lock,
  onAction,
  onEnemyStrike,
  onDeduction,
  onNightRule,
  onHint,
  onToggleSound,
  onEquipAction,
  onClose,
  onRetry,
}: {
  battle: Battle;
  game: GameState;
  stats: { courage: number; knowledge: number; luck: number };
  lock: boolean;
  onAction: (kind: "attack" | "investigate" | "soothe" | "special" | "flee" | "clue-skill" | "dodge" | "stealth" | "class-solution" | "night-rule" | "active", zone: BattleZone, activeId?: string) => void;
  onEnemyStrike: (zone: BattleZone) => void;
  onDeduction: (choiceIdx: number) => void;
  onNightRule: (choiceIdx: number) => void;
  onHint: () => void;
  onToggleSound: () => void;
  onEquipAction: (
    kind: "identify" | "equip" | "lock" | "dismantle" | "dismantle-unidentified" | "clear-common" | "clear-all",
    equipId?: string,
  ) => void;
  onClose: () => void;
  onRetry: () => void;
}) {
  const cls = CLASSES.find((c) => c.id === game.classId) ?? CLASSES[0]!;
  const truthGoal = battle?.quick ? 40 : game.skills.includes("m4") ? 80 : 100;
  const intent = battle.enemyIntent;
  const intentInfo = INTENT_LABEL[intent];
  const deduction = battle.pendingDeduction ? battle.loc.deductions[battle.deductionsDone] : undefined;
  const nightPuzzle = battle.pendingNightRule ? battle.loc.nightRule : undefined;
  const adaptThreshold = battle.loc.ruleId === "maze" ? 1 : 2;
  const adapted = battle.streakKind !== null && battle.streak >= adaptThreshold;
  const adaptWarn = (kind: string) =>
    battle.streakKind === kind && battle.streak >= adaptThreshold
      ? " · 已適應減半！"
      : adapted
        ? " · 破適應 +專注"
        : "";
  const alertNow = effectiveAlert(battle.loc, battle.turn);
  const alertM = alertMods(battle.loc, battle.turn, battle.alertCooldownUntil);
  const alertPhaseInfo = ALERT_PHASE[alertM.phase];
  const cooldownLeft = Math.max(0, battle.alertCooldownUntil - battle.turn + 1);
  const turnsToNextAlert = (() => {
    for (let t = battle.turn + 1; t <= battle.turn + 12; t++) {
      if (effectiveAlert(battle.loc, t) > alertNow) return t - battle.turn;
    }
    return null;
  })();
  const streakLabel =
    battle.streakKind === "attack"
      ? "攻擊"
      : battle.streakKind === "investigate"
        ? "調查"
        : battle.streakKind === "soothe"
          ? "安撫"
          : null;
  const hasTestimony = game.questsDone.includes(battle.loc.testimonyQuestId);
  // 戰鬥首回合只出三招分層：第一場第 1 回合淨係攻擊／調查／安撫，
  // 第 2 回合加專屬技／閃避／撤退，第 3 回合先出齊線索必殺／職業解法／夜間規律。
  const moveLayer = battle.quick ? 2 : game.battles === 0 ? Math.min(3, battle.turn) : 3; // 雜魚快戰只出主招+閃避撤退，唔出成套系統
  // 3D 站位：搖桿走位唔消耗回合，站位決定招式效果（近打／中查／遠避／掩體）
  const [zone, setZone] = useState<BattleZone>({ band: "mid", cover: "none", dist: 5.8 });
  // UI 分層（試玩意見）：常駐淨係攻擊／調查／安撫三主招，
  // 專屬／必殺／主動／職業解法／規律／閃避／撤退收入「更多招式」；
  // 私心／裏真相／抉擇等次要芯片收入「狀態詳情」，危險警告照常駐。
  const [showMoreMoves, setShowMoreMoves] = useState(false);
  const [showStatusDetails, setShowStatusDetails] = useState(false);
  // 掉落卡分解兩步確認（同裝備欄一致，防誤刪啱啱掉嘅嘢）
  const [armDropDismantle, setArmDropDismantle] = useState<string | null>(null);
  // 半即時 ATB：雙條即時增長；黑貓滿條定格揀招（雙條暫停、走位凍結），
  // 怨靈滿條即出手（站位以嗰刻計）。推理／夜間規律期間 ATB 暫停。
  const [playerAtb, setPlayerAtb] = useState(0);
  const [enemyAtb, setEnemyAtb] = useState(0);
  const [enemyFlash, setEnemyFlash] = useState(false);
  const atbRef = useRef({ player: 0, enemy: 0 });
  const zoneRef = useRef(zone);
  zoneRef.current = zone;
  const command =
    playerAtb >= 100 && !battle.over && !battle.pendingDeduction && !battle.pendingNightRule;
  const playerPeriod = battle.quick ? 1.7 : game.classId === "patrol" ? 2.85 : game.classId === "medium" ? 3.1 : 3.0;
  const enemyPeriod = battle.quick
    ? 2.4 + (intent === "burst" ? 0.5 : 0)
    : ((battle.firstCase ? 5.2 : battle.loc.boss ? 3.3 : 3.7) *
      (battle.phase2 ? 0.88 : 1) *
      (1 - 0.05 * alertNow)) +
    (intent === "burst" ? 0.7 : 0); // 蓄力爆發蓄得耐啲，俾走位入掩體嘅窗口
  const atbCfgRef = useRef({
    paused: true,
    playerPeriod,
    enemyPeriod,
    intent,
    soundOn: game.soundOn,
    onEnemyStrike,
  });
  atbCfgRef.current = {
    paused: Boolean(battle.over || battle.pendingDeduction || battle.pendingNightRule || lock),
    playerPeriod,
    enemyPeriod,
    intent,
    soundOn: game.soundOn,
    onEnemyStrike,
  };
  // 推理定格完結：怨靈條封頂 70，俾返走位反應時間，唔好答完即刻捱打
  const prevPendingRef = useRef(false);
  useEffect(() => {
    if (prevPendingRef.current && !battle.pendingDeduction && atbRef.current.enemy > 70) {
      atbRef.current.enemy = 70;
      setEnemyAtb(70);
    }
    prevPendingRef.current = battle.pendingDeduction;
  }, [battle.pendingDeduction]);
  useEffect(() => {
    // Delta-time 推進：用真實時間戳計 dt（engine.frameDeltaSeconds），
    // 唔假設 setInterval(50) 就係 0.05 秒——慢機／後台節流嗰陣
    // interval 會遲到，固定 dt 會令 ATB 節奏漂移變慢動作。
    // 失焦／切後台即暫停，返嚟重置時間戳，唔補算離開期間，
    // 唔會一返嚟就俾怨靈出手。
    let lastMs = performance.now();
    let focused = true;
    const onBlur = () => { focused = false; };
    const onFocus = () => { focused = true; lastMs = performance.now(); };
    const onVis = () => {
      if (document.visibilityState === "visible") lastMs = performance.now();
    };
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVis);
    const id = window.setInterval(() => {
      const nowMs = performance.now();
      const dt = frameDeltaSeconds(nowMs, lastMs, 0.1);
      lastMs = nowMs;
      const cfg = atbCfgRef.current;
      const a = atbRef.current;
      if (cfg.paused || !focused || document.visibilityState === "hidden" || a.player >= 100) return; // 定格揀招／失焦：雙條凍結
      const step = advanceAtb(a, dt, cfg);
      a.player = step.state.player;
      a.enemy = step.state.enemy;
      if (step.crossedWarning) playIntentCue(cfg.intent, cfg.soundOn);
      if (step.enemyStruck) {
        setPlayerAtb(a.player);
        setEnemyAtb(0);
        setEnemyFlash(true);
        window.setTimeout(() => setEnemyFlash(false), 450);
        cfg.onEnemyStrike(zoneRef.current);
        return;
      }
      if (a.player >= 100) {
        try { navigator.vibrate?.(18); } catch { /* 震唔到唔影響 */ }
      }
      setPlayerAtb(a.player);
      setEnemyAtb(a.enemy);
    }, 50);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);
  const soothePct = sootheChance(game, stats, battle, zone);
  const investigatePct = investigateChance(game, stats);
  // 預計反擊傷害：同結算共用 counterRange，按目前站位即時計，企邊度痛幾多一目了然
  const forecast = counterRange(game, battle, zone, battle.lastKind ?? "attack");
  const forecastText =
    intent === "burst"
      ? zone.cover !== "none"
        ? `預計膽量 −${fmtRange(forecast.normal)}（掩體擋爆發）`
        : `預計膽量 −${fmtRange(forecast.burst)}（未打斷）／打斷後 −${fmtRange(forecast.normal)}${game.skills.includes("p3") && !battle.burstShieldUsed ? "／鐵膽可免疫一次" : ""}`
      : intent === "drain"
        ? `預計膽量 −${fmtRange(forecast.drain)}（未打斷）／打斷後 −${fmtRange(forecast.normal)}`
        : `預計膽量 −${fmtRange(forecast.normal)}（目前站位）`;
  // 首 5 分鐘教練提示：一次只講一條規則，講完即收，唔疊加。
  const coach: string | null =
    battle.over || battle.pendingDeduction || battle.pendingNightRule
      ? null
      : battle.firstCase && battle.turn === 1
        ? "① 蓄力期間走中距離，滿條定格撳「調查」"
        : game.battles < 3 && intent === "burst"
          ? "▲ 蓄力預警 — 走入掩體／拉遠，或者等定格用攻擊／安撫打斷佢條"
          : game.battles < 3 && battle.focus <= 0
            ? "專注冇晒 — 攻擊可以回復專注"
            : battle.firstCase && battle.truth >= 24 && battle.deductionsDone === 0
              ? "真相差唔多，推理嚟緊 — 記住街坊講法"
              : null;
  const logRef = useRef<HTMLDivElement>(null);
  // 戰鬥 log 摺起：平時只出最新一行，撳「記錄」先展開全文，畫面留俾 3D
  const [logOpen, setLogOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false); // 線索筆記：已揭線索隨時翻查，唔使碌戰鬥記錄
  // 記錄預設收合：每場新戰鬥（換案件／重打）都收返起，唔好上一場展開帶到下一場
  const logBattleRef = useRef({ locId: battle.loc.id, turn: battle.turn });
  useEffect(() => {
    const prev = logBattleRef.current;
    // 換案件，或者重打令回合跌返第 1 循環，都當新一場：記錄收返起
    if (prev.locId !== battle.loc.id || (battle.turn === 1 && prev.turn > 1)) {
      setLogOpen(false);
    }
    logBattleRef.current = { locId: battle.loc.id, turn: battle.turn };
  }, [battle.loc.id, battle.turn]);
  const [copied, setCopied] = useState(false);
  const [moveCmd, setMoveCmd] = useState<{ nonce: number; x: number; z: number } | null>(null);
  const [fx, setFx] = useState<{ nonce: number; kind: string } | null>(null);
  const nonceRef = useRef(0);
  const handleAction = (kind: Parameters<typeof onAction>[0], activeId?: string) => {
    // 撤退唔使等行動條滿（v0.9.1）：固定撤退掣隨時撳得，
    // 唔消耗行動條、唔推後怨靈條，直接退返街道。
    if (kind === "flee") {
      if (lock || battle.over) return;
      nonceRef.current += 1;
      setFx({ nonce: nonceRef.current, kind });
      onAction(kind, { ...zone });
      return;
    }
    if (!command) return;
    // 出招打斷怨靈節奏：推後佢條，兼封頂 85 留返走位反應時間；
    // 夜間規律係定格推理，唔消耗行動條，答完返嚟繼續揀招。
    const pushback =
      kind === "special" || kind === "clue-skill" || kind === "class-solution" || kind === "active"
        ? 25
        : kind === "attack" || kind === "soothe"
          ? 12
          : kind === "stealth"
            ? 30
            : kind === "dodge"
              ? 10 + (hasTalent(game, "t-cover-hand") ? 10 : 0)
            : kind === "investigate"
              ? 5
              : 0;
    atbRef.current.enemy = pushbackEnemyAtb(atbRef.current.enemy, pushback);
    setEnemyAtb(atbRef.current.enemy);
    if (kind !== "night-rule") {
      atbRef.current.player = 0;
      setPlayerAtb(0);
    }
    nonceRef.current += 1;
    setFx({ nonce: nonceRef.current, kind });
    onAction(kind, { ...zone, warning: intent === "burst" && enemyAtb >= 70 }, activeId);
  };
  const quickMove = (key: string) => {
    const preset = BATTLE_PRESETS[key];
    if (!preset) return;
    nonceRef.current += 1;
    setMoveCmd({ nonce: nonceRef.current, x: preset.x, z: preset.z });
  };
  const zoneSafety =
    zone.cover !== "none"
      ? { mark: "● 安全", color: "#0c7a55" }
      : zone.band === "near"
        ? { mark: "▲ 危險", color: "#c2183a" }
        : zone.band === "mid"
          ? { mark: "◆ 觀察", color: "#9a6a00" }
          : { mark: "● 安全", color: "#0e7d99" };
  // 危險區提示對稱（Gemini）：每個站位用同一格式同時講收益同代價，
  // 唔好淨標「安全」收埋代價、淨標「危險」收埋收益。
  const isPlatformBattle = battle.loc.id === "choihung" && !battle.quick;
  const coverLabel = (kind: "scaffold" | "tram") =>
    isPlatformBattle ? (kind === "scaffold" ? "月台柱後" : "廣告牌後") : kind === "scaffold" ? "竹棚掩體" : "電車站掩體";
  const zoneText =
    zone.cover === "scaffold"
      ? `${coverLabel("scaffold")} · 收益：反擊減半、擋蓄力爆發｜代價：調查真相減半`
      : zone.cover === "tram"
        ? `${coverLabel("tram")} · 收益：反擊減半、擋蓄力爆發｜代價：調查真相減半`
        : zone.band === "near"
          ? "近距離 · 收益：攻擊 +6、安撫 +10%｜代價：反擊 +2"
          : zone.band === "mid"
            ? "中距離 · 收益：調查真相 +4（最佳觀察位）｜代價：冇掩體，反擊照常"
            : "遠距離 · 收益：反擊 −2｜代價：攻擊減半、安撫 −15%";
  // 舞台頂芯片闊度有限，完整收益／代價喺 aria 同快速走位掣度講，
  // 芯片只出短版，唔好俾 truncate 截走一半（試玩實測截斷）。
  const zoneChipText =
    zone.cover !== "none"
      ? `${coverLabel(zone.cover)} · 反擊減半`
      : zone.band === "near"
        ? "近距離 · 攻擊 +6、安撫 +10%"
        : zone.band === "mid"
          ? "中距離 · 調查真相 +4"
          : "遠距離 · 反擊 −2";
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [battle.log.length]);

  const caseCard =
    battle.over && battle.over !== "retreat"
      ? [
          "【夜巡香港 · 結案卡】",
          `案件：${battle.loc.name}（${battle.loc.district}）`,
          `結局：${battle.over === "truth" ? (battle.deductionsCorrect >= battle.loc.deductions.length ? "裏真相 — 三重推理全對，怪事安息" : "真相結局 — 證物齊全，怪事安息") : "硬贏 — 怪事退咗，檔案未齊"}${battle.altNight ? "（異色夜巡）" : ""}`,
          `夜巡者：${game.name}（${cls.name} Lv.${game.level}）· 用咗 ${battle.turn} 回合`,
          battle.rewardText,
          "暖燈夜街，邊度有傳聞，邊度就有夜巡者。",
        ].join("\n")
      : "";

  return (
    <div
      role="dialog"
      aria-label={`${battle.loc.name}戰鬥`}
      className="fixed inset-0 layer-panel isolate flex flex-col bg-[#16264d] text-white"
    >
      <SafeAreaTopScrim backgroundColor="#16264d" />
      <div className="scanlines relative h-[40dvh] min-h-[248px] shrink-0 overflow-hidden">
        <Battle3D
          locId={battle.loc.id}
          classId={game.classId}
          altNight={battle.altNight}
          phase2={battle.phase2}
          intent={intent}
          turn={battle.turn}
          over={battle.over}
          tramTurn={tramPassTurn(battle.turn)}
          moveCmd={moveCmd}
          fx={fx}
          frozen={command || battle.pendingDeduction || battle.pendingNightRule}
          onZone={setZone}
          quickEnabled={command && !battle.over}
          onQuickAction={(kind) => {
            if (!command || battle.over) return;
            handleAction(kind === "skill" ? "special" : kind);
          }}
        />
        {enemyFlash && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 layer-glow"
            style={{ boxShadow: "inset 0 0 90px rgba(255,34,68,0.75)", background: "rgba(255,34,68,0.10)" }}
          />
        )}
        <div className="pointer-events-none absolute inset-x-0 top-0 layer-hud bg-gradient-to-b from-[#16264d]/65 to-transparent px-3 pb-3 pt-1.5">
          <p className="text-[10px] font-black tracking-[0.25em] text-cyan-300">
            第 {battle.turn} 循環 · {battle.loc.district}{battle.loc.boss ? " · BOSS" : ""}
          </p>
          <h2 className="neon-pink-text font-serif text-lg font-black leading-tight">
            {battle.loc.enemyName}
            {(battle.phase2 || battle.revealed) && (
              <span className="ml-2 align-middle text-[11px] font-black text-[#ffe9a3]">
                {battle.phase2 ? "執念形態 " : ""}
                {battle.revealed ? `弱點：${WEAKNESS_LABEL[battle.loc.weakness]}${battle.guardTurns > 0 ? `（護住剩 ${battle.guardTurns}）` : ""}` : battle.phase2 ? "（未睇穿弱點）" : ""}
              </span>
            )}
          </h2>
        </div>
        {!battle.over && (
          <p
            role="status"
            aria-label={`當前站位${zoneSafety.mark}：${zoneText}，距離怨靈約 ${zone.dist.toFixed(1)} 米`}
            className="pointer-events-none absolute bottom-2 left-2 layer-chip max-w-[62%] rounded-2xl border-2 px-2.5 py-1 text-left text-[11px] font-black leading-snug"
            style={{
              borderColor: zoneSafety.color,
              background: "rgba(255,246,227,.9)",
              color: "#4a2c1a",
            }}
          >
            <span style={{ color: zoneSafety.color }}>{zoneSafety.mark}</span>
            {" · "}{zoneChipText} · {zone.dist.toFixed(1)} 米
          </p>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
      {!battle.over && !battle.pendingDeduction && !battle.pendingNightRule && (
        <div className="mx-auto flex w-full max-w-xl shrink-0 items-center gap-1 px-3 pt-1" aria-label="快速走位（危險安全標示）">
          {(
            [
              ["near", "▲近打", "#ff5577", "快速走位去近距離（危險：收益攻擊加六、安撫加一成；代價反擊加二）"],
              ["mid", "◆中查", "#ffd23c", "快速走位去中距離觀察位（收益調查真相加四；代價冇掩體、反擊照常）"],
              ["far", "●拉遠", "#7dd8ff", "快速走位拉遠距離（安全：收益反擊減二；代價攻擊減半、安撫減一成半）"],
              ["scaffold", isPlatformBattle ? "●月台柱" : "●竹棚", "#2ee6a8", `快速走位去${coverLabel("scaffold")}（安全：收益反擊減半、擋蓄力爆發；代價調查真相減半）`],
              ["tram", isPlatformBattle ? "●廣告牌" : tramPassTurn(battle.turn) ? "●電車" : "○電車", tramPassTurn(battle.turn) ? "#00d5e8" : "rgba(255,255,255,.4)", tramPassTurn(battle.turn) ? `快速走位去${coverLabel("tram")}（安全：收益反擊減半、擋蓄力爆發；代價調查真相減半）` : `快速走位去${coverLabel("tram")}（未到時機，暫時唔算掩體：冇收益都冇代價）`],
            ] as const
          ).map(([key, label, color, aria]) => (
            <button
              key={key}
              type="button"
              onClick={() => quickMove(key)}
              disabled={command}
              aria-label={aria}
              className="min-h-8 flex-1 whitespace-nowrap rounded-full border px-1 text-[11px] font-black transition active:scale-[0.97] disabled:opacity-35"
              style={{ borderColor: color, color, background: "rgba(255,255,255,.05)" }}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="mx-auto w-full max-w-xl shrink-0 space-y-1 px-3 pt-1">
        {!battle.over && (
          <details className="rounded-lg border border-[#9a6ae0]/40 bg-[#9a6ae0]/10 px-2.5 py-1 text-[11px] font-bold leading-snug text-[#e3c8ff]">
            <summary className="cursor-pointer list-none">
              本案規則「{battle.loc.ruleName}」▸
              {battle.revisit ? ` · 重訪${battle.revisitState === "blackout" ? "停電夜" : "鬼打牆"}` : ""}
              {battle.altNight ? " · 異色夜巡獎勵雙倍" : ""}
            </summary>
            <p className="mt-0.5">{battle.loc.ruleDesc}</p>
          </details>
        )}
        {battle.consequenceLine && (
          <p role="status" className="rounded-lg border border-[#ffb02e]/70 bg-[#ffb02e]/12 px-2.5 py-1.5 text-[13px] font-black leading-snug text-[#ffe1b3]">
            後果回應：{battle.consequenceLine}
          </p>
        )}
        {battle.quick && !battle.over && (
          <p role="status" className="rounded-lg border border-[#9a6ae0]/70 bg-[#9a6ae0]/15 px-2.5 py-1 text-center text-[12px] font-black text-[#e3c8ff]">
            雜魚快戰：15-30 秒打散佢（真相 40 結案／怨氣歸零都得）
          </p>
        )}
        {intent === "burst" && enemyAtb >= 70 && !battle.over && (
          <p role="alert" className="rounded-lg border border-[#ff2244]/80 bg-[#ff2244]/15 px-2.5 py-1 text-center text-[12px] font-black text-[#ffb3c2]">
            ▲ 黑貓炸毛預警！攻擊＝撲擊打斷（額外 −6）· 調查＝探線索（真相 +6，唔打斷）· 或者閃避／入掩體
          </p>
        )}
        {!battle.over && (
          <div
            className="rounded-xl border px-2.5 py-1.5"
            style={{
              borderColor: command ? "rgba(255,194,60,.85)" : "rgba(46,196,216,.35)",
              background: command ? "rgba(255,194,60,.10)" : "rgba(255,255,255,.04)",
              boxShadow: command ? "0 0 20px rgba(255,194,60,.35)" : undefined,
            }}
            aria-label={`半即時行動條：黑貓 ${Math.round(playerAtb)}%，怨靈 ${Math.round(enemyAtb)}%${command ? "，定格揀招" : "，蓄力期間可以走位"}`}
          >
            <div className="flex items-center gap-2">
              <span aria-hidden className="w-14 shrink-0 text-[11px] font-black text-[#ffe1b3]">🐾 黑貓</span>
              <div className="h-3 flex-1 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="黑貓行動條" aria-valuenow={Math.round(playerAtb)} aria-valuemax={100}>
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${playerAtb}%`,
                    background: command ? "linear-gradient(90deg,#ffc23c,#f2506e)" : "linear-gradient(90deg,#2ec4d8,#ffc23c)",
                    boxShadow: "0 0 12px rgba(255,194,60,.8)",
                    transition: "width 50ms linear",
                  }}
                />
              </div>
              <span className="w-24 shrink-0 text-right text-[11px] font-black tabular-nums text-white/90">
                {command ? "⏸ 定格！揀招" : battle.pendingDeduction || battle.pendingNightRule ? "推理定格" : `${Math.round(playerAtb)}% 蓄力`}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-2">
              <span aria-hidden className="w-14 shrink-0 text-[11px] font-black" style={{ color: intentInfo.color }}>
                {intentInfo.shape} 怨靈
              </span>
              <div className="relative h-3 flex-1 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="怨靈行動條" aria-valuenow={Math.round(enemyAtb)} aria-valuemax={100}>
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${enemyAtb}%`,
                    background: `linear-gradient(90deg, ${intentInfo.color}88, ${intentInfo.color})`,
                    boxShadow: enemyAtb >= 70 ? `0 0 14px ${intentInfo.color}` : undefined,
                    transition: "width 50ms linear",
                  }}
                />
                <span aria-hidden className="absolute inset-y-0 w-px bg-white/60" style={{ left: "70%" }} />
              </div>
              <span className="w-24 shrink-0 text-right text-[11px] font-black tabular-nums" style={{ color: enemyAtb >= 70 ? intentInfo.color : "rgba(255,255,255,.75)" }}>
                {enemyAtb >= 100
                  ? "條滿！打斷佢"
                  : enemyAtb >= 70
                    ? intent === "burst"
                      ? "▲ 蓄力預警！"
                      : "就嚟出手！"
                    : `${Math.round(enemyAtb)}% 蓄力`}
              </span>
            </div>
            {(command && enemyAtb >= 85) || (intent === "burst" && enemyAtb >= 70 && !command) ? (
              <p className="mt-1 text-[11px] font-black leading-snug text-[#ffc2cd]">
                {command
                  ? "▲危險：定格中怨靈條凍結——呢招用攻擊／安撫／閃避打斷佢，唔係解凍即刻出手。"
                  : "▲危險蓄力：即刻走入●安全掩體（竹棚／電車站）或者拉遠；等定格打斷都得。"}
              </p>
            ) : null}
          </div>
        )}
        {!battle.over && !battle.pendingDeduction && (
          <div
            role="status"
            aria-label={`怪事意圖${intentInfo.name}，${intentInfo.hint}，提示音係${intentInfo.sound}`}
            className="flex items-center gap-2 rounded-lg border px-2.5 py-1 text-xs font-bold leading-snug"
            style={{
              borderColor: `${intentInfo.color}99`,
              background: `${intentInfo.color}1a`,
              boxShadow: `0 0 16px ${intentInfo.color}33`,
            }}
          >
            <span
              aria-hidden
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-sm"
              style={{ background: `${intentInfo.color}2e`, color: intentInfo.color }}
            >
              {intentInfo.shape}
            </span>
            <span className="min-w-0 flex-1">
              {intent === "burst" ? "▲危險 · " : intent === "approach" ? "●一般 · " : "◆注意 · "}
              {intentInfo.name} — {intentInfo.hint}
              <span className="block font-black">{forecastText}</span>
            </span>
          </div>
        )}
        {!battle.over && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-black">
            {/* 降噪：芯片只喺相關嗰陣先出現（警戒未升、電車未到、私心已共鳴都唔出），
                一次最多睇到兩三個，唔使喺一堆狀態入面搵重點。 */}
            <button
              type="button"
              aria-expanded={showStatusDetails}
              onClick={() => setShowStatusDetails((v) => !v)}
              className="btn-ghost min-h-8 rounded-md px-2 py-1 text-[11px]"
            >
              狀態詳情{showStatusDetails ? " ▴" : " ▾"}
            </button>
            {battle.firstCase && firstCaseChoiceDef(game) && (
              <span
                className="rounded-md border border-[#f2b83c]/80 bg-[#f2b83c]/12 px-2 py-1 text-[#ffe1b3]"
                aria-label={`第一案選擇後果生效中：${firstCaseChoiceDef(game)!.label}，結案真相獎勵${firstCaseRewardText(firstCaseChoiceDef(game)!.clearReward.truth)}`}
              >
                第七下：{firstCaseChoiceDef(game)!.id === "guard-taboo" ? "守禁忌" : "破禁忌"}
                {" · "}真相 +{firstCaseChoiceDef(game)!.truthBonus}
                {" · "}怨氣 {firstCaseChoiceDef(game)!.resentmentDelta > 0 ? "+" : ""}{firstCaseChoiceDef(game)!.resentmentDelta}
                {firstCaseChoiceDef(game)!.focusBonus ? ` · 專注 +${firstCaseChoiceDef(game)!.focusBonus}` : ""}
                {firstCaseChoiceDef(game)!.revealWeakness ? " · 弱點已揭示" : ""}
                {" · "}結案真相再派{firstCaseRewardText(firstCaseChoiceDef(game)!.clearReward.truth)}
              </span>
            )}
            {alertNow > 0 && (
            <span
              className="rounded-md border px-2 py-1"
              style={{
                borderColor: alertNow === 1 ? "rgba(255,210,60,.6)" : "rgba(255,34,68,.8)",
                color: alertNow === 0 ? "#a5f3fc" : alertNow === 1 ? "#ffe9a3" : "#ffc2cd",
                background: "rgba(255,255,255,.05)",
              }}
              aria-label={`警戒狀態機階段${alertPhaseInfo.label}，時鐘 ${alertNow} 級`}
            >
              警戒 {alertPhaseInfo.shape} {alertPhaseInfo.label}（時鐘 {alertNow}/3）
              <span aria-hidden className="ml-1.5 inline-flex gap-0.5 align-middle">
                {[1, 2, 3].map((i) => (
                  <span key={i} className={`h-2 w-2 rotate-45 rounded-[1px] ${i <= alertNow ? "bg-[#ff2244] shadow-[0_0_6px_rgba(255,34,68,0.9)]" : "bg-white/15"}`} />
                ))}
              </span>
              {alertM.phase === "cooldown"
                ? ` · 餘波剩 ${cooldownLeft} 回合`
                : alertM.phase === "lockdown"
                  ? ` · 反擊 +${alertM.counter}，安撫減半`
                  : alertM.phase === "search"
                    ? ` · 反擊 +1${turnsToNextAlert ? `，${turnsToNextAlert} 回合後封鎖` : ""}`
                    : ""}
              {` · 獎勵 +${alertNow * 10}%`}
            </span>
            )}
            {(tramPassTurn(battle.turn) || tramPassTurn(battle.turn + 1)) && (
            <span
              className="rounded-md border px-2 py-1"
              style={{
                borderColor: tramPassTurn(battle.turn) ? "rgba(0,213,232,.9)" : "rgba(0,213,232,.4)",
                color: tramPassTurn(battle.turn) ? "#c9f6fd" : "#9fd8e2",
                background: tramPassTurn(battle.turn) ? "rgba(0,213,232,.16)" : "rgba(255,255,255,.04)",
                boxShadow: tramPassTurn(battle.turn) ? "0 0 14px rgba(0,213,232,.45)" : undefined,
              }}
              aria-label={
                tramPassTurn(battle.turn)
                  ? "電車時間表分支窗口：本回合電車到站，攻擊加四、調查加四、安撫入降溫餘波"
                  : `電車時間表：${TRAM_PERIOD - (battle.turn % TRAM_PERIOD)} 回合後電車到站`
              }
            >
              {tramPassTurn(battle.turn)
                ? "叮叮到站：攻擊 +4／調查 +4／安撫降溫"
                : "叮叮下一回合到站，留返大招"}
            </span>
            )}
            {showStatusDetails && !battle.secretEchoed && (
            <span
              className="rounded-md border px-2 py-1"
              style={{
                borderColor: "rgba(255,176,46,.4)",
                color: "#d8c9a8",
                background: "rgba(255,255,255,.04)",
              }}
              aria-label="黑貓私心：驚冇人等佢，安撫成功會共鳴，真相加六"
            >
              私心：安撫成功真相 +6
            </span>
            )}
            {showStatusDetails && battle.keyChoiceSide && (
              <span
                className="rounded-md border px-2 py-1"
                style={{
                  borderColor: battle.keyChoiceSide === "trust" ? "rgba(255,176,46,.7)" : "rgba(199,125,255,.7)",
                  color: battle.keyChoiceSide === "trust" ? "#ffe1b3" : "#e3c8ff",
                  background: "rgba(255,255,255,.05)",
                }}
              >
                {battle.keyChoiceSide === "trust"
                  ? battle.companionShield
                    ? "抉擇·信任：守護仲喺度"
                    : "抉擇·信任：守護已用"
                  : "抉擇·私心：冇配角提示"}
              </span>
            )}
            {battle.stealthBonus && (
            <span
              className="rounded-md border px-2 py-1"
              style={{
                borderColor: "rgba(62,201,143,.7)",
                color: "#b8f5dd",
                background: "rgba(62,201,143,.12)",
              }}
              aria-label="屏息潛行生效中：下一次調查真相額外加八，但潛行唔打斷蓄力"
            >
              ● 屏息中：下次調查真相 +8（唔打斷蓄力）
            </span>
            )}
            {battle.dodgeWindow && (
              <span
                role="status"
                className="rounded-md border border-[#3ec98f]/80 bg-[#3ec98f]/15 px-2 py-1 text-[#b8f5dd]"
                aria-label="免反擊喘息生效中：下一次反擊成下免除，唔扣膽量"
              >
                ● 免反擊喘息：下一次反擊成下免除
              </span>
            )}
            {showStatusDetails && !battle.quick && (
              <span
                className="rounded-md border px-2 py-1"
                style={{
                  borderColor:
                    battle.deductionsCorrect === battle.deductionsDone
                      ? "rgba(242,184,60,.7)"
                      : "rgba(255,255,255,.25)",
                  color:
                    battle.deductionsCorrect === battle.deductionsDone ? "#ffe9a3" : "rgba(255,255,255,.55)",
                  background: "rgba(255,255,255,.05)",
                }}
                aria-label={
                  battle.deductionsCorrect === battle.deductionsDone
                    ? `裏真相門檻：推理全對 ${battle.deductionsCorrect}/${battle.loc.deductions.length} 加真相結局`
                    : "今場裏真相已錯過：推理錯咗一題，重訪再追"
                }
              >
                {battle.deductionsCorrect === battle.deductionsDone
                  ? `裏真相：推理全對 ${battle.deductionsCorrect}/${battle.loc.deductions.length}＋真相結局`
                  : "裏真相今場已錯過 · 重訪再追"}
              </span>
            )}
            {(showStatusDetails || adapted) && streakLabel && battle.streak >= adaptThreshold && (
              <span
                className={`rounded-md border px-2 py-1 ${adapted ? "border-[#f2506e]/70 bg-[#f2506e]/12 text-[#ffb3d1]" : "border-white/20 bg-white/5 text-white/75"}`}
                aria-label={`怪事適應：連用${streakLabel} ${battle.streak} 次${adapted ? "，已適應減半，換招可以破適應" : ""}`}
              >
                怪事適應：{streakLabel} ×{battle.streak}
                <span aria-hidden className="ml-1.5 inline-flex gap-0.5 align-middle">
                  {Array.from({ length: adaptThreshold + 1 }, (_, i) => (
                    <span key={i} className={`h-2 w-2 rounded-full ${i < battle.streak ? (adapted ? "bg-[#f2506e]" : "bg-[#ffd23c]") : "bg-white/15"}`} />
                  ))}
                </span>
                {adapted ? " 已適應減半 — 換招破適應" : ` 再連用 ${adaptThreshold + 1 - battle.streak} 次減半`}
              </span>
            )}
          </div>
        )}
        <div className="grid grid-cols-3 gap-x-2.5">
          <Bar label="怨氣" ariaLabel="怨氣，歸零硬贏" value={battle.resentment} max={battle.loc.resentment} gradient="linear-gradient(90deg,#f2506e,#ff3860)" />
          <Bar label="真相" ariaLabel={`真相，滿 ${truthGoal} 真相結局`} value={battle.truth} max={truthGoal} gradient="linear-gradient(90deg,#ffd23c,#ff9f2e)" />
          <Bar label="膽量" ariaLabel={`${game.name}膽量`} value={battle.courageLeft} max={stats.courage} gradient="linear-gradient(90deg,#2ec4d8,#3ec98f)" />
        </div>
        <div className="flex items-center gap-2" aria-label={`專注 ${battle.focus}/${FOCUS_MAX}`}>
          <p className="text-[11px] font-black tracking-wide">專注</p>
          <p aria-hidden className="flex gap-1">
              {Array.from({ length: FOCUS_MAX }, (_, i) => (
                <span
                  key={i}
                  className={`h-2.5 w-2.5 rotate-45 rounded-[2px] ${
                    i < battle.focus ? "bg-[#2ec4d8] shadow-[0_0_8px_rgba(46,196,216,0.9)]" : "bg-white/15"
                  }`}
                />
              ))}
          </p>
        </div>
      </div>

      <div className="mx-auto w-full max-w-xl shrink-0 overflow-y-auto px-3">
        {battle.over && (
          <div className="glass clip-corner rise-in overflow-hidden" style={{ borderColor: battle.over === "truth" ? "rgba(255,210,60,.7)" : undefined }}>
            <div className="relative">
              <img src={LOC_IMAGES[battle.loc.id]} alt="" loading="lazy" decoding="async" className="loc-sticker h-24 w-full object-cover opacity-90" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#fff6e3] via-transparent to-transparent" />
              <p className="absolute bottom-2 left-3 font-serif text-lg font-black">
                {battle.over === "truth"
                  ? "結案 — 真相結局達成"
                  : battle.over === "hard"
                    ? "結案 — 硬贏，檔案未齊"
                    : "今晚撤退"}
              </p>
              <span aria-hidden className="talisman absolute right-3 top-3 flex h-9 w-9 rotate-6 items-center justify-center rounded-md font-serif text-lg">
                {battle.over === "truth" ? "結" : battle.over === "hard" ? "退" : "撤"}
              </span>
            </div>
            <div className="p-3.5">
              <p className="text-sm leading-relaxed text-white/90">{battle.rewardText}</p>
              {battle.drops.length > 0 && (
                <ul className="mt-3 space-y-2" aria-label="今場裝備掉落">
                  {battle.drops.map((d, i) => {
                    const def = EQUIPMENT.find((e) => e.id === d.id);
                    const rc = RARITY_LABEL[d.rarity];
                    // 即時比較（ChatGPT P0）：掉落 vs 而家裝備緊嗰件，
                    // 效果數字、稀有度、套裝進度一次過睇，唔使返技能頁先知值唔值換
                    const stillUnidentified = game.unidentified.includes(d.id);
                    const owned = game.equipment.includes(d.id);
                    const lv = game.equipLevels[d.id] ?? 0;
                    // 四槽：比較對象係掉落嗰件自己個槽嘅現裝備，唔係其他槽
                    const dropSlot = EQUIP_SLOT[d.id];
                    const occupantId = dropSlot ? game.equippedSlots[dropSlot] : null;
                    const equippedDef = occupantId
                      ? EQUIPMENT.find((e) => e.id === occupantId)
                      : undefined;
                    const set = EQUIP_SETS.find((x) =>
                      (x.items as readonly string[]).includes(d.id),
                    );
                    const setOwned = set
                      ? set.items.filter((id) => game.equipment.includes(id)).length
                      : 0;
                    const dismantled =
                      d.kind === "unidentified" && !stillUnidentified && !owned;
                    return (
                      <li
                        key={`${d.id}-${i}`}
                        className="rise-in rounded-2xl border-[3px] bg-[#fffaf0] px-3 py-2.5 text-[#4a2c1a]"
                        style={{ borderColor: rc.color, boxShadow: `0 4px 0 rgba(74,44,26,.45), 0 0 18px ${rc.color}55` }}
                      >
                        <div className="flex items-center gap-3">
                          <span
                            aria-hidden
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-serif text-lg font-black text-white"
                            style={{ background: rc.color, border: "2.5px solid #6b4226", textShadow: "1px 1px 0 rgba(74,44,26,.5)" }}
                          >
                            {stillUnidentified ? "？" : "器"}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block font-black leading-tight">
                              {stillUnidentified ? "未辨識裝備" : (def?.name ?? d.id)}
                              {owned && lv > 0 ? ` +${lv}` : ""}
                              <span className="ml-1.5 rounded px-1.5 py-0.5 align-middle text-[11px] font-black text-white" style={{ background: rc.color }}>
                                {rc.name}
                              </span>
                              {game.lockedEquipment.includes(d.id) && (
                                <span className="ml-1.5 align-middle text-xs" aria-label="已鎖定">🔒</span>
                              )}
                            </span>
                            <span className="block text-xs font-bold text-[#8a6a52]">
                              {stillUnidentified
                                ? `只知係【${rc.name}】，辨識免費，揭曉即刻同現裝備比較${d.amount > 1 ? `；而家有 ${d.amount} 份，辨識嗰陣多出嘅轉強化` : ""}`
                                : dismantled
                                  ? "已分解換夜巡幣，背包騰返位出嚟"
                                  : d.kind === "bagfull"
                                    ? `背包爆滿（${BAG_CAPACITY} 格），已自動分解換 ${d.amount} 夜巡幣，唔會唔見。去技能頁分解／清背包騰位`
                                    : d.kind === "upgrade"
                                      ? `重複掉落，自動強化到 +${d.amount}（${equipEffectText(d.id, d.amount)}）`
                                      : d.kind === "coins"
                                        ? `重複兼滿級，換 ${d.amount} 夜巡幣`
                                        : equipEffectText(d.id, lv)}
                            </span>
                          </span>
                        </div>
                        {!stillUnidentified && !dismantled && def && (
                          <div className="mt-2 rounded-xl border-2 border-[#6b4226]/30 bg-white/60 px-2.5 py-2 text-xs font-bold leading-relaxed" aria-label={`即時比較：${def.name}同現裝備`}>
                            <p>
                              掉落：{def.name}
                              {lv > 0 ? ` +${lv}` : ""}【{rc.name}】{equipEffectText(d.id, lv)}
                              {set ? ` · ${set.name} ${setOwned}/2${setOwned >= 2 ? `（集齊，${set.bonusText}生效）` : `（差「${EQUIPMENT.find((e) => (set.items as readonly string[]).includes(e.id) && !game.equipment.includes(e.id))?.name ?? ""}」集齊，${set.bonusText}）`}` : ""}
                            </p>
                            <p className="text-[#8a6a52]">
                              {EQUIP_SLOTS.find((x) => x.id === dropSlot)?.name}槽現裝備：{equippedDef
                                ? `${equippedDef.name}${(game.equipLevels[equippedDef.id] ?? 0) > 0 ? ` +${game.equipLevels[equippedDef.id]}` : ""}【${RARITY_LABEL[equippedDef.rarity].name}】${equipEffectText(equippedDef.id, game.equipLevels[equippedDef.id] ?? 0)}`
                                : "空槽，裝上即生效，唔使換走任何嘢"}
                              {" — "}
                              {compareVerdict(d.id, lv, occupantId, occupantId ? (game.equipLevels[occupantId] ?? 0) : 0, game.equipment)}
                            </p>
                          </div>
                        )}
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {stillUnidentified && (
                            <>
                              <button
                                type="button"
                                aria-label={`辨識未辨識${rc.name}裝備`}
                                onClick={() => onEquipAction("identify", d.id)}
                                className="btn-neon min-h-10 flex-1 rounded-xl px-3 text-sm"
                              >
                                🔍 辨識（免費）
                              </button>
                              <button
                                type="button"
                                aria-label={`分解未辨識${rc.name}裝備換夜巡幣`}
                                onClick={() => {
                                  if (armDropDismantle === `u:${d.id}`) {
                                    setArmDropDismantle(null);
                                    onEquipAction("dismantle-unidentified", d.id);
                                  } else setArmDropDismantle(`u:${d.id}`);
                                }}
                                className="btn-ghost min-h-10 rounded-xl px-3 text-sm"
                              >
                                {armDropDismantle === `u:${d.id}`
                                  ? `確認分解換 ${dismantleValue(d.rarity, 0) * game.unidentified.filter((id) => id === d.id).length} 幣？`
                                  : "唔辨識，分解換幣"}
                              </button>
                            </>
                          )}
                          {owned && !isEquippedId(game.equippedSlots, d.id) && (
                            <button
                              type="button"
                              aria-label={`立即裝備${def?.name ?? d.id}`}
                              onClick={() => onEquipAction("equip", d.id)}
                              className="btn-neon min-h-10 flex-1 rounded-xl px-3 text-sm"
                            >
                              立即裝去{EQUIP_SLOTS.find((x) => x.id === dropSlot)?.name}槽
                            </button>
                          )}
                          {owned && isEquippedId(game.equippedSlots, d.id) && (
                            <span className="flex min-h-10 items-center rounded-xl bg-[#3ec98f]/20 px-3 text-sm font-black">✓ {EQUIP_SLOTS.find((x) => x.id === dropSlot)?.name}槽裝備中</span>
                          )}
                          {owned && (
                            <button
                              type="button"
                              aria-label={`${game.lockedEquipment.includes(d.id) ? "解鎖" : "鎖定"}${def?.name ?? d.id}`}
                              aria-pressed={game.lockedEquipment.includes(d.id)}
                              onClick={() => onEquipAction("lock", d.id)}
                              className="btn-ghost min-h-10 rounded-xl px-3 text-sm"
                            >
                              {game.lockedEquipment.includes(d.id) ? "🔒 已鎖定" : "🔓 鎖定"}
                            </button>
                          )}
                          {owned && !isEquippedId(game.equippedSlots, d.id) && !game.lockedEquipment.includes(d.id) && (
                            <button
                              type="button"
                              aria-label={`分解${def?.name ?? d.id}換夜巡幣`}
                              onClick={() => {
                                if (armDropDismantle === d.id) {
                                  setArmDropDismantle(null);
                                  onEquipAction("dismantle", d.id);
                                } else setArmDropDismantle(d.id);
                              }}
                              className="btn-ghost min-h-10 rounded-xl px-3 text-sm"
                            >
                              {armDropDismantle === d.id
                                ? `確認分解換 ${dismantleValue(d.rarity, lv)} 幣？`
                                : "分解換幣"}
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              {caseCard && (
                <>
                  <pre className="mt-3 whitespace-pre-wrap rounded-xl border-2 border-[#6b4226]/40 bg-[#fffaf0] p-3 font-sans text-xs font-bold leading-relaxed text-[#4a2c1a]">
                    {caseCard}
                  </pre>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard
                        ?.writeText(caseCard)
                        .then(() => setCopied(true))
                        .catch(() => setCopied(false));
                    }}
                    className="btn-cyan mt-2 min-h-11 w-full rounded-xl px-4 text-sm"
                  >
                    {copied ? "結案卡已複製，貼去邊度分享都得 ✓" : "複製結案卡分享"}
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      </div>
      {/* 戰鬥 log 摺起：平時最新一行＋記錄掣，展開先睇全文；結案卡照常全出 */}
      <div className="mx-auto w-full max-w-xl shrink-0 px-3 pt-1">
        {!battle.over && (
          <div className="flex items-stretch gap-1.5">
            <p aria-live="polite" className="glass glass-pink line-clamp-2 min-w-0 flex-1 px-2.5 py-1.5 text-[13px] leading-snug" style={{ borderRadius: 14, borderWidth: 2 }}>
              {battle.log[battle.log.length - 1] ?? ""}
            </p>
            <div className="flex shrink-0 flex-col gap-1">
            <button
              type="button"
              onClick={() => setNotesOpen((v) => !v)}
              aria-expanded={notesOpen}
              aria-label={notesOpen ? "收起線索筆記" : `打開線索筆記，已揭露 ${battle.cluesRevealed} 條線索`}
              className="btn-ghost min-h-9 shrink-0 rounded-xl px-2.5 text-xs"
            >
              筆記 {battle.cluesRevealed}/{battle.loc.clues.length} {notesOpen ? "▴" : "▸"}
            </button>
            <button
              type="button"
              onClick={() => setLogOpen((v) => !v)}
              aria-expanded={logOpen}
              aria-label={logOpen ? "收起戰鬥記錄" : `展開戰鬥記錄，共 ${battle.log.length} 行`}
              className="btn-ghost min-h-9 shrink-0 rounded-xl px-2.5 text-xs"
            >
              記錄 {logOpen ? "▴" : "▸"}
            </button>
            </div>
          </div>
        )}
        {notesOpen && (
          <div
            role="region"
            aria-label="線索筆記"
            className="mt-1.5 max-h-[22dvh] space-y-1.5 overflow-y-auto rounded-xl border-2 border-[#6b4226]/50 bg-[#fff6e3] px-3 py-2.5 text-[#4a2c1a]"
          >
            <p className="text-xs font-black tracking-wide">📓 線索筆記 · {battle.loc.name}</p>
            <p className="text-[13px] leading-relaxed"><b>禁忌：</b>{battle.loc.taboo}</p>
            {battle.revealed && (
              <p className="text-[13px] leading-relaxed"><b>弱點：</b>{battle.loc.weaknessHint}</p>
            )}
            {battle.loc.clues.slice(0, battle.cluesRevealed).map((clue, i) => (
              <p key={i} className="text-[13px] leading-relaxed"><b>線索 {i + 1}：</b>{clue}</p>
            ))}
            {battle.cluesRevealed === 0 && (
              <p className="text-[13px] leading-relaxed">仲未揭露線索——調查成功就會記低喺度，推理嗰陣隨時翻查。</p>
            )}
            {hasTestimony && <p className="text-[13px] leading-relaxed"><b>街坊證詞：</b>{battle.loc.testimonyHint}</p>}
            <p className="text-[13px] leading-relaxed">
              <b>推理進度：</b>{battle.deductionsDone}/{battle.loc.deductions.length} 題
              {battle.deductionsDone > 0 ? `（答啱 ${battle.deductionsCorrect} 題）` : ""}
              {" · "}<b>夜間規律：</b>{battle.loc.nightRule.title}——{battle.loc.nightRule.rhythm}
            </p>
          </div>
        )}
        {logOpen && !battle.over && (
          <div
            ref={logRef}
            className="mt-1.5 max-h-[16dvh] space-y-1 overflow-y-auto rounded-xl bg-black/25 px-2.5 py-2"
          >
            {battle.log.map((line, i) => (
              <p key={i} className={`text-[13px] leading-relaxed ${i === battle.log.length - 1 ? "font-bold text-white" : "text-white/60"}`}>
                {line}
              </p>
            ))}
          </div>
        )}
      </div>
      {/* 定格揀招 sticky 底部：中段點捲都好，招式掣永遠貼底唔俾推走 */}
      <div
        className="sticky bottom-0 layer-controls flex max-h-[44dvh] shrink-0 flex-col overflow-hidden border-t-2 bg-[#1b3260]/95 px-3 pb-safe pt-1.5 backdrop-blur-xl"
        style={{ borderColor: command ? "rgba(255,194,60,.9)" : "rgba(125,216,255,.25)", boxShadow: command ? "0 -6px 24px rgba(255,194,60,.35)" : undefined }}
      >
        <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col">
          {battle.over ? (
            <div className="min-h-0 space-y-2 overflow-y-auto">
              {battle.over === "retreat" ? (
                <>
                  <button
                    type="button"
                    onClick={onRetry}
                    className="btn-neon pulse-glow clip-corner min-h-14 w-full px-4 text-lg"
                  >
                    即刻再查一次（線索保留 · 膽量回滿）
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="btn-ghost min-h-12 w-full rounded-xl px-4"
                  >
                    返街道唞陣，先做支線
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onClose}
                    className="btn-neon pulse-glow clip-corner min-h-14 w-full px-4 text-lg"
                  >
                    返去暖燈夜街繼續探索
                  </button>
                  {battle.over === "hard" && (
                    <button
                      type="button"
                      onClick={onRetry}
                      className="btn-ghost min-h-12 w-full rounded-xl px-4"
                    >
                      即刻再查，追真相結局
                    </button>
                  )}
                </>
              )}
            </div>
          ) : deduction ? (
            <div className="rise-in min-h-0 overflow-y-auto pr-1">
              <p className="text-[11px] font-black tracking-wide text-[#ffd23c]">
                {battle.finalQuestion
                  ? `最後答題 ${battle.deductionsDone + 1}/${battle.loc.deductions.length} · 答啱真相 +10`
                  : `推理 ${battle.deductionsDone + 1}/${battle.loc.deductions.length} · 答啱真相 +10 免反擊`}
              </p>
              <p className="mt-1.5 font-serif text-lg font-black leading-snug">{deduction.question}</p>
              {hasTestimony && (
                <p className="mt-1.5 rounded-lg border border-cyan-300/40 bg-cyan-400/10 px-2.5 py-1.5 text-xs font-bold text-cyan-100">
                  {battle.loc.testimonyHint}
                </p>
              )}
              <div className="mt-3 space-y-2">
                {deduction.options.map((opt, i) => {
                  const eliminated =
                    battle.eliminateNext &&
                    i === deduction.options.findIndex((_, j) => j !== deduction.correctIndex);
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={eliminated}
                      onClick={() => onDeduction(i)}
                      className={`glass clip-corner min-h-12 w-full px-4 py-2.5 text-left font-bold transition active:scale-[0.99] ${eliminated ? "opacity-45" : ""}`}
                      style={{ borderColor: "rgba(255,210,60,.55)" }}
                    >
                      <span aria-hidden className="mr-2 font-serif font-black text-[#ffd23c]">
                        {["甲", "乙", "丙"][i]}
                      </span>
                      <span className={eliminated ? "line-through" : ""}>{opt}</span>
                      {eliminated && <span className="ml-2 text-xs font-black text-cyan-200">記者查證已排除</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : nightPuzzle ? (
            <div className="rise-in min-h-0 overflow-y-auto pr-1">
              <p className="text-[11px] font-black tracking-[0.3em] text-[#3ec98f]">
                夜間規律 · {nightPuzzle.title} · 答啱真相 +12
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-white/85">{nightPuzzle.rhythm}</p>
              <p className="mt-1.5 font-serif text-lg font-black leading-snug">{nightPuzzle.question}</p>
              <div className="mt-3 space-y-2">
                {nightPuzzle.options.map((opt, i) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => onNightRule(i)}
                    className="glass clip-corner min-h-12 w-full px-4 py-2.5 text-left font-bold transition active:scale-[0.99]"
                    style={{ borderColor: "rgba(46,230,168,.55)" }}
                  >
                    <span aria-hidden className="mr-2 font-serif font-black text-[#3ec98f]">
                      {["甲", "乙", "丙"][i]}
                    </span>
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="shrink-0">
              {coach && (
                <p role="status" className="rise-in mb-2 rounded-lg border border-[#ffc23c]/60 bg-[#ffc23c]/10 px-3 py-2 text-center text-sm font-black text-[#ffe1b3]">
                  {coach}
                </p>
              )}
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  disabled={lock || !command}
                  onClick={() => handleAction("attack")}
                  className="clip-corner min-h-12 bg-gradient-to-br from-[#f2506e] to-[#c2185b] px-2 py-1.5 font-black text-white shadow-[0_0_16px_rgba(242,80,110,0.55)] transition active:scale-[0.98] disabled:opacity-50"
                >
                  攻擊{adaptWarn("attack")}
                  <span className="btn-sub block text-[11px] font-normal opacity-90">
                    {intent === "burst" ? "▲可打斷蓄力 · 專注 +1" : zone.band === "near" ? "貼身 +6 怨氣 · 專注 +1" : zone.band === "far" ? "太遠減半 · 走近先打" : "打散怨氣 · 專注 +1"}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={lock || !command || battle.focus <= 0}
                  onClick={() => handleAction("investigate")}
                  className={`clip-corner min-h-12 bg-gradient-to-br from-[#ffd23c] to-[#ff9f2e] px-2 py-1.5 font-black text-[#2b1a00] shadow-[0_0_16px_rgba(255,210,60,0.5)] transition active:scale-[0.98] disabled:opacity-50 ${battle.firstCase && battle.turn === 1 ? "pulse-glow" : ""}`}
                >
                  調查{adaptWarn("investigate")}
                  <span className="btn-sub block text-[11px] font-normal opacity-80">
                    {battle.focus <= 0
                      ? "專注不足，先攻擊回復"
                      : intent === "burst"
                        ? `▲唔打斷 · 成功率 ${investigatePct}%`
                        : zone.cover !== "none"
                          ? `掩體真相減半 · 成功率 ${investigatePct}%`
                          : zone.band === "mid"
                            ? `中距真相 +4 · 成功率 ${investigatePct}%`
                            : `儲真相線索 · 成功率 ${investigatePct}%`}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={lock || !command || battle.focus <= 0}
                  onClick={() => handleAction("soothe")}
                  className="clip-corner min-h-12 bg-gradient-to-br from-[#2ec4d8] to-[#3ec98f] px-2 py-1.5 font-black text-[#03222b] shadow-[0_0_16px_rgba(46,196,216,0.5)] transition active:scale-[0.98] disabled:opacity-50"
                >
                  安撫{adaptWarn("soothe")}
                  <span className="btn-sub block text-[11px] font-normal opacity-80">
                    {battle.focus <= 0
                      ? "專注不足，先攻擊回復"
                      : intent === "burst"
                        ? `成功先打斷蓄力 · ${soothePct}%`
                        : battle.truth >= 85
                          ? "真相 ≥85 · 保底必成 · 專注 −1"
                          : `成功率 ${soothePct}% · 真相 ≥85 保底`}
                  </span>
                </button>
              </div>
              {moveLayer === 1 && (
                <p role="status" className="mt-2 text-center text-xs font-bold text-white/65">
                  先熟呢三招 — 下一循環解鎖專屬技同閃避；撤退隨時喺下面
                </p>
              )}
              </div>
              {/* 展開更多招式：呢區自己捲，底部更多／撤退固定可視唔跌出畫面 */}
              <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
              {moveLayer >= 2 && (
                <button
                  type="button"
                  aria-expanded={showMoreMoves}
                  onClick={() => setShowMoreMoves((v) => !v)}
                  className="btn-ghost mt-1.5 min-h-10 w-full rounded-xl px-3 text-sm"
                >
                  更多招式{showMoreMoves ? " ▴" : " ▾"}
                  <span className="btn-sub block text-[11px] font-normal opacity-80">
                    {cls.specialName}剩 {battle.specialLeft} 次
                    {moveLayer < 3
                      ? " · 必殺第 3 循環解鎖"
                      : battle.cluesRevealed >= 2 && battle.clueSkillCooldown === 0
                        ? ` · 必殺「${battle.loc.clueSkill.name}」可用`
                        : battle.clueSkillCooldown > 0
                          ? ` · 必殺冷卻 ${battle.clueSkillCooldown}`
                          : ` · 必殺線索 ${battle.cluesRevealed}/2`}
                    {" · 閃避／提示喺入面 · 撤退固定喺下面"}
                  </span>
                </button>
              )}
              {moveLayer >= 2 && showMoreMoves && (
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={lock || !command || battle.specialLeft <= 0}
                  onClick={() => handleAction("special")}
                  className="btn-neon clip-corner min-h-10 px-2 text-sm"
                >
                  {cls.specialName}（剩 {battle.specialLeft} 次）
                </button>
                {moveLayer >= 3 ? (
                <button
                  type="button"
                  disabled={lock || !command || battle.clueSkillCooldown > 0 || battle.cluesRevealed < 2}
                  onClick={() => handleAction("clue-skill")}
                  className="clip-corner min-h-12 bg-gradient-to-br from-[#9a6ae0] to-[#f2506e] px-3 font-black text-white shadow-[0_0_16px_rgba(168,85,247,0.55)] transition active:scale-[0.98] disabled:opacity-40"
                  aria-label={`線索必殺${battle.loc.clueSkill.name}`}
                >
                  {battle.clueSkillCooldown > 0
                    ? `必殺冷卻 ${battle.clueSkillCooldown}`
                    : battle.cluesRevealed < 2
                      ? `必殺（線索 ${battle.cluesRevealed}/2）`
                      : battle.loc.clueSkill.name}
                </button>
                ) : (
                  <p className="flex items-center justify-center px-2 text-center text-xs font-bold text-white/55">
                    更多招式第 3 循環解鎖
                  </p>
                )}
              </div>
              )}
              {moveLayer >= 2 && showMoreMoves && SKILLS.some((sk) => sk.tag === "主動" && game.activeSlots.includes(sk.id)) && (
                <div className="mt-1.5">
                  <p className="text-center text-[11px] font-black text-white/60">
                    主動技配裝槽（每場一次）· 連鎖 ×{battle.chain}{battle.chain >= 2 ? " 連鎖加成生效中" : "（連續換招疊連鎖，2 層起有加成）"}
                  </p>
                  <div className="mt-1 grid grid-cols-2 gap-1.5">
                    {SKILLS.filter((sk) => sk.tag === "主動" && game.activeSlots.includes(sk.id)).map((sk) => (
                      <button
                        key={sk.id}
                        type="button"
                        disabled={lock || !command || battle.activesUsed.includes(sk.id)}
                        onClick={() => handleAction("active", sk.id)}
                        aria-label={`主動技${sk.name}：${sk.desc}`}
                        className="btn-cyan clip-corner min-h-10 px-2 text-sm disabled:opacity-40"
                      >
                        {battle.activesUsed.includes(sk.id) ? `${sk.name}已用` : `✦ ${sk.name}`}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {moveLayer >= 2 && showMoreMoves && (
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                {moveLayer >= 3 && (
                <button
                  type="button"
                  disabled={lock || !command || battle.classSolutionUsed}
                  onClick={() => handleAction("class-solution")}
                  className="clip-corner min-h-10 px-2 text-sm font-black text-white transition active:scale-[0.98] disabled:opacity-40"
                  style={{
                    background: `linear-gradient(92deg, ${CLASS_ACCENT[game.classId].hex}, #9a6ae0)`,
                    boxShadow: `0 0 16px ${CLASS_ACCENT[game.classId].hex}66`,
                  }}
                  aria-label={`職業獨有解法${battle.loc.classSolutions[game.classId].name}`}
                >
                  {battle.classSolutionUsed
                    ? "職業解法已用"
                    : battle.loc.classSolutions[game.classId].name}
                  <span className="btn-sub block text-[11px] font-normal opacity-90">
                    {battle.loc.classSolutions[game.classId].desc}
                  </span>
                </button>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onHint}
                    className="btn-ghost min-h-10 rounded-xl px-2 text-sm"
                    aria-label={`分層提示，已睇 ${battle.hintLevel} 層`}
                  >
                    提示 {battle.hintLevel}/3
                    <span className="btn-sub block text-[11px] font-normal opacity-80">卡關免費睇</span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleSound}
                    aria-pressed={game.soundOn}
                    className="btn-ghost min-h-10 rounded-xl px-2 text-sm"
                  >
                    音效 {game.soundOn ? "開" : "關"}
                    <span className="btn-sub block text-[11px] font-normal opacity-80">形狀顏色照有</span>
                  </button>
                </div>
                {moveLayer >= 3 && (
                <p className="col-span-2 flex items-center text-xs text-white/60">
                  {battle.cluesRevealed >= 2 && battle.clueSkillCooldown === 0
                    ? battle.loc.clueSkill.desc
                    : "調查成功會揭露線索，2 條解鎖本案線索必殺（冷卻 4 回合）。"}
                </p>
                )}
                {moveLayer >= 3 && (
                <button
                  type="button"
                  disabled={lock || !command || battle.nightRuleUsed}
                  onClick={() => handleAction("night-rule")}
                  className="clip-corner min-h-10 px-2 text-sm font-black text-[#03222b] transition active:scale-[0.98] disabled:opacity-40"
                  style={{
                    background: "linear-gradient(92deg,#3ec98f,#00c8ff)",
                    boxShadow: "0 0 16px rgba(46,230,168,0.5)",
                  }}
                  aria-label={`香港夜間規律推理${battle.loc.nightRule.title}`}
                >
                  {battle.nightRuleUsed ? "規律已用" : `規律：${battle.loc.nightRule.title}`}
                  <span className="btn-sub block text-[11px] font-normal opacity-80">收舖次序／小巴／看更換班，答啱真相 +12</span>
                </button>
                )}
                <button
                  type="button"
                  disabled={lock || !command || battle.dodgeCooldown > 0 || battle.focus <= 0}
                  onClick={() => handleAction("dodge")}
                  className="btn-ghost min-h-10 rounded-xl px-3 text-sm"
                  aria-label="閃避無敵幀"
                >
                  {battle.dodgeCooldown > 0
                    ? `閃避冷卻（${battle.dodgeCooldown}）`
                    : battle.focus <= 0
                      ? "閃避（專注不足）"
                      : "閃避（專注 −1）"}
                </button>
                <button
                  type="button"
                  disabled={lock || !command || battle.stealthCooldown > 0 || battle.focus <= 0}
                  onClick={() => handleAction("stealth")}
                  className="btn-ghost min-h-10 rounded-xl px-3 text-sm"
                  aria-label="屏息潛行：專注減一，推後怨靈行動條，降警戒，下一次調查真相加八，但唔打斷蓄力"
                >
                  {battle.stealthCooldown > 0
                    ? `屏息冷卻（${battle.stealthCooldown}）`
                    : battle.focus <= 0
                      ? "屏息（專注不足）"
                      : "屏息潛行（專注 -1）"}
                  <span className="btn-sub block text-[11px] font-normal opacity-80">
                    {intent === "burst" ? "▲唔打斷蓄力 · 先入掩體／拉遠" : "降警戒 · 下次調查真相 +8"}
                  </span>
                </button>
              </div>
              )}
              </div>
            </>
          )}
          {/* 撤退固定底欄（v0.9.1）：任何回合、推理定格、行動條未滿
              都見得到撳得到，唔收埋喺「更多招式」入面。 */}
          {!battle.over && (
            <div className="mt-1.5 grid shrink-0 grid-cols-[1fr_auto] items-center gap-1.5 pb-1">
              <p className="text-[11px] font-bold leading-tight text-white/60">
                撤退唔扣嘢，線索同選擇保留
              </p>
              <button
                type="button"
                disabled={lock}
                onClick={() => handleAction("flee")}
                aria-label="撤退返街道（線索同選擇保留，唔使等行動條滿）"
                className="btn-ghost min-h-11 rounded-xl px-5 text-sm font-black"
              >
                撤退返街道
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Bar({ label, ariaLabel, value, max, gradient }: { label: string; ariaLabel?: string; value: number; max: number; gradient: string }) {
  return (
    <div>
      <div className="flex justify-between text-[11px] font-black tracking-wide">
        <span>{label}</span>
        <span className="tabular-nums">
          {Math.min(max, Math.max(0, value))}/{max}
          {value > max ? <span className="text-[#9a6a00]">（溢出 +{value - max}）</span> : null}
        </span>
      </div>
      <div
        className="mt-0.5 h-2 overflow-hidden rounded-full bg-white/10"
        role="progressbar"
        aria-label={ariaLabel ?? label}
        aria-valuenow={Math.min(max, Math.max(0, value))}
        aria-valuemax={max}
      >
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{
            width: `${Math.max(0, Math.min(100, (value / max) * 100))}%`,
            background: gradient,
            boxShadow: "0 0 12px rgba(255,255,255,0.35)",
          }}
        />
      </div>
    </div>
  );
}

function SavePanel({
  game,
  slots,
  lastVerifiedAt,
  onImport,
  onDelete,
}: {
  game: GameState;
  slots: SlotInfo[];
  lastVerifiedAt: number | null;
  onImport: (g: GameState, report: string) => void;
  onDelete: () => void;
}) {
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteAck, setDeleteAck] = useState(false); // 刪除二次確認：要剔咗先刪得，防連點誤刪
  // 三種存檔試開檢查結果（server／本機三槽／匯出碼 + 內容 ID 一致性）
  const [trialLines, setTrialLines] = useState<string[] | null>(null);
  const [trialBusy, setTrialBusy] = useState(false);
  const exportCode = useMemo(() => {
    try {
      return `YXHK${CURRENT_SAVE_VERSION}.${btoa(unescape(encodeURIComponent(JSON.stringify(game))))}`;
    } catch {
      return "";
    }
  }, [game]);

  return (
    <section aria-label="存檔管理" className="mt-5 space-y-4">
      <ChangelogPanel />
      <h2 className="font-serif text-xl font-black"><span className="neon-cyan-text">存檔</span></h2>
      <p className="text-sm leading-relaxed text-[var(--dim)]">
        進度會自動存喺呢個 Space，閂咗再開都喺度。
        <b>匯出碼同進度檔只包你嘅遊戲進度（角色、案件、技能），唔包遊戲程式本身</b>——
        程式喺呢個 Space 入面，唔使亦唔可以匯出；換機嗰陣開返呢個 Space，貼入匯出碼就救得返進度。
      </p>
      <div className="glass clip-corner p-4">
        <h3 className="font-serif font-black"><span className="neon-cyan-text">本機三槽輪替備份</span></h3>
        <p className="mt-1 text-sm leading-relaxed text-white/75">
          每次存檔輪去下一槽，每槽有校驗碼。最新槽損毀嗰陣會自動讀返前一槽並提示，唔會一次寫壞就冇晒進度。
        </p>
        <p role="status" className="mt-2 rounded-lg border border-[#3ec98f]/50 bg-[#3ec98f]/10 px-2.5 py-1.5 text-xs font-bold text-[#b8f5dd]">
          連續驗證進行中：寫入即讀返校驗，玩緊嗰陣每分鐘再全槽校驗一次，損毀即刻自動重寫新槽。
          {lastVerifiedAt
            ? `上次驗證通過 ${new Date(lastVerifiedAt).toLocaleTimeString("zh-HK", { timeZone: "Asia/Hong_Kong", hour12: false })} ✓`
            : "等緊第一次驗證…"}
        </p>
        <ul className="mt-2 space-y-1.5 text-sm">
          {[0, 1, 2].map((i) => {
            const info = slots.find((x) => x.slot === i);
            const newest = slots.filter((x) => x.status !== "empty").sort((a, b) => b.seq - a.seq)[0];
            return (
              <li key={i} className="flex items-center justify-between gap-2">
                <span className="font-bold">
                  槽 {"ABC"[i]}
                  {newest?.slot === i ? "（最新）" : ""}
                </span>
                <span className={info?.status === "corrupt" ? "font-black text-[#ff5ca8]" : "text-white/75"}>
                  {!info || info.status === "empty"
                    ? "空槽"
                    : info.status === "corrupt"
                      ? (info.openError ?? "校驗唔過 — 損毀，讀檔會自動跳過")
                      : `校驗通過 ✓ · v${info.fromVersion ?? CURRENT_SAVE_VERSION} · ${new Date(info.savedAt).toLocaleString("zh-HK", { timeZone: "Asia/Hong_Kong" })}${info.migrations && info.migrations.length > 0 ? ` · 已遷移去 v${CURRENT_SAVE_VERSION}` : ""}${info.repairs && info.repairs.length > 0 ? ` · 試開修復 ${info.repairs.length} 處 ID` : ""}`}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="glass clip-corner p-4">
        <h3 className="font-serif font-black"><span className="neon-cyan-text">三種存檔試開檢查</span></h3>
        <p className="mt-1 text-sm leading-relaxed text-white/75">
          逐種試開俾你睇：server 存檔、本機三槽、匯出碼，全部經同一入口驗證遷移加 ID 一致性檢查；邊種壞、修復咗邊啲 id，逐行寫明。
        </p>
        <button
          type="button"
          disabled={trialBusy}
          onClick={() => {
            void (async () => {
              setTrialBusy(true);
              const lines: string[] = [];
              const describe = (label: string, opened: SaveOpenDetailed) => {
                if (!opened.ok) lines.push(`${label}：試開失敗 ✗ ${opened.message}`);
                else {
                  const report = saveOpenReportText(opened);
                  lines.push(
                    `${label}：試開成功 ✓（v${opened.fromVersion}→v${opened.toVersion}）${report ? `，${report}` : "，ID 全部一致"}`,
                  );
                }
              };
              try {
                const server = await api.getSave({});
                if (!server.state) lines.push("Server 存檔：未有存檔（未登入或未同步）");
                else describe("Server 存檔", tryOpenSaveTextDetailed(server.state));
              } catch {
                lines.push("Server 存檔：連唔到 server，試開唔到（本機備份照用得）");
              }
              for (const slot of readSlots()) {
                if (slot.status === "empty") lines.push(`本機槽 ${"ABC"[slot.slot]}：空槽`);
                else if (slot.status === "corrupt" || !slot.game)
                  lines.push(
                    `本機槽 ${"ABC"[slot.slot]}：試開失敗 ✗ ${slot.openError ?? "校驗唔過，讀檔會自動跳過"}`,
                  );
                else
                  describe(`本機槽 ${"ABC"[slot.slot]}`, {
                    ok: true,
                    game: slot.game,
                    repairs: slot.repairs ?? [],
                    fromVersion: slot.fromVersion ?? CURRENT_SAVE_VERSION,
                    toVersion: CURRENT_SAVE_VERSION,
                    migrations: slot.migrations ?? [],
                  });
              }
              try {
                const raw = exportCode.replace(/^YXHK\d+\./, "");
                describe("匯出碼", tryOpenSaveTextDetailed(decodeURIComponent(escape(atob(raw)))));
              } catch {
                lines.push("匯出碼：試開失敗 ✗");
              }
              const issues = contentIdIssues();
              lines.push(
                issues.length === 0
                  ? "內容 ID 一致性：案件／支線／技能／裝備互相引用全部對得上 ✓"
                  : `內容 ID 一致性：${issues.join("；")}`,
              );
              setTrialLines(lines);
              setTrialBusy(false);
            })();
          }}
          className="btn-cyan mt-3 min-h-12 w-full rounded-xl px-4 disabled:opacity-50"
        >
          {trialBusy ? "試開緊三種存檔…" : "試開三種存檔（server／本機槽／匯出碼）"}
        </button>
        {trialLines && (
          <ul role="status" aria-label="三種存檔試開結果" className="mt-3 space-y-1.5 text-sm leading-relaxed">
            {trialLines.map((line) => (
              <li key={line} className="rounded-lg bg-white/5 px-2.5 py-1.5">{line}</li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <label htmlFor="export-code" className="font-bold">
          匯出進度碼（只包進度，唔包程式）
        </label>
        <textarea
          id="export-code"
          readOnly
          value={exportCode}
          rows={4}
          className="mt-2 w-full rounded-xl glass p-3 text-xs"
        />
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard
              ?.writeText(exportCode)
              .then(() => setMsg("存檔碼已複製。"))
              .catch(() => setMsg("複製唔到，請長按上面嘅碼手動複製。"));
          }}
          className="mt-2 min-h-12 w-full rounded-xl btn-neon px-4"
        >
          複製進度碼
        </button>
        <button
          type="button"
          onClick={() => {
            // 下載進度檔：同匯出碼同一份進度，方便存檔備份；唔係遊戲程式檔
            const blob = new Blob([exportCode], { type: "text/plain;charset=utf-8" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `ye-xun-xiang-gang-progress-${game.name}-Lv${game.level}.txt`;
            a.click();
            URL.revokeObjectURL(url);
            setMsg("進度檔已下載（只包進度，唔包程式）。匯入嗰陣開個檔，貼入面段碼就得。");
          }}
          className="btn-ghost mt-2 min-h-12 w-full rounded-xl px-4"
        >
          下載進度檔（.txt，只包進度）
        </button>
      </div>
      <div>
        <label htmlFor="import-code" className="font-bold">
          匯入進度碼（貼匯出碼或者進度檔入面段碼）
        </label>
        <textarea
          id="import-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          rows={4}
          placeholder="貼上 YXHK2. 開頭嘅存檔碼（舊 YXHK1. 都得）"
          className="mt-2 w-full rounded-xl glass p-3 text-xs"
        />
        <button
          type="button"
          onClick={() => {
            try {
              const raw = code.trim().replace(/^YXHK\d+\./, "");
              const opened = tryOpenSaveTextDetailed(
                decodeURIComponent(escape(atob(raw))),
              );
              if (!opened.ok) {
                setMsg(opened.message);
                return;
              }
              onImport(opened.game, saveOpenReportText(opened));
            } catch {
              setMsg("呢個存檔碼唔正確，請檢查有冇貼漏。");
            }
          }}
          className="mt-2 min-h-12 w-full glass px-4 font-bold"
        >
          匯入（會覆蓋現有進度）
        </button>
      </div>
      {msg && (
        <p role="status" className="glass p-3 text-sm">
          {msg}
        </p>
      )}
      <div className="rounded-2xl border border-red-500/40 p-4">
        <p className="font-bold">重新開始</p>
        <p className="mt-1 text-sm text-[var(--dim)]">刪除角色同全部進度，唔可以復原（除非你有匯出碼）。</p>
        {confirmDelete ? (
          <div className="mt-3 space-y-2">
            <p role="alert" className="rounded-xl bg-red-500/10 px-3 py-2 text-sm font-bold leading-relaxed text-red-600">
              將會永久刪除：{game.name}（Lv.{game.level}）、
              {Object.keys(game.cleared).length} 宗已結案件、{game.skills.length} 個技能、
              夜巡幣 {game.coins}、貼紙簿同全部支線進度。刪咗冇得復原，除非你有匯出進度碼。
            </p>
            <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-white/5 px-3 py-2 text-sm font-bold">
              <input
                type="checkbox"
                checked={deleteAck}
                onChange={(e) => setDeleteAck(e.target.checked)}
                className="h-5 w-5 shrink-0"
              />
              我已經抄低匯出進度碼，或者唔要呢份進度
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => { setConfirmDelete(false); setDeleteAck(false); }}
                className="btn-cyan min-h-12 rounded-xl px-4"
              >
                唔刪，返去
              </button>
              <button
                type="button"
                disabled={!deleteAck}
                onClick={onDelete}
                className="min-h-12 rounded-xl bg-red-500 px-4 font-bold text-white disabled:opacity-40"
              >
                確定永久刪除
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="mt-3 min-h-12 w-full glass px-4 font-bold text-red-500"
          >
            刪除存檔，重新揀職業
          </button>
        )}
      </div>
      <p className="text-xs leading-relaxed text-[var(--dim)]">
        更新路線：第二技能分支、法師學徒、新地點案件包（跟「肥尾講故」出片）、投票 Boss。
        內容以資料檔驅動，加新案件唔使改核心玩法，舊存檔自動遷移。
      </p>
    </section>
  );
}
