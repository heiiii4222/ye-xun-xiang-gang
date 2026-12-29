// 「唯一而家下一步」顯示行（v0.13.0）：任務頁最頂一行至兩行，
// 類別標籤＋指引文字；冇目標就成行隱藏。推導喺 game/nextStep.ts
// 唯讀重算，呢度只負責顯示，唔另加浮層／遮罩，唔遮黑貓同操作掣。
import { deriveNextStep } from "./game/nextStep";
import type { GameState } from "./game/save";

export function NextStepLine({
  game,
  trackMainlineB,
}: {
  game: GameState;
  trackMainlineB: boolean;
}) {
  const next = deriveNextStep(game, { trackMainlineB });
  if (!next) return null;
  return (
    <div className="glass clip-corner flex items-start gap-2.5 px-3.5 py-3">
      <span className="mt-0.5 shrink-0 rounded-full bg-[#f2506e] px-2 py-0.5 text-[11px] font-black text-white">
        {next.category}
      </span>
      <p className="line-clamp-2 min-w-0 text-sm font-bold leading-snug">
        而家下一步：{next.text}
      </p>
    </div>
  );
}
