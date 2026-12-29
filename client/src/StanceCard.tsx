// 成長頁「夜巡打法」卡（v0.16.0 燈火配裝）：四種打法免費切換，
// 好處代價並排寫明，共鳴狀態即時顯示，唔使估邊種勁。
import { STANCES, stanceResonance, type StanceId } from "./game/stance";
import type { EquippedSlots } from "./game/growth";

export function StanceCard({
  stance,
  equippedSlots,
  equippedTalents,
  onSelect,
}: {
  stance: StanceId;
  equippedSlots: EquippedSlots;
  equippedTalents: readonly string[];
  onSelect: (stance: StanceId) => void;
}) {
  return (
    <div className="glass clip-corner mb-4 p-4" aria-label="夜巡打法">
      <h2 className="font-serif text-lg font-black">
        <span className="neon-cyan-text">夜巡打法 · 燈火配裝</span>
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
        打法綁住戰鬥燈火同暴露值：開燈查案、熄燈潛行、定係借眾目之勢，
        每種都有強勢狀態同明碼實價嘅代價。免費切換，戰鬥外隨時換，
        下一場即刻生效；裝啱指定裝備或者天賦仲有共鳴加成。
      </p>
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {STANCES.map((def) => {
          const selected = stance === def.id;
          const resonance = stanceResonance(def.id, equippedSlots, equippedTalents);
          return (
            <button
              key={def.id}
              type="button"
              aria-pressed={selected}
              aria-label={`夜巡打法${def.name}${selected ? "（使用中）" : ""}`}
              onClick={() => onSelect(def.id)}
              className={`min-h-11 rounded-2xl border-[3px] p-3 text-left ${
                selected
                  ? "border-[#6b4226] bg-[#ffe9a3] shadow-[0_4px_0_rgba(74,44,26,.55)]"
                  : "border-[#6b4226]/40 bg-white/40"
              }`}
            >
              <span className="flex items-baseline justify-between gap-2">
                <b className="text-base font-black">
                  {def.glyph} {def.name}
                </b>
                <span className="shrink-0 text-xs font-black">
                  {selected ? "使用中 ✓" : "撳嚟切換"}
                </span>
              </span>
              <span className="mt-0.5 block text-xs font-bold text-[var(--dim)]">
                {def.tagline}
              </span>
              <span className="mt-1.5 block text-sm leading-relaxed">{def.benefit}</span>
              <span className="mt-1 block text-sm leading-relaxed text-[#a85e00]">
                代價：{def.cost}
              </span>
              {def.id !== "balanced" && (
                <span
                  className={`mt-1.5 block rounded-lg px-2 py-1 text-xs font-bold ${
                    resonance ? "bg-[#3ec98f]/25" : "bg-black/5 text-[var(--dim)]"
                  }`}
                >
                  {resonance ? `共鳴生效中：${def.resonanceText}` : `共鳴未生效：${def.resonanceHint}`}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
