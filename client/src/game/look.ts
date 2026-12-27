// 夜巡香港 — 共用美術材質／燈光（街道 World3D 同戰鬥 Battle3D 共用）
// 四家意見整合：黑貓邊緣光夜景要睇得清輪廓（Fresnel 外殼，唔加真光源）、
// 材質要有夜景環境反射（PMREM 小型夜景環境，濕地／金屬／玻璃先有光澤，
// 唔使載 HDR 檔、唔加 draw call）。

import * as THREE from "three";

/** 夜霧常數（v0.9.2）：霧色／濃度得一個出處，街道同戰鬥
 *  共用；顏色物件預先整好重用，主迴圈唔再逐幀 new Color
 *  俾 GC 追住跑。 */
export const NIGHT_FOG = {
  color: 0x1f3866,
  spiritColor: 0x2a1a4d,
  density: 0.0042,
  spiritDensity: 0.0058,
} as const;
export const FOG_COLOR_NORMAL = new THREE.Color(NIGHT_FOG.color);
export const FOG_COLOR_SPIRIT = new THREE.Color(NIGHT_FOG.spiritColor);

/**
 * 共用貼圖登記（v0.9.2，貼圖只載一次 + 資源釋放唔打架）：
 * 街坊 sprite、怨靈、案件背景、霓虹／光暈 canvas 貼圖呢啲
 * 跨場景重用嘅貼圖登記喺度，disposeSceneResources 會跳過
 * 佢哋——之前拆一次街道就放咗快取入面嘅貼圖，下次入街
 * 用返已釋放嘅貼圖有機會出黑塊。場景自己嘅一次性貼圖
 * 照樣釋放，唔漏 GPU 記憶體。
 */
const sharedTextures = new Set<THREE.Texture>();
const sharedTextureByUrl = new Map<string, THREE.Texture>();

export function keepSharedTexture<T extends THREE.Texture>(tex: T): T {
  sharedTextures.add(tex);
  return tex;
}

/** 同一 URL 只載一次：之後每次拎返同一張貼圖（tint 靠材質色分）。 */
export function sharedTexture(url: string): THREE.Texture {
  let tex = sharedTextureByUrl.get(url);
  if (!tex) {
    tex = new THREE.TextureLoader().load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    sharedTextureByUrl.set(url, tex);
    sharedTextures.add(tex);
  }
  return tex;
}

/** Fresnel 邊緣光外殼材質：視角越擦邊越光，純黑毛喺深藍夜景都分得出輪廓。
 *  BackSide + Additive，殼要比本體大少少先包得住描邊。 */
export function makeRimMaterial(colorA: number, colorB: number, strength = 0.95) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    uniforms: {
      rimColor: { value: new THREE.Color(colorA) },
      rimColor2: { value: new THREE.Color(colorB) },
      rimStrength: { value: strength },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      uniform vec3 rimColor;
      uniform vec3 rimColor2;
      uniform float rimStrength;
      void main() {
        float fres = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 1.7);
        vec3 col = mix(rimColor, rimColor2, fres);
        gl_FragColor = vec4(col, fres * rimStrength);
      }`,
  });
}

/** 喺 parent 加一層邊緣光殼（geometry 用返本體形狀放大版）。
 *  renderOrder 提高少少，唔俾半透明粒子遮住輪廓。 */
export function addRimShell(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  opts: {
    x?: number; y?: number; z?: number;
    sx?: number; sy?: number; sz?: number;
    rz?: number;
  } = {},
) {
  const shell = new THREE.Mesh(geometry, material);
  shell.position.set(opts.x ?? 0, opts.y ?? 0, opts.z ?? 0);
  shell.scale.set(opts.sx ?? 1, opts.sy ?? 1, opts.sz ?? 1);
  if (opts.rz) shell.rotation.z = opts.rz;
  shell.renderOrder = 7;
  parent.add(shell);
  return shell;
}

/** 釋放成個場景嘅 GPU 資源：geometry、material 連所有貼圖槽。
 *  material.dispose() 本身唔會放貼圖——戰鬥每場拆一次場景，
 *  背景大圖同 canvas 貼圖唔放就會逐場漏 GPU 記憶體，
 *  手機玩耐咗 context 被回收成個畫面黑晒。共用資源用 Set 去重，
 *  同一張貼圖俾多個材質用都只放一次。 */
const TEXTURE_SLOTS = [
  "map", "alphaMap", "aoMap", "bumpMap", "displacementMap", "emissiveMap",
  "envMap", "lightMap", "metalnessMap", "normalMap", "roughnessMap",
  "specularMap", "gradientMap", "matcap", "clearcoatMap",
  "clearcoatNormalMap", "clearcoatRoughnessMap", "iridescenceMap",
  "sheenColorMap", "sheenRoughnessMap", "specularColorMap",
  "specularIntensityMap", "thicknessMap", "transmissionMap",
] as const;

export function disposeSceneResources(scene: THREE.Scene) {
  disposeObjectResources(scene);
  if (scene.background instanceof THREE.Texture && !sharedTextures.has(scene.background)) {
    scene.background.dispose();
  }
  if (scene.environment instanceof THREE.Texture && !sharedTextures.has(scene.environment)) {
    scene.environment.dispose();
  }
}

/** 釋放一棵物件樹嘅 GPU 資源（重建標記／錨點嗰陣用：
 *  之前淨係 group.clear()，舊 geometry／材質／canvas 貼圖
 *  逐次重建漏一次）。共用貼圖跳過，唔誤放。 */
export function disposeObjectResources(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const collectMaterial = (mat: THREE.Material) => {
    if (materials.has(mat)) return;
    materials.add(mat);
    const record = mat as unknown as Record<string, unknown>;
    for (const slot of TEXTURE_SLOTS) {
      const tex = record[slot];
      if (tex instanceof THREE.Texture) textures.add(tex);
    }
    // ShaderMaterial 嘅貼圖藏喺 uniforms 入面
    const uniforms = (mat as THREE.ShaderMaterial).uniforms;
    if (uniforms) {
      for (const uniform of Object.values(uniforms)) {
        if (uniform?.value instanceof THREE.Texture) textures.add(uniform.value);
      }
    }
  };
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach(collectMaterial);
    else if (mat) collectMaterial(mat);
  });
  textures.forEach((tex) => {
    if (!sharedTextures.has(tex)) tex.dispose();
  });
  materials.forEach((mat) => mat.dispose());
  geometries.forEach((geo) => geo.dispose());
}

/** 小型夜景環境貼圖：深藍天 + 暖黃街燈面 + 冷青霓虹面 + 粉紅招牌面，
 *  PMREM 卷積俾 PBR 材質做環境反射。失敗（低端機）回 null，場景照行。 */
export function makeNightEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture | null {
  try {
    const envScene = new THREE.Scene();
    const room = new THREE.Mesh(
      new THREE.SphereGeometry(10, 16, 12),
      new THREE.MeshBasicMaterial({
        side: THREE.BackSide,
        color: new THREE.Color(0x1b3260).multiplyScalar(0.55),
      }),
    );
    envScene.add(room);
    const panel = (color: number, intensity: number, x: number, y: number, z: number, w: number, h: number) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({
          side: THREE.DoubleSide,
          color: new THREE.Color(color).multiplyScalar(intensity),
        }),
      );
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      envScene.add(m);
    };
    panel(0xffb84d, 3.2, -6, 3, -4, 7, 3); // 暖黃街燈
    panel(0x2ec4d8, 2.0, 6, 2, -3, 5, 2.4); // 冷青霓虹
    panel(0xff5c8a, 1.5, 4, 4, 6, 4, 2); // 粉紅招牌
    panel(0xffe9b8, 1.1, 0, 8, 0, 8, 8); // 月光頂光
    panel(0x2c3d68, 0.8, 0, -8, 0, 10, 10); // 濕地反光底
    const pmrem = new THREE.PMREMGenerator(renderer);
    const tex = pmrem.fromScene(envScene, 0.04).texture;
    pmrem.dispose();
    envScene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | undefined;
      if (mat) mat.dispose();
    });
    return tex;
  } catch {
    return null;
  }
}
