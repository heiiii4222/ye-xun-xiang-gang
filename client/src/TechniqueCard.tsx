// 成長頁「夜巡技法」卡（v0.19.0 B 技能）：三線共用工具，
// 唔係門檻——邊條線未做都用得，主線冇一處要求用技法。
import { TECHNIQUES, techniqueUnlocked } from "./game/technique";

export function TechniqueCard({ clearedCount }: { clearedCount: number }) {
  return (
    <div className="glass clip-corner mb-4 p-4" aria-label="夜巡技法">
      <h2 className="font-serif text-lg font-black">
        <span className="neon-cyan-text">夜巡技法 · 三線共用工具</span>
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
        三招分別借街坊線、夜市線、海邊線嘅味道，但唔綁任何一條線：
        邊條線未做、邊種職業、邊種打法都用得，主線同結局冇一處
        要求用技法先過到——係工具，唔係門檻。戰鬥「更多招式」入面用，
        每場每招一次、專注 −1，唔打斷蓄力。解鎖只睇結咗幾多宗案，
        唔使另外存檔。
      </p>
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {TECHNIQUES.map((def) => {
          const unlocked = techniqueUnlocked(def.id, clearedCount);
          return (
            <div
              key={def.id}
              className={`rounded-2xl border-[3px] p-3 ${
                unlocked
                  ? "border-[#6b4226] bg-[#ffe9a3]/60"
                  : "border-[#6b4226]/40 bg-white/40 opacity-75"
              }`}
              aria-label={`夜巡技法${def.name}${unlocked ? "（已解鎖）" : `（未解鎖，結 ${def.unlockCleared} 宗案解鎖）`}`}
            >
              <span className="flex items-baseline justify-between gap-2">
                <b className="text-base font-black">
                  {def.glyph} {def.name}
                </b>
                <span className="shrink-0 text-xs font-black">
                  {unlocked ? "已解鎖 ✓" : `結 ${def.unlockCleared} 宗案解鎖`}
                </span>
              </span>
              <span className="mt-0.5 block text-xs font-bold text-[var(--dim)]">
                {def.line}味道 · 三線共用
              </span>
              <span className="mt-1.5 block text-sm leading-relaxed">{def.effect}</span>
              <span className="mt-1 block text-sm leading-relaxed text-[#a85e00]">
                代價：{def.cost}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
