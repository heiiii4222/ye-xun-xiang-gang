// 任務頁新區卡（v0.14.0 海邊夜話）：未解鎖講明點開，
// 解鎖後顯示主鏈／街坊委託／海玻璃進度同下一目標。
import { SIDE_QUESTS } from "./game/quests";
import {
  SEASIDE_MAIN_CHAIN,
  SEASIDE_OPTIONAL_QUESTS,
  SEASIDE_TIDE_CHAIN,
  seasideNextStepText,
  seasideProgress,
  seasideTideNextStepText,
} from "./game/seaside";
import { tideProgress } from "./game/tide";

export function SeasideCard({
  questsDone,
  collected,
  tideChip,
}: {
  questsDone: readonly string[];
  collected: readonly string[];
  /** 而家潮汐一句（App 即時傳入，任務卡都睇到邊條路開） */
  tideChip?: string;
}) {
  const p = seasideProgress(questsDone, collected);
  const titleOf = (id: string) =>
    SIDE_QUESTS.find((q) => q.id === id)?.title.replace(/^海邊(夜話|街坊)：?/, "") ??
    id;
  return (
    <div className="glass clip-corner p-4">
      <h2 className="font-serif text-xl font-black">
        <span className="neon-cyan-text">海邊夜話</span>
        <span className="ml-2 text-sm font-normal text-white/60">
          {p.open ? "新區已開放" : "霧簾未散"}
        </span>
      </h2>
      {p.open ? (
        <>
          <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
            更樓以北海濱長廊：潮汐門、木板長廊、小艇碼頭、望海貓道、海邊士多、燈塔同潮鐘。
            五段主委託鏈聽海點等人，街坊委託可選唔卡進度。
          </p>
          <p className="mt-2 rounded-xl border border-[#2ec4d8]/60 bg-[#2ec4d8]/15 px-3 py-2 text-sm font-bold">
            主鏈 {p.mainDone}/{SEASIDE_MAIN_CHAIN.length} · 街坊委託 {p.optionalDone}/
            {SEASIDE_OPTIONAL_QUESTS.length} · 海玻璃 {p.glass}/{p.glassNeed}
            <span className="block text-xs font-normal text-[var(--dim)]">
              {seasideNextStepText(questsDone, collected)}
            </span>
          </p>
          <ul className="mt-2 space-y-1.5 text-sm">
            {SEASIDE_MAIN_CHAIN.map((id, i) => (
              <li key={id} className="flex flex-wrap items-baseline gap-x-2">
                <b>
                  {questsDone.includes(id) ? "✓" : `${i + 1}.`} {titleOf(id)}
                </b>
                <span className="text-[var(--dim)]">
                  {questsDone.includes(id)
                    ? "完成"
                    : p.nextQuestId === id
                      ? "而家做呢段（探索入新區跟金燈籠）"
                      : "未解鎖"}
                </span>
              </li>
            ))}
            {SEASIDE_OPTIONAL_QUESTS.map((id) => (
              <li key={id} className="flex flex-wrap items-baseline gap-x-2">
                <b>
                  {questsDone.includes(id) ? "✓" : "·"} {titleOf(id)}
                </b>
                <span className="text-[var(--dim)]">
                  {questsDone.includes(id) ? "完成" : "街坊委託（可選）"}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-3 rounded-xl border border-[#f2b83c]/70 bg-[#f2b83c]/15 px-3 py-2">
            <p className="text-sm font-black">
              潮汐岔路（可選加分，唔係主線必做） {p.tideDone}/{SEASIDE_TIDE_CHAIN.length} · 潮痕 {p.tideMarks}/6
              （低路 {tideProgress(collected).lowMarks}/3 · 高路 {tideProgress(collected).highMarks}/3）
            </p>
            {tideChip && (
              <p className="mt-0.5 text-xs font-bold text-[#0e5a6e]">{tideChip}</p>
            )}
            <p className="mt-0.5 text-xs leading-relaxed text-[var(--dim)]">
              {seasideTideNextStepText(questsDone, collected)}
              潮水兩分鐘一週期：退潮東邊礁石路露出、漲潮西邊貓道倒影照出潮痕，
              任集三個完成岔路委託，唔使等潮，漲潮行礁石路只係慢啲唔封路。唔查潮痕都唔卡主線（第六章海邊線任何潮汐都做得），潮痕只係加分同額外獎勵。
            </p>
            <ul className="mt-1.5 space-y-1 text-sm">
              {SEASIDE_TIDE_CHAIN.map((id, i) => (
                <li key={id} className="flex flex-wrap items-baseline gap-x-2">
                  <b>
                    {questsDone.includes(id) ? "✓" : `${i + 1}.`}{" "}
                    {SIDE_QUESTS.find((q) => q.id === id)?.title.replace(/^潮汐岔路/, "") ?? id}
                  </b>
                  <span className="text-[var(--dim)]">
                    {questsDone.includes(id)
                      ? "完成"
                      : p.nextTideQuestId === id
                        ? "而家做呢段"
                        : "未解鎖"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <p className="mt-2 text-xs text-[var(--dim)]">
            入口喺更樓夜市以北行過潮汐門；碼頭向東伸出海面，望海貓道跟金邊斜坡上去，
            燈塔同潮鐘喺長廊最北。海玻璃一粒喺貓道高處、一粒喺碼頭。
          </p>
        </>
      ) : (
        <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
          更樓以北有一片霧，霧入面有海浪聲同燈塔光。做完更樓橫巷連鎖三段
          （同更叔傾偈 → 搵齊五條燈芯 → 更樓底點燈），更樓燈著、夜市開檔，
          霧簾就會散開，露出新區「海邊夜話」：海濱長廊、小艇碼頭、燈塔同潮鐘，
          五段新委託鏈等緊你。
        </p>
      )}
    </div>
  );
}

/** 圖鑑貼紙簿「海邊夜話 · 潮鐘」貼紙（完成主鏈第五段貼上，彩邊）。 */
export function seasideSticker(questsDone: readonly string[], open: boolean) {
  const main = SEASIDE_MAIN_CHAIN.filter((id) => questsDone.includes(id)).length;
  return {
    id: "seaside-tide-bell", glyph: "潮", name: "海邊夜話 · 潮鐘",
    got: questsDone.includes("sq-sea5"), tier: "rainbow" as const,
    desc: "海邊夜話五段主鏈完成：潮汐婆婆、海玻璃、冇人小艇、燈塔守夜人同潮鐘。敲鐘定留燈，海都記得有人等。",
    hint: open
      ? `主鏈 ${main}/5：入更樓以北新區跟金燈籠，長廊、碼頭、燈塔逐段做。`
      : "先點著更樓盞燈散開霧簾，入海邊夜話做五段主委託鏈。",
    color: "#2ec4d8",
  };
}

/** 圖鑑貼紙簿「潮汐岔路 · 兩條路」貼紙（岔路三段完成貼上）。 */
export function tideSticker(
  questsDone: readonly string[],
  collected: readonly string[],
  open: boolean,
) {
  const prog = tideProgress(collected);
  return {
    id: "tide-fork", glyph: "岔", name: "潮汐岔路 · 兩條路",
    got: questsDone.includes("sq-tide3"), tier: "rainbow" as const,
    desc: prog.allMarks
      ? "退潮礁石路同漲潮貓道高路六個潮痕全集：低處聽到人，高處睇到船，兩條路都行過，先叫夜巡。"
      : "潮汐岔路完成：退潮貼海行、漲潮企高望，任集三個潮痕，邊條路都返到潮鐘。",
    hint: open
      ? `潮痕 ${prog.marks}/6（可選加分，唔係主線必做）：跟潮汐芯片行而家開嗰條路，任集三個完成岔路，六個全集有額外獎勵。`
      : "先點著更樓盞燈入海邊夜話，同潮汐婆婆傾偈之後去查潮汐石碑。",
    color: "#f2b83c",
  };
}
