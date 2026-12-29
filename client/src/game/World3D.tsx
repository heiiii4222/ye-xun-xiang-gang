import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { CASE_POS, SIDE_QUESTS } from "./quests";
import { NIGHT_MARKET_STALLS } from "./nightMarket";
import { buildSeasideScene, type SceneAABB } from "./seasideScene";
import { COMPANIONS } from "./content";
import {
  angleDelta,
  autoNavMagnitude,
  CAMERA_EXTEND_RATE,
  cameraSafeThreshold,
  chooseSafeCameraYaw,
  clampAutoStep,
  clampDelta,
  dodgeDirection,
  findNavPath,
  joystickVector,
  movementVector,
  navTangent,
  npcSeparationOffset,
  npcStepToward,
  pathLength,
  pickInteractMarker,
  pointAlongPath,
  pruneNavPath,
  pushPointOutOfCameraBoxes,
  resolveCameraPosition,
  resolvePlayerCollision,
  segmentCameraCollision,
  stableArrowIndex,
  substepCount,
  type CameraBox,
  type NavBox,
  type Vec2,
} from "./engine";
import { GAME_VERSION } from "./changelog";
import { inReefPath, REEF_HIGH_TIDE_SPEED, type TidePhase } from "./tide";

// 鏡頭俯仰／距離規格（v0.9.1 P0）：俯仰下限 0.30（約 17°），
// 鏡頭唔再低到貼簷篷底（y≈3.1）同招牌下面穿過去；
// 距離 7–11.5 米，拉到最遠都唔會入到對面舖面。
const CAM_PITCH_MIN = 0.3;
const CAM_PITCH_MAX = 0.72;
const CAM_PITCH_DEFAULT = 0.34;
const CAM_DIST_MIN = 7;
const CAM_DIST_MAX = 11.5;
const CAM_DIST_DEFAULT = 9.4;
import {
  addRimShell,
  disposeObjectResources,
  disposeSceneResources,
  FOG_COLOR_NORMAL,
  FOG_COLOR_SPIRIT,
  keepSharedTexture,
  makeNightEnvironment,
  makeRimMaterial,
  NIGHT_FOG,
  sharedTexture,
} from "./look";
// 主角黑貓用返原本 3D 模型（幾何砌、職業裝扮、四肢尾巴動畫）；
// 街坊 NPC 維持生成 sprite（去背貼紙圖）。
import neighbourSpriteImg from "../assets/neighbour-sprite.webp";

function characterSprite(url: string, w: number, h: number, tint = 0xffffff) {
  // 貼圖只載一次（v0.9.2）：成排街坊共用同一張，tint 分色；
  // 拆場景唔會誤放，返入街道唔使重新載入／解碼。
  const tex = sharedTexture(url);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex, transparent: true, depthWrite: false, color: tint,
  }));
  sp.scale.set(w, h, 1);
  sp.renderOrder = 6;
  return sp;
}
function ambientSparkles(count: number, color: number, spread: number, height: number) {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * spread;
    pos[i * 3 + 1] = 0.3 + Math.random() * height;
    pos[i * 3 + 2] = (Math.random() - 0.5) * spread;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({
    color, size: 0.09, transparent: true, opacity: 0.75,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  pts.renderOrder = 3;
  return pts;
}

export interface WorldMarker {
  id: string;
  x: number;
  z: number;
  color: string;
  label: string;
  kind: "main" | "side" | "collect" | "locked" | "anomaly" | "trace" | "tram" | "investigate";
}

export interface PatrolAnchor {
  id: string;
  x: number;
  z: number;
  /** 平台高度：企到高處先觸發，地面行過唔算 */
  y: number;
  label: string;
  memory: string;
  found: boolean;
}

interface Props {
  markers: WorldMarker[];
  startPos: { x: number; z: number };
  classId: "patrol" | "medium" | "reporter";
  altNight?: boolean;
  /** 更樓夜市開檔（更樓燈著）：檔口拉閘升起、招牌同燈籠串亮起 */
  nightMarketOpen?: boolean;
  /** 潮汐階段（v0.17.0 潮汐岔路）：海面高度、潮痕光、礁石路速度 */
  tidePhase?: TidePhase;
  /** 潮汐芯片文字（App 只喺海邊夜話範圍先傳，唔常駐遮畫面） */
  tideChip?: string;
  trackerTitle: string;
  trackerDesc: string;
  /** 常駐下一步：一句講明去邊做咩，唔使展開任務卡先知 */
  trackerNext?: string;
  /** 五段進度（第一案）：目前段 + 每段標籤 */
  trackerProgress?: { current: number; labels: string[] };
  /** 環境音開關（同提示音效共用 soundOn） */
  soundOn?: boolean;
  onToggleSound?: () => void;
  /** 靈視開眼狀態回報，俾環境音切場景 */
  onSpiritChange?: (on: boolean) => void;
  /** 地圖開關回報：開住地圖嗰陣 App 唔准彈隨機街頭事件 */
  onMapOpenChange?: (open: boolean) => void;
  /** 導引目標：地面金色光帶 + 距離方向提示指向呢度 */
  guidePos?: { x: number; z: number; label: string };
  /** 當前主案夜間規律：三段預告（遠兆→近兆→規律時刻）逐段喺街道出現 */
  nightRule?: { title: string; signal: string; stages: [string, string, string] };
  playerLine: string;
  xpRatio: number;
  /** 左上心心 HUD：膽量心心數（1-5） */
  hearts?: number;
  /** 垂直地標錨點（竹棚／貓道高處）+ 巡夜記憶 */
  anchors?: PatrolAnchor[];
  onAnchor?: (anchorId: string) => void;
  /** 電車時間表階段（46 秒一班），階段變先回報 */
  onTramPhase?: (phase: "arriving" | "passing" | "departing" | "waiting") => void;
  /** 戰鬥／對話開住嗰陣暫停街道：清搖桿同互動提示，結案返嚟唔會留舊狀態 */
  paused?: boolean;
  /** 街道係咪顯示緊：切去其他分頁／入戰鬥嗰陣 App 收起但唔拆場景，
   *  active=false 就停 render 同回報，返嚟即刻繼續，唔使重建成條街 */
  active?: boolean;
  /** 導引係咪主線：主線導引期間支線光點退後，唔搶導引 */
  guideIsMain?: boolean;
  /** 第一案單一目標模式：收起竹棚／電車掩體等次要提示芯片，
   *  畫面只留當前目標（標記本身由 App 過濾到得返一個） */
  focusObjective?: boolean;
  /** 序章教學卡開緊嗰陣收起「夜巡香港」標題提示，唔好兩層文字疊住 */
  hideStartHint?: boolean;
  /** 探索技能改靈視：開眼秒數同體力消耗 */
  spiritSecs?: number;
  spiritCost?: number;
  onInteract: (markerId: string) => void;
  onPosSave: (x: number, z: number) => void;
}

// 色彩亮度分層（輪迴第4版）：警戒紅 #ff2244 獨佔（只俾天光警戒／蓄力爆發，
// 裝飾一律唔用純紅）· 幽靈電車冷青 #00d5e8 · 黑貓暖金 #ffc23c（邊緣光／頸圈／
// 腳下光）· 支線金燈籠 #ffb02e · 背景（建築／招牌／天際線）壓暗約 15-25%，
// 可玩標記永遠係全場最亮嗰層。
const LAYER = {
  alertRed: 0xff2244,
  tramCyan: "#00d5e8",
  catGold: 0xffc23c,
  sideGold: 0xffb02e,
} as const;

// ---------- canvas 貼圖 ----------
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (g) draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

let seed = 7;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}

function buildingTexture(base: string, litRatio: number) {
  return canvasTex(256, 512, (g) => {
    // 粉彩 diorama 立面：平塗底色 + 啡粗邊圓角窗，暖黃窗燈為主
    g.fillStyle = base;
    g.fillRect(0, 0, 256, 512);
    g.fillStyle = "rgba(255,246,227,0.10)";
    g.fillRect(0, 0, 256, 26);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 6; x++) {
        const lit = rnd() < litRatio;
        const litCols = ["#ffd98a", "#ffe9b8", "#ffc98a", "#ffd98a", "#bfe8dd"];
        const wx = 14 + x * 40;
        const wy = 16 + y * 30;
        g.beginPath();
        g.roundRect(wx, wy, 24, 18, 5);
        g.fillStyle = lit ? litCols[Math.floor(rnd() * litCols.length)]! : "#2c3a5e";
        g.fill();
        g.lineWidth = 3;
        g.strokeStyle = "rgba(74,44,26,0.75)";
        g.stroke();
        if (lit) {
          g.fillStyle = "rgba(255,255,255,0.35)";
          g.fillRect(wx + 4, wy + 3, 7, 5);
        }
      }
    }
    // 夜色薄紗：壓入深藍夜空，但唔好灰
    g.fillStyle = "rgba(22,38,77,0.20)";
    g.fillRect(0, 0, 256, 512);
  });
}

function neonTexture(text: string, color: string, vertical: boolean) {
  return canvasTex(vertical ? 96 : 384, vertical ? 384 : 96, (g) => {
    // 奶油招牌板 + 啡粗邊圓角 + 彩色粗字，霓虹只做字色點綴
    const W = g.canvas.width;
    const H = g.canvas.height;
    g.fillStyle = "#fff3d6";
    g.beginPath();
    g.roundRect(3, 3, W - 6, H - 6, 16);
    g.fill();
    g.lineWidth = 7;
    g.strokeStyle = "#6b4226";
    g.stroke();
    g.beginPath();
    g.roundRect(13, 13, W - 26, H - 26, 11);
    g.lineWidth = 3.5;
    g.strokeStyle = color;
    g.stroke();
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    const draw = (ch: string, x: number, y: number) => {
      g.lineWidth = 7;
      g.strokeStyle = "#6b4226";
      g.strokeText(ch, x, y);
      g.fillStyle = color;
      g.fillText(ch, x, y);
    };
    if (vertical) {
      g.font = "900 52px 'PingFang HK', sans-serif";
      [...text].forEach((ch, i) => draw(ch, 48, 58 + i * 70));
    } else {
      g.font = "900 50px 'PingFang HK', sans-serif";
      draw(text, 192, 52);
    }
  });
}

// 光暈貼圖按顏色快取：之前每個 sprite 即場整一張 canvas，成百個貼圖
// 上傳塞住主線程，入街道要等好耐（桌面特別明顯）。
const glowTexCache = new Map<string, THREE.CanvasTexture>();
function glowSprite(color: string, scale: number) {
  let tex = glowTexCache.get(color);
  if (!tex) {
    tex = canvasTex(128, 128, (g) => {
      const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
      grad.addColorStop(0, color);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
    });
    glowTexCache.set(color, keepSharedTexture(tex));
  }
  const m = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.85,
  });
  const s = new THREE.Sprite(m);
  s.scale.setScalar(scale);
  return s;
}

const NEON: [string, string][] = [
  ["茶餐廳", "#ff5c8a"],
  ["涼茶", "#2ec4d8"],
  ["冰室", "#2ec4d8"],
  ["藥房", "#9a6ae0"],
  ["押", "#ff5c8a"],
  ["麵家", "#ff7a1a"],
  ["士多", "#3ec98f"],
  ["髮廊", "#c77dff"],
  ["燒臘", "#ff7a1a"], // 唔用紅：警戒紅獨佔
  ["找換", "#ffd23c"],
  ["紙紮", "#ffd23c"],
  ["報紙檔", "#2ec4d8"],
  ["夜巡", "#ff5c8a"],
  ["當舖", "#9a6ae0"],
  ["麻雀", "#3ec98f"],
  ["夜總會", "#ff5c8a"],
  ["灣仔冰室", "#2ec4d8"],
  ["麻雀大押", "#ff5c8a"],
  ["大押", "#ffd23c"],
  ["叮叮車", "#00d5e8"], // 電車冷青層
];

// 霓虹招牌貼圖快取（atlas 思維：同字同色共用一張，減少重複貼圖）
const neonTexCache = new Map<string, THREE.CanvasTexture>();
function neonTexCached(text: string, color: string, vertical: boolean) {
  const key = `${text}|${color}|${vertical ? "v" : "h"}`;
  let t = neonTexCache.get(key);
  if (!t) { t = keepSharedTexture(neonTexture(text, color, vertical)); neonTexCache.set(key, t); }
  return t;
}

// 雙面招牌：正反兩塊面各讀各，背面唔會鏡像反字（試玩 P1：鏡像招牌修正）
function doubleSign(w: number, h: number, mat: THREE.Material) {
  const g = new THREE.Group();
  const front = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  front.position.z = 0.012;
  const back = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  back.rotation.y = Math.PI;
  back.position.z = -0.012;
  g.add(front, back);
  return g;
}

// 濕地反光：招牌/街燈下面一條加色漸變光痕（平價假反射）
let streakTex: THREE.CanvasTexture | null = null;
function reflectionStreak(color: string, w: number, len: number, opacity = 0.34) {
  if (!streakTex) {
    streakTex = keepSharedTexture(canvasTex(64, 256, (g) => {
      const grad = g.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, "rgba(255,255,255,0.95)");
      grad.addColorStop(0.35, "rgba(255,255,255,0.42)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad;
      // 中間光、兩邊散開，似濕地拉長嘅倒影
      for (let x = 0; x < 64; x++) {
        const fall = 1 - Math.abs(x - 32) / 32;
        g.globalAlpha = fall * fall;
        g.fillRect(x, 0, 1, 256);
      }
    }));
  }
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, len),
    new THREE.MeshBasicMaterial({
      map: streakTex, color: new THREE.Color(color), transparent: true,
      opacity, depthWrite: false, blending: THREE.AdditiveBlending,
    }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.045;
  m.renderOrder = 2;
  return m;
}

interface AABB { minX: number; maxX: number; minZ: number; maxZ: number; /** 障礙物底高：招牌／簷篷喺頭頂就唔擋地面玩家，貓道高度先擋 */ yMin?: number; /** 障礙物頂高（鏡頭防穿牆用；唔填 = 高牆） */ h?: number }

export function World3D(props: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const minimapRef = useRef<HTMLCanvasElement>(null);
  const joyRef = useRef<HTMLDivElement>(null);
  const staminaBarRef = useRef<HTMLDivElement>(null);
  const movePointer = useRef<{ id: number; ox: number; oy: number } | null>(null);
  const camPointer = useRef<{ id: number; x: number; y: number; ox: number; oy: number } | null>(null);
  const guideRef = useRef<HTMLParagraphElement>(null);
  const spiritRef = useRef<HTMLParagraphElement>(null);
  const noteRef = useRef<HTMLParagraphElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const clickMoveRef = useRef<((clientX: number, clientY: number, rect: DOMRect) => void) | null>(null);
  const stateRef = useRef({
    joy: { x: 0, y: 0 },
    keys: new Set<string>(),
    yaw: 0,
    pitch: CAM_PITCH_DEFAULT,
    /** 鏡頭距離（滑鼠滾輪縮放 7–11.5；回正重置返預設） */
    camDist: CAM_DIST_DEFAULT,
    recenter: false,
    pos: { ...props.startPos },
    nearId: null as string | null,
    markers: props.markers,
    guidePos: props.guidePos,
    nightRule: props.nightRule,
    anchors: props.anchors ?? [],
    onAnchor: props.onAnchor,
    onTramPhase: props.onTramPhase,
    paused: props.paused ?? false,
    active: props.active ?? true,
    guideIsMain: props.guideIsMain ?? false,
    nightMarketOpen: props.nightMarketOpen ?? false,
    tidePhase: (props.tidePhase ?? "low") as TidePhase,
    spiritSecs: props.spiritSecs ?? 9,
    spiritCost: props.spiritCost ?? 20,
    onInteract: props.onInteract,
    onPosSave: props.onPosSave,
    onSpiritChange: props.onSpiritChange,
    facing: Math.PI,
    act: "" as "" | "attack" | "jump" | "dodge" | "skill",
    /** 動作輸入緩衝截止（performance.now）：閃避／攻擊途中撳嘅掣
     *  唔會即刻唔見，0.18 秒內等前一個動作完就接住出 */
    actUntil: 0,
    stamina: 100,
    stamDelay: 0,
    jumpY: 0,
    vy: 0,
    dodgeT: 0,
    /** 閃避冷卻（秒）：翻滾完要等一等先再閃，唔可以連續翻滾趕路 */
    dodgeCd: 0,
    dodgeDir: { x: 0, z: 1 },
    attackT: 0,
    skillT: 0,
    skillCd: 0,
    // 黑貓靈視：開眼偵測線索（收集／異變／主線），持續 9 秒，撳多下提早閂
    spiritUntil: 0, // performance.now() 毫秒，真實時間計，慢幀唔拖
    spiritCdUntil: 0,
    spiritOn: false,
    /** 雙擊地面自動行去嗰點（桌面後備操作）；手動輸入即取消 */
    autoTarget: null as { x: number; z: number } | null,
    /** 自動行可行路徑 polyline + 到調查位前停低距離（唔衝過龍） */
    autoPath: null as Vec2[] | null,
    autoStopDist: 0.35,
    /** 上次人手拖鏡頭時間：折返自動轉鏡頭唔好同玩家搶 */
    lastCamDragAt: 0,
  });
  stateRef.current.markers = props.markers;
  stateRef.current.guidePos = props.guidePos;
  stateRef.current.nightRule = props.nightRule;
  stateRef.current.anchors = props.anchors ?? [];
  stateRef.current.onAnchor = props.onAnchor;
  stateRef.current.onTramPhase = props.onTramPhase;
  stateRef.current.paused = props.paused ?? false;
  stateRef.current.active = props.active ?? true;
  stateRef.current.guideIsMain = props.guideIsMain ?? false;
  stateRef.current.nightMarketOpen = props.nightMarketOpen ?? false;
  stateRef.current.tidePhase = props.tidePhase ?? "low";
  stateRef.current.spiritSecs = props.spiritSecs ?? 9;
  stateRef.current.spiritCost = props.spiritCost ?? 20;
  stateRef.current.onInteract = props.onInteract;
  stateRef.current.onPosSave = props.onPosSave;
  stateRef.current.onSpiritChange = props.onSpiritChange;
  const [near, setNear] = useState<WorldMarker | null>(null);
  const [error, setError] = useState("");
  const [started, setStarted] = useState(false);
  const [quality, setQuality] = useState("高畫質");
  const [nightSignal, setNightSignal] = useState<{ phase: "far" | "near" | "moment"; cycle: number } | null>(null);
  // 事件橫額改細 toast：出幾秒就收起，唔常駐遮頂（規律／電車掩體）
  const [chipToast, setChipToast] = useState<string>("");
  const chipToastTimer = useRef<number>(0);
  const showChipToast = (key: string) => {
    setChipToast(key);
    window.clearTimeout(chipToastTimer.current);
    chipToastTimer.current = window.setTimeout(() => setChipToast(""), 4200);
  };
  const [grayscale, setGrayscale] = useState(false);
  const [tramCover, setTramCover] = useState(false);
  const [climbNear, setClimbNear] = useState(false);
  const [anchorToast, setAnchorToast] = useState<{ label: string; memory: string } | null>(null);
  const [tramInfo, setTramInfo] = useState<{ phase: string; secs: number }>({ phase: "等下一班", secs: 46 });
  // 手機 GUI 大減：任務摺成細標籤、小地圖預設收起，撳先展開；中央同下半留俾 3D
  const [questOpen, setQuestOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [spiritOn, setSpiritOn] = useState(false);
  const nearLabelRef = useRef<string>("");
  const tramPhaseRef = useRef<string>("");
  const tramSecsRef = useRef(0);
  useEffect(() => {
    if (!anchorToast) return;
    const t = setTimeout(() => setAnchorToast(null), 5200);
    return () => clearTimeout(t);
  }, [anchorToast]);
  useEffect(() => {
    if (nightSignal) showChipToast(`night:${nightSignal.phase}:${nightSignal.cycle}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nightSignal]);
  useEffect(() => {
    if (tramCover) showChipToast("tram-cover");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tramCover]);

  // 搖桿待機位（單一來源）：鬆手／重置／入街全部返呢度，
  // 標籤永遠係「行」（v0.9.1：唔再近互動點變「查」令人誤會撳搖桿調查）
  function resetJoyVisual() {
    if (knobRef.current) knobRef.current.style.transform = "translate(0px, 0px)";
    if (joyRef.current) {
      joyRef.current.style.left = "16px";
      joyRef.current.style.top = "auto";
      joyRef.current.style.bottom = "20px";
      joyRef.current.style.opacity = "0.45";
    }
  }
  // 結案／開對話即清舊互動提示同搖桿狀態：唔會帶住舊「查」掣同郁緊嘅搖桿返街道
  function resetInput(clearNear: boolean) {
    movePointer.current = null;
    camPointer.current = null;
    stateRef.current.joy = { x: 0, y: 0 };
    stateRef.current.keys.clear();
    stateRef.current.act = ""; // 未結算嘅圓掣動作都清走，返嚟唔會自己出招
    stateRef.current.autoTarget = null;
    stateRef.current.autoPath = null;
    stateRef.current.actUntil = 0;
    resetJoyVisual();
    if (clearNear) {
      stateRef.current.nearId = null;
      nearLabelRef.current = "";
      setNear(null);
    }
  }
  useEffect(() => {
    if (props.paused) resetInput(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.paused]);
  useEffect(() => {
    const onBlur = () => resetInput(false);
    const onVis = () => { if (document.visibilityState === "hidden") resetInput(false); };
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    // 每次入街道重置隨機種子：樓宇佈局固定，唔會某次重入突然有幢高樓貼住鏡頭
    // 變成大片黑色平面遮晒桌面畫面（桌面闊 FOV 特別明顯）。
    seed = 7;
    const S = stateRef.current;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    } catch {
      setError("呢部機開唔到 3D（WebGL）。可以去「任務」分頁用列表模式繼續玩，進度一樣保存。");
      return;
    }
    // 軟件渲染／低端 GPU 偵測：冇硬件加速嗰陣成個場景會塞住主線程，
    // 自動用流暢畫質（低 pixelRatio、少雨、關非必要光源），唔好入街道凍結。
    const glCtx = renderer.getContext();
    const dbgExt = glCtx.getExtension("WEBGL_debug_renderer_info");
    const rendererName = dbgExt
      ? String(glCtx.getParameter(dbgExt.UNMASKED_RENDERER_WEBGL) ?? "")
      : "";
    const softwareGL = /swiftshader|llvmpipe|software|angle \(google/i.test(rendererName);
    renderer.setPixelRatio(
      softwareGL ? 0.7 : Math.min(window.devicePixelRatio, window.innerWidth > 1100 ? 1.35 : 1.6),
    );
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14; // 繪本 diorama：整體提亮，暖燈跳出
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.touchAction = "none";
    renderer.domElement.setAttribute("aria-label", "3D 香港夜街探索畫面");

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x16264d);
    // 夜景環境反射（材質燈光意見）：濕瀝青／水窪／金屬先有光澤，唔使 HDR 檔
    const nightEnv = makeNightEnvironment(renderer);
    if (nightEnv) {
      scene.environment = nightEnv;
      scene.environmentIntensity = 0.38;
    }
    scene.fog = new THREE.FogExp2(NIGHT_FOG.color, NIGHT_FOG.density); // 柔和霧化，遠景溶入夜空
    // 漸變夜空穹頂：深藍黑頂 → 紫霧 → 粉紅地平線輝光
    {
      const sky = new THREE.Mesh(
        new THREE.SphereGeometry(240, 24, 16),
        new THREE.ShaderMaterial({
          side: THREE.BackSide, depthWrite: false, fog: false,
          vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
          fragmentShader: `varying vec3 vP;
            void main(){
              float h = normalize(vP).y;
              vec3 top = vec3(0.05,0.10,0.28);
              vec3 mid = vec3(0.10,0.17,0.40);
              vec3 hor = vec3(0.12,0.22,0.40);
              vec3 col = mix(hor, mid, smoothstep(-0.08,0.42,h));
              col = mix(col, top, smoothstep(0.25,0.75,h));
              col += vec3(0.55,0.34,0.12) * pow(max(0.0,1.0-abs(h-0.04)*2.6),2.0) * 0.16;
              gl_FragColor = vec4(col,1.0);
            }`,
        }),
      );
      scene.add(sky);
    }
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 320);

    // 霓虹對陰影：環境光壓低、主光加強，陰影面夠深，霓虹同暖燈先跳得起
    scene.add(new THREE.HemisphereLight(0xbcd3ff, 0x5a4030, 0.92)); // 天光冷藍、地光暖啡（環境反射補 fill，唔使咁高）
    const moon = new THREE.DirectionalLight(0xffe3b3, 1.5); // 暖月光做柔和主光，方向感出啲
    moon.position.set(-30, 60, -20);
    scene.add(moon);
    scene.add(new THREE.AmbientLight(0x3a4f85, 0.45)); // 環境反射已補暗部，ambient 收返唔好洗平陰影

    const colliders: AABB[] = [];
    // 海邊夜話動態閘門（v0.14.0）：更樓燈未著封路（h=6），著咗
    // 即時放行（h=0.4，playerBoxApplies 判定行得過）；狀態一變
    // 回傳 true，導航／鏡頭快取即刻失效重建，橙金帶唔會當封路。
    const gateColliders: SceneAABB[] = [];
    let gateStateApplied: boolean | null = null;
    function syncGateColliders(): boolean {
      const open = stateRef.current.nightMarketOpen;
      if (open === gateStateApplied) return false;
      gateStateApplied = open;
      for (const c of gateColliders) c.h = open ? 0.4 : 6;
      return true;
    }
    // 鏡頭專用遮擋（站頂簷篷／招牌）：玩家行得過下面，鏡頭唔准穿入去
    const camBlockers: { minX: number; maxX: number; minZ: number; maxZ: number; yMin: number; yMax: number }[] = [];
    const animated: { obj: THREE.Object3D; fn: (t: number, dt: number) => void }[] = [];
    // LOD：細節物件登記位置，離玩家太遠就隱藏（慳 draw call 同 fill rate）
    const lodItems: { obj: THREE.Object3D; x: number; z: number; dist: number }[] = [];
    const registerLod = (obj: THREE.Object3D, x: number, z: number, dist = 55) => {
      lodItems.push({ obj, x, z, dist });
    };
    // 前景淡出（v0.9.1 P0）：建築／簷篷／招牌／樹冠／細物擋住
    // 鏡頭同黑貓之間嗰陣自動淡到約 12%，唔會成個畫面俾前景遮住。
    // 大件（建築、簷篷、招牌、樹）用盒判定：視線段穿盒或者鏡頭
    // 貼住盒就淡，準過舊版球形估；細物保留球形。
    // 可玩光（標記光環光柱）唔登記，永遠實色——同裝飾光分得清。
    const occluders: {
      x: number; y: number; z: number; r: number; fade: number;
      follow?: THREE.Object3D;
      box?: CameraBox;
      mats: {
        mat: THREE.Material & { opacity: number };
        base: number;
        depthWrite: boolean;
        transparent: boolean;
      }[];
    }[] = [];
    function registerOccluder(
      obj: THREE.Object3D, x: number, y: number, z: number, r = 1.3, follow = false,
      box?: CameraBox,
    ) {
      const mats: (typeof occluders)[number]["mats"] = [];
      obj.traverse((o) => {
        // Mesh 之外，邊線（LineSegments）同 sprite 都要一齊淡：
        // 之前淨淡實體、留低青色／啡色線框，睇落似 debug wireframe。
        const renderable = o as THREE.Mesh & {
          isLine?: boolean;
          isSprite?: boolean;
          isPoints?: boolean;
        };
        if (!renderable.isMesh && !renderable.isLine && !renderable.isSprite && !renderable.isPoints) return;
        const list = Array.isArray(renderable.material) ? renderable.material : [renderable.material];
        const cloned = list.map((m) => {
          const c = m.clone() as THREE.Material & { opacity: number };
          // 常駐 transparent（入場編譯一次）：淡出時先切換會令
          // shader 逐件重編，手機同軟件渲染都會塞住主線程。
          // 實色嗰陣 depthWrite 照寫，排序影響壓到最低。
          c.transparent = true;
          mats.push({
            mat: c,
            base: c.opacity,
            depthWrite: c.depthWrite,
            transparent: true,
          });
          return c;
        });
        renderable.material = Array.isArray(renderable.material) ? cloned : cloned[0]!;
      });
      if (mats.length) {
        occluders.push({ x, y, z, r, fade: 1, mats, follow: follow ? obj : undefined, box });
      }
    }
    // 可爬竹棚（出生點西邊，接住貓道北端）：南斜坡上平台、北斜坡落返街，
    // 金色▲箭嘴 + 「可爬」牌 + 地面光環標記，唔使估邊度爬得。
    const CLIMB = { x: -9.5, z0: 50.7, z1: 57.3, h: 3.25, ramp: 5.2 };
    let tramObj: THREE.Object3D | null = null;
    // 光源預算：非必要點光源登記，畫質降級時逐批關（唔開 shadow map，假影代替）
    const optionalLights: THREE.PointLight[] = [];
    // Instancing 收集器：重複小件（欄杆、露台、竹棚、路軌枕木）合併成一個 draw call
    const instLists = new Map<string, THREE.Matrix4[]>();
    const dummy = new THREE.Object3D();
    const pushInst = (
      key: string, x: number, y: number, z: number,
      ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0,
    ) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(rx, ry, rz);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      const list = instLists.get(key) ?? [];
      list.push(dummy.matrix.clone());
      instLists.set(key, list);
    };
    const buildInst = (key: string, geo: THREE.BufferGeometry, mat: THREE.Material) => {
      const list = instLists.get(key);
      if (!list || list.length === 0) return null;
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.instanceMatrix.needsUpdate = true;
      scene.add(mesh);
      return mesh;
    };

    // 星空 + 月亮
    {
      const n = 700;
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        pos[i * 3] = (rnd() - 0.5) * 320;
        pos[i * 3 + 1] = 45 + rnd() * 80;
        pos[i * 3 + 2] = (rnd() - 0.5) * 320;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      scene.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xfff3d6, size: 0.7, fog: false })));
      const moonSprite = glowSprite("rgba(255,233,184,0.95)", 30);
      moonSprite.position.set(-70, 78, -130);
      scene.add(moonSprite);
    }

    // 地面 / 道路 / 行人路
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(340, 340),
      new THREE.MeshStandardMaterial({ color: 0x1c2c52, roughness: 0.95 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    scene.add(ground);

    const roadTex = canvasTex(256, 256, (g) => {
      g.fillStyle = "#2e4069";
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 900; i++) {
        g.fillStyle = rnd() < 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.25)";
        g.fillRect(rnd() * 256, rnd() * 256, 2, 2);
      }
      // 行車線虛線喺路軌兩邊嘅行車線（x≈±4.35），唔畫喺兩條電車軌
      // 中間——軌道範圍唔應該有路面標線穿過去。
      g.fillStyle = "#ffe9b8";
      g.fillRect(24, 10, 7, 90);
      g.fillRect(225, 10, 7, 90);
    });
    roadTex.wrapS = roadTex.wrapT = THREE.RepeatWrapping;
    roadTex.repeat.set(1, 18);
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(11, 204),
      new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.36, metalness: 0.18 }), // 濕瀝青：低粗糙度食環境反射
    );
    road.rotation.x = -Math.PI / 2;
    road.position.z = 24; // v0.10.0 延伸街道：路面中心北移，覆蓋更樓橫巷
    scene.add(road);
    for (const cz of [-35, 0, 35, 78]) {
      const cross = new THREE.Mesh(
        new THREE.PlaneGeometry(64, 10),
        new THREE.MeshStandardMaterial({ color: 0x2e4069, roughness: 0.4, metalness: 0.15 }),
      );
      cross.rotation.x = -Math.PI / 2;
      cross.position.set(0, 0.01, cz);
      scene.add(cross);
    }
    const walkMat = new THREE.MeshStandardMaterial({ color: 0x8a7a68, roughness: 0.72, metalness: 0.02 }); // 暖石行人路，微濕
    // 行人路磚紋：淨色大平面行緊冇地面參照，磚縫俾速度感同距離感。
    const walkTex = canvasTex(256, 256, (g) => {
      g.fillStyle = "#97836c";
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 700; i++) {
        g.fillStyle = rnd() < 0.5 ? "rgba(255,246,227,0.06)" : "rgba(74,44,26,0.10)";
        g.fillRect(rnd() * 256, rnd() * 256, 3, 3);
      }
      g.strokeStyle = "rgba(74,44,26,0.55)";
      g.lineWidth = 5;
      for (const p of [0, 128, 256]) {
        g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 256); g.stroke();
        g.beginPath(); g.moveTo(0, p); g.lineTo(256, p); g.stroke();
      }
      g.strokeStyle = "rgba(255,246,227,0.18)";
      g.lineWidth = 2;
      for (const p of [4, 132]) {
        g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 256); g.stroke();
        g.beginPath(); g.moveTo(0, p); g.lineTo(256, p); g.stroke();
      }
    });
    walkTex.wrapS = walkTex.wrapT = THREE.RepeatWrapping;
    walkTex.repeat.set(1, 39);
    const walkTopMat = new THREE.MeshStandardMaterial({ map: walkTex, roughness: 0.72, metalness: 0.02 });
    for (const sx of [-8, 8]) {
      const walk = new THREE.Mesh(new THREE.BoxGeometry(5, 0.18, 204), walkMat);
      walk.position.set(sx, 0.09, 24);
      scene.add(walk);
      const walkTop = new THREE.Mesh(new THREE.PlaneGeometry(5, 204), walkTopMat);
      walkTop.rotation.x = -Math.PI / 2;
      walkTop.position.set(sx, 0.185, 24);
      scene.add(walkTop);
    }
    // 路緣光帶：環境冷藍骨架（粉紅留俾招牌同黑貓頸圈，唔同環境撞色）
    for (const [sx, col] of [[-5.65, 0xffb84d], [5.65, 0xffb84d]] as const) { // 路緣暖黃光帶
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.07, 204),
        new THREE.MeshBasicMaterial({ color: col }),
      );
      strip.position.set(sx, 0.2, 24);
      scene.add(strip);
      const halo = reflectionStreak("#ffb84d", 1.5, 204, 0.1);
      halo.position.set(sx - Math.sign(sx) * 0.7, 0.045, 24);
      scene.add(halo);
    }
    // 濕地水窪（高反光暗面 + 霓虹光痕）：只落行車線同行人路，
    // 唔落電車軌道範圍（|x|<3.2），唔好睇落似軌上面有窿。
    for (let i = 0; i < 26; i++) {
      const laneX = [-7.2, -4.5, 4.5, 7.2][i % 4]!;
      const px = laneX + (rnd() - 0.5) * 1.1;
      const pz = (rnd() - 0.5) * 145;
      const puddle = new THREE.Mesh(
        new THREE.CircleGeometry(0.8 + rnd() * 1.5, 20),
        new THREE.MeshStandardMaterial({ color: 0x24365e, roughness: 0.07, metalness: 0.55 }), // 水窪鏡面反光
      );
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.set(px, 0.03, pz);
      puddle.scale.y = 0.55;
      scene.add(puddle);
      const cols = ["#ffb84d", "#ff8fab", "#7fd8c8"];
      const streak = reflectionStreak(cols[i % 3]!, 0.7 + rnd() * 0.8, 3.5 + rnd() * 4, 0.18);
      streak.position.set(px, 0.05, pz + 1.6);
      scene.add(streak);
    }

    // ---------- diorama 底座：成條街坐喺一塊模型底板上面 ----------
    {
      const slabSide = new THREE.MeshStandardMaterial({ color: 0x6b4a3a, roughness: 0.9 });
      const slabTop = new THREE.MeshStandardMaterial({ color: 0x24365e, roughness: 0.95 });
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(35, 1.7, 214),
        [slabSide, slabSide, slabTop, slabSide, slabSide, slabSide],
      );
      slab.position.set(0, -0.88, 24);
      scene.add(slab);
      const trimMat = new THREE.MeshStandardMaterial({ color: 0xfff3d6, roughness: 0.8 });
      for (const tx of [-17.5, 17.5]) {
        const trim = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.22, 214), trimMat);
        trim.position.set(tx, -0.02, 24);
        scene.add(trim);
      }
      for (const tz of [-83, 131]) {
        const trim = new THREE.Mesh(new THREE.BoxGeometry(35, 0.22, 0.35), trimMat);
        trim.position.set(0, -0.02, tz);
        scene.add(trim);
      }
    }
    // ---------- 棒棒糖樹：圓波波樹冠 + 啡樹幹，flat-shaded ----------
    {
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a3a, roughness: 0.95 });
      const leafMats = [0x3e8f5f, 0x4fae72, 0x2e7d5b].map(
        (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, flatShading: true }),
      );
      for (let z = -66; z <= 110; z += 13) {
        for (const sx of [-10.3, 10.3]) {
          if (rnd() < 0.3) continue;
          const tz = z + (rnd() - 0.5) * 4;
          const tree = new THREE.Group();
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 1.7, 7), trunkMat);
          trunk.position.y = 0.85;
          tree.add(trunk);
          const blobs = 2 + Math.floor(rnd() * 2);
          for (let i = 0; i < blobs; i++) {
            const blob = new THREE.Mesh(
              new THREE.IcosahedronGeometry(0.85 - i * 0.16, 1),
              leafMats[Math.floor(rnd() * leafMats.length)]!,
            );
            blob.position.set((rnd() - 0.5) * 0.7, 2.05 + i * 0.55, (rnd() - 0.5) * 0.7);
            tree.add(blob);
          }
          const shadow = new THREE.Mesh(
            new THREE.CircleGeometry(0.95, 18),
            new THREE.MeshBasicMaterial({ color: 0x0a142e, transparent: true, opacity: 0.3, depthWrite: false }),
          );
          shadow.rotation.x = -Math.PI / 2;
          shadow.position.y = 0.04;
          shadow.scale.set(1.25, 0.8, 1);
          tree.add(shadow);
          tree.position.set(sx, 0.18, tz);
          scene.add(tree);
          // 樹冠盒跟返波波實際範圍（闊過樹幹碰撞盒），鏡頭入樹冠即淡出
          registerOccluder(tree, sx, 2.2, tz, 1.7, false, {
            minX: sx - 1.05, maxX: sx + 1.05,
            minZ: tz - 1.05, maxZ: tz + 1.05,
            yMin: 1.1, yMax: 3.9,
          });
          registerLod(tree, sx, tz, 62);
          colliders.push({ minX: sx - 0.34, maxX: sx + 0.34, minZ: tz - 0.34, maxZ: tz + 0.34, h: 3.6 }); // 樹幹連樹冠，貓道高度都唔行得穿
        }
      }
    }
    // ---------- 遠景地標：摩天輪 + 三角塔（low-poly diorama 香港） ----------
    {
      const wheel = new THREE.Group();
      const rimMat = new THREE.MeshBasicMaterial({ color: 0xffd98a });
      const rim = new THREE.Mesh(new THREE.TorusGeometry(11, 0.28, 8, 40), rimMat);
      wheel.add(rim);
      for (let i = 0; i < 6; i++) {
        const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 21.6, 6), rimMat);
        spoke.rotation.z = (i / 6) * Math.PI;
        wheel.add(spoke);
      }
      const cabinCols = [0xff8fab, 0x7fd8c8, 0xffd98a, 0xb48ae8];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const cabin = new THREE.Mesh(
          new THREE.SphereGeometry(0.95, 10, 8),
          new THREE.MeshBasicMaterial({ color: cabinCols[i % 4] }),
        );
        cabin.position.set(Math.cos(a) * 11, Math.sin(a) * 11, 0);
        wheel.add(cabin);
      }
      const legMat = new THREE.MeshStandardMaterial({ color: 0x51648f, roughness: 0.9, flatShading: true });
      for (const lx of [-4.5, 4.5]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 15, 7), legMat);
        leg.position.set(lx, -13.5, 0);
        leg.rotation.z = lx > 0 ? 0.3 : -0.3;
        wheel.add(leg);
      }
      wheel.position.set(34, 21, -108);
      wheel.rotation.y = 0.5;
      scene.add(wheel);
      animated.push({ obj: wheel, fn: (t) => { wheel.rotation.z = t * 0.05; } });
      // 三角塔：收窄塔身 + 交叉光紋
      const tower = new THREE.Group();
      const towerMat = new THREE.MeshStandardMaterial({
        color: 0x5a72a8, roughness: 0.85, flatShading: true,
        emissive: 0x24365e, emissiveIntensity: 0.5,
      });
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 6.5, 44, 4), towerMat);
      shaft.rotation.y = Math.PI / 4;
      shaft.position.y = 22;
      tower.add(shaft);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(1.6, 9, 4), towerMat);
      spire.rotation.y = Math.PI / 4;
      spire.position.y = 48;
      tower.add(spire);
      for (let i = 0; i < 5; i++) {
        const band = new THREE.Mesh(
          new THREE.TorusGeometry(5.6 - i * 0.85, 0.16, 6, 4),
          new THREE.MeshBasicMaterial({ color: 0xffd98a }),
        );
        band.rotation.x = Math.PI / 2;
        band.rotation.z = Math.PI / 4;
        band.position.y = 7 + i * 8.5;
        tower.add(band);
      }
      tower.position.set(-38, 0, -104);
      scene.add(tower);
    }

    // 唐樓群（粉彩 diorama 色票）
    const bases = ["#7a86b8", "#a87a9a", "#6f9aa8", "#8a9a7e", "#b08a6a", "#7a7ab0"];
    const texCache = bases.map((b, i) => buildingTexture(b, 0.32 + i * 0.04));
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x4a3428, roughness: 1 });
    const shopGlow = [0xe88aa8, 0x7fc8d8, 0xf2c97a, 0xb48ae8, 0x8fd8b8]; // 地舖暖櫥窗
    let neonIdx = 0;

    function building(x: number, z: number, w: number, d: number, h: number, faceDir: number) {
      const tex = texCache[Math.floor(rnd() * texCache.length)] ?? texCache[0]!;
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.4 });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, h / 2, z);
      scene.add(mesh);
      // 清晰描邊：啡黑邊線勾住樓身輪廓，霓虹招牌同陰影牆面分得清清楚楚
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(mesh.geometry),
        new THREE.LineBasicMaterial({ color: 0x2a1a12, transparent: true, opacity: 0.55 }),
      );
      edges.position.copy(mesh.position);
      scene.add(edges);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.5, d + 0.4), roofMat);
      roof.position.set(x, h + 0.25, z);
      scene.add(roof);
      colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
      // 前景淡出包埋建築本體（v0.9.1）：鏡頭貼牆嗰陣成幢樓變淡，
      // 唔再一幅牆食晒畫面；樓身、邊線、天台同一盒一齊淡。
      {
        const buildingBox: CameraBox = {
          minX: x - w / 2, maxX: x + w / 2,
          minZ: z - d / 2, maxZ: z + d / 2,
          yMin: 0, yMax: h + 0.5,
        };
        registerOccluder(mesh, x, h / 2, z, Math.max(w, d) / 2, false, buildingBox);
        registerOccluder(edges, x, h / 2, z, Math.max(w, d) / 2, false, buildingBox);
        registerOccluder(roof, x, h + 0.25, z, Math.max(w, d) / 2, false, buildingBox);
        // 露台／欄杆／冷氣機凸出立面嗰層（instanced，逐件淡唔到）：
        // 登記鏡頭遮擋帶，鏡頭唔入嗰層，唔會穿露台睇到入面。
        const facadeX0 = x + faceDir * (w / 2);
        const facadeX1 = x + faceDir * (w / 2 + 1.35);
        camBlockers.push({
          minX: Math.min(facadeX0, facadeX1),
          maxX: Math.max(facadeX0, facadeX1),
          minZ: z - d / 2, maxZ: z + d / 2,
          yMin: 4.9, yMax: h + 0.5,
        });
      }
      // ---- 立面浮雕（立體感來源，全部 instancing 合併）----
      const facadeX = x + faceDir * (w / 2);
      // 每層簷線：橫向凸出嘅線條令平面牆有層次
      for (let fy = 3.4; fy < h - 0.6; fy += 3.2) {
        pushInst("cornice", facadeX + faceDir * 0.14, fy, z, 0, 1, 1, d);
      }
      // 露台：凸出平台 + 欄杆面 + 晾衫
      for (let fy = 5.2; fy < h - 2.2; fy += 3.2) {
        if (rnd() < 0.3) continue;
        const bz = z + (rnd() - 0.5) * Math.max(1, d - 4);
        pushInst("balconySlab", facadeX + faceDir * 0.62, fy, bz);
        pushInst("balconyRail", facadeX + faceDir * 1.18, fy + 0.5, bz);
        pushInst("balconySide", facadeX + faceDir * 0.62, fy + 0.5, bz - 1.28);
        pushInst("balconySide", facadeX + faceDir * 0.62, fy + 0.5, bz + 1.28);
        if (rnd() < 0.55) {
          // 晾衫：彩色布片輕輕搖（LOD 遠隱藏）
          const clothCols = [0xff8fab, 0x8ef4ff, 0xffe9a3, 0xb8f0c8, 0xd8b4fe];
          const cloth = new THREE.Mesh(
            new THREE.PlaneGeometry(0.85, 1.05),
            new THREE.MeshStandardMaterial({
              color: clothCols[Math.floor(rnd() * clothCols.length)],
              roughness: 0.9, side: THREE.DoubleSide,
            }),
          );
          cloth.position.set(facadeX + faceDir * 1.22, fy + 0.55, bz + (rnd() - 0.5) * 1.2);
          cloth.rotation.y = Math.PI / 2;
          scene.add(cloth);
          registerLod(cloth, cloth.position.x, bz, 48);
          const ph = rnd() * 10;
          animated.push({
            obj: cloth,
            fn: (t) => { cloth.rotation.x = Math.sin(t * 1.4 + ph) * 0.16; },
          });
        }
      }
      // 外牆水喉：垂直圓管
      pushInst("pipe", facadeX + faceDir * 0.22, h / 2, z + (rnd() - 0.5) * (d - 2), 0, 1, h, 1);
      // 天台梯屋 + 水箱（剪影層次）
      if (rnd() < 0.75) {
        const hutX = x + (rnd() - 0.5) * 3;
        const hutZ = z + (rnd() - 0.5) * 3;
        pushInst("roofHut", hutX, h + 1.55, hutZ);
        pushInst(
          "hutWin", hutX + faceDir * 1.32, h + 1.6, hutZ,
          faceDir > 0 ? Math.PI / 2 : -Math.PI / 2,
        );
      }
      if (rnd() < 0.5) {
        pushInst("roofTank", x - faceDir * 2.2, h + 1.45, z + (rnd() - 0.5) * 4);
      }
      // 地面接觸陰影（假 AO）：牆腳一條漸變暗帶，令建築「企」喺地面
      const ao = reflectionStreak("#000000", d, 2.6, 0.42);
      (ao.material as THREE.MeshBasicMaterial).blending = THREE.NormalBlending;
      ao.rotation.z = Math.PI / 2;
      ao.position.set(facadeX + faceDir * 1.15, 0.04, z);
      scene.add(ao);
      // 天台霓虹邊 + 航空障礙燈
      {
        const edgeCols = [0xffb84d, 0xff8fab, 0x7fd8c8]; // 天台暖邊
        const edge = new THREE.Mesh(
          new THREE.BoxGeometry(0.16, 0.16, d),
          new THREE.MeshBasicMaterial({ color: edgeCols[Math.floor(rnd() * 3)] }),
        );
        edge.position.set(x + faceDir * (w / 2 + 0.1), h + 0.55, z);
        scene.add(edge);
        if (rnd() < 0.55) {
          const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 3.4, 6), roofMat);
          ant.position.set(x, h + 2.1, z + (rnd() - 0.5) * 3);
          scene.add(ant);
          const beacon = new THREE.Mesh(
            new THREE.SphereGeometry(0.16, 10, 8),
            new THREE.MeshBasicMaterial({ color: 0xffb02e }), // 琥珀：警戒紅獨佔，裝飾唔用
          );
          beacon.position.set(ant.position.x, h + 3.9, ant.position.z);
          scene.add(beacon);
          const ph = rnd() * 10;
          animated.push({ obj: beacon, fn: (t) => { beacon.visible = Math.sin(t * 1.6 + ph) > 0.25; } });
        }
      }
      // 地舖：發光櫥窗 + 簷篷 + 霓虹招牌
      if (rnd() < 0.85) {
        const fx = x + faceDir * (w / 2 + 0.06);
        // 地舖櫥窗啡粗框：霓虹光面同暗牆之間有清晰描邊，唔會糊成一撻光
        const shopFrame = new THREE.Mesh(
          new THREE.PlaneGeometry(Math.min(d - 1.5, 7) + 0.36, 2.96),
          new THREE.MeshBasicMaterial({ color: 0x4a2c1a }),
        );
        shopFrame.position.set(fx - faceDir * 0.02, 1.5, z);
        shopFrame.rotation.y = faceDir > 0 ? Math.PI / 2 : -Math.PI / 2;
        scene.add(shopFrame);
        const glow = new THREE.Mesh(
          new THREE.PlaneGeometry(Math.min(d - 1.5, 7), 2.6),
          new THREE.MeshBasicMaterial({ color: shopGlow[Math.floor(rnd() * shopGlow.length)] }),
        );
        glow.position.set(fx, 1.5, z);
        glow.rotation.y = faceDir > 0 ? Math.PI / 2 : -Math.PI / 2;
        scene.add(glow);
        // 地舖櫥窗同框跟建築一齊前景淡出，唔好樓淡咗剩一撻光面
        {
          const shopBox: CameraBox = {
            minX: fx - 0.25, maxX: fx + 0.25,
            minZ: z - Math.min(d - 1.5, 7) / 2, maxZ: z + Math.min(d - 1.5, 7) / 2,
            yMin: 0, yMax: 3.0,
          };
          registerOccluder(shopFrame, fx, 1.5, z, 3.6, false, shopBox);
          registerOccluder(glow, fx, 1.5, z, 3.6, false, shopBox);
        }
        // 舖面立體化：兩邊柱、凹入黑門口、台階
        for (const pz of [-1, 1]) {
          pushInst(
            "shopPillar",
            x + faceDir * (w / 2 + 0.32), 1.55,
            z + pz * Math.min(d / 2 - 0.7, 3.6),
          );
        }
        const doorwayZ = z + (rnd() - 0.5) * 3;
        pushInst(
          "doorway", fx + faceDir * 0.05, 1.35, doorwayZ,
          faceDir > 0 ? Math.PI / 2 : -Math.PI / 2,
        );
        pushInst("shopStep", x + faceDir * (w / 2 + 0.55), 0.16, doorwayZ);
        const awning = new THREE.Mesh(
          new THREE.BoxGeometry(1.6, 0.12, Math.min(d - 1, 7.5)),
          new THREE.MeshStandardMaterial({ color: [0xd86a5a, 0x3e8f72, 0xe8a84d][Math.floor(rnd() * 3)], roughness: 0.8 }),
        );
        awning.position.set(x + faceDir * (w / 2 + 0.8), 3.1, z);
        awning.rotation.z = faceDir * 0.18;
        scene.add(awning);
        registerOccluder(awning, awning.position.x, awning.position.y, awning.position.z, 2.2, false, {
          minX: awning.position.x - 0.85, maxX: awning.position.x + 0.85,
          minZ: z - Math.min(d - 1, 7.5) / 2, maxZ: z + Math.min(d - 1, 7.5) / 2,
          yMin: 2.8, yMax: 3.45,
        });
        camBlockers.push({
          minX: Math.min(awning.position.x - 0.8, awning.position.x + 0.8),
          maxX: Math.max(awning.position.x - 0.8, awning.position.x + 0.8),
          minZ: z - Math.min(d - 1, 7.5) / 2, maxZ: z + Math.min(d - 1, 7.5) / 2,
          yMin: 2.85, yMax: 3.4,
        });
        // 碰撞補齊（試玩意見）：地舖柱／門口台階凸出牆面嗰截要擋人，
        // 唔好行入門口同牆角入面；簷篷地面行得過、貓道高度先擋。
        {
          const facade = x + faceDir * (w / 2);
          const outer = x + faceDir * (w / 2 + 1.18);
          colliders.push({
            minX: Math.min(facade, outer), maxX: Math.max(facade, outer),
            minZ: z - Math.min(d - 1, 7.5) / 2, maxZ: z + Math.min(d - 1, 7.5) / 2,
            h: 3.1,
          });
          colliders.push({
            minX: awning.position.x - 0.8, maxX: awning.position.x + 0.8,
            minZ: z - Math.min(d - 1, 7.5) / 2, maxZ: z + Math.min(d - 1, 7.5) / 2,
            yMin: 2.85, h: 3.4,
          });
        }
        const [word, color] = NEON[neonIdx++ % NEON.length]!;
        const vertical = rnd() < 0.55;
        const sign = doubleSign(
          vertical ? 1.35 : 5.6, vertical ? 5.6 : 1.35,
          new THREE.MeshBasicMaterial({ map: neonTexCached(word, color, vertical) }), // 背景招牌壓暗約 15%
        );
        sign.position.set(x + faceDir * (w / 2 + 0.85), vertical ? 7.0 : 4.3, z + (rnd() - 0.5) * 2);
        if (vertical) sign.rotation.y = Math.PI / 2;
        else sign.rotation.y = faceDir > 0 ? Math.PI / 2 : -Math.PI / 2;
        scene.add(sign);
        // 招牌背板（厚度）+ 金屬支架連返牆身
        pushInst(
          "signBack",
          sign.position.x - faceDir * 0.12, sign.position.y, sign.position.z,
          0, 0.18, vertical ? 5.75 : 1.5, vertical ? 1.5 : 5.75,
        );
        for (const dy of vertical ? [-2.2, 2.2] : [0]) {
          pushInst(
            "signBracket",
            x + faceDir * (w / 2 + 0.42), sign.position.y + dy, sign.position.z,
            0, 1, 1, 1, 0, Math.PI / 2,
          );
        }

        const halo = glowSprite(color, 5.2);
        halo.position.copy(sign.position);
        halo.material.opacity = 0.1; // 裝飾光（美術）：暗過可玩標記，灰階都分得清
        scene.add(halo);
        // 招牌喺濕地嘅倒影光痕
        const refl = reflectionStreak(color, vertical ? 1.0 : 3.2, 7.5, 0.24);
        refl.position.set(sign.position.x + faceDir * 2.6, 0.05, sign.position.z);
        scene.add(refl);
        // 第二塊細招牌（疊招牌先係香港）
        if (rnd() < 0.6) {
          const [w2, c2] = NEON[Math.floor(rnd() * NEON.length)]!;
          const v2 = !vertical;
          const sign2 = doubleSign(
            v2 ? 1.0 : 3.8, v2 ? 3.8 : 1.0,
            new THREE.MeshBasicMaterial({ map: neonTexCached(w2, c2, v2) }),
          );
          sign2.position.set(x + faceDir * (w / 2 + 0.7), v2 ? 5.6 : 3.35, z + (rnd() - 0.5) * 4);
          sign2.rotation.y = v2 ? Math.PI / 2 : faceDir > 0 ? Math.PI / 2 : -Math.PI / 2;
          scene.add(sign2);
          registerOccluder(sign2, sign2.position.x, sign2.position.y, sign2.position.z, v2 ? 2.0 : 2.2, false, {
            minX: sign2.position.x - 0.35, maxX: sign2.position.x + 0.35,
            minZ: sign2.position.z - (v2 ? 0.65 : 2.0), maxZ: sign2.position.z + (v2 ? 0.65 : 2.0),
            yMin: sign2.position.y - (v2 ? 2.0 : 0.6), yMax: sign2.position.y + (v2 ? 2.0 : 0.6),
          });
          colliders.push({
            minX: sign2.position.x - 0.3, maxX: sign2.position.x + 0.3,
            minZ: sign2.position.z - (v2 ? 0.6 : 1.95), maxZ: sign2.position.z + (v2 ? 0.6 : 1.95),
            yMin: sign2.position.y - (v2 ? 1.95 : 0.55), h: sign2.position.y + (v2 ? 1.95 : 0.55),
          });
          camBlockers.push({
            minX: sign2.position.x - 0.3, maxX: sign2.position.x + 0.3,
            minZ: sign2.position.z - (v2 ? 0.6 : 1.95), maxZ: sign2.position.z + (v2 ? 0.6 : 1.95),
            yMin: sign2.position.y - (v2 ? 1.95 : 0.55), yMax: sign2.position.y + (v2 ? 1.95 : 0.55),
          });
          const halo2 = glowSprite(c2, 5);
          halo2.position.copy(sign2.position);
          halo2.material.opacity = 0.06;
          scene.add(halo2);
        }
        const flickerSeed = rnd() * 10;
        const willFlicker = rnd() < 0.3;
        // 閃爍招牌都要登記遮擋淡出：之前冇登記，鏡頭貼住招牌背面就係一塊黑平面。
        // 閃爍改用顏色明暗，唔再搶 opacity（opacity 歸遮擋淡出管）。
        registerOccluder(sign, sign.position.x, sign.position.y, sign.position.z, vertical ? 2.4 : 2.8, false, {
          minX: sign.position.x - 0.4, maxX: sign.position.x + 0.4,
          minZ: sign.position.z - (vertical ? 0.9 : 2.95),
          maxZ: sign.position.z + (vertical ? 0.9 : 2.95),
          yMin: sign.position.y - (vertical ? 2.95 : 0.85),
          yMax: sign.position.y + (vertical ? 2.95 : 0.85),
        });
        camBlockers.push({
          minX: sign.position.x - 0.35, maxX: sign.position.x + 0.35,
          minZ: sign.position.z - (vertical ? 0.85 : 2.9),
          maxZ: sign.position.z + (vertical ? 0.85 : 2.9),
          yMin: sign.position.y - (vertical ? 2.9 : 0.8),
          yMax: sign.position.y + (vertical ? 2.9 : 0.8),
        });
        // 招牌連背板支架：地面頭頂行得過，貓道高度唔准穿過去
        colliders.push({
          minX: sign.position.x - 0.35, maxX: sign.position.x + 0.35,
          minZ: sign.position.z - (vertical ? 0.85 : 2.9),
          maxZ: sign.position.z + (vertical ? 0.85 : 2.9),
          yMin: sign.position.y - (vertical ? 2.9 : 0.8),
          h: sign.position.y + (vertical ? 2.9 : 0.8),
        });
        if (willFlicker) {
          animated.push({
            obj: sign,
            fn: (t) => {
              const dim = Math.sin(t * 13 + flickerSeed) > 0.92 ? 0.35 : 1;
              sign.traverse((o) => {
                const mesh = o as THREE.Mesh;
                if (!mesh.isMesh) return;
                (mesh.material as THREE.MeshBasicMaterial).color.setScalar(dim);
              });
            },
          });
        }
      }
      // 冷氣機（v0.9.2 共用）：唔再逐部一個 mesh 連新材質，
      // 全部入 instancing 收集器，共用同一 geometry／材質；
      // 按街道分四段，遠段成段隱藏（見 instancing 建造處）。
      for (let i = 0; i < 3; i++) {
        if (rnd() < 0.5) continue;
        const acZ = z + (rnd() - 0.5) * (d - 2);
        const band = Math.max(0, Math.min(3, Math.floor((acZ + 74) / 37)));
        pushInst(
          `acUnit${band}`,
          x + faceDir * (w / 2 + 0.3),
          4 + rnd() * (h - 6),
          acZ,
        );
      }
    }

    for (const side of [-1, 1]) {
      let z = -74;
      while (z < 118) {
        const d = 9 + rnd() * 6;
        const cz = z + d / 2;
        const nearCross = [-35, 0, 35, 78].some((c) => Math.abs(cz - c) < 8);
        const nearCase =
          (side < 0 && Math.abs(cz - 38) < 9) || (side > 0 && Math.abs(cz + 2) < 10);
        if (!nearCross && !nearCase) {
          // 樓面至少退到 |x|≥11，出生點附近封頂高度：桌面闊 FOV 下牆面唔會
          // 貼住鏡頭變成大片黑色平面食晒半個畫面。
          const bh = cz > 42 ? 13 + rnd() * 8 : 13 + rnd() * 22;
          building(side * (17.5 + rnd() * 1.5), cz, 10 + rnd() * 3, d - 0.6, bh, -side);
          // 後排高樓剪影（有自發光窗紋，唔係黑 slab；登記碰撞，鏡頭唔穿入）
          if (rnd() < 0.8) {
            const h2 = 26 + rnd() * 26;
            const btex = texCache[Math.floor(rnd() * texCache.length)];
            const back = new THREE.Mesh(
              new THREE.BoxGeometry(14, h2, d),
              new THREE.MeshStandardMaterial({
                map: btex, roughness: 1,
                emissive: 0xffffff, emissiveMap: btex, emissiveIntensity: 0.32,
              }),
            );
            const bx = side * 32;
            const bz = cz + (rnd() - 0.5) * 4;
            back.position.set(bx, h2 / 2, bz);
            scene.add(back);
            colliders.push({ minX: bx - 7, maxX: bx + 7, minZ: bz - d / 2, maxZ: bz + d / 2, h: h2 });
          }
        }
        z += d;
      }
    }

    // ---------- 遠景層次：三層天際線 + 山脊 + 海港輝光（視差深度）----------
    {
      const layers: [number, number, number][] = [
        [98, 34, 0],
        [128, 48, 1],
        [162, 64, 2],
      ];
      for (const [radius, maxH, mi] of layers) {
        for (let a = 0; a < Math.PI * 2; a += 0.16 + rnd() * 0.1) {
          // 街道兩端留缺口，唔好封死視線盡頭
          const x = Math.sin(a) * radius;
          const z = Math.cos(a) * radius;
          if (Math.abs(x) < 16 && Math.abs(z) > radius - 4) continue;
          const h = 18 + rnd() * maxH;
          pushInst(`skyline${mi}`, x, h / 2, z, a, 10 + rnd() * 10, h, 10 + rnd() * 8);
        }
      }
      // 山脊剪影（太平山式層疊）
      const ridgeMat = new THREE.MeshBasicMaterial({ color: 0x24365e });
      for (const [mx, mz, ms] of [[-135, -120, 1.2], [125, -135, 1.45], [-150, 60, 1.1], [145, 85, 1.3]] as const) {
        const ridge = new THREE.Mesh(new THREE.ConeGeometry(62 * ms, 42 * ms, 7), ridgeMat);
        ridge.position.set(mx, 12 * ms, mz);
        ridge.scale.z = 0.55;
        scene.add(ridge);
      }
      // 遠處海港/對岸燈火輝光
      for (const [gx, gz, col] of [[0, -175, "#ffb84d"], [-160, -40, "#ff8fab"], [165, 20, "#b48ae8"]] as const) {
        const glow = glowSprite(col, 90);
        glow.position.set(gx, 16, gz);
        glow.material.opacity = 0.16;
        scene.add(glow);
      }
    }

    // ---------- 行人天橋（跨街立體層，玩家喺橋底行過）----------
    {
      const bridge = new THREE.Group();
      const deckMat = new THREE.MeshStandardMaterial({ color: 0x51648f, roughness: 0.85, metalness: 0.05, flatShading: true });
      const deck = new THREE.Mesh(new THREE.BoxGeometry(25, 0.4, 2.9), deckMat);
      deck.position.set(0, 5.5, 18);
      bridge.add(deck);
      for (const dz of [-1.35, 1.35]) {
        const parapet = new THREE.Mesh(new THREE.BoxGeometry(25, 0.85, 0.16), deckMat);
        parapet.position.set(0, 6.1, 18 + dz);
        bridge.add(parapet);
        const neonEdge = new THREE.Mesh(
          new THREE.BoxGeometry(25, 0.09, 0.09),
          new THREE.MeshBasicMaterial({ color: dz < 0 ? 0xffb84d : 0xff8fab }),
        );
        neonEdge.position.set(0, 6.58, 18 + dz);
        bridge.add(neonEdge);
        const underGlow = new THREE.Mesh(
          new THREE.BoxGeometry(25, 0.07, 0.07),
          new THREE.MeshBasicMaterial({ color: dz < 0 ? 0xffd98a : 0xffb84d }),
        );
        underGlow.position.set(0, 5.26, 18 + dz);
        bridge.add(underGlow);
      }
      // 欄杆柱（instancing）
      for (let bx = -12; bx <= 12; bx += 1.2) {
        pushInst("railPost", bx, 6.15, 18 - 1.35);
        pushInst("railPost", bx, 6.15, 18 + 1.35);
      }
      // 橋柱 + 樓梯（兩端落返行人路）
      for (const px of [-11.6, 11.6]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.85, 5.5, 2.2), deckMat);
        pillar.position.set(px, 2.75, 18);
        bridge.add(pillar);
        registerOccluder(pillar, px, 2.75, 18, 1.7);
        colliders.push({ minX: px - 0.55, maxX: px + 0.55, minZ: 16.8, maxZ: 19.2 });
        for (let step = 0; step < 9; step++) {
          pushInst(
            "bridgeStep",
            Math.sign(px) * 10.9,
            5.1 - step * 0.58,
            18 + (step % 2 === 0 ? 2.1 : 2.1) + step * 0.62,
          );
        }
      }
      // 橋底橫額招牌（有厚度）
      const bridgeSign = new THREE.Mesh(
        new THREE.PlaneGeometry(6.8, 1.35),
        new THREE.MeshBasicMaterial({ map: neonTexCached("夜巡天橋", "#2ec4d8", false), side: THREE.DoubleSide }),
      );
      bridgeSign.position.set(0, 4.35, 18);
      bridge.add(bridgeSign);
      registerOccluder(bridgeSign, 0, 4.35, 18, 3.6);
      const bridgeSignBack = new THREE.Mesh(
        new THREE.BoxGeometry(6.95, 1.5, 0.16),
        new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.85, metalness: 0.05 }),
      );
      bridgeSignBack.position.set(0, 4.35, 17.9);
      bridge.add(bridgeSignBack);
      registerOccluder(bridgeSignBack, 0, 4.35, 17.9, 3.6);
      // 天橋導引光帶：橋底地面一條冷青光帶，箭嘴指向街道深處，行過天橋唔會迷路
      const guideStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.04, 22),
        new THREE.MeshBasicMaterial({ color: 0x00c8ff, transparent: true, opacity: 0.75 }),
      );
      guideStrip.position.set(0, 0.07, 18);
      bridge.add(guideStrip);
      const guideHalo = reflectionStreak("#00c8ff", 1.6, 22, 0.16);
      guideHalo.position.set(0, 0.05, 18);
      bridge.add(guideHalo);
      for (const az of [25, 18, 11]) {
        const arrow = new THREE.Mesh(
          new THREE.ConeGeometry(0.42, 0.95, 4),
          new THREE.MeshBasicMaterial({ color: 0x2ec4d8, transparent: true, opacity: 0.9 }),
        );
        arrow.rotation.x = -Math.PI / 2;
        arrow.rotation.y = Math.PI / 4;
        arrow.scale.y = 1;
        arrow.position.set(0, 0.09, az);
        bridge.add(arrow);
        const ph = az;
        animated.push({
          obj: arrow,
          fn: (t) => {
            (arrow.material as THREE.MeshBasicMaterial).opacity =
              0.45 + (Math.sin(t * 2.6 - ph * 0.55) * 0.5 + 0.5) * 0.55;
          },
        });
      }
      scene.add(bridge);
      // 橋面登記鏡頭遮擋：鏡頭唔准穿入橋面變黑平面，俾橋截停就停喺橋前
      camBlockers.push({ minX: -12.5, maxX: 12.5, minZ: 16.4, maxZ: 19.6, yMin: 5.25, yMax: 6.65 });
    }

    // ---------- 竹棚圍板（香港地盤標誌，立體格柵）----------
    {
      const scaffold = new THREE.Group();
      const sx = -9.9;
      const sz = 54;
      // 竹棚簡化：竿疏啲、對比低啲，唔同霓虹招牌搶眼（instancing 照用）
      for (let i = 0; i <= 3; i++) {
        pushInst("bambooV", sx, 3.1, sz - 3 + i * 2, 0, 1, 6.2, 1);
        pushInst("bambooV", sx - 1.1, 3.1, sz - 3 + i * 2, 0, 1, 6.2, 1);
      }
      for (const hy of [0.8, 3.1, 5.6]) {
        pushInst("bambooH", sx, hy, sz, 0, 1, 6.4, 1, Math.PI / 2, 0);
        pushInst("bambooH", sx - 1.1, hy, sz, 0, 1, 6.4, 1, Math.PI / 2, 0);
      }
      pushInst("bambooDiag", sx, 3.1, sz, 0, 1, 7.4, 1, 0.72, 0);
      // 綠色安全網（半透明）
      const net = new THREE.Mesh(
        new THREE.PlaneGeometry(6.2, 5.6),
        new THREE.MeshBasicMaterial({
          color: 0x14503c, transparent: true, opacity: 0.22, side: THREE.DoubleSide,
        }),
      );
      net.position.set(sx + 0.08, 3.1, sz);
      net.rotation.y = Math.PI / 2;
      scaffold.add(net);
      // 圍板 + 警示燈
      const hoarding = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 2.3, 6.4),
        new THREE.MeshStandardMaterial({ color: 0x1c3049, roughness: 0.8 }),
      );
      hoarding.position.set(sx + 0.55, 1.15, sz);
      scaffold.add(hoarding);
      for (const dz of [-2.6, 0, 2.6]) {
        const warn = new THREE.Mesh(
          new THREE.SphereGeometry(0.14, 10, 8),
          new THREE.MeshBasicMaterial({ color: 0xffb02e }), // 琥珀警示：純紅留俾警戒
        );
        warn.position.set(sx + 0.7, 2.55, sz + dz);
        scaffold.add(warn);
        const ph = dz;
        animated.push({
          obj: warn,
          fn: (t) => { warn.visible = Math.sin(t * 2.4 + ph) > -0.2; },
        });
      }
      scene.add(scaffold);
      registerOccluder(scaffold, sx + 0.3, 1.7, sz, 3.6);
      // 可爬竹棚：木板平台 + 南北斜坡（南邊接貓道北端），金色▲箭嘴逐級上，
      // 「可爬」小牌 + 斜坡腳金色光環——環境自己講明爬得，唔使 UI 教。
      {
        const plankMat = new THREE.MeshStandardMaterial({ color: 0x6b5636, roughness: 0.9 });
        const platform = new THREE.Mesh(
          new THREE.BoxGeometry(1.9, 0.14, CLIMB.z1 - CLIMB.z0), plankMat,
        );
        platform.position.set(CLIMB.x, CLIMB.h, (CLIMB.z0 + CLIMB.z1) / 2);
        scene.add(platform);
        // A1：平台要登記鏡頭盒（薄遮擋，鏡頭抬上頂）+ 盒形淡出。
        // 舊版淨係球形淡出（中心半徑 3.2），鏡頭喺平台底遠端
        // 完全唔淡、又冇碰撞截停，成個畫面就係平台底黑平面。
        const platformBox: CameraBox = {
          minX: CLIMB.x - 0.95, maxX: CLIMB.x + 0.95,
          minZ: CLIMB.z0, maxZ: CLIMB.z1,
          yMin: CLIMB.h - 0.12, yMax: CLIMB.h + 0.12,
        };
        registerOccluder(platform, CLIMB.x, CLIMB.h, (CLIMB.z0 + CLIMB.z1) / 2, 3.2, false, platformBox);
        camBlockers.push({ ...platformBox });
        for (const ex of [-0.92, 0.92]) {
          const edge = new THREE.Mesh(
            new THREE.BoxGeometry(0.08, 0.08, CLIMB.z1 - CLIMB.z0),
            new THREE.MeshBasicMaterial({ color: LAYER.catGold }),
          );
          edge.position.set(CLIMB.x + ex, CLIMB.h + 0.1, (CLIMB.z0 + CLIMB.z1) / 2);
          scene.add(edge);
        }
        const rampLen = Math.hypot(CLIMB.ramp, CLIMB.h);
        const rampAng = Math.atan2(CLIMB.h, CLIMB.ramp);
        for (const south of [true, false]) {
          const ramp = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, rampLen), plankMat);
          ramp.position.set(
            CLIMB.x, CLIMB.h / 2,
            south ? CLIMB.z0 - CLIMB.ramp / 2 : CLIMB.z1 + CLIMB.ramp / 2,
          );
          ramp.rotation.x = south ? -rampAng : rampAng;
          scene.add(ramp);
          registerOccluder(ramp, ramp.position.x, ramp.position.y, ramp.position.z, 2.6, false, {
            minX: CLIMB.x - 0.95, maxX: CLIMB.x + 0.95,
            minZ: south ? CLIMB.z0 - CLIMB.ramp : CLIMB.z1,
            maxZ: south ? CLIMB.z0 : CLIMB.z1 + CLIMB.ramp,
            yMin: 0, yMax: CLIMB.h + 0.12,
          });
          // A1：斜坡分段登記鏡頭盒跟住坡面高度，鏡頭唔入坡底
          for (let seg = 0; seg < 4; seg++) {
            const f0 = seg / 4;
            const f1 = (seg + 1) / 4;
            const zA = south
              ? CLIMB.z0 - CLIMB.ramp + CLIMB.ramp * f0
              : CLIMB.z1 + CLIMB.ramp * f0;
            const zB = south
              ? CLIMB.z0 - CLIMB.ramp + CLIMB.ramp * f1
              : CLIMB.z1 + CLIMB.ramp * f1;
            const yA = CLIMB.h * (south ? f0 : 1 - f0);
            const yB = CLIMB.h * (south ? f1 : 1 - f1);
            camBlockers.push({
              minX: CLIMB.x - 0.95, maxX: CLIMB.x + 0.95,
              minZ: Math.min(zA, zB), maxZ: Math.max(zA, zB),
              yMin: Math.min(yA, yB) - 0.12, yMax: Math.max(yA, yB) + 0.12,
            });
          }
          const foot = new THREE.Mesh(
            new THREE.TorusGeometry(0.72, 0.05, 8, 32),
            new THREE.MeshBasicMaterial({ color: LAYER.catGold, transparent: true, opacity: 0.85 }),
          );
          foot.rotation.x = Math.PI / 2;
          foot.position.set(CLIMB.x, 0.09, south ? CLIMB.z0 - CLIMB.ramp - 0.5 : CLIMB.z1 + CLIMB.ramp + 0.5);
          scene.add(foot);
          const fph = south ? 0 : 2;
          animated.push({
            obj: foot,
            fn: (t) => {
              const sc = 1 + Math.sin(t * 2.8 + fph) * 0.15;
              foot.scale.set(sc, sc, 1);
            },
          });
        }
        // 金色▲箭嘴三級：貼喺圍板向街嗰面，逐級升高指向平台
        const chevMat = new THREE.MeshBasicMaterial({
          color: LAYER.catGold, transparent: true, opacity: 0.95,
        });
        for (let i = 0; i < 3; i++) {
          const chev = new THREE.Group();
          for (const sgn of [-1, 1]) {
            const arm = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.62), chevMat);
            arm.position.set(0, 0, sgn * 0.2);
            arm.rotation.x = sgn * 0.78;
            chev.add(arm);
          }
          chev.position.set(sx + 0.72, 0.85 + i * 0.85, sz);
          scene.add(chev);
          const cph = i * 0.9;
          animated.push({
            obj: chev,
            fn: (t) => { chev.position.y = 0.85 + i * 0.85 + Math.sin(t * 2.4 - cph) * 0.07; },
          });
        }
        const climbSign = new THREE.Mesh(
          new THREE.PlaneGeometry(1.7, 0.44),
          new THREE.MeshBasicMaterial({
            map: neonTexCached("可爬竹棚", "#ffc23c", false), side: THREE.DoubleSide,
          }),
        );
        climbSign.position.set(sx + 0.75, CLIMB.h + 0.65, sz);
        climbSign.rotation.y = Math.PI / 2;
        scene.add(climbSign);
        const climbGlow = glowSprite("#ffc23c", 3.2);
        climbGlow.position.copy(climbSign.position);
        climbGlow.material.opacity = 0.4;
        scene.add(climbGlow);
      }
      colliders.push({ minX: sx - 0.4, maxX: sx + 0.85, minZ: sz - 3.3, maxZ: sz + 3.3, h: CLIMB.h });
    }

    // ---------- 電車路軌 + 架空電纜 + 幽靈電車 ----------
    {
      // 香港電車軌係嵌喺路面入面：混凝土軌床同路面齊平，鋼軌只凸少少，
      // 冇外露枕木（枕木係火車軌，擺喺馬路中間就係擺位錯）。
      // 雙線軌心 x=±1.9、軌距 1.44，軌床闊 2.3，兩邊留行車線俾車泊。
      const bedMat = new THREE.MeshStandardMaterial({ color: 0x3a4a73, roughness: 0.55, metalness: 0.08 });
      for (const bx of [-1.9, 1.9]) {
        const bed = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.04, 204), bedMat);
        bed.position.set(bx, 0.02, 24);
        scene.add(bed);
        // 軌床邊線：等玩家一眼分到軌道範圍同行車線
        for (const ex of [bx - 1.15, bx + 1.15]) {
          const edge = new THREE.Mesh(
            new THREE.BoxGeometry(0.07, 0.045, 204),
            new THREE.MeshBasicMaterial({ color: 0xd8c9a8 }),
          );
          edge.position.set(ex, 0.022, 24);
          scene.add(edge);
        }
      }
      const railMat = new THREE.MeshStandardMaterial({ color: 0x9fb4c8, roughness: 0.25, metalness: 0.9 });
      for (const rx of [-2.62, -1.18, 1.18, 2.62]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 204), railMat);
        rail.position.set(rx, 0.055, 24);
        scene.add(rail);
      }
      // 架空電纜：接觸線喺每條軌正上方，橫跨線由兩邊行人路嘅柱拉住，
      // 唔再有冇柱支撐、浮喺半空嘅橫臂。
      const wireMat = new THREE.MeshBasicMaterial({ color: 0x0d1020 });
      for (const wx of [-1.9, 1.9]) {
        const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 204, 5), wireMat);
        wire.rotation.x = Math.PI / 2;
        wire.position.set(wx, 6.3, 24);
        scene.add(wire);
      }
      const poleMat2 = new THREE.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.6, metalness: 0.5 });
      for (let pz = -70; pz <= 110; pz += 20) {
        for (const px of [-5.9, 5.9]) {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 6.8, 8), poleMat2);
          pole.position.set(px, 3.4, pz);
          scene.add(pole);
          registerOccluder(pole, px, 3.4, pz, 0.7);
          colliders.push({ minX: px - 0.18, maxX: px + 0.18, minZ: pz - 0.18, maxZ: pz + 0.18, h: 6.8 });
        }
        const span = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 11.8, 5), wireMat);
        span.rotation.z = Math.PI / 2;
        span.position.set(0, 6.55, pz);
        scene.add(span);
        // 吊線：橫跨線垂落接觸線
        for (const wx of [-1.9, 1.9]) {
          const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.25, 4), wireMat);
          drop.position.set(wx, 6.42, pz);
          scene.add(drop);
        }
      }
      // 幽靈電車：半透明、冇碰撞，定時滑過街道（街頭傳聞實體化）
      const tram = new THREE.Group();
      const tramMat = new THREE.MeshStandardMaterial({
        color: 0x9fd8c8, roughness: 0.6, metalness: 0.05,
        transparent: true, opacity: 0.58, emissive: 0x2e8f7a, emissiveIntensity: 0.75, // 幽靈電車薄荷綠
      });
      const tramBody = new THREE.Mesh(new THREE.BoxGeometry(2.15, 2.5, 8.6), tramMat);
      tramBody.position.y = 1.85;
      tram.add(tramBody);
      const tramRoof = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.32, 8.9), tramMat);
      tramRoof.position.y = 3.25;
      tram.add(tramRoof);
      const winMat = new THREE.MeshBasicMaterial({ color: 0xffe9b8, transparent: true, opacity: 0.92 }); // 暖黃車窗
      for (let i = 0; i < 5; i++) {
        for (const wx of [-1.09, 1.09]) {
          const win = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.95), winMat);
          win.position.set(wx, 2.25, -3.2 + i * 1.6);
          win.rotation.y = wx > 0 ? Math.PI / 2 : -Math.PI / 2;
          tram.add(win);
        }
      }
      const tramSign = new THREE.Mesh(
        new THREE.PlaneGeometry(1.7, 0.55),
        new THREE.MeshBasicMaterial({ map: neonTexCached("叮叮", LAYER.tramCyan, false), transparent: true, opacity: 0.95 }),
      );
      tramSign.position.set(0, 2.7, -4.32);
      tramSign.rotation.y = Math.PI;
      tram.add(tramSign);
      const pantograph = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.5, 0.08), tramMat);
      pantograph.position.set(0, 4.1, 0);
      pantograph.rotation.x = 0.5;
      tram.add(pantograph);
      const tramGlow = glowSprite(LAYER.tramCyan, 6);
      tramGlow.position.set(0, 1.4, -4.6);
      tramGlow.material.opacity = 0.6;
      tram.add(tramGlow);
      const tramRefl = reflectionStreak(LAYER.tramCyan, 2.2, 10, 0.34);
      tramRefl.position.set(0, 0.05, 1.5);
      tram.add(tramRefl);
      tram.position.set(1.9, 0, 95);
      scene.add(tram);
      tramObj = tram;
      // 電車擋住鏡頭嗰陣半透明（跟住車身郁），唔會成幅畫面俾車遮住黑貓
      registerOccluder(tram, 1.9, 1.9, 95, 4.8, true);
      animated.push({
        obj: tram,
        fn: (t) => {
          const cycle = (t % 46) / 46;
          // 46 秒一班：駛入、滑過成條街、消失喺霧入面，之後等下一班
          tram.position.z = cycle < 0.62 ? 92 - (cycle / 0.62) * 184 : 95;
          tram.visible = cycle < 0.62;
        },
      });
    }

    // ---------- 斑馬線 / 沙井 / 排水渠（地面立體細節）----------
    {
      for (const cz of [-35, 0, 35, 78]) {
        for (let i = 0; i < 6; i++) {
          // 斑馬線係油漆：薄薄一層貼路面，過軌嗰陣喺軌床上面、鋼軌下面，
          // 唔係一塊塊板壓住路軌。
          pushInst("zebra", -4.4 + i * 1.76, 0.046, cz);
        }
      }
      for (let i = 0; i < 12; i++) {
        const mh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.42, 0.42, 0.05, 18),
          new THREE.MeshStandardMaterial({ color: 0x232a3d, roughness: 0.6, metalness: 0.6 }),
        );
        mh.position.set((i % 2 ? 1 : -1) * (3.9 + rnd() * 0.9), 0.04, -68 + i * 12 + rnd() * 5);
        scene.add(mh);
        registerLod(mh, mh.position.x, mh.position.z, 42);
      }
      for (const gx of [-5.25, 5.25]) {
        const drain = new THREE.Mesh(
          new THREE.BoxGeometry(0.4, 0.05, 204),
          new THREE.MeshStandardMaterial({ color: 0x0a0e1e, roughness: 0.4, metalness: 0.5 }),
        );
        drain.position.set(gx, 0.03, 24);
        scene.add(drain);
      }
    }

    // ---------- 跨街電線 + 燈籠（前景框架層）----------
    {
      // 裝飾燈籠唔用金色（金色燈籠 = 可玩支線），細粒暗光，唔同標記撞樣
      const lanternCols = ["#ff5c8a", "#2ec4d8", "#9a6ae0", "#ff7a1a"];
      for (const wz of [98, 46, 8, -26]) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-11, 8.6, wz),
          new THREE.Vector3(-4, 7.5, wz + 0.8),
          new THREE.Vector3(3, 7.4, wz - 0.6),
          new THREE.Vector3(11, 8.8, wz),
        ]);
        const wire = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 20, 0.028, 5),
          new THREE.MeshBasicMaterial({ color: 0x0d1020 }),
        );
        scene.add(wire);
        for (let i = 0; i < 7; i++) {
          const pt = curve.getPoint(0.12 + i * 0.125);
          const col = lanternCols[(i + (wz > 0 ? 0 : 1)) % lanternCols.length]!;
          const lantern = new THREE.Mesh(
            new THREE.SphereGeometry(0.23, 12, 10),
            new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(0.72) }),
          );
          lantern.scale.y = 0.82;
          lantern.position.set(pt.x, pt.y - 0.42, pt.z);
          scene.add(lantern);
          const halo = glowSprite(col, 1.35);
          halo.position.copy(lantern.position);
          halo.material.opacity = 0.08; // 裝飾燈籠光：唔同支線金燈籠撞樣
          scene.add(halo);
          registerLod(lantern, pt.x, pt.z, 58);
          registerLod(halo, pt.x, pt.z, 58);
          const ph = rnd() * 10;
          const baseY = lantern.position.y;
          animated.push({
            obj: lantern,
            fn: (t) => {
              lantern.position.y = baseY + Math.sin(t * 1.2 + ph) * 0.07;
              halo.position.y = lantern.position.y;
            },
          });
        }
      }
    }

    // ---------- 街頭道具（有體積，貼牆邊唔擋任務點）----------
    {
      const crateMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.9 });
      const crateMat2 = new THREE.MeshStandardMaterial({ color: 0x274b73, roughness: 0.8 });
      const crateStacks: [number, number][] = [[-10.1, 24], [10.1, -12], [-10.1, -46]];
      for (const [cx, cz] of crateStacks) {
        const g = new THREE.Group();
        for (let i = 0; i < 4; i++) {
          const crate = new THREE.Mesh(
            new THREE.BoxGeometry(0.95, 0.62, 0.95),
            i % 2 ? crateMat2 : crateMat,
          );
          crate.position.set((i % 2) * 0.35 - 0.15, 0.31 + Math.floor(i / 2) * 0.64, (rnd() - 0.5) * 0.4);
          crate.rotation.y = rnd() * 0.5;
          g.add(crate);
        }
        g.position.set(cx, 0.18, cz);
        scene.add(g);
        registerLod(g, cx, cz, 46);
        registerOccluder(g, cx, 0.9, cz, 1.25);
        colliders.push({ minX: cx - 0.7, maxX: cx + 0.7, minZ: cz - 0.7, maxZ: cz + 0.7, h: 1.6 });
      }
      // 垃圾桶
      for (const [bx, bz] of [[10.1, 48], [-10.1, -40], [10.1, -58]] as const) {
        const bin = new THREE.Group();
        const body = new THREE.Mesh(
          new THREE.CylinderGeometry(0.42, 0.36, 1.05, 14),
          new THREE.MeshStandardMaterial({ color: 0x2a6b4f, roughness: 0.6, metalness: 0.4 }),
        );
        body.position.y = 0.53;
        bin.add(body);
        const lid = new THREE.Mesh(
          new THREE.CylinderGeometry(0.46, 0.46, 0.1, 14),
          new THREE.MeshStandardMaterial({ color: 0x1d4d38, roughness: 0.6 }),
        );
        lid.position.y = 1.1;
        bin.add(lid);
        bin.position.set(bx, 0.18, bz);
        scene.add(bin);
        registerLod(bin, bx, bz, 46);
        registerOccluder(bin, bx, 0.7, bz, 0.95);
        colliders.push({ minX: bx - 0.5, maxX: bx + 0.5, minZ: bz - 0.5, maxZ: bz + 0.5, h: 1.4 });
      }
      // 雪糕筒（竹棚同路口）
      for (const [cx, cz] of [[-8.9, 50.2], [-8.9, 57.8], [5.9, 31.5], [-5.9, -31.5]] as const) {
        const cone = new THREE.Group();
        const coneBody = new THREE.Mesh(
          new THREE.ConeGeometry(0.3, 0.78, 14),
          new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.7 }),
        );
        coneBody.position.y = 0.42;
        cone.add(coneBody);
        const stripe = new THREE.Mesh(
          new THREE.CylinderGeometry(0.19, 0.24, 0.16, 14),
          new THREE.MeshBasicMaterial({ color: 0xf2f4ff }),
        );
        stripe.position.y = 0.45;
        cone.add(stripe);
        cone.position.set(cx, 0.05, cz);
        scene.add(cone);
        registerLod(cone, cx, cz, 44);
        registerOccluder(cone, cx, 0.45, cz, 0.8);
        colliders.push({ minX: cx - 0.3, maxX: cx + 0.3, minZ: cz - 0.3, maxZ: cz + 0.3, h: 0.85 });
      }
      // 生果檔木箱 + 橙
      {
        const stall = new THREE.Group();
        for (let i = 0; i < 3; i++) {
          const crate = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.5, 0.9), crateMat);
          crate.position.set(0, 0.43, -1.05 + i * 1.05);
          stall.add(crate);
          for (let j = 0; j < 6; j++) {
            const orange = new THREE.Mesh(
              new THREE.SphereGeometry(0.13, 10, 8),
              new THREE.MeshStandardMaterial({
                color: [0xff8c1a, 0xffd23c, 0xd94f4f][i]!,
                roughness: 0.55,
              }),
            );
            orange.position.set((rnd() - 0.5) * 0.7, 0.78, -1.05 + i * 1.05 + (rnd() - 0.5) * 0.55);
            stall.add(orange);
          }
        }
        const stallLamp = glowSprite("#ffd23c", 3.4);
        stallLamp.position.set(0.6, 1.9, 0);
        stallLamp.material.opacity = 0.2; // 裝飾光調暗
        stall.add(stallLamp);
        stall.position.set(-10.05, 0.18, 12);
        scene.add(stall);
        registerLod(stall, -10.05, 12, 48);
        registerOccluder(stall, -10.05, 0.8, 12, 1.7);
        colliders.push({ minX: -10.7, maxX: -9.4, minZ: 10.4, maxZ: 13.6, h: 1.4 });
      }
      // 泊低嘅電單車
      {
        const scooter = new THREE.Group();
        const bodyMat = new THREE.MeshStandardMaterial({ color: 0xb81c5e, roughness: 0.35, metalness: 0.5 });
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 1.55), bodyMat);
        body.position.y = 0.58;
        scooter.add(body);
        const seat = new THREE.Mesh(
          new THREE.BoxGeometry(0.4, 0.16, 0.85),
          new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.9 }),
        );
        seat.position.set(0, 0.92, -0.25);
        scooter.add(seat);
        const shield = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.85, 0.12), bodyMat);
        shield.position.set(0, 0.95, 0.72);
        shield.rotation.x = -0.25;
        scooter.add(shield);
        for (const wz of [0.78, -0.72]) {
          const wheel = new THREE.Mesh(
            new THREE.CylinderGeometry(0.3, 0.3, 0.14, 16),
            new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.9 }),
          );
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(0, 0.3, wz);
          scooter.add(wheel);
        }
        scooter.position.set(10.0, 0.18, 34);
        scooter.rotation.y = 0.12;
        scene.add(scooter);
        registerLod(scooter, 10.0, 34, 48);
        registerOccluder(scooter, 10.0, 0.8, 34, 1.5);
        colliders.push({ minX: 9.5, maxX: 10.5, minZ: 33.1, maxZ: 34.9, h: 1.5 });
      }
    }

    // 街燈
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x4a3428, roughness: 0.85, metalness: 0.1 });
    for (let z = -70; z <= 112; z += 14) {
      for (const sx of [-6.2, 6.2]) {
        if ((z / 14) % 2 === 0 && sx > 0) continue;
        if ((z / 14) % 2 !== 0 && sx < 0) continue;
        // 出生鏡頭走廊清障（試玩意見）：西邊 z=56 支燈柱啱啱企喺
        // 出生點 (-5.9,51) 同背後鏡頭之間正中間，一入遊戲就遮住
        // 黑貓。呢個位唔放燈，出生第一眼要望得清黑貓同金光帶。
        if (sx < 0 && z === 56) continue;
        const lampGroup = new THREE.Group();
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 5.6, 8), poleMat);
        pole.position.set(sx, 2.8, z);
        lampGroup.add(pole);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 0.1), poleMat);
        arm.position.set(sx - Math.sign(sx) * 0.8, 5.55, z);
        lampGroup.add(arm);
        scene.add(lampGroup);
        // 燈柱擋鏡頭望黑貓視線嗰陣淡出，同其他道具同一套遮擋處理
        registerOccluder(lampGroup, sx, 2.8, z, 0.85);
        colliders.push({ minX: sx - 0.2, maxX: sx + 0.2, minZ: z - 0.2, maxZ: z + 0.2, h: 5.6 });
        const lampCol = "#ffb84d"; // 暖黃街燈（繪本主光）
        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(0.27, 12, 10),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(lampCol) }),
        );
        bulb.position.set(sx - Math.sign(sx) * 1.55, 5.45, z);
        scene.add(bulb);
        const halo = glowSprite(lampCol, 5.2);
        halo.position.copy(bulb.position);
        halo.material.opacity = 0.24; // 街燈裝飾光（美術層）
        scene.add(halo);
        const refl = reflectionStreak(lampCol, 0.85, 6.5, 0.26);
        refl.position.set(bulb.position.x, 0.05, z + 2.4);
        scene.add(refl);
        // 燈光錐：假體積光，令街燈有「照落嚟」嘅立體感（唔使真光源）
        const lampCone = new THREE.Mesh(
          new THREE.ConeGeometry(2.1, 5.3, 18, 1, true),
          new THREE.MeshBasicMaterial({
            color: new THREE.Color(lampCol), transparent: true, opacity: 0.075,
            depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
          }),
        );
        lampCone.position.set(bulb.position.x, 2.8, z);
        scene.add(lampCone);
        registerLod(lampCone, bulb.position.x, z, 52);
      }
    }
    // 幾盞真光源（效能上限）
    const streetLightCols = [0xffb84d, 0xffc98a, 0xffb84d, 0xffc98a]; // 暖黃真光源
    [42, 14, -14, -42].forEach((z, i) => {
      const pl = new THREE.PointLight(streetLightCols[i], 68, 32, 1.7);
      pl.position.set(i % 2 ? 4 : -4, 5.6, z);
      scene.add(pl);
      optionalLights.push(pl); // 光源預算：降畫質時關閉
    });

    // 的士同私家車
    function car(x: number, z: number, color: number, rotY: number) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(1.8, 0.62, 4.4),
        new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.5 }),
      );
      body.position.y = 0.55;
      g.add(body);
      const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 0.55, 2.2),
        new THREE.MeshStandardMaterial({ color: 0x2c3a5e, roughness: 0.45, metalness: 0.2 }),
      );
      cabin.position.set(0, 1.1, -0.15);
      g.add(cabin);
      const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14);
      const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.9 });
      for (const [wx, wz] of [[-0.85, 1.45], [0.85, 1.45], [-0.85, -1.45], [0.85, -1.45]] as const) {
        const wheel = new THREE.Mesh(wheelGeo, wheelMat);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(wx, 0.34, wz);
        g.add(wheel);
      }
      // 車底霓虹 + 車頭燈
      const under = reflectionStreak("#ffb84d", 2.6, 5.6, 0.32);
      under.position.set(0, 0.06, 0);
      g.add(under);
      for (const hx of [-0.6, 0.6]) {
        const head = new THREE.Mesh(
          new THREE.SphereGeometry(0.14, 10, 8),
          new THREE.MeshBasicMaterial({ color: 0xcdf6ff }),
        );
        head.position.set(hx, 0.62, 2.22);
        g.add(head);
        const tailL = new THREE.Mesh(
          new THREE.SphereGeometry(0.12, 10, 8),
          new THREE.MeshBasicMaterial({ color: 0x8c2f3f }), // 暗酒紅車尾燈，唔同警戒紅撞
        );
        tailL.position.set(hx, 0.66, -2.22);
        g.add(tailL);
      }
      if (color === 0xc0272d) {
        const taxiSign = new THREE.Mesh(
          new THREE.BoxGeometry(0.72, 0.3, 0.24),
          new THREE.MeshBasicMaterial({ color: 0xffd23c }),
        );
        taxiSign.position.set(0, 1.55, -0.15);
        g.add(taxiSign);
        const th = glowSprite("#ffd23c", 1.7);
        th.position.copy(taxiSign.position);
        th.material.opacity = 0.3; // 的士牌裝飾光
        g.add(th);
      }
      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      scene.add(g);
      registerOccluder(g, x, 0.9, z, 2.1);
      colliders.push({ minX: x - 1.1, maxX: x + 1.1, minZ: z - 2.4, maxZ: z + 2.4, h: 1.8 });
    }
    // 泊車喺行車線（車身邊 x≈3.25，離外軌 2.62 有空位），唔壓軌床。
    car(-4.15, 30, 0xc0272d, 0);
    car(4.15, 6, 0xc0272d, Math.PI);
    car(-4.15, -22, 0x2b4c7e, 0);
    car(4.15, -48, 0xd8d8dc, Math.PI);
    // 出生鏡頭後面唔泊車：原本西邊 z=62 架車喺出生鏡頭正後方，
    // 鏡頭平滑入位嗰陣會穿過車身。搬去東邊行車線。
    car(4.15, 62, 0x3a3f47, Math.PI);

    // ---- 案件地標 ----
    // 彩虹站入口：彩虹磚牆 + 樓梯口
    {
      const p = CASE_POS.choihung!;
      const rainbow = canvasTex(512, 256, (g) => {
        const cols = ["#d94f4f", "#e88a3c", "#e8c53c", "#5aa95c", "#3c7ea8", "#5c5ca8", "#8a5ca8"];
        cols.forEach((c, i) => {
          g.fillStyle = c;
          g.fillRect(0, i * 37, 512, 37);
        });
        g.strokeStyle = "rgba(0,0,0,0.3)";
        for (let x = 0; x < 512; x += 32) {
          g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke();
        }
      });
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 6.5, 13),
        new THREE.MeshStandardMaterial({ map: rainbow, roughness: 0.5, emissive: 0xffffff, emissiveMap: rainbow, emissiveIntensity: 0.55 }),
      );
      wall.position.set(p.x - 3.4, 3.25, p.z);
      scene.add(wall);
      colliders.push({ minX: p.x - 4.2, maxX: p.x - 2.6, minZ: p.z - 6.5, maxZ: p.z + 6.5 });
      // A1：磚牆同簷篷登記盒形前景淡出——鏡頭抬上簷篷頂或者
      // 貼牆嗰陣，佢哋淡到 12%，唔再成幅黑平面遮住黑貓。
      registerOccluder(wall, p.x - 3.4, 3.25, p.z, 4.2, false, {
        minX: p.x - 4.0, maxX: p.x - 2.8, minZ: p.z - 6.5, maxZ: p.z + 6.5,
        yMin: 0, yMax: 6.5,
      });
      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(5.5, 0.3, 10),
        new THREE.MeshStandardMaterial({ color: 0x232833, roughness: 0.6, metalness: 0.4 }),
      );
      canopy.position.set(p.x - 0.6, 4.6, p.z);
      scene.add(canopy);
      registerOccluder(canopy, p.x - 0.6, 4.6, p.z, 3.4, false, {
        minX: p.x - 3.35, maxX: p.x + 2.15, minZ: p.z - 5, maxZ: p.z + 5,
        yMin: 4.45, yMax: 4.75,
      });
      // 站頂簷篷登記鏡頭遮擋：薄遮擋，engine 抬鏡上頂，唔穿入站頂
      camBlockers.push({ minX: p.x - 3.5, maxX: p.x + 2.3, minZ: p.z - 5.2, maxZ: p.z + 5.2, yMin: 4.35, yMax: 4.85 });
      const sign = doubleSign(
        6.4, 1.5,
        new THREE.MeshBasicMaterial({ map: neonTexCached("彩虹站", "#ff5c8a", false) }),
      );
      sign.position.set(p.x + 2.2, 4.6, p.z);
      sign.rotation.y = Math.PI / 2;
      scene.add(sign);
      const stairs = new THREE.Mesh(
        new THREE.PlaneGeometry(4.4, 7),
        new THREE.MeshStandardMaterial({ color: 0x0b0e14, roughness: 1 }),
      );
      stairs.rotation.x = -Math.PI / 2.6;
      stairs.rotation.z = Math.PI / 2;
      stairs.position.set(p.x - 0.8, 0.7, p.z);
      scene.add(stairs);
      const lampLight = new THREE.PointLight(0xffe2b0, 40, 18, 1.8);
      lampLight.position.set(p.x + 1, 4, p.z);
      scene.add(lampLight);
      optionalLights.push(lampLight);
    }
    // 南固臺：山邊舊宅
    {
      const p = CASE_POS.namkoo!;
      const hill = new THREE.Mesh(
        new THREE.BoxGeometry(16, 3.2, 18),
        new THREE.MeshStandardMaterial({ color: 0x1e2a22, roughness: 1 }),
      );
      hill.position.set(p.x + 8, 1.6, p.z);
      scene.add(hill);
      colliders.push({ minX: p.x + 0.5, maxX: p.x + 16, minZ: p.z - 9, maxZ: p.z + 9, h: 3.4 });
      const house = new THREE.Group();
      const walls = new THREE.Mesh(
        new THREE.BoxGeometry(8, 6, 7),
        new THREE.MeshStandardMaterial({ color: 0x6b5a49, roughness: 0.95 }),
      );
      walls.position.y = 3;
      house.add(walls);
      const roof = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 5.6, 2.6, 4),
        new THREE.MeshStandardMaterial({ color: 0x3a2e28, roughness: 1 }),
      );
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(1, 1, 0.88);
      roof.position.y = 7.3;
      house.add(roof);
      const litWin = new THREE.Mesh(
        new THREE.PlaneGeometry(1.3, 1.7),
        new THREE.MeshBasicMaterial({ color: 0xffc36b }),
      );
      litWin.position.set(-4.05, 4.1, 0.8);
      litWin.rotation.y = -Math.PI / 2;
      house.add(litWin);
      const winGlow = glowSprite("rgba(255,180,90,0.9)", 5);
      winGlow.position.set(-4.6, 4.1, 0.8);
      house.add(winGlow);
      for (const dz of [-2.2, 2.6]) {
        const dark = new THREE.Mesh(
          new THREE.PlaneGeometry(1.2, 1.6),
          new THREE.MeshBasicMaterial({ color: 0x0d1016 }),
        );
        dark.position.set(-4.05, 3.6, dz);
        dark.rotation.y = -Math.PI / 2;
        house.add(dark);
      }
      house.position.set(p.x + 8.5, 3.2, p.z);
      scene.add(house);
      colliders.push({ minX: p.x + 4.5, maxX: p.x + 12.5, minZ: p.z - 3.5, maxZ: p.z + 3.5, h: 9.5 });
      // 鐵閘
      const gateMat = new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.5, metalness: 0.7 });
      for (let i = 0; i < 9; i++) {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.4, 6), gateMat);
        bar.position.set(p.x + 0.4, 1.2, p.z - 4 + i);
        scene.add(bar);
      }
      const flick = rnd() * 10;
      animated.push({
        obj: litWin,
        fn: (t) => {
          const m = litWin.material as THREE.MeshBasicMaterial;
          m.color.setHex(Math.sin(t * 0.7 + flick) > 0.96 ? 0x8a6a3a : 0xffc36b);
        },
      });
      // 大樹
      for (const [tx, tz] of [[p.x + 3, p.z - 7], [p.x + 4, p.z + 7.5]] as const) {
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.42, 4.4, 8),
          new THREE.MeshStandardMaterial({ color: 0x3a2c20, roughness: 1 }),
        );
        trunk.position.set(tx, 2.2, tz);
        scene.add(trunk);
        const crown = new THREE.Mesh(
          new THREE.IcosahedronGeometry(2.5, 1),
          new THREE.MeshStandardMaterial({ color: 0x1d3a28, roughness: 1, flatShading: true }),
        );
        crown.position.set(tx, 5.6, tz);
        scene.add(crown);
      }
    }
    // 屯門公路霧區：路牌 + 紅色尾燈
    {
      const p = CASE_POS.tuenmun!;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 6, 8), poleMat);
      pole.position.set(p.x - 5.6, 3, p.z + 4);
      scene.add(pole);
      const sign = doubleSign(
        5.6, 1.6,
        new THREE.MeshBasicMaterial({ map: neonTexCached("屯門公路", "#2ec4d8", false) }),
      );
      sign.position.set(p.x - 5.6, 5.6, p.z + 4);
      scene.add(sign);
      for (const dx of [-0.85, 0.85]) {
        const tail = new THREE.Mesh(
          new THREE.SphereGeometry(0.3, 12, 10),
          new THREE.MeshBasicMaterial({ color: 0xff2a2a }),
        );
        tail.position.set(p.x + dx, 1.05, p.z - 4.5);
        scene.add(tail);
        const halo = glowSprite("rgba(255,50,50,0.9)", 3.6);
        halo.position.copy(tail.position);
        scene.add(halo);
        animated.push({
          obj: halo,
          fn: (t) => {
            halo.material.opacity = 0.55 + Math.sin(t * 1.4) * 0.3;
          },
        });
      }
      const fogLight = new THREE.PointLight(0xff4040, 26, 16, 1.8);
      fogLight.position.set(p.x, 1.4, p.z - 3);
      scene.add(fogLight);
      optionalLights.push(fogLight);
      // 霧牆
      for (let i = 0; i < 7; i++) {
        const puff = glowSprite("rgba(170,190,220,0.55)", 13 + rnd() * 8);
        puff.position.set((rnd() - 0.5) * 16, 2.4 + rnd() * 2.4, p.z - 6 - rnd() * 8);
        puff.material.opacity = 0.32;
        scene.add(puff);
        const baseX = puff.position.x;
        const ph = rnd() * 10;
        animated.push({
          obj: puff,
          fn: (t) => {
            puff.position.x = baseX + Math.sin(t * 0.24 + ph) * 2.2;
          },
        });
      }
    }

    // ---------- 雨 ----------
    const RAIN_N = 1100;
    const rainPos = new Float32Array(RAIN_N * 3);
    for (let i = 0; i < RAIN_N; i++) {
      rainPos[i * 3] = (rnd() - 0.5) * 46;
      rainPos[i * 3 + 1] = rnd() * 26;
      rainPos[i * 3 + 2] = (rnd() - 0.5) * 46;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
    const rainTex = canvasTex(16, 64, (g) => {
      const grad = g.createLinearGradient(0, 0, 0, 64);
      grad.addColorStop(0, "rgba(170,230,255,0)");
      grad.addColorStop(0.5, "rgba(190,240,255,0.95)");
      grad.addColorStop(1, "rgba(170,230,255,0)");
      g.fillStyle = grad;
      g.fillRect(7, 0, 2.4, 64);
    });
    const rain = new THREE.Points(
      rainGeo,
      new THREE.PointsMaterial({
        map: rainTex, size: 0.7, transparent: true, opacity: 0.3,
        depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
      }),
    );
    scene.add(rain);

    // ---------- 低空雨霧 ----------
    const mistGroup = new THREE.Group();
    scene.add(mistGroup);
    for (let i = 0; i < 16; i++) {
      const puff = glowSprite(i % 3 === 0 ? "rgba(255,201,138,0.5)" : "rgba(170,200,240,0.5)", 15 + rnd() * 12);
      puff.position.set((rnd() - 0.5) * 26, 1.6 + rnd() * 2.6, -72 + i * 9.5 + rnd() * 4);
      puff.material.opacity = 0.07;
      mistGroup.add(puff);
      const bx = puff.position.x;
      const ph = rnd() * 10;
      animated.push({ obj: puff, fn: (t) => { puff.position.x = bx + Math.sin(t * 0.16 + ph) * 3; } });
    }

    // ---------- 符籙橫額（跨街） ----------
    const talismanTex = canvasTex(64, 128, (g) => {
      g.fillStyle = "#f5c542";
      g.fillRect(0, 0, 64, 128);
      g.strokeStyle = "#b91c1c";
      g.lineWidth = 3;
      g.strokeRect(4, 4, 56, 120);
      g.fillStyle = "#b91c1c";
      g.font = "bold 34px serif";
      g.textAlign = "center";
      g.fillText("符", 32, 48);
      g.fillText("安", 32, 90);
      g.beginPath(); g.moveTo(14, 104); g.lineTo(50, 104); g.stroke();
    });
    for (const bz of [52, 24, -8, -44]) {
      const wire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, 21, 6),
        new THREE.MeshBasicMaterial({ color: 0x11131f }),
      );
      wire.rotation.z = Math.PI / 2;
      wire.position.set(0, 7.6, bz);
      scene.add(wire);
      for (let i = 0; i < 9; i++) {
        const tal = new THREE.Mesh(
          new THREE.PlaneGeometry(0.55, 1.1),
          new THREE.MeshBasicMaterial({ map: talismanTex, side: THREE.DoubleSide }),
        );
        const tx = -9 + i * 2.25;
        tal.position.set(tx, 6.95 - Math.cos((tx / 10.5) * Math.PI * 0.5) * 0.55, bz);
        scene.add(tal);
        const ph = rnd() * 10;
        animated.push({
          obj: tal,
          fn: (t) => { tal.rotation.y = Math.sin(t * 1.3 + ph) * 0.45; tal.rotation.x = Math.sin(t * 0.9 + ph) * 0.12; },
        });
      }
      const bGlow = glowSprite("#ffd23c", 9);
      bGlow.position.set(0, 7.1, bz);
      bGlow.material.opacity = 0.16;
      scene.add(bGlow);
    }

    // ---------- 入口霓虹牌坊（出生點） ----------
    {
      const pillarMat = new THREE.MeshStandardMaterial({ color: 0x6b4a3a, roughness: 0.85, metalness: 0.05 });
      for (const px of [-7.2, 7.2]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.7, 8.6, 0.7), pillarMat);
        pillar.position.set(px, 4.3, 64);
        scene.add(pillar);
        const strip = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 8.6, 0.14),
          new THREE.MeshBasicMaterial({ color: px < 0 ? 0xffb84d : 0xff8fab }),
        );
        strip.position.set(px + (px < 0 ? 0.42 : -0.42), 4.3, 64);
        scene.add(strip);
        colliders.push({ minX: px - 0.5, maxX: px + 0.5, minZ: 63.5, maxZ: 64.5 });
      }
      const archSign = new THREE.Mesh(
        new THREE.PlaneGeometry(11.5, 2.1),
        new THREE.MeshBasicMaterial({ map: neonTexCached("夜巡香港", "#f2506e", false), side: THREE.DoubleSide }),
      );
      archSign.position.set(0, 8.2, 64);
      scene.add(archSign);
      registerOccluder(archSign, 0, 8.2, 64, 4.2);
      camBlockers.push({ minX: -5.9, maxX: 5.9, minZ: 63.6, maxZ: 64.4, yMin: 7.05, yMax: 9.35 });
      const archHalo = glowSprite("#ffb84d", 15);
      archHalo.position.copy(archSign.position);
      archHalo.material.opacity = 0.25;
      scene.add(archHalo);
      const archRefl = reflectionStreak("#ff5c8a", 7, 11, 0.22);
      archRefl.position.set(0, 0.05, 57.5);
      scene.add(archRefl);
      const archLight = new THREE.PointLight(0xff5c8a, 45, 28, 1.7);
      archLight.position.set(0, 7, 60);
      scene.add(archLight);
    }

    // ---------- v0.10.0 延伸街道「更樓橫巷」（牌坊以北 z 72–114）----------
    // 新街段自己嘅地標：巷口門牌、未開嘅檔口（夜市伏筆）、巷尾更樓。
    // 全部登記碰撞／遮擋／LOD，同舊街同一套規矩；檔口貼行人路邊，
    // 唔擋委託點同燈芯收集位。
    {
      const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4a3a, roughness: 0.9 });
      // 巷口門牌：兩支木柱 + 橫牌，柱喺行人路邊唔擋路
      for (const px of [-6.6, 6.6]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.2, 0.45), woodMat);
        post.position.set(px, 2.6, 74);
        scene.add(post);
        registerOccluder(post, px, 2.6, 74, 0.8);
        colliders.push({ minX: px - 0.35, maxX: px + 0.35, minZ: 73.65, maxZ: 74.35, h: 5.2 });
      }
      const laneSign = new THREE.Mesh(
        new THREE.PlaneGeometry(8.6, 1.5),
        new THREE.MeshBasicMaterial({ map: neonTexCached("更樓橫巷", "#ffb84d", false), side: THREE.DoubleSide }),
      );
      laneSign.position.set(0, 4.9, 74);
      scene.add(laneSign);
      registerOccluder(laneSign, 0, 4.9, 74, 3.4);
      camBlockers.push({ minX: -4.4, maxX: 4.4, minZ: 73.7, maxZ: 74.3, yMin: 4.1, yMax: 5.7 });
      const laneHalo = glowSprite("#ffb84d", 11);
      laneHalo.position.copy(laneSign.position);
      laneHalo.material.opacity = 0.2;
      scene.add(laneHalo);
      registerLod(laneHalo, 0, 74, 70);

      // 更樓夜市四檔（v0.11.0）：數據嚟自 nightMarket.ts，同互動
      // 標記／購買判定同一份。更樓燈未著：拉閘 + 門口未點細燈；
      // 開檔：拉閘升起、櫃檯貨品、招牌同暖光亮起（animated 跟
      // stateRef.nightMarketOpen 即時切換，唔使重建場景）。
      for (const def of NIGHT_MARKET_STALLS) {
        const sx = def.body.x;
        const sz = def.body.z;
        const face = sx < 0 ? 1 : -1; // 檔口面向街道中心
        const stall = new THREE.Group();
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(2.2, 2.3, 3.4),
          new THREE.MeshStandardMaterial({ color: 0x8a7a68, roughness: 0.85 }),
        );
        body.position.y = 1.15;
        stall.add(body);
        const shutter = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, 1.9, 3.0),
          new THREE.MeshStandardMaterial({ color: 0x9fb4c8, roughness: 0.45, metalness: 0.6 }),
        );
        shutter.position.set(face * 1.14, 1.05, 0);
        stall.add(shutter);
        const canopy = new THREE.Mesh(
          new THREE.BoxGeometry(3.0, 0.12, 3.9),
          new THREE.MeshStandardMaterial({ color: def.canopyColor, roughness: 0.9, flatShading: true }),
        );
        canopy.position.set(face * 0.35, 2.62, 0);
        canopy.rotation.z = sx < 0 ? -0.14 : 0.14;
        stall.add(canopy);
        // 門口細燈：未開檔係暗暖波，開檔變亮（animated 切換顏色）
        let lampMat = new THREE.MeshBasicMaterial({ color: 0x8a7a5a });
        const lampBall = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), lampMat);
        lampBall.position.set(face * 1.45, 2.25, 1.5);
        stall.add(lampBall);
        // 開檔先見到嘅：招牌、櫃檯、貨品小盒、暖光暈
        const openGroup = new THREE.Group();
        const sign = new THREE.Mesh(
          new THREE.PlaneGeometry(2.9, 0.72),
          new THREE.MeshBasicMaterial({ map: neonTexCached(def.name, def.signColor, false), side: THREE.DoubleSide }),
        );
        sign.position.set(face * 1.32, 2.95, 0);
        sign.rotation.y = face > 0 ? Math.PI / 2 : -Math.PI / 2;
        openGroup.add(sign);
        const counter = new THREE.Mesh(
          new THREE.BoxGeometry(0.7, 0.95, 3.1),
          new THREE.MeshStandardMaterial({ color: 0x6b4a3a, roughness: 0.85 }),
        );
        counter.position.set(face * 1.35, 0.48, 0);
        openGroup.add(counter);
        for (let gi = 0; gi < 4; gi++) {
          const goods = new THREE.Mesh(
            new THREE.BoxGeometry(0.42, 0.34, 0.55),
            new THREE.MeshStandardMaterial({
              color: [0xf2b83c, 0xff8fab, 0x7fe0c3, 0xffd98a][gi]!,
              roughness: 0.7, flatShading: true,
            }),
          );
          goods.position.set(face * 1.35, 1.13, -1.15 + gi * 0.77);
          openGroup.add(goods);
        }
        const stallGlow = glowSprite(def.signColor, 5.2);
        stallGlow.position.set(face * 1.7, 1.9, 0);
        stallGlow.material.opacity = 0.3;
        openGroup.add(stallGlow);
        openGroup.visible = false;
        stall.add(openGroup);
        stall.position.set(sx, 0.18, sz);
        scene.add(stall);
        registerOccluder(stall, sx, 1.4, sz, 2.1);
        // registerOccluder 會 clone 材質：細燈顏色要改 clone 嗰份
        lampMat = lampBall.material as THREE.MeshBasicMaterial;
        registerLod(stall, sx, sz, 62);
        colliders.push({ minX: sx - 1.25, maxX: sx + 1.25, minZ: sz - 1.8, maxZ: sz + 1.8, h: 2.9 });
        // 開檔狀態即時切換：拉閘升到簷底、招牌櫃檯出現、細燈點著
        let appliedOpen: boolean | null = null;
        animated.push({
          obj: stall,
          fn: () => {
            const open = stateRef.current.nightMarketOpen;
            if (open === appliedOpen) return;
            appliedOpen = open;
            openGroup.visible = open;
            shutter.position.y = open ? 2.18 : 1.05;
            shutter.scale.y = open ? 0.32 : 1;
            lampMat.color.set(open ? 0xffe9b8 : 0x8a7a5a);
          },
        });
      }
      // 夜市燈籠串：橫巷上空四排暖燈，開檔先亮（裝飾光，唔扮標記）
      {
        const stringGroup = new THREE.Group();
        const bulbGeo = new THREE.SphereGeometry(0.14, 8, 6);
        const bulbMats = [0xffb84d, 0xff8fab, 0x7fe0c3, 0xffd98a].map(
          (c) => new THREE.MeshBasicMaterial({ color: c }),
        );
        for (const rowZ of [84, 92, 100, 108]) {
          for (let bi = 0; bi < 9; bi++) {
            const bx = -7.2 + bi * 1.8;
            const sag = Math.sin((bi / 8) * Math.PI) * 0.55;
            const bulb = new THREE.Mesh(bulbGeo, bulbMats[bi % bulbMats.length]!);
            bulb.position.set(bx, 4.6 - sag, rowZ);
            stringGroup.add(bulb);
          }
        }
        stringGroup.visible = false;
        scene.add(stringGroup);
        registerLod(stringGroup, 0, 96, 70);
        let appliedStrings: boolean | null = null;
        animated.push({
          obj: stringGroup,
          fn: () => {
            const open = stateRef.current.nightMarketOpen;
            if (open === appliedStrings) return;
            appliedStrings = open;
            stringGroup.visible = open;
          },
        });
      }

      // 巷尾更樓：石砌塔身 + 尖頂 + 暖黃窗 + 更樓牌，係橫巷嘅視覺終點
      const tower = new THREE.Group();
      const towerBody = new THREE.Mesh(
        new THREE.CylinderGeometry(2.0, 2.7, 11, 8),
        new THREE.MeshStandardMaterial({ color: 0x7a6a58, roughness: 0.95, flatShading: true }),
      );
      towerBody.position.y = 5.5;
      tower.add(towerBody);
      const towerRoof = new THREE.Mesh(
        new THREE.ConeGeometry(3.1, 2.6, 8),
        new THREE.MeshStandardMaterial({ color: 0x8a3a3a, roughness: 0.9, flatShading: true }),
      );
      towerRoof.position.y = 12.3;
      tower.add(towerRoof);
      const towerWin = new THREE.Mesh(
        new THREE.PlaneGeometry(0.9, 1.3),
        new THREE.MeshBasicMaterial({ color: 0xffd98a }),
      );
      towerWin.position.set(0, 8.6, -2.18);
      towerWin.rotation.y = Math.PI;
      tower.add(towerWin);
      const towerSign = new THREE.Mesh(
        new THREE.PlaneGeometry(2.6, 0.85),
        new THREE.MeshBasicMaterial({ map: neonTexCached("更樓", "#ffb84d", false), side: THREE.DoubleSide }),
      );
      towerSign.position.set(0, 4.6, -2.62);
      tower.add(towerSign);
      const towerHalo = glowSprite("#ffb84d", 9);
      towerHalo.position.set(0, 8.6, -2.6);
      towerHalo.material.opacity = 0.22;
      tower.add(towerHalo);
      tower.position.set(-8.6, 0, 112);
      scene.add(tower);
      registerOccluder(tower, -8.6, 6, 112, 3.4);
      colliders.push({ minX: -11.4, maxX: -5.8, minZ: 109.2, maxZ: 114.8, h: 13 });
      // v0.14.0 新區「海邊夜話」：更樓以北海濱長廊成組建造
      // （潮汐門霧簾、長廊、海面小艇、碼頭、店舖、燈塔、潮鐘），
      // 分區顯示同動態閘門喺 seasideScene 入面，唔塞大呢個檔。
      buildSeasideScene({
        scene, colliders, camBlockers, animated, registerOccluder,
        glowSprite, neonTex: neonTexCached, canvasTex, reflectionStreak,
        isOpen: () => stateRef.current.nightMarketOpen,
        tidePhase: () => stateRef.current.tidePhase,
        playerZ: () => S.pos.z,
        gateColliders,
      });
    }

    // ---------- 街頭道具：飲品機 / 報紙檔 / 紙紮舖櫥窗 ----------
    const propDefs: [number, number, string, string][] = [
      [-9.6, 30, "飲品", "#2ec4d8"],
      [9.6, 14, "報紙檔", "#ffd23c"],
      [-9.6, -14, "紙紮", "#ffd23c"],
      [9.6, -34, "涼茶", "#3ec98f"],
      [-9.6, 62, "士多", "#ff5c8a"],
    ];
    for (const [px, pz, word, col] of propDefs) {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 2.5, 2.6),
        new THREE.MeshStandardMaterial({ color: 0x161c34, roughness: 0.35, metalness: 0.5 }),
      );
      box.position.set(px, 1.43, pz);
      scene.add(box);
      const face = new THREE.Mesh(
        new THREE.PlaneGeometry(2.3, 2.1),
        new THREE.MeshBasicMaterial({ map: neonTexCached(word, col, false) }),
      );
      face.position.set(px + (px < 0 ? 0.78 : -0.78), 1.5, pz);
      face.rotation.y = px < 0 ? Math.PI / 2 : -Math.PI / 2;
      scene.add(face);
      const halo = glowSprite(col, 4.6);
      halo.position.copy(face.position);
      halo.material.opacity = 0.26;
      scene.add(halo);
      const refl = reflectionStreak(col, 1.7, 5.5, 0.26);
      refl.position.set(px + (px < 0 ? 2.6 : -2.6), 0.2, pz + 1.4);
      scene.add(refl);
      colliders.push({ minX: px - 0.9, maxX: px + 0.9, minZ: pz - 1.4, maxZ: pz + 1.4, h: 2.8 });
    }

    // NPC 街坊：企行人路邊（quests 座標已貼舖面），唔企路中心；
    // 同一位置只出一個人（防複製人）。v0.9.1 分離讓路：
    // engine npcSeparationOffset 計退開偏移（避黑貓＋避其他街坊），
    // 用 dt 限速行過去，唔再逐幀固定比例；黑貓嗰邊另有軟推，
    // 兩邊都唔准疊身（見主迴圈 NPC 軟碰撞）。
    const npcAgents: { home: Vec2; pos: Vec2; vel: Vec2 }[] = [];
    const npcColors = [0xb8543f, 0x4f7a5a, 0x7a5a8c, 0xc7a23c];
    const npcSeen = new Set<string>();
    SIDE_QUESTS.filter((q) => q.type === "talk").forEach((q, i) => {
      const npcKey = `${Math.round(q.pos.x * 2)}:${Math.round(q.pos.z * 2)}`;
      if (npcSeen.has(npcKey)) return;
      npcSeen.add(npcKey);
      const g = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.34, 0.75, 6, 12),
        new THREE.MeshStandardMaterial({ color: npcColors[i % npcColors.length], roughness: 0.85 }),
      );
      body.position.y = 0.95;
      g.add(body);
      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.27, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0xe8b48f, roughness: 0.65 }),
      );
      head.position.y = 1.78;
      g.add(head);
      // 街坊清晰描邊（同黑貓同一套啡粗邊）：暗街入面輪廓唔會溶入陰影
      for (const part of [body, head]) {
        const shell = new THREE.Mesh(
          part.geometry,
          new THREE.MeshBasicMaterial({ color: 0x2a1a12, side: THREE.BackSide }),
        );
        shell.scale.setScalar(1.07);
        part.add(shell);
      }
      const hair = new THREE.Mesh(
        new THREE.SphereGeometry(0.285, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
        new THREE.MeshStandardMaterial({ color: i === 1 ? 0xd8d8d8 : 0x201812, roughness: 0.9 }),
      );
      hair.position.y = 1.82;
      g.add(hair);
      const shadow = new THREE.Mesh(
        new THREE.CircleGeometry(0.5, 20),
        new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4 }),
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.03;
      g.add(shadow);
      const isCompanion = COMPANIONS.some((c) => c.questIds.includes(q.id));
      const npcRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.62, 0.045, 8, 32),
        new THREE.MeshBasicMaterial({
          color: isCompanion ? LAYER.sideGold : 0xd9a441, // 支線一律金光環（環境引導），常駐最亮
          transparent: true, opacity: 0.85,
        }),
      );
      npcRing.rotation.x = Math.PI / 2;
      npcRing.position.y = 0.06;
      g.add(npcRing);
      const npcTrim = new THREE.Mesh(
        new THREE.TorusGeometry(0.3, 0.05, 8, 20),
        new THREE.MeshBasicMaterial({ color: 0x5a6480 }), // 裝飾壓暗，唔同可玩光搶
      );
      npcTrim.rotation.x = Math.PI / 2;
      npcTrim.position.y = 1.42;
      g.add(npcTrim);
      {
        // 支線環境化引導：每個支線街坊頭頂都掛金色小燈籠（常駐配角大啲光啲），
        // 遠遠望見金燈籠就知有支線，唔使靠 UI 箭嘴。
        const lantern = new THREE.Mesh(
          new THREE.SphereGeometry(isCompanion ? 0.21 : 0.16, 12, 10),
          new THREE.MeshBasicMaterial({ color: 0xffc95e }),
        );
        lantern.scale.y = 0.82;
        lantern.position.y = 2.55;
        g.add(lantern);
        const cap = new THREE.Mesh(
          new THREE.CylinderGeometry(0.1, 0.13, 0.09, 10),
          new THREE.MeshBasicMaterial({ color: 0x8a2a1a }),
        );
        cap.position.y = 2.74;
        g.add(cap);
        const lGlow = glowSprite("#ffb02e", isCompanion ? 1.7 : 1.25);
        lGlow.position.y = 2.55;
        lGlow.material.opacity = isCompanion ? 0.55 : 0.38;
        g.add(lGlow);
      }
      for (const part of [body, head, hair, npcTrim]) part.visible = false;
      const npcTints = [0xffffff, 0xffe3c8, 0xd8ecff, 0xffe8f2];
      const npcSprite = characterSprite(neighbourSpriteImg, 1.05, 2.1, npcTints[i % npcTints.length]);
      npcSprite.position.y = 1.12;
      g.add(npcSprite);
      g.position.set(q.pos.x, 0.18, q.pos.z);
      const npcBaseYaw = q.pos.x > 0 ? -Math.PI / 2 : Math.PI / 2;
      g.rotation.y = npcBaseYaw;
      scene.add(g);
      // 淡出位置跟住街坊行（follow），唔再用企開嗰個舊座標
      registerOccluder(g, q.pos.x, 1.1, q.pos.z, 1.15, true);
      const ph = rnd() * 10;
      const agent = {
        home: { x: q.pos.x, z: q.pos.z },
        pos: { x: q.pos.x, z: q.pos.z },
        vel: { x: 0, z: 0 },
      };
      npcAgents.push(agent);
      // 遠處隱藏（v0.9.2）：離玩家好遠嘅街坊唔畫，慳 draw call；
      // 互動標記同燈籠光環喺同一 group，一齊收埋唔會剩光點。
      registerLod(g, q.pos.x, q.pos.z, 64);
      animated.push({
        obj: g,
        fn: (t, dt) => {
          // 遠處唔計讓路（效能）：企歪咗就直接返企位等下次行近
          const playerDist = Math.hypot(agent.pos.x - S.pos.x, agent.pos.z - S.pos.z);
          if (playerDist > 34) {
            agent.pos = { ...agent.home };
            agent.vel = { x: 0, z: 0 };
            g.position.x = agent.pos.x;
            g.position.z = agent.pos.z;
            return;
          }
          const others = npcAgents
            .filter((a) => a !== agent)
            .map((a) => a.pos);
          const want = npcSeparationOffset(agent.home, agent.pos, S.pos, others, {
            maxOffset: 1.7,
            shopDirX: Math.sign(q.pos.x || 1),
          });
          // 阻尼移動（v0.9.2）：退開反應快（唔俾黑貓追住疊）、
          // 返企位柔和啲，到位吸附企定；幀率唔同手感一致，
          // 唔再逐幀固定比例滑行嗰種忽快忽慢。
          const nearPlayer = playerDist < 2.8;
          const stepped = npcStepToward(
            agent.pos,
            agent.vel,
            { x: agent.home.x + want.x, z: agent.home.z + want.z },
            dt,
            nearPlayer
              ? { maxSpeed: 3.4, stiffness: 22 }
              : { maxSpeed: 1.4, stiffness: 7 },
          );
          agent.pos = stepped.pos;
          agent.vel = stepped.vel;
          g.position.x = agent.pos.x;
          g.position.z = agent.pos.z;
          g.position.y = 0.18 + Math.sin(t * 1.8 + ph) * 0.03;
          g.rotation.y = npcBaseYaw + Math.sin(t * 0.5 + ph) * 0.06;
        },
      });
    });

    // 玩家角色：純黑貓（動漫風）— 純黑毛、發光眼、霓虹頸圈，按職業換裝扮
    const player = new THREE.Group();
    const alt = props.altNight === true;
    const eyeColor = alt ? 0xff5ce1 : 0xffb84d; // 大眼一律琥珀金（異色夜巡轉粉）
    const trimColor = alt ? 0xff5ce1 : props.classId === "patrol" ? 0x2ec4d8 : props.classId === "medium" ? 0xb48ae8 : 0xffb84d;
    const outfitColor = props.classId === "patrol" ? 0x2a8f9e : props.classId === "medium" ? 0x8a5ab0 : 0xd89a3a;
    // 賽璐璐色階
    const gradientMap = new THREE.DataTexture(new Uint8Array([90, 160, 220, 255]), 4, 1, THREE.RedFormat);
    gradientMap.minFilter = THREE.NearestFilter;
    gradientMap.magFilter = THREE.NearestFilter;
    gradientMap.needsUpdate = true;
    const toon = (color: number) =>
      new THREE.MeshToonMaterial({ color, gradientMap });
    const fur = toon(0x2e2a3a); // 深藍灰黑毛：夜景唔融底，仍然係黑貓（邊緣光再勾輪廓）
    const furDark = toon(0x26222f);
    const outfit = toon(outfitColor);
    const trimMat = new THREE.MeshBasicMaterial({ color: trimColor });
    const collarMat = new THREE.MeshBasicMaterial({ color: alt ? 0xff5ce1 : 0xe2483d }); // 紅頸圈 + 金鈴鐺
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf5c542, roughness: 0.3, metalness: 0.8 });
    function outline(mesh: THREE.Mesh, scale = 1.09) {
      const o = new THREE.Mesh(
        mesh.geometry,
        new THREE.MeshBasicMaterial({ color: 0x2a1a12, side: THREE.BackSide }), // 粗啡描邊
      );
      o.scale.setScalar(scale);
      mesh.add(o);
      return mesh;
    }
    // 身體（細粒）+ 大頭（動漫比例）
    const torso = outline(new THREE.Mesh(new THREE.CapsuleGeometry(0.43, 0.34, 6, 16), outfit));
    torso.position.y = 0.88;
    player.add(torso);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), fur);
    belly.scale.set(0.9, 1.1, 0.62);
    belly.position.set(0, 0.84, 0.24);
    player.add(belly);
    const head = outline(new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 18), fur));
    head.scale.set(1.12, 0.95, 0.98);
    head.position.y = 1.78;
    player.add(head);
    // 貓耳（三角錐壓扁）+ 耳內粉
    const earGeo = new THREE.ConeGeometry(0.2, 0.46, 4);
    const earL = new THREE.Mesh(earGeo, fur);
    earL.scale.set(1, 1, 0.45);
    earL.position.set(-0.33, 2.24, 0);
    earL.rotation.z = 0.22;
    player.add(earL);
    const earR = earL.clone();
    earR.position.x = 0.33;
    earR.rotation.z = -0.22;
    player.add(earR);
    const innerEarGeo = new THREE.ConeGeometry(0.11, 0.3, 4);
    const innerEarMat = new THREE.MeshBasicMaterial({ color: 0xff7ab0 });
    for (const sx of [-1, 1]) {
      const ie = new THREE.Mesh(innerEarGeo, innerEarMat);
      ie.scale.set(1, 1, 0.3);
      ie.position.set(0.33 * sx, 2.22, 0.08);
      ie.rotation.z = -0.22 * sx;
      player.add(ie);
    }
    // 大發光眼 + 瞳孔 + 高光
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 16, 12),
        new THREE.MeshBasicMaterial({ color: eyeColor }),
      );
      eye.scale.set(0.9, 1.3, 0.45);
      eye.position.set(0.21 * sx, 1.84, 0.44);
      player.add(eye);
      const pupil = new THREE.Mesh(
        new THREE.SphereGeometry(0.062, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0x1a120c }),
      );
      pupil.scale.set(0.7, 1.35, 0.4);
      pupil.position.set(0.21 * sx, 1.84, 0.5);
      player.add(pupil);
      const spark = new THREE.Mesh(
        new THREE.SphereGeometry(0.04, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
      );
      spark.position.set(0.21 * sx - 0.045, 1.95, 0.51);
      player.add(spark);
    }
    // 粉紅腮紅（Q 版標誌）
    for (const sx of [-1, 1]) {
      const blush = new THREE.Mesh(
        new THREE.CircleGeometry(0.115, 16),
        new THREE.MeshBasicMaterial({ color: 0xff9eb8, transparent: true, opacity: 0.9 }),
      );
      blush.scale.set(1.3, 0.78, 1);
      blush.position.set(0.38 * sx, 1.66, 0.4);
      blush.rotation.y = 0.55 * sx;
      player.add(blush);
    }
    // 鼻 + 口 + 鬚
    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(0.045, 0.04, 3),
      new THREE.MeshBasicMaterial({ color: 0xff7ab0 }),
    );
    nose.rotation.x = Math.PI;
    nose.position.set(0, 1.68, 0.5);
    player.add(nose);
    const whiskerMat = new THREE.MeshBasicMaterial({ color: 0xdfe8ff, transparent: true, opacity: 0.75 });
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.42, 4), whiskerMat);
        w.rotation.z = Math.PI / 2 + (i - 1) * 0.22 * sx;
        w.rotation.y = -0.35 * sx;
        w.position.set(0.42 * sx, 1.68 + (i - 1) * 0.045, 0.4);
        player.add(w);
      }
    }
    // 霓虹頸圈 + 鈴鐺
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.068, 10, 24), collarMat);
    collar.rotation.x = Math.PI / 2 - 0.25;
    collar.position.y = 1.42;
    player.add(collar);
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10), goldMat);
    bell.position.set(0, 1.31, 0.37);
    player.add(bell);
    const collarGlow = glowSprite(alt ? "#ff5ce1" : "#ffb84d", 1.5);
    collarGlow.position.y = 1.42;
    collarGlow.material.opacity = 0.45;
    player.add(collarGlow);
    // 尾巴（曲線管，行路時搖）
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.72, -0.3),
      new THREE.Vector3(0.12, 0.55, -0.72),
      new THREE.Vector3(0.3, 0.85, -0.95),
      new THREE.Vector3(0.34, 1.25, -0.88),
    ]);
    const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 16, 0.095, 8), fur);
    const tailPivot = new THREE.Group();
    tailPivot.add(tail);
    player.add(tailPivot);
    // 四肢（黑毛）+ 爪
    function limb(x: number, y: number, len: number, r: number, mat: THREE.Material) {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, 0);
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 5, 10), mat);
      m.position.y = -len / 2 - r;
      pivot.add(m);
      const paw = new THREE.Mesh(new THREE.SphereGeometry(r * 1.25, 10, 8), furDark);
      paw.scale.set(1, 0.75, 1.25);
      paw.position.set(0, -len - r * 1.6, 0.05);
      pivot.add(paw);
      player.add(pivot);
      return pivot;
    }
    const armL = limb(-0.48, 1.2, 0.38, 0.12, outfit);
    const armR = limb(0.48, 1.2, 0.38, 0.12, outfit);
    const legL = limb(-0.21, 0.6, 0.36, 0.145, fur);
    const legR = limb(0.21, 0.6, 0.36, 0.145, fur);
    // 職業裝扮配件
    if (props.classId === "patrol") {
      // 巡邏外套：高領 + 青色光邊 + 外套下擺
      const coatSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.6, 0.55, 16, 1, true), outfit);
      coatSkirt.position.y = 0.62;
      player.add(coatSkirt);
      const collarUp = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.47, 0.3, 16, 1, true), outfit);
      collarUp.position.y = 1.42;
      player.add(collarUp);
      const chestStrip = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.05), trimMat);
      chestStrip.position.set(0, 1.12, 0.42);
      player.add(chestStrip);
      const backStrip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.8, 0.05), trimMat);
      backStrip.position.set(0, 0.95, -0.42);
      player.add(backStrip);
      const waistStrip = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.035, 8, 24), trimMat);
      waistStrip.rotation.x = Math.PI / 2;
      waistStrip.position.y = 0.78;
      player.add(waistStrip);
    } else if (props.classId === "medium") {
      // 符籙披肩 + 鈴鐺串
      const shawl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.38, 0.7, 0.85, 16, 1, true),
        new THREE.MeshToonMaterial({ color: outfitColor, gradientMap, side: THREE.DoubleSide }),
      );
      shawl.position.y = 0.95;
      player.add(shawl);
      const talTex = canvasTex(64, 128, (g) => {
        g.fillStyle = "#f5d76e";
        g.fillRect(0, 0, 64, 128);
        g.fillStyle = "#b91c1c";
        g.font = "bold 38px serif";
        g.textAlign = "center";
        g.fillText("符", 32, 56);
        g.fillText("安", 32, 102);
      });
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2 + 0.5;
        const tal = new THREE.Mesh(
          new THREE.PlaneGeometry(0.17, 0.36),
          new THREE.MeshBasicMaterial({ map: talTex, side: THREE.DoubleSide }),
        );
        tal.position.set(Math.sin(ang) * 0.52, 0.72, Math.cos(ang) * 0.52);
        tal.rotation.y = ang;
        player.add(tal);
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), goldMat);
        b.position.set(Math.sin(ang) * 0.44, 1.12, Math.cos(ang) * 0.44);
        player.add(b);
      }
      const earBell = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), goldMat);
      earBell.position.set(0.52, 2.1, 0.05);
      player.add(earBell);
    } else {
      // 記者：帽 + 相機 + 記者證
      const capTop = new THREE.Mesh(
        new THREE.SphereGeometry(0.53, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.42),
        toon(0xe8a84d),
      );
      capTop.scale.set(1.08, 0.8, 1);
      capTop.position.y = 1.94;
      player.add(capTop);
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.045, 0.4), toon(0xe8a84d));
      brim.position.set(0, 2.06, 0.48);
      brim.rotation.x = 0.12;
      player.add(brim);
      const capTrim = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.03, 8, 24), trimMat);
      capTrim.rotation.x = Math.PI / 2;
      capTrim.position.y = 2.02;
      capTrim.scale.set(1.05, 1, 1);
      player.add(capTrim);
      const cameraBody = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.24, 0.16),
        new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.4, metalness: 0.6 }),
      );
      cameraBody.position.set(0.05, 1.0, 0.46);
      player.add(cameraBody);
      const lens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.095, 0.12, 16),
        new THREE.MeshStandardMaterial({ color: 0x11141c, roughness: 0.25, metalness: 0.7 }),
      );
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0.05, 1.0, 0.58);
      player.add(lens);
      const lensGlass = new THREE.Mesh(
        new THREE.CircleGeometry(0.06, 16),
        new THREE.MeshBasicMaterial({ color: 0xffb02e }),
      );
      lensGlass.position.set(0.05, 1.0, 0.645);
      player.add(lensGlass);
      const pressPass = new THREE.Mesh(
        new THREE.PlaneGeometry(0.18, 0.26),
        new THREE.MeshBasicMaterial({ color: 0xf2f4ff, side: THREE.DoubleSide }),
      );
      pressPass.position.set(-0.3, 0.9, 0.42);
      pressPass.rotation.x = -0.15;
      player.add(pressPass);
      const passStrip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.01), trimMat);
      passStrip.position.set(-0.3, 1.0, 0.435);
      player.add(passStrip);
      // 偵探披風
      const cape = new THREE.Mesh(
        new THREE.CylinderGeometry(0.34, 0.66, 1.05, 16, 1, true, Math.PI * 0.65, Math.PI * 0.95),
        new THREE.MeshToonMaterial({ color: 0x4a2f10, gradientMap, side: THREE.DoubleSide }),
      );
      cape.position.y = 0.88;
      player.add(cape);
      const capeTrim = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.028, 8, 24, Math.PI), trimMat);
      capeTrim.rotation.x = Math.PI / 2;
      capeTrim.rotation.z = Math.PI;
      capeTrim.position.y = 0.37;
      player.add(capeTrim);
    }
    // 黑貓邊緣光（夜景可見）：暖金 Fresnel 外殼包頭／身／耳／尾／四肢，
    // 深藍建築底都勾得出輪廓；異色夜巡轉粉。唔加真光源，守效能。
    {
      const rimMat = makeRimMaterial(
        alt ? 0xff5ce1 : LAYER.catGold,
        alt ? 0xff5c8a : 0xff9a1a,
        0.95,
      );
      addRimShell(player, new THREE.SphereGeometry(0.595, 22, 18), rimMat, { y: 1.78, sx: 1.12, sy: 0.95, sz: 0.98 });
      addRimShell(player, new THREE.CapsuleGeometry(0.53, 0.36, 6, 14), rimMat, { y: 0.88 });
      for (const sx of [-1, 1]) {
        addRimShell(player, new THREE.ConeGeometry(0.24, 0.54, 4), rimMat, {
          x: 0.33 * sx, y: 2.24, sz: 0.45, rz: -0.22 * sx,
        });
      }
      // 尾巴同四肢都勾邊：行路擺動嗰陣成個剪影完整
      const rimTail = new THREE.Mesh(tail.geometry, rimMat);
      rimTail.scale.setScalar(1.1);
      rimTail.renderOrder = 7;
      tailPivot.add(rimTail);
      for (const [pivot, len, r] of [
        [armL, 0.38, 0.12], [armR, 0.38, 0.12], [legL, 0.36, 0.145], [legR, 0.36, 0.145],
      ] as const) {
        addRimShell(pivot, new THREE.CapsuleGeometry(r + 0.035, len, 5, 10), rimMat, {
          y: -len / 2 - r,
        });
      }
      // 背後暖金輪廓光：一盞跟身點光源，黑貓同身後暗牆分得開，
      // 順便喺地面打一圈暖光。跟 player group 行，唔使每幀更新位置。
      const rimLight = new THREE.PointLight(alt ? 0xff5ce1 : 0xffc23c, 5, 6.5, 1.8);
      rimLight.position.set(0, 3.4, -3); // 遠啲弱啲：勾輪廓唔好將黑毛打到變啡
      player.add(rimLight);
    }
    // 腳下光環 + 輝光
    const playerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.66, 0.045, 8, 36),
      new THREE.MeshBasicMaterial({ color: trimColor, transparent: true, opacity: 0.85 }),
    );
    playerRing.rotation.x = Math.PI / 2;
    playerRing.position.y = 0.07;
    player.add(playerRing);
    const playerGlow = glowSprite(alt ? "#ff5ce1" : "#ffb84d", 2.4); // 暖金腳下光
    playerGlow.position.y = 0.35;
    playerGlow.material.opacity = 0.34;
    player.add(playerGlow);
    // 電筒（夜巡員拎住；其他職業係頸圈鈴鐺光）+ 光錐
    if (props.classId === "patrol") {
      const torch = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.07, 0.3, 10),
        new THREE.MeshStandardMaterial({ color: 0x333a44, roughness: 0.4, metalness: 0.7 }),
      );
      torch.rotation.x = Math.PI / 2.4;
      torch.position.set(0.42, 0.78, 0.24);
      player.add(torch);
    }
    const spot = new THREE.SpotLight(0xffe0b0, 110, 28, 0.46, 0.55, 1.4);
    spot.position.set(0.42, 1.05, 0.3);
    player.add(spot);
    spot.target.position.set(0.3, 0.4, 9);
    player.add(spot.target);
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(1.25, 7.5, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffd98a,
        transparent: true,
        opacity: 0.05,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    cone.rotation.x = -Math.PI / 2 - 0.1;
    cone.position.set(0.4, 0.9, 3.9);
    player.add(cone);
    const pShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.58, 20),
      new THREE.MeshBasicMaterial({ color: 0x0a142e, transparent: true, opacity: 0.32, depthWrite: false }),
    );
    pShadow.rotation.x = -Math.PI / 2;
    pShadow.position.y = 0.03;
    pShadow.scale.set(1.25, 0.85, 1); // 柔和橢圓影
    player.add(pShadow);
    // 技能脈衝環 + 攻擊爪風環（右下圓掣觸發）
    const skillRing = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1, 40),
      new THREE.MeshBasicMaterial({
        color: trimColor, transparent: true, opacity: 0,
        depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      }),
    );
    skillRing.rotation.x = -Math.PI / 2;
    skillRing.position.y = 0.1;
    skillRing.visible = false;
    scene.add(skillRing);
    const pawRing = new THREE.Mesh(
      new THREE.RingGeometry(0.7, 0.92, 32, 1, 0, Math.PI * 1.25),
      new THREE.MeshBasicMaterial({
        color: 0xffd98a, transparent: true, opacity: 0,
        depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      }),
    );
    pawRing.visible = false;
    scene.add(pawRing);
    // 閃避殘影環：翻滾期間腳下青色環擴散，睇得出閃避緊同方向
    const dodgeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.78, 36),
      new THREE.MeshBasicMaterial({
        color: 0x2ee6a8, transparent: true, opacity: 0,
        depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      }),
    );
    dodgeRing.rotation.x = -Math.PI / 2;
    dodgeRing.visible = false;
    scene.add(dodgeRing);
    // 靈視光環：開眼期間黑貓腳下青紫雙環脈衝，偵測範圍一睇就知
    const spiritRing = new THREE.Mesh(
      new THREE.RingGeometry(0.94, 1, 48),
      new THREE.MeshBasicMaterial({
        color: 0x2ee6d8, transparent: true, opacity: 0,
        depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      }),
    );
    spiritRing.rotation.x = -Math.PI / 2;
    spiritRing.visible = false;
    scene.add(spiritRing);
    const spiritRing2 = new THREE.Mesh(
      new THREE.RingGeometry(0.94, 1, 48),
      new THREE.MeshBasicMaterial({
        color: 0xb48ae8, transparent: true, opacity: 0,
        depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      }),
    );
    spiritRing2.rotation.x = -Math.PI / 2;
    spiritRing2.visible = false;
    scene.add(spiritRing2);
    // 內層 group：閃避翻滾轉 inner，唔影響外層 facing/位置（影同光環唔跟住碌）
    const playerInner = new THREE.Group();
    for (const child of [...player.children]) {
      if (child !== pShadow && child !== playerRing && child !== playerGlow) playerInner.add(child);
    }
    // 黑貓 3D 版：inner 入面全部幾何件照常顯示（身體／大頭／貓耳／
    // 職業裝扮／邊緣光／聚光燈光錐），唔再用 sprite 貼圖遮住。
    const playerSparkles = ambientSparkles(36, alt ? 0xff9ae2 : 0xffd98a, 1.7, 2.1);
    playerInner.add(playerSparkles);
    player.add(playerInner);
    // 街道螢火粒子光效：暖金光點喺夜街飄，襯街燈
    const fireflies = ambientSparkles(130, 0xffd98a, 34, 3.4);
    fireflies.position.set(0, 0, 0);
    scene.add(fireflies);
    animated.push({
      obj: fireflies,
      fn: (t) => {
        fireflies.rotation.y = t * 0.016;
        fireflies.position.y = Math.sin(t * 0.7) * 0.22;
        playerSparkles.rotation.y = t * 1.2;
      },
    });
    player.position.set(S.pos.x, 0, S.pos.z);
    player.rotation.y = Math.PI;
    scene.add(player);

    // 貓道：簷篷木板路，黑貓可以跳上去行（垂直探索）
    const CAT_PATHS: { x: number; z0: number; z1: number; h: number }[] = [
      { x: -9.5, z0: 160, z1: 140, h: 2.6 }, // v0.14.0 望海貓道（海邊夜話）
      { x: -9.5, z0: 44, z1: 24, h: 2.6 },
      { x: 9.5, z0: 20, z1: 0, h: 2.6 },
      { x: 9.5, z0: -20, z1: -40, h: 2.6 },
    ];
    for (const cp of CAT_PATHS) {
      const len = Math.abs(cp.z1 - cp.z0);
      const plank = new THREE.Mesh(
        new THREE.BoxGeometry(1.7, 0.12, len),
        new THREE.MeshStandardMaterial({ color: 0x3d2f4a, roughness: 0.85 }),
      );
      plank.position.set(cp.x, cp.h, (cp.z0 + cp.z1) / 2);
      scene.add(plank);
      // A1：貓道木板同竹棚平台一樣，登記鏡頭盒 + 盒形淡出，
      // 鏡頭唔再入木板底；企喺貓道上面鏡頭喺頭頂以上唔受影響。
      const plankBox: CameraBox = {
        minX: cp.x - 0.85, maxX: cp.x + 0.85,
        minZ: Math.min(cp.z0, cp.z1), maxZ: Math.max(cp.z0, cp.z1),
        yMin: cp.h - 0.12, yMax: cp.h + 0.12,
      };
      registerOccluder(plank, cp.x, cp.h, (cp.z0 + cp.z1) / 2, 3.2, false, plankBox);
      camBlockers.push({ ...plankBox });
      const edge = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 0.07, len),
        new THREE.MeshBasicMaterial({ color: LAYER.catGold }), // 可爬路線一律暖金邊
      );
      edge.position.set(cp.x + (cp.x > 0 ? -0.85 : 0.85), cp.h + 0.08, (cp.z0 + cp.z1) / 2);
      scene.add(edge);
      // 兩端斜坡
      for (const endZ of [cp.z0, cp.z1]) {
        const rampLen = 5;
        const ramp = new THREE.Mesh(
          new THREE.BoxGeometry(1.7, 0.12, rampLen),
          new THREE.MeshStandardMaterial({ color: 0x33284a, roughness: 0.85 }),
        );
        const dir = endZ === cp.z0 ? 1 : -1;
        ramp.position.set(cp.x, cp.h / 2, endZ + dir * (rampLen / 2) * Math.cos(Math.atan2(cp.h, rampLen)));
        ramp.rotation.x = dir * Math.atan2(cp.h, rampLen);
        scene.add(ramp);
        registerOccluder(ramp, ramp.position.x, ramp.position.y, ramp.position.z, 2.2, false, {
          minX: cp.x - 0.85, maxX: cp.x + 0.85,
          minZ: Math.min(endZ, endZ + dir * rampLen),
          maxZ: Math.max(endZ, endZ + dir * rampLen),
          yMin: 0, yMax: cp.h + 0.12,
        });
        // A1：貓道斜坡分段鏡頭盒跟坡面，鏡頭唔入坡底黑平面
        for (let seg = 0; seg < 4; seg++) {
          const f0 = seg / 4;
          const f1 = (seg + 1) / 4;
          const zA = endZ + dir * rampLen * f0;
          const zB = endZ + dir * rampLen * f1;
          camBlockers.push({
            minX: cp.x - 0.85, maxX: cp.x + 0.85,
            minZ: Math.min(zA, zB), maxZ: Math.max(zA, zB),
            yMin: cp.h * (1 - f1) - 0.12, yMax: cp.h * (1 - f0) + 0.12,
          });
        }
      }
      // 支柱
      for (let z = Math.min(cp.z0, cp.z1) + 3; z < Math.max(cp.z0, cp.z1); z += 6) {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.09, 0.09, cp.h, 8),
          new THREE.MeshStandardMaterial({ color: 0x2a2438, roughness: 0.9 }),
        );
        post.position.set(cp.x, cp.h / 2, z);
        scene.add(post);
        colliders.push({ minX: cp.x - 0.16, maxX: cp.x + 0.16, minZ: z - 0.16, maxZ: z + 0.16, h: cp.h });
      }
    }
    // 貓道落點預覽：企喺貓道上面，地面有投影圈話你知跌落去會落邊
    const landingRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.72, 0.055, 8, 36),
      new THREE.MeshBasicMaterial({ color: 0xffd23c, transparent: true, opacity: 0.9 }),
    );
    landingRing.rotation.x = Math.PI / 2;
    landingRing.position.y = 0.09;
    landingRing.visible = false;
    scene.add(landingRing);
    const landingBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 1, 8, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffd23c, transparent: true, opacity: 0.4,
        depthWrite: false, blending: THREE.AdditiveBlending,
      }),
    );
    landingBeam.visible = false;
    scene.add(landingBeam);
    // 地面面向箭嘴：黑貓腳前金色三角，移動方向一眼睇清，
    // 同小地圖箭頭同一方向（試玩：後退嗰陣唔知向邊行）。
    const facingArrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.34, 0.85, 4),
      new THREE.MeshBasicMaterial({
        color: 0xffc23c, transparent: true, opacity: 0.92, depthWrite: false,
      }),
    );
    facingArrow.rotation.x = Math.PI / 2;
    facingArrow.scale.y = 1;
    facingArrow.renderOrder = 4;
    scene.add(facingArrow);
    const autoRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.05, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0x2ee6d8, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    autoRing.rotation.x = Math.PI / 2;
    autoRing.visible = false;
    autoRing.renderOrder = 4;
    scene.add(autoRing);
    // 地面導引帶（橙金帶）：可行路徑 polyline，唔直穿牆。
    // 三層 instanced 線段：奶油光暈描邊（近牆／磚面都分得清）+
    // 啡邊 + 橙金芯；流動箭嘴沿路徑段推進，方向跟路徑唔跟直線。
    const GUIDE_SEG_MAX = 24;
    const guideSegGeo = new THREE.BoxGeometry(1, 0.04, 1);
    guideSegGeo.translate(0, 0, 0.5);
    const makeGuideLayer = (color: number, opacity: number, y: number, order: number) => {
      const mesh = new THREE.InstancedMesh(
        guideSegGeo,
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
        GUIDE_SEG_MAX,
      );
      mesh.position.y = y;
      mesh.renderOrder = order;
      mesh.count = 0;
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    };
    const guideHalo = makeGuideLayer(0xfff3cf, 0.42, 0.075, 2);
    const guideEdge = makeGuideLayer(0x6b4226, 0.72, 0.09, 3);
    const guideBeam = makeGuideLayer(0xffa51f, 0.88, 0.11, 4);
    const guideDummy = new THREE.Object3D();
    // 流動箭嘴：沿光帶逐粒向目標推進，方向一眼睇明，唔靠顏色
    const guideChevrons: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const chev = new THREE.Mesh(
        new THREE.ConeGeometry(0.3, 0.62, 3),
        new THREE.MeshBasicMaterial({
          color: 0xfff3cf, transparent: true, opacity: 0.95,
          depthWrite: false,
        }),
      );
      chev.rotation.order = "YXZ";
      chev.rotation.x = Math.PI / 2;
      chev.renderOrder = 5;
      chev.visible = false;
      scene.add(chev);
      guideChevrons.push(chev);
    }
    // 支線環境化引導：最近支線方向地面一串金色燈籠光點，逐粒亮起引路，
    // 好似街坊沿路掛燈咁——環境講嘢，唔使 UI 箭嘴。
    const sideTrail: THREE.Mesh[] = [];
    for (let i = 0; i < 14; i++) {
      const dot = new THREE.Mesh(
        new THREE.CircleGeometry(0.17, 14),
        new THREE.MeshBasicMaterial({
          color: LAYER.sideGold, transparent: true, opacity: 0,
          depthWrite: false, blending: THREE.AdditiveBlending,
        }),
      );
      dot.rotation.x = -Math.PI / 2;
      dot.position.y = 0.09;
      dot.visible = false;
      dot.renderOrder = 3;
      scene.add(dot);
      sideTrail.push(dot);
    }
    for (const cp of CAT_PATHS) {
      for (const endZ of [cp.z0, cp.z1]) {
        const dir = endZ === cp.z0 ? 1 : -1;
        const disc = new THREE.Mesh(
          new THREE.TorusGeometry(0.62, 0.045, 8, 32),
          new THREE.MeshBasicMaterial({ color: LAYER.catGold, transparent: true, opacity: 0.6 }), // 斜坡腳金環=爬得
        );
        disc.rotation.x = Math.PI / 2;
        disc.position.set(cp.x, 0.09, endZ + dir * 5.4);
        scene.add(disc);
        const ph = rnd() * 10;
        animated.push({
          obj: disc,
          fn: (t) => {
            const sc = 1 + Math.sin(t * 2.6 + ph) * 0.14;
            disc.scale.set(sc, sc, 1);
          },
        });
      }
    }
    function groundYAt(x: number, z: number): number {
      // 坡面重疊時取最高嗰層，唔好靠判斷次序（Claude Patch 5）：
      // 西邊竹棚南斜坡同貓道北斜坡交叉位，舊版先回傳竹棚高度，
      // 向南行會突然跳高超過上升限制變隱形牆，反方向突然跌落。
      let y = 0;
      // 可爬竹棚平台 + 南北斜坡
      if (Math.abs(x - CLIMB.x) <= 1.15) {
        if (z >= CLIMB.z0 && z <= CLIMB.z1) y = CLIMB.h + 0.07;
        else if (z > CLIMB.z0 - CLIMB.ramp && z < CLIMB.z0)
          y = (CLIMB.h + 0.07) * ((z - (CLIMB.z0 - CLIMB.ramp)) / CLIMB.ramp);
        else if (z > CLIMB.z1 && z < CLIMB.z1 + CLIMB.ramp)
          y = (CLIMB.h + 0.07) * (1 - (z - CLIMB.z1) / CLIMB.ramp);
      }
      for (const cp of CAT_PATHS) {
        if (Math.abs(x - cp.x) > 1.1) continue;
        const lo = Math.min(cp.z0, cp.z1);
        const hi = Math.max(cp.z0, cp.z1);
        if (z >= lo && z <= hi) y = Math.max(y, cp.h + 0.06);
        else if (z > hi && z <= hi + 5) y = Math.max(y, (cp.h + 0.06) * (1 - (z - hi) / 5));
        else if (z < lo && z >= lo - 5) y = Math.max(y, (cp.h + 0.06) * (1 - (lo - z) / 5));
      }
      return y;
    }

    // 路面視覺高度：行人路頂 0.185、馬路 0.02、貓道/竹棚跟 groundYAt。
    // 地面導引帶/箭嘴要貼呢個高度，唔好沉入行人路下面睇唔見。
    function surfaceYAt(x: number, z: number): number {
      const gy = groundYAt(x, z);
      if (gy > 0.05) return gy + 0.02;
      return Math.abs(x) > 5.4 && Math.abs(x) < 10.6 ? 0.2 : 0.03;
    }

    // ---- Instancing 統一建造：十幾種小件各一個 draw call ----
    {
      const concrete = new THREE.MeshStandardMaterial({ color: 0x2a3350, roughness: 0.9 }); // 浮雕降對比，唔搶招牌
      const darkMetal = new THREE.MeshStandardMaterial({ color: 0x2c313a, roughness: 0.55, metalness: 0.65 });
      const railGlass = new THREE.MeshStandardMaterial({
        color: 0x8ef4ff, roughness: 0.3, metalness: 0.4, transparent: true, opacity: 0.3,
      });
      const bamboo = new THREE.MeshStandardMaterial({ color: 0x7d6c4e, roughness: 0.95 }); // 竹棚降對比
      buildInst("cornice", new THREE.BoxGeometry(0.3, 0.2, 1), concrete);
      buildInst("balconySlab", new THREE.BoxGeometry(1.3, 0.15, 2.75), concrete);
      buildInst("balconyRail", new THREE.BoxGeometry(0.08, 0.95, 2.75), railGlass);
      buildInst("balconySide", new THREE.BoxGeometry(1.3, 0.95, 0.08), railGlass);
      buildInst("pipe", new THREE.CylinderGeometry(0.09, 0.09, 1, 7), darkMetal);
      buildInst("shopPillar", new THREE.BoxGeometry(0.55, 3.1, 0.55), concrete);
      buildInst("shopStep", new THREE.BoxGeometry(1.15, 0.34, 1.9), concrete);
      buildInst("signBracket", new THREE.CylinderGeometry(0.045, 0.045, 0.9, 6), darkMetal);
      buildInst("railPost", new THREE.CylinderGeometry(0.04, 0.04, 0.95, 6), darkMetal);
      buildInst("bridgeStep", new THREE.BoxGeometry(1.7, 0.18, 0.74), concrete);
      buildInst("bambooV", new THREE.CylinderGeometry(0.05, 0.05, 1, 6), bamboo);
      buildInst("bambooH", new THREE.CylinderGeometry(0.05, 0.05, 1, 6), bamboo);
      buildInst("bambooDiag", new THREE.CylinderGeometry(0.045, 0.045, 1, 6), bamboo);
      buildInst(
        "zebra",
        new THREE.BoxGeometry(1.08, 0.012, 3.4),
        new THREE.MeshStandardMaterial({ color: 0xdfe8f5, roughness: 0.5 }),
      );
      // 遠景天際線三層各一個 instanced draw call
      const skyCols = [0x9db1d8, 0x7d94c4, 0x5a72a8]; // 粉彩天際線
      const skyTex = [texCache[1], texCache[3], texCache[0]];
      for (let i = 0; i < 3; i++) {
        buildInst(
          `skyline${i}`,
          new THREE.BoxGeometry(1, 1, 1),
          new THREE.MeshBasicMaterial({ map: skyTex[i], color: skyCols[i] }),
        );
      }
      buildInst("roofHut", new THREE.BoxGeometry(2.6, 2.1, 3.2),
        new THREE.MeshStandardMaterial({ color: 0x6b5a7a, roughness: 0.95 }));
      buildInst("roofTank", new THREE.CylinderGeometry(1.05, 1.05, 1.9, 12),
        new THREE.MeshStandardMaterial({ color: 0x8a7a68, roughness: 0.85, metalness: 0.05 }));
      buildInst("hutWin", new THREE.PlaneGeometry(0.7, 0.9),
        new THREE.MeshBasicMaterial({ color: 0xffc36b }));
      buildInst("signBack", new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshStandardMaterial({ color: 0x4a2c1a, roughness: 0.7, metalness: 0.2 })); // 啡背板=招牌描邊，唔再係黑平面
      buildInst("doorway", new THREE.PlaneGeometry(1.5, 2.5),
        new THREE.MeshBasicMaterial({ color: 0x2c2018 }));
      // 冷氣機四段共用一個 geometry／材質；遠段隱藏慳 draw call
      {
        const acGeo = new THREE.BoxGeometry(0.5, 0.6, 0.9);
        const acMat = new THREE.MeshStandardMaterial({
          color: 0x9aa2ae, roughness: 0.7, metalness: 0.4,
        });
        for (let band = 0; band < 4; band++) {
          const mesh = buildInst(`acUnit${band}`, acGeo, acMat);
          if (mesh) registerLod(mesh, 0, -74 + band * 37 + 18.5, 80);
        }
      }
    }

    // 任務標記（跟 props 更新）
    const markerGroup = new THREE.Group();
    scene.add(markerGroup);
    let markerSig = "";
    const markerObjs: {
      id: string; gem: THREE.Object3D; ring: THREE.Object3D; baseY: number;
      kind: WorldMarker["kind"]; x: number; z: number;
      beam?: THREE.Object3D; beamBaseY?: number;
      halo?: THREE.Sprite; haloBase?: number;
    }[] = [];
    function rebuildMarkers() {
      const sig = S.markers.map((m) => `${m.id}:${m.kind}:${m.color}`).join("|");
      if (sig === markerSig) return;
      markerSig = sig;
      // 重建前釋放舊標記資源（v0.9.2）：淨 clear 會逐次漏
      disposeObjectResources(markerGroup);
      markerGroup.clear();
      markerObjs.length = 0;
      for (const m of S.markers) {
        const g = new THREE.Group();
        const col = new THREE.Color(m.color);
        if (m.kind === "collect" || m.kind === "anomaly" || m.kind === "investigate") {
          // 紙符標記：收集係黃符，街頭異變係紫符，第一案調查位係青符（場景化，唔用感嘆號）；
          // 夜巡筆記碎片係薄荷色紙頁「筆記」，同平安符分得開
          const isAnomaly = m.kind === "anomaly";
          const isInvestigate = m.kind === "investigate";
          const isNote = m.id.startsWith("note:");
          const tal = doubleSign(
            0.46, 0.92,
            new THREE.MeshBasicMaterial({
              map: canvasTex(64, 128, (gg) => {
                gg.fillStyle = isNote ? "#c9f5e3" : isInvestigate ? "#a8f5ec" : isAnomaly ? "#c9a8ff" : "#f5d76e";
                gg.fillRect(0, 0, 64, 128);
                gg.strokeStyle = isNote ? "#0c7a55" : isInvestigate ? "#0e7d99" : isAnomaly ? "#5b2ee5" : "#b91c1c";
                gg.lineWidth = 4;
                gg.strokeRect(4, 4, 56, 120);
                gg.fillStyle = isNote ? "#0c5a3f" : isInvestigate ? "#0b4a5c" : isAnomaly ? "#3b1d8f" : "#b91c1c";
                gg.font = "bold 40px serif";
                gg.textAlign = "center";
                gg.fillText(isNote ? "筆" : isInvestigate ? "查" : isAnomaly ? "異" : "符", 32, 58);
                gg.fillText(isNote ? "記" : isInvestigate ? "案" : isAnomaly ? "變" : "安", 32, 104);
              }),
            }),
          );
          tal.position.y = 1.35;
          g.add(tal);
          // 灰階形狀分工：收集 = 方框紙符；異變 = 紙符 + 倒三角錐；
          // 調查位 = 紙符 + 正三角錐（唔靠顏色都分到）
          if (isAnomaly || isInvestigate) {
            const spike = new THREE.Mesh(
              new THREE.ConeGeometry(0.24, 0.46, 4),
              new THREE.MeshBasicMaterial({ color: 0xf2e8ff }),
            );
            spike.rotation.x = isAnomaly ? Math.PI : 0;
            spike.position.y = 2.25;
            g.add(spike);
          } else {
            const frame = new THREE.Mesh(
              new THREE.BoxGeometry(0.62, 1.08, 0.035),
              new THREE.MeshBasicMaterial({ color: 0x6b4226 }),
            );
            frame.position.set(0, 1.35, -0.035);
            g.add(frame);
          }
          const halo = glowSprite(
            isInvestigate
              ? "rgba(46,230,216,0.9)"
              : isAnomaly
                ? "rgba(199,125,255,0.85)"
                : "rgba(245,215,110,0.8)",
            2.1,
          );
          halo.position.y = 1.35;
          halo.material.opacity = 0.7; // 可玩光（玩法層）：亮過一切裝飾光
          g.add(halo);
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(0.8, 0.05, 8, 32),
            new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8 }),
          );
          ring.rotation.x = Math.PI / 2;
          ring.position.y = 0.12;
          g.add(ring);
          const beam = new THREE.Mesh(
            new THREE.CylinderGeometry(0.04, 0.11, 1.35, 10, 1, true),
            new THREE.MeshBasicMaterial({
              color: col, transparent: true, opacity: 0.22,
              depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
            }),
          );
          beam.position.y = 0.67;
          g.add(beam);
          markerObjs.push({ id: m.id, gem: tal, ring, baseY: 1.35, kind: m.kind, x: m.x, z: m.z, beam, beamBaseY: 0.67, halo, haloBase: 2.1 });
        } else if (m.kind === "trace") {
          // 支線完成場景痕跡：細盞已亮小燈（靜止，唔跳）+ 地面貓爪印環，
          // 同未做支線嘅大金燈籠分得清——做完唔消失，成條街記得。
          const lamp = new THREE.Mesh(
            new THREE.SphereGeometry(0.26, 14, 10),
            new THREE.MeshBasicMaterial({ color: 0xffd9a0 }),
          );
          lamp.scale.y = 0.85;
          lamp.position.y = 1.05;
          g.add(lamp);
          const post = new THREE.Mesh(
            new THREE.CylinderGeometry(0.045, 0.045, 1.0, 8),
            new THREE.MeshStandardMaterial({ color: 0x3a2f22, roughness: 0.9 }),
          );
          post.position.y = 0.5;
          g.add(post);
          const halo = glowSprite("rgba(255,176,46,0.75)", 1.7);
          halo.position.y = 1.05;
          halo.material.opacity = 0.5;
          g.add(halo);
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(0.85, 0.045, 8, 32),
            new THREE.MeshBasicMaterial({ color: 0xffb02e, transparent: true, opacity: 0.75 }),
          );
          ring.rotation.x = Math.PI / 2;
          ring.position.y = 0.12;
          g.add(ring);
          // 貓爪印：一個大掌墊 + 三個趾墊（灰階形狀都認到係痕跡）
          const pawMat = new THREE.MeshBasicMaterial({ color: 0xffe1b3, transparent: true, opacity: 0.9 });
          const pad = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16), pawMat);
          pad.rotation.x = -Math.PI / 2;
          pad.position.y = 0.1;
          g.add(pad);
          for (const [px, pz] of [[-0.26, -0.3], [0, -0.38], [0.26, -0.3]] as const) {
            const toe = new THREE.Mesh(new THREE.CircleGeometry(0.1, 12), pawMat);
            toe.rotation.x = -Math.PI / 2;
            toe.position.set(px, 0.1, pz);
            g.add(toe);
          }
          markerObjs.push({ id: m.id, gem: lamp, ring, baseY: 1.05, kind: m.kind, x: m.x, z: m.z, halo, haloBase: 1.7 });
        } else if (m.kind === "tram") {
          // 電車站牌：冷青長方牌 + 柱，同支線金燈籠／主線菱形完全唔同形
          const pole = new THREE.Mesh(
            new THREE.CylinderGeometry(0.06, 0.06, 2.6, 8),
            new THREE.MeshStandardMaterial({ color: 0x2c3a4a, roughness: 0.5, metalness: 0.6 }),
          );
          pole.position.y = 1.3;
          g.add(pole);
          const sign = doubleSign(
            1.15, 0.72,
            new THREE.MeshBasicMaterial({
              map: neonTexCached("叮叮站", LAYER.tramCyan, false),
            }),
          );
          sign.position.y = 2.45;
          g.add(sign);
          const halo = glowSprite("rgba(0,213,232,0.8)", 2.4);
          halo.position.y = 2.45;
          halo.material.opacity = 0.55;
          g.add(halo);
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(0.9, 0.05, 8, 32),
            new THREE.MeshBasicMaterial({ color: 0x00d5e8, transparent: true, opacity: 0.85 }),
          );
          ring.rotation.x = Math.PI / 2;
          ring.position.y = 0.12;
          g.add(ring);
          const beam = new THREE.Mesh(
            new THREE.CylinderGeometry(0.04, 0.12, 2.4, 10, 1, true),
            new THREE.MeshBasicMaterial({
              color: 0x00d5e8, transparent: true, opacity: 0.2,
              depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
            }),
          );
          beam.position.y = 1.2;
          g.add(beam);
          markerObjs.push({ id: m.id, gem: sign, ring, baseY: 2.45, kind: m.kind, x: m.x, z: m.z, beam, beamBaseY: 1.2, halo, haloBase: 2.4 });
        } else if (m.kind === "side") {
          // 支線金色燈籠：場景化提示代替感嘆號；環色分回扣金／街坊青／連鎖紫／常駐琥珀
          const lantern = new THREE.Group();
          const body = new THREE.Mesh(
            new THREE.SphereGeometry(0.42, 16, 12),
            new THREE.MeshBasicMaterial({ color: 0xffc95e }),
          );
          body.scale.y = 0.82;
          lantern.add(body);
          for (const dy of [-0.36, 0.36]) {
            const cap = new THREE.Mesh(
              new THREE.CylinderGeometry(0.17, 0.2, 0.12, 12),
              new THREE.MeshBasicMaterial({ color: 0x8a2a1a }),
            );
            cap.position.y = dy;
            lantern.add(cap);
          }
          const tassel = new THREE.Mesh(
            new THREE.CylinderGeometry(0.035, 0.06, 0.42, 8),
            new THREE.MeshBasicMaterial({ color: LAYER.sideGold }), // 流蘇金色，紅留俾警戒
          );
          tassel.position.y = -0.62;
          lantern.add(tassel);
          lantern.position.y = 2.45;
          g.add(lantern);
          const halo = glowSprite("rgba(255,176,46,0.9)", 3.0); // 支線金光
          halo.position.y = 2.45;
          halo.material.opacity = 0.75; // 可玩光（玩法層）
          g.add(halo);
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(1.0, 0.055, 8, 36),
            new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85 }),
          );
          ring.rotation.x = Math.PI / 2;
          ring.position.y = 0.13;
          g.add(ring);
          const beam = new THREE.Mesh(
            new THREE.CylinderGeometry(0.05, 0.14, 2.45, 10, 1, true),
            new THREE.MeshBasicMaterial({
              color: 0xffb02e, transparent: true, opacity: 0.18,
              depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
            }),
          );
          beam.position.y = 1.22;
          g.add(beam);
          markerObjs.push({ id: m.id, gem: lantern, ring, baseY: 2.45, kind: m.kind, x: m.x, z: m.z, beam, beamBaseY: 1.22, halo, haloBase: 3.0 });
        } else if (m.kind === "locked") {
          // 未解鎖：細灰菱形，冇光柱冇光環——灰階一眼知唔係可玩目標
          const gem = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.3),
            new THREE.MeshBasicMaterial({ color: 0x5a6480 }),
          );
          gem.position.y = 2.2;
          g.add(gem);
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(0.8, 0.04, 8, 28),
            new THREE.MeshBasicMaterial({ color: 0x5a6480, transparent: true, opacity: 0.35 }),
          );
          ring.rotation.x = Math.PI / 2;
          ring.position.y = 0.12;
          g.add(ring);
          markerObjs.push({ id: m.id, gem, ring, baseY: 2.2, kind: m.kind, x: m.x, z: m.z });
        } else {
          // 主線：大菱形 + 白芯 + 雙環 + 粗光柱（形狀同亮度都係全場最搶眼，灰階可讀）
          const gem = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.46),
            new THREE.MeshBasicMaterial({ color: col }),
          );
          gem.position.y = 3.1;
          const core = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.2),
            new THREE.MeshBasicMaterial({ color: 0xffffff }),
          );
          gem.add(core); // 白芯跟住菱形一齊按距離縮放
          g.add(gem);
          const halo = glowSprite(m.color, 3.4);
          halo.position.y = 3.1;
          halo.material.opacity = 0.72; // 可玩光（玩法層）
          g.add(halo);
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(1.15, 0.06, 10, 36),
            new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9 }),
          );
          ring.rotation.x = Math.PI / 2;
          ring.position.y = 0.14;
          g.add(ring);
          const outerRing = new THREE.Mesh(
            new THREE.TorusGeometry(1.5, 0.035, 8, 40),
            new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }),
          );
          outerRing.rotation.x = Math.PI / 2;
          outerRing.position.y = 0.1;
          g.add(outerRing);
          const beam = new THREE.Mesh(
            new THREE.CylinderGeometry(0.16, 0.3, 3.1, 12, 1, true),
            new THREE.MeshBasicMaterial({
              color: col,
              transparent: true,
              opacity: 0.28,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
              side: THREE.DoubleSide,
            }),
          );
          beam.position.y = 1.55;
          g.add(beam);
          markerObjs.push({ id: m.id, gem, ring, baseY: 3.1, kind: m.kind, x: m.x, z: m.z, beam, beamBaseY: 1.55, halo, haloBase: 3.4 });
        }
        // α：收集標記跟返地面高度——貓道上面嘅筆記碎片／霓虹
        // 碎片標記企喺木板上面，唔再沉喺地面俾玩家搵唔到。
        g.position.set(m.x, m.kind === "collect" ? groundYAt(m.x, m.z) : 0, m.z);
        markerGroup.add(g);
      }
    }

    // 垂直地標錨點：高處空心菱形 + 垂直光柱，未到訪冷青、到訪後暖金實心。
    // 企到平台高度先觸發巡夜記憶，地面行過唔算——垂直探索有回報。
    const anchorGroup = new THREE.Group();
    scene.add(anchorGroup);
    let anchorSig = "";
    const anchorObjs: { gem: THREE.Object3D; baseY: number }[] = [];
    function rebuildAnchors() {
      const sig = S.anchors.map((a) => `${a.id}:${a.found ? 1 : 0}`).join("|");
      if (sig === anchorSig) return;
      anchorSig = sig;
      disposeObjectResources(anchorGroup);
      anchorGroup.clear();
      anchorObjs.length = 0;
      for (const a of S.anchors) {
        const g = new THREE.Group();
        const col = a.found ? 0xffc23c : 0x00d5e8;
        const gem = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.34),
          new THREE.MeshBasicMaterial({
            // 未到訪係半透明實心菱形，唔用 wireframe（試玩話似 debug 線框）
            color: col, transparent: true, opacity: a.found ? 0.95 : 0.62,
            depthWrite: false,
          }),
        );
        gem.position.y = a.y + 1.5;
        g.add(gem);
        const halo = glowSprite(a.found ? "rgba(255,194,60,0.85)" : "rgba(0,213,232,0.8)", 2.2);
        halo.position.y = a.y + 1.5;
        halo.material.opacity = a.found ? 0.6 : 0.5;
        g.add(halo);
        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.035, 0.09, 4.6, 8, 1, true),
          new THREE.MeshBasicMaterial({
            color: col, transparent: true, opacity: 0.28,
            depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
          }),
        );
        beam.position.y = a.y + 2.3;
        g.add(beam);
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(0.72, 0.045, 8, 32),
          new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85 }),
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = a.y + 0.12;
        g.add(ring);
        g.position.set(a.x, 0, a.z);
        anchorGroup.add(g);
        anchorObjs.push({ gem, baseY: a.y + 1.5 });
      }
    }

    // 輸入：鍵盤
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (S.paused) return;
      S.keys.add(k);
      if (e.repeat) return; // 撳住唔放唔好連續觸發動作（閃避尤其）
      if (k === "e" && S.nearId) S.onInteract(S.nearId);
      if (k === " ") { S.act = "jump"; S.actUntil = performance.now() + 500; }
      if (k === "j") { S.act = "attack"; S.actUntil = performance.now() + 500; }
      if (k === "k") { S.act = "dodge"; S.actUntil = performance.now() + 500; }
      if (k === "l") { S.act = "skill"; S.actUntil = performance.now() + 500; }
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) => S.keys.delete(e.key.toLowerCase());
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    // 輸入：左半拖曳移動、右半拖曳轉鏡頭喺 root 層處理（多點觸控分工）；
    // 畫布只留雙擊回正。
    const el = renderer.domElement;
    const onDblClick = () => { /* 雙擊地面行過去由 root onDoubleClick 處理；回正用回正掣 */ };
    el.addEventListener("dblclick", onDblClick);

    const resize = () => {
      const w = mount.clientWidth || 390;
      const h = mount.clientHeight || 640;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      // 桌面闊屏收窄垂直 FOV：水平視角唔好闊到兩邊牆面食晒畫面變黑平面；
      // 手機直版維持 60 度。
      camera.fov = camera.aspect > 1
        ? Math.max(42, Math.min(60, (2 * Math.atan(Math.tan(Math.PI / 6) / Math.pow(camera.aspect, 0.55)) * 180) / Math.PI))
        : 60;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const clock = new THREE.Clock();
    let raf = 0;
    // 畫質 preset 自動降級：量度 FPS，唔夠順就降 pixelRatio / 雨量 / 霧
    let qualityTier = softwareGL ? 2 : 0; // 0 高 1 中 2 流暢
    let lastFrameMs = performance.now();
    let fpsAcc = 0;
    let fpsFrames = 0;
    let fpsTimer = 0;
    let lodScale = softwareGL ? 0.5 : 1;
    let rainCount = softwareGL ? 320 : 1100;
    const applyQuality = (tier: number) => {
      qualityTier = tier;
      // 效能 P0：pixel ratio 封頂、雨量、霧、光源預算、LOD 距離一齊分級
      const dpr = softwareGL
        ? 0.7
        : Math.min(
            window.devicePixelRatio,
            tier === 0 ? (window.innerWidth > 1100 ? 1.35 : 1.6) : tier === 1 ? 1.25 : 1.0,
          );
      renderer.setPixelRatio(dpr);
      resize();
      rainCount = tier === 0 ? RAIN_N : tier === 1 ? 650 : 320;
      rainGeo.setDrawRange(0, rainCount);
      mistGroup.visible = tier < 2;
      lodScale = tier === 0 ? 1 : tier === 1 ? 0.72 : 0.5;
      optionalLights.forEach((light, i) => {
        light.visible = tier === 0 || (tier === 1 && i % 2 === 0);
      });
      setQuality(tier === 0 ? "高畫質" : tier === 1 ? "平衡畫質" : "流暢畫質");
    };
    if (softwareGL) applyQuality(2);
    let walkPhase = 0;
    let lodTimer = 0;
    let nightPhase = "";
    let nightClock = 0; // 夜間規律計時：電車掩體期間凍結
    let tramCover = false;
    let climbNear = false;
    // 出生背向鏡頭望街道深處（鏡頭喺 +z，貓面 -z）；停定會自動轉返
    // 鏡頭前方，唔會企定之後一直正面向住鏡頭。
    let facing = Math.PI;
    let idleT = 0;
    let saveTimer = 0;
    let mapTimer = 0;
    // 鏡頭一開始就企喺理想跟隨位（同每幀 desired 同一條式），
    // 唔好由高處慢慢滑入嚟穿過牌坊／泊車／竹棚遮住出生畫面。
    const camPos = new THREE.Vector3(
      S.pos.x,
      groundYAt(S.pos.x, S.pos.z) + 1.8 + Math.sin(S.pitch) * CAM_DIST_DEFAULT,
      S.pos.z + Math.cos(S.pitch) * CAM_DIST_DEFAULT,
    );
    let turnaroundT = 0;
    let autoStuckT = 0;
    let autoRepathed = false;
    let autoStuckPos = { ...S.pos };
    let guideArrowIdx: number | null = null;

    // A2 夾位解困：engine resolvePlayerCollision 多重推擠 +
    // 逃生搜尋，俾電車／的士／平台邊／柱夾住都出得返嚟，
    // 唔再 W／A 唔郁要跳先走得。高度層（平台上唔俾推、簷篷底
    // 行得過）喺 engine playerBoxApplies 統一判定。
    function collide(nx: number, nz: number) {
      syncGateColliders();
      return resolvePlayerCollision({ x: nx, z: nz }, colliders, {
        radius: 0.48,
        bounds: { minX: -27, maxX: 27, minZ: -70, maxZ: 178 },
        groundYAt,
      });
    }

    // 滑步移動：X／Z 分軸行，撞牆嗰軸停、另一軸照滑，斜行貼牆唔會卡死；
    // 每軸再分步（每步 ≤0.22）防高速穿薄牆。主移動／閃避／攻擊前衝共用。
    function moveWithSlide(dx: number, dz: number) {
      const steps = substepCount(Math.hypot(dx, dz));
      // 防側爬：地面高度一步跳升超過 0.6（側邊入貓道／竹棚平台）
      // 就取消嗰軸，必須由斜坡腳沿坡行上去；跌落嚟唔受限，
      // 跳起嗰陣可以落返平台邊。
      const tryAxis = (nx: number, nz: number) => {
        const cand = collide(nx, nz);
        const rise = groundYAt(cand.x, cand.z) - groundYAt(S.pos.x, S.pos.z);
        if (rise > 0.6 && S.jumpY < 0.55) return;
        S.pos = cand;
      };
      for (let i = 0; i < steps; i++) {
        tryAxis(S.pos.x + dx / steps, S.pos.z);
        tryAxis(S.pos.x, S.pos.z + dz / steps);
      }
    }

    // 鏡頭防穿牆（統一鏡頭碰撞）：colliders + camBlockers 一次過
    // 轉成 engine CameraBox 快取，射線截停同推返出牆都用共用
    // 解析式幾何，唔再採樣——薄招牌／簷篷唔會俾射線跳過。
    // 低矮障礙（車、木箱）頂高寫喺 yMax，鏡頭越得過唔無故拉近。
    let cameraBoxesCache: CameraBox[] | null = null;
    function cameraBoxes(): CameraBox[] {
      if (syncGateColliders()) cameraBoxesCache = null;
      if (!cameraBoxesCache) {
        cameraBoxesCache = [
          ...colliders.map((c): CameraBox => ({
            minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ,
            yMin: c.yMin ?? -10, yMax: (c.h ?? 40) + 0.25, radius: 0.46,
            pushMode: c.yMin !== undefined && (c.h ?? 40) - c.yMin < 1.2 ? "lift" : "xz",
          })),
          ...camBlockers.map((b): CameraBox => ({
            minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ,
            yMin: b.yMin, yMax: b.yMax, radius: 0.42,
            pushMode: b.yMax - b.yMin < 1.2 ? "lift" : "shortest",
          })),
        ];
      }
      return cameraBoxesCache;
    }
    function cameraCollide(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3 {
      const resolved = resolveCameraPosition(from, to, cameraBoxes(), {
        radius: 0.46,
        // minDistance 只係希望距離：牆近過佢就停喺牆前，唔入牆湊數；
        // 視線太短由 chooseSafeCameraYaw 繞安全角度（v0.9.1）
        minDistance: 3.2,
        bounds: { minX: -30, maxX: 30, minY: 0.7, minZ: -74, maxZ: 184 },
      });
      return new THREE.Vector3(resolved.position.x, resolved.position.y, resolved.position.z);
    }
    // 鏡頭平滑途中如果入咗牆，推返出嚟（唔會見到牆入面）
    function pushCameraOut(p: THREE.Vector3) {
      const out = pushPointOutOfCameraBoxes(p, cameraBoxes(), { radius: 0.46, passes: 6 });
      p.set(
        Math.max(-30, Math.min(30, out.x)),
        Math.max(0.7, out.y),
        Math.max(-74, Math.min(184, out.z)),
      );
    }

    // 導航障礙盒：地面行唔過嘅 colliders（招牌／簷篷喺頭頂唔計，
    // 低矮雪糕筒唔計）；橙金帶同雙擊自動行共用同一套可行路徑。
    let navBoxesCache: NavBox[] | null = null;
    function navBoxes(): NavBox[] {
      if (syncGateColliders()) { navBoxesCache = null; navCache.clear(); }
      if (!navBoxesCache) {
        navBoxesCache = colliders
          .filter((c) => (c.yMin === undefined || c.yMin <= 1.85) && (c.h === undefined || c.h > 0.9))
          .map((c) => ({ minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ }));
      }
      return navBoxesCache;
    }
    // 導航單一源（v0.9.2）：橙金帶、任務箭嘴、小地圖、
    // 雙擊自動行、支線／靈視光點全部經 sharedNavPath()
    // 拎同一條快取路線，唔再各自計一條互相打架。
    // - 行過嘅 waypoint 即刻清走（pruneNavPath），第一段唔指返轉頭；
    // - 玩家偏離路線 >2.6 米或者目標轉咗先重算 A*，唔逐幀跳；
    // - 無路就回 null（無路停）：唔俾直穿牆假路線；失敗結果
    //   都快取，玩家行開 3 米先再試，唔逐幀重跑 A* 塞主線程。
    const navCache = new Map<
      string,
      { path: Vec2[]; failPos: Vec2 | null }
    >();
    function sharedNavPath(target: Vec2): Vec2[] | null {
      if (syncGateColliders()) { navBoxesCache = null; navCache.clear(); }
      const key = `${target.x.toFixed(1)}:${target.z.toFixed(1)}`;
      const entry = navCache.get(key);
      if (entry && entry.path.length >= 2) {
        const pruned = pruneNavPath(entry.path, S.pos);
        let nearest = Number.POSITIVE_INFINITY;
        for (let i = 1; i < pruned.length; i++) {
          const a = pruned[i - 1]!;
          const b = pruned[i]!;
          const abx = b.x - a.x;
          const abz = b.z - a.z;
          const len2 = abx * abx + abz * abz || 1;
          const tt = Math.max(
            0,
            Math.min(1, ((S.pos.x - a.x) * abx + (S.pos.z - a.z) * abz) / len2),
          );
          nearest = Math.min(
            nearest,
            Math.hypot(S.pos.x - (a.x + abx * tt), S.pos.z - (a.z + abz * tt)),
          );
        }
        if (nearest <= 2.6) {
          entry.path = pruned;
          return pruned.map((pt) => ({ ...pt }));
        }
      } else if (entry?.failPos) {
        const moved = Math.hypot(S.pos.x - entry.failPos.x, S.pos.z - entry.failPos.z);
        if (moved < 3) return null;
      }
      const path = findNavPath({ ...S.pos }, { x: target.x, z: target.z }, navBoxes());
      if (path.length < 2) {
        navCache.set(key, { path: [], failPos: { ...S.pos } });
        return null;
      }
      navCache.set(key, { path, failPos: null });
      // 快取封頂：只留最近幾個目標，唔無限脹
      while (navCache.size > 6) {
        const oldest = navCache.keys().next().value;
        if (oldest === undefined || oldest === key) break;
        navCache.delete(oldest);
      }
      return path.map((pt) => ({ ...pt }));
    }
    function currentGuidePath(): { points: Vec2[]; length: number } | null {
      const gp = S.guidePos;
      if (!gp) return null;
      const points = sharedNavPath({ x: gp.x, z: gp.z });
      if (!points) return null;
      return { points, length: pathLength(points) };
    }

    // A2 載入 sanitize：存檔位置如果夾喺車／柱／平台邊入面，
    // 一入街即刻用解困推返出嚟並寫返存檔，唔好重載照樣夾住。
    {
      const sanitized = collide(S.pos.x, S.pos.z);
      if (Math.hypot(sanitized.x - S.pos.x, sanitized.z - S.pos.z) > 0.04) {
        S.pos = sanitized;
        S.onPosSave(S.pos.x, S.pos.z);
      }
    }

    // 出生安全檢查：初始鏡頭位如果俾牆／招牌截到好短，即刻揀附近
    // 安全角度 snap 過去，第一眼唔會大半畫面黑牆／wireframe。
    {
      const head = new THREE.Vector3(
        S.pos.x,
        groundYAt(S.pos.x, S.pos.z) + 1.9,
        S.pos.z,
      );
      const safe = chooseSafeCameraYaw(head, S.yaw, S.pitch, CAM_DIST_DEFAULT, cameraBoxes(), {
        radius: 0.46,
        minDistance: 3.2,
      });
      if (safe.hit || safe.yaw !== S.yaw) {
        S.yaw = safe.yaw;
        camPos.set(safe.position.x, safe.position.y, safe.position.z);
      } else {
        camPos.copy(cameraCollide(head, camPos));
      }
      pushCameraOut(camPos);
    }

    // 雙擊地面行過去（桌面後備）：射線打地面平面，目標夾喺街道範圍，
    // 之後用同一套碰撞滑步行，唔穿牆；手動搖桿／WASD 即取消。
    clickMoveRef.current = (clientX, clientY, rect) => {
      if (S.paused) return;
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndc, camera);
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -groundYAt(S.pos.x, S.pos.z));
      const hit = new THREE.Vector3();
      if (!ray.ray.intersectPlane(plane, hit)) return;
      const clicked = {
        x: Math.max(-24, Math.min(24, hit.x)),
        z: Math.max(-68, Math.min(178, hit.z)),
      };
      // 雙擊吸附（v0.9.1 收窄）：淨係雙擊調查位／主線／街坊／
      // 收集 3.4 米內先吸附，行到停低距離自動停，唔衝過龍、
      // 唔貼住 NPC；雙擊空地就去嗰點停低，唔俾遠處標記搶走。
      // 舊版吸附半徑 7 米，雙擊空地成日俾隔籬標記扯過龍。
      let target = clicked;
      let stopDist = 0.3;
      let bestSnap = 3.4;
      const snapCandidates: { x: number; z: number; stop: number }[] = [
        ...(S.guidePos ? [{ x: S.guidePos.x, z: S.guidePos.z, stop: 1.9 }] : []),
        ...S.markers
          .filter(
            (m) =>
              (m.kind === "investigate" ||
                m.kind === "main" ||
                m.kind === "side" ||
                m.kind === "collect" ||
                m.kind === "anomaly") &&
              // 高處收集唔吸附：地面雙擊貓道筆記唔好自動行去
              // 木板底企定，拾起掣唔會出，玩家以為壞咗
              (m.kind !== "collect" ||
                groundYAt(m.x, m.z) - groundYAt(S.pos.x, S.pos.z) <= 1.4),
          )
          .map((m) => ({
            x: m.x,
            z: m.z,
            stop: m.kind === "collect" ? 1.2 : 1.9,
          })),
      ];
      for (const c of snapCandidates) {
        const d = Math.hypot(c.x - clicked.x, c.z - clicked.z);
        if (d < bestSnap) {
          bestSnap = d;
          target = { x: c.x, z: c.z };
          stopDist = c.stop;
        }
      }
      // 無路停（v0.9.2）：計唔到可行路徑就唔出發，唔好
      // 直線磨牆；出句提示俾玩家知點解黑貓唔郁。
      const rawPath = sharedNavPath(target);
      if (!rawPath) {
        S.autoTarget = null;
        S.autoPath = null;
        showChipToast("no-path");
        setStarted(true);
        return;
      }
      S.autoTarget = target;
      S.autoStopDist = stopDist;
      // 路徑尾段清走貼住目標嘅中途點，唔好行過目標再擰返轉頭
      S.autoPath = rawPath.filter(
        (p, i) =>
          i === 0 ||
          i === rawPath.length - 1 ||
          Math.hypot(p.x - target.x, p.z - target.z) > 1.0,
      );
      setStarted(true);
    };

    function drawMinimap() {
      const cv = minimapRef.current;
      if (!cv) return;
      const g = cv.getContext("2d");
      if (!g) return;
      const W = cv.width;
      const H = cv.height;
      const mx = (x: number) => ((x + 30) / 60) * W;
      const mz = (z: number) => ((z + 76) / 262) * H; // v0.14.0 海邊夜話入小地圖（z -76–186）
      g.fillStyle = "#fff6e3";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#d9c9a8";
      g.fillRect(mx(-5.5), 0, mx(5.5) - mx(-5.5), H);
      for (const cz of [-35, 0, 35, 78]) g.fillRect(0, mz(cz - 5), W, mz(cz + 5) - mz(cz - 5));
      // 海邊夜話：東邊海面 + 碼頭 + 長廊底色，一眼分到新區
      g.fillStyle = "#7fc4dc";
      g.fillRect(mx(11), mz(114), mx(30) - mx(11), mz(182) - mz(114));
      g.fillStyle = "#c9a87a";
      g.fillRect(mx(-11), mz(114), mx(11) - mx(-11), mz(178) - mz(114));
      g.fillRect(mx(11), mz(146), mx(21.4) - mx(11), mz(154) - mz(146));
      g.fillStyle = "#a8b8dc";
      for (const c of colliders) {
        g.fillRect(mx(c.minX), mz(c.minZ), Math.max(2, mx(c.maxX) - mx(c.minX)), Math.max(2, mz(c.maxZ) - mz(c.minZ)));
      }
      // 小地圖形狀分工（灰階可讀）：主線菱形、支線圓、收集方、異變三角、未解鎖細灰點
      for (const m of S.markers) {
        const px = mx(m.x);
        const pz = mz(m.z);
        g.fillStyle = m.kind === "locked" ? "#5a6480" : m.color;
        g.beginPath();
        if (m.kind === "main") {
          g.moveTo(px, pz - 5.5); g.lineTo(px + 4.5, pz); g.lineTo(px, pz + 5.5); g.lineTo(px - 4.5, pz);
          g.closePath(); g.fill();
          g.strokeStyle = "#6b4226"; g.lineWidth = 1.4; g.stroke();
        } else if (m.kind === "investigate") {
          // 調查位：空心菱形（同主線實心菱形分形）
          g.moveTo(px, pz - 5); g.lineTo(px + 4, pz); g.lineTo(px, pz + 5); g.lineTo(px - 4, pz);
          g.closePath();
          g.strokeStyle = m.color; g.lineWidth = 2.2; g.stroke();
          g.fillStyle = "#fff6e3";
          g.beginPath(); g.arc(px, pz, 1.2, 0, Math.PI * 2); g.fill();
        } else if (m.kind === "collect") {
          g.rect(px - 3.2, pz - 3.2, 6.4, 6.4); g.fill();
          g.strokeStyle = "#6b4226"; g.lineWidth = 1; g.stroke();
        } else if (m.kind === "anomaly") {
          g.moveTo(px, pz + 4.5); g.lineTo(px + 4, pz - 3.5); g.lineTo(px - 4, pz - 3.5);
          g.closePath(); g.fill();
        } else if (m.kind === "trace") {
          // 痕跡：細金點白芯（已完成，唔搶眼）
          g.arc(px, pz, 2.6, 0, Math.PI * 2); g.fill();
          g.fillStyle = "#fff6e3";
          g.beginPath(); g.arc(px, pz, 1.1, 0, Math.PI * 2); g.fill();
        } else if (m.kind === "tram") {
          g.rect(px - 4, pz - 2.2, 8, 4.4); g.fill();
          g.strokeStyle = "#6b4226"; g.lineWidth = 1; g.stroke();
        } else if (m.kind === "locked") {
          g.arc(px, pz, 2, 0, Math.PI * 2); g.fill();
        } else {
          g.arc(px, pz, 3.4, 0, Math.PI * 2); g.fill();
        }
      }
      // 可爬竹棚：金色▲（同場景箭嘴同形，灰階都認到）
      {
        const px = mx(CLIMB.x);
        const pz = mz((CLIMB.z0 + CLIMB.z1) / 2);
        g.fillStyle = "#ffc23c";
        g.beginPath();
        g.moveTo(px, pz - 5); g.lineTo(px + 4.5, pz + 4); g.lineTo(px - 4.5, pz + 4);
        g.closePath(); g.fill();
        g.strokeStyle = "#6b4226"; g.lineWidth = 1; g.stroke();
      }
      // 垂直錨點：未到訪空心菱形◇、到訪實心金菱形◆
      for (const a of S.anchors) {
        const px = mx(a.x);
        const pz = mz(a.z);
        g.beginPath();
        g.moveTo(px, pz - 4.5); g.lineTo(px + 3.6, pz); g.lineTo(px, pz + 4.5); g.lineTo(px - 3.6, pz);
        g.closePath();
        if (a.found) {
          g.fillStyle = "#ffc23c"; g.fill();
        } else {
          g.strokeStyle = "#00d5e8"; g.lineWidth = 1.4; g.stroke();
        }
      }
      // 導引路徑（同橙金帶同一條 polyline）：小地圖相對方向一致
      {
        const guide = currentGuidePath();
        if (guide && guide.points.length > 1) {
          g.strokeStyle = "#6b4226";
          g.lineWidth = 4;
          g.lineJoin = "round";
          g.beginPath();
          guide.points.forEach((pt, i) => {
            if (i === 0) g.moveTo(mx(pt.x), mz(pt.z));
            else g.lineTo(mx(pt.x), mz(pt.z));
          });
          g.stroke();
          g.strokeStyle = "#ffa51f";
          g.lineWidth = 2.2;
          g.stroke();
          const end = guide.points[guide.points.length - 1]!;
          g.strokeStyle = "#c23a5e";
          g.lineWidth = 2;
          g.beginPath();
          g.arc(mx(end.x), mz(end.z), 6, 0, Math.PI * 2);
          g.stroke();
        }
      }
      // 玩家箭頭（暖金=黑貓層）
      g.save();
      g.translate(mx(S.pos.x), mz(S.pos.z));
      g.rotate(Math.atan2(Math.sin(facing), Math.cos(facing)) * -1 + Math.PI);
      g.fillStyle = "#ffc23c";
      g.beginPath();
      g.moveTo(0, -6);
      g.lineTo(4.4, 5);
      g.lineTo(-4.4, 5);
      g.closePath();
      g.fill();
      g.restore();
      g.fillStyle = "#4a2c1a";
      g.font = "bold 10px sans-serif";
      g.fillText("北", 5, 13);
      g.fillStyle = "#0e5a74";
      g.fillText("海邊夜話", mx(-10), mz(120));
      g.fillText("燈塔", mx(-16), mz(174));
    }

    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!S.active) {
        // 收起期間（其他分頁／戰鬥中）唔 render、唔回報電車階段，
        // 只係排走時鐘同 FPS 基準，返嚟嗰幀唔跳步、唔誤判跌畫質。
        // 場景常駐唔拆，切分頁返嚟即刻行得，唔使重建貼圖。
        clock.getDelta();
        lastFrameMs = performance.now();
        return;
      }
      try {
        const dt = clampDelta(clock.getDelta()); // delta-time 封頂，卡頓／切後台唔跳步
        const t = clock.elapsedTime;
        rebuildMarkers();
        rebuildAnchors();
        // 巡夜記憶錨點到訪偵測（高處先算）+ 電車時間表階段回報
        {
          const gy = groundYAt(S.pos.x, S.pos.z);
          for (const a of S.anchors) {
            if (a.found) continue;
            if (Math.hypot(a.x - S.pos.x, a.z - S.pos.z) < 2.3 && gy >= a.y - 0.7) {
              setAnchorToast({ label: a.label, memory: a.memory });
              S.onAnchor?.(a.id);
              break;
            }
          }
          const cycleT = t % 46;
          const phase = cycleT < 9 ? "arriving" : cycleT < 24 ? "passing" : cycleT < 28.5 ? "departing" : "waiting";
          if (phase !== tramPhaseRef.current) {
            tramPhaseRef.current = phase;
            S.onTramPhase?.(phase);
          }
          const secs = Math.ceil(46 - cycleT);
          if (secs !== tramSecsRef.current) {
            tramSecsRef.current = secs;
            setTramInfo({
              phase: phase === "arriving" ? "駛入中" : phase === "passing" ? "經過中" : phase === "departing" ? "離站入霧" : "等下一班",
              secs,
            });
          }
        }
        // FPS 監察（用真實幀時間，唔用 clamp 咗嘅 dt；每 2.5 秒評估）
        const nowMs = performance.now();
        const realDt = Math.min(1, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
        lastFrameMs = nowMs;
        fpsAcc += 1 / realDt; fpsFrames += 1; fpsTimer += realDt;
        if (fpsTimer > 2.5 && fpsFrames > 10) {
          const fps = fpsAcc / fpsFrames;
          fpsAcc = 0; fpsFrames = 0; fpsTimer = 0;
          if (fps < 24 && qualityTier < 2) applyQuality(qualityTier + 1);
          else if (!softwareGL && fps > 55 && qualityTier > 0) applyQuality(qualityTier - 1);
        }
        // 雨落 + 跟住玩家
        if (!reduced) {
          const fall = dt * 24;
          for (let i = 0; i < rainCount; i++) {
            const yi = i * 3 + 1;
            const xi = i * 3;
            rainPos[yi] = (rainPos[yi] ?? 0) - fall;
            rainPos[xi] = (rainPos[xi] ?? 0) + dt * 2.2;
            if ((rainPos[yi] ?? 0) < 0) rainPos[yi] = 26;
            if ((rainPos[xi] ?? 0) > 23) rainPos[xi] = -23;
          }
          const attr = rainGeo.getAttribute("position");
          if (attr) attr.needsUpdate = true;
        }
        rain.position.set(S.pos.x, 0, S.pos.z);

        // 移動輸入（搖桿 + WASD，相對鏡頭）
        let ix = S.paused ? 0 : S.joy.x;
        let iy = S.paused ? 0 : S.joy.y;
        if (!S.paused && (S.keys.has("w") || S.keys.has("arrowup"))) iy -= 1;
        if (!S.paused && (S.keys.has("s") || S.keys.has("arrowdown"))) iy += 1;
        if (!S.paused && (S.keys.has("a") || S.keys.has("arrowleft"))) ix -= 1;
        if (!S.paused && (S.keys.has("d") || S.keys.has("arrowright"))) ix += 1;
        const mag = Math.min(1, Math.hypot(ix, iy));
        const running = (S.keys.has("shift") || mag > 0.92) && S.stamina > 1;
        let moving = false;
        // 移動數學喺 engine（純邏輯）：輸入→世界方向、delta-time 距離、分步防穿牆
        let moveVec = movementVector(ix, iy, S.yaw);
        if (moveVec) {
          S.autoTarget = null; // 手動輸入即取消自動行
          S.autoPath = null;
        } else if (S.autoTarget && !S.paused && S.dodgeT <= 0) {
          // 跟可行路徑 waypoint 行（唔直穿牆、唔貼 NPC）；
          // 近終點減速，入到停低距離即停，唔衝過調查位。
          const finalDist = Math.hypot(S.autoTarget.x - S.pos.x, S.autoTarget.z - S.pos.z);
          if (finalDist <= S.autoStopDist) {
            S.autoTarget = null;
            S.autoPath = null;
          } else {
            if (!S.autoPath || S.autoPath.length < 2) {
              S.autoPath = sharedNavPath(S.autoTarget);
            }
            if (!S.autoPath) {
              // 無路停：中途條路斷咗就停低，唔磨牆唔穿牆
              S.autoTarget = null;
              showChipToast("no-path");
            } else {
            // 清走行過嘅 waypoint（同導引同一套 pruneNavPath）
            S.autoPath = pruneNavPath(S.autoPath, S.pos, 0.7);
            const wp = S.autoPath[1] ?? S.autoTarget;
            const adx = wp.x - S.pos.x;
            const adz = wp.z - S.pos.z;
            const adist = Math.hypot(adx, adz) || 1;
            // 沿線減速（v0.9.2）：按沿路徑剩餘長同轉彎收慢，
            // 唔按直線距離；最後一段步距再夾住（v0.9.1 唔過龍）。
            let slow = autoNavMagnitude(S.autoPath, S.autoStopDist);
            const onFinalSegment = S.autoPath.length <= 2;
            if (onFinalSegment && dt > 0) {
              const stepCap = clampAutoStep(finalDist, S.autoStopDist, 5.6 * slow * dt);
              slow = Math.min(slow, stepCap / (5.6 * dt));
            }
            moveVec = { dir: { x: adx / adist, z: adz / adist }, magnitude: slow };
            // 卡住偵測：1.4 秒冇乜進展就重算路徑，再卡就停低唔磨牆
            autoStuckT += dt;
            if (autoStuckT > 1.4) {
              const progressed = Math.hypot(S.pos.x - autoStuckPos.x, S.pos.z - autoStuckPos.z);
              if (progressed < 0.25) {
                if (autoRepathed) {
                  S.autoTarget = null;
                  S.autoPath = null;
                  moveVec = null;
                } else {
                  autoRepathed = true;
                  // 清快取重計一次；都係無路就停，唔磨牆
                  navCache.delete(
                    `${S.autoTarget.x.toFixed(1)}:${S.autoTarget.z.toFixed(1)}`,
                  );
                  S.autoPath = sharedNavPath(S.autoTarget);
                  if (!S.autoPath) {
                    S.autoTarget = null;
                    moveVec = null;
                    showChipToast("no-path");
                  }
                }
              }
              autoStuckT = 0;
              autoStuckPos = { ...S.pos };
            }
            }
          }
        }
        if (!S.autoTarget) { autoStuckT = 0; autoRepathed = false; autoStuckPos = { ...S.pos }; }
        if (S.paused) { S.autoTarget = null; S.autoPath = null; }
        // 折返轉鏡頭（只限自動行走）：移動方向同鏡頭前方差 >100°
        // 持續 0.35 秒，鏡頭平滑轉去黑貓背後跟移動方向，橙金帶
        // 唔會喺鏡頭後面；人手拖完鏡頭 2.5 秒內唔搶方向。
        // 手動移動相對鏡頭，轉鏡頭會令移動方向跟住轉、角度差
        // 永遠唔收，撳住後退就會狂震打圈，所以手動唔觸發。
        // 只限自動行走：手動輸入相對鏡頭，自動轉會追住自己轉（Claude Patch 4）
        if (moveVec && S.autoTarget && !S.paused && !S.recenter && performance.now() - S.lastCamDragAt > 2500) {
          const moveYaw = Math.atan2(moveVec.dir.x, moveVec.dir.z);
          const camForwardYaw = S.yaw + Math.PI;
          if (Math.abs(angleDelta(moveYaw, camForwardYaw)) > 1.75) {
            turnaroundT += dt;
            if (turnaroundT > 0.35) {
              const wantYaw = moveYaw + Math.PI;
              S.yaw += angleDelta(wantYaw, S.yaw) * Math.min(1, dt * 2.4);
            }
          } else {
            turnaroundT = 0;
          }
        } else {
          turnaroundT = 0;
        }
        // 閃避期間移動輸入唔再疊加：翻滾方向由撳掣嗰刻決定，
        // 唔會俾搖桿扯去第二邊或者雙倍速度衝過頭。
        if (S.dodgeT > 0) {
          moving = true;
          walkPhase += dt * 13;
        } else if (moveVec) {
          moving = true;
          // 潮汐岔路：漲潮礁石路浸住水，行慢四成但永遠行得返
          // 出嚟（唔封路唔夾人）；退潮／轉潮照常速度。
          const reefSlow =
            S.tidePhase === "high" && inReefPath(S.pos.x, S.pos.z)
              ? REEF_HIGH_TIDE_SPEED
              : 1;
          const speed = (running ? 9.5 : 5.6) * moveVec.magnitude * reefSlow;
          const moveDist = speed * dt;
          moveWithSlide(moveVec.dir.x * moveDist, moveVec.dir.z * moveDist);
          const targetFacing = Math.atan2(moveVec.dir.x, moveVec.dir.z);
          let diff = targetFacing - facing;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          facing += diff * Math.min(1, dt * 12);
          walkPhase += dt * (running ? 13 : 9.5);
          saveTimer += dt;
          // 位置回報密啲（0.8 秒）：移動教學要即時知行咗幾遠先推進，
          // 之前 4 秒一次，短按 WASD／拖幾下教學都唔郁，玩家以為壞咗。
          // Server 存檔仍然只喺核心進度變嗰陣先打，唔會密密打。
          if (saveTimer > 0.8) {
            saveTimer = 0;
            S.onPosSave(S.pos.x, S.pos.z);
          }
        }
        // 街坊軟碰撞（v0.9.1）：街坊會讓路，但黑貓跑得快嗰陣
        // 都唔准疊身——入到 0.8 米就沿住分離方向輕輕推返出嚟，
        // 推完再經 collide 夾返唔入牆。企定傾偈距離（互動 4.6 米）
        // 完全唔受影響，唔會俾人牆卡死。
        if (S.jumpY < 0.4) {
          for (const agent of npcAgents) {
            const dx = S.pos.x - agent.pos.x;
            const dz = S.pos.z - agent.pos.z;
            const d = Math.hypot(dx, dz);
            if (d < 0.8) {
              const push = 0.8 - d;
              const ux = d > 0.01 ? dx / d : 0;
              const uz = d > 0.01 ? dz / d : 1;
              S.pos = collide(S.pos.x + ux * push, S.pos.z + uz * push);
            }
          }
        }
        // 電車駛過路軌嗰陣推開企喺軌上面嘅黑貓，唔好穿身而過。
        // A2：電車盒連埋全部 colliders 一齊解困——舊版淨係橫推
        // 再 collide，隔籬有車／柱嗰陣推完又俾 collide 推返入
        // 電車，兩邊夾住振盪。而家逃生搜尋會揀唔入任何盒嘅位。
        if (tramObj && tramObj.visible && S.jumpY < 0.4 && groundYAt(S.pos.x, S.pos.z) < 1.4) {
          const tdx = S.pos.x - tramObj.position.x;
          const tdz = S.pos.z - tramObj.position.z;
          if (Math.abs(tdx) < 1.7 && Math.abs(tdz) < 5.2) {
            S.pos = resolvePlayerCollision(
              S.pos,
              [
                ...colliders,
                {
                  minX: tramObj.position.x - 1.15,
                  maxX: tramObj.position.x + 1.15,
                  minZ: tramObj.position.z - 4.5,
                  maxZ: tramObj.position.z + 4.5,
                  h: 3.4,
                },
              ],
              {
                radius: 0.48,
                bounds: { minX: -27, maxX: 27, minZ: -70, maxZ: 178 },
                groundYAt,
              },
            );
          }
        }
        // 停定轉向：唔郁約 0.9 秒，黑貓慢慢轉返鏡頭前方（背向鏡頭，
        // 望住玩家要去嘅方向）；近互動點就望住嗰個點。行緊／閃避／
        // 攻擊嗰陣唔搶方向。
        if (moving || S.dodgeT > 0 || S.attackT > 0 || S.paused) {
          idleT = 0;
        } else {
          idleT += dt;
          if (idleT > 0.9) {
            const nearMarker = S.nearId
              ? S.markers.find((m) => m.id === S.nearId)
              : undefined;
            const targetFacing = nearMarker
              ? Math.atan2(nearMarker.x - S.pos.x, nearMarker.z - S.pos.z)
              : S.yaw + Math.PI;
            let diff = targetFacing - facing;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            facing += diff * Math.min(1, dt * 3.2);
          }
        }
        // ---- 圓掣動作（攻擊/跳躍/閃避/技能）+ 體力 ----
        S.facing = facing;
        if (S.dodgeCd > 0) S.dodgeCd -= dt;
        // 輸入緩衝：前一個動作未完就撳嘅掣保留到動作完再接住出，
        // 唔使玩家估 timing 重撳。緩衝 0.5 秒兼忙碌期間自動延長：
        // 慢機一幀可以好耐，緩衝太短會喺下一幀之前就過期唔見咗，
        // 玩家會覺得撳掣冇反應。過期（體力唔夠等太耐）先丟棄。
        if (S.act && (S.dodgeT > 0 || S.attackT > 0 || S.jumpY > 0)) {
          S.actUntil = Math.max(S.actUntil, performance.now() + 500);
        }
        if (S.act && performance.now() > S.actUntil) S.act = "";
        if (S.act && !S.paused) {
          const a = S.act;
          const ready =
            a === "jump" ? S.jumpY === 0 && S.stamina >= 10
            : a === "dodge" ? S.dodgeT <= 0 && S.dodgeCd <= 0 && S.stamina >= 22
            : a === "attack" ? S.attackT <= 0 && S.stamina >= 6
            : true;
          if (ready) S.act = "";
          if (a === "jump" && ready) {
            S.vy = 5.8; S.jumpY = 0.01; S.stamina -= 10; S.stamDelay = 0.7;
          } else if (a === "dodge" && ready) {
            S.dodgeT = 0.32;
            S.dodgeCd = 0.82; // 翻滾 0.32 秒 + 冷卻 0.5 秒
            // 移動閃避：有搖桿／WASD 輸入就向輸入方向閃，
            // 冇輸入先向面向閃——行緊嗰陣閃避唔會突然轉向。
            S.dodgeDir = dodgeDirection(ix, iy, S.yaw, facing);
            facing = Math.atan2(S.dodgeDir.x, S.dodgeDir.z);
            S.stamina -= 22; S.stamDelay = 0.7;
          } else if (a === "attack" && ready) {
            S.attackT = 0.35; S.stamina -= 6; S.stamDelay = 0.5;
          } else if (a === "skill" && ready && S.spiritOn) {
            // 靈視開緊再撳 = 提早閂眼，唔使體力
            S.spiritUntil = 0;
            S.spiritCdUntil = performance.now() + 1200;
          } else if (a === "skill" && ready && performance.now() >= S.spiritCdUntil && S.stamina >= S.spiritCost) {
            // 黑貓靈視開眼：9 秒內線索光柱加粗、貓爪光點指向最近線索、霧轉紫青
            S.skillT = 0.7; S.stamina -= S.spiritCost; S.stamDelay = 0.9;
            S.spiritUntil = performance.now() + S.spiritSecs * 1000;
            S.spiritCdUntil = performance.now() + 3000;
          }
        }
        if (S.dodgeT > 0) {
          S.dodgeT -= dt;
          // 起步快、收尾慢（ease-out）：翻滾有爆發感又唔會滑過頭
          const prog = 1 - Math.max(0, S.dodgeT) / 0.32;
          const dd = 16.5 * (1 - prog * 0.55) * dt;
          moveWithSlide(S.dodgeDir.x * dd, S.dodgeDir.z * dd);
          playerInner.rotation.x = reduced ? 0 : prog * Math.PI * 2;
          dodgeRing.visible = true;
          dodgeRing.position.set(S.pos.x, groundYAt(S.pos.x, S.pos.z) + 0.09, S.pos.z);
          dodgeRing.scale.setScalar(0.8 + prog * 1.5);
          (dodgeRing.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - prog);
          if (S.dodgeT <= 0) {
            playerInner.rotation.x = 0;
            dodgeRing.visible = false;
          }
        }
        if (S.attackT > 0) {
          S.attackT -= dt;
          if (S.attackT > 0.2) {
            moveWithSlide(Math.sin(facing) * 3.4 * dt, Math.cos(facing) * 3.4 * dt);
          }
          const prog = 1 - Math.max(0, S.attackT) / 0.35;
          pawRing.visible = true;
          pawRing.position.set(
            S.pos.x + Math.sin(facing) * 1.05,
            groundYAt(S.pos.x, S.pos.z) + 1.15,
            S.pos.z + Math.cos(facing) * 1.05,
          );
          pawRing.rotation.set(0, facing, -prog * 2.4);
          pawRing.scale.setScalar(0.8 + prog * 0.9);
          (pawRing.material as THREE.MeshBasicMaterial).opacity = 0.95 * (1 - prog);
          if (S.attackT <= 0) pawRing.visible = false;
        }
        if (S.skillT > 0) {
          S.skillT -= dt;
          const prog = 1 - Math.max(0, S.skillT) / 0.7;
          skillRing.visible = true;
          skillRing.position.set(S.pos.x, groundYAt(S.pos.x, S.pos.z) + 0.12, S.pos.z);
          skillRing.scale.setScalar(0.6 + prog * 4.6);
          (skillRing.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - prog);
          if (S.skillT <= 0) skillRing.visible = false;
        }
        if (S.skillCd > 0) S.skillCd -= dt;
        // 黑貓靈視狀態：開眼期間霧轉紫青（陰影壓深、線索霓虹跳出）、
        // 腳下雙環脈衝、最近線索寫入 HUD 芯片（ref 直寫，唔 re-render）
        {
          const on = performance.now() < S.spiritUntil && !S.paused;
          if (on !== S.spiritOn) {
            S.spiritOn = on;
            setSpiritOn(on);
            S.onSpiritChange?.(on);
          }
          const fog = scene.fog as THREE.FogExp2;
          // 霧色常數預先整好（v0.9.2）：逐幀唔再 new Color
          fog.color.lerp(on ? FOG_COLOR_SPIRIT : FOG_COLOR_NORMAL, Math.min(1, dt * 3.5));
          fog.density += ((on ? NIGHT_FOG.spiritDensity : NIGHT_FOG.density) - fog.density) * Math.min(1, dt * 3.5);
          spiritRing.visible = on;
          spiritRing2.visible = on;
          if (on) {
            const gy = groundYAt(S.pos.x, S.pos.z);
            const pulse = 1 + ((t * 0.55) % 1) * 3.1;
            spiritRing.position.set(S.pos.x, gy + 0.1, S.pos.z);
            spiritRing.scale.set(pulse, pulse, 1);
            (spiritRing.material as THREE.MeshBasicMaterial).opacity =
              0.75 * (1 - ((t * 0.55) % 1));
            const pulse2 = 1 + (((t * 0.55 + 0.5) % 1)) * 3.1;
            spiritRing2.position.set(S.pos.x, gy + 0.11, S.pos.z);
            spiritRing2.scale.set(pulse2, pulse2, 1);
            (spiritRing2.material as THREE.MeshBasicMaterial).opacity =
              0.6 * (1 - ((t * 0.55 + 0.5) % 1));
            playerGlow.material.opacity = 0.62;
          } else {
            playerGlow.material.opacity = 0.34;
          }
        }
        if (S.jumpY > 0 || S.vy !== 0) {
          S.jumpY += S.vy * dt;
          S.vy -= 15.5 * dt;
          if (S.jumpY <= 0) { S.jumpY = 0; S.vy = 0; }
        }
        // 體力：跑/動作消耗，停一陣回復；HUD 條直接改 DOM 唔 re-render
        if (moving && running) { S.stamina = Math.max(0, S.stamina - 20 * dt); S.stamDelay = Math.max(S.stamDelay, 0.6); }
        if (S.stamDelay > 0) S.stamDelay -= dt;
        else S.stamina = Math.min(100, S.stamina + 17 * dt);
        if (staminaBarRef.current) {
          staminaBarRef.current.style.width = `${Math.round(S.stamina)}%`;
          staminaBarRef.current.style.background = S.stamina < 25
            ? "linear-gradient(90deg,#f2506e,#ff8a5c)"
            : "linear-gradient(90deg,#f2b83c,#3ec98f)";
        }
        const swing = moving && !reduced ? Math.sin(walkPhase) * 0.62 : 0;
        armL.rotation.x = swing;
        armR.rotation.x = S.attackT > 0
          ? -2.3 * Math.sin((1 - Math.max(0, S.attackT) / 0.35) * Math.PI)
          : -swing * 0.55 - 0.35;
        legL.rotation.x = -swing;
        legR.rotation.x = swing;
        // 黑貓尾巴搖擺 + 耳仔偶爾抖
        tailPivot.rotation.y = reduced ? 0 : Math.sin(t * (moving ? 6 : 2.2)) * 0.35;
        tailPivot.rotation.x = moving && !reduced ? Math.sin(walkPhase) * 0.12 : 0;
        earL.rotation.z = 0.22 + (!reduced && Math.sin(t * 0.9) > 0.985 ? 0.25 : 0);
        player.position.set(
          S.pos.x,
          groundYAt(S.pos.x, S.pos.z) + S.jumpY +
            (moving && !reduced ? Math.abs(Math.sin(walkPhase)) * 0.09 : 0),
          S.pos.z,
        );
        // 3D 黑貓形體動畫：跳起拉長、移動步頻左右微傾、企定呼吸縮放；
        // 四肢擺動同尾巴搖擺喺上面照行，閃避翻滾轉 inner.rotation.x 唔受影響。
        {
          const jumping = S.jumpY > 0.04;
          const breath = reduced || moving || jumping ? 1 : 1 + Math.sin(t * 2.2) * 0.014;
          playerInner.scale.set(breath, jumping ? 1.07 : breath, breath);
          playerInner.rotation.z = reduced || S.dodgeT > 0
            ? 0
            : jumping
              ? THREE.MathUtils.clamp(-S.vy * 0.01, -0.08, 0.08)
              : moving
                ? Math.sin(walkPhase) * 0.045
                : Math.sin(t * 1.6) * 0.01;
        }
        player.rotation.y = facing;

        // 視角回正（強制）：鏡頭去黑貓背後、望向目標方向
        // （有導引目標就對目標，冇就對黑貓面向）；背後係牆先至
        // 喺附近揀安全角度。位置即刻 snap 去安全位，唔慢慢
        // lerp 穿牆／穿貓身——試玩話回正修唔返就係呢度。
        if (S.recenter) {
          const head = new THREE.Vector3(
            S.pos.x,
            groundYAt(S.pos.x, S.pos.z) + 1.9,
            S.pos.z,
          );
          const gp = S.guidePos;
          const targetYaw = gp
            ? Math.atan2(gp.x - S.pos.x, gp.z - S.pos.z)
            : facing;
          const safeRecenter = chooseSafeCameraYaw(
            head,
            targetYaw + Math.PI,
            CAM_PITCH_DEFAULT,
            S.camDist,
            cameraBoxes(),
            { radius: 0.46, minDistance: 3.2 },
          );
          S.yaw = safeRecenter.yaw;
          S.pitch = CAM_PITCH_DEFAULT;
          camPos.set(safeRecenter.position.x, safeRecenter.position.y, safeRecenter.position.z);
          pushCameraOut(camPos);
          S.recenter = false;
        }
        // 貓道落點預覽跟住玩家
        {
          const gy = groundYAt(S.pos.x, S.pos.z);
          const showLanding = gy > 0.45;
          landingRing.visible = showLanding;
          landingBeam.visible = showLanding;
          if (showLanding) {
            landingRing.position.set(S.pos.x, 0.09, S.pos.z);
            const pulse = 1 + Math.sin(t * 4) * 0.12;
            landingRing.scale.set(pulse, pulse, 1);
            landingBeam.position.set(S.pos.x, gy / 2, S.pos.z);
            landingBeam.scale.y = gy;
          }
        }
        // 面向箭嘴跟黑貓：企喺腳前指向 facing，行緊更光
        {
          facingArrow.position.set(
            S.pos.x + Math.sin(facing) * 1.18,
            surfaceYAt(S.pos.x + Math.sin(facing) * 1.18, S.pos.z + Math.cos(facing) * 1.18) + 0.06,
            S.pos.z + Math.cos(facing) * 1.18,
          );
          facingArrow.rotation.set(Math.PI / 2, 0, -facing);
          (facingArrow.material as THREE.MeshBasicMaterial).opacity = moving ? 0.95 : 0.55;
          autoRing.visible = Boolean(S.autoTarget);
          if (S.autoTarget) {
            autoRing.position.set(
              S.autoTarget.x,
              surfaceYAt(S.autoTarget.x, S.autoTarget.z) + 0.06,
              S.autoTarget.z,
            );
            const pulse = 1 + Math.sin(t * 5) * 0.15;
            autoRing.scale.set(pulse, pulse, 1);
          }
        }
        // 地面導引帶：可行路徑 polyline（唔穿牆），三層描邊保證
        // 近牆／磚面都睇得清；流動箭嘴只跟路徑段方向。
        {
          const guide = currentGuidePath();
          const showGuide = Boolean(guide && guide.length > 2.2);
          if (guide && showGuide) {
            const renderLen = Math.min(16, guide.length);
            // 由玩家沿路徑截出頭 renderLen 米嘅段
            const pts: Vec2[] = [guide.points[0]!];
            let acc = 0;
            for (let i = 1; i < guide.points.length && acc < renderLen; i++) {
              const a = guide.points[i - 1]!;
              const b = guide.points[i]!;
              const seg = Math.hypot(b.x - a.x, b.z - a.z);
              if (acc + seg <= renderLen) {
                pts.push(b);
                acc += seg;
              } else {
                const f = (renderLen - acc) / (seg || 1);
                pts.push({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f });
                acc = renderLen;
              }
            }
            const segCount = Math.min(GUIDE_SEG_MAX, pts.length - 1);
            const layers: [THREE.InstancedMesh, number][] = [
              [guideHalo, 1.18],
              [guideEdge, 0.92],
              [guideBeam, 0.62],
            ];
            for (const [mesh, width] of layers) {
              mesh.count = segCount;
              mesh.position.y = 0;
              const yOff = mesh === guideBeam ? 0.055 : mesh === guideEdge ? 0.04 : 0.025;
              for (let i = 0; i < segCount; i++) {
                const a = pts[i]!;
                const b = pts[i + 1]!;
                const segLen = Math.hypot(b.x - a.x, b.z - a.z);
                guideDummy.position.set(
                  a.x,
                  surfaceYAt((a.x + b.x) / 2, (a.z + b.z) / 2) + yOff,
                  a.z,
                );
                guideDummy.rotation.set(0, Math.atan2(b.x - a.x, b.z - a.z), 0);
                guideDummy.scale.set(width, 1, Math.max(0.01, segLen));
                guideDummy.updateMatrix();
                mesh.setMatrixAt(i, guideDummy.matrix);
              }
              mesh.instanceMatrix.needsUpdate = true;
            }
            (guideBeam.material as THREE.MeshBasicMaterial).opacity =
              reduced ? 0.88 : 0.8 + (Math.sin(t * 3) * 0.5 + 0.5) * 0.18;
            // 箭嘴沿路徑弧長流動，方向 = 所在段方向
            guideChevrons.forEach((chev, i) => {
              const frac = reduced
                ? (i + 1) / (guideChevrons.length + 1)
                : ((t * 0.16 + i / guideChevrons.length) % 1);
              const d = 0.8 + frac * Math.max(0.6, renderLen - 1.2);
              const at = pointAlongPath(pts, d);
              chev.visible = Boolean(at) && d < guide.length - 0.5;
              if (at) {
                chev.position.set(at.point.x, surfaceYAt(at.point.x, at.point.z) + 0.09, at.point.z);
                chev.rotation.y = at.yaw;
                chev.scale.set(1, 1, 0.42);
                (chev.material as THREE.MeshBasicMaterial).opacity =
                  0.45 + Math.sin(frac * Math.PI) * 0.55;
              }
            });
          } else {
            guideHalo.count = 0;
            guideEdge.count = 0;
            guideBeam.count = 0;
            for (const chev of guideChevrons) chev.visible = false;
          }
        }
        // 支線光點引導：最近支線（6-30 米內、唔係導引目標嗰個）地面金光點逐粒亮。
        // 靈視開眼期間改為偵測線索：貓爪光點轉青紫，指向最近嘅收集／異變／主線線索。
        {
          let bestSide: WorldMarker | null = null;
          if (S.spiritOn) {
            let bestD = 70;
            for (const m of S.markers) {
              if (
                m.kind !== "collect" &&
                m.kind !== "anomaly" &&
                m.kind !== "main" &&
                m.kind !== "investigate"
              )
                continue;
              const d = Math.hypot(m.x - S.pos.x, m.z - S.pos.z);
              if (d > 2.5 && d < bestD) { bestD = d; bestSide = m; }
            }
          } else {
            // 導引跟主線：主線導引期間支線光點只喺近距離淡淡提示，唔搶金光柱
            let bestSideD = S.guideIsMain ? 15 : 30;
            for (const m of S.markers) {
              if (m.kind !== "side") continue;
              const d = Math.hypot(m.x - S.pos.x, m.z - S.pos.z);
              const gp = S.guidePos;
              if (gp && Math.hypot(m.x - gp.x, m.z - gp.z) < 3) continue;
              if (d > 6 && d < bestSideD) { bestSideD = d; bestSide = m; }
            }
          }
          // 光點沿可行路徑排（v0.9.1）：同橙金帶同一套導航，
          // 唔再直線穿牆指向支線，免得同主導引方向打架。
          let trailPoints: Vec2[] | null = null;
          let trailLen = 0;
          if (bestSide) {
            // 同主導引同一快取源（v0.9.2 單一源），無路就唔出光點
            trailPoints = sharedNavPath({ x: bestSide.x, z: bestSide.z });
            trailLen = trailPoints ? pathLength(trailPoints) : 0;
          }
          sideTrail.forEach((dot, i) => {
            if (!bestSide || !trailPoints || trailLen < 0.5) { dot.visible = false; return; }
            const frac = (i + 1) / (sideTrail.length + 1);
            const at = pointAlongPath(trailPoints, frac * trailLen);
            if (!at) { dot.visible = false; return; }
            dot.visible = true;
            dot.position.set(
              at.point.x,
              surfaceYAt(at.point.x, at.point.z) + 0.09,
              at.point.z,
            );
            const wave = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(t * 4 - i * 0.85);
            const dm = dot.material as THREE.MeshBasicMaterial;
            dm.color.setHex(S.spiritOn ? 0x2ee6d8 : LAYER.sideGold);
            dm.opacity = S.spiritOn
              ? 0.45 + wave * 0.55
              : (0.18 + wave * 0.55) * (S.guideIsMain ? 0.35 : 1);
            const sc = (0.8 + wave * 0.55) * (S.spiritOn ? 1.5 : 1);
            dot.scale.set(sc, sc, 1);
          });
        }
        // 幽靈電車×警戒連動：電車喺身邊經過 = 流動掩體，夜間規律計時凍結
        // （戰鬥入面同理：每 5 回合電車經過，嗰回合天光警戒唔升溫）。
        {
          const cover =
            tramObj !== null && tramObj.visible &&
            Math.abs(tramObj.position.z - S.pos.z) < 5.5 && Math.abs(S.pos.x) < 4.4;
          if (cover !== tramCover) {
            tramCover = cover;
            setTramCover(cover);
          }
          if (!cover) nightClock += dt;
          const nearClimb =
            Math.hypot(S.pos.x - CLIMB.x, S.pos.z - (CLIMB.z0 - CLIMB.ramp)) < 7 ||
            Math.hypot(S.pos.x - CLIMB.x, S.pos.z - (CLIMB.z1 + CLIMB.ramp)) < 7 ||
            groundYAt(S.pos.x, S.pos.z) > 0.45;
          if (nearClimb !== climbNear) {
            climbNear = nearClimb;
            setClimbNear(nearClimb);
          }
        }
        // 夜間規律三段預告：60 秒一週期，遠兆 15 秒 → 近兆 15 秒 → 規律時刻 6 秒，
        // 逐段講次序行到邊一步，俾玩家觀察完先入案推理。只喺階段變嗰陣更新 React。
        {
          const cycle = Math.floor(nightClock / 60);
          const phaseT = nightClock % 60;
          const phase = !S.nightRule
            ? ""
            : phaseT >= 8 && phaseT < 23
              ? `far:${cycle}`
              : phaseT >= 23 && phaseT < 38
                ? `near:${cycle}`
                : phaseT >= 38 && phaseT < 44
                  ? `moment:${cycle}`
                  : "";
          if (phase !== nightPhase) {
            nightPhase = phase;
            if (phase.startsWith("far")) setNightSignal({ phase: "far", cycle });
            else if (phase.startsWith("near")) setNightSignal({ phase: "near", cycle });
            else if (phase.startsWith("moment")) setNightSignal({ phase: "moment", cycle });
            else setNightSignal(null);
          }
        }
        // LOD：遠離玩家嘅細節隱藏（節流到每 0.15 秒檢查，慳 CPU）
        lodTimer += dt;
        if (lodTimer > 0.15) {
          lodTimer = 0;
          for (const item of lodItems) {
            const d2 =
              (item.x - S.pos.x) * (item.x - S.pos.x) +
              (item.z - S.pos.z) * (item.z - S.pos.z);
            const limit = item.dist * lodScale;
            item.obj.visible = d2 < limit * limit;
          }
        }
        // 鏡頭 spring-arm 跟隨 + 碰撞：理想位先俾牆／簷篷／竹棚
        // 截停，平滑途中再推返出嚟；俯仰角封頂，唔會俯到淨睇頭頂。
        S.pitch = Math.max(CAM_PITCH_MIN, Math.min(CAM_PITCH_MAX, S.pitch));
        S.camDist = Math.max(CAM_DIST_MIN, Math.min(CAM_DIST_MAX, S.camDist));
        const dist = S.camDist;
        const py = groundYAt(S.pos.x, S.pos.z);
        const headPos = new THREE.Vector3(S.pos.x, py + 1.9 + S.jumpY * 0.55, S.pos.z);
        const desiredRaw = new THREE.Vector3(
          S.pos.x + Math.sin(S.yaw) * Math.cos(S.pitch) * dist,
          py + 1.8 + Math.sin(S.pitch) * dist,
          S.pos.z + Math.cos(S.yaw) * Math.cos(S.pitch) * dist,
        );
        let desired = cameraCollide(headPos, desiredRaw);
        // 貼牆視線太短：喺附近角度揀視線較長嘅鏡頭位繞過去，
        // 唔改玩家 yaw，離開牆邊自動返正常跟隨。閾值跟鏡頭
        // 距離比例走（v0.9.2 綜合，見 engine cameraSafeThreshold）。
        if (desired.distanceTo(headPos) < cameraSafeThreshold(dist)) {
          const safe = chooseSafeCameraYaw(headPos, S.yaw, S.pitch, dist, cameraBoxes(), {
            radius: 0.46,
            minDistance: 3.2,
          });
          if (safe.clearDistance > desired.distanceTo(headPos) + 0.8) {
            desired = new THREE.Vector3(safe.position.x, safe.position.y, safe.position.z);
          }
        }
        // A1 薄遮擋抬鏡（站頂簷篷／貓道木板／竹棚平台）已經入咗
        // engine resolveCameraPosition：截停嗰盒係薄遮擋就試抬到
        // 盒頂 +1.55 再解，視線長好多先用。舊版喺呢度用截短咗嘅
        // 線段再撞盒，永遠撞唔到，抬鏡係死 code，鏡頭停喺平台底。
        // spring-arm 手感：俾牆截短嗰陣即刻縮（唔入牆），離開牆
        // 伸返長嗰陣慢慢伸（唔彈出牆外）；正常跟隨平滑。
        const blocked = desired.distanceTo(desiredRaw) > 0.1;
        const extending = desired.distanceTo(headPos) > camPos.distanceTo(headPos) + 0.4;
        const followRate = blocked ? 20 : extending ? CAMERA_EXTEND_RATE : 6;
        camPos.lerp(desired, Math.min(1, dt * followRate));
        pushCameraOut(camPos);
        camera.position.copy(camPos);
        camera.lookAt(headPos);
        // 視線太短嗰陣上面已繞去安全角度；只有極端貼牆先暫時收起主角，
        // 唔好成個畫面係貓頭，亦唔好無故消失。
        player.visible = camera.position.distanceTo(headPos) > 2.1;

        // 前景淡出（v0.9.1）：建築／簷篷／招牌／樹用盒判定——
        // 視線段（鏡頭→黑貓頭）穿盒、或者鏡頭貼住盒 1.7 米內
        // （貼牆嗰陣牆喺畫面邊食晒半屏）就淡到 12%。
        // 細物保留球形判定。離開視線即刻還原實色同深度寫入。
        {
          const cam = camera.position;
          const dx = headPos.x - cam.x;
          const dy = headPos.y - cam.y;
          const dz = headPos.z - cam.z;
          const len2 = dx * dx + dy * dy + dz * dz || 1;
          const sightLen = Math.sqrt(len2);
          for (const o of occluders) {
            if (o.follow) { o.x = o.follow.position.x; o.z = o.follow.position.z; }
            const pdx = o.x - S.pos.x;
            const pdz = o.z - S.pos.z;
            let target = 1;
            if (pdx * pdx + pdz * pdz < 576) {
              if (o.box) {
                const b = o.box;
                // 鏡頭同盒嘅距離（盒外最近點）
                const nearX = Math.max(b.minX, Math.min(b.maxX, cam.x));
                const nearY = Math.max(b.yMin, Math.min(b.yMax, cam.y));
                const nearZ = Math.max(b.minZ, Math.min(b.maxZ, cam.z));
                const camBoxDist = Math.hypot(cam.x - nearX, cam.y - nearY, cam.z - nearZ);
                if (camBoxDist < 1.7) {
                  target = 0.12;
                } else {
                  // 球形預檢：盒中心離視線段遠過盒半徑就唔使做盒交點，
                  // 成排建築逐幀都慳返（軟件渲染唔塞主線程）
                  const tt = Math.max(
                    0,
                    Math.min(1, ((o.x - cam.x) * dx + (o.y - cam.y) * dy + (o.z - cam.z) * dz) / len2),
                  );
                  const cx = cam.x + dx * tt - o.x;
                  const cy = cam.y + dy * tt - o.y;
                  const cz = cam.z + dz * tt - o.z;
                  const rr = o.r + 1.2;
                  if (tt > 0.02 && tt < 0.98 && cx * cx + cy * cy + cz * cz < rr * rr) {
                    const sightHit = segmentCameraCollision(cam, headPos, [b], {
                      radius: 0.12,
                    });
                    if (sightHit.hit && sightHit.distance < sightLen - 0.35) {
                      target = 0.12;
                    }
                  }
                }
              } else {
                const tt = Math.max(
                  0,
                  Math.min(1, ((o.x - cam.x) * dx + (o.y - cam.y) * dy + (o.z - cam.z) * dz) / len2),
                );
                const cx = cam.x + dx * tt - o.x;
                const cy = cam.y + dy * tt - o.y;
                const cz = cam.z + dz * tt - o.z;
                const rr = o.r * 1.35; // 桌面闊 FOV：物件唔使正中都遮到一大片，判定放寬
                const camDist2 =
                  (o.x - cam.x) * (o.x - cam.x) +
                  (o.y - cam.y) * (o.y - cam.y) +
                  (o.z - cam.z) * (o.z - cam.z);
                if (
                  (tt > 0.03 && tt < 0.97 && cx * cx + cy * cy + cz * cz < rr * rr) ||
                  camDist2 < (o.r + 1.4) * (o.r + 1.4) // 鏡頭貼住物件背面都即刻淡出
                ) {
                  target = 0.12;
                }
              }
            }
            if (Math.abs(o.fade - target) > 0.01) {
              o.fade += (target - o.fade) * Math.min(1, dt * 16);
              if (Math.abs(o.fade - target) <= 0.01) o.fade = target;
              for (const m of o.mats) {
                m.mat.opacity = m.base * o.fade;
                // transparent 常駐唔切換（切換會重編 shader 塞主線程）；
                // 淡出期間唔寫深度，唔好遮住黑貓，還原實色先寫返。
                m.mat.depthWrite = o.fade > 0.92 ? m.depthWrite : false;
              }
            }
          }
        }
        for (const a of animated) a.fn(t, dt);
        for (const ao of anchorObjs) {
          ao.gem.position.y = ao.baseY + Math.sin(t * 2 + ao.baseY) * 0.14;
          ao.gem.rotation.y += dt * 1.8;
        }
        for (const mo of markerObjs) {
          // 金光柱按距離縮放：越遠光柱越高越粗、菱形同光環越大，遠處都睇得清主線喺邊
          const mDist = Math.hypot(mo.x - S.pos.x, mo.z - S.pos.z);
          const mScale =
            mo.kind === "main"
              ? Math.max(1, Math.min(2.3, mDist / 15))
              : mo.kind === "side"
                ? Math.max(1, Math.min(1.7, mDist / 24))
                : 1;
          // 靈視開眼：線索標記（收集／異變／主線）光柱加粗、光環加大，
          // 喺壓深咗嘅陰影入面霓虹線索一眼跳出嚟
          const spiritBoost =
            S.spiritOn &&
            (mo.kind === "collect" || mo.kind === "anomaly" || mo.kind === "main" || mo.kind === "investigate")
              ? 1.9
              : 1;
          mo.gem.scale.setScalar(mScale * (spiritBoost > 1 ? 1.35 : 1));
          if (mo.beam && mo.beamBaseY !== undefined) {
            mo.beam.scale.set(mScale * spiritBoost, mScale, mScale * spiritBoost);
            mo.beam.position.y = mo.beamBaseY * mScale;
            ((mo.beam as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity =
              spiritBoost > 1 ? 0.55 : mo.kind === "main" ? 0.28 : 0.2;
          }
          if (mo.halo && mo.haloBase !== undefined) {
            mo.halo.scale.setScalar(mo.haloBase * mScale * (spiritBoost > 1 ? 1.5 : 1));
            mo.halo.position.y = mo.baseY * mScale;
            mo.halo.material.opacity = spiritBoost > 1 ? 0.98 : mo.kind === "main" ? 0.72 : 0.68;
          }
          mo.gem.position.y = mo.baseY * mScale + (mo.kind === "trace" ? 0 : Math.sin(t * 2.2 + mo.baseY) * 0.16);
          if (mo.kind === "side") {
            mo.gem.rotation.z = reduced ? 0 : Math.sin(t * 1.7 + mo.baseY * 3) * 0.14; // 燈籠搖擺
          } else if (mo.kind === "collect" || mo.kind === "anomaly" || mo.kind === "investigate") {
            mo.gem.rotation.y = reduced ? 0 : Math.sin(t * 1.4 + mo.baseY * 2) * 0.7; // 紙符飄
          } else {
            mo.gem.rotation.y += dt * 2.4;
          }
          const s = 1 + Math.sin(t * 3) * 0.12;
          mo.ring.scale.set(s, s, 1);
        }

        // 互動單一優先堆疊（α 修復，engine pickInteractMarker）：
        // 距離行先，優先級只喺距離相近嗰陣生效——企正喺筆記碎片
        // 上面唔再俾 4 米外支線搶掣。高處收集（貓道筆記／碎片）
        // 要爬到差唔多高度先出拾起掣，地面企喺木板底唔算拾到。
        let best: WorldMarker | null = null;
        if (!S.paused) {
          const playerGy = groundYAt(S.pos.x, S.pos.z);
          const eligible = S.markers.filter(
            (m) => m.kind !== "collect" || groundYAt(m.x, m.z) - playerGy <= 1.4,
          );
          best = pickInteractMarker(eligible, S.pos, S.nearId);
        }
        if ((best?.id ?? null) !== S.nearId || (best?.label ?? "") !== nearLabelRef.current) {
          S.nearId = best?.id ?? null;
          nearLabelRef.current = best?.label ?? "";
          setNear(best);
        }

        mapTimer += dt;
        if (mapTimer > 0.18) {
          mapTimer = 0;
          drawMinimap();
          const gp = S.guidePos;
          const guideEl = guideRef.current;
          if (guideEl) {
            const guide = gp ? currentGuidePath() : null;
            if (gp && guide) {
              // 三方同一切線（v0.9.1）：任務箭嘴用 navTangent
              // （玩家→路徑前方 2.4 米），橙金帶箭嘴跟同一條
              // polyline 嘅段方向，小地圖畫同一條 polyline；
              // 距離用路徑剩餘長，跟帶行只降唔亂升。
              const tangent = navTangent(guide.points, 2.4);
              const rel = tangent ? angleDelta(tangent.yaw, S.yaw + Math.PI) : 0;
              guideArrowIdx = stableArrowIndex(rel, guideArrowIdx);
              const arrows = ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"];
              const arrow = arrows[guideArrowIdx];
              guideEl.textContent =
                guide.length <= 4.6
                  ? `已到附近 · 行近撳掣`
                  : `${arrow} 約 ${Math.round(guide.length)} 米 · 跟橙金帶行`;
            } else if (gp) {
              guideEl.textContent = "目標暫時去唔到 · 行近啲再跟橙金帶";
              guideArrowIdx = null;
            } else {
              guideEl.textContent = "";
              guideArrowIdx = null;
            }
          }
          // 靈視芯片：最近線索方向 + 距離 + 剩餘秒數
          const spiritEl = spiritRef.current;
          if (spiritEl && S.spiritOn) {
            let best: WorldMarker | null = null;
            let bestD = 999;
            for (const m of S.markers) {
              if (
                m.kind !== "collect" &&
                m.kind !== "anomaly" &&
                m.kind !== "main" &&
                m.kind !== "investigate"
              )
                continue;
              const d = Math.hypot(m.x - S.pos.x, m.z - S.pos.z);
              if (d < bestD) { bestD = d; best = m; }
            }
            const left = Math.max(0, Math.ceil((S.spiritUntil - performance.now()) / 1000));
            if (best) {
              let rel = Math.atan2(best.x - S.pos.x, best.z - S.pos.z) - (S.yaw + Math.PI);
              while (rel > Math.PI) rel -= Math.PI * 2;
              while (rel < -Math.PI) rel += Math.PI * 2;
              const arrows = ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"];
              const arrow = arrows[((Math.round(-rel / (Math.PI / 4)) % 8) + 8) % 8];
              const elevated =
                best.kind === "collect" &&
                groundYAt(best.x, best.z) - groundYAt(S.pos.x, S.pos.z) > 1.4;
              spiritEl.textContent = elevated
                ? `靈視 ${left} 秒 · 線索喺高處 ${arrow} 約 ${Math.round(bestD)} 米 · 爬貓道上去`
                : bestD <= 4
                  ? `靈視 ${left} 秒 · 線索就喺腳邊，行近撳「查」`
                  : `靈視 ${left} 秒 · 最近線索 ${arrow} 約 ${Math.round(bestD)} 米 · 跟青色貓爪光點行`;
            } else {
              spiritEl.textContent = `靈視 ${left} 秒 · 附近冇未查線索`;
            }
          }
          // α 最近一頁芯片（試玩意見）：探索 HUD 講明最近未拾
          // 筆記碎片方向距離，唔使估薄荷色紙頁喺邊；拾起掣出緊
          // 嗰陣收起，唔同主掣重複。25 米外唔出，唔常駐遮畫面。
          const noteEl = noteRef.current;
          if (noteEl) {
            let nearestNote: WorldMarker | null = null;
            let nearestNoteD = 999;
            for (const m of S.markers) {
              if (!m.id.startsWith("note:")) continue;
              const d = Math.hypot(m.x - S.pos.x, m.z - S.pos.z);
              if (d < nearestNoteD) { nearestNoteD = d; nearestNote = m; }
            }
            const showNote =
              nearestNote !== null &&
              nearestNoteD <= 25 &&
              !S.paused &&
              !(S.nearId ?? "").startsWith("note:");
            noteEl.style.display = showNote ? "" : "none";
            if (showNote && nearestNote) {
              let rel = Math.atan2(nearestNote.x - S.pos.x, nearestNote.z - S.pos.z) - (S.yaw + Math.PI);
              while (rel > Math.PI) rel -= Math.PI * 2;
              while (rel < -Math.PI) rel += Math.PI * 2;
              const arrows = ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"];
              const arrow = arrows[((Math.round(-rel / (Math.PI / 4)) % 8) + 8) % 8];
              const elevated =
                groundYAt(nearestNote.x, nearestNote.z) - groundYAt(S.pos.x, S.pos.z) > 1.4;
              noteEl.textContent =
                `▢ 筆記碎片最近一頁 ${arrow} 約 ${Math.max(1, Math.round(nearestNoteD))} 米` +
                (elevated ? " · 喺貓道高處，爬上去拾" : " · 薄荷色紙頁，行近撳「拾起」");
            }
          }
        }
        renderer.render(scene, camera);
      } catch (err) {
        setError(`3D 出咗問題：${err instanceof Error ? err.message : "未知錯誤"}。可以去「任務」分頁繼續玩。`);
        cancelAnimationFrame(raf);
      }
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      el.removeEventListener("dblclick", onDblClick);
      clickMoveRef.current = null;
      S.onPosSave(S.pos.x, S.pos.z);
      S.onSpiritChange?.(false);
      window.clearTimeout(chipToastTimer.current);
      // 資源釋放（v0.9.2）：場景一次性資源全放，共用貼圖保留
      // 俾下次入街；renderer 連 context 一齊收，唔留 GPU 殘影。
      disposeSceneResources(scene);
      scene.clear();
      nightEnv?.dispose();
      renderer.dispose();
      mount.removeChild(el);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 操作（直版單手）：左半屏拖曳 = 浮動搖桿移動，右半屏拖曳 = 轉鏡頭。
  // 兩隻手指可以同時用；圓掣喺右下，撳掣唔會觸發拖曳。
  // v0.9.1 搖桿持續向量：向量存喺 stateRef.joy，按住期間主迴圈
  // 每幀都用，停定按住照行、鬆手先歸零；原點跟隨手指（拖太遠
  // 原點滑過去），方向隨時改得，唔會推到盡頭就鎖死。
  const lastTapRef = useRef<{ at: number; x: number; y: number }>({ at: 0, x: 0, y: 0 });
  function rootPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (props.paused) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, [data-hud]")) return;
    // 滑鼠都要 preventDefault：唔好俾瀏覽器原生拖曳／選字食咗
    // pointer 令搖桿中途斷（舊版按住唔行其中一個原因）。
    // 雙擊自動行改用下面自己嘅雙 tap 偵測，唔靠原生 dblclick。
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* capture 唔到都照行，pointermove 喺 root 一樣收到 */
    }
    setStarted(true);
    if (x < rect.width / 2 && !movePointer.current) {
      movePointer.current = { id: e.pointerId, ox: e.clientX, oy: e.clientY };
      stateRef.current.joy = { x: 0, y: 0 };
      if (joyRef.current) {
        joyRef.current.style.left = `${x - 48}px`;
        joyRef.current.style.top = `${y - 48}px`;
        joyRef.current.style.bottom = "auto";
        joyRef.current.style.opacity = "1";
      }
      if (knobRef.current) knobRef.current.style.transform = "translate(0px, 0px)";
    } else if (!camPointer.current) {
      camPointer.current = {
        id: e.pointerId, x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY,
      };
    }
  }
  function rootPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const mp = movePointer.current;
    if (mp && mp.id === e.pointerId) {
      // 原點跟隨：拖過 56px，原點滑向手指，搖桿底盤跟住走，
      // 向量保持推滿又隨時轉向；按住唔郁向量照保留。
      let dxPx = e.clientX - mp.ox;
      let dyPx = e.clientY - mp.oy;
      const lenPx = Math.hypot(dxPx, dyPx);
      if (lenPx > 56) {
        const excess = lenPx - 56;
        mp.ox += (dxPx / lenPx) * excess;
        mp.oy += (dyPx / lenPx) * excess;
        dxPx = e.clientX - mp.ox;
        dyPx = e.clientY - mp.oy;
        const rect = e.currentTarget.getBoundingClientRect();
        if (joyRef.current) {
          joyRef.current.style.left = `${mp.ox - rect.left - 48}px`;
          joyRef.current.style.top = `${mp.oy - rect.top - 48}px`;
          joyRef.current.style.bottom = "auto";
        }
      }
      const vec = joystickVector(dxPx, dyPx);
      stateRef.current.joy = vec;
      if (knobRef.current) {
        knobRef.current.style.transform = `translate(${vec.x * 30}px, ${vec.y * 30}px)`;
      }
      return;
    }
    const cp = camPointer.current;
    if (cp && cp.id === e.pointerId) {
      stateRef.current.recenter = false; // 人手轉鏡頭即取消回正，唔好搶方向
      stateRef.current.yaw -= (e.clientX - cp.x) * 0.0052;
      stateRef.current.lastCamDragAt = performance.now();
      stateRef.current.pitch = Math.max(
        CAM_PITCH_MIN,
        Math.min(CAM_PITCH_MAX, stateRef.current.pitch + (e.clientY - cp.y) * 0.0032),
      );
      camPointer.current = { ...cp, x: e.clientX, y: e.clientY };
    }
  }
  function rootPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    // 雙擊／雙 tap 地面自動行（滑鼠同觸控同一套偵測）：
    // 兩下輕撳唔拖曳先算，拖過搖桿或者鏡頭就唔觸發。
    if (!props.paused && !(e.target as HTMLElement).closest("button, [data-hud]")) {
      const now = performance.now();
      const last = lastTapRef.current;
      const mp = movePointer.current;
      const cp = camPointer.current;
      const wasDrag =
        (mp?.id === e.pointerId &&
          Math.hypot(e.clientX - mp.ox, e.clientY - mp.oy) > 14) ||
        (cp?.id === e.pointerId &&
          Math.hypot(e.clientX - cp.ox, e.clientY - cp.oy) > 14);
      if (!wasDrag && now - last.at < 380 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 48) {
        lastTapRef.current = { at: 0, x: 0, y: 0 };
        clickMoveRef.current?.(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
      } else if (!wasDrag) {
        lastTapRef.current = { at: now, x: e.clientX, y: e.clientY };
      } else {
        lastTapRef.current = { at: 0, x: 0, y: 0 };
      }
    }
    if (movePointer.current?.id === e.pointerId) {
      movePointer.current = null;
      stateRef.current.joy = { x: 0, y: 0 };
      resetJoyVisual();
    }
    if (camPointer.current?.id === e.pointerId) camPointer.current = null;
  }
  const lastPressRef = useRef<{ act: string; at: number }>({ act: "", at: 0 });
  function pressAction(act: "attack" | "jump" | "dodge" | "skill") {
    if (props.paused) return;
    // pointerdown 同 click 後備（鍵盤 Enter／輔助點擊只出 click）
    // 會先後觸發兩次：350ms 內同一個動作只算一次，唔好雙倍消耗。
    const now = performance.now();
    if (lastPressRef.current.act === act && now - lastPressRef.current.at < 350) return;
    lastPressRef.current = { act, at: now };
    setStarted(true);
    stateRef.current.act = act;
    stateRef.current.actUntil = performance.now() + 500;
    if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(12);
  }

  return (
    <div
      className="relative isolate h-full w-full touch-none select-none overflow-hidden bg-[#16264d] text-white"
      onPointerDown={rootPointerDown}
      onPointerMove={rootPointerMove}
      onPointerUp={rootPointerUp}
      onPointerCancel={rootPointerUp}
      onWheel={(e) => {
        if (props.paused) return;
        // 桌面滾輪縮放鏡頭（試玩：滾輪拉唔遠，鏡頭貼頭冇得救）
        stateRef.current.camDist = Math.max(CAM_DIST_MIN, Math.min(CAM_DIST_MAX, stateRef.current.camDist + Math.sign(e.deltaY) * 0.9));
      }}
    >
      <div
        ref={mountRef}
        className="absolute inset-0 layer-canvas"
        style={grayscale ? { filter: "grayscale(1) contrast(1.05)" } : undefined}
      />
      {/* 唔再加暗角橢圓遮罩：之前 radial vignette 喺手機食晒四邊畫面，成個黑橢圓 */}
      {error && (
        <p role="alert" className="glass glass-pink absolute inset-x-4 top-24 layer-panel rounded-2xl p-4 text-sm leading-relaxed">
          {error}
        </p>
      )}

      {/* HUD 左上：心心＋體力一條過，半透明細條，唔再疊卡 */}
      <div
        role="status"
        aria-label={`膽量心心 ${props.hearts ?? 5} 顆，體力條喺右邊，跑同閃避會消耗`}
        className="glass pointer-events-none absolute left-2 top-2 layer-hud flex items-center gap-1.5 px-2.5 py-1.5"
        style={{ borderRadius: 999, borderWidth: 2, background: "rgba(255,246,227,.82)" }}
      >
        <p aria-hidden className="flex items-center gap-0.5 text-[13px] leading-none">
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} style={{ color: i < (props.hearts ?? 5) ? "#f2506e" : "#d8c9a8" }}>♥</span>
          ))}
        </p>
        <div aria-hidden className="h-2 w-16 overflow-hidden rounded-full" style={{ background: "rgba(107,66,38,.22)" }}>
          <div
            ref={staminaBarRef}
            className="h-full rounded-full"
            style={{ width: "100%", background: "linear-gradient(90deg,#f2b83c,#3ec98f)" }}
          />
        </div>
      </div>

      {/* 任務卡預設收成兩行（標題＋導引距離），桌面都唔好闊過 320px；
          撳成張卡先展開詳情，唔擋 3D 畫面 */}
      <div
        data-hud
        className="glass absolute left-2 top-11 layer-hud w-[min(70vw,320px)] cursor-pointer px-2.5 py-1.5"
        style={{ borderRadius: 16, borderWidth: 2, background: "rgba(255,246,227,.85)" }}
        onClick={() => setQuestOpen((v) => !v)}
      >
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); setQuestOpen((v) => !v); }}
          aria-expanded={questOpen}
          aria-label={questOpen ? "收起主線任務詳情" : `展開主線任務詳情：${props.trackerTitle}`}
          className="flex min-h-6 w-full items-center gap-1.5 text-left"
        >
          <span aria-hidden className="talisman inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-sm text-[11px]">巡</span>
          <span className="min-w-0 flex-1 truncate text-[13px] font-black leading-tight">{props.trackerTitle}</span>
          <span aria-hidden className="shrink-0 text-[11px] font-black text-[#8a6a52]">{questOpen ? "▾ 收起" : "▸ 詳情"}</span>
        </button>
        {props.trackerNext && (
          <p className="mt-0.5 line-clamp-2 text-[11px] font-black leading-snug text-[#7a4a00]">
            {props.trackerNext}
          </p>
        )}
        <p ref={guideRef} aria-live="off" className="h-4 truncate text-[11px] font-black leading-snug text-[#9a6a00]" />
        {props.trackerProgress && (
          <ol
            aria-label={`五段進度：第${props.trackerProgress.current + 1}段「${props.trackerProgress.labels[props.trackerProgress.current]}」`}
            className="mt-1 flex gap-1"
          >
            {props.trackerProgress.labels.map((label, i) => (
              <li
                key={label}
                aria-current={i === props.trackerProgress!.current ? "step" : undefined}
                className={`flex-1 rounded-md border px-0.5 py-0.5 text-center text-[10px] font-black leading-tight ${
                  i < props.trackerProgress!.current
                    ? "border-[#0e7d99]/40 bg-[#0e7d99]/15 text-[#0b4a5c]"
                    : i === props.trackerProgress!.current
                      ? "border-[#f2b83c] bg-[#fff3cf] text-[#7a4a00]"
                      : "border-[#6b4226]/20 bg-white/50 text-[#8a6a52]/70"
                }`}
              >
                {i < props.trackerProgress!.current ? "✓" : i + 1} {label}
              </li>
            ))}
          </ol>
        )}
        {questOpen && (
          <div className="mt-1 max-w-64">
            <p className="text-xs leading-snug">{props.trackerDesc}</p>
            <p className="mt-1 text-[11px] font-bold text-[#0e7d99]">{props.playerLine} · {quality}自動 · {GAME_VERSION}（更新日誌喺存檔頁）</p>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full" style={{ background: "rgba(107,66,38,.18)" }} aria-hidden>
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#f2b83c] to-[#3ec98f] transition-all"
                style={{ width: `${Math.round(props.xpRatio * 100)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* 小地圖預設收起做細掣，撳先展開地圖＋圖例＋電車表＋灰階檢查 */}
      {!mapOpen ? (
        <button
          type="button"
          onClick={() => { setMapOpen(true); props.onMapOpenChange?.(true); setStarted(true); }}
          aria-expanded={false}
          aria-label="展開小地圖"
          className="action-btn absolute right-2 top-2 layer-controls"
          style={{ height: 44, width: 44, opacity: 0.88 }}
        >
          <span aria-hidden className="text-base leading-none">◆</span>
          <span className="text-[9px] font-black leading-tight">地圖</span>
        </button>
      ) : (
        <div className="glass absolute right-2 top-2 layer-panel overflow-hidden p-1" style={{ borderRadius: 16, borderWidth: 2, background: "rgba(255,246,227,.92)" }}>
          <canvas
            ref={minimapRef}
            width={96}
            height={140}
            aria-label="小地圖：菱形係主線、圓形係支線、方形係收集、三角形係異變、細灰點係未解鎖"
            className="block rounded-lg"
          />
          <p className="max-w-24 px-1 pt-1 text-center text-[9px] font-bold leading-tight text-[#8a6a52]">
            {props.focusObjective ? "◆當前目標（第一案）" : "◆主線 ●支線 ■收集 ▼異變 ▲竹棚 ◇錨點"}
          </p>
          <p role="status" className="max-w-24 px-1 pt-0.5 text-center text-[10px] font-black leading-tight text-[#0e7d99]">
            叮叮：{tramInfo.phase} · 下一班約 {tramInfo.secs} 秒
          </p>
          <div className="flex gap-1 px-0.5 pb-0.5 pt-1">
            <button
              type="button"
              aria-label={grayscale ? "關閉灰階模式，回復色彩" : "開啟灰階模式，檢查唔靠顏色分唔分到標記"}
              aria-pressed={grayscale}
              onClick={() => setGrayscale((v) => !v)}
              className="btn-ghost min-h-8 flex-1 rounded-lg px-1 text-[10px]"
            >
              {grayscale ? "彩色" : "灰階檢查"}
            </button>
            <button
              type="button"
              onClick={() => { setMapOpen(false); props.onMapOpenChange?.(false); }}
              aria-expanded
              aria-label="收起小地圖"
              className="btn-ghost min-h-8 flex-1 rounded-lg px-1 text-[10px]"
            >
              收起 ▴
            </button>
          </div>
        </div>
      )}

      {!started && !error && !props.hideStartHint && (
        <div className="pointer-events-none absolute inset-x-0 top-[30%] layer-hud flex flex-col items-center px-6 text-center">
          <p className="neon-title font-serif text-2xl font-black">夜巡香港</p>
          <p className="mt-2 text-sm font-black text-white [text-shadow:1px_1px_0_rgba(74,44,26,0.9),0_4px_14px_rgba(0,0,0,0.6)]">
            跟金光柱行 · 左半拖曳移動，右半拖曳轉鏡頭
          </p>
        </div>
      )}

      {/* UI 分層（試玩意見）：canvas 0 ＜ 光暈 5 ＜ HUD 10 ＜ 芯片 20
          ＜ 操作掣 30 ＜ 面板/對話 40 ＜ toast 50。所有狀態芯片入同一欄
          逐行排落，唔再全部疊喺同一個 top 位置互相遮住。 */}
      <div className="pointer-events-none absolute inset-x-0 top-[7.6rem] layer-chip flex flex-col items-center gap-1 px-3">
      {/* 夜間規律三段預告：頂部一行細芯片，唔再用大卡擋中央 */}
      {nightSignal && props.nightRule && chipToast.startsWith("night:") && (
        <div
          role="status"
          className="glass rise-in w-max max-w-full px-2.5 py-1 text-center"
          style={{
            borderRadius: 999, borderWidth: 2, background: "rgba(255,246,227,.88)",
            borderColor:
              nightSignal.phase === "moment"
                ? "rgba(46,201,143,.9)"
                : nightSignal.phase === "near"
                  ? "rgba(242,184,60,.9)"
                  : "rgba(46,196,216,.7)",
          }}
        >
          <p className="truncate text-[11px] font-black leading-snug">
            {nightSignal.phase === "far" ? "◐ 規律遠兆 1/3" : nightSignal.phase === "near" ? "◑ 規律近兆 2/3" : "● 規律時刻 3/3"}
            {" · "}{props.nightRule.stages[nightSignal.phase === "far" ? 0 : nightSignal.phase === "near" ? 1 : 2]}
          </p>
          {nightSignal.phase !== "moment" && (
            <div className="mt-0.5 h-0.5 overflow-hidden rounded-full bg-[#6b4226]/20" aria-hidden>
              <div
                key={`${nightSignal.phase}-${nightSignal.cycle}`}
                className="signal-countdown h-full rounded-full bg-gradient-to-r from-[#2ec4d8] to-[#3ec98f]"
              />
            </div>
          )}
        </div>
      )}

      {/* 電車流動掩體：安全標示一行過，只喺電車喺身邊先出 */}
      {tramCover && !props.focusObjective && chipToast === "tram-cover" && (
        <p
          role="status"
          className="glass rise-in w-max max-w-full px-2.5 py-1 text-[11px] font-black leading-snug"
          style={{ borderRadius: 999, borderWidth: 2, background: "rgba(230,250,240,.9)", borderColor: "rgba(46,201,143,.85)", color: "#0c7a55" }}
        >
          ● 安全 · 叮叮掩體，規律計時凍結
        </p>
      )}

      {/* 無路停提示：雙擊去唔到嘅位，講明點解唔出發 */}
      {chipToast === "no-path" && (
        <p
          role="status"
          className="glass rise-in w-max max-w-full px-2.5 py-1 text-[11px] font-black leading-snug"
          style={{ borderRadius: 999, borderWidth: 2, background: "rgba(255,246,227,.92)", borderColor: "rgba(242,184,60,.9)" }}
        >
          嗰度暫時去唔到 · 試下雙擊近啲嘅空地
        </p>
      )}

      {/* 巡夜記憶錨點到訪提示：一行細芯片 */}
      {anchorToast && (
        <p
          role="status"
          className="glass rise-in w-max max-w-full truncate px-3 py-1.5 text-center text-[12px] font-black"
          style={{ borderRadius: 999, borderWidth: 2, background: "rgba(255,246,227,.92)", borderColor: "rgba(242,184,60,.9)" }}
        >
          ◆ 巡夜記憶「{anchorToast.label}」經驗 +10 · {anchorToast.memory}
        </p>
      )}

      {/* 潮汐芯片（v0.17.0）：只喺海邊夜話範圍出，講明邊條路開 */}
      {props.tideChip && !props.focusObjective && (
        <p
          role="status"
          className="glass w-max max-w-full truncate px-3 py-1 text-center text-[11px] font-black"
          style={{
            borderRadius: 999, borderWidth: 2,
            background: "rgba(230,248,252,.92)", borderColor: "rgba(46,196,216,.9)", color: "#0e5a6e",
          }}
        >
          {props.tideChip}
        </p>
      )}

      {spiritOn && (
        <p
          ref={spiritRef}
          role="status"
          className="glass rise-in w-max max-w-full truncate px-3 py-1.5 text-center text-[12px] font-black"
          style={{
            borderRadius: 999, borderWidth: 2,
            background: "rgba(24,20,54,.88)", borderColor: "rgba(46,230,216,.9)", color: "#a8f5ec",
          }}
        >
          靈視開眼 · 偵測線索中
        </p>
      )}

      {/* α 最近一頁芯片：內容由主迴圈 ref 直寫，25 米內先顯示 */}
      <p
        ref={noteRef}
        role="status"
        className="glass w-max max-w-full truncate px-3 py-1.5 text-center text-[12px] font-black"
        style={{
          display: "none",
          borderRadius: 999, borderWidth: 2,
          background: "rgba(230,250,240,.92)", borderColor: "rgba(62,201,143,.9)", color: "#0c5a3f",
        }}
      />
      </div>

      {/* 可爬竹棚接近提示：一行（第一案單一目標模式收起，唔分心） */}
      {climbNear && !near && !props.focusObjective && (
        <p
          role="status"
          className="glass rise-in pointer-events-none absolute bottom-32 left-3 layer-chip px-2.5 py-1 text-[11px] font-black"
          style={{ borderRadius: 999, borderWidth: 2, background: "rgba(255,246,227,.88)", borderColor: "rgba(242,184,60,.8)" }}
        >
          ▲ 可爬竹棚：跟金箭嘴上斜坡
        </p>
      )}

      {/* 左半浮動搖桿：細一圈、半透明，鬆手返左下待機位 */}
      <div
        ref={joyRef}
        aria-hidden
        className="joy-base absolute layer-controls flex h-24 w-24 cursor-grab items-center justify-center"
        style={{ left: 16, bottom: 20, opacity: 0.45 }}
      >
        <div
          ref={knobRef}
          className="joy-knob flex h-12 w-12 items-center justify-center text-base"
        >
          行
        </div>
      </div>

      {/* 視角回正：地圖掣下面細掣（灰階檢查已收埋入地圖面板） */}
      {!mapOpen && (
        <button
          type="button"
          aria-label="視角回正，轉返黑貓背後"
          onClick={() => {
            stateRef.current.recenter = true;
            stateRef.current.camDist = CAM_DIST_DEFAULT; // 回正同時重置距離，唔係淨轉方向
            setStarted(true);
          }}
          className="action-btn absolute right-2 top-14 layer-controls"
          style={{ height: 40, width: 40, opacity: 0.82 }}
        >
          <span aria-hidden className="text-sm leading-none">◎</span>
          <span className="text-[8px] font-black leading-tight">回正</span>
        </button>
      )}

      {/* 環境音開關：雨聲／夜風／叮叮車鈴，同提示音效一齊開關 */}
      {!mapOpen && props.onToggleSound && (
        <button
          type="button"
          aria-label={props.soundOn ? "關閉環境音同提示音效" : "開啟環境音同提示音效（雨聲、夜風、叮叮車鈴）"}
          aria-pressed={Boolean(props.soundOn)}
          onClick={() => {
            props.onToggleSound?.();
            setStarted(true);
          }}
          className="action-btn absolute right-2 top-[6.5rem] layer-controls"
          style={{ height: 40, width: 40, opacity: props.soundOn ? 0.92 : 0.62 }}
        >
          <span aria-hidden className="text-sm leading-none">{props.soundOn ? "♪" : "—"}</span>
          <span className="text-[8px] font-black leading-tight">環境音</span>
        </button>
      )}

      {/* 靈視芯片：開眼先出現一行，講最近線索方向距離；畫面邊青紫光暈示意開眼 */}
      {spiritOn && (
        <>
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 layer-glow"
            style={{
              boxShadow: "inset 0 0 90px rgba(46,230,216,.38), inset 0 0 160px rgba(154,106,224,.30)",
            }}
          />
        </>
      )}

      {/* 互動掣（近互動點先出現） */}
      {near && (
        <button
          type="button"
          onClick={() => { resetInput(false); props.onInteract(near.id); }}
          className="btn-neon pulse-glow absolute bottom-[9.8rem] right-3 layer-controls min-h-12 px-4 text-[15px]"
        >
          {near.label}
        </button>
      )}

      {/* 右下圓掣：細啲＋半透明，唔擋下半畫面；撳落先變實色（theme .action-btn:active） */}
      <div className="absolute bottom-4 right-3 layer-controls" role="group" aria-label="動作掣">
        <button
          type="button"
          aria-label="攻擊：黑貓出爪，消耗少量體力"
          onPointerDown={(e) => { e.preventDefault(); pressAction("attack"); }}
          onClick={() => pressAction("attack")}
          className="action-btn action-attack absolute bottom-0 right-0"
          style={{ height: 64, width: 64, opacity: 0.88 }}
        >
          <span aria-hidden className="text-xl leading-none">爪</span>
          <span className="text-[10px] leading-tight">攻擊</span>
        </button>
        <button
          type="button"
          aria-label="跳躍，消耗體力"
          onPointerDown={(e) => { e.preventDefault(); pressAction("jump"); }}
          onClick={() => pressAction("jump")}
          className="action-btn action-jump absolute bottom-0 right-[4.6rem]"
          style={{ height: 50, width: 50, opacity: 0.85 }}
        >
          <span aria-hidden className="text-lg leading-none">↑</span>
          <span className="text-[10px] leading-tight">跳躍</span>
        </button>
        <button
          type="button"
          aria-label="閃避：向移動方向翻滾衝刺（冇郁就向面向），消耗體力，有冷卻"
          onPointerDown={(e) => { e.preventDefault(); pressAction("dodge"); }}
          onClick={() => pressAction("dodge")}
          className="action-btn action-dodge absolute bottom-[4.6rem] right-[4rem]"
          style={{ height: 50, width: 50, opacity: 0.85 }}
        >
          <span aria-hidden className="text-lg leading-none">↷</span>
          <span className="text-[10px] leading-tight">閃避</span>
        </button>
        <button
          type="button"
          aria-label={spiritOn ? "靈視開眼中：再撳閂眼" : "靈視：黑貓開眼偵測線索，消耗體力"}
          aria-pressed={spiritOn}
          onPointerDown={(e) => { e.preventDefault(); pressAction("skill"); }}
          onClick={() => pressAction("skill")}
          className={`action-btn action-skill absolute bottom-[4.5rem] right-0 ${spiritOn ? "pulse-glow" : ""}`}
          style={{
            height: 54, width: 54, opacity: spiritOn ? 1 : 0.85,
            ...(spiritOn ? { background: "linear-gradient(160deg,#a8f5ec,#2ee6d8)", color: "#123f3a" } : {}),
          }}
        >
          <span aria-hidden className="text-lg leading-none">◉</span>
          <span className="text-[10px] leading-tight">靈視</span>
        </button>
      </div>
      <p className="pointer-events-none absolute bottom-2 left-1/2 layer-hud hidden -translate-x-1/2 whitespace-nowrap text-[11px] font-bold text-white/70 lg:block">
        WASD 長按移動 · 雙擊地面行過去 · 左半拖曳移動右半轉鏡頭 · 空格跳 J 攻擊 K 閃避 L 靈視
      </p>
    </div>
  );
}
