import {
  NIGHT_MARKET_STALLS,
  marketItemById,
  marketLoyalty,
  marketPrice,
  marketStallById,
  type MarketState,
} from "./game/nightMarket";

/** 任務頁更樓夜市卡（v0.11.0／v0.12.0）：開檔、增益、熟客印章、四檔一覽。 */
export function NightMarketCard({
  open,
  market,
}: {
  open: boolean;
  market: MarketState;
}) {
  const active = marketItemById(market.buff);
  const loyalty = marketLoyalty(market);
  return (
    <div className="glass clip-corner p-4">
      <h2 className="font-serif text-xl font-black">
        <span className="neon-cyan-text">更樓夜市</span>
        <span className="ml-2 text-sm font-normal text-white/60">
          {open ? "開檔中" : "未開檔"}
        </span>
      </h2>
      {open ? (
        <>
          <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
            更樓燈著，四檔開檔。買夜市小食做下一場戰鬥增益（同時只帶一款，同茶餐廳奶茶可以疊加）：
            {active
              ? `而家帶住「${active.name}」（${active.effectText}），入戰自動生效。`
              : "而家未帶任何夜市增益。"}
            已幫襯 {market.bought.length}/{NIGHT_MARKET_STALLS.length} 檔。
          </p>
          <p className="mt-2 rounded-xl border border-[#f2b83c]/60 bg-[#f2b83c]/15 px-3 py-2 text-sm font-bold">
            熟客印章 {loyalty.stamps}/{loyalty.needed}
            {loyalty.active
              ? ` · 熟客價生效：每款小食平 ${loyalty.discount} 夜巡幣`
              : ` · 再幫襯 ${loyalty.remaining} 次，之後每款平 ${5} 夜巡幣`}
            <span className="block text-xs font-normal text-[var(--dim)]">
              每次買小食蓋一個印；檔主會記得你嚟過幾多次，熟客招呼唔同。
            </span>
          </p>
          <ul className="mt-2 space-y-1.5 text-sm">
            {NIGHT_MARKET_STALLS.map((stall) => (
              <li key={stall.id} className="flex flex-wrap items-baseline gap-x-2">
                <b>{stall.name}</b>
                <span className="text-[var(--dim)]">
                  {stall.keeper} · {stall.item.name} {marketPrice(stall, market)} 幣
                  {loyalty.active ? `（熟客價，原價 ${stall.item.price}）` : ""} · {stall.item.effectText}
                  {market.visits[stall.id] ? ` · 幫襯過 ${market.visits[stall.id]} 次 ✓` : ""}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-[var(--dim)]">
            去探索行過牌坊入更樓橫巷，檔口標記撳入去買。開檔連鎖委託三段喺下面街坊小委託入面；主線 B 第四章乘客痕跡都喺檔口問檔主。
          </p>
        </>
      ) : (
        <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
          牌坊以北更樓橫巷四個檔口拉晒閘。做完更樓橫巷連鎖三段（同更叔傾偈 → 搵齊五條燈芯 → 更樓底點燈），
          更樓燈著夜市就開檔：魚蛋、糖水、紙燈籠、舊物四檔，買小食下一場戰鬥有增益。
        </p>
      )}
    </div>
  );
}

/** 檔口對話掣：買小食／聽檔主講故／行開。判定喺 App chooseMarket。 */
export function MarketStallButtons({
  stallId,
  activeBuffName,
  market,
  traceLabel,
  onTrace,
  onBuy,
  onLore,
  onClose,
}: {
  stallId: string;
  activeBuffName: string | null;
  market: MarketState;
  traceLabel?: string | null;
  onTrace?: () => void;
  onBuy: () => void;
  onLore: () => void;
  onClose: () => void;
}) {
  const stall = marketStallById(stallId);
  if (!stall) return null;
  const price = marketPrice(stall, market);
  const stamps = marketLoyalty(market).stamps;
  return (
    <div className="mt-4 space-y-2">
      {traceLabel && onTrace ? (
        <button type="button" onClick={onTrace} className="btn-neon pulse-glow clip-corner min-h-12 w-full px-4 text-left">
          {traceLabel}
          <span className="block text-xs font-bold opacity-90">主線 B 第四章乘客痕跡，問完即時派獎勵</span>
        </button>
      ) : null}
      <button type="button" onClick={onBuy} className="btn-neon clip-corner min-h-12 w-full px-4 text-left">
        買{stall.item.name}（{price} 夜巡幣，{stall.item.effectText}）
        {activeBuffName ? ` — 而家帶住「${activeBuffName}」，用咗先買得` : ` — 蓋熟客印章（而家 ${stamps} 個）`}
      </button>
      <button type="button" onClick={onLore} className="btn-ghost min-h-12 w-full rounded-xl px-4 text-left">
        聽{stall.keeper}講故
      </button>
      <button type="button" onClick={onClose} className="btn-ghost min-h-11 w-full rounded-xl px-4">
        行開去其他檔口
      </button>
    </div>
  );
}

export function Bar({ label, ariaLabel, value, max, gradient }: { label: string; ariaLabel?: string; value: number; max: number; gradient: string }) {
  return (
    <div>
      <div className="flex justify-between text-[11px] font-black tracking-wide">
        <span>{label}</span>
        <span className="tabular-nums">
          {Math.min(max, Math.max(0, value))}/{max}
          {value > max ? <span className="text-[#9a6a00]">（溢出 +{value - max}）</span> : null}
        </span>
      </div>
      <div
        className="mt-0.5 h-2 overflow-hidden rounded-full bg-white/10"
        role="progressbar"
        aria-label={ariaLabel ?? label}
        aria-valuenow={Math.min(max, Math.max(0, value))}
        aria-valuemax={max}
      >
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{
            width: `${Math.max(0, Math.min(100, (value / max) * 100))}%`,
            background: gradient,
            boxShadow: "0 0 12px rgba(255,255,255,0.35)",
          }}
        />
      </div>
    </div>
  );
}
