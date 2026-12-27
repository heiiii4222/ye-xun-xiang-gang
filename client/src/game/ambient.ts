// 環境音效：全部 WebAudio 合成，唔使音檔、唔使下載。
// 雨聲（濾波噪音）＋夜風（帶通噪音慢呼吸）＋城市低鳴＋靈視微光聲，
// 間唔中遠處叮叮車鈴／滴水／低脈衝。場景之間用 gain 平滑過渡，
// 唔會突然大聲嚇親玩家；切後台自動 suspend，返嚟先 resume。
// 音量刻意壓低：環境音係底，意圖預告同掉落音效永遠行先。

import type { EnemyIntent, Rarity } from "./content";

export type AmbientScene = "off" | "street" | "spirit" | "battle" | "menu";

export const AMBIENT_LEVELS: Record<
  AmbientScene,
  { master: number; rain: number; wind: number; hum: number; shimmer: number }
> = {
  off: { master: 0, rain: 0, wind: 0, hum: 0, shimmer: 0 },
  street: { master: 0.9, rain: 0.034, wind: 0.012, hum: 0.005, shimmer: 0 },
  spirit: { master: 0.85, rain: 0.02, wind: 0.008, hum: 0.003, shimmer: 0.007 },
  battle: { master: 0.8, rain: 0.022, wind: 0.01, hum: 0.007, shimmer: 0.0035 },
  menu: { master: 0.55, rain: 0.016, wind: 0.006, hum: 0.003, shimmer: 0 },
};

let ctx: AudioContext | null = null;
let cueBus: GainNode | null = null;
let master: GainNode | null = null;
let rainGain: GainNode | null = null;
let windGain: GainNode | null = null;
let humGain: GainNode | null = null;
let shimmerGain: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let currentScene: AmbientScene = "off";
let eventTimer = 0;
let visibilityHooked = false;

/** 共用 AudioContext：環境音同所有提示音效用同一個，唔開多個 context。 */
export function ensureAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    if (!ctx) {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      buildGraph(ctx);
    }
    if (ctx.state === "suspended" && document.visibilityState !== "hidden") {
      void ctx.resume().catch(() => undefined);
    }
    return ctx;
  } catch {
    return null;
  }
}

/** 玩家第一次撳掣／按鍵嗰陣叫：瀏覽器要 user gesture 先俾出聲。 */
export function unlockAmbient() {
  ensureAudioContext();
}

function buildGraph(c: AudioContext) {
  const compressor = c.createDynamicsCompressor();
  compressor.threshold.value = -24;
  compressor.ratio.value = 8;
  compressor.connect(c.destination);

  cueBus = c.createGain();
  cueBus.gain.value = 0.9;
  cueBus.connect(compressor);

  master = c.createGain();
  master.gain.value = 0;
  master.connect(compressor);

  // 2 秒白噪音循環，雨同風共用，靠濾波分工
  noiseBuffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    // 輕微低通化，雨聲唔好太刺耳
    last = last * 0.55 + white * 0.45;
    data[i] = last * 1.6;
  }

  const rainSrc = c.createBufferSource();
  rainSrc.buffer = noiseBuffer;
  rainSrc.loop = true;
  const rainFilter = c.createBiquadFilter();
  rainFilter.type = "lowpass";
  rainFilter.frequency.value = 850;
  rainGain = c.createGain();
  rainGain.gain.value = 0;
  rainSrc.connect(rainFilter).connect(rainGain).connect(master);
  rainSrc.start();

  const windSrc = c.createBufferSource();
  windSrc.buffer = noiseBuffer;
  windSrc.loop = true;
  windSrc.playbackRate.value = 0.62;
  const windFilter = c.createBiquadFilter();
  windFilter.type = "bandpass";
  windFilter.frequency.value = 380;
  windFilter.Q.value = 0.6;
  windGain = c.createGain();
  windGain.gain.value = 0;
  windSrc.connect(windFilter).connect(windGain).connect(master);
  windSrc.start();
  // 夜風慢呼吸：0.07Hz LFO 微微推風聲 gain
  const windLfo = c.createOscillator();
  windLfo.frequency.value = 0.07;
  const windLfoGain = c.createGain();
  windLfoGain.gain.value = 0.004;
  windLfo.connect(windLfoGain).connect(windGain.gain);
  windLfo.start();

  // 城市低鳴：街燈／冷氣／遠處車流嘅底
  humGain = c.createGain();
  humGain.gain.value = 0;
  humGain.connect(master);
  for (const [freq, type] of [
    [55, "sine"],
    [110, "triangle"],
  ] as const) {
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    osc.connect(humGain);
    osc.start();
  }

  // 靈視微光：兩個高音正弦慢慢顫，開眼先有
  shimmerGain = c.createGain();
  shimmerGain.gain.value = 0;
  shimmerGain.connect(master);
  for (const freq of [880, 1318.5]) {
    const osc = c.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;
    osc.connect(shimmerGain);
    osc.start();
  }
  const tremolo = c.createOscillator();
  tremolo.frequency.value = 0.13;
  const tremoloGain = c.createGain();
  tremoloGain.gain.value = 0.0022;
  tremolo.connect(tremoloGain).connect(shimmerGain.gain);
  tremolo.start();

  if (!visibilityHooked) {
    visibilityHooked = true;
    document.addEventListener("visibilitychange", () => {
      if (!ctx) return;
      if (document.visibilityState === "hidden") {
        void ctx.suspend().catch(() => undefined);
      } else if (currentScene !== "off") {
        void ctx.resume().catch(() => undefined);
      }
    });
  }
}

function ramp(param: AudioParam | undefined, value: number, tau = 0.7) {
  if (!ctx || !param) return;
  param.setTargetAtTime(value, ctx.currentTime, tau);
}

/** 切換環境音場景；同場景重複叫係 no-op，唔會重置雨聲。 */
export function setAmbientScene(scene: AmbientScene) {
  if (scene === currentScene && ctx) return;
  currentScene = scene;
  if (scene === "off") {
    if (eventTimer) window.clearTimeout(eventTimer);
    eventTimer = 0;
    ramp(master?.gain, 0, 0.35);
    return;
  }
  const c = ensureAudioContext();
  if (!c) return;
  const lv = AMBIENT_LEVELS[scene];
  ramp(master?.gain, lv.master);
  ramp(rainGain?.gain, lv.rain);
  ramp(windGain?.gain, lv.wind);
  ramp(humGain?.gain, lv.hum);
  ramp(shimmerGain?.gain, lv.shimmer);
  scheduleAmbientEvent();
}

function tone(
  freq: number,
  delay: number,
  dur: number,
  type: OscillatorType,
  vol: number,
  slideTo?: number,
) {
  if (!ctx || !cueBus) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(cueBus);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

/** 濕地腳步聲：短噪音拍打，第七下停頓就係唔出呢一下。 */
function footstep(delay: number, vol = 0.05) {
  if (!ctx || !cueBus || !noiseBuffer) return;
  const t0 = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  src.playbackRate.value = 0.9 + Math.random() * 0.25;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 520;
  filter.Q.value = 1.1;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);
  src.connect(filter).connect(gain).connect(cueBus);
  src.start(t0, Math.random() * 1.5);
  src.stop(t0 + 0.16);
}

function scheduleAmbientEvent() {
  if (eventTimer) window.clearTimeout(eventTimer);
  if (currentScene === "off") return;
  const base = currentScene === "battle" || currentScene === "spirit" ? 11000 : 17000;
  const delay = base + Math.random() * 14000;
  eventTimer = window.setTimeout(() => {
    eventTimer = 0;
    if (currentScene === "off" || document.visibilityState === "hidden") {
      scheduleAmbientEvent();
      return;
    }
    ensureAudioContext();
    const roll = Math.random();
    if (currentScene === "battle") {
      // 戰鬥：低脈衝或者滴水，唔搶意圖預告
      if (roll < 0.55) tone(73.4, 0, 0.9, "sine", 0.035, 61.7);
      else tone(1244, 0, 0.16, "sine", 0.018, 830);
    } else if (currentScene === "spirit") {
      if (roll < 0.6) {
        tone(1568, 0, 0.5, "sine", 0.02);
        tone(2093, 0.14, 0.6, "sine", 0.014);
      } else {
        tone(1175, 0, 0.18, "sine", 0.018, 784);
      }
    } else if (roll < 0.42) {
      // 遠處叮叮車鈴：兩下，細聲，好似隔咗條街
      tone(1568, 0, 0.34, "sine", 0.016);
      tone(1568, 0.42, 0.42, "sine", 0.013);
    } else if (roll < 0.78) {
      // 簷篷滴水
      tone(1318, 0, 0.15, "sine", 0.02, 880);
      if (Math.random() < 0.5) tone(1046, 0.55, 0.14, "sine", 0.014, 740);
    } else {
      // 遠處腳步行過，唔係第七下嗰種，普通街坊
      footstep(0, 0.022);
      footstep(0.42, 0.02);
      footstep(0.84, 0.018);
    }
    scheduleAmbientEvent();
  }, delay);
}

/**
 * 第一案專屬音效：線索＝六下腳步停喺第七下之前；
 * 守禁忌＝六下＋輕鈴；破禁忌＝第七下真係響＋鈴；
 * 靈視＝微光上行；獎勵＝細硬幣鈴。
 */
export function playFirstCaseCue(
  kind: "clue" | "spirit" | "guard" | "answer" | "reward",
  enabled: boolean,
) {
  if (!enabled) return;
  if (!ensureAudioContext()) return;
  try {
    if (kind === "clue") {
      for (let i = 0; i < 6; i++) footstep(i * 0.3, 0.038 + i * 0.004);
      // 第七下留空：咩都唔響，停頓本身就係線索
    } else if (kind === "guard") {
      for (let i = 0; i < 6; i++) footstep(i * 0.28, 0.036);
      tone(1318, 6 * 0.28 + 0.35, 0.7, "sine", 0.032);
      tone(1760, 6 * 0.28 + 0.52, 0.8, "sine", 0.022);
    } else if (kind === "answer") {
      for (let i = 0; i < 6; i++) footstep(i * 0.28, 0.04);
      footstep(6 * 0.28, 0.085); // 第七下，應咗
      tone(988, 6 * 0.28 + 0.12, 0.8, "triangle", 0.045, 740);
      tone(1568, 6 * 0.28 + 0.3, 0.7, "sine", 0.03);
    } else if (kind === "spirit") {
      tone(880, 0, 0.55, "sine", 0.03);
      tone(1175, 0.16, 0.6, "sine", 0.026);
      tone(1568, 0.34, 0.85, "sine", 0.022);
    } else {
      tone(1319, 0, 0.16, "square", 0.02);
      tone(1760, 0.09, 0.24, "square", 0.018);
      tone(2093, 0.2, 0.34, "sine", 0.02);
    }
  } catch {
    /* 音效開唔到唔影響遊戲 */
  }
}

// ---------- 提示音效（v0.9.11 由 App.tsx 搬入，邏輯不變）----------
// 意圖預告音效（顏色＋形狀＋聲音三合一）：WebAudio 合成，唔使音檔
let audioCtx: AudioContext | null = null;
export function playIntentCue(intent: EnemyIntent, enabled: boolean) {
  if (!enabled || typeof window === "undefined") return;
  try {
    audioCtx = ensureAudioContext();
    if (!audioCtx) return;
    if (audioCtx.state === "suspended") void audioCtx.resume();
    const t0 = audioCtx.currentTime;
    const tone = (freq: number, at: number, dur: number, type: OscillatorType, slideTo?: number) => {
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0 + at);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + at + dur);
      gain.gain.setValueAtTime(0.0001, t0 + at);
      gain.gain.exponentialRampToValueAtTime(0.045, t0 + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t0 + at);
      osc.stop(t0 + at + dur + 0.05);
    };
    if (intent === "burst") { tone(880, 0, 0.12, "square"); tone(880, 0.16, 0.12, "square"); }
    else if (intent === "veil") tone(392, 0, 0.35, "triangle", 196);
    else if (intent === "drain") tone(196, 0, 0.4, "sawtooth", 130);
    else tone(330, 0, 0.18, "sine");
  } catch {
    /* 音效開唔到唔影響遊戲 */
  }
}

// 稀有度音效（顏色＋聲音一齊分級，唔使睇字都知出咗咩級）：
// 街坊日常一聲低音、夜巡法器兩聲上行、傳聞遺物四音琶音加閃爍尾音。
// 掉落到手同辨識揭曉都播；分解係硬幣聲。全部 WebAudio 合成，唔使音檔。
export function playDropCue(rarity: Rarity, enabled: boolean) {
  if (!enabled || typeof window === "undefined") return;
  try {
    audioCtx = ensureAudioContext();
    if (!audioCtx) return;
    if (audioCtx.state === "suspended") void audioCtx.resume();
    const t0 = audioCtx.currentTime;
    const tone = (freq: number, at: number, dur: number, type: OscillatorType, vol = 0.05) => {
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0 + at);
      gain.gain.setValueAtTime(0.0001, t0 + at);
      gain.gain.exponentialRampToValueAtTime(vol, t0 + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t0 + at);
      osc.stop(t0 + at + dur + 0.05);
    };
    if (rarity === "common") {
      tone(523, 0, 0.16, "sine");
    } else if (rarity === "rare") {
      tone(659, 0, 0.16, "sine");
      tone(880, 0.12, 0.24, "sine");
    } else {
      tone(784, 0, 0.18, "triangle", 0.06);
      tone(988, 0.11, 0.18, "triangle", 0.06);
      tone(1175, 0.22, 0.22, "triangle", 0.06);
      tone(1568, 0.34, 0.42, "sine", 0.055);
      try { navigator.vibrate?.([30, 40, 60]); } catch { /* 唔支援就算 */ }
    }
  } catch {
    /* 音效開唔到唔影響遊戲 */
  }
}

export function playDismantleCue(enabled: boolean) {
  if (!enabled || typeof window === "undefined") return;
  try {
    audioCtx = ensureAudioContext();
    if (!audioCtx) return;
    if (audioCtx.state === "suspended") void audioCtx.resume();
    const t0 = audioCtx.currentTime;
    [1319, 1760].forEach((freq, i) => {
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(freq, t0 + i * 0.07);
      gain.gain.setValueAtTime(0.0001, t0 + i * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.022, t0 + i * 0.07 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.07 + 0.14);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t0 + i * 0.07);
      osc.stop(t0 + i * 0.07 + 0.2);
    });
  } catch {
    /* 音效開唔到唔影響遊戲 */
  }
}
