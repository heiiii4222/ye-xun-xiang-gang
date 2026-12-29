// ============================================================
// 夜巡香港 — 更樓夜市（v0.11.0 夜市新區／v0.12.0 熟客印章）
// ============================================================
// 更樓橫巷四個檔口喺更樓燈著（sq-lane3 完成）之後開檔。
// 純數據 + 純函數，零 React／Three／DOM 依賴，verify-baseline
// 可以直接 import 驗證。檔口座標同 World3D 檔身一一對應：
// body 喺 |x|=9.3，互動標記企行人路邊 |x|=7.6，唔入碰撞盒。
// 夜市小食係下一場戰鬥嘅一次性 buff，同茶餐廳奶茶分開計、
// 可以疊加；同時只可以帶一款，買新款之前要先用咗舊款。
// 熟客印章（v0.12.0）：每次幫襯蓋一個印，集齊 4 個之後
// 之後每款小食平 5 夜巡幣；檔主記得你嚟過幾多次，
// 舊存檔幫襯過邊幾檔會補返做印章，唔會蝕。
// ============================================================

export interface MarketStallDef {
  id: string;
  /** 檔名（招牌字） */
  name: string;
  keeper: string;
  /** 3D 檔身位置（World3D stallDefs 同步） */
  body: { x: number; z: number };
  /** 互動標記位置（行人路邊，唔入檔身碰撞盒） */
  marker: { x: number; z: number };
  canopyColor: number;
  signColor: string;
  greeting: string;
  lore: string;
  item: {
    id: string;
    name: string;
    price: number;
    /** 掣面同對話講明嘅效果，結算共用下面 effects */
    effectText: string;
    effects: {
      courage?: number;
      truth?: number;
      focus?: number;
      revealWeakness?: boolean;
    };
    boughtText: string;
  };
}

export const NIGHT_MARKET_STALLS: readonly MarketStallDef[] = [
  {
    id: "stall-fishball",
    name: "咖喱魚蛋",
    keeper: "魚蛋珍",
    body: { x: -9.3, z: 86 },
    marker: { x: -7.6, z: 86 },
    canopyColor: 0x3e8f72,
    signColor: "#3ec98f",
    greeting:
      "魚蛋珍一邊篤魚蛋一邊笑：「更樓盞燈著返嗰晚，我個爐自己熱咗。黑貓，食串魚蛋先去巡，辣到醒神，膽都大啲。」",
    lore: "魚蛋珍講：「呢條巷以前夜市開到天光，我阿媽嗰檔就係呢個位。更樓熄燈嗰幾年，啲檔一檔一檔拉閘，唔係冇客，係冇人話俾條街知仲有人醒住。而家燈著返，我哋就返嚟喇。」",
    item: {
      id: "buff-fishball",
      name: "咖喱魚蛋一串",
      price: 35,
      effectText: "下一場戰鬥膽量 +4、專注 +1",
      effects: { courage: 4, focus: 1 },
      boughtText:
        "咖喱汁辣到黑貓耳仔豎起，成身暖晒。魚蛋珍塞多粒俾你：「夜巡辛苦，唔好死頂，驚就返嚟食多串。」",
    },
  },
  {
    id: "stall-tongshui",
    name: "芝麻糊糖水",
    keeper: "糖水嬸",
    body: { x: 9.3, z: 90 },
    marker: { x: 7.6, z: 90 },
    canopyColor: 0xd86a5a,
    signColor: "#ff8fab",
    greeting:
      "糖水嬸揭開煲蓋，芝麻香湧出嚟：「黑貓查案用腦多，飲碗芝麻糊，記性好啲，線索拼得快啲。」",
    lore: "糖水嬸講：「我啲糖水煲咗四十年，邊個客鍾意甜啲、邊個唔食芝麻，我全部記得。記得人嘅口味，同記得失物等邊個，係同一回事——都係唔好俾人覺得自己俾人唔記得。」",
    item: {
      id: "buff-tongshui",
      name: "芝麻糊一碗",
      price: 30,
      effectText: "下一場戰鬥入場真相 +6",
      effects: { truth: 6 },
      boughtText:
        "芝麻糊滑到入心，黑貓舔乾淨碗邊。糖水嬸笑：「慢慢飲，查案都係咁，急唔嚟，記得清先最緊要。」",
    },
  },
  {
    id: "stall-lantern",
    name: "紙燈籠",
    keeper: "燈籠輝",
    body: { x: -9.3, z: 98 },
    marker: { x: -7.6, z: 98 },
    canopyColor: 0xe8a84d,
    signColor: "#ffb84d",
    greeting:
      "燈籠輝拎起一盞細紙燈籠，入面點住暖黃光：「呢盞唔係照路，係照怪事嘅心事。拎住入場，一眼睇穿佢驚乜。」",
    lore: "燈籠輝講：「紙燈籠嘅光唔勁，但啱啱好照到人唔敢講嗰句。更樓嗰盞大燈照成條街，我呢盞細嘅，照一隻怪事就夠。黑貓，你拎住佢，唔好用嚟嚇人，用嚟睇清。」",
    item: {
      id: "buff-lantern",
      name: "細紙燈籠一盞",
      price: 40,
      effectText: "下一場戰鬥開場揭示弱點",
      effects: { revealWeakness: true },
      boughtText:
        "紙燈籠喺黑貓爪邊輕輕搖，暖光照住前路。燈籠輝講：「光唔使大，照得清就得。去啦，查完返嚟話我知佢驚乜。」",
    },
  },
  {
    id: "stall-oldthings",
    name: "舊物檔",
    keeper: "舊物伯",
    body: { x: 9.3, z: 104 },
    marker: { x: 7.6, z: 104 },
    canopyColor: 0x51648f,
    signColor: "#7ce7f5",
    greeting:
      "舊物伯推一推眼鏡，檔上面舊車票、舊報紙、舊相排到整整齊齊：「黑貓，買疊舊報紙返去睇，查案之前做功課，專注啲。」",
    lore: "舊物伯講：「我賣嘅唔係舊嘢，係人哋唔記得自己留低過嘅嘢。車票、報紙、相，全部等緊主人返嚟認。認唔返都唔緊要，有人記得佢哋存在過，就唔算消失。」",
    item: {
      id: "buff-oldpaper",
      name: "舊報紙一疊",
      price: 30,
      effectText: "下一場戰鬥專注 +2",
      effects: { focus: 2 },
      boughtText:
        "舊報紙油墨味入鼻，黑貓逐版翻，記低幾宗舊傳聞嘅日期。舊物伯點頭：「做足功課嘅夜巡者，先唔會俾怪事牽住走。」",
    },
  },
] as const;

export const MARKET_ITEM_IDS: ReadonlySet<string> = new Set(
  NIGHT_MARKET_STALLS.map((s) => s.item.id),
);

export function marketStallById(id: string): MarketStallDef | undefined {
  return NIGHT_MARKET_STALLS.find((s) => s.id === id);
}

export function marketItemById(
  itemId: string | null | undefined,
): MarketStallDef["item"] | undefined {
  if (!itemId) return undefined;
  return NIGHT_MARKET_STALLS.find((s) => s.item.id === itemId)?.item;
}

/** 夜市開檔閘門：更樓燈著（更樓橫巷第三段完成）先開檔。 */
export function nightMarketOpen(questsDone: readonly string[]): boolean {
  return questsDone.includes("sq-lane3");
}

/** 存檔入面嘅夜市狀態：帶住邊款 buff、幫襯過邊幾檔、
 *  熟客印章總數同逐檔幫襯次數（檔主記得你）。 */
export interface MarketState {
  buff: string | null;
  bought: string[];
  stamps: number;
  visits: Record<string, number>;
}

export const EMPTY_MARKET: MarketState = {
  buff: null,
  bought: [],
  stamps: 0,
  visits: {},
};

/** 熟客印章門檻同折扣：集齊 4 個印，之後每款平 5 幣。 */
export const MARKET_LOYALTY_STAMPS = 4;
export const MARKET_LOYALTY_DISCOUNT = 5;

const clampCount = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.min(9999, Math.floor(value)))
    : 0;

/** 遷移驗證：未知 buff／檔口清走；舊存檔冇印章欄嗰陣，
 *  用幫襯過嘅檔數補返印章同逐檔次數，唔蝕舊進度。
 *  未知子欄位（未來版夜市狀態）原封保留（v0.12.1），
 *  舊版讀寫唔准丟棄到進度倒退；危險 key 唔保留。 */
export function normalizeMarket(raw: unknown): MarketState {
  if (!raw || typeof raw !== "object")
    return { buff: null, bought: [], stamps: 0, visits: {} };
  const r = raw as Partial<MarketState>;
  const stallIds = new Set(NIGHT_MARKET_STALLS.map((s) => s.id));
  const bought = Array.isArray(r.bought)
    ? [...new Set(r.bought.filter((id): id is string => typeof id === "string" && stallIds.has(id)))]
    : [];
  const visits: Record<string, number> = {};
  if (r.visits && typeof r.visits === "object") {
    for (const stall of NIGHT_MARKET_STALLS) {
      const count = clampCount((r.visits as Record<string, unknown>)[stall.id]);
      if (count > 0) visits[stall.id] = count;
    }
  }
  for (const id of bought) {
    if (!visits[id]) visits[id] = 1;
  }
  const visitTotal = Object.values(visits).reduce((sum, n) => sum + n, 0);
  const market: MarketState = {
    buff:
      typeof r.buff === "string" && MARKET_ITEM_IDS.has(r.buff) ? r.buff : null,
    bought,
    stamps: Math.max(clampCount(r.stamps), bought.length, visitTotal),
    visits,
  };
  const knownKeys = new Set(["buff", "bought", "stamps", "visits"]);
  let preserved = 0;
  for (const [key, value] of Object.entries(r)) {
    if (knownKeys.has(key) || key === "__proto__" || key === "constructor" || key === "prototype") {
      continue;
    }
    (market as unknown as Record<string, unknown>)[key] = value;
    if (++preserved >= 16) break;
  }
  return market;
}

export interface MarketLoyalty {
  stamps: number;
  needed: number;
  active: boolean;
  discount: number;
  remaining: number;
}

export function marketLoyalty(market: MarketState): MarketLoyalty {
  const stamps = clampCount(market.stamps);
  const active = stamps >= MARKET_LOYALTY_STAMPS;
  return {
    stamps,
    needed: MARKET_LOYALTY_STAMPS,
    active,
    discount: active ? MARKET_LOYALTY_DISCOUNT : 0,
    remaining: Math.max(0, MARKET_LOYALTY_STAMPS - stamps),
  };
}

/** 實際售價：熟客印章齊咗平 5 幣，顯示同結算共用呢條式。 */
export function marketPrice(
  stall: MarketStallDef,
  market: MarketState,
): number {
  return Math.max(1, stall.item.price - marketLoyalty(market).discount);
}

/** 檔主招呼：幫襯得多，檔主記得你嘅口味同習慣。 */
export function marketKeeperGreeting(
  stall: MarketStallDef,
  market: MarketState,
): string {
  const visits = clampCount(market.visits[stall.id]);
  if (visits >= 3) {
    return `${stall.keeper}一見黑貓就笑：「熟客嚟喇，今晚照舊？」${stall.greeting}`;
  }
  if (visits >= 1) {
    return `${stall.keeper}點頭：「黑貓，又嚟巡夜市呀？上次嗰款啱唔啱口味？」${stall.greeting}`;
  }
  return stall.greeting;
}

export type MarketBuyResult =
  | {
      ok: true;
      coins: number;
      market: MarketState;
      stall: MarketStallDef;
      pricePaid: number;
      stamps: number;
      loyaltyUnlocked: boolean;
    }
  | { ok: false; reason: "unknown-stall" | "buff-active" | "not-enough-coins" };

/**
 * 買夜市小食（純函數）：同時只帶一款 buff，唔夠幣唔扣錢。
 * App 只負責將結果寫入 game state 同出對話，判定全部喺呢度，
 * 顯示價錢／效果同結算永遠同一份數據。
 */
export function buyMarketItem(
  coins: number,
  market: MarketState,
  stallId: string,
): MarketBuyResult {
  const stall = marketStallById(stallId);
  if (!stall) return { ok: false, reason: "unknown-stall" };
  if (market.buff) return { ok: false, reason: "buff-active" };
  const pricePaid = marketPrice(stall, market);
  if (coins < pricePaid) return { ok: false, reason: "not-enough-coins" };
  const before = marketLoyalty(market);
  const stamps = before.stamps + 1;
  return {
    ok: true,
    coins: coins - pricePaid,
    market: {
      buff: stall.item.id,
      bought: market.bought.includes(stall.id)
        ? market.bought
        : [...market.bought, stall.id],
      stamps,
      visits: {
        ...market.visits,
        [stall.id]: clampCount(market.visits[stall.id]) + 1,
      },
    },
    stall,
    pricePaid,
    stamps,
    loyaltyUnlocked: !before.active && stamps >= MARKET_LOYALTY_STAMPS,
  };
}
