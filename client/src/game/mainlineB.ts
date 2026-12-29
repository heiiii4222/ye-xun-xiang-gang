// ============================================================
// 夜巡香港 — 主線 B「失物與回聲」第一至五章
// （v0.9.7／v0.9.9／v0.9.13／v0.12.0／v0.15.0 真相篇）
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
  // 第三章「回聲站」（v0.9.13）：跟三聲回聲順序行勻成條街，
  // 寫名／留白兩條線都有唔同回應；最後敲鑼報站定靜靜陪等，
  // 兩邊都完成、唔鎖結局方向。
  "mb3-deferred",
  "mb3-accepted",
  "mb3-echo-arch",
  "mb3-echo-alley",
  "mb3-echo-terminus",
  "mb3-announced",
  "mb3-waited",
  // 第四章「唔喺地圖上面嘅站」（v0.12.0）：第三章之後，
  // 下一站嘅乘客痕跡出現喺更樓夜市三個檔口；三樣不分先後，
  // 最後送佢上車定留燈等下一班，兩邊都完成、唔鎖結局。
  "mb4-deferred",
  "mb4-accepted",
  "mb4-taste",
  "mb4-lantern",
  "mb4-ticket-stub",
  "mb4-boarded",
  "mb4-stayed",
  // 第五章「真相篇 · 邊個喺度等」（v0.15.0）：第四章之後，
  // 三塊真相碎片散喺舊街、牌坊同海邊燈塔，不分先後，
  // 逐塊回應第二至四章嘅選擇；齊晒返招領板聽完整真相，
  // 二選一寫入檔案定留喺板底，兩邊都完成、唔鎖結局。
  "mb5-deferred",
  "mb5-accepted",
  "mb5-truth-object",
  "mb5-truth-voice",
  "mb5-truth-sea",
  "mb5-recorded",
  "mb5-kept",
  // 第六章「三線並行」（v0.18.0 主線多任務多劇情）：真相講完之後，
  // 街坊／夜市／海邊三條線同時開，每線兩段、線內順序、線間任序交錯，
  // 唔新增區、唔疊收集。海邊線只傾偈，任何潮汐都做得，
  // 潮痕係潮汐岔路加分，唔係主線必做，潮汐唔硬鎖主線。
  // 三線齊返招領板二選一點傳話，獎勵等值、唔代揀結局。
  "mb6-deferred",
  "mb6-accepted",
  "mb6-street-1",
  "mb6-street-2",
  "mb6-market-1",
  "mb6-market-2",
  "mb6-sea-1",
  "mb6-sea-2",
  "mb6-posted",
  "mb6-told",
] as const;

export type MainlineBFact = (typeof MAINLINE_B_FACTS)[number];

const FACT_SET: ReadonlySet<string> = new Set(MAINLINE_B_FACTS);

export interface MainlineBPoint {
  id:
    | "board"
    | "lost"
    | "echo"
    | "ticket"
    | "announcement"
    | "witness"
    | "echo-arch"
    | "echo-alley"
    | "echo-terminus"
    | "market-gate"
    | "trace-taste"
    | "trace-lantern"
    | "trace-ticket-stub"
    | "truth-object"
    | "truth-voice"
    | "truth-sea"
    | "thread-street-1"
    | "thread-street-2"
    | "thread-market-1"
    | "thread-market-2"
    | "thread-sea-1"
    | "thread-sea-2";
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

export interface MainlineBCh3Echo extends MainlineBPoint {
  fact: "mb3-echo-arch" | "mb3-echo-alley" | "mb3-echo-terminus";
  title: string;
  /** 第二章寫咗名嗰條線嘅回應 */
  bodyNamed: string;
  /** 第二章留白嗰條線嘅回應 */
  bodyUnnamed: string;
}

export const MAINLINE_B_CH3 = {
  title: "主線 B · 第三章「回聲站」",
  board: MAINLINE_B_CH1.board,
  // 三聲回聲順序聽：牌坊（北端）→ 城寨巷口以北（中段）→
  // 街道南端霧站（南端），跟住行勻成條街；同一時間只出
  // 下一聲嘅標記，唔會三個位一齊搶注意力。
  echoes: [
    {
      id: "echo-arch",
      fact: "mb3-echo-arch",
      x: -6.2,
      z: 64,
      label: "第一聲回聲 · 牌坊下（主線 B 第三章）",
      hint: "街道北端入口牌坊下面，西邊行人路",
      title: "第一聲回聲 — 牌坊下",
      bodyNamed:
        "牌坊下面冇車，但廣播準時響起，今次叫得出名：「等尾班車嘅人，下一站——」跟住停咗。你寫低嗰個名，第一次俾成條街聽見。廣播冇講落去，好似等你行埋去，先肯講埋個站名。",
      bodyUnnamed:
        "牌坊下面冇車，但廣播準時響起：「下一位乘客，下一站——」跟住停咗，停喺你留低嗰個空格上面。冇名，廣播都冇亂作，淨係等。嗰陣靜，比叫名更清楚：佢知你聽緊。",
    },
    {
      id: "echo-alley",
      fact: "mb3-echo-alley",
      x: -6.2,
      z: -12,
      label: "第二聲回聲 · 城寨巷口以北（主線 B 第三章）",
      hint: "城寨記憶巷口以北嘅西邊行人路",
      title: "第二聲回聲 — 巷口更鑼",
      bodyNamed:
        "巷口傳嚟一下更鑼聲，唔大聲，敲完有人細細聲跟住念：「等尾班車嘅人，行到第二站喇。」牆腳有一排舊爪印，同第二章嗰排一模一樣——前任夜巡貓嗰陣，都係咁一站一站陪佢行。回聲唔係叫人返嚟，係確認條路仲有人記得。",
      bodyUnnamed:
        "巷口傳嚟一下更鑼聲，唔大聲，敲完靜咗三秒——同筆記第一頁寫嘅一樣：聽到有人嗌，唔好即刻應，等三秒。牆腳有一排舊爪印，同第二章嗰排一模一樣。原來唔寫名嗰種等法，前任夜巡貓都試過，仲陪佢行到第二站。",
    },
    {
      id: "echo-terminus",
      fact: "mb3-echo-terminus",
      x: 6.2,
      z: -62,
      label: "第三聲回聲 · 南端霧站（主線 B 第三章）",
      hint: "街道最南端東邊行人路，霧最濃嗰度",
      title: "第三聲回聲 — 南端霧站",
      bodyNamed:
        "霧入面傳嚟車門開閂聲，跟住一把聲第一次講完整句：「叫我嗰陣，我知自己去邊。」站牌喺霧入面亮咗一下，上面寫住你俾佢嘅名，下面個站名仲係化嘅——佢未講完，但已經唔驚俾人叫錯。",
      bodyUnnamed:
        "霧入面傳嚟車門開閂聲，跟住一把聲第一次講完整句：「我未有名字，但我知邊度落車。」站牌喺霧入面亮咗一下，上面個空格冇填，底下多咗一隻細爪印——唔係你嗰隻。佢未講完，但已經敢自己開口。",
    },
  ] as const satisfies readonly MainlineBCh3Echo[],
  rewards: {
    echo: { xp: 45, coins: 15 },
    announced: { xp: 130, coins: 150 },
    waited: { xp: 170, coins: 110 },
  },
} as const;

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
  // 第三章：冇第二章結尾就唔成立——唔可以幫玩家作寫名定
  // 留白，所以成組 mb3 事實清走，返招領板重新接過。
  const ch3Facts: MainlineBFact[] = [
    "mb3-deferred",
    "mb3-accepted",
    "mb3-echo-arch",
    "mb3-echo-alley",
    "mb3-echo-terminus",
    "mb3-announced",
    "mb3-waited",
  ];
  if (!have.has("mb2-named") && !have.has("mb2-unnamed")) {
    for (const f of ch3Facts) have.delete(f);
  } else {
    // 回聲順序鏈：聽到後面嗰聲，必然聽過前面嗰啲同接咗章；
    // 結尾必然三聲齊。敲鑼／陪等二選一唔可以同時成立
    // （壞檔修復：保留敲鑼，因為嗰邊成條街都聽見咗）。
    if (have.has("mb3-echo-terminus") || have.has("mb3-announced") || have.has("mb3-waited")) {
      have.add("mb3-echo-arch");
      have.add("mb3-echo-alley");
      have.add("mb3-echo-terminus");
    }
    if (have.has("mb3-echo-alley")) have.add("mb3-echo-arch");
    if (
      have.has("mb3-echo-arch") ||
      have.has("mb3-echo-alley") ||
      have.has("mb3-echo-terminus") ||
      have.has("mb3-announced") ||
      have.has("mb3-waited")
    ) {
      have.add("mb3-accepted");
    }
    if (have.has("mb3-announced") && have.has("mb3-waited")) {
      have.delete("mb3-waited");
    }
  }
  // 第四章：冇第三章結尾就唔成立——唔可以幫玩家作敲鑼定
  // 陪等，所以成組 mb4 事實清走，返招領板重新接過。
  const ch4Facts: MainlineBFact[] = [
    "mb4-deferred",
    "mb4-accepted",
    "mb4-taste",
    "mb4-lantern",
    "mb4-ticket-stub",
    "mb4-boarded",
    "mb4-stayed",
  ];
  if (!have.has("mb3-announced") && !have.has("mb3-waited")) {
    for (const f of ch4Facts) have.delete(f);
  } else {
    if (
      have.has("mb4-taste") ||
      have.has("mb4-lantern") ||
      have.has("mb4-ticket-stub") ||
      have.has("mb4-boarded") ||
      have.has("mb4-stayed")
    ) {
      have.add("mb4-accepted");
    }
    if (have.has("mb4-boarded") || have.has("mb4-stayed")) {
      have.add("mb4-taste");
      have.add("mb4-lantern");
      have.add("mb4-ticket-stub");
    }
    // 送上車／留燈等下一班唔可以同時成立（壞檔修復：保留
    // 送上車，因為車門開閂成條街都見到，唔可以當冇發生）。
    if (have.has("mb4-boarded") && have.has("mb4-stayed")) {
      have.delete("mb4-stayed");
    }
  }
  // 第五章：冇第四章結尾就唔成立——唔可以幫玩家作送上車
  // 定留燈，所以成組 mb5 事實清走，返招領板重新接過。
  const ch5Facts: MainlineBFact[] = [
    "mb5-deferred",
    "mb5-accepted",
    "mb5-truth-object",
    "mb5-truth-voice",
    "mb5-truth-sea",
    "mb5-recorded",
    "mb5-kept",
  ];
  if (!have.has("mb4-boarded") && !have.has("mb4-stayed")) {
    for (const f of ch5Facts) have.delete(f);
  } else {
    if (
      have.has("mb5-truth-object") ||
      have.has("mb5-truth-voice") ||
      have.has("mb5-truth-sea") ||
      have.has("mb5-recorded") ||
      have.has("mb5-kept")
    ) {
      have.add("mb5-accepted");
    }
    if (have.has("mb5-recorded") || have.has("mb5-kept")) {
      have.add("mb5-truth-object");
      have.add("mb5-truth-voice");
      have.add("mb5-truth-sea");
    }
    // 寫入檔案／留喺板底唔可以同時成立（壞檔修復：保留
    // 寫入檔案，因為檔案寫咗就成條街都知，唔可以當冇寫）。
    if (have.has("mb5-recorded") && have.has("mb5-kept")) {
      have.delete("mb5-kept");
    }
  }
  // 第六章：冇第五章結尾就唔成立——唔可以幫玩家作寫入檔案
  // 定留喺板底，所以成組 mb6 事實清走，返招領板重新接過。
  // 三線並行：每線第二段必然做過第一段；終段必然三線六段齊；
  // 線間唔互相補前置（交錯次序係玩家自由，唔作假進度）。
  const ch6Facts: MainlineBFact[] = [
    "mb6-deferred",
    "mb6-accepted",
    "mb6-street-1",
    "mb6-street-2",
    "mb6-market-1",
    "mb6-market-2",
    "mb6-sea-1",
    "mb6-sea-2",
    "mb6-posted",
    "mb6-told",
  ];
  if (!have.has("mb5-recorded") && !have.has("mb5-kept")) {
    for (const f of ch6Facts) have.delete(f);
  } else {
    if (have.has("mb6-street-2")) have.add("mb6-street-1");
    if (have.has("mb6-market-2")) have.add("mb6-market-1");
    if (have.has("mb6-sea-2")) have.add("mb6-sea-1");
    if (
      have.has("mb6-street-1") ||
      have.has("mb6-market-1") ||
      have.has("mb6-sea-1") ||
      have.has("mb6-posted") ||
      have.has("mb6-told")
    ) {
      have.add("mb6-accepted");
    }
    if (have.has("mb6-posted") || have.has("mb6-told")) {
      have.add("mb6-street-1");
      have.add("mb6-street-2");
      have.add("mb6-market-1");
      have.add("mb6-market-2");
      have.add("mb6-sea-1");
      have.add("mb6-sea-2");
    }
    // 上板公開／逐戶親口講唔可以同時成立（壞檔修復：保留
    // 上板，因為貼咗出嚟成條街都見到，唔可以當冇貼）。
    if (have.has("mb6-posted") && have.has("mb6-told")) {
      have.delete("mb6-told");
    }
  }
  return MAINLINE_B_FACTS.filter((f) => have.has(f));
}

/**
 * 未知主線事實保留（v0.12.1）：形狀似未來章節事實
 * （mb5-…）但呢版未識嘅字串，migrate／寫入新事實嗰陣
 * 原封保留，唔當壞檔清走——唔係嘅話，舊版讀過新版
 * 存檔再寫返，新章節進度會消失到可以重複領獎。
 * 進度推算照樣唔理佢哋（normalize 只認已知事實）。
 * 唔似樣嘅垃圾字串唔保留，照舊清走並報告。
 */
export function unknownMainlineBFacts(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const kept: string[] = [];
  for (const f of value) {
    if (
      typeof f === "string" &&
      !FACT_SET.has(f) &&
      /^mb\d{1,2}-[a-z0-9-]{1,40}$/.test(f) &&
      !kept.includes(f)
    ) {
      kept.push(f);
      if (kept.length >= 64) break;
    }
  }
  return kept;
}

/**
 * 寫入一個事實（冪等）：added=true 先至派獎。
 * added 只喺事實真係新寫入而且正規化後保留到先成立——
 * 二選一揀完再揀另一邊、欠前置章節結尾嗰陣，正規化會
 * 丟棄嗰個事實，added 必須係 false，唔准誤派獎（v0.12.1
 * 測試捉到：之前呢啲情況 added=true 但事實冇留低）。
 * 未知未來事實跟住保留，唔俾寫入動作順手清走。
 */
export function applyMainlineBFact(
  facts: readonly string[],
  fact: MainlineBFact,
): { facts: string[]; added: boolean } {
  const before = normalizeMainlineBFacts(facts);
  const unknown = unknownMainlineBFacts(facts);
  if (before.includes(fact)) return { facts: [...before, ...unknown], added: false };
  // 二選一已經揀咗另一邊：唔准覆寫選擇。正規化修復壞檔嗰陣
  // 會保留寫名／敲鑼／送上車嗰邊，所以揀咗留白／陪等／留燈
  // 之後再寫另一邊，事實會「保留到」兼 added=true——選擇俾人
  // 改咗、獎勵重派（v0.13.1 端到端測試捉到）。寫入前先擋。
  const OPPOSITE_ENDING: Partial<Record<MainlineBFact, MainlineBFact>> = {
    "mb2-named": "mb2-unnamed",
    "mb2-unnamed": "mb2-named",
    "mb3-announced": "mb3-waited",
    "mb3-waited": "mb3-announced",
    "mb4-boarded": "mb4-stayed",
    "mb4-stayed": "mb4-boarded",
    "mb5-recorded": "mb5-kept",
    "mb5-kept": "mb5-recorded",
    "mb6-posted": "mb6-told",
    "mb6-told": "mb6-posted",
  };
  const opposite = OPPOSITE_ENDING[fact];
  if (opposite && before.includes(opposite)) {
    return { facts: [...before, ...unknown], added: false };
  }
  const after = normalizeMainlineBFacts([...before, fact]);
  return { facts: [...after, ...unknown], added: after.includes(fact) };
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
  marketOpen = true,
): MainlineBPoint | null {
  const p = mainlineBProgress(facts, firstCaseCleared);
  if (p.state === "locked") return null;
  if (p.state === "completed") {
    return mainlineBCh2NextTarget(facts, firstCaseCleared, playerPos, marketOpen);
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
  marketOpen = true,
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
      return mainlineBCh2NextStepText(facts, firstCaseCleared, marketOpen);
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

/** 而家去到邊一章：未交還 = 1，交還咗 = 2，二選一逐章推。 */
export function mainlineBCurrentChapter(
  facts: readonly string[],
): 1 | 2 | 3 | 4 | 5 | 6 {
  const have = normalizeMainlineBFacts(facts);
  if (have.includes("mb5-recorded") || have.includes("mb5-kept")) return 6;
  if (have.includes("mb4-boarded") || have.includes("mb4-stayed")) return 5;
  if (have.includes("mb3-announced") || have.includes("mb3-waited")) return 4;
  if (have.includes("mb2-named") || have.includes("mb2-unnamed")) return 3;
  return have.includes("mb1-returned") ? 2 : 1;
}

export function mainlineBCh2NextTarget(
  facts: readonly string[],
  firstCaseCleared: boolean,
  playerPos: { x: number; z: number },
  marketOpen = true,
): MainlineBPoint | null {
  const p = mainlineBCh2Progress(facts, firstCaseCleared);
  if (p.state === "locked") return null;
  if (p.state === "completed") {
    return mainlineBCh3NextTarget(facts, firstCaseCleared, playerPos, marketOpen);
  }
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
  marketOpen = true,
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
      return mainlineBCh3NextStepText(facts, firstCaseCleared, marketOpen);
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

// ============================================================
// 第三章「回聲站」
// ============================================================
// 第二章二選一之後，招領板多咗一個站牌圖案：寫咗名嗰邊，
// 廣播開始叫得出名；留白嗰邊，廣播停喺空格等佢自己講。
// 三聲回聲順序聽（牌坊→巷口→南端霧站），同一時間只指
// 下一聲；齊晒返招領板二選一：敲鑼報站定靜靜陪等。
// 兩邊都完成第三章，獎勵等值唔同味，唔鎖結局方向。

export type MainlineBCh3State =
  | "locked" // 第二章未完成
  | "available"
  | "deferred"
  | "in-progress"
  | "ready-to-decide" // 三聲齊，返招領板二選一
  | "completed";

export interface MainlineBCh3Progress {
  state: MainlineBCh3State;
  accepted: boolean;
  /** 第二章點揀：寫名／留白／未到 */
  ch2Ending: "named" | "unnamed" | null;
  echoesDone: number;
  /** 下一聲回聲（0–2），齊晒或者未接 = null */
  currentEcho: MainlineBCh3Echo | null;
  /** "announced" 敲鑼報站／"waited" 靜靜陪等／null 未揀 */
  ending: "announced" | "waited" | null;
}

export function mainlineBCh3Progress(
  facts: readonly string[],
  firstCaseCleared: boolean,
): MainlineBCh3Progress {
  const have = new Set(normalizeMainlineBFacts(facts));
  const ch2Ending = have.has("mb2-named")
    ? "named"
    : have.has("mb2-unnamed")
      ? "unnamed"
      : null;
  const accepted = have.has("mb3-accepted");
  const echoesDone = MAINLINE_B_CH3.echoes.filter((e) =>
    have.has(e.fact),
  ).length;
  const ending = have.has("mb3-announced")
    ? "announced"
    : have.has("mb3-waited")
      ? "waited"
      : null;
  const state: MainlineBCh3State = ending
    ? "completed"
    : !firstCaseCleared || !ch2Ending
      ? "locked"
      : accepted && echoesDone === 3
        ? "ready-to-decide"
        : accepted
          ? "in-progress"
          : have.has("mb3-deferred")
            ? "deferred"
            : "available";
  return {
    state,
    accepted,
    ch2Ending,
    echoesDone,
    currentEcho:
      state === "in-progress"
        ? (MAINLINE_B_CH3.echoes[echoesDone] ?? null)
        : null,
    ending,
  };
}

export function mainlineBCh3NextTarget(
  facts: readonly string[],
  firstCaseCleared: boolean,
  playerPos: { x: number; z: number },
  marketOpen = true,
): MainlineBPoint | null {
  const p = mainlineBCh3Progress(facts, firstCaseCleared);
  if (p.state === "locked") return null;
  if (p.state === "completed") {
    return mainlineBCh4NextTarget(facts, firstCaseCleared, playerPos, marketOpen);
  }
  if (p.state === "in-progress" && p.currentEcho) return p.currentEcho;
  return MAINLINE_B_CH3.board;
}

export function mainlineBCh3NextStepText(
  facts: readonly string[],
  firstCaseCleared: boolean,
  marketOpen = true,
): string {
  const p = mainlineBCh3Progress(facts, firstCaseCleared);
  switch (p.state) {
    case "locked":
      return "完成主線 B 第二章，招領板上面先會出現回聲站嘅站牌。";
    case "available":
      return p.ch2Ending === "named"
        ? "第二章完成。招領板多咗一個站牌圖案，廣播開始叫得出「等尾班車嘅人」——去招領板自己決定接唔接第三章。"
        : "第二章完成。招領板多咗一個站牌圖案，廣播停喺空格上面等佢自己講——去招領板自己決定接唔接第三章。";
    case "deferred":
      return "你揀咗唔理住，站牌圖案仲喺招領板上面，隨時返去接第三章都得，唔會消失。";
    case "ready-to-decide":
      return "三聲回聲齊晒：牌坊、巷口、南端霧站。返招領板，揀敲鑼報站定靜靜陪等。";
    case "completed":
      return mainlineBCh4NextStepText(facts, firstCaseCleared, marketOpen);
    case "in-progress": {
      const echo = p.currentEcho;
      return echo
        ? `跟回聲順序行（${p.echoesDone}/3）：下一聲喺${echo.hint}。唔好追尾燈，聽完一聲先去下一聲。`
        : "三聲回聲齊晒，返招領板二選一。";
    }
  }
}

// ============================================================
// 第四章「唔喺地圖上面嘅站」
// ============================================================
// 第三章之後，板底嗰句唔再係伏筆：下一站嘅乘客痕跡出現
// 喺更樓夜市——魚蛋珍記得嘅口味、燈籠輝冇站名嘅燈、
// 舊物伯今晚日期嘅票尾。三樣不分先後，齊晒返招領板
// 二選一：送佢上車，定留一盞燈等下一班。兩邊都完成，
// 獎勵等值唔同味，唔鎖之後結局方向。夜市未開檔嗰陣
// 可以先接章，導航會指去巷口並講明要先點著更樓燈。
// 三樣痕跡唔另開街道標記，直接用夜市檔口互動，檔主
// 親口講，唔同檔口標記搶掣；座標同檔口標記一致。

export interface MainlineBCh4Trace extends MainlineBPoint {
  fact: "mb4-taste" | "mb4-lantern" | "mb4-ticket-stub";
  stallId: string;
  keeper: string;
  title: string;
  actionLabel: string;
  body: string;
  namedLine: string;
  unnamedLine: string;
  announcedLine: string;
  waitedLine: string;
}

export const MAINLINE_B_CH4 = {
  title: "主線 B · 第四章「唔喺地圖上面嘅站」",
  board: MAINLINE_B_CH1.board,
  marketGate: {
    id: "market-gate",
    x: -6.2,
    z: 76,
    label: "更樓夜市巷口（先點著更樓燈開檔）",
    hint: "牌坊以北更樓橫巷口",
  },
  traces: [
    {
      id: "trace-taste",
      fact: "mb4-taste",
      stallId: "stall-fishball",
      keeper: "魚蛋珍",
      x: -7.6,
      z: 86,
      label: "乘客痕跡 · 魚蛋珍記得嘅口味（主線 B 第四章）",
      hint: "更樓夜市咖喱魚蛋檔",
      title: "乘客痕跡 — 唔辣嗰串",
      actionLabel: "問魚蛋珍：邊個客每晚都叫唔辣嗰串？",
      body: "魚蛋珍揭開爐邊一隻細碟，入面有一串冇辣汁嘅魚蛋，仲暖住。「每晚收檔前，都有個客企喺檔口出面，叫一串唔辣嘅，俾足錢，唔拎走。佢話上車之前食唔落，落車先返嚟食。幾十年喇，我阿媽嗰陣已經留。」碟邊壓住一張手寫字條：「唔好追尾燈，記低口味，佢會返嚟。」",
      namedLine: "阿珍望住字條笑：「你幫佢寫咗名之後，佢第一次講多句：『等尾班車嘅人，今晚想食唔辣。』原來有名字，連口味都叫得返。」",
      unnamedLine: "阿珍冇問個客叫乜名，淨係將細碟推近少少：「你留白嗰陣做得啱。唔知佢叫乜，都可以記得佢唔食辣。記得一個人，唔一定要先有名字。」",
      announcedLine: "你敲鑼報站嗰晚，阿珍話成條巷都聽到，嗰串魚蛋第一次俾人拎起，又輕輕放返低，好似乘客企喺度聽完成句先走。",
      waitedLine: "你靜靜陪等嗰晚，阿珍話檔口冇乜客，但細碟旁邊多咗一隻細爪印，唔係你嗰隻。有人陪佢等，佢就唔急住上車。",
    },
    {
      id: "trace-lantern",
      fact: "mb4-lantern",
      stallId: "stall-lantern",
      keeper: "燈籠輝",
      x: -7.6,
      z: 98,
      label: "乘客痕跡 · 燈籠輝嗰盞冇站名嘅燈（主線 B 第四章）",
      hint: "更樓夜市紙燈籠檔",
      title: "乘客痕跡 — 冇站名嘅燈",
      actionLabel: "問燈籠輝：點解有盞燈冇寫站名都會自己亮？",
      body: "燈籠輝由檔口最入面拎出一盞細紙燈籠，燈面冇字，入面冇燭，但你行近嗰陣，暖光自己亮起；你望實佢，光又慢慢收細。「呢盞燈唔照路，照等車嘅人。邊個企喺度等得耐，佢就亮俾邊個睇。唔使寫站名，識等嘅人自然知邊度落車。」燈底有一排舊爪印，同招領板下面嗰排一模一樣。",
      namedLine: "燈面上慢慢浮出幾個字，又化返開：「等尾班車嘅人」。燈籠輝點頭：「你寫低個名，盞燈認得佢喇。不過站名嗰格，仲係要佢自己填。」",
      unnamedLine: "燈面始終冇字，但光比平時穩。燈籠輝講：「你留白，盞燈就唔亂寫。冇名字都照得住一個人，呢種光最難得。」",
      announcedLine: "你敲鑼嗰晚，成排夜市燈籠跟住亮，唯獨呢盞遲咗三秒，好似等你報完站，先肯認呢一站有人。",
      waitedLine: "你陪等嗰晚，燈籠輝話呢盞燈亮足成晚都冇熄。唔出聲陪住，原來都係一種報站。",
    },
    {
      id: "trace-ticket-stub",
      fact: "mb4-ticket-stub",
      stallId: "stall-oldthings",
      keeper: "舊物伯",
      x: 7.6,
      z: 104,
      label: "乘客痕跡 · 舊物伯嗰張今晚日期嘅票尾（主線 B 第四章）",
      hint: "更樓夜市舊物檔",
      title: "乘客痕跡 — 今晚日期嘅票尾",
      actionLabel: "問舊物伯：點解舊票尾會變成今晚日期？",
      body: "舊物伯打開鐵盒，入面唔係之前嗰張舊車票，而係一張票尾。日期嗰格寫住今晚，目的地嗰格仍然空白，票背有一行新字：「下一站唔喺地圖上面，喺有人記得我嘅地方。」舊物伯推一推眼鏡：「我賣咗幾十年舊物，第一次見舊票自己更新日期。黑貓，佢唔係等主人返嚟認，佢係等一個人陪佢決定去邊。」",
      namedLine: "票尾乘客嗰格，慢慢浮出「等尾班車嘅人」。舊物伯笑：「有名字，張票就唔再係失物，係一張真係用得嘅票。」",
      unnamedLine: "乘客嗰格仍然空白，但票尾冇再褪色。舊物伯講：「冇名字都上到車。邊個話一定要寫低先算存在？」",
      announcedLine: "你敲鑼報站之後，票尾多咗一個細細嘅站戳，好似成條街都承認：呢一站，真係存在。",
      waitedLine: "你靜靜陪等之後，票尾邊緣多咗一隻細爪印。舊物伯話，嗰個唔係印章，係有人陪行嘅證據。",
    },
  ] as const satisfies readonly MainlineBCh4Trace[],
  rewards: {
    trace: { xp: 55, coins: 20 },
    boarded: { xp: 150, coins: 190 },
    stayed: { xp: 190, coins: 150 },
  },
} as const satisfies Record<string, unknown> & {
  board: MainlineBPoint;
  marketGate: MainlineBPoint;
};

export type MainlineBCh4State =
  | "locked"
  | "available"
  | "deferred"
  | "in-progress"
  | "ready-to-decide"
  | "completed";

export interface MainlineBCh4Progress {
  state: MainlineBCh4State;
  accepted: boolean;
  ch2Ending: "named" | "unnamed" | null;
  ch3Ending: "announced" | "waited" | null;
  tracesDone: number;
  remainingTraces: MainlineBCh4Trace[];
  ending: "boarded" | "stayed" | null;
}

export function mainlineBCh4Progress(
  facts: readonly string[],
  firstCaseCleared: boolean,
): MainlineBCh4Progress {
  const have = new Set(normalizeMainlineBFacts(facts));
  const ch2Ending = have.has("mb2-named")
    ? "named"
    : have.has("mb2-unnamed")
      ? "unnamed"
      : null;
  const ch3Ending = have.has("mb3-announced")
    ? "announced"
    : have.has("mb3-waited")
      ? "waited"
      : null;
  const accepted = have.has("mb4-accepted");
  const remainingTraces = MAINLINE_B_CH4.traces.filter(
    (trace) => !have.has(trace.fact),
  );
  const tracesDone = MAINLINE_B_CH4.traces.length - remainingTraces.length;
  const ending = have.has("mb4-boarded")
    ? "boarded"
    : have.has("mb4-stayed")
      ? "stayed"
      : null;
  const state: MainlineBCh4State = ending
    ? "completed"
    : !firstCaseCleared || !ch3Ending
      ? "locked"
      : accepted && tracesDone === MAINLINE_B_CH4.traces.length
        ? "ready-to-decide"
        : accepted
          ? "in-progress"
          : have.has("mb4-deferred")
            ? "deferred"
            : "available";
  return {
    state,
    accepted,
    ch2Ending,
    ch3Ending,
    tracesDone,
    remainingTraces: [...remainingTraces],
    ending,
  };
}

export function mainlineBCh4NextTarget(
  facts: readonly string[],
  firstCaseCleared: boolean,
  playerPos: { x: number; z: number },
  marketOpen = true,
): MainlineBPoint | null {
  const p = mainlineBCh4Progress(facts, firstCaseCleared);
  if (p.state === "locked") return null;
  if (p.state === "completed") {
    return mainlineBCh5NextTarget(facts, firstCaseCleared, playerPos);
  }
  if (p.state === "in-progress") {
    if (!marketOpen) return MAINLINE_B_CH4.marketGate;
    const remaining = [...p.remainingTraces].sort(
      (a, b) =>
        Math.hypot(a.x - playerPos.x, a.z - playerPos.z) -
        Math.hypot(b.x - playerPos.x, b.z - playerPos.z),
    );
    return remaining[0] ?? MAINLINE_B_CH4.board;
  }
  return MAINLINE_B_CH4.board;
}

export function mainlineBCh4NextStepText(
  facts: readonly string[],
  firstCaseCleared: boolean,
  marketOpen = true,
): string {
  const p = mainlineBCh4Progress(facts, firstCaseCleared);
  switch (p.state) {
    case "locked":
      return "完成主線 B 第三章，招領板底嗰句「下一站，唔喺地圖上面」先會變成真嘅站。";
    case "available":
      return marketOpen
        ? "第三章完成。招領板底多咗一張今晚日期嘅票尾，目的地仍然空白——去招領板自己決定接唔接第四章，乘客痕跡喺更樓夜市三個檔口。"
        : "第三章完成。招領板底多咗一張今晚日期嘅票尾；第四章可以先接，但乘客痕跡喺更樓夜市，要先做更樓橫巷連鎖點著更樓燈開檔。";
    case "deferred":
      return "你揀咗唔理住，今晚日期嘅票尾仲壓喺招領板底，隨時返去接第四章都得，唔會消失。";
    case "ready-to-decide":
      return "三樣乘客痕跡齊晒：唔辣嗰串、冇站名嘅燈、今晚日期嘅票尾。返招領板，揀送佢上車定留燈等下一班。";
    case "completed":
      return mainlineBCh5NextStepText(facts, firstCaseCleared);
    case "in-progress": {
      if (!marketOpen) {
        return "第四章已接，但更樓夜市未開檔：先做更樓橫巷連鎖三段點著更樓燈，魚蛋珍、燈籠輝同舊物伯先會開檔講乘客痕跡。";
      }
      const todo = p.remainingTraces.map(
        (trace) => `${trace.title.replace("乘客痕跡 — ", "")}（${trace.hint}，問${trace.keeper}）`,
      );
      return `三樣乘客痕跡不分先後（${p.tracesDone}/3）：${todo.join("；")}。齊晒先返招領板二選一。`;
    }
  }
}

// ============================================================
// 第五章「真相篇 · 邊個喺度等」
// ============================================================
// 第四章之後，招領板背面多咗一行字：「真相唔喺板上面，
// 喺你行過嘅地方。」三塊真相碎片不分先後：物（排水渠邊
// 鎖匙痕）、聲（牌坊下廣播全句）、海（燈塔前潮鐘邊嘅
// 守夜簿頁），逐塊回應第二至四章嘅選擇。齊晒返招領板，
// 乘客第一次講完整真相，再二選一：寫入傳聞檔案，定
// 留喺板底只俾等緊嘅人睇。兩邊獎勵等值，唔鎖結局——
// 真相講完，邊個留低、邊個上車，仍然未定。

export interface MainlineBCh5Fragment extends MainlineBPoint {
  fact: "mb5-truth-object" | "mb5-truth-voice" | "mb5-truth-sea";
  title: string;
  body: string;
  /** 回應之前選擇嘅一句（物→第二章、聲→第三章、海→第四章） */
  choiceLineA: string;
  choiceLineB: string;
}

export const MAINLINE_B_CH5 = {
  title: "主線 B · 第五章「真相篇 · 邊個喺度等」",
  board: MAINLINE_B_CH1.board,
  fragments: [
    {
      id: "truth-object",
      fact: "mb5-truth-object",
      x: -6,
      z: -16,
      label: "真相碎片 · 物：排水渠邊嘅鎖匙痕（主線 B 第五章）",
      hint: "城寨記憶巷口以北嘅西邊行人路，排水渠邊",
      title: "真相碎片 — 物：鎖匙開邊度",
      body: "排水渠邊，銅鎖匙跌過嗰個位，濕葉下面壓住一張褪色嘅招領登記卡。卡上面三行字，同一隻爪寫嘅：「遺失銅鎖匙一把。」「遺失名字一個，未寫。」「遺失乘客一名，唔食辣。」三行下面，日期全部係同一晚。你終於明：失物、未寫名嘅失物、乘客，從來唔係三件嘢，係同一晚俾人拆開留低嘅三部分——物、名、同一個等緊嘅人。",
      choiceLineA: "登記卡第二行旁邊，慢慢浮出你寫低嗰個名：「等尾班車嘅人」。原來你寫名嗰陣，唔係幫一件失物起名，係幫一個人搵返稱呼。",
      choiceLineB: "登記卡第二行仍然空白，但空白下面多咗你嘅爪印。原來你留白嗰陣，唔係乜都冇做，係俾佢留返自己講嘅機會。",
    },
    {
      id: "truth-voice",
      fact: "mb5-truth-voice",
      x: -6.2,
      z: 64,
      label: "真相碎片 · 聲：牌坊下廣播全句（主線 B 第五章）",
      hint: "街道北端入口牌坊下面，西邊行人路",
      title: "真相碎片 — 聲：廣播講完整句",
      body: "牌坊下面，廣播今次冇停。把聲由頭講到尾：「下一站，唔喺地圖上面。落車嘅乘客，唔好追尾燈。有人記得你唔食辣，有人留咗盞燈，有人陪你等到車門開閂——你唔係失物，你係俾成條街記住嘅人。」廣播完，牌坊底多咗一排舊爪印，同你嘅爪印並排。前任夜巡貓嗰陣，都企喺呢度聽過同一句，聽完先寫低筆記第一頁：聽到有人嗌，唔好即刻應，等三秒。",
      choiceLineA: "你敲鑼報站嗰晚，成條街都聽見咗。廣播今次講得咁完整，係因為呢一站已經俾人承認咗，唔使再細細聲講。",
      choiceLineB: "你靜靜陪等嗰晚，冇人敲鑼。廣播今次講得咁完整，係因為有人肯企定聽完——唔出聲嘅陪等，一樣俾佢講得完。",
    },
    {
      id: "truth-sea",
      fact: "mb5-truth-sea",
      x: 3.4,
      z: 171,
      label: "真相碎片 · 海：潮鐘邊嘅守夜簿頁（主線 B 第五章）",
      hint: "海邊夜話長廊北端，燈塔前潮鐘旁邊",
      title: "真相碎片 — 海：邊個等邊個",
      body: "潮鐘柱腳壓住一頁守夜簿，唔係阿潮嘅字跡，係一隻爪一筆一劃寫嘅：「我等唔到主人返嚟，就將『等』留低。鎖匙留俾街，廣播留俾站，乘客留俾下一隻黑貓。等佢學識俾人等，乘客就會自己講真相。——前任夜巡」海面嗰句重播嘅說話今次接得埋：「船返嚟未——返嚟喇。」原來乘客等嘅唔係車，唔係船，係等一隻驚冇人等佢嘅黑貓，學識企定俾成條街等。",
      choiceLineA: "你送佢上車嗰晚，守夜簿頁邊多咗一行新字：「佢上咗車，但真相留低俾你。下一站，有人等緊你——嗰個人，係你自己。」",
      choiceLineB: "你留燈等下一班嗰晚，守夜簿頁邊多咗一行新字：「佢未上車，真相陪佢等埋你。唔急，下一班都有人陪——包括你。」",
    },
  ] as const satisfies readonly MainlineBCh5Fragment[],
  /** 齊晒三塊碎片返招領板，乘客講嘅完整真相（選擇之前讀）。 */
  truthText:
    "招領板背面嗰行字亮起，乘客把聲第一次唔經廣播、唔經回聲，直接喺你耳邊講完整：「我係前任夜巡貓留低嘅『等』。佢嗰晚等唔到主人，就將等拆開：鎖匙俾街記住，廣播俾站記住，我俾下一隻黑貓記住。你逐樣執返，唔係查案，係學識俾人等——魚蛋珍記得你口味，燈籠輝留盞燈俾你，阿昌斟定奶茶等你返嚟。真相就係咁：夜巡唔係一隻貓守成條街，係成條街互相等。邊個留低、邊個上車，我未決定，你都唔使而家決定。」",
  rewards: {
    fragment: { xp: 65, coins: 25 },
    recorded: { xp: 170, coins: 230 },
    kept: { xp: 230, coins: 170 },
  },
} as const satisfies Record<string, unknown> & {
  board: MainlineBPoint;
};

export type MainlineBCh5State =
  | "locked"
  | "available"
  | "deferred"
  | "in-progress"
  | "ready-to-decide"
  | "completed";

export interface MainlineBCh5Progress {
  state: MainlineBCh5State;
  accepted: boolean;
  ch2Ending: "named" | "unnamed" | null;
  ch3Ending: "announced" | "waited" | null;
  ch4Ending: "boarded" | "stayed" | null;
  fragmentsDone: number;
  remainingFragments: MainlineBCh5Fragment[];
  ending: "recorded" | "kept" | null;
}

export function mainlineBCh5Progress(
  facts: readonly string[],
  firstCaseCleared: boolean,
): MainlineBCh5Progress {
  const have = new Set(normalizeMainlineBFacts(facts));
  const ch2Ending = have.has("mb2-named")
    ? "named"
    : have.has("mb2-unnamed")
      ? "unnamed"
      : null;
  const ch3Ending = have.has("mb3-announced")
    ? "announced"
    : have.has("mb3-waited")
      ? "waited"
      : null;
  const ch4Ending = have.has("mb4-boarded")
    ? "boarded"
    : have.has("mb4-stayed")
      ? "stayed"
      : null;
  const accepted = have.has("mb5-accepted");
  const remainingFragments = MAINLINE_B_CH5.fragments.filter(
    (fragment) => !have.has(fragment.fact),
  );
  const fragmentsDone =
    MAINLINE_B_CH5.fragments.length - remainingFragments.length;
  const ending = have.has("mb5-recorded")
    ? "recorded"
    : have.has("mb5-kept")
      ? "kept"
      : null;
  const state: MainlineBCh5State = ending
    ? "completed"
    : !firstCaseCleared || !ch4Ending
      ? "locked"
      : accepted && fragmentsDone === MAINLINE_B_CH5.fragments.length
        ? "ready-to-decide"
        : accepted
          ? "in-progress"
          : have.has("mb5-deferred")
            ? "deferred"
            : "available";
  return {
    state,
    accepted,
    ch2Ending,
    ch3Ending,
    ch4Ending,
    fragmentsDone,
    remainingFragments: [...remainingFragments],
    ending,
  };
}

/** 碎片回應邊個之前選擇：物→寫名／留白、聲→敲鑼／陪等、海→上車／留燈。 */
export function mainlineBCh5FragmentLine(
  fragment: MainlineBCh5Fragment,
  progress: MainlineBCh5Progress,
): string {
  switch (fragment.fact) {
    case "mb5-truth-object":
      return progress.ch2Ending === "named"
        ? fragment.choiceLineA
        : fragment.choiceLineB;
    case "mb5-truth-voice":
      return progress.ch3Ending === "announced"
        ? fragment.choiceLineA
        : fragment.choiceLineB;
    case "mb5-truth-sea":
      return progress.ch4Ending === "boarded"
        ? fragment.choiceLineA
        : fragment.choiceLineB;
  }
}

export function mainlineBCh5NextTarget(
  facts: readonly string[],
  firstCaseCleared: boolean,
  playerPos: { x: number; z: number },
): MainlineBPoint | null {
  const p = mainlineBCh5Progress(facts, firstCaseCleared);
  if (p.state === "locked") return null;
  if (p.state === "completed") {
    return mainlineBCh6NextTarget(facts, firstCaseCleared, playerPos);
  }
  if (p.state === "in-progress") {
    const remaining = [...p.remainingFragments].sort(
      (a, b) =>
        Math.hypot(a.x - playerPos.x, a.z - playerPos.z) -
        Math.hypot(b.x - playerPos.x, b.z - playerPos.z),
    );
    return remaining[0] ?? MAINLINE_B_CH5.board;
  }
  return MAINLINE_B_CH5.board;
}

export function mainlineBCh5NextStepText(
  facts: readonly string[],
  firstCaseCleared: boolean,
): string {
  const p = mainlineBCh5Progress(facts, firstCaseCleared);
  switch (p.state) {
    case "locked":
      return "完成主線 B 第四章，招領板背面先會出現真相篇嗰行字。";
    case "available":
      return "第四章完成。招領板背面多咗一行字：「真相唔喺板上面，喺你行過嘅地方。」去招領板自己決定接唔接第五章真相篇。";
    case "deferred":
      return "你揀咗唔理住，真相篇嗰行字仲喺招領板背面，隨時返去接第五章都得，唔會消失。";
    case "ready-to-decide":
      return "三塊真相碎片齊晒：物、聲、海。返招領板聽乘客講完整真相，再揀寫入檔案定留喺板底。";
    case "completed":
      return mainlineBCh6NextStepText(facts, firstCaseCleared);
    case "in-progress": {
      const todo = p.remainingFragments.map(
        (fragment) =>
          `${fragment.title.replace("真相碎片 — ", "")}（${fragment.hint}）`,
      );
      return `三塊真相碎片不分先後（${p.fragmentsDone}/3）：${todo.join("；")}。齊晒先返招領板聽完整真相。`;
    }
  }
}

// ============================================================
// 第六章「三線並行」（v0.18.0 主線多任務多劇情）
// ============================================================
// 真相講完，唔係即刻揀結局：街坊、夜市、海邊三邊同時有
// 回應要傳。接章之後三條線一齊開，每線兩段（線內順序），
// 線間任序交錯——做完街坊第一段，可以轉去海邊，再返夜市，
// 進度逐線獨立記，邊條線都唔卡另一條。全部用現有地點同
// 街坊，唔新增區、唔疊收集；海邊線只傾偈，任何潮汐都做得，
// 潮痕係潮汐岔路嘅加分，唔係主線必做，潮汐唔硬鎖主線。
// 三線齊返招領板二選一點傳話，獎勵等值，唔代揀結局。

export type MainlineBCh6ThreadId = "street" | "market" | "sea";

export interface MainlineBCh6Step extends MainlineBPoint {
  fact:
    | "mb6-street-1"
    | "mb6-street-2"
    | "mb6-market-1"
    | "mb6-market-2"
    | "mb6-sea-1"
    | "mb6-sea-2";
  thread: MainlineBCh6ThreadId;
  /** 線內第幾段（1 先、2 後） */
  stage: 1 | 2;
  title: string;
  body: string;
}

export interface MainlineBCh6Thread {
  id: MainlineBCh6ThreadId;
  name: string;
  steps: readonly [MainlineBCh6Step, MainlineBCh6Step];
}

export const MAINLINE_B_CH6 = {
  title: "主線 B · 第六章「三線並行」",
  board: MAINLINE_B_CH1.board,
  threads: [
    {
      id: "street",
      name: "街坊線「一碗奶茶嘅名單」",
      steps: [
        {
          id: "thread-street-1",
          fact: "mb6-street-1",
          thread: "street",
          stage: 1,
          x: 6.2,
          z: 14,
          label: "街坊線（一）：茶餐廳門口阿昌嘅名單（主線 B 第六章）",
          hint: "深夜茶餐廳門口南邊行人路，搵阿昌",
          title: "街坊線（一）— 阿昌嘅名單",
          body: "阿昌將一張奶茶單推俾你，單背寫滿街坊嘅字：「真相講完之後，個個都話有句說話想同乘客講，又個個都驚自己嗰句唔夠重要。黑貓，你幫我逐個聽，唔好揀邊句先——邊個等邊個，唔係排隊，係圍埋一枱。」名單第一行係阿昌自己：「奶茶斟定，返嚟飲。」",
        },
        {
          id: "thread-street-2",
          fact: "mb6-street-2",
          thread: "street",
          stage: 2,
          x: -6.2,
          z: 4,
          label: "街坊線（二）：陳婆婆嘅舊地名牌（主線 B 第六章）",
          hint: "街道中段西邊行人路，陳婆婆留低嘅舊地名牌",
          title: "街坊線（二）— 舊地名嗰一站",
          body: "舊地名牌下面壓住陳婆婆嘅字：「以前呢度唔叫而家個名，叫『等船巷』。站名唔喺地圖上面，係因為地圖改過名，街坊冇改口。」你忽然明：乘客落車嗰站唔係消失咗，係俾新地圖漏咗。名單上面，婆婆嗰句係：「行慢啲，婆婆陪你行。」",
        },
      ],
    },
    {
      id: "market",
      name: "夜市線「四檔一張枱」",
      steps: [
        {
          id: "thread-market-1",
          fact: "mb6-market-1",
          thread: "market",
          stage: 1,
          x: 0,
          z: 90,
          label: "夜市線（一）：夜市中央四檔意見（主線 B 第六章）",
          hint: "更樓夜市中央燈串下面，魚蛋珍同糖水嬸等緊你",
          title: "夜市線（一）— 四檔想擺一張枱",
          body: "魚蛋珍同糖水嬸企喺夜市中央，拗緊一張細枱擺邊度好。阿珍話擺巷口，客一入嚟就見到有人等；糖水嬸話擺最入面，坐低嘅人先唔俾人催。兩邊都啱，兩邊都唔肯讓。阿珍望住你：「黑貓，你話事——唔係揀邊檔贏，係揀張枱點樣等客。」",
        },
        {
          id: "thread-market-2",
          fact: "mb6-market-2",
          thread: "market",
          stage: 2,
          x: 0,
          z: 100,
          label: "夜市線（二）：等客枱上面盞燈（主線 B 第六章）",
          hint: "更樓夜市中央，燈籠輝同舊物伯嗰邊",
          title: "夜市線（二）— 枱上面留一盞燈",
          body: "燈籠輝拎住一盞冇字嘅細燈，舊物伯拎住一張冇日期嘅票尾，兩個一齊企喺中央：「枱擺中央啦，四檔都望到。燈唔寫名，票唔寫日期——邊個坐低，邊個就係今晚嘅客，唔使交代去邊。」等客枱就咁定咗：唔催客走，唔問客嚟歷，淨係留位。",
        },
      ],
    },
    {
      id: "sea",
      name: "海邊線「潮汐以外嘅約定」",
      steps: [
        {
          id: "thread-sea-1",
          fact: "mb6-sea-1",
          thread: "sea",
          stage: 1,
          x: 0,
          z: 136,
          label: "海邊線（一）：長廊中央潮汐婆婆（主線 B 第六章，任何潮汐）",
          hint: "海邊夜話長廊中央，潮汐婆婆等緊你（唔使等潮、唔使查潮痕）",
          title: "海邊線（一）— 唔使等潮先應",
          body: "潮汐婆婆坐喺長廊中央補網，望都唔望潮汐芯片：「黑貓，主線嘅事唔好俾潮水排更。潮痕係俾鍾意行兩條路嘅人加分，唔係入場券。你而家嚟到，我而家就講：海等船，等嘅唔係潮返，係有人應。邊個潮嚟，邊個潮應，都算數。」",
        },
        {
          id: "thread-sea-2",
          fact: "mb6-sea-2",
          thread: "sea",
          stage: 2,
          x: 0,
          z: 160,
          label: "海邊線（二）：長廊北段阿潮嘅新一頁（主線 B 第六章，任何潮汐）",
          hint: "海邊夜話長廊北段，阿潮等緊你（唔使等潮、唔使查潮痕）",
          title: "海邊線（二）— 簿入面新一頁",
          body: "阿潮打開守夜簿新一頁，標題唔寫日期，寫住：「任何潮汐都應得。」佢逐行寫低街坊、夜市同海邊嘅約定，最後留一行空：「乘客嗰行，等佢自己填。」燈塔光掃過長廊嗰陣，海面冇重播問題，淨係輕輕應咗一聲——唔係答案，係約定。",
        },
      ],
    },
  ] as const satisfies readonly MainlineBCh6Thread[],
  rewards: {
    step: { xp: 70, coins: 30 },
    posted: { xp: 190, coins: 210 },
    told: { xp: 210, coins: 190 },
  },
} as const satisfies Record<string, unknown> & {
  board: MainlineBPoint;
  threads: readonly MainlineBCh6Thread[];
};

export type MainlineBCh6State =
  | "locked"
  | "available"
  | "deferred"
  | "in-progress"
  | "ready-to-decide"
  | "completed";

export interface MainlineBCh6ThreadProgress {
  id: MainlineBCh6ThreadId;
  name: string;
  stepsDone: 0 | 1 | 2;
  completed: boolean;
  nextStep: MainlineBCh6Step | null;
}

export interface MainlineBCh6Progress {
  state: MainlineBCh6State;
  accepted: boolean;
  ch5Ending: "recorded" | "kept" | null;
  threads: MainlineBCh6ThreadProgress[];
  stepsDone: number;
  threadsDone: number;
  availableSteps: MainlineBCh6Step[];
  ending: "posted" | "told" | null;
}

export function mainlineBCh6Progress(
  facts: readonly string[],
  firstCaseCleared: boolean,
): MainlineBCh6Progress {
  const have = new Set(normalizeMainlineBFacts(facts));
  const ch5Ending = have.has("mb5-recorded")
    ? "recorded"
    : have.has("mb5-kept")
      ? "kept"
      : null;
  const accepted = have.has("mb6-accepted");
  const ending = have.has("mb6-posted")
    ? "posted"
    : have.has("mb6-told")
      ? "told"
      : null;
  const threads: MainlineBCh6ThreadProgress[] = MAINLINE_B_CH6.threads.map(
    (thread) => {
      const stepsDone = thread.steps.filter((step) =>
        have.has(step.fact),
      ).length as 0 | 1 | 2;
      return {
        id: thread.id,
        name: thread.name,
        stepsDone,
        completed: stepsDone === 2,
        nextStep:
          accepted && !ending && stepsDone < 2
            ? (thread.steps[stepsDone as 0 | 1] ?? null)
            : null,
      };
    },
  );
  const stepsDone = threads.reduce((sum, t) => sum + t.stepsDone, 0);
  const threadsDone = threads.filter((t) => t.completed).length;
  const state: MainlineBCh6State = ending
    ? "completed"
    : !firstCaseCleared || !ch5Ending
      ? "locked"
      : accepted && stepsDone === 6
        ? "ready-to-decide"
        : accepted
          ? "in-progress"
          : have.has("mb6-deferred")
            ? "deferred"
            : "available";
  return {
    state,
    accepted,
    ch5Ending,
    threads,
    stepsDone,
    threadsDone,
    availableSteps: threads
      .map((t) => t.nextStep)
      .filter((step): step is MainlineBCh6Step => step !== null),
    ending,
  };
}

export function mainlineBCh6StepLine(
  step: MainlineBCh6Step,
  progressBefore: MainlineBCh6Progress,
): string {
  const others = progressBefore.threads.filter((t) => t.id !== step.thread);
  const doneNames = others.filter((t) => t.completed).map((t) => t.name);
  const openNames = others.filter((t) => !t.completed).map((t) => t.name);
  if (doneNames.length === 2) {
    return `【三線匯合】另外兩條線（${doneNames.join("、")}）已經齊晒，呢段係最後一塊拼圖。`;
  }
  if (doneNames.length === 1) {
    return `【交錯劇情】${doneNames[0]}已經完成，嗰邊嘅約定會同呢邊接埋；仲有${openNames[0]}未完，隨時轉過去做都得，呢邊進度唔會消失。`;
  }
  return `【三線並行】另外兩條線（${openNames.join("、")}）同時開緊，唔使做晒呢條先轉線——交錯做，進度逐線記低。`;
}

export function mainlineBCh6NextTarget(
  facts: readonly string[],
  firstCaseCleared: boolean,
  playerPos: { x: number; z: number },
): MainlineBPoint | null {
  const p = mainlineBCh6Progress(facts, firstCaseCleared);
  if (p.state === "locked" || p.state === "completed") return null;
  if (p.state === "in-progress") {
    const remaining = [...p.availableSteps].sort(
      (a, b) =>
        Math.hypot(a.x - playerPos.x, a.z - playerPos.z) -
        Math.hypot(b.x - playerPos.x, b.z - playerPos.z),
    );
    return remaining[0] ?? MAINLINE_B_CH6.board;
  }
  return MAINLINE_B_CH6.board;
}

export function mainlineBCh6NextStepText(
  facts: readonly string[],
  firstCaseCleared: boolean,
): string {
  const p = mainlineBCh6Progress(facts, firstCaseCleared);
  switch (p.state) {
    case "locked":
      return "完成主線 B 第五章真相篇，招領板先會出現三線並行嘅約定。";
    case "available":
      return "第五章完成。招領板多咗三張約定紙：街坊、夜市、海邊三條線同時等你傳話——去招領板自己決定接唔接第六章「三線並行」。潮痕係加分唔係主線必做，唔查潮痕都接得，唔鎖結局。";
    case "deferred":
      return "你揀咗唔理住，三張約定紙仲喺招領板上面，隨時返去接第六章都得，唔會消失。";
    case "ready-to-decide":
      return "三線六段齊晒：街坊名單、夜市等客枱、海邊約定。返招領板二選一點傳話——上板公開，定逐戶親口講。兩樣都唔鎖結局。";
    case "completed":
      return p.ending === "posted"
        ? "第六章「三線並行」完成：三邊約定貼上招領板，成條街都知邊個等邊個。邊個留低、邊個上車，仍然未定，唔鎖結局。"
        : "第六章「三線並行」完成：你逐戶親口傳晒三邊約定。邊個留低、邊個上車，仍然未定，唔鎖結局。";
    case "in-progress": {
      const todo = p.availableSteps.map(
        (step) => `${step.title}（${step.hint}）`,
      );
      return `三線並行（${p.stepsDone}/6 段、完成 ${p.threadsDone}/3 線）：而家同時可做——${todo.join("；")}。任揀一條先做、交錯做都得，邊條線都唔卡另一條；海邊線任何潮汐都做得，潮痕係加分唔係主線必做，唔使等潮。三線齊先返招領板。`;
    }
  }
}
