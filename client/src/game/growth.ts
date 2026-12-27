// ============================================================
// 夜巡香港 — 成長系統邏輯層（v0.9.8 兩個方案一齊做）
// ============================================================
// 三家顧問意見合併落實，唔照抄任何一家嘅 code：
// - Claude：唯讀「成長清單」按目的（查案／行動／戰鬥／街坊）
//   盤點全部成長項目，三下到詳情，預覽唔寫存檔；死節點偵測。
// - Gemini：頂部摘要＋分頁＋卡片、4 裝備槽（鈴／爪／披風／
//   護符）、裝備先預覽差值確認先寫入。
// - Grok：克制規模——2 主動技能槽＋1 被動位（Keystone 天賦）、
//   12 天賦（3 系×4）、免費重置、唔做隨機詞綴。
// 呢個檔係純函數零 React/DOM 依賴，App 負責狀態同結算，
// scripts/verify-baseline.ts 直接 import 驗證。
// ============================================================

import { EQUIPMENT, SKILLS, type SkillDef } from "./content";

// ---------- 裝備四槽 ----------
export type EquipSlot = "bell" | "claw" | "cloak" | "charm";

export const EQUIP_SLOTS: readonly { id: EquipSlot; name: string; desc: string }[] = [
  { id: "bell", name: "鈴", desc: "安撫同人情：鈴聲到，街坊心安" },
  { id: "claw", name: "爪", desc: "出爪同查證：照光、揮爪、翻報紙" },
  { id: "cloak", name: "披風", desc: "守夜同運氣：企硬、捱夜、好運" },
  { id: "charm", name: "護符", desc: "檔案同特殊：羅盤、鎖匙、書籤" },
];

/** 每件裝備固定一個槽（固定裝備唔隨機詞綴）。
 *  同用途嘅強件特登放同槽：攻擊兩件（電筒／霓虹燈）同爪槽、
 *  安撫兩件（餐牌／車鈴）同鈴槽——四槽同時生效都唔會同用途
 *  疊加爆數值，揀邊件係打法選擇唔係堆數字。 */
export const EQUIP_SLOT: Record<string, EquipSlot> = {
  "tram-bell": "bell",
  menu: "bell",
  postcard: "bell",
  torch: "claw",
  "neon-lamp": "claw",
  newspaper: "claw",
  amulet: "cloak",
  "old-ticket": "cloak",
  "paper-phone": "cloak",
  compass: "charm",
  "city-key": "charm",
  bookmark: "charm",
};

export type EquippedSlots = Record<EquipSlot, string | null>;

export function emptyEquippedSlots(): EquippedSlots {
  return { bell: null, claw: null, cloak: null, charm: null };
}

export function equippedIds(slots: EquippedSlots): string[] {
  return EQUIP_SLOTS.map((s) => slots[s.id]).filter((id): id is string => id !== null);
}

export function isEquippedId(slots: EquippedSlots, id: string): boolean {
  return equippedIds(slots).includes(id);
}

/** 裝上／卸下：裝去自己個槽（換走同槽舊件），再撳同一件就卸下。
 *  回傳新 slots，唔改原物件（預覽同結算共用）。 */
export function toggleEquipSlot(slots: EquippedSlots, equipId: string): EquippedSlots {
  const slot = EQUIP_SLOT[equipId];
  if (!slot) return slots;
  return { ...slots, [slot]: slots[slot] === equipId ? null : equipId };
}

/** 存檔遷移／驗證：逐槽檢查已擁有＋槽位啱＋唔重複；
 *  舊存檔得單件 equipped 就放入佢自己個槽。 */
export function normalizeEquippedSlots(
  raw: unknown,
  legacyEquipped: string | null,
  owned: readonly string[],
): { slots: EquippedSlots; repairs: string[] } {
  const slots = emptyEquippedSlots();
  const repairs: string[] = [];
  if (raw && typeof raw === "object") {
    for (const { id: slot } of EQUIP_SLOTS) {
      const v = (raw as Record<string, unknown>)[slot];
      if (v === null || v === undefined) continue;
      if (typeof v !== "string" || !owned.includes(v)) {
        repairs.push(`裝備槽「${slot}」嘅記錄唔成立，已卸下`);
        continue;
      }
      if (EQUIP_SLOT[v] !== slot) {
        repairs.push(`「${v}」唔屬於「${slot}」槽，已卸下`);
        continue;
      }
      if (equippedIds(slots).includes(v)) {
        repairs.push(`「${v}」重複裝備，已清走重複槽`);
        continue;
      }
      slots[slot] = v;
    }
    return { slots, repairs };
  }
  if (legacyEquipped && owned.includes(legacyEquipped)) {
    const slot = EQUIP_SLOT[legacyEquipped];
    if (slot) slots[slot] = legacyEquipped;
  }
  return { slots, repairs };
}

// ---------- 技能配裝：2 主動槽 ----------
export const ACTIVE_SLOT_COUNT = 2;

/** 已學主動技先入得槽、唔重複、封頂 2 格；
 *  舊存檔冇配裝欄就自動將已學主動技頭兩招入槽，唔使玩家重揀。 */
export function normalizeActiveSlots(
  raw: unknown,
  learnedSkills: readonly string[],
): { slots: (string | null)[]; repairs: string[] } {
  const learnedActives = SKILLS.filter(
    (sk) => sk.tag === "主動" && learnedSkills.includes(sk.id),
  ).map((sk) => sk.id);
  if (!Array.isArray(raw)) {
    const slots: (string | null)[] = [learnedActives[0] ?? null, learnedActives[1] ?? null];
    return { slots, repairs: [] };
  }
  const repairs: string[] = [];
  const slots: (string | null)[] = [];
  for (let i = 0; i < ACTIVE_SLOT_COUNT; i++) {
    const v = raw[i];
    if (v === null || v === undefined) {
      slots.push(null);
      continue;
    }
    if (typeof v !== "string" || !learnedActives.includes(v) || slots.includes(v)) {
      repairs.push(`主動技槽 ${i + 1} 嘅記錄唔成立，已清空`);
      slots.push(null);
      continue;
    }
    slots.push(v);
  }
  return { slots, repairs };
}

/** 撳已學主動技：入空槽／同已入槽嘅換位／再撳卸下。純函數。 */
export function toggleActiveSlot(
  slots: readonly (string | null)[],
  skillId: string,
): (string | null)[] {
  const next = [...slots];
  const at = next.indexOf(skillId);
  if (at >= 0) {
    next[at] = null;
    return next;
  }
  const empty = next.indexOf(null);
  if (empty >= 0) {
    next[empty] = skillId;
    return next;
  }
  // 兩格都滿：換走第一格（UI 會寫明，唔靜靜雞換）
  next[0] = skillId;
  return next;
}

// ---------- 天賦：3 系 × 4，Keystone 改規則有代價 ----------
export type TalentFamily = "查案" | "行動" | "街坊";

export interface TalentDef {
  id: string;
  family: TalentFamily;
  tier: 1 | 2 | 3 | 4;
  name: string;
  /** 好處（結算真生效，App 逐項接線） */
  benefit: string;
  /** Keystone 先有代價，好處代價並排顯示（Claude 規格） */
  cost?: string;
  keystone?: boolean;
}

export const TALENTS: readonly TalentDef[] = [
  { id: "t-clue-nose", family: "查案", tier: 1, name: "線索嗅覺", benefit: "調查成功率 +5%" },
  { id: "t-cross-notes", family: "查案", tier: 2, name: "交叉筆記", benefit: "推理答啱真相額外 +4" },
  { id: "t-scene-restore", family: "查案", tier: 3, name: "現場還原", benefit: "入場真相 +5" },
  {
    id: "t-truth-instinct", family: "查案", tier: 4, name: "真相直覺", keystone: true,
    benefit: "調查成功真相額外 +8", cost: "攻擊怨氣傷害 −4",
  },
  { id: "t-alley-feet", family: "行動", tier: 1, name: "夜巷腳步", benefit: "靈視開眼時間 +3 秒" },
  { id: "t-cover-hand", family: "行動", tier: 2, name: "掩體熟手", benefit: "閃避推後怨靈行動條 +10（由 10 變 20）" },
  { id: "t-startle", family: "行動", tier: 3, name: "炸毛反應", benefit: "入場專注 +1（上限照舊）" },
  {
    id: "t-no-retreat", family: "行動", tier: 4, name: "唔退一步", keystone: true,
    benefit: "攻擊怨氣傷害 +6", cost: "安撫成功率 −10%",
  },
  { id: "t-warmth", family: "街坊", tier: 1, name: "人情味", benefit: "安撫成功率 +5%" },
  { id: "t-tip-off", family: "街坊", tier: 2, name: "街坊報料", benefit: "結案夜巡幣 +10%" },
  { id: "t-tea-network", family: "街坊", tier: 3, name: "茶餐廳人脈", benefit: "結案經驗 +10%" },
  {
    id: "t-everyone-waits", family: "街坊", tier: 4, name: "有人等你", keystone: true,
    benefit: "安撫成功真相額外 +10", cost: "調查成功率 −10%",
  },
];

export const TALENT_FAMILIES: readonly TalentFamily[] = ["查案", "行動", "街坊"];
/** 同時裝備天賦上限（入面 Keystone 最多 1 個，係 Grok 嘅「1 被動位」） */
export const TALENT_EQUIP_MAX = 3;

/** 天賦點總額由進度推導，唔另存欄位：每升 2 級 +1、每結一宗案 +1。
 *  已用 = 已解鎖天賦數；洗點免費全退（Grok 規格）。 */
export function talentPointsTotal(level: number, clearedCount: number): number {
  return Math.floor(Math.max(0, level - 1) / 2) + Math.max(0, clearedCount);
}

export function talentById(id: string): TalentDef | undefined {
  return TALENTS.find((t) => t.id === id);
}

/** 解鎖前提：同系上一層已解鎖（逐層鏈，唔跳級） */
export function talentUnlockable(id: string, unlocked: readonly string[]): boolean {
  const def = talentById(id);
  if (!def || unlocked.includes(id)) return false;
  if (def.tier === 1) return true;
  const prev = TALENTS.find((t) => t.family === def.family && t.tier === def.tier - 1);
  return prev !== undefined && unlocked.includes(prev.id);
}

/** 存檔驗證：未知 id 清走、斷鏈（欠上一層）清走、超點數由高層清走；
 *  裝備清單只收已解鎖、封頂 3、Keystone 最多 1。 */
export function normalizeTalents(
  rawUnlocked: unknown,
  rawEquipped: unknown,
  pointsTotal: number,
): { unlocked: string[]; equipped: string[]; repairs: string[] } {
  const repairs: string[] = [];
  const wanted = Array.isArray(rawUnlocked)
    ? [...new Set(rawUnlocked.filter((v): v is string => typeof v === "string"))]
    : [];
  // 按系逐層收：鏈斷咗後面全部唔成立
  const unlocked: string[] = [];
  for (const family of TALENT_FAMILIES) {
    for (let tier = 1; tier <= 4; tier++) {
      const def = TALENTS.find((t) => t.family === family && t.tier === tier);
      if (!def || !wanted.includes(def.id)) break;
      unlocked.push(def.id);
    }
  }
  const droppedChain = wanted.filter((id) => !unlocked.includes(id));
  if (droppedChain.length > 0)
    repairs.push(`天賦有 ${droppedChain.length} 個唔成立（未知／斷鏈），已清走`);
  // 超出點數：由最高層開始退，保留低層打底
  while (unlocked.length > pointsTotal) {
    const sorted = [...unlocked].sort(
      (a, b) => (talentById(b)?.tier ?? 0) - (talentById(a)?.tier ?? 0),
    );
    const drop = sorted[0];
    if (!drop) break;
    unlocked.splice(unlocked.indexOf(drop), 1);
    repairs.push(`天賦超出可用點數，「${talentById(drop)?.name ?? drop}」已退回`);
  }
  const equippedWanted = Array.isArray(rawEquipped)
    ? [...new Set(rawEquipped.filter((v): v is string => typeof v === "string"))]
    : [];
  const equipped: string[] = [];
  let keystones = 0;
  for (const id of equippedWanted) {
    const def = talentById(id);
    if (!def || !unlocked.includes(id)) {
      repairs.push(`已裝備天賦「${id}」未解鎖，已卸下`);
      continue;
    }
    if (def.keystone && keystones >= 1) {
      repairs.push(`Keystone 天賦同時最多一個，「${def.name}」已卸下`);
      continue;
    }
    if (equipped.length >= TALENT_EQUIP_MAX) {
      repairs.push(`天賦同時最多裝 ${TALENT_EQUIP_MAX} 個，「${def.name}」已卸下`);
      continue;
    }
    if (def.keystone) keystones++;
    equipped.push(id);
  }
  return { unlocked, equipped, repairs };
}

/** 裝／卸天賦（UI 先驗，呢度再驗一次防連撳）：回傳 null = 唔成立 */
export function toggleEquippedTalent(
  equipped: readonly string[],
  unlocked: readonly string[],
  id: string,
): string[] | null {
  if (equipped.includes(id)) return equipped.filter((x) => x !== id);
  const def = talentById(id);
  if (!def || !unlocked.includes(id)) return null;
  if (equipped.length >= TALENT_EQUIP_MAX) return null;
  if (def.keystone && equipped.some((x) => talentById(x)?.keystone)) return null;
  return [...equipped, id];
}

// ---------- 成長清單（Claude 盤點：按目的分類，唔加新數值） ----------
export type GrowthPurpose = "查案" | "行動" | "戰鬥" | "街坊";

export const GROWTH_PURPOSES: readonly GrowthPurpose[] = ["查案", "行動", "戰鬥", "街坊"];

export interface GrowthItem {
  id: string;
  kind: "skill" | "equipment" | "talent";
  name: string;
  desc: string;
  purpose: GrowthPurpose;
  /** 來源標籤（職業分支／裝備槽／天賦系），只做標籤唔做分類 */
  source: string;
}

/** 技能目的：kind + tag + 分支推導，逐項有歸屬，唔留未分類 */
function skillPurpose(sk: SkillDef): GrowthPurpose {
  if (sk.tag === "探索") return "行動";
  if (sk.tag === "主動" || sk.tag === "連鎖") return "戰鬥";
  if (sk.branch === "街坊" || sk.branch === "聆聽") return "街坊";
  if (sk.kind === "線索") return "查案";
  if (sk.kind === "化解") return "街坊";
  return "戰鬥";
}

const EQUIP_PURPOSE: Record<string, GrowthPurpose> = {
  newspaper: "查案", compass: "查案", bookmark: "查案", postcard: "查案",
  torch: "戰鬥", "neon-lamp": "戰鬥", amulet: "戰鬥", "city-key": "戰鬥",
  "tram-bell": "街坊", menu: "街坊", "old-ticket": "行動", "paper-phone": "行動",
};

/** 全部成長項目盤點：45 技能 + 12 裝備 + 12 天賦 = 69 項 */
export function growthInventory(): GrowthItem[] {
  const items: GrowthItem[] = [];
  for (const sk of SKILLS) {
    items.push({
      id: sk.id,
      kind: "skill",
      name: sk.name,
      desc: sk.desc,
      purpose: skillPurpose(sk),
      source: `${sk.branch}分支第 ${sk.tier} 層${sk.tag ? ` · ${sk.tag}` : ""}`,
    });
  }
  for (const e of EQUIPMENT) {
    const slot = EQUIP_SLOTS.find((s) => s.id === EQUIP_SLOT[e.id]);
    items.push({
      id: e.id,
      kind: "equipment",
      name: e.name,
      desc: `${e.bonus}。${e.desc}`,
      purpose: EQUIP_PURPOSE[e.id] ?? "查案",
      source: `${slot?.name ?? "?"}槽 · ${e.source}`,
    });
  }
  for (const t of TALENTS) {
    items.push({
      id: t.id,
      kind: "talent",
      name: t.name,
      desc: t.cost ? `${t.benefit}；代價：${t.cost}` : t.benefit,
      purpose: t.family === "查案" ? "查案" : t.family === "行動" ? "行動" : "街坊",
      source: `${t.family}系天賦第 ${t.tier} 層${t.keystone ? " · Keystone" : ""}`,
    });
  }
  return items;
}

/** 死節點／盤點驗證（Claude deadNodes）：邊項分類唔到、邊條鏈斷、
 *  邊件裝備冇槽、同槽同用途疊加風險——全部列明，唔靜靜雞吞。 */
export function growthValidationIssues(
  equipFamily: Record<string, string>,
): string[] {
  const issues: string[] = [];
  const inventory = growthInventory();
  const seen = new Set<string>();
  for (const item of inventory) {
    if (seen.has(item.id)) issues.push(`成長項目 id 重複：${item.id}`);
    seen.add(item.id);
    if (!GROWTH_PURPOSES.includes(item.purpose))
      issues.push(`「${item.name}」未分類目的`);
    if (!item.desc.trim()) issues.push(`「${item.name}」冇說明，玩家唔知有乜用`);
  }
  for (const e of EQUIPMENT) {
    if (!EQUIP_SLOT[e.id]) issues.push(`裝備「${e.name}」冇分配槽位`);
  }
  // 同用途強件必須同槽，否則四槽疊加爆數值
  const byFamily = new Map<string, string[]>();
  for (const e of EQUIPMENT) {
    const fam = equipFamily[e.id];
    if (!fam) continue;
    byFamily.set(fam, [...(byFamily.get(fam) ?? []), e.id]);
  }
  for (const [fam, ids] of byFamily) {
    const slots = new Set(ids.map((id) => EQUIP_SLOT[id]));
    if (ids.length > 1 && slots.size > 1 && (fam === "攻擊" || fam === "安撫"))
      issues.push(`同用途「${fam}」裝備分咗唔同槽，四槽疊加會爆數值`);
  }
  // 技能分支鏈：每分支 1-5 層齊全先唔係死節點
  const branches = new Map<string, number[]>();
  for (const sk of SKILLS) {
    const key = `${sk.classId}/${sk.branch}`;
    branches.set(key, [...(branches.get(key) ?? []), sk.tier]);
  }
  for (const [key, tiers] of branches) {
    const sorted = [...tiers].sort((a, b) => a - b);
    if (sorted.join(",") !== "1,2,3,4,5")
      issues.push(`技能分支「${key}」層數唔齊（${sorted.join(",")}），有死節點`);
  }
  for (const family of TALENT_FAMILIES) {
    const tiers = TALENTS.filter((t) => t.family === family).map((t) => t.tier);
    if ([...tiers].sort((a, b) => a - b).join(",") !== "1,2,3,4")
      issues.push(`天賦「${family}」系層數唔齊`);
    const keystones = TALENTS.filter((t) => t.family === family && t.keystone);
    if (keystones.length !== 1)
      issues.push(`天賦「${family}」系 Keystone 數量唔啱（${keystones.length}）`);
  }
  return issues;
}
