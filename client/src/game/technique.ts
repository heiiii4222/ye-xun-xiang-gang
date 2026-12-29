// ============================================================
// 夜巡香港 — 夜巡技法（v0.19.0 B 技能：三線共用工具）
// ============================================================
// 三招技法分別借街坊線、夜市線、海邊線嘅味道，但唔綁
// 任何一條線：邊條線未做、邊種職業、邊種打法都用得，
// 主線／支線／結局冇一處要求用技法先過到——係工具，
// 唔係門檻。解鎖由已結案件數推導（結 0／1／2 宗），
// 唔加存檔欄位，舊存檔入嚟按進度即刻有返。
// 每場每招一次、專注 −1，結算喺 battleCore 同其他招
// 同一條路（applyExposure／連鎖／適應照計），唔打斷蓄力。
// 純函數零 React/DOM，verify-baseline 直接 import。
// ============================================================

export type TechniqueId = "borrow-voice" | "lamp-shadow" | "tide-calm";

export interface TechniqueDef {
  id: TechniqueId;
  name: string;
  glyph: string;
  /** 味道來源線（只係味道，唔係解鎖條件） */
  line: "街坊線" | "夜市線" | "海邊線";
  /** 解鎖要結幾多宗案（由 cleared 推導，唔入存檔） */
  unlockCleared: number;
  effect: string;
  cost: string;
}

export const TECHNIQUES: readonly TechniqueDef[] = [
  {
    id: "borrow-voice",
    name: "借聲傳話",
    glyph: "▲",
    line: "街坊線",
    unlockCleared: 0,
    effect: "嗌街坊幫口傳話：真相 +10、暴露 +26（眾目借勢即刻入微光借勢、下一招入暴露級）",
    cost: "專注 −1；暴露升咗反擊更痛、安撫更難，唔打斷蓄力",
  },
  {
    id: "lamp-shadow",
    name: "燈影交鋒",
    glyph: "◆",
    line: "夜市線",
    unlockCleared: 1,
    effect: "即刻開熄燈火：開燈真相 +8 照清線索；熄燈暴露 −18 沉返入夜色",
    cost: "專注 −1；開燈嗰招暴露不變，唔打斷蓄力",
  },
  {
    id: "tide-calm",
    name: "潮聲定心",
    glyph: "●",
    line: "海邊線",
    unlockCleared: 2,
    effect: "聽住潮聲定心：暴露 −16、膽量 +4、專注 +1（淨專注不變）",
    cost: "每場一次；唔打斷蓄力，蓄力嗰陣用要先入掩體／拉遠",
  },
];

export function techniqueById(id: string): TechniqueDef | undefined {
  return TECHNIQUES.find((t) => t.id === id);
}

/** 解鎖判定：只睇已結案件數，唔睇主線三線進度——工具唔係門檻 */
export function techniqueUnlocked(id: TechniqueId, clearedCount: number): boolean {
  const def = techniqueById(id);
  return def !== undefined && clearedCount >= def.unlockCleared;
}

export function unlockedTechniques(clearedCount: number): TechniqueDef[] {
  return TECHNIQUES.filter((t) => clearedCount >= t.unlockCleared);
}
