// 夜巡香港 — 內容資料檔
// 更新原則：加地點／技能／裝備／每日事件 = 喺呢度加資料，唔改引擎 code。
// 全部地點同傳聞經虛構化處理，講明係街坊傳聞，唔影射真實人物。

export type ClassId = "patrol" | "medium" | "reporter";
export type Weakness = "light" | "voice" | "object";

export interface ClassDef {
  id: ClassId;
  name: string;
  title: string;
  desc: string;
  base: { courage: number; knowledge: number; luck: number };
  specialName: string;
  specialDesc: string;
  branchName: string;
  lockedBranchName: string;
}

export const CLASSES: ClassDef[] = [
  {
    id: "patrol",
    name: "夜巡員",
    title: "守夜嘅人",
    desc: "黑貓夜巡員，巡邏外套加電筒。膽量最高，新手推薦；職業特性：入場即揭示怪事弱點。",
    base: { courage: 24, knowledge: 7, luck: 5 },
    specialName: "電筒巡邏",
    specialDesc: "強光掃過全場：揭示弱點，怨氣 −10",
    branchName: "守夜分支",
    lockedBranchName: "追蹤分支",
  },
  {
    id: "medium",
    name: "通靈師",
    title: "聽回聲嘅人",
    desc: "黑貓通靈師，符籙披肩加鈴鐺。知識最高，膽量要小心用；職業特性：調查成功真相額外 +3、安撫成功率 +10%。",
    base: { courage: 18, knowledge: 11, luck: 5 },
    specialName: "聆聽回聲",
    specialDesc: "免費深入調查：真相 +22，揭示弱點",
    branchName: "聆聽分支",
    lockedBranchName: "媒介分支",
  },
  {
    id: "reporter",
    name: "記者",
    title: "查證嘅人",
    desc: "黑貓記者，相機加記者證加帽。運氣最好；職業特性：檔案獎勵加成，結案經驗同夜巡幣 +15%。",
    base: { courage: 20, knowledge: 9, luck: 8 },
    specialName: "採訪街坊",
    specialDesc: "街坊俾料又打氣：膽量回復 6，真相 +10",
    branchName: "查證分支",
    lockedBranchName: "街坊分支",
  },
];

export interface SkillDef {
  id: string;
  classId: ClassId;
  /** 分支名：每職業 3 分支，每分支 5 節點逐層解鎖 */
  branch: string;
  tier: 1 | 2 | 3 | 4 | 5;
  name: string;
  desc: string;
  kind: "線索" | "生存" | "化解";
  /** 主動技（戰鬥按鈕，每場一次）／探索技能（街道靈視等）／連鎖（連續換招加成） */
  tag?: "主動" | "探索" | "連鎖";
  /** 三圍被動加成，derivedStats 即時計 */
  fx?: { courage?: number; knowledge?: number; luck?: number };
}

// 技能樹拓展：每職業 3 分支 × 5 節點 = 15 節點，跨系混搭（其他職業分支都學得，
// 逐層解鎖照跟分支鏈），洗點平價（RESPEC_COST），4 個主動技分佈喺分支深層，
// 連鎖節點強化連續換招，探索節點強化靈視同街道收益。
export const SKILL_BRANCHES: { classId: ClassId; branch: string; desc: string }[] = [
  { classId: "patrol", branch: "守夜", desc: "膽量同捱打，企硬唔走" },
  { classId: "patrol", branch: "追蹤", desc: "強光同調查，逼怪事現形" },
  { classId: "patrol", branch: "街巷探索", desc: "靈視、夜巷同連鎖身法" },
  { classId: "medium", branch: "聆聽", desc: "安撫同真相，聽回聲解結" },
  { classId: "medium", branch: "媒介", desc: "專注同弱點，借回聲出手" },
  { classId: "medium", branch: "靈感探索", desc: "靈視偵測同連鎖共鳴" },
  { classId: "reporter", branch: "查證", desc: "推理同檔案，查到水落石出" },
  { classId: "reporter", branch: "街坊", desc: "人情同獎勵，街坊俾料" },
  { classId: "reporter", branch: "檔案探索", desc: "街道耳目同連鎖快門" },
];

export const SKILLS: SkillDef[] = [
  // 夜巡員 — 守夜
  { id: "p1", classId: "patrol", branch: "守夜", tier: 1, name: "夜更體質", desc: "膽量上限 +3", kind: "生存", fx: { courage: 3 } },
  { id: "p2", classId: "patrol", branch: "守夜", tier: 2, name: "唔驚黑", desc: "怪事反擊傷害 −1", kind: "生存" },
  { id: "p3", classId: "patrol", branch: "守夜", tier: 3, name: "鐵膽", desc: "每場免疫一次怨氣爆發", kind: "生存" },
  { id: "p5", classId: "patrol", branch: "守夜", tier: 4, name: "更樓守護者", desc: "膽量上限 +3、知識 +1", kind: "生存", fx: { courage: 3, knowledge: 1 } },
  { id: "p14", classId: "patrol", branch: "守夜", tier: 5, name: "守夜人", desc: "膽量上限 +4、運氣 +1，企到天光都唔走", kind: "生存", fx: { courage: 4, luck: 1 } },
  // 夜巡員 — 追蹤
  { id: "p4", classId: "patrol", branch: "追蹤", tier: 1, name: "巡邏路線", desc: "每日夜巡獎勵 +50%", kind: "線索" },
  { id: "p6", classId: "patrol", branch: "追蹤", tier: 2, name: "全港夜巡", desc: "調查成功時真相額外 +6", kind: "線索" },
  { id: "p8", classId: "patrol", branch: "追蹤", tier: 3, name: "追蹤直覺", desc: "調查成功率 +10%", kind: "線索" },
  { id: "p9", classId: "patrol", branch: "追蹤", tier: 4, name: "強光專精", desc: "攻擊怨氣額外 −4", kind: "生存" },
  { id: "p10", classId: "patrol", branch: "追蹤", tier: 5, name: "強光爆發", desc: "主動技（每場一次）：怨氣 −26、揭示弱點、打斷蓄力", kind: "生存", tag: "主動" },
  // 夜巡員 — 街巷探索
  { id: "p11", classId: "patrol", branch: "街巷探索", tier: 1, name: "靈視延長", desc: "探索：靈視開眼時間 +4 秒", kind: "線索", tag: "探索" },
  { id: "p12", classId: "patrol", branch: "街巷探索", tier: 2, name: "夜巷熟路", desc: "探索：街頭異變經驗 +6", kind: "線索", tag: "探索" },
  { id: "p13", classId: "patrol", branch: "街巷探索", tier: 3, name: "連鎖身法", desc: "連鎖：連續換招嘅連鎖加成加倍", kind: "生存", tag: "連鎖" },
  { id: "p7", classId: "patrol", branch: "街巷探索", tier: 4, name: "貓道飛簷", desc: "探索：運氣 +2，貓道同簷篷行到飛起", kind: "線索", tag: "探索", fx: { luck: 2 } },
  { id: "p15", classId: "patrol", branch: "街巷探索", tier: 5, name: "更樓燈塔", desc: "專屬技每場可用次數 +1", kind: "生存" },
  // 通靈師 — 聆聽
  { id: "m1", classId: "medium", branch: "聆聽", tier: 1, name: "靜心", desc: "安撫成功率 +15%", kind: "化解" },
  { id: "m3", classId: "medium", branch: "聆聽", tier: 2, name: "共情", desc: "安撫成功額外真相 +8", kind: "化解" },
  { id: "m4", classId: "medium", branch: "聆聽", tier: 3, name: "未了心願", desc: "真相結局門檻降至 80", kind: "化解" },
  { id: "m6", classId: "medium", branch: "聆聽", tier: 4, name: "通靈大師", desc: "真相結局獎勵 +50%", kind: "化解" },
  { id: "m14", classId: "medium", branch: "聆聽", tier: 5, name: "聽風者", desc: "知識 +2、膽量上限 +2", kind: "化解", fx: { knowledge: 2, courage: 2 } },
  // 通靈師 — 媒介
  { id: "m2", classId: "medium", branch: "媒介", tier: 1, name: "回聲重播", desc: "特殊技每場可用 2 次", kind: "線索" },
  { id: "m5", classId: "medium", branch: "媒介", tier: 2, name: "靈感", desc: "知識 +3", kind: "線索", fx: { knowledge: 3 } },
  { id: "m8", classId: "medium", branch: "媒介", tier: 3, name: "回聲定位", desc: "入場真相 +6", kind: "線索" },
  { id: "m9", classId: "medium", branch: "媒介", tier: 4, name: "安撫專精", desc: "安撫成功率再 +10%", kind: "化解" },
  { id: "m10", classId: "medium", branch: "媒介", tier: 5, name: "回聲共鳴", desc: "主動技（每場一次）：真相 +18、專注 +2、打斷蓄力", kind: "化解", tag: "主動" },
  // 通靈師 — 靈感探索
  { id: "m11", classId: "medium", branch: "靈感探索", tier: 1, name: "靈視偵測", desc: "探索：靈視耗體力減半、時間 +2 秒", kind: "線索", tag: "探索" },
  { id: "m12", classId: "medium", branch: "靈感探索", tier: 2, name: "靜心結界", desc: "怪事反擊傷害 −1", kind: "生存" },
  { id: "m13", classId: "medium", branch: "靈感探索", tier: 3, name: "連鎖共鳴", desc: "連鎖：連續換招嘅連鎖加成加倍", kind: "化解", tag: "連鎖" },
  { id: "m7", classId: "medium", branch: "靈感探索", tier: 4, name: "夢入舊巷", desc: "探索：知識 +2、運氣 +1", kind: "線索", tag: "探索", fx: { knowledge: 2, luck: 1 } },
  { id: "m15", classId: "medium", branch: "靈感探索", tier: 5, name: "靈視衝擊", desc: "主動技（每場一次）：真相 +14、怨氣 −12、打斷蓄力；連鎖 2 層以上額外真相 +10、怨氣 −10", kind: "化解", tag: "主動" },
  // 記者 — 查證
  { id: "r1", classId: "reporter", branch: "查證", tier: 1, name: "翻舊報紙", desc: "入場真相 +8", kind: "線索" },
  { id: "r2", classId: "reporter", branch: "查證", tier: 2, name: "交叉核實", desc: "調查失敗唔會俾怪事反擊", kind: "線索" },
  { id: "r4", classId: "reporter", branch: "查證", tier: 3, name: "獨家猛料", desc: "入場直接揭示怪事弱點", kind: "線索" },
  { id: "r6", classId: "reporter", branch: "查證", tier: 4, name: "調查報道", desc: "真相結局額外經驗 +40", kind: "化解" },
  { id: "r14", classId: "reporter", branch: "查證", tier: 5, name: "總編輯眼", desc: "知識 +2、運氣 +2", kind: "線索", fx: { knowledge: 2, luck: 2 } },
  // 記者 — 街坊
  { id: "r3", classId: "reporter", branch: "街坊", tier: 1, name: "檔案室", desc: "結局獎勵 +30%", kind: "線索" },
  { id: "r5", classId: "reporter", branch: "街坊", tier: 2, name: "線人網絡", desc: "運氣 +3", kind: "化解", fx: { luck: 3 } },
  { id: "r8", classId: "reporter", branch: "街坊", tier: 3, name: "線人快訊", desc: "入場專注 +1（上限 4）", kind: "線索" },
  { id: "r9", classId: "reporter", branch: "街坊", tier: 4, name: "快門連拍", desc: "攻擊時真相額外 +3", kind: "線索" },
  { id: "r10", classId: "reporter", branch: "街坊", tier: 5, name: "獨家快門", desc: "主動技（每場一次）：真相 +12、膽量 +4、下次推理排除一個錯選項、打斷蓄力", kind: "化解", tag: "主動" },
  // 記者 — 檔案探索
  { id: "r11", classId: "reporter", branch: "檔案探索", tier: 1, name: "街坊耳目", desc: "探索：拾取收集同異變夜巡幣 +5", kind: "線索", tag: "探索" },
  { id: "r12", classId: "reporter", branch: "檔案探索", tier: 2, name: "檔案索引", desc: "真相結局額外經驗 +20", kind: "線索" },
  { id: "r13", classId: "reporter", branch: "檔案探索", tier: 3, name: "連鎖快門", desc: "連鎖：連續換招嘅連鎖加成加倍", kind: "線索", tag: "連鎖" },
  { id: "r7", classId: "reporter", branch: "檔案探索", tier: 4, name: "舊區地圖", desc: "探索：運氣 +2、知識 +1", kind: "線索", tag: "探索", fx: { luck: 2, knowledge: 1 } },
  { id: "r15", classId: "reporter", branch: "檔案探索", tier: 5, name: "頭版頭條", desc: "結案獎勵再 +20%", kind: "化解" },
];

export type EnemyIntent = "approach" | "burst" | "veil" | "drain";

export const INTENT_LABEL: Record<
  EnemyIntent,
  { name: string; hint: string; shape: string; color: string; sound: string }
> = {
  approach: { name: "逼近", hint: "正常反擊（下面有按目前站位計嘅預計膽量損失）", shape: "●", color: "#00e5ff", sound: "低沉單音" },
  burst: { name: "蓄力爆發", hint: "▲危險：未打斷反擊 ×2；攻擊／安撫成功／專屬技／主動技／必殺／職業解法／閃避統一打斷，調查同安撫失敗唔打斷；入掩體減半", shape: "▲", color: "#ff2244", sound: "急促雙響" },
  veil: { name: "遮蔽真相", hint: "調查真相減半；調查嗰招唔打斷，怨靈出手時再抹走真相 4（掩體後唔抹）。唔調查就只受正常反擊", shape: "◆", color: "#c77dff", sound: "下行霧音" },
  drain: { name: "吸取膽量", hint: "未打斷：反擊 +2、怨氣回復 8；打斷招式（攻擊／安撫成功／專屬技／主動技／必殺／職業解法／閃避）統一阻止，只受正常反擊", shape: "▼", color: "#ffb02e", sound: "低頻吸氣聲" },
};

export interface DeductionDef {
  question: string;
  options: string[];
  correctIndex: number;
  explain: string;
}

export interface LocationDef {
  id: string;
  name: string;
  district: string;
  era: string;
  rumor: string;
  taboo: string;
  intro: string;
  enemyName: string;
  enemyDesc: string;
  resentment: number;
  attack: number;
  weakness: Weakness;
  weaknessHint: string;
  xp: number;
  coins: number;
  dropId: string;
  recommendedLevel: number;
  intentPattern: EnemyIntent[];
  clues: string[];
  deductions: DeductionDef[];
  ruleId: "last-train" | "lamp-guard" | "sea-wind" | "maze" | "long-road" | "thick-fog";
  ruleName: string;
  ruleDesc: string;
  innerTruth: string;
  testimonyQuestId: string;
  testimonyHint: string;
  /** 線索技能：調查揭露 2 條線索後解鎖，每場用一次 */
  clueSkill: { name: string; desc: string; effect: "claw" | "talisman" | "answer" | "unlock" | "rest" | "call-name" };
  /** 本章要查清嘅核心問題（案件卷宗顯示，主案做深唔靠堆怪） */
  deepGoal: string;
  /** 職業獨有線索解法：同一宗案，三種職業三種查法，每場用一次 */
  classSolutions: Record<ClassId, { name: string; desc: string; log: string }>;
  /** 黑貓私心弱點貫穿線：每宗案怪事都會戳中黑貓「驚冇人等佢」嘅私心，逐宗揭開 */
  catSecret: string;
  /** 香港夜間規律入解謎：收舖次序／小巴尾班／看更換班，戰鬥中推理一次 */
  nightRule: {
    title: string;
    rhythm: string;
    /** 預告信號：規律時刻前 10-25 秒喺街道出現，俾玩家觀察次序先入案 */
    signal: string;
    /** 三段預告：遠兆（次序開始）→ 近兆（行到中段）→ 規律時刻（次序行完），街道上逐段出現 */
    stages: [string, string, string];
    question: string;
    options: string[];
    correctIndex: number;
    explain: string;
  };
  truthEnding: string;
  hardEnding: string;
  codexPage: string;
  boss?: boolean;
}

export const WEAKNESS_LABEL: Record<Weakness, string> = {
  light: "怕光 — 揭示後攻擊大增",
  voice: "怕聲 — 揭示後安撫大增",
  object: "牽掛舊物 — 揭示後調查真相大增",
};

export const LOCATIONS: LocationDef[] = [
  {
    id: "choihung",
    name: "彩虹站中間路軌",
    district: "九龍 · 黃大仙區",
    era: "傳聞年代：九十年代起",
    rumor:
      "街坊講，尾班車之後，中間嗰條唔用嘅路軌會傳出好輕嘅腳步聲，好似有人喺度等一班永遠唔會到嘅車。呢個係傳聞，遊戲入面調查就好，現實唔好闖入路軌範圍。",
    taboo: "禁忌講法：唔好喺月台邊數腳步聲，數到第七下就要停——停低嗰下，佢會等你應佢。",
    intro:
      "凌晨一點，月台空無一人。彩虹磚牆喺燈光下泛住舊色，中間路軌深處傳嚟一下、兩下腳步聲——但嗰度根本冇人行得。",
    enemyName: "月台回聲",
    enemyDesc: "一團喺路軌霧氣入面徘徊嘅回聲，唔斷重複住等車嘅動作。",
    resentment: 90,
    attack: 1,
    weakness: "light",
    weaknessHint: "回聲喺燈光照到嘅地方會變淡——佢怕光。",
    xp: 70,
    coins: 55,
    dropId: "old-ticket",
    recommendedLevel: 1,
    intentPattern: ["approach", "approach", "burst", "approach", "veil", "approach", "burst", "drain"],
    clues: [
      "線索：腳步聲唔係跟住你，係喺中間路軌來回踱步，好似等緊啲乜。",
      "禁忌線索：你忍唔住跟住數——一下、兩下……數到第六下，腳步聲自己停咗，好似等緊你數第七下、等你應佢。街坊禁忌唔係嚇人：第七下唔出聲，佢就知你唔係佢等嗰個人，唔會追你。佢停低，係等緊一個人。",
      "線索：每逢月台燈光閃爍，腳步聲就會停一停，望向隧道口。",
      "線索：舊更表寫住，幾十年前尾班車係凌晨一點十七分開出。",
      "線索：回聲重複嘅動作，係望錶、望隧道、再望錶。",
    ],
    deductions: [
      {
        question: "推理：月台回聲嘅腳步聲，究竟係咩一回事？",
        options: [
          "佢跟住你行，想捉你入路軌",
          "佢喺度等一班車，來回踱步等到而家",
          "只係隧道風聲吹出嚟嘅錯覺",
        ],
        correctIndex: 1,
        explain: "腳步係來回踱步，唔係追人——佢等緊一班永遠唔到嘅尾班車。",
      },
      {
        question: "推理：要令回聲真正停低，最啱嘅做法係？",
        options: [
          "用強光大聲趕走佢",
          "封住中間路軌，唔俾佢再行",
          "陪佢等到尾班車「到站」嗰一刻，送佢上車",
        ],
        correctIndex: 2,
        explain: "佢怕光，因為燈光似車頭燈。陪佢等到「車」到，執念先解得開。",
      },
      {
        question: "推理（終局）：如果回聲等嘅唔止係車，你會點送佢走？",
        options: [
          "大聲叫佢唔好再等，快啲走",
          "讀出檔案入面嗰個約定好嘅名，替嗰個人講一句「我嚟咗」",
          "封住月台，唔俾任何人再入嚟",
        ],
        correctIndex: 1,
        explain: "佢等嘅係一個人。替嗰個人應一句，約定先算完成，腳步聲先肯停。",
      }
    ],
    ruleId: "last-train",
    ruleName: "尾班車倒數",
    ruleDesc: "弱點強光傷害額外 +6，但天光警戒提早升溫（第 8 回合起，唔係硬 Game Over，獎勵同步加成）。",
    innerTruth: "裏真相：回聲等嘅唔係車，係一個約定咗喺月台等佢嘅人。你喺檔案入面搵到嗰個名，輕輕讀出嚟——腳步聲停低，月台深處好似有人笑咗一聲，先至散去。",
    testimonyQuestId: "sq-tea",
    testimonyHint: "阿昌證詞：後巷腳印去到牆邊就冇咗——等緊嘅嘢，唔係追人嗰種。",
    clueSkill: { name: "濕腳印貓爪", desc: "跟住濕腳印出爪：怨氣 −20，打斷蓄力", effect: "claw" },
    deepGoal: "查清腳步聲等緊邊個——係等車，定等一個約定好嘅人。",
    classSolutions: {
      patrol: { name: "電筒掃月台邊線", desc: "強光掃過中間路軌，揭示弱點、打斷蓄力，怨氣 −14（怕光弱點額外 −8）", log: "你㩒著電筒沿月台邊線慢慢掃，濕腳印喺光入面一格格浮現，腳步聲第一次亂咗節奏。" },
      medium: { name: "聽腳步聲嘅停頓", desc: "靜心聽回聲停頓位：真相 +14，揭露下一條線索", log: "鈴鐺靜落嚟，你聽到腳步聲每行七步就停一停——嗰個停頓，係望住隧道口等緊一個人。" },
      reporter: { name: "查尾班車舊更表", desc: "翻查舊更表核實時間：真相 +8、專注 +2，下一次推理排除一個錯選項", log: "你翻出舊更表對照街坊講法，凌晨一點十七分呢個時間對得上，邊個講法係吹水即刻分得出。" },
    },
  catSecret:
    "回聲數腳步聲，數到第七下就停。黑貓耳仔一抖——佢自己都唔敢數到第七下。第七下，係以前有人返屋企嗰陣，喺門口停低掏鎖匙嘅聲音。黑貓唔講，淨係企定陪回聲等。",
  nightRule: {
    title: "尾班車後嘅收舖次序",
    rhythm: "月台夜晚有固定次序：尾班車開走之後，清潔阿姐先熄廣告燈箱，再閂閘機，最後先熄月台大燈。次序唔會亂。",
    signal: "遠處傳嚟閘機「嘟」一聲，廣告燈箱開始逐塊熄——收舖次序就快行到月台大燈嗰步。",
    stages: ["遠兆：尾班車入隧道嘅風聲先到，月台廣告燈箱仲全亮，收舖次序未開始。", "近兆：閘機「嘟」一聲，廣告燈箱開始逐塊熄，次序行緊去月台大燈嗰步。", "規律時刻：廣告燈箱熄晒、閘機閂好，月台大燈未熄——光暗啱啱似車頭燈照入嚟，腳步聲最清楚。"],
    question: "夜間規律推理：回聲嘅腳步聲，喺邊個時刻最清楚？",
    options: [
      "廣告燈箱熄咗、月台大燈未熄嗰陣——光暗啱啱好似車頭燈照入嚟",
      "閘機閂晒之後，因為成個月台得返佢一個",
      "尾班車開走嗰一秒，之後就完全冇聲",
    ],
    correctIndex: 0,
    explain: "廣告燈箱熄、大燈未熄嗰陣，月台光暗最似有車入站。回聲就係喺嗰一刻企起身望隧道——佢等嘅時刻，係收舖次序入面嗰個空檔。",
  },
    truthEnding:
      "真相：回聲只係一段被遺忘嘅日常——幾十年前每晚同一時間，有人喺度等尾班車返屋企。你陪佢等到「車」到，腳步聲終於停低，月台回復安靜。",
    hardEnding: "你用強光同膽量逼退咗回聲。月台靜咗，但你唔知佢等緊乜——檔案仲差一頁。",
    codexPage:
      "檔案頁：中間路軌嘅傳聞多數嚟自尾班車後嘅回聲同隧道風聲。街坊講法一代傳一代，真假冇人證實到；可以肯定嘅係，夜晚嘅月台確實特別靜，靜到聽到自己嘅腳步。",
  },
  {
    id: "namkoo",
    name: "灣仔南固臺",
    district: "港島 · 灣仔山邊",
    era: "傳聞年代：戰後至今",
    rumor:
      "山邊舊宅嘅傳聞講咗幾十年：夜晚遠望，總有一扇窗透出燈光。遊戲只喺公共街道視角調查，現實唔好闖入私人範圍。",
    taboo: "禁忌講法：喺山邊唔好大聲叫人全名，舊宅會「應」你。",
    intro:
      "灣仔夜街，冰室、麻雀館、大押嘅霓虹招牌一塊接一塊。你企喺街口，隔住鐵閘同大樹望向山邊舊宅。明明冇人住，二樓嗰扇窗偏偏亮住一盞暖黃嘅燈，仲好似有人影行過。",
    enemyName: "山邊舊宅嘅燈",
    enemyDesc: "一盞唔肯熄嘅燈，守住一間冇人返嚟嘅屋。",
    resentment: 90,
    attack: 2,
    weakness: "object",
    weaknessHint: "燈光圍住一件舊物打轉——搵到佢牽掛嘅嘢，先解得開。",
    xp: 110,
    coins: 80,
    dropId: "compass",
    recommendedLevel: 2,
    intentPattern: ["approach", "veil", "burst", "approach", "drain", "veil", "burst", "approach"],
    clues: [
      "線索：燈光唔係亂咁亮，係圍住二樓窗邊一張舊書枱打轉。",
      "線索：街坊講，舊宅主人走嗰晚，喺書枱留低咗一封冇寄出嘅信。",
      "線索：燈光每晚同一時間亮起，係當年約定「等我返嚟」嘅時間。",
      "線索：信封上面嘅地址，係一個已經唔存在嘅舊地名。",
    ],
    deductions: [
      {
        question: "推理：山邊舊宅盞燈，守住嘅究竟係咩？",
        options: [
          "一箱埋喺屋入面嘅金銀財寶",
          "一封未寄出嘅信，同一個未兌現嘅承諾",
          "一幅值錢嘅古畫",
        ],
        correctIndex: 1,
        explain: "燈圍住書枱打轉，守嘅係封信同句「等我返嚟」。",
      },
      {
        question: "推理：要令盞燈熄滅，應該點做？",
        options: [
          "入屋拎走封信，燒咗佢",
          "喺街口將信嘅內容讀俾夜風聽，替佢寄出呢句說話",
          "用強光照到佢自己熄",
        ],
        correctIndex: 1,
        explain: "唔使闖入。喺公共街道讀出信意，承諾傳到，燈自然熄。",
      },
      {
        question: "推理（終局）：封信最後應該點處理，先對得住守燈嗰份心意？",
        options: [
          "燒咗封信，一了百了",
          "將信意寫入檔案，喺街口讀俾夜風聽，替佢寄出",
          "拎封信去賣俾收藏家",
        ],
        correctIndex: 1,
        explain: "燈守嘅係一句未寄出嘅說話。讀出嚟、記低佢，承諾先算傳到。",
      }
    ],
    ruleId: "lamp-guard",
    ruleName: "燈光守護",
    ruleDesc: "安撫失敗怨氣 +8（唔係 +4）；調查成功額外真相 +4。",
    innerTruth: "裏真相：封信其實寄出過，係收信人搬走咗，信退返嚟。燈守嘅唔係遺憾，係一句講唔出口嘅「我返嚟喇」。你將退信嘅故事寫入檔案，山邊再冇燈亮起。",
    testimonyQuestId: "sq-granny",
    testimonyHint: "陳婆婆證詞：舊地名同信封地址對得上——守住嘅係一句說話，唔係財寶。",
    clueSkill: { name: "燒符續符", desc: "燒一張符續上線索：真相 +15、專注 +2，打斷蓄力", effect: "talisman" },
    deepGoal: "查清盞燈守住封信定守住一句說話，唔闖入私人範圍都解得開。",
    classSolutions: {
      patrol: { name: "街口巡邏燈位", desc: "喺公共街道巡視燈光角度：揭示弱點、打斷蓄力，怨氣 −14", log: "你沿街口行咗一圈，記低燈光每晚亮起嘅角度——唔係亂亮，係照住書枱嗰個方向。" },
      medium: { name: "聽舊宅嘅回聲", desc: "隔住鐵閘聽屋入面嘅靜：真相 +14，揭露下一條線索", log: "你企喺鐵閘外靜心聽，屋入面冇腳步聲，得一張紙俾風吹郁嘅聲——守住嘅係一封信。" },
      reporter: { name: "查舊地名檔案", desc: "查舊報紙同舊地名對照信封地址：真相 +8、專注 +2，下一次推理排除一個錯選項", log: "你翻舊報紙查到嗰個消失咗嘅舊地名，同信封地址完全對上，傳聞入面邊部分係真即刻清楚。" },
    },
  catSecret:
    "山邊盞燈每晚同一時間亮起，黑貓望住嗰扇窗，尾巴捲到實一實。佢以前都有一扇窗，每晚亮住燈等佢返去食飯。窗仲喺度，燈冇再亮過。黑貓唔講，淨係陪盞燈企到天光。",
  nightRule: {
    title: "看更換班敲鑼",
    rhythm: "山邊大廈看更每兩個鐘換一次班，交更嗰陣要敲三下更鑼，成條街都聽到。敲完鑼，新看更先開始巡樓。",
    signal: "山邊傳嚟更鑼試敲嘅悶響，看更就快交更，敲足三下之前成條街都會靜一靜。",
    stages: ["遠兆：山邊大廈走廊燈逐層亮起，新看更拎住更簿行緊嚟交更。", "近兆：更鑼試敲一下悶響，成條街靜一靜，等敲足三下。", "規律時刻：更鑼敲足三下，舊宅盞燈就喺第三下嗰陣亮起，次序對得上。"],
    question: "夜間規律推理：舊宅盞燈亮起嘅時間，同邊樣規律對得上？",
    options: [
      "同月亮升起嘅時間對得上",
      "同看更換班敲鑼嘅時間對得上——敲完三下，燈就亮",
      "同山邊野狗吠嘅時間對得上",
    ],
    correctIndex: 1,
    explain: "燈係跟住更鑼亮嘅。以前屋入面嘅人，就係聽到敲鑼聲先開燈等——等嗰個人，係夜晚先返到屋企嘅看更。",
  },
    truthEnding:
      "真相：燈守住嘅係一封未寄出嘅信同一個承諾。你喺街坊口中拼湊出成件事，將信嘅內容讀俾夜風聽——燈，終於熄咗。",
    hardEnding: "你喺街口同燈光對峙到天光，佢退咗，但封信嘅故事你仲未查清。",
    codexPage:
      "檔案頁：山邊舊宅係灣仔著名嘅傳聞地點，講法版本多到數唔晒，冇一個經得起查證。真正值得記錄嘅，係幾代街坊點樣用故事記住一棟建築。",
  },
  {
    id: "wahfu",
    name: "華富邨海邊夜話",
    district: "港島 · 南區海邊屋邨",
    era: "傳聞年代：七十年代起",
    rumor:
      "街坊講，海邊屋邨夜晚會聽到有人喺海堤邊講嘢，行近就得返海浪聲。遊戲只喺公共海濱調查，現實夜晚去海邊請注意安全。",
    taboo: "禁忌講法：海堤邊唔好應陌生人叫你個名，海風會記住把聲。",
    intro:
      "海風帶住鹹味吹過嚟，屋邨窗口一格格亮住。海堤欄杆邊，你聽到有人用好舊嘅口音講：「……返嚟食飯喇……」但欄杆邊一個人都冇，得海浪拍岸。",
    enemyName: "海堤邊嘅叫喚",
    enemyDesc: "一把俾海風吹散又聚返嘅聲音，圍住海堤打轉。",
    resentment: 95,
    attack: 2,
    weakness: "voice",
    weaknessHint: "叫喚對回應有反應——用街坊嘅講法應佢，先至停得低。",
    xp: 140,
    coins: 100,
    dropId: "postcard",
    recommendedLevel: 3,
    intentPattern: ["approach", "drain", "veil", "burst", "approach", "drain", "burst", "veil"],
    clues: [
      "線索：叫喚嘅內容嚟嚟去去都係同一句，係叫人返屋企食飯。",
      "線索：海風大嗰陣把聲最清楚，風停嗰陣反而散晒。",
      "線索：舊街坊講，以前有個婆婆每晚喺海堤等出海嘅仔返嚟。",
      "線索：叫喚停低嘅位置，正對住一格仲亮住燈嘅窗口。",
    ],
    deductions: [
      {
        question: "推理：海堤邊嘅叫喚，係邊個嘅聲音？",
        options: [
          "海入面嘅嘢學人講嘢，引人落水",
          "一個等仔返屋企食飯嘅婆婆，句說話俾海風留住咗",
          "對面海嘅廣播聲傳過嚟",
        ],
        correctIndex: 1,
        explain: "同一句「返嚟食飯」，係等咗好多年嘅一句說話。",
      },
      {
        question: "推理：點樣先令叫喚停低？",
        options: [
          "大聲喝止佢，唔好再叫",
          "用街坊嘅口吻應佢一句「返嚟喇」，替佢等到嗰個人",
          "封住海堤，唔俾人行近",
        ],
        correctIndex: 1,
        explain: "佢等緊一句回應。應佢，句說話先有結尾。",
      },
      {
        question: "推理（終局）：應完嗰句「返嚟喇」之後，仲欠邊一步？",
        options: [
          "即刻走，唔好再應",
          "望住嗰格亮燈窗口，等燈熄先離開，陪佢食完呢餐飯",
          "大聲叫窗口入面嘅人出嚟",
        ],
        correctIndex: 1,
        explain: "句說話要有人應、有人等到結尾。陪到燈熄，呢餐飯先算食完。",
      }
    ],
    ruleId: "sea-wind",
    ruleName: "海風節奏",
    ruleDesc: "每 3 回合海風送嚟專注 +1；但吸取膽量意圖更頻密。",
    innerTruth: "裏真相：婆婆等嘅仔其實返過嚟，嗰晚海堤邊兩母子食咗餐飯。叫喚留住嘅唔係遺憾，係嗰餐飯嘅餘溫。你應咗一句「返嚟喇」，海風入面好似有人笑住講「開飯」。",
    testimonyQuestId: "sq-pier",
    testimonyHint: "釣魚阿伯證詞：佢後生出海嗰陣，屋企人就係喺海堤咁叫佢返嚟食飯。",
    clueSkill: { name: "海風應聲", desc: "用街坊口吻應聲：怨氣 −20、真相 +12，打斷蓄力", effect: "answer" },
    deepGoal: "查清海風入面句「返嚟食飯」係邊個講、講俾邊個聽。",
    classSolutions: {
      patrol: { name: "巡海堤燈位", desc: "沿海堤巡視叫喚停低嘅位置：揭示弱點、打斷蓄力，怨氣 −14", log: "你沿海堤行咗一轉，叫喚停低嘅位置正對住一格亮燈窗口，唔係隨機出現。" },
      medium: { name: "聽海風入面嘅尾音", desc: "靜心分辨海風同人聲：真相 +14，揭露下一條線索", log: "你豎起耳仔，喺海浪聲入面分出嗰句說話嘅尾音——係一個婆婆嘅口音，溫柔到唔似嚇人。" },
      reporter: { name: "問海堤街坊", desc: "採訪海堤邊街坊核實舊事：真相 +8、專注 +2，下一次推理排除一個錯選項", log: "你問咗幾個夜釣街坊，講法互相印證：以前真係有個婆婆每晚喺度等仔返嚟。" },
    },
  catSecret:
    "海風入面嗰句「返嚟食飯」，黑貓聽到成身毛都豎起，唔係驚，係認得。以前都有人咁叫佢，企喺門口叫到佢肯返屋企為止。而家冇人叫喇，所以黑貓每晚自己出嚟巡——巡到有人叫佢為止。",
  nightRule: {
    title: "紅色小巴尾班車",
    rhythm: "海邊紅色小巴尾班車司機有個習慣：每晚喺海堤停低三分鐘，熄匙食支煙，等埋熟客先開車。幾十年都係咁，街坊都知。",
    signal: "海堤方向有紅色小巴打住死火燈慢慢埋站，司機就快熄匙停低嗰三分鐘。",
    stages: ["遠兆：海堤遠處有車燈轉彎，紅色小巴慢慢埋站，死火燈未打。", "近兆：小巴打住死火燈停低，司機未熄匙，仲望緊有冇熟客。", "規律時刻：司機熄匙停低嗰三分鐘，叫喚聲停喺正對亮燈窗口嘅位置。"],
    question: "夜間規律推理：叫喚停低嘅位置，點解正對住一格亮燈窗口？",
    options: [
      "因為嗰格窗口嘅人未瞓，叫喚俾燈光吸引",
      "因為小巴尾班車就係停喺嗰個位，落車嘅人抬頭就見到屋企窗口",
      "因為海風喺嗰個位會打轉，聲音聚喺度",
    ],
    correctIndex: 1,
    explain: "小巴停車位正對窗口，係以前出海嘅仔落車第一眼見到屋企嘅位置。叫喚停喺度，係等緊尾班車上面嗰個人。",
  },
    truthEnding:
      "真相：叫喚係一句俾海風留住嘅「返嚟食飯」。你用街坊口吻應咗一句，海浪聲入面，嗰句說話終於有咗結尾，慢慢散入夜海。",
    hardEnding: "你頂住海風逼退咗叫喚。海堤靜咗，但嗰句說話仲喺風入面打轉。",
    codexPage:
      "檔案頁：海邊屋邨嘅傳聞，多數同海風、回聲同等候有關。科學解釋係風聲同建築反射；街坊解釋係「海記得每一句說話」。邊個啱，留俾你判斷。",
  },
  {
    id: "kowloon",
    name: "九龍城寨記憶巷",
    district: "九龍 · 城寨舊址一帶",
    era: "傳聞年代：城寨清拆前後",
    rumor:
      "街坊講，城寨拆咗之後，夜晚行過舊址附近嘅後巷，會聽到好熱鬧嘅市集聲，轉個彎就冇晒。呢個係城市記憶傳聞，遊戲入面調查就好。",
    taboo: "禁忌講法：喺舊巷入面唔好數門牌，數唔晒嘅門牌會帶你行錯路。",
    intro:
      "後巷窄到兩邊牆好似貼埋一齊。明明係深夜，你聽到剁肉聲、叫賣聲、麻雀聲，熱鬧到好似成個城寨返咗嚟。黑貓耳仔豎起——聲音入面，冇一個係而家嘅人。",
    enemyName: "城寨嘅市集聲",
    enemyDesc: "一整座消失咗嘅城市嘅聲音，喺巷入面重演緊日常。",
    resentment: 100,
    attack: 2,
    weakness: "object",
    weaknessHint: "市集聲圍住一件舊物打轉——搵到佢嘅錨點，先解得開。",
    xp: 180,
    coins: 125,
    dropId: "city-key",
    recommendedLevel: 4,
    intentPattern: ["veil", "approach", "drain", "burst", "veil", "drain", "approach", "burst"],
    clues: [
      "線索：市集聲最清楚嘅位置，係一幅留低咗舊招牌痕跡嘅牆。",
      "線索：聲音入面有人叫「收檔喇」，跟住成個市集靜一靜。",
      "線索：舊街坊講，城寨最後一晚，大家約定「第日再見」。",
      "線索：牆腳有一把生鏽嘅舊鎖匙，形狀同邊度嘅門都唔啱。",
    ],
    deductions: [
      {
        question: "推理：城寨市集聲留低嘅原因係？",
        options: [
          "有人喺巷入面偷偷開夜市",
          "成座城嘅日常俾一句「第日再見」留住咗",
          "附近商場嘅廣播聲",
        ],
        correctIndex: 1,
        explain: "最後一晚嘅約定，將成個市集嘅聲音留喺咗巷入面。",
      },
      {
        question: "推理：點樣令市集聲安息？",
        options: [
          "用強光照散所有聲音",
          "跟住講一句「收檔喇，第日見」，替佢哋完成嗰晚嘅告別",
          "封住條巷，唔俾聲音傳出嚟",
        ],
        correctIndex: 1,
        explain: "佢哋等緊一句告別。講完，市集先肯散場。",
      },
      {
        question: "推理（終局）：把舊鎖匙真正開嘅係乜？",
        options: [
          "一間埋藏寶藏嘅密室",
          "一個約定：講完「第日見」，市集先肯散場",
          "城寨嘅總電掣房",
        ],
        correctIndex: 1,
        explain: "鎖匙開唔到任何門，開到嘅係嗰晚未講完嘅告別。",
      }
    ],
    ruleId: "maze",
    ruleName: "鬼打牆巷",
    ruleDesc: "怪事適應更快：同一招連用第 2 次就減半，要不斷換招。",
    innerTruth: "裏真相：把舊鎖匙開嘅唔係門，係城寨最後一晚鎖上嘅一個約定。你講完「第日見」，市集聲入面傳嚟好多把聲一齊應「第日見」，巷入面第一次真正靜落嚟。",
    testimonyQuestId: "sq-market",
    testimonyHint: "魚檔證詞：城寨街坊最後一晚，係用「第日見」代替再見。",
    clueSkill: { name: "舊鎖匙開鎖", desc: "用舊鎖匙開執念之鎖：揭示弱點、解除弱點封鎖、怨氣 −15，打斷蓄力", effect: "unlock" },
    deepGoal: "查清市集聲嘅錨點喺邊，點樣替成座城講完嗰句告別。",
    classSolutions: {
      patrol: { name: "巡巷口門牌", desc: "逐個門牌巡視搵聲音最清楚嘅牆：揭示弱點、打斷蓄力，怨氣 −14", log: "你唔數門牌，逐幅牆貼耳聽，市集聲最清楚嗰幅牆，留住舊招牌嘅痕跡。" },
      medium: { name: "聽市集聲嘅層次", desc: "分辨剁肉聲、叫賣聲邊樣先停：真相 +14，揭露下一條線索", log: "你靜心聽，發現所有聲音都圍住一句「收檔喇」打轉——成個市集等緊收檔嗰一刻。" },
      reporter: { name: "查城寨舊報道", desc: "翻舊報道核實最後一晚嘅約定：真相 +8、專注 +2，下一次推理排除一個錯選項", log: "舊報道寫住城寨最後一晚街坊點告別，同市集聲入面嘅講法對得上。" },
    },
  catSecret:
    "市集聲入面有人叫「收檔喇，第日見」，黑貓聽到耳仔耷低。佢以前住嗰度拆嗰陣，冇人同佢講第日見——一覺瞓醒，成間屋冇咗。黑貓唔講，淨係跟住市集聲，逐檔逐檔行到尾。",
  nightRule: {
    title: "街市收檔次序",
    rhythm: "街市收檔有固定次序：先收魚檔（要洗地），再收菜檔，跟住肉檔，最後先落鐵閘。邊檔先靜、邊檔後靜，老街坊一聽就知幾點。",
    signal: "街市嗰邊傳嚟洗地水聲同魚檔落閘聲，收檔次序已經開始行。",
    stages: ["遠兆：街市魚檔先落閘，洗地水聲傳出嚟，收檔次序開始行。", "近兆：菜檔跟住靜落嚟，剁肉聲仲響緊，肉檔未收。", "規律時刻：肉檔最後收、鐵閘落低，市集聲逐種停晒，次序行完。"],
    question: "夜間規律推理：市集聲入面，邊種聲係最後先停？",
    options: [
      "剁肉聲，因為肉檔最遲收",
      "叫賣聲，因為檔主叫到最後一刻",
      "鐵閘落閘聲——所有檔收晒，閘先落，市集先算散場",
    ],
    correctIndex: 2,
    explain: "收檔次序最後一步係落鐵閘。市集聲要等到鐵閘聲響起，先肯真正散場——嗰一聲，係成座城嘅告別。",
  },
    truthEnding:
      "真相：市集聲係成座城俾一句「第日再見」留住嘅日常。你輕輕講咗句「收檔喇，第日見」，熱鬧聲慢慢散去，後巷回復深夜嘅安靜。",
    hardEnding: "你喺巷入面同市集聲周旋到天光，聲音退咗，但嗰句告別仲未講出口。",
    codexPage:
      "檔案頁：城寨已經拆咗，但城市記憶唔會跟住拆。街坊講嘅市集聲，真假難分；可以肯定嘅係，好多人仲記得嗰度嘅日常。",
  },
  {
    id: "cuhk",
    name: "中大辮子路夜行",
    district: "新界 · 大學山路",
    era: "傳聞年代：校園傳聞多年",
    rumor:
      "學生之間流傳：夜晚行嗰條長長嘅山路，會覺得條路行極都行唔完，仲會聽到身後有腳步聲。呢個係校園傳聞，現實夜行請結伴同注意安全。",
    taboo: "禁忌講法：喺長路上面唔好回頭數路燈，數到最後一盞就會見到唔應該見嘅嘢。",
    intro:
      "山路長到望唔到盡頭，路燈一盞接一盞入霧。你行咗好耐，路牌仲係同一個。身後傳嚟腳步聲，你停，佢停；你行，佢跟住行——節奏同你一模一樣。",
    enemyName: "長路嘅腳步聲",
    enemyDesc: "一段行唔完嘅路，同一個永遠跟喺身後嘅腳步。",
    resentment: 100,
    attack: 3,
    weakness: "light",
    weaknessHint: "腳步聲喺路燈光圈入面會變慢——佢怕俾光照正。",
    xp: 220,
    coins: 155,
    dropId: "bookmark",
    recommendedLevel: 5,
    intentPattern: ["approach", "burst", "veil", "approach", "drain", "burst", "veil", "drain"],
    clues: [
      "線索：腳步聲嘅節奏同你完全一致，好似你自己嘅回聲。",
      "線索：每盞路燈下面，腳步聲都會輕一輕。",
      "線索：舊生講，條路最長嘅唔係距離，係考試週嘅夜晚。",
      "線索：路邊長椅上面，刻住一句「行埋呢段就到」。",
    ],
    deductions: [
      {
        question: "推理：身後嘅腳步聲，究竟係咩？",
        options: [
          "有人跟蹤你，準備落手",
          "你自己嘅腳步回聲，俾長路同疲倦放大咗",
          "山入面嘅動物跟住你",
        ],
        correctIndex: 1,
        explain: "節奏一模一樣——係回聲，亦係你自己嘅疲倦。",
      },
      {
        question: "推理：點樣行完呢條長路？",
        options: [
          "跑到最快，唔俾腳步聲跟上",
          "企喺路燈下面休息，承認攰，再一步步行埋佢",
          "回頭同腳步聲對質",
        ],
        correctIndex: 1,
        explain: "條路長嘅唔係距離，係唔肯停低嘅攰。休息，先行得完。",
      },
      {
        question: "推理（終局）：行完長路之後，你會留低乜俾下一個夜行嘅人？",
        options: [
          "乜都唔留，快啲走",
          "喺長椅邊加一句「攰就坐下，唔使驚」，俾下一個人",
          "警告所有人唔好夜晚行呢條路",
        ],
        correctIndex: 1,
        explain: "條路記得每一屆嘅夜晚。留一句說話，傳聞就由嚇人變成陪人。",
      }
    ],
    ruleId: "long-road",
    ruleName: "長路漫漫",
    ruleDesc: "調查真相額外 +4，但調查回合反擊 +1——行得越入，腳步越近。",
    innerTruth: "裏真相：長椅上面句「行埋呢段就到」，係一代代學生刻俾下一代嘅。你坐低休息嗰陣，腳步聲喺身邊停低，好似陪你坐咗一陣，先至散去。",
    testimonyQuestId: "sq-rooftop",
    testimonyHint: "天台證詞：晾衫繩上面嘅衫，係畢業生留低俾下一屆嘅「行埋呢段就到」。",
    clueSkill: { name: "長椅休息", desc: "坐低休息承認攰：膽量 +8、專注 +2，打斷蓄力", effect: "rest" },
    deepGoal: "查清腳步聲係邊個嘅，條長路點解行極都行唔完。",
    classSolutions: {
      patrol: { name: "電筒照路燈圈", desc: "強光照正路燈光圈邊緣：揭示弱點、打斷蓄力，怨氣 −14（怕光弱點額外 −8）", log: "電筒一照，腳步聲喺光圈邊緣慢落嚟——佢怕俾光照正，同你一樣攰。" },
      medium: { name: "聽腳步聲嘅呼吸", desc: "聽腳步聲入面有冇呼吸聲：真相 +14，揭露下一條線索", log: "你靜心聽，腳步聲冇呼吸，得回聲。嗰種攰，係你自己嘅。" },
      reporter: { name: "查舊生留言", desc: "翻查長椅刻字同舊生講法：真相 +8、專注 +2，下一次推理排除一個錯選項", log: "長椅上面刻住「行埋呢段就到」，係一代代學生留俾下一代嘅說話，唔係詛咒。" },
    },
  catSecret:
    "長路上面嘅腳步聲同黑貓自己嘅節奏一模一樣，黑貓行到一半停低，第一次承認：佢唔係唔攰，佢係唔敢停。停低，就會諗起冇人等佢返屋企。黑貓坐喺路燈下面，坐咗好耐。",
  nightRule: {
    title: "夜更校巴同路燈",
    rhythm: "大學夜更校巴每半個鐘一班，山路路燈跟住校巴時間逐盞熄：校巴經過之後，路燈一盞接一盞暗落嚟，下一班車嚟之前先再全亮。",
    signal: "山路遠處有校巴燈光轉彎，路燈就快跟住車尾逐盞暗落嚟。",
    stages: ["遠兆：山路遠處校巴燈光轉彎，路燈仲全亮，腳步聲照常。", "近兆：校巴經過，車尾嗰盞路燈開始暗，逐盞跟住落嚟。", "規律時刻：路燈跟住車尾逐盞暗晒，腳步聲喺光圈邊慢落嚟、停一停。"],
    question: "夜間規律推理：腳步聲喺邊個時刻會慢落嚟？",
    options: [
      "校巴經過、路燈全亮嗰陣——光圈入面，腳步聲會停一停",
      "路燈全熄嗰陣，因為睇唔到路",
      "半夜十二點正，因為鐘聲會嚇走佢",
    ],
    correctIndex: 0,
    explain: "校巴經過嗰陣路燈全亮，腳步聲喺光圈入面慢落嚟。以前夜行嘅學生，就係跟住校巴嘅燈，一段一段行完條長路。",
  },
    truthEnding:
      "真相：腳步聲係你自己嘅回聲，同埋唔肯停低嘅疲倦。你喺路燈下面坐低休息，腳步聲慢慢散去，條路忽然行得完喇。",
    hardEnding: "你咬緊牙關行出長路。腳步聲停喺霧入面，等緊下一個攰嘅人。",
    codexPage:
      "檔案頁：校園長路傳聞，版本多到數唔晒。科學解釋係回聲同疲勞；學生解釋係「條路記得每一屆嘅夜晚」。邊個啱，留俾你判斷。",
  },
  {
    id: "tuenmun",
    name: "屯門公路夜霧",
    district: "新界 · 沿海公路",
    era: "傳聞年代：八十年代起",
    rumor:
      "司機之間流傳：濃霧夜晚，公路彎位會出現一對紅色尾燈，跟住跟住就唔見咗。呢個係行車傳聞，現實揸車請專心路面，唔好追燈。",
    taboo: "禁忌講法：霧入面見到尾燈，唔好閃高燈，唔好跟太貼。",
    intro:
      "霧濃到睇唔到十米外。彎位深處，一對紅色尾燈靜靜亮起，唔行、唔停，好似等緊你跟上去。",
    enemyName: "霧入面嘅尾燈",
    enemyDesc: "Boss 級怪事。尾燈背後冇車，只有一段走唔出嘅夜路。",
    resentment: 115,
    attack: 3,
    weakness: "voice",
    weaknessHint: "尾燈對聲音有反應——叫醒佢，先至行得出霧。",
    xp: 260,
    coins: 200,
    dropId: "amulet",
    recommendedLevel: 6,
    intentPattern: ["veil", "burst", "approach", "drain", "burst", "veil", "drain", "burst"],
    clues: [
      "線索：尾燈背後冇車身，霧散少少嗰陣，燈後面係空嘅。",
      "線索：尾燈停低嘅位置，係當年一個已經取消咗嘅巴士站。",
      "線索：司機傳聞講，聽到有人叫站名，尾燈就會行前少少。",
      "線索：尾燈嘅節奏好似心跳，越接近天光跳得越急。",
    ],
    deductions: [
      {
        question: "推理：霧入面嘅尾燈，真正嘅本質係？",
        options: [
          "前面真係有一架慢車，你跟貼啲就追到",
          "純粹係霧氣折射嘅光學現象",
          "一段走唔出嘅歸途，尾燈等緊有人叫出目的地",
        ],
        correctIndex: 2,
        explain: "燈後冇車，佢停喺取消咗嘅巴士站——等緊一句目的地。",
      },
      {
        question: "推理：點樣先行得出呢片霧？",
        options: [
          "跟貼尾燈，佢去邊你去邊",
          "閃高燈警告佢讓路",
          "大聲讀出目的地同沿途路牌，帶佢返去天光嗰邊",
        ],
        correctIndex: 2,
        explain: "叫出站名尾燈就行前。讀出目的地，歸途先有終點。",
      },
      {
        question: "推理（終局）：讀出目的地嗰陣，應該用邊個名？",
        options: [
          "而家地圖上面嘅新名",
          "尾燈記得嗰個舊站名／舊村名",
          "隨便一個名都得，夠大聲就得",
        ],
        correctIndex: 1,
        explain: "佢等嘅係自己記得嗰個名。讀啱舊名，歸途先有終點。",
      }
    ],
    ruleId: "thick-fog",
    ruleName: "濃霧 Boss 機制",
    ruleDesc: "弱點只可以打 1 次就俾霧護住 2 回合；執念形態霧氣倒灌回復怨氣。",
    innerTruth: "裏真相：尾燈等嘅目的地，係一個已經消失嘅村口。你讀出舊村名嗰一刻，霧入面傳嚟一句「唔該，返到喇」，尾燈駛入晨光，再冇出現過。",
    testimonyQuestId: "sq-busstop",
    testimonyHint: "巴士站證詞：長椅上面刻住一個取消咗嘅站名——尾燈停嘅位置，就係嗰度。",
    clueSkill: { name: "搖鈴喚名", desc: "搖鈴叫出站名：真相 +18，打斷蓄力", effect: "call-name" },
    deepGoal: "查清尾燈停喺邊、等緊邊個站名，點樣帶佢返去天光嗰邊。",
    classSolutions: {
      patrol: { name: "霧中巡邏燈號", desc: "用電筒喺霧入面打燈號定位尾燈：揭示弱點、打斷蓄力，怨氣 −14", log: "電筒光喺霧入面散開，你數住尾燈閃爍嘅節奏，定位到佢停低嘅確實位置。" },
      medium: { name: "聽霧入面嘅報站聲", desc: "靜心聽霧入面有冇報站聲：真相 +14，揭露下一條線索", log: "鈴鐺輕響，霧入面傳嚟好輕嘅報站聲，報嘅係一個已經取消咗嘅站名。" },
      reporter: { name: "查取消站名檔案", desc: "查舊巴士站名同村口記錄：真相 +8、專注 +2，下一次推理排除一個錯選項", log: "你查到長椅刻字嗰個站名嘅來歷，同尾燈停低嘅位置完全對上。" },
    },
  catSecret:
    "尾燈喺霧入面問咗一句，淨係黑貓聽到：「邊個等緊你？」黑貓企喺霧入面好耐，尾巴慢慢豎起——佢諗起茶餐廳盞燈、婆婆嘅平安符、電車司機嘅叮叮聲。原來，已經有人等緊佢返去。黑貓大聲讀出目的地，今次，連自己嗰份一齊讀。",
  nightRule: {
    title: "尾班巴士交更三分鐘",
    rhythm: "尾班巴士司機收車之前，要喺總站停低熄匙等三分鐘，同夜更站長交更、點算乘客。呢三分鐘，架車唔行、唔熄燈，幾十年都係咁。",
    signal: "總站方向有巴士熄匙聲，車燈仲亮住——交更嗰三分鐘就快開始。",
    stages: ["遠兆：總站有巴士埋站聲，霧入面尾燈亮起，車仲行緊。", "近兆：巴士停低未熄匙，夜更站長行緊出嚟準備交更。", "規律時刻：熄匙交更嗰三分鐘，車唔行、燈唔熄——尾燈就係咁停低等。"],
    question: "夜間規律推理：尾燈停低唔行嗰三分鐘，究竟等緊乜？",
    options: [
      "等霧散，散咗先敢行",
      "跟住尾班車交更規律：停低三分鐘，係等站長交更、等最後一個乘客落車",
      "等後面架車追上嚟一齊行",
    ],
    correctIndex: 1,
    explain: "尾燈停嘅三分鐘，係尾班車交更嘅三分鐘。佢等嘅唔係乘客，係一句「收車喇，返屋企啦」——同黑貓等緊嗰句，一模一樣。",
  },
    truthEnding:
      "真相：尾燈係一段被霧困住嘅歸途。你大聲講出目的地，逐個路牌讀出嚟，霧慢慢散開，尾燈駛向天光嘅方向，消失喺清晨入面。",
    hardEnding: "你咬緊牙關衝出霧區。尾燈仲喺彎位等緊下一個人——你未解開佢嘅結。",
    codexPage:
      "檔案頁：沿海公路嘅霧同彎位，造就咗無數司機傳聞。科學解釋係霧氣折射同疲勞駕駛；街坊解釋係「嗰段路有記憶」。邊個啱，留俾你判斷。",
    boss: true,
  },
];

// 線索連線板（貓偵探類參考）：結案之後，喺圖鑑將兩條線索用紅線
// 連埋——連啱揭一層檔案註解（唔係新真相，係將已查到嘅嘢講通），
// 連錯冇罰、再試。每宗 2 對，clues 係該案 clues 陣列 index。
export interface DeductionLinkDef {
  id: string;
  locId: string;
  clues: [number, number];
  title: string;
  insight: string;
  xp: number;
  coins: number;
}

export const DEDUCTION_LINKS: DeductionLinkDef[] = [
  { id: "link-choihung-1", locId: "choihung", clues: [0, 4], title: "踱步同望錶係同一件事", insight: "來回踱步加望錶、望隧道、再望錶——唔係追人，係一個等車嘅人將成晚嘅動作重複到變成回聲。連線成立：佢等嘅係時間，唔係你。", xp: 24, coins: 14 },
  { id: "link-choihung-2", locId: "choihung", clues: [1, 3], title: "第七下同舊更表對得上", insight: "禁忌第七下停低，同舊更表凌晨一點十七分尾班車——停頓嗰下，正係當年車到嘅時刻。佢停低等嘅，係嗰班車開門嗰一秒。", xp: 24, coins: 14 },
  { id: "link-namkoo-1", locId: "namkoo", clues: [0, 2], title: "燈圍住書枱打轉", insight: "燈光圍住書枱轉，同每晚同一時間亮起——唔係亂亮，係有人每晚返嚟坐低，等一個約定嘅時間到。", xp: 28, coins: 16 },
  { id: "link-namkoo-2", locId: "namkoo", clues: [1, 3], title: "冇寄出嘅信寄去舊地名", insight: "信留喺書枱、地址係唔存在嘅舊地名——封信唔係寄唔出，係收信嘅地方已經冇咗。燈守住嘅，係一個寄唔到嘅地址。", xp: 28, coins: 16 },
  { id: "link-wahfu-1", locId: "wahfu", clues: [0, 2], title: "同一句叫人返屋企食飯", insight: "叫喚嚟嚟去去同一句，同婆婆每晚喺海堤等仔返嚟——把聲唔係嚇人，係一句叫咗幾十年都未有人應嘅「返嚟食飯喇」。", xp: 32, coins: 18 },
  { id: "link-wahfu-2", locId: "wahfu", clues: [1, 3], title: "海風將把聲送去亮燈窗口", insight: "海風大把聲最清楚，停低位置正對亮燈窗口——把聲跟住風行，行到嗰格窗就停，好似終於搵到要叫嘅人住邊。", xp: 32, coins: 18 },
  { id: "link-kowloon-1", locId: "kowloon", clues: [0, 1], title: "市集聲喺招牌痕前面最清楚", insight: "市集聲最清楚喺舊招牌痕牆前，入面有人叫「收檔喇」成個市集靜一靜——嗰幅牆就係當年檔口嘅位置，聲音記住咗收檔嗰一刻。", xp: 36, coins: 20 },
  { id: "link-kowloon-2", locId: "kowloon", clues: [2, 3], title: "鎖匙開唔到任何門", insight: "約定「第日再見」同生鏽鎖匙邊度門都唔啱——鎖匙唔係開門用，係留低俾自己記得：仲有一個約定未兌現。", xp: 36, coins: 20 },
  { id: "link-cuhk-1", locId: "cuhk", clues: [0, 1], title: "回聲喺路燈下輕一輕", insight: "腳步節奏同你一致、每盞路燈下輕一輕——唔係有人跟你，係條路將你自己嘅腳步聲留低咗，燈下就淡、暗處就響。", xp: 40, coins: 22 },
  { id: "link-cuhk-2", locId: "cuhk", clues: [2, 3], title: "行埋呢段就到", insight: "考試週條路最長，同長椅刻住「行埋呢段就到」——留低腳步聲嘅，係一代代夜行學生捱到天光嘅意志，唔係惡意。", xp: 40, coins: 22 },
  { id: "link-tuenmun-1", locId: "tuenmun", clues: [0, 1], title: "尾燈停喺取消咗嘅站", insight: "尾燈後面冇車身，停低位置係取消咗嘅巴士站——佢唔係行緊嘅車，係一段停喺舊站、等唔到交更嘅歸途。", xp: 48, coins: 26 },
  { id: "link-tuenmun-2", locId: "tuenmun", clues: [2, 3], title: "叫站名，尾燈就行前", insight: "聽到叫站名尾燈行前少少，節奏近天光越跳越急——佢等嘅係有人講出目的地，講得出，佢先知自己要去邊。", xp: 48, coins: 26 },
];

// 第一案垂直切片（Claude + ChatGPT 意見）：用一宗案完整示範成個循環——
// 街道 3 個調查位各俾一條禁忌線索，查齊開 2 次靈視揭示，再二選一，
// 兩個選擇有兩個唔同結果（入場效果 + 結案後果都唔同，唔係換皮文字）。
// 獎勵閉環：調查位／靈視完成即時派經驗同夜巡幣（只派一次），
// 二選一入場效果即刻承受，結案再按真相／硬贏兌現唔同獎勵，
// 玩家揀之前就睇到風險同回報，唔係打完先知有冇分別。
// 節奏五段（由現有進度推導，唔另加存檔欄位）：每段得一個目標，
// 做完先開下一段——聽聲（第 1 調查位）→ 查證（餘下 2 位）→
// 靈視（2 次揭示）→ 抉擇（守／破禁忌）→ 入案（承受選擇打一場）。
export type FirstCaseChoiceId = "guard-taboo" | "answer-seventh";

export const FIRST_CASE_SLICE = {
  caseId: "choihung",
  stages: [
    { id: "listen", label: "聽聲", goal: "跟橙金帶去站口黃線，數腳步聲數到第六下" },
    { id: "verify", label: "查證", goal: "沿行人路查埋濕腳印同舊更表，拼齊禁忌三線索" },
    { id: "spirit", label: "靈視", goal: "返卷宗開 2 次靈視，睇清第七下停頓入面嘅影" },
    { id: "choose", label: "抉擇", goal: "守禁忌定破禁忌，二選一，揀咗唔可以改" },
    { id: "enter", label: "入案", goal: "入案承受你嘅選擇，同回聲對峙" },
  ],
  spots: [
    {
      id: "yellow-line",
      x: -7.5,
      z: 45,
      label: "月台邊黃線（站口外）",
      guideLabel: "黃線調查位",
      reward: { xp: 6, coins: 4 },
      action: "蹲喺黃線邊，數腳步聲",
      clueTitle: "禁忌線索一：第七下係留空嘅",
      clue: "腳步聲一下、兩下……行到第六下就停，唔係消失，係特登留空第七下，等人應。禁忌唔係唔准聽，係唔好亂應——應咗，就等於認咗自己係佢等嗰個人。",
    },
    {
      id: "wet-footprints",
      x: -6.2,
      z: 38,
      label: "中間路軌方向濕腳印（安全線外）",
      guideLabel: "濕腳印調查位",
      reward: { xp: 8, coins: 6 },
      action: "跟住濕腳印，望向隧道口",
      clueTitle: "禁忌線索二：第七格永遠乾",
      clue: "濕腳印喺安全線外來回踱，唯獨第七下嗰格永遠乾，好似有人企定喺嗰度等，唔係追人。佢停低嘅位置，係望住隧道口，唔係望住你。",
    },
    {
      id: "old-timetable",
      x: -7.5,
      z: 31,
      label: "舊更表燈箱",
      guideLabel: "舊更表調查位",
      reward: { xp: 10, coins: 8 },
      action: "對照尾班車時間同熄燈次序",
      clueTitle: "禁忌線索三：停頓同「車到」重疊",
      clue: "舊更表寫住尾班車凌晨一點十七分；廣告燈箱熄到剩返月台大燈嗰刻，腳步聲最清楚，第七下停頓啱啱同「車到」嘅時刻重疊。佢等嘅，係嗰一刻有人落車行過嚟。",
    },
  ],
  spirit: [
    {
      id: "seventh-pause",
      label: "靈視一：第七下停頓",
      reveal:
        "靈視開眼，青紫光入面，第七下停頓位企住一個半透明嘅影。佢冇撲過嚟，淨係望住你，等你決定應唔應。黑貓鈴鐺輕響——呢個停頓，係成宗案嘅鎖匙。",
      effectText: "三條禁忌線索已拼埋：入戰即解鎖線索必殺「濕腳印貓爪」。",
      reward: { xp: 6, coins: 5 },
    },
    {
      id: "waiting-silhouette",
      label: "靈視二：等候剪影",
      reveal:
        "第二次開眼，你睇清個影懷入面抱住一張舊車票，望隧道、望錶、再望隧道。佢等嘅人未到，所以第七下一直空住。黑貓耳仔一抖——等唔到人嘅感覺，佢識。",
      effectText: "等候嘅形狀已記錄：下面二選一，揀完即刻承受結果，唔可以改。",
      reward: { xp: 8, coins: 7 },
    },
  ],
  choices: [
    {
      id: "guard-taboo",
      label: "守禁忌：停喺第六下，唔應第七下",
      desc: "安全陪等——入場真相 +10、怨氣 −8、專注 +1",
      outcomeTitle: "結果一：守禁忌嘅陪等",
      outcome:
        "你冇應聲，只企喺黃線外陪佢等。回聲知你唔係佢等嗰個人，怨氣鬆咗落嚟，腳步聲慢咗，第七下依然空住，但唔再逼人。",
      truthBonus: 10,
      resentmentDelta: -8,
      focusBonus: 1,
      revealWeakness: false,
      clearReward: { truth: { xp: 12, coins: 18 }, hard: { xp: 6, coins: 9 } },
      rewardNote: "穩陣陪等：結案檔案獎勵較少，但入場怨氣低、專注多一格。",
      endingTruth:
        "結案後果（守禁忌）：你冇冒認等嗰個人，只係陪佢等到「車」到。第七下一直空住，但個空位俾尊重填滿，月台回復安靜。",
      endingHard:
        "結案後果（守禁忌）：你守住禁忌逼退回聲，冇應第七下，佢唔會追你；但佢等邊個仲未查清，重訪嗰陣第七下仲空住。",
    },
    {
      id: "answer-seventh",
      label: "破禁忌：數第七下，應一句「我嚟咗」",
      desc: "冒險共鳴——入場真相 +16、揭示弱點，但怨氣 +10",
      outcomeTitle: "結果二：破禁忌嘅共鳴",
      outcome:
        "你應咗第七下。回聲成團震起，望實你——佢知你唔係嗰個人，但一句「我嚟咗」戳中執念，弱點即刻現形，怨氣同時升溫，唔俾你退。",
      truthBonus: 16,
      resentmentDelta: 10,
      focusBonus: 0,
      revealWeakness: true,
      clearReward: { truth: { xp: 22, coins: 30 }, hard: { xp: 8, coins: 12 } },
      rewardNote: "冒險共鳴：入場怨氣高，但真相結案回報最高，硬贏都多過守禁忌。",
      endingTruth:
        "結案後果（破禁忌）：你冒認一句「我嚟咗」，之後用真相將個名還返俾真正等嗰個人。第七下終於有人應，腳步聲停低，約定完成。",
      endingHard:
        "結案後果（破禁忌）：你應咗第七下卻未查清全貌，回聲記住咗你把聲。硬贏之後，月台深處偶爾仲傳嚟第七下，等你返去交代。",
    },
  ],
} as const;

// 常駐配角：3 位街坊記得你嘅選擇，之後喺主案卷宗同戰鬥入面會提起返。
// questIds 係佢哋嘅支線（選擇會被記低），caseIds 係佢哋會回扣嘅主案。
export interface CompanionDef {
  id: string;
  name: string;
  role: string;
  questIds: string[];
  caseIds: string[];
  trait: string;
  meetHint: string;
  /** 分層提示（方向／戰術／陪行）：講規律同心態，唔講推理答案，唔劇透 */
  hints: [string, string, string];
}

export const COMPANIONS: CompanionDef[] = [
  {
    id: "achang",
    name: "阿昌",
    role: "深夜茶餐廳夜更伙計",
    questIds: ["sq-tea"],
    caseIds: ["choihung", "kowloon"],
    trait: "記性好到嚇人：邊個客飲咩、邊晚發生咩事，佢全部記得。",
    meetHint: "去深夜茶餐廳據點，或者做支線「茶餐廳夜更伙計嘅料」。",
    hints: ["阿昌抹住枱講：「怪事同客一樣，都有自己嘅時間表。你唔好追佢，睇佢幾時停、幾時望邊度，先知佢等緊乜。」", "阿昌壓低聲：「佢蓄力嗰陣唔好同佢鬥硬，俾啲聲、俾啲光打斷佢；佢遮住真相嗰陣，你就換招，唔好同一招用到底。」", "阿昌將奶茶推前：「下一步唔使急，調查儲線索，推理嗰陣記住街坊點講。答唔啱唔緊要，返嚟飲杯奶茶再查，線索唔會走。」"],
  },
  {
    id: "granny",
    name: "陳婆婆",
    role: "屋邨街坊，記得所有舊地名",
    questIds: ["sq-granny"],
    caseIds: ["namkoo", "wahfu"],
    trait: "成個區嘅舊地名同舊事，佢一開口就係一本活檔案。",
    meetHint: "做支線「婆婆嘅平安符」，陪佢行一段路。",
    hints: ["陳婆婆慢慢講：「後生仔，舊地方嘅嘢唔係嚇人，係等人。你留意佢圍住邊樣舊物打轉，嗰樣嘢就係佢放唔低嘅。」", "陳婆婆提你：「佢躁嗰陣唔好大聲，慢慢安撫；佢護住弱點嗰陣就換個方法查，唔好死撞同一度牆。」", "陳婆婆拍拍你個頭：「下一步，查清楚嗰樣舊物同邊個有關。推理唔好揀最嚇人嗰個講法，揀最似街坊日常嗰個。」"],
  },
  {
    id: "keung",
    name: "強叔",
    role: "電車夜更司機",
    questIds: ["sq-tram"],
    caseIds: ["cuhk", "tuenmun"],
    trait: "揸咗三十年夜車，邊條路邊個站有傳聞，佢一清二楚。",
    meetHint: "做支線「電車夜更司機嘅尾班車」，陪佢聽叮叮聲。",
    hints: ["強叔望住路軌講：「夜晚嘅車同人一樣，停低唔係壞咗，係等交更、等人。你睇佢停喺邊、停幾耐，先知佢等緊乜。」", "強叔提你：「佢加速嗰陣你要打斷佢，唔好企喺路軌中間；霧遮住真相嗰陣，換安撫或者攻擊，唔好硬查。」", "強叔熄匙講：「下一步跟住規律行，邊個時刻佢最靜，你就嗰陣查。推理記住：尾班車停低，通常唔係為咗嚇人。」"],
  },
];

// ---------- 關鍵犧牲選擇（全遊戲 3 個，唔加新案件）----------
// 黑貓私心（驚冇人等佢，寧願自己死頂）vs 配角信任（犧牲時間／夜巡幣，等配角陪行）。
// 後果即場承受：私心入場真相 +10 但怨氣 +12、配角提示今案冇咗；
// 信任犧牲 30 夜巡幣（唔夠就入場膽量 −3），換配角場外守護擋一次蓄力爆發 + 分層提示。
// 選擇全程追蹤（存檔 keyChoices），圖鑑、卷宗、結局都會回扣，揀咗唔可以改。
export interface KeyChoiceDef {
  id: string;
  locId: string;
  companionId: string;
  title: string;
  dilemma: string;
  privateLabel: string;
  privateScene: string;
  trustLabel: string;
  trustScene: string;
  /** 非對稱代價：私心即時得益、代價延遲到下一宗兌現；信任即時犧牲、回報延遲兌現 */
  privateDelayed: string;
  trustDelayed: string;
  /** 永久證據：揀完即刻入檔案，唔可以刪，結局同圖鑑全程引用 */
  evidencePrivate: { name: string; desc: string };
  evidenceTrust: { name: string; desc: string };
  /** 後果可見一句明確回應：揀完即刻喺戰鬥橫額同圖鑑出現，配角親口講，唔使估後果係乜 */
  privateResponse: string;
  trustResponse: string;
  /** 延遲兌現嗰陣嘅一句明確回應（下一宗入場／終章結案出現） */
  privateDelayedResponse: string;
  trustDelayedResponse: string;
}

export const KEY_CHOICES: KeyChoiceDef[] = [
  {
    id: "kc-namkoo",
    locId: "namkoo",
    companionId: "granny",
    title: "關鍵抉擇 — 燈下嗰封信",
    dilemma:
      "陳婆婆認得舊宅書枱嗰封信嘅字跡，話係佢舊鄰居寫嘅，想陪你去山邊睇。黑貓心入面一縮：萬一答案令婆婆失望呢？萬一佢等咗幾十年，等到嘅係一句「唔好等」呢？黑貓最驚嘅，係俾人等唔到——同佢自己驚冇人等，一模一樣。",
    privateLabel: "私心：唔好俾婆婆等唔到，我自己去查",
    privateScene:
      "你輕輕用頭推開陳婆婆隻手，自己跳上山邊。婆婆企喺街口望住你，冇出聲。燈光圍住書枱打轉，你一眼就明嗰種等——真相嚟得快，但盞燈好似嬲你唔俾人陪，燒得更旺。",
    trustLabel: "信任：陪婆婆慢慢行，答案係點都一齊面對（犧牲 30 夜巡幣請茶／搭車）",
    trustScene:
      "你坐低等陳婆婆拎外套，陪佢慢慢行上山邊，錯過咗盞燈最亮嗰陣。婆婆一邊行一邊講舊鄰居嘅事，講到笑。去到鐵閘外，佢企喺你身後：「黑貓，唔使驚，婆婆喺度等你出嚟。」",
    privateDelayed: "延遲代價兌現：陳婆婆嗰晚企喺街口等到天光先返屋企，之後成個區都知黑貓唔俾人陪。下一宗案怪事聽到呢個講法，怨氣 +8——你推開嘅人，變成怪事手上嘅把柄。",
    trustDelayed: "延遲回報兌現：陳婆婆將舊鄰居封信嘅副本交俾你，仲同成個區講黑貓陪佢行上山。街坊謝禮夜巡幣 +45，下一宗案入場真相 +8——有人等你，成條街都幫你記住線索。",
    evidencePrivate: { name: "街口嗰把遮", desc: "陳婆婆嗰晚拎住遮企喺街口等你，遮上面嘅水漬乾咗都唔捨得收。永久證據：你推開過等你嘅人。" },
    evidenceTrust: { name: "婆婆嘅舊信副本", desc: "陳婆婆親手抄俾你嘅舊信副本，字跡歪歪斜斜。永久證據：你陪佢行完嗰段路，答案一齊面對。" },
    privateResponse: "陳婆婆企喺街口講：「你唔俾我等，我就企喺度等到天光。」",
    trustResponse: "陳婆婆拍拍你個頭講：「好，我喺出面等你，你查完就出嚟，唔好死頂。」",
    privateDelayedResponse: "陳婆婆之後見到你，淨係講咗一句：「嗰晚我等到天光，你都冇返轉頭。」",
    trustDelayedResponse: "陳婆婆將舊信副本塞俾你，講：「你陪我行完嗰段路，成個區都知黑貓唔會掉低人。」",
  },
  {
    id: "kc-kowloon",
    locId: "kowloon",
    companionId: "achang",
    title: "關鍵抉擇 — 收舖後嘅巷",
    dilemma:
      "阿昌記得城寨最後一晚，話收舖之後可以陪你入記憶巷。但茶餐廳夜更忙到甩轆，黑貓望住佢抹枱嘅背影，心諗：佢會唔會唔嚟？與其等到失望，不如自己入去——黑貓唔想再試一次「等唔到」嘅感覺。",
    privateLabel: "私心：唔好等阿昌，我自己入巷",
    privateScene:
      "你冇等阿昌收舖，自己鑽入記憶巷。市集聲即刻圍上嚟，你聽得好清楚——因為冇人陪，你每一句都聽入心。但巷入面嘅聲越嚟越密，好似怪事知你得一個，逼得更近。",
    trustLabel: "信任：等阿昌收舖，包起佢夜更一齊去（犧牲 30 夜巡幣）",
    trustScene:
      "你跳上茶餐廳凳，等阿昌收舖。佢一邊疊凳一邊講城寨最後一晚邊檔先收、邊檔後收。等到佢熄燈鎖門，兩個人一齊行入巷——「黑貓，我講過會嚟，就一定會嚟。」",
    privateDelayed: "延遲代價兌現：阿昌收舖嗰陣見到你已經入咗巷，企喺巷口等到茶餐廳盞燈熄晒。下一宗案怪事借呢件事逼你，怨氣 +8——唔等人嘅黑貓，最怕俾人講中。",
    trustDelayed: "延遲回報兌現：阿昌將城寨最後一晚嘅收舖次序寫低俾你，茶餐廳街坊夾份請你食宵夜。夜巡幣 +45，下一宗案入場真相 +8——等過人嘅黑貓，街坊都願意等佢。",
    evidencePrivate: { name: "巷口嗰盞熄咗嘅燈", desc: "阿昌等你等到茶餐廳熄燈，燈罩仲暖。永久證據：有人講過會嚟，你冇等佢。" },
    evidenceTrust: { name: "阿昌嘅收舖次序紙", desc: "阿昌寫低城寨邊檔先收、邊檔後收，紙角有奶茶漬。永久證據：你等佢收舖，佢真係嚟咗。" },
    privateResponse: "阿昌收舖嗰陣望住巷口講：「我講過會嚟，你連等都唔等我。」",
    trustResponse: "阿昌熄燈鎖門講：「黑貓，我講過會嚟，就一定會嚟，行啦。」",
    privateDelayedResponse: "阿昌之後斟奶茶俾你嗰陣講：「嗰晚我等到熄燈，你已經入咗巷。」",
    trustDelayedResponse: "阿昌將收舖次序紙推俾你，講：「等過人嘅黑貓，街坊都願意等佢。」",
  },
  {
    id: "kc-tuenmun",
    locId: "tuenmun",
    companionId: "keung",
    title: "關鍵抉擇 — 尾班車定追霧",
    dilemma:
      "屯門公路霧入面，尾燈停低唔行。強叔話：「坐我尾班車，慢慢去，總站有人等你返嚟。」黑貓望住霧，心入面嗰句又浮起：如果尾燈等嘅人永遠唔嚟呢？如果連強叔都等唔到我返嚟呢？追入霧，至少唔使等。",
    privateLabel: "私心：唔好等人等我，我自己追入霧",
    privateScene:
      "你冇上強叔架車，自己衝入霧入面追尾燈。霧即刻認得你——等緊人嘅嘢，最識認同類。你睇得好清楚，但霧越嚟越厚，好似要留低你陪佢一齊等。",
    trustLabel: "信任：坐強叔尾班車，俾佢喺總站等我返嚟（犧牲 30 夜巡幣）",
    trustScene:
      "你跳上強叔架尾班車，坐喺司機位隔籬。車慢慢駛入霧，強叔講：「去啦，查完返嚟，總站盞燈會亮住等你。」有人等，條路好似冇咁長。",
    privateDelayed: "延遲代價兌現：強叔喺總站等到天光，尾班車盞燈亮足成晚。異色夜巡重訪案件嗰陣，怪事記得你唔俾人等，怨氣 +8——私心嘅代價，通關之後都跟住你。",
    trustDelayed: "延遲回報兌現：強叔喺總站等你返嚟，站長同街坊夾份謝你查清尾燈。夜巡幣 +45——坐尾班車慢慢去嗰晚，冇白等。",
    evidencePrivate: { name: "總站亮足成晚嘅燈", desc: "強叔等你等到天光，總站盞燈冇熄過。永久證據：你驚冇人等，偏偏推開等你嘅人。" },
    evidenceTrust: { name: "尾班車舊車飛", desc: "強叔俾你嘅尾班車車飛，背面寫住「查完返嚟」。永久證據：有人喺總站等你，你真係返咗嚟。" },
    privateResponse: "強叔喺總站望住霧講：「你唔俾人等你，我就喺度等到天光。」",
    trustResponse: "強叔開車門講：「去啦，查完返嚟，總站盞燈會亮住等你。」",
    privateDelayedResponse: "強叔之後講咗一句：「嗰晚總站盞燈亮足成晚，你都冇返嚟。」",
    trustDelayedResponse: "強叔俾尾班車車飛你，講：「坐尾班車慢慢去嗰晚，冇白等。」",
  },
];

// 裝備掉落系統：三級稀有度。首通案件必掉該案招牌裝備；之後結案、
// 重訪、異色夜巡同雜魚快戰都入掉落池抽（權重跟稀有度，招牌裝備喺
// 自己案件權重 ×3，方便定點刷）。重複掉落唔浪費：未滿級自動強化 +1，
// 滿級換夜巡幣。連續結案冇掉落有保底（見 App DROP_PITY_MAX）。
export type Rarity = "common" | "rare" | "legendary";

export const RARITY_LABEL: Record<
  Rarity,
  { name: string; color: string; weight: number; dupCoins: number }
> = {
  common: { name: "街坊日常", color: "#3ec98f", weight: 62, dupCoins: 25 },
  rare: { name: "夜巡法器", color: "#2ec4d8", weight: 30, dupCoins: 60 },
  legendary: { name: "傳聞遺物", color: "#f2b83c", weight: 8, dupCoins: 150 },
};

export interface EquipmentDef {
  id: string;
  name: string;
  desc: string;
  bonus: string;
  rarity: Rarity;
  /** 邊度掉／點攞（圖鑑同掉落預覽顯示，唔使估） */
  source: string;
}

export const EQUIPMENT: EquipmentDef[] = [
  { id: "old-ticket", name: "舊車票", desc: "票面日期已經褪色，只剩一個站名。", bonus: "運氣 +1", rarity: "common", source: "彩虹站首通必掉；結案掉落池" },
  { id: "compass", name: "舊羅盤", desc: "指針夜晚會輕輕震，好似聽到啲乜。", bonus: "知識 +1", rarity: "rare", source: "南固臺首通必掉；結案掉落池" },
  { id: "amulet", name: "平安符", desc: "街坊婆婆塞俾你嘅，話夜巡要帶住。", bonus: "膽量上限 +2", rarity: "legendary", source: "屯門公路 Boss 首通必掉；婆婆支線；結案掉落池" },
  { id: "torch", name: "強光電筒", desc: "巡夜必備，照到邊度，邊度就安靜。", bonus: "攻擊傷害 +3", rarity: "rare", source: "支線獎勵；結案掉落池" },
  { id: "newspaper", name: "舊報紙", desc: "頭版講緊幾十年前嘅事，仲未黃晒。", bonus: "調查成功率 +10%", rarity: "common", source: "支線獎勵；結案掉落池" },
  { id: "menu", name: "茶餐廳餐牌", desc: "夜更伙計嘅人情味，邊度都啱用。", bonus: "安撫成功率 +10%", rarity: "common", source: "支線收集獎勵；結案掉落池" },
  { id: "postcard", name: "海風明信片", desc: "寄唔出嘅明信片，背面寫住「返嚟食飯」。", bonus: "知識 +1", rarity: "common", source: "華富邨首通必掉；結案掉落池" },
  { id: "city-key", name: "城寨舊鎖匙", desc: "開唔到任何門，但開到回憶。", bonus: "特殊技次數 +1", rarity: "rare", source: "城寨記憶巷首通必掉；結案掉落池" },
  { id: "bookmark", name: "辮子路書籤", desc: "夾住一句「行埋呢段就到」。", bonus: "推理答啱真相額外 +6", rarity: "rare", source: "中大辮子路首通必掉；結案掉落池" },
  { id: "paper-phone", name: "紙紮手機", desc: "紙紮店櫥窗嗰部，夜晚自己著燈，顯示「夜巡順利」。", bonus: "結案夜巡幣 +10%", rarity: "common", source: "結案／雜魚快戰掉落池" },
  { id: "tram-bell", name: "叮叮車鈴", desc: "強叔退役嗰個車鈴，搖一搖，霧入面嘅嘢都會停一停。", bonus: "安撫成功率 +8%", rarity: "rare", source: "結案／雜魚快戰掉落池" },
  { id: "neon-lamp", name: "夜巡霓虹燈", desc: "茶餐廳門口拆落嚟嘅舊招牌一角，著起嚟成條街都靜。", bonus: "攻擊傷害 +5", rarity: "legendary", source: "結案掉落池（真相結局／異色夜巡機會更高）" },
];

export interface DailyEvent {
  id: string;
  title: string;
  story: string;
  choices: { label: string; outcome: string; xp: number; coins: number }[];
}

// 每日夜巡：綁劇情嘅短事件，唔係齋打卡。
export const DAILY_EVENTS: DailyEvent[] = [
  {
    id: "d1",
    title: "茶餐廳夜更伙計嘅料",
    story: "凌晨嘅茶餐廳得返你同夜更伙計。佢一邊抹枱一邊講：「後巷嗰盞燈，成晚自己開自己熄。」",
    choices: [
      { label: "去後巷睇下盞燈", outcome: "原來係感應燈俾野貓觸發。你笑住記錄低，伙計請你飲奶茶。", xp: 18, coins: 10 },
      { label: "請伙計講多啲舊事", outcome: "佢講起呢條街幾十年嘅變化，你記低咗三條新傳聞線索。", xp: 24, coins: 0 },
      { label: "幫手收舖換情報", outcome: "你幫手疊凳，伙計俾咗你一個舊街坊嘅聯絡方法。", xp: 12, coins: 18 },
    ],
  },
  {
    id: "d2",
    title: "天橋底嘅歌聲",
    story: "行過天橋底，你聽到有人哼緊一首好舊嘅歌。行近啲，歌聲停咗，得返風聲。",
    choices: [
      { label: "企定聽多陣", outcome: "歌聲再起，原來係橋柱後面嘅收音機。你記低咗頻道。", xp: 20, coins: 5 },
      { label: "跟住哼兩句", outcome: "唔知邊度傳嚟一句和聲，你背脊一涼，但膽量好似大咗。", xp: 26, coins: 0 },
      { label: "記錄低位置同時間", outcome: "檔案多咗一頁待查記錄，夜巡員嘅基本功。", xp: 14, coins: 12 },
    ],
  },
  {
    id: "d3",
    title: "街坊婆婆嘅平安符",
    story: "屋邨樓下，婆婆見你夜麻麻周圍行，塞咗張平安符俾你：「後生仔，夜晚唔好去嗰邊呀。」",
    choices: [
      { label: "問婆婆「嗰邊」係邊", outcome: "婆婆講咗一個你未聽過嘅舊地名，值得查。", xp: 22, coins: 0 },
      { label: "多謝婆婆，送佢返屋企", outcome: "婆婆沿路講咗好多屋邨舊事，你獲益良多。", xp: 16, coins: 15 },
      { label: "收好平安符繼續巡", outcome: "符紙暖暖地，今晚嘅路好似順咗。", xp: 12, coins: 20 },
    ],
  },
  {
    id: "d4",
    title: "便利店門口嘅自動門",
    story: "凌晨三點，便利店自動門自己開咗又閂，店員望住門口，面色唔係幾好。",
    choices: [
      { label: "幫店員檢查感應器", outcome: "感應器俾蜘蛛網遮住咗。店員鬆一口氣，請你食魚蛋。", xp: 18, coins: 12 },
      { label: "企喺門口觀察十分鐘", outcome: "門再開咗兩次，都係冇人。你記低咗時間規律。", xp: 24, coins: 0 },
      { label: "買杯咖啡陪店員傾偈", outcome: "店員講起夜更見過嘅怪事，真假難分，但好聽。", xp: 14, coins: 8 },
    ],
  },
];

DAILY_EVENTS.push(
  {
    id: "d5",
    title: "深夜茶餐廳嘅案件牆",
    story: "茶餐廳牆上面貼滿街坊寫嘅傳聞便條，老闆話：「黑貓，幫手睇下邊張係真料。」",
    choices: [
      { label: "逐張便條對照檔案", outcome: "你剔走三張吹水便條，留低一張同主線案件有關嘅，記入檔案。", xp: 26, coins: 8 },
      { label: "問老闆邊張最怪", outcome: "老闆講咗一個未入檔案嘅傳聞，你記低咗，留待之後查。", xp: 20, coins: 14 },
    ],
  },
  {
    id: "d6",
    title: "後巷貓道嘅鄰居",
    story: "貓道上面坐住幾隻街貓，望住你頸圈嘅鈴鐺。佢哋好似知道邊度有怪事。",
    choices: [
      { label: "跟街貓行一段貓道", outcome: "街貓帶你去到一個你未去過嘅簷篷，嗰度嘅風聲好唔尋常，你記低位置。", xp: 24, coins: 10 },
      { label: "分啲魚乾俾街貓", outcome: "街貓食完，喺你腳邊放低一粒閃閃發光嘅鈕扣，好似謝禮。", xp: 16, coins: 20 },
    ],
  },
);

export const LEVEL_CAP = 10;
export const xpForLevel = (level: number) => level * 60;
export const RESPEC_COST = 10; // 洗點平：10 夜巡幣全重置，鼓勵試混搭

// ---------- 180 分鐘結構鎖定（唔加新案件／職業／地圖，內容預算固定）----------
// 主線全破約 180 分鐘：後果場面壓到約 8 分鐘（3 個關鍵抉擇即場承受），
// 延遲代價／回報唔另開場面，融入下一案調查入面兌現（計入主案 104 分鐘）；
// 唔靠灌水支線湊時長；精選支線只做回扣證詞，其餘街坊小委託可選唔卡主線。
// 第一小時唔慢熱：序章 3 步引導 → 首案直達 → 證詞／異變／竹棚貓道 → 第二案。
export const STRUCTURE_180 = [
  { id: "prologue", label: "序章：先撞鬼後揀職業", minutes: 8 },
  { id: "cases", label: "六宗主案：調查、推理、安撫怪事", minutes: 104 },
  { id: "testimony", label: "街坊證詞支線（幫手查案）", minutes: 30 },
  { id: "consequence", label: "關鍵抉擇同佢嘅後果", minutes: 8 },
  { id: "street", label: "茶餐廳據點、街頭異變、貓道收集", minutes: 18 },
  { id: "finale", label: "終章結局同黑貓私心檔案", minutes: 12 },
] as const;
