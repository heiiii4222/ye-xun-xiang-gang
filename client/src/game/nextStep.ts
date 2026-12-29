// ============================================================
// 夜巡香港 — 「唯一而家下一步」任務指引（v0.13.0）
// ============================================================
// 唯讀推導：只讀現有存檔狀態，每次渲染重算，唔另存結果、
// 唔加存檔欄位、唔寫快取、唔因顯示指引改任何狀態。
// 解鎖／完成條件全部呼叫現有任務模組判斷（mainlineB 五章
// progress、nightMarketOpen、firstCaseNextStep、支線定義），
// 呢度只負責優先序，唔重寫一套條件。
//
// 優先序（由上至下取第一個符合）：
// (a) 未完成抉擇（ready-to-decide）→ 中性文字，唔推薦任何一邊
// (b) 玩家自選追蹤目標（追蹤主線 B）→ 追蹤目標下一步
// (c) 主線有可做步驟（第一案／主線案件／主線 B 當前章）
// (d) 主線被必要前置卡住（第四章已接但夜市未開檔 → 更樓橫巷連鎖）
// (e) 已接支線下一步（延後咗嘅主線 B 排喺已接支線之後，唔催玩家）
// (f) 夜市已解鎖且有未做事項（開檔連鎖／未幫襯檔口，可選，
//     唔因印章／優惠變必做）
// (g) α 筆記未齊 → 可選收集
// (h) 以上皆無 → null，成行隱藏，唔虛構目標
// 唔指向已完成、未解鎖或去唔到嘅目標；資料不足判定唔到就 null。
// ============================================================

import { FIRST_CASE_SLICE, LOCATIONS } from "./content";
import { firstCaseNextStep, firstCaseStageIndex } from "./firstCase";
import {
  mainlineBCh2Progress,
  mainlineBCh3Progress,
  mainlineBCh4Progress,
  mainlineBCh5Progress,
  mainlineBCh6Progress,
  mainlineBNextStepText,
  mainlineBNextTarget,
  mainlineBProgress,
} from "./mainlineB";
import { NIGHT_MARKET_STALLS, nightMarketOpen } from "./nightMarket";
import { CASE_POS, COLLECTIBLES, SIDE_QUESTS } from "./quests";
import {
  SEASIDE_OPTIONAL_QUESTS,
  seasideNextStepText,
  seasideProgress,
  seasideTideNextStepText,
} from "./seaside";
import type { GameState } from "./save";
import { NOTE_FRAGMENTS } from "./streetContent";

export type NextStepCategory =
  | "抉擇"
  | "主線"
  | "支線"
  | "夜市"
  | "新區"
  | "收集";

export interface UniqueNextStep {
  category: NextStepCategory;
  /** 一句講明去邊做咩（唔包「而家下一步：」前綴，顯示層加） */
  text: string;
  /** 來源標識（測試／除錯用，唔入存檔） */
  sourceId: string;
}

/** 更樓橫巷連鎖：第四章乘客痕跡嘅必要前置（點著更樓燈開夜市）。 */
const LANE_CHAIN = ["sq-lane1", "sq-lane2", "sq-lane3"] as const;
/** 夜市開檔連鎖：夜市已解鎖之後嘅未做事項。 */
const MARKET_CHAIN = ["sq-nmarket1", "sq-nmarket2", "sq-nmarket3"] as const;

export function deriveNextStep(
  game: GameState,
  opts: { trackMainlineB?: boolean } = {},
): UniqueNextStep | null {
  // 資料不足判定唔到就隱藏，唔推測（正常存檔經 migrate 後唔會入呢度）。
  if (
    !game ||
    typeof game !== "object" ||
    !game.cleared ||
    !game.firstCaseSlice ||
    !Array.isArray(game.mainlineB) ||
    !Array.isArray(game.questsDone) ||
    !Array.isArray(game.acceptedQuests) ||
    !Array.isArray(game.noteFragments) ||
    !game.market
  ) {
    return null;
  }

  const firstCaseCleared = Boolean(game.cleared[FIRST_CASE_SLICE.caseId]);
  const marketOpen = nightMarketOpen(game.questsDone);
  const ch1 = mainlineBProgress(game.mainlineB, firstCaseCleared);
  const ch2 = mainlineBCh2Progress(game.mainlineB, firstCaseCleared);
  const ch3 = mainlineBCh3Progress(game.mainlineB, firstCaseCleared);
  const ch4 = mainlineBCh4Progress(game.mainlineB, firstCaseCleared);
  const ch5 = mainlineBCh5Progress(game.mainlineB, firstCaseCleared);
  const ch6 = mainlineBCh6Progress(game.mainlineB, firstCaseCleared);

  // (a) 未完成抉擇：只講返去作出選擇，唔提任何一邊嘅內容／獎勵。
  if (!firstCaseCleared && firstCaseStageIndex(game) === 3) {
    return {
      category: "抉擇",
      text: "返彩虹站入口卷宗，睇清兩邊先作出選擇。",
      sourceId: "first-case-decide",
    };
  }
  if (ch2.state === "ready-to-decide") {
    return {
      category: "抉擇",
      text: "線索齊晒，返失物招領板作出選擇。",
      sourceId: "mb2-decide",
    };
  }
  if (ch3.state === "ready-to-decide") {
    return {
      category: "抉擇",
      text: "三聲回聲齊晒，返失物招領板作出選擇。",
      sourceId: "mb3-decide",
    };
  }
  if (ch4.state === "ready-to-decide") {
    return {
      category: "抉擇",
      text: "乘客痕跡齊晒，返失物招領板作出選擇。",
      sourceId: "mb4-decide",
    };
  }
  if (ch5.state === "ready-to-decide") {
    return {
      category: "抉擇",
      text: "真相碎片齊晒，返失物招領板作出選擇。",
      sourceId: "mb5-decide",
    };
  }
  if (ch6.state === "ready-to-decide") {
    return {
      category: "抉擇",
      text: "三線六段齊晒，返失物招領板作出選擇（點傳話，唔係揀結局）。",
      sourceId: "mb6-decide",
    };
  }

  // (b) 玩家自選追蹤：追蹤主線 B 而且有導航目標，先跟追蹤行。
  if (opts.trackMainlineB && firstCaseCleared) {
    const target = mainlineBNextTarget(
      game.mainlineB,
      firstCaseCleared,
      game.pos,
      marketOpen,
    );
    if (target) {
      return {
        category: "主線",
        text: mainlineBNextStepText(game.mainlineB, firstCaseCleared, marketOpen),
        sourceId: "tracked-mainline-b",
      };
    }
  }

  // (c1) 第一案未結案：五段節奏當前一步（抉擇段已喺 (a) 處理）。
  if (!firstCaseCleared) {
    return {
      category: "主線",
      text: `${firstCaseNextStep(game).action}。`,
      sourceId: "first-case",
    };
  }

  // (c2) 主線案件：第一宗未結案案件，前一宗必然已結案（解鎖鏈），
  // 所以指向嘅永遠係已解鎖、去得到嘅目標。
  const mainLoc = LOCATIONS.find((loc) => !game.cleared[loc.id]);
  if (mainLoc) {
    const label = CASE_POS[mainLoc.id]?.label ?? mainLoc.district;
    return {
      category: "主線",
      text: `去${label}調查「${mainLoc.name}」。`,
      sourceId: `case:${mainLoc.id}`,
    };
  }

  // 主線 B 當前章狀態（五章 progress 判斷，呢度只讀 state）。
  const mbState =
    ch1.state !== "completed"
      ? ch1.state
      : ch2.state !== "completed"
        ? ch2.state
        : ch3.state !== "completed"
          ? ch3.state
          : ch4.state !== "completed"
            ? ch4.state
            : ch5.state !== "completed"
              ? ch5.state
              : ch6.state;
  const mbBlockedByMarket =
    ch4.state === "in-progress" && !marketOpen;

  // (c3) 主線 B 有可做步驟（可接／進行中／可交還）。
  // 延後（deferred）係玩家自己揀唔理住，排去已接支線之後先提。
  if (
    mbState !== "locked" &&
    mbState !== "completed" &&
    mbState !== "deferred" &&
    !mbBlockedByMarket
  ) {
    return {
      category: "主線",
      text: mainlineBNextStepText(game.mainlineB, firstCaseCleared, marketOpen),
      sourceId: "mainline-b",
    };
  }

  // (d) 主線被必要前置卡住：第四章已接但夜市未開檔，
  // 欠嘅係更樓橫巷連鎖下一段（已解鎖嘅必要前置先算，
  // 普通支線唔搶呢個位）。
  if (mbBlockedByMarket) {
    const laneId = LANE_CHAIN.find((id) => !game.questsDone.includes(id));
    const lane = laneId
      ? SIDE_QUESTS.find((q) => q.id === laneId)
      : undefined;
    if (lane && (!lane.requiresQuestId || game.questsDone.includes(lane.requiresQuestId))) {
      return {
        category: "主線",
        text: `第四章痕跡喺夜市檔口，要先點著更樓燈：去做「${lane.title}」（${lane.markerLabel}）。`,
        sourceId: "mb4-lane-prerequisite",
      };
    }
  }

  // (e) 已接支線下一步：未完成、職業啱、連鎖前置已完成先指向；
  // 精選回扣支線行先，其餘跟定義次序。收集型講明進度。
  const accepted = SIDE_QUESTS.filter(
    (q) =>
      game.acceptedQuests.includes(q.id) &&
      !game.questsDone.includes(q.id) &&
      (!q.classId || q.classId === game.classId) &&
      (!q.requiresQuestId || game.questsDone.includes(q.requiresQuestId)),
  ).sort((a, b) => Number(b.tier === "core") - Number(a.tier === "core"));
  const side = accepted[0];
  if (side) {
    const collect =
      side.type === "collect"
        ? `（收集進度 ${COLLECTIBLES.filter((c) => c.questId === side.id && game.collected.includes(c.id)).length}/${side.collectNeed ?? 0}）`
        : "";
    return {
      category: "支線",
      text: `去做已接支線「${side.title}」${collect}，目標喺「${side.markerLabel}」。`,
      sourceId: `quest:${side.id}`,
    };
  }

  // 延後咗嘅主線 B：冇已接支線先輕輕提返，隨時返去接都得。
  if (mbState === "deferred") {
    return {
      category: "主線",
      text: mainlineBNextStepText(game.mainlineB, firstCaseCleared, marketOpen),
      sourceId: "mainline-b-deferred",
    };
  }

  // (f) 夜市已解鎖且有未做事項：開檔連鎖未完先指連鎖，
  // 之後未幫襯過嘅檔口（可選幫襯；印章／熟客價唔變必做，
  // 帶住增益嗰陣買唔到新款，唔指向檔口）。
  if (marketOpen) {
    const chainId = MARKET_CHAIN.find(
      (id) => !game.questsDone.includes(id),
    );
    const chain = chainId
      ? SIDE_QUESTS.find((q) => q.id === chainId)
      : undefined;
    if (
      chain &&
      (!chain.requiresQuestId || game.questsDone.includes(chain.requiresQuestId))
    ) {
      return {
        category: "夜市",
        text: `去更樓夜市做「${chain.title}」（${chain.markerLabel}）。`,
        sourceId: `market-chain:${chain.id}`,
      };
    }
    if (!game.market.buff) {
      const stall = NIGHT_MARKET_STALLS.find(
        (s) => !game.market.bought.includes(s.id),
      );
      if (stall) {
        return {
          category: "夜市",
          text: `可選：去更樓夜市「${stall.name}」檔搵${stall.keeper}，幫襯一款下一場增益。`,
          sourceId: `market-stall:${stall.id}`,
        };
      }
    }
  }

  // (f2) 海邊夜話新區（v0.14.0）：更樓燈著先指入新區，
  // 主鏈未完指下一段，主鏈完指未做街坊委託；全完唔虛構。
  const sea = seasideProgress(game.questsDone, game.collected);
  if (sea.open && !sea.completed) {
    return {
      category: "新區",
      text: seasideNextStepText(game.questsDone, game.collected),
      sourceId: `seaside:${sea.nextQuestId}`,
    };
  }
  // (f3) 潮汐岔路（v0.17.0）：主鏈完成先指岔路（唔搶主鏈），
  // 岔路完成先指街坊委託。潮痕講明係可選加分，唔係主線必做：
  // 主線（包括第六章海邊線）任何潮汐都做得，唔查潮痕唔卡。
  if (sea.open && sea.completed && sea.nextTideQuestId) {
    return {
      category: "支線",
      text: `可選加分（唔係主線必做）：${seasideTideNextStepText(game.questsDone, game.collected)}唔做都唔卡主線，潮汐唔會硬鎖你。`,
      sourceId: `seaside-tide:${sea.nextTideQuestId}`,
    };
  }
  if (sea.open && sea.completed) {
    const optId = SEASIDE_OPTIONAL_QUESTS.find(
      (id) => !game.questsDone.includes(id),
    );
    const opt = optId ? SIDE_QUESTS.find((q) => q.id === optId) : undefined;
    if (
      opt &&
      (!opt.requiresQuestId || game.questsDone.includes(opt.requiresQuestId))
    ) {
      return {
        category: "新區",
        text: `可選：去海邊夜話做「${opt.title}」（${opt.markerLabel}）。`,
        sourceId: `seaside-optional:${opt.id}`,
      };
    }
  }

  // (g) α 筆記未齊：可選收集，指最近一頁（第一案結案後先開放）。
  const remainingNotes = NOTE_FRAGMENTS.filter(
    (n) => !game.noteFragments.includes(n.id),
  );
  if (remainingNotes.length > 0) {
    const nearest = [...remainingNotes].sort(
      (a, b) =>
        Math.hypot(a.x - game.pos.x, a.z - game.pos.z) -
        Math.hypot(b.x - game.pos.x, b.z - game.pos.z),
    )[0];
    if (nearest) {
      return {
        category: "收集",
        text: `可選收集：夜巡筆記碎片 ${game.noteFragments.length}/${NOTE_FRAGMENTS.length} 頁，下一頁喺${nearest.hint}。`,
        sourceId: `note:${nearest.id}`,
      };
    }
  }

  // (h) 冇嘢可指：隱藏，唔虛構目標。
  return null;
}
