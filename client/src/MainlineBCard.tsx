// 夜巡香港 — 主線 B 任務卡（v0.9.13 由 App.tsx 抽出，
// v0.12.0 加第四章、v0.15.0 加第五章真相篇）
// 五章進度條＋當前章清單＋追蹤切換；狀態全部由 mainlineB
// 事實推算傳入，呢度只負責顯示，唔寫存檔、唔派獎勵。

import {
  MAINLINE_B_CH1,
  MAINLINE_B_CH2,
  MAINLINE_B_CH3,
  MAINLINE_B_CH4,
  MAINLINE_B_CH5,
  MAINLINE_B_CH6,
  type MainlineBCh2Progress,
  type MainlineBCh3Progress,
  type MainlineBCh4Progress,
  type MainlineBCh5Progress,
  type MainlineBCh6Progress,
  type MainlineBProgress,
} from "./game/mainlineB";

export type MainlineBAction =
  | "accept"
  | "defer"
  | "return"
  | "accept2"
  | "defer2"
  | "named"
  | "unnamed"
  | "accept3"
  | "defer3"
  | "announced"
  | "waited"
  | "accept4"
  | "defer4"
  | "boarded"
  | "stayed"
  | "accept5"
  | "defer5"
  | "recorded"
  | "kept"
  | "accept6"
  | "defer6"
  | "posted"
  | "told";

export interface MainlineBCardProps {
  chapter: 1 | 2 | 3 | 4 | 5 | 6;
  ch1: MainlineBProgress;
  ch2: MainlineBCh2Progress;
  ch3: MainlineBCh3Progress;
  ch4: MainlineBCh4Progress;
  ch5: MainlineBCh5Progress;
  ch6: MainlineBCh6Progress;
  marketOpen: boolean;
  noteCount: number;
  noteTotal: number;
  nextStep: string;
  tracked: boolean;
  onToggleTrack: () => void;
}

export function MainlineBCard({
  chapter,
  ch1,
  ch2,
  ch3,
  ch4,
  ch5,
  ch6,
  marketOpen,
  noteCount,
  noteTotal,
  nextStep,
  tracked,
  onToggleTrack,
}: MainlineBCardProps) {
  const title =
    chapter === 6
      ? MAINLINE_B_CH6.title
      : chapter === 5
      ? MAINLINE_B_CH5.title
      : chapter === 4
        ? MAINLINE_B_CH4.title
      : chapter === 3
        ? MAINLINE_B_CH3.title
        : chapter === 2
          ? MAINLINE_B_CH2.title
          : MAINLINE_B_CH1.title;
  const status =
    ch1.state === "locked"
      ? "第一案結案後開放"
      : ch6.state === "completed"
        ? "六章完成 ✓"
        : chapter === 6
          ? ch6.state === "ready-to-decide"
            ? "三線齊晒，可以二選一點傳話"
            : ch6.accepted
              ? `三線並行 ${ch6.stepsDone}/6 段`
              : ch6.state === "deferred"
                ? "已延後，隨時可接"
                : "第六章三線並行可接 · 自己決定"
          : chapter === 5
          ? ch5.state === "ready-to-decide"
            ? "可以聽真相二選一"
            : ch5.accepted
              ? `真相碎片 ${ch5.fragmentsDone}/3`
              : ch5.state === "deferred"
                ? "已延後，隨時可接"
                : "第五章真相篇可接 · 自己決定"
          : chapter === 4
          ? ch4.state === "ready-to-decide"
            ? "可以二選一"
            : ch4.accepted
              ? marketOpen
                ? `乘客痕跡 ${ch4.tracesDone}/3`
                : "已接 · 夜市未開檔"
              : ch4.state === "deferred"
                ? "已延後，隨時可接"
                : "第四章可接 · 自己決定"
          : chapter === 3
            ? ch3.state === "ready-to-decide"
              ? "可以二選一"
              : ch3.accepted
                ? `回聲 ${ch3.echoesDone}/3`
                : ch3.state === "deferred"
                  ? "已延後，隨時可接"
                  : "第三章可接 · 自己決定"
            : chapter === 2
              ? ch2.state === "ready-to-decide"
                ? "可以二選一"
                : ch2.accepted
                  ? `進行中 ${ch2.cluesDone}/3`
                  : ch2.state === "deferred"
                    ? "已延後，隨時可接"
                    : "第二章可接 · 自己決定"
              : ch1.state === "ready-to-return"
                ? "可以交還"
                : ch1.accepted
                  ? `進行中 ${ch1.stepsDone}/3`
                  : ch1.state === "deferred"
                    ? "已延後，隨時可接"
                    : "可接 · 自己決定";
  const segments: { done: number; cells: number; color: string }[] = [
    { done: ch1.stepsDone, cells: 3, color: "#f2506e" },
    { done: ch2.cluesDone, cells: 3, color: "#2ec4d8" },
    { done: ch3.echoesDone, cells: 3, color: "#9a6ae0" },
    { done: ch4.tracesDone, cells: 3, color: "#f2b83c" },
    { done: ch5.fragmentsDone, cells: 3, color: "#3ec98f" },
    { done: ch6.stepsDone, cells: 6, color: "#ff5c8a" },
  ];
  return (
    <div className="glass glass-pink clip-corner p-4">
      <h2 className="font-serif text-xl font-black">
        <span className="neon-pink-text">{title}</span>
        <span className="ml-2 text-sm font-normal text-white/60">{status}</span>
      </h2>
      <div
        className="mt-2 flex gap-1.5"
        role="img"
        aria-label={`主線 B 進度：第一章${ch1.returned ? "完成" : "未完成"}，第二章線索 ${ch2.cluesDone}/3，第三章回聲 ${ch3.echoesDone}/3，第四章乘客痕跡 ${ch4.tracesDone}/3，第五章真相碎片 ${ch5.fragmentsDone}/3，第六章三線並行 ${ch6.stepsDone}/6 段${ch6.ending ? "，已完成" : ""}`}
      >
        {segments.map((segment, chapterIndex) =>
          Array.from({ length: segment.cells }, (_, i) => i).map((i) => (
            <span
              key={`${chapterIndex}-${i}`}
              aria-hidden
              className="h-2 flex-1 rounded-full"
              style={{
                background:
                  segment.done > i ? segment.color : "rgba(107,66,38,.25)",
              }}
            />
          )),
        )}
      </div>
      <p className="mt-1 text-xs font-bold text-white/60">
        第一章「失物與回聲」{ch1.returned ? "✓" : `${ch1.stepsDone}/3`}
        {" · "}第二章「未寫名嘅失物」
        {ch2.ending
          ? ch2.ending === "named"
            ? "✓ 已寫名"
            : "✓ 已留白"
          : chapter === 2
            ? `${ch2.cluesDone}/3`
            : "未開"}
        {" · "}第三章「回聲站」
        {ch3.ending
          ? ch3.ending === "announced"
            ? "✓ 已敲鑼報站"
            : "✓ 已靜靜陪等"
          : chapter === 3
            ? `${ch3.echoesDone}/3`
            : "未開"}
        {" · "}第四章「唔喺地圖上面嘅站」
        {ch4.ending
          ? ch4.ending === "boarded"
            ? "✓ 已送佢上車"
            : "✓ 已留燈等下一班"
          : chapter === 4
            ? `${ch4.tracesDone}/3`
            : "未開"}
        {" · "}第五章「真相篇」
        {ch5.ending
          ? ch5.ending === "recorded"
            ? "✓ 真相已寫入檔案"
            : "✓ 真相留喺板底"
          : chapter === 5
            ? `${ch5.fragmentsDone}/3`
            : "未開"}
        {" · "}第六章「三線並行」
        {ch6.ending
          ? ch6.ending === "posted"
            ? "✓ 約定已上板公開"
            : "✓ 已逐戶親口講"
          : chapter === 6
            ? `${ch6.stepsDone}/6 段`
            : "未開"}
      </p>
      {chapter === 1 ? (
        <>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
            失物招領板上面一張冇日期嘅啟事：一把刻住「返嚟」嘅銅鎖匙，同一個每晚喺街口重播嘅聲音。
            失物同回聲不分先後，齊晒先交還；夜巡筆記碎片（{noteCount}/{noteTotal} 頁）係選收伏筆，唔集齊都做得，唔擋主線。
          </p>
          <ul className="mt-2.5 space-y-1 text-sm">
            <li className={ch1.accepted ? "text-[#3ec98f]" : "text-white/80"}>
              {ch1.accepted ? "✓" : "○"} 喺失物招領板接任務（{MAINLINE_B_CH1.board.hint}）
            </li>
            <li className={ch1.hasLost ? "text-[#3ec98f]" : "text-white/80"}>
              {ch1.hasLost ? "✓" : "○"} 搵返銅鎖匙（{MAINLINE_B_CH1.lost.hint}）
            </li>
            <li className={ch1.hasEcho ? "text-[#3ec98f]" : "text-white/80"}>
              {ch1.hasEcho ? "✓" : "○"} 聽清街口回聲（{MAINLINE_B_CH1.echo.hint}）
            </li>
            <li className={ch1.returned ? "text-[#3ec98f]" : "text-white/80"}>
              {ch1.returned ? "✓" : "○"} 返招領板交還，寫低主人等緊嘅說話
            </li>
          </ul>
        </>
      ) : chapter === 6 ? (
        <>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
            真相講完，三邊同時有回應：街坊線傳一句說話、夜市線留一張等客枱、海邊線定一個唔使等潮嘅約定。
            三條線同時開，每線兩段，任揀一條先做、交錯做都得，邊條線都唔卡另一條；全部用返現有地點，唔使開新區、唔使疊收集。
            海邊線任何潮汐都做得——潮痕係潮汐岔路可選加分，唔係主線必做，唔查潮痕都完成到第六章。三線齊返招領板二選一點傳話，唔代你揀結局。
          </p>
          <ul className="mt-2.5 space-y-1 text-sm">
            <li className={ch6.accepted ? "text-[#3ec98f]" : "text-white/80"}>
              {ch6.accepted ? "✓" : "○"} 喺失物招領板接第六章三線並行（{MAINLINE_B_CH6.board.hint}）
            </li>
            {MAINLINE_B_CH6.threads.map((thread) => {
              const tp = ch6.threads.find((t) => t.id === thread.id);
              return (
                <li key={thread.id} className={tp?.completed ? "text-[#3ec98f]" : "text-white/80"}>
                  {tp?.completed ? "✓" : "○"} {thread.name} {tp?.stepsDone ?? 0}/2
                  <span className="block pl-5 text-xs text-[var(--dim)]">
                    {thread.steps.map((step, i) => `${(tp?.stepsDone ?? 0) > i ? "✓" : "○"} ${step.title}（${step.hint}）`).join("；")}
                  </span>
                </li>
              );
            })}
            <li className={ch6.ending ? "text-[#3ec98f]" : "text-white/80"}>
              {ch6.ending
                ? ch6.ending === "posted"
                  ? "✓ 三邊約定已上板公開"
                  : "✓ 已逐戶親口講晒三邊約定"
                : "○ 三線齊返招領板二選一點傳話：上板公開定逐戶親口講"}
            </li>
          </ul>
        </>
      ) : chapter === 5 ? (
        <>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
            招領板背面寫住：「真相唔喺板上面，喺你行過嘅地方。」三塊真相碎片——物、聲、海——散喺排水渠邊、牌坊下同海邊燈塔潮鐘旁，不分先後，逐塊回應你之前嘅選擇。
            齊晒返招領板，乘客會講完整真相，再二選一：寫入傳聞檔案，定留喺板底只俾等緊嘅人睇。兩樣都完成，唔鎖結局。
          </p>
          <ul className="mt-2.5 space-y-1 text-sm">
            <li className={ch5.accepted ? "text-[#3ec98f]" : "text-white/80"}>
              {ch5.accepted ? "✓" : "○"} 喺失物招領板接第五章真相篇（{MAINLINE_B_CH5.board.hint}）
            </li>
            {MAINLINE_B_CH5.fragments.map((fragment) => {
              const done = !ch5.remainingFragments.some((f) => f.id === fragment.id);
              return (
                <li key={fragment.id} className={done ? "text-[#3ec98f]" : "text-white/80"}>
                  {done ? "✓" : "○"} {fragment.title}（{fragment.hint}）
                </li>
              );
            })}
            <li className={ch5.ending ? "text-[#3ec98f]" : "text-white/80"}>
              {ch5.ending
                ? ch5.ending === "recorded"
                  ? "✓ 真相已寫入傳聞檔案"
                  : "✓ 真相留喺招領板底"
                : "○ 返招領板聽完整真相，二選一：寫入檔案定留喺板底"}
            </li>
          </ul>
        </>
      ) : chapter === 4 ? (
        <>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
            板底嗰句「下一站，唔喺地圖上面」變成真嘅站：乘客痕跡出現喺更樓夜市，魚蛋珍記得佢唔食辣、燈籠輝有盞冇站名嘅燈、舊物伯張票尾變成今晚日期。
            三樣不分先後，齊晒返招領板二選一——送佢上車定留燈等下一班，兩樣都完成，唔鎖結局。
            {marketOpen
              ? "夜市已開檔，去檔口撳主線掣問檔主。"
              : "夜市未開檔：先做更樓橫巷連鎖點著更樓燈，檔主開檔先講到乘客痕跡。"}
          </p>
          <ul className="mt-2.5 space-y-1 text-sm">
            <li className={ch4.accepted ? "text-[#3ec98f]" : "text-white/80"}>
              {ch4.accepted ? "✓" : "○"} 喺失物招領板接第四章（{MAINLINE_B_CH4.board.hint}）
            </li>
            {MAINLINE_B_CH4.traces.map((trace) => {
              const done = !ch4.remainingTraces.some((t) => t.id === trace.id);
              return (
                <li key={trace.id} className={done ? "text-[#3ec98f]" : "text-white/80"}>
                  {done ? "✓" : "○"} {trace.title}（{trace.hint}，問{trace.keeper}）
                </li>
              );
            })}
            <li className={ch4.ending ? "text-[#3ec98f]" : "text-white/80"}>
              {ch4.ending
                ? ch4.ending === "boarded"
                  ? "✓ 已送佢上車"
                  : "✓ 已留燈等下一班"
                : "○ 返招領板二選一：送佢上車定留燈等下一班"}
            </li>
          </ul>
        </>
      ) : chapter === 3 ? (
        <>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
            {ch3.ch2Ending === "named"
              ? "你寫低嘅名，廣播開始叫得出。招領板多咗一個站牌圖案：跟三聲回聲順序行勻成條街，陪佢去下一站。"
              : "你留低嘅空格，廣播冇亂填。招領板多咗一個站牌圖案：跟三聲回聲順序行勻成條街，陪佢去下一站。"}
            三聲順序聽，齊晒返招領板二選一——敲鑼報站定靜靜陪等，兩樣都完成，唔鎖結局。
          </p>
          <ul className="mt-2.5 space-y-1 text-sm">
            <li className={ch3.accepted ? "text-[#3ec98f]" : "text-white/80"}>
              {ch3.accepted ? "✓" : "○"} 喺失物招領板接第三章（{MAINLINE_B_CH3.board.hint}）
            </li>
            {MAINLINE_B_CH3.echoes.map((e, i) => (
              <li key={e.id} className={ch3.echoesDone > i ? "text-[#3ec98f]" : "text-white/80"}>
                {ch3.echoesDone > i ? "✓" : "○"} {e.title}（{e.hint}）
              </li>
            ))}
            <li className={ch3.ending ? "text-[#3ec98f]" : "text-white/80"}>
              {ch3.ending
                ? ch3.ending === "announced" ? "✓ 已敲鑼報站" : "✓ 已靜靜陪等"
                : "○ 返招領板二選一：敲鑼報站定靜靜陪等"}
            </li>
          </ul>
        </>
      ) : (
        <>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
            第一章完成，招領板多咗一張得一個空格嘅啟事：一件未寫名嘅失物，唔好幫佢作名住，先聽佢講完。
            三條線索不分先後，齊晒返招領板二選一——寫名定留白，兩樣都完成，唔鎖結局。
          </p>
          <ul className="mt-2.5 space-y-1 text-sm">
            <li className={ch2.accepted ? "text-[#3ec98f]" : "text-white/80"}>
              {ch2.accepted ? "✓" : "○"} 喺失物招領板接第二章（{MAINLINE_B_CH2.board.hint}）
            </li>
            <li className={ch2.hasTicket ? "text-[#3ec98f]" : "text-white/80"}>
              {ch2.hasTicket ? "✓" : "○"} 搵尾班車票（{MAINLINE_B_CH2.ticket.hint}）
            </li>
            <li className={ch2.hasAnnouncement ? "text-[#3ec98f]" : "text-white/80"}>
              {ch2.hasAnnouncement ? "✓" : "○"} 聽多咗一站嘅廣播（{MAINLINE_B_CH2.announcement.hint}）
            </li>
            <li className={ch2.hasWitness ? "text-[#3ec98f]" : "text-white/80"}>
              {ch2.hasWitness ? "✓" : "○"} 查牆腳舊爪印（{MAINLINE_B_CH2.witness.hint}）
            </li>
            <li className={ch2.ending ? "text-[#3ec98f]" : "text-white/80"}>
              {ch2.ending
                ? ch2.ending === "named"
                  ? "✓ 已幫佢寫名：「等尾班車嘅人」"
                  : "✓ 已留白，等佢自己講"
                : "○ 返招領板二選一：寫名定留白"}
            </li>
          </ul>
        </>
      )}
      <p className="mt-2 text-sm font-bold">主線 B 而家去到：{nextStep}</p>
      {ch1.state !== "locked" && ch6.state !== "completed" && (
        <button
          type="button"
          aria-pressed={tracked}
          onClick={onToggleTrack}
          className={`${tracked ? "btn-ghost" : "btn-neon"} clip-corner mt-3 min-h-12 w-full px-4`}
        >
          {tracked
            ? "改追蹤案件（橙金帶跟返主線案件）"
            : chapter === 6
              ? ch6.accepted
                ? "追蹤主線 B 第六章三線並行，跟橙金帶去最近嗰段（其他線標記照出）"
                : "追蹤失物招領板，去探索接第六章三線並行"
              : chapter === 5
              ? ch5.accepted
                ? "追蹤主線 B 第五章真相篇，跟橙金帶去下一塊碎片"
                : "追蹤失物招領板，去探索接第五章真相篇"
              : chapter === 4
                ? ch4.accepted
                ? marketOpen
                  ? "追蹤主線 B 第四章，去夜市跟橙金帶行"
                  : "追蹤主線 B 第四章，去更樓橫巷開夜市"
                : "追蹤失物招領板，去探索接第四章"
              : chapter === 3
                ? ch3.accepted
                  ? "追蹤主線 B 第三章，去探索跟橙金帶行"
                  : "追蹤失物招領板，去探索接第三章"
                : chapter === 2
                  ? ch2.accepted
                    ? "追蹤主線 B 第二章，去探索跟橙金帶行"
                    : "追蹤失物招領板，去探索接第二章"
                  : ch1.accepted
                    ? "追蹤主線 B，去探索跟橙金帶行"
                    : "追蹤失物招領板，去探索接任務"}
        </button>
      )}
    </div>
  );
}

/** 招領板對話掣（五章共用）：只顯示同回呼，結算喺 App。 */
export function MainlineBBoardButtons({
  chapter,
  ch1,
  ch2,
  ch3,
  ch4,
  ch5,
  ch6,
  marketOpen,
  noteCount,
  noteTotal,
  onChoose,
  onTrack,
  onClose,
}: {
  chapter: 1 | 2 | 3 | 4 | 5 | 6;
  ch1: MainlineBProgress;
  ch2: MainlineBCh2Progress;
  ch3: MainlineBCh3Progress;
  ch4: MainlineBCh4Progress;
  ch5: MainlineBCh5Progress;
  ch6: MainlineBCh6Progress;
  marketOpen: boolean;
  noteCount: number;
  noteTotal: number;
  onChoose: (action: MainlineBAction) => void;
  onTrack: () => void;
  onClose: () => void;
}) {
  return (
    <div className="mt-4 space-y-2">
      {chapter === 6 ? (
        <>
          <p className="rounded-lg border border-[#ffd23c]/45 bg-[#ffd23c]/10 px-3 py-2 text-sm font-bold text-[#ffe9a3]">
            三線並行 {ch6.stepsDone}/6 段 · 完成 {ch6.threadsDone}/3 線
            <span className="block text-xs font-normal opacity-90">
              {ch6.threads.map((t) => `${t.name} ${t.stepsDone}/2`).join(" · ")}
              。任序交錯做，海邊線任何潮汐都得；潮痕係加分唔係主線必做。上板同逐戶講獎勵等值，唔鎖結局。
            </span>
          </p>
          {ch6.state === "ready-to-decide" ? (
            <>
              <button type="button" onClick={() => onChoose("posted")} className="btn-neon pulse-glow clip-corner min-h-12 w-full px-4 text-left">
                上板公開：三邊約定貼上招領板，成條街都知
                <span className="block text-xs font-bold opacity-90">獎勵 經驗 {MAINLINE_B_CH6.rewards.posted.xp} · 夜巡幣 {MAINLINE_B_CH6.rewards.posted.coins}</span>
              </button>
              <button type="button" onClick={() => onChoose("told")} className="btn-cyan clip-corner min-h-12 w-full px-4 text-left">
                逐戶親口講：唔公開，逐邊傳到
                <span className="block text-xs font-bold opacity-90">獎勵 經驗 {MAINLINE_B_CH6.rewards.told.xp} · 夜巡幣 {MAINLINE_B_CH6.rewards.told.coins}</span>
              </button>
            </>
          ) : ch6.accepted ? (
            <button type="button" onClick={onTrack} className="btn-neon clip-corner min-h-12 w-full px-4 text-left">
              追蹤主線 B 第六章三線並行，跟橙金帶去最近嗰段
            </button>
          ) : (
            <>
              <button type="button" onClick={() => onChoose("accept6")} className="btn-neon clip-corner min-h-12 w-full px-4 text-left">
                接下第六章三線並行：街坊、夜市、海邊同時傳話
              </button>
              <button type="button" onClick={() => onChoose("defer6")} className="btn-ghost min-h-11 w-full rounded-xl px-4">
                唔理住，記低位置遲啲再嚟
              </button>
            </>
          )}
        </>
      ) : chapter === 5 ? (
        <>
          <p className="rounded-lg border border-[#ffd23c]/45 bg-[#ffd23c]/10 px-3 py-2 text-sm font-bold text-[#ffe9a3]">
            真相碎片 {ch5.fragmentsDone}/3 · {ch5.ch4Ending === "boarded" ? "第四章已送佢上車" : "第四章已留燈等下一班"}
            <span className="block text-xs font-normal opacity-90">
              三塊碎片不分先後：物喺排水渠邊、聲喺牌坊下、海喺燈塔潮鐘旁；寫入檔案同留喺板底獎勵等值，唔鎖結局。
            </span>
          </p>
          {ch5.state === "ready-to-decide" ? (
            <>
              <button type="button" onClick={() => onChoose("recorded")} className="btn-neon pulse-glow clip-corner min-h-12 w-full px-4 text-left">
                寫入傳聞檔案：成條街都知邊個等緊邊個
                <span className="block text-xs font-bold opacity-90">獎勵 經驗 {MAINLINE_B_CH5.rewards.recorded.xp} · 夜巡幣 {MAINLINE_B_CH5.rewards.recorded.coins}</span>
              </button>
              <button type="button" onClick={() => onChoose("kept")} className="btn-cyan clip-corner min-h-12 w-full px-4 text-left">
                留喺板底：只俾等緊嘅人睇，唔公開
                <span className="block text-xs font-bold opacity-90">獎勵 經驗 {MAINLINE_B_CH5.rewards.kept.xp} · 夜巡幣 {MAINLINE_B_CH5.rewards.kept.coins}</span>
              </button>
            </>
          ) : ch5.accepted ? (
            <button type="button" onClick={onTrack} className="btn-neon clip-corner min-h-12 w-full px-4 text-left">
              追蹤主線 B 第五章真相篇，跟橙金帶去下一塊碎片
            </button>
          ) : (
            <>
              <button type="button" onClick={() => onChoose("accept5")} className="btn-neon clip-corner min-h-12 w-full px-4 text-left">
                接下第五章真相篇：去行過嘅地方執真相
              </button>
              <button type="button" onClick={() => onChoose("defer5")} className="btn-ghost min-h-11 w-full rounded-xl px-4">
                唔理住，記低位置遲啲再嚟
              </button>
            </>
          )}
        </>
      ) : chapter === 4 ? (
        <>
          <p className="rounded-lg border border-[#ffd23c]/45 bg-[#ffd23c]/10 px-3 py-2 text-sm font-bold text-[#ffe9a3]">
            乘客痕跡 {ch4.tracesDone}/3 · {ch4.ch2Ending === "named" ? "第二章已寫名" : "第二章已留白"} · {ch4.ch3Ending === "announced" ? "第三章已敲鑼" : "第三章已陪等"}
            <span className="block text-xs font-normal opacity-90">
              {marketOpen
                ? "三樣痕跡喺夜市檔口問檔主，不分先後；送上車同留燈獎勵等值，唔鎖結局。"
                : "夜市未開檔：先點著更樓燈，檔主開檔先講到乘客痕跡；第四章可以先接。"}
            </span>
          </p>
          {ch4.state === "ready-to-decide" ? (
            <>
              <button type="button" onClick={() => onChoose("boarded")} className="btn-neon pulse-glow clip-corner min-h-12 w-full px-4 text-left">
                送佢上車：陪佢去唔喺地圖上面嗰站
                <span className="block text-xs font-bold opacity-90">獎勵 經驗 {MAINLINE_B_CH4.rewards.boarded.xp} · 夜巡幣 {MAINLINE_B_CH4.rewards.boarded.coins}</span>
              </button>
              <button type="button" onClick={() => onChoose("stayed")} className="btn-cyan clip-corner min-h-12 w-full px-4 text-left">
                留一盞燈：陪佢等下一班，唔催佢走
                <span className="block text-xs font-bold opacity-90">獎勵 經驗 {MAINLINE_B_CH4.rewards.stayed.xp} · 夜巡幣 {MAINLINE_B_CH4.rewards.stayed.coins}</span>
              </button>
            </>
          ) : ch4.accepted ? (
            <button type="button" onClick={onTrack} className="btn-neon clip-corner min-h-12 w-full px-4 text-left">
              {marketOpen ? "追蹤主線 B 第四章，跟橙金帶去夜市檔口" : "追蹤主線 B 第四章，跟橙金帶去更樓橫巷開夜市"}
            </button>
          ) : (
            <>
              <button type="button" onClick={() => onChoose("accept4")} className="btn-neon clip-corner min-h-12 w-full px-4 text-left">
                接下第四章：去夜市搵乘客痕跡
              </button>
              <button type="button" onClick={() => onChoose("defer4")} className="btn-ghost min-h-11 w-full rounded-xl px-4">
                唔理住，記低位置遲啲再嚟
              </button>
            </>
          )}
        </>
      ) : chapter === 3 ? (
        <>
          <p className="rounded-lg border border-[#ffd23c]/45 bg-[#ffd23c]/10 px-3 py-2 text-sm font-bold text-[#ffe9a3]">
            回聲 {ch3.echoesDone}/3 · {ch3.ch2Ending === "named" ? "第二章已寫名" : "第二章已留白"}
            <span className="block text-xs font-normal opacity-90">
              三聲回聲順序聽：牌坊→巷口→南端霧站；敲鑼同陪等獎勵等值，唔鎖結局。
            </span>
          </p>
          {ch3.state === "ready-to-decide" ? (
            <>
              <button type="button" onClick={() => onChoose("announced")} className="btn-neon pulse-glow clip-corner min-h-12 w-full px-4 text-left">
                敲鑼報站：話俾成條街知呢站有人落車
                <span className="block text-xs font-bold opacity-90">獎勵 經驗 {MAINLINE_B_CH3.rewards.announced.xp} · 夜巡幣 {MAINLINE_B_CH3.rewards.announced.coins}</span>
              </button>
              <button type="button" onClick={() => onChoose("waited")} className="btn-cyan clip-corner min-h-12 w-full px-4 text-left">
                靜靜陪等：唔出聲，陪佢等到車門開閂
                <span className="block text-xs font-bold opacity-90">獎勵 經驗 {MAINLINE_B_CH3.rewards.waited.xp} · 夜巡幣 {MAINLINE_B_CH3.rewards.waited.coins}</span>
              </button>
            </>
          ) : ch3.accepted ? (
            <button type="button" onClick={onTrack} className="btn-neon clip-corner min-h-12 w-full px-4 text-left">
              追蹤主線 B 第三章，跟橙金帶去下一聲回聲
            </button>
          ) : (
            <>
              <button type="button" onClick={() => onChoose("accept3")} className="btn-neon clip-corner min-h-12 w-full px-4 text-left">
                接下第三章：跟回聲行勻成條街
              </button>
              <button type="button" onClick={() => onChoose("defer3")} className="btn-ghost min-h-11 w-full rounded-xl px-4">
                唔理住，記低位置遲啲再嚟
              </button>
            </>
          )}
        </>
      ) : chapter === 2 ? (
        <>
          <p className="rounded-lg border border-[#ffd23c]/45 bg-[#ffd23c]/10 px-3 py-2 text-sm font-bold text-[#ffe9a3]">
            車票 {ch2.hasTicket ? "✓ 已搵" : "○ 未搵"} · 廣播 {ch2.hasAnnouncement ? "✓ 已聽" : "○ 未聽"} · 爪印 {ch2.hasWitness ? "✓ 已查" : "○ 未查"}
            <span className="block text-xs font-normal opacity-90">
              三條線索不分先後，齊晒先二選一；寫名同留白獎勵等值，唔鎖結局。
            </span>
          </p>
          {ch2.state === "ready-to-decide" ? (
            <>
              <button type="button" onClick={() => onChoose("named")} className="btn-neon pulse-glow clip-corner min-h-12 w-full px-4 text-left">
                幫佢寫名：「等尾班車嘅人」
                <span className="block text-xs font-bold opacity-90">獎勵 經驗 {MAINLINE_B_CH2.rewards.named.xp} · 夜巡幣 {MAINLINE_B_CH2.rewards.named.coins}</span>
              </button>
              <button type="button" onClick={() => onChoose("unnamed")} className="btn-cyan clip-corner min-h-12 w-full px-4 text-left">
                留白，寫「我聽緊，你慢慢講」
                <span className="block text-xs font-bold opacity-90">獎勵 經驗 {MAINLINE_B_CH2.rewards.unnamed.xp} · 夜巡幣 {MAINLINE_B_CH2.rewards.unnamed.coins}</span>
              </button>
            </>
          ) : ch2.accepted ? (
            <button type="button" onClick={onTrack} className="btn-neon clip-corner min-h-12 w-full px-4 text-left">
              追蹤主線 B 第二章，跟橙金帶去下一條線索
            </button>
          ) : (
            <>
              <button type="button" onClick={() => onChoose("accept2")} className="btn-neon clip-corner min-h-12 w-full px-4 text-left">
                接下第二章：聽未寫名嘅失物講完
              </button>
              <button type="button" onClick={() => onChoose("defer2")} className="btn-ghost min-h-11 w-full rounded-xl px-4">
                唔理住，記低位置遲啲再嚟
              </button>
            </>
          )}
        </>
      ) : (
        <>
          <p className="rounded-lg border border-[#ffd23c]/45 bg-[#ffd23c]/10 px-3 py-2 text-sm font-bold text-[#ffe9a3]">
            失物 {ch1.hasLost ? "✓ 銅鎖匙已攞" : "○ 未搵"} · 回聲 {ch1.hasEcho ? "✓ 已聽清" : "○ 未聽"} · 交還 {ch1.returned ? "✓" : "○ 未交還"}
            <span className="block text-xs font-normal opacity-90">
              兩樣不分先後，齊晒先交還；筆記碎片 {noteCount}/{noteTotal} 頁選收，唔擋主線。
            </span>
          </p>
          {ch1.state === "ready-to-return" ? (
            <button type="button" onClick={() => onChoose("return")} className="btn-neon pulse-glow clip-corner min-h-12 w-full px-4 text-left">
              交還銅鎖匙，寫低主人等緊嘅說話
            </button>
          ) : ch1.accepted ? (
            <button type="button" onClick={onTrack} className="btn-neon clip-corner min-h-12 w-full px-4 text-left">
              追蹤主線 B，跟橙金帶去下一個目標
            </button>
          ) : (
            <>
              <button type="button" onClick={() => onChoose("accept")} className="btn-neon clip-corner min-h-12 w-full px-4 text-left">
                接下主線 B：幫失物記住等緊邊個
              </button>
              <button type="button" onClick={() => onChoose("defer")} className="btn-ghost min-h-11 w-full rounded-xl px-4">
                唔理住，記低位置遲啲再嚟
              </button>
            </>
          )}
        </>
      )}
      <button type="button" onClick={onClose} className="btn-ghost min-h-11 w-full rounded-xl px-4">
        離開招領板，繼續夜巡
      </button>
    </div>
  );
}
