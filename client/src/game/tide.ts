// ============================================================
// 夜巡香港 — 潮汐岔路（v0.17.0 大更新）
// ============================================================
// 海邊夜話唔再係一條直長廊行到底：潮水每 120 秒一個週期，
// 退潮露出東邊礁石路（低路，貼海面行），漲潮水面倒影照出
// 西邊望海貓道上面嘅潮痕（高路）。兩條路各有三個潮痕，
// 任集三個就完成岔路委託——邊個潮汐嚟到就行邊條路，
// 唔使企喺度等，漲潮亦唔會卡主線（長廊主路永遠通）。
// 轉潮嗰 10 秒兩條路都開，俾玩家收尾唔好俾潮水截斷。
// 六個潮痕全集係可選完美探索，額外獎勵，唔鎖結局。
//
// 純數據＋純函數，零 React／Three／DOM 依賴，
// verify-baseline 可以直接 import 驗週期同兩路等值。
// 進度只入現有 questsDone／collected，存檔格式維持 v2。
// ============================================================

export type TidePhase = "low" | "rising" | "high" | "falling";
export type TideRoute = "low" | "high";

/** 一個完整潮汐週期（秒）：退潮 50 → 轉潮 10 → 漲潮 50 → 轉潮 10。 */
export const TIDE_CYCLE_SECS = 120;
export const TIDE_PHASE_SECS: Record<TidePhase, number> = {
  low: 50,
  rising: 10,
  high: 50,
  falling: 10,
};

export const TIDE_PHASE_LABEL: Record<TidePhase, string> = {
  low: "退潮",
  rising: "潮水緊漲",
  high: "漲潮",
  falling: "潮水緊退",
};

export interface TideState {
  phase: TidePhase;
  /** 距離下一個階段仲有幾多秒（向上取整，顯示用） */
  secsLeft: number;
  /** 退潮礁石路潮痕而家執唔執到 */
  lowRouteOpen: boolean;
  /** 漲潮貓道潮痕而家執唔執到 */
  highRouteOpen: boolean;
  /** 一句講明而家行邊條路（HUD 芯片／任務卡共用） */
  chipText: string;
}

/**
 * 由絕對秒數推算潮汐狀態。同一時刻所有玩家（同測試）見到
 * 同一個潮汐，唔使存檔記時鐘；重開 game 潮汐照現實時間行，
 * 唔會因為閂 app 而停喺對玩家有利嗰個階段刷獎勵。
 */
export function tideAt(epochSecs: number): TideState {
  const t = ((epochSecs % TIDE_CYCLE_SECS) + TIDE_CYCLE_SECS) % TIDE_CYCLE_SECS;
  let phase: TidePhase;
  let secsLeft: number;
  if (t < 50) {
    phase = "low";
    secsLeft = 50 - t;
  } else if (t < 60) {
    phase = "rising";
    secsLeft = 60 - t;
  } else if (t < 110) {
    phase = "high";
    secsLeft = 110 - t;
  } else {
    phase = "falling";
    secsLeft = TIDE_CYCLE_SECS - t;
  }
  // 轉潮兩路都開：已經入咗礁石路嘅玩家有 10 秒收尾行返出嚟，
  // 貓道上面嘅亦唔會突然俾人截斷潮痕。主路長廊永遠唔受影響。
  const lowRouteOpen = phase === "low" || phase === "rising" || phase === "falling";
  const highRouteOpen = phase === "high" || phase === "rising" || phase === "falling";
  const left = Math.max(1, Math.ceil(secsLeft));
  const chipText =
    phase === "low"
      ? `◐ 退潮 · 礁石路露出，東邊低路潮痕執得（約 ${left} 秒後漲潮）`
      : phase === "rising"
        ? `◑ 潮水緊漲 · 兩路都開，礁石路就嚟浸（約 ${left} 秒）`
        : phase === "high"
          ? `● 漲潮 · 礁石路浸咗行慢啲，西邊貓道高路潮痕執得（約 ${left} 秒後退潮）`
          : `◐ 潮水緊退 · 兩路都開，礁石路露返出嚟（約 ${left} 秒）`;
  return { phase, secsLeft: left, lowRouteOpen, highRouteOpen, chipText };
}

export function tideRouteOpen(route: TideRoute, state: TideState): boolean {
  return route === "low" ? state.lowRouteOpen : state.highRouteOpen;
}

/** 礁石路範圍（東邊欄杆外踏石走廊）：漲潮企入面行慢，唔封路唔夾人。 */
export const REEF_PATH = { minX: 11.2, maxX: 15.4, minZ: 124, maxZ: 168 } as const;

export function inReefPath(x: number, z: number): boolean {
  return x >= REEF_PATH.minX && x <= REEF_PATH.maxX && z >= REEF_PATH.minZ && z <= REEF_PATH.maxZ;
}

/** 漲潮礁石路速度倍率：浸住水行慢四成，但永遠行得返出嚟。 */
export const REEF_HIGH_TIDE_SPEED = 0.58;

export interface TideMarkDef {
  id: string;
  route: TideRoute;
  x: number;
  z: number;
  label: string;
  /** 執到嗰陣嘅環境線索一句（潮痕講故事，唔係淨係收集數） */
  clue: string;
}

/**
 * 六個潮痕：低路三個喺礁石踏石上面（退潮先露出），
 * 高路三個喺望海貓道木板上面（漲潮水面倒影先照得出）。
 * 座標同 seasideScene 踏石／World3D 貓道（x=-9.5, z 140–160）
 * 一一對應，contentCheck 會驗唔貼其他委託點搶掣。
 */
export const TIDE_MARKS: readonly TideMarkDef[] = [
  {
    id: "tide-low-1", route: "low", x: 13.2, z: 132,
    label: "查潮痕（退潮礁石路 · 一）",
    clue: "踏石上面有個濕腳印，腳趾向住海，腳跟向住長廊——有人喺度企咗好耐，先轉身行返入嚟。退潮先睇得到，漲潮就俾海收返。",
  },
  {
    id: "tide-low-2", route: "low", x: 13.2, z: 150,
    label: "查潮痕（退潮礁石路 · 二，碼頭底）",
    clue: "碼頭底嘅石柱刻住一排日期，每個日期下面都有一剔，得最後一個冇。刻痕新舊唔一，係幾十年逐晚刻落嚟嘅——同阿潮本簿，係同一件事嘅兩面。",
  },
  {
    id: "tide-low-3", route: "low", x: 13.2, z: 164,
    label: "查潮痕（退潮礁石路 · 三）",
    clue: "最北嗰塊踏石上面，放住一隻擰乾咗嘅手套，手指指向燈塔。手套入面冇手，但形狀仲係握住嘢嘅形狀——好似主人放低嗰陣，仲諗住返嚟攞。",
  },
  {
    id: "tide-high-1", route: "high", x: -9.5, z: 141.5,
    label: "查潮痕（漲潮貓道高路 · 一）",
    clue: "漲潮嘅水面將長廊燈光反射上貓道木板，照出一行平時睇唔到嘅粉筆字：「高處睇到船，低處聽到人。」字跡俾貓爪輕輕抓過，係前任夜巡留低嘅。",
  },
  {
    id: "tide-high-2", route: "high", x: -9.5, z: 150,
    label: "查潮痕（漲潮貓道高路 · 二）",
    clue: "貓道支柱上面綁住一條褪色紅繩，繩結打得好實，尾端指向海面。漲潮嗰陣倒影入面，紅繩好似連住海入面另一條繩——兩邊都有人綁住同一件事。",
  },
  {
    id: "tide-high-3", route: "high", x: -9.5, z: 158.5,
    label: "查潮痕（漲潮貓道高路 · 三）",
    clue: "木板盡頭刻住兩個貓爪印，一大一細，方向相反：一個向海，一個向長廊。漲潮倒影將兩個爪印疊埋一齊嗰陣，先睇得出佢哋原來係同一對腳，行過嚟又行返去。",
  },
] as const;

export const TIDE_MARK_IDS: readonly string[] = TIDE_MARKS.map((m) => m.id);
/** 岔路委託完成需要嘅潮痕數：任一條路三個，或者兩路溝埋三個。 */
export const TIDE_MARKS_NEED = 3;
/** 六個全集（兩路都行晒）嘅可選完美探索獎勵，只派一次。 */
export const TIDE_ALL_MARKS_REWARD = { xp: 160, coins: 120 } as const;

export function tideMarkById(id: string): TideMarkDef | undefined {
  return TIDE_MARKS.find((m) => m.id === id);
}

export interface TideProgress {
  /** 已查潮痕總數 0–6 */
  marks: number;
  lowMarks: number;
  highMarks: number;
  /** 任集三個已達成（岔路委託可完成） */
  forkDone: boolean;
  /** 六個全集（兩路都行晒） */
  allMarks: boolean;
  /** 主要行邊條路（俾終段對白回應，唔鎖結局） */
  mainRoute: TideRoute | "mixed" | null;
}

export function tideProgress(collected: readonly string[]): TideProgress {
  const lowMarks = TIDE_MARKS.filter(
    (m) => m.route === "low" && collected.includes(m.id),
  ).length;
  const highMarks = TIDE_MARKS.filter(
    (m) => m.route === "high" && collected.includes(m.id),
  ).length;
  const marks = lowMarks + highMarks;
  return {
    marks,
    lowMarks,
    highMarks,
    forkDone: marks >= TIDE_MARKS_NEED,
    allMarks: marks >= TIDE_MARKS.length,
    mainRoute:
      marks === 0 ? null
      : lowMarks > highMarks ? "low"
      : highMarks > lowMarks ? "high"
      : "mixed",
  };
}

/** 潮痕執唔到嗰陣講明點解同另一條路點行（唔俾玩家估、唔使等）。 */
export function tideMarkBlockedText(mark: TideMarkDef, state: TideState): string {
  return mark.route === "low"
    ? `而家${TIDE_PHASE_LABEL[state.phase]}，礁石路浸喺水入面，呢個潮痕俾海收埋咗。唔使企喺度等——西邊望海貓道高路嘅潮痕而家執得，任集三個就完成岔路；想行礁石路，約 ${state.secsLeft} 秒後退潮再返嚟都得，潮痕唔會消失。`
    : `而家${TIDE_PHASE_LABEL[state.phase]}，水面太低，倒影照唔上貓道，呢個潮痕睇唔清。唔使企喺度等——東邊礁石路低路嘅潮痕而家執得，任集三個就完成岔路；想行貓道高路，約 ${state.secsLeft} 秒後漲潮再返嚟都得，潮痕唔會消失。`;
}
