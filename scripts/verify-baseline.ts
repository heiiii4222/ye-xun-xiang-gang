// ============================================================
// 夜巡香港 — 基線驗收 harness（A2 夾位／A1 平台鏡頭／α 拾取／
// 標題安全區／主線 B／成長系統／v0.9.10–v0.9.11 穩定收口）
// ============================================================
// 用法：bun scripts/verify-baseline.ts（或 bun run verify:baseline）
// 全部通過 exit 0，任何一項失敗 exit 1 並逐項列明。
//
// 目的：v0.9.5 三項修復（A2/A1/α）同標題遮眼修復唔好俾之後
// 嘅改版靜靜雞整返壞。呢度驗嘅係 engine.ts 純函數行為 +
// α 碎片座標放置 + 標題版式結構，唔使開瀏覽器、唔靠截圖估。
// 真機手感（搖桿／鏡頭平滑／拾取觸發）仍然要試玩確認，
// harness 過關唔等於真機過關——基線閘門兩樣都要。
// ============================================================

import { readFileSync } from "node:fs";
import {
  chooseSafeCameraYaw,
  coverFocalBandY,
  HERO_OBJECT_POSITION_Y,
  INTERACT_RADIUS_M,
  multiRayCameraCollision,
  pickInteractMarker,
  pointInsidePlayerBoxes,
  pushPointOutOfCameraBoxes,
  resolveCameraPosition,
  resolvePlayerCollision,
  segmentCameraCollision,
  type CameraBox,
  type InteractKind,
  type PlayerBox,
} from "../client/src/game/engine";
import {
  EQUIP_SLOT,
  TALENTS,
  emptyEquippedSlots,
  equippedIds,
  growthInventory,
  growthValidationIssues,
  normalizeActiveSlots,
  normalizeEquippedSlots,
  normalizeTalents,
  talentPointsTotal,
  toggleActiveSlot,
  toggleEquipSlot,
  toggleEquippedTalent,
} from "../client/src/game/growth";
import {
  applyMainlineBFact,
  MAINLINE_B_CH1,
  MAINLINE_B_CH2,
  mainlineBCh2NextTarget,
  mainlineBCh2Progress,
  mainlineBCurrentChapter,
  mainlineBNextTarget,
  mainlineBProgress,
  normalizeMainlineBFacts,
} from "../client/src/game/mainlineB";
import { newGame, tryOpenSaveTextDetailed } from "../client/src/game/save";
import {
  checksumSaveText,
  clearLocalSaveSlots,
  createSaveOperationChain,
  decodeExportCode,
  deleteServerSaveWithRetry,
  encodeExportCode,
  isLocalSaveNewer,
  LEGACY_SAVE_KEY,
  readLegacyLocalSave,
  readLocalSlots,
  saveRetryDelayMs,
  selectLocalSave,
  serializeSaveCore,
  serializeSaveState,
  SLOT_PREFIX,
  writeLocalSlot,
  type SaveStorage,
  type ServerSaveTransport,
} from "../client/src/game/saveGateway";
import {
  BAG_CAPACITY,
  DEDUCTION_THRESHOLDS,
  DISMANTLE_BASE,
  DISMANTLE_PER_LEVEL,
  DROP_PITY_MAX,
  FOCUS_MAX,
  TRAM_PERIOD,
} from "../client/src/game/balance";
import {
  EQUIP_EFFECT,
  EQUIP_SETS,
  applyDrop,
  bagCount,
  caseDropChance,
  clearBackpack,
  clearBackpackPreview,
  compareVerdict,
  dismantleEquipment,
  dismantleValue,
  equipWeightedScore,
  identifyEquipment,
  pickDropId,
  quickDropChance,
  toggleEquipLock,
} from "../client/src/game/equipment";
import {
  clamp100,
  derivedStats,
  gainXp,
  grantAction,
  hkToday,
} from "../client/src/game/progression";
import {
  alertLevelFor,
  alertMods,
  alertPhaseFor,
  applyExposure,
  counterRange,
  effectiveAlert,
  enterAlertCooldown,
  exposureMods,
  exposureTier,
  fmtRange,
  intentFor,
  interruptsBurst,
  investigateChance,
  nightWatchFor,
  noiseFor,
  sootheChance,
  tramPassTurn,
  type Battle,
} from "../client/src/game/battleRules";
import { contentIdIssues } from "../client/src/game/contentCheck";
import { EQUIPMENT, LOCATIONS, xpForLevel } from "../client/src/game/content";

let passed = 0;
const failures: string[] = [];

function check(group: string, name: string, ok: boolean, detail = "") {
  if (ok) {
    passed++;
  } else {
    failures.push(`[${group}] ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const near = (a: number, b: number, eps = 0.05) => Math.abs(a - b) <= eps;

// 確定性偽隨機（LCG），fuzz 每次跑同一批案例，失敗可重現。
function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ============================================================
// A2 夾位：resolvePlayerCollision / pointInsidePlayerBoxes
// ============================================================
{
  const G = "A2 夾位";

  // 空地唔郁
  const free = resolvePlayerCollision({ x: 1, z: 2 }, []);
  check(G, "空地位置不變", free.x === 1 && free.z === 2);

  // 單牆推返出嚟，推完唔喺盒入面
  const wall: PlayerBox = { minX: 2, maxX: 4, minZ: -5, maxZ: 5 };
  const pushed = resolvePlayerCollision({ x: 2.2, z: 0 }, [wall]);
  check(G, "單牆推出盒外", !pointInsidePlayerBoxes(pushed, [wall]), JSON.stringify(pushed));
  check(G, "單牆沿最短軸推（向西）", pushed.x < 2 && near(pushed.z, 0));

  // 窄縫夾位：電車盒 + 的士盒之間縫隙細過玩家直徑，企正中間
  // 推擠會振盪，要靠逃生搜尋出到嚟，唔准留低夾位。
  const tram: PlayerBox = { minX: -3, maxX: -0.3, minZ: -8, maxZ: 8 };
  const taxi: PlayerBox = { minX: 0.3, maxX: 2.3, minZ: -8, maxZ: 8 };
  const gap = resolvePlayerCollision({ x: 0, z: 0 }, [tram, taxi]);
  check(
    G,
    "窄縫夾位逃生成功",
    !pointInsidePlayerBoxes(gap, [tram, taxi]),
    JSON.stringify(gap),
  );
  check(
    G,
    "窄縫逃生唔瞬移太遠（≤5.5 米）",
    Math.hypot(gap.x, gap.z) <= 5.5,
    JSON.stringify(gap),
  );
  // 冪等：解困後再解一次唔應該再郁（存檔寫返正確位置嘅前提）
  const gap2 = resolvePlayerCollision(gap, [tram, taxi]);
  check(G, "解困結果冪等", near(gap2.x, gap.x, 0.001) && near(gap2.z, gap.z, 0.001));

  // 牆角：兩面垂直牆夾角
  const cornerA: PlayerBox = { minX: 1, maxX: 6, minZ: -6, maxZ: 6 };
  const cornerB: PlayerBox = { minX: -6, maxX: 6, minZ: 1, maxZ: 6 };
  const corner = resolvePlayerCollision({ x: 1.2, z: 1.2 }, [cornerA, cornerB]);
  check(G, "牆角夾位出到嚟", !pointInsidePlayerBoxes(corner, [cornerA, cornerB]));

  // 平台上面唔俾平台盒推走：企到高過盒頂（h）就越得過
  const platform: PlayerBox = { minX: -4, maxX: 4, minZ: -4, maxZ: 4, h: 2.2 };
  const onPlatform = resolvePlayerCollision({ x: 0, z: 0 }, [platform], {
    groundYAt: () => 2.2,
  });
  check(G, "企喺平台上面唔俾推走", onPlatform.x === 0 && onPlatform.z === 0);
  const underPlatform = resolvePlayerCollision({ x: 0, z: 0 }, [platform], {
    groundYAt: () => 0,
  });
  check(
    G,
    "平台底地面照樣推返出嚟",
    !pointInsidePlayerBoxes(underPlatform, [platform], { groundYAt: () => 0 }),
  );

  // 頭頂招牌（yMin）：地面行得過，跳起先撞
  const sign: PlayerBox = { minX: -1, maxX: 1, minZ: -1, maxZ: 1, yMin: 2.6 };
  const underSign = resolvePlayerCollision({ x: 0, z: 0 }, [sign], { groundYAt: () => 0 });
  check(G, "地面行過頭頂招牌唔俾推", underSign.x === 0 && underSign.z === 0);
  const jumpIntoSign = resolvePlayerCollision({ x: 0, z: 0 }, [sign], {
    groundYAt: () => 1.0,
  });
  check(
    G,
    "跳起撞招牌推返出嚟",
    !pointInsidePlayerBoxes(jumpIntoSign, [sign], { groundYAt: () => 1.0 }),
  );

  // 逃生優先同高度：平台上夾位唔瞬移落街
  const platGround = (x: number) => (x > -6 ? 2.2 : 0);
  const platBoxA: PlayerBox = { minX: -2, maxX: -0.3, minZ: -8, maxZ: 8, h: 9 };
  const platBoxB: PlayerBox = { minX: 0.3, maxX: 2, minZ: -8, maxZ: 8, h: 9 };
  const platEscape = resolvePlayerCollision({ x: 0, z: 0 }, [platBoxA, platBoxB], {
    groundYAt: platGround,
  });
  check(
    G,
    "平台夾位逃生留返平台高度",
    !pointInsidePlayerBoxes(platEscape, [platBoxA, platBoxB], { groundYAt: platGround }) &&
      Math.abs(platGround(platEscape.x) - 2.2) <= 0.75,
    JSON.stringify(platEscape),
  );

  // 邊界 clamp + NaN 防護（壞存檔座標入街唔好卡死）
  const bounded = resolvePlayerCollision({ x: 999, z: -999 }, []);
  check(G, "超出街道邊界 clamp 返入嚟", bounded.x <= 27 && bounded.z >= -70);
  const nanPos = resolvePlayerCollision({ x: Number.NaN, z: Number.NaN }, [wall]);
  check(
    G,
    "NaN 座標回傳有限位置",
    Number.isFinite(nanPos.x) && Number.isFinite(nanPos.z),
    JSON.stringify(nanPos),
  );

  // Fuzz：稀疏障礙格仔 + 隨機位置，解困後永遠唔喺盒入面
  const rng = makeRng(20261227);
  let fuzzFail = 0;
  for (let i = 0; i < 400; i++) {
    const boxes: PlayerBox[] = [];
    for (let gx = -3; gx <= 3; gx++) {
      for (let gz = -3; gz <= 3; gz++) {
        if (rng() < 0.45) continue;
        const w = 1 + rng() * 3;
        const d = 1 + rng() * 3;
        boxes.push({
          minX: gx * 8 - w / 2,
          maxX: gx * 8 + w / 2,
          minZ: gz * 8 - d / 2,
          maxZ: gz * 8 + d / 2,
        });
      }
    }
    const pos = { x: (rng() - 0.5) * 44, z: (rng() - 0.5) * 44 };
    const out = resolvePlayerCollision(pos, boxes);
    if (pointInsidePlayerBoxes(out, boxes)) fuzzFail++;
  }
  check(G, "fuzz 400 案例解困後唔留夾位", fuzzFail === 0, `失敗 ${fuzzFail} 宗`);
}

// ============================================================
// A1 平台鏡頭：resolveCameraPosition / chooseSafeCameraYaw 等
// ============================================================
{
  const G = "A1 鏡頭";
  const insideCamBox = (p: { x: number; y: number; z: number }, boxes: CameraBox[], r = 0.46) =>
    boxes.some(
      (b) =>
        p.x > b.minX - r && p.x < b.maxX + r &&
        p.z > b.minZ - r && p.z < b.maxZ + r &&
        p.y > b.yMin - r && p.y < b.yMax + r,
    );

  // 無遮擋直達理想位
  const clear = resolveCameraPosition({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 2.4, z: 7 }, []);
  check(G, "無遮擋鏡頭直達", !clear.hit && near(clear.position.z, 7));

  // 牆近過 minDistance：停喺牆前，唔准為湊距離入牆
  const nearWall: CameraBox = { minX: -4, maxX: 4, minZ: 1.6, maxZ: 2.4, yMin: 0, yMax: 6, pushMode: "xz" };
  const stopped = segmentCameraCollision(
    { x: 0, y: 1.6, z: 0 },
    { x: 0, y: 1.6, z: 8 },
    [nearWall],
    { minDistance: 3.2 },
  );
  check(
    G,
    "牆近過 minDistance 停喺牆前唔入牆",
    stopped.hit && stopped.position.z < nearWall.minZ && stopped.distance < 3.2,
    JSON.stringify(stopped.position),
  );

  // 黑貓頭已經喺盒擴張範圍（貼簷篷底）：唔計嗰盒，射線出得去
  const canopyOverHead: CameraBox = { minX: -3, maxX: 3, minZ: -3, maxZ: 3, yMin: 2.0, yMax: 2.3, pushMode: "lift" };
  const fromUnder = segmentCameraCollision(
    { x: 0, y: 1.7, z: 0 },
    { x: 0, y: 1.7, z: 8 },
    [canopyOverHead],
  );
  check(G, "貼簷篷底起點唔截死射線", !fromUnder.hit);

  // 薄平台抬鏡（A1 核心）：理想位喺平台另一邊，鏡頭升上平台頂
  // 而唔係停喺平台底變黑平面。
  const platformBox: CameraBox = { minX: -3, maxX: 3, minZ: 2, maxZ: 6, yMin: 1.9, yMax: 2.1, pushMode: "lift" };
  const lifted = resolveCameraPosition(
    { x: 0, y: 1.6, z: 0 },
    { x: 0, y: 2.2, z: 7 },
    [platformBox],
  );
  check(
    G,
    "薄平台抬鏡升上頂",
    lifted.position.y > platformBox.yMax + 0.46 && !insideCamBox(lifted.position, [platformBox]),
    JSON.stringify(lifted.position),
  );
  check(G, "抬鏡後視線長過截停距離", lifted.distance > 2);

  // 薄遮擋太高：抬得太離譜就唔抬，停喺遮擋前面
  const highThin: CameraBox = { minX: -3, maxX: 3, minZ: 2, maxZ: 6, yMin: 5.8, yMax: 6.0, pushMode: "lift" };
  const notLifted = resolveCameraPosition(
    { x: 0, y: 1.6, z: 0 },
    { x: 0, y: 2.2, z: 7 },
    [highThin],
  );
  check(
    G,
    "過高薄遮擋唔硬抬、停喺前面",
    notLifted.position.y < 4 && !insideCamBox(notLifted.position, [highThin]),
    JSON.stringify(notLifted.position),
  );

  // 厚遮擋（>1.35 米）唔當薄平台抬
  const thickLift: CameraBox = { minX: -3, maxX: 3, minZ: 2, maxZ: 6, yMin: 0.5, yMax: 2.1, pushMode: "lift" };
  const thickResult = resolveCameraPosition(
    { x: 0, y: 1.6, z: 0 },
    { x: 0, y: 2.2, z: 7 },
    [thickLift],
  );
  check(
    G,
    "厚遮擋唔抬鏡、停喺前面",
    thickResult.position.z < thickLift.minZ && !insideCamBox(thickResult.position, [thickLift]),
    JSON.stringify(thickResult.position),
  );

  // pushPointOut 三種 pushMode
  const liftPushed = pushPointOutOfCameraBoxes({ x: 0, y: 2.0, z: 4 }, [platformBox]);
  check(G, "pushOut lift 升上盒頂", liftPushed.y > platformBox.yMax + 0.46);
  const xzWall: CameraBox = { minX: 1, maxX: 3, minZ: -3, maxZ: 3, yMin: 0, yMax: 6, pushMode: "xz" };
  const xzPushed = pushPointOutOfCameraBoxes({ x: 1.2, y: 2.0, z: 0 }, [xzWall]);
  check(
    G,
    "pushOut xz 只水平推、高度不變",
    xzPushed.x < xzWall.minX && near(xzPushed.y, 2.0),
    JSON.stringify(xzPushed),
  );
  const slab: CameraBox = { minX: -3, maxX: 3, minZ: -3, maxZ: 3, yMin: 1.8, yMax: 2.2, pushMode: "shortest" };
  const slabPushed = pushPointOutOfCameraBoxes({ x: 0, y: 2.15, z: 0 }, [slab]);
  check(G, "pushOut shortest 近頂向上推", slabPushed.y > slab.yMax);

  // 多射線：中心線擦過招牌邊、偏移射線先撞到都要截停
  const signEdge: CameraBox = { minX: 0.47, maxX: 1.6, minZ: 4, maxZ: 5, yMin: 0, yMax: 3, pushMode: "shortest" };
  const centerOnly = segmentCameraCollision({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 1.6, z: 8 }, [signEdge]);
  const multi = multiRayCameraCollision({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 1.6, z: 8 }, [signEdge]);
  check(
    G,
    "多射線捉到中心線漏咗嘅招牌邊",
    !centerOnly.hit && multi.hit && multi.distance < 8,
    `center hit=${centerOnly.hit} multi hit=${multi.hit} d=${multi.distance}`,
  );

  // 回正安全角度：開闊地方唔轉向；背後係牆就繞去視線長嘅角度
  const open = chooseSafeCameraYaw({ x: 0, y: 1.6, z: 0 }, 0, 0.35, 7, []);
  check(G, "開闊地方回正唔轉向", !open.hit && near(open.yaw, 0, 0.001));
  const wallBehind: CameraBox = { minX: -5, maxX: 5, minZ: 2.2, maxZ: 3.2, yMin: 0, yMax: 7, pushMode: "xz" };
  const safe = chooseSafeCameraYaw({ x: 0, y: 1.6, z: 0 }, 0, 0.35, 7, [wallBehind]);
  const direct = resolveCameraPosition(
    { x: 0, y: 1.6, z: 0 },
    { x: 0, y: 1.5 + Math.sin(0.35) * 7, z: Math.cos(0.35) * 7 },
    [wallBehind],
  );
  check(
    G,
    "背後係牆回正繞去安全角度、視線長過直推",
    safe.clearDistance > direct.distance && !insideCamBox(safe.position, [wallBehind]),
    `safe=${safe.clearDistance.toFixed(2)} direct=${direct.distance.toFixed(2)}`,
  );

  // Fuzz：稀疏鏡頭盒 + 隨機理想位，解算後唔入盒
  const rng = makeRng(987654);
  let fuzzFail = 0;
  for (let i = 0; i < 300; i++) {
    const boxes: CameraBox[] = [];
    for (let gx = -2; gx <= 2; gx++) {
      for (let gz = -2; gz <= 2; gz++) {
        if (rng() < 0.5) continue;
        const thin = rng() < 0.4;
        boxes.push({
          minX: gx * 9 - 2,
          maxX: gx * 9 + 2,
          minZ: gz * 9 - 2,
          maxZ: gz * 9 + 2,
          yMin: thin ? 1.8 + rng() : 0,
          yMax: thin ? 2.0 + rng() : 5 + rng() * 3,
          pushMode: thin ? "lift" : rng() < 0.5 ? "xz" : "shortest",
        });
      }
    }
    const head = { x: (rng() - 0.5) * 30, y: 1.6, z: (rng() - 0.5) * 30 };
    const yaw = rng() * Math.PI * 2;
    const desired = {
      x: head.x + Math.sin(yaw) * 7,
      y: 1.5 + Math.sin(0.35) * 7,
      z: head.z + Math.cos(yaw) * 7,
    };
    const out = resolveCameraPosition(head, desired, boxes);
    // 容許 2cm 邊界誤差；入盒深過呢個先算失敗
    if (insideCamBox(out.position, boxes, 0.44)) fuzzFail++;
  }
  check(G, "fuzz 300 案例鏡頭解算後唔入盒", fuzzFail === 0, `失敗 ${fuzzFail} 宗`);
}

// ============================================================
// α 筆記拾取：pickInteractMarker + 碎片座標放置
// ============================================================
{
  const G = "α 拾取";
  const marker = (id: string, kind: InteractKind, x: number, z: number) => ({ id, kind, x, z });
  const origin = { x: 0, z: 0 };

  // 企正喺碎片上面，4 米外支線街坊唔准搶掣（α 原始 bug）
  const underfoot = pickInteractMarker(
    [marker("note:note-1", "collect", 0.2, 0), marker("quest:sq-x", "side", 4.0, 0)],
    origin,
  );
  check(G, "企喺碎片上面出拾起掣、唔俾遠處街坊搶", underfoot?.id === "note:note-1");

  // 距離相近（≤1.5 米帶寬）先至優先級生效：主線贏收集
  const nearMain = pickInteractMarker(
    [marker("collect:a", "collect", 1.2, 0), marker("case:choihung", "main", 2.0, 0)],
    origin,
  );
  check(G, "距離相近主線優先過收集", nearMain?.id === "case:choihung");

  // 主線遠好多就唔搶：近身收集贏
  const farMain = pickInteractMarker(
    [marker("collect:a", "collect", 1.0, 0), marker("case:choihung", "main", 3.0, 0)],
    origin,
  );
  check(G, "主線遠過帶寬唔搶近身收集", farMain?.id === "collect:a");

  // 第一案調查位最高優先（帶寬內贏主線）
  const investigate = pickInteractMarker(
    [marker("case:choihung", "main", 1.0, 0), marker("firstcase:spot-1", "investigate", 2.4, 0)],
    origin,
  );
  check(G, "調查位帶寬內最高優先", investigate?.id === "firstcase:spot-1");

  // 鎖定遲滯：已出緊嘅掣唔俾同級／低級近少少嘅挑戰者搶走閃爍
  const lockedKept = pickInteractMarker(
    [marker("quest:sq-x", "side", 2.0, 0), marker("collect:a", "collect", 1.8, 0)],
    origin,
    "quest:sq-x",
  );
  check(G, "鎖定遲滯唔閃爍換掣", lockedKept?.id === "quest:sq-x");

  // 但企到埋身嘅新目標照換
  const lockedOverridden = pickInteractMarker(
    [marker("quest:sq-x", "side", 3.5, 0), marker("note:note-3", "collect", 0.3, 0)],
    origin,
    "quest:sq-x",
  );
  check(G, "埋身碎片換走鎖定掣", lockedOverridden?.id === "note:note-3");

  // 高優先級挑戰者唔受遲滯擋
  const priorityOverride = pickInteractMarker(
    [marker("collect:a", "collect", 1.0, 0), marker("case:choihung", "main", 1.4, 0)],
    origin,
    "collect:a",
  );
  check(G, "高優先主線換走鎖定收集掣", priorityOverride?.id === "case:choihung");

  // 半徑外唔出掣；啱啱等於半徑都唔出（嚴格 <）
  check(
    G,
    "互動半徑外唔出掣",
    pickInteractMarker([marker("collect:a", "collect", INTERACT_RADIUS_M + 0.1, 0)], origin) === null &&
      pickInteractMarker([marker("collect:a", "collect", INTERACT_RADIUS_M, 0)], origin) === null &&
      pickInteractMarker([], origin) === null,
  );

  // 碎片座標放置（由 streetContent.ts 源碼讀，v0.9.10 抽出）：
  // 8 頁齊、id 唯一、高處三頁真係喺貓道 x=±9.5、唔貼支線街坊
  // （≤1.5 米會搶掣）、互相唔重疊（>3 米）。
  const appSrc = readFileSync(
    new URL("../client/src/game/streetContent.ts", import.meta.url),
    "utf8",
  );
  const noteBlock = appSrc.slice(
    appSrc.indexOf("const NOTE_FRAGMENTS"),
    appSrc.indexOf("] as const;", appSrc.indexOf("const NOTE_FRAGMENTS")),
  );
  const notes = [...noteBlock.matchAll(/id: "(note-\d+)", x: (-?[\d.]+), z: (-?[\d.]+)/g)].map(
    (m) => ({ id: m[1]!, x: Number(m[2]), z: Number(m[3]) }),
  );
  check(G, "筆記碎片 8 頁齊", notes.length === 8, `讀到 ${notes.length} 頁`);
  check(
    G,
    "筆記碎片 id 唯一",
    new Set(notes.map((n) => n.id)).size === notes.length,
  );
  const highNotes = notes.filter((n) => ["note-2", "note-5", "note-8"].includes(n.id));
  check(
    G,
    "高處三頁喺貓道真位置（|x|=9.5）",
    highNotes.length === 3 && highNotes.every((n) => Math.abs(Math.abs(n.x) - 9.5) < 0.01),
    JSON.stringify(highNotes),
  );
  let pairwiseOk = true;
  for (const a of notes) {
    for (const b of notes) {
      if (b.id > a.id && Math.hypot(a.x - b.x, a.z - b.z) <= 3) pairwiseOk = false;
    }
  }
  check(G, "筆記碎片互相距離 >3 米唔重疊", pairwiseOk);

  const questsSrc = readFileSync(new URL("../client/src/game/quests.ts", import.meta.url), "utf8");
  const questPos = [...questsSrc.matchAll(/pos: \{ x: (-?[\d.]+), z: (-?[\d.]+) \}/g)].map(
    (m) => ({ x: Number(m[1]), z: Number(m[2]) }),
  );
  check(G, "支線座標讀得到", questPos.length >= 10, `讀到 ${questPos.length} 個`);
  const tooClose = notes.filter((n) =>
    questPos.some((q) => Math.hypot(n.x - q.x, n.z - q.z) <= 1.5),
  );
  check(
    G,
    "筆記碎片唔貼支線街坊（>1.5 米唔搶掣）",
    tooClose.length === 0,
    tooClose.map((n) => n.id).join("、"),
  );
}

// ============================================================
// 標題安全區：版式結構 + 雙眼帶幾何（多視窗尺寸）
// ============================================================
{
  const G = "標題安全區";
  const appSrc = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");

  // 結構：hero panel 喺控制區之前、兩者都係 in-flow；
  // fixed 全屏 hero 只俾非標題 stage；object-position 同 engine 同步。
  const panelIdx = appSrc.indexOf("data-title-hero-panel", appSrc.indexOf('stage === "title"'));
  const controlsIdx = appSrc.indexOf("data-title-controls", appSrc.indexOf('stage === "title"'));
  check(
    G,
    "標題 hero panel 喺控制區之前（in-flow 唔重疊）",
    panelIdx > 0 && controlsIdx > panelIdx,
  );
  check(
    G,
    "fixed 全屏 hero 只俾非標題 stage",
    appSrc.includes('{stage !== "title" && ('),
  );
  check(
    G,
    `object-position 同 engine HERO_OBJECT_POSITION_Y=${HERO_OBJECT_POSITION_Y} 同步`,
    appSrc.includes(`object-[center_${Math.round(HERO_OBJECT_POSITION_Y * 100)}%]`),
  );
  check(
    G,
    "控制區唔用 sticky overlay 壓 panel",
    /data-title-controls className="shrink-0"/.test(appSrc),
  );

  // 幾何：逐視窗尺寸計 panel 大細（版式常數跟 App.tsx class：
  // px-5、max-w-xl、py-3、gap-3、標題/簡介、開始掣 56、標籤列、
  // 更新日誌掣 44；≤560 高收起簡介同標籤列），驗雙眼帶完整
  // 落喺 panel 入面。safe-area 另加一組手機尺寸驗。
  const viewports: [string, number, number, number][] = [
    // [名, 闊, 高, safe-area 上下總和]
    ["手機直版 390×844", 390, 844, 81],
    ["手機直版 375×667", 375, 667, 0],
    ["手機直版 360×640", 360, 640, 0],
    ["窄手機 320×568", 320, 568, 0],
    ["平板 768×1024", 768, 1024, 0],
    ["桌面 1440×900", 1440, 900, 0],
    ["桌面 1280×720", 1280, 720, 0],
    ["矮桌面 1024×600", 1024, 600, 0],
    ["手機橫版 844×390", 844, 390, 0],
  ];
  for (const [label, vw, vh, safe] of viewports) {
    const short = vh <= 560;
    const headerH = 16 + 6 + (short ? 36 : vw >= 640 ? 60 : 48) + (short ? 0 : 56);
    const controlsH = short ? 56 + 10 + 44 : 56 + 24 + 36 + 54;
    const panelW = Math.min(576, vw - 40);
    const panelH = vh - safe - headerH - controlsH - 24 - 24; // py-3 + gap-3×2
    const band = coverFocalBandY(panelW, panelH);
    check(
      G,
      `${label} 雙眼帶完整喺 panel 入面`,
      panelH >= 150 && band.top >= 4 && band.bottom <= panelH - 4,
      `panel ${panelW}×${panelH} 眼帶 ${band.top.toFixed(0)}–${band.bottom.toFixed(0)}`,
    );
  }
}

// ============================================================
// 主線 B「失物與回聲」第一章：狀態機／次序／防重派／座標
// ============================================================
{
  const G = "主線 B";
  const run = (facts: string[]) => mainlineBProgress(facts, true).state;

  check(G, "第一案未結案鎖住", mainlineBProgress([], false).state === "locked");
  check(G, "結案後可接", run([]) === "available");
  check(G, "延後唔消失、唔當完成", run(["mb1-deferred"]) === "deferred");
  check(
    G,
    "延後再接行得通",
    run(applyMainlineBFact(["mb1-deferred"], "mb1-accepted").facts) === "in-progress",
  );
  // 兩種收集次序各行一次（計劃驗收清單）：失物先／回聲先都去到可交還
  const lostFirst = ["mb1-accepted", "mb1-lost-key", "mb1-echo-voice"];
  const echoFirst = ["mb1-accepted", "mb1-echo-voice", "mb1-lost-key"];
  check(G, "失物先、回聲後 → 可交還", run(lostFirst) === "ready-to-return");
  check(G, "回聲先、失物後 → 可交還", run(echoFirst) === "ready-to-return");
  check(
    G,
    "交還後完成",
    run(applyMainlineBFact(lostFirst, "mb1-returned").facts) === "completed",
  );
  // 獎勵防重派：同一事實寫第二次 added=false
  const once = applyMainlineBFact(["mb1-accepted"], "mb1-lost-key");
  const twice = applyMainlineBFact(once.facts, "mb1-lost-key");
  check(G, "事實冪等、獎勵唔重派", once.added && !twice.added);
  // 壞檔正規化：未知／重複清走；交還咗補返前置，唔卡喺唔成立狀態
  check(
    G,
    "未知事實清走",
    normalizeMainlineBFacts(["mb1-accepted", "bogus", "mb1-accepted"]).join() ===
      "mb1-accepted",
  );
  check(G, "只有交還記錄都推算到完成", run(["mb1-returned"]) === "completed");
  check(G, "非陣列存檔欄位當空", normalizeMainlineBFacts(undefined).length === 0);
  // 單一導航目標：未接指招領板；進行中指近啲嗰點；齊晒指返招領板；完成冇目標
  const atBoard = { x: MAINLINE_B_CH1.board.x, z: MAINLINE_B_CH1.board.z };
  check(
    G,
    "未接導航指招領板",
    mainlineBNextTarget([], true, atBoard)?.id === "board",
  );
  check(
    G,
    "進行中導航指近啲嘅未完成點（近回聲先指回聲）",
    mainlineBNextTarget(["mb1-accepted"], true, {
      x: MAINLINE_B_CH1.echo.x,
      z: MAINLINE_B_CH1.echo.z + 5,
    })?.id === "echo",
  );
  check(
    G,
    "做完一樣導航指剩低嗰樣",
    mainlineBNextTarget(["mb1-accepted", "mb1-echo-voice"], true, atBoard)?.id ===
      "lost",
  );
  check(
    G,
    "齊晒導航返招領板、第一章完成後導航去第二章招領板",
    mainlineBNextTarget(lostFirst, true, atBoard)?.id === "board" &&
      mainlineBNextTarget([...lostFirst, "mb1-returned"], true, atBoard)?.id ===
        "board",
  );
  // 座標唔搶掣：三點互相 >10 米，同支線／案件／筆記 >4.5 米
  // （支線座標由 quests.ts 讀，同 α 嗰段同一方法）
  const pts = [MAINLINE_B_CH1.board, MAINLINE_B_CH1.lost, MAINLINE_B_CH1.echo];
  let pairwiseOk = true;
  for (const a of pts)
    for (const b of pts)
      if (b.id > a.id && Math.hypot(a.x - b.x, a.z - b.z) <= 10) pairwiseOk = false;
  check(G, "主線 B 三點互相距離 >10 米", pairwiseOk);
  const questsSrc = readFileSync(new URL("../client/src/game/quests.ts", import.meta.url), "utf8");
  const questPos = [...questsSrc.matchAll(/pos: \{ x: (-?[\d.]+), z: (-?[\d.]+) \}/g)].map(
    (m) => ({ x: Number(m[1]), z: Number(m[2]) }),
  );
  const casePos = [...questsSrc.matchAll(/: \{ x: (-?[\d.]+), z: (-?[\d.]+), label:/g)].map(
    (m) => ({ x: Number(m[1]), z: Number(m[2]) }),
  );
  const tooClose = pts.filter(
    (p) =>
      questPos.some((q) => Math.hypot(p.x - q.x, p.z - q.z) <= 4.5) ||
      casePos.some((q) => Math.hypot(p.x - q.x, p.z - q.z) <= 4.5),
  );
  check(
    G,
    "主線 B 三點唔貼支線／案件（>4.5 米唔搶掣）",
    tooClose.length === 0,
    tooClose.map((p) => p.id).join("、"),
  );
  // 接駁檢查（源碼）：存檔欄位、標記、追蹤切換、更新日誌版本齊
  const appSrc = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const changelogSrc = readFileSync(
    new URL("../client/src/game/changelog.ts", import.meta.url),
    "utf8",
  );
  const saveSrc = readFileSync(
    new URL("../client/src/game/save.ts", import.meta.url),
    "utf8",
  );
  check(
    G,
    "接駁齊（存檔欄位喺 save.ts／標記／對話／任務卡喺 App）",
    saveSrc.includes("mainlineB: string[]") &&
      appSrc.includes("mainlineb:board") &&
      appSrc.includes("chooseMainlineB") &&
      appSrc.includes("追蹤主線 B"),
  );
  check(G, "更新日誌版本已更新", changelogSrc.includes('GAME_VERSION = "v0.9.12"'));

  // ---- 第二章「未寫名嘅失物」----
  const ch1Done = ["mb1-accepted", "mb1-lost-key", "mb1-echo-voice", "mb1-returned"];
  const run2 = (facts: string[]) => mainlineBCh2Progress(facts, true).state;
  check(G, "第二章第一章未完成鎖住", run2([]) === "locked" && mainlineBCurrentChapter([]) === 1);
  check(G, "第一章完成第二章可接", run2(ch1Done) === "available" && mainlineBCurrentChapter(ch1Done) === 2);
  check(G, "第二章延後唔消失", run2([...ch1Done, "mb2-deferred"]) === "deferred");
  check(
    G,
    "第二章延後再接行得通",
    run2(applyMainlineBFact([...ch1Done, "mb2-deferred"], "mb2-accepted").facts) === "in-progress",
  );
  // 三條線索六種次序都去到可二選一
  const clues = ["mb2-ticket", "mb2-announcement", "mb2-witness"];
  const perms = [
    [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
  ];
  check(
    G,
    "三條線索六種次序都可二選一",
    perms.every(
      (perm) =>
        run2([...ch1Done, "mb2-accepted", ...perm.map((i) => clues[i]!)]) ===
        "ready-to-decide",
    ),
  );
  const ready = [...ch1Done, "mb2-accepted", ...clues];
  check(G, "寫名完成第二章", run2([...ready, "mb2-named"]) === "completed" &&
    mainlineBCh2Progress([...ready, "mb2-named"], true).ending === "named");
  check(G, "留白完成第二章", run2([...ready, "mb2-unnamed"]) === "completed" &&
    mainlineBCh2Progress([...ready, "mb2-unnamed"], true).ending === "unnamed");
  check(
    G,
    "寫名留白同時成立壞檔修復保留寫名",
    normalizeMainlineBFacts([...ready, "mb2-named", "mb2-unnamed"]).includes("mb2-named") &&
      !normalizeMainlineBFacts([...ready, "mb2-named", "mb2-unnamed"]).includes("mb2-unnamed"),
  );
  check(G, "只有第二章結尾記錄都推算到完成", run2(["mb2-unnamed"]) === "completed");
  const cOnce = applyMainlineBFact(ready, "mb2-named");
  const cTwice = applyMainlineBFact(cOnce.facts, "mb2-named");
  check(G, "第二章事實冪等、獎勵唔重派", cOnce.added && !cTwice.added);
  check(
    G,
    "第二章導航：未接指招領板、進行中指近線索、完成冇目標",
    mainlineBCh2NextTarget(ch1Done, true, atBoard)?.id === "board" &&
      mainlineBCh2NextTarget([...ch1Done, "mb2-accepted"], true, {
        x: MAINLINE_B_CH2.ticket.x,
        z: MAINLINE_B_CH2.ticket.z + 3,
      })?.id === "ticket" &&
      mainlineBCh2NextTarget([...ready, "mb2-named"], true, atBoard) === null &&
      mainlineBNextTarget([...ready, "mb2-named"], true, atBoard) === null,
  );
  const pts2 = [MAINLINE_B_CH2.ticket, MAINLINE_B_CH2.announcement, MAINLINE_B_CH2.witness];
  const tooClose2 = pts2.filter(
    (pt) =>
      questPos.some((q) => Math.hypot(pt.x - q.x, pt.z - q.z) <= 4.5) ||
      casePos.some((q) => Math.hypot(pt.x - q.x, pt.z - q.z) <= 4.5) ||
      pts.some((q) => Math.hypot(pt.x - q.x, pt.z - q.z) <= 10),
  );
  check(
    G,
    "第二章線索座標唔貼支線／案件／第一章點",
    tooClose2.length === 0,
    tooClose2.map((pt) => pt.id).join("、"),
  );
  check(
    G,
    "App 第二章接駁齊（標記／二選一／任務卡）",
    appSrc.includes("mainlineb:ticket") &&
      appSrc.includes("mainlineb:announcement") &&
      appSrc.includes("mainlineb:witness") &&
      appSrc.includes('chooseMainlineB("named")') &&
      appSrc.includes('chooseMainlineB("unnamed")') &&
      appSrc.includes("MAINLINE_B_CH2.title"),
  );
}

// ============================================================
// 成長大更新 v0.9.8：清單盤點／配裝／四槽／天賦
// ============================================================
{
  const G = "成長系統";
  // 清單盤點：69 項、分類齊全、冇死節點
  const inventory = growthInventory();
  check(G, "清單共 69 項（45 技能＋12 裝備＋12 天賦）", inventory.length === 69, String(inventory.length));
  check(
    G,
    "每項有目的分類同說明（未分類 0）",
    inventory.every((i) => ["查案", "行動", "戰鬥", "街坊"].includes(i.purpose) && i.desc.trim()),
  );
  const family: Record<string, string> = {
    torch: "攻擊", "neon-lamp": "攻擊", menu: "安撫", "tram-bell": "安撫",
  };
  check(G, "盤點驗證零問題（死節點／槽位／疊加）", growthValidationIssues(family).length === 0,
    growthValidationIssues(family).join("；"));
  // 四槽：同用途同槽，唔疊加
  check(G, "攻擊兩件同爪槽", EQUIP_SLOT["torch"] === "claw" && EQUIP_SLOT["neon-lamp"] === "claw");
  check(G, "安撫兩件同鈴槽", EQUIP_SLOT["menu"] === "bell" && EQUIP_SLOT["tram-bell"] === "bell");
  let slots = emptyEquippedSlots();
  slots = toggleEquipSlot(slots, "torch");
  slots = toggleEquipSlot(slots, "amulet");
  check(G, "兩槽同時生效", equippedIds(slots).length === 2);
  slots = toggleEquipSlot(slots, "neon-lamp");
  check(G, "同槽換件唔疊加", equippedIds(slots).length === 2 && slots.claw === "neon-lamp");
  slots = toggleEquipSlot(slots, "neon-lamp");
  check(G, "再撳卸下", slots.claw === null);
  // 遷移：舊單件入槽、錯槽／未擁有修復
  const legacy = normalizeEquippedSlots(undefined, "compass", ["compass", "torch"]);
  check(G, "舊存檔單件自動入護符槽", legacy.slots.charm === "compass");
  const bad = normalizeEquippedSlots(
    { bell: "torch", claw: "ghost-item", cloak: "amulet", charm: "amulet" },
    null,
    ["torch", "amulet"],
  );
  check(G, "錯槽／未擁有／重複全部卸下並報告",
    bad.slots.bell === null && bad.slots.claw === null && bad.slots.charm === null &&
    bad.slots.cloak === "amulet" && bad.repairs.length === 3, bad.repairs.join("；"));
  // 主動技槽：舊存檔自動入槽、未學清走、滿格換第一格
  const auto = normalizeActiveSlots(undefined, ["p10", "m10", "r10"]);
  check(G, "舊存檔已學主動技頭兩招自動入槽", auto.slots[0] === "p10" && auto.slots[1] === "m10");
  const badActive = normalizeActiveSlots(["p10", "m15"], ["p10"]);
  check(G, "未學主動技槽清空並報告", badActive.slots[1] === null && badActive.repairs.length === 1);
  check(G, "滿格入新招換走第一格",
    toggleActiveSlot(["p10", "m10"], "r10").join(",") === "r10,m10");
  check(G, "再撳已入槽卸下", toggleActiveSlot(["p10", null], "p10")[0] === null);
  // 天賦：點數推導、斷鏈、超點、Keystone 上限
  check(G, "天賦點推導（Lv.5＋結 2 案 = 4）", talentPointsTotal(5, 2) === 4);
  check(G, "天賦共 12 個 3 系×4", TALENTS.length === 12);
  const chain = normalizeTalents(["t-clue-nose", "t-scene-restore"], [], 10);
  check(G, "斷鏈天賦清走（欠第 2 層）",
    chain.unlocked.join(",") === "t-clue-nose" && chain.repairs.length > 0);
  const over = normalizeTalents(
    ["t-clue-nose", "t-cross-notes", "t-scene-restore"], [], 2,
  );
  check(G, "超點數由高層退回", over.unlocked.length === 2 && !over.unlocked.includes("t-scene-restore"));
  const ks = normalizeTalents(
    ["t-clue-nose", "t-cross-notes", "t-scene-restore", "t-truth-instinct",
     "t-alley-feet", "t-cover-hand", "t-startle", "t-no-retreat"],
    ["t-truth-instinct", "t-no-retreat", "t-clue-nose", "t-alley-feet"],
    10,
  );
  check(G, "Keystone 最多 1＋裝備最多 3",
    ks.equipped.length === 3 && ks.equipped.filter((id) => id === "t-truth-instinct" || id === "t-no-retreat").length === 1,
    ks.equipped.join(","));
  check(G, "裝第二個 Keystone 被拒",
    toggleEquippedTalent(["t-truth-instinct"], ["t-truth-instinct", "t-no-retreat"], "t-no-retreat") === null);
  check(G, "未解鎖天賦裝唔到", toggleEquippedTalent([], [], "t-clue-nose") === null);
  // 接駁檢查（源碼）：存檔欄位、結算接線、分頁齊
  const appSrc = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const saveSrc = readFileSync(
    new URL("../client/src/game/save.ts", import.meta.url),
    "utf8",
  );
  check(
    G,
    "接駁齊（四槽／配裝／天賦欄位喺 save.ts＋結算＋分頁喺 App）",
    saveSrc.includes("equippedSlots: EquippedSlots") &&
      saveSrc.includes("activeSlots") &&
      saveSrc.includes("equippedTalents") &&
      appSrc.includes('hasTalent(game, "t-truth-instinct")') &&
      appSrc.includes("成長清單") &&
      appSrc.includes("裝備四槽"),
  );
}

// ============================================================
// 穩定收口 v0.9.10：存檔單一出口／數值集中／主線凍結
// ============================================================
{
  const G = "穩定收口";

  // 新角色預設凍結：收口唔准靜靜雞改開局數值
  const fresh = newGame("夜巡黑貓", "patrol");
  check(
    G,
    "新角色預設不變（v2／Lv1／20 幣／1 技能點／主線 B 空）",
    fresh.version === 2 && fresh.level === 1 && fresh.coins === 20 &&
      fresh.skillPoints === 1 && fresh.mainlineB.length === 0 &&
      fresh.equipped === null && fresh.activeSlots.length === 2,
  );

  // 存檔來回：序列化 → 試開，零修復、欄位原封不動
  const text = serializeSaveState(fresh);
  const opened = tryOpenSaveTextDetailed(text);
  check(
    G,
    "存檔序列化來回零修復",
    opened.ok && opened.repairs.length === 0 && opened.game.name === "夜巡黑貓",
  );
  // 核心指紋唔計位置：行路唔打 server 嘅前提
  const moved = { ...fresh, pos: { x: 5, z: -9 } };
  check(
    G,
    "核心指紋忽略位置、全檔指紋唔忽略",
    serializeSaveCore(fresh) === serializeSaveCore(moved) &&
      serializeSaveState(fresh) !== serializeSaveState(moved),
  );

  // 未來版／損毀／無職業：分清拒絕，唔當壞檔覆寫
  const future = tryOpenSaveTextDetailed(
    serializeSaveState({ ...fresh, version: 99 }),
  );
  check(G, "未來版存檔拒絕開啟", !future.ok && future.code === "future-version");
  const corrupt = tryOpenSaveTextDetailed("{唔係JSON");
  check(G, "損毀存檔拒絕開啟", !corrupt.ok && corrupt.code === "corrupt");
  const noClass = tryOpenSaveTextDetailed(
    serializeSaveState({ ...fresh, classId: "ghost" }),
  );
  check(G, "無有效職業存檔拒絕開啟", !noClass.ok && noClass.code === "corrupt");

  // 壞 id 修復 + 報告：未知技能清走、未擁有裝備卸下
  const repaired = tryOpenSaveTextDetailed(
    serializeSaveState({
      ...fresh,
      skills: ["p1", "唔存在嘅技能"],
      equipment: [],
      equipped: "torch",
    }),
  );
  check(
    G,
    "未知 id 清走並報告",
    repaired.ok && repaired.repairs.length >= 2 &&
      !repaired.game.skills.includes("唔存在嘅技能") &&
      repaired.game.equipped === null,
    repaired.ok ? repaired.repairs.join("；") : "試開失敗",
  );
  // 舊存檔單件 equipped 自動入自己個槽（四槽遷移唔回歸）
  const legacyEquip = tryOpenSaveTextDetailed(
    serializeSaveState({
      ...fresh,
      equipment: ["compass"],
      equipped: "compass",
      equippedSlots: undefined,
    }),
  );
  check(
    G,
    "舊單件裝備自動入護符槽",
    legacyEquip.ok && legacyEquip.game.equippedSlots.charm === "compass" &&
      legacyEquip.game.equipped === "compass",
  );

  // 匯出碼：新編碼來回 + 舊格式（UTF-8 base64）照樣解到
  const code = encodeExportCode(text, 2);
  check(G, "匯出碼前綴格式不變", code.startsWith("YXHK2."));
  check(G, "匯出碼來回還原原文", decodeExportCode(code) === text);
  const oldCode = `YXHK1.${Buffer.from(text, "utf8").toString("base64")}`;
  check(G, "舊 YXHK1 碼照樣解到", decodeExportCode(oldCode) === text);
  check(
    G,
    "新碼同舊編碼逐 byte 相同",
    code.slice("YXHK2.".length) ===
      Buffer.from(text, "utf8").toString("base64"),
  );

  // 本機三槽：寫入校驗、最新槽損毀跳返前一槽、清除
  const store = new Map<string, string>();
  const fakeStorage: SaveStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => void store.set(k, v),
    removeItem: (k) => void store.delete(k),
  };
  const textB = serializeSaveState({ ...fresh, coins: 77 });
  check(G, "寫槽即時校驗通過", writeLocalSlot(fakeStorage, 0, 1, text, 1000));
  check(G, "寫第二槽校驗通過", writeLocalSlot(fakeStorage, 1, 2, textB, 2000));
  // 人手寫壞最新槽（序號 3、校驗碼唔啱）
  fakeStorage.setItem(
    SLOT_PREFIX + 2,
    JSON.stringify({ savedAt: 3000, seq: 3, checksum: "deadbeef", state: textB }),
  );
  const slots = readLocalSlots(fakeStorage, tryOpenSaveTextDetailed);
  const selection = selectLocalSave(slots);
  check(
    G,
    "最新槽損毀自動讀返前一槽",
    selection.fellBack && selection.newestValid?.seq === 2 &&
      selection.newestValid?.game?.coins === 77 &&
      selection.corruptSlot?.slot === 2,
  );
  check(
    G,
    "校驗碼函數穩定",
    checksumSaveText(text) === checksumSaveText(text) &&
      checksumSaveText(text) !== checksumSaveText(textB),
  );
  // 舊單槽備份：讀到／壞咗回 null
  fakeStorage.setItem(LEGACY_SAVE_KEY, JSON.stringify({ savedAt: 500, state: text }));
  const legacy = readLegacyLocalSave(fakeStorage, tryOpenSaveTextDetailed);
  check(G, "舊單槽備份讀得到", legacy?.opened.game.name === "夜巡黑貓" && legacy.savedAt === 500);
  fakeStorage.setItem(LEGACY_SAVE_KEY, "{壞咗");
  check(
    G,
    "舊單槽壞咗回 null 唔 throw",
    readLegacyLocalSave(fakeStorage, tryOpenSaveTextDetailed) === null,
  );
  clearLocalSaveSlots(fakeStorage);
  check(
    G,
    "清本機存檔清晒三槽同舊槽",
    readLocalSlots(fakeStorage, tryOpenSaveTextDetailed).every(
      (x) => x.status === "empty",
    ) && fakeStorage.getItem(LEGACY_SAVE_KEY) === null,
  );

  // 揀較新容差 + 重試退避封頂
  check(
    G,
    "本機新過 server 容差 1 秒",
    !isLocalSaveNewer(2000, 1500) && isLocalSaveNewer(2501, 1500),
  );
  check(
    G,
    "重試退避 2 秒起封頂 15 秒",
    saveRetryDelayMs(1) === 2000 && saveRetryDelayMs(3) === 6000 &&
      saveRetryDelayMs(99) === 15000,
  );

  // 操作串行鏈：慢 put 完成先輪到 delete，次序唔亂
  const order: string[] = [];
  const chain = createSaveOperationChain();
  const slow = chain.enqueue(async () => {
    await new Promise((r) => setTimeout(r, 20));
    order.push("put");
  });
  const after = chain.enqueue(async () => {
    order.push("delete");
  });
  await Promise.all([slow, after]);
  check(G, "串行鏈保證 put 先 delete 後", order.join(",") === "put,delete");
  // 一個操作失敗唔塞死條鏈
  const order2: string[] = [];
  const chain2 = createSaveOperationChain();
  await chain2.enqueue(async () => {
    throw new Error("模擬失敗");
  }).catch(() => order2.push("failed"));
  await chain2.enqueue(async () => {
    order2.push("next");
  });
  check(G, "串行鏈失敗後照行下一個", order2.join(",") === "failed,next");

  // 刪除重試：失敗兩次第三次成功；全失敗回 false 唔 throw
  let deleteCalls = 0;
  const flaky: ServerSaveTransport = {
    fetchSave: async () => ({ state: null, updated_at: null }),
    pushSave: async () => ({ ok: true }),
    deleteSave: async () => {
      deleteCalls++;
      if (deleteCalls < 3) throw new Error("模擬網絡失敗");
    },
  };
  const sleeps: number[] = [];
  const deleted = await deleteServerSaveWithRetry(flaky, async (ms) => {
    sleeps.push(ms);
  });
  check(
    G,
    "刪除重試第三次成功、退避 800/1600",
    deleted && deleteCalls === 3 && sleeps.join(",") === "800,1600",
  );
  const alwaysFail: ServerSaveTransport = {
    ...flaky,
    deleteSave: async () => {
      throw new Error("模擬網絡失敗");
    },
  };
  const sleeps2: number[] = [];
  const notDeleted = await deleteServerSaveWithRetry(alwaysFail, async (ms) => {
    sleeps2.push(ms);
  });
  check(
    G,
    "刪除全失敗回 false、最後一次唔白等",
    !notDeleted && sleeps2.length === 2,
  );

  // 數值凍結：收口只搬位，值一模一樣
  check(
    G,
    "關鍵數值凍結（背包/保底/專注/電車/推理門檻/分解價）",
    BAG_CAPACITY === 10 && DROP_PITY_MAX === 3 && FOCUS_MAX === 4 &&
      TRAM_PERIOD === 5 &&
      DEDUCTION_THRESHOLDS.join(",") === "30,55,80" &&
      DISMANTLE_BASE.common === 15 && DISMANTLE_BASE.rare === 35 &&
      DISMANTLE_BASE.legendary === 90 && DISMANTLE_PER_LEVEL === 10,
  );
  check(
    G,
    "數值不變式（門檻遞增未滿 100、分解價跟稀有度遞增）",
    DEDUCTION_THRESHOLDS.every(
      (v, i) => v < 100 && (i === 0 || v > DEDUCTION_THRESHOLDS[i - 1]!),
    ) &&
      DISMANTLE_BASE.common < DISMANTLE_BASE.rare &&
      DISMANTLE_BASE.rare < DISMANTLE_BASE.legendary,
  );

  // 結構守門：App 唔准再散叫存檔 I/O、主線凍結冇第三章
  const appSrc = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const mainlineSrc = readFileSync(
    new URL("../client/src/game/mainlineB.ts", import.meta.url),
    "utf8",
  );
  const count = (needle: string) => appSrc.split(needle).length - 1;
  check(
    G,
    "App 只經 transport 掂 server action（各一次）",
    count("api.getSave") === 1 && count("api.putSave") === 1 &&
      count("api.deleteSave") === 1,
  );
  check(
    G,
    "App 冇直接 btoa/atob、localStorage 只傳俾 gateway",
    !appSrc.includes("btoa(") && !appSrc.includes("atob(") &&
      count("window.localStorage") <= 4,
    `localStorage 出現 ${count("window.localStorage")} 次`,
  );
  check(
    G,
    "App 巨石已拆細（<9600 行）",
    appSrc.split("\n").length < 9600,
    `${appSrc.split("\n").length} 行`,
  );
  check(G, "主線凍結：冇第三章事實", !mainlineSrc.includes("mb3-"));
}

// ============================================================
// 穩定收口第二期 v0.9.11：裝備／掉落／成長／戰鬥規則／內容檢查
// 由 App 抽出純邏輯模組，行為逐項凍結，搬位唔准改數值。
// ============================================================
{
  const G = "穩定收口二期";
  const g = newGame("驗證貓", "patrol");
  const loc = LOCATIONS[0]!;

  // 內容檢查：全表一致；欠場景圖要現形
  check(G, "內容 ID 全表一致（場景圖齊）",
    contentIdIssues(new Set(LOCATIONS.map((l) => l.id))).length === 0);
  check(G, "內容檢查捉到欠場景圖",
    contentIdIssues(new Set()).some((s) => s.includes("欠場景圖")));
  check(G, "每件裝備有效果表同槽位",
    EQUIPMENT.every((e) => EQUIP_EFFECT[e.id] && EQUIP_SLOT[e.id]));
  check(G, "套裝引用裝備全部存在",
    EQUIP_SETS.every((s) => s.items.every((id) => EQUIPMENT.some((e) => e.id === id))));

  // 成長結算
  const base = derivedStats(g);
  check(G, "新角色三圍 = 職業 base",
    base.courage === 24 && base.knowledge === 7 && base.luck === 5,
    JSON.stringify(base));
  const lv = gainXp(g, xpForLevel(1) + 5);
  check(G, "經驗升級：升 1 級、餘 5、技能點 +1",
    lv.leveled === 1 && lv.state.level === 2 && lv.state.xp === 5 &&
      lv.state.skillPoints === g.skillPoints + 1);
  const grant = grantAction(g, 10, 7, "驗證");
  check(G, "統一派獎：幣入袋、effects 數字一致",
    grant.ok && grant.data.coins === g.coins + 7 &&
      grant.effects.xp === 10 && grant.effects.coins === 7);
  check(G, "clamp100／hkToday 格式",
    clamp100(-5) === 0 && clamp100(150) === 100 && /^\d{4}-\d{2}-\d{2}$/.test(hkToday()));

  // 裝備／背包
  check(G, "加權分：強化愈高分愈高、未知裝備 0 分",
    equipWeightedScore("torch", 5) > equipWeightedScore("torch", 0) &&
      equipWeightedScore("no-such", 0) === 0);
  check(G, "比較結論：同用途判強弱、空槽講明即生效",
    compareVerdict("neon-lamp", 0, "torch", 0).includes("勁 2") &&
      compareVerdict("torch", 0, null, 0).includes("即刻生效"));
  check(G, "背包格數 = 已擁有 + 未辨識",
    bagCount({ equipment: ["torch"], unidentified: ["menu", "menu"] }) === 3);
  check(G, "分解價跟稀有度同強化",
    dismantleValue("common", 0) === 15 && dismantleValue("rare", 2) === 55 &&
      dismantleValue("legendary", 0) === 90);
  const identified = identifyEquipment(
    { ...g, unidentified: ["torch", "torch", "torch"] }, "torch");
  check(G, "辨識：3 份入袋 +2、空槽自動裝上",
    identified?.level === 2 && identified.state.equipment.includes("torch") &&
      identified.state.equippedSlots.claw === "torch");
  const excess = identifyEquipment(
    { ...g, unidentified: Array(8).fill("torch") as string[] }, "torch");
  check(G, "辨識滿級多出份數換幣（2 份 × 60）",
    excess?.level === 5 && excess.coins === 120);
  check(G, "辨識已擁有／冇份數回 null",
    identifyEquipment({ ...g, equipment: ["torch"], unidentified: ["torch"] }, "torch") === null &&
      identifyEquipment(g, "torch") === null);
  const equippedState = {
    ...g, equipment: ["torch", "menu"],
    equippedSlots: { ...g.equippedSlots, claw: "torch" },
  };
  check(G, "分解保護：裝備中分解唔到、未裝備分解得",
    dismantleEquipment(equippedState, "torch") === null &&
      dismantleEquipment(equippedState, "menu") !== null);
  const lockedState = toggleEquipLock(equippedState, "menu");
  check(G, "鎖定保護：鎖定後分解唔到、再撳解鎖",
    dismantleEquipment(lockedState, "menu") === null &&
      !toggleEquipLock(lockedState, "menu").lockedEquipment.includes("menu"));
  const preview = clearBackpackPreview(lockedState);
  const cleared = clearBackpack(lockedState);
  check(G, "清背包預覽 = 實際（件數／幣數／保護數）",
    preview.count === cleared.count && preview.coins === cleared.coins &&
      preview.protectedCount === 2 && cleared.count === 0);

  // 掉落
  check(G, "掉落率封頂（結案 90／雜魚 40）",
    caseDropChance(0) === 10 && caseDropChance(100) === 90 &&
      quickDropChance(0) === 12 && quickDropChance(100) === 40);
  check(G, "掉落抽取 rng 可注入、唔出傳聞遺物模式守得住",
    pickDropId({}, () => 0) === "old-ticket" &&
      EQUIPMENT.find((e) => e.id === pickDropId({ allowLegendary: false }, () => 0.999999))?.rarity !== "legendary");
  check(G, "掉落套入四態（未辨識／強化／滿級換幣／爆滿分解）",
    applyDrop(g, "torch").result.kind === "unidentified" &&
      applyDrop({ ...g, equipment: ["torch"], equipLevels: { torch: 2 } }, "torch").result.amount === 3 &&
      applyDrop({ ...g, equipment: ["torch"], equipLevels: { torch: 5 } }, "torch").result.kind === "coins" &&
      applyDrop({ ...g, equipment: Array(10).fill("x") as string[] }, "torch").result.kind === "bagfull");

  // 戰鬥規則
  check(G, "打斷判定表（安撫要成功、調查／潛行唔打斷）",
    interruptsBurst("attack", false) && interruptsBurst("soothe", true) &&
      !interruptsBurst("soothe", false) && !interruptsBurst("investigate", true) &&
      !interruptsBurst("stealth", true) && interruptsBurst("dodge", false));
  check(G, "意圖跟圖案、執念形態接近改吸取",
    intentFor(loc, 3, false) === "burst" && intentFor(loc, 2, true) === "drain" &&
      intentFor(loc, 2, false) === "approach");
  check(G, "警戒時鐘封頂 3、電車回合凍結一格",
    alertLevelFor(loc, 1) === 0 && alertLevelFor(loc, 30) === 3 &&
      tramPassTurn(10) && !tramPassTurn(11) && effectiveAlert(loc, 11) === 1);
  check(G, "警戒階段／修正（封鎖安撫減半、降溫退一級）",
    alertPhaseFor(loc, 17, 0) === "lockdown" &&
      alertPhaseFor(loc, 17, 99) === "cooldown" &&
      alertMods(loc, 17, 0).sootheResScale === 0.5 &&
      alertMods(loc, 17, 99).counter === 2);
  const open = counterRange(g,
    { loc, turn: 1, phase2: false, firstCase: false, alertCooldownUntil: 0 },
    { band: "mid", cover: "none", dist: 5 }, "attack");
  const cover = counterRange(g,
    { loc, turn: 1, phase2: false, firstCase: false, alertCooldownUntil: 0 },
    { band: "mid", cover: "scaffold", dist: 5 }, "attack");
  check(G, "反擊範圍：爆發雙倍、掩體減半、fmtRange",
    open.burst[0] === open.normal[0] * 2 && cover.normal[1] <= open.normal[1] &&
      fmtRange([3, 3]) === "3" && fmtRange([2, 5]) === "2–5",
    JSON.stringify({ open, cover }));
  check(G, "成功率封頂／保底（調查 ≤85、真相 85 安撫必成）",
    investigateChance(g, { knowledge: 99 }) === 85 &&
      sootheChance(g, { knowledge: 0 },
        { truth: 85, revealed: false, guardTurns: 0, loc }) === 100);
  const fakeBattle = {
    loc, turn: 17, alertCooldownUntil: 0, focus: 0, log: [] as string[],
  } as unknown as Battle;
  check(G, "降溫餘波只入一次、專注 +1、有 log",
    enterAlertCooldown(fakeBattle, "驗證", 2) &&
      fakeBattle.alertCooldownUntil === 19 && fakeBattle.focus === 1 &&
      fakeBattle.log.length === 1 &&
      !enterAlertCooldown(fakeBattle, "再入", 2));

  // 燈火噪音暴露（v0.9.12 合併招牌機制）
  check(G, "暴露四級邊界（30/60/85）",
    exposureTier(0) === 0 && exposureTier(29) === 0 && exposureTier(30) === 1 &&
      exposureTier(59) === 1 && exposureTier(60) === 2 && exposureTier(84) === 2 &&
      exposureTier(85) === 3 && exposureTier(100) === 3);
  check(G, "更漏一至五更、三更起噪音 ×1.5、潛行唔受影響",
    nightWatchFor(1).label === "一更" && nightWatchFor(7).label === "三更" &&
      nightWatchFor(99).label === "五更" &&
      noiseFor("attack", 1) === 10 && noiseFor("attack", 7) === 15 &&
      noiseFor("soothe", 7) === 3 && noiseFor("stealth", 7) === -25 &&
      noiseFor("night-rule", 7) === 0);
  check(G, "暴露修正取捨（開燈查攻加成、熄燈安撫穩、眾目反擊痛）",
    exposureMods(20, true).investigateChance === 8 &&
      exposureMods(20, false).investigateChance === -8 &&
      exposureMods(20, false).sootheChance === 12 &&
      exposureMods(90, true).counter === 2 &&
      exposureMods(90, false).counter === 1 &&
      exposureMods(90, true).sootheChance === -10 &&
      exposureMods(20, true).attack === 3 && exposureMods(20, false).attack === 0);
  const expBattle = {
    loc, turn: 1, exposure: 20, lampOn: true, exposurePeak: 20,
    resentment: 50, log: [] as string[],
  } as unknown as Battle;
  applyExposure(expBattle, "attack", false);
  check(G, "暴露結算：開燈攻擊 +16、跨級有 log、峰值更新",
    expBattle.exposure === 36 && expBattle.exposurePeak === 36 &&
      expBattle.log.length === 1);
  expBattle.lampOn = false;
  applyExposure(expBattle, "stealth", false);
  check(G, "暴露結算：熄燈潛行 −31 降返隱蔽",
    expBattle.exposure === 5 && exposureTier(expBattle.exposure) === 0);
  const crowdBattle = {
    loc, turn: 1, exposure: 80, lampOn: true, exposurePeak: 80,
    resentment: 50, log: [] as string[],
  } as unknown as Battle;
  applyExposure(crowdBattle, "attack", false);
  const resentmentAfterCrowd = crowdBattle.resentment;
  applyExposure(crowdBattle, "attack", false);
  check(G, "眾目增援只喺衝入嗰下觸發（怨氣 +6、唔重複）",
    crowdBattle.exposure === 100 && resentmentAfterCrowd === 56 &&
      crowdBattle.resentment === 56);
  const coverBattle = {
    loc, turn: 1, exposure: 20, lampOn: true, exposurePeak: 20,
    resentment: 50, log: [] as string[],
  } as unknown as Battle;
  applyExposure(coverBattle, "attack", true);
  check(G, "掩體入面暴露升幅減半（+16→+8）", coverBattle.exposure === 28);
  check(G, "燈火入成功率／反擊範圍（顯示同結算同一條式）",
    investigateChance(g, { knowledge: 0 }, { exposure: 20, lampOn: true }) >
      investigateChance(g, { knowledge: 0 }, { exposure: 20, lampOn: false }) &&
      counterRange(g,
        { loc, turn: 1, phase2: false, firstCase: false, alertCooldownUntil: 0, exposure: 90, lampOn: true },
        { band: "mid", cover: "none", dist: 5 }, "attack").normal[0] ===
        open.normal[0] + 2);

  // 結構守門：純邏輯模組唔准拖 React／Three，App 繼續收細
  const appSrc = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const pureSrc = ["equipment", "progression", "battleRules", "contentCheck"]
    .map((n) => readFileSync(new URL(`../client/src/game/${n}.ts`, import.meta.url), "utf8"))
    .join("\n");
  check(G, "純邏輯模組冇 React／Three／DOM 依賴",
    !/from "react"|from "three"|window\.|document\./.test(pureSrc));
  check(G, "App 再收細（<8500 行）",
    appSrc.split("\n").length < 8500, `${appSrc.split("\n").length} 行`);
  check(G, "App 唔再定義已搬走嘅純邏輯",
    !appSrc.includes("function derivedStats") &&
      !appSrc.includes("function counterRange") &&
      !appSrc.includes("export const EQUIP_EFFECT"));
}

// ============================================================
if (failures.length > 0) {
  console.error(`✗ 基線 harness：${passed} 項通過，${failures.length} 項失敗`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`✓ 基線 harness 全部通過（${passed} 項）：A2 夾位／A1 鏡頭／α 拾取／標題安全區／主線 B／成長系統／穩定收口一二期`);
