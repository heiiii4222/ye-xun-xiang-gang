// ============================================================
// 夜巡香港 — 成長結算純邏輯（v0.9.11 穩定收口第二期）
// ============================================================
// 由 App.tsx 逐字搬出：三圍即時計、經驗升級、統一獎勵派發。
// 唔掂 React／Three／DOM，verify-baseline 直接 import 驗證。
// ============================================================

import { CLASSES, LEVEL_CAP, SKILLS, xpForLevel } from "./content";
import { isEquippedId } from "./growth";
import { EQUIP_SETS } from "./equipment";
import type { GameState } from "./save";
import { actionOk, type ActionSuccess } from "./engine";

// 三圍 = Base（職業）+ Skill（技能樹）+ Equipment，永遠即時計，唔永久累加
export function derivedStats(g: GameState) {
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

export function hkToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hong_Kong" }).format(new Date());
}

export function gainXp(g: GameState, amount: number): { state: GameState; leveled: number } {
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
export function grantAction(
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

export const clamp100 = (n: number) => Math.max(0, Math.min(100, n));
export const rand = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));
