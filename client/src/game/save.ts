// ============================================================
// 夜巡香港 — 存檔模型 + 遷移（v0.9.10 穩定收口由 App.tsx 抽出）
// ============================================================
// GameState 形狀、新角色預設、三種存檔共用試開入口
// （tryOpenSaveTextDetailed：版本檢查 → 逐級遷移 → 跨欄位
// ID 一致性修復 + 報告）全部喺呢度，邏輯一字未改。
// 存檔搬運（本機三槽／server／匯出碼）喺 game/saveGateway.ts；
// 呢度只管「內容啱唔啱、舊版點遷移」，唔掂 I/O，
// scripts/verify-baseline.ts 可以直接 import 驗證。
// 存檔格式維持 v2，主線凍結期間唔加欄位、唔升版。
// ============================================================

import {
  CLASSES,
  COMPANIONS,
  DEDUCTION_LINKS,
  EQUIPMENT,
  FIRST_CASE_SLICE,
  KEY_CHOICES,
  LEVEL_CAP,
  LOCATIONS,
  SKILLS,
  type ClassId,
  type FirstCaseChoiceId,
} from "./content";
import {
  emptyEquippedSlots,
  equippedIds,
  normalizeActiveSlots,
  normalizeEquippedSlots,
  normalizeTalents,
  talentPointsTotal,
  type EquippedSlots,
} from "./growth";
import {
  clampedInt,
  CURRENT_SAVE_VERSION,
  inspectSaveVersion,
  knownIdEnum,
  knownIdNumbers,
  knownIds,
  LOOP_CLEAR_STREAK,
  repairSubset,
} from "./engine";
import { COLLECTIBLES, PLAYER_START, SIDE_QUESTS, STREET_EVENTS } from "./quests";
import {
  normalizeMainlineBFacts,
  unknownMainlineBFacts,
  type MainlineBFact,
} from "./mainlineB";
import { ANOMALIES, NOTE_FRAGMENTS, PATROL_ANCHORS } from "./streetContent";
import { normalizeMarket, type MarketState } from "./nightMarket";
import { normalizeStance, type StanceId } from "./stance";

// ---------- 存檔（版本號 + 遷移） ----------
export interface GameState {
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
  /** 更樓夜市（v0.11.0／v0.12.0）：帶住邊款小食 buff、幫襯過
   *  邊幾檔、熟客印章同逐檔次數。舊存檔遷移補空／補印，格式 v2。 */
  market: MarketState;
  /** 夜巡打法（v0.16.0 燈火配裝）：均衡／提燈查案／熄燈潛行／
   *  眾目借勢，成長頁免費切換。舊存檔冇呢欄遷移補均衡，
   *  玩法同之前完全一樣，格式維持 v2。 */
  stance: StanceId;
}

/** 天賦生效判定：裝備咗先生效，解鎖咗唔裝唔生效（UI 寫明） */
export function hasTalent(g: Pick<GameState, "equippedTalents">, id: string): boolean {
  return g.equippedTalents.includes(id);
}
/** 舊版相容欄同步：equipped = 四槽第一件（俾舊存檔讀者睇） */
export function syncLegacyEquipped(slots: EquippedSlots): string | null {
  return equippedIds(slots)[0] ?? null;
}


export function newGame(name: string, classId: ClassId): GameState {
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
    market: { buff: null, bought: [], stamps: 0, visits: {} },
    stance: "balanced",
  };
}

// ---------- 存檔試開 + ID 一致性載入檢查 ----------
// 三種存檔（server 存檔／本機三槽備份／匯出碼）全部經同一個入口試開：
// tryOpenSaveText 解析 JSON → migrateWithReport 逐欄重建 + 跨欄位 ID
// 一致性修復，回傳修復報告。邊種存檔壞、修咗乜，唔使估，報告寫明。
export interface SaveOpenResult {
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

  // 驗證原則：已知欄位逐欄重建，唔 spread 未驗證嘅已知欄位
  // 入狀態——未知 id 過濾（engine.knownIds）、數值 clamp、
  // 跨欄位 id 一致性修復（上面 1-7）。未知頂層欄位（未來版
  // 新狀態）原封保留（v0.12.1，見下面 game 組裝後），舊版
  // 讀寫唔准丟棄到新進度消失、可重複領獎。舊版存檔缺嘅
  // 新欄位由 base 預設補齊，呢個就係遷移；version 永遠
  // 寫返當前版。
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
    // 夜市狀態：未知 buff／檔口 id 清走，舊存檔補空
    market: normalizeMarket(s.market),
    // 夜巡打法：未知值返均衡，舊存檔冇呢欄都係均衡
    stance: normalizeStance((s as { stance?: unknown }).stance),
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
    // 主線 B 事實：舊存檔補空；垃圾／重複清走，唔成立嘅組合
    // （交還咗但未接）由 normalize 補返前置事實，唔卡關。
    // 形狀似未來章節嘅未知事實（mb5-…）原封保留（v0.12.1），
    // 舊版讀寫唔丟棄新章節進度；進度推算唔理佢哋。
    mainlineB: (() => {
      const normalized = normalizeMainlineBFacts(s.mainlineB);
      const unknown = unknownMainlineBFacts(s.mainlineB);
      if (Array.isArray(s.mainlineB)) {
        // 只計真係清走嘅垃圾／重複；補返前置事實令陣列變長
        // 唔係清走，唔好計到負數（audit P2）。保留嘅未知
        // 未來事實唔計清走。
        const keptUnique = new Set(
          s.mainlineB.filter(
            (f) =>
              typeof f === "string" &&
              (normalized.includes(f as MainlineBFact) || unknown.includes(f)),
          ),
        ).size;
        const removed = s.mainlineB.length - keptUnique;
        if (removed > 0)
          repairs.push(`主線 B 記錄有 ${removed} 個唔存在或重複嘅事實，已清走`);
        const knownPresent = new Set(
          s.mainlineB.filter(
            (f) => typeof f === "string" && normalized.includes(f as MainlineBFact),
          ),
        ).size;
        if (normalized.length > knownPresent)
          repairs.push("主線 B 記錄缺前置事實，已按進度補返，唔會卡關");
      }
      return [...normalized, ...unknown];
    })(),
    pos:
      s.pos &&
      typeof s.pos.x === "number" &&
      Number.isFinite(s.pos.x) &&
      typeof s.pos.z === "number" &&
      Number.isFinite(s.pos.z)
        ? { x: Math.max(-27, Math.min(27, s.pos.x)), z: Math.max(-70, Math.min(178, s.pos.z)) } // v0.14.0 海邊夜話：新區位置跨更保留
        : base.pos,
  };
  // 未知頂層欄位保留（v0.12.1）：呢版未識嘅欄位好可能係
  // 未來版新狀態（新章節選擇、印章之類），原封帶住寫返，
  // 舊版讀寫唔准丟棄到進度消失、可重複領獎。已知欄位
  // 一律用上面驗證後嘅值，唔俾原檔覆寫；危險 key 唔保留。
  const knownKeys = new Set(Object.keys(base));
  let preserved = 0;
  for (const [key, value] of Object.entries(s)) {
    if (
      knownKeys.has(key) ||
      key === "__proto__" ||
      key === "constructor" ||
      key === "prototype"
    ) {
      continue;
    }
    (game as unknown as Record<string, unknown>)[key] = value;
    if (++preserved >= 32) break;
  }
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
