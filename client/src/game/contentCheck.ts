// ============================================================
// 夜巡香港 — 內容資料一致性檢查（v0.9.11 穩定收口第二期）
// ============================================================
// 由 App.tsx 逐字搬出。場景圖 id 由 App 傳入（圖片資產喺
// App 度 import），呢度唔掂 React／圖片，verify-baseline
// 可以直接 import 跑全表檢查，內容改版引用錯 id 即刻現形。
// ============================================================

import {
  CLASSES,
  COMPANIONS,
  DAILY_EVENTS,
  DEDUCTION_LINKS,
  EQUIPMENT,
  FIRST_CASE_SLICE,
  KEY_CHOICES,
  LOCATIONS,
  RARITY_LABEL,
  SKILLS,
  SKILL_BRANCHES,
} from "./content";
import { growthValidationIssues } from "./growth";
import { duplicateIds, missingRefs, LOOP_DETAILS } from "./engine";
import { CASE_POS, COLLECTIBLES, SIDE_QUESTS, STREET_EVENTS } from "./quests";
import { MAINLINE_B_CH1 } from "./mainlineB";
import { ANOMALIES, NOTE_FRAGMENTS, PATROL_ANCHORS, TRAM_BRANCHES } from "./streetContent";
import { EQUIP_EFFECT, EQUIP_SETS } from "./equipment";

/** 內容資料 ID 一致性檢查：id 唔重複、互相引用嘅 id 全部存在。
 *  內容改版加新案件／支線嗰陣，引用錯 id 會喺呢度現形，
 *  唔使等玩家存檔讀到幽靈引用先知。空陣列 = 全部一致。 */
export function contentIdIssues(locImageIds: ReadonlySet<string>): string[] {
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
  refCheck("案件場景圖", LOCATIONS.map((l) => (locImageIds.has(l.id) ? l.id : `欠場景圖:${l.id}`)), locIds);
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
