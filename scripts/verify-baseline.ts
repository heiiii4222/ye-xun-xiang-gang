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
  findNavPath,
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
  MAINLINE_B_CH3,
  MAINLINE_B_CH4,
  MAINLINE_B_CH5,
  MAINLINE_B_CH6,
  mainlineBCh2NextTarget,
  mainlineBCh2Progress,
  mainlineBCh3NextTarget,
  mainlineBCh3Progress,
  mainlineBCh4NextTarget,
  mainlineBCh4Progress,
  mainlineBCh5FragmentLine,
  mainlineBCh5NextTarget,
  mainlineBCh5NextStepText,
  mainlineBCh5Progress,
  mainlineBCh6NextStepText,
  mainlineBCh6NextTarget,
  mainlineBCh6Progress,
  mainlineBCh6StepLine,
  mainlineBCurrentChapter,
  mainlineBNextStepText,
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
import {
  battleActionPushback,
  battleEnemyPeriod,
  battlePlayerPeriod,
  createBattle,
  finishBattleCore,
  resolveBattleAction,
  resolveEnemyStrike,
  toggleBattleLamp,
} from "../client/src/game/battleCore";
import { contentIdIssues } from "../client/src/game/contentCheck";
import { EQUIPMENT, FIRST_CASE_SLICE, LOCATIONS, xpForLevel } from "../client/src/game/content";
import { deriveNextStep } from "../client/src/game/nextStep";
import { ANOMALIES, NOTE_FRAGMENTS, PATROL_ANCHORS } from "../client/src/game/streetContent";
import {
  SEASIDE_MAIN_CHAIN,
  SEASIDE_OPTIONAL_QUESTS,
  SEASIDE_TIDE_CHAIN,
  SEASIDE_ZONE,
  seasideNextStepText,
  seasideOpen,
  seasideProgress,
  seasideTideNextStepText,
} from "../client/src/game/seaside";
import {
  inReefPath,
  REEF_HIGH_TIDE_SPEED,
  TIDE_ALL_MARKS_REWARD,
  TIDE_CYCLE_SECS,
  TIDE_MARKS,
  TIDE_MARKS_NEED,
  tideAt,
  tideMarkBlockedText,
  tideProgress,
  tideRouteOpen,
} from "../client/src/game/tide";
import { COLLECTIBLES, SIDE_QUESTS } from "../client/src/game/quests";
import {
  NIGHT_MARKET_STALLS,
  buyMarketItem,
  marketItemById,
  marketKeeperGreeting,
  marketLoyalty,
  marketPrice,
  nightMarketOpen,
  normalizeMarket,
} from "../client/src/game/nightMarket";
import { CHANGELOG, GAME_VERSION } from "../client/src/game/changelog";
import {
  STANCES,
  normalizeStance,
  stanceById,
  stanceMods,
  stanceResonance,
  stanceStatusText,
} from "../client/src/game/stance";
import { TECHNIQUES, techniqueUnlocked, unlockedTechniques } from "../client/src/game/technique";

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
  const mainlineCardSrc = readFileSync(
    new URL("../client/src/MainlineBCard.tsx", import.meta.url),
    "utf8",
  );
  check(
    G,
    "接駁齊（存檔欄位喺 save.ts／標記／對話／任務卡組件）",
    saveSrc.includes("mainlineB: string[]") &&
      appSrc.includes("mainlineb:board") &&
      appSrc.includes("chooseMainlineB") &&
      mainlineCardSrc.includes("追蹤主線 B"),
  );
  check(G, "更新日誌版本已更新（GAME_VERSION = 最新一版）",
    CHANGELOG[0]?.version === GAME_VERSION &&
      changelogSrc.includes(`GAME_VERSION = "${GAME_VERSION}"`));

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
    "第二章導航：未接指招領板、進行中指近線索、完成交棒第三章招領板",
    mainlineBCh2NextTarget(ch1Done, true, atBoard)?.id === "board" &&
      mainlineBCh2NextTarget([...ch1Done, "mb2-accepted"], true, {
        x: MAINLINE_B_CH2.ticket.x,
        z: MAINLINE_B_CH2.ticket.z + 3,
      })?.id === "ticket" &&
      mainlineBCh2NextTarget([...ready, "mb2-named"], true, atBoard)?.id === "board" &&
      mainlineBNextTarget([...ready, "mb2-named"], true, atBoard)?.id === "board",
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
      mainlineCardSrc.includes('onChoose("named")') &&
      mainlineCardSrc.includes('onChoose("unnamed")') &&
      appSrc.includes("MAINLINE_B_CH2.title"),
  );

  // ---- 第三章「回聲站」----
  const ch2Named = [...ready, "mb2-named"];
  const ch2Unnamed = [...ready, "mb2-unnamed"];
  const run3 = (facts: string[]) => mainlineBCh3Progress(facts, true).state;
  check(G, "第三章第二章未完成鎖住", run3(ready) === "locked" && mainlineBCurrentChapter(ready) === 2);
  check(G, "寫名留白兩條線都入到第三章",
    run3(ch2Named) === "available" && run3(ch2Unnamed) === "available" &&
      mainlineBCurrentChapter(ch2Named) === 3 &&
      mainlineBCh3Progress(ch2Named, true).ch2Ending === "named" &&
      mainlineBCh3Progress(ch2Unnamed, true).ch2Ending === "unnamed");
  check(G, "第三章延後唔消失、延後再接行得通",
    run3([...ch2Named, "mb3-deferred"]) === "deferred" &&
      run3(applyMainlineBFact([...ch2Named, "mb3-deferred"], "mb3-accepted").facts) === "in-progress");
  check(G, "回聲順序鏈：下一聲唯一目標、齊晒可二選一",
    mainlineBCh3Progress([...ch2Named, "mb3-accepted"], true).currentEcho?.id === "echo-arch" &&
      mainlineBCh3Progress([...ch2Named, "mb3-accepted", "mb3-echo-arch"], true).currentEcho?.id === "echo-alley" &&
      mainlineBCh3Progress([...ch2Named, "mb3-accepted", "mb3-echo-arch", "mb3-echo-alley"], true).currentEcho?.id === "echo-terminus" &&
      run3([...ch2Named, "mb3-accepted", "mb3-echo-arch", "mb3-echo-alley", "mb3-echo-terminus"]) === "ready-to-decide");
  check(G, "跳步事實正規化補齊前置回聲",
    run3([...ch2Unnamed, "mb3-echo-terminus"]) === "ready-to-decide" &&
      normalizeMainlineBFacts([...ch2Unnamed, "mb3-echo-alley"]).includes("mb3-echo-arch"));
  const ch3Ready = [...ch2Named, "mb3-accepted", "mb3-echo-arch", "mb3-echo-alley", "mb3-echo-terminus"];
  check(G, "敲鑼陪等兩邊都完成第三章",
    run3([...ch3Ready, "mb3-announced"]) === "completed" &&
      mainlineBCh3Progress([...ch3Ready, "mb3-announced"], true).ending === "announced" &&
      run3([...ch3Ready, "mb3-waited"]) === "completed" &&
      mainlineBCh3Progress([...ch3Ready, "mb3-waited"], true).ending === "waited");
  check(G, "敲鑼陪等同時成立壞檔修復保留敲鑼",
    normalizeMainlineBFacts([...ch3Ready, "mb3-announced", "mb3-waited"]).includes("mb3-announced") &&
      !normalizeMainlineBFacts([...ch3Ready, "mb3-announced", "mb3-waited"]).includes("mb3-waited"));
  check(G, "冇第二章結尾唔作選擇：mb3 事實清走",
    normalizeMainlineBFacts([...ready, "mb3-accepted", "mb3-echo-arch"]).every((f) => !f.startsWith("mb3-")) &&
      run3([...ready, "mb3-announced"]) === "locked");
  const eOnce = applyMainlineBFact(ch3Ready, "mb3-waited");
  const eTwice = applyMainlineBFact(eOnce.facts, "mb3-waited");
  check(G, "第三章事實冪等、獎勵唔重派", eOnce.added && !eTwice.added);
  check(G, "第三章導航：未接指招領板、進行中指下一聲、完成去第四章招領板",
    mainlineBCh3NextTarget(ch2Named, true, atBoard)?.id === "board" &&
      mainlineBCh3NextTarget([...ch2Named, "mb3-accepted"], true, atBoard)?.id === "echo-arch" &&
      mainlineBNextTarget([...ch3Ready, "mb3-announced"], true, atBoard)?.id === "board" &&
      mainlineBCurrentChapter([...ch3Ready, "mb3-announced"]) === 4);
  check(G, "第三章獎勵等值（敲鑼陪等總值相同）",
    MAINLINE_B_CH3.rewards.announced.xp + MAINLINE_B_CH3.rewards.announced.coins ===
      MAINLINE_B_CH3.rewards.waited.xp + MAINLINE_B_CH3.rewards.waited.coins);
  const tooClose3 = MAINLINE_B_CH3.echoes.filter(
    (pt) =>
      questPos.some((q) => Math.hypot(pt.x - q.x, pt.z - q.z) <= 4.5) ||
      casePos.some((q) => Math.hypot(pt.x - q.x, pt.z - q.z) <= 4.5),
  );
  check(G, "第三章回聲座標唔貼支線／案件（>4.5 米唔搶掣）",
    tooClose3.length === 0, tooClose3.map((pt) => pt.id).join("、"));
  check(G, "App 第三章接駁齊（標記／二選一／任務卡組件／貼紙）",
    appSrc.includes("mainlineb:echo-") &&
      mainlineCardSrc.includes('onChoose("announced")') &&
      mainlineCardSrc.includes('onChoose("waited")') &&
      appSrc.includes("<MainlineBCard") &&
      appSrc.includes("mainlineb-echo-station") &&
      mainlineCardSrc.includes("MAINLINE_B_CH3.title"));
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
      readFileSync(new URL("../client/src/game/battleCore.ts", import.meta.url), "utf8")
        .includes('hasTalent(game, "t-truth-instinct")') &&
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

  // 結構守門：App 唔准再散叫存檔 I/O、主線第三章事實齊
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
  check(G, "主線第三章事實齊（mb3- 七個）", (mainlineSrc.match(/"mb3-/g) ?? []).length >= 7);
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
// v0.10.0 延伸街道「更樓橫巷」
// ============================================================
{
  const G = "延伸街道";
  const lane = SIDE_QUESTS.filter((q) => q.id.startsWith("sq-lane"));
  check(G, "更樓橫巷三段連鎖齊全、逐段前置正確",
    lane.length === 3 &&
      lane[0]!.requiresQuestId === undefined &&
      lane[1]!.requiresQuestId === "sq-lane1" &&
      lane[2]!.requiresQuestId === "sq-lane2");
  check(G, "橫巷委託點全部喺延伸街段（z 72–114）行人路範圍",
    lane.every((q) => q.pos.z > 72 && q.pos.z <= 114 && Math.abs(q.pos.x) <= 10));
  const wicks = COLLECTIBLES.filter((c) => c.questId === "sq-lane2");
  check(G, "五條燈芯齊全、喺橫巷地面範圍、唔同委託點重疊",
    wicks.length === 5 &&
      wicks.every((c) => c.z > 72 && c.z <= 114 && Math.abs(c.x) <= 7) &&
      wicks.every((c) => lane.every((q) => Math.hypot(c.x - q.pos.x, c.z - q.pos.z) > 2)));
  check(G, "敲更／靜聽兩邊獎勵等值（經驗+幣總值差 ≤15）",
    Math.abs(
      (lane[2]!.choices[0]!.xp + lane[2]!.choices[0]!.coins) -
      (lane[2]!.choices[1]!.xp + lane[2]!.choices[1]!.coins),
    ) <= 15);
  // 導航去到巷尾：更樓碰撞盒擋住塔身，路徑要繞得過、終點喺更樓底
  const towerBox = { minX: -11.4, maxX: -5.8, minZ: 109.2, maxZ: 114.8 };
  const path = findNavPath({ x: -5.9, z: 51 }, { x: -8.5, z: 108 }, [towerBox]);
  check(G, "橙金帶導航去到更樓底（延伸街段入導航範圍）",
    path.length >= 2 &&
      Math.hypot(path[path.length - 1]!.x + 8.5, path[path.length - 1]!.z - 108) < 1.5);
  const worldSrc = readFileSync(new URL("../client/src/game/World3D.tsx", import.meta.url), "utf8");
  check(G, "街道邊界／小地圖已北延到海邊夜話（maxZ 178、小地圖 262）",
    worldSrc.includes("maxZ: 178") && worldSrc.includes("(z + 76) / 262"));
}

// ============================================================
// v0.11.0 夜市新區「更樓夜市」
// ============================================================
{
  const G = "更樓夜市";
  check(G, "開檔閘門：更樓燈著（sq-lane3）先開檔",
    !nightMarketOpen([]) &&
      !nightMarketOpen(["sq-lane1", "sq-lane2"]) &&
      nightMarketOpen(["sq-lane1", "sq-lane2", "sq-lane3"]));
  check(G, "四檔齊全、價錢效果對白齊、標記喺橫巷行人路唔入碰撞盒",
    NIGHT_MARKET_STALLS.length === 4 &&
      NIGHT_MARKET_STALLS.every((stall) =>
        stall.item.price > 0 &&
        stall.item.effectText.trim().length > 0 &&
        stall.marker.z > 72 && stall.marker.z <= 114 &&
        Math.abs(stall.marker.x) <= 8 &&
        Math.abs(stall.marker.x - stall.body.x) >= 1.4));
  check(G, "檔口標記唔貼委託點（>2.5 米唔搶掣）",
    NIGHT_MARKET_STALLS.every((stall) =>
      SIDE_QUESTS.every((q) =>
        Math.hypot(stall.marker.x - q.pos.x, stall.marker.z - q.pos.z) > 2.5)));
  const bought = buyMarketItem(100, { buff: null, bought: [], stamps: 0, visits: {} }, "stall-fishball");
  check(G, "購買判定：扣幣、帶 buff、記幫襯",
    bought.ok && bought.coins === 65 &&
      bought.market.buff === "buff-fishball" &&
      bought.market.bought.includes("stall-fishball"));
  check(G, "購買判定：帶住 buff 唔重複買、唔夠幣唔扣、未知檔口拒絕",
    !buyMarketItem(999, { buff: "buff-fishball", bought: [], stamps: 0, visits: {} }, "stall-tongshui").ok &&
      !buyMarketItem(10, { buff: null, bought: [], stamps: 0, visits: {} }, "stall-lantern").ok &&
      !buyMarketItem(999, { buff: null, bought: [], stamps: 0, visits: {} }, "stall-nope").ok);
  check(G, "四款 buff 效果各有分工（膽量／真相／揭示／專注）",
    marketItemById("buff-fishball")?.effects.courage === 4 &&
      marketItemById("buff-tongshui")?.effects.truth === 6 &&
      marketItemById("buff-lantern")?.effects.revealWeakness === true &&
      marketItemById("buff-oldpaper")?.effects.focus === 2 &&
      marketItemById("buff-nope") === undefined);
  const marketQuests = SIDE_QUESTS.filter((q) => q.id.startsWith("sq-nmarket"));
  check(G, "開檔連鎖三段前置正確（lane3 → market1 → market2 → market3）",
    marketQuests.length === 3 &&
      marketQuests[0]!.requiresQuestId === "sq-lane3" &&
      marketQuests[1]!.requiresQuestId === "sq-nmarket1" &&
      marketQuests[2]!.requiresQuestId === "sq-nmarket2");
  const lamps = COLLECTIBLES.filter((c) => c.questId === "sq-nmarket2");
  check(G, "四盞夜市燈籠喺橫巷地面、唔貼檔口標記同委託點",
    lamps.length === 4 &&
      lamps.every((c) => c.z > 72 && c.z <= 114 && Math.abs(c.x) <= 7) &&
      lamps.every((c) =>
        NIGHT_MARKET_STALLS.every((stall) =>
          Math.hypot(c.x - stall.marker.x, c.z - stall.marker.z) > 2.5)));
  check(G, "舊物檔二選一獎勵等值（經驗+幣總值差 ≤15）",
    Math.abs(
      (marketQuests[2]!.choices[0]!.xp + marketQuests[2]!.choices[0]!.coins) -
      (marketQuests[2]!.choices[1]!.xp + marketQuests[2]!.choices[1]!.coins),
    ) <= 15);
  check(G, "存檔夜市欄位遷移：舊檔補空、未知 buff／檔口清走",
    normalizeMarket(undefined).buff === null &&
      normalizeMarket({ buff: "buff-nope", bought: ["stall-fishball", "stall-nope", "stall-fishball"] }).buff === null &&
      normalizeMarket({ buff: "buff-lantern", bought: ["stall-lantern"] }).bought.length === 1);
  const appSrc = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const worldSrc = readFileSync(new URL("../client/src/game/World3D.tsx", import.meta.url), "utf8");
  check(G, "接駁：App 標記／購買／戰鬥消耗、World3D 開檔視覺",
    appSrc.includes("market:gate") &&
      appSrc.includes("chooseMarket") &&
      readFileSync(new URL("../client/src/game/battleCore.ts", import.meta.url), "utf8")
        .includes("marketFx") &&
      worldSrc.includes("nightMarketOpen") &&
      worldSrc.includes("NIGHT_MARKET_STALLS"));
  check(G, "版本同更新日誌最新一版一致（舊條目保留）",
    GAME_VERSION === CHANGELOG[0]?.version &&
      CHANGELOG.some((e) => e.version === "v0.12.1"));
}


// ============================================================
// v0.12.0 主線 B 第四章「唔喺地圖上面嘅站」＋熟客印章
// ============================================================
{
  const G = "第四章＋熟客印章";
  const ch3DoneAnnounced = [
    "mb1-accepted", "mb1-lost-key", "mb1-echo-voice", "mb1-returned",
    "mb2-accepted", "mb2-ticket", "mb2-announcement", "mb2-witness", "mb2-named",
    "mb3-accepted", "mb3-echo-arch", "mb3-echo-alley", "mb3-echo-terminus", "mb3-announced",
  ];
  const ch3DoneWaited = [
    ...ch3DoneAnnounced.slice(0, 9).filter((f) => f !== "mb2-named"),
    "mb2-unnamed", "mb3-accepted", "mb3-echo-arch", "mb3-echo-alley", "mb3-echo-terminus", "mb3-waited",
  ];
  const run4 = (facts: string[]) => mainlineBCh4Progress(facts, true).state;
  check(G, "第四章第三章未完成鎖住、兩種第三章結尾都入到第四章",
    run4(ch3DoneAnnounced.slice(0, -1)) === "locked" &&
      run4(ch3DoneAnnounced) === "available" &&
      run4(ch3DoneWaited) === "available" &&
      mainlineBCh4Progress(ch3DoneAnnounced, true).ch2Ending === "named" &&
      mainlineBCh4Progress(ch3DoneWaited, true).ch2Ending === "unnamed" &&
      mainlineBCh4Progress(ch3DoneWaited, true).ch3Ending === "waited");
  check(G, "第四章延後唔消失、延後再接行得通",
    run4([...ch3DoneAnnounced, "mb4-deferred"]) === "deferred" &&
      run4(applyMainlineBFact([...ch3DoneAnnounced, "mb4-deferred"], "mb4-accepted").facts) === "in-progress");
  const traceOrders = [
    ["mb4-taste", "mb4-lantern", "mb4-ticket-stub"],
    ["mb4-ticket-stub", "mb4-taste", "mb4-lantern"],
    ["mb4-lantern", "mb4-ticket-stub", "mb4-taste"],
  ] as const;
  check(G, "三樣乘客痕跡不分先後、齊晒可二選一",
    traceOrders.every((order) => {
      let facts: string[] = [...ch3DoneAnnounced, "mb4-accepted"];
      for (const fact of order) facts = applyMainlineBFact(facts, fact).facts;
      return run4(facts) === "ready-to-decide" &&
        mainlineBCh4Progress(facts, true).tracesDone === 3;
    }));
  const ch4Ready = [...ch3DoneAnnounced, "mb4-accepted", "mb4-taste", "mb4-lantern", "mb4-ticket-stub"];
  check(G, "送上車留燈兩邊都完成第四章、獎勵等值",
    run4([...ch4Ready, "mb4-boarded"]) === "completed" &&
      mainlineBCh4Progress([...ch4Ready, "mb4-boarded"], true).ending === "boarded" &&
      run4([...ch4Ready, "mb4-stayed"]) === "completed" &&
      mainlineBCh4Progress([...ch4Ready, "mb4-stayed"], true).ending === "stayed" &&
      MAINLINE_B_CH4.rewards.boarded.xp + MAINLINE_B_CH4.rewards.boarded.coins ===
        MAINLINE_B_CH4.rewards.stayed.xp + MAINLINE_B_CH4.rewards.stayed.coins);
  check(G, "送上車留燈同時成立壞檔修復保留送上車",
    normalizeMainlineBFacts([...ch4Ready, "mb4-boarded", "mb4-stayed"]).includes("mb4-boarded") &&
      !normalizeMainlineBFacts([...ch4Ready, "mb4-boarded", "mb4-stayed"]).includes("mb4-stayed"));
  check(G, "冇第三章結尾唔作選擇：mb4 事實清走",
    normalizeMainlineBFacts([...ch3DoneAnnounced.slice(0, -1), "mb4-accepted", "mb4-taste"])
      .every((f) => !f.startsWith("mb4-")));
  const fOnce = applyMainlineBFact(ch4Ready, "mb4-stayed");
  const fTwice = applyMainlineBFact(fOnce.facts, "mb4-stayed");
  check(G, "第四章事實冪等、獎勵唔重派", fOnce.added && !fTwice.added);
  check(G, "第四章導航：未接指招領板、夜市未開指巷口、開檔指最近檔口、完成指第五章招領板",
    mainlineBCh4NextTarget(ch3DoneAnnounced, true, { x: 6.2, z: 32 })?.id === "board" &&
      mainlineBCh4NextTarget([...ch3DoneAnnounced, "mb4-accepted"], true, { x: 0, z: 76 }, false)?.id === "market-gate" &&
      mainlineBCh4NextTarget([...ch3DoneAnnounced, "mb4-accepted"], true, { x: -7, z: 85 }, true)?.id === "trace-taste" &&
      mainlineBNextTarget([...ch4Ready, "mb4-boarded"], true, { x: 6.2, z: 32 })?.id === "board");
  check(G, "第四章痕跡檔口座標同夜市檔口一致、對白齊全",
    MAINLINE_B_CH4.traces.every((trace) => {
      const stall = NIGHT_MARKET_STALLS.find((x) => x.id === trace.stallId);
      return stall?.marker.x === trace.x && stall.marker.z === trace.z &&
        stall.keeper === trace.keeper && trace.body.trim().length > 0 &&
        trace.namedLine.trim().length > 0 && trace.unnamedLine.trim().length > 0 &&
        trace.announcedLine.trim().length > 0 && trace.waitedLine.trim().length > 0;
    }));
  // 熟客印章
  const emptyMarket = { buff: null, bought: [] as string[], stamps: 0, visits: {} as Record<string, number> };
  const firstBuy = buyMarketItem(100, emptyMarket, "stall-fishball");
  check(G, "幫襯蓋印同逐檔次數",
    firstBuy.ok && firstBuy.stamps === 1 && firstBuy.pricePaid === 35 &&
      firstBuy.market.visits["stall-fishball"] === 1 && !firstBuy.loyaltyUnlocked);
  const almostLoyal = { buff: null, bought: ["stall-fishball"], stamps: 3, visits: { "stall-fishball": 3 } };
  const unlockBuy = buyMarketItem(100, almostLoyal, "stall-tongshui");
  check(G, "集齊 4 個印即解鎖熟客價（今次原價、之後平 5）",
    unlockBuy.ok && unlockBuy.loyaltyUnlocked && unlockBuy.pricePaid === 30 &&
      marketLoyalty(unlockBuy.market).active &&
      marketPrice(NIGHT_MARKET_STALLS[1]!, unlockBuy.market) === 25);
  const loyalBuy = buyMarketItem(25, unlockBuy.ok ? unlockBuy.market : emptyMarket, "stall-tongshui");
  // 上一筆 buff 未用完會擋買；清走 buff 先驗熟客價扣幣
  const loyalReady = unlockBuy.ok ? { ...unlockBuy.market, buff: null } : emptyMarket;
  const loyalPaid = buyMarketItem(25, loyalReady, "stall-tongshui");
  check(G, "熟客價顯示同扣幣一致、帶 buff 唔重複買",
    !loyalBuy.ok && loyalPaid.ok && loyalPaid.pricePaid === 25 && loyalPaid.coins === 0);
  check(G, "舊存檔補印：幫襯過邊幾檔補返印章同次數、未知檔口清走",
    normalizeMarket({ buff: null, bought: ["stall-fishball", "stall-lantern", "stall-nope"] }).stamps === 2 &&
      normalizeMarket({ buff: null, bought: ["stall-fishball"] }).visits["stall-fishball"] === 1 &&
      normalizeMarket({ buff: "buff-nope", bought: [], stamps: -3, visits: { "stall-nope": 9 } }).stamps === 0);
  check(G, "檔主記得熟客：幫襯次數唔同招呼唔同",
    marketKeeperGreeting(NIGHT_MARKET_STALLS[0]!, emptyMarket) === NIGHT_MARKET_STALLS[0]!.greeting &&
      marketKeeperGreeting(NIGHT_MARKET_STALLS[0]!, almostLoyal).includes("熟客嚟喇"));
  const appSrc = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const cardSrc = readFileSync(new URL("../client/src/MainlineBCard.tsx", import.meta.url), "utf8");
  check(G, "App 第四章接駁齊（檔口痕跡／二選一／任務卡／貼紙／熟客印章）",
    appSrc.includes('chooseMarket("trace")') &&
      appSrc.includes('action === "boarded"') &&
      appSrc.includes("mainlineb-off-map-station") &&
      appSrc.includes("熟客印章") &&
      cardSrc.includes("MAINLINE_B_CH4.title") &&
      cardSrc.includes('onChoose("boarded")'));
}

// ============================================================
// 第 24 輪：主線任務狀態轉移＋存檔跨版本往返（v0.12.1）
// ============================================================
// 狀態名對照：LOCKED=locked、AVAILABLE=available（+deferred）、
// ACTIVE=in-progress（+ready-to-return/ready-to-decide）、
// COMPLETED=completed。舊版降級實測結論：已發佈 v0.11.0
// 嘅 migrate 會丟棄 mb4 事實同 stamps/visits（模擬舊路徑
// 實測：第四章 completed→available、印章 4→1），舊 binary
// 改唔到；v0.12.1 起 migrate 原封保留未知欄位／未來事實／
// 夜市子欄位，下面逐項實測保留行為，唔假設。
{
  const G = "狀態轉移＋存檔往返";
  type Fact = Parameters<typeof applyMainlineBFact>[1];
  const applyAll = (facts: string[], ...next: Fact[]) => {
    let out = facts;
    for (const f of next) out = applyMainlineBFact(out, f).facts;
    return out;
  };
  // 派獎模擬跟 App 同一模式：added 先 grantAction
  const dispatch = (facts: string[], fact: Fact, xp: number, coins: number) => {
    const applied = applyMainlineBFact(facts, fact);
    return {
      facts: applied.facts,
      granted: applied.added ? { xp, coins } : { xp: 0, coins: 0 },
    };
  };

  // ---- 四章 LOCKED→AVAILABLE→ACTIVE→COMPLETED 順序 ----
  const seq1: string[] = [mainlineBProgress([], false).state];
  let f1: string[] = [];
  seq1.push(mainlineBProgress(f1, true).state);
  f1 = applyAll(f1, "mb1-deferred");
  seq1.push(mainlineBProgress(f1, true).state);
  f1 = applyAll(f1, "mb1-accepted");
  seq1.push(mainlineBProgress(f1, true).state);
  f1 = applyAll(f1, "mb1-lost-key", "mb1-echo-voice");
  seq1.push(mainlineBProgress(f1, true).state);
  f1 = applyAll(f1, "mb1-returned");
  seq1.push(mainlineBProgress(f1, true).state);
  check(G, "第一章 locked→available→deferred→in-progress→ready-to-return→completed",
    seq1.join(">") === "locked>available>deferred>in-progress>ready-to-return>completed",
    seq1.join(">"));

  const seq2: string[] = [mainlineBCh2Progress([], true).state];
  let f2 = [...f1];
  seq2.push(mainlineBCh2Progress(f2, true).state);
  f2 = applyAll(f2, "mb2-deferred");
  seq2.push(mainlineBCh2Progress(f2, true).state);
  f2 = applyAll(f2, "mb2-accepted", "mb2-ticket");
  seq2.push(mainlineBCh2Progress(f2, true).state);
  f2 = applyAll(f2, "mb2-announcement", "mb2-witness");
  seq2.push(mainlineBCh2Progress(f2, true).state);
  f2 = applyAll(f2, "mb2-named");
  seq2.push(mainlineBCh2Progress(f2, true).state);
  check(G, "第二章 locked→available→deferred→in-progress→ready-to-decide→completed",
    seq2.join(">") === "locked>available>deferred>in-progress>ready-to-decide>completed",
    seq2.join(">"));

  const seq3: string[] = [mainlineBCh3Progress(f1, true).state];
  let f3 = [...f2];
  seq3.push(mainlineBCh3Progress(f3, true).state);
  f3 = applyAll(f3, "mb3-accepted", "mb3-echo-arch");
  seq3.push(mainlineBCh3Progress(f3, true).state);
  f3 = applyAll(f3, "mb3-echo-alley", "mb3-echo-terminus");
  seq3.push(mainlineBCh3Progress(f3, true).state);
  f3 = applyAll(f3, "mb3-announced");
  seq3.push(mainlineBCh3Progress(f3, true).state);
  check(G, "第三章 locked→available→in-progress→ready-to-decide→completed",
    seq3.join(">") === "locked>available>in-progress>ready-to-decide>completed",
    seq3.join(">"));

  const seq4: string[] = [mainlineBCh4Progress(f2, true).state];
  let f4 = [...f3];
  seq4.push(mainlineBCh4Progress(f4, true).state);
  f4 = applyAll(f4, "mb4-deferred");
  seq4.push(mainlineBCh4Progress(f4, true).state);
  f4 = applyAll(f4, "mb4-accepted", "mb4-taste");
  seq4.push(mainlineBCh4Progress(f4, true).state);
  f4 = applyAll(f4, "mb4-lantern", "mb4-ticket-stub");
  seq4.push(mainlineBCh4Progress(f4, true).state);
  f4 = applyAll(f4, "mb4-boarded");
  seq4.push(mainlineBCh4Progress(f4, true).state);
  check(G, "第四章 locked→available→deferred→in-progress→ready-to-decide→completed",
    seq4.join(">") === "locked>available>deferred>in-progress>ready-to-decide>completed",
    seq4.join(">"));
  check(G, "完成一章只解鎖下一章 available、唔自動變 active",
    mainlineBCh2Progress(f1, true).state === "available" &&
      !mainlineBCh2Progress(f1, true).accepted &&
      mainlineBCh3Progress(f2, true).state === "available" &&
      !mainlineBCh3Progress(f2, true).accepted &&
      mainlineBCh4Progress(f3, true).state === "available" &&
      !mainlineBCh4Progress(f3, true).accepted);

  // ---- 兩個任務同時 ACTIVE，互不清除／倒退 ----
  const dualBase = {
    ...newGame("驗證貓", "patrol"),
    prologueSeen: true,
    mainlineB: applyAll(f3, "mb4-accepted", "mb4-taste"),
    acceptedQuests: ["sq-tea", "sq-granny"],
    questsDone: [] as string[],
  };
  // 完成一條支線（跟 App chooseQuest：questsDone 追加）
  const dualAfterSide = { ...dualBase, questsDone: ["sq-tea"] };
  check(G, "雙任務並行：完成支線唔清除另一支線同主線進度",
    dualAfterSide.acceptedQuests.includes("sq-granny") &&
      !dualAfterSide.questsDone.includes("sq-granny") &&
      mainlineBCh4Progress(dualAfterSide.mainlineB, true).state === "in-progress" &&
      mainlineBCh4Progress(dualAfterSide.mainlineB, true).tracesDone === 1);
  const dualAfterMain = {
    ...dualAfterSide,
    mainlineB: applyAll(dualAfterSide.mainlineB, "mb4-lantern"),
  };
  check(G, "雙任務並行：推進主線唔清除支線狀態",
    dualAfterMain.questsDone.join() === "sq-tea" &&
      dualAfterMain.acceptedQuests.includes("sq-granny") &&
      mainlineBCh4Progress(dualAfterMain.mainlineB, true).tracesDone === 2);
  const dualReloaded = tryOpenSaveTextDetailed(serializeSaveState(dualAfterMain));
  check(G, "雙任務並行保存重載：已完成支線清出進行中、另一條同主線不倒退",
    dualReloaded.ok &&
      dualReloaded.game.questsDone.join() === "sq-tea" &&
      dualReloaded.game.acceptedQuests.join() === "sq-granny" &&
      mainlineBCh4Progress(dualReloaded.game.mainlineB, true).state === "in-progress" &&
      mainlineBCh4Progress(dualReloaded.game.mainlineB, true).tracesDone === 2);

  // ---- 重複完成事件只派獎一次 ----
  const ch4ReadyFacts = applyAll(f3, "mb4-accepted", "mb4-taste", "mb4-lantern", "mb4-ticket-stub");
  let rewardFacts = ch4ReadyFacts;
  let totalXp = 0;
  let totalCoins = 0;
  for (let i = 0; i < 3; i++) {
    const d = dispatch(rewardFacts, "mb4-boarded",
      MAINLINE_B_CH4.rewards.boarded.xp, MAINLINE_B_CH4.rewards.boarded.coins);
    rewardFacts = d.facts;
    totalXp += d.granted.xp;
    totalCoins += d.granted.coins;
  }
  check(G, "重複完成事件三次只派獎一次（第四章結尾）",
    totalXp === MAINLINE_B_CH4.rewards.boarded.xp &&
      totalCoins === MAINLINE_B_CH4.rewards.boarded.coins &&
      mainlineBCh4Progress(rewardFacts, true).ending === "boarded");
  let traceFacts = applyAll(f3, "mb4-accepted");
  let traceGrants = 0;
  for (let i = 0; i < 3; i++) {
    const d = dispatch(traceFacts, "mb4-taste",
      MAINLINE_B_CH4.rewards.trace.xp, MAINLINE_B_CH4.rewards.trace.coins);
    traceFacts = d.facts;
    if (d.granted.xp > 0) traceGrants++;
  }
  check(G, "重複步驟事件三次只派獎一次（乘客痕跡）", traceGrants === 1);
  // 二選一揀完再揀另一邊：唔派獎、選擇不變（三章都驗）
  const oppositeCases: [string[], Fact, Fact][] = [
    [applyAll(f1, "mb2-accepted", "mb2-ticket", "mb2-announcement", "mb2-witness"), "mb2-named", "mb2-unnamed"],
    [applyAll(f2, "mb3-accepted", "mb3-echo-arch", "mb3-echo-alley", "mb3-echo-terminus"), "mb3-announced", "mb3-waited"],
    [ch4ReadyFacts, "mb4-boarded", "mb4-stayed"],
  ];
  check(G, "二選一揀完再揀另一邊 added=false、唔派獎、原選擇保留",
    oppositeCases.every(([ready, first, opposite]) => {
      const chosen = applyMainlineBFact(ready, first);
      const flipped = applyMainlineBFact(chosen.facts, opposite);
      return chosen.added && !flipped.added &&
        flipped.facts.includes(first) && !flipped.facts.includes(opposite);
    }));
  check(G, "欠前置章節結尾寫事實 added=false、事實唔留低唔派獎",
    !applyMainlineBFact([], "mb4-taste").added &&
      applyMainlineBFact([], "mb4-taste").facts.length === 0 &&
      !applyMainlineBFact(f1, "mb3-announced").added &&
      !applyMainlineBFact(f2, "mb4-boarded").added);

  // ---- 招領板二選一獎勵等值、唔鎖結局 ----
  const totals = [
    [MAINLINE_B_CH2.rewards.named, MAINLINE_B_CH2.rewards.unnamed],
    [MAINLINE_B_CH3.rewards.announced, MAINLINE_B_CH3.rewards.waited],
    [MAINLINE_B_CH4.rewards.boarded, MAINLINE_B_CH4.rewards.stayed],
  ] as const;
  check(G, "招領板三組二選一獎勵總值等值、兩邊都大過零",
    totals.every(([a, b]) =>
      a.xp + a.coins === b.xp + b.coins && a.xp > 0 && b.xp > 0 && a.coins > 0 && b.coins > 0));
  const ch2ReadyFacts = applyAll(f1, "mb2-accepted", "mb2-ticket", "mb2-announcement", "mb2-witness");
  check(G, "第二章兩邊都入到第三章而且第三章做得完（唔鎖結局）",
    (["mb2-named", "mb2-unnamed"] as const).every((ending) => {
      const after = applyAll(ch2ReadyFacts, ending);
      const ch3Done = applyAll(after, "mb3-accepted", "mb3-echo-arch",
        "mb3-echo-alley", "mb3-echo-terminus", "mb3-waited");
      return mainlineBCh3Progress(after, true).state === "available" &&
        mainlineBCurrentChapter(after) === 3 &&
        mainlineBCh3Progress(ch3Done, true).state === "completed";
    }));
  const ch3ReadyFacts = applyAll(f2, "mb3-accepted", "mb3-echo-arch", "mb3-echo-alley", "mb3-echo-terminus");
  check(G, "第三章兩邊都入到第四章而且第四章做得完（唔鎖結局）",
    (["mb3-announced", "mb3-waited"] as const).every((ending) => {
      const after = applyAll(ch3ReadyFacts, ending);
      const ch4Done = applyAll(after, "mb4-accepted", "mb4-taste",
        "mb4-lantern", "mb4-ticket-stub", "mb4-stayed");
      return mainlineBCh4Progress(after, true).state === "available" &&
        mainlineBCurrentChapter(after) === 4 &&
        mainlineBCh4Progress(ch4Done, true).state === "completed";
    }));
  check(G, "第四章兩邊都完成、完成後入第五章真相篇（唔鎖結局）",
    (["mb4-boarded", "mb4-stayed"] as const).every((ending) => {
      const after = applyAll(ch4ReadyFacts, ending);
      return mainlineBCh4Progress(after, true).state === "completed" &&
        mainlineBCurrentChapter(after) === 5 &&
        mainlineBNextTarget(after, true, { x: 6.2, z: 32 })?.id === "board";
    }));

  // ---- 選擇記憶保存後重入顯示相同＋四章往返 ----
  const fullGame = {
    ...newGame("驗證貓", "patrol"),
    prologueSeen: true,
    level: 5, xp: 10, skillPoints: 2, coins: 500, battles: 9,
    mainlineB: f4,
    questsDone: ["sq-lane1", "sq-lane2", "sq-lane3"],
    market: { buff: null, bought: ["stall-fishball"], stamps: 4, visits: { "stall-fishball": 4 } },
  };
  const fullText = serializeSaveState(fullGame);
  const fullOpened = tryOpenSaveTextDetailed(fullText);
  const canonical = (v: unknown): string =>
    JSON.stringify(v, (_k, val: unknown) =>
      val && typeof val === "object" && !Array.isArray(val)
        ? Object.fromEntries(Object.entries(val).sort(([a], [b]) => a.localeCompare(b)))
        : val);
  check(G, "存檔 v2 保存→重載全檔一致（四章／選擇／印章／幣經驗）",
    fullOpened.ok && fullOpened.repairs.length === 0 &&
      canonical(JSON.parse(serializeSaveState(fullOpened.game))) ===
        canonical(JSON.parse(fullText)),
    fullOpened.ok ? fullOpened.repairs.join("；") : "試開失敗");
  check(G, "重載後四章全完成、選擇同已派獎狀態一致（再揀唔派獎）",
    fullOpened.ok &&
      mainlineBProgress(fullOpened.game.mainlineB, true).state === "completed" &&
      mainlineBCh2Progress(fullOpened.game.mainlineB, true).ending === "named" &&
      mainlineBCh3Progress(fullOpened.game.mainlineB, true).ending === "announced" &&
      mainlineBCh4Progress(fullOpened.game.mainlineB, true).ending === "boarded" &&
      !applyMainlineBFact(fullOpened.game.mainlineB, "mb4-boarded").added &&
      !applyMainlineBFact(fullOpened.game.mainlineB, "mb4-stayed").added &&
      fullOpened.game.market.stamps === 4 &&
      marketLoyalty(fullOpened.game.market).active);
  const altFacts = applyAll(
    applyAll(f1, "mb2-accepted", "mb2-ticket", "mb2-announcement", "mb2-witness", "mb2-unnamed"),
    "mb3-accepted", "mb3-echo-arch", "mb3-echo-alley", "mb3-echo-terminus", "mb3-waited",
    "mb4-accepted", "mb4-taste", "mb4-lantern", "mb4-ticket-stub", "mb4-stayed");
  const altOpened = tryOpenSaveTextDetailed(
    serializeSaveState({ ...fullGame, mainlineB: altFacts }));
  const cardSrc = readFileSync(new URL("../client/src/MainlineBCard.tsx", import.meta.url), "utf8");
  check(G, "選擇記憶重入顯示相同（兩種組合結尾＋下一步文字＋任務卡標籤）",
    fullOpened.ok && altOpened.ok &&
      mainlineBNextStepText(fullOpened.game.mainlineB, true) ===
        mainlineBNextStepText(f4, true) &&
      mainlineBCh2Progress(altOpened.game.mainlineB, true).ending === "unnamed" &&
      mainlineBCh3Progress(altOpened.game.mainlineB, true).ending === "waited" &&
      mainlineBCh4Progress(altOpened.game.mainlineB, true).ending === "stayed" &&
      mainlineBNextStepText(altOpened.game.mainlineB, true) ===
        mainlineBNextStepText(altFacts, true) &&
      cardSrc.includes("✓ 已寫名") && cardSrc.includes("✓ 已留白") &&
      cardSrc.includes("✓ 已敲鑼報站") && cardSrc.includes("✓ 已靜靜陪等") &&
      cardSrc.includes("✓ 已送佢上車") && cardSrc.includes("✓ 已留燈等下一班"));
  const stampsTwice = fullOpened.ok
    ? tryOpenSaveTextDetailed(serializeSaveState(fullOpened.game))
    : null;
  check(G, "熟客印章重載兩次不增不減（唔重複補印）",
    !!stampsTwice?.ok && stampsTwice.game.market.stamps === 4 &&
      stampsTwice.game.market.visits["stall-fishball"] === 4);

  // ---- 跨版本：舊格式存檔俾新版讀，舊進度不變 ----
  const v011Raw = JSON.parse(fullText) as Record<string, unknown>;
  v011Raw.mainlineB = f3; // v0.11.0 只去到第三章
  v011Raw.market = { buff: "buff-lantern", bought: ["stall-fishball", "stall-lantern"] };
  v011Raw.coins = 321;
  v011Raw.level = 4;
  const v011Opened = tryOpenSaveTextDetailed(JSON.stringify(v011Raw));
  check(G, "v0.11.0 格式存檔俾新版讀：舊進度不變、第四章可接",
    v011Opened.ok && v011Opened.repairs.length === 0 &&
      v011Opened.game.coins === 321 && v011Opened.game.level === 4 &&
      v011Opened.game.mainlineB.join() === f3.join() &&
      v011Opened.game.questsDone.join() === "sq-lane1,sq-lane2,sq-lane3" &&
      mainlineBCh4Progress(v011Opened.game.mainlineB, true).state === "available",
    v011Opened.ok ? v011Opened.repairs.join("；") : "試開失敗");
  check(G, "v0.11.0 夜市舊格式補印不蝕（buff 保留、幫襯兩檔補 2 印）",
    v011Opened.ok && v011Opened.game.market.buff === "buff-lantern" &&
      v011Opened.game.market.stamps === 2 &&
      v011Opened.game.market.visits["stall-fishball"] === 1 &&
      v011Opened.game.market.visits["stall-lantern"] === 1);
  const v010Raw = JSON.parse(fullText) as Record<string, unknown>;
  v010Raw.mainlineB = f2;
  delete v010Raw.market;
  const v010Opened = tryOpenSaveTextDetailed(JSON.stringify(v010Raw));
  check(G, "v0.10.0 格式（冇夜市欄）俾新版讀：進度不變、夜市補空、第三章可接",
    v010Opened.ok && v010Opened.game.mainlineB.join() === f2.join() &&
      v010Opened.game.market.stamps === 0 &&
      v010Opened.game.market.bought.length === 0 &&
      mainlineBCh3Progress(v010Opened.game.mainlineB, true).state === "available");

  // ---- 未知欄位保留實測（新狀態經舊版 migrate 唔丟棄）----
  const futureRaw = JSON.parse(fullText) as Record<string, unknown>;
  futureRaw.futureChapter5 = { choice: "keep-lamp" };
  futureRaw.mainlineB = [...f4, "mb7-accepted"];
  futureRaw.market = {
    ...(futureRaw.market as Record<string, unknown>),
    futureStamps: 7,
  };
  const futureText = `{"__proto__":{"polluted":true},${JSON.stringify(futureRaw).slice(1)}`;
  const futureOpened = tryOpenSaveTextDetailed(futureText);
  const futureAgain = futureOpened.ok
    ? tryOpenSaveTextDetailed(serializeSaveState(futureOpened.game))
    : null;
  check(G, "未知頂層欄位／未來事實／夜市子欄位經 migrate 往返保留",
    !!futureAgain?.ok &&
      (futureAgain.game as unknown as Record<string, unknown>).futureChapter5 !== undefined &&
      ((futureAgain.game as unknown as Record<string, { choice: string }>).futureChapter5?.choice === "keep-lamp") &&
      futureAgain.game.mainlineB.includes("mb7-accepted") &&
      (futureAgain.game.market as unknown as Record<string, unknown>).futureStamps === 7 &&
      mainlineBCh4Progress(futureAgain.game.mainlineB, true).ending === "boarded" &&
      !applyMainlineBFact(futureAgain.game.mainlineB, "mb4-boarded").added);
  check(G, "危險未知 key 唔保留、唔污染原型",
    futureOpened.ok &&
      !serializeSaveState(futureOpened.game).includes("polluted") &&
      ({} as Record<string, unknown>).polluted === undefined);
  check(G, "寫入新事實唔順手清走未知未來事實",
    applyMainlineBFact([...ch4ReadyFacts, "mb7-accepted"], "mb4-stayed")
      .facts.includes("mb7-accepted"));
  const bogusRaw = JSON.parse(fullText) as Record<string, unknown>;
  bogusRaw.mainlineB = [...f4, "bogus", 123, "mb4-boarded", "mb7-accepted"];
  const bogusOpened = tryOpenSaveTextDetailed(JSON.stringify(bogusRaw));
  check(G, "垃圾事實照清走並報告、未來事實保留、已知進度不變",
    bogusOpened.ok && !bogusOpened.game.mainlineB.includes("bogus") &&
      bogusOpened.game.mainlineB.includes("mb7-accepted") &&
      bogusOpened.repairs.some((r) => r.includes("主線 B")) &&
      mainlineBCh4Progress(bogusOpened.game.mainlineB, true).ending === "boarded");
  const v0130Entry = CHANGELOG.find((e) => e.version === "v0.13.0");
  check(G, "版本 v0.13.0 更新日誌寫明舊版降級風險同存檔 v2 不變",
    !!v0130Entry &&
      v0130Entry.knownIssues.join().includes("v0.11.0") &&
      v0130Entry.saveCompat.includes("v2"));
}

// ============================================================
// v0.13.0「唯一而家下一步」唯讀任務指引
// ============================================================
{
  const G = "唯一而家下一步";
  const allCases = Object.fromEntries(
    LOCATIONS.map((l) => [l.id, "truth"]),
  ) as Record<string, "truth">;
  const allNotes = NOTE_FRAGMENTS.map((n) => n.id);
  const allStalls = NIGHT_MARKET_STALLS.map((s) => s.id);
  const laneDone = ["sq-lane1", "sq-lane2", "sq-lane3"];
  const marketChainDone = ["sq-nmarket1", "sq-nmarket2", "sq-nmarket3"];
  const ch1Done = ["mb1-accepted", "mb1-lost-key", "mb1-echo-voice", "mb1-returned"];
  const ch2Done = [...ch1Done, "mb2-accepted", "mb2-ticket", "mb2-announcement", "mb2-witness", "mb2-named"];
  const ch3Done = [...ch2Done, "mb3-accepted", "mb3-echo-arch", "mb3-echo-alley", "mb3-echo-terminus", "mb3-announced"];
  const ch4Done = [...ch3Done, "mb4-accepted", "mb4-taste", "mb4-lantern", "mb4-ticket-stub", "mb4-boarded"];
  const ch5Done = [...ch4Done, "mb5-accepted", "mb5-truth-object", "mb5-truth-voice", "mb5-truth-sea", "mb5-recorded"];
  const ch6Done = [...ch5Done, "mb6-accepted", "mb6-street-1", "mb6-street-2", "mb6-market-1", "mb6-market-2", "mb6-sea-1", "mb6-sea-2", "mb6-posted"];
  // 預設：六宗案件全破、筆記齊、夜市開檔連鎖完成、四檔幫襯晒、
  // 海邊夜話主鏈街坊委託全完，等每個案例只剩想驗嗰一層優先序。
  const base = (over: Record<string, unknown> = {}) => ({
    ...newGame("測試", "patrol"),
    cleared: { ...allCases },
    noteFragments: [...allNotes],
    questsDone: [...laneDone, ...marketChainDone, ...SEASIDE_MAIN_CHAIN, ...SEASIDE_TIDE_CHAIN, ...SEASIDE_OPTIONAL_QUESTS],
    market: { buff: null, bought: [...allStalls], stamps: 4, visits: {} },
    ...over,
  });

  // ---- 四章各階段預期輸出 ----
  check(G, "第一章可接 → 主線指去招領板",
    deriveNextStep(base())?.sourceId === "mainline-b" &&
      (deriveNextStep(base())?.text ?? "").includes("失物招領板"));
  check(G, "第一章進行中 → 指失物／回聲",
    (deriveNextStep(base({ mainlineB: ["mb1-accepted"] }))?.text ?? "").includes("銅鎖匙"));
  check(G, "第一章可交還 → 指返招領板交還",
    (deriveNextStep(base({ mainlineB: ["mb1-accepted", "mb1-lost-key", "mb1-echo-voice"] }))?.text ?? "").includes("交還"));
  check(G, "第二章可接 → 指接第二章",
    (deriveNextStep(base({ mainlineB: ch1Done }))?.text ?? "").includes("第二章"));
  check(G, "第二章進行中 → 指三條線索進度",
    (deriveNextStep(base({ mainlineB: [...ch1Done, "mb2-accepted", "mb2-ticket"] }))?.text ?? "").includes("1/3"));
  const mb2Decide = deriveNextStep(base({
    mainlineB: [...ch1Done, "mb2-accepted", "mb2-ticket", "mb2-announcement", "mb2-witness"],
  }));
  check(G, "第二章抉擇未定 → 抉擇類別、文字中性唔提兩邊",
    mb2Decide?.category === "抉擇" && mb2Decide.sourceId === "mb2-decide" &&
      !mb2Decide.text.includes("寫名") && !mb2Decide.text.includes("留白") &&
      !mb2Decide.text.includes("獎勵"));
  check(G, "第三章進行中 → 指下一聲回聲",
    (deriveNextStep(base({ mainlineB: [...ch2Done, "mb3-accepted", "mb3-echo-arch"] }))?.text ?? "").includes("下一聲"));
  const mb3Decide = deriveNextStep(base({
    mainlineB: [...ch2Done, "mb3-accepted", "mb3-echo-arch", "mb3-echo-alley", "mb3-echo-terminus"],
  }));
  check(G, "第三章抉擇未定 → 中性唔提敲鑼／陪等",
    mb3Decide?.category === "抉擇" && !mb3Decide.text.includes("敲鑼") &&
      !mb3Decide.text.includes("陪等"));
  check(G, "第四章可接（夜市已開）→ 指接第四章",
    (deriveNextStep(base({ mainlineB: ch3Done }))?.text ?? "").includes("第四章"));
  check(G, "第四章進行中（夜市已開）→ 指乘客痕跡",
    (deriveNextStep(base({ mainlineB: [...ch3Done, "mb4-accepted", "mb4-taste"] }))?.text ?? "").includes("乘客痕跡"));
  const mb4Decide = deriveNextStep(base({
    mainlineB: [...ch3Done, "mb4-accepted", "mb4-taste", "mb4-lantern", "mb4-ticket-stub"],
  }));
  check(G, "第四章抉擇未定 → 中性唔提上車／留燈",
    mb4Decide?.category === "抉擇" && !mb4Decide.text.includes("上車") &&
      !mb4Decide.text.includes("留燈"));
  check(G, "全部完成（案件／六章／夜市／筆記）→ 隱藏唔虛構目標",
    deriveNextStep(base({ mainlineB: ch6Done })) === null);

  // ---- 優先序 ----
  const decideFirst = deriveNextStep(
    base({
      cleared: { choihung: "truth" },
      mainlineB: [...ch1Done, "mb2-accepted", "mb2-ticket", "mb2-announcement", "mb2-witness"],
      acceptedQuests: ["sq-tea"],
    }),
    { trackMainlineB: true },
  );
  check(G, "抉擇未定優先過追蹤／主線案件／已接支線",
    decideFirst?.sourceId === "mb2-decide");
  const trackedState = base({
    cleared: { choihung: "truth" },
    mainlineB: ["mb1-accepted"],
    acceptedQuests: ["sq-tea"],
  });
  check(G, "玩家追蹤主線 B → 追蹤目標優先過主線案件",
    deriveNextStep(trackedState, { trackMainlineB: true })?.sourceId === "tracked-mainline-b");
  check(G, "冇追蹤 → 主線案件優先過主線 B／普通支線",
    deriveNextStep(trackedState)?.sourceId === "case:namkoo");
  check(G, "主線 B 可接優先過已接普通支線（案件全破）",
    deriveNextStep(base({ acceptedQuests: ["sq-tea"] }))?.sourceId === "mainline-b");
  const blocked = deriveNextStep(base({
    mainlineB: [...ch3Done, "mb4-accepted"],
    questsDone: ["sq-lane1"],
    acceptedQuests: ["sq-tea"],
  }));
  check(G, "第四章被夜市前置卡住 → 必要前置優先過已接支線",
    blocked?.sourceId === "mb4-lane-prerequisite" &&
      blocked.category === "主線" && blocked.text.includes("燈芯"));
  check(G, "前置連鎖未開始 → 指第一段更樓橫巷",
    (deriveNextStep(base({
      mainlineB: [...ch3Done, "mb4-accepted"],
      questsDone: [],
    }))?.text ?? "").includes("更樓橫巷（一）"));
  check(G, "延後主線 B 唔搶已接支線",
    deriveNextStep(base({
      mainlineB: ["mb1-deferred"],
      acceptedQuests: ["sq-tea"],
    }))?.sourceId === "quest:sq-tea");
  check(G, "冇已接支線先提延後主線 B",
    deriveNextStep(base({ mainlineB: ["mb1-deferred"] }))?.sourceId === "mainline-b-deferred");
  check(G, "已接收集支線 → 講明收集進度",
    (deriveNextStep(base({
      mainlineB: ch6Done,
      acceptedQuests: ["sq-talisman"],
      collected: ["tal-1", "tal-2"],
    }))?.text ?? "").includes("2/5"));
  check(G, "連鎖未解鎖嘅已接支線唔指向（去唔到唔指）",
    deriveNextStep(base({
      mainlineB: ch6Done,
      acceptedQuests: ["sq-chain2"],
    })) === null);

  // ---- 夜市 ----
  check(G, "夜市已解鎖、開檔連鎖未完 → 指夜市連鎖",
    deriveNextStep(base({
      mainlineB: ch6Done,
      questsDone: [...laneDone],
    }))?.sourceId === "market-chain:sq-nmarket1");
  const stallStep = deriveNextStep(base({
    mainlineB: ch6Done,
    market: { buff: null, bought: ["stall-fishball"], stamps: 1, visits: {} },
  }));
  check(G, "夜市未幫襯檔口 → 可選幫襯講明唔係必做",
    stallStep?.category === "夜市" && stallStep.text.includes("可選"));
  check(G, "夜市未解鎖 → 唔指向夜市（其餘齊晒就隱藏）",
    deriveNextStep(base({
      mainlineB: ch6Done,
      questsDone: [],
      market: { buff: null, bought: [], stamps: 0, visits: {} },
    })) === null);
  check(G, "印章未齊唔變必做（四檔幫襯晒就唔再指檔口）",
    deriveNextStep(base({
      mainlineB: ch6Done,
      market: { buff: null, bought: [...allStalls], stamps: 0, visits: {} },
    })) === null);
  check(G, "帶住增益買唔到新款 → 唔指向檔口",
    deriveNextStep(base({
      mainlineB: ch6Done,
      market: { buff: "buff-fishball", bought: ["stall-fishball"], stamps: 1, visits: {} },
    })) === null);

  // ---- α 筆記 ----
  const alphaStep = deriveNextStep(base({
    mainlineB: ch6Done,
    noteFragments: allNotes.slice(0, 3),
  }));
  check(G, "無更高優先先出 α 可選收集（講明進度）",
    alphaStep?.category === "收集" && alphaStep.text.includes("3/8") &&
      alphaStep.text.includes("可選"));
  check(G, "有已接支線嗰陣 α 唔搶",
    deriveNextStep(base({
      mainlineB: ch6Done,
      noteFragments: allNotes.slice(0, 3),
      acceptedQuests: ["sq-tea"],
    }))?.category === "支線");
  check(G, "第一案未結案唔指 α（未開放）",
    deriveNextStep(newGame("測試", "patrol"))?.sourceId === "first-case");
  const firstDecide = deriveNextStep({
    ...newGame("測試", "patrol"),
    firstCaseSlice: {
      spots: FIRST_CASE_SLICE.spots.map((s) => s.id),
      spirit: FIRST_CASE_SLICE.spirit.map((s) => s.id),
      choice: null,
    },
  });
  check(G, "第一案抉擇未定 → 中性唔提守／破禁忌",
    firstDecide?.category === "抉擇" && !firstDecide.text.includes("守禁忌") &&
      !firstDecide.text.includes("破禁忌"));

  // ---- 純函數／多任務並行／存檔往返 ----
  const parallel = base({
    cleared: { choihung: "truth" },
    mainlineB: ["mb1-accepted"],
    acceptedQuests: ["sq-tea", "sq-granny"],
    noteFragments: allNotes.slice(0, 2),
    questsDone: [...laneDone],
    market: { buff: null, bought: [], stamps: 0, visits: {} },
  });
  const beforeJson = JSON.stringify(parallel);
  const parallelStep = deriveNextStep(parallel);
  check(G, "多任務並行只選最高優先一個",
    parallelStep?.sourceId === "case:namkoo");
  check(G, "呼叫前後狀態深度相同（唯讀唔改狀態）",
    JSON.stringify(parallel) === beforeJson);
  check(G, "同一狀態重算輸出相同（無快取副作用）",
    JSON.stringify(deriveNextStep(parallel)) === JSON.stringify(parallelStep));
  const roundTripState = base({
    mainlineB: [...ch2Done, "mb3-accepted", "mb3-echo-arch"],
  });
  const roundOpened = tryOpenSaveTextDetailed(serializeSaveState(roundTripState));
  check(G, "存檔往返後指引輸出相同、存檔維持 v2",
    roundOpened.ok && roundOpened.game.version === 2 &&
      JSON.stringify(deriveNextStep(roundOpened.game)) ===
        JSON.stringify(deriveNextStep(roundTripState)));
  const futureState = {
    ...roundTripState,
    mainlineB: [...roundTripState.mainlineB, "mb7-accepted"],
    futureChapter5: { choice: "keep-lamp" },
  } as typeof roundTripState & { futureChapter5: { choice: string } };
  const futureOpened2 = tryOpenSaveTextDetailed(serializeSaveState(futureState));
  check(G, "未知欄位保留且指引輸出不變",
    futureOpened2.ok &&
      (futureOpened2.game as unknown as Record<string, unknown>).futureChapter5 !== undefined &&
      futureOpened2.game.mainlineB.includes("mb7-accepted") &&
      JSON.stringify(deriveNextStep(futureOpened2.game)) ===
        JSON.stringify(deriveNextStep(roundTripState)));
  check(G, "資料不足判定唔到 → 隱藏唔推測",
    deriveNextStep(null as never) === null &&
      deriveNextStep({} as never) === null);

  // ---- 版本／顯示接駁 ----
  const v0130Guide = CHANGELOG.find((e) => e.version === "v0.13.0");
  check(G, "版本 v0.13.0 條目保留（唯讀／舊版警告／Sync／存檔 v2）",
    GAME_VERSION === CHANGELOG[0]?.version && !!v0130Guide &&
      v0130Guide.added.join().includes("唯讀") &&
      v0130Guide.knownIssues.join().includes("v0.11.0") &&
      v0130Guide.knownIssues.join().includes("Sync") &&
      v0130Guide.saveCompat.includes("v2"));
  const appSrc2 = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const cardSrc2 = readFileSync(new URL("../client/src/MainlineBCard.tsx", import.meta.url), "utf8");
  const nextLineSrc = readFileSync(new URL("../client/src/NextStepLine.tsx", import.meta.url), "utf8");
  check(G, "顯示接駁：任務頁最頂一行、兩行截斷、主線 B 卡唔再有第二個下一步",
    appSrc2.includes("<NextStepLine game={game}") &&
      nextLineSrc.includes("deriveNextStep(game") &&
      nextLineSrc.includes("而家下一步：") &&
      nextLineSrc.includes("line-clamp-2") &&
      !cardSrc2.includes("下一步："));
}

// ============================================================
// 第 26 輪：v0.11.0 舊檔 → 第四章完成端到端可靠性（v0.13.1）
// ============================================================
// 之前嘅覆蓋係分段嘅：v0.11 格式讀入（第 24 輪）、第四章
// 狀態／派獎冪等、nextStep 各階段輸出（v0.13.0）各自驗，
// 但冇一條連續路徑證明「舊檔讀入 → 跟指引行完成第四章 →
// 中途存讀 → 指引轉去下一優先項」全程一致。呢段補嗰條路：
// 用 v0.11.0 實際形狀（mainlineB 只去到第三章、market 只有
// buff/bought、冇 stamps/visits）嘅存檔，經現版讀入後逐步
// 跟 App 同一模式推進（applyMainlineBFact added 先 grantAction
// 派獎），每一步核對 deriveNextStep 指引唔指向已完成／
// 到不了嘅目標；中途 serialize→試開重載一次；結尾兩邊
// （送上車／留燈）都行晒，唔代玩家揀、唔鎖結局。
{
  const G = "舊檔端到端第四章";
  type Fact = Parameters<typeof applyMainlineBFact>[1];
  type Game = ReturnType<typeof newGame>;
  const canonical = (v: unknown): string =>
    JSON.stringify(v, (_k, val: unknown) =>
      val && typeof val === "object" && !Array.isArray(val)
        ? Object.fromEntries(Object.entries(val).sort(([a], [b]) => a.localeCompare(b)))
        : val);
  const ch123Facts = [
    "mb1-accepted", "mb1-lost-key", "mb1-echo-voice", "mb1-returned",
    "mb2-accepted", "mb2-ticket", "mb2-announcement", "mb2-witness", "mb2-named",
    "mb3-accepted", "mb3-echo-arch", "mb3-echo-alley", "mb3-echo-terminus", "mb3-announced",
  ];
  // v0.11.0 玩家：六案全破、主線 B 去到第三章、更樓燈已點
  // （夜市開檔）、幫襯過兩檔帶住燈籠增益、接咗一條普通支線
  // 未做、筆記碎片未齊——下一優先項有真嘢排隊等。
  const v011Fixture = {
    ...newGame("舊檔貓", "patrol"),
    prologueSeen: true,
    level: 6, xp: 20, skillPoints: 2, coins: 321, battles: 18,
    skills: ["p1", "p4"],
    cleared: Object.fromEntries(LOCATIONS.map((l) => [l.id, "truth"])) as Record<string, "truth">,
    equipment: ["torch", "compass"],
    equipped: "torch",
    equippedSlots: { bell: null, claw: "torch", cloak: null, charm: "compass" },
    questsDone: ["sq-lane1", "sq-lane2", "sq-lane3"],
    acceptedQuests: ["sq-tea"],
    noteFragments: NOTE_FRAGMENTS.slice(0, 5).map((n) => n.id),
    firstCaseSlice: {
      spots: FIRST_CASE_SLICE.spots.map((s) => s.id),
      spirit: FIRST_CASE_SLICE.spirit.map((s) => s.id),
      choice: "guard-taboo" as const,
    },
    mainlineB: [...ch123Facts],
    pos: { x: -6.2, z: 80 },
  };
  const raw = JSON.parse(serializeSaveState(v011Fixture)) as Record<string, unknown>;
  // 還原 v0.11.0 實際形狀：夜市欄只有 buff/bought，
  // 第四章事實同印章欄位當時未存在。
  raw.market = { buff: "buff-lantern", bought: ["stall-fishball", "stall-lantern"] };
  check(G, "fixture 係 v0.11.0 形狀（冇 mb4 事實、market 冇 stamps/visits）",
    !(raw.mainlineB as string[]).some((f) => f.startsWith("mb4-")) &&
      !("stamps" in (raw.market as Record<string, unknown>)) &&
      !("visits" in (raw.market as Record<string, unknown>)));

  const opened = tryOpenSaveTextDetailed(JSON.stringify(raw));
  check(G, "舊檔讀入成功、零修復、存檔維持 v2",
    opened.ok && opened.repairs.length === 0 && opened.game.version === 2,
    opened.ok ? opened.repairs.join("；") : "試開失敗");
  if (!opened.ok) throw new Error("端到端 fixture 試開失敗，後續步驟無從驗證");
  let game: Game = opened.game;
  check(G, "舊進度讀入後不變（等級經驗幣／三章事實／支線／案件／碎片／裝備）",
    game.level === 6 && game.xp === 20 && game.coins === 321 &&
      game.mainlineB.join() === ch123Facts.join() &&
      game.questsDone.join() === "sq-lane1,sq-lane2,sq-lane3" &&
      game.acceptedQuests.join() === "sq-tea" &&
      LOCATIONS.every((l) => game.cleared[l.id] === "truth") &&
      game.noteFragments.length === 5 &&
      game.equipment.join() === "torch,compass" &&
      game.equippedSlots.claw === "torch" && game.equippedSlots.charm === "compass");
  check(G, "印章按舊幫襯記錄補返 2 個、增益保留、夜市已開檔（痕跡去得到）",
    game.market.stamps === 2 && game.market.buff === "buff-lantern" &&
      game.market.visits["stall-fishball"] === 1 &&
      game.market.visits["stall-lantern"] === 1 &&
      nightMarketOpen(game.questsDone) &&
      mainlineBCh4Progress(game.mainlineB, true).state === "available");

  // 每一步指引來源序列，最尾一次過核對全程冇指錯位。
  const stepSources: (string | null)[] = [];
  const step = () => {
    const s = deriveNextStep(game);
    stepSources.push(s?.sourceId ?? null);
    return s;
  };
  // 跟 App 同一派獎模式：事實真係寫入先 grantAction。
  let grantedXp = 0;
  let grantedCoins = 0;
  const doFact = (fact: Fact, reward?: { xp: number; coins: number }) => {
    const applied = applyMainlineBFact(game.mainlineB, fact);
    if (!applied.added) return false;
    if (reward) {
      const result = grantAction(game, reward.xp, reward.coins, fact);
      game = { ...result.data, mainlineB: applied.facts };
      grantedXp += reward.xp;
      grantedCoins += reward.coins;
    } else {
      game = { ...game, mainlineB: applied.facts };
    }
    return true;
  };

  const s0 = step();
  check(G, "讀入後指引指接第四章（唔搶已接支線／夜市連鎖／筆記）",
    s0?.sourceId === "mainline-b" && s0.category === "主線" &&
      s0.text.includes("第四章") && s0.text.includes("招領板") &&
      !s0.text.includes("茶餐廳"));

  check(G, "接第四章唔派獎、幣經驗不變", doFact("mb4-accepted") &&
    game.coins === 321 && game.xp === 20 && grantedXp === 0 && grantedCoins === 0);
  const s1 = step();
  check(G, "接章後指引指三樣乘客痕跡 0/3",
    s1?.sourceId === "mainline-b" && s1.text.includes("乘客痕跡") &&
      s1.text.includes("0/3"));

  check(G, "第一樣痕跡派獎一次（經驗 55＋幣 20）",
    doFact("mb4-taste", MAINLINE_B_CH4.rewards.trace) &&
      game.coins === 341 && grantedXp === 55 && grantedCoins === 20);
  const s2 = step();
  check(G, "指引 1/3 只列未做痕跡、唔再指已完成嗰樣",
    s2?.sourceId === "mainline-b" && s2.text.includes("1/3") &&
      !s2.text.includes("唔辣嗰串") &&
      s2.text.includes("冇站名嘅燈") && s2.text.includes("今晚日期嘅票尾"));
  const coinsBeforeRepeat = game.coins;
  check(G, "重複觸發同一痕跡唔重複派獎、指引不變",
    !doFact("mb4-taste", MAINLINE_B_CH4.rewards.trace) &&
      game.coins === coinsBeforeRepeat && grantedXp === 55 &&
      JSON.stringify(deriveNextStep(game)) === JSON.stringify(s2));

  // 中途存讀一次：全檔一致、指引相同、印章唔重複補。
  const midText = serializeSaveState(game);
  const midOpened = tryOpenSaveTextDetailed(midText);
  check(G, "中途存讀全檔一致、零修復、印章不增不減",
    midOpened.ok && midOpened.repairs.length === 0 &&
      canonical(JSON.parse(serializeSaveState(midOpened.game))) ===
        canonical(JSON.parse(midText)) &&
      midOpened.game.market.stamps === 2 &&
      mainlineBCh4Progress(midOpened.game.mainlineB, true).tracesDone === 1,
    midOpened.ok ? midOpened.repairs.join("；") : "試開失敗");
  if (!midOpened.ok) throw new Error("端到端中途重載失敗，後續步驟無從驗證");
  game = midOpened.game;
  const s3 = step();
  check(G, "重載後指引同存檔前相同（仍指未做痕跡 1/3）",
    JSON.stringify(s3) === JSON.stringify(s2));

  check(G, "第二樣痕跡派獎、指引 2/3 只剩票尾",
    doFact("mb4-lantern", MAINLINE_B_CH4.rewards.trace) &&
      game.coins === 361 &&
      (() => {
        const s = step();
        return s?.sourceId === "mainline-b" && s.text.includes("2/3") &&
          !s.text.includes("唔辣嗰串") && !s.text.includes("冇站名嘅燈") &&
          s.text.includes("今晚日期嘅票尾");
      })());
  check(G, "第三樣痕跡派獎、三樣齊進入抉擇",
    doFact("mb4-ticket-stub", MAINLINE_B_CH4.rewards.trace) &&
      game.coins === 381 && grantedXp === 165 && grantedCoins === 60 &&
      mainlineBCh4Progress(game.mainlineB, true).state === "ready-to-decide");
  const s4 = step();
  check(G, "抉擇指引中性（返招領板作出選擇、唔提兩邊）",
    s4?.category === "抉擇" && s4.sourceId === "mb4-decide" &&
      !s4.text.includes("上車") && !s4.text.includes("留燈"));

  // 結尾兩邊都由同一 ready 狀態行晒：完成後指引轉去下一
  // 優先項（已接支線），存讀後重揀／揀另一邊都唔重複派獎。
  const readyGame = game;
  const readyXp = grantedXp;
  const readyCoins = grantedCoins;
  const branchResults = (["mb4-boarded", "mb4-stayed"] as const).map((ending) => {
    game = readyGame;
    grantedXp = readyXp;
    grantedCoins = readyCoins;
    const reward = ending === "mb4-boarded"
      ? MAINLINE_B_CH4.rewards.boarded
      : MAINLINE_B_CH4.rewards.stayed;
    const done = doFact(ending, reward);
    const after = deriveNextStep(game);
    const finalText = serializeSaveState(game);
    const reopened = tryOpenSaveTextDetailed(finalText);
    const coinsAfter = game.coins;
    const opposite = ending === "mb4-boarded" ? "mb4-stayed" : "mb4-boarded";
    const repeatSame = reopened.ok
      ? applyMainlineBFact(reopened.game.mainlineB, ending).added
      : true;
    const repeatOpposite = reopened.ok
      ? applyMainlineBFact(reopened.game.mainlineB, opposite).added
      : true;
    return {
      ending, done, after, reopened, coinsAfter,
      totalXp: grantedXp, totalCoins: grantedCoins,
      repeatSame, repeatOpposite,
      reopenedStep: reopened.ok ? deriveNextStep(reopened.game) : null,
      canonicalSame: reopened.ok &&
        canonical(JSON.parse(serializeSaveState(reopened.game))) ===
          canonical(JSON.parse(finalText)),
    };
  });
  check(G, "兩邊結尾都完成第四章、獎勵總值等值（唔鎖結局）",
    branchResults.every((b) => b.done &&
      mainlineBCh4Progress(
        b.reopened.ok ? b.reopened.game.mainlineB : [], true).state === "completed") &&
      branchResults[0]!.totalXp + branchResults[0]!.totalCoins ===
        branchResults[1]!.totalXp + branchResults[1]!.totalCoins);
  check(G, "第四章完成後指引轉去第五章真相篇、唔再指第四章痕跡",
    branchResults.every((b) =>
      b.after?.sourceId === "mainline-b" && b.after.category === "主線" &&
      b.after.text.includes("真相篇") &&
      !b.after.text.includes("乘客痕跡")));
  check(G, "完成後存讀全檔一致、指引相同、重揀同揀另一邊都唔派獎",
    branchResults.every((b) =>
      b.reopened.ok && b.reopened.repairs.length === 0 && b.canonicalSame &&
      JSON.stringify(b.reopenedStep) === JSON.stringify(b.after) &&
      !b.repeatSame && !b.repeatOpposite &&
      b.reopened.ok && b.reopened.game.coins === b.coinsAfter &&
      b.reopened.game.market.stamps === 2),
    branchResults.map((b) => [b.ending, b.reopened.ok,
      b.reopened.ok ? b.reopened.repairs.join("/") : "open-fail",
      b.canonicalSame, JSON.stringify(b.reopenedStep) === JSON.stringify(b.after),
      b.repeatSame, b.repeatOpposite,
      b.reopened.ok ? b.reopened.game.coins : -1, b.coinsAfter,
      b.reopened.ok ? b.reopened.game.market.stamps : -1].join(":")).join(" | "));
  check(G, "全程指引來源序列正確（主線→抉擇，冇指已完成／到不了目標）",
    stepSources.join(">") ===
      "mainline-b>mainline-b>mainline-b>mainline-b>mainline-b>mb4-decide",
    stepSources.join(">"));
  // 迴歸（今輪捉到）：揀咗留白／陪等／留燈之後再寫另一邊，
  // 正規化保留規則會令另一邊「寫得入」兼 added=true，選擇
  // 俾覆寫、獎勵重派。三組二選一兩個方向都要擋得住。
  const reverseCases: [string[], Fact, Fact][] = [
    [[...ch123Facts.slice(0, 8), "mb2-unnamed"], "mb2-named", "mb2-unnamed"],
    [[...ch123Facts.slice(0, 13), "mb3-waited"], "mb3-announced", "mb3-waited"],
    [[...ch123Facts, "mb4-accepted", "mb4-taste", "mb4-lantern", "mb4-ticket-stub", "mb4-stayed"],
      "mb4-boarded", "mb4-stayed"],
  ];
  check(G, "二選一反方向覆寫唔成立（三章 added=false、原選擇保留）",
    reverseCases.every(([chosen, flip, original]) => {
      const applied = applyMainlineBFact(chosen, flip);
      return !applied.added && applied.facts.includes(original) &&
        !applied.facts.includes(flip);
    }));
  check(G, "版本 v0.13.1 更新日誌寫明只係可靠性測試、舊版警告同存檔 v2",
    CHANGELOG.find((e) => e.version === "v0.13.1")?.added.join().includes("冇新內容") &&
      CHANGELOG.find((e) => e.version === "v0.13.1")?.knownIssues.join().includes("v0.11.0") &&
      CHANGELOG.find((e) => e.version === "v0.13.1")?.knownIssues.join().includes("Sync") &&
      (CHANGELOG.find((e) => e.version === "v0.13.1")?.saveCompat ?? "").includes("v2"));
}

// ============================================================
// v0.14.0 方向 A 大更新：新區「海邊夜話」
// ============================================================
{
  const G = "海邊夜話新區";
  const laneDone = ["sq-lane1", "sq-lane2", "sq-lane3"];
  check(G, "閘門：更樓燈未著唔開、著咗先開（同夜市同一閘門）",
    !seasideOpen([]) && !seasideOpen(["sq-lane1", "sq-lane2"]) &&
      seasideOpen(laneDone));
  check(G, "主鏈五段＋街坊三條齊全、前置逐段接、座標喺新區範圍",
    SEASIDE_MAIN_CHAIN.length === 5 && SEASIDE_OPTIONAL_QUESTS.length === 3 &&
      [...SEASIDE_MAIN_CHAIN, ...SEASIDE_OPTIONAL_QUESTS].every((id) => {
        const q = SIDE_QUESTS.find((x) => x.id === id);
        return q && q.pos.z >= SEASIDE_ZONE.minZ && q.pos.z <= SEASIDE_ZONE.maxZ;
      }) &&
      SIDE_QUESTS.find((q) => q.id === "sq-sea1")?.requiresQuestId === "sq-lane3" &&
      SIDE_QUESTS.find((q) => q.id === "sq-sea5")?.requiresQuestId === "sq-sea4");
  const glass = COLLECTIBLES.filter((c) => c.questId === "sq-sea2");
  check(G, "海玻璃正好六粒：一粒望海貓道高處、一粒碼頭、其餘長廊",
    glass.length === 6 &&
      glass.some((c) => c.x === SEASIDE_ZONE.catwalk.x && c.z >= 140 && c.z <= 160) &&
      glass.some((c) => c.x >= SEASIDE_ZONE.pier.minX && c.z >= 146 && c.z <= 154) &&
      glass.every((c) => c.z >= SEASIDE_ZONE.minZ && c.z <= SEASIDE_ZONE.maxZ));
  check(G, "海邊異變三個＋望海錨點一個，座標喺新區",
    ANOMALIES.filter((a) => a.id.startsWith("anom-sea-")).length === 3 &&
      ANOMALIES.filter((a) => a.id.startsWith("anom-sea-"))
        .every((a) => a.z >= SEASIDE_ZONE.minZ && a.z <= SEASIDE_ZONE.maxZ) &&
      PATROL_ANCHORS.some((a) => a.id === "anchor-seaside" && a.y === 2.6));
  const bell = SIDE_QUESTS.find((q) => q.id === "sq-sea5")!;
  check(G, "潮鐘二選一獎勵等值（敲鐘定留燈唔鎖結局）",
    bell.choices.length === 2 &&
      bell.choices[0]!.xp + bell.choices[0]!.coins ===
        bell.choices[1]!.xp + bell.choices[1]!.coins);
  check(G, "進度推導：未開 nextQuestId null、開咗指第一段、全完 completed",
    seasideProgress([], []).nextQuestId === null &&
      seasideProgress(laneDone, []).nextQuestId === "sq-sea1" &&
      seasideProgress([...laneDone, ...SEASIDE_MAIN_CHAIN], glass.map((c) => c.id)).completed &&
      seasideProgress([...laneDone, "sq-sea1"], glass.slice(0, 3).map((c) => c.id)).glass === 3);
  check(G, "下一步文字：未開講點開、主鏈中段講海玻璃進度、全完唔虛構",
    seasideNextStepText([], []).includes("更樓") &&
      seasideNextStepText([...laneDone, "sq-sea1"], glass.slice(0, 2).map((c) => c.id)).includes("2/6") &&
      seasideNextStepText([...laneDone, ...SEASIDE_MAIN_CHAIN, ...SEASIDE_OPTIONAL_QUESTS], []).includes("全部完成"));
  // 導航：代表性碰撞盒（閘門、東欄、碼頭欄、西舖、燈塔、潮鐘柱）
  const seaBoxes = (gateOpen: boolean) => [
    ...(gateOpen ? [] : [{ minX: -12, maxX: 11.4, minZ: 117.4, maxZ: 118.6 }]),
    { minX: 10.74, maxX: 11.06, minZ: 114, maxZ: 145.6 },
    { minX: 10.74, maxX: 11.06, minZ: 154.4, maxZ: 178.4 },
    { minX: -11.21, maxX: -10.89, minZ: 114, maxZ: 178.4 },
    { minX: 10.84, maxX: 21.36, minZ: 153.64, maxZ: 153.96 },
    { minX: 10.84, maxX: 21.36, minZ: 146.04, maxZ: 146.36 },
    { minX: 21.04, maxX: 21.36, minZ: 146.04, maxZ: 153.96 },
    { minX: -17.6, maxX: -11.6, minZ: 122, maxZ: 168 },
    { minX: -15.3, maxX: -10.7, minZ: 171.7, maxZ: 176.3 },
    { minX: -2.65, maxX: -1.95, minZ: 173.65, maxZ: 174.35 },
    { minX: 1.95, maxX: 2.65, minZ: 173.65, maxZ: 174.35 },
    { minX: -11.21, maxX: 11.21, minZ: 178.14, maxZ: 178.46 },
  ];
  const reaches = (path: { x: number; z: number }[], x: number, z: number) =>
    path.length >= 2 &&
    Math.hypot(path[path.length - 1]!.x - x, path[path.length - 1]!.z - z) < 1.6;
  check(G, "導航：霧簾未散行唔入新區（無路停，唔直穿閘門）",
    !reaches(findNavPath({ x: 0, z: 110 }, { x: -7.6, z: 124 }, seaBoxes(false)), -7.6, 124));
  check(G, "導航：開閘後夜市行到潮汐婆婆",
    reaches(findNavPath({ x: 0, z: 110 }, { x: -7.6, z: 124 }, seaBoxes(true)), -7.6, 124));
  check(G, "導航：長廊入碼頭盡頭小艇（經欄杆缺口，唔穿欄）",
    reaches(findNavPath({ x: 0, z: 140 }, { x: 19, z: 151 }, seaBoxes(true)), 19, 151));
  check(G, "導航：長廊行到潮鐘同燈塔守夜人",
    reaches(findNavPath({ x: 0, z: 130 }, { x: 0, z: 174 }, seaBoxes(true)), 0, 174) &&
      reaches(findNavPath({ x: 0, z: 130 }, { x: -7.6, z: 166 }, seaBoxes(true)), -7.6, 166));
  // 存檔往返：新區進度 + 新區位置（z>114）保存重載不變，格式 v2
  const seaGame = {
    ...newGame("海邊貓", "patrol"),
    questsDone: [...laneDone, "sq-sea1", "sq-sea2", "sq-sea-fish"],
    collected: glass.map((c) => c.id),
    anomaliesDone: ["anom-sea-shell"],
    patrolMemories: ["anchor-seaside"],
    pos: { x: 19, z: 151 },
  };
  const reopened = tryOpenSaveTextDetailed(serializeSaveState(seaGame));
  check(G, "存檔往返：新區委託／海玻璃／異變／錨點／碼頭位置重載不變、v2",
    reopened.ok && reopened.game.version === 2 &&
      reopened.game.questsDone.includes("sq-sea2") &&
      reopened.game.collected.length === 6 &&
      reopened.game.anomaliesDone.includes("anom-sea-shell") &&
      reopened.game.patrolMemories.includes("anchor-seaside") &&
      reopened.game.pos.x === 19 && reopened.game.pos.z === 151,
    reopened.ok ? JSON.stringify(reopened.game.pos) : "試開失敗");
  const oldOpened = tryOpenSaveTextDetailed(
    serializeSaveState({ ...newGame("舊檔貓", "patrol"), questsDone: laneDone }),
  );
  check(G, "舊存檔讀入：冇新區進度自動補空、閘門已開可入新區",
    oldOpened.ok && seasideOpen(oldOpened.game.questsDone) &&
      seasideProgress(oldOpened.game.questsDone, oldOpened.game.collected).mainDone === 0);
  // 指引：主線全破＋夜市連鎖完＋新區未做 → 指新區；未開閘唔指新區
  const clearedAll = Object.fromEntries(LOCATIONS.map((l) => [l.id, "truth"])) as Record<string, "truth">;
  const guideGame = {
    ...newGame("指引貓", "patrol"),
    prologueSeen: true,
    cleared: clearedAll,
    questsDone: [...laneDone, "sq-nmarket1", "sq-nmarket2", "sq-nmarket3"],
    market: { buff: null, bought: NIGHT_MARKET_STALLS.map((s) => s.id), stamps: 4, visits: {} },
    noteFragments: NOTE_FRAGMENTS.map((n) => n.id),
    mainlineB: [
      "mb1-accepted", "mb1-lost-key", "mb1-echo-voice", "mb1-returned",
      "mb2-accepted", "mb2-ticket", "mb2-announcement", "mb2-witness", "mb2-named",
      "mb3-accepted", "mb3-echo-arch", "mb3-echo-alley", "mb3-echo-terminus", "mb3-announced",
      "mb4-accepted", "mb4-taste", "mb4-lantern", "mb4-ticket-stub", "mb4-boarded",
      "mb5-accepted", "mb5-truth-object", "mb5-truth-voice", "mb5-truth-sea", "mb5-recorded",
      "mb6-accepted", "mb6-street-1", "mb6-street-2", "mb6-market-1", "mb6-market-2", "mb6-sea-1", "mb6-sea-2", "mb6-posted",
    ],
    firstCaseSlice: {
      spots: FIRST_CASE_SLICE.spots.map((s) => s.id),
      spirit: FIRST_CASE_SLICE.spirit.map((s) => s.id),
      choice: "guard-taboo" as const,
    },
  };
  const seaStep = deriveNextStep(guideGame);
  check(G, "而家下一步：夜市做完指入海邊夜話第一段（新區類別）",
    seaStep?.category === "新區" && seaStep.sourceId === "seaside:sq-sea1",
    seaStep ? `${seaStep.category}:${seaStep.sourceId}` : "null");
  const lockedStep = deriveNextStep({ ...guideGame, questsDone: [] });
  check(G, "而家下一步：霧簾未散唔指向新區目標",
    lockedStep?.category !== "新區",
    lockedStep ? `${lockedStep.category}:${lockedStep.sourceId}` : "null");
  const doneStep = deriveNextStep({
    ...guideGame,
    questsDone: [...guideGame.questsDone, ...SEASIDE_MAIN_CHAIN, ...SEASIDE_TIDE_CHAIN, ...SEASIDE_OPTIONAL_QUESTS],
    collected: glass.map((c) => c.id),
  });
  check(G, "而家下一步：新區全部完成唔虛構新區目標",
    doneStep?.category !== "新區",
    doneStep ? `${doneStep.category}:${doneStep.sourceId}` : "null");
  // Source 接駁：場景建造、動態閘門、貓道、任務卡、標記過濾
  const worldSrc = readFileSync(new URL("../client/src/game/World3D.tsx", import.meta.url), "utf8");
  const sceneSrc = readFileSync(new URL("../client/src/game/seasideScene.ts", import.meta.url), "utf8");
  const appSrc = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  check(G, "3D 接駁：buildSeasideScene＋動態閘門清快取＋望海貓道＋分區顯示",
    worldSrc.includes("buildSeasideScene({") &&
      worldSrc.includes("syncGateColliders") &&
      worldSrc.includes("navCache.clear()") &&
      worldSrc.includes("{ x: -9.5, z0: 160, z1: 140, h: 2.6 }") &&
      sceneSrc.includes("playerZ() > 52") &&
      sceneSrc.includes("gateColliders.push(gateBox)"));
  check(G, "場景內容：長廊／海面小艇／碼頭／店舖／燈塔光束／潮鐘齊全",
    ["海邊夜話", "小艇碼頭", "海邊士多", "燈塔", "潮鐘", "beamPivot"].every(
      (w) => sceneSrc.includes(w),
    ));
  check(G, "App 接駁：SeasideCard＋霧簾標記＋海玻璃文案＋異變錨點過濾＋貼紙",
    appSrc.includes("<SeasideCard") &&
      appSrc.includes("seaside:gate") &&
      appSrc.includes("SEASIDE_GLASS_DONE_TEXT") &&
      appSrc.includes('a.id !== "anchor-seaside" || marketOpen') &&
      appSrc.includes("seasideSticker(game.questsDone, marketOpen)"));
  check(G, "版本 v0.14.0 更新日誌寫明新區、解鎖、Sync 同舊版警告、存檔 v2",
    (() => { const e = CHANGELOG.find((x) => x.version === "v0.14.0");
      return !!e && e.added.join().includes("海邊夜話") && e.added.join().includes("潮鐘") &&
        e.knownIssues.join().includes("Sync") && e.knownIssues.join().includes("舊版") &&
        e.saveCompat.includes("v2"); })());
}

// ============================================================
// v0.15.0 主線真相篇：主線 B 第五章「邊個喺度等」
// ============================================================
{
  const G = "主線 B 第五章真相篇";
  const ch4Done = (ch2: string, ch3: string, ch4: string) => [
    "mb1-accepted", "mb1-lost-key", "mb1-echo-voice", "mb1-returned",
    "mb2-accepted", "mb2-ticket", "mb2-announcement", "mb2-witness", ch2,
    "mb3-accepted", "mb3-echo-arch", "mb3-echo-alley", "mb3-echo-terminus", ch3,
    "mb4-accepted", "mb4-taste", "mb4-lantern", "mb4-ticket-stub", ch4,
  ];
  const baseA = ch4Done("mb2-named", "mb3-announced", "mb4-boarded");
  const baseB = ch4Done("mb2-unnamed", "mb3-waited", "mb4-stayed");
  check(G, "第四章未完成鎖住、完成即第五章可接（currentChapter=5）",
    mainlineBCh5Progress(baseA.slice(0, -1), true).state === "locked" &&
      mainlineBCh5Progress(baseA, true).state === "available" &&
      mainlineBCh5Progress(baseB, true).state === "available" &&
      mainlineBCurrentChapter(baseA) === 5);
  check(G, "冇第四章結尾嘅 mb5 事實成組清走，唔幫玩家作選擇",
    normalizeMainlineBFacts([...baseA.slice(0, -1), "mb5-accepted", "mb5-truth-sea", "mb5-recorded"])
      .every((f) => !f.startsWith("mb5-")) &&
      !applyMainlineBFact(baseA.slice(0, -1), "mb5-recorded").added);
  check(G, "延後唔懲罰：deferred 之後照接、導航指招領板",
    mainlineBCh5Progress([...baseA, "mb5-deferred"], true).state === "deferred" &&
      mainlineBCh5NextTarget([...baseA, "mb5-deferred"], true, { x: 0, z: 0 })?.id === "board" &&
      mainlineBCh5NextStepText([...baseA, "mb5-deferred"], true).includes("隨時"));
  const fragFacts = MAINLINE_B_CH5.fragments.map((f) => f.fact);
  const orders = [fragFacts, [...fragFacts].reverse(), [fragFacts[1]!, fragFacts[2]!, fragFacts[0]!]];
  check(G, "三塊碎片不分先後：任何次序都去到 ready-to-decide",
    orders.every((order) => {
      let facts: string[] = [...baseA, "mb5-accepted"];
      for (const fact of order) {
        const applied = applyMainlineBFact(facts, fact);
        if (!applied.added) return false;
        facts = applied.facts;
      }
      return mainlineBCh5Progress(facts, true).state === "ready-to-decide";
    }));
  check(G, "碎片座標：物喺舊街、聲喺牌坊、海喺海邊燈塔範圍",
    MAINLINE_B_CH5.fragments.length === 3 &&
      MAINLINE_B_CH5.fragments[0]!.z < 0 &&
      MAINLINE_B_CH5.fragments[1]!.z === 64 &&
      MAINLINE_B_CH5.fragments[2]!.z >= 114 && MAINLINE_B_CH5.fragments[2]!.z <= 178);
  const progA = mainlineBCh5Progress([...baseA, "mb5-accepted"], true);
  const progB = mainlineBCh5Progress([...baseB, "mb5-accepted"], true);
  check(G, "逐塊回應之前選擇：兩條線文案唔同（物→二章、聲→三章、海→四章）",
    MAINLINE_B_CH5.fragments.every((fragment) =>
      mainlineBCh5FragmentLine(fragment, progA) !==
        mainlineBCh5FragmentLine(fragment, progB) &&
      mainlineBCh5FragmentLine(fragment, progA).length > 10));
  check(G, "真相文本齊全：講明三部分同一晚、唔鎖結局",
    MAINLINE_B_CH5.truthText.includes("拆開") &&
      MAINLINE_B_CH5.truthText.includes("唔使而家決定"));
  check(G, "二選一獎勵等值（寫入檔案定留喺板底唔鎖結局）",
    MAINLINE_B_CH5.rewards.recorded.xp + MAINLINE_B_CH5.rewards.recorded.coins ===
      MAINLINE_B_CH5.rewards.kept.xp + MAINLINE_B_CH5.rewards.kept.coins);
  const ready = [...baseA, "mb5-accepted", ...fragFacts];
  const recorded = applyMainlineBFact(ready, "mb5-recorded");
  const kept = applyMainlineBFact([...baseB, "mb5-accepted", ...fragFacts], "mb5-kept");
  check(G, "兩邊結尾都完成、完成後接第六章招領板、指引講明唔鎖結局",
    recorded.added && kept.added &&
      mainlineBCh5Progress(recorded.facts, true).ending === "recorded" &&
      mainlineBCh5Progress(kept.facts, true).ending === "kept" &&
      mainlineBCh5NextTarget(recorded.facts, true, { x: 0, z: 0 })?.id === "board" &&
      mainlineBNextTarget(recorded.facts, true, { x: 0, z: 0 })?.id === "board" &&
      mainlineBCh5NextStepText(recorded.facts, true).includes("三線並行") &&
      mainlineBCh5NextStepText(recorded.facts, true).includes("唔鎖結局") &&
      mainlineBCh5NextStepText(kept.facts, true).includes("唔鎖結局"));
  check(G, "揀完唔准覆寫另一邊、獎勵唔重派（兩邊都擋）",
    !applyMainlineBFact(recorded.facts, "mb5-kept").added &&
      !applyMainlineBFact(kept.facts, "mb5-recorded").added &&
      !applyMainlineBFact(recorded.facts, "mb5-recorded").added &&
      !applyMainlineBFact(ready, fragFacts[0]!).added);
  check(G, "壞檔兩邊同時成立保留寫入檔案；結尾必然碎片齊",
    mainlineBCh5Progress([...ready, "mb5-recorded", "mb5-kept"], true).ending === "recorded" &&
      mainlineBCh5Progress([...baseA, "mb5-kept"], true).fragmentsDone === 3);
  check(G, "導航：進行中指最近碎片、齊晒指招領板",
    mainlineBCh5NextTarget([...baseA, "mb5-accepted"], true, { x: -6, z: -10 })?.id === "truth-object" &&
      mainlineBCh5NextTarget(ready, true, { x: 0, z: 170 })?.id === "board" &&
      mainlineBNextStepText(ready, true).includes("完整真相"));
  // 舊存檔（第四章完成、冇 mb5）讀入即刻接到第五章；mb5 進度往返不變
  const clearedAll5 = Object.fromEntries(LOCATIONS.map((l) => [l.id, "truth"])) as Record<string, "truth">;
  const oldGame = {
    ...newGame("真相貓", "patrol"),
    prologueSeen: true,
    cleared: clearedAll5,
    questsDone: ["sq-lane1", "sq-lane2", "sq-lane3", "sq-nmarket1", "sq-nmarket2", "sq-nmarket3"],
    market: { buff: null, bought: NIGHT_MARKET_STALLS.map((s) => s.id), stamps: 4, visits: {} },
    noteFragments: NOTE_FRAGMENTS.map((n) => n.id),
    mainlineB: baseB,
    firstCaseSlice: {
      spots: FIRST_CASE_SLICE.spots.map((s) => s.id),
      spirit: FIRST_CASE_SLICE.spirit.map((s) => s.id),
      choice: "guard-taboo" as const,
    },
  };
  const oldOpened = tryOpenSaveTextDetailed(serializeSaveState(oldGame));
  check(G, "舊存檔讀入：第四章完成即第五章可接、格式 v2",
    oldOpened.ok && oldOpened.game.version === 2 &&
      mainlineBCh5Progress(oldOpened.game.mainlineB, true).state === "available");
  const midOpened = tryOpenSaveTextDetailed(
    serializeSaveState({ ...oldGame, mainlineB: [...baseB, "mb5-accepted", "mb5-truth-sea"] }),
  );
  check(G, "存檔往返：第五章中途進度重載不變（碎片 1/3）",
    midOpened.ok &&
      mainlineBCh5Progress(midOpened.game.mainlineB, true).fragmentsDone === 1 &&
      mainlineBCh5Progress(midOpened.game.mainlineB, true).state === "in-progress");
  const guideStep = deriveNextStep(oldGame);
  check(G, "而家下一步：第四章完成指第五章真相篇（主線類別）",
    guideStep?.category === "主線" && guideStep.sourceId === "mainline-b" &&
      guideStep.text.includes("真相篇"),
    guideStep ? `${guideStep.category}:${guideStep.sourceId}:${guideStep.text}` : "null");
  const decideStep = deriveNextStep({ ...oldGame, mainlineB: [...baseB, "mb5-accepted", ...fragFacts] });
  check(G, "而家下一步：碎片齊晒抉擇優先、中性唔推薦任何一邊",
    decideStep?.category === "抉擇" && decideStep.sourceId === "mb5-decide" &&
      !decideStep.text.includes("檔案") && !decideStep.text.includes("板底"),
    decideStep ? `${decideStep.category}:${decideStep.sourceId}` : "null");
  const doneStep5 = deriveNextStep({ ...oldGame, mainlineB: kept.facts });
  check(G, "而家下一步：真相篇完成唔再指第五章",
    doneStep5?.sourceId !== "mb5-decide" && !(doneStep5?.text.includes("真相碎片") ?? false),
    doneStep5 ? `${doneStep5.category}:${doneStep5.sourceId}` : "null");
  const appSrc5 = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const cardSrc5 = readFileSync(new URL("../client/src/MainlineBCard.tsx", import.meta.url), "utf8");
  check(G, "App／任務卡接駁：碎片標記＋互動＋二選一＋貼紙＋五章卡",
    appSrc5.includes("mainlineb:truth-") &&
      appSrc5.includes("mainlineBBoardDialog") &&
      appSrc5.includes('id: "mainlineb-truth"') &&
      cardSrc5.includes("MAINLINE_B_CH5") &&
      cardSrc5.includes("accept5"));
  check(G, "版本 v0.15.0 更新日誌寫明真相篇、唔鎖結局、Sync 同舊版警告、存檔 v2",
    (() => { const e = CHANGELOG.find((x) => x.version === "v0.15.0");
      return !!e && e.added.join().includes("真相篇") && e.added.join().includes("唔鎖結局") &&
        e.knownIssues.join().includes("Sync") && e.knownIssues.join().includes("舊版") &&
        e.saveCompat.includes("v2"); })());
}

// ============================================================
// v0.16.0 夜巡打法 · 燈火配裝（戰鬥成長方向 B 第一期）
// ============================================================
{
  const G = "夜巡打法燈火配裝";
  const loc = LOCATIONS[0]!;
  check(G, "四種打法齊全、好處代價共鳴講法逐項有字",
    STANCES.length === 4 &&
      STANCES.map((x) => x.id).join() === "balanced,lamp,shadow,crowd" &&
      STANCES.every((x) => x.benefit.length > 5 && x.cost.length > 5 && x.resonanceHint.length > 3));
  check(G, "均衡打法零修正（舊玩法原封不動）",
    [0, 20, 65, 90].every((e) => [true, false].every((lamp) => {
      const m = stanceMods("balanced", e, lamp, true);
      return m.investigateChance === 0 && m.investigateTruth === 0 && m.sootheChance === 0 &&
        m.attack === 0 && m.counter === 0 && m.exposureDelta === 0;
    })) &&
    exposureMods(20, true, "balanced").investigateChance === exposureMods(20, true).investigateChance);
  const lampOn = stanceMods("lamp", 20, true);
  const lampOff = stanceMods("lamp", 20, false);
  check(G, "提燈查案：開燈查攻加成、安撫代價、暴露升得快；熄燈調查受罰",
    lampOn.investigateChance === 6 && lampOn.investigateTruth === 4 && lampOn.attack === 2 &&
      lampOn.sootheChance === -5 && lampOn.exposureDelta === 3 &&
      lampOff.investigateChance === -4 && lampOff.attack === 0 && lampOff.exposureDelta === 0);
  const shadowOff = stanceMods("shadow", 20, false);
  const shadowOn = stanceMods("shadow", 20, true);
  check(G, "熄燈潛行：熄燈安撫穩反擊輕暴露跌得快、攻擊代價、開燈調查受罰",
    shadowOff.sootheChance === 8 && shadowOff.counter === -1 && shadowOff.exposureDelta === -4 &&
      shadowOff.attack === -3 && shadowOn.investigateChance === -4 && shadowOn.sootheChance === 0);
  const crowdHigh = stanceMods("crowd", 65, true);
  const crowdLow = stanceMods("crowd", 20, true);
  check(G, "眾目借勢：暴露級攻查加成但反擊安撫代價；隱蔽級唔罰攻查（v0.19 審計調整）",
    crowdHigh.attack === 4 && crowdHigh.investigateTruth === 6 && crowdHigh.investigateChance === 4 &&
      crowdHigh.counter === 1 && crowdHigh.sootheChance === -8 && crowdHigh.exposureDelta === 3 &&
      crowdLow.attack === 0 && crowdLow.investigateTruth === 0 && crowdLow.counter === 0 &&
      crowdLow.exposureDelta === 3);
  check(G, "共鳴加成逐打法（提燈查／潛行安撫／眾目攻查）",
    stanceMods("lamp", 20, true, true).investigateChance === 9 &&
      stanceMods("lamp", 20, true, true).investigateTruth === 6 &&
      stanceMods("shadow", 20, false, true).sootheChance === 12 &&
      stanceMods("crowd", 90, true, true).attack === 6 &&
      stanceMods("crowd", 90, true, true).investigateTruth === 9 &&
      stanceMods("crowd", 20, true, true).attack === 0);
  const slotsWith = (id: string) => ({ ...emptyEquippedSlots(), [EQUIP_SLOT[id]!]: id });
  check(G, "共鳴判定：指定裝備或者天賦任一成立、均衡永遠冇共鳴、錯裝唔共鳴",
    stanceResonance("lamp", slotsWith("torch"), []) &&
      stanceResonance("lamp", emptyEquippedSlots(), ["t-clue-nose"]) &&
      stanceResonance("shadow", slotsWith("amulet"), []) &&
      stanceResonance("shadow", emptyEquippedSlots(), ["t-cover-hand"]) &&
      stanceResonance("crowd", slotsWith("postcard"), []) &&
      stanceResonance("crowd", emptyEquippedSlots(), ["t-tip-off"]) &&
      !stanceResonance("lamp", slotsWith("amulet"), ["t-cover-hand"]) &&
      !stanceResonance("balanced", slotsWith("torch"), ["t-clue-nose"]));
  // 成功率／反擊預告跟打法變（顯示同結算同一條式）
  const base = newGame("打法貓", "patrol");
  const lampGame = { ...base, stance: "lamp" as const };
  const shadowGame = { ...base, stance: "shadow" as const };
  const crowdGame = { ...base, stance: "crowd" as const };
  check(G, "調查成功率跟打法：提燈開燈高過均衡、熄燈低過均衡",
    investigateChance(lampGame, { knowledge: 0 }, { exposure: 20, lampOn: true }) ===
      investigateChance(base, { knowledge: 0 }, { exposure: 20, lampOn: true }) + 6 &&
    investigateChance(lampGame, { knowledge: 0 }, { exposure: 20, lampOn: false }) ===
      investigateChance(base, { knowledge: 0 }, { exposure: 20, lampOn: false }) - 4);
  const sootheBattle = { truth: 0, revealed: false, guardTurns: 0, loc, exposure: 20, lampOn: false };
  check(G, "安撫成功率跟打法：熄燈潛行熄燈 +8、提燈 −5",
    sootheChance(shadowGame, { knowledge: 0 }, sootheBattle) ===
      sootheChance(base, { knowledge: 0 }, sootheBattle) + 8 &&
    sootheChance(lampGame, { knowledge: 0 }, sootheBattle) ===
      sootheChance(base, { knowledge: 0 }, sootheBattle) - 5);
  const rangeOf = (game: typeof base, exposure: number, lampOn: boolean) =>
    counterRange(game,
      { loc: LOCATIONS[5]!, turn: 1, phase2: false, firstCase: false, alertCooldownUntil: 0, exposure, lampOn },
      { band: "mid", cover: "none", dist: 5 }, "attack").normal[0];
  check(G, "反擊預告跟打法：潛行熄燈 −1、眾目暴露級 +1",
    rangeOf(shadowGame, 20, false) === rangeOf(base, 20, false) - 1 &&
    rangeOf(crowdGame, 65, true) === rangeOf(base, 65, true) + 1 &&
    rangeOf(crowdGame, 20, true) === rangeOf(base, 20, true));
  // 暴露升降速度跟打法
  const mkBattle = (exposure: number, lampOn: boolean) => ({
    loc, turn: 1, exposure, lampOn, exposurePeak: exposure,
    resentment: 50, log: [] as string[],
  }) as unknown as Battle;
  const bLamp = mkBattle(20, true); applyExposure(bLamp, "attack", false, "lamp");
  const bShadow = mkBattle(50, false); applyExposure(bShadow, "soothe", false, "shadow");
  const bCrowd = mkBattle(20, true); applyExposure(bCrowd, "investigate", false, "crowd");
  const bBalanced = mkBattle(20, true); applyExposure(bBalanced, "attack", false);
  check(G, "暴露升降跟打法（提燈 +19、潛行熄燈安撫 −8、眾目調查 +13、均衡照舊 +16）",
    bLamp.exposure === 39 && bShadow.exposure === 42 &&
      bCrowd.exposure === 33 && bBalanced.exposure === 36,
    `${bLamp.exposure}/${bShadow.exposure}/${bCrowd.exposure}/${bBalanced.exposure}`);
  check(G, "打法狀態文字講明加減（戰鬥芯片同結算一致）",
    stanceStatusText("lamp", 20, true).includes("提燈查案") &&
      stanceStatusText("lamp", 20, true).includes("調查+6%") &&
      stanceStatusText("shadow", 20, false, true).includes("共鳴") &&
      stanceStatusText("balanced", 20, true) === "◐ 均衡夜巡" &&
      stanceById("crowd").name === "眾目借勢");
  // 存檔：舊檔預設均衡、揀咗往返保留、未知值返均衡
  const oldSave = { ...newGame("舊檔貓", "medium") } as Record<string, unknown>;
  delete oldSave.stance;
  const oldOpened = tryOpenSaveTextDetailed(JSON.stringify(oldSave));
  const pickedOpened = tryOpenSaveTextDetailed(
    serializeSaveState({ ...newGame("潛行貓", "medium"), stance: "shadow" }));
  const badOpened = tryOpenSaveTextDetailed(
    JSON.stringify({ ...newGame("壞檔貓", "medium"), stance: "berserk" }));
  check(G, "存檔：舊檔預設均衡、打法往返保留、未知打法返均衡、格式 v2",
    oldOpened.ok && oldOpened.game.stance === "balanced" && oldOpened.game.version === 2 &&
      pickedOpened.ok && pickedOpened.game.stance === "shadow" &&
      badOpened.ok && badOpened.game.stance === "balanced" &&
      normalizeStance(undefined) === "balanced" && normalizeStance("crowd") === "crowd");
  const appSrcStance = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const cardSrcStance = readFileSync(new URL("../client/src/StanceCard.tsx", import.meta.url), "utf8");
  const stanceSrc = readFileSync(new URL("../client/src/game/stance.ts", import.meta.url), "utf8");
  check(G, "App／卡接駁：成長頁打法卡＋戰鬥結算＋暴露條狀態＋純邏輯模組",
    appSrcStance.includes("<StanceCard") &&
      readFileSync(new URL("../client/src/game/battleCore.ts", import.meta.url), "utf8").includes("techniqueExposureDelta") &&
      appSrcStance.includes("stanceStatusText(game.stance") &&
      cardSrcStance.includes("aria-pressed") &&
      !/from "react"|from "three"|window\.|document\./.test(stanceSrc));
  check(G, "版本 v0.16.0 更新日誌寫明打法、共鳴、Sync 同舊版警告、存檔 v2",
    (() => { const e = CHANGELOG.find((x) => x.version === "v0.16.0");
      return !!e && e.added.join().includes("夜巡打法") && e.added.join().includes("共鳴") &&
        e.knownIssues.join().includes("Sync") && e.knownIssues.join().includes("舊版") &&
        e.saveCompat.includes("v2"); })());
}

// ============================================================
// v0.16.1 戰鬥結算核心 + 打法模擬（抽純函數、固定種子）
// ============================================================
{
  const G = "戰鬥結算核心打法模擬";
  const game = { ...newGame("模擬貓", "patrol"), level: 10, stance: "lamp" as const };
  const stats = derivedStats(game);
  const loc = LOCATIONS[1]!;
  const createdA = createBattle(game, stats, loc, { rng: makeRng(42) });
  const createdB = createBattle(game, stats, loc, { rng: makeRng(42) });
  check(G, "createBattle 固定種子可重現、打法入開戰記錄、副作用以回傳值交 App",
    createdA.battle.resentment === createdB.battle.resentment &&
      createdA.battle.truth === createdB.battle.truth &&
      createdA.battle.log.join() === createdB.battle.log.join() &&
      createdA.battle.log.join().includes("提燈查案") &&
      Array.isArray(createdA.delayedIds) && createdA.consumedTeaBuff === false);
  const before = createdA.battle;
  const beforeTruth = before.truth;
  const beforeFocus = before.focus;
  const beforeLogLen = before.log.length;
  const actA = resolveBattleAction(game, stats, before, "investigate",
    { band: "mid", cover: "none", dist: 5.8 }, undefined, makeRng(7));
  const actB = resolveBattleAction(game, stats, before, "investigate",
    { band: "mid", cover: "none", dist: 5.8 }, undefined, makeRng(7));
  check(G, "resolveBattleAction 固定種子可重現、唔改輸入 battle",
    actA.battle.truth === actB.battle.truth && actA.battle.focus === actB.battle.focus &&
      actA.battle.log.join() === actB.battle.log.join() &&
      before.truth === beforeTruth && before.focus === beforeFocus && before.log.length === beforeLogLen);
  const rejected = resolveBattleAction(game, stats, { ...before, focus: 0 }, "investigate",
    { band: "mid", cover: "none", dist: 5.8 }, undefined, makeRng(7));
  check(G, "出唔到招回傳 rejected + 原因入 log（唔靜靜雞冇反應）",
    rejected.status === "rejected" && (rejected.rejectedMessage ?? "").includes("專注唔夠") &&
      rejected.battle.log.join().includes("專注唔夠"));
  const strikeA = resolveEnemyStrike(game, stats, actA.battle,
    { band: "mid", cover: "none", dist: 5.8 }, makeRng(9));
  const strikeB = resolveEnemyStrike(game, stats, actA.battle,
    { band: "mid", cover: "none", dist: 5.8 }, makeRng(9));
  check(G, "resolveEnemyStrike 固定種子可重現、意圖推進",
    strikeA.battle.courageLeft === strikeB.battle.courageLeft &&
      strikeA.battle.enemyIntent === strikeB.battle.enemyIntent &&
      strikeA.battle.lastKind === null);
  const lampOff = toggleBattleLamp(before);
  check(G, "toggleBattleLamp 純函數開熄燈 + log 講明代價",
    lampOff.lampOn === !before.lampOn && lampOff.log.join().includes("熄咗燈火") &&
      before.lampOn === true);
  const finA = finishBattleCore(game, stats, { ...before, truth: 100, deductionsCorrect: 3 }, "truth", makeRng(11));
  const finB = finishBattleCore(game, stats, { ...before, truth: 100, deductionsCorrect: 3 }, "truth", makeRng(11));
  check(G, "finishBattleCore 固定種子獎勵掉落可重現、結案寫入回傳 game",
    finA.xpGain === finB.xpGain && finA.coinGain === finB.coinGain &&
      finA.drops.map((d) => d.id).join() === finB.drops.map((d) => d.id).join() &&
      finA.game.battles === game.battles + 1 && finA.battle.over === "truth" && finA.xpGain > 0);
  check(G, "ATB period／pushback 同 App 同一把尺",
    battlePlayerPeriod(game, before) === 2.85 &&
      battlePlayerPeriod({ ...game, classId: "medium" }, before) === 3.1 &&
      battlePlayerPeriod(game, { ...before, quick: true }) === 1.7 &&
      battleEnemyPeriod({ ...before, enemyIntent: "burst" }) > battleEnemyPeriod(before) &&
      battleActionPushback(game, "attack") === 12 &&
      battleActionPushback(game, "special") === 25 &&
      battleActionPushback(game, "night-rule") === 0 &&
      battleActionPushback(game, "investigate") === 5);
  const coreSrc = readFileSync(new URL("../client/src/game/battleCore.ts", import.meta.url), "utf8");
  const appSrcCore = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const simSrc = readFileSync(new URL("./simulate-stances.ts", import.meta.url), "utf8");
  check(G, "核心純邏輯零 React/DOM/setState/直接 Math.random、App 用 wrapper、模擬用同一核心",
    !/from "react"|from "three"|window\.|document\.|setBattle\(|setGame\(|setLock\(|Math\.random\(\)/.test(coreSrc) &&
      appSrcCore.includes("resolveBattleAction(game, stats, battle, kind") &&
      appSrcCore.includes("createBattle(game, stats, locIn") &&
      appSrcCore.includes("finishBattleCore(game, stats, b, outcome)") &&
      simSrc.includes("createBattle") && simSrc.includes("resolveBattleAction") &&
      simSrc.includes("finishBattleCore") && simSrc.includes("seedFor"));
  check(G, "模擬矩陣同判死線寫死喺腳本（4×4×6、score 公式、獨佔最佳門檻）",
    simSrc.includes("4 打法 × 4 流派 × 6") &&
      simSrc.includes("100 * (agg.truth / agg.n)") &&
      simSrc.includes("enemySoleCounts") &&
      simSrc.includes("REASONING_ACCURACY = 0.8"));
  check(G, "版本 v0.16.1 更新日誌寫明模擬結果、數值不變、Sync、存檔 v2",
    (() => { const e = CHANGELOG.find((x) => x.version === "v0.16.1");
      return !!e && e.adjusted.join().includes("96,000") &&
        e.fixed.join().includes("數值") &&
        e.knownIssues.join().includes("Sync") &&
        e.saveCompat.includes("v2"); })());
}

// ============================================================
// v0.17.0 潮汐岔路（退潮礁石路 × 漲潮貓道高路）
// ============================================================
{
  const G = "潮汐岔路";
  // 週期四階段 + 邊界 + 負數／大數正規化
  check(G, "120 秒週期四階段（退潮 50／轉潮 10／漲潮 50／轉潮 10）",
    TIDE_CYCLE_SECS === 120 &&
      tideAt(0).phase === "low" && tideAt(49.9).phase === "low" &&
      tideAt(50).phase === "rising" && tideAt(59.9).phase === "rising" &&
      tideAt(60).phase === "high" && tideAt(109.9).phase === "high" &&
      tideAt(110).phase === "falling" && tideAt(119.9).phase === "falling" &&
      tideAt(120).phase === "low" && tideAt(-1).phase === "falling" &&
      tideAt(120 * 10000 + 70).phase === "high");
  check(G, "兩路開關：退潮低路、漲潮高路、轉潮兩路都開（唔使等、唔截斷）",
    tideAt(10).lowRouteOpen && !tideAt(10).highRouteOpen &&
      !tideAt(80).lowRouteOpen && tideAt(80).highRouteOpen &&
      tideAt(55).lowRouteOpen && tideAt(55).highRouteOpen &&
      tideAt(115).lowRouteOpen && tideAt(115).highRouteOpen &&
      tideRouteOpen("low", tideAt(10)) && tideRouteOpen("high", tideAt(80)));
  check(G, "芯片文字講明邊條路開 + 倒數，形狀唔靠顏色",
    tideAt(10).chipText.includes("退潮") && tideAt(10).chipText.includes("礁石路") &&
      tideAt(80).chipText.includes("漲潮") && tideAt(80).chipText.includes("貓道") &&
      tideAt(55).chipText.includes("兩路都開") &&
      tideAt(10).secsLeft === 40 && tideAt(80).secsLeft === 30);
  // 潮痕兩路各三、任集三個、溝埋都得、全集判定
  const lowIds = TIDE_MARKS.filter((m) => m.route === "low").map((m) => m.id);
  const highIds = TIDE_MARKS.filter((m) => m.route === "high").map((m) => m.id);
  check(G, "潮痕兩路各三個，任集三個完成（低路／高路／溝埋都得）",
    lowIds.length === 3 && highIds.length === 3 && TIDE_MARKS_NEED === 3 &&
      tideProgress(lowIds).forkDone && tideProgress(highIds).forkDone &&
      tideProgress([lowIds[0]!, highIds[0]!, lowIds[1]!]).forkDone &&
      !tideProgress([lowIds[0]!, highIds[0]!]).forkDone &&
      tideProgress([...lowIds, ...highIds]).allMarks &&
      tideProgress(lowIds).mainRoute === "low" &&
      tideProgress(highIds).mainRoute === "high" &&
      tideProgress([lowIds[0]!, highIds[0]!]).mainRoute === "mixed" &&
      tideProgress([]).mainRoute === null);
  check(G, "潮痕座標：低路東欄外礁石路、高路貓道上面、收集點對齊",
    TIDE_MARKS.every((m) => {
      const c = COLLECTIBLES.find((x) => x.id === m.id);
      return c?.questId === "sq-tide2" && c.x === m.x && c.z === m.z &&
        m.z >= SEASIDE_ZONE.minZ && m.z <= SEASIDE_ZONE.maxZ &&
        (m.route === "low" ? inReefPath(m.x, m.z) : m.x === SEASIDE_ZONE.catwalk.x);
    }) && contentIdIssues(new Set(LOCATIONS.map((l) => l.id))).length === 0);
  // 委託鏈前置 + 終段等值 + 全集獎勵
  const tideQuests = SEASIDE_TIDE_CHAIN.map((id) => SIDE_QUESTS.find((q) => q.id === id));
  check(G, "岔路三段前置鏈（海邊一 → 石碑 → 潮痕 → 記路）+ 終段等值唔鎖結局",
    tideQuests[0]?.requiresQuestId === "sq-sea1" &&
      tideQuests[1]?.requiresQuestId === "sq-tide1" &&
      tideQuests[1]?.collectNeed === 3 &&
      tideQuests[2]?.requiresQuestId === "sq-tide2" &&
      tideQuests[2]!.choices.length === 2 &&
      tideQuests[2]!.choices[0]!.xp + tideQuests[2]!.choices[0]!.coins ===
        tideQuests[2]!.choices[1]!.xp + tideQuests[2]!.choices[1]!.coins &&
      TIDE_ALL_MARKS_REWARD.xp > 0 && TIDE_ALL_MARKS_REWARD.coins > 0);
  // 進度推導 + 下一步 + 指引優先序
  const laneDone = ["sq-lane1", "sq-lane2", "sq-lane3"];
  const seaDone = [...laneDone, ...SEASIDE_MAIN_CHAIN];
  check(G, "進度推導：未傾婆婆岔路未解鎖、傾完出石碑、潮痕計數",
    seasideProgress(laneDone, []).nextTideQuestId === null &&
      seasideProgress([...laneDone, "sq-sea1"], []).nextTideQuestId === "sq-tide1" &&
      seasideProgress([...seaDone, "sq-tide1"], lowIds).tideMarks === 3 &&
      seasideProgress([...seaDone, ...SEASIDE_TIDE_CHAIN], [...lowIds, ...highIds]).tideDone === 3 &&
      seasideTideNextStepText([...seaDone, "sq-tide1"], [lowIds[0]!]).includes("1/3"));
  const tideStepGame = {
    ...newGame("潮汐貓", "patrol"),
    cleared: Object.fromEntries(LOCATIONS.map((l) => [l.id, "truth"])),
    questsDone: [...seaDone, "sq-nmarket1", "sq-nmarket2", "sq-nmarket3"],
    market: { buff: null, bought: NIGHT_MARKET_STALLS.map((s) => s.id), stamps: 4, visits: {} },
    noteFragments: NOTE_FRAGMENTS.map((n) => n.id),
    mainlineB: [
      "mb1-accepted", "mb1-lost-key", "mb1-echo-voice", "mb1-returned",
      "mb2-accepted", "mb2-ticket", "mb2-announcement", "mb2-witness", "mb2-named",
      "mb3-accepted", "mb3-echo-arch", "mb3-echo-alley", "mb3-echo-terminus", "mb3-announced",
      "mb4-accepted", "mb4-taste", "mb4-lantern", "mb4-ticket-stub", "mb4-boarded",
      "mb5-accepted", "mb5-truth-object", "mb5-truth-voice", "mb5-truth-sea", "mb5-recorded",
      "mb6-accepted", "mb6-street-1", "mb6-street-2", "mb6-market-1", "mb6-market-2", "mb6-sea-1", "mb6-sea-2", "mb6-posted",
    ],
  };
  const tideStep = deriveNextStep(tideStepGame as never);
  check(G, "而家下一步：主鏈完成指岔路（支線可選加分、唔係主線必做）、岔路完成先指街坊委託",
    tideStep?.category === "支線" && tideStep.sourceId === "seaside-tide:sq-tide1" &&
      tideStep.text.includes("可選加分") && tideStep.text.includes("唔係主線必做") &&
      deriveNextStep({ ...tideStepGame, questsDone: [...tideStepGame.questsDone, ...SEASIDE_TIDE_CHAIN] } as never)
        ?.sourceId.startsWith("seaside-optional:") === true);
  // 漲潮礁石路減速唔封路 + 執唔到講明另一條路
  check(G, "漲潮礁石路減速唔封路（倍率 0–1）、執唔到講明行另一條路唔使等",
    REEF_HIGH_TIDE_SPEED > 0 && REEF_HIGH_TIDE_SPEED < 1 &&
      inReefPath(13.2, 150) && !inReefPath(0, 150) && !inReefPath(13.2, 100) &&
      tideMarkBlockedText(TIDE_MARKS[0]!, tideAt(80)).includes("唔使企喺度等") &&
      tideMarkBlockedText(TIDE_MARKS[3]!, tideAt(10)).includes("礁石路"));
  // 存檔往返：舊檔（傾完婆婆）即刻接到岔路、潮痕保留、格式 v2
  const oldTideSave = {
    ...newGame("舊檔潮汐貓", "medium"),
    questsDone: [...laneDone, "sq-sea1"],
  };
  const oldOpened = tryOpenSaveTextDetailed(JSON.stringify(oldTideSave));
  const marksOpened = tryOpenSaveTextDetailed(
    serializeSaveState({
      ...newGame("潮痕貓", "medium"),
      questsDone: [...seaDone, "sq-tide1", "sq-tide2"],
      collected: [...lowIds, highIds[0]!],
    }),
  );
  check(G, "存檔：舊檔即刻接到岔路、潮痕往返保留、格式 v2 唔加欄位",
    oldOpened.ok && oldOpened.game.version === 2 &&
      seasideProgress(oldOpened.game.questsDone, oldOpened.game.collected).nextTideQuestId === "sq-tide1" &&
      marksOpened.ok &&
      tideProgress(marksOpened.game.collected).marks === 4 &&
      marksOpened.game.questsDone.includes("sq-tide2"));
  // 接駁源碼：App 標記／結算、World 減速芯片、場景礁石路海面
  const appSrcTide = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const worldSrcTide = readFileSync(new URL("../client/src/game/World3D.tsx", import.meta.url), "utf8");
  const sceneSrcTide = readFileSync(new URL("../client/src/game/seasideScene.ts", import.meta.url), "utf8");
  const tideSrc = readFileSync(new URL("../client/src/game/tide.ts", import.meta.url), "utf8");
  check(G, "接駁：App 潮汐標記結算 + World 減速芯片 + 場景礁石路海面 + 純邏輯模組",
    appSrcTide.includes("tideRouteOpen(mark.route, tide)") &&
      appSrcTide.includes("tideMarkBlockedText(tideMark, nowTide)") &&
      appSrcTide.includes("TIDE_ALL_MARKS_REWARD") &&
      appSrcTide.includes("tideChip={marketOpen && game.pos.z > 110") &&
      worldSrcTide.includes("REEF_HIGH_TIDE_SPEED") &&
      worldSrcTide.includes("props.tideChip") &&
      sceneSrcTide.includes("退潮礁石路") &&
      sceneSrcTide.includes("tidePhase()") &&
      !/from "react"|from "three"|window\.|document\./.test(tideSrc));
  check(G, "版本 v0.17.0 更新日誌寫明潮汐岔路、唔使等、Sync 同舊版警告、存檔 v2",
    (() => { const e = CHANGELOG.find((x) => x.version === "v0.17.0");
      return !!e && e.added.join().includes("潮汐岔路") &&
        e.added.join().includes("任集三個") &&
        e.knownIssues.join().includes("Sync") &&
        e.knownIssues.join().includes("舊版") &&
        e.saveCompat.includes("v2"); })());
}


// ============================================================
// v0.18.0 主線多任務多劇情：第六章「三線並行」
// ============================================================
{
  const G = "主線多任務多劇情三線並行";
  const baseA = [
    "mb1-accepted", "mb1-lost-key", "mb1-echo-voice", "mb1-returned",
    "mb2-accepted", "mb2-ticket", "mb2-announcement", "mb2-witness", "mb2-named",
    "mb3-accepted", "mb3-echo-arch", "mb3-echo-alley", "mb3-echo-terminus", "mb3-announced",
    "mb4-accepted", "mb4-taste", "mb4-lantern", "mb4-ticket-stub", "mb4-boarded",
    "mb5-accepted", "mb5-truth-object", "mb5-truth-voice", "mb5-truth-sea", "mb5-recorded",
  ];
  const baseB = [...baseA.slice(0, -1), "mb5-kept"];
  const stepFacts = MAINLINE_B_CH6.threads.flatMap((t) => t.steps.map((x) => x.fact));
  check(G, "解鎖：冇第五章結尾第六章 locked、兩邊結尾都接到第六章",
    mainlineBCh6Progress(baseA.slice(0, -1), true).state === "locked" &&
      mainlineBCh6Progress(baseA, true).state === "available" &&
      mainlineBCh6Progress(baseB, true).state === "available" &&
      mainlineBCurrentChapter(baseA) === 6);
  check(G, "冇第五章結尾嘅 mb6 事實成組清走，唔幫玩家作選擇",
    normalizeMainlineBFacts([...baseA.slice(0, -1), "mb6-accepted", "mb6-sea-1", "mb6-posted"])
      .every((f) => !f.startsWith("mb6-")) &&
      !applyMainlineBFact(baseA.slice(0, -1), "mb6-posted").added);
  check(G, "延後唔懲罰：deferred 指招領板、隨時接得",
    mainlineBCh6Progress([...baseA, "mb6-deferred"], true).state === "deferred" &&
      mainlineBCh6NextTarget([...baseA, "mb6-deferred"], true, { x: 0, z: 0 })?.id === "board" &&
      mainlineBCh6NextStepText([...baseA, "mb6-deferred"], true).includes("隨時"));
  const accepted6 = [...baseA, "mb6-accepted"];
  const p0 = mainlineBCh6Progress(accepted6, true);
  check(G, "接章即三線同時可做（每線第一段、共三段並行）",
    p0.state === "in-progress" && p0.availableSteps.length === 3 &&
      p0.availableSteps.every((x) => x.stage === 1) &&
      new Set(p0.availableSteps.map((x) => x.thread)).size === 3);
  // 交錯次序：多種線間次序（線內順序）都去到 ready-to-decide，
  // 中途每步 availableSteps 正確反映逐線進度。
  const orders: string[][] = [
    ["mb6-street-1", "mb6-sea-1", "mb6-market-1", "mb6-sea-2", "mb6-street-2", "mb6-market-2"],
    ["mb6-sea-1", "mb6-sea-2", "mb6-market-1", "mb6-market-2", "mb6-street-1", "mb6-street-2"],
    ["mb6-market-1", "mb6-street-1", "mb6-market-2", "mb6-sea-1", "mb6-street-2", "mb6-sea-2"],
  ];
  check(G, "線間任序交錯：三種交錯次序都完成三線去到 ready-to-decide",
    orders.every((order) => {
      let facts: string[] = [...accepted6];
      for (const fact of order) {
        const prog = mainlineBCh6Progress(facts, true);
        if (!prog.availableSteps.some((x) => x.fact === fact)) return false;
        const applied = applyMainlineBFact(facts, fact as never);
        if (!applied.added) return false;
        facts = applied.facts;
      }
      const done = mainlineBCh6Progress(facts, true);
      return done.state === "ready-to-decide" && done.stepsDone === 6 && done.threadsDone === 3;
    }));
  check(G, "線內順序：第二段未做第一段唔出標記、壞檔補第一段唔補其他線",
    !p0.availableSteps.some((x) => x.stage === 2) &&
      (() => {
        const norm = normalizeMainlineBFacts([...accepted6, "mb6-sea-2"]);
        return norm.includes("mb6-sea-1") && !norm.includes("mb6-street-1") &&
          !norm.includes("mb6-market-1");
      })());
  const seaStep = MAINLINE_B_CH6.threads.find((t) => t.id === "sea")!.steps[0];
  const streetDoneProg = mainlineBCh6Progress(
    [...accepted6, "mb6-street-1", "mb6-street-2"], true);
  check(G, "交錯劇情回應：做完一條線，另一條線段落講明接埋＋其餘未完",
    mainlineBCh6StepLine(seaStep, streetDoneProg).includes("交錯劇情") &&
      mainlineBCh6StepLine(seaStep, streetDoneProg).includes("街坊線") &&
      mainlineBCh6StepLine(seaStep, p0).includes("三線並行"));
  check(G, "唔新增區唔疊收集：六段全用現有範圍、海邊線喺長廊主路",
    MAINLINE_B_CH6.threads.length === 3 && stepFacts.length === 6 &&
      MAINLINE_B_CH6.threads.flatMap((t) => [...t.steps]).every((x) =>
        x.z >= -70 && x.z <= 178) &&
      MAINLINE_B_CH6.threads.find((t) => t.id === "sea")!.steps.every((x) =>
        Math.abs(x.x) <= 2 && x.z >= 114 && x.z <= 178) &&
      contentIdIssues(new Set(LOCATIONS.map((l) => l.id))).length === 0);
  check(G, "潮汐唔硬鎖主線：唔查潮痕、任何潮汐海邊線都可做（進度唔睇 collected）",
    mainlineBCh6Progress(accepted6, true).availableSteps.some((x) => x.thread === "sea") &&
      mainlineBCh6NextStepText(accepted6, true).includes("任何潮汐") &&
      mainlineBCh6NextStepText(accepted6, true).includes("潮痕係加分唔係主線必做") &&
      seaStep.body.includes("唔係入場券"));
  check(G, "而家下一步講清潮痕加分定必做（岔路指引＋石碑文字）",
    seasideTideNextStepText(["sq-lane3", "sq-sea1"], []).includes("可選加分") &&
      seasideTideNextStepText(["sq-lane3", "sq-sea1"], []).includes("唔係主線必做"));
  check(G, "導航：三線並行指最近可做段、齊晒指招領板、完成 null",
    mainlineBCh6NextTarget(accepted6, true, { x: 6, z: 10 })?.id === "thread-street-1" &&
      mainlineBCh6NextTarget(accepted6, true, { x: 0, z: 140 })?.id === "thread-sea-1" &&
      mainlineBCh6NextTarget([...accepted6, ...stepFacts], true, { x: 0, z: 0 })?.id === "board" &&
      mainlineBCh6NextTarget([...accepted6, ...stepFacts, "mb6-posted"], true, { x: 0, z: 0 }) === null);
  check(G, "終段等值唔代揀結局、揀完唔覆寫另一邊、獎勵唔重派",
    MAINLINE_B_CH6.rewards.posted.xp + MAINLINE_B_CH6.rewards.posted.coins ===
      MAINLINE_B_CH6.rewards.told.xp + MAINLINE_B_CH6.rewards.told.coins &&
      (() => {
        const ready = [...accepted6, ...stepFacts];
        const posted = applyMainlineBFact(ready, "mb6-posted");
        const told = applyMainlineBFact([...baseB, "mb6-accepted", ...stepFacts], "mb6-told");
        return posted.added && told.added &&
          mainlineBCh6Progress(posted.facts, true).ending === "posted" &&
          mainlineBCh6Progress(told.facts, true).ending === "told" &&
          !applyMainlineBFact(posted.facts, "mb6-told").added &&
          !applyMainlineBFact(told.facts, "mb6-posted").added &&
          mainlineBCh6NextStepText(posted.facts, true).includes("唔鎖結局");
      })());
  // 舊 v2 存檔零損失：第五章完成（v0.17 形狀）讀入即第六章可接，
  // 其他進度原封不動；第六章中途往返不變。
  const oldGame6 = {
    ...newGame("三線貓", "patrol"),
    prologueSeen: true,
    cleared: Object.fromEntries(LOCATIONS.map((l) => [l.id, "truth"])) as Record<string, "truth">,
    questsDone: ["sq-lane1", "sq-lane2", "sq-lane3", "sq-nmarket1", "sq-nmarket2", "sq-nmarket3", "sq-sea1"],
    coins: 777,
    noteFragments: NOTE_FRAGMENTS.map((n) => n.id),
    mainlineB: baseA,
    firstCaseSlice: {
      spots: FIRST_CASE_SLICE.spots.map((x) => x.id),
      spirit: FIRST_CASE_SLICE.spirit.map((x) => x.id),
      choice: "guard-taboo" as const,
    },
  };
  const oldOpened6 = tryOpenSaveTextDetailed(serializeSaveState(oldGame6));
  check(G, "舊 v2 存檔零損失：第五章完成即第六章可接、其他進度不變",
    oldOpened6.ok && oldOpened6.game.version === 2 &&
      oldOpened6.game.coins === 777 &&
      oldOpened6.game.questsDone.includes("sq-sea1") &&
      mainlineBCh6Progress(oldOpened6.game.mainlineB, true).state === "available");
  const midOpened6 = tryOpenSaveTextDetailed(serializeSaveState({
    ...oldGame6,
    mainlineB: [...accepted6, "mb6-sea-1", "mb6-street-1"],
  }));
  check(G, "存檔往返：三線交錯中途進度重載不變（2/6 段）",
    midOpened6.ok &&
      mainlineBCh6Progress(midOpened6.game.mainlineB, true).stepsDone === 2 &&
      mainlineBCh6Progress(midOpened6.game.mainlineB, true).availableSteps.length === 3);
  const guide6 = deriveNextStep({ ...oldGame6, mainlineB: accepted6 });
  check(G, "而家下一步：第六章進行中指三線並行＋潮痕加分講明",
    guide6?.category === "主線" && guide6.sourceId === "mainline-b" &&
      guide6.text.includes("三線並行") && guide6.text.includes("潮痕係加分唔係主線必做"),
    guide6 ? `${guide6.category}:${guide6.sourceId}` : "null");
  const decide6 = deriveNextStep({ ...oldGame6, mainlineB: [...accepted6, ...stepFacts] });
  check(G, "而家下一步：三線齊抉擇優先、中性唔推薦上板定逐戶講",
    decide6?.category === "抉擇" && decide6.sourceId === "mb6-decide" &&
      !decide6.text.includes("上板") && !decide6.text.includes("逐戶"));
  const appSrc6 = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const cardSrc6 = readFileSync(new URL("../client/src/MainlineBCard.tsx", import.meta.url), "utf8");
  const dialogSrc6 = readFileSync(new URL("../client/src/game/mainlineBDialog.ts", import.meta.url), "utf8");
  check(G, "接駁：三線標記同時出＋互動結算唔驗潮汐＋任務卡＋貼紙",
    dialogSrc6.includes("ch6.availableSteps.map") &&
      appSrc6.includes("mainlineb:thread-") &&
      appSrc6.includes("海邊線唔驗潮汐") &&
      appSrc6.includes('id: "mainlineb-three-threads"') &&
      cardSrc6.includes("MAINLINE_B_CH6") && cardSrc6.includes("accept6"));
  check(G, "版本 v0.18.0 更新日誌寫明三線並行、潮痕加分、唔新增區、Sync 舊版警告、存檔 v2",
    (() => { const e = CHANGELOG.find((x) => x.version === "v0.18.0");
      return !!e && e.added.join().includes("三線並行") &&
        e.added.join().includes("可選加分") &&
        e.added.join().includes("唔新增區") &&
        e.knownIssues.join().includes("Sync") &&
        e.saveCompat.includes("v2"); })());
}


// ============================================================
// v0.19.0 先審計後做 B 技能：審計判線＋夜巡技法＋眾目調整
// ============================================================
{
  const G = "審計判線夜巡技法眾目調整";
  const simSrc19 = readFileSync(new URL("./simulate-stances.ts", import.meta.url), "utf8");
  check(G, "審計判線寫死喺模擬腳本（飽和 ≥99%、有效格、特色 0 格 FAIL、飽和 >8 唔可 PASS）",
    simSrc19.includes("saturatedCells") && simSrc19.includes(">= 0.99") &&
      simSrc19.includes("featuredNoHome") && simSrc19.includes("saturationBlocksPass") &&
      simSrc19.includes("saturatedCells > 8") && simSrc19.includes("effSharedCounts") &&
      simSrc19.includes("唔可以寫 PASS"));
  check(G, "三招技法齊全、三線味道各一、效果代價寫明",
    TECHNIQUES.length === 3 &&
      TECHNIQUES.map((t) => t.id).join() === "borrow-voice,lamp-shadow,tide-calm" &&
      TECHNIQUES.map((t) => t.line).join() === "街坊線,夜市線,海邊線" &&
      TECHNIQUES.every((t) => t.effect.length > 8 && t.cost.length > 5));
  check(G, "技法解鎖只睇結案數（0／1／2），唔綁三線進度、唔係門檻",
    techniqueUnlocked("borrow-voice", 0) && !techniqueUnlocked("lamp-shadow", 0) &&
      techniqueUnlocked("lamp-shadow", 1) && !techniqueUnlocked("tide-calm", 1) &&
      techniqueUnlocked("tide-calm", 2) && unlockedTechniques(6).length === 3 &&
      unlockedTechniques(0).length === 1);
  const crowdMid = stanceMods("crowd", 45, true);
  check(G, "眾目微光級半效借勢（攻擊 +2、真相 +3、安撫 −4），暴露級全效不變",
    crowdMid.attack === 2 && crowdMid.investigateTruth === 3 &&
      crowdMid.investigateChance === 2 && crowdMid.sootheChance === -4 &&
      crowdMid.counter === 0 && stanceMods("crowd", 65, true).attack === 4);
  // 技法結算：借聲真相+暴露、燈影開熄、潮聲定心、每場一次、未解鎖/專注不足拒絕
  const techGame = { ...newGame("技法貓", "patrol"), level: 6,
    cleared: { choihung: "truth" as const, namkoo: "truth" as const } };
  const techStats = derivedStats(techGame);
  const techLoc = LOCATIONS[1]!;
  const techBattle = createBattle(techGame, techStats, techLoc, { rng: makeRng(5) }).battle;
  check(G, "開戰記錄講明夜巡技法三線共用、唔係門檻",
    techBattle.log.join().includes("夜巡技法") && techBattle.log.join().includes("唔係門檻") &&
      techBattle.techniquesUsed.length === 0);
  const borrowed = resolveBattleAction(techGame, techStats, techBattle, "technique",
    { band: "mid", cover: "none", dist: 5.8 }, "borrow-voice", makeRng(5));
  check(G, "借聲傳話：真相 +10、暴露推入強勢級、專注 −1、入已用清單",
    borrowed.battle.truth === Math.min(100, techBattle.truth + 10) &&
      borrowed.battle.exposure === techBattle.exposure + 26 && borrowed.battle.focus === techBattle.focus - 1 &&
      borrowed.battle.techniquesUsed.includes("borrow-voice") &&
      borrowed.battle.log.join().includes("借聲傳話"),
    `truth ${techBattle.truth}->${borrowed.battle.truth} exp ${borrowed.battle.exposure}`);
  const borrowedAgain = resolveBattleAction(techGame, techStats, borrowed.battle, "technique",
    { band: "mid", cover: "none", dist: 5.8 }, "borrow-voice", makeRng(5));
  check(G, "技法每場一次：重用拒絕兼講明原因",
    borrowedAgain.status === "rejected" &&
      (borrowedAgain.rejectedMessage ?? "").includes("每場只可以用一次"));
  const lampOffTech = resolveBattleAction(techGame, techStats,
    { ...techBattle, exposure: 70, exposurePeak: 70, lampOn: true }, "technique",
    { band: "mid", cover: "none", dist: 5.8 }, "lamp-shadow", makeRng(5));
  const lampOnTech = resolveBattleAction(techGame, techStats,
    { ...techBattle, exposure: 20, lampOn: false }, "technique",
    { band: "mid", cover: "none", dist: 5.8 }, "lamp-shadow", makeRng(5));
  check(G, "燈影交鋒：熄燈暴露大跌、開燈真相 +8",
    lampOffTech.battle.lampOn === false && lampOffTech.battle.exposure < 60 &&
      lampOnTech.battle.lampOn === true &&
      lampOnTech.battle.truth === Math.min(100, techBattle.truth + 8),
    `off exp ${lampOffTech.battle.exposure} on truth ${lampOnTech.battle.truth}`);
  const tideTech = resolveBattleAction(techGame, techStats,
    { ...techBattle, exposure: 80, exposurePeak: 80, courageLeft: techStats.courage - 6 }, "technique",
    { band: "mid", cover: "none", dist: 5.8 }, "tide-calm", makeRng(5));
  check(G, "潮聲定心：暴露 −16 起跳、膽量 +4、專注淨不變",
    tideTech.battle.exposure < 80 && tideTech.battle.courageLeft === techStats.courage - 2 &&
      tideTech.battle.focus === techBattle.focus,
    `exp ${tideTech.battle.exposure} courage ${tideTech.battle.courageLeft} focus ${tideTech.battle.focus}`);
  const lockedTech = resolveBattleAction(newGame("新手貓", "medium"), techStats, techBattle, "technique",
    { band: "mid", cover: "none", dist: 5.8 }, "tide-calm", makeRng(5));
  const noFocusTech = resolveBattleAction(techGame, techStats, { ...techBattle, focus: 0 }, "technique",
    { band: "mid", cover: "none", dist: 5.8 }, "borrow-voice", makeRng(5));
  check(G, "未解鎖技法同專注不足都拒絕兼講明點解鎖（唔綁主線）",
    lockedTech.status === "rejected" && (lockedTech.rejectedMessage ?? "").includes("唔使做任何一條主線") &&
      noFocusTech.status === "rejected" && (noFocusTech.rejectedMessage ?? "").includes("專注唔夠"));
  check(G, "技法暴露係寫明實際總數唔疊噪音（exactDelta）、pushback 15",
    noiseFor("technique", 1) === 0 && battleActionPushback(techGame, "technique") === 15 &&
      lampOffTech.battle.exposure === 52 && tideTech.battle.exposure === 64 &&
      lampOnTech.battle.exposure === 20);
  // 存檔零新欄位：序列化唔包技法欄位、舊檔往返一致
  const techSaveText = serializeSaveState(techGame);
  const techOpened = tryOpenSaveTextDetailed(techSaveText);
  check(G, "存檔 v2 唔加技法欄位、往返零損失",
    !techSaveText.includes("technique") && techOpened.ok &&
      techOpened.game.version === 2 &&
      Object.keys(techOpened.game.cleared).length === 2);
  const appSrc19 = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const cardSrc19 = readFileSync(new URL("../client/src/TechniqueCard.tsx", import.meta.url), "utf8");
  const techSrc19 = readFileSync(new URL("../client/src/game/technique.ts", import.meta.url), "utf8");
  check(G, "接駁：成長頁技法卡＋戰鬥更多招式三掣＋純邏輯模組",
    appSrc19.includes("<TechniqueCard") && appSrc19.includes('handleAction("technique", tech.id)') &&
      appSrc19.includes("夜巡技法 · 三線共用工具") && cardSrc19.includes("唔係門檻") &&
      !/from "react"|from "three"|window\.|document\./.test(techSrc19));
  check(G, "版本 v0.19.0 日誌如實寫審計（飽和 16/24、眾目有效 0 格、舊 PASS 更正、調整後未 PASS）",
    GAME_VERSION === "v0.19.0" && CHANGELOG[0]?.version === "v0.19.0" &&
      (CHANGELOG[0]?.fixed.join() ?? "").includes("16/24") &&
      (CHANGELOG[0]?.fixed.join() ?? "").includes("舊 PASS 講法唔成立") &&
      (CHANGELOG[0]?.adjusted.join() ?? "").includes("未 PASS") &&
      (CHANGELOG[0]?.added.join() ?? "").includes("夜巡技法") &&
      (CHANGELOG[0]?.added.join() ?? "").includes("唔係門檻") &&
      (CHANGELOG[0]?.knownIssues.join() ?? "").includes("Sync") &&
      (CHANGELOG[0]?.saveCompat ?? "").includes("v2"));
}

// ============================================================
if (failures.length > 0) {
  console.error(`✗ 基線 harness：${passed} 項通過，${failures.length} 項失敗`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`✓ 基線 harness 全部通過（${passed} 項）：A2 夾位／A1 鏡頭／α 拾取／標題安全區／主線 B／成長系統／穩定收口一二期／延伸街道／更樓夜市／主線 B 第四章／熟客印章／狀態轉移＋存檔往返／唯一而家下一步／舊檔端到端第四章／海邊夜話新區／主線 B 第五章真相篇／夜巡打法燈火配裝／戰鬥結算核心打法模擬／潮汐岔路／主線多任務多劇情三線並行／審計判線夜巡技法眾目調整`);
