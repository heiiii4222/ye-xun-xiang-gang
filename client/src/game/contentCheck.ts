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
import { MAINLINE_B_CH1, MAINLINE_B_CH2, MAINLINE_B_CH3, MAINLINE_B_CH4, MAINLINE_B_CH6 } from "./mainlineB";
import { ANOMALIES, NOTE_FRAGMENTS, PATROL_ANCHORS, TRAM_BRANCHES } from "./streetContent";
import { EQUIP_EFFECT, EQUIP_SETS } from "./equipment";
import { NIGHT_MARKET_STALLS } from "./nightMarket";
import {
  SEASIDE_MAIN_CHAIN,
  SEASIDE_OPTIONAL_QUESTS,
  SEASIDE_TIDE_CHAIN,
  SEASIDE_ZONE,
} from "./seaside";
import { TIDE_MARKS, TIDE_MARKS_NEED } from "./tide";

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
  dupCheck("夜市檔口", NIGHT_MARKET_STALLS);
  dupCheck("夜市小食", NIGHT_MARKET_STALLS.map((stall) => stall.item));
  // 夜市檔口標記要喺更樓橫巷行人路、唔入檔身碰撞盒、唔貼委託點搶掣
  for (const stall of NIGHT_MARKET_STALLS) {
    if (stall.marker.z <= 72 || stall.marker.z > 114 || Math.abs(stall.marker.x) > 8)
      issues.push(`夜市檔口「${stall.name}」標記唔喺更樓橫巷行人路範圍`);
    if (Math.abs(stall.marker.x - stall.body.x) < 1.4)
      issues.push(`夜市檔口「${stall.name}」標記入咗檔身碰撞盒，行唔到去撳`);
    if (stall.item.price <= 0 || !stall.item.effectText.trim() || !stall.greeting.trim() || !stall.lore.trim())
      issues.push(`夜市檔口「${stall.name}」欠價錢／效果／對白`);
    for (const q of SIDE_QUESTS) {
      if (Math.hypot(stall.marker.x - q.pos.x, stall.marker.z - q.pos.z) <= 2.5)
        issues.push(`夜市檔口「${stall.name}」太貼支線「${q.title}」，互動掣會搶位`);
    }
  }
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
  // 主線 B 第四章痕跡用夜市檔口互動：檔口 id 必須存在、
  // 座標同檔口標記一致、對白齊全，唔另開標記搶掣。
  dupCheck("主線 B 第四章乘客痕跡", MAINLINE_B_CH4.traces);
  for (const trace of MAINLINE_B_CH4.traces) {
    const stall = NIGHT_MARKET_STALLS.find((x) => x.id === trace.stallId);
    if (!stall)
      issues.push(`主線 B 第四章「${trace.title}」引用唔存在嘅夜市檔口：${trace.stallId}`);
    else if (stall.marker.x !== trace.x || stall.marker.z !== trace.z || stall.keeper !== trace.keeper)
      issues.push(`主線 B 第四章「${trace.title}」座標／檔主同夜市檔口唔一致`);
    if (!trace.actionLabel.trim() || !trace.body.trim() || !trace.namedLine.trim() || !trace.unnamedLine.trim() || !trace.announcedLine.trim() || !trace.waitedLine.trim())
      issues.push(`主線 B 第四章「${trace.title}」欠行動標籤或選擇回應對白`);
  }
  if (
    MAINLINE_B_CH4.rewards.boarded.xp + MAINLINE_B_CH4.rewards.boarded.coins !==
    MAINLINE_B_CH4.rewards.stayed.xp + MAINLINE_B_CH4.rewards.stayed.coins
  )
    issues.push("主線 B 第四章二選一獎勵唔等值");
  // 主線 B 三章全部點唔准貼住支線／案件／筆記（互動半徑
  // 4.6 米，貼太近會搶掣，α 嗰課唔好重演喺主線上面）。
  for (const p of [
    MAINLINE_B_CH1.board, MAINLINE_B_CH1.lost, MAINLINE_B_CH1.echo,
    MAINLINE_B_CH2.ticket, MAINLINE_B_CH2.announcement, MAINLINE_B_CH2.witness,
    ...MAINLINE_B_CH3.echoes,
  ]) {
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
  // 主線 B 第六章三線並行（v0.18.0）：三線每線兩段、座標唔貼
  // 支線／收集點搶掣、終段等值；海邊線喺長廊主路（任何潮汐
  // 都行到），唔入礁石路／貓道，潮汐唔硬鎖主線。
  {
    const steps = MAINLINE_B_CH6.threads.flatMap((t) => [...t.steps]);
    dupCheck("主線 B 第六章三線段落", steps);
    if (MAINLINE_B_CH6.threads.length !== 3 || steps.length !== 6)
      issues.push("主線 B 第六章要三線共六段");
    for (const step of steps) {
      if (!step.body.trim() || !step.title.trim())
        issues.push(`主線 B 第六章「${step.title}」欠劇情文字`);
      for (const q of SIDE_QUESTS) {
        if (Math.hypot(step.x - q.pos.x, step.z - q.pos.z) <= 4.5)
          issues.push(`主線 B 第六章「${step.title}」太貼支線「${q.title}」，互動掣會搶位`);
      }
      for (const c of COLLECTIBLES) {
        if (Math.hypot(step.x - c.x, step.z - c.z) <= 4.5)
          issues.push(`主線 B 第六章「${step.title}」太貼收集點「${c.id}」，互動掣會搶位`);
      }
    }
    for (const step of steps.filter((x) => x.thread === "sea")) {
      if (step.z < SEASIDE_ZONE.minZ || step.z > SEASIDE_ZONE.maxZ || Math.abs(step.x) > 2)
        issues.push(`主線 B 第六章海邊線「${step.title}」唔喺長廊主路，潮汐會鎖主線`);
    }
    if (
      MAINLINE_B_CH6.rewards.posted.xp + MAINLINE_B_CH6.rewards.posted.coins !==
      MAINLINE_B_CH6.rewards.told.xp + MAINLINE_B_CH6.rewards.told.coins
    )
      issues.push("主線 B 第六章二選一獎勵唔等值");
  }
  // 海邊夜話新區（v0.14.0）：主鏈五段前置逐段接、街坊委託跟
  // 進度開、海玻璃正好六粒、座標喺新區範圍而且唔貼彼此搶掣、
  // 終段敲鐘定留燈獎勵等值唔鎖結局。
  {
    const seaQuests = [...SEASIDE_MAIN_CHAIN, ...SEASIDE_OPTIONAL_QUESTS].map(
      (id) => SIDE_QUESTS.find((q) => q.id === id),
    );
    if (seaQuests.some((q) => !q)) issues.push("海邊夜話委託有 id 唔存在");
    const chainReq = ["sq-lane3", "sq-sea1", "sq-sea2", "sq-sea3", "sq-sea4"];
    SEASIDE_MAIN_CHAIN.forEach((id, i) => {
      const q = SIDE_QUESTS.find((x) => x.id === id);
      if (q && q.requiresQuestId !== chainReq[i])
        issues.push(`海邊夜話主鏈「${q.title}」前置唔啱（要 ${chainReq[i]}）`);
    });
    for (const q of seaQuests) {
      if (!q) continue;
      if (q.pos.z < SEASIDE_ZONE.minZ || q.pos.z > SEASIDE_ZONE.maxZ)
        issues.push(`海邊夜話「${q.title}」座標唔喺新區範圍`);
      for (const other of seaQuests) {
        if (other && other.id > q.id &&
          Math.hypot(q.pos.x - other.pos.x, q.pos.z - other.pos.z) <= 4.5)
          issues.push(`海邊夜話「${q.title}」太貼「${other.title}」，互動掣會搶位`);
      }
    }
    const glass = COLLECTIBLES.filter((c) => c.questId === "sq-sea2");
    if (glass.length !== 6) issues.push(`海玻璃要有 6 粒，而家 ${glass.length} 粒`);
    for (const c of glass) {
      if (c.z < SEASIDE_ZONE.minZ || c.z > SEASIDE_ZONE.maxZ)
        issues.push(`海玻璃「${c.id}」唔喺新區範圍`);
      for (const q of seaQuests) {
        if (q && Math.hypot(c.x - q.pos.x, c.z - q.pos.z) <= 2.5)
          issues.push(`海玻璃「${c.id}」太貼支線「${q.title}」，互動掣會搶位`);
      }
    }
    const seaAnomalies = ANOMALIES.filter((a) => a.id.startsWith("anom-sea-"));
    if (seaAnomalies.length !== 3)
      issues.push(`海邊異變要有 3 個，而家 ${seaAnomalies.length} 個`);
    const bell = SIDE_QUESTS.find((q) => q.id === "sq-sea5");
    if (bell && bell.choices.length === 2) {
      const [a, b] = bell.choices as [(typeof bell.choices)[number], (typeof bell.choices)[number]];
      if (a.xp + a.coins !== b.xp + b.coins)
        issues.push("海邊夜話潮鐘二選一獎勵唔等值");
    }
    if (!PATROL_ANCHORS.some((a) => a.id === "anchor-seaside"))
      issues.push("望海貓道錨點唔存在");
    // 潮汐岔路（v0.17.0）：三段前置鏈、兩路各三個潮痕、
    // 任集三個完成、終段二選一等值、座標唔貼其他委託搶掣。
    const tideQuests = SEASIDE_TIDE_CHAIN.map((id) =>
      SIDE_QUESTS.find((q) => q.id === id),
    );
    if (tideQuests.some((q) => !q)) issues.push("潮汐岔路委託有 id 唔存在");
    const tideReq = ["sq-sea1", "sq-tide1", "sq-tide2"];
    SEASIDE_TIDE_CHAIN.forEach((id, i) => {
      const q = SIDE_QUESTS.find((x) => x.id === id);
      if (q && q.requiresQuestId !== tideReq[i])
        issues.push(`潮汐岔路「${q.title}」前置唔啱（要 ${tideReq[i]}）`);
      if (q && (q.pos.z < SEASIDE_ZONE.minZ || q.pos.z > SEASIDE_ZONE.maxZ))
        issues.push(`潮汐岔路「${q.title}」座標唔喺新區範圍`);
    });
    const tideCollect = SIDE_QUESTS.find((q) => q.id === "sq-tide2");
    if (tideCollect && tideCollect.collectNeed !== TIDE_MARKS_NEED)
      issues.push(`潮痕委託要任集 ${TIDE_MARKS_NEED} 個，而家 ${tideCollect.collectNeed}`);
    const lowMarks = TIDE_MARKS.filter((m) => m.route === "low");
    const highMarks = TIDE_MARKS.filter((m) => m.route === "high");
    if (lowMarks.length !== 3 || highMarks.length !== 3)
      issues.push(`潮痕兩路各要有 3 個，而家低路 ${lowMarks.length}／高路 ${highMarks.length}`);
    for (const m of TIDE_MARKS) {
      const c = COLLECTIBLES.find((x) => x.id === m.id);
      if (!c || c.questId !== "sq-tide2" || c.x !== m.x || c.z !== m.z)
        issues.push(`潮痕「${m.id}」收集點同 tide.ts 唔對齊`);
      if (m.route === "low" && m.x <= SEASIDE_ZONE.maxX)
        issues.push(`低路潮痕「${m.id}」要喺東欄外礁石路`);
      if (m.route === "high" && m.x !== SEASIDE_ZONE.catwalk.x)
        issues.push(`高路潮痕「${m.id}」要喺望海貓道上面`);
      for (const q of [...seaQuests, ...tideQuests]) {
        if (q && Math.hypot(m.x - q.pos.x, m.z - q.pos.z) <= 2.5)
          issues.push(`潮痕「${m.id}」太貼支線「${q.title}」，互動掣會搶位`);
      }
    }
    const tideEnd = SIDE_QUESTS.find((q) => q.id === "sq-tide3");
    if (tideEnd && tideEnd.choices.length === 2) {
      const [a, b] = tideEnd.choices as [(typeof tideEnd.choices)[number], (typeof tideEnd.choices)[number]];
      if (a.xp + a.coins !== b.xp + b.coins)
        issues.push("潮汐岔路終段二選一獎勵唔等值");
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
