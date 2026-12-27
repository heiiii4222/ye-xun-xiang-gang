// ============================================================
// 夜巡香港 — 第一案垂直切片邏輯（v0.9.10 穩定收口由 App.tsx 抽出）
// ============================================================
// 完成定義、五段節奏、獎勵、提示同結案評價，全部由存檔
// 進度推導，唔另存欄位。邏輯一字未改，App 只負責顯示。
// ============================================================

import { FIRST_CASE_SLICE, type FirstCaseChoiceId } from "./content";
import { actionEffectsText } from "./engine";
import type { GameState } from "./save";

export function firstCaseSliceComplete(state: GameState): boolean {
  return (
    state.firstCaseSlice.spots.length === FIRST_CASE_SLICE.spots.length &&
    state.firstCaseSlice.spirit.length === FIRST_CASE_SLICE.spirit.length &&
    state.firstCaseSlice.choice !== null
  );
}

export function firstCaseChoiceDef(state: GameState) {
  return FIRST_CASE_SLICE.choices.find((c) => c.id === state.firstCaseSlice.choice) ?? null;
}

/** 第一案節奏五段：由現有進度推導而家第幾段（0 聽聲 → 4 入案）。
 *  每段得一個目標，做完先開下一段，唔使新存檔欄位。 */
export function firstCaseStageIndex(state: GameState): number {
  const slice = state.firstCaseSlice;
  if (slice.spots.length === 0) return 0;
  if (slice.spots.length < FIRST_CASE_SLICE.spots.length) return 1;
  if (slice.spirit.length < FIRST_CASE_SLICE.spirit.length) return 2;
  if (!slice.choice) return 3;
  return 4;
}

export type FirstCaseReward = { xp: number; coins: number };

export function firstCaseRewardText(reward: FirstCaseReward): string {
  return actionEffectsText(reward);
}

/** 選擇結案兌現：真相／硬贏唔同獎勵，揀之前同結案卡共用同一份數字。 */
export function firstCaseClearReward(
  choiceId: FirstCaseChoiceId | null,
  outcome: "truth" | "hard",
): FirstCaseReward | null {
  const choice = FIRST_CASE_SLICE.choices.find((c) => c.id === choiceId);
  return choice ? choice.clearReward[outcome] : null;
}

/**
 * 第一案下一步指引：一句講明去邊、做咩、撳邊度。
 * tracker、調查對話同卷宗共用，唔會三處講三個版本。
 */
export function firstCaseNextStep(state: GameState): {
  stageIndex: number;
  action: string;
  targetLabel: string;
} {
  const slice = state.firstCaseSlice;
  const stageIndex = firstCaseStageIndex(state);
  if (state.cleared[FIRST_CASE_SLICE.caseId]) {
    return {
      stageIndex: 4,
      action: "第一案已結案，去圖鑑睇選擇評價同已兌現獎勵",
      targetLabel: "圖鑑",
    };
  }
  const nextSpot = FIRST_CASE_SLICE.spots.find((spot) => !slice.spots.includes(spot.id));
  if (nextSpot) {
    return {
      stageIndex,
      action: `跟橙金帶去${nextSpot.guideLabel}，撳「查線索 ${slice.spots.length + 1}/3」`,
      targetLabel: nextSpot.guideLabel,
    };
  }
  const nextSpirit = FIRST_CASE_SLICE.spirit.find((spirit) => !slice.spirit.includes(spirit.id));
  if (nextSpirit) {
    return {
      stageIndex,
      action: `跟橙金帶返彩虹站入口，撳卷宗開${nextSpirit.label}（${slice.spirit.length + 1}/2）`,
      targetLabel: "彩虹站入口卷宗",
    };
  }
  if (!slice.choice) {
    return {
      stageIndex,
      action: "跟橙金帶返彩虹站入口卷宗，睇清入場效果同結案獎勵先二選一",
      targetLabel: "彩虹站入口卷宗",
    };
  }
  const choice = firstCaseChoiceDef(state);
  return {
    stageIndex,
    action: `跟橙金帶返彩虹站入口卷宗，撳「入案調查」承受「${choice?.label ?? "你嘅選擇"}」`,
    targetLabel: "彩虹站入口卷宗",
  };
}

/**
 * 第一案狀態機防卡：五段係明確狀態，任何進度都推導到一個狀態，
 * 唔會出現「冇下一步」嘅死位。前置未齊就標 blocked 並俾回復路徑；
 * 每個狀態都有卷宗保底入口，行唔到去調查位都唔會卡死。
 */
export function firstCaseMachine(state: GameState): {
  stageIndex: number;
  stageId: string;
  status: "ready" | "blocked" | "done";
  currentLabel: string;
  nextLabel: string;
  blockedReason: string | null;
  recovery: string;
} {
  const slice = state.firstCaseSlice;
  const stageIndex = firstCaseStageIndex(state);
  const stage = FIRST_CASE_SLICE.stages[stageIndex]!;
  const nextLabel =
    stageIndex + 1 < FIRST_CASE_SLICE.stages.length
      ? FIRST_CASE_SLICE.stages[stageIndex + 1]!.label
      : "結案";
  if (state.cleared[FIRST_CASE_SLICE.caseId]) {
    return {
      stageIndex: 4,
      stageId: "done",
      status: "done",
      currentLabel: "已結案",
      nextLabel: "檔案",
      blockedReason: null,
      recovery: "第一案已結案，選擇同獎勵記錄喺圖鑑，唔使再行五段。",
    };
  }
  const duplicated =
    new Set(slice.spots).size !== slice.spots.length ||
    new Set(slice.spirit).size !== slice.spirit.length;
  let blockedReason: string | null = null;
  if (duplicated) blockedReason = "進度有重複記錄";
  else if (slice.spirit.length > 0 && slice.spots.length < FIRST_CASE_SLICE.spots.length)
    blockedReason = "靈視開咗但禁忌三線索未齊";
  else if (
    slice.choice &&
    (slice.spots.length < FIRST_CASE_SLICE.spots.length ||
      slice.spirit.length < FIRST_CASE_SLICE.spirit.length)
  )
    blockedReason = "已記錄選擇但前置未齊";
  const recoveryByStage = [
    "保底：去彩虹站入口開卷宗，調查位 1 可以直接喺卷宗查，獎勵照派。",
    "保底：下一個調查位喺卷宗可以直接查，唔使喺街道搵位，獎勵照派。",
    "保底：靈視掣就喺卷宗入面，逐次開，開完即時派獎勵。",
    "保底：二選一喺卷宗入面，兩個選擇嘅入場效果同結案獎勵都寫明先揀。",
    "保底：入案掣喺卷宗最底；撤退唔扣嘢，選擇同線索保留，再入案照樣兌現獎勵。",
  ];
  return {
    stageIndex,
    stageId: stage.id,
    status: blockedReason ? "blocked" : "ready",
    currentLabel: stage.label,
    nextLabel,
    blockedReason,
    recovery: blockedReason
      ? `唔使重開：跟下一步補返前置就得，已經攞到嘅獎勵唔會收返。${recoveryByStage[stageIndex]}`
      : recoveryByStage[stageIndex]!,
  };
}

/** 第一案三級提示：方向 → 精確下一步 → 保底回復，逐級講多啲，唔一次塞爆。 */
export function firstCaseHints(state: GameState): [string, string, string] {
  const machine = firstCaseMachine(state);
  const stage = FIRST_CASE_SLICE.stages[machine.stageIndex]!;
  const next = firstCaseNextStep(state);
  const rewardHint =
    machine.stageIndex < 2
      ? `查完即時派${firstCaseRewardText(FIRST_CASE_SLICE.spots[state.firstCaseSlice.spots.length]?.reward ?? { xp: 0, coins: 0 })}。`
      : machine.stageIndex === 2
        ? `開完即時派${firstCaseRewardText(FIRST_CASE_SLICE.spirit[state.firstCaseSlice.spirit.length]?.reward ?? { xp: 0, coins: 0 })}。`
        : machine.stageIndex === 3
          ? `守禁忌真相結案派${firstCaseRewardText(FIRST_CASE_SLICE.choices[0].clearReward.truth)}；破禁忌派${firstCaseRewardText(FIRST_CASE_SLICE.choices[1].clearReward.truth)}，但入場怨氣 +10。`
          : "打完按你嘅選擇兌現結案獎勵；撤退唔派但唔扣嘢，選擇保留。";
  return [
    `提示一（方向）：而家係第${machine.stageIndex + 1}段「${stage.label}」，目標係${stage.goal}。`,
    `提示二（精確）：${next.action}。${rewardHint}`,
    `提示三（保底）：${machine.blockedReason ? `狀態異常：${machine.blockedReason}。` : ""}${machine.recovery}`,
  ];
}

/** 選擇評價（揀之前）：風險／回報分級，唔扮有唯一正解。 */
export function firstCaseChoiceProfile(choiceId: FirstCaseChoiceId): {
  style: string;
  risk: number;
  reward: number;
  verdict: string;
} {
  return choiceId === "guard-taboo"
    ? {
        style: "穩陣陪等型",
        risk: 2,
        reward: 3,
        verdict: "入場怨氣低、專注多一格，適合先求穩陣結案；結案回報較少。",
      }
    : {
        style: "冒險共鳴型",
        risk: 5,
        reward: 5,
        verdict: "入場怨氣高但弱點即刻揭示，真相結案回報最高；適合有把握打斷蓄力嗰陣揀。",
      };
}

/** 結案評價：線索／靈視齊全打底，真相結局、推理命中同選擇風險一齊計。 */
export function firstCaseEvaluation(input: {
  choiceId: FirstCaseChoiceId | null;
  outcome: "truth" | "hard";
  deductionsCorrect: number;
  deductionsTotal: number;
}): { grade: string; score: number; title: string; feedback: string } {
  const profile = input.choiceId ? firstCaseChoiceProfile(input.choiceId) : null;
  const deductionRatio =
    input.deductionsTotal > 0
      ? Math.max(0, Math.min(1, input.deductionsCorrect / input.deductionsTotal))
      : 0;
  const score = Math.round(
    40 +
      (input.outcome === "truth" ? 30 : 15) +
      deductionRatio * 20 +
      (profile ? profile.risk * 2 : 0),
  );
  const grade = score >= 92 ? "S" : score >= 80 ? "A" : score >= 65 ? "B" : "C";
  const title =
    grade === "S"
      ? "第七下交代得清清楚楚"
      : grade === "A"
        ? "線索同選擇都對得上"
        : grade === "B"
          ? "查到大半，檔案仲有位補"
          : "逼退咗怪事，真相未齊";
  const feedback =
    input.outcome === "truth"
      ? deductionRatio >= 1
        ? "三線索、兩靈視、三重推理全部對上，呢個就係完整閉環。"
        : `真相結局達成，推理中 ${input.deductionsCorrect}/${input.deductionsTotal}；重訪答齊可以追裏真相。`
      : `硬贏結案，推理中 ${input.deductionsCorrect}/${input.deductionsTotal}；選擇獎勵照派，重訪儲滿真相可以改寫檔案。`;
  return { grade, score, title, feedback };
}

