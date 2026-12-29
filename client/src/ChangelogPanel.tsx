import { useState } from "react";
import { CHANGELOG, GAME_VERSION } from "./game/changelog";

/**
 * 遊戲更新日誌（v0.9.1 新增）：標題畫面同存檔頁共用。
 * 每版寫齊版本／日期／標題／新增／修復／調整／已知問題／存檔相容，
 * 最新版預設展開，舊版撳先開，手機直版一欄睇晒。
 */
export function ChangelogPanel() {
  const [openVersion, setOpenVersion] = useState<string>(GAME_VERSION);
  const sections: { key: "added" | "fixed" | "adjusted" | "knownIssues"; label: string }[] = [
    { key: "added", label: "新增" },
    { key: "fixed", label: "修復" },
    { key: "adjusted", label: "調整" },
    { key: "knownIssues", label: "已知問題" },
  ];
  return (
    <section aria-label={`遊戲更新日誌，而家係 ${GAME_VERSION}`} className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h2 className="font-serif text-xl font-black">
          <span className="neon-cyan-text">更新日誌</span>
        </h2>
        <p className="text-sm font-black text-[#ffe9a3] [text-shadow:1px_1px_0_rgba(74,44,26,0.9),0_2px_8px_rgba(0,0,0,0.7)]">而家係 {GAME_VERSION}</p>
      </div>
      {CHANGELOG.map((entry) => {
        const open = openVersion === entry.version;
        return (
          <article key={entry.version} className="glass clip-corner p-4">
            <button
              type="button"
              aria-expanded={open}
              aria-label={`${open ? "收起" : "展開"} ${entry.version} 更新日誌：${entry.title}`}
              onClick={() => setOpenVersion(open ? "" : entry.version)}
              className="flex min-h-11 w-full items-center gap-2 text-left"
            >
              <span className="talisman shrink-0 rounded-md px-2 py-1 text-sm">
                {entry.version}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-serif font-black leading-snug">{entry.title}</span>
                <span className="block text-xs font-bold opacity-70">{entry.date}</span>
              </span>
              <span aria-hidden className="shrink-0 text-sm font-black">
                {open ? "▾ 收起" : "▸ 展開"}
              </span>
            </button>
            {open && (
              <div className="mt-2 space-y-3 text-sm leading-relaxed">
                {sections
                  .filter(({ key }) => entry[key].length > 0)
                  .map(({ key, label }) => (
                  <div key={key}>
                    <h3 className="font-black">{label}</h3>
                    <ul className="mt-1 list-disc space-y-1 pl-5">
                      {entry[key].map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </div>
                ))}
                <div>
                  <h3 className="font-black">存檔相容</h3>
                  <p className="mt-1">{entry.saveCompat}</p>
                </div>
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}
