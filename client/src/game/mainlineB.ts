// ============================================================
// 夜巡香港 — 主線 B「失物與回聲」第一、二章（v0.9.7／v0.9.9）
// ============================================================
// 落地紀律（大更新計劃 + Gemini 意見）：
// - 只存事實（facts），步驟／狀態／導航目標全部由事實推算，
//   重載、切槽、收集次序唔同都唔會卡關。
// - 失物同回聲不分先後：邊樣先做都得，齊晒先交還。
// - α 夜巡筆記碎片係選收伏筆，唔擋主線 B 任何一步。
// - 玩家自己接、自己揀追唔追蹤，唔自動搶導航目標。
// - 唔鎖結局：第一章只收束「一件失物」，分歧條件留待之後拍板。
// - 獎勵防重派：每步獎勵只喺事實首次寫入嗰陣派，
//   applyMainlineBFact 冪等，連撳／重入都唔會重派。
// 存檔：facts 係 v2 可選擴充欄位（mainlineB: string[]），
// 舊存檔冇呢欄遷移補空，唔改存檔版本號。
// ============================================================

export const MAINLINE_B_FACTS = [
  "mb1-deferred",
  "mb1-accepted",
  "mb1-lost-key",
  "mb1-echo-voice",
  "mb1-returned",
  // 第二章「未寫名嘅失物」（v0.9.9）：三條線索不分先後，
  // 最後二選一寫名／留白，兩邊都完成、唔鎖結局方向。
  "mb2-deferred",
  "mb2-accepted",
  "mb2-ticket",
  "mb2-announcement",
  "mb2-witness",
  "mb2-named",
  "mb2-unnamed",
] as const;

export type MainlineBFact = (typeof MAINLINE_B_FACTS)[number];

const FACT_SET: ReadonlySet<string> = new Set(MAINLINE_B_FACTS);

export interface MainlineBPoint {
  id: "board" | "lost" | "echo" | "ticket" | "announcement" | "witness";
  x: number;
  z: number;
  /** 街道標記／導航標籤 */
  label: string;
  /** 任務卡入面嘅位置提示 */
  hint: string;
}

export const MAINLINE_B_CH1 = {
  title: "主線 B · 第一章「失物與回聲」",
  board: {
    id: "board",
    x: 6.2,
    z: 32,
    label: "失物招領板（主線 B）",
    hint: "深夜茶餐廳以北嘅東邊行人路",
  },
  lost: {
    id: "lost",
    x: -6,
    z: -16,
    label: "排水渠邊嘅銅鎖匙（失物）",
    hint: "城寨記憶巷口以北嘅西邊行人路，排水渠邊",
  },
  echo: {
    id: "echo",
    x: 6.2,
    z: -46,
    label: "街口重播嘅聲音（回聲）",
    hint: "街道南段東邊行人路，辮子路口以北",
  },
  rewards: {
    lost: { xp: 30, coins: 0 },
    echo: { xp: 30, coins: 0 },
    returned: { xp: 80, coins: 60 },
  },
} as const satisfies Record<string, unknown> & {
  board: MainlineBPoint;
  lost: MainlineBPoint;
  echo: MainlineBPoint;
};

export const MAINLINE_B_CH2 = {
  title: "主線 B · 第二章「未寫名嘅失物」",
  board: MAINLINE_B_CH1.board,
  ticket: {
    id: "ticket",
    x: 6.2,
    z: -6,
    label: "長櫈底嘅尾班車票（失物）",
    hint: "街道中段東邊行人路，長櫈底",
  },
  announcement: {
    id: "announcement",
    x: -6.2,
    z: -34,
    label: "多咗一站嘅廣播（回聲）",
    hint: "街道南段西邊行人路，霧入面",
  },
  witness: {
    id: "witness",
    x: 6.2,
    z: 44,
    label: "牆腳嘅舊爪印（見證）",
    hint: "街道北段東邊行人路，牆腳",
  },
  rewards: {
    clue: { xp: 35, coins: 10 },
    named: { xp: 100, coins: 120 },
    unnamed: { xp: 140, coins: 80 },
  },
} as const satisfies Record<string, unknown> & {
  board: MainlineBPoint;
  ticket: MainlineBPoint;
  announcement: MainlineBPoint;
  witness: MainlineBPoint;
};

export type MainlineBState =
  | "locked" // 第一案未結案
  | "available" // 可接（玩家自己去招領板接）
  | "deferred" // 揀咗唔理住，隨時返去接，唔懲罰
  | "in-progress" // 已接，失物／回聲未齊
  | "ready-to-return" // 兩樣齊，返招領板交還
  | "completed"; // 第一章完成

export interface MainlineBProgress {
  state: MainlineBState;
  accepted: boolean;
  hasLost: boolean;
  hasEcho: boolean;
  returned: boolean;
  /** 已完成子步驟數（失物、回聲、交還），任務卡顯示用 */
  stepsDone: number;
}

/**
 * 事實正規化：清未知／重複 id；補返邏輯上必然成立嘅前置事實
 * （攞到失物必然接咗任務；交還咗必然兩樣齊），壞檔唔會卡死
 * 喺「交還咗但未接」呢啲唔成立嘅狀態。次序跟 MAINLINE_B_FACTS。
 */
export function normalizeMainlineBFacts(value: unknown): MainlineBFact[] {
  const raw = Array.isArray(value) ? value : [];
  const have = new Set<MainlineBFact>(
    raw.filter((f): f is MainlineBFact => typeof f === "string" && FACT_SET.has(f)),
  );
  if (have.has("mb1-returned")) {
    have.add("mb1-accepted");
    have.add("mb1-lost-key");
    have.add("mb1-echo-voice");
  }
  if (have.has("mb1-lost-key") || have.has("mb1-echo-voice")) {
    have.add("mb1-accepted");
  }
  // 第二章：任何 mb2 進度事實都必然第一章已交還；
  // 線索／結尾必然已接第二章；結尾必然三條線索齊。
  const ch2Progress: MainlineBFact[] = [
    "mb2-accepted",
    "mb2-ticket",
    "mb2-announcement",
    "mb2-witness",
    "mb2-named",
    "mb2-unnamed",
  ];
  if (ch2Progress.some((f) => have.has(f)) || have.has("mb2-deferred")) {
    have.add("mb1-returned");
    have.add("mb1-accepted");
    have.add("mb1-lost-key");
    have.add("mb1-echo-voice");
  }
  if (
    have.has("mb2-ticket") ||
    have.has("mb2-announcement") ||
    have.has("mb2-witness") ||
    have.has("mb2-named") ||
    have.has("mb2-unnamed")
  ) {
    have.add("mb2-accepted");
  }
  if (have.has("mb2-named") || have.has("mb2-unnamed")) {
    have.add("mb2-ticket");
    have.add("mb2-announcement");
    have.add("mb2-witness");
  }
  // 寫名／留白二選一唔可以同時成立（壞檔修復：保留寫名，
  // 因為嗰邊有實際寫低嘅字，留白只係冇寫）。
  if (have.has("mb2-named") && have.has("mb2-unnamed")) {
    have.delete("mb2-unnamed");
  }
  return MAINLINE_B_FACTS.filter((f) => have.has(f));
}

/** 寫入一個事實（冪等）：added=false 即係之前已經做過，唔派獎。 */
export function applyMainlineBFact(
  facts: readonly string[],
  fact: MainlineBFact,
): { facts: MainlineBFact[]; added: boolean } {
  const before = normalizeMainlineBFacts(facts);
  if (before.includes(fact)) return { facts: before, added: false };
  return { facts: normalizeMainlineBFacts([...before, fact]), added: true };
}

export function mainlineBProgress(
  facts: readonly string[],
  firstCaseCleared: boolean,
): MainlineBProgress {
  const have = new Set(normalizeMainlineBFacts(facts));
  const accepted = have.has("mb1-accepted");
  const hasLost = have.has("mb1-lost-key");
  const hasEcho = have.has("mb1-echo-voice");
  const returned = have.has("mb1-returned");
  const state: MainlineBState = returned
    ? "completed"
    : !firstCaseCleared
      ? "locked"
      : accepted && hasLost && hasEcho
        ? "ready-to-return"
        : accepted
          ? "in-progress"
          : have.has("mb1-deferred")
            ? "deferred"
            : "available";
  return {
    state,
    accepted,
    hasLost,
    hasEcho,
    returned,
    stepsDone: Number(hasLost) + Number(hasEcho) + Number(returned),
  };
}

/**
 * 單一導航目標：同一時間只指一個位。
 * 未接／可交還 → 招領板；進行中 → 未完成嗰兩點入面近啲嗰點
 * （失物同回聲不分先後，近邊樣先做邊樣）；完成／未開放 → null。
 */
export function mainlineBNextTarget(
  facts: readonly string[],
  firstCaseCleared: boolean,
  playerPos: { x: number; z: number },
): MainlineBPoint | null {
  const p = mainlineBProgress(facts, firstCaseCleared);
  if (p.state === "locked") return null;
  if (p.state === "completed") {
    return mainlineBCh2NextTarget(facts, firstCaseCleared, playerPos);
  }
  if (p.state === "available" || p.state === "deferred" || p.state === "ready-to-return") {
    return MAINLINE_B_CH1.board;
  }
  const remaining: MainlineBPoint[] = [
    ...(p.hasLost ? [] : [MAINLINE_B_CH1.lost]),
    ...(p.hasEcho ? [] : [MAINLINE_B_CH1.echo]),
  ];
  remaining.sort(
    (a, b) =>
      Math.hypot(a.x - playerPos.x, a.z - playerPos.z) -
      Math.hypot(b.x - playerPos.x, b.z - playerPos.z),
  );
  return remaining[0] ?? MAINLINE_B_CH1.board;
}

/** 任務卡／追蹤卡共用嘅下一步講法，唔使兩處各寫一套。 */
export function mainlineBNextStepText(
  facts: readonly string[],
  firstCaseCleared: boolean,
): string {
  const p = mainlineBProgress(facts, firstCaseCleared);
  switch (p.state) {
    case "locked":
      return "完成第一案「彩虹站」之後，失物招領板就會出現呢張啟事。";
    case "available":
      return `去${MAINLINE_B_CH1.board.hint}嘅失物招領板，自己決定接唔接。`;
    case "deferred":
      return "你揀咗唔理住，啟事仲喺招領板上面，隨時返去接都得，唔會消失。";
    case "ready-to-return":
      return "銅鎖匙同回聲都齊晒，返失物招領板交還。";
    case "completed":
      return mainlineBCh2NextStepText(facts, firstCaseCleared);
    case "in-progress": {
      const todo = [
        ...(p.hasLost ? [] : [`搵返銅鎖匙（${MAINLINE_B_CH1.lost.hint}）`]),
        ...(p.hasEcho ? [] : [`聽街口回聲（${MAINLINE_B_CH1.echo.hint}）`]),
      ];
      return `兩樣不分先後：${todo.join("；")}。齊晒先返招領板交還。`;
    }
  }
}

// ============================================================
// 第二章「未寫名嘅失物」
// ============================================================
// 第一章交還之後，招領板多咗一件未寫名嘅失物：一張冇寫
// 站名嘅尾班車票。三條線索（車票／多咗一站嘅廣播／牆腳
// 舊爪印）不分先後，齊晒返招領板二選一：幫佢寫名，定
// 留白等佢自己講。兩邊都完成第二章，獎勵等值唔同味，
// 選擇只記低做事實，唔鎖之後結局方向。

export type MainlineBCh2State =
  | "locked" // 第一章未完成
  | "available"
  | "deferred"
  | "in-progress"
  | "ready-to-decide" // 三條線索齊，返招領板二選一
  | "completed";

export interface MainlineBCh2Progress {
  state: MainlineBCh2State;
  accepted: boolean;
  hasTicket: boolean;
  hasAnnouncement: boolean;
  hasWitness: boolean;
  /** "named" 寫咗名／"unnamed" 留白／null 未揀 */
  ending: "named" | "unnamed" | null;
  cluesDone: number;
}

export function mainlineBCh2Progress(
  facts: readonly string[],
  firstCaseCleared: boolean,
): MainlineBCh2Progress {
  const have = new Set(normalizeMainlineBFacts(facts));
  const ch1Done = have.has("mb1-returned");
  const accepted = have.has("mb2-accepted");
  const hasTicket = have.has("mb2-ticket");
  const hasAnnouncement = have.has("mb2-announcement");
  const hasWitness = have.has("mb2-witness");
  const ending = have.has("mb2-named")
    ? "named"
    : have.has("mb2-unnamed")
      ? "unnamed"
      : null;
  const cluesDone =
    Number(hasTicket) + Number(hasAnnouncement) + Number(hasWitness);
  const state: MainlineBCh2State = ending
    ? "completed"
    : !firstCaseCleared || !ch1Done
      ? "locked"
      : accepted && cluesDone === 3
        ? "ready-to-decide"
        : accepted
          ? "in-progress"
          : have.has("mb2-deferred")
            ? "deferred"
            : "available";
  return {
    state,
    accepted,
    hasTicket,
    hasAnnouncement,
    hasWitness,
    ending,
    cluesDone,
  };
}

/** 而家去到邊一章：第一章未交還 = 1，交還咗 = 2。 */
export function mainlineBCurrentChapter(
  facts: readonly string[],
): 1 | 2 {
  return normalizeMainlineBFacts(facts).includes("mb1-returned") ? 2 : 1;
}

export function mainlineBCh2NextTarget(
  facts: readonly string[],
  firstCaseCleared: boolean,
  playerPos: { x: number; z: number },
): MainlineBPoint | null {
  const p = mainlineBCh2Progress(facts, firstCaseCleared);
  if (p.state === "locked" || p.state === "completed") return null;
  if (
    p.state === "available" ||
    p.state === "deferred" ||
    p.state === "ready-to-decide"
  ) {
    return MAINLINE_B_CH2.board;
  }
  const remaining: MainlineBPoint[] = [
    ...(p.hasTicket ? [] : [MAINLINE_B_CH2.ticket]),
    ...(p.hasAnnouncement ? [] : [MAINLINE_B_CH2.announcement]),
    ...(p.hasWitness ? [] : [MAINLINE_B_CH2.witness]),
  ];
  remaining.sort(
    (a, b) =>
      Math.hypot(a.x - playerPos.x, a.z - playerPos.z) -
      Math.hypot(b.x - playerPos.x, b.z - playerPos.z),
  );
  return remaining[0] ?? MAINLINE_B_CH2.board;
}

export function mainlineBCh2NextStepText(
  facts: readonly string[],
  firstCaseCleared: boolean,
): string {
  const p = mainlineBCh2Progress(facts, firstCaseCleared);
  switch (p.state) {
    case "locked":
      return "完成主線 B 第一章，招領板上面嗰件未寫名嘅失物先會出啟事。";
    case "available":
      return `第一章完成。招領板多咗一張冇寫名嘅啟事，去${MAINLINE_B_CH2.board.hint}自己決定接唔接第二章。`;
    case "deferred":
      return "你揀咗唔理住，未寫名嘅啟事仲喺招領板上面，隨時返去接第二章都得，唔會消失。";
    case "ready-to-decide":
      return "三條線索齊晒：尾班車票、多咗一站嘅廣播、牆腳舊爪印。返招領板，揀幫佢寫名定留白。";
    case "completed":
      return p.ending === "named"
        ? "第二章完成：你幫未寫名嘅失物寫低咗名——「等尾班車嘅人」。嗰晚廣播冇再多一站。"
        : "第二章完成：你留低空白，冇幫佢作名。嗰晚廣播細聲咗，好似等緊自己開口。";
    case "in-progress": {
      const todo = [
        ...(p.hasTicket
          ? []
          : [`搵尾班車票（${MAINLINE_B_CH2.ticket.hint}）`]),
        ...(p.hasAnnouncement
          ? []
          : [`聽多咗一站嘅廣播（${MAINLINE_B_CH2.announcement.hint}）`]),
        ...(p.hasWitness
          ? []
          : [`查牆腳舊爪印（${MAINLINE_B_CH2.witness.hint}）`]),
      ];
      return `三條線索不分先後（${p.cluesDone}/3）：${todo.join("；")}。齊晒先返招領板二選一。`;
    }
  }
}
