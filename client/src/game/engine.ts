// ============================================================
// 夜巡香港 — 純遊戲邏輯層（engine）
// ============================================================
// 俾睇 code 嘅人／AI：呢個檔係「邏輯」同「渲染」嘅分界。
//
// 架構地圖（唔使開網址試玩，睇 code 就明結構）：
//   game/content.ts  靜態內容數據：職業／技能樹／6 宗案件／推理／
//                    夜間規律／關鍵抉擇／配角。純數據，冇邏輯。
//   game/quests.ts   支線／收集／街道座標數據。純數據。
//   game/engine.ts   本檔：純函數邏輯（ATB 推進、delta-time、
//                    移動向量、存檔欄位驗證）。零 React／Three／DOM
//                    依賴，可以獨立 import 做單元測試或模擬平衡。
//   game/World3D.tsx 渲染＋輸入：Three.js 夜街探索。只讀 props 入面
//                    嘅 markers／guidePos，經 callback 回報互動／
//                    位置；唔直接改遊戲存檔狀態。
//   game/look.ts     共用美術：黑貓邊緣光 Fresnel 外殼 + 夜景環境
//                    反射（PMREM），街道同戰鬥共用。
//   game/Battle3D.tsx 渲染＋輸入：戰鬥 3D 舞台同走位。站位（zone）
//                    經 onZone 回報俾 App，招式結算唔喺呢度。
//   game/streetContent.ts 街道內容數據：錨點／電車分支／異變／
//                    筆記碎片。純數據。
//   game/save.ts     存檔模型＋遷移：GameState、新角色預設、
//                    tryOpenSaveTextDetailed 試開＋ID 修復報告。
//   game/saveGateway.ts 存檔單一出口：本機三槽／舊單槽／server
//                    讀寫刪／匯出碼編解碼／操作串行鏈。App 唔准
//                    直接掂 localStorage／server action／btoa。
//   game/firstCase.ts 第一案垂直切片邏輯（節奏／獎勵／評價）。
//   game/balance.ts  跨系統平衡數值常數集中地（調數只改呢度）。
//   game/growth.ts   成長系統邏輯（四槽／配裝／天賦／清單）。
//   game/mainlineB.ts 主線 B 四章事實推算（步驟由事實推導，
//                    寫名／留白、敲鑼／陪等、送上車／留燈都唔鎖結局）。
//   game/nightMarket.ts 更樓夜市檔口／購買／熟客印章純邏輯。
//   MainlineBCard.tsx 主線 B 任務卡＋招領板掣 UI（只顯示，唔寫存檔）。
//   game/equipment.ts 裝備／背包／掉落純邏輯（套裝／效果表／
//                    加權比較／辨識分解／掉落抽取，rng 可注入）。
//   game/progression.ts 成長結算（三圍即時計／經驗升級／統一派獎）。
//   game/battleRules.ts 戰鬥規則（Battle 形狀／站位型別／打斷判定／
//                    成功率／警戒狀態機／反擊範圍／分層提示）。
//   game/contentCheck.ts 內容 ID 一致性檢查（場景圖 id 由 App 傳入）。
//   game/ambient.ts  環境音＋提示音效（WebAudio 合成，唔使音檔）。
//   App.tsx          狀態機＋UI：戰鬥結算（applyAction /
//                    applyEnemyCounter）、分頁 UI。ATB 計時喺呢度，
//                    但推進數學用本檔 advanceAtb()。
//   server/actions.ts 存檔持久化：每位玩家一個 slot，存版本化
//                    JSON 字串；伺服器唔識遊戲規則，只驗形狀。
//
// 不變式（改 code 前先知）：
//   1. 所有計時用 delta-time（秒），唔准假設幀率／interval 精確。
//      delta 一律經 clampDelta() 封頂，切後台返嚟唔會瞬移／
//      俾怨靈即刻出手。
//   2. 存檔讀入必經 game/save.ts tryOpenSaveTextDetailed()（三種
//      存檔：server／本機三槽／匯出碼共用入口），存檔搬運必經
//      game/saveGateway.ts 單一出口：未知 id 過濾、數值 clamp、未知
//      欄位丟棄、跨欄位 id 一致性修復 + 報告。唔准直接 spread
//      未驗證嘅存檔物件入狀態。內容 id 互相引用用
//      contentIdIssues() 檢查（duplicateIds／missingRefs）。
//   3. 失焦（blur／visibility hidden）即清全部輸入（鍵盤＋搖桿＋
//      指標），ATB 同步暫停；返嚟唔補算離開期間嘅時間。
//   4. 三圍（膽量／知識／運氣）永遠即時計（職業＋技能＋裝備），
//      唔寫入存檔、唔永久累加。
//   5. 重開／匯入／新角色必經 resetTransientState()：清全部暫態
//      並升存檔世代（epoch），舊世代待送存檔同 timer 作廢；
//      putSave／deleteSave 經串行鏈排隊，舊檔唔會刪完復活、
//      新檔唔會俾刪除誤殺。
//   6. 玩家行動一律回傳 ActionResult（成功／拒絕原因／效果數字／
//      訊息同一形狀），UI 只負責顯示，唔再各處自己拼獎勵字串
//      或者靜靜雞 return。鏡頭碰撞、事件冷卻、存檔版本檢查都
//      用本檔純函數，街道／戰鬥／App 共用同一套規則。
// ============================================================

/** 一幀／一 tick 嘅 delta-time 封頂（秒）。預設 0.05 = 20fps 以下
 *  當慢動作處理，唔俾卡頓或者切後台造成大跳步。 */
export const MAX_FRAME_DT = 0.05;

/** 將原始 delta（秒）clamp 到 [0, max]；NaN／負數當 0。 */
export function clampDelta(rawSeconds: number, max: number = MAX_FRAME_DT): number {
  if (!Number.isFinite(rawSeconds) || rawSeconds <= 0) return 0;
  return Math.min(rawSeconds, max);
}

/** 由兩個 performance.now() 時間戳計 delta 秒（已 clamp）。
 *  ATB tick 用呢個，唔好再假設 setInterval(50) 就係 0.05 秒——
 *  慢機同後台節流嗰陣 interval 會遲到，固定 dt 會令遊戲變慢動作
 *  或者節奏漂移。 */
export function frameDeltaSeconds(nowMs: number, lastMs: number, max: number = 0.1): number {
  return clampDelta((nowMs - lastMs) / 1000, max);
}

// ---------- ATB（半即時行動條） ----------

export interface AtbState {
  /** 黑貓行動條 0–100，滿 100 定格揀招 */
  player: number;
  /** 怨靈行動條 0–100，滿 100 出手 */
  enemy: number;
}

export interface AtbConfig {
  /** 黑貓蓄滿所需秒數（按職業／快戰） */
  playerPeriod: number;
  /** 怨靈蓄滿所需秒數（按案件／意圖／警戒） */
  enemyPeriod: number;
  /** 怨靈蓄力預警門檻（預設 70）：跨過嗰刻播提示音 */
  warningAt?: number;
}

export interface AtbStep {
  state: AtbState;
  /** 今 tick 怨靈蓄滿出手（黑貓未滿先算；黑貓同時滿就定格優先） */
  enemyStruck: boolean;
  /** 今 tick 怨靈條跨過預警門檻 */
  crossedWarning: boolean;
  /** 黑貓已滿條定格中（雙條凍結，唔再推進） */
  frozen: boolean;
}

/** 推進 ATB 一步。純函數：同樣輸入永遠同樣輸出，方便模擬平衡。
 *  規則：黑貓滿條即定格（雙條凍結）；怨靈滿而黑貓未滿先出手，
 *  出手後怨靈條歸零、黑貓條保留進度。 */
export function advanceAtb(prev: AtbState, dtSeconds: number, cfg: AtbConfig): AtbStep {
  const warningAt = cfg.warningAt ?? 70;
  if (prev.player >= 100) {
    return { state: prev, enemyStruck: false, crossedWarning: false, frozen: true };
  }
  const dt = clampDelta(dtSeconds, 0.25);
  const player = Math.min(100, prev.player + (100 * dt) / Math.max(0.1, cfg.playerPeriod));
  const enemy = Math.min(100, prev.enemy + (100 * dt) / Math.max(0.1, cfg.enemyPeriod));
  const crossedWarning = prev.enemy < warningAt && enemy >= warningAt;
  if (enemy >= 100 && player < 100) {
    return {
      state: { player, enemy: 0 },
      enemyStruck: true,
      crossedWarning,
      frozen: false,
    };
  }
  return {
    state: { player, enemy },
    enemyStruck: false,
    crossedWarning,
    frozen: player >= 100,
  };
}

/** 出招推後怨靈條（打斷節奏），封頂 85 留返走位反應時間。 */
export function pushbackEnemyAtb(enemy: number, amount: number): number {
  return Math.min(85, Math.max(0, enemy - amount));
}

// ---------- 移動（探索／戰鬥共用數學） ----------

export interface Vec2 {
  x: number;
  z: number;
}

/** 搖桿／WASD 輸入（ix 右正、iy 下正）轉世界方向（相對鏡頭 yaw）。
 *  回傳單位向量；輸入太細（死區）回傳 null 表示唔郁。 */
export function movementVector(
  ix: number,
  iy: number,
  yaw: number,
  deadZone: number = 0.12,
): { dir: Vec2; magnitude: number } | null {
  const magnitude = Math.min(1, Math.hypot(ix, iy));
  if (magnitude <= deadZone) return null;
  const fwd = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
  const right = { x: Math.cos(yaw), z: -Math.sin(yaw) };
  const dx = right.x * ix + fwd.x * -iy;
  const dz = right.z * ix + fwd.z * -iy;
  const len = Math.hypot(dx, dz) || 1;
  return { dir: { x: dx / len, z: dz / len }, magnitude };
}

/**
 * 浮動搖桿像素位移 → 持續向量（v0.9.1 P0：按住要行）。
 * 死區 6px 防誤觸，34px 推滿；中段加少少曲線放大，
 * 滑鼠細拖 12px 都有明顯速度，唔會慢到以為冇郁。
 * 回傳向量喺手指／滑鼠按住期間由呼叫方一直保留，
 * 唔使持續郁先有輸入——停定按住照行，鬆手先歸零。
 */
export function joystickVector(
  dxPx: number,
  dyPx: number,
  opts: { deadZonePx?: number; fullPx?: number } = {},
): { x: number; y: number } {
  const dead = opts.deadZonePx ?? 6;
  const full = opts.fullPx ?? 34;
  const len = Math.hypot(dxPx, dyPx);
  if (!Number.isFinite(len) || len <= dead) return { x: 0, y: 0 };
  const raw = Math.min(1, (len - dead) / Math.max(1, full - dead));
  const magnitude = Math.min(1, raw * 1.18);
  return { x: (dxPx / len) * magnitude, y: (dyPx / len) * magnitude };
}

/**
 * 雙擊自動行到站煞車（v0.9.1 P0：唔過龍）。
 * 最後一段每幀步距唔准大過「同停低圈嘅剩餘距離」，
 * 入到停低距離即刻停，唔會衝過調查位再擰返轉頭。
 */
export function clampAutoStep(
  finalDistance: number,
  stopDistance: number,
  stepDistance: number,
): number {
  const remaining = Math.max(0, finalDistance - Math.max(0, stopDistance));
  return Math.max(0, Math.min(stepDistance, remaining));
}

/** 分步移動步數：每步最多 maxStep 單位，跑快都唔會穿過薄牆，
 *  撞牆嗰陣逐小步推擠可以沿牆滑行唔卡死。 */
export function substepCount(distance: number, maxStep: number = 0.22): number {
  if (!Number.isFinite(distance) || distance <= 0) return 1;
  return Math.max(1, Math.ceil(distance / maxStep));
}

// ---------- 玩家碰撞解困（A2 夾位） ----------

/** 玩家障礙盒（AABB）：yMin 係底高（招牌／簷篷喺頭頂就唔擋
 *  地面玩家），h 係頂高（企到高過頂就唔擋）；唔填 = 全高牆。 */
export interface PlayerBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  yMin?: number;
  h?: number;
}

/** 呢個盒喺目前腳底高度擋唔擋玩家：企喺平台／貓道高過盒頂
 *  就越得過；盒底高過玩家頭頂（簷篷／招牌）地面照行得過。 */
export function playerBoxApplies(box: PlayerBox, feetY: number): boolean {
  if (box.h !== undefined && feetY >= box.h - 0.65) return false;
  if (box.yMin !== undefined && feetY + 1.85 <= box.yMin) return false;
  return true;
}

/** 位置係咪仲喺任何一個適用障礙盒嘅擴張範圍入面（夾位判定）。 */
export function pointInsidePlayerBoxes(
  pos: Vec2,
  boxes: readonly PlayerBox[],
  opts: { radius?: number; groundYAt?: (x: number, z: number) => number } = {},
): boolean {
  const r = opts.radius ?? 0.48;
  const feetY = opts.groundYAt ? opts.groundYAt(pos.x, pos.z) : 0;
  return boxes.some(
    (c) =>
      playerBoxApplies(c, feetY) &&
      pos.x > c.minX - r && pos.x < c.maxX + r &&
      pos.z > c.minZ - r && pos.z < c.maxZ + r,
  );
}

/**
 * 玩家碰撞解困（A2）：多重推擠 + 逃生搜尋，唔准留低夾位。
 *
 * 舊版 collide 只推 3 pass 沿最短軸逐盒推：俾電車／的士／平台邊／
 * 柱夾喺窄縫嗰陣，推完一面入另一面、推返轉頭又入返第一面，
 * 3 pass 後仲喺盒入面，之後每幀移動都俾推返同一點，W／A 唔郁，
 * 要跳／閃避先出得返；夾位位置仲會存檔，重載照樣夾住。
 *
 * 新版：推擠 pass 加到 8，推完仲喺盒入面就做逃生搜尋——由近到遠
 * 一圈圈試候選位（16 方向），揀第一個唔喺任何盒入面、地面高度
 * 同而家相差唔大（唔瞬移上平台／跌落街）嘅位。載入存檔同每幀
 * 碰撞共用呢個函數，夾位存檔一入街就自動推出去。
 */
export function resolvePlayerCollision(
  pos: Vec2,
  boxes: readonly PlayerBox[],
  opts: {
    radius?: number;
    /** 推擠後同牆身保持嘅微間隙，防貼住邊界反覆觸發 */
    margin?: number;
    passes?: number;
    bounds?: { minX: number; maxX: number; minZ: number; maxZ: number };
    groundYAt?: (x: number, z: number) => number;
  } = {},
): Vec2 {
  const r = opts.radius ?? 0.48;
  const margin = opts.margin ?? 0.02;
  const b = opts.bounds ?? { minX: -27, maxX: 27, minZ: -70, maxZ: 72 };
  const groundYAt = opts.groundYAt ?? (() => 0);
  const clampBounds = (p: Vec2): Vec2 => ({
    x: Math.max(b.minX, Math.min(b.maxX, Number.isFinite(p.x) ? p.x : 0)),
    z: Math.max(b.minZ, Math.min(b.maxZ, Number.isFinite(p.z) ? p.z : 0)),
  });
  let p = clampBounds(pos);
  for (let pass = 0; pass < (opts.passes ?? 8); pass++) {
    let pushed = false;
    for (const c of boxes) {
      if (!playerBoxApplies(c, groundYAt(p.x, p.z))) continue;
      if (p.x > c.minX - r && p.x < c.maxX + r && p.z > c.minZ - r && p.z < c.maxZ + r) {
        const pushL = p.x - (c.minX - r);
        const pushR = c.maxX + r - p.x;
        const pushU = p.z - (c.minZ - r);
        const pushD = c.maxZ + r - p.z;
        const min = Math.min(pushL, pushR, pushU, pushD);
        if (min === pushL) p = { x: c.minX - r - margin, z: p.z };
        else if (min === pushR) p = { x: c.maxX + r + margin, z: p.z };
        else if (min === pushU) p = { x: p.x, z: c.minZ - r - margin };
        else p = { x: p.x, z: c.maxZ + r + margin };
        p = clampBounds(p);
        pushed = true;
      }
    }
    if (!pushed) break;
  }
  if (!pointInsidePlayerBoxes(p, boxes, { radius: r, groundYAt })) return p;
  // 逃生搜尋：推擠振盪出唔到嚟（窄縫夾位），逐圈試位。
  // 先試地面高度相近嘅候選（唔好由平台瞬移落街、唔好由地面
  // 瞬移上貓道），成圈都冇先放寬高度，總之要出到嚟。
  const feetY = groundYAt(p.x, p.z);
  for (const maxGroundDiff of [0.75, Number.POSITIVE_INFINITY]) {
    for (const dist of [0.45, 0.8, 1.2, 1.8, 2.6, 3.6, 5]) {
      const candidates: { pos: Vec2; groundDiff: number }[] = [];
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        const cand = clampBounds({
          x: p.x + Math.sin(ang) * dist,
          z: p.z + Math.cos(ang) * dist,
        });
        const groundDiff = Math.abs(groundYAt(cand.x, cand.z) - feetY);
        if (groundDiff > maxGroundDiff) continue;
        if (pointInsidePlayerBoxes(cand, boxes, { radius: r + margin, groundYAt })) continue;
        candidates.push({ pos: cand, groundDiff });
      }
      candidates.sort((a, c) => a.groundDiff - c.groundDiff);
      const best = candidates[0];
      if (best) return best.pos;
    }
  }
  return p;
}

// ---------- 互動揀掣（α 拾取） ----------

export type InteractKind =
  | "investigate" | "main" | "side" | "anomaly"
  | "collect" | "tram" | "trace" | "locked";

/** 互動掣出現半徑（米）：入到呢個範圍先出掣。 */
export const INTERACT_RADIUS_M = 4.6;
/** 優先級只喺距離相近嗰陣先生效嘅帶寬（米）。 */
export const INTERACT_PRIORITY_BAND_M = 1.5;

const INTERACT_PRIORITY: Record<InteractKind, number> = {
  investigate: 0, main: 1, side: 2, anomaly: 3,
  collect: 4, tram: 5, trace: 6, locked: 7,
};

/**
 * 互動單一優先揀掣（α 修復）：舊版純按種類排序、距離只做同級
 * tiebreak，半徑又大（4.6 米）——企正喺筆記碎片上面，4 米外嘅
 * 支線街坊照樣搶走個掣，拾取掣永遠唔出，試玩以為 α 冇觸發。
 *
 * 新版：距離行先，優先級只喺「同最近嗰個相差 ≤1.5 米」嘅候選
 * 入面生效。企喺碎片上面就出拾起；主線同收集差唔多近嗰陣，
 * 主線照贏。鎖定遲滯保留：已出緊嘅掣唔會俾同級或低級挑戰者
 * 輕易搶走，唔閃爍；但企到埋身嘅新目標（近好多）照換。
 */
export function pickInteractMarker<T extends { id: string; kind: InteractKind; x: number; z: number }>(
  markers: readonly T[],
  pos: Vec2,
  lockedId?: string | null,
): T | null {
  const cands = markers
    .map((m) => ({ m, d: Math.hypot(m.x - pos.x, m.z - pos.z) }))
    .filter((c) => c.d < INTERACT_RADIUS_M);
  if (cands.length === 0) return null;
  const nearestD = Math.min(...cands.map((c) => c.d));
  const eligible = cands
    .filter((c) => c.d <= nearestD + INTERACT_PRIORITY_BAND_M)
    .sort(
      (a, c) =>
        INTERACT_PRIORITY[a.m.kind] - INTERACT_PRIORITY[c.m.kind] || a.d - c.d,
    );
  let best = eligible[0]!;
  const locked = lockedId ? cands.find((c) => c.m.id === lockedId) : undefined;
  if (locked && locked.m.id !== best.m.id) {
    if (
      INTERACT_PRIORITY[best.m.kind] >= INTERACT_PRIORITY[locked.m.kind] &&
      best.d > locked.d - 1.4
    ) {
      best = locked;
    }
  }
  return best.m;
}

// ---------- 標題畫面安全區（開始掣唔遮黑貓雙眼） ----------

/**
 * 安全區規則（試玩三輪確認遮眼後定案，唔再靠估 object-position）：
 * 1. 結構上分開：標題 stage 嘅 hero 圖係 in-flow panel，開始掣
 *    連同標籤／更新日誌掣喺 panel 之外嘅控制區，兩者永遠唔重疊
 *    （唔用 fixed 全屏圖墊底再俾掣壓上去，闊屏／矮屏都唔會遮）。
 * 2. panel 內構圖：object-cover + object-position Y =
 *    HERO_OBJECT_POSITION_Y，黑貓雙眼帶（原圖高度比例
 *    HERO_EYE_BAND）喺任何 panel 尺寸都要完整落喺 panel 入面，
 *    唔俾 panel 邊裁走。scripts/verify-baseline.ts 用下面
 *    coverFocalBandY() 對一組視窗尺寸逐個驗，改版式／換 hero 圖
 *    就要重跑；換圖要重新量雙眼帶比例再改常數。
 */
export const HERO_IMAGE_ASPECT = 1080 / 1350; // hero-sticker.webp
/** 黑貓雙眼帶喺原圖嘅垂直比例（上緣／下緣，量自 hero 圖）。 */
export const HERO_EYE_BAND = { top: 0.53, bottom: 0.64 } as const;
/** panel 內 object-position Y（App.tsx 用 object-[center_58%]，改要同步）。 */
export const HERO_OBJECT_POSITION_Y = 0.58;

/**
 * object-cover 之下，一個原圖垂直比例帶喺 panel 入面嘅像素位置。
 * 回傳 { top, bottom }（相對 panel 頂）；兩者都喺 [0, panelHeight]
 * 入面先算完整可見。純幾何，俾 harness 驗安全區，唔靠截圖估。
 */
export function coverFocalBandY(
  panelWidth: number,
  panelHeight: number,
  band: { top: number; bottom: number } = HERO_EYE_BAND,
  imageAspect: number = HERO_IMAGE_ASPECT,
  objectPositionY: number = HERO_OBJECT_POSITION_Y,
): { top: number; bottom: number } {
  const scale = Math.max(panelWidth / imageAspect, panelHeight);
  const imageHeight = scale; // scale 已係縮放後圖高（寬 = 高 × aspect）
  const offsetY = (panelHeight - imageHeight) * objectPositionY;
  return {
    top: offsetY + band.top * imageHeight,
    bottom: offsetY + band.bottom * imageHeight,
  };
}

// ---------- 存檔欄位驗證（migrate 用） ----------

/** 數值欄位：有限數字先接受，floor 後 clamp 到 [min, max]；
 *  其餘（NaN／字串／null）用 fallback。 */
export function clampedInt(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.floor(value)))
    : fallback;
}

/** id 陣列欄位：只保留已知 id、去重；唔係陣列就空陣列。
 *  內容改版刪咗嘅技能／支線／收集 id 會喺呢度被清走，唔會留低
 *  指向唔存在內容嘅幽靈引用。 */
export function knownIds(value: unknown, known: ReadonlySet<string>): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is string => typeof id === "string" && known.has(id)))];
}

/** id → 數值 record 欄位（如裝備強化等級、撤退連敗）：
 *  只保留已知 id，數值 floor＋clamp。 */
export function knownIdNumbers(
  value: unknown,
  known: ReadonlySet<string>,
  min: number,
  max: number,
): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([id, v]) => known.has(id) && typeof v === "number" && Number.isFinite(v))
      .map(([id, v]) => [id, Math.max(min, Math.min(max, Math.floor(v as number)))]),
  );
}

/** id → 列舉字串 record 欄位（如結案方式、關鍵抉擇）：
 *  只保留已知 id 同合法列舉值。 */
export function knownIdEnum<T extends string>(
  value: unknown,
  known: ReadonlySet<string>,
  allowed: readonly T[],
): Record<string, T> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(
      ([id, v]) => known.has(id) && typeof v === "string" && (allowed as readonly string[]).includes(v),
    ),
  ) as Record<string, T>;
}

// ---------- ID 一致性檢查（載入修復 + 內容交叉引用） ----------

/** 搵出重複 id（內容資料入面 id 重複會令存檔引用含糊，載入前要知）。 */
export function duplicateIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) dup.add(id);
    seen.add(id);
  }
  return [...dup];
}

/** 子集修復：ids 只保留 allowed 入面嘅（去重、保序），
 *  回傳修走咗邊啲，俾載入報告講明修復咗乜，唔靜靜雞吞咗。
 *  用喺跨欄位一致性：例如裏真相必須係真相結案嘅案件、
 *  證據／延遲兌現必須有對應關鍵抉擇。 */
export function repairSubset(
  ids: readonly string[],
  allowed: ReadonlySet<string>,
): { kept: string[]; removed: string[] } {
  const kept: string[] = [];
  const removed: string[] = [];
  for (const id of ids) {
    if (kept.includes(id) || removed.includes(id)) continue;
    if (allowed.has(id)) kept.push(id);
    else removed.push(id);
  }
  return { kept, removed };
}

/** 交叉引用檢查：refs 入面邊啲 id 唔存在於 known（內容資料互相引用用，
 *  例如案件 testimonyQuestId 必須係真支線、dropId 必須係真裝備）。 */
export function missingRefs(
  refs: readonly (string | undefined)[],
  known: ReadonlySet<string>,
): string[] {
  return [...new Set(refs.filter((r): r is string => typeof r === "string" && !known.has(r)))];
}

// ---------- 隨機街頭事件冷卻 ----------

/** 兩次隨機街頭事件之間最少隔幾耐（毫秒）：試玩意見——事件唔好
 *  連續彈出打斷探索，閂完一個至少俾玩家行返一陣先再嚟。 */
export const STREET_EVENT_MIN_GAP_MS = 180_000;
/** 任何對話閂咗之後嘅安靜期：啱啱睇完卷宗／支線，唔好即刻又彈事件。 */
export const STREET_EVENT_QUIET_AFTER_DIALOG_MS = 60_000;

/** 下一個隨機事件要等幾耐先可以彈（毫秒）。
 *  基礎等待 90–150 秒隨機，再同冷卻截止時間取較遲嗰個；
 *  冷卻未完就等到冷卻完為止，唔會因為切分頁／開關對話重置計時
 *  而提早彈出。rand01 由呼叫方傳入，方便單元測試。 */
export function streetEventDelayMs(
  nowMs: number,
  cooldownUntilMs: number,
  rand01: number,
): number {
  const base = 90_000 + Math.max(0, Math.min(1, rand01)) * 60_000;
  const cooldownLeft = Math.max(0, cooldownUntilMs - nowMs);
  return Math.max(base, cooldownLeft);
}

/** 閃避方向：有移動輸入就跟輸入方向（相對鏡頭），冇輸入就跟
 *  黑貓而家面向。探索同戰鬥走位閃避共用，唔好兩邊方向唔一致。 */
export function dodgeDirection(
  ix: number,
  iy: number,
  yaw: number,
  facing: number,
): Vec2 {
  const mv = movementVector(ix, iy, yaw);
  if (mv) return mv.dir;
  return { x: Math.sin(facing), z: Math.cos(facing) };
}

// ---------- 統一行動結果（ChatGPT／Claude coding 意見） ----------

/** 行動拒絕原因碼：UI 按碼決定顯示方式，唔使估點解冇反應。 */
export type ActionCode =
  | "ok"
  | "already-done"
  | "locked"
  | "not-enough"
  | "cooldown"
  | "busy"
  | "invalid";

/** 一次行動嘅可量化效果。獎勵、扣幣、升級全部入呢度，
 *  顯示文字由 actionEffectsText 統一生成，數字同結算永遠一致。 */
export interface ActionEffects {
  xp?: number;
  coins?: number;
  leveled?: number;
  level?: number;
  notes?: string[];
}

/**
 * 統一行動結果：戰鬥出招、支線／事件選擇、裝備操作、第一案
 * 調查位全部回傳呢個形狀。成功帶新狀態（data），拒絕帶原因碼
 * 同一句人話訊息，唔再靜靜雞 return 令玩家以為掣壞咗。
 */
export type ActionResult<T = undefined> =
  | { ok: true; code: "ok"; message: string; effects: ActionEffects; data: T }
  | {
      ok: false;
      code: Exclude<ActionCode, "ok">;
      message: string;
      effects: ActionEffects;
      data: T | null;
    };

/** 成功分支：data 保證存在，派獎等必成功結算用呢個型別。 */
export type ActionSuccess<T> = Extract<ActionResult<T>, { ok: true }>;

export function actionOk<T>(
  data: T,
  message: string,
  effects: ActionEffects = {},
): ActionSuccess<T> {
  return { ok: true, code: "ok", message, effects, data };
}

export function actionRejected<T = undefined>(
  code: Exclude<ActionCode, "ok">,
  message: string,
  effects: ActionEffects = {},
): ActionResult<T> {
  return { ok: false, code, message, effects, data: null };
}

/** 效果數字 → 一句顯示文字（經驗／夜巡幣／升級／備註同一格式）。
 *  coins 可正可負（扣幣顯示 −30）；xp 只顯示正數。 */
export function actionEffectsText(effects: ActionEffects): string {
  const parts: string[] = [];
  if (effects.xp && effects.xp > 0) parts.push(`經驗 +${effects.xp}`);
  if (effects.coins) {
    parts.push(
      effects.coins > 0 ? `夜巡幣 +${effects.coins}` : `夜巡幣 −${-effects.coins}`,
    );
  }
  if (effects.leveled && effects.leveled > 0) {
    parts.push(
      effects.level
        ? `升級到 Lv.${effects.level}，技能點 +${effects.leveled}`
        : `技能點 +${effects.leveled}`,
    );
  }
  for (const note of effects.notes ?? []) {
    if (note.trim()) parts.push(note.trim());
  }
  return parts.join("、");
}

/** 訊息 + 效果括號：對話／notice 共用，唔再每處自己拼括號。 */
export function actionResultText<T>(result: ActionResult<T>): string {
  const fx = actionEffectsText(result.effects);
  return fx ? `${result.message}（${fx}）` : result.message;
}

// ---------- 統一冷卻（事件／連點防護共用） ----------

/** 冷卻剩餘毫秒；untilMs 係截止時間戳（performance.now 或 Date.now，
 *  同一條冷卻唔好混用兩個鐘）。 */
export function cooldownRemainingMs(nowMs: number, untilMs: number): number {
  return Math.max(0, untilMs - nowMs);
}

/** 上膛冷卻：新截止 = max(舊截止, 而家 + 時長)，唔會俾短冷卻
 *  蓋走仲行緊嘅長冷卻（例如事件冷卻未完，對話安靜期唔縮短佢）。 */
export function armCooldown(nowMs: number, currentUntilMs: number, durationMs: number): number {
  return Math.max(currentUntilMs, nowMs + Math.max(0, durationMs));
}

/** 連點防護：距離上次成功觸發夠耐先放行。回傳新嘅 lastAt，
 *  拒絕嗰陣 lastAt 唔郁，唔會俾連撳無限推遲。 */
export function tryAcquireCooldown(
  lastAtMs: number,
  nowMs: number,
  durationMs: number,
): { ok: boolean; lastAtMs: number; remainingMs: number } {
  const remainingMs = Math.max(0, lastAtMs + durationMs - nowMs);
  return remainingMs > 0
    ? { ok: false, lastAtMs, remainingMs }
    : { ok: true, lastAtMs: nowMs, remainingMs: 0 };
}

/**
 * 隨機事件排程：nextAtMs 係「下次最早彈出時間」，存喺 ref 跨
 * 分頁／對話／戰鬥保留。規則：
 * - 已有未來排程就跟返，唔因 effect 重跑重新擲隨機等待；
 * - 排程喺唔喺街道嗰陣過咗期，返嚟至少等 returnQuietMs，
 *   唔會一返街道即刻彈事件打斷；
 * - 未有排程就擲基礎等待，再同冷卻截止取較遲。
 */
export function streetEventSchedule(
  nowMs: number,
  cooldownUntilMs: number,
  rand01: number,
  existingNextAtMs: number = 0,
  returnQuietMs: number = 15_000,
): { nextAtMs: number; delayMs: number } {
  let nextAtMs: number;
  if (existingNextAtMs > nowMs) {
    nextAtMs = Math.max(existingNextAtMs, cooldownUntilMs);
  } else if (existingNextAtMs > 0) {
    nextAtMs = Math.max(nowMs + returnQuietMs, cooldownUntilMs);
  } else {
    nextAtMs = nowMs + streetEventDelayMs(nowMs, cooldownUntilMs, rand01);
  }
  return { nextAtMs, delayMs: Math.max(0, nextAtMs - nowMs) };
}

/** 主線保護半徑：企喺主線目標附近，隨機事件唔准彈出搶注意力。 */
export const STREET_EVENT_MAINLINE_RADIUS_M = 22;
/** 返街道／閂主線對話／打完一場之後嘅主線安靜期。 */
export const STREET_EVENT_MAINLINE_QUIET_MS = 75_000;

export interface StreetEventProtectionInput {
  nowMs: number;
  /** 同當前主線導引目標距離（米）；冇主線目標就傳 Infinity。 */
  mainlineDistanceM: number;
  /** 上次主線相關動作時間（入街道、閂卷宗／關鍵抉擇、結案返街道）。 */
  lastMainlineAtMs: number;
  /** 上次玩家位置有明顯移動嘅時間；行緊去主線唔好彈全屏事件。 */
  lastMovedAtMs: number;
}

/**
 * 事件主線保護（試玩意見）：冷卻夠耐都唔代表可以彈——
 * 目標 22 米內、啱啱處理完主線 75 秒內、或者玩家仲行緊，
 * 一律延後再檢查。回傳 retryAfterMs 俾排程推遲，唔丟棄事件。
 */
export function streetEventProtection(
  input: StreetEventProtectionInput,
): { protected: boolean; reason: "mainline-near" | "mainline-quiet" | "moving" | null; retryAfterMs: number } {
  if (input.mainlineDistanceM <= STREET_EVENT_MAINLINE_RADIUS_M) {
    return { protected: true, reason: "mainline-near", retryAfterMs: 20_000 };
  }
  const quietLeft =
    input.lastMainlineAtMs > 0
      ? input.lastMainlineAtMs + STREET_EVENT_MAINLINE_QUIET_MS - input.nowMs
      : 0;
  if (quietLeft > 0) {
    return { protected: true, reason: "mainline-quiet", retryAfterMs: quietLeft };
  }
  const movingLeft =
    input.lastMovedAtMs > 0 ? input.lastMovedAtMs + 12_000 - input.nowMs : 0;
  if (movingLeft > 0) {
    return { protected: true, reason: "moving", retryAfterMs: movingLeft };
  }
  return { protected: false, reason: null, retryAfterMs: 0 };
}

/**
 * 抽隨機街頭事件：未遇過嘅優先抽晒先，唔好同一件短時間重彈；
 * 全部遇過先重抽，但避開最近遇過嗰件。seen 按遇見次序。
 */
export function pickStreetEvent<T extends { id: string }>(
  events: readonly T[],
  seenIds: readonly string[],
  rand01: number,
): T | null {
  if (events.length === 0) return null;
  const seen = new Set(seenIds);
  const unseen = events.filter((e) => !seen.has(e.id));
  const lastSeen = seenIds[seenIds.length - 1];
  const pool =
    unseen.length > 0
      ? unseen
      : events.filter((e) => e.id !== lastSeen);
  const usable = pool.length > 0 ? pool : events;
  const idx = Math.min(
    usable.length - 1,
    Math.floor(Math.max(0, Math.min(0.999999, rand01)) * usable.length),
  );
  return usable[idx] ?? null;
}

// ---------- 鏡頭碰撞（街道／戰鬥共用幾何） ----------

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** 鏡頭障礙盒（AABB）：yMin/yMax 係垂直範圍；radius 係鏡頭
 *  球半徑擴張；pushMode 決定鏡頭唔小心入咗盒點推返出嚟——
 *  "xz" 只水平推（高牆）、"lift" 升上頂（薄簷篷）、
 *  "shortest" 沿最短軸推（橋面／招牌等厚遮擋）。 */
export interface CameraBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  yMin: number;
  yMax: number;
  radius?: number;
  pushMode?: "xz" | "lift" | "shortest";
}

export interface CameraCollision {
  position: Vec3;
  hit: boolean;
  /** 由 from 起計行到邊度俾截停（米）；冇撞就係全長 */
  distance: number;
  box: CameraBox | null;
}

function segmentBoxEntry(
  from: Vec3,
  to: Vec3,
  box: CameraBox,
  radius: number,
): number | null {
  const min = { x: box.minX - radius, y: box.yMin - radius, z: box.minZ - radius };
  const max = { x: box.maxX + radius, y: box.yMax + radius, z: box.maxZ + radius };
  let tMin = 0;
  let tMax = 1;
  for (const axis of ["x", "y", "z"] as const) {
    const start = from[axis];
    const delta = to[axis] - start;
    if (Math.abs(delta) < 1e-9) {
      if (start < min[axis] || start > max[axis]) return null;
      continue;
    }
    let t1 = (min[axis] - start) / delta;
    let t2 = (max[axis] - start) / delta;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }
  return tMin;
}

/**
 * 鏡頭射線碰撞（解析式 slab 交點，唔靠採樣）：由黑貓頭部向
 * 理想鏡頭位射線，撞到障礙盒就停喺入盒前少少，薄招牌／
 * 簷篷都唔會俾採樣跳過。
 *
 * v0.9.1 P0：minDistance 只係「希望」距離，唔可以凌駕牆身——
 * 舊版停喺 max(minDistance, 撞牆位)，牆喺黑貓後面 1.5 米嗰陣
 * 鏡頭俾夾硬推到 3.2 米、即係入咗牆／簷篷／招牌入面，先至
 * 靠 pushOut 救，畫面就係成片前景。而家牆近過 minDistance
 * 就停喺牆前，視線太短由 chooseSafeCameraYaw 繞去安全角度，
 * 唔再用距離換入牆。起點（黑貓頭）本身喺某盒擴張範圍入面
 * （貼住簷篷底／招牌邊）嗰陣唔計嗰盒，唔好成條射線即刻截死。
 */
export function segmentCameraCollision(
  from: Vec3,
  to: Vec3,
  boxes: readonly CameraBox[],
  opts: {
    radius?: number;
    minDistance?: number;
    backoff?: number;
    /** 偏移射線用：盒半徑封頂，唔好同偏移量疊加到過肥 */
    radiusCap?: number;
  } = {},
): CameraCollision {
  const total = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  if (total < 1e-6) return { position: { ...to }, hit: false, distance: 0, box: null };
  const defaultRadius = opts.radius ?? 0.46;
  const backoff = opts.backoff ?? 0.08;
  // 粗篩（v0.9.2 效能）：線段包圍盒同障礙盒冇重疊就唔使做
  // slab 交點——成條街幾百個盒、多射線逐幀計，呢步慳返大半。
  const segMinX = Math.min(from.x, to.x);
  const segMaxX = Math.max(from.x, to.x);
  const segMinY = Math.min(from.y, to.y);
  const segMaxY = Math.max(from.y, to.y);
  const segMinZ = Math.min(from.z, to.z);
  const segMaxZ = Math.max(from.z, to.z);
  let bestT = 1;
  let bestBox: CameraBox | null = null;
  for (const box of boxes) {
    const r = Math.min(box.radius ?? defaultRadius, opts.radiusCap ?? Number.POSITIVE_INFINITY);
    if (
      box.maxX + r < segMinX || box.minX - r > segMaxX ||
      box.yMax + r < segMinY || box.yMin - r > segMaxY ||
      box.maxZ + r < segMinZ || box.minZ - r > segMaxZ
    ) {
      continue;
    }
    const t = segmentBoxEntry(from, to, box, r);
    // t≈0 = 黑貓頭已經喺呢個盒嘅擴張範圍入面（貼簷篷底企）：
    // 唔計呢盒，鏡頭照出得去，唔會俾自己頭頂塊簷篷截死成條線。
    if (t !== null && t > 1e-6 && t < bestT) {
      bestT = t;
      bestBox = box;
    }
  }
  if (!bestBox) return { position: { ...to }, hit: false, distance: total, box: null };
  // 牆前停低，唔准為咗湊夠 minDistance 入牆（見上面 v0.9.1 說明）。
  // 下限 0.55 只防鏡頭同黑貓頭重疊到睇唔到嘢。
  const stopDistance = Math.max(0.55, bestT * total - backoff);
  const t = Math.min(1, stopDistance / total);
  return {
    position: {
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t,
      z: from.z + (to.z - from.z) * t,
    },
    hit: true,
    distance: stopDistance,
    box: bestBox,
  };
}

/**
 * 多射線鏡頭碰撞（v0.9.2，綜合四家意見改寫）：淨係中心一條
 * 射線會漏咗鏡頭近平面四角——中心線啱啱擦過招牌邊，畫面
 * 一角已經入咗牌入面。做法係中心射線照用全半徑，另外喺
 * 垂直射線方向嘅平面上加上下左右四條偏移射線（偏移約
 * 0.3 米、每條用細半徑），邊條最先撞就停喺邊度，位置
 * 仍然沿中心線計，鏡頭唔會俾偏移射線扯歪。等效一個粗略
 * 球形掃掠，成本係五條解析射線（有粗篩，唔靠採樣）。
 */
export function multiRayCameraCollision(
  from: Vec3,
  to: Vec3,
  boxes: readonly CameraBox[],
  opts: { radius?: number; minDistance?: number; backoff?: number } = {},
): CameraCollision {
  const center = segmentCameraCollision(from, to, boxes, opts);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const total = Math.hypot(dx, dy, dz);
  if (total < 1e-6) return center;
  const dir = { x: dx / total, y: dy / total, z: dz / total };
  // 垂直平面基底：right = dir × 上；射線近乎垂直就改用 x 軸做參考
  const ref = Math.abs(dir.y) > 0.92 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
  let right = {
    x: dir.y * ref.z - dir.z * ref.y,
    y: dir.z * ref.x - dir.x * ref.z,
    z: dir.x * ref.y - dir.y * ref.x,
  };
  const rl = Math.hypot(right.x, right.y, right.z) || 1;
  right = { x: right.x / rl, y: right.y / rl, z: right.z / rl };
  const up = {
    x: right.y * dir.z - right.z * dir.y,
    y: right.z * dir.x - right.x * dir.z,
    z: right.x * dir.y - right.y * dir.x,
  };
  const probe = 0.3;
  const probeRadius = Math.min(0.18, (opts.radius ?? 0.46) * 0.4);
  let best = center;
  for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const ox = (right.x * sx + up.x * sy) * probe;
    const oy = (right.y * sx + up.y * sy) * probe;
    const oz = (right.z * sx + up.z * sy) * probe;
    const hit = segmentCameraCollision(
      { x: from.x + ox, y: from.y + oy, z: from.z + oz },
      { x: to.x + ox, y: to.y + oy, z: to.z + oz },
      boxes,
      { radius: probeRadius, radiusCap: probeRadius, backoff: opts.backoff },
    );
    if (hit.hit && hit.distance < best.distance) {
      // 停低點投影返中心線：距離用偏移射線嘅，方向唔變
      const t = Math.min(1, hit.distance / total);
      best = {
        position: {
          x: from.x + dx * t,
          y: from.y + dy * t,
          z: from.z + dz * t,
        },
        hit: true,
        distance: hit.distance,
        box: hit.box,
      };
    }
  }
  return best;
}

/** 貼牆要繞安全角度嘅視線長度閾值（v0.9.2 綜合：唔短過
 *  4.8 米先算夠用；鏡頭拉得越遠，要求嘅可用視線按距離
 *  比例升，但封頂 6.2 米，唔好拉遠少少就成日繞角度）。 */
export function cameraSafeThreshold(distance: number): number {
  return Math.max(4.8, Math.min(distance * 0.62, 6.2));
}

/** 鏡頭離開牆伸返長嘅跟隨速率（v0.9.2）：縮入去要快
 *  （唔入牆），伸出嚟要慢過正常跟隨，唔好彈出牆外抖。 */
export const CAMERA_EXTEND_RATE = 1.8;

/** 鏡頭平滑途中入咗障礙盒：按盒嘅 pushMode 推返出嚟。
 *  多重推擠 3 pass，牆角夾住都出得返。回傳新座標（唔改輸入）。 */
export function pushPointOutOfCameraBoxes(
  point: Vec3,
  boxes: readonly CameraBox[],
  opts: { radius?: number; passes?: number } = {},
): Vec3 {
  const p = { ...point };
  const defaultRadius = opts.radius ?? 0.46;
  for (let pass = 0; pass < (opts.passes ?? 3); pass++) {
    let pushed = false;
    for (const box of boxes) {
      const r = box.radius ?? defaultRadius;
      const inside =
        p.x > box.minX - r && p.x < box.maxX + r &&
        p.z > box.minZ - r && p.z < box.maxZ + r &&
        p.y > box.yMin - r && p.y < box.yMax + r;
      if (!inside) continue;
      pushed = true;
      if (box.pushMode === "lift") {
        p.y = box.yMax + r + 0.35;
        continue;
      }
      const candidates: { axis: "x" | "y" | "z"; value: number; dist: number }[] = [
        { axis: "x", value: box.minX - r, dist: p.x - (box.minX - r) },
        { axis: "x", value: box.maxX + r, dist: box.maxX + r - p.x },
        { axis: "z", value: box.minZ - r, dist: p.z - (box.minZ - r) },
        { axis: "z", value: box.maxZ + r, dist: box.maxZ + r - p.z },
      ];
      if (box.pushMode === "shortest") {
        candidates.push(
          { axis: "y", value: box.yMin - r, dist: p.y - (box.yMin - r) },
          { axis: "y", value: box.yMax + r, dist: box.yMax + r - p.y },
        );
      }
      candidates.sort((a, b) => a.dist - b.dist);
      const best = candidates[0];
      if (best) p[best.axis] = best.value;
    }
    if (!pushed) break;
  }
  return p;
}

/** 一步到位：多射線截停 + 薄遮擋抬鏡 + 推返出盒 + 邊界 clamp。
 *  街道同戰鬥鏡頭跟隨都用呢個，唔再一邊採樣、一邊淨夾邊界。
 *
 *  A1 修復：薄遮擋（簷篷／貓道木板／竹棚平台／地舖簷篷，
 *  pushMode "lift"）唔好淨係截停喺底邊——舊版 World3D 抬鏡檢查
 *  用已經截短咗嘅線段去撞盒，永遠撞唔到，抬鏡係死 code，鏡頭
 *  就停喺平台底／簷篷底變黑平面。而家截停嗰盒係薄遮擋嗰陣，
 *  試下將理想位抬到盒頂 +1.55 米、撇除嗰盒再解一次：抬完視線
 *  長好多就用抬高位（遮擋物本身靠前景淡出變淡，唔遮黑貓）；
 *  抬完都唔長就照舊停喺遮擋前面。逐次撇除一盒，遞迴有上限。 */
export function resolveCameraPosition(
  from: Vec3,
  desired: Vec3,
  boxes: readonly CameraBox[],
  opts: {
    radius?: number;
    minDistance?: number;
    bounds?: { minX: number; maxX: number; minY: number; maxY?: number; minZ: number; maxZ: number };
    /** 內部遞迴深度（逐次撇除一塊薄遮擋），呼叫方唔使填 */
    liftDepth?: number;
  } = {},
): CameraCollision {
  const hit = multiRayCameraCollision(from, desired, boxes, opts);
  if (
    hit.hit &&
    hit.box &&
    hit.box.pushMode === "lift" &&
    hit.box.yMax - hit.box.yMin <= 1.35 &&
    (opts.liftDepth ?? 0) < 3
  ) {
    const liftedDesired: Vec3 = {
      x: desired.x,
      y: Math.max(desired.y, hit.box.yMax + 1.55),
      z: desired.z,
    };
    // 抬得太離譜（理想位本身好低、盒頂好高）就唔抬，停喺前面算
    if (liftedDesired.y - desired.y <= 3.2) {
      const lifted = resolveCameraPosition(
        from,
        liftedDesired,
        boxes.filter((box) => box !== hit.box),
        { ...opts, liftDepth: (opts.liftDepth ?? 0) + 1 },
      );
      const liftedClear = Math.hypot(
        lifted.position.x - from.x,
        lifted.position.y - from.y,
        lifted.position.z - from.z,
      );
      if (liftedClear > hit.distance + 0.5) return lifted;
    }
  }
  let position = pushPointOutOfCameraBoxes(hit.position, boxes, opts);
  const b = opts.bounds;
  if (b) {
    position = {
      x: Math.max(b.minX, Math.min(b.maxX, position.x)),
      y: Math.max(b.minY, Math.min(b.maxY ?? Number.POSITIVE_INFINITY, position.y)),
      z: Math.max(b.minZ, Math.min(b.maxZ, position.z)),
    };
  }
  return { ...hit, position };
}

/**
 * 回正／出生安全鏡頭角度（試玩意見）：唔好盲目將鏡頭推去黑貓
 * 背後——背後係牆嗰陣，喺附近角度入面揀一條視線最長、偏離
 * 目標角度最少嘅安全位。回傳 yaw 同已截停嘅鏡頭位置，俾
 * World3D 平滑轉過去，唔會回正入牆變黑畫面。
 */
export function chooseSafeCameraYaw(
  head: Vec3,
  desiredYaw: number,
  pitch: number,
  distance: number,
  boxes: readonly CameraBox[],
  opts: { radius?: number; minDistance?: number } = {},
): { yaw: number; position: Vec3; clearDistance: number; hit: boolean } {
  // 角度試得密啲（A1 回正）：平台邊／簷篷底附近，粗角度全部
  // 俾遮擋截短嗰陣，密啲先搵到啱啱繞得過嘅安全位，回正唔好
  // 一係冇反應、一係轉到去黑貓正面。
  const offsets = [
    0, 0.3, -0.3, 0.6, -0.6, 0.95, -0.95, 1.35, -1.35, 1.8, -1.8, Math.PI,
  ];
  let best: { yaw: number; position: Vec3; clearDistance: number; hit: boolean; score: number } | null =
    null;
  for (const offset of offsets) {
    const yaw = desiredYaw + offset;
    const desired = {
      x: head.x + Math.sin(yaw) * Math.cos(pitch) * distance,
      y: head.y - 0.1 + Math.sin(pitch) * distance,
      z: head.z + Math.cos(yaw) * Math.cos(pitch) * distance,
    };
    const resolved = resolveCameraPosition(head, desired, boxes, {
      radius: opts.radius ?? 0.46,
      minDistance: opts.minDistance ?? 2.4,
    });
    const clearDistance = Math.hypot(
      resolved.position.x - head.x,
      resolved.position.y - head.y,
      resolved.position.z - head.z,
    );
    // 視線長度行先，偏離回正方向扣分；全長無遮擋即刻用最接近嗰個。
    const score = clearDistance - Math.abs(offset) * 1.35;
    if (!best || score > best.score) {
      best = { yaw, position: resolved.position, clearDistance, hit: resolved.hit, score };
    }
    if (offset === 0 && !resolved.hit) break;
  }
  const chosen = best ?? {
    yaw: desiredYaw,
    position: { ...head },
    clearDistance: 0,
    hit: true,
    score: 0,
  };
  return {
    yaw: chosen.yaw,
    position: chosen.position,
    clearDistance: chosen.clearDistance,
    hit: chosen.hit,
  };
}

// ---------- 存檔版本與遷移 ----------

/** 當前存檔格式版本。新角色寫呢個版；舊版經 migrate 逐級升上嚟；
 *  新過呢個版嘅存檔（未來版）拒絕開啟，唔靜靜雞降級覆寫。 */
export const CURRENT_SAVE_VERSION = 2;

export type SaveVersionCheck =
  | { ok: true; fromVersion: number; toVersion: number; migrations: string[] }
  | {
      ok: false;
      code: "future-version" | "invalid-version";
      fromVersion: number | null;
      message: string;
    };

/**
 * 存檔版本檢查 + 遷移路徑：
 * - 冇 version 欄 = v0（最早期存檔），逐級遷移；
 * - v1 → v2：補齊後加欄位（第一案進度／裝備鎖定／未辨識／
 *   圖鑑記錄／掉落保底）並標記新版，之後寫入都係 v2；
 * - 未來版（> 當前）或者 version 唔係正整數：拒絕，俾 UI
 *   講明原因，唔好當損毀咁用舊進度覆寫佢。
 */
export function inspectSaveVersion(
  raw: unknown,
  currentVersion: number = CURRENT_SAVE_VERSION,
): SaveVersionCheck {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ok: false,
      code: "invalid-version",
      fromVersion: null,
      message: "存檔內容唔係有效物件，開啟唔到。",
    };
  }
  const version = (raw as { version?: unknown }).version;
  if (version === undefined) {
    return {
      ok: true,
      fromVersion: 0,
      toVersion: currentVersion,
      migrations: [
        "v0→v1：補齊職業以外嘅基礎進度欄位",
        "v1→v2：補齊第一案進度、裝備鎖定／未辨識、圖鑑記錄同掉落保底",
      ].slice(0, currentVersion),
    };
  }
  if (typeof version !== "number" || !Number.isInteger(version) || version < 0) {
    return {
      ok: false,
      code: "invalid-version",
      fromVersion: null,
      message: "存檔版本號唔正確，開啟唔到，唔會覆寫現有進度。",
    };
  }
  if (version > currentVersion) {
    return {
      ok: false,
      code: "future-version",
      fromVersion: version,
      message: `呢份存檔係 v${version}，新過而家遊戲支援嘅 v${currentVersion}。唔會降級開啟或者覆寫佢，請更新遊戲之後再試。`,
    };
  }
  const migrations: string[] = [];
  if (version < 1) migrations.push("v0→v1：補齊職業以外嘅基礎進度欄位");
  if (version < 2)
    migrations.push("v1→v2：補齊第一案進度、裝備鎖定／未辨識、圖鑑記錄同掉落保底");
  return { ok: true, fromVersion: version, toVersion: currentVersion, migrations };
}

// ---------- 同類玩法參考（對照後改寫，唔照抄） ----------
// 對照三類同行做法，借「玩法骨架」入返夜巡香港自己嘅案件世界：
// 1. 異常循環類：同一場景重複行、細節變咗就回頭 →「尾班車循環」
//    每日觀察練習（唔卡主線，錯咗講明邊度唔同，學識再嚟）。
// 2. 潛行類：收起存在感避開注視 → 戰鬥「屏息潛行」入 ATB
//    （降警戒＋下一次調查加成，但唔打斷蓄力，同閃避分工）。
// 3. 貓偵探類：線索上板連線推理 → 圖鑑「線索連線板」
//    （結案先開，連啱兩條線索揭一層檔案註解，唔劇透未結案）。
// 呢度只放純邏輯（場景生成／判定），內容文字同獎勵喺 App/content。

/** 尾班車循環：月台正常細節同異常版本。玩家先記住正常版，
 *  每回合場景出 4 個細節，有異常就回頭、冇異常就照行。 */
export interface LoopDetailDef {
  id: string;
  /** 正常月台應該係點（基準，玩家要記住） */
  normal: string;
  /** 異常版本（同正常差一個位） */
  anomaly: string;
  /** 錯咗之後講明邊度唔同（學習回饋，唔罰） */
  tell: string;
}

export const LOOP_DETAILS: readonly LoopDetailDef[] = [
  {
    id: "clock",
    normal: "月台時鐘指住凌晨一點十七分，秒針停定唔郁",
    anomaly: "月台時鐘指住凌晨一點十七分，秒針倒轉行",
    tell: "時鐘秒針倒轉——正常嗰陣秒針係停定嘅。",
  },
  {
    id: "footprints",
    normal: "濕腳印六下，第七下嗰格乾晒、留空",
    anomaly: "濕腳印七下，第七下濕到反光",
    tell: "第七下腳印出現咗——正常嗰陣第七格永遠乾、留空。",
  },
  {
    id: "poster",
    normal: "廣告燈箱播緊舊式汽水廣告，樽身冇字",
    anomaly: "廣告燈箱播緊舊式汽水廣告，樽身寫住你個名",
    tell: "廣告樽身多咗你個名——正常嗰陣樽身係冇字嘅。",
  },
  {
    id: "announce",
    normal: "廣播細聲講：「尾班車已經開出，請乘客離開月台。」",
    anomaly: "廣播細聲講：「尾班車已經開出，請乘客留喺月台。」",
    tell: "廣播改咗叫人留低——正常嗰陣係叫乘客離開月台。",
  },
  {
    id: "bench",
    normal: "長櫈上面放住一份摺好嘅舊報紙，日期係今日",
    anomaly: "長櫈上面放住一份摺好嘅舊報紙，日期係聽日",
    tell: "報紙日期變咗聽日——正常嗰陣日期係今日。",
  },
  {
    id: "tunnel",
    normal: "隧道口一片黑，遠處冇車頭燈",
    anomaly: "隧道口有兩點車頭燈，停定唔郁、唔接近",
    tell: "隧道口多咗停定嘅車頭燈——正常嗰陣隧道口係全黑嘅。",
  },
  {
    id: "tiles",
    normal: "彩虹磚牆由左至右：紅、橙、黃、綠、青、藍、紫",
    anomaly: "彩虹磚牆由左至右：紅、橙、黃、綠、青、紫、藍",
    tell: "磚牆尾兩隻色調轉咗——正常次序係藍先、紫後。",
  },
  {
    id: "catshadow",
    normal: "月台柱影子入面，黑貓影子得一隻",
    anomaly: "月台柱影子入面，黑貓影子有兩隻，一隻望住你",
    tell: "多咗一隻黑貓影子望住你——正常嗰陣得你自己一隻影。",
  },
];

/** 尾班車循環要連續判斷啱幾多回合先出到循環（第七下呼應第一案） */
export const LOOP_CLEAR_STREAK = 7;

export interface LoopRound {
  /** 今回合場景 4 個細節（文字已按正常／異常版本出） */
  details: { id: string; text: string; anomaly: boolean }[];
  hasAnomaly: boolean;
  /** 異常細節 id（冇異常就 null） */
  anomalyId: string | null;
}

/**
 * 生成一回合循環場景。rng 注入方便測試／模擬：
 * - 4 個唔重複細節，次序隨機；
 * - 約一半回合有異常，有就啱啱一個細節變咗；
 * - avoidAnomalyId：上一回合異常過嘅細節今回合唔再異常，
 *   唔俾玩家靠「上次嗰個」估，逼佢真係睇場景。
 */
export function makeLoopRound(
  rng: () => number,
  avoidAnomalyId?: string | null,
): LoopRound {
  const pool = [...LOOP_DETAILS];
  // Fisher–Yates，用注入 rng，唔直接用 Math.random（可測試）
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }
  const picked = pool.slice(0, 4);
  const hasAnomaly = rng() < 0.5;
  let anomalyId: string | null = null;
  if (hasAnomaly) {
    const candidates = picked.filter((d) => d.id !== avoidAnomalyId);
    const chosen = candidates[Math.floor(rng() * candidates.length)] ?? picked[0]!;
    anomalyId = chosen.id;
  }
  return {
    details: picked.map((d) => ({
      id: d.id,
      text: d.id === anomalyId ? d.anomaly : d.normal,
      anomaly: d.id === anomalyId,
    })),
    hasAnomaly,
    anomalyId,
  };
}

/** 循環判斷：有異常要回頭（back），冇異常照行（forward）。 */
export function loopChoiceCorrect(
  round: Pick<LoopRound, "hasAnomaly">,
  choice: "forward" | "back",
): boolean {
  return round.hasAnomaly ? choice === "back" : choice === "forward";
}

/** 線索連線板：兩條線索（次序唔拘）係咪一對已定義連線。
 *  links 係 [線索 index, 線索 index] 對；回傳連線序號，唔啱回 -1。 */
export function matchClueLink(
  links: readonly (readonly [number, number])[],
  a: number,
  b: number,
): number {
  if (a === b) return -1;
  return links.findIndex(
    ([x, y]) => (x === a && y === b) || (x === b && y === a),
  );
}

// ---------- 導航路徑（橙金帶／雙擊自動行共用） ----------

/** 地面障礙盒（2D）：導航同自動行避開呢啲盒，唔直穿牆。 */
export interface NavBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** 線段係咪穿過（膨脹後）障礙盒：slab 交點，端點喺盒入面都算穿。 */
export function segmentIntersectsNavBox(
  a: Vec2,
  b: Vec2,
  box: NavBox,
  inflate: number = 0,
): boolean {
  const minX = box.minX - inflate;
  const maxX = box.maxX + inflate;
  const minZ = box.minZ - inflate;
  const maxZ = box.maxZ + inflate;
  let tMin = 0;
  let tMax = 1;
  for (const axis of ["x", "z"] as const) {
    const lo = axis === "x" ? minX : minZ;
    const hi = axis === "x" ? maxX : maxZ;
    const delta = b[axis] - a[axis];
    if (Math.abs(delta) < 1e-9) {
      if (a[axis] < lo || a[axis] > hi) return false;
      continue;
    }
    let t1 = (lo - a[axis]) / delta;
    let t2 = (hi - a[axis]) / delta;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }
  return true;
}

/** 兩點之間直線係咪行得通（唔穿任何膨脹障礙盒）。 */
export function navLineClear(
  a: Vec2,
  b: Vec2,
  boxes: readonly NavBox[],
  inflate: number = 0.55,
): boolean {
  for (const box of boxes) {
    if (segmentIntersectsNavBox(a, b, box, inflate)) return false;
  }
  return true;
}

/**
 * 可行路徑 polyline（試玩 P0：橙金帶唔直穿牆）。
 * 先試直線；唔通就喺 1 米格網做 A*（8 方向、唔准切牆角），
 * 再用視線拉直（string pulling）收成少數轉彎點。
 * 回傳 [起點, ...轉彎點, 終點]；搵唔到路就回傳空陣列
 * （v0.9.2 無路停）：唔再俾一條直穿牆嘅假路線，呼叫方
 * 要停低／收起導引帶，唔好帶玩家磨牆。
 */
export function findNavPath(
  from: Vec2,
  to: Vec2,
  boxes: readonly NavBox[],
  opts: {
    bounds?: { minX: number; maxX: number; minZ: number; maxZ: number };
    inflate?: number;
    cell?: number;
  } = {},
): Vec2[] {
  const inflate = opts.inflate ?? 0.55;
  if (navLineClear(from, to, boxes, inflate)) return [{ ...from }, { ...to }];
  // v0.14.0 海邊夜話：導航範圍北延到燈塔（z 178），東延到碼頭（x 21）
  const bounds = opts.bounds ?? { minX: -13, maxX: 23, minZ: -72, maxZ: 180 };
  const cell = opts.cell ?? 1;
  const nx = Math.max(2, Math.floor((bounds.maxX - bounds.minX) / cell) + 1);
  const nz = Math.max(2, Math.floor((bounds.maxZ - bounds.minZ) / cell) + 1);
  const center = (ix: number, iz: number): Vec2 => ({
    x: bounds.minX + ix * cell,
    z: bounds.minZ + iz * cell,
  });
  const blocked = new Uint8Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const p = center(ix, iz);
      for (const box of boxes) {
        if (
          p.x > box.minX - inflate && p.x < box.maxX + inflate &&
          p.z > box.minZ - inflate && p.z < box.maxZ + inflate
        ) {
          blocked[iz * nx + ix] = 1;
          break;
        }
      }
    }
  }
  const nearestFree = (p: Vec2): number => {
    const cx = Math.max(0, Math.min(nx - 1, Math.round((p.x - bounds.minX) / cell)));
    const cz = Math.max(0, Math.min(nz - 1, Math.round((p.z - bounds.minZ) / cell)));
    if (!blocked[cz * nx + cx]) return cz * nx + cx;
    for (let r = 1; r < Math.max(nx, nz); r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const ix = cx + dx;
          const iz = cz + dz;
          if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue;
          if (!blocked[iz * nx + ix]) return iz * nx + ix;
        }
      }
    }
    return cz * nx + cx;
  };
  const start = nearestFree(from);
  const goal = nearestFree(to);
  const goalP = center(goal % nx, Math.floor(goal / nx));
  const gScore = new Float64Array(nx * nz).fill(Number.POSITIVE_INFINITY);
  const cameFrom = new Int32Array(nx * nz).fill(-1);
  const closed = new Uint8Array(nx * nz);
  gScore[start] = 0;
  // 簡單 binary heap（格數約 4k，唔使引入函式庫）
  const heap: number[] = [start];
  const fScore = new Float64Array(nx * nz).fill(Number.POSITIVE_INFINITY);
  const heuristic = (idx: number) => {
    const p = center(idx % nx, Math.floor(idx / nx));
    return Math.hypot(p.x - goalP.x, p.z - goalP.z);
  };
  fScore[start] = heuristic(start);
  const heapPush = (idx: number) => {
    heap.push(idx);
    let i = heap.length - 1;
    while (i > 0) {
      const parent = Math.floor((i - 1) / 2);
      if ((fScore[heap[parent]!] ?? 0) <= (fScore[heap[i]!] ?? 0)) break;
      [heap[parent], heap[i]] = [heap[i]!, heap[parent]!];
      i = parent;
    }
  };
  const heapPop = (): number | undefined => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length > 0 && last !== undefined) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let smallest = i;
        if (l < heap.length && (fScore[heap[l]!] ?? 0) < (fScore[heap[smallest]!] ?? 0)) smallest = l;
        if (r < heap.length && (fScore[heap[r]!] ?? 0) < (fScore[heap[smallest]!] ?? 0)) smallest = r;
        if (smallest === i) break;
        [heap[smallest], heap[i]] = [heap[i]!, heap[smallest]!];
        i = smallest;
      }
    }
    return top;
  };
  const dirs: [number, number, number][] = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
  ];
  let found = false;
  while (heap.length > 0) {
    const cur = heapPop();
    if (cur === undefined) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === goal) { found = true; break; }
    const cx = cur % nx;
    const cz = Math.floor(cur / nx);
    for (const [dx, dz, cost] of dirs) {
      const ix = cx + dx;
      const iz = cz + dz;
      if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue;
      const nIdx = iz * nx + ix;
      if (blocked[nIdx] || closed[nIdx]) continue;
      // 斜行唔准切牆角：兩邊正交格都通先准斜
      if (dx !== 0 && dz !== 0 && (blocked[cz * nx + ix] || blocked[iz * nx + cx])) continue;
      const tentative = (gScore[cur] ?? 0) + cost * cell;
      if (tentative < (gScore[nIdx] ?? Number.POSITIVE_INFINITY)) {
        gScore[nIdx] = tentative;
        cameFrom[nIdx] = cur;
        fScore[nIdx] = tentative + heuristic(nIdx);
        heapPush(nIdx);
      }
    }
  }
  if (!found) return [];
  const cells: Vec2[] = [];
  let cur = goal;
  while (cur !== -1) {
    cells.push(center(cur % nx, Math.floor(cur / nx)));
    if (cur === start) break;
    cur = cameFrom[cur] ?? -1;
  }
  cells.reverse();
  const raw: Vec2[] = [{ ...from }, ...cells, { ...to }];
  // 視線拉直：由起點逐段跳去最遠睇得通嘅點，轉彎點唔會貼住牆角抖
  const smooth: Vec2[] = [raw[0]!];
  let anchor = 0;
  while (anchor < raw.length - 1) {
    let next = anchor + 1;
    for (let j = raw.length - 1; j > anchor + 1; j--) {
      if (navLineClear(raw[anchor]!, raw[j]!, boxes, inflate * 0.82)) {
        next = j;
        break;
      }
    }
    smooth.push(raw[next]!);
    anchor = next;
  }
  return smooth;
}

/** polyline 總長（米）：導引距離用路徑長，唔用直線距離，
 *  跟帶行距離只會降，唔會因為繞牆突然升返。 */
export function pathLength(points: readonly Vec2[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.z - points[i - 1]!.z);
  }
  return total;
}

/** 沿 polyline 行 distance 米嗰點 + 嗰段方向（流動箭嘴用，
 *  箭嘴方向永遠跟路徑段，唔跟直線目標方向）。 */
export function pointAlongPath(
  points: readonly Vec2[],
  distance: number,
): { point: Vec2; yaw: number } | null {
  if (points.length < 2) return null;
  let left = Math.max(0, distance);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    if (seg < 1e-6) continue;
    if (left <= seg) {
      const f = left / seg;
      return {
        point: { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f },
        yaw: Math.atan2(b.x - a.x, b.z - a.z),
      };
    }
    left -= seg;
  }
  const a = points[points.length - 2]!;
  const b = points[points.length - 1]!;
  return { point: { ...b }, yaw: Math.atan2(b.x - a.x, b.z - a.z) };
}

/** 角度差收埋去 [-π, π]：鏡頭回正／折返轉向共用。 */
export function angleDelta(target: number, current: number): number {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * 任務箭嘴方向（8 方）連遲滯：近牆／路徑轉彎嗰陣箭嘴唔好
 * 喺兩個方向之間閃。rel 係目標方向相對鏡頭前方嘅角度差；
 * 要越過扇區邊界再加 margin 先換箭嘴。
 */
export function stableArrowIndex(
  rel: number,
  prevIndex: number | null,
  margin: number = 0.06,
): number {
  const sector = Math.PI / 4;
  const raw = ((Math.round(-rel / sector) % 8) + 8) % 8;
  if (prevIndex === null || raw === prevIndex) return raw;
  // 目前箭嘴代表嘅中心 rel；離中心未夠半扇區+margin 就唔換。
  // v0.9.1：方向大跳（轉彎／繞牆後差成格半以上）即刻跟新方向，
  // 唔俾遲滯拖住舊箭嘴出現「三角反向」嗰種錯覺。
  const centerRel = -prevIndex * sector;
  const off = Math.abs(angleDelta(rel, centerRel));
  if (off > sector * 1.5) return raw;
  return off > sector / 2 + margin ? raw : prevIndex;
}

/**
 * 清走玩家已經行過嘅導航 waypoint（v0.9.1 P0：導航三方同一切線）。
 * 舊版路徑起點每幀貼返玩家、但 waypoint 唔清，玩家行過轉彎點
 * 之後第一段會指返轉頭，箭嘴／橙金帶／小地圖就同真路線打架。
 * 規則：下一個 waypoint 喺 accept 米內、或者玩家已經越過佢
 * （投影過咗嗰點）就丟棄；最後一個（目標）永遠保留。
 */
export function pruneNavPath(
  points: readonly Vec2[],
  pos: Vec2,
  accept: number = 0.9,
): Vec2[] {
  if (points.length === 0) return [];
  if (points.length <= 2) {
    const out = points.map((p) => ({ ...p }));
    out[0] = { ...pos };
    return out;
  }
  const out = points.map((p) => ({ ...p }));
  while (out.length > 2) {
    const next = out[1]!;
    const after = out[2]!;
    const dNext = Math.hypot(next.x - pos.x, next.z - pos.z);
    // 越過判定：由 next 指向 after 嘅方向上，玩家已經過咗 next，
    // 而且唔係離條線好遠（離線遠係偏離路線，交俾重算處理，
    // 唔好亂丟 waypoint）。v0.9.2 放寬到貼住下一段 1.2 米內
    // 都算行過，轉彎位唔再留一截指返轉頭嘅殘段。
    const segX = after.x - next.x;
    const segZ = after.z - next.z;
    const segLen = Math.hypot(segX, segZ) || 1;
    const along = ((pos.x - next.x) * segX + (pos.z - next.z) * segZ) / segLen;
    const offLine = Math.abs(
      ((pos.x - next.x) * segZ - (pos.z - next.z) * segX) / segLen,
    );
    const passed = along > 0.25 && (dNext < 2.2 || offLine < 1.2);
    // 貼到幾乎重疊嘅中途點直接丟：留住只會令切線亂跳
    const duplicate = Math.hypot(after.x - next.x, after.z - next.z) < 0.15;
    if (dNext <= accept || passed || duplicate) out.splice(1, 1);
    else break;
  }
  out[0] = { ...pos };
  return out;
}

/**
 * 自動行沿線減速（v0.9.2）：速度按「沿路徑剩餘長」收，
 * 唔按直線距離——繞牆嗰陣直線好近但條路仲長，唔應該
 * 提前慢到爬；臨到轉彎點而且轉角大就預先收慢，唔好
 * 衝過轉彎位再擰返轉頭。回傳 magnitude（0.22–0.85），
 * 同 movementVector 嘅 magnitude 同一把尺。
 */
export function autoNavMagnitude(
  points: readonly Vec2[],
  stopDist: number,
): number {
  if (points.length < 2) return 0;
  const remaining = pathLength(points);
  let magnitude = Math.max(0.22, Math.min(0.85, (remaining - stopDist) / 4));
  // 轉彎預減速：下一個轉彎點喺 1.6 米內、轉角超過約 55°
  if (points.length > 2) {
    const a = points[0]!;
    const b = points[1]!;
    const c = points[2]!;
    const dTurn = Math.hypot(b.x - a.x, b.z - a.z);
    if (dTurn < 1.6) {
      const v1 = { x: b.x - a.x, z: b.z - a.z };
      const v2 = { x: c.x - b.x, z: c.z - b.z };
      const l1 = Math.hypot(v1.x, v1.z) || 1;
      const l2 = Math.hypot(v2.x, v2.z) || 1;
      const cos = (v1.x * v2.x + v1.z * v2.z) / (l1 * l2);
      if (cos < 0.57) magnitude = Math.min(magnitude, 0.45);
    }
  }
  return magnitude;
}

/**
 * 導航切線（同一條俾任務箭嘴用；橙金帶箭嘴跟路徑段、
 * 小地圖畫同一條 polyline，三方永遠同一方向）。
 * 用「玩家 → 路徑前方 lookAhead 米嗰點」嘅弦方向，
 * 轉彎位唔會俾一段好短嘅殘段扯去反方向。
 */
export function navTangent(
  points: readonly Vec2[],
  lookAhead: number = 2.4,
): { yaw: number; point: Vec2 } | null {
  if (points.length < 2) return null;
  const at = pointAlongPath(points, lookAhead);
  if (!at) return null;
  const from = points[0]!;
  const dx = at.point.x - from.x;
  const dz = at.point.z - from.z;
  if (Math.hypot(dx, dz) < 0.05) return { yaw: at.yaw, point: at.point };
  return { yaw: Math.atan2(dx, dz), point: at.point };
}

/**
 * NPC 分離讓路（v0.9.1 唔重疊，v0.9.2 切向滑行，
 * v0.9.3 Claude Patch 1：偏移一律由 home 起計）。
 * 計 NPC 應該退去嘅偏移（相對佢企開嗰位 home）：
 * - 同黑貓保持距離：入到 2.8 米開始退，退到至少離黑貓約 1.3 米；
 * - 切向滑行：唔淨係直線後退（會退入舖面／俾牆頂住），
 *   加一個沿行人路切線方向嘅分量，側身滑開讓條路出嚟；
 *   滑邊邊由舖面方向同現有偏移決定，唔會左右反覆跳；
 * - 同其他街坊保持 1.5 米，唔好俾黑貓逼埋一齊疊住；
 * - 偏移封頂 maxOffset，唔會退入舖面／牆身太深；
 * - 黑貓企正喺 home 上面（距離≈0）就向舖面方向退，唔企定疊住；
 * - 偏移由 home 起計、距離用 home 量：黑貓行遠，偏移自然
 *   逐漸歸零，街坊慢慢行返企位；唔用而家位置累積，
 *   唔會「退開咗就永遠企歪」或者退返抖動。
 * 實際移動由 npcStepToward 用阻尼行過去，幀率唔同手感一致。
 */
export function npcSeparationOffset(
  home: Vec2,
  current: Vec2,
  player: Vec2,
  others: readonly Vec2[],
  opts: { maxOffset?: number; shopDirX?: number } = {},
): Vec2 {
  const maxOffset = opts.maxOffset ?? 1.7;
  const shopDirX = opts.shopDirX ?? Math.sign(home.x || 1);
  let wantX = 0;
  let wantZ = 0;
  // 用 home 量距離（唔用而家位置）：退開之後唔會因為企遠咗
  // 就以為冇人逼而即刻返去，亦唔會累積偏移唔返企位。
  const dx = home.x - player.x;
  const dz = home.z - player.z;
  const d = Math.hypot(dx, dz);
  if (d < 2.8) {
    const strength = (1 - d / 2.8) * 1.9;
    if (d > 0.05) {
      const rx = dx / d;
      const rz = dz / d;
      wantX += rx * strength;
      wantZ += rz * strength;
      // 切向滑行：垂直徑向嘅方向揀向舖面嗰邊滑；如果現有
      // 偏移已經滑咗去某一邊就跟住嗰邊（遲滯），唔好喺
      // 黑貓正前方左右搖擺揀唔定邊。
      let tx = -rz;
      let tz = rx;
      const curOffX = current.x - home.x;
      const curOffZ = current.z - home.z;
      const sideScore = tx * shopDirX + (curOffX * tx + curOffZ * tz) * 0.8;
      if (sideScore < 0) {
        tx = -tx;
        tz = -tz;
      }
      const slide = strength * 0.55;
      wantX += tx * slide;
      wantZ += tz * slide;
    } else {
      wantX += shopDirX * strength;
    }
    // 少少向舖面偏，退開行人路中央，唔好退去路中心俾電車位
    wantX += shopDirX * strength * 0.35;
  }
  for (const other of others) {
    const ox = home.x - other.x;
    const oz = home.z - other.z;
    const od = Math.hypot(ox, oz);
    if (od > 0.05 && od < 1.5) {
      const push = (1 - od / 1.5) * 0.9;
      wantX += (ox / od) * push;
      wantZ += (oz / od) * push;
    }
  }
  // want 本身就係相對 home 嘅總偏移：冇人逼就係 0，
  // 街坊自然行返企位（唔再加 current-home 累積）。
  let offX = wantX;
  let offZ = wantZ;
  const offLen = Math.hypot(offX, offZ);
  if (offLen > maxOffset) {
    offX = (offX / offLen) * maxOffset;
    offZ = (offZ / offLen) * maxOffset;
  }
  // 死區：細過 2 厘米當企定，唔好無限微抖
  if (Math.hypot(offX, offZ) < 0.02) return { x: 0, z: 0 };
  return { x: offX, z: offZ };
}

/** 幀率無關嘅阻尼係數：rate 越大跟得越貼，dt 幾多都同一手感。 */
export function dampFactor(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * Math.max(0, dt));
}

/**
 * NPC 阻尼移動（v0.9.2）：帶速度嘅臨界阻尼彈簧行去目標位。
 * 退開嗰陣反應快（stiffness 高）、返企位嗰陣柔和啲，
 * 到位唔過衝唔抖；速度封頂，黑貓衝埋嚟都唔會瞬移。
 * 回傳新位置同新速度，呼叫方存返速度俾下一幀。
 */
export function npcStepToward(
  pos: Vec2,
  vel: Vec2,
  target: Vec2,
  dt: number,
  opts: { maxSpeed?: number; stiffness?: number } = {},
): { pos: Vec2; vel: Vec2 } {
  const step = Math.max(0, Math.min(dt, 0.05));
  const dx = target.x - pos.x;
  const dz = target.z - pos.z;
  const dist = Math.hypot(dx, dz);
  // 貼到位就吸附企定，速度歸零，唔好圍住目標打圈
  if (dist < 0.03 && Math.hypot(vel.x, vel.z) < 0.25) {
    return { pos: { ...target }, vel: { x: 0, z: 0 } };
  }
  const stiffness = opts.stiffness ?? 14;
  const damping = 2 * Math.sqrt(stiffness) * 0.92;
  let vx = vel.x + (dx * stiffness - vel.x * damping) * step;
  let vz = vel.z + (dz * stiffness - vel.z * damping) * step;
  const maxSpeed = opts.maxSpeed ?? 3.4;
  const speed = Math.hypot(vx, vz);
  if (speed > maxSpeed) {
    vx = (vx / speed) * maxSpeed;
    vz = (vz / speed) * maxSpeed;
  }
  return {
    pos: { x: pos.x + vx * step, z: pos.z + vz * step },
    vel: { x: vx, z: vz },
  };
}
