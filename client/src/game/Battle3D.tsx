import { useEffect, useRef } from "react";
import * as THREE from "three";
import {
  clampDelta,
  dodgeDirection,
  pushPointOutOfCameraBoxes,
  resolveCameraPosition,
  substepCount,
  type CameraBox,
} from "./engine";
import {
  addRimShell,
  disposeSceneResources,
  keepSharedTexture,
  makeNightEnvironment,
  makeRimMaterial,
  NIGHT_FOG,
  sharedTexture,
} from "./look";
// 主角黑貓用返原本 3D 模型（幾何砌、職業配件、腳步尾巴動畫）；
// 怨靈維持生成 sprite，案件場景生成圖做遠景背景板，粒子光效做氛圍。
import ghostSpriteImg from "../assets/ghost-sprite.webp";
import choihungImg from "../assets/choihung-neon.webp";
import namkooImg from "../assets/namkoo-neon.webp";
import wahfuImg from "../assets/wahfu-cat.webp";
import kowloonImg from "../assets/kowloon-cat.webp";
import cuhkImg from "../assets/cuhk-cat.webp";
import tuenmunImg from "../assets/tuenmun-neon.webp";

const LOC_BACKDROP: Record<string, string> = {
  choihung: choihungImg, namkoo: namkooImg, wahfu: wahfuImg,
  kowloon: kowloonImg, cuhk: cuhkImg, tuenmun: tuenmunImg,
};
function spriteFromImage(url: string, w: number, h: number, tint?: number) {
  // 貼圖只載一次（v0.9.2）：每場戰鬥重用同一張怨靈圖，
  // 拆場景唔誤放，唔使逐場重新載入解碼。
  const tex = sharedTexture(url);
  const mat = new THREE.SpriteMaterial({
    map: tex, transparent: true, depthWrite: false,
    ...(tint !== undefined ? { color: tint } : {}),
  });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(w, h, 1);
  return sp;
}
function sparklePoints(count: number, color: number, radius: number, height: number, size = 0.07) {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = radius * (0.45 + Math.random() * 0.75);
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = Math.random() * height;
    pos[i * 3 + 2] = Math.sin(a) * r;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  return new THREE.Points(geo, new THREE.PointsMaterial({
    color, size, transparent: true, opacity: 0.9,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
}

// 3D 戰鬥場景：黑貓同怨靈喺霓虹街道對峙，玩家自由走位（搖桿／WASD／拖動視角），
// 距離分近／中／遠三段，竹棚同電車站係掩體。回合招式同真相推理照舊喺 App 度判，
// 呢度只負責場景、走位同回報當前站位（band + cover），俾招式效果跟站位變。
export type BattleBand = "near" | "mid" | "far";
export type BattleCover = "none" | "scaffold" | "tram";
export interface BattleZone {
  band: BattleBand;
  cover: BattleCover;
  dist: number;
  /** 炸毛預警窗口（蓄力爆發且怨靈條 ≥70）：撲擊打斷／探線索加成 */
  warning?: boolean;
}

export const BATTLE_PRESETS: Record<string, { x: number; z: number }> = {
  near: { x: 0, z: 0 },
  mid: { x: 0, z: 3.2 },
  far: { x: 0, z: 5.2 },
  scaffold: { x: -5.2, z: 0.8 },
  tram: { x: 5.4, z: 0.6 },
};

const SPIRIT_HOME = { x: 0, z: -2.6 };
const BOUNDS = { minX: -7.2, maxX: 7.2, minZ: -4.6, maxZ: 5.4 };
const NEAR_R = 3.4;
const MID_R = 7.0;

const LOC_SPIRIT: Record<string, { color: number; sign: string; signColor: string }> = {
  choihung: { color: 0x7fd8e8, sign: "彩虹站", signColor: "#2ec4d8" },
  namkoo: { color: 0xf2b83c, sign: "南固臺", signColor: "#d89a1e" },
  wahfu: { color: 0x3ec98f, sign: "華富邨", signColor: "#2e9e72" },
  kowloon: { color: 0xff9a3c, sign: "城寨巷", signColor: "#e07a1e" },
  cuhk: { color: 0xb48ae8, sign: "辮子路", signColor: "#8a5ab0" },
  tuenmun: { color: 0xff5c8a, sign: "屯門公路", signColor: "#e04878" },
};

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

const battleGlowTexCache = new Map<string, THREE.CanvasTexture>();
function glowSprite(color: string, scale: number, opacity = 0.8) {
  // 光暈貼圖按顏色快取共用（v0.9.2）：之前每個 sprite
  // 即場整一張 canvas，逐場戰鬥重複上傳。
  let tex = battleGlowTexCache.get(color);
  if (!tex) {
    tex = keepSharedTexture(canvasTex(128, 128, (g) => {
      const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
      grad.addColorStop(0, color);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
    }));
    battleGlowTexCache.set(color, tex);
  }
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity,
    }),
  );
  s.scale.setScalar(scale);
  return s;
}

function textSprite(text: string, color: string, scale = 1) {
  const tex = canvasTex(256, 80, (g) => {
    g.beginPath();
    g.roundRect(6, 8, 244, 64, 30);
    g.fillStyle = "#fff6e3";
    g.fill();
    g.lineWidth = 6;
    g.strokeStyle = "#6b4226";
    g.stroke();
    g.beginPath();
    g.arc(38, 40, 11, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = "#6b4226";
    g.stroke();
    g.font = "900 36px 'PingFang HK', sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "#4a2c1a";
    g.fillText(text, 140, 42);
  });
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  s.scale.set(2.4 * scale, 0.75 * scale, 1);
  return s;
}

interface Props {
  locId: string;
  classId: "patrol" | "medium" | "reporter";
  altNight?: boolean;
  phase2: boolean;
  intent: string;
  turn: number;
  over: string | null;
  tramTurn: boolean;
  moveCmd: { nonce: number; x: number; z: number } | null;
  /** ATB 定格揀招／推理期間凍結走位（場景雨霧照行） */
  frozen?: boolean;
  fx: { nonce: number; kind: string } | null;
  onZone: (zone: BattleZone) => void;
  /** 右下圓掣：定格揀招期間先出到招（App 判 ATB），跳躍係走位小跳 */
  quickEnabled?: boolean;
  onQuickAction?: (kind: "attack" | "dodge" | "skill") => void;
}

export function Battle3D(props: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const joyBaseRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const movePointer = useRef<{ id: number; ox: number; oy: number } | null>(null);
  const camPointer = useRef<{ id: number; x: number } | null>(null);
  const stateRef = useRef({
    joy: { x: 0, y: 0 },
    keys: new Set<string>(),
    yawOff: 0,
    catPos: new THREE.Vector3(0, 0, 3.2),
    moveTarget: null as THREE.Vector3 | null,
    lastMoveNonce: 0,
    fxKind: "",
    fxStart: -10,
    lastFxNonce: 0,
    zoneKey: "",
    recenter: false,
    hopT: 0,
    /** 走位閃避（蓄力期間）：dashT 進行中、dashCd 冷卻、dashQueued 緩衝 */
    dashT: 0,
    dashCd: 0,
    dashQueued: false,
    dashDir: { x: 0, z: 1 },
    props,
  });
  stateRef.current.props = props;

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const st = stateRef.current;
    const loc = LOC_SPIRIT[props.locId] ?? LOC_SPIRIT.choihung!;
    // 第一案月台場景（試玩意見）：彩虹站唔再用通用街道打，
    // 改做月台——彩虹磚牆、路軌、黃線、濕腳印、廣告燈箱。
    const isPlatform = props.locId === "choihung";
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "none";

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x16264d);
    // 夜景環境反射（材質燈光意見）：濕地／玻璃／金鈴鐺食環境光，唔使 HDR 檔
    const nightEnv = makeNightEnvironment(renderer);
    if (nightEnv) {
      scene.environment = nightEnv;
      scene.environmentIntensity = 0.45;
    }
    scene.fog = new THREE.FogExp2(NIGHT_FOG.color, isPlatform ? 0.011 : 0.02);
    const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 120);
    // 案件場景生成圖遠景板：非幾何場景層，壓暗做背景唔搶角色
    {
      const bgTex = sharedTexture(LOC_BACKDROP[props.locId] ?? choihungImg);
      const backdrop = new THREE.Mesh(
        new THREE.PlaneGeometry(42, 16),
        new THREE.MeshBasicMaterial({ map: bgTex, transparent: true, opacity: isPlatform ? 0.22 : 0.5, depthWrite: false, fog: false }),
      );
      backdrop.position.set(0, 5.2, -17);
      backdrop.renderOrder = -1;
      scene.add(backdrop);
      const bgGlow = glowSprite("rgba(255,194,60,0.35)", 18, 0.35);
      bgGlow.position.set(0, 4.5, -15);
      scene.add(bgGlow);
    }

    scene.add(new THREE.HemisphereLight(0xbcd3ff, 0x5a4030, 1.05)); // 環境反射補 fill，半球光收返
    const moon = new THREE.DirectionalLight(0xffe3b3, 1.65);
    moon.position.set(6, 14, 4);
    scene.add(moon);
    const catLight = new THREE.PointLight(0xffc23c, 7, 9, 1.8); // 黑貓暖金輪廓光，夜景分得開身後暗景（唔好強到洗啡黑毛）
    scene.add(catLight);
    const spiritLight = new THREE.PointLight(loc.color, 26, 14, 1.7);
    scene.add(spiritLight);

    // ---- 地面：濕瀝青 + 路面標記 ----
    const groundTex = canvasTex(512, 512, (g) => {
      if (isPlatform) {
        // 月台地磚：淺灰藍大磚 + 磚縫 + 水漬，唔係街道瀝青
        g.fillStyle = "#5a6a8c";
        g.fillRect(0, 0, 512, 512);
        for (let y = 0; y < 4; y++)
          for (let x = 0; x < 4; x++) {
            g.fillStyle = (x + y) % 2 ? "#62739a" : "#54648a";
            g.fillRect(x * 128 + 3, y * 128 + 3, 122, 122);
          }
        g.strokeStyle = "rgba(30,40,70,0.55)";
        g.lineWidth = 4;
        for (let i = 0; i <= 4; i++) {
          g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, 512); g.stroke();
          g.beginPath(); g.moveTo(0, i * 128); g.lineTo(512, i * 128); g.stroke();
        }
        for (let i = 0; i < 500; i++) {
          g.fillStyle = `rgba(220,235,255,${Math.random() * 0.08})`;
          g.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
        }
        return;
      }
      g.fillStyle = "#33477a";
      g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 2600; i++) {
        g.fillStyle = `rgba(255,${200 + Math.random() * 40},${140 + Math.random() * 60},${Math.random() * 0.07})`;
        g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
      }
      g.fillStyle = "rgba(255,233,184,0.35)";
      for (let i = 0; i < 6; i++) g.fillRect(248, 20 + i * 86, 16, 44);
    });
    groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
    groundTex.repeat.set(3, 3);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 40),
      new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.34, metalness: 0.16 }), // 濕瀝青食環境反射
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0.01;
    scene.add(ground);
    // diorama 底座：戰場坐喺模型底板上面，啡邊奶油飾邊
    {
      const side = new THREE.MeshStandardMaterial({ color: 0x6b4a3a, roughness: 0.9 });
      const top = new THREE.MeshStandardMaterial({ color: 0x2c3d68, roughness: 0.95 });
      const slab = new THREE.Mesh(new THREE.BoxGeometry(30, 1.5, 30), [side, side, top, side, side, side]);
      slab.position.y = -0.79;
      scene.add(slab);
      const trimMat = new THREE.MeshStandardMaterial({ color: 0xfff3d6, roughness: 0.8 });
      for (const [tx, tz, w, d] of [[-15, 0, 0.35, 30], [15, 0, 0.35, 30], [0, -15, 30, 0.35], [0, 15, 30, 0.35]] as const) {
        const trim = new THREE.Mesh(new THREE.BoxGeometry(w, 0.22, d), trimMat);
        trim.position.set(tx, -0.02, tz);
        scene.add(trim);
      }
      // 棒棒糖樹兩棵，襯返街道 diorama
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a3a, roughness: 0.95 });
      const leafMat = new THREE.MeshStandardMaterial({ color: 0x3e8f5f, roughness: 0.95, flatShading: true });
      for (const [tx, tz] of isPlatform ? [] : [[-8.6, 6.4], [8.8, -6.8]] as const) {
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 1.7, 7), trunkMat);
        trunk.position.set(tx, 0.85, tz);
        scene.add(trunk);
        for (let i = 0; i < 3; i++) {
          const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9 - i * 0.18, 1), leafMat);
          blob.position.set(tx + (i - 1) * 0.35, 2.1 + i * 0.5, tz + (i % 2) * 0.3);
          scene.add(blob);
        }
      }
    }

    // 濕地反光光痕
    const streak = (color: string, x: number, z: number, w: number, len: number, op = 0.3) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, len),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(color), transparent: true, opacity: op,
          depthWrite: false, blending: THREE.AdditiveBlending,
        }),
      );
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.03, z);
      m.renderOrder = 2;
      scene.add(m);
      return m;
    };
    streak("#ffb84d", -8.6, -2, 1.6, 9, 0.2);
    streak("#ff8fab", 8.6, -3, 1.6, 9, 0.18);
    streak(loc.signColor, 0, -6.4, 3.2, 5, 0.26);

    // ---- 建築 + 霓虹招牌 ----
    const buildingTex = (base: string) =>
      canvasTex(256, 512, (g) => {
        g.fillStyle = base;
        g.fillRect(0, 0, 256, 512);
        const cols = ["#ffd98a", "#ffe9b8", "#ffc98a", "#bfe8dd"];
        for (let y = 0; y < 15; y++)
          for (let x = 0; x < 6; x++) {
            const wx = 14 + x * 40;
            const wy = 16 + y * 32;
            g.beginPath();
            g.roundRect(wx, wy, 24, 18, 5);
            g.fillStyle = Math.random() < 0.45 ? cols[Math.floor(Math.random() * cols.length)]! : "#2c3a5e";
            g.fill();
            g.lineWidth = 3;
            g.strokeStyle = "rgba(74,44,26,0.75)";
            g.stroke();
          }
        g.fillStyle = "rgba(22,38,77,0.2)";
        g.fillRect(0, 0, 256, 512);
      });
    const signTex = (text: string, color: string, vertical: boolean) =>
      canvasTex(vertical ? 96 : 384, vertical ? 384 : 96, (g) => {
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
    const addBuilding = (x: number, z: number, w: number, h: number, d: number, base: string) => {
      const tex = buildingTex(base);
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.26 }),
      );
      m.position.set(x, h / 2, z);
      scene.add(m);
      return m;
    };
    if (!isPlatform) {
    addBuilding(-11.5, -6, 6, 17, 7, "#7a86b8");
    addBuilding(-11.8, 2.5, 6.4, 13, 7, "#a87a9a");
    addBuilding(12.4, -7, 6.5, 19, 7, "#6f9aa8");
    addBuilding(12.6, 3, 6.5, 12, 7, "#8a9a7e");
    addBuilding(-5.5, -13.5, 8, 21, 6, "#b08a6a");
    addBuilding(4.5, -14, 9, 24, 6, "#7a7ab0");
    addBuilding(0, 13.5, 16, 15, 6, "#8a86b8");
    }

    // 遮擋半透明：招牌／街燈柱擋住鏡頭望黑貓視線時淡到 18%，唔遮戰鬥
    const battleOccluders: { obj: THREE.Object3D; mats: THREE.Material[]; pos: THREE.Vector3; r: number }[] = [];
    const addSign = (text: string, color: string, x: number, y: number, z: number, vertical: boolean, ry = 0) => {
      const mat = new THREE.MeshBasicMaterial({ map: signTex(text, color, vertical), transparent: false });
      const grp = new THREE.Group();
      const w = vertical ? 0.95 : 3.6;
      const h = vertical ? 3.8 : 0.95;
      const front = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      front.position.z = 0.02;
      const back = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      back.rotation.y = Math.PI;
      back.position.z = -0.02;
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.08, h + 0.08, 0.05),
        new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.85 }),
      );
      grp.add(board, front, back);
      grp.position.set(x, y, z);
      grp.rotation.y = ry;
      scene.add(grp);
      mat.transparent = true;
      (board.material as THREE.MeshStandardMaterial).transparent = true;
      battleOccluders.push({
        obj: grp,
        mats: [mat, board.material as THREE.Material],
        pos: new THREE.Vector3(x, y, z),
        r: Math.max(w, h) * 0.62,
      });
      return grp;
    };
    if (isPlatform) {
      addSign("彩虹站月台", loc.signColor, 0, 5.35, -6.4, false);
      addSign("尾班車", "#d89a1e", -8.2, 4.4, -3.4, true, Math.PI / 2.6);
      addSign("黃線外等", "#c2185b", 8.4, 4.4, -3.4, true, -Math.PI / 2.6);
    } else {
      addSign(loc.sign, loc.signColor, 0, 5.6, -10.2, false);
      addSign("茶餐廳", "#f2506e", -7.7, 4.6, -4.2, true, Math.PI / 2.6);
      addSign("涼茶", "#2ec4d8", 8.4, 4.2, -5.2, true, -Math.PI / 2.6);
      addSign("紙紮", "#d89a1e", -7.9, 3.6, 3.2, true, Math.PI / 2.4);
      addSign("夜巡", "#8a5ab0", 8.6, 5.2, 2.4, true, -Math.PI / 2.4);
    }

    // 街燈
    const lamp = (x: number, z: number) => {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.08, 4.6, 8),
        new THREE.MeshStandardMaterial({ color: 0x4a3428, roughness: 0.85, metalness: 0.1 }),
      );
      pole.position.set(x, 2.3, z);
      scene.add(pole);
      (pole.material as THREE.MeshStandardMaterial).transparent = true;
      battleOccluders.push({
        obj: pole,
        mats: [pole.material as THREE.Material],
        pos: new THREE.Vector3(x, 2.3, z),
        r: 0.55,
      });
      const bulb = glowSprite("rgba(255,201,138,0.95)", 1.9, 0.85);
      bulb.position.set(x, 4.65, z);
      scene.add(bulb);
      streak("#ffb84d", x, z + 1.4, 0.8, 3.4, 0.22);
    };
    if (!isPlatform) {
      lamp(-7.8, -4.6);
      lamp(7.9, 4.6);
      lamp(-7.8, 5.2);
    }

    // ---- 第一案月台場景（彩虹站）----
    // 佈局：黑貓同怨靈企喺月台面（z > -4.4），黃線同月台邊喺怨靈
    // 身後，路軌同隧道口再後面，彩虹磚牆包住成個月台。廣告燈箱
    // 逐塊熄燈就係本案夜間規律嘅視覺版（收舖次序）。
    const platformAdMats: THREE.MeshBasicMaterial[] = [];
    if (isPlatform) {
      const rainbowTex = canvasTex(512, 256, (g) => {
        const cols = ["#d94f4f", "#e88a3c", "#e8c53c", "#5aa95c", "#3c7ea8", "#5c5ca8", "#8a5ca8"];
        cols.forEach((c, i) => {
          g.fillStyle = c;
          g.fillRect(0, i * 37, 512, 37);
        });
        g.strokeStyle = "rgba(40,30,40,0.35)";
        g.lineWidth = 2;
        for (let x = 0; x < 512; x += 32) {
          g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke();
        }
        for (let y = 0; y < 256; y += 37) {
          g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke();
        }
        g.fillStyle = "rgba(22,38,77,0.18)";
        g.fillRect(0, 0, 512, 256);
      });
      rainbowTex.wrapS = THREE.RepeatWrapping;
      rainbowTex.repeat.set(2, 1);
      const wallMat = new THREE.MeshStandardMaterial({
        map: rainbowTex, roughness: 0.55,
        emissive: 0xffffff, emissiveMap: rainbowTex, emissiveIntensity: 0.32,
      });
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(26, 8, 0.6), wallMat);
      backWall.position.set(0, 4, -9.4);
      scene.add(backWall);
      for (const sx of [-1, 1]) {
        const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.6, 8, 20), wallMat);
        sideWall.position.set(sx * 11.2, 4, -1);
        scene.add(sideWall);
      }
      // 隧道口：路軌盡頭黑洞 + 遠處兩點車頭燈（等緊嗰班車）
      const tunnel = new THREE.Group();
      const tunnelDark = new THREE.Mesh(
        new THREE.PlaneGeometry(5.6, 4.6),
        new THREE.MeshBasicMaterial({ color: 0x070b18 }),
      );
      tunnelDark.position.y = 2.3;
      tunnel.add(tunnelDark);
      const tunnelArch = new THREE.Mesh(
        new THREE.TorusGeometry(2.8, 0.22, 10, 32, Math.PI),
        new THREE.MeshStandardMaterial({ color: 0x8a97b8, roughness: 0.5, metalness: 0.4 }),
      );
      tunnelArch.position.y = 4.6;
      tunnel.add(tunnelArch);
      for (const hx of [-0.85, 0.85]) {
        const head = glowSprite("rgba(255,233,184,0.9)", 0.85, 0.75);
        head.position.set(hx, 1.15, 0.15);
        tunnel.add(head);
      }
      tunnel.position.set(0, 0, -9.05);
      scene.add(tunnel);
      // 路軌：月台邊後面嘅軌道槽（鋼軌沿 x 行，枕木逐條排）
      const trackBed = new THREE.Mesh(
        new THREE.BoxGeometry(24, 0.08, 4.6),
        new THREE.MeshStandardMaterial({ color: 0x141a2e, roughness: 0.9 }),
      );
      trackBed.position.set(0, 0.02, -6.7);
      scene.add(trackBed);
      const railMat2 = new THREE.MeshStandardMaterial({ color: 0xb8c4dc, roughness: 0.25, metalness: 0.9 });
      for (const rz of [-5.9, -7.4]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(24, 0.09, 0.1), railMat2);
        rail.position.set(0, 0.1, rz);
        scene.add(rail);
      }
      const sleeperGeo2 = new THREE.BoxGeometry(0.34, 0.06, 2.3);
      const sleepers2 = new THREE.InstancedMesh(
        sleeperGeo2,
        new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 0.95 }),
        30,
      );
      const dummy2 = new THREE.Object3D();
      for (let i = 0; i < 30; i++) {
        dummy2.position.set(-11.5 + i * 0.8, 0.05, -6.65);
        dummy2.updateMatrix();
        sleepers2.setMatrixAt(i, dummy2.matrix);
      }
      scene.add(sleepers2);
      // 月台邊 + 黃線 + 觸覺磚：禁忌嗰條線要一眼睇到
      const edge = new THREE.Mesh(
        new THREE.BoxGeometry(24, 0.14, 0.5),
        new THREE.MeshStandardMaterial({ color: 0xe8e2d2, roughness: 0.7 }),
      );
      edge.position.set(0, 0.05, -4.45);
      scene.add(edge);
      const yellowLine = new THREE.Mesh(
        new THREE.BoxGeometry(24, 0.03, 0.3),
        new THREE.MeshBasicMaterial({ color: 0xffd23c }),
      );
      yellowLine.position.set(0, 0.045, -3.95);
      scene.add(yellowLine);
      const tactileTex = canvasTex(256, 32, (g) => {
        g.fillStyle = "#c8a83c";
        g.fillRect(0, 0, 256, 32);
        g.fillStyle = "#8a6f1e";
        for (let x = 8; x < 256; x += 16) {
          g.beginPath(); g.arc(x, 16, 5, 0, Math.PI * 2); g.fill();
        }
      });
      tactileTex.wrapS = THREE.RepeatWrapping;
      tactileTex.repeat.set(10, 1);
      const tactile = new THREE.Mesh(
        new THREE.PlaneGeometry(24, 0.42),
        new THREE.MeshStandardMaterial({ map: tactileTex, roughness: 0.8 }),
      );
      tactile.rotation.x = -Math.PI / 2;
      tactile.position.set(0, 0.035, -3.5);
      scene.add(tactile);
      // 濕腳印：六下行到黃線邊停低，第七下留空（得一個淡圈）
      const printMat = new THREE.MeshBasicMaterial({
        color: 0x1c2c52, transparent: true, opacity: 0.75, depthWrite: false,
      });
      for (let i = 0; i < 6; i++) {
        const print = new THREE.Mesh(new THREE.CircleGeometry(0.17, 16), printMat);
        print.rotation.x = -Math.PI / 2;
        print.scale.set(0.72, 1.5, 1);
        print.position.set(i % 2 ? 0.34 : -0.34, 0.04, 1.7 - i * 0.92);
        print.renderOrder = 2;
        scene.add(print);
      }
      const seventh = new THREE.Mesh(
        new THREE.RingGeometry(0.2, 0.27, 24),
        new THREE.MeshBasicMaterial({
          color: 0x7fd8e8, transparent: true, opacity: 0.85,
          depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        }),
      );
      seventh.rotation.x = -Math.PI / 2;
      seventh.position.set(0, 0.045, -3.95);
      seventh.renderOrder = 3;
      scene.add(seventh);
      // 月台柱（彩虹磚）+ 天花橫樑 + 吊燈
      for (const px of [-6.8, 6.8]) {
        // 柱用獨立材質 clone：遮擋淡出嗰陣唔好連成幅彩虹牆一齊淡
        const pillarMat = wallMat.clone();
        pillarMat.transparent = true;
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.85, 6.4, 0.85), pillarMat);
        pillar.position.set(px, 3.2, -3.6);
        scene.add(pillar);
        battleOccluders.push({
          obj: pillar,
          mats: [pillarMat],
          pos: new THREE.Vector3(px, 3.2, -3.6),
          r: 0.95,
        });
      }
      const beamMat = new THREE.MeshStandardMaterial({ color: 0x3a4668, roughness: 0.8 });
      for (const bz of [-6, -2, 2, 6]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(23, 0.4, 0.55), beamMat);
        beam.position.set(0, 6.35, bz);
        scene.add(beam);
      }
      for (const lx of [-6, 0, 6]) {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 6), beamMat);
        rod.position.set(lx, 5.95, -1);
        scene.add(rod);
        const bulb = glowSprite("rgba(255,233,184,0.95)", 2.1, 0.85);
        bulb.position.set(lx, 5.45, -1);
        scene.add(bulb);
        streak("#ffe9b8", lx, 0.4, 1.1, 4.2, 0.16);
      }
      // 廣告燈箱（兩邊牆）：逐塊熄燈 = 收舖次序，animate 入面輪流暗
      const adCols = ["#2ec4d8", "#ff8fab", "#ffd23c", "#3ec98f"];
      adCols.forEach((col, i) => {
        const tex = canvasTex(128, 192, (g) => {
          g.fillStyle = "#fff6e3";
          g.fillRect(0, 0, 128, 192);
          g.fillStyle = col;
          g.beginPath(); g.arc(64, 70, 38, 0, Math.PI * 2); g.fill();
          g.fillRect(24, 128, 80, 12);
          g.fillRect(36, 150, 56, 10);
          g.strokeStyle = "#6b4226";
          g.lineWidth = 6;
          g.strokeRect(4, 4, 120, 184);
        });
        const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.95 });
        platformAdMats.push(mat);
        const ad = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.25), mat);
        const left = i % 2 === 0;
        ad.position.set(left ? -10.85 : 10.85, 2.9, i < 2 ? -3.2 : 1.6);
        ad.rotation.y = left ? Math.PI / 2 : -Math.PI / 2;
        scene.add(ad);
      });
      // 月台時鐘：停喺尾班車時間附近
      const clockFace = new THREE.Mesh(
        new THREE.CircleGeometry(0.55, 28),
        new THREE.MeshBasicMaterial({ color: 0xfff6e3 }),
      );
      clockFace.position.set(5.6, 5.3, -9.05);
      scene.add(clockFace);
      const clockRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.55, 0.06, 8, 28),
        new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.8 }),
      );
      clockRim.position.copy(clockFace.position);
      scene.add(clockRim);
      for (const [len, ang] of [[0.34, 0.5], [0.46, 2.6]] as const) {
        const hand = new THREE.Mesh(
          new THREE.BoxGeometry(0.045, len, 0.02),
          new THREE.MeshBasicMaterial({ color: 0x4a2c1a }),
        );
        hand.position.set(
          5.6 + Math.sin(ang) * len * 0.5,
          5.3 + Math.cos(ang) * len * 0.5,
          -9.02,
        );
        hand.rotation.z = -ang;
        scene.add(hand);
      }
      // 月台長櫈（貼左牆，唔擋走位）
      const benchMat = new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.9 });
      const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.1, 3.2), benchMat);
      benchSeat.position.set(-10.3, 0.55, 0.5);
      scene.add(benchSeat);
      const benchBack = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.7, 3.2), benchMat);
      benchBack.position.set(-10.62, 0.95, 0.5);
      scene.add(benchBack);
    }

    // ---- 距離圈（跟住怨靈）----
    const ringMat = (color: number, op: number) =>
      new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: op, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
    const nearRing = new THREE.Mesh(new THREE.RingGeometry(NEAR_R - 0.09, NEAR_R, 56), ringMat(0xff2244, 0.85));
    nearRing.rotation.x = -Math.PI / 2;
    nearRing.position.y = 0.05;
    nearRing.renderOrder = 3;
    const midRing = new THREE.Mesh(new THREE.RingGeometry(MID_R - 0.09, MID_R, 72), ringMat(0xffd23c, 0.6));
    midRing.rotation.x = -Math.PI / 2;
    midRing.position.y = 0.05;
    midRing.renderOrder = 3;
    const nearFill = new THREE.Mesh(new THREE.CircleGeometry(NEAR_R, 48), ringMat(0xff2244, 0.07));
    nearFill.rotation.x = -Math.PI / 2;
    nearFill.position.y = 0.04;
    nearFill.renderOrder = 2;
    scene.add(nearRing, midRing, nearFill);
    const nearLabel = textSprite("▲危險·近打", "#ff5577", 0.72);
    const midLabel = textSprite("◆觀察·中查", "#ffd23c", 0.72);
    scene.add(nearLabel, midLabel);

    // 意圖預告圈（蓄力爆發擴散紅圈）
    const burstRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48), ringMat(0xff2244, 0.9));
    burstRing.rotation.x = -Math.PI / 2;
    burstRing.position.y = 0.06;
    burstRing.renderOrder = 4;
    scene.add(burstRing);

    // ---- 竹棚掩體（左）----
    const scaffold = new THREE.Group();
    const bambooMat = new THREE.MeshStandardMaterial({ color: 0xc8a86a, roughness: 0.85 });
    const poleGeo = new THREE.CylinderGeometry(0.055, 0.055, 3.6, 7);
    for (const px of [-6.6, -5.2, -3.9])
      for (const pz of [-0.6, 0.8, 2.2]) {
        const p = new THREE.Mesh(poleGeo, bambooMat);
        p.position.set(px, 1.8, pz);
        scaffold.add(p);
      }
    for (const py of [1.2, 2.4, 3.55]) {
      for (const pz of [-0.6, 0.8, 2.2]) {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.9, 7), bambooMat);
        bar.rotation.z = Math.PI / 2;
        bar.position.set(-5.25, py, pz);
        scaffold.add(bar);
      }
      for (const px of [-6.6, -3.9]) {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 3, 7), bambooMat);
        bar.rotation.x = Math.PI / 2;
        bar.position.set(px, py, 0.8);
        scaffold.add(bar);
      }
    }
    const net = new THREE.Mesh(
      new THREE.PlaneGeometry(3, 3.4),
      new THREE.MeshBasicMaterial({
        color: 0x3e8f72, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    net.rotation.y = Math.PI / 2;
    net.position.set(-6.65, 1.8, 0.8);
    scaffold.add(net);
    const plankMat = new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.9 });
    for (let i = 0; i < 5; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.09, 0.5), plankMat);
      plank.position.set(-5.25, 3.62, -0.45 + i * 0.62);
      scaffold.add(plank);
    }
    // 圍板
    const hoarding = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 1.5, 3.2),
      new THREE.MeshStandardMaterial({ color: 0x51648f, roughness: 0.85 }),
    );
    hoarding.position.set(-3.85, 0.75, 0.8);
    scaffold.add(hoarding);
    scene.add(scaffold);
    const scaffoldZone = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 3.1), ringMat(0x2ee6a8, 0.16));
    scaffoldZone.rotation.x = -Math.PI / 2;
    scaffoldZone.position.set(-5.25, 0.045, 0.8);
    scaffoldZone.renderOrder = 3;
    scene.add(scaffoldZone);
    const scaffoldLabel = textSprite("●安全·竹棚掩體", "#2ee6a8", 0.85);
    scaffoldLabel.position.set(-5.25, 4.35, 0.8);
    scene.add(scaffoldLabel);

    // ---- 電車站掩體（右）+ 路軌 + 幽靈電車 ----
    const shelter = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x2e8f9e, roughness: 0.7, metalness: 0.1 });
    for (const [px, pz] of [[4.5, -0.9], [6.5, -0.9], [4.5, 2.1], [6.5, 2.1]] as const) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.9, 8), steelMat);
      p.position.set(px, 1.45, pz);
      shelter.add(p);
    }
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.14, 3.6),
      new THREE.MeshStandardMaterial({ color: 0xd86a5a, roughness: 0.85 }),
    );
    roof.position.set(5.5, 2.95, 0.6);
    shelter.add(roof);
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 1.9),
      new THREE.MeshPhysicalMaterial({
        color: 0xcfe8f5, transparent: true, opacity: 0.22, roughness: 0.1, side: THREE.DoubleSide,
      }),
    );
    glass.rotation.y = Math.PI / 2;
    glass.position.set(6.55, 1.35, 0.6);
    shelter.add(glass);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 2.6), plankMat);
    bench.position.set(6.1, 0.55, 0.6);
    shelter.add(bench);
    scene.add(shelter);
    const tramZone = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.4), ringMat(0x00d5e8, 0.1));
    tramZone.rotation.x = -Math.PI / 2;
    tramZone.position.set(5.5, 0.045, 0.6);
    tramZone.renderOrder = 3;
    scene.add(tramZone);
    const tramLabel = textSprite("●安全·電車掩體", "#00d5e8", 0.85);
    tramLabel.position.set(5.5, 3.65, 0.6);
    scene.add(tramLabel);

    // 路軌（電車喺掩體外側行，唔會撞到貓）
    const railMat = new THREE.MeshStandardMaterial({ color: 0x8a97b8, roughness: 0.3, metalness: 0.9 });
    for (const rx of [7.55, 8.85]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 30), railMat);
      rail.position.set(rx, 0.05, 0);
      scene.add(rail);
    }
    const sleeperGeo = new THREE.BoxGeometry(1.9, 0.05, 0.32);
    const sleepers = new THREE.InstancedMesh(sleeperGeo, plankMat, 34);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 34; i++) {
      dummy.position.set(8.2, 0.025, -14 + i * 0.85);
      dummy.updateMatrix();
      sleepers.setMatrixAt(i, dummy.matrix);
    }
    scene.add(sleepers);

    const tram = new THREE.Group();
    const tramBodyMat = new THREE.MeshStandardMaterial({
      color: 0x9fd8c8, roughness: 0.6, metalness: 0.05,
      emissive: 0x2e8f7a, emissiveIntensity: 0.35, transparent: true, opacity: 0.96,
    });
    const tramBody = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.5, 7.6), tramBodyMat);
    tramBody.position.y = 1.85;
    tram.add(tramBody);
    const tramRoof = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.35, 7.2), steelMat);
    tramRoof.position.y = 3.25;
    tram.add(tramRoof);
    const winMat = new THREE.MeshBasicMaterial({ color: 0xffe9b8 });
    for (let i = 0; i < 6; i++) {
      for (const side of [-1, 1]) {
        const win = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.95), winMat);
        win.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        win.position.set(side * 1.06, 2.25, -3 + i * 1.2);
        tram.add(win);
      }
    }
    const tramSign = textSprite("叮叮", "#2e8f7a", 0.8);
    tramSign.position.set(0, 3.85, 0);
    tram.add(tramSign);
    const headlight = glowSprite("rgba(255,233,184,0.95)", 2.2, 0.9);
    headlight.position.set(0, 1.3, 3.9);
    tram.add(headlight);
    const tramGlow = glowSprite("rgba(127,216,200,0.55)", 7, 0.4);
    tramGlow.position.y = 1.8;
    tram.add(tramGlow);
    tram.position.set(8.2, 0, -18);
    scene.add(tram);

    // ---- 黑貓 ----
    const cat = new THREE.Group();
    const furMat = new THREE.MeshPhysicalMaterial({
      color: 0x211d2c, roughness: 0.9, flatShading: true,
      sheen: 0.35, sheenRoughness: 0.6, sheenColor: new THREE.Color(0x8a6a2a),
    }); // 深藍灰黑毛 + 暖金絨毛光澤（sheen），夜景唔融底
    const outlineMat = new THREE.MeshBasicMaterial({ color: 0x2a1a12, side: THREE.BackSide });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.46, 20, 16), furMat);
    body.scale.set(0.95, 0.85, 1.12);
    body.position.y = 0.54;
    const bodyOutline = new THREE.Mesh(body.geometry, outlineMat);
    bodyOutline.scale.setScalar(1.07);
    body.add(bodyOutline);
    cat.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.44, 22, 18), furMat);
    head.scale.set(1.1, 0.95, 1);
    head.position.set(0, 0.98, 0.44);
    const headOutline = new THREE.Mesh(head.geometry, outlineMat);
    headOutline.scale.setScalar(1.07);
    head.add(headOutline);
    cat.add(head);
    const earGeo = new THREE.ConeGeometry(0.16, 0.36, 4);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, furMat);
      ear.position.set(side * 0.25, 1.38, 0.42);
      ear.rotation.z = side * -0.18;
      cat.add(ear);
      const inner = new THREE.Mesh(
        new THREE.ConeGeometry(0.09, 0.22, 4),
        new THREE.MeshBasicMaterial({ color: 0xff9eb8 }),
      );
      inner.position.set(side * 0.25, 1.36, 0.5);
      inner.rotation.z = side * -0.18;
      cat.add(inner);
    }
    const eyeColor = props.altNight ? 0xff5ce1 : 0xffb84d;
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(
        new THREE.SphereGeometry(0.078, 12, 10),
        new THREE.MeshBasicMaterial({ color: eyeColor }),
      );
      eye.scale.set(0.9, 1.3, 0.5);
      eye.position.set(side * 0.17, 1.03, 0.84);
      cat.add(eye);
      const pupil = new THREE.Mesh(
        new THREE.SphereGeometry(0.036, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0x1a120c }),
      );
      pupil.scale.set(0.7, 1.35, 0.4);
      pupil.position.set(side * 0.17, 1.03, 0.89);
      cat.add(pupil);
      const spark = new THREE.Mesh(
        new THREE.SphereGeometry(0.024, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
      );
      spark.position.set(side * 0.17 - 0.028, 1.1, 0.9);
      cat.add(spark);
      const blush = new THREE.Mesh(
        new THREE.CircleGeometry(0.085, 14),
        new THREE.MeshBasicMaterial({ color: 0xff9eb8, transparent: true, opacity: 0.9 }),
      );
      blush.scale.set(1.3, 0.78, 1);
      blush.position.set(side * 0.32, 0.88, 0.76);
      blush.rotation.y = side * 0.55;
      cat.add(blush);
    }
    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(0.04, 0.035, 3),
      new THREE.MeshBasicMaterial({ color: 0xff7ab0 }),
    );
    nose.rotation.x = Math.PI;
    nose.position.set(0, 0.92, 0.89);
    cat.add(nose);
    const legGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.38, 8);
    const legs: THREE.Mesh[] = [];
    for (const [lx, lz] of [[-0.2, 0.3], [0.2, 0.3], [-0.2, -0.34], [0.2, -0.34]] as const) {
      const leg = new THREE.Mesh(legGeo, furMat);
      leg.position.set(lx, 0.19, lz);
      cat.add(leg);
      legs.push(leg);
    }
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.55, -0.5),
      new THREE.Vector3(0.12, 0.85, -0.78),
      new THREE.Vector3(0.3, 1.25, -0.72),
      new THREE.Vector3(0.42, 1.5, -0.5),
    ]);
    const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 16, 0.078, 7), furMat);
    const tailPivot = new THREE.Group();
    tailPivot.add(tail);
    cat.add(tailPivot);
    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.31, 0.058, 10, 28),
      new THREE.MeshStandardMaterial({
        color: 0xe2483d, emissive: props.altNight ? 0xff5ce1 : 0xe2483d, emissiveIntensity: 0.35, roughness: 0.5,
      }),
    );
    collar.rotation.x = Math.PI / 2.4;
    collar.position.set(0, 0.76, 0.42);
    cat.add(collar);
    const bell = new THREE.Mesh(
      new THREE.SphereGeometry(0.095, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xffd23c, emissive: 0xffc23c, emissiveIntensity: 0.7, metalness: 0.8, roughness: 0.25 }),
    );
    bell.position.set(0, 0.56, 0.66);
    cat.add(bell);
    // 職業配件
    if (props.classId === "patrol") {
      const torch = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.075, 0.3, 10),
        new THREE.MeshStandardMaterial({ color: 0x35506e, metalness: 0.7, roughness: 0.35 }),
      );
      torch.rotation.x = Math.PI / 2.3;
      torch.position.set(0.34, 0.62, 0.55);
      cat.add(torch);
      const beam = glowSprite("rgba(255,240,180,0.95)", 1.1, 0.85);
      beam.position.set(0.34, 0.72, 0.85);
      cat.add(beam);
      const vest = new THREE.Mesh(
        new THREE.SphereGeometry(0.44, 20, 14),
        new THREE.MeshStandardMaterial({ color: 0x2a8f9e, roughness: 0.8, transparent: true, opacity: 0.92 }),
      );
      vest.scale.set(0.98, 0.84, 1.08);
      vest.position.set(0, 0.54, -0.05);
      cat.add(vest);
    } else if (props.classId === "medium") {
      const talisman = new THREE.Mesh(
        new THREE.PlaneGeometry(0.34, 0.62),
        new THREE.MeshBasicMaterial({ map: signTex("符", "#c21807", true), side: THREE.DoubleSide }),
      );
      talisman.position.set(0, 0.78, -0.28);
      talisman.rotation.x = -0.5;
      cat.add(talisman);
    } else {
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.3, 0.34, 0.16, 18),
        new THREE.MeshStandardMaterial({ color: 0xe8a84d, roughness: 0.8 }),
      );
      cap.position.set(0, 1.32, 0.44);
      cat.add(cap);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 18, 1, false, 0, Math.PI), cap.material);
      brim.position.set(0, 1.26, 0.66);
      cat.add(brim);
      const camBox = new THREE.Mesh(
        new THREE.BoxGeometry(0.3, 0.2, 0.16),
        new THREE.MeshStandardMaterial({ color: 0x4a3428, roughness: 0.6, metalness: 0.2 }),
      );
      camBox.position.set(0, 0.52, 0.68);
      cat.add(camBox);
      const lens = glowSprite("rgba(160,230,255,0.95)", 0.42, 0.9);
      lens.position.set(0, 0.52, 0.8);
      cat.add(lens);
    }
    // 黑貓 3D 版：上面砌好嘅幾何件全部照常顯示（身體／大頭／貓耳／
    // 眼睛腮紅／尾巴／紅頸圈金鈴鐺／職業配件），唔再用 sprite 貼圖遮住。
    // 邊緣光（夜景可見）：暖金 Fresnel 外殼包頭／身／耳／尾，
    // 同街道同一套，戰鬥暗景都勾得出黑貓輪廓。
    {
      const rimMat = makeRimMaterial(
        props.altNight ? 0xff5ce1 : 0xffc23c,
        props.altNight ? 0xff5c8a : 0xff9a1a,
        0.8,
      );
      addRimShell(cat, new THREE.SphereGeometry(0.53, 22, 18), rimMat, { y: 0.54, sx: 0.95, sy: 0.85, sz: 1.12 });
      addRimShell(cat, new THREE.SphereGeometry(0.5, 22, 18), rimMat, { x: 0, y: 0.98, z: 0.44, sx: 1.1, sy: 0.95, sz: 1 });
      for (const side of [-1, 1]) {
        addRimShell(cat, new THREE.ConeGeometry(0.185, 0.42, 4), rimMat, {
          x: side * 0.25, y: 1.38, z: 0.42, rz: side * -0.18,
        });
      }
      const rimTail = new THREE.Mesh(tail.geometry, rimMat);
      rimTail.scale.setScalar(1.1);
      rimTail.renderOrder = 7;
      tailPivot.add(rimTail);
    }
    const catGlow = glowSprite("rgba(255,194,60,0.55)", 2.1, 0.5);
    catGlow.position.y = 0.75;
    cat.add(catGlow);
    const catSparkles = sparklePoints(46, 0xffd98a, 0.85, 1.5, 0.06);
    cat.add(catSparkles);
    const catRing = new THREE.Mesh(new THREE.RingGeometry(0.52, 0.62, 36), ringMat(0xffc23c, 0.95));
    catRing.rotation.x = -Math.PI / 2;
    catRing.position.y = 0.055;
    catRing.renderOrder = 4;
    cat.scale.setScalar(1.42);
    scene.add(cat, catRing);
    // 炸毛預警：蓄力爆發時黑貓成身毛豎起（尖刺殼），俾玩家一眼知要打斷／走位
    const fur = new THREE.Group();
    const puffMat = new THREE.MeshStandardMaterial({ color: 0x1a1a26, roughness: 0.9, transparent: true, opacity: 0.95 });
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.34, 5), puffMat);
      const rr = i % 2 === 0 ? 0.42 : 0.34;
      spike.position.set(Math.cos(a) * rr, 0.62 + (i % 3) * 0.22, Math.sin(a) * rr);
      spike.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
      fur.add(spike);
    }
    fur.visible = false;
    cat.add(fur);
    const catShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.58, 24),
      new THREE.MeshBasicMaterial({ color: 0x0a142e, transparent: true, opacity: 0.32, depthWrite: false }),
    );
    catShadow.scale.set(1.25, 0.85, 1);
    catShadow.rotation.x = -Math.PI / 2;
    catShadow.position.y = 0.035;
    scene.add(catShadow);

    // ---- 怨靈 ----
    const spirit = new THREE.Group();
    const spiritMat = new THREE.MeshStandardMaterial({
      color: loc.color, emissive: loc.color, emissiveIntensity: 0.55,
      transparent: true, opacity: 0.74, roughness: 0.2, depthWrite: false,
    });
    const profile: THREE.Vector2[] = [];
    const prof: [number, number][] = [
      [0.02, 0], [0.95, 0.1], [0.86, 0.8], [0.68, 1.6], [0.73, 2.3], [0.5, 2.85], [0.02, 3.1],
    ];
    for (const [x, y] of prof) profile.push(new THREE.Vector2(x, y));
    const robe = new THREE.Mesh(new THREE.LatheGeometry(profile, 28), spiritMat);
    spirit.add(robe);
    const sHead = new THREE.Mesh(new THREE.SphereGeometry(0.48, 22, 18), spiritMat);
    sHead.scale.set(1.05, 0.95, 1);
    sHead.position.y = 3.1;
    spirit.add(sHead);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(
        new THREE.SphereGeometry(0.09, 12, 10),
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
      );
      eye.scale.set(0.9, 1.25, 0.5);
      eye.position.set(side * 0.18, 3.18, 0.43);
      spirit.add(eye);
      const pupil = new THREE.Mesh(
        new THREE.SphereGeometry(0.04, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0x1a2438 }),
      );
      pupil.position.set(side * 0.18, 3.18, 0.49);
      spirit.add(pupil);
      const blush = new THREE.Mesh(
        new THREE.CircleGeometry(0.08, 12),
        new THREE.MeshBasicMaterial({ color: 0xffb3c8, transparent: true, opacity: 0.55 }),
      );
      blush.scale.set(1.3, 0.78, 1);
      blush.position.set(side * 0.34, 3.0, 0.39);
      blush.rotation.y = side * 0.55;
      spirit.add(blush);
      const arm = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.4, 10), spiritMat);
      arm.position.set(side * 0.82, 1.9, 0.18);
      arm.rotation.z = side * 0.85;
      spirit.add(arm);
    }
    const mouth = new THREE.Mesh(
      new THREE.TorusGeometry(0.07, 0.022, 8, 16),
      new THREE.MeshBasicMaterial({ color: 0x1a2438 }),
    );
    mouth.position.set(0, 2.94, 0.46);
    spirit.add(mouth);
    const aura = glowSprite(`#${loc.color.toString(16).padStart(6, "0")}`, 5.2, 0.5);
    aura.position.y = 1.7;
    spirit.add(aura);
    // 環繞怨氣粒子
    const pCount = 90;
    const pGeo = new THREE.BufferGeometry();
    const pPos = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      const a = (i / pCount) * Math.PI * 2;
      const r = 0.9 + Math.random() * 0.9;
      pPos[i * 3] = Math.cos(a) * r;
      pPos[i * 3 + 1] = Math.random() * 3.2;
      pPos[i * 3 + 2] = Math.sin(a) * r;
    }
    pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
    const particles = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        color: loc.color, size: 0.09, transparent: true, opacity: 0.85,
        depthWrite: false, blending: THREE.AdditiveBlending,
      }),
    );
    spirit.add(particles);
    // 生成 sprite 取代幾何怨靈：袍／頭／眼／臂隱藏，保留光環同怨氣粒子
    for (const child of [robe, sHead, mouth]) child.visible = false;
    spirit.traverse((o) => { if (o !== spirit && o !== aura && o !== particles && o.parent === spirit && o.type === "Mesh") o.visible = false; });
    const spiritTint = new THREE.Color(loc.color).lerp(new THREE.Color(0xffffff), 0.62).getHex();
    const spiritSprite = spriteFromImage(ghostSpriteImg, 2.5, 2.4, spiritTint);
    spiritSprite.position.y = 1.72;
    spiritSprite.renderOrder = 6;
    spirit.add(spiritSprite);
    const spiritSparkles = sparklePoints(70, loc.color, 1.5, 3.2, 0.08);
    spirit.add(spiritSparkles);
    scene.add(spirit);

    // ---- 雨 ----
    const rainCount = reduced || isPlatform ? 0 : 700; // 月台室內唔落雨
    let rain: THREE.Points | null = null;
    let rainPos: Float32Array | null = null;
    if (rainCount > 0) {
      rainPos = new Float32Array(rainCount * 3);
      for (let i = 0; i < rainCount; i++) {
        rainPos[i * 3] = (Math.random() - 0.5) * 30;
        rainPos[i * 3 + 1] = Math.random() * 13;
        rainPos[i * 3 + 2] = (Math.random() - 0.5) * 26;
      }
      const rGeo = new THREE.BufferGeometry();
      rGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
      rain = new THREE.Points(
        rGeo,
        new THREE.PointsMaterial({
          color: 0xcfe4ff, size: 0.055, transparent: true, opacity: 0.32, depthWrite: false,
        }),
      );
      scene.add(rain);
    }

    // 招式特效環（調查金圈／安撫青波）
    const fxRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), ringMat(0xffd23c, 0));
    fxRing.rotation.x = -Math.PI / 2;
    fxRing.position.y = 0.07;
    fxRing.renderOrder = 5;
    scene.add(fxRing);

    const resize = () => {
      const w = mount.clientWidth || 1;
      const h = mount.clientHeight || 1;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    const clock = new THREE.Clock();
    let raf = 0;
    let spiritScale = 1.24;
    let spiritFade = 1;
    const camTarget = new THREE.Vector3();
    const camPos = new THREE.Vector3(0, 6.4, 11);
    // 戰鬥場景實物碰撞盒：竹棚圍板／電車站玻璃同長櫈／街燈柱。
    // 快速走位預設位（竹棚 -5.2,0.8／電車 5.4,0.6）要喺盒外，唔好改到重疊。
    const OBSTACLES = [
      { minX: -4.05, maxX: -3.65, minZ: -0.9, maxZ: 2.5, h: 3.2 }, // 竹棚圍板
      { minX: 6.35, maxX: 6.75, minZ: -1.05, maxZ: 2.25, h: 2.6 }, // 電車站玻璃
      { minX: 5.95, maxX: 6.45, minZ: -0.75, maxZ: 1.95, h: 0.9 }, // 電車站長櫈
      { minX: -8.05, maxX: -7.55, minZ: -4.85, maxZ: -4.35, h: 4.2 }, // 街燈柱
      { minX: 7.65, maxX: 8.15, minZ: 4.35, maxZ: 4.85, h: 4.2 },
      { minX: -8.05, maxX: -7.55, minZ: 4.95, maxZ: 5.45, h: 4.2 },
    ];
    // 鏡頭障礙盒：同走位碰撞同一批實物，頂高俾鏡頭越得過長櫈、
    // 唔穿竹棚圍板同電車站玻璃（之前戰鬥鏡頭淨夾邊界，會穿入去）。
    const CAMERA_BOXES: CameraBox[] = OBSTACLES.map((o) => ({
      minX: o.minX, maxX: o.maxX, minZ: o.minZ, maxZ: o.maxZ,
      yMin: -1, yMax: o.h, radius: 0.38, pushMode: "xz",
    }));
    camera.position.copy(camPos);

    const animate = () => {
      raf = requestAnimationFrame(animate);
      try {
        const dt = clampDelta(clock.getDelta()); // delta-time 封頂，卡頓／切後台唔跳步
        const t = clock.elapsedTime;
        const p = st.props;

        // 快速走位指令
        if (p.moveCmd && p.moveCmd.nonce !== st.lastMoveNonce) {
          st.lastMoveNonce = p.moveCmd.nonce;
          st.moveTarget = new THREE.Vector3(p.moveCmd.x, 0, p.moveCmd.z);
        }
        if (p.fx && p.fx.nonce !== st.lastFxNonce) {
          st.lastFxNonce = p.fx.nonce;
          st.fxKind = p.fx.kind;
          st.fxStart = t;
        }
        const fxAge = t - st.fxStart;
        const fxOn = fxAge < 0.55;

        // ---- 走位輸入 ----
        const input = new THREE.Vector2(st.joy.x, st.joy.y);
        if (st.keys.has("a") || st.keys.has("arrowleft")) input.x -= 1;
        if (st.keys.has("d") || st.keys.has("arrowright")) input.x += 1;
        if (st.keys.has("w") || st.keys.has("arrowup")) input.y -= 1;
        if (st.keys.has("s") || st.keys.has("arrowdown")) input.y += 1;
        if (input.lengthSq() > 1) input.normalize();
        const speed = 4.6;
        let moving = false;
        // 滑步碰撞見 OBSTACLES（場景實物，唔行得穿）
        const slideMove = (dx: number, dz: number) => {
          const steps = substepCount(Math.hypot(dx, dz));
          const r = 0.42;
          for (let i = 0; i < steps; i++) {
            // 只喺該軸真係有位移、而且由盒外跨入盒內嗰陣先夾止該軸；
            // 單軸移動（dx=0／dz=0）唔郁另一軸，已經喺擴張範圍入面
            // （例如俾怨靈推入嚟）就俾佢行返出嚟，唔強制推去另一側瞬移。
            if (dx !== 0) {
              let nx = st.catPos.x + dx / steps;
              for (const o of OBSTACLES) {
                const wasOutside = st.catPos.x <= o.minX - r || st.catPos.x >= o.maxX + r;
                if (
                  wasOutside &&
                  nx > o.minX - r && nx < o.maxX + r &&
                  st.catPos.z > o.minZ - r && st.catPos.z < o.maxZ + r
                ) {
                  nx = dx > 0 ? o.minX - r : o.maxX + r;
                }
              }
              st.catPos.x = nx;
            }
            if (dz !== 0) {
              let nz = st.catPos.z + dz / steps;
              for (const o of OBSTACLES) {
                const wasOutside = st.catPos.z <= o.minZ - r || st.catPos.z >= o.maxZ + r;
                if (
                  wasOutside &&
                  st.catPos.x > o.minX - r && st.catPos.x < o.maxX + r &&
                  nz > o.minZ - r && nz < o.maxZ + r
                ) {
                  nz = dz > 0 ? o.minZ - r : o.maxZ + r;
                }
              }
              st.catPos.z = nz;
            }
          }
        };
        // 走位閃避（移動閃避）：蓄力期間撳閃避，黑貓向移動方向
        // 翻滾衝刺入掩體／拉遠；定格揀招期間閃避係出招，唔喺度處理。
        if (st.dashCd > 0) st.dashCd -= dt;
        if (st.dashQueued) {
          st.dashQueued = false;
          if (!p.over && !p.frozen && st.dashT <= 0 && st.dashCd <= 0) {
            st.dashT = 0.28;
            st.dashCd = 1.1;
            const away = Math.atan2(st.catPos.x - SPIRIT_HOME.x, st.catPos.z - SPIRIT_HOME.z);
            st.dashDir = dodgeDirection(input.x, input.y, -st.yawOff, away);
            st.moveTarget = null;
          }
        }
        if (st.dashT > 0 && !p.over) {
          st.dashT -= dt;
          const prog = 1 - Math.max(0, st.dashT) / 0.28;
          const dd = 11.5 * (1 - prog * 0.5) * dt;
          slideMove(st.dashDir.x * dd, st.dashDir.z * dd);
          moving = true;
        } else if (!p.over && !p.frozen && input.lengthSq() > 0.01) {
          st.moveTarget = null;
          // 搖桿方向跟鏡頭 yaw：上 = 向怨靈方向
          const yaw = st.yawOff;
          const sin = Math.sin(yaw);
          const cos = Math.cos(yaw);
          const dx = input.x * cos - input.y * sin;
          const dz = input.y * cos + input.x * sin;
          slideMove(dx * speed * dt, dz * speed * dt);
          moving = true;
        } else if (st.moveTarget && !p.over && !p.frozen) {
          const to = st.moveTarget.clone().sub(st.catPos);
          to.y = 0;
          const d = to.length();
          if (d < 0.08) st.moveTarget = null;
          else {
            to.normalize().multiplyScalar(Math.min(d, speed * 1.35 * dt));
            slideMove(to.x, to.z);
            moving = true;
          }
        }
        st.catPos.x = THREE.MathUtils.clamp(st.catPos.x, BOUNDS.minX, BOUNDS.maxX);
        st.catPos.z = THREE.MathUtils.clamp(st.catPos.z, BOUNDS.minZ, BOUNDS.maxZ);
        // 唔好行入怨靈身體
        const spiritX = SPIRIT_HOME.x + Math.sin(t * (p.phase2 ? 0.85 : 0.5)) * 0.7;
        const spiritZ = SPIRIT_HOME.z + Math.cos(t * 0.37) * 0.25;
        const away = new THREE.Vector2(st.catPos.x - spiritX, st.catPos.z - spiritZ);
        if (away.length() < 1.15) {
          away.setLength(1.15);
          st.catPos.x = spiritX + away.x;
          st.catPos.z = spiritZ + away.y;
        }

        // ---- 站位判定 ----
        const dist = Math.hypot(st.catPos.x - spiritX, st.catPos.z - spiritZ);
        const band: BattleBand = dist < NEAR_R ? "near" : dist < MID_R ? "mid" : "far";
        const inScaffold = st.catPos.x < -3.95 && st.catPos.x > -6.7 && st.catPos.z > -0.75 && st.catPos.z < 2.35;
        const inShelter = st.catPos.x > 4.35 && st.catPos.x < 6.7 && st.catPos.z > -1.05 && st.catPos.z < 2.25;
        const cover: BattleCover = inScaffold ? "scaffold" : inShelter && p.tramTurn ? "tram" : "none";
        const zoneKey = `${band}|${cover}|${Math.round(dist * 2)}`;
        if (zoneKey !== st.zoneKey) {
          st.zoneKey = zoneKey;
          p.onZone({ band, cover, dist });
        }
        (scaffoldZone.material as THREE.MeshBasicMaterial).opacity = cover === "scaffold" ? 0.42 : 0.16;
        (tramZone.material as THREE.MeshBasicMaterial).opacity = cover === "tram" ? 0.45 : p.tramTurn ? 0.26 : 0.09;
        (tramZone.material as THREE.MeshBasicMaterial).color.setHex(p.tramTurn ? 0x00d5e8 : 0x35506e);

        // ---- 黑貓動畫 ----
        const toSpirit = Math.atan2(spiritX - st.catPos.x, spiritZ - st.catPos.z);
        let lunge = 0;
        let dashSide = 0;
        if (fxOn && st.fxKind === "attack") lunge = Math.sin((fxAge / 0.55) * Math.PI) * 1.15;
        if (fxOn && st.fxKind === "dodge") dashSide = Math.sin((fxAge / 0.55) * Math.PI) * 1.5;
        const lungeX = Math.sin(toSpirit) * lunge + Math.cos(toSpirit) * dashSide;
        const lungeZ = Math.cos(toSpirit) * lunge - Math.sin(toSpirit) * dashSide;
        const bob = moving ? Math.abs(Math.sin(t * 11)) * 0.09 : Math.sin(t * 2.2) * 0.025;
        let hopY = 0;
        if (st.hopT > 0) {
          st.hopT -= dt;
          hopY = Math.sin((1 - Math.max(0, st.hopT) / 0.45) * Math.PI) * 0.55;
        }
        cat.position.set(st.catPos.x + lungeX, bob + hopY, st.catPos.z + lungeZ);
        catShadow.scale.set(1.25 - hopY * 0.5, 0.85 - hopY * 0.34, 1);
        // 面向平滑轉：行緊望移動方向，停低望返怨靈，唔一格跳去新方向。
        {
          const targetFacing = moving && input.lengthSq() > 0.01
            ? Math.atan2(input.x, -input.y) + Math.PI
            : toSpirit;
          let diff = targetFacing - cat.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          cat.rotation.y += diff * Math.min(1, dt * 10);
        }
        if (moving) legs.forEach((leg, i) => { leg.rotation.x = Math.sin(t * 11 + (i % 2) * Math.PI) * 0.55; });
        else legs.forEach((leg) => { leg.rotation.x *= 0.8; });
        tailPivot.rotation.z = Math.sin(t * (moving ? 6 : 2.6)) * 0.28;
        catRing.position.set(st.catPos.x, 0.055, st.catPos.z);
        catRing.scale.setScalar(st.dashT > 0 ? 1.45 : 1);
        (catRing.material as THREE.MeshBasicMaterial).color.setHex(
          cover !== "none" ? 0x2ee6a8 : band === "near" ? 0xff5577 : band === "mid" ? 0xffd23c : 0x7dd8ff,
        );
        catShadow.position.set(cat.position.x, 0.035, cat.position.z);
        catLight.position.set(cat.position.x, 2.9, cat.position.z + 2.3); // 喺黑貓後上方遠少少打暖金輪廓

        // ---- 怨靈動畫 ----
        const targetScale = p.phase2 ? 1.55 : 1.24;
        spiritScale += (targetScale - spiritScale) * Math.min(1, dt * 3);
        const fadeTarget = p.over === "truth" || p.over === "hard" ? 0 : 1;
        spiritFade += (fadeTarget - spiritFade) * Math.min(1, dt * 1.6);
        spirit.visible = spiritFade > 0.03;
        const burstCharge = p.intent === "burst" && !p.over ? 1 + Math.sin(t * 9) * 0.05 + 0.1 : 1;
        const hitShake = fxOn && (st.fxKind === "attack" || st.fxKind === "clue-skill" || st.fxKind === "class-solution")
          ? Math.sin(fxAge * 46) * 0.09 * (1 - fxAge / 0.55)
          : 0;
        spirit.position.set(
          spiritX + hitShake,
          0.32 + Math.sin(t * 1.7) * 0.16 - (1 - spiritFade) * 0.6,
          spiritZ,
        );
        spirit.rotation.y = Math.atan2(st.catPos.x - spiritX, st.catPos.z - spiritZ);
        spirit.scale.setScalar(spiritScale * burstCharge * (0.6 + spiritFade * 0.4));
        spiritMat.opacity = 0.74 * spiritFade;
        spiritMat.emissiveIntensity = (p.phase2 ? 0.85 : 0.55) + (p.intent === "burst" && !p.over ? Math.sin(t * 9) * 0.3 + 0.3 : 0);
        particles.rotation.y = t * (p.phase2 ? 1.5 : 0.8);
        spiritSparkles.rotation.y = -t * (p.phase2 ? 1.1 : 0.6);
        spiritSparkles.position.y = Math.sin(t * 3.1) * 0.14;
        (spiritSprite.material as THREE.SpriteMaterial).opacity = spiritFade;
        catSparkles.rotation.y = t * 1.4;
        catSparkles.position.y = Math.sin(t * 2.6) * 0.08;
        // 3D 黑貓 Q 彈 squash（基準縮放 1.42）：移動步頻壓彈、企定呼吸
        const squash = moving ? 1 + Math.sin(t * 11) * 0.04 : 1 + Math.sin(t * 2.2) * 0.014;
        cat.scale.set(1.42 / Math.sqrt(squash), 1.42 * squash, 1.42 / Math.sqrt(squash));
        particles.position.y = Math.sin(t * 2.4) * 0.12;
        spiritLight.position.set(spiritX, 2.4, spiritZ + 0.8);
        spiritLight.intensity = 26 * spiritFade * (p.intent === "burst" && !p.over ? 1.5 : 1);
        (scene.fog as THREE.FogExp2).density =
          p.intent === "veil" && !p.over ? (isPlatform ? 0.028 : 0.04) : isPlatform ? 0.011 : 0.02;

        // 距離圈跟怨靈
        for (const ring of [nearRing, midRing, nearFill]) ring.position.set(spiritX, ring.position.y, spiritZ);
        (nearRing.material as THREE.MeshBasicMaterial).opacity = band === "near" ? 1 : 0.55;
        (midRing.material as THREE.MeshBasicMaterial).opacity = band === "mid" ? 0.95 : 0.45;
        nearLabel.position.set(spiritX + NEAR_R * 0.72, 0.55, spiritZ + NEAR_R * 0.72);
        midLabel.position.set(spiritX - MID_R * 0.72, 0.55, spiritZ + MID_R * 0.72);
        // 蓄力爆發預告圈擴散
        if (p.intent === "burst" && !p.over) {
          const cycle = (t % 1.15) / 1.15;
          burstRing.visible = true;
          burstRing.position.set(spiritX, 0.06, spiritZ);
          burstRing.scale.setScalar(0.6 + cycle * (NEAR_R + 0.6));
          (burstRing.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - cycle);
        } else burstRing.visible = false;

        // 招式特效環
        if (fxOn && (st.fxKind === "investigate" || st.fxKind === "soothe" || st.fxKind === "special" || st.fxKind === "night-rule")) {
          const fromSpirit = st.fxKind === "investigate";
          fxRing.visible = true;
          fxRing.position.set(fromSpirit ? spiritX : cat.position.x, 0.07, fromSpirit ? spiritZ : cat.position.z);
          fxRing.scale.setScalar(0.5 + (fxAge / 0.55) * 3.4);
          const m = fxRing.material as THREE.MeshBasicMaterial;
          m.color.setHex(st.fxKind === "soothe" ? 0x3ec98f : 0xf2b83c);
          m.opacity = 0.9 * (1 - fxAge / 0.55);
        } else fxRing.visible = false;

        // 月台廣告燈箱逐塊熄燈（收舖次序）：每 2.5 秒暗一塊，
        // 同本案夜間規律「廣告燈箱逐塊熄」對應，唔使讀字都睇到次序。
        if (platformAdMats.length) {
          const dimIdx = Math.floor(t / 2.5) % platformAdMats.length;
          platformAdMats.forEach((m, i) => {
            const target = i === dimIdx ? 0.22 : 0.95;
            m.opacity += (target - m.opacity) * Math.min(1, dt * 3);
          });
        }

        // ---- 電車：到站回合停喺掩體旁邊做掩體，否則喺霧入面等 ----
        const tramTargetZ = p.tramTurn && !p.over ? 0.6 : -17;
        tram.position.z += (tramTargetZ - tram.position.z) * Math.min(1, dt * (p.tramTurn ? 1.5 : 0.7));
        tram.position.y = Math.sin(t * 2.1) * 0.03;
        tram.visible = tram.position.z > -16.5;

        // 雨
        if (rain && rainPos) {
          for (let i = 0; i < rainPos.length; i += 3) {
            rainPos[i + 1] = (rainPos[i + 1] ?? 0) - dt * 9.5;
            if ((rainPos[i + 1] ?? 0) < 0) rainPos[i + 1] = 13;
          }
          rain.geometry.attributes.position!.needsUpdate = true;
        }

        // ---- 鏡頭跟隨黑貓，望向黑貓同怨靈之間 ----
        if (st.recenter) {
          st.yawOff *= Math.max(0, 1 - dt * 6);
          if (Math.abs(st.yawOff) < 0.01) { st.yawOff = 0; st.recenter = false; }
        }
        const midX = (st.catPos.x + spiritX) / 2;
        const midZ = (st.catPos.z + spiritZ) / 2;
        const camDist = THREE.MathUtils.clamp(5.4 + dist * 0.5, 6.6, 10.2);
        const desired = new THREE.Vector3(
          st.catPos.x + Math.sin(st.yawOff) * camDist * 0.82,
          3.7 + dist * 0.2,
          st.catPos.z + Math.cos(st.yawOff) * camDist * 0.82,
        );
        // 鏡頭防穿牆（統一鏡頭碰撞）：由黑貓頭部向理想位射線截停
        // 喺竹棚／電車站／燈柱前面，再夾建築內側邊界；平滑途中
        // 入咗障礙盒就推返出嚟，唔入樓入面變黑平面。
        const headPos = new THREE.Vector3(st.catPos.x, 1.25, st.catPos.z);
        const resolved = resolveCameraPosition(headPos, desired, CAMERA_BOXES, {
          radius: 0.38,
          minDistance: 1.6,
          bounds: { minX: -9.6, maxX: 9.6, minY: 1.6, maxY: 8.5, minZ: -8.2, maxZ: 10.6 },
        });
        desired.set(resolved.position.x, resolved.position.y, resolved.position.z);
        camPos.lerp(desired, Math.min(1, dt * 3.2));
        const pushed = pushPointOutOfCameraBoxes(camPos, CAMERA_BOXES, { radius: 0.38 });
        camPos.set(
          THREE.MathUtils.clamp(pushed.x, -9.8, 9.8),
          THREE.MathUtils.clamp(pushed.y, 1.4, 8.7),
          THREE.MathUtils.clamp(pushed.z, -8.4, 10.8),
        );
        camera.position.copy(camPos);
        camTarget.lerp(new THREE.Vector3(midX, 1.25, midZ), Math.min(1, dt * 4));
        camera.lookAt(camTarget);
        // 炸毛預警動畫：爆發意圖時毛豎起兼脈衝，尾巴高速搖
        const furOn = p.intent === "burst" && !p.over;
        fur.visible = furOn;
        if (furOn) {
          const fs = 1 + Math.sin(t * 14) * 0.12;
          fur.scale.set(fs, 1 + Math.sin(t * 14) * 0.2, fs);
          tailPivot.rotation.z = Math.sin(t * 16) * 0.5;
        }
        // 遮擋半透明：招牌／燈柱喺鏡頭同黑貓之間就淡出
        for (const oc of battleOccluders) {
          const toCat = cat.position.clone().sub(camera.position);
          const toOc = oc.pos.clone().sub(camera.position);
          const proj = toCat.lengthSq() > 0 ? toOc.dot(toCat) / toCat.lengthSq() : 0;
          let target = 1;
          if (proj > 0.05 && proj < 0.98) {
            const closest = camera.position.clone().add(toCat.multiplyScalar(proj));
            if (closest.distanceTo(oc.pos) < oc.r) target = 0.18;
          }
          for (const m of oc.mats) {
            const mm = m as THREE.MeshBasicMaterial;
            mm.opacity += (target - mm.opacity) * Math.min(1, dt * 10);
          }
        }

        renderer.render(scene, camera);
      } catch {
        /* 單幀出錯唔好成個戰鬥冧 */
      }
    };
    animate();

    // 鍵盤走位
    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (down && k === " ") { e.preventDefault(); st.hopT = 0.45; }
      if (down && k === "j" && !e.repeat) st.props.onQuickAction?.("attack");
      if (down && k === "k" && !e.repeat) {
        if (st.props.quickEnabled) st.props.onQuickAction?.("dodge");
        else st.dashQueued = true; // 蓄力期間 K = 走位閃避
      }
      if (down && k === "l" && !e.repeat) st.props.onQuickAction?.("skill");
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d"].includes(k)) {
        if (k.startsWith("arrow")) e.preventDefault();
        if (down) st.keys.add(k);
        else st.keys.delete(k);
      }
    };
    const kd = onKey(true);
    const ku = onKey(false);
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    // 失焦／切後台清全部輸入：鍵盤、搖桿、指標、快速走位目標。
    // 唔清嘅話 keyup／pointerup 喺其他 app 放手會收唔到，
    // 返嚟黑貓會自己一直行（stuck key / stuck joystick）。
    const clearInput = () => {
      st.keys.clear();
      st.joy = { x: 0, y: 0 };
      st.moveTarget = null;
      st.dashQueued = false;
      movePointer.current = null;
      camPointer.current = null;
      if (knobRef.current) knobRef.current.style.transform = "translate(0px, 0px)";
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") clearInput();
    };
    window.addEventListener("blur", clearInput);
    document.addEventListener("visibilitychange", onVis);

    // 左半拖曳走位、右半拖曳轉鏡頭喺 root 層處理

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", clearInput);
      document.removeEventListener("visibilitychange", onVis);
      // 資源釋放（v0.9.2）：一次性資源全放，共用貼圖保留俾下一場
      disposeSceneResources(scene);
      scene.clear();
      nightEnv?.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
    // 場景只起一次；props 經 stateRef 讀最新值
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 操作（直版單手）：左半拖曳走位（浮動搖桿）、右半拖曳轉鏡頭、右下圓掣出招。
  function rootPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("button")) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (x < rect.width / 2 && !movePointer.current) {
      movePointer.current = { id: e.pointerId, ox: e.clientX, oy: e.clientY };
      if (joyBaseRef.current) {
        joyBaseRef.current.style.left = `${x - 48}px`;
        joyBaseRef.current.style.top = `${y - 48}px`;
        joyBaseRef.current.style.bottom = "auto";
        joyBaseRef.current.style.opacity = props.frozen ? "0.4" : "1";
      }
      if (knobRef.current) knobRef.current.style.transform = "translate(0px, 0px)";
    } else if (!camPointer.current) {
      camPointer.current = { id: e.pointerId, x: e.clientX };
    }
  }
  function rootPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const mp = movePointer.current;
    if (mp && mp.id === e.pointerId) {
      let dx = (e.clientX - mp.ox) / 42;
      let dy = (e.clientY - mp.oy) / 42;
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      stateRef.current.joy = { x: dx, y: dy };
      if (knobRef.current) knobRef.current.style.transform = `translate(${dx * 28}px, ${dy * 28}px)`;
      return;
    }
    const cp = camPointer.current;
    if (cp && cp.id === e.pointerId) {
      stateRef.current.yawOff = Math.max(
        -1.05,
        Math.min(1.05, stateRef.current.yawOff - (e.clientX - cp.x) * 0.005),
      );
      camPointer.current = { id: e.pointerId, x: e.clientX };
    }
  }
  function rootPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (movePointer.current?.id === e.pointerId) {
      movePointer.current = null;
      stateRef.current.joy = { x: 0, y: 0 };
      if (knobRef.current) knobRef.current.style.transform = "translate(0px, 0px)";
      if (joyBaseRef.current) {
        joyBaseRef.current.style.left = "12px";
        joyBaseRef.current.style.top = "auto";
        joyBaseRef.current.style.bottom = "12px";
        joyBaseRef.current.style.opacity = props.frozen ? "0.35" : "0.55";
      }
    }
    if (camPointer.current?.id === e.pointerId) camPointer.current = null;
  }
  const lastQuickRef = useRef<{ kind: string; at: number }>({ kind: "", at: 0 });
  function pressQuick(kind: "attack" | "dodge" | "skill") {
    // pointerdown + click 後備防雙觸發（同街道圓掣同一套）
    const now = performance.now();
    if (lastQuickRef.current.kind === kind && now - lastQuickRef.current.at < 350) return;
    lastQuickRef.current = { kind, at: now };
    if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(12);
    // 閃避掣兩用：定格揀招 = 閃避出招（無敵幀）；蓄力走位期間 =
    // 向移動方向翻滾衝刺，唔使等定格先避得開蓄力爆發。
    if (kind === "dodge" && !props.quickEnabled) {
      stateRef.current.dashQueued = true;
      return;
    }
    props.onQuickAction?.(kind);
  }

  return (
    <div
      className="absolute inset-0 isolate touch-none select-none"
      onPointerDown={rootPointerDown}
      onPointerMove={rootPointerMove}
      onPointerUp={rootPointerUp}
      onPointerCancel={rootPointerUp}
    >
      <div ref={mountRef} className="absolute inset-0 layer-canvas" aria-hidden />
      {/* 左半浮動搖桿視覺：蓄力期間走位，定格揀招期間凍結 */}
      <div
        ref={joyBaseRef}
        aria-hidden
        className="joy-base pointer-events-none absolute layer-controls flex h-20 w-20 items-center justify-center"
        style={{ left: 10, bottom: 10, opacity: props.frozen ? 0.3 : 0.45 }}
      >
        <span className="absolute text-[10px] font-black tracking-widest text-[#4a2c1a]" style={{ top: 6 }}>
          {props.frozen ? "定格" : "走位"}
        </span>
        <div ref={knobRef} className="joy-knob flex h-10 w-10 items-center justify-center text-sm">
          爪
        </div>
      </div>
      <button
        type="button"
        aria-label="視角回正"
        className="action-btn absolute left-2 top-16 layer-controls"
        style={{ height: 38, width: 38, opacity: 0.82 }}
        onClick={() => { stateRef.current.recenter = true; }}
      >
        <span aria-hidden className="text-base leading-none">◎</span>
        <span className="text-[9px] leading-tight">回正</span>
      </button>
      {/* 右下圓形操作掣：攻擊／跳躍／閃避／技能，定格先出到招（跳躍隨時得） */}
      <div className="absolute bottom-2 right-2 layer-controls" role="group" aria-label="戰鬥動作掣">
        <button
          type="button"
          aria-label={props.quickEnabled ? "爪擊快捷掣（同下面攻擊同一招）" : "爪擊快捷掣（等行動條滿定格先出到招）"}
          disabled={!props.quickEnabled}
          onPointerDown={(e) => { e.preventDefault(); pressQuick("attack"); }}
          onClick={() => pressQuick("attack")}
          className="action-btn action-attack absolute bottom-0 right-0"
          style={{ height: 58, width: 58, opacity: 0.88 }}
        >
          <span aria-hidden className="text-xl leading-none">爪</span>
          <span className="text-[11px] leading-tight">爪擊</span>
        </button>
        <button
          type="button"
          aria-label="跳躍小跳走位"
          onPointerDown={(e) => {
            e.preventDefault();
            stateRef.current.hopT = 0.45;
            if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(10);
          }}
          className="action-btn action-jump absolute bottom-0 right-[4.2rem]"
          style={{ height: 46, width: 46, opacity: 0.85 }}
        >
          <span aria-hidden className="text-lg leading-none">↑</span>
          <span className="text-[10px] leading-tight">跳躍</span>
        </button>
        <button
          type="button"
          aria-label={props.quickEnabled ? "閃避出招（無敵幀）" : "走位閃避：向移動方向翻滾衝刺入掩體或者拉遠"}
          onPointerDown={(e) => { e.preventDefault(); pressQuick("dodge"); }}
          onClick={() => pressQuick("dodge")}
          className="action-btn action-dodge absolute bottom-[4.1rem] right-[3.8rem]"
          style={{ height: 46, width: 46, opacity: 0.85 }}
        >
          <span aria-hidden className="text-lg leading-none">↷</span>
          <span className="text-[10px] leading-tight">閃避</span>
        </button>
        <button
          type="button"
          aria-label={props.quickEnabled ? "專屬技能快捷掣（同下面專屬技同一招）" : "專屬技能快捷掣（等行動條滿定格先出到招）"}
          disabled={!props.quickEnabled}
          onPointerDown={(e) => { e.preventDefault(); pressQuick("skill"); }}
          onClick={() => pressQuick("skill")}
          className="action-btn action-skill absolute bottom-[4rem] right-0"
          style={{ height: 50, width: 50, opacity: 0.85 }}
        >
          <span aria-hidden className="text-lg leading-none">✦</span>
          <span className="text-[10px] leading-tight">技能</span>
        </button>
      </div>
    </div>
  );
}
