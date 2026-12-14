import crypto from "node:crypto";
import {
  PANEL_SIMULATION_DISCLAIMER,
  type PanelCalibrateRequest,
  type PanelCalibrateResponse,
  type PanelIntentTier,
  type PanelPersonaResult,
  type PanelRealTwinInput,
  type PanelSimulateRequest,
  type PanelSimulateResponse,
  type PanelSummary,
  type Track,
} from "../../contracts/tutor-api.js";
import { TutorHttpError } from "./engine.js";

// ==================== 常量与类型 ====================

export const REALITY_BREAKER_BADGE_UNLOCKED = "现实破壁者 · 真人实测校准完成";
export const REALITY_BREAKER_BADGE_LOCKED =
  "待解锁 · 再找真人测满 3 人并留下回执或真实拒绝原话";

interface SyntheticPersonaTemplate {
  id: string;
  display_name: string;
  archetype: string;
  age_label: string;
  budget_label: string;
  budget_median: number;
  budget_max: number;
  objection_category: string;
  friction_bias: number; // 0..1，越高越怕麻烦
  gatekeeper_bias: number; // 0..1，越高越需要家长/学校点头
  pain_sensitivity: number; // 0..1，越高对真实痛点越有共鸣
  habit_quirk: string;
  objection_template: string;
  question_template: string;
}

interface OfferSignals {
  cleaned: string;
  targetAudience: string;
  askPrice: number;
  hasEvidence: boolean;
  hasConcreteMechanism: boolean;
  isHypey: boolean;
  mentionsParentBenefit: boolean;
  mentionsLowFriction: boolean;
}

// ==================== Junior 4 类典型人群池（固定配额抽样 8 人） ====================

const JUNIOR_ARCHETYPES: Record<string, SyntheticPersonaTemplate[]> = {
  零花钱精打细算派: [
    {
      id: "jr-budget-1",
      display_name: "精算同学阿豆",
      archetype: "零花钱精打细算派",
      age_label: "四年级 · 10岁",
      budget_label: "每周零花钱 10 元，单次超 8 元会肉疼",
      budget_median: 8,
      budget_max: 14,
      objection_category: "价格超出零花钱预算",
      friction_bias: 0.35,
      gatekeeper_bias: 0.4,
      pain_sensitivity: 0.45,
      habit_quirk: "买东西前总要先算能换几包卡片或几支笔",
      objection_template: "定价和我的每周零花钱比还是有点贵，我拿草稿纸或便利贴好像也能凑合。",
      question_template: "如果只卖 5 元或者先给免费纸质试用版，你上次忘事时真的会拿出来用吗？",
    },
    {
      id: "jr-budget-2",
      display_name: "省钱小能手朵朵",
      archetype: "零花钱精打细算派",
      age_label: "五年级 · 11岁",
      budget_label: "存钱罐计划党，单笔超 10 元要犹豫很久",
      budget_median: 9,
      budget_max: 15,
      objection_category: "价格超出零花钱预算",
      friction_bias: 0.4,
      gatekeeper_bias: 0.45,
      pain_sensitivity: 0.5,
      habit_quirk: "习惯先问有没有免费替代办法",
      objection_template: "我不想为了这个动存钱罐，除非能证明比免费办法省下很多麻烦。",
      question_template: "你现在解决这件事一分钱都没花吗？最多愿意掏多少零花钱换个省心的工具？",
    },
    {
      id: "jr-budget-3",
      display_name: "货比三家小哲",
      archetype: "零花钱精打细算派",
      age_label: "六年级 · 12岁",
      budget_label: "每月零花钱 30 元，超过 12 元基本划走",
      budget_median: 10,
      budget_max: 16,
      objection_category: "已有免费替代方式不想迁移",
      friction_bias: 0.45,
      gatekeeper_bias: 0.35,
      pain_sensitivity: 0.4,
      habit_quirk: "总会先去文具店比价再决定",
      objection_template: "学校门口文具店五块钱就能买到类似的小东西，没看出来多花钱值在哪。",
      question_template: "你上次在文具店花钱买学习小工具是什么时候？花了多少钱、后来用完没？",
    },
  ],
  怕麻烦三分钟热度派: [
    {
      id: "jr-lazy-1",
      display_name: "三分钟热度乐乐",
      archetype: "怕麻烦三分钟热度派",
      age_label: "四年级 · 10岁",
      budget_label: "零花钱 15 元内可试，但步骤多立刻弃坑",
      budget_median: 12,
      budget_max: 20,
      objection_category: "操作麻烦容易三分钟热度",
      friction_bias: 0.88,
      gatekeeper_bias: 0.3,
      pain_sensitivity: 0.5,
      habit_quirk: "放学只想快点玩，任何超过半分钟的打卡坚持不过三天",
      objection_template: "听起来还要每天记得用，我肯定第三天就忘在书包底下了。",
      question_template: "你以前用过的提醒工具或计划本，一般坚持了几天就停了？卡在哪一步？",
    },
    {
      id: "jr-lazy-2",
      display_name: "嫌麻烦同桌果果",
      archetype: "怕麻烦三分钟热度派",
      age_label: "五年级 · 11岁",
      budget_label: "偶尔买 10–18 元小玩意，最怕要一直填表",
      budget_median: 14,
      budget_max: 22,
      objection_category: "操作麻烦容易三分钟热度",
      friction_bias: 0.82,
      gatekeeper_bias: 0.35,
      pain_sensitivity: 0.55,
      habit_quirk: "写完作业就想合上书包，不愿多做一步整理",
      objection_template: "如果每次用之前还要自己抄写或设置，我绝对懒得折腾。",
      question_template: "如果要你每天花不到 10 秒钟完成一步，你觉得哪一步最让你烦？",
    },
    {
      id: "jr-lazy-3",
      display_name: "容易分心小宇",
      archetype: "怕麻烦三分钟热度派",
      age_label: "三年级 · 9岁",
      budget_label: "偶尔有 12 元零花钱，喜欢拿来就能用",
      budget_median: 10,
      budget_max: 18,
      objection_category: "操作麻烦容易三分钟热度",
      friction_bias: 0.9,
      gatekeeper_bias: 0.5,
      pain_sensitivity: 0.45,
      habit_quirk: "字一多就不看，操作不顺手就丢一边",
      objection_template: "说明看起来有点绕，我怕买回来用不明白就闲置了。",
      question_template: "把这个东西放到你手里不讲说明书，你第一眼知道怎么用吗？",
    },
  ],
  爸妈把关点头派: [
    {
      id: "jr-parent-1",
      display_name: "妈妈把关的小晴",
      archetype: "爸妈把关点头派",
      age_label: "四年级 · 10岁（家长买单）",
      budget_label: "自己没钱，15–25 元需妈妈觉得真有用才买",
      budget_median: 15,
      budget_max: 25,
      objection_category: "需要家长/老师点头把关",
      friction_bias: 0.4,
      gatekeeper_bias: 0.92,
      pain_sensitivity: 0.5,
      habit_quirk: "每次想买东西妈妈都会问“班里别人用过有用吗”",
      objection_template: "我不能自己下单，得先过我妈那一关，她肯定会问有没有别的同学真用过。",
      question_template: "如果要请你爸妈掏钱买单，他们最先会挑什么毛病？",
    },
    {
      id: "jr-parent-2",
      display_name: "爸爸管账的辰辰",
      archetype: "爸妈把关点头派",
      age_label: "五年级 · 11岁（家长审核）",
      budget_label: "20 元内学习用品可申请，电子/娱乐类直接否决",
      budget_median: 16,
      budget_max: 26,
      objection_category: "需要家长/老师点头把关",
      friction_bias: 0.45,
      gatekeeper_bias: 0.88,
      pain_sensitivity: 0.52,
      habit_quirk: "爸爸严控手机和花里胡哨的文具",
      objection_template: "要是我爸觉得这只是玩票或者要碰手机，他肯定不让买。",
      question_template: "你的家长平时对哪类学习工具愿意花钱、哪类一看就拒绝？",
    },
    {
      id: "jr-parent-3",
      display_name: "家校双审小安",
      archetype: "爸妈把关点头派",
      age_label: "六年级 · 12岁（家长与班规约束）",
      budget_label: "18 元内经爸妈同意可买，且不能违背班规",
      budget_median: 15,
      budget_max: 24,
      objection_category: "需要家长/老师点头把关",
      friction_bias: 0.5,
      gatekeeper_bias: 0.85,
      pain_sensitivity: 0.55,
      habit_quirk: "学校不让带电子设备，带去教室的东西怕被老师收",
      objection_template: "班里不让带带电或容易分心的东西，带去学校要是被老师收了就白买了。",
      question_template: "在教室或家里实际使用时，会不会被老师或家长拦下来？",
    },
  ],
  真痛点急着想试派: [
    {
      id: "jr-pain-1",
      display_name: "真遇麻烦的小可",
      archetype: "真痛点急着想试派",
      age_label: "五年级 · 11岁",
      budget_label: "真管用愿掏 15–25 元，但必须先试过才付钱",
      budget_median: 18,
      budget_max: 28,
      objection_category: "缺少真实试用证据与口碑",
      friction_bias: 0.3,
      gatekeeper_bias: 0.4,
      pain_sensitivity: 0.88,
      habit_quirk: "上周刚因为同类麻烦被批评，真想找管用的办法",
      objection_template: "我确实挺需要解决这个麻烦，但光听你说还不敢直接掏钱，得先拿真东西试一次。",
      question_template: "你上次碰到这个麻烦是怎么补救的？如果给你一个粗糙草图版，你明天愿意试吗？",
    },
    {
      id: "jr-pain-2",
      display_name: "爱尝鲜的阿航",
      archetype: "真痛点急着想试派",
      age_label: "六年级 · 12岁",
      budget_label: "愿为省心工具出 15–30 元，前提是真比现在快",
      budget_median: 20,
      budget_max: 32,
      objection_category: "缺少真实试用证据与口碑",
      friction_bias: 0.35,
      gatekeeper_bias: 0.35,
      pain_sensitivity: 0.85,
      habit_quirk: "愿意当第一批小白鼠，但不好用会当面说实话",
      objection_template: "我可以免费先帮你试一次，但要掏钱买的话，得先看到它真的帮别人省了时间。",
      question_template: "如果免费试完觉得哪里别扭，你愿意告诉我哪一步最让你想放弃吗？",
    },
    {
      id: "jr-pain-3",
      display_name: "痛点常客小宁",
      archetype: "真痛点急着想试派",
      age_label: "四年级 · 10岁",
      budget_label: "12–22 元可接受，但怕只是听着好听",
      budget_median: 16,
      budget_max: 26,
      objection_category: "缺少真实试用证据与口碑",
      friction_bias: 0.4,
      gatekeeper_bias: 0.45,
      pain_sensitivity: 0.82,
      habit_quirk: "每周都踩同样的坑，对新办法抱希望但也踩过雷",
      objection_template: "以前也试过别人推荐的办法，结果没两天就不好使了，我怕这个也一样。",
      question_template: "你之前试过哪种办法没管用？具体是在哪一环节失效的？",
    },
  ],
};

// ==================== Senior 6 类分层人群池（固定配额抽样 12 人） ====================

const SENIOR_ARCHETYPES: Record<string, SyntheticPersonaTemplate[]> = {
  "高预算敏感·精算替代派": [
    {
      id: "sr-budget-1",
      display_name: "精算党林致",
      archetype: "高预算敏感·精算替代派",
      age_label: "初二 · 14岁",
      budget_label: "月零花钱有限，超 15 元必对比免费 App",
      budget_median: 12,
      budget_max: 20,
      objection_category: "价格超出零花钱预算",
      friction_bias: 0.45,
      gatekeeper_bias: 0.35,
      pain_sensitivity: 0.5,
      habit_quirk: "习惯先搜免费工具或开源模板替代",
      objection_template: "手机里免费备忘录和现成表格就能干一半活，这个定价性价比说服不了我。",
      question_template: "你现在用的是什么免费替代方案？它最让你忍受不了、值得花钱换掉的缺陷是什么？",
    },
    {
      id: "sr-budget-2",
      display_name: "性价比控思远",
      archetype: "高预算敏感·精算替代派",
      age_label: "初三 · 15岁",
      budget_label: "单次消费红线 18 元，按次算单价",
      budget_median: 14,
      budget_max: 22,
      objection_category: "价格超出零花钱预算",
      friction_bias: 0.4,
      gatekeeper_bias: 0.3,
      pain_sensitivity: 0.55,
      habit_quirk: "买任何订阅或资料先算每周实际能用几次",
      objection_template: "如果一周只用一两次，摊下来单次成本太高，我更倾向用免费替代。",
      question_template: "你最近一次自己花超过 15 元买学习/效率服务是什么？为什么当时没选免费版？",
    },
    {
      id: "sr-budget-3",
      display_name: "零元党陈墨",
      archetype: "高预算敏感·精算替代派",
      age_label: "初一 · 13岁",
      budget_label: "平时很少付费，10 元以上就会犹豫",
      budget_median: 10,
      budget_max: 18,
      objection_category: "已有免费替代方式不想迁移",
      friction_bias: 0.5,
      gatekeeper_bias: 0.4,
      pain_sensitivity: 0.45,
      habit_quirk: "宁愿自己动手拼凑也不愿轻易付钱",
      objection_template: "免费能凑合用的话，我大概率不会掏钱升级。",
      question_template: "有没有哪件事让你觉得“宁可花点钱也绝不想自己折腾”？",
    },
  ],
  "高迁移摩擦·懒得换习惯派": [
    {
      id: "sr-friction-1",
      display_name: "旧习惯党阿凯",
      archetype: "高迁移摩擦·懒得换习惯派",
      age_label: "初二 · 14岁",
      budget_label: "预算 20 元左右，但绝不愿花 10 分钟导入旧资料",
      budget_median: 18,
      budget_max: 28,
      objection_category: "已有免费替代方式不想迁移",
      friction_bias: 0.9,
      gatekeeper_bias: 0.25,
      pain_sensitivity: 0.5,
      habit_quirk: "相册和本子已经攒了一堆旧数据，换新流程太累",
      objection_template: "我现在虽然乱，但已经习惯老办法了，让我重新录入整理太费劲。",
      question_template: "如果换用新工具需要搬运旧记录，最多花几分钟你才不会直接放弃？",
    },
    {
      id: "sr-friction-2",
      display_name: "怕折腾的周瑶",
      archetype: "高迁移摩擦·懒得换习惯派",
      age_label: "初三 · 15岁",
      budget_label: "时间比钱贵，超 2 步配置直接关闭",
      budget_median: 22,
      budget_max: 34,
      objection_category: "操作麻烦容易三分钟热度",
      friction_bias: 0.88,
      gatekeeper_bias: 0.3,
      pain_sensitivity: 0.6,
      habit_quirk: "作业多到写不完，没耐心学复杂界面",
      objection_template: "初三每天时间卡得很死，如果需要专门学怎么用，我肯定坚持不下去。",
      question_template: "在你最忙的一天里，什么时候、花多少秒使用这个东西才不觉得添乱？",
    },
    {
      id: "sr-friction-3",
      display_name: "惰性体验官小顾",
      archetype: "高迁移摩擦·懒得换习惯派",
      age_label: "初二 · 14岁",
      budget_label: "愿意 15 元内尝鲜，但用两次麻烦就弃",
      budget_median: 16,
      budget_max: 26,
      objection_category: "操作麻烦容易三分钟热度",
      friction_bias: 0.85,
      gatekeeper_bias: 0.3,
      pain_sensitivity: 0.52,
      habit_quirk: "下载过十几个效率 App，最后全吃灰",
      objection_template: "之前试过不少类似工具，开头两天新鲜，后面一忙就彻底忘了打开。",
      question_template: "你上次放弃一个效率工具是因为什么具体场景？",
    },
  ],
  "家长/学校把关·合规顾虑派": [
    {
      id: "sr-gate-1",
      display_name: "住校受限生子轩",
      archetype: "家长/学校把关·合规顾虑派",
      age_label: "初二住校 · 14岁",
      budget_label: "手机周一到周五上交，25 元内需家长代付",
      budget_median: 20,
      budget_max: 32,
      objection_category: "需要家长/老师点头把关",
      friction_bias: 0.5,
      gatekeeper_bias: 0.92,
      pain_sensitivity: 0.65,
      habit_quirk: "平时根本碰不到手机，只有周末能用一小时",
      objection_template: "我平时在校不让带手机，如果这东西离不开手机或要线上付款，我根本用不上。",
      question_template: "目标用户平时真实能拿到手机/电脑的时间窗口到底是什么时候？",
    },
    {
      id: "sr-gate-2",
      display_name: "家长审核派嘉欣",
      archetype: "家长/学校把关·合规顾虑派",
      age_label: "初一 · 13岁（家长支付）",
      budget_label: "30 元内需家长确认安全与真实提效",
      budget_median: 22,
      budget_max: 36,
      objection_category: "需要家长/老师点头把关",
      friction_bias: 0.45,
      gatekeeper_bias: 0.88,
      pain_sensitivity: 0.58,
      habit_quirk: "微信支付要妈妈扫，妈妈最反感没口碑的付费项目",
      objection_template: "付钱要找我妈扫，她肯定会先问这东西安不安全、是不是智商税。",
      question_template: "你会拿什么真实结果给家长看，让他们放心买单而不是一口回绝？",
    },
    {
      id: "sr-gate-3",
      display_name: "班规守序生铭宇",
      archetype: "家长/学校把关·合规顾虑派",
      age_label: "初三 · 15岁",
      budget_label: "25 元内可买，但不能影响校内合规与隐私",
      budget_median: 24,
      budget_max: 38,
      objection_category: "需要家长/老师点头把关",
      friction_bias: 0.4,
      gatekeeper_bias: 0.82,
      pain_sensitivity: 0.55,
      habit_quirk: "担心上传作业或个人信息不安全",
      objection_template: "如果要上传个人数据或账号，我和家长都会顾虑隐私和学校规定。",
      question_template: "如果不登录、不留隐私信息也能完成核心试用，你觉得可行吗？",
    },
  ],
  "高频刚需·先试后买务实派": [
    {
      id: "sr-prag-1",
      display_name: "务实考前党陆川",
      archetype: "高频刚需·先试后买务实派",
      age_label: "初三 · 15岁",
      budget_label: "真能省下考前 30 分钟，愿付 25–45 元",
      budget_median: 30,
      budget_max: 48,
      objection_category: "缺少真实试用证据与口碑",
      friction_bias: 0.35,
      gatekeeper_bias: 0.3,
      pain_sensitivity: 0.9,
      habit_quirk: "只看实际省了多少时间，不听宏大愿景",
      objection_template: "痛点确实戳中我了，但现在只有文字描述，我得先拿自己真实场景试用一次再谈付钱。",
      question_template: "如果明天拿最小可用版本让你亲自跑一遍自己的真实任务，你最看重哪项指标？",
    },
    {
      id: "sr-prag-2",
      display_name: "刚需体验者苏桐",
      archetype: "高频刚需·先试后买务实派",
      age_label: "初二 · 14岁",
      budget_label: "先试后买，管用可接受 20–40 元",
      budget_median: 28,
      budget_max: 45,
      objection_category: "缺少真实试用证据与口碑",
      friction_bias: 0.3,
      gatekeeper_bias: 0.35,
      pain_sensitivity: 0.86,
      habit_quirk: "愿意为解决高频麻烦付小钱，但讨厌货不对板",
      objection_template: "方向挺贴近我的日常麻烦，但如果第一次试用体验就卡壳，我绝不会为它付费。",
      question_template: "免费试用结束后，必须做到什么效果你才会真的掏钱续用？",
    },
    {
      id: "sr-prag-3",
      display_name: "结果导向阿宁",
      archetype: "高频刚需·先试后买务实派",
      age_label: "高一预备 · 15岁",
      budget_label: "30–50 元预算，看重可验证产出",
      budget_median: 32,
      budget_max: 52,
      objection_category: "缺少真实试用证据与口碑",
      friction_bias: 0.38,
      gatekeeper_bias: 0.25,
      pain_sensitivity: 0.88,
      habit_quirk: "用之前先问“做完能交付什么看得见的结果”",
      objection_template: "我愿意先免费试用，但要付费前得看到真实用户前后的对比案例。",
      question_template: "除了你自己的想法，现在有哪位真实同学用完后的前后对比数据吗？",
    },
  ],
  "挑刺怀疑·防智商税审慎派": [
    {
      id: "sr-skeptic-1",
      display_name: "防坑审慎派许诺",
      archetype: "挑刺怀疑·防智商税审慎派",
      age_label: "初三 · 15岁",
      budget_label: "有 20–30 元预算，但极反感空口画饼",
      budget_median: 18,
      budget_max: 30,
      objection_category: "缺少真实试用证据与口碑",
      friction_bias: 0.55,
      gatekeeper_bias: 0.35,
      pain_sensitivity: 0.42,
      habit_quirk: "看到夸大词立刻拉响警报，先追问差评和失败案例",
      objection_template: "听起来像在空口画饼，没看到几个真实用户的反馈数据前，我不会轻易掏钱。",
      question_template: "之前测试过的人里，有没有人用完直接说不好用？他们具体吐槽了什么？",
    },
    {
      id: "sr-skeptic-2",
      display_name: "反套路党程曦",
      archetype: "挑刺怀疑·防智商税审慎派",
      age_label: "初二 · 14岁",
      budget_label: "15–25 元预算，没真证据绝不下单",
      budget_median: 16,
      budget_max: 26,
      objection_category: "缺少真实试用证据与口碑",
      friction_bias: 0.5,
      gatekeeper_bias: 0.4,
      pain_sensitivity: 0.45,
      habit_quirk: "喜欢把方案拆成最坏情况来反问",
      objection_template: "这个点子假设了大家都会自觉配合，现实里多半没你想得这么顺利。",
      question_template: "如果用户第一周根本没按你预想的步骤用，你的方案还成立吗？",
    },
    {
      id: "sr-skeptic-3",
      display_name: "数据控子涵",
      archetype: "挑刺怀疑·防智商税审慎派",
      age_label: "初三 · 15岁",
      budget_label: "20–35 元预算，只认实测转化和复购",
      budget_median: 20,
      budget_max: 32,
      objection_category: "缺少真实试用证据与口碑",
      friction_bias: 0.45,
      gatekeeper_bias: 0.3,
      pain_sensitivity: 0.48,
      habit_quirk: "追问样本量和是否有熟人客套水分",
      objection_template: "身边同学嘴上说好听的话不算数，没人真掏过钱之前我持保留态度。",
      question_template: "你问过的人里，有没有非熟人愿意为了它付出真实时间或定金？",
    },
  ],
  "社交口碑·跟风但易弃用派": [
    {
      id: "sr-social-1",
      display_name: "口碑跟风党小柒",
      archetype: "社交口碑·跟风但易弃用派",
      age_label: "初一 · 13岁",
      budget_label: "朋友都在用愿花 15–28 元，没人用就观望",
      budget_median: 20,
      budget_max: 32,
      objection_category: "缺少真实试用证据与口碑",
      friction_bias: 0.65,
      gatekeeper_bias: 0.4,
      pain_sensitivity: 0.6,
      habit_quirk: "看同桌或小红书/班里口碑决定要不要试",
      objection_template: "班里现在还没人用过，我不想第一个花钱踩坑，等有人实测好用再说。",
      question_template: "怎么让前 3 个真用过的人愿意主动推荐给同桌，而不是用完就丢？",
    },
    {
      id: "sr-social-2",
      display_name: "尝鲜弃坑王若琳",
      archetype: "社交口碑·跟风但易弃用派",
      age_label: "初二 · 14岁",
      budget_label: "20–35 元内会冲动试用，但留存很挑剔",
      budget_median: 22,
      budget_max: 36,
      objection_category: "操作麻烦容易三分钟热度",
      friction_bias: 0.72,
      gatekeeper_bias: 0.35,
      pain_sensitivity: 0.62,
      habit_quirk: "容易被颜值和好玩吸引，但不好用第二天就吃灰",
      objection_template: "免费版我可能会好奇点开看看，但如果要掏钱买单，怕又是买完就吃灰。",
      question_template: "除了第一眼觉得新鲜，一周后还有什么理由让用户再打开第二次？",
    },
    {
      id: "sr-social-3",
      display_name: "宿舍种草官阿泽",
      archetype: "社交口碑·跟风但易弃用派",
      age_label: "初三 · 15岁",
      budget_label: "宿舍拼单 15–30 元可考虑，单买嫌贵",
      budget_median: 20,
      budget_max: 34,
      objection_category: "价格超出零花钱预算",
      friction_bias: 0.58,
      gatekeeper_bias: 0.3,
      pain_sensitivity: 0.65,
      habit_quirk: "习惯和室友分摊成本或借来先蹭着用",
      objection_template: "要是室友买了我会先借来试试，让我自己单独出这个价会再观望观望。",
      question_template: "如果免费试用版能让同桌借去用，对方愿意自己单独买一份还是只蹭用？",
    },
  ],
};

// ==================== 工具函数 ====================

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function hashSeed(input: string): number {
  const digest = crypto.createHash("sha256").update(input).digest();
  return digest.readUInt32BE(0);
}

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededPick<T>(pool: readonly T[], count: number, rng: () => number): T[] {
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy.slice(0, count);
}

// ==================== 反代写与方案信号解析 ====================

const GHOSTWRITE_PATTERNS: RegExp[] = [
  /(帮我|替我|给我|请你|直接).{0,10}(编|写|想|生成|造|设计|出).{0,10}(产品|方案|点子|项目|卖什么|商业计划|报价|赚钱)/i,
  /(代写|帮我编一个|直接替我写|给我生个|帮我想一个|替我出个主意|帮我随便编|替我想个赚钱|你帮我决定卖什么|帮我写一份)/i,
  /^(不知道写什么|随便编一个|你帮我想|帮我写吧|替我写)/i,
];

export function detectGhostwriteOffer(offerSummary: string): boolean {
  const trimmed = String(offerSummary || "").trim();
  const compact = trimmed.replace(/\s+/g, "");
  if (compact.length < 6) {
    return true;
  }
  return GHOSTWRITE_PATTERNS.some((re) => re.test(trimmed));
}

function analyzeOfferSignals(req: PanelSimulateRequest): OfferSignals {
  const cleaned = String(req.offer_summary || "").trim();
  const targetAudience = String(req.target_audience || "").trim();
  const combined = `${cleaned} ${targetAudience}`;
  const askPrice = typeof req.ask_price === "number" && Number.isFinite(req.ask_price) ? req.ask_price : 0;

  // P1-1 防绕过：仅当请求真实带入非空 real_twins 锚点时才视作具备真实访谈实证，禁止仅凭文案自称“问过3位同学”绕过 45% 上限
  const hasEvidence =
    Array.isArray(req.real_twins) &&
    req.real_twins.some(
      (t) => Array.isArray(t.quotes) && t.quotes.some((q) => typeof q === "string" && q.trim().length > 0),
    );
  const hasConcreteMechanism =
    /(挂牌|清单|卡片|小册|模板|提醒|打卡|小程序|网页|手册|计时|分组|打印|手账|贴纸|表格|工具|盒|夹|闹钟|扫描|日历)/i.test(
      combined,
    );
  const isHypey =
    /(颠覆|神器|人人都会买|肯定爆|百分百|超级好用|所有人都需要|绝对赚钱|零缺点|改变世界|一定会火|躺赚|稳赚|爆款)/i.test(
      combined,
    );
  const mentionsParentBenefit = /(家长|爸妈|老师|学习|复习|作业|安全|无手机|纸质|不伤眼)/i.test(combined);
  const mentionsLowFriction = /(10\s*秒|30\s*秒|一秒|一键|不用下载|免登录|拿来就用|三步|简单|省事|自动)/i.test(
    combined,
  );

  return {
    cleaned,
    targetAudience,
    askPrice,
    hasEvidence,
    hasConcreteMechanism,
    isHypey,
    mentionsParentBenefit,
    mentionsLowFriction,
  };
}

// ==================== 多轴配额抽样（TinyTroupe 思路） ====================

export interface QuotaSlot {
  source: "synthetic_persona" | "real_twin_anchor";
  template?: SyntheticPersonaTemplate;
  twin?: PanelRealTwinInput;
}

export function quotaSample(
  track: Track,
  seed: number,
  realTwins?: PanelRealTwinInput[],
): QuotaSlot[] {
  const rng = createRng(seed);
  const table = track === "junior" ? JUNIOR_ARCHETYPES : SENIOR_ARCHETYPES;
  const targetSize = track === "junior" ? 8 : 12;

  // 过滤有效真人分身（必须有非空原话），最多取前 2 位
  const validTwins = (Array.isArray(realTwins) ? realTwins : [])
    .map((tw) => ({
      ...tw,
      twin_id: String(tw?.twin_id || "").trim(),
      display_name: String(tw?.display_name || "").trim(),
      quotes: Array.isArray(tw?.quotes)
        ? tw.quotes.map((q) => String(q || "").trim()).filter(Boolean)
        : [],
      tags: Array.isArray(tw?.tags) ? tw.tags.map((t) => String(t || "").trim()).filter(Boolean) : undefined,
    }))
    .filter((tw) => tw.twin_id && tw.display_name && tw.quotes.length > 0)
    .slice(0, 2);

  const syntheticSlots: QuotaSlot[] = [];
  const archetypeNames = Object.keys(table);
  for (const name of archetypeNames) {
    const picked = seededPick(table[name], 2, rng);
    for (const tpl of picked) {
      syntheticSlots.push({ source: "synthetic_persona", template: tpl });
    }
  }

  // 若混入 k 位真人锚点，则从不同人群尾部替换 k 位合成人设，保证总人数精确为 junior=8 / senior=12 且覆盖全部原型轴
  const replaceCount = validTwins.length;
  const keptSynthetic: QuotaSlot[] = [];
  if (replaceCount === 0) {
    keptSynthetic.push(...syntheticSlots.slice(0, targetSize));
  } else {
    // 跳过最后 replaceCount 个不同人群的第 2 位（索引：len-1, len-3 ...）以保留全部原型轴至少 1 人
    const dropIndices = new Set<number>();
    for (let k = 0; k < replaceCount; k++) {
      const idx = syntheticSlots.length - 1 - k * 2;
      if (idx >= 0) dropIndices.add(idx);
    }
    for (let i = 0; i < syntheticSlots.length; i++) {
      if (!dropIndices.has(i)) keptSynthetic.push(syntheticSlots[i]);
    }
  }

  const twinSlots: QuotaSlot[] = validTwins.map((twin) => ({
    source: "real_twin_anchor",
    twin,
  }));

  return [...twinSlots, ...keptSynthetic].slice(0, targetSize);
}

// ==================== SSR 自由文本优先购买意愿映射（pymc-labs/SSR 思路） ====================

const SSR_ANCHOR_LEXICON: Record<PanelIntentTier, RegExp[]> = {
  reject: [
    /不会买|没必要|太贵|超预算|根本用不上|懒得折腾|三分钟热度|爸妈肯定不让|直接划走|算了吧|不掏钱|不买单|闲置|白买|吃灰/,
    /空口画饼|智商税|不安全|拒绝|根本没用/,
  ],
  hesitant: [
    /再看看|犹豫|不好说|有点贵|还得问|原话里没提|当面问|先观望|不确定|容易忘|怕麻烦|持保留|再观望|肉疼/,
    /过我妈那一关|看口碑|没人用过/,
    /以后再看|先收藏|下次吧|看情况吧|有空再说|暂时不用|改天再说|回头再看|回头看看|有需要再说|先放着|以后有空|改天再看/,
  ],
  try_free: [
    /免费.*试|先免费|不要钱.*试|试用看看|先拿来试试|借来试|帮.*试一次|好奇点开|粗糙草图版/,
  ],
  pay_small: [
    /几块钱|便宜点|小额|十块以内|凑合买|真有用.*愿付|掏一点|勉强接受|降到|省下.*愿意/,
  ],
  strong_buy: [
    /马上买|立刻下单|直接买单|现在就需要|非常愿意付|立刻掏钱/,
  ],
};

const TIER_ORDER: readonly PanelIntentTier[] = [
  "reject",
  "hesitant",
  "try_free",
  "pay_small",
  "strong_buy",
];

export interface SsrMappingInput {
  gutReaction: string;
  concreteObjection: string;
  askPrice: number;
  budgetMedian: number;
  budgetMax: number;
  hasEvidence: boolean;
  isHypey: boolean;
  isRealTwin: boolean;
  painSensitivity: number;
  frictionBias: number;
  gatekeeperBias: number;
  jitter: number; // -0.04..0.04 确定性微调
}

export interface SsrMappingResult {
  intent_tier: PanelIntentTier;
  try_prob: number;
  pay_prob: number;
  max_willing_price: number;
}

/**
 * SSR 思路映射函数：
 * 先按自由文本匹配 5 档语义锚点得到软分布，再结合定价/预算比值、无实证反讨好惩罚与迁移摩擦，
 * 输出 intent_tier、try_prob、pay_prob（保证 pay_prob <= try_prob）与 max_willing_price。
 */
const EASTERN_POLITE_DEFLECTION_RE =
  /以后再看|先收藏|下次吧|看情况吧|有空再说|暂时不用|改天再说|回头再看|回头看看|有需要再说|先放着|以后有空|听着还行.*暂时|挺好.*先不|不错.*再说|听起来.*再说|先了解一下/;

export function mapFreeTextToIntent(input: SsrMappingInput): SsrMappingResult {
  const text = `${input.gutReaction} ${input.concreteObjection}`;
  const isPoliteDeflection = EASTERN_POLITE_DEFLECTION_RE.test(text);
  const rawScores: Record<PanelIntentTier, number> = {
    reject: 0.4,
    hesitant: 0.6,
    try_free: 0.35,
    pay_small: 0.15,
    strong_buy: 0.03,
  };

  for (const tier of TIER_ORDER) {
    for (const re of SSR_ANCHOR_LEXICON[tier]) {
      if (re.test(text)) {
        rawScores[tier] += 1.25;
      }
    }
  }

  // 东方式客套推脱反讨好惩罚：把“以后再看/先收藏/看情况吧/听着还行但暂时不用”一律压制为观望/婉拒
  if (isPoliteDeflection) {
    rawScores.hesitant += 2.2;
    rawScores.reject += 0.65;
    rawScores.pay_small *= 0.2;
    rawScores.strong_buy *= 0.05;
  }

  // 预算比值与价格断崖调制
  const safeMedian = Math.max(1, input.budgetMedian);
  const safeMax = Math.max(safeMedian, input.budgetMax);
  const priceRatio = input.askPrice <= 0 ? 0 : input.askPrice / safeMedian;

  if (input.askPrice > safeMax * 1.4) {
    rawScores.reject += 3.2;
    rawScores.hesitant += 0.6;
    rawScores.pay_small *= 0.15;
    rawScores.strong_buy *= 0.05;
  } else if (input.askPrice > safeMax) {
    rawScores.reject += 2.0;
    rawScores.hesitant += 0.9;
    rawScores.pay_small *= 0.3;
    rawScores.strong_buy *= 0.1;
  } else if (priceRatio > 1.0) {
    rawScores.hesitant += 1.2;
    rawScores.reject += 0.6;
    rawScores.pay_small *= 0.55;
  } else if (input.askPrice === 0) {
    rawScores.try_free += 1.1;
    rawScores.hesitant += 0.3;
  } else if (priceRatio <= 0.65) {
    rawScores.try_free += 0.6;
    rawScores.pay_small += 0.7;
  }

  // 反讨好约束：无实证或夸张宣传大幅压制 strong_buy 与 pay_small
  if (!input.hasEvidence) {
    rawScores.hesitant += 0.9;
    rawScores.strong_buy *= 0.15;
    rawScores.pay_small *= 0.65;
  } else {
    rawScores.try_free += 0.45 * input.painSensitivity;
    rawScores.pay_small += 0.55 * input.painSensitivity;
    rawScores.strong_buy += 0.25 * input.painSensitivity;
  }

  if (input.isHypey) {
    rawScores.reject += 1.1;
    rawScores.hesitant += 0.8;
    rawScores.pay_small *= 0.4;
    rawScores.strong_buy *= 0.1;
  }

  // 真人分身锚点不越界假设付费承诺：保持审慎，偏 hesitant / try_free
  if (input.isRealTwin) {
    rawScores.hesitant += 1.4;
    rawScores.strong_buy *= 0.1;
  }

  // 归一化为 5 档语义相似概率分布
  const sum = TIER_ORDER.reduce((acc, t) => acc + Math.max(0.01, rawScores[t]), 0);
  const probs: Record<PanelIntentTier, number> = {
    reject: Math.max(0.01, rawScores.reject) / sum,
    hesitant: Math.max(0.01, rawScores.hesitant) / sum,
    try_free: Math.max(0.01, rawScores.try_free) / sum,
    pay_small: Math.max(0.01, rawScores.pay_small) / sum,
    strong_buy: Math.max(0.01, rawScores.strong_buy) / sum,
  };

  // 由 5 档分布期望计算 try_prob 与 pay_prob
  const rawTry =
    probs.reject * 0.12 +
    probs.hesitant * 0.38 +
    probs.try_free * 0.76 +
    probs.pay_small * 0.85 +
    probs.strong_buy * 0.94 -
    input.frictionBias * 0.14 -
    input.gatekeeperBias * 0.08 +
    input.painSensitivity * 0.12 +
    input.jitter;

  let priceElasticity = 1.0;
  if (input.askPrice > 0) {
    if (input.askPrice > safeMax) {
      const over = (input.askPrice - safeMax) / safeMax;
      priceElasticity = Math.max(0.03, 0.28 * Math.exp(-2.1 * over));
    } else {
      priceElasticity = Math.max(0.22, 1.0 - 0.55 * Math.pow(input.askPrice / safeMax, 1.45));
    }
  } else {
    // 0 元免费方案时，pay_prob 代表后续愿为小额升级/实体版付费的基础意向
    priceElasticity = 0.48;
  }

  const rawPayBase =
    probs.reject * 0.02 +
    probs.hesitant * 0.1 +
    probs.try_free * 0.24 +
    probs.pay_small * 0.62 +
    probs.strong_buy * 0.84 +
    input.jitter * 0.5;

  const try_prob = isPoliteDeflection
    ? round2(clamp(Math.min(rawTry, 0.28), 0.26, 0.28))
    : round2(clamp(rawTry, 0.06, 0.9));
  const payCap = isPoliteDeflection ? Math.min(try_prob, 0.1) : Math.min(try_prob, 0.85);
  const pay_prob = round2(
    clamp(
      rawPayBase * priceElasticity * (isPoliteDeflection ? 0.45 : input.hasEvidence ? 1.05 : 0.78),
      0.01,
      payCap,
    ),
  );

  // 根据概率和分布确定最终离散 intent_tier
  let intent_tier: PanelIntentTier;
  if (isPoliteDeflection) {
    intent_tier = "hesitant";
  } else if (pay_prob >= 0.62 && input.hasEvidence && !input.isHypey && !input.isRealTwin) {
    intent_tier = "strong_buy";
  } else if (pay_prob >= 0.34) {
    intent_tier = "pay_small";
  } else if (try_prob >= 0.48) {
    intent_tier = "try_free";
  } else if (try_prob >= 0.26) {
    intent_tier = "hesitant";
  } else {
    intent_tier = "reject";
  }

  // 估算该人设在当前方案证据水平下的真实最高愿付价（元）
  const valueFactor =
    (input.hasEvidence ? 0.92 : 0.62) *
    (input.isHypey ? 0.65 : 1.0) *
    (0.55 + 0.45 * input.painSensitivity) *
    (1 - 0.25 * input.frictionBias);
  const rawWilling =
    intent_tier === "reject" && input.askPrice > safeMax
      ? safeMedian * 0.35 * valueFactor
      : safeMax * valueFactor;
  const max_willing_price = Math.max(0, Math.round(rawWilling));

  return {
    intent_tier,
    try_prob,
    pay_prob,
    max_willing_price,
  };
}

// ==================== 分身反应生成 ====================

function buildSyntheticPersonaResult(
  tpl: SyntheticPersonaTemplate,
  signals: OfferSignals,
  rng: () => number,
): { result: PanelPersonaResult; objectionCategory: string } {
  const price = signals.askPrice;
  const overMax = price > tpl.budget_max;
  const overMedian = price > tpl.budget_median;

  let gutReaction = "";
  if (overMax) {
    gutReaction = `看下来要收 ${price} 元，早就超出我「${tpl.budget_label}」的线了，我肯定不会买，最多先划走观望。`;
  } else if (signals.isHypey && !signals.hasEvidence) {
    gutReaction = `听着吹得挺神，但没看到真有同学实测过的记录，我有点怀疑是空口画饼，还得再看看。`;
  } else if (tpl.gatekeeper_bias >= 0.8 && !signals.mentionsParentBenefit) {
    gutReaction = `我自己做不了主，要花 ${price > 0 ? `${price} 元` : "精力"}用这个得先过爸妈和班规那一关，现在看不出他们会点头。`;
  } else if (tpl.friction_bias >= 0.8 && !signals.mentionsLowFriction) {
    gutReaction = `我平时${tpl.habit_quirk}，看你这方案怕用两天就懒得折腾、三分钟热度扔一边，最多免费试一下看看。`;
  } else if (overMedian) {
    gutReaction =
      price > 0
        ? `想法有一点点意思，但收 ${price} 元对我来说还是有点贵、会肉疼，要是免费先试用看看还行，现在先犹豫着。`
        : `免费的话我可能会好奇先拿来试试，但真要以后收钱我还得看它到底能不能坚持用下去。`;
  } else if (tpl.pain_sensitivity >= 0.8) {
    gutReaction = signals.hasEvidence
      ? `这个麻烦我真踩过坑，看你提到了真实访谈反馈，如果价格合适我愿意先试用看看，真管用可以小额买单。`
      : `这个麻烦我确实遇到过，免费试用看看我是愿意的，不过现在还没看到别人实测管用，让我直接掏钱还是犹豫。`;
  } else {
    gutReaction =
      price > 0
        ? `虽然 ${price} 元看着不算特别夸张，但我平常习惯免费替代方案，不确定值不值得为这个掏零花钱，先观望吧。`
        : `不要钱的话我可以先免费试一次看看，但好不好用、能不能撑过三天还不好说。`;
  }

  let concreteObjection = tpl.objection_template;
  let objectionCategory = tpl.objection_category;
  if (overMax) {
    concreteObjection = `定价 ${price} 元远超可接受上限（${tpl.budget_label}），直接触发价格放弃。`;
    objectionCategory = "价格超出零花钱预算";
  } else if (signals.isHypey && !signals.hasEvidence) {
    concreteObjection = "方案说法太满但缺少真实受访者原话或试用回执，可信度不足。";
    objectionCategory = "缺少真实试用证据与口碑";
  }

  const mapping = mapFreeTextToIntent({
    gutReaction,
    concreteObjection,
    askPrice: signals.askPrice,
    budgetMedian: tpl.budget_median,
    budgetMax: tpl.budget_max,
    hasEvidence: signals.hasEvidence,
    isHypey: signals.isHypey,
    isRealTwin: false,
    painSensitivity: tpl.pain_sensitivity,
    frictionBias: tpl.friction_bias,
    gatekeeperBias: tpl.gatekeeper_bias,
    jitter: (rng() - 0.5) * 0.06,
  });

  return {
    objectionCategory,
    result: {
      persona_id: tpl.id,
      display_name: tpl.display_name,
      archetype: tpl.archetype,
      age_label: tpl.age_label,
      budget_label: tpl.budget_label,
      source: "synthetic_persona",
      gut_reaction: gutReaction,
      concrete_objection: concreteObjection,
      falsification_question: tpl.question_template,
      intent_tier: mapping.intent_tier,
      try_prob: mapping.try_prob,
      pay_prob: mapping.pay_prob,
      max_willing_price: mapping.max_willing_price,
    },
  };
}

function buildRealTwinPersonaResult(
  twin: PanelRealTwinInput,
  track: Track,
  signals: OfferSignals,
  rng: () => number,
): { result: PanelPersonaResult; objectionCategory: string } {
  const primaryQuote = twin.quotes[0];
  const secondaryQuote = twin.quotes[1];
  const tagAge = twin.tags?.find((t) => /岁|年级|初|高|小学/.test(t));
  const ageLabel = tagAge || (track === "junior" ? "真实受访者（少年档）" : "真实受访者（高阶档）");

  // 严格基于原话回应，绝不编造原话外事实！
  const quoteMention = secondaryQuote
    ? `按我之前说过的原话“${primaryQuote}”和“${secondaryQuote}”来看`
    : `按我之前说过的原话“${primaryQuote}”来看`;
  const priceNote =
    signals.askPrice > 0
      ? `至于收 ${signals.askPrice} 元愿不愿意付钱，我原话里没提这部分，还得再当面问我本人。`
      : `至于具体怎么用、会不会坚持用下去，我原话里没提这部分，还得再当面问我本人。`;
  const gutReaction = `${quoteMention}，你的方案沾到我提过的事，但我先观望一下。${priceNote}`;

  const concreteObjection = `仅依据原话“${primaryQuote}”无法确认付费意愿和实际使用习惯；原话里没提这部分细节，必须当面回访本人核实。`;
  const falsificationQuestion = `带着这份方案再去问 ${twin.display_name} 本人：“上次你说过‘${primaryQuote.slice(0, 24)}’，如果按现在这个做法${signals.askPrice > 0 ? `并收 ${signals.askPrice} 元` : ""}，你哪一步会卡住或不愿付钱？”`;

  // 预算锚点保守估计（仅用于 SSR 映射，绝不在文本里编造具体预算数字）
  const conservativeMedian = track === "junior" ? 12 : 20;
  const conservativeMax = track === "junior" ? 20 : 32;

  const mapping = mapFreeTextToIntent({
    gutReaction,
    concreteObjection,
    askPrice: signals.askPrice,
    budgetMedian: conservativeMedian,
    budgetMax: conservativeMax,
    hasEvidence: signals.hasEvidence,
    isHypey: signals.isHypey,
    isRealTwin: true,
    painSensitivity: 0.65,
    frictionBias: 0.5,
    gatekeeperBias: 0.45,
    jitter: (rng() - 0.5) * 0.04,
  });

  return {
    objectionCategory: "原话未覆盖细节需当面核实",
    result: {
      persona_id: `twin_${twin.twin_id}`,
      display_name: twin.display_name,
      archetype: "真人分身锚点",
      age_label: ageLabel,
      budget_label: "以原话为准（未提及预算需当面核实）",
      source: "real_twin_anchor",
      gut_reaction: gutReaction,
      concrete_objection: concreteObjection,
      falsification_question: falsificationQuestion,
      intent_tier: mapping.intent_tier,
      try_prob: mapping.try_prob,
      pay_prob: mapping.pay_prob,
      max_willing_price: mapping.max_willing_price,
    },
  };
}

// ==================== 价格曲线与断崖计算 ====================

function buildPricePoints(track: Track, askPrice: number): number[] {
  const base = track === "junior" ? [0, 5, 10, 15, 25, 40, 60] : [0, 9, 19, 29, 49, 79, 129];
  const set = new Set<number>(base);
  if (askPrice > 0) {
    set.add(round1(askPrice));
    const topBase = base[base.length - 1];
    if (askPrice > topBase) {
      set.add(Math.round(askPrice * 0.5));
      set.add(Math.round(askPrice * 1.3));
    }
  }
  return Array.from(set)
    .filter((p) => p >= 0)
    .sort((a, b) => a - b);
}

function computePriceCurve(
  personas: readonly PanelPersonaResult[],
  track: Track,
  askPrice: number,
  simulatedTryRate: number,
  simulatedPayRate: number,
  hasEvidence: boolean,
): { price_curve: Array<{ price: number; expected_pay_rate: number }>; price_cliff?: number } {
  const prices = buildPricePoints(track, askPrice);
  const n = Math.max(1, personas.length);
  const evidenceCap = hasEvidence ? 90 : 45;

  const rawPoints = prices.map((price) => {
    if (price === 0) {
      return { price: 0, expected_pay_rate: round1(clamp(simulatedTryRate, 0, 100)) };
    }
    // 若恰好是 askPrice，直接与 simulatedPayRate 对齐
    if (askPrice > 0 && Math.abs(price - askPrice) < 1e-6) {
      return { price, expected_pay_rate: round1(clamp(simulatedPayRate, 0, evidenceCap)) };
    }
    // 基于每位分身的 max_willing_price 与逻辑斯蒂衰减计算该价位期望付费率
    let probSum = 0;
    for (const p of personas) {
      const wtp = Math.max(1, p.max_willing_price);
      const ratio = price / wtp;
      // logistic 弹性：ratio <= 0.7 接近 try_prob*0.75，ratio > 1.0 急剧跌落
      const logistic = 1 / (1 + Math.exp(3.4 * (ratio - 0.92)));
      const pPay = p.try_prob * 0.82 * logistic * (hasEvidence ? 1.0 : 0.75);
      probSum += clamp(pPay, 0, p.try_prob);
    }
    const rate = round1(clamp((probSum / n) * 100, 0, evidenceCap));
    return { price, expected_pay_rate: rate };
  });

  // 严格强制单调非递增（价格升高，付费率只降不升）
  const monotonic: Array<{ price: number; expected_pay_rate: number }> = [];
  for (let i = 0; i < rawPoints.length; i++) {
    const cur = rawPoints[i];
    if (i === 0) {
      monotonic.push(cur);
    } else {
      const prev = monotonic[i - 1];
      monotonic.push({
        price: cur.price,
        expected_pay_rate: round1(Math.min(prev.expected_pay_rate, cur.expected_pay_rate)),
      });
    }
  }

  // 检测跌幅最大的价格断崖点（price_cliff）
  let maxDrop = 0;
  let cliffPrice: number | undefined;
  for (let i = 1; i < monotonic.length; i++) {
    const drop = monotonic[i - 1].expected_pay_rate - monotonic[i].expected_pay_rate;
    if (drop > maxDrop) {
      maxDrop = drop;
      cliffPrice = monotonic[i].price;
    }
  }

  return {
    price_curve: monotonic,
    ...(cliffPrice !== undefined && maxDrop > 0 ? { price_cliff: cliffPrice } : {}),
  };
}

// ==================== 核心导出 1：simulatePanel ====================

export function validateSimulateRequest(req: unknown): PanelSimulateRequest {
  if (!req || typeof req !== "object") {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "请求体必须为 JSON 对象");
  }
  const r = req as Record<string, unknown>;
  const projectId = typeof r.project_id === "string" ? r.project_id.trim() : "";
  if (!projectId) {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少必填字段 project_id");
  }
  const station = Number(r.station);
  if (!Number.isInteger(station) || station < 1 || station > 6) {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "station 必须为 1 到 6 的整数");
  }
  if (r.track !== "junior" && r.track !== "senior") {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "track 必须为 junior 或 senior");
  }
  if (
    typeof r.kid_predicted_try_rate !== "number" ||
    !Number.isFinite(r.kid_predicted_try_rate) ||
    r.kid_predicted_try_rate < 0 ||
    r.kid_predicted_try_rate > 100
  ) {
    throw new TutorHttpError(
      400,
      "VALIDATION_ERROR",
      "kid_predicted_try_rate 必须为 0 到 100 的数字",
    );
  }
  if (
    r.kid_predicted_pay_rate !== undefined &&
    (typeof r.kid_predicted_pay_rate !== "number" ||
      !Number.isFinite(r.kid_predicted_pay_rate) ||
      r.kid_predicted_pay_rate < 0 ||
      r.kid_predicted_pay_rate > 100)
  ) {
    throw new TutorHttpError(
      400,
      "VALIDATION_ERROR",
      "kid_predicted_pay_rate 必须为 0 到 100 的数字",
    );
  }
  if (
    r.ask_price !== undefined &&
    (typeof r.ask_price !== "number" || !Number.isFinite(r.ask_price) || r.ask_price < 0)
  ) {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "ask_price 必须为非负数字");
  }
  if (r.offer_summary !== undefined && typeof r.offer_summary !== "string") {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "offer_summary 必须为字符串");
  }
  if (r.target_audience !== undefined && typeof r.target_audience !== "string") {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "target_audience 必须为字符串");
  }
  if (r.real_twins !== undefined && !Array.isArray(r.real_twins)) {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "real_twins 必须为数组");
  }

  const normalizedTwins: PanelRealTwinInput[] | undefined = Array.isArray(r.real_twins)
    ? r.real_twins
        .map((item, idx): PanelRealTwinInput | null => {
          if (!item || typeof item !== "object") return null;
          const obj = item as Record<string, unknown>;
          const twinId =
            typeof obj.twin_id === "string" && obj.twin_id.trim()
              ? obj.twin_id.trim()
              : typeof obj.id === "string" && obj.id.trim()
                ? obj.id.trim()
                : `twin_${idx + 1}`;
          const displayName =
            typeof obj.display_name === "string" && obj.display_name.trim()
              ? obj.display_name.trim()
              : typeof obj.persona_label === "string" && obj.persona_label.trim()
                ? obj.persona_label.trim()
                : `真人分身 ${idx + 1}`;
          const quotes = Array.isArray(obj.quotes)
            ? obj.quotes.filter((q): q is string => typeof q === "string" && q.trim().length > 0)
            : [];
          if (quotes.length === 0) return null;
          const tags = Array.isArray(obj.tags)
            ? obj.tags.filter((t): t is string => typeof t === "string" && t.trim().length > 0)
            : undefined;
          return {
            twin_id: twinId,
            display_name: displayName,
            quotes,
            ...(tags && tags.length > 0 ? { tags } : {}),
          };
        })
        .filter((x): x is PanelRealTwinInput => x !== null)
    : undefined;

  return {
    project_id: projectId,
    station,
    track: r.track,
    offer_summary: typeof r.offer_summary === "string" ? r.offer_summary : "",
    target_audience: typeof r.target_audience === "string" ? r.target_audience : undefined,
    ask_price: typeof r.ask_price === "number" ? r.ask_price : undefined,
    kid_predicted_try_rate: r.kid_predicted_try_rate,
    kid_predicted_pay_rate:
      typeof r.kid_predicted_pay_rate === "number" ? r.kid_predicted_pay_rate : undefined,
    real_twins: normalizedTwins && normalizedTwins.length > 0 ? normalizedTwins : undefined,
  };
}

export function simulatePanel(rawReq: PanelSimulateRequest): PanelSimulateResponse {
  const req = validateSimulateRequest(rawReq);

  // 1. 反代写门禁：空/过短(<6字) 或 要求 AI 代写方案
  if (detectGhostwriteOffer(req.offer_summary)) {
    const emptySummary: PanelSummary = {
      cohort_size: 0,
      simulated_try_rate: 0,
      simulated_pay_rate: 0,
      kid_predicted_try_rate: round1(req.kid_predicted_try_rate),
      ...(req.kid_predicted_pay_rate !== undefined
        ? { kid_predicted_pay_rate: round1(req.kid_predicted_pay_rate) }
        : {}),
      prediction_optimism_gap: round1(req.kid_predicted_try_rate),
      price_curve: [],
      top_objections: [],
      actionable_real_world_tasks: [
        "先自己用 1–2 句话写清：帮谁解决什么具体麻烦、打算怎么做出来、准备收多少钱（至少 6 个字）",
        "写完自己的想法并锁定预测后，再跑沙盘并找 3 位真人当面验证",
      ],
      disclaimer: PANEL_SIMULATION_DISCLAIMER,
    };
    return {
      ok: true,
      refused_ghostwrite: true,
      coach_prompt:
        "试卖沙盘只测你自己想出来的方案，不能替你编产品哦！先用 1–2 句话写清楚：① 给谁解决什么具体麻烦？② 打算怎么做出来？③ 准备免费试还是收多少钱？写好后我们再开沙盘测。",
      is_simulated: true,
      evidence_eligible: false,
      personas: [],
      summary: emptySummary,
    };
  }

  const signals = analyzeOfferSignals(req);
  const seedKey = `${req.project_id}|${signals.cleaned}|${String(req.ask_price ?? 0)}|${req.track}`;
  const seed = hashSeed(seedKey);
  const slots = quotaSample(req.track, seed, req.real_twins);
  const rng = createRng(seed ^ 0x9e3779b9);

  // 2. 逐位分身先生成自由文本，再跑 SSR 映射
  const built = slots.map((slot) => {
    if (slot.source === "real_twin_anchor" && slot.twin) {
      return buildRealTwinPersonaResult(slot.twin, req.track, signals, rng);
    }
    return buildSyntheticPersonaResult(slot.template!, signals, rng);
  });

  const personas = built.map((b) => b.result);

  // 3. 反讨好硬上限：无实证裸吹方案 simulated_pay_rate 严禁超过 45%
  let meanTry =
    personas.reduce((acc, p) => acc + p.try_prob, 0) / Math.max(1, personas.length);
  let meanPay =
    personas.reduce((acc, p) => acc + p.pay_prob, 0) / Math.max(1, personas.length);

  if (!signals.hasEvidence && meanPay * 100 > 45) {
    const scale = 42 / (meanPay * 100);
    for (const p of personas) {
      p.pay_prob = round2(Math.min(p.try_prob, p.pay_prob * scale));
      if (p.intent_tier === "strong_buy") {
        p.intent_tier = "pay_small";
      }
    }
    meanPay =
      personas.reduce((acc, p) => acc + p.pay_prob, 0) / Math.max(1, personas.length);
  }

  const simulated_try_rate = round1(clamp(meanTry * 100, 0, 100));
  const simulated_pay_rate = round1(
    clamp(meanPay * 100, 0, signals.hasEvidence ? 100 : 45),
  );

  // 4. 价格曲线与断崖点
  const { price_curve, price_cliff } = computePriceCurve(
    personas,
    req.track,
    signals.askPrice,
    simulated_try_rate,
    simulated_pay_rate,
    signals.hasEvidence,
  );

  // 5. 聚合阻力（保证至少 2 类不同阻力）
  const objMap = new Map<string, { reason: string; count: number; example_persona: string }>();
  for (const item of built) {
    const prev = objMap.get(item.objectionCategory);
    if (prev) {
      prev.count += 1;
    } else {
      objMap.set(item.objectionCategory, {
        reason: item.objectionCategory,
        count: 1,
        example_persona: item.result.display_name,
      });
    }
  }
  const top_objections = Array.from(objMap.values()).sort((a, b) => b.count - a.count);

  // 极端情况（如极高价令所有合成人设都落到“价格超出零花钱预算”）补充第二大真实阻力维度（缺少真实试用证据/家长把关）
  if (top_objections.length < 2 && personas.length >= 2) {
    const fallbackReason = signals.hasEvidence
      ? "操作麻烦容易三分钟热度"
      : "缺少真实试用证据与口碑";
    const secondPersona = personas[Math.min(1, personas.length - 1)].display_name;
    top_objections.push({
      reason: fallbackReason,
      count: 1,
      example_persona: secondPersona,
    });
  }

  // 6. 可执行线下验证任务
  const topQ1 = personas[0]?.falsification_question;
  const topQ2 = personas[Math.min(2, personas.length - 1)]?.falsification_question;
  const actionable_real_world_tasks = [
    `锁定本次预测后，线下找至少 3 位真实目标用户当面试卖（记下真实试用人数、愿付人数与拒绝原话），并请对方扫受访者回执。`,
    topQ1 ? `重点追问第 1 题：${topQ1}` : "重点追问用户：上一次遇到这个麻烦时，自己是怎么解决的？",
    topQ2
      ? `重点追问第 2 题：${topQ2}`
      : `针对最大阻力「${top_objections[0]?.reason || "价格与使用门槛"}」做一版低成本纸面/草图试用再复测。`,
  ];

  const summary: PanelSummary = {
    cohort_size: personas.length,
    simulated_try_rate,
    simulated_pay_rate,
    kid_predicted_try_rate: round1(req.kid_predicted_try_rate),
    ...(req.kid_predicted_pay_rate !== undefined
      ? { kid_predicted_pay_rate: round1(req.kid_predicted_pay_rate) }
      : {}),
    prediction_optimism_gap: round1(req.kid_predicted_try_rate - simulated_try_rate),
    ...(price_cliff !== undefined ? { price_cliff } : {}),
    price_curve,
    top_objections,
    actionable_real_world_tasks,
    disclaimer: PANEL_SIMULATION_DISCLAIMER,
  };

  return {
    ok: true,
    is_simulated: true,
    evidence_eligible: false,
    personas,
    summary,
  };
}

// ==================== 核心导出 2：calibratePanel（贝叶斯校准 + 现实破壁者解锁） ====================

export function validateCalibrateRequest(req: unknown): PanelCalibrateRequest {
  if (!req || typeof req !== "object") {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "请求体必须为 JSON 对象");
  }
  const r = req as Record<string, unknown>;
  const projectId = typeof r.project_id === "string" ? r.project_id.trim() : "";
  if (!projectId) {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少必填字段 project_id");
  }
  if (r.track !== "junior" && r.track !== "senior") {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "track 必须为 junior 或 senior");
  }
  const checkRate = (val: unknown, name: string, optional = false) => {
    if (optional && val === undefined) return;
    if (typeof val !== "number" || !Number.isFinite(val) || val < 0 || val > 100) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", `${name} 必须为 0 到 100 的数字`);
    }
  };
  checkRate(r.simulated_try_rate, "simulated_try_rate");
  checkRate(r.simulated_pay_rate, "simulated_pay_rate");
  checkRate(r.kid_predicted_try_rate, "kid_predicted_try_rate");
  checkRate(r.kid_predicted_pay_rate, "kid_predicted_pay_rate", true);

  const tested = r.real_tested_count;
  const tryCnt = r.real_try_count;
  const payCnt = r.real_pay_count;
  if (typeof tested !== "number" || !Number.isInteger(tested) || tested < 1) {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "real_tested_count 必须为大于等于 1 的整数");
  }
  if (typeof tryCnt !== "number" || !Number.isInteger(tryCnt) || tryCnt < 0 || tryCnt > tested) {
    throw new TutorHttpError(
      400,
      "VALIDATION_ERROR",
      "real_try_count 必须为 0 到 real_tested_count 之间的整数",
    );
  }
  if (typeof payCnt !== "number" || !Number.isInteger(payCnt) || payCnt < 0 || payCnt > tested) {
    throw new TutorHttpError(
      400,
      "VALIDATION_ERROR",
      "real_pay_count 必须为 0 到 real_tested_count 之间的整数",
    );
  }
  if (r.verified_receipt_count !== undefined) {
    const vr = r.verified_receipt_count;
    if (typeof vr !== "number" || !Number.isInteger(vr) || vr < 0 || vr > tested) {
      throw new TutorHttpError(
        400,
        "VALIDATION_ERROR",
        "verified_receipt_count 必须为 0 到 real_tested_count 之间的整数",
      );
    }
  }
  if (r.price_curve !== undefined) {
    if (
      !Array.isArray(r.price_curve) ||
      r.price_curve.some(
        (pt) =>
          !pt ||
          typeof pt !== "object" ||
          typeof (pt as Record<string, unknown>).price !== "number" ||
          typeof (pt as Record<string, unknown>).expected_pay_rate !== "number",
      )
    ) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "price_curve 格式不合法");
    }
  }
  if (
    r.real_rejection_quotes !== undefined &&
    (!Array.isArray(r.real_rejection_quotes) ||
      r.real_rejection_quotes.some((q) => typeof q !== "string"))
  ) {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "real_rejection_quotes 必须为字符串数组");
  }

  return {
    project_id: projectId,
    panel_run_id: typeof r.panel_run_id === "string" ? r.panel_run_id : undefined,
    track: r.track,
    simulated_try_rate: r.simulated_try_rate as number,
    simulated_pay_rate: r.simulated_pay_rate as number,
    kid_predicted_try_rate: r.kid_predicted_try_rate as number,
    kid_predicted_pay_rate:
      typeof r.kid_predicted_pay_rate === "number" ? r.kid_predicted_pay_rate : undefined,
    price_curve: r.price_curve as Array<{ price: number; expected_pay_rate: number }> | undefined,
    real_tested_count: tested,
    real_try_count: tryCnt,
    real_pay_count: payCnt,
    verified_receipt_count:
      typeof r.verified_receipt_count === "number" ? r.verified_receipt_count : undefined,
    real_rejection_quotes: r.real_rejection_quotes as string[] | undefined,
  };
}

export function calibratePanel(rawReq: PanelCalibrateRequest): PanelCalibrateResponse {
  const req = validateCalibrateRequest(rawReq);

  const real_try_rate = round1((req.real_try_count / req.real_tested_count) * 100);
  const real_pay_rate = round1((req.real_pay_count / req.real_tested_count) * 100);
  const kid_vs_real_gap = round1(req.kid_predicted_try_rate - real_try_rate);
  const ai_vs_real_gap = round1(req.simulated_try_rate - real_try_rate);

  // 贝叶斯 Beta-Binomial 后验更新价格曲线
  // 弱先验强度 priorStrength = 4；真人实测样本 + 已核验回执额外 0.5 权重
  const priorStrength = 4;
  const verifiedCount = Math.min(req.verified_receipt_count ?? 0, req.real_tested_count);
  const effectiveN = req.real_tested_count + verifiedCount * 0.5;

  const priorTryProb = clamp(req.simulated_try_rate / 100, 0.01, 0.99);
  const priorPayProb = clamp(req.simulated_pay_rate / 100, 0.01, 0.99);
  const obsTryRate = req.real_try_count / req.real_tested_count;
  const obsPayRate = req.real_pay_count / req.real_tested_count;

  const posteriorTryRate =
    ((priorStrength * priorTryProb + obsTryRate * effectiveN) / (priorStrength + effectiveN)) * 100;
  const posteriorPayRate =
    ((priorStrength * priorPayProb + obsPayRate * effectiveN) / (priorStrength + effectiveN)) * 100;

  const payScale = clamp(posteriorPayRate / Math.max(5, req.simulated_pay_rate), 0.1, 2.5);
  const baseCurve =
    req.price_curve && req.price_curve.length > 0
      ? [...req.price_curve].sort((a, b) => a.price - b.price)
      : (req.track === "junior" ? [0, 5, 10, 15, 25, 40] : [0, 9, 19, 29, 49, 79]).map(
          (price, idx) => ({
            price,
            expected_pay_rate:
              price === 0
                ? req.simulated_try_rate
                : round1(req.simulated_pay_rate * Math.pow(0.74, Math.max(0, idx - 1))),
          }),
        );

  const calibrated_price_curve: Array<{ price: number; expected_pay_rate: number }> = [];
  for (let i = 0; i < baseCurve.length; i++) {
    const pt = baseCurve[i];
    let updated: number;
    if (pt.price === 0) {
      updated = round1(clamp(posteriorTryRate, 0, 100));
    } else if (pt.expected_pay_rate <= 0.1) {
      updated = round1(clamp(posteriorPayRate * 0.35, 0, 100));
    } else {
      updated = round1(clamp(pt.expected_pay_rate * payScale, 0, 100));
    }
    if (i > 0) {
      updated = round1(Math.min(calibrated_price_curve[i - 1].expected_pay_rate, updated));
    }
    calibrated_price_curve.push({ price: pt.price, expected_pay_rate: updated });
  }

  // 现实破壁者徽章解锁判定
  const nonEmptyQuotes = (req.real_rejection_quotes || [])
    .map((q) => q.trim())
    .filter(Boolean);
  const reality_breaker_unlocked =
    req.real_tested_count >= 3 &&
    (verifiedCount >= 1 || Math.abs(ai_vs_real_gap) >= 15 || nonEmptyQuotes.length >= 1);

  const badge_label = reality_breaker_unlocked
    ? REALITY_BREAKER_BADGE_UNLOCKED
    : REALITY_BREAKER_BADGE_LOCKED;

  // 复盘问句（诚实对撞、绝不替孩子代写方案、不羞辱孩子）
  const quoteSnippet = nonEmptyQuotes[0]
    ? `真人甚至直接说了「${nonEmptyQuotes[0].slice(0, 36)}」。`
    : "";
  let reflection_prompt: string;
  if (kid_vs_real_gap >= 15) {
    reflection_prompt = `你原本预估有 ${round1(req.kid_predicted_try_rate)}% 的人会试，真实测下来是 ${real_try_rate}%（差了 ${kid_vs_real_gap} 个百分点，AI 模拟也差了 ${ai_vs_real_gap} 个百分点）。${quoteSnippet}你觉得当初高估的那一部分，是因为把“对方客气点头”当成了真需求，还是方案的门槛比你想的高？下一步你准备先改哪一个小地方再去测 3 个人？`;
  } else if (kid_vs_real_gap <= -15) {
    reflection_prompt = `有意思！真人实测试用率 ${real_try_rate}% 比你原先预估的 ${round1(req.kid_predicted_try_rate)}% 还要高（真人付费率 ${real_pay_rate}%）。${quoteSnippet}先别急着庆祝——这些愿意试的人里，有多少是冲着熟人面子，多少人真的愿意为它掏钱或下周继续用？你打算怎么验证下一轮留存？`;
  } else {
    reflection_prompt = `你的预估（${round1(req.kid_predicted_try_rate)}%）和真人实测（试用 ${real_try_rate}% / 付费 ${real_pay_rate}%）已经比较接近，说明你在判断用户反应上越来越准。${quoteSnippet}对比 AI 沙盘预测（差值 ${ai_vs_real_gap} 个百分点），哪一条真人反馈是 AI 根本没猜到的？准备怎么把它放进下一版改动里？`;
  }

  return {
    ok: true,
    real_try_rate,
    real_pay_rate,
    kid_vs_real_gap,
    ai_vs_real_gap,
    calibrated_price_curve,
    reality_breaker_unlocked,
    badge_label,
    reflection_prompt,
  };
}
