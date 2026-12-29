// 夜巡香港 — 主線 B 招領板對話文案（v0.15.0 由 App.tsx 抽出）
// 純函數：招領板對話文案＋街道標記，入事實／進度出顯示資料；
// 鎖住／五章完成出 null。結算同派獎仍然喺 App，呢度只寫字。

import {
  MAINLINE_B_CH1,
  MAINLINE_B_CH2,
  MAINLINE_B_CH3,
  MAINLINE_B_CH4,
  MAINLINE_B_CH5,
  MAINLINE_B_CH6,
  mainlineBCh2Progress,
  mainlineBCh3Progress,
  mainlineBCh4Progress,
  mainlineBCh5Progress,
  mainlineBCh6Progress,
  mainlineBCurrentChapter,
  mainlineBNextStepText,
  mainlineBProgress,
  type MainlineBCh2Progress,
  type MainlineBCh3Progress,
  type MainlineBCh4Progress,
  type MainlineBCh5Progress,
  type MainlineBCh6Progress,
  type MainlineBProgress,
} from "./mainlineB";

export function mainlineBBoardDialog(
  facts: readonly string[],
  firstCaseCleared: boolean,
  marketOpen: boolean,
  noteCount: number,
  noteTotal: number,
): { title: string; body: string } | null {
  const chapter = mainlineBCurrentChapter(facts);
  const p = mainlineBProgress(facts, firstCaseCleared);
  const p2 = mainlineBCh2Progress(facts, firstCaseCleared);
  const p3 = mainlineBCh3Progress(facts, firstCaseCleared);
  const p4 = mainlineBCh4Progress(facts, firstCaseCleared);
  const p5 = mainlineBCh5Progress(facts, firstCaseCleared);
  const p6 = mainlineBCh6Progress(facts, firstCaseCleared);
  if (p.state === "locked" || p6.state === "completed") return null;
  if (chapter === 6) {
    return {
      title: MAINLINE_B_CH6.title,
      body:
        p6.state === "ready-to-decide"
          ? "三邊約定拼埋一齊：街坊名單寫住邊個等邊個，夜市中央留咗一張等客枱，海邊簿新一頁寫住任何潮汐都應得。乘客把聲輕輕講：「原來唔係一條線等我，係三邊一齊等。」而家到你揀點傳話：貼上招領板公開，定逐戶親口講。兩樣都唔會錯，唔會鎖死之後嘅結局方向，唔代你揀邊個留低、邊個上車。"
          : p6.accepted
            ? `三張約定紙仲喺招領板上面，逐線打勾。${mainlineBNextStepText(facts, firstCaseCleared, marketOpen)}`
            : p6.ch5Ending === "recorded"
              ? "真相寫入檔案之後，招領板多咗三張約定紙：街坊想傳一句說話、夜市想留一張等客枱、海邊想定一個唔使等潮嘅約定。三條線同時開，每線兩段，任序交錯做。潮痕係潮汐岔路加分，唔係主線必做——唔查潮痕、任何潮汐，都做得晒第六章。"
              : "真相留喺板底之後，招領板多咗三張約定紙：街坊想傳一句說話、夜市想留一張等客枱、海邊想定一個唔使等潮嘅約定。三條線同時開，每線兩段，任序交錯做。潮痕係潮汐岔路加分，唔係主線必做——唔查潮痕、任何潮汐，都做得晒第六章。",
    };
  }
  if (chapter === 5) {
    return {
      title: MAINLINE_B_CH5.title,
      body:
        p5.state === "ready-to-decide"
          ? `${MAINLINE_B_CH5.truthText}而家到你揀點記錄：寫入傳聞檔案，成條街都知邊個等緊邊個；定留喺板底，只俾等緊嘅人睇。兩樣都唔會錯，唔會鎖死之後嘅結局方向。`
          : p5.accepted
            ? `招領板背面嗰行字仲亮住：「真相唔喺板上面，喺你行過嘅地方。」${mainlineBNextStepText(facts, firstCaseCleared, marketOpen)}`
            : p5.ch4Ending === "boarded"
              ? "你送佢上車之後，招領板背面多咗一行字：「下一站，有人等緊你——嗰個人係邊個，去行過嘅地方搵。真相唔喺板上面，喺你行過嘅地方。」物、聲、海三塊碎片，散喺排水渠邊、牌坊下同海邊燈塔潮鐘旁。"
              : "你留燈等下一班之後，招領板背面多咗一行字：「唔急，下一班都有人陪——邊個陪邊個，去行過嘅地方搵。真相唔喺板上面，喺你行過嘅地方。」物、聲、海三塊碎片，散喺排水渠邊、牌坊下同海邊燈塔潮鐘旁。",
    };
  }
  if (chapter === 4) {
    return {
      title: MAINLINE_B_CH4.title,
      body:
        p4.state === "ready-to-decide"
          ? "三樣乘客痕跡拼埋一齊：魚蛋珍記得佢唔食辣，燈籠輝盞燈認得等車嘅人，舊物伯張票尾寫住今晚。乘客唔再係失物，佢係一個等緊決定嘅人。而家到你揀：送佢上車，陪佢去唔喺地圖上面嗰站；定留一盞燈，陪佢等下一班，唔催佢走。兩樣都唔會錯，唔會鎖死之後嘅路。"
          : p4.accepted
            ? `今晚日期嘅票尾仲壓喺板底，目的地嗰格空白。${mainlineBNextStepText(facts, firstCaseCleared, marketOpen)}`
            : p4.ch3Ending === "announced"
              ? "你敲鑼報站之後，招領板底多咗一張票尾：日期係今晚，目的地空白，票背寫住「下一站唔喺地圖上面，喺有人記得我嘅地方。」成條街都知呢站有人，而家乘客痕跡出現喺更樓夜市三個檔口。"
              : "你靜靜陪等之後，招領板底多咗一張票尾：日期係今晚，目的地空白，票背寫住「下一站唔喺地圖上面，喺有人記得我嘅地方。」冇人敲鑼，但乘客痕跡出現喺更樓夜市三個檔口，好似只俾你一個睇。",
    };
  }
  if (chapter === 3) {
    return {
      title: MAINLINE_B_CH3.title,
      body:
        p3.state === "ready-to-decide"
          ? "三聲回聲拼埋一齊：牌坊嗰聲叫得出邊個等緊，巷口嗰聲證明前任夜巡貓都陪過佢行，南端霧站嗰聲，係佢第一次講完整句。而家到你揀點收尾：敲鑼報站，話俾成條街知呢站有人落車；定靜靜陪等，唔出聲陪佢等到車門開閂。兩樣都唔會錯，唔會鎖死之後嘅路。"
          : p3.accepted
            ? `站牌圖案仲喺招領板上面，一閃一閃。${mainlineBNextStepText(facts, firstCaseCleared, marketOpen)}`
            : p3.ch2Ending === "named"
              ? "你寫低嘅「等尾班車嘅人」下面，多咗一個站牌圖案，站名嗰格仲係化嘅。圖案底下一行細字：「叫得出我，就陪我行埋去下一站。唔好追尾燈，跟回聲行。」"
              : "你留低嘅空格下面，多咗一個站牌圖案，站名嗰格同空格一樣，乜都冇寫。圖案底下一行細字：「唔作名嗰位，陪我行埋去下一站。唔好追尾燈，跟回聲行。」",
    };
  }
  if (chapter === 2) {
    return {
      title: MAINLINE_B_CH2.title,
      body:
        p2.state === "ready-to-decide"
          ? "三條線索拼埋一齊：尾班車票冇寫站名，因為主人每晚都喺唔同站落車搵嘢；廣播多咗嗰站，係佢心入面嗰個站；牆腳舊爪印，係前任夜巡貓留低嘅——佢嗰陣冇幫呢件失物寫名。而家到你揀：寫低個名，等佢有個稱呼；定留白，等佢自己開口講。兩樣都唔會錯，唔會鎖死之後嘅路。"
          : p2.accepted
            ? `未寫名嘅啟事仲喺度，上面得一個空格。${mainlineBNextStepText(facts, firstCaseCleared, marketOpen)}`
            : "銅鎖匙嗰張啟事下面，多咗一張新嘅：成張紙得一個空格，冇寫失物係乜，冇寫主人係邊個。空格下面一行細字：「我唔記得自己叫乜。邊個執到我，唔好幫我作名住——先聽我講完。」字跡同第一章嗰張，一模一樣。",
    };
  }
  const alphaNote =
    noteCount >= noteTotal
      ? "你拼齊嘅夜巡筆記入面，前任黑貓寫過：「每件失物都等緊一個人返嚟拎。」呢張啟事，正正就係嗰種失物。"
      : `夜巡筆記碎片（已拾 ${noteCount}/${noteTotal} 頁）係選收伏筆，唔集齊都做得呢章，唔擋主線。`;
  return {
    title: MAINLINE_B_CH1.title,
    body:
      p.state === "ready-to-return"
        ? `銅鎖匙喺你爪入面，街口嗰把重播嘅聲你都聽清楚咗：主人每晚返嚟嗌「鎖匙跌咗喺邊度呀」，嗌到把聲留低咗喺街口。而家兩樣齊晒，可以交還。${alphaNote}`
        : p.accepted
          ? `啟事仲喺度：一把銅鎖匙，匙柄刻住「返嚟」兩個字，冇日期，冇聯絡方法。${mainlineBNextStepText(facts, firstCaseCleared, marketOpen)}${alphaNote}`
          : `招領板上面貼住一張冇日期嘅啟事：「遺失銅鎖匙一把，匙柄刻住『返嚟』。每晚街口有人嗌我，嗌到我唔敢應。邊個執到，唔使俾返我住——先幫我記住，我等緊邊個。」字跡同夜巡筆記入面嗰隻爪，好似。${alphaNote}`,
  };
}

// 主線 B 街道標記：招領板常駐（玩家自己接，唔自動搶追蹤）；
// 第一章失物／回聲、第二章三條線索接咗先出、不分先後，
// 第三章只出下一聲回聲，第四章痕跡喺夜市檔口問檔主
// （唔另開標記搶掣），第五章真相碎片散喺舊街、牌坊同
// 海邊燈塔。第一案未結案／五章完成就出空陣列。
export function mainlineBMarkers(
  chapter: 1 | 2 | 3 | 4 | 5 | 6,
  ch1: MainlineBProgress,
  ch2: MainlineBCh2Progress,
  ch3: MainlineBCh3Progress,
  ch4: MainlineBCh4Progress,
  ch5: MainlineBCh5Progress,
  ch6: MainlineBCh6Progress,
  firstCaseActive: boolean,
) {
  if (firstCaseActive || ch6.state === "completed") return [];
  return [
    {
      id: "mainlineb:board",
      x: MAINLINE_B_CH1.board.x,
      z: MAINLINE_B_CH1.board.z,
      color: "#ffd23c",
      label:
        chapter === 6
          ? ch6.state === "ready-to-decide"
            ? "返招領板：三線齊晒，上板公開定逐戶親口講（主線 B 第六章）"
            : ch6.accepted
              ? `失物招領板（主線 B 第六章三線並行 ${ch6.stepsDone}/6 段）`
              : "失物招領板：主線 B 第六章「三線並行」"
          : chapter === 5
          ? ch5.state === "ready-to-decide"
            ? "返招領板：聽完整真相，寫入檔案定留喺板底（主線 B 第五章）"
            : ch5.accepted
              ? `失物招領板（主線 B 第五章真相碎片 ${ch5.fragmentsDone}/3）`
              : "失物招領板：主線 B 第五章「真相篇 · 邊個喺度等」"
          : chapter === 4
          ? ch4.state === "ready-to-decide"
            ? "返招領板：送佢上車定留燈等下一班（主線 B 第四章）"
            : ch4.accepted
              ? `失物招領板（主線 B 第四章乘客痕跡 ${ch4.tracesDone}/3）`
              : "失物招領板：主線 B 第四章「唔喺地圖上面嘅站」"
          : chapter === 3
          ? ch3.state === "ready-to-decide"
            ? "返招領板：敲鑼報站定靜靜陪等（主線 B 第三章）"
            : ch3.accepted
              ? `失物招領板（主線 B 第三章回聲 ${ch3.echoesDone}/3）`
              : "失物招領板：主線 B 第三章「回聲站」"
          : chapter === 2
          ? ch2.state === "ready-to-decide"
            ? "返招領板：寫名定留白（主線 B 第二章）"
            : ch2.accepted
              ? `失物招領板（主線 B 第二章 ${ch2.cluesDone}/3）`
              : "失物招領板：主線 B 第二章「未寫名嘅失物」"
          : ch1.state === "ready-to-return"
            ? "返失物招領板交還銅鎖匙（主線 B）"
            : ch1.accepted
              ? "失物招領板（主線 B 進行中）"
              : "失物招領板：主線 B「失物與回聲」",
      kind: "main" as const,
    },
    ...(chapter === 1 && ch1.accepted && !ch1.hasLost
      ? [
          {
            id: "mainlineb:lost",
            x: MAINLINE_B_CH1.lost.x,
            z: MAINLINE_B_CH1.lost.z,
            color: "#ffb02e",
            label: MAINLINE_B_CH1.lost.label,
            kind: "main" as const,
          },
        ]
      : []),
    ...(chapter === 1 && ch1.accepted && !ch1.hasEcho
      ? [
          {
            id: "mainlineb:echo",
            x: MAINLINE_B_CH1.echo.x,
            z: MAINLINE_B_CH1.echo.z,
            color: "#2ec4d8",
            label: MAINLINE_B_CH1.echo.label,
            kind: "main" as const,
          },
        ]
      : []),
    ...(chapter === 2 && ch2.accepted && !ch2.hasTicket
      ? [
          {
            id: "mainlineb:ticket",
            x: MAINLINE_B_CH2.ticket.x,
            z: MAINLINE_B_CH2.ticket.z,
            color: "#ffb02e",
            label: MAINLINE_B_CH2.ticket.label,
            kind: "main" as const,
          },
        ]
      : []),
    ...(chapter === 2 && ch2.accepted && !ch2.hasAnnouncement
      ? [
          {
            id: "mainlineb:announcement",
            x: MAINLINE_B_CH2.announcement.x,
            z: MAINLINE_B_CH2.announcement.z,
            color: "#2ec4d8",
            label: MAINLINE_B_CH2.announcement.label,
            kind: "main" as const,
          },
        ]
      : []),
    ...(chapter === 2 && ch2.accepted && !ch2.hasWitness
      ? [
          {
            id: "mainlineb:witness",
            x: MAINLINE_B_CH2.witness.x,
            z: MAINLINE_B_CH2.witness.z,
            color: "#3ec98f",
            label: MAINLINE_B_CH2.witness.label,
            kind: "main" as const,
          },
        ]
      : []),
    ...(chapter === 3 && ch3.currentEcho
      ? [
          {
            id: `mainlineb:${ch3.currentEcho.id}`,
            x: ch3.currentEcho.x,
            z: ch3.currentEcho.z,
            color: "#9a6ae0",
            label: ch3.currentEcho.label,
            kind: "main" as const,
          },
        ]
      : []),
    ...(chapter === 5 && ch5.accepted
      ? ch5.remainingFragments.map((fragment) => ({
          id: `mainlineb:${fragment.id}`,
          x: fragment.x,
          z: fragment.z,
          color: "#3ec98f",
          label: fragment.label,
          kind: "main" as const,
        }))
      : []),
    // 第六章三線並行：三條線可做嗰段標記同時出（最多三個），
    // 玩家自己揀先做邊條、交錯做，唔俾單一目標鎖死次序。
    ...(chapter === 6 && ch6.accepted
      ? ch6.availableSteps.map((step) => ({
          id: `mainlineb:${step.id}`,
          x: step.x,
          z: step.z,
          color:
            step.thread === "street"
              ? "#f2506e"
              : step.thread === "market"
                ? "#f2b83c"
                : "#2ec4d8",
          label: step.label,
          kind: "main" as const,
        }))
      : []),

  ];
}
