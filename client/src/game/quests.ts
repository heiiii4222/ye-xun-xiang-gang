// 主線／支線任務內容（資料驅動：加任務 = 喺呢度加一筆，唔改引擎）
// pos 係 3D 街道世界座標（街道沿 z 軸，x 係橫向）。

export interface QuestChoice {
  label: string;
  outcome: string;
  xp: number;
  coins: number;
  equipmentId?: string;
}

import type { ClassId } from "./content";

export interface SideQuestDef {
  id: string;
  title: string;
  giver: string;
  desc: string;
  type: "talk" | "investigate" | "collect";
  pos: { x: number; z: number };
  markerLabel: string;
  dialogBody: string;
  choices: QuestChoice[];
  /** collect 型：要收集嘅數量（收集點見 COLLECTIBLES） */
  collectNeed?: number;
  collectReward?: { xp: number; coins: number; equipmentId?: string };
  /** 職業專屬支線：只有該職業黑貓先接到 */
  classId?: ClassId;
  /** 連鎖支線：要先完成呢個任務先解鎖 */
  requiresQuestId?: string;
  /** 精選分層：core＝回扣主線嘅精選支線（約 8 條線），street＝街坊小委託（可選） */
  tier?: "core" | "street";
  /** core 支線回扣邊宗主案 */
  echoCaseId?: string;
  echoNote?: string;
}

export const CASE_POS: Record<string, { x: number; z: number; label: string }> = {
  choihung: { x: -8.5, z: 38, label: "彩虹站入口" },
  namkoo: { x: 9, z: -2, label: "南固臺山邊街口" },
  wahfu: { x: 8.5, z: 28, label: "華富邨海堤" },
  kowloon: { x: -8.5, z: -20, label: "城寨記憶巷口" },
  cuhk: { x: 8.5, z: -50, label: "辮子路路口" },
  tuenmun: { x: 0, z: -60, label: "屯門公路霧區" },
};

// 出生喺西邊行人路邊（唔企路軌中間、唔同釣魚阿伯 NPC 重疊），
// 背向鏡頭望街道深處，第一案三個
// 調查位沿同一邊行人路順序排落去，唔使橫過路軌搵位。
export const PLAYER_START = { x: -5.9, z: 51 };

export const SIDE_QUESTS: SideQuestDef[] = [
  {
    id: "sq-tea",
    title: "茶餐廳夜更伙計嘅料",
    giver: "阿昌（夜更伙計）",
    desc: "後巷盞燈成晚自己開自己熄，伙計想你去睇下。",
    type: "talk",
    pos: { x: 9.0, z: 22 },
    markerLabel: "同阿昌傾偈",
    dialogBody:
      "阿昌一邊抹枱一邊壓低聲：「後巷嗰盞燈，成晚自己開自己熄。尋晚我出去睇，冇人，但地下有濕腳印，一路去到牆邊就冇咗。」",
    choices: [
      {
        label: "即刻去後巷查腳印",
        outcome: "腳印去到牆邊，牆上有個舊水喉滴水——感應燈俾水滴觸發。阿昌鬆一口氣，塞咗支強光電筒俾你：「夜巡用得着。」",
        xp: 30,
        coins: 15,
        equipmentId: "torch",
      },
      {
        label: "請阿昌講多啲呢條街嘅舊事",
        outcome: "阿昌講起三十年前呢條街嘅夜市同更樓，你記低咗滿滿一頁，知識好似又厚咗。",
        xp: 45,
        coins: 0,
      },
      {
        label: "幫手收舖，聽朝再查",
        outcome: "你幫手疊凳抹枱，阿昌俾咗你一封夜巡幣利是，話街坊之間唔使客氣。",
        xp: 18,
        coins: 40,
      },
    ],
  },
  {
    id: "sq-granny",
    title: "婆婆嘅平安符",
    giver: "陳婆婆",
    desc: "屋邨樓下嘅婆婆想搵人陪佢行返屋企，順便講下舊地名。",
    type: "talk",
    pos: { x: -9.0, z: 8 },
    markerLabel: "同陳婆婆傾偈",
    dialogBody:
      "陳婆婆拎住一袋餸，見到你就招手：「後生仔，夜麻麻周圍行做乜呀？陪婆婆行一段啦，婆婆同你講下呢度以前叫乜名。」",
    choices: [
      {
        label: "陪婆婆行，聽佢講舊地名",
        outcome: "婆婆講嘅舊地名同你查緊嘅傳聞對得上，線索拼埋咗。佢仲塞咗張平安符俾你。",
        xp: 35,
        coins: 10,
        equipmentId: "amulet",
      },
      {
        label: "幫婆婆拎餸上樓",
        outcome: "婆婆沿路講屋邨舊事，仲話你係好仔，俾咗你一封利是。",
        xp: 22,
        coins: 35,
      },
    ],
  },
  {
    id: "sq-clerk",
    title: "便利店自動門",
    giver: "夜更店員阿玲",
    desc: "凌晨自動門自己開閂，店員唔敢一個人睇舖。",
    type: "talk",
    pos: { x: 9.0, z: -18 },
    markerLabel: "同阿玲傾偈",
    dialogBody:
      "阿玲企喺櫃檯後面，望住門口：「頭先三點正，自動門自己開咗，冇人入嚟，跟住收銀機自己印咗張單——上面得一行字：『唔該，一包紙巾』。」",
    choices: [
      {
        label: "檢查自動門感應器同收銀機",
        outcome: "感應器俾蜘蛛網遮住，收銀機係舊單重印。阿玲笑出嚟，請你食魚蛋，仲俾咗你一疊舊報紙睇。",
        xp: 32,
        coins: 12,
        equipmentId: "newspaper",
      },
      {
        label: "企喺門口陪佢觀察到天光",
        outcome: "門再冇自己開過。阿玲講咗成晚夜更怪事俾你聽，真假難分，但全部值得記低。",
        xp: 48,
        coins: 0,
      },
    ],
  },
  {
    id: "sq-cat",
    title: "後巷嘅貓同歌聲",
    giver: "調查點",
    desc: "後巷傳出舊歌聲，仲有一隻貓定定望住牆。",
    type: "investigate",
    pos: { x: -8.5, z: -28 },
    markerLabel: "調查後巷",
    dialogBody:
      "後巷盡頭，一隻黃貓定定望住牆身，喉嚨發出低鳴。牆後傳嚟好輕嘅哼歌聲，係一首你嫲嫲年代嘅歌。",
    choices: [
      {
        label: "蹲低陪隻貓一齊聽",
        outcome: "歌聲慢慢停咗，貓蹭咗你一下先走。牆後原來係舊收音機俾人掉喺天井，仲有電。你記低咗呢個「傳聞」嘅真相。",
        xp: 40,
        coins: 8,
      },
      {
        label: "跟住哼兩句",
        outcome: "唔知邊度傳嚟一句和聲，你背脊一涼——但膽量好似大咗。貓望住你，好似笑緊。",
        xp: 55,
        coins: 0,
      },
    ],
  },
  {
    id: "sq-sign",
    title: "熄唔到嘅霓虹招牌",
    giver: "調查點",
    desc: "執咗笠嘅涼茶舖招牌，夜晚仲會自己亮起一個字。",
    type: "investigate",
    pos: { x: 8.5, z: -42 },
    markerLabel: "調查霓虹招牌",
    dialogBody:
      "涼茶舖執咗三年，招牌拆淨一個「涼」字。街坊講，每逢月圓，個「涼」字會自己亮成晚，仲閃到好似打摩斯密碼。",
    choices: [
      {
        label: "爬上簷篷檢查線路（遊戲入面）",
        outcome: "原來招牌接咗隔籬舖嘅後備電源，月圓嗰晚隔籬舖開燈試機。你影低證據，街坊傳聞又少一宗。",
        xp: 42,
        coins: 20,
      },
      {
        label: "企喺對面記錄閃爍規律",
        outcome: "你記低成晚嘅閃爍節奏，發現同隔籬舖雪櫃壓縮機同步。檔案多咗一頁好扎實嘅記錄。",
        xp: 58,
        coins: 0,
      },
    ],
  },
  {
    id: "sq-talisman",
    title: "散落街道嘅平安符",
    giver: "收集委託",
    desc: "盂蘭前夕，街坊喺街道各處貼咗平安符，有 5 張俾風吹散咗。搵返佢哋，貼返原位。",
    type: "collect",
    pos: { x: -7.5, z: 48 },
    markerLabel: "平安符委託告示",
    dialogBody:
      "告示板貼住街坊手寫字：「平安符俾風吹散咗 5 張，喺街道各處。搵到嘅街坊請貼返原位，多謝。」符紙喺夜色入面會泛住微光，好易認。",
    choices: [
      {
        label: "接下委託，周圍搵符",
        outcome: "你接下委託。街道各處泛住微光嘅就係散落嘅平安符，行近撳「拾起」就得。",
        xp: 5,
        coins: 0,
      },
    ],
    collectNeed: 5,
    collectReward: { xp: 70, coins: 50, equipmentId: "menu" },
  },
];


SIDE_QUESTS.push(
  {
    id: "sq-pier",
    title: "碼頭釣魚阿伯嘅海風",
    giver: "釣魚阿伯",
    desc: "阿伯話海風入面有把聲叫人返屋企食飯，想黑貓幫手聽真啲。",
    type: "talk",
    pos: { x: -9.0, z: 58 },
    markerLabel: "同釣魚阿伯傾偈",
    dialogBody:
      "阿伯收緊魚絲，望住海面：「後生嗰陣我出海，屋企人就喺海堤叫我返嚟食飯。而家夜晚，海風有時會學返嗰句說話。黑貓，你聽唔聽到？」",
    choices: [
      {
        label: "豎起耳仔陪阿伯聽海風",
        outcome: "海風入面真係有一句好輕嘅「返嚟食飯」。阿伯笑住講起華富邨海邊嘅傳聞——呢份證詞，對嗰宗案件好有用。",
        xp: 42,
        coins: 18,
      },
      {
        label: "幫阿伯睇住魚竿，換佢講舊事",
        outcome: "阿伯講咗成晚出海舊事，仲俾咗你一封夜巡幣，話黑貓夜巡辛苦喇。",
        xp: 30,
        coins: 42,
      },
    ],
  },
  {
    id: "sq-market",
    title: "街市魚檔收檔聲",
    giver: "調查點",
    desc: "街市收檔之後，魚檔嗰邊仲傳嚟剁肉同叫賣聲。",
    type: "investigate",
    pos: { x: -7.5, z: 18 },
    markerLabel: "調查街市魚檔",
    dialogBody:
      "街市鐵閘落晒，入面黑到伸手唔見五指，但你聽到剁肉聲、叫賣聲、有人講「第日見」。聲音熱鬧到唔似深夜，似一個消失咗嘅市集。",
    choices: [
      {
        label: "貼住鐵閘聽晒成段市集聲",
        outcome: "你聽到最後一句係「收檔喇，第日見」。呢份證詞，同城寨記憶巷嗰宗案件有關——記入檔案。",
        xp: 48,
        coins: 15,
      },
      {
        label: "喺閘外記錄聲音嘅規律",
        outcome: "聲音每晚同一時間重演，規律到似錄音。你記低晒，檔案厚咗一頁。",
        xp: 38,
        coins: 28,
      },
    ],
  },
  {
    id: "sq-rooftop",
    title: "天台晾衫繩嘅衫",
    giver: "調查點",
    desc: "天台晾衫繩上面有件衫，夜夜自己郁，好似有人著住行。",
    type: "investigate",
    pos: { x: -8.5, z: -8 },
    markerLabel: "調查天台晾衫繩",
    dialogBody:
      "天台冇風，但晾衫繩上面件舊校服輕輕搖，好似有人著住佢行緊一條好長嘅路。衫袋入面，攝住一張寫住「行埋呢段就到」嘅紙仔。",
    choices: [
      {
        label: "跳上晾衫繩，睇清楚張紙仔",
        outcome: "紙仔係畢業生留俾下一屆嘅說話。呢份證詞，對辮子路嗰宗案件好有用。",
        xp: 50,
        coins: 16,
      },
      {
        label: "喺天台陪件衫坐一陣",
        outcome: "件衫慢慢停低。黑貓同夜空一齊靜咗一陣，膽量好似大咗。",
        xp: 40,
        coins: 30,
      },
    ],
  },
  {
    id: "sq-busstop",
    title: "巴士站長椅刻字",
    giver: "調查點",
    desc: "巴士站長椅上面刻住一個取消咗嘅站名，夜晚會有尾燈喺站前停低。",
    type: "investigate",
    pos: { x: -7.5, z: -48 },
    markerLabel: "調查巴士站長椅",
    dialogBody:
      "長椅木板上面，刻住一個已經取消咗好多年嘅站名。街坊講，濃霧夜晚，會有一對尾燈喺站前停低，等一陣先走——好似等緊乘客上車。",
    choices: [
      {
        label: "記低刻字嘅站名同位置",
        outcome: "站名同屯門公路尾燈停低嘅位置對得上。呢份證詞，對 Boss 案件好有用。",
        xp: 55,
        coins: 20,
      },
      {
        label: "坐喺長椅等尾燈出現",
        outcome: "霧入面真係有一對尾燈停咗十秒，先慢慢駛走。你記低咗時間同方向。",
        xp: 45,
        coins: 35,
      },
    ],
  },
  {
    id: "sq-arcade",
    title: "機舖打烊後嘅音樂",
    giver: "機舖老闆輝哥",
    desc: "機舖打烊斷電之後，仲傳嚟遊戲音樂同搖桿聲。",
    type: "talk",
    pos: { x: 9.0, z: -32 },
    markerLabel: "同輝哥傾偈",
    dialogBody:
      "輝哥拉低鐵閘，入面即刻傳嚟街機音樂。佢苦笑：「斷咗電㗎喇。班後生仔以前打機打到唔肯走，而家間舖自己打緊。」",
    choices: [
      {
        label: "入機舖查邊部機自己開",
        outcome: "原來係一部舊機嘅後備電池未拆，音樂係開機聲。輝哥鬆一口氣，俾咗你一疊舊遊戲幣做紀念。",
        xp: 46,
        coins: 30,
      },
      {
        label: "陪輝哥聽一陣，講下當年",
        outcome: "輝哥講起機舖全盛時期嘅熱鬧，話而家嘅靜，係另一種怪談。你記入檔案。",
        xp: 58,
        coins: 10,
      },
    ],
  },
  {
    id: "sq-tram",
    title: "電車夜更司機嘅尾班車",
    giver: "電車司機強叔",
    desc: "尾班電車之後，路軌上面仲會傳嚟叮叮聲。",
    type: "talk",
    pos: { x: 9.0, z: 40 },
    markerLabel: "同強叔傾偈",
    dialogBody:
      "強叔泊好尾班車，望住空路軌：「成日有人話，尾班車之後仲聽到叮叮聲，好似有一班車跟住我返廠。黑貓，你耳仔靈，幫我聽下。」",
    choices: [
      {
        label: "跳上路軌邊，聽叮叮聲嘅來源",
        outcome: "叮叮聲嚟自路軌熱脹冷縮，同埋遠處嘅風鈴。強叔笑住話，咁就安心返廠喇，俾咗你一張舊車票做紀念。",
        xp: 44,
        coins: 22,
      },
      {
        label: "陪強叔行返車廠，聽佢講舊事",
        outcome: "強叔講咗三十年電車舊事，哪條路邊個站有傳聞，佢一清二楚，你記滿一頁。",
        xp: 56,
        coins: 8,
      },
    ],
  },
  // 職業專屬支線
  {
    id: "sq-class-patrol",
    title: "更樓交更（夜巡員專屬）",
    giver: "老更夫伯伯",
    desc: "老更夫想將更樓嘅鑰匙同巡邏路線，交俾黑貓夜巡員。",
    type: "talk",
    pos: { x: 9.0, z: 9.5 },
    markerLabel: "更樓交更（夜巡員）",
    dialogBody:
      "老更夫伯伯拎住一串鑰匙，望住你件巡邏外套：「我守咗呢條街四十年，而家交俾你喇，黑貓。記住，巡邏唔係捉鬼，係陪條街過夜。」",
    choices: [
      {
        label: "接過鑰匙，跟伯伯行一次巡邏路線",
        outcome: "伯伯帶你行晒成條街嘅死角同燈位，邊度有傳聞、邊度要留意，一一交代。黑貓夜巡員，正式接更。",
        xp: 70,
        coins: 40,
      },
      {
        label: "陪伯伯喺更樓飲茶，聽佢講四十年",
        outcome: "四十年嘅街坊舊事，濃縮成一壺茶。你記低晒，檔案厚咗好多。",
        xp: 85,
        coins: 15,
      },
    ],
    classId: "patrol",
  },
  {
    id: "sq-class-medium",
    title: "盂蘭後巷聽聲（通靈師專屬）",
    giver: "調查點",
    desc: "後巷盂蘭燒衣之後，仲有把聲喺度講多謝。",
    type: "investigate",
    pos: { x: 8.5, z: -24 },
    markerLabel: "後巷聽聲（通靈師）",
    dialogBody:
      "後巷地下仲有燒衣嘅灰燼，空氣入面有一把好輕嘅聲講：「唔該晒……」你嘅鈴鐺無風自動。呢把聲，只有通靈師黑貓先聽得明。",
    choices: [
      {
        label: "搖鈴回應，送佢最後一程",
        outcome: "鈴聲入面，把聲慢慢散去，最後一句係「返屋企喇」。符籙披肩上面，多咗一層暖意。",
        xp: 75,
        coins: 35,
      },
      {
        label: "靜心聽晒佢嘅故事",
        outcome: "佢講咗一個好長嘅故事，關於一條街點樣記住一個人。你記入檔案，獲益良多。",
        xp: 90,
        coins: 12,
      },
    ],
    classId: "medium",
  },
  {
    id: "sq-class-reporter",
    title: "舊報紙檔案室（記者專屬）",
    giver: "檔案室管理員",
    desc: "舊報紙檔案室夜晚自己翻頁，管理員想黑貓記者幫手查。",
    type: "talk",
    pos: { x: 9.0, z: 52 },
    markerLabel: "檔案室查證（記者）",
    dialogBody:
      "管理員推一推眼鏡：「啲舊報紙夜晚自己翻頁，翻到嘅都係同傳聞有關嘅版面。你係記者黑貓，查證係你強項，幫我睇下。」",
    choices: [
      {
        label: "逐版對照傳聞同報道日期",
        outcome: "你發現幾宗傳聞嘅源頭報道，日期同街坊講法對唔上——原來傳聞係咁樣變形嘅。呢個發現，值一整版頭條。",
        xp: 80,
        coins: 30,
      },
      {
        label: "影低所有自己翻開嘅版面",
        outcome: "相機影低嘅版面，拼埋一齊係一張傳聞地圖。管理員俾咗你一封夜巡幣做線人費。",
        xp: 65,
        coins: 55,
      },
    ],
    classId: "reporter",
  },
  // 連鎖怪談三部曲
  {
    id: "sq-chain1",
    title: "連鎖怪談（一）：熄唔到嘅招牌再現",
    giver: "調查點",
    desc: "涼茶舖招牌個「涼」字，今晚亮起嘅唔止一個字。",
    type: "investigate",
    pos: { x: 8.5, z: -38 },
    markerLabel: "連鎖怪談（一）",
    dialogBody:
      "涼茶舖招牌今晚唔同咗：除咗「涼」字，隔籬仲亮起半個字，閃到好似想講嘢。街坊圍住睇，冇人敢行近。",
    choices: [
      {
        label: "記錄招牌閃爍嘅新規律",
        outcome: "新規律同之前完全唔同，似係一串數字。你記低晒——件事未完，仲有下文。",
        xp: 50,
        coins: 20,
      },
    ],
  },
  {
    id: "sq-chain2",
    title: "連鎖怪談（二）：招牌下面嘅信",
    giver: "調查點",
    desc: "招牌下面多咗一封冇署名嘅信，收信人係「夜巡嘅黑貓」。",
    type: "investigate",
    pos: { x: -8.5, z: -44 },
    markerLabel: "連鎖怪談（二）",
    dialogBody:
      "招牌下面嘅信箱，塞住一封黃色嘅信，封面寫住「夜巡嘅黑貓收」。入面得一句：「招牌記得每一間舖嘅名字，包括你嗰間。」",
    choices: [
      {
        label: "拆信，追查寄信人",
        outcome: "信紙係舊涼茶舖嘅單據紙。寄信人好似好了解你——件事越嚟越唔尋常，仲有最後一章。",
        xp: 60,
        coins: 25,
      },
    ],
    requiresQuestId: "sq-chain1",
  },
  {
    id: "sq-chain3",
    title: "連鎖怪談（三）：最後一間舖",
    giver: "調查點",
    desc: "招牌嘅閃爍指向街道盡頭一間從來冇人留意嘅舖。",
    type: "investigate",
    pos: { x: 0, z: -66 },
    markerLabel: "連鎖怪談（三）",
    dialogBody:
      "街道盡頭，有一間你行過無數次都冇留意嘅舖，招牌寫住「夜巡」兩個字，入面亮住暖黃嘅燈。門口貼住一張紙：「黑貓，辛苦喇，入嚟飲杯涼茶。」",
    choices: [
      {
        label: "推門入去，飲杯涼茶",
        outcome: "舖入面冇人，得一杯仲暖嘅涼茶同一本夜巡記錄簿，上面記住你查過嘅每一宗案件。原來條街，一直有記住你。飲完涼茶，成身暖晒。",
        xp: 110,
        coins: 70,
      },
      {
        label: "喺門口鞠躬，多謝條街",
        outcome: "招牌閃咗三下，好似回禮。黑貓同街道之間，有一種唔使講出口嘅默契。",
        xp: 95,
        coins: 85,
      },
    ],
    requiresQuestId: "sq-chain2",
  },
  {
    id: "sq-shards",
    title: "散落街道嘅霓虹碎片",
    giver: "收集委託",
    desc: "舊招牌拆卸嗰陣，6 塊霓虹碎片散落街道同貓道上面。搵返佢哋，拼返一塊完整招牌。",
    type: "collect",
    pos: { x: 7.5, z: 62 },
    markerLabel: "霓虹碎片委託告示",
    dialogBody:
      "告示板貼住：「舊招牌碎片散落街道，連貓道上面都有。搵齊 6 塊嘅街坊，有重酬。」碎片喺夜色入面泛住粉紅同青色嘅光。",
    choices: [
      {
        label: "接下委託，上貓道搵碎片",
        outcome: "你接下委託。街道同貓道上面泛住霓虹光嘅，就係散落嘅碎片，行近撳「拾起」就得。",
        xp: 5,
        coins: 0,
      },
    ],
    collectNeed: 6,
    collectReward: { xp: 120, coins: 90 },
  },
);


// 支線精選分層（質素優先，唔攤薄）：
// 精選約 8 條線回扣主線 — 6 條證詞支線逐宗對應主案 + 連鎖怪談三部曲（1 條線）+ 職業專屬（1 條線）。
// 其餘係街坊小委託，順手做有獎勵，唔做唔會卡主線。
// 支線進度跨更保留：接咗、收集到幾多，閂 game 聽晚再嚟都喺度，唔會每日重置。
const QUEST_ECHO: Record<string, { echoCaseId: string; echoNote: string }> = {
  "sq-tea": { echoCaseId: "choihung", echoNote: "阿昌嘅濕腳印證詞，直接幫你查彩虹站回聲" },
  "sq-granny": { echoCaseId: "namkoo", echoNote: "陳婆婆講嘅舊地名，對得上南固臺封信嘅地址" },
  "sq-pier": { echoCaseId: "wahfu", echoNote: "釣魚阿伯嘅海風證詞，係華富邨叫喚嘅鑰匙" },
  "sq-market": { echoCaseId: "kowloon", echoNote: "魚檔收檔聲證詞，講明城寨市集點告別" },
  "sq-rooftop": { echoCaseId: "cuhk", echoNote: "天台晾衫繩證詞，解開辮子路長椅刻字" },
  "sq-busstop": { echoCaseId: "tuenmun", echoNote: "巴士站刻字證詞，指出尾燈停低嘅取消站名" },
  "sq-chain1": { echoCaseId: "tuenmun", echoNote: "連鎖怪談三部曲（一）：招牌閃爍係成條線嘅起點" },
  "sq-chain2": { echoCaseId: "tuenmun", echoNote: "連鎖怪談三部曲（二）：招牌下面嘅信" },
  "sq-chain3": { echoCaseId: "tuenmun", echoNote: "連鎖怪談三部曲（三）：最後一間舖，成條街記得你" },
};
for (const q of SIDE_QUESTS) {
  const echo = QUEST_ECHO[q.id];
  if (echo) {
    q.tier = "core";
    q.echoCaseId = echo.echoCaseId;
    q.echoNote = echo.echoNote;
  } else if (q.classId) {
    q.tier = "core";
    q.echoNote = "職業專屬線：只有你嘅職業先查到呢條線索";
  } else {
    q.tier = "street";
  }
}
export const isCoreQuest = (q: SideQuestDef) => q.tier === "core";

export interface CollectibleDef {
  id: string;
  questId: string;
  x: number;
  z: number;
  label: string;
}

export const COLLECTIBLES: CollectibleDef[] = [
  { id: "tal-1", questId: "sq-talisman", x: 5.5, z: 44, label: "拾起平安符（1）" },
  { id: "tal-2", questId: "sq-talisman", x: -5.5, z: 16, label: "拾起平安符（2）" },
  { id: "tal-3", questId: "sq-talisman", x: 6, z: -8, label: "拾起平安符（3）" },
  { id: "tal-4", questId: "sq-talisman", x: -6, z: -36, label: "拾起平安符（4）" },
  { id: "tal-5", questId: "sq-talisman", x: 4.5, z: -52, label: "拾起平安符（5）" },
  { id: "shard-1", questId: "sq-shards", x: -9.5, z: 34, label: "拾起霓虹碎片（貓道）" },
  { id: "shard-2", questId: "sq-shards", x: 9.5, z: 10, label: "拾起霓虹碎片（貓道）" },
  { id: "shard-3", questId: "sq-shards", x: -6, z: -2, label: "拾起霓虹碎片" },
  { id: "shard-4", questId: "sq-shards", x: 9.5, z: -30, label: "拾起霓虹碎片（貓道）" },
  { id: "shard-5", questId: "sq-shards", x: -5, z: -56, label: "拾起霓虹碎片" },
  { id: "shard-6", questId: "sq-shards", x: 6, z: 64, label: "拾起霓虹碎片" },
];

export interface StreetEventDef {
  id: string;
  title: string;
  body: string;
  choices: { label: string; outcome: string; xp: number; coins: number }[];
}

// 隨機街頭事件：行街嗰陣隨機觸發，唔重複刷獎勵（每件事件記錄入圖鑑）
export const STREET_EVENTS: StreetEventDef[] = [
  {
    id: "ev-rain",
    title: "街頭事件：突然嘅陣雨",
    body: "雨突然大起嚟，黑貓毛濕晒。簷篷下面企住個婆婆，招手叫你過去避雨。",
    choices: [
      { label: "去簷篷避雨，聽婆婆講舊事", outcome: "婆婆講咗呢條街以前落雨嘅傳聞，你記低咗，雨都停咗。", xp: 22, coins: 10 },
      { label: "頂住雨繼續巡邏", outcome: "雨水洗走街道嘅塵，你發現一條平時睇唔到嘅貓道入口。", xp: 28, coins: 0 },
    ],
  },
  {
    id: "ev-cat",
    title: "街頭事件：街貓帶路",
    body: "一隻街貓喺你面前停低，望住你頸圈嘅鈴鐺，跟住向後巷跑，停低回頭望你。",
    choices: [
      { label: "跟街貓去後巷", outcome: "後巷入面有一窩啱啱出世嘅貓仔，街貓想你幫手守住。你守咗一陣，街坊嚟接手。", xp: 30, coins: 12 },
      { label: "同街貓打招呼，繼續巡邏", outcome: "街貓蹭咗你一下先走，好似認可咗你呢隻夜巡黑貓。", xp: 18, coins: 18 },
    ],
  },
  {
    id: "ev-sign",
    title: "街頭事件：招牌電流聲",
    body: "頭頂招牌發出滋滋聲，火花跌落嚟。街坊抬頭望，面色唔係幾好。",
    choices: [
      { label: "叫街坊行開，通知管理處", outcome: "管理處嚟到截電，街坊多謝你，塞咗封夜巡幣俾你。", xp: 20, coins: 30 },
      { label: "記錄招牌嘅閃爍規律", outcome: "規律同連鎖怪談嘅招牌有啲似，你記入檔案，留待對照。", xp: 32, coins: 5 },
    ],
  },
  {
    id: "ev-bus",
    title: "街頭事件：冇人嘅巴士",
    body: "一架巴士慢慢駛過，車廂入面一個人都冇，但報站聲照樣響：「下一站，夜巡。」",
    choices: [
      { label: "追住巴士睇清楚車牌", outcome: "車牌係一串你認得嘅數字——係你查過嘅案件編號。巴士轉彎就唔見咗。", xp: 34, coins: 8 },
      { label: "企定，記低時間同路線", outcome: "你記低晒。檔案入面，又多一宗未解嘅街頭傳聞。", xp: 24, coins: 16 },
    ],
  },
  {
    id: "ev-paper",
    title: "街頭事件：飛過嘅符紙",
    body: "一張黃色符紙俾風吹到你面前，上面嘅字你未見過，符紙仲暖嘅。",
    choices: [
      { label: "用爪㩒住符紙，睇清楚啲字", outcome: "字慢慢變成你認得嘅街名，跟住化成灰。呢條街，有嘢想話你知。", xp: 30, coins: 10 },
      { label: "將符紙貼返去街口嘅牆", outcome: "符紙貼上去嗰刻，成條街靜咗一靜，好似鬆一口氣。", xp: 26, coins: 20 },
    ],
  },
  {
    id: "ev-song",
    title: "街頭事件：天橋底嘅歌聲",
    body: "天橋底傳嚟舊歌聲，行近啲，歌聲停咗，得返一個收音機喺度播緊天氣報告。",
    choices: [
      { label: "企定聽多陣", outcome: "歌聲再起，原來係收音機轉台。你記低咗頻道，入面播緊幾十年前嘅節目。", xp: 28, coins: 12 },
      { label: "跟住哼兩句", outcome: "唔知邊度傳嚟一句和聲，黑貓毛炸起——但膽量好似大咗。", xp: 36, coins: 0 },
    ],
  },
  {
    id: "ev-lost",
    title: "街頭事件：迷路嘅遊客",
    body: "一個遊客拎住地圖，喺街口兜圈，見到黑貓就問：「唔該，呢度係邊？」",
    choices: [
      { label: "帶遊客行去大路", outcome: "遊客多謝你，話香港嘅黑貓好有禮貌，留低咗一封夜巡幣。", xp: 22, coins: 32 },
      { label: "跳上路牌，指俾佢睇方向", outcome: "遊客影低你指路嘅相，話要貼上網。黑貓夜巡，開始有人識。", xp: 30, coins: 14 },
    ],
  },
  {
    id: "ev-tram-ghost",
    title: "街頭事件：尾班電車怨靈",
    body: "尾班電車之後，路軌上面傳嚟叮叮聲，一架冇燈嘅電車慢慢駛過，車窗入面坐滿望住前面嘅影。車尾掛住一塊牌，寫住一個取消咗嘅站名。",
    choices: [
      { label: "跳上貓道，追住電車睇清楚", outcome: "電車喺霧入面散開之前，你睇到車入面嘅影全部望住你，輕輕點頭。呢班車，載緊返唔到屋企嘅人。", xp: 40, coins: 15 },
      { label: "喺站牌下面搖鈴送行", outcome: "鈴聲入面，叮叮聲慢慢遠去，好似終於到站。街坊話，嗰晚之後路軌靜咗好多。", xp: 34, coins: 24 },
    ],
  },
  {
    id: "ev-moon",
    title: "街頭事件：月亮好圓",
    body: "雲散開，月亮圓到好似一盞燈。成條街嘅貓都停低，望住個月亮。",
    choices: [
      { label: "坐低，同街貓一齊望月", outcome: "月光下面，街道嘅傳聞好似都靜咗。呢一刻，值得記入檔案。", xp: 26, coins: 16 },
      { label: "趁月光巡多一圈", outcome: "月光照出平時睇唔到嘅痕跡，你記低咗幾個新調查點。", xp: 34, coins: 6 },
    ],
  },
];
