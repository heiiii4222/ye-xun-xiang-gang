// ============================================================
// 夜巡香港 — 新區「海邊夜話」（v0.14.0 方向 A 新區探索大更新）
// ============================================================
// 更樓夜市以北 z 114–178 嘅海濱長廊：潮汐門、木板長廊、
// 小艇碼頭、望海貓道、海邊士多、燈塔同潮鐘。純數據＋純函數，
// 零 React／Three／DOM 依賴，verify-baseline 可以直接 import。
//
// 解鎖：更樓燈著（sq-lane3 完成，同夜市開檔同一閘門）之後，
// 巷尾霧簾散開，行過更樓就入到新區。委託本身沿用支線系統
// （quests.ts sq-sea*），進度只存 questsDone／collected，
// 唔加存檔欄位、格式維持 v2；舊存檔讀入即刻見到新區入口。
// ============================================================

/** 新區範圍（世界座標）：長廊 z 114–178，碼頭向東伸到 x 21。 */
export const SEASIDE_ZONE = {
  id: "seaside",
  name: "海邊夜話",
  minZ: 114,
  gateZ: 118,
  maxZ: 178,
  /** 長廊可行闊度（西邊舖面到東邊欄杆） */
  minX: -10.6,
  maxX: 10.6,
  /** 小艇碼頭：向東伸出海面嘅木台 */
  pier: { minX: 10.6, maxX: 21, minZ: 146, maxZ: 154 },
  /** 望海貓道（高處錨點＋一粒海玻璃喺上面） */
  catwalk: { x: -9.5, z0: 160, z1: 140, h: 2.6 },
  gate: { x: 0, z: 116 },
} as const;

/** 五段主委託鏈：潮汐婆婆 → 海玻璃 → 無人小艇 → 燈塔守夜人 → 潮鐘二選一。 */
export const SEASIDE_MAIN_CHAIN = [
  "sq-sea1",
  "sq-sea2",
  "sq-sea3",
  "sq-sea4",
  "sq-sea5",
] as const;

/** 潮汐岔路三段（v0.17.0）：石碑 → 任集三個潮痕 → 潮鐘旁記路。 */
export const SEASIDE_TIDE_CHAIN = ["sq-tide1", "sq-tide2", "sq-tide3"] as const;

/** 三條街坊委託：跟主鏈進度逐條解鎖，可選唔卡主鏈。 */
export const SEASIDE_OPTIONAL_QUESTS = [
  "sq-sea-fish",
  "sq-sea-store",
  "sq-sea-photo",
] as const;

export const SEASIDE_QUEST_IDS: readonly string[] = [
  ...SEASIDE_MAIN_CHAIN,
  ...SEASIDE_TIDE_CHAIN,
  ...SEASIDE_OPTIONAL_QUESTS,
];

export const SEASIDE_COLLECT_QUEST_ID = "sq-sea2";
export const SEASIDE_GLASS_NEED = 6;
export const SEASIDE_ANCHOR_ID = "anchor-seaside";

export function isSeasideQuestId(id: string): boolean {
  return SEASIDE_QUEST_IDS.includes(id);
}

export function isSeasideAnomalyId(id: string): boolean {
  return id.startsWith("anom-sea-");
}

/** 新區閘門：更樓燈著（更樓橫巷第三段完成）先散霧入得。 */
export function seasideOpen(questsDone: readonly string[]): boolean {
  return questsDone.includes("sq-lane3");
}

export interface SeasideProgress {
  open: boolean;
  /** 主鏈完成段數 0–5 */
  mainDone: number;
  /** 街坊委託完成數 0–3 */
  optionalDone: number;
  /** 海玻璃已拾數 0–6 */
  glass: number;
  glassNeed: number;
  /** 下一段可做嘅主鏈委託 id（未解鎖／全完成就 null） */
  nextQuestId: string | null;
  completed: boolean;
  /** 潮汐岔路完成段數 0–3（v0.17.0） */
  tideDone: number;
  /** 已查潮痕 0–6（任集三個完成岔路，六個全集額外獎勵） */
  tideMarks: number;
  /** 下一段可做嘅潮汐岔路委託 id（未解鎖／全完成就 null） */
  nextTideQuestId: string | null;
}

export function seasideProgress(
  questsDone: readonly string[],
  collected: readonly string[],
): SeasideProgress {
  const open = seasideOpen(questsDone);
  const mainDone = SEASIDE_MAIN_CHAIN.filter((id) =>
    questsDone.includes(id),
  ).length;
  const optionalDone = SEASIDE_OPTIONAL_QUESTS.filter((id) =>
    questsDone.includes(id),
  ).length;
  const glass = Math.min(
    SEASIDE_GLASS_NEED,
    collected.filter((id) => id.startsWith("glass-")).length,
  );
  const nextQuestId = open
    ? (SEASIDE_MAIN_CHAIN.find((id) => !questsDone.includes(id)) ?? null)
    : null;
  const tideDone = SEASIDE_TIDE_CHAIN.filter((id) =>
    questsDone.includes(id),
  ).length;
  const tideMarks = Math.min(
    6,
    collected.filter((id) => id.startsWith("tide-")).length,
  );
  const nextTideQuestId =
    open && questsDone.includes("sq-sea1")
      ? (SEASIDE_TIDE_CHAIN.find((id) => !questsDone.includes(id)) ?? null)
      : null;
  return {
    open,
    mainDone,
    optionalDone,
    glass,
    glassNeed: SEASIDE_GLASS_NEED,
    nextQuestId,
    completed: mainDone >= SEASIDE_MAIN_CHAIN.length,
    tideDone,
    tideMarks,
    nextTideQuestId,
  };
}

/** 潮汐岔路下一步一句（任務卡／指引共用，唔包潮汐即時狀態）。 */
export function seasideTideNextStepText(
  questsDone: readonly string[],
  collected: readonly string[],
): string {
  const p = seasideProgress(questsDone, collected);
  switch (p.nextTideQuestId) {
    case "sq-tide1":
      return "潮汐岔路（可選加分，唔係主線必做）：去長廊入口石碑，睇退潮礁石路同漲潮貓道高路兩條路點行。";
    case "sq-tide2":
      return `潮汐岔路（可選加分，唔係主線必做）：跟潮汐芯片查潮痕（${p.tideMarks}/3，任集三個完成岔路委託；退潮行東邊礁石路、漲潮行西邊貓道，唔使等潮）。主線唔查潮痕都行得。`;
    case "sq-tide3":
      return "潮汐岔路（可選加分，唔係主線必做）：去潮鐘旁邊，將今晚行過嘅路記入守夜簿（記邊條都返主線）。";
    default:
      return p.tideDone >= SEASIDE_TIDE_CHAIN.length
        ? p.tideMarks >= 6
          ? "潮汐岔路兩路都行晒，六個潮痕全集。"
          : `潮汐岔路完成（潮痕 ${p.tideMarks}/6，另一條路嘅潮痕隨時返去查齊）。`
        : "潮汐岔路未解鎖：先同潮汐婆婆傾偈（海邊夜話第一段）。";
  }
}

/** 任務卡／指引共用一句：而家去新區做乜（未開就講明點開）。 */
export function seasideNextStepText(
  questsDone: readonly string[],
  collected: readonly string[],
): string {
  const p = seasideProgress(questsDone, collected);
  if (!p.open) {
    return "海邊夜話霧簾未散：先做更樓橫巷連鎖三段點著更樓盞燈，巷尾以北就係新區入口。";
  }
  if (p.completed) {
    return p.optionalDone >= SEASIDE_OPTIONAL_QUESTS.length
      ? "海邊夜話主鏈同街坊委託全部完成，長廊、碼頭同燈塔隨時返去行。"
      : `海邊夜話主鏈完成，仲有 ${SEASIDE_OPTIONAL_QUESTS.length - p.optionalDone} 條街坊委託喺長廊等緊你。`;
  }
  switch (p.nextQuestId) {
    case "sq-sea1":
      return "入海邊夜話搵潮汐婆婆，聽佢講退潮之後海面會重播邊句說話。";
    case "sq-sea2":
      return `沿長廊、望海貓道同碼頭搵海玻璃（${p.glass}/${p.glassNeed}），集齊交返俾潮汐婆婆。`;
    case "sq-sea3":
      return "去小艇碼頭盡頭，查嗰隻冇人但自己搖鈴嘅小艇。";
    case "sq-sea4":
      return "去長廊北端燈塔下面，搵守夜人阿潮傾偈。";
    case "sq-sea5":
      return "去燈塔前潮鐘，作出選擇：敲鐘話俾海聽有人等，定留燈陪海等潮返。";
    default:
      return "去海邊夜話長廊行一圈，睇下邊度有金燈籠。";
  }
}

/** 霧簾未散時撳閘門標記嘅對話（App 只負責顯示）。 */
export const SEASIDE_GATE_DIALOG = {
  title: "海邊夜話 — 霧簾未散",
  body: "更樓以北一片霧，霧入面有海浪聲、燈塔光同小艇鈴聲。更樓盞燈著返，霧先會散，露出海濱長廊、小艇碼頭、望海貓道同潮鐘。先做更樓橫巷連鎖三段——同更叔傾偈、搵齊五條燈芯、更樓底點燈——夜市開檔嗰陣，新區入口就開。",
  actionLabel: "去點著更樓盞燈，散開霧簾",
} as const;

/** 六粒海玻璃集齊嗰陣嘅完成文案。 */
export const SEASIDE_GLASS_DONE_TEXT =
  "六粒海玻璃拼埋，海水青光入面浮出一句完整說話：「船返嚟未——返嚟喇。」潮汐婆婆收起海玻璃：「海嘅記性拼返喇。去碼頭睇下嗰隻冇人嘅小艇啦。」";

/** 收集物拾起 toast 嘅名稱同去邊度繼續搵（各收集委託共用）。 */
export function collectibleToastText(questId: string): { name: string; hint: string } {
  switch (questId) {
    case "sq-sea2": return { name: "海玻璃", hint: "繼續沿長廊、望海貓道同碼頭搵" };
    case "sq-tide2": return { name: "潮痕", hint: "任集三個完成岔路，六個全集有額外獎勵" };
    case "sq-shards": return { name: "霓虹碎片", hint: "繼續喺街道同貓道搵" };
    case "sq-lane2": return { name: "更樓燈芯", hint: "繼續沿更樓橫巷搵" };
    case "sq-nmarket2": return { name: "夜市燈籠", hint: "繼續沿更樓橫巷搵" };
    default: return { name: "平安符", hint: "繼續喺街道同貓道搵" };
  }
}
