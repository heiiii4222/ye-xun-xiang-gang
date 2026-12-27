// ============================================================
// 夜巡香港 — 存檔單一出口（v0.9.10 穩定收口）
// ============================================================
// 所有存檔 I/O 只經呢個檔：
//   - 本機三槽輪替備份（寫入＋即時讀返校驗、損毀跳槽）
//   - 舊版單槽備份讀取
//   - server 存檔讀／寫／刪（經注入嘅 transport，呢度唔識
//     邊個 API，只識「讀一份、寫一份、刪一份」）
//   - 匯出碼編碼／解碼（格式同舊版完全相容：YXHK<版>.<base64>）
//   - 存檔操作串行鏈（put 同 delete 排隊，唔互相覆蓋）
// App.tsx 唔准再直接掂 localStorage／server action／btoa，
// 只可以叫呢度嘅函數；verify-baseline 有源碼檢查守住。
// 存檔內容驗證（遷移／ID 修復）喺 game/save.ts，呢度只管
// 搬運同校驗碼，唔識遊戲規則——同 server actions 同一分工。
// ============================================================

/** 本機備份槽數：每次寫入輪去下一槽，最新槽損毀讀返前一槽。 */
export const SAVE_SLOT_COUNT = 3;
export const SLOT_PREFIX = "ye-xun-xiang-gang-save-slot-";
export const LEGACY_SAVE_KEY = "ye-xun-xiang-gang-save-v1";

/** 本機備份寫入節流：行路改位置唔使密密寫槽，最多 4 秒一次，
 *  閂 app 前強制寫（force）。 */
export const LOCAL_BACKUP_THROTTLE_MS = 4000;
/** server 存檔去抖：核心進度變咗等 900ms 先送，連續操作合併。 */
export const SERVER_SAVE_DEBOUNCE_MS = 900;
/** 玩緊嗰陣全槽校驗間隔（寫入時已即刻校驗，呢個係兜底）。 */
export const SAVE_VERIFY_INTERVAL_MS = 300_000;
/** server 寫入失敗退避重試：2 秒起、逐次加、封頂 15 秒。 */
export const SAVE_RETRY_BASE_MS = 2000;
export const SAVE_RETRY_MAX_MS = 15_000;
/** 刪除 server 存檔重試間隔基數（第 n 次失敗等 800×n ms）。 */
export const DELETE_RETRY_BASE_MS = 800;
export const DELETE_MAX_ATTEMPTS = 3;
/** 本機同 server 揀較新嗰份嘅容差：本機要新過 server 超過
 *  1 秒先當本機贏，避免時鐘誤差令舊本機蓋新 server。 */
export const LOCAL_NEWER_TOLERANCE_MS = 1000;

/** 最小儲存介面（window.localStorage 符合；測試用假儲存）。 */
export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SlotInfo {
  slot: number;
  savedAt: number;
  seq: number;
  status: "ok" | "corrupt" | "empty";
  /** 試開呢槽時自動修復嘅 ID 唔一致（冇就空） */
  repairs?: string[];
  /** 原存檔版本同遷移路徑（舊槽遷移報告） */
  fromVersion?: number;
  migrations?: string[];
  /** 試開失敗原因（未來版／損毀分清，唔當普通壞槽） */
  openError?: string;
}

/** 試開存檔文字嘅結果形狀（game/save.ts tryOpenSaveTextDetailed
 *  符合呢個形狀；gateway 用泛型，唔綁死 GameState）。 */
export type OpenSaveText<G> = (
  text: string,
) =>
  | { ok: true; game: G; repairs: string[]; fromVersion: number; migrations: string[] }
  | { ok: false; message: string };

/** FNV-1a 校驗碼：寫槽同讀槽共用，截斷／寫壞即刻驗得出。 */
export function checksumSaveText(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** 存檔序列化唯一入口：三槽、server、匯出碼全部用同一份文字，
 *  唔會出現「槽入面一份、server 另一份」嘅格式漂移。 */
export function serializeSaveState(state: unknown): string {
  return JSON.stringify(state);
}

/** 核心進度指紋（唔計位置）：淨係行路改位置唔打 server，
 *  本機三槽已經記低，閂 app 前強制同步。 */
export function serializeSaveCore(state: object): string {
  return JSON.stringify({ ...state, pos: undefined });
}

/** 讀全部本機槽：逐槽校驗碼＋試開，損毀／未來版標明原因，
 *  唔 throw——邊槽壞、點解壞，SlotInfo 寫明俾 UI 報告。 */
export function readLocalSlots<G>(
  storage: SaveStorage,
  open: OpenSaveText<G>,
): (SlotInfo & { game: G | null })[] {
  const out: (SlotInfo & { game: G | null })[] = [];
  for (let slot = 0; slot < SAVE_SLOT_COUNT; slot++) {
    try {
      const raw = storage.getItem(SLOT_PREFIX + slot);
      if (!raw) {
        out.push({ slot, savedAt: 0, seq: 0, status: "empty", game: null });
        continue;
      }
      const parsed = JSON.parse(raw) as {
        savedAt?: number; seq?: number; checksum?: string; state?: string;
      };
      const savedAt = typeof parsed.savedAt === "number" ? parsed.savedAt : 0;
      const seq = typeof parsed.seq === "number" ? parsed.seq : 0;
      if (typeof parsed.state !== "string" || parsed.checksum !== checksumSaveText(parsed.state)) {
        out.push({ slot, savedAt, seq, status: "corrupt", game: null });
        continue;
      }
      // 試開：同 server／匯出碼共用入口，遷移 + ID 修復報告一齊返；
      // 未來版槽標明原因，讀檔跳過但唔當損毀咁靜靜雞覆寫。
      const opened = open(parsed.state);
      out.push({
        slot, savedAt, seq,
        status: opened.ok ? "ok" : "corrupt",
        game: opened.ok ? opened.game : null,
        repairs: opened.ok ? opened.repairs : [],
        fromVersion: opened.ok ? opened.fromVersion : undefined,
        migrations: opened.ok ? opened.migrations : [],
        openError: opened.ok ? undefined : opened.message,
      });
    } catch {
      // JSON 截斷都盡量撈返 seq/savedAt，判斷係咪最新槽損毀
      let seq = 0;
      let savedAt = 0;
      try {
        const raw = storage.getItem(SLOT_PREFIX + slot) ?? "";
        seq = Number(/"seq"\s*:\s*(\d+)/.exec(raw)?.[1] ?? 0);
        savedAt = Number(/"savedAt"\s*:\s*(\d+)/.exec(raw)?.[1] ?? 0);
      } catch {
        /* 撈唔到就當未知序號 */
      }
      out.push({ slot, savedAt, seq, status: "corrupt", game: null });
    }
  }
  return out;
}

/** 寫一槽並即刻讀返校驗：驗證通過回 true；校驗唔過回 false
 *  （呼叫方寫下一槽）；儲存本身出錯（滿／唔俾用）就 throw，
 *  呼叫方跳過本機備份、server 照行。 */
export function writeLocalSlot(
  storage: SaveStorage,
  slot: number,
  seq: number,
  text: string,
  savedAt: number,
): boolean {
  storage.setItem(
    SLOT_PREFIX + slot,
    JSON.stringify({ savedAt, seq, checksum: checksumSaveText(text), state: text }),
  );
  const back = storage.getItem(SLOT_PREFIX + slot);
  const parsed = back ? (JSON.parse(back) as { checksum?: string; state?: string }) : null;
  return parsed?.state === text && parsed.checksum === checksumSaveText(text);
}

/** 清走全部本機存檔（舊單槽＋三槽）：匯入／刪除先叫。 */
export function clearLocalSaveSlots(storage: SaveStorage): void {
  storage.removeItem(LEGACY_SAVE_KEY);
  for (let i = 0; i < SAVE_SLOT_COUNT; i++) storage.removeItem(SLOT_PREFIX + i);
}

/** 舊版單槽備份：三槽冇可用嗰陣先讀，讀到之後寫入自動入三槽。
 *  壞咗／冇就回 null，唔 throw。 */
export function readLegacyLocalSave<G>(
  storage: SaveStorage,
  open: OpenSaveText<G>,
): { opened: ReturnType<OpenSaveText<G>> & { ok: true }; savedAt: number } | null {
  try {
    const raw = storage.getItem(LEGACY_SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; state?: string };
    if (typeof parsed.state !== "string") return null;
    const opened = open(parsed.state);
    if (!opened.ok) return null;
    return {
      opened,
      savedAt: typeof parsed.savedAt === "number" ? parsed.savedAt : 0,
    };
  } catch {
    return null;
  }
}

export interface LocalSaveSelection<G> {
  newestValid: (SlotInfo & { game: G | null }) | undefined;
  newestAny: (SlotInfo & { game: G | null }) | undefined;
  corruptSlot: (SlotInfo & { game: G | null }) | undefined;
  /** 最新槽損毀、要讀返前一槽（UI 要提示玩家） */
  fellBack: boolean;
}

/** 三槽揀檔規則（純函數）：序號最新而且校驗通過嗰槽贏；
 *  最新槽損毀（或者截斷到連序號都撈唔到）就標 fellBack。 */
export function selectLocalSave<G>(
  slots: readonly (SlotInfo & { game: G | null })[],
): LocalSaveSelection<G> {
  const valid = slots.filter((x) => x.status === "ok" && x.game);
  const newestValid = [...valid].sort((a, b) => b.seq - a.seq || b.savedAt - a.savedAt)[0];
  const newestAny = [...slots].sort((a, b) => b.seq - a.seq || b.savedAt - a.savedAt)[0];
  const corruptSlot =
    slots.find((x) => x.status === "corrupt" && x.seq === 0) ??
    (newestAny?.status === "corrupt" ? newestAny : undefined);
  const fellBack = Boolean(
    corruptSlot && newestValid && (corruptSlot.seq > newestValid.seq || corruptSlot.seq === 0),
  );
  return { newestValid, newestAny, corruptSlot, fellBack };
}

/** 本機係咪明顯新過 server（斷網期間玩咗先算，容差 1 秒）。 */
export function isLocalSaveNewer(localAt: number, serverAt: number): boolean {
  return localAt > serverAt + LOCAL_NEWER_TOLERANCE_MS;
}

// ---------- 匯出碼（格式凍結：YXHK<存檔版>.<UTF-8 base64>）----------

function bytesToBase64(bytes: Uint8Array): string {
  // 逐 byte 拼 binary string（唔 spread 成個陣列入 fromCharCode，
  // 大輸入會爆 call stack；存檔文字細，逐 byte 夠快又穩陣）
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** 匯出碼編碼：同舊版 btoa(unescape(encodeURIComponent(...)))
 *  逐 byte 相同（都係 UTF-8 bytes 嘅 base64），舊碼照樣匯入到，
 *  新碼舊版都讀到。 */
export function encodeExportCode(saveText: string, version: number): string {
  return `YXHK${version}.${bytesToBase64(new TextEncoder().encode(saveText))}`;
}

/** 匯出碼解碼：剝走 YXHK<版>. 前綴（冇前綴都試），還原存檔文字。
 *  格式唔啱就 throw，呼叫方俾玩家「檢查有冇貼漏」提示。 */
export function decodeExportCode(code: string): string {
  const raw = code.trim().replace(/^YXHK\d+\./, "");
  return new TextDecoder().decode(base64ToBytes(raw));
}

// ---------- server 存檔（transport 注入，App 只接駁一次）----------

export interface ServerSaveTransport {
  fetchSave(): Promise<{ state: string | null; updated_at: string | null }>;
  pushSave(text: string): Promise<{ ok: boolean }>;
  deleteSave(): Promise<unknown>;
}

export function fetchServerSave(transport: ServerSaveTransport) {
  return transport.fetchSave();
}

export function pushServerSave(transport: ServerSaveTransport, text: string) {
  return transport.pushSave(text);
}

/** 刪 server 存檔：最多試 3 次、逐次退避；全部失敗回 false
 *  （唔 throw），UI 講明重新開 app 可能讀返舊檔。sleep 可注入
 *  俾測試，唔使真等。最後一次失敗唔再白等。 */
export async function deleteServerSaveWithRetry(
  transport: ServerSaveTransport,
  sleep: (ms: number) => Promise<void> = (ms) =>
    new Promise((r) => setTimeout(r, ms)),
): Promise<boolean> {
  for (let attempt = 0; attempt < DELETE_MAX_ATTEMPTS; attempt++) {
    try {
      await transport.deleteSave();
      return true;
    } catch {
      if (attempt < DELETE_MAX_ATTEMPTS - 1) {
        await sleep(DELETE_RETRY_BASE_MS * (attempt + 1));
      }
    }
  }
  return false;
}

/** server 寫入失敗嘅退避重試延遲（封頂，唔無限拉長）。 */
export function saveRetryDelayMs(retry: number): number {
  return Math.min(SAVE_RETRY_MAX_MS, SAVE_RETRY_BASE_MS * Math.max(1, retry));
}

/** 存檔操作串行鏈：putSave 同 deleteSave 排隊逐個做，保證次序——
 *  刪除前送出嘅存檔先完成、刪除後先輪到新角色存檔，
 *  舊檔唔會刪完復活、新檔唔會俾刪除誤殺。一個操作失敗
 *  唔會塞死條鏈，之後嘅操作照行。 */
export function createSaveOperationChain(): {
  enqueue(op: () => Promise<void>): Promise<void>;
} {
  let chain: Promise<unknown> = Promise.resolve();
  return {
    enqueue(op) {
      const run = chain.then(op, op);
      chain = run.catch(() => undefined);
      return run;
    },
  };
}
