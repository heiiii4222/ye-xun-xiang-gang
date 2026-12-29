// ============================================================
// 夜巡香港 — 新區「海邊夜話」3D 場景（v0.14.0 方向 A）
// ============================================================
// 更樓以北 z 114–178：潮汐門霧簾、木板海濱長廊、東邊海面
// 小艇、向東伸出嘅小艇碼頭、西邊低矮海邊店舖、北端燈塔
// 旋轉光束同潮鐘。幾何同舊街同一套規矩：碰撞盒、鏡頭遮擋
// 淡出、animated 即時切換；成組按玩家位置分區顯示（玩家
// 行到橫巷先畫新區，舊街唔使俾新區 draw call 拖慢）。
// 閘門碰撞盒係動態：更樓燈未著封路，著咗即時放行，
// World3D 嘅 syncGateColliders 負責改高度同清導航快取。
// ============================================================

import * as THREE from "three";
import { SEASIDE_ZONE } from "./seaside";
import { TIDE_MARKS, type TidePhase } from "./tide";

export interface SceneAABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  yMin?: number;
  h?: number;
}

export interface SeasideSceneDeps {
  scene: THREE.Scene;
  colliders: SceneAABB[];
  camBlockers: {
    minX: number; maxX: number; minZ: number; maxZ: number;
    yMin: number; yMax: number;
  }[];
  animated: { obj: THREE.Object3D; fn: (t: number, dt: number) => void }[];
  registerOccluder: (
    obj: THREE.Object3D, x: number, y: number, z: number,
    r?: number, follow?: boolean,
    box?: { minX: number; maxX: number; minZ: number; maxZ: number; yMin: number; yMax: number },
  ) => void;
  glowSprite: (color: string, scale: number) => THREE.Sprite;
  neonTex: (text: string, color: string, vertical: boolean) => THREE.Texture;
  canvasTex: (
    w: number, h: number,
    draw: (g: CanvasRenderingContext2D) => void,
  ) => THREE.CanvasTexture;
  reflectionStreak: (
    color: string, w: number, len: number, opacity?: number,
  ) => THREE.Mesh;
  /** 更樓燈著未（同夜市開檔同一狀態） */
  isOpen: () => boolean;
  /** 而家潮汐階段（v0.17.0 潮汐岔路：海面高度／潮痕光跟住變） */
  tidePhase: () => TidePhase;
  playerZ: () => number;
  /** 動態閘門碰撞盒登記處（World3D 開關時改 h） */
  gateColliders: SceneAABB[];
}

export function buildSeasideScene(deps: SeasideSceneDeps): THREE.Group {
  const {
    scene, colliders, camBlockers, animated, registerOccluder,
    glowSprite, neonTex, canvasTex, reflectionStreak,
    isOpen, tidePhase, playerZ, gateColliders,
  } = deps;
  const group = new THREE.Group();
  scene.add(group);

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7a5a40, roughness: 0.9 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.92 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xfff3d6, roughness: 0.85 });
  const brownEdgeMat = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.9 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x8a6a52, roughness: 0.8 });

  const box = (
    w: number, h: number, d: number,
    mat: THREE.Material, x: number, y: number, z: number,
    parent: THREE.Object3D = group,
  ) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const sign = (
    text: string, color: string, w: number, h: number,
    x: number, y: number, z: number, ry = 0,
  ) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        map: neonTex(text, color, false), side: THREE.DoubleSide,
      }),
    );
    m.position.set(x, y, z);
    m.rotation.y = ry;
    group.add(m);
    return m;
  };
  const collide = (
    minX: number, maxX: number, minZ: number, maxZ: number, h: number,
  ) => {
    colliders.push({ minX, maxX, minZ, maxZ, h });
  };

  // ---------- diorama 底座延伸 + 木板長廊 ----------
  {
    const slabSide = new THREE.MeshStandardMaterial({ color: 0x6b4a3a, roughness: 0.9 });
    const slabTop = new THREE.MeshStandardMaterial({ color: 0x1e3a5e, roughness: 0.95 });
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(48, 1.7, 74),
      [slabSide, slabSide, slabTop, slabSide, slabSide, slabSide],
    );
    slab.position.set(5, -0.9, 146);
    group.add(slab);
    for (const tx of [-19, 29]) box(0.35, 0.22, 74, creamMat, tx, -0.02, 146);
    box(48, 0.22, 0.35, creamMat, 5, -0.02, 183);
  }
  {
    // 木板紋：橫紋木條 + 啡縫，行緊有速度感，唔同舊街石磚撞樣
    const deckTex = canvasTex(256, 256, (g) => {
      g.fillStyle = "#8a684a";
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 8; i++) {
        g.fillStyle = i % 2 ? "#93714f" : "#81603f";
        g.fillRect(0, i * 32, 256, 32);
        g.fillStyle = "rgba(74,44,26,0.75)";
        g.fillRect(0, i * 32, 256, 4);
        g.fillRect((i * 97) % 256, i * 32, 4, 32);
      }
      for (let i = 0; i < 500; i++) {
        g.fillStyle = "rgba(255,246,227,0.05)";
        g.fillRect((i * 53) % 256, (i * 91) % 256, 6, 2);
      }
    });
    deckTex.wrapS = deckTex.wrapT = THREE.RepeatWrapping;
    deckTex.repeat.set(3, 18);
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(22.4, 0.24, 66),
      new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.82 }),
    );
    deck.position.set(0, 0.12, 146);
    group.add(deck);
    // 長廊兩邊奶油邊線，夜晚都分得出可行範圍
    for (const ex of [-11.05, 11.05]) {
      box(0.18, 0.1, 66, new THREE.MeshBasicMaterial({ color: 0xffe9a3 }), ex, 0.27, 146);
    }
  }

  // ---------- 海面 + 月光倒影 + 波紋 + 小艇 ----------
  const waveMats: THREE.MeshBasicMaterial[] = [];
  {
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(38, 78),
      new THREE.MeshStandardMaterial({
        color: 0x14365e, roughness: 0.16, metalness: 0.42,
      }),
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(30, 0.03, 148);
    group.add(sea);
    // 潮汐岔路（v0.17.0）：海面跟潮汐升降——漲潮升到浸住礁石
    // 踏石（行慢唔封路），退潮跌返露出低路。平滑過渡唔跳變。
    animated.push({
      obj: sea,
      fn: (_t, dt) => {
        const phase = tidePhase();
        const target = phase === "high" || phase === "rising" ? 0.52 : 0.03;
        sea.position.y += (target - sea.position.y) * Math.min(1, dt * 0.55);
      },
    });
    const moonStreak = reflectionStreak("#ffe9b8", 5.5, 62, 0.3);
    moonStreak.position.set(24, 0.07, 148);
    group.add(moonStreak);
    const lampStreak = reflectionStreak("#2ec4d8", 3.2, 48, 0.2);
    lampStreak.position.set(15.5, 0.07, 146);
    group.add(lampStreak);
    // 波紋：短光痕逐粒呼吸，唔用 shader 都睇到海喺度郁
    for (let i = 0; i < 26; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 ? 0x7fd8e8 : 0xffe9b8,
        transparent: true, opacity: 0.25, depthWrite: false,
      });
      waveMats.push(mat);
      const wave = new THREE.Mesh(new THREE.PlaneGeometry(1.6 + (i % 4) * 0.5, 0.14), mat);
      wave.rotation.x = -Math.PI / 2;
      const wx = 14 + ((i * 37) % 30);
      const wz = 116 + ((i * 53) % 62);
      wave.position.set(wx, 0.08, wz);
      group.add(wave);
      const ph = i * 1.37;
      animated.push({
        obj: wave,
        fn: (t) => {
          mat.opacity = 0.14 + (Math.sin(t * 1.6 + ph) * 0.5 + 0.5) * 0.3;
          wave.position.x = wx + Math.sin(t * 0.5 + ph) * 0.7;
        },
      });
    }
    // 三艘低多邊形小艇：艇身、桅杆、帆、暖燈，輕輕浮沉搖擺
    const boatDefs: [number, number, number, number][] = [
      [26, 132, 0xf2506e, 0.4],
      [31, 152, 0x2ec4d8, -0.3],
      [24, 168, 0xf2b83c, 0.9],
    ];
    for (const [bx, bz, hullColor, ry] of boatDefs) {
      const boat = new THREE.Group();
      const hull = new THREE.Mesh(
        new THREE.BoxGeometry(1.7, 0.75, 4.4),
        new THREE.MeshStandardMaterial({ color: hullColor, roughness: 0.8, flatShading: true }),
      );
      hull.position.y = 0.42;
      boat.add(hull);
      const bow = new THREE.Mesh(
        new THREE.ConeGeometry(0.85, 1.5, 4),
        hull.material,
      );
      bow.rotation.x = Math.PI / 2;
      bow.rotation.y = Math.PI / 4;
      bow.scale.y = 1;
      bow.position.set(0, 0.42, 2.85);
      boat.add(bow);
      const cabin = box(1.25, 0.8, 1.5, creamMat, 0, 1.05, -0.7, boat);
      cabin.castShadow = false;
      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.08, 3.6, 7), darkWoodMat,
      );
      mast.position.set(0, 2.4, 0.7);
      boat.add(mast);
      const sail = new THREE.Mesh(
        new THREE.PlaneGeometry(1.7, 2.5),
        new THREE.MeshStandardMaterial({
          color: 0xfff6e3, roughness: 0.9, side: THREE.DoubleSide,
        }),
      );
      sail.position.set(0.45, 2.55, 0.72);
      sail.rotation.y = 0.5;
      boat.add(sail);
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.17, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xffe9b8 }),
      );
      lamp.position.set(0, 1.65, -1.9);
      boat.add(lamp);
      const glow = glowSprite("#ffb84d", 3.4);
      glow.position.copy(lamp.position);
      glow.material.opacity = 0.5;
      boat.add(glow);
      boat.position.set(bx, 0.05, bz);
      boat.rotation.y = ry;
      group.add(boat);
      const ph = bx * 0.7 + bz;
      animated.push({
        obj: boat,
        fn: (t) => {
          boat.position.y = 0.05 + Math.sin(t * 0.9 + ph) * 0.14;
          boat.rotation.z = Math.sin(t * 0.7 + ph) * 0.045;
          boat.rotation.x = Math.cos(t * 0.55 + ph) * 0.03;
        },
      });
    }
  }

  // ---------- 潮汐門：牌坊 + 霧簾 + 動態閘門 ----------
  {
    for (const px of [-6.8, 6.8]) {
      const post = box(0.55, 6.2, 0.55, darkWoodMat, px, 3.1, SEASIDE_ZONE.gateZ);
      registerOccluder(post, px, 3.1, SEASIDE_ZONE.gateZ, 0.9);
      collide(px - 0.42, px + 0.42, SEASIDE_ZONE.gateZ - 0.42, SEASIDE_ZONE.gateZ + 0.42, 6.2);
      const lantern = new THREE.Mesh(
        new THREE.SphereGeometry(0.3, 12, 10),
        new THREE.MeshBasicMaterial({ color: 0x8a7a5a }),
      );
      lantern.scale.y = 0.85;
      lantern.position.set(px, 4.7, SEASIDE_ZONE.gateZ - 0.55);
      group.add(lantern);
      const glow = glowSprite("#ffb84d", 3.6);
      glow.position.copy(lantern.position);
      glow.material.opacity = 0.12;
      group.add(glow);
      let applied: boolean | null = null;
      animated.push({
        obj: lantern,
        fn: () => {
          const open = isOpen();
          if (open === applied) return;
          applied = open;
          (lantern.material as THREE.MeshBasicMaterial).color.set(
            open ? 0xffd98a : 0x8a7a5a,
          );
          glow.material.opacity = open ? 0.55 : 0.12;
        },
      });
    }
    box(14.6, 0.5, 0.6, brownEdgeMat, 0, 6.35, SEASIDE_ZONE.gateZ);
    const gateSign = sign("海邊夜話", "#2ec4d8", 8.8, 1.6, 0, 5.35, SEASIDE_ZONE.gateZ);
    registerOccluder(gateSign, 0, 5.35, SEASIDE_ZONE.gateZ, 3.6);
    camBlockers.push({
      minX: -4.5, maxX: 4.5,
      minZ: SEASIDE_ZONE.gateZ - 0.3, maxZ: SEASIDE_ZONE.gateZ + 0.3,
      yMin: 4.5, yMax: 6.7,
    });
    const gateGlow = glowSprite("#2ec4d8", 12);
    gateGlow.position.set(0, 5.3, SEASIDE_ZONE.gateZ);
    gateGlow.material.opacity = 0.14;
    group.add(gateGlow);
    // 霧簾：未開封住入口（視覺 + 動態碰撞），開咗淡到得返薄霧
    const fogMat = new THREE.MeshBasicMaterial({
      color: 0x9fd4e8, transparent: true, opacity: 0.34,
      depthWrite: false, side: THREE.DoubleSide,
    });
    const fog = new THREE.Mesh(new THREE.PlaneGeometry(21.6, 7.5), fogMat);
    fog.position.set(0, 3.75, SEASIDE_ZONE.gateZ + 0.25);
    group.add(fog);
    const gateBox: SceneAABB = {
      minX: -12, maxX: 11.4,
      minZ: SEASIDE_ZONE.gateZ - 0.6, maxZ: SEASIDE_ZONE.gateZ + 0.6,
      h: isOpen() ? 0.4 : 6,
    };
    colliders.push(gateBox);
    gateColliders.push(gateBox);
    animated.push({
      obj: fog,
      fn: (t, dt) => {
        const target = isOpen() ? 0.045 : 0.3 + Math.sin(t * 0.8) * 0.05;
        fogMat.opacity += (target - fogMat.opacity) * Math.min(1, dt * 2.2);
        gateGlow.material.opacity = isOpen() ? 0.3 : 0.14;
      },
    });
  }

  // ---------- 西邊低矮海邊店舖 ----------
  {
    const shops: [number, string, string, number][] = [
      [127, "海邊士多", "#3ec98f", 0xf6e3c5],
      [139, "漁具店", "#2ec4d8", 0xd8ecf6],
      [151, "熱檸茶", "#f2b83c", 0xf6d8c5],
      [163, "船票代售", "#ff8fab", 0xe8dcf6],
    ];
    for (const [sz, name, color, bodyColor] of shops) {
      const shop = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(6, 4.6, 10),
        new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.9 }),
      );
      body.position.y = 2.3;
      shop.add(body);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(4.6, 1.7, 4),
        new THREE.MeshStandardMaterial({ color: 0x8a4a3a, roughness: 0.9, flatShading: true }),
      );
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(0.78, 1, 1.28);
      roof.position.y = 5.45;
      shop.add(roof);
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(1.7, 0.12, 8.6),
        new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: 0.9 }),
      );
      awning.position.set(3.55, 3.15, 0);
      awning.rotation.z = -0.18;
      shop.add(awning);
      for (const wz of [-2.6, 0, 2.6]) {
        const win = new THREE.Mesh(
          new THREE.PlaneGeometry(1.7, 1.5),
          new THREE.MeshBasicMaterial({ color: 0xffd98a }),
        );
        win.position.set(3.02, 1.85, wz);
        win.rotation.y = Math.PI / 2;
        shop.add(win);
      }
      shop.position.set(-14.6, 0.18, sz);
      group.add(shop);
      registerOccluder(shop, -14.6, 2.6, sz, 4.4, false, {
        minX: -17.6, maxX: -11.6, minZ: sz - 5, maxZ: sz + 5,
        yMin: 0, yMax: 6.4,
      });
      collide(-17.6, -11.6, sz - 5, sz + 5, 6.4);
      sign(name, color, 4.6, 1.05, -11.45, 3.85, sz, Math.PI / 2);
      const glow = glowSprite(color, 5.5);
      glow.position.set(-11.2, 2.6, sz);
      glow.material.opacity = 0.22;
      group.add(glow);
    }
  }

  // ---------- 東邊欄杆 + 小艇碼頭 ----------
  {
    const railSeg = (
      x0: number, z0: number, x1: number, z1: number,
    ) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const top = box(
        Math.abs(x1 - x0) > Math.abs(z1 - z0) ? len : 0.14,
        0.14,
        Math.abs(x1 - x0) > Math.abs(z1 - z0) ? 0.14 : len,
        railMat, (x0 + x1) / 2, 1.08, (z0 + z1) / 2,
      );
      top.castShadow = false;
      const posts = Math.max(2, Math.round(len / 2.4));
      for (let i = 0; i <= posts; i++) {
        const f = i / posts;
        box(0.13, 1.05, 0.13, darkWoodMat,
          x0 + (x1 - x0) * f, 0.55, z0 + (z1 - z0) * f);
      }
      collide(
        Math.min(x0, x1) - 0.16, Math.max(x0, x1) + 0.16,
        Math.min(z0, z1) - 0.16, Math.max(z0, z1) + 0.16, 1.15,
      );
    };
    // 長廊東欄：碼頭入口 z 146–154 留缺口；潮汐岔路礁石路
    // 南北入口 z 124–128／164–168 各留一個缺口（v0.17.0），
    // 退潮入低路、北邊出返長廊，兩路最後都返主路。
    railSeg(10.9, 114, 10.9, 124);
    railSeg(10.9, 128, 10.9, 145.6);
    railSeg(10.9, 154.4, 10.9, 164);
    railSeg(10.9, 168, 10.9, 178.4);
    // 西欄封住店舖同長廊之間嘅後巷，唔俾繞過霧簾入新區
    railSeg(-11.05, 114, -11.05, 178.4);
    // 北端欄杆封尾，唔行出模型
    railSeg(-11.05, 178.3, 11.05, 178.3);
    // 碼頭木台向東伸出海面
    const pier = SEASIDE_ZONE.pier;
    const pierDeck = box(
      pier.maxX - pier.minX + 0.8, 0.32, pier.maxZ - pier.minZ,
      woodMat, (pier.minX + pier.maxX) / 2, 0.16, (pier.minZ + pier.maxZ) / 2,
    );
    pierDeck.castShadow = false;
    for (const px of [12.5, 16.5, 20.5]) {
      for (const pz of [146.6, 153.4]) {
        const pile = new THREE.Mesh(
          new THREE.CylinderGeometry(0.17, 0.2, 1.5, 8), darkWoodMat,
        );
        pile.position.set(px, -0.35, pz);
        group.add(pile);
      }
    }
    // 碼頭兩邊欄喺礁石路 x 12.4–14 留缺口：低路同碼頭互通，
    // 岔路中段可以上碼頭、碼頭亦可以落礁石路，唔係死巷。
    railSeg(11, 153.8, 12.4, 153.8);
    railSeg(14, 153.8, 21.2, 153.8);
    railSeg(11, 146.2, 12.4, 146.2);
    railSeg(14, 146.2, 21.2, 146.2);
    railSeg(21.2, 146.2, 21.2, 153.8);
    sign("小艇碼頭", "#2ec4d8", 3.6, 0.9, 11.6, 2.6, 150, Math.PI / 2);
    box(0.16, 2.6, 0.16, darkWoodMat, 11.6, 1.3, 150);
    collide(11.4, 11.8, 149.8, 150.2, 2.6);
    // 碼頭盡頭無人小艇（sq-sea3 調查點旁邊）
    const moored = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.7, 4.2),
      new THREE.MeshStandardMaterial({ color: 0x4f7a8c, roughness: 0.85, flatShading: true }),
    );
    hull.position.y = 0.4;
    moored.add(hull);
    const seat = box(1.3, 0.14, 0.7, creamMat, 0, 0.82, -0.4, moored);
    seat.castShadow = false;
    const bell = new THREE.Mesh(
      new THREE.SphereGeometry(0.19, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xffd98a }),
    );
    bell.position.set(0, 1.5, 1.9);
    moored.add(bell);
    const bellGlow = glowSprite("#ffb84d", 2.6);
    bellGlow.position.copy(bell.position);
    bellGlow.material.opacity = 0.45;
    moored.add(bellGlow);
    moored.position.set(19, 0.32, 149.2);
    moored.rotation.y = Math.PI / 2;
    group.add(moored);
    animated.push({
      obj: moored,
      fn: (t) => {
        moored.position.y = 0.32 + Math.sin(t * 1.1) * 0.05;
        bellGlow.material.opacity = 0.3 + (Math.sin(t * 2.2) * 0.5 + 0.5) * 0.35;
      },
    });
  }

  // ---------- 潮汐岔路：退潮礁石路 + 潮痕光（v0.17.0）----------
  {
    // 踏石走廊 x≈13.2、z 124–168：退潮露出貼海行，漲潮海面
    // 升到浸住踏石（World3D 速度減慢，唔封路、唔夾人）。
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x5a6a72, roughness: 0.95, flatShading: true,
    });
    const stoneEdgeMat = new THREE.MeshBasicMaterial({ color: 0x7fd8e8 });
    for (let i = 0; i <= 11; i++) {
      const sz = 126 + i * 3.8;
      const sx = 13.2 + (i % 2 ? 0.45 : -0.45);
      const stone = new THREE.Mesh(
        new THREE.CylinderGeometry(1.55, 1.8, 0.42, 9), stoneMat,
      );
      stone.position.set(sx, 0.16, sz);
      stone.rotation.y = i * 0.7;
      group.add(stone);
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(1.5, 0.045, 6, 24), stoneEdgeMat,
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.set(sx, 0.38, sz);
      group.add(rim);
    }
    // 東邊矮欄封住走廊外側（碼頭段留空俾碼頭通行），
    // 南北兩端封口：唔俾玩家沿海面繞過潮汐門入新區。
    const railSeg2 = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      box(
        Math.abs(x1 - x0) > Math.abs(z1 - z0) ? len : 0.14, 0.14,
        Math.abs(x1 - x0) > Math.abs(z1 - z0) ? 0.14 : len,
        railMat, (x0 + x1) / 2, 1.02, (z0 + z1) / 2,
      );
      const posts = Math.max(2, Math.round(len / 2.6));
      for (let i = 0; i <= posts; i++) {
        const f = i / posts;
        box(0.13, 1, 0.13, darkWoodMat, x0 + (x1 - x0) * f, 0.52, z0 + (z1 - z0) * f);
      }
      collide(
        Math.min(x0, x1) - 0.16, Math.max(x0, x1) + 0.16,
        Math.min(z0, z1) - 0.16, Math.max(z0, z1) + 0.16, 1.1,
      );
    };
    railSeg2(15.2, 124, 15.2, 145.6);
    railSeg2(15.2, 154.4, 15.2, 168);
    railSeg2(11, 124, 15.2, 124);
    railSeg2(11, 168, 15.2, 168);
    // 入口牌：南缺口講明退潮低路，貓道南斜坡講明漲潮高路，
    // 形狀＋文字唔靠顏色，玩家唔使估邊條路而家開。
    sign("退潮礁石路 →", "#2ec4d8", 3.4, 0.8, 10.9, 2.3, 126, Math.PI / 2);
    box(0.15, 2.3, 0.15, darkWoodMat, 10.9, 1.15, 126);
    collide(10.72, 11.08, 125.82, 126.18, 2.3);
    sign("漲潮貓道高路 ↑", "#f2b83c", 3.6, 0.8, -8.1, 2.3, 136.5);
    box(0.15, 2.3, 0.15, darkWoodMat, -8.1, 1.15, 136.5);
    collide(-8.28, -7.92, 136.32, 136.68, 2.3);
    // 潮汐石碑（岔路第一段調查點）+ 告示牌
    const tablet = box(1.5, 2.1, 0.35, stoneMat, 5.8, 1.25, 121);
    registerOccluder(tablet, 5.8, 1.4, 121, 1.1);
    collide(5.1, 6.5, 120.8, 121.2, 2.3);
    sign("潮汐石碑", "#2ec4d8", 2.2, 0.7, 5.8, 2.75, 121);
    sign("潮痕告示", "#ffe9a3", 2, 0.65, 0, 2.2, 121.5);
    box(0.14, 2.2, 0.14, darkWoodMat, 0, 1.1, 121.5);
    collide(-0.18, 0.18, 121.32, 121.68, 2.2);
    // 潮痕光：低路光圈退潮先亮、高路光圈漲潮先亮，
    // 同 App 標記出入同一規則（轉潮兩路都亮）。
    for (const mark of TIDE_MARKS) {
      const isLow = mark.route === "low";
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.72, 0.06, 8, 28),
        new THREE.MeshBasicMaterial({
          color: isLow ? 0x2ec4d8 : 0xf2b83c,
          transparent: true, opacity: 0.9, depthWrite: false,
        }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(mark.x, isLow ? 0.48 : 2.82, mark.z);
      group.add(ring);
      const glow = glowSprite(isLow ? "#2ec4d8" : "#f2b83c", 3.2);
      glow.position.set(mark.x, isLow ? 0.9 : 3.2, mark.z);
      glow.material.opacity = 0.4;
      group.add(glow);
      animated.push({
        obj: ring,
        fn: (t) => {
          const phase = tidePhase();
          const open = isLow
            ? phase !== "high"
            : phase !== "low";
          ring.visible = open;
          glow.visible = open;
          if (open) {
            const sc = 1 + Math.sin(t * 2.6 + mark.z) * 0.13;
            ring.scale.set(sc, sc, 1);
          }
        },
      });
    }
  }

  // ---------- 長廊燈、長椅、花槽、棕櫚、方向牌 ----------
  {
    const lampAt = (x: number, z: number) => {
      box(0.15, 3.3, 0.15, darkWoodMat, x, 1.65, z);
      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.27, 12, 10),
        new THREE.MeshBasicMaterial({ color: 0xffe9b8 }),
      );
      ball.position.set(x, 3.5, z);
      group.add(ball);
      const glow = glowSprite("#ffb84d", 4.2);
      glow.position.copy(ball.position);
      glow.material.opacity = 0.4;
      group.add(glow);
      collide(x - 0.22, x + 0.22, z - 0.22, z + 0.22, 3.6);
    };
    for (const z of [122, 136, 160, 172]) lampAt(10.1, z);
    for (const z of [122, 134, 166]) lampAt(-10.5, z);
    const benchAt = (x: number, z: number) => {
      box(0.65, 0.14, 2.4, woodMat, x, 0.62, z);
      box(0.14, 0.75, 2.4, woodMat, x + (x > 0 ? 0.34 : -0.34), 0.95, z);
      for (const dz of [-0.95, 0.95]) box(0.55, 0.55, 0.14, darkWoodMat, x, 0.3, z + dz);
      collide(x - 0.45, x + 0.45, z - 1.25, z + 1.25, 1.1);
    };
    benchAt(8.9, 126);
    benchAt(-8.9, 158);
    benchAt(8.9, 168);
    const planterAt = (x: number, z: number) => {
      box(1.1, 0.55, 2.2, brownEdgeMat, x, 0.45, z);
      for (let i = 0; i < 4; i++) {
        const flower = new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.3, 0),
          new THREE.MeshStandardMaterial({
            color: [0xff8fab, 0xf2b83c, 0x7fe0c3, 0xffb84d][i]!,
            roughness: 0.9, flatShading: true,
          }),
        );
        flower.position.set(x, 0.95, z - 0.75 + i * 0.5);
        group.add(flower);
      }
      collide(x - 0.6, x + 0.6, z - 1.15, z + 1.15, 1);
    };
    planterAt(-9.6, 130);
    planterAt(9.6, 144);
    planterAt(-9.6, 170);
    const palmAt = (x: number, z: number) => {
      const palm = new THREE.Group();
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.22, 3.4, 7), darkWoodMat,
      );
      trunk.position.y = 1.7;
      trunk.rotation.z = x > 0 ? -0.09 : 0.09;
      palm.add(trunk);
      for (let i = 0; i < 6; i++) {
        const leaf = new THREE.Mesh(
          new THREE.ConeGeometry(0.32, 2.3, 5),
          new THREE.MeshStandardMaterial({
            color: 0x3e9e6f, roughness: 0.95, flatShading: true,
          }),
        );
        const a = (i / 6) * Math.PI * 2;
        leaf.position.set(Math.cos(a) * 0.95, 3.65, Math.sin(a) * 0.95);
        leaf.rotation.set(Math.sin(a) * 1.15, 0, -Math.cos(a) * 1.15);
        palm.add(leaf);
      }
      palm.position.set(x, 0.2, z);
      group.add(palm);
      registerOccluder(palm, x, 2.6, z, 1.8, false, {
        minX: x - 1.2, maxX: x + 1.2, minZ: z - 1.2, maxZ: z + 1.2,
        yMin: 2.4, yMax: 4.6,
      });
      collide(x - 0.3, x + 0.3, z - 0.3, z + 0.3, 4.2);
    };
    palmAt(10, 129);
    palmAt(10, 166);
    palmAt(-10.4, 142);
    // 方向牌：入口一支，寫明新區去邊
    box(0.16, 2.7, 0.16, darkWoodMat, 6.8, 1.35, 120.5);
    sign("潮鐘 →", "#ffe9a3", 2.5, 0.68, 6.8, 2.45, 120.5);
    sign("← 燈塔", "#ffe9a3", 2.5, 0.68, 6.8, 1.7, 120.5);
    collide(6.6, 7, 120.3, 120.7, 2.7);
  }

  // ---------- 燈塔 + 旋轉光束 ----------
  {
    const tower = new THREE.Group();
    const stripeColors = [0xfff6e3, 0xf2506e, 0xfff6e3, 0xf2506e, 0xfff6e3];
    stripeColors.forEach((c, i) => {
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(1.95 - i * 0.17, 2.12 - i * 0.17, 2.5, 14),
        new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, flatShading: true }),
      );
      seg.position.y = 1.25 + i * 2.5;
      tower.add(seg);
    });
    const gallery = new THREE.Mesh(
      new THREE.CylinderGeometry(1.55, 1.55, 0.35, 14), brownEdgeMat,
    );
    gallery.position.y = 12.7;
    tower.add(gallery);
    const lampRoom = new THREE.Mesh(
      new THREE.CylinderGeometry(1.02, 1.02, 1.5, 12),
      new THREE.MeshBasicMaterial({ color: 0xffe9b8 }),
    );
    lampRoom.position.y = 13.65;
    tower.add(lampRoom);
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(1.45, 1.5, 12),
      new THREE.MeshStandardMaterial({ color: 0x8a3a3a, roughness: 0.9, flatShading: true }),
    );
    roof.position.y = 15.15;
    tower.add(roof);
    const lampGlow = glowSprite("#ffe9b8", 9);
    lampGlow.position.y = 13.65;
    lampGlow.material.opacity = 0.55;
    tower.add(lampGlow);
    // 光束：加色錐體繞燈室慢慢轉，掃過海面同長廊
    const beamPivot = new THREE.Group();
    beamPivot.position.y = 13.65;
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(2.6, 21, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffe9b8, transparent: true, opacity: 0.13,
        depthWrite: false, blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    beam.rotation.z = Math.PI / 2;
    beam.position.x = 10.5;
    beamPivot.add(beam);
    tower.add(beamPivot);
    tower.position.set(-13, 0.18, 174);
    group.add(tower);
    registerOccluder(tower, -13, 7, 174, 3.2, false, {
      minX: -15.3, maxX: -10.7, minZ: 171.7, maxZ: 176.3,
      yMin: 0, yMax: 16,
    });
    collide(-15.3, -10.7, 171.7, 176.3, 16);
    sign("燈塔", "#ffe9a3", 2.4, 0.85, -10.55, 4.4, 174, Math.PI / 2);
    animated.push({
      obj: beamPivot,
      fn: (t) => {
        beamPivot.rotation.y = t * 0.32;
      },
    });
  }

  // ---------- 潮鐘（主鏈終點） ----------
  {
    for (const px of [-2.3, 2.3]) {
      const post = box(0.42, 5, 0.42, darkWoodMat, px, 2.5, 174);
      registerOccluder(post, px, 2.5, 174, 0.8);
      collide(px - 0.35, px + 0.35, 173.65, 174.35, 5);
    }
    box(5.6, 0.45, 0.5, brownEdgeMat, 0, 5.1, 174);
    const bell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 1.05, 1.5, 14),
      new THREE.MeshStandardMaterial({
        color: 0xf2b83c, roughness: 0.35, metalness: 0.65, flatShading: true,
      }),
    );
    bell.position.set(0, 3.9, 174);
    group.add(bell);
    const bellGlow = glowSprite("#f2b83c", 6);
    bellGlow.position.set(0, 3.9, 174);
    bellGlow.material.opacity = 0.35;
    group.add(bellGlow);
    sign("潮鐘", "#f2b83c", 2.6, 0.9, 0, 5.95, 174);
    camBlockers.push({
      minX: -2.8, maxX: 2.8, minZ: 173.7, maxZ: 174.3, yMin: 4.8, yMax: 6.5,
    });
    animated.push({
      obj: bell,
      fn: (t) => {
        bell.rotation.z = Math.sin(t * 0.9) * 0.045;
        bellGlow.material.opacity = 0.26 + (Math.sin(t * 1.4) * 0.5 + 0.5) * 0.22;
      },
    });
  }

  // ---------- 北端霧牆封尾 ----------
  {
    const fogWall = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 10),
      new THREE.MeshBasicMaterial({
        color: 0x8fb8d8, transparent: true, opacity: 0.16,
        depthWrite: false, side: THREE.DoubleSide,
      }),
    );
    fogWall.position.set(2, 5, 180.5);
    group.add(fogWall);
  }

  // 分區顯示：玩家行到更樓橫巷（z>52）先畫成組新區，
  // 出生點同舊街唔俾新區幾何拖慢；碰撞／標記照常運作。
  group.visible = playerZ() > 52;
  animated.push({
    obj: group,
    fn: () => {
      group.visible = playerZ() > 52;
    },
  });
  return group;
}
