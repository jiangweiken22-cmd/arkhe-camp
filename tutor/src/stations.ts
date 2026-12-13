import type {
  RoleplayDifficulty,
  RoleplayEndType,
  StationNumber,
  Track,
  QuestionType,
} from "../../contracts/tutor-api.js";
import type { HiddenFactSpec, HintStuckPoint, RevealRuleSpec } from "./llm.js";

export type InvestorStyle = "polite_vague" | "distracted" | "picky";

export interface BuiltinRoleSpec {
  id: string;
  name: string;
  station: StationNumber;
  tracks: Track[];
  public_profile: {
    display_name_template: string;
    avatar: string;
    one_liner: string;
    context_source?: string;
    fixed_context?: string;
    opening_line: string;
    kid_goal: string;
  };
  hidden_card: {
    mode: "generated" | "fixed";
    generation_spec?: {
      prompt_id: string;
      required_categories: string[];
      facts_count: number;
    };
    facts?: HiddenFactSpec[];
  };
  reveal_rules: RevealRuleSpec[];
  patience: {
    start: number;
    costs: Partial<Record<QuestionType, number>>;
    recover: Partial<Record<QuestionType, number>>;
    at_zero: string;
  };
  difficulty_levels: Array<{
    level: RoleplayDifficulty;
    label: string;
    max_turns: number;
    patience_start: number;
    verbosity: "chatty" | "normal" | "terse";
    coach_nudges: boolean;
    facts_count: number;
  }>;
  track_overrides?: Partial<
    Record<
      Track,
      {
        public_profile?: Partial<BuiltinRoleSpec["public_profile"]>;
        difficulty_levels?: BuiltinRoleSpec["difficulty_levels"];
      }
    >
  >;
  end_conditions: Array<{ type: RoleplayEndType; message: string }>;
  debrief: {
    junior_style: string;
    senior_style: string;
    next_step_card_ids: string[];
  };
}

export const ROLE_ID_ALIASES: Record<string, string> = {
  "role-x-grumpy-teammate": "role-s6-grumpy-teammate",
  "role-s3-first-time-user": "role-s3-first-time-newbie",
  "role-s4-skeptical-scientist": "role-s4-strict-scientist",
  "role-s5-supplier": "role-s5-tough-supplier",
  "role-s6-investor-skeptic": "role-s6-pitch-panel",
  "role-s6-investor-distracted": "role-s6-pitch-panel",
  "role-s6-investor-vague": "role-s6-pitch-panel",
};

export function normalizeRoleId(roleId: string): string {
  return ROLE_ID_ALIASES[roleId] || roleId;
}

export function resolveInvestorStyle(
  requested: string | undefined,
  rawRoleId: string,
  difficulty: RoleplayDifficulty,
): InvestorStyle {
  if (requested === "polite_vague" || requested === "distracted" || requested === "picky") {
    return requested;
  }
  if (rawRoleId === "role-s6-investor-skeptic") return "picky";
  if (rawRoleId === "role-s6-investor-distracted") return "distracted";
  if (rawRoleId === "role-s6-investor-vague") return "polite_vague";
  if (difficulty === 3) return "picky";
  if (difficulty === 2) return "distracted";
  return "polite_vague";
}

export function getRolePatchPromptId(roleId: string): string | null {
  const norm = normalizeRoleId(roleId);
  if (norm === "role-s3-first-time-newbie") return "prompt-roleplay-vision";
  if (norm === "role-s5-savvy-customer" || norm === "role-s5-tough-supplier") {
    return "prompt-roleplay-negotiation";
  }
  if (norm === "role-s6-curious-principal" || norm === "role-s6-pitch-panel") {
    return "prompt-roleplay-pitch";
  }
  if (norm === "role-s6-grumpy-teammate") return "prompt-roleplay-conflict";
  return null;
}

export const BUILTIN_D3_ROLES: Record<string, BuiltinRoleSpec> = {
  "role-s1-complaining-neighbor": {
    id: "role-s1-complaining-neighbor",
    name: "爱抱怨的邻居",
    station: 1,
    tracks: ["junior", "senior"],
    public_profile: {
      display_name_template: "楼下热心的陈叔",
      avatar: "complaining-neighbor",
      one_liner: "住在你家楼下，见人就爱聊小区里的烦心事，一开口能说五件，但大多只是随口吐槽。",
      context_source: "fixed",
      fixed_context: "陈叔刚买完菜回来，嘴里念叨着小区里好几件不顺心的事：电梯慢、快递柜远、楼道灯暗、广场舞声音大、垃圾分类点太远。",
      opening_line: "哎哟，小同学放学啦！我跟你说咱们这小区烦心事可太多了：电梯慢、快递柜远、楼道灯老坏、晚上广场舞吵、扔垃圾还得绕一大圈！",
      kid_goal: "在陈叔说的烦心事里，找出唯一一件“经常发生、真让他头疼、而且已经花钱想过办法”的真问题。",
    },
    hidden_card: {
      mode: "fixed",
      facts: [
        { id: "f1", category: "stated_vs_actual", content: "陈叔住二楼，其实一个月才坐两次电梯，平时都走楼梯，纯属跟着邻居吐槽。", reveal_rule_id: "r-freq", polite_cover: "哎呀是挺慢的，大家群里天天说呢！" },
        { id: "f2", category: "stated_vs_actual", content: "广场舞在隔壁小区，关上双层玻璃完全听不见，他从没买过耳塞也没投诉过。", reveal_rule_id: "r-freq", polite_cover: "有时候确实有点响，挺闹心的。" },
        { id: "f3", category: "cost", content: "陈叔每周帮家里取 4–5 次重快递，快递柜在南门外 400 米，上个月他花了 129 元买折叠小拉车，还花过两次 5 元跑腿费。", reveal_rule_id: "r-cost", polite_cover: "那可不，大老远拎回来胳膊都要酸掉喽。" },
        { id: "f4", category: "real_behavior", content: "楼道灯其实物业上周已经修好了，现在完全不暗。", reveal_rule_id: "r-freq", polite_cover: "之前老一闪一闪的，吓人得很。" },
        { id: "f5", category: "workaround", content: "扔垃圾顺路下楼买菜就丢了，多走 30 秒，根本没想过换办法也不愿花钱。", reveal_rule_id: "r-deep", polite_cover: "是远了点儿，不过也就那样吧。" },
      ],
    },
    reveal_rules: [
      { id: "r-freq", unlocked_by: ["past_behavior", "open", "follow_up"], requires_topic: true, min_depth: 1 },
      { id: "r-cost", unlocked_by: ["past_behavior", "follow_up"], requires_topic: true, min_depth: 2 },
      { id: "r-deep", unlocked_by: ["follow_up", "past_behavior"], requires_topic: true, min_depth: 1 },
    ],
    patience: { start: 4, costs: { leading: 1, pitch: 1 }, recover: { follow_up: 1, past_behavior: 1 }, at_zero: "开始聊天气和菜价敷衍" },
    difficulty_levels: [
      { level: 1, label: "热身", max_turns: 12, patience_start: 5, verbosity: "chatty", coach_nudges: true, facts_count: 5 },
      { level: 2, label: "正常", max_turns: 10, patience_start: 4, verbosity: "normal", coach_nudges: false, facts_count: 5 },
      { level: 3, label: "挑战", max_turns: 7, patience_start: 3, verbosity: "terse", coach_nudges: false, facts_count: 5 },
    ],
    track_overrides: {
      junior: {
        public_profile: {
          opening_line: "嗨小朋友！陈叔正发愁呢，小区里烦心事一大堆：电梯慢、快递柜太远、广场舞吵，你觉得哪件最烦呀？",
        },
        difficulty_levels: [
          { level: 1, label: "热身", max_turns: 14, patience_start: 5, verbosity: "chatty", coach_nudges: true, facts_count: 3 },
          { level: 2, label: "正常", max_turns: 12, patience_start: 4, verbosity: "normal", coach_nudges: true, facts_count: 3 },
          { level: 3, label: "挑战", max_turns: 9, patience_start: 3, verbosity: "normal", coach_nudges: false, facts_count: 3 },
        ],
      },
    },
    end_conditions: [
      { type: "turns_exhausted", message: "哎呀，菜放久了该蔫了，陈叔先上楼做饭啦！" },
      { type: "all_revealed", message: "哈哈，被你这么一问，我自己都发现真正折腾我的其实就是取重快递这事儿！" },
      { type: "kid_ends", message: "行，有空再聊啊小同学！" },
      { type: "patience_zero_streak", message: "行啦行啦，不扯这些了，我得回家熬汤去咯。" },
    ],
    debrief: {
      junior_style: "用星星说排除了几个假烦恼、有没有抓到真烦恼（快递），夸一句最厉害的问题。",
      senior_style: "点明“嘴上抱怨最多 ≠ 真痛点”，强调频率+已花代价的筛选标准。",
      next_step_card_ids: ["card-s1-real-pain-signal", "card-s1-frequency-check"],
    },
  },
  "role-s3-first-time-newbie": {
    id: "role-s3-first-time-newbie",
    name: "第一次用的小白",
    station: 3,
    tracks: ["junior", "senior"],
    public_profile: {
      display_name_template: "{{persona_label}}",
      avatar: "first-time-newbie",
      one_liner: "完全没听过你的项目，第一次看到你的原型图。只看图上写的东西，不会帮你脑补。",
      context_source: "from_station_1",
      opening_line: "哇，这是你做的东西吗？我先看看啊……嗯，我现在打开了，但我有点不确定第一步该点哪里？",
      kid_goal: "别直接教他点哪里！通过观察他的出声思维和追问，找出原型里最容易让人卡住的 3 个地方。",
    },
    hidden_card: {
      mode: "generated",
      generation_spec: {
        prompt_id: "prompt-persona-gen-s3",
        required_categories: ["real_pain", "real_behavior", "concern"],
        facts_count: 3,
      },
    },
    reveal_rules: [
      { id: "r-first-glance", unlocked_by: ["open", "follow_up"], requires_topic: true, min_depth: 1 },
      { id: "r-step-stuck", unlocked_by: ["follow_up", "past_behavior"], requires_topic: true, min_depth: 1 },
      { id: "r-context-gap", unlocked_by: ["follow_up"], requires_topic: true, min_depth: 2 },
    ],
    patience: { start: 3, costs: { leading: 1, pitch: 1 }, recover: { open: 1, follow_up: 1 }, at_zero: "觉得太复杂敷衍说行吧懂了" },
    difficulty_levels: [
      { level: 1, label: "热身", max_turns: 10, patience_start: 4, verbosity: "chatty", coach_nudges: true, facts_count: 3 },
      { level: 2, label: "正常", max_turns: 8, patience_start: 3, verbosity: "normal", coach_nudges: false, facts_count: 3 },
      { level: 3, label: "挑战", max_turns: 6, patience_start: 2, verbosity: "terse", coach_nudges: false, facts_count: 3 },
    ],
    end_conditions: [
      { type: "turns_exhausted", message: "好啦，我大概试完一圈了，谢谢你给我看！" },
      { type: "all_revealed", message: "哦！那几个地方我刚才确实全卡住了，改完我肯定一下子就能看懂。" },
      { type: "kid_ends", message: "好呀，改完下次再找我试试！" },
      { type: "patience_zero_streak", message: "哈哈你讲得我有点晕了，要不我先去忙啦？" },
    ],
    debrief: {
      junior_style: "用星星显示找到了几个卡住的地方，提醒别替原型口头打补丁。",
      senior_style: "汇总首屏理解/步骤反馈/场景匹配 3 类卡点并指出忍不住替用户解释的次数。",
      next_step_card_ids: ["card-x-prototype-clarity", "card-s3-three-step-flow"],
    },
  },
  "role-s4-strict-scientist": {
    id: "role-s4-strict-scientist",
    name: "较真的科学家",
    station: 4,
    tracks: ["junior", "senior"],
    public_profile: {
      display_name_template: "实验评审严博士",
      avatar: "strict-scientist",
      one_liner: "只认事实和证据，不认“我觉得大家很喜欢”。最擅长一眼戳破样本偏差和伪验证。",
      context_source: "from_station_1",
      opening_line: "你好，我是严博士。你说你的原型已经验证过了？别急着下结论，先把你的试用人数、都是谁、怎么试的说清楚，我来挑挑漏洞。",
      kid_goal: "回答严博士的证据拷问，找出自己验证中最弱的一环，并决定要不要补测或绕回 ②③。",
    },
    hidden_card: {
      mode: "generated",
      generation_spec: {
        prompt_id: "prompt-persona-gen-s4",
        required_categories: ["stated_vs_actual", "concern", "real_behavior"],
        facts_count: 3,
      },
    },
    reveal_rules: [
      { id: "r-sample-hole", unlocked_by: ["past_behavior", "open"], requires_topic: true, min_depth: 1 },
      { id: "r-method-hole", unlocked_by: ["past_behavior", "follow_up"], requires_topic: true, min_depth: 1 },
      { id: "r-pivot-check", unlocked_by: ["follow_up", "open"], requires_topic: true, min_depth: 2 },
    ],
    patience: { start: 3, costs: { leading: 1, pitch: 1, opinion: 1 }, recover: { past_behavior: 1, follow_up: 1 }, at_zero: "冷淡合上本子拒绝空口辩解" },
    difficulty_levels: [
      { level: 1, label: "热身", max_turns: 10, patience_start: 4, verbosity: "chatty", coach_nudges: true, facts_count: 2 },
      { level: 2, label: "正常", max_turns: 8, patience_start: 3, verbosity: "normal", coach_nudges: false, facts_count: 3 },
      { level: 3, label: "挑战", max_turns: 6, patience_start: 2, verbosity: "terse", coach_nudges: false, facts_count: 3 },
    ],
    end_conditions: [
      { type: "turns_exhausted", message: "时间到了。带着今天暴露出来的漏洞，回去补真证据吧。" },
      { type: "all_revealed", message: "不错，你敢直面所有证据短板。知道最弱的一环在哪，才是真科学。" },
      { type: "kid_ends", message: "好，补完证据随时再来找我复审。" },
      { type: "patience_zero_streak", message: "全是“我觉得”和推销词，没有事实可审，今天先到这里吧。" },
    ],
    debrief: {
      junior_style: "用星星说找到的证据漏洞，引导孩子决定继续去算账还是绕回 ②/③。",
      senior_style: "列出证据漏洞与嘴硬辩解次数，把是否绕回 ②/③ 的判断权留给孩子。",
      next_step_card_ids: ["card-s4-friends-not-enough", "card-s4-when-to-loop"],
    },
  },
  "role-s5-savvy-customer": {
    id: "role-s5-savvy-customer",
    name: "精明的顾客",
    station: 5,
    tracks: ["junior", "senior"],
    public_profile: {
      display_name_template: "{{persona_label}}",
      avatar: "savvy-customer",
      one_liner: "会精打细算的目标掏钱人。看东西先比替代品，一听报价就嫌贵，但真解决痛点时舍得掏钱。",
      context_source: "from_station_1",
      opening_line: "东西我看过介绍啦，感觉有点意思。不过你打算卖多少钱？先说好，太贵我可不如去买超市几块钱的替代品。",
      kid_goal: "别一被砍价就马上降价！先弄清他现在花多少钱、最愿意为哪一点多付钱，谈出不亏本的成交价。",
    },
    hidden_card: {
      mode: "generated",
      generation_spec: {
        prompt_id: "prompt-persona-gen-s5-customer",
        required_categories: ["cost", "real_pain", "concern"],
        facts_count: 3,
      },
    },
    reveal_rules: [
      { id: "r-alt-cost", unlocked_by: ["past_behavior", "open"], requires_topic: true, min_depth: 1 },
      { id: "r-value-trigger", unlocked_by: ["open", "follow_up"], requires_topic: true, min_depth: 1 },
      { id: "r-max-wtp", unlocked_by: ["follow_up"], requires_topic: true, min_depth: 2 },
    ],
    patience: { start: 3, costs: { leading: 1, pitch: 1 }, recover: { follow_up: 1, open: 1 }, at_zero: "说算了再逛逛拒绝加价" },
    difficulty_levels: [
      { level: 1, label: "热身", max_turns: 10, patience_start: 4, verbosity: "chatty", coach_nudges: true, facts_count: 3 },
      { level: 2, label: "正常", max_turns: 8, patience_start: 3, verbosity: "normal", coach_nudges: false, facts_count: 3 },
      { level: 3, label: "挑战", max_turns: 6, patience_start: 2, verbosity: "terse", coach_nudges: false, facts_count: 3 },
    ],
    end_conditions: [
      { type: "turns_exhausted", message: "行啦，我先考虑考虑，逛完一圈回头再看。" },
      { type: "all_revealed", message: "成交！你讲到了我最在乎的那一点，这个价我愿意买单。" },
      { type: "kid_ends", message: "好的，下次再聊！" },
      { type: "patience_zero_streak", message: "算了吧，感觉你也没听我在担心啥，我先走了。" },
    ],
    debrief: {
      junior_style: "用星星说谈价表现，夸没乱降价而是讲出好处的话。",
      senior_style: "指出无条件让价次数和价值点锚定表现，不泄露天花板原值。",
      next_step_card_ids: ["card-s5-price-anchor", "card-x-price-value-story"],
    },
  },
  "role-s5-tough-supplier": {
    id: "role-s5-tough-supplier",
    name: "较真的供应商",
    station: 5,
    tracks: ["senior"],
    public_profile: {
      display_name_template: "印厂/定制厂老板老周",
      avatar: "tough-supplier",
      one_liner: "做小批量定制的实诚厂长，看重起订量和工艺复杂度，最怕客户只看网上千件批发价来砍价。",
      context_source: "from_station_1",
      opening_line: "小同学来做定制啊？先说清楚，网上的低价都是 1000 件起订，少于 50 件可不是那个价。",
      kid_goal: "问出起订量阶梯价、打样/运费等隐性成本，并探索不降核心体验的降本替代工艺。",
    },
    hidden_card: {
      mode: "generated",
      generation_spec: {
        prompt_id: "prompt-persona-gen-s5-supplier",
        required_categories: ["cost", "workaround", "concern"],
        facts_count: 3,
      },
    },
    reveal_rules: [
      { id: "r-moq-tier", unlocked_by: ["open", "past_behavior"], requires_topic: true, min_depth: 1 },
      { id: "r-hidden-fee", unlocked_by: ["follow_up", "open"], requires_topic: true, min_depth: 1 },
      { id: "r-cost-down", unlocked_by: ["follow_up"], requires_topic: true, min_depth: 2 },
    ],
    patience: { start: 3, costs: { leading: 1, pitch: 1 }, recover: { follow_up: 1, open: 1 }, at_zero: "坚持原价不再给替代工艺" },
    difficulty_levels: [
      { level: 1, label: "热身", max_turns: 10, patience_start: 4, verbosity: "chatty", coach_nudges: true, facts_count: 3 },
      { level: 2, label: "正常", max_turns: 8, patience_start: 3, verbosity: "normal", coach_nudges: false, facts_count: 3 },
      { level: 3, label: "挑战", max_turns: 6, patience_start: 2, verbosity: "terse", coach_nudges: false, facts_count: 3 },
    ],
    end_conditions: [
      { type: "turns_exhausted", message: "厂里机器催着开机呢，报价单你拿回去算算，定了找我。" },
      { type: "all_revealed", message: "你这孩子挺内行啊，知道改标准尺寸省开机费！按这个方案给你走最低档。" },
      { type: "kid_ends", message: "好，算好账再联系。" },
      { type: "patience_zero_streak", message: "净瞎砍价不看工艺，这单我真做不了，你问问别家吧。" },
    ],
    debrief: {
      junior_style: "本角色仅面向 senior 档。",
      senior_style: "点明空口砍价与改标准工艺省开机费的差别，提醒补齐隐性费用。",
      next_step_card_ids: ["card-s5-supplier-inquiry", "card-s5-hidden-costs"],
    },
  },
  "role-s6-curious-principal": {
    id: "role-s6-curious-principal",
    name: "好奇的校长",
    station: 6,
    tracks: ["junior"],
    public_profile: {
      display_name_template: "实验小学林校长",
      avatar: "curious-principal",
      one_liner: "笑眯眯的校长，爱听小学生讲自己发现的问题，但总会追问真证据和校园落地。",
      context_source: "from_station_1",
      opening_line: "小创客你好呀！今天学校小小创客展给了你 1 分钟上台时间。准备好了就开讲吧，讲完我会问你 3 个小问题哦！",
      kid_goal: "1 分钟讲清故事，并用前五站的真实原话、试用改动和小摊账本答好校长的 3 个追问。",
    },
    hidden_card: {
      mode: "generated",
      generation_spec: {
        prompt_id: "prompt-persona-gen-s6-principal",
        required_categories: ["real_pain", "real_behavior", "concern"],
        facts_count: 3,
      },
    },
    reveal_rules: [
      { id: "r-hook-check", unlocked_by: ["open", "past_behavior"], requires_topic: true, min_depth: 1 },
      { id: "r-real-proof", unlocked_by: ["past_behavior", "follow_up"], requires_topic: true, min_depth: 1 },
      { id: "r-next-step", unlocked_by: ["follow_up", "open"], requires_topic: true, min_depth: 2 },
    ],
    patience: { start: 5, costs: { pitch: 1, leading: 1 }, recover: { past_behavior: 1, follow_up: 1 }, at_zero: "微笑提醒挑一件真发生过的事讲" },
    difficulty_levels: [
      { level: 1, label: "热身", max_turns: 10, patience_start: 5, verbosity: "chatty", coach_nudges: true, facts_count: 3 },
      { level: 2, label: "正常", max_turns: 8, patience_start: 4, verbosity: "normal", coach_nudges: true, facts_count: 3 },
      { level: 3, label: "挑战", max_turns: 6, patience_start: 3, verbosity: "normal", coach_nudges: false, facts_count: 3 },
    ],
    end_conditions: [
      { type: "turns_exhausted", message: "叮铃铃，小小创客展时间到啦！我们去看看复盘吧！" },
      { type: "all_revealed", message: "太扎实啦！有真故事、有同学试用、连小账本都算清了，学校欢迎你下周在班里试一试！" },
      { type: "kid_ends", message: "好的，先休息一下，下次再来给校长讲！" },
      { type: "patience_zero_streak", message: "先回作品里挑两样最硬的证据再来试一次吧！" },
    ],
    debrief: {
      junior_style: "用星星表扬开场和答对的追问，夸一句最打动校长的话。",
      senior_style: "列出开场与追问证据表现并推荐知识卡。",
      next_step_card_ids: ["card-x-opening-hook", "card-s6-one-minute-story"],
    },
  },
  "role-s6-pitch-panel": {
    id: "role-s6-pitch-panel",
    name: "路演投资人（三选一）",
    station: 6,
    tracks: ["senior"],
    public_profile: {
      display_name_template: "种子基金评委（客气模糊/走神/挑刺三选一）",
      avatar: "pitch-panel",
      one_liner: "提供“客气但模糊型 / 走神型 / 挑刺型”三种风格，限时 3 分钟 + 3 个追问。",
      context_source: "from_station_1",
      opening_line: "计时开始，你只有 3 分钟。别念背景介绍，直接告诉我你解决什么真问题、凭什么相信你。讲完我会有 3 个追问。",
      kid_goal: "前 30 秒抓住评委，并用真实访谈、试用数据与单件经济回答全部 3 个追问。",
    },
    hidden_card: {
      mode: "generated",
      generation_spec: {
        prompt_id: "prompt-persona-gen-s6-investor",
        required_categories: ["stated_vs_actual", "concern", "cost"],
        facts_count: 3,
      },
    },
    reveal_rules: [
      { id: "r-hook-grab", unlocked_by: ["open", "past_behavior"], requires_topic: true, min_depth: 1 },
      { id: "r-evidence-defense", unlocked_by: ["past_behavior", "follow_up"], requires_topic: true, min_depth: 1 },
      { id: "r-unit-and-next", unlocked_by: ["follow_up"], requires_topic: true, min_depth: 2 },
    ],
    patience: { start: 3, costs: { pitch: 1, future_hypothetical: 1, leading: 1 }, recover: { past_behavior: 1, follow_up: 1 }, at_zero: "按投资人风格打断或客气结束" },
    difficulty_levels: [
      { level: 1, label: "热身·客气但模糊型", max_turns: 9, patience_start: 4, verbosity: "chatty", coach_nudges: true, facts_count: 3 },
      { level: 2, label: "正常·走神型", max_turns: 7, patience_start: 3, verbosity: "normal", coach_nudges: false, facts_count: 3 },
      { level: 3, label: "挑战·挑刺型", max_turns: 6, patience_start: 2, verbosity: "terse", coach_nudges: false, facts_count: 3 },
    ],
    end_conditions: [
      { type: "turns_exhausted", message: "3 分钟计时器响了，今天先到这里。把刚才没答透的那个数字补齐再约下一轮。" },
      { type: "all_revealed", message: "逻辑闭环、数据不虚、风险也敢直说——这份路演可以上正式场子了。" },
      { type: "kid_ends", message: "行，你回去调一下节奏，随时再演练。" },
      { type: "patience_zero_streak", message: "空话太多、核心数据全靠猜，这场路演我先叫停，回作品把证据链补硬再来。" },
    ],
    debrief: {
      junior_style: "本角色仅面向 senior 档。",
      senior_style: "按开场抓取力、证据应答率与画饼次数复盘并推荐知识卡。",
      next_step_card_ids: ["card-x-opening-hook", "card-s6-handle-tough-qa"],
    },
  },
  "role-s6-grumpy-teammate": {
    id: "role-s6-grumpy-teammate",
    name: "闹别扭的队友",
    station: 6,
    tracks: ["junior", "senior"],
    public_profile: {
      display_name_template: "同组队友阿明",
      avatar: "grumpy-teammate",
      one_liner: "原本和你一起做项目的同组伙伴，临近提交却突然赌气说“不想干了，你们自己弄吧”。",
      context_source: "fixed",
      fixed_context: "离小组展示只剩三天，阿明负责整理访谈记录和写初稿的部分一直没交。刚开小组会时你催了一句，他把本子一合说不想参与了。",
      opening_line: "行了行了，反正什么都是你说了算，我干得又慢又不好，你们自己交吧，我退出行了吧！",
      kid_goal: "不吵架、不贴标签，听出阿明闹别扭背后的真实原因和困难，一起商量出两人都认可的新分工和交稿时间。",
    },
    hidden_card: {
      mode: "fixed",
      facts: [
        { id: "f1", category: "real_pain", content: "上次讨论时阿明提的点子被立刻打断，他觉得自己像跑腿打杂的，不是真正的队友。", reveal_rule_id: "r-listen-feeling", polite_cover: "没什么，就是觉得没意思。" },
        { id: "f2", category: "concern", content: "他这周三晚上有钢琴考级加练，实在腾不出整块时间整理 5 份文字访谈，怕说出来被嫌拖后腿。", reveal_rule_id: "r-real-blocker", polite_cover: "我就是懒得写了，行了吧。" },
        { id: "f3", category: "workaround", content: "他特别擅长画流程图和排展示页；如果换成周四晚 8 点前做好 4 页展示图和现场演示，他愿意立刻接手。", reveal_rule_id: "r-fair-plan", polite_cover: "随便你们怎么分吧。" },
      ],
    },
    reveal_rules: [
      { id: "r-listen-feeling", unlocked_by: ["open", "past_behavior"], requires_topic: true, min_depth: 1 },
      { id: "r-real-blocker", unlocked_by: ["open", "follow_up"], requires_topic: true, min_depth: 1 },
      { id: "r-fair-plan", unlocked_by: ["follow_up"], requires_topic: true, min_depth: 2 },
    ],
    patience: { start: 4, costs: { leading: 1, pitch: 1, closed: 1 }, recover: { open: 1, follow_up: 1 }, at_zero: "开启防御模式拒绝谈分工" },
    difficulty_levels: [
      { level: 1, label: "热身", max_turns: 12, patience_start: 5, verbosity: "chatty", coach_nudges: true, facts_count: 3 },
      { level: 2, label: "正常", max_turns: 10, patience_start: 4, verbosity: "normal", coach_nudges: false, facts_count: 3 },
      { level: 3, label: "挑战", max_turns: 7, patience_start: 3, verbosity: "terse", coach_nudges: false, facts_count: 3 },
    ],
    end_conditions: [
      { type: "turns_exhausted", message: "上课铃响了，先回去上课吧，放学前咱们再把分工定下来。" },
      { type: "all_revealed", message: "那说定了！你来整理文字，我周四晚上 8 点前把 4 页图画好发群里，明天一起对一遍！" },
      { type: "kid_ends", message: "行，咱们都先冷静一下再聊。" },
      { type: "patience_zero_streak", message: "你一直只顾着怪我都说不听我讲话，那我真的先走了。" },
    ],
    debrief: {
      junior_style: "用星星表扬听出委屈和商量新分工的表现，给 1 个暖心沟通开头。",
      senior_style: "对比催促指责与共情倾听+优势互换，提醒把分工写进团队表。",
      next_step_card_ids: ["card-s6-team-division-conflict"],
    },
  },
};

export function getBuiltinHints(station: StationNumber, track: Track): { id: string; stuck_points: HintStuckPoint[] } | null {
  if (station === 2) return null;
  const map: Record<Exclude<StationNumber, 2>, HintStuckPoint[]> = {
    1: [
      {
        id: "s1-no-ideas",
        label: "想不出值得研究的真问题",
        signals: ["想不出来", "不知道做什么", "没烦恼"],
        levels: [
          { level: 1, text: "先别急着想发明！回想一下昨天从起床到睡觉，有哪件事让你或身边人皱过眉头？" },
          { level: 2, text: "用三个标准筛一下：它是不是每周至少发生 2 次？谁在为此花时间或花钱凑合？" },
          { level: 3, text: "比如别的小组研究“早上买早餐排队长”，他们先记下了每周迟到几次、花了多久等。你的烦恼发生频率高吗？" },
        ],
        card_ids: ["card-s1-real-pain-signal"],
      },
    ],
    3: [
      {
        id: "s3-too-big",
        label: "原型做太复杂或只顾画功能不测主流程",
        signals: ["怎么做原型", "画不出来", "代码", "卡住"],
        levels: [
          { level: 1, text: "先别把全部功能都做完！挑出最核心的那一步，让别人 30 秒就能看懂怎么用。" },
          { level: 2, text: "用纸面草图或 3 步流程把入口、核心操作和结果画出来，再拿去给第一次用的人试。" },
          { level: 3, text: "比如做“早餐预约牌”，第一版只用 3 张便签纸画出“选餐→拿号→取餐”，就能马上测出哪一步会卡壳。" },
        ],
        card_ids: ["card-s3-minimum-prototype"],
      },
    ],
    4: [
      {
        id: "s4-weak-validation",
        label: "验证样本单一或验证失败不知是否绕回",
        signals: ["验证", "试用", "没人用", "绕回", "同学"],
        levels: [
          { level: 1, text: "先看看你找来试用的 3 个人里，有没有不是好朋友的人？试的时候你有没有在旁边教他点？" },
          { level: 2, text: "把“别人顺利完成”和“别人卡住/不想用”分开记下来；如果卡在看不懂界面就绕回 ③ 站改原型，如果根本不需要就绕回 ② 站再听真话。" },
          { level: 3, text: "比如“食堂避峰牌”试用时大家都不看屏幕，团队如实记下后绕回 ③ 站改成门口大字色块，再测就明显好多了。" },
        ],
        card_ids: ["card-s4-when-to-loop"],
      },
    ],
    5: [
      {
        id: "s5-pricing-gap",
        label: "漏算隐性成本或凭感觉定价",
        signals: ["定价", "成本", "卖多少钱", "账本", "赚多少"],
        levels: [
          { level: 1, text: "先把做一个要花的每一笔材料、运费和耗时都列出来，再算单件成本，别凭感觉拍价钱。" },
          { level: 2, text: "定价前想想：顾客现在用什么替代品？花了多少钱？你的方案帮他省了什么大麻烦？" },
          { level: 3, text: "比如手工雨伞挂牌，孩子原本只算了 2 元卡纸，加上挂绳和打印其实 4.5 元，问清家长愿为不丢 30 元雨伞花 10 元后才定出合理价。" },
        ],
        card_ids: ["card-s5-price-anchor"],
      },
    ],
    6: [
      {
        id: "s6-pitch-structure",
        label: "路演开场抓不住人或缺少前五站真证据",
        signals: ["路演", "上台", "紧张", "开场", "投资人"],
        levels: [
          { level: 1, text: "别一上来就念项目名字！开头第一句直接讲一个真实发生过的生活痛点场景或具体数字。" },
          { level: 2, text: "按「真实痛点 → 我做了什么原型 → 真人试用改了哪 → 账本与下一步」串起来，每段挑 1 条最硬的证据。" },
          { level: 3, text: "比如开场说“上周我们班 5 个人里有 4 个人丢过跳绳”，听众立刻就会抬头听你下面讲什么。" },
        ],
        card_ids: ["card-x-opening-hook"],
      },
    ],
  };
  return {
    id: `hints-s${station}-${track}`,
    stuck_points: map[station],
  };
}

export function getBuiltinRubric(station: StationNumber, track: Track) {
  if (station === 2) return null;
  const dimsByStation: Record<
    Exclude<StationNumber, 2>,
    Array<{
      id: string;
      name: string;
      weight: number;
      evidence_weight: number;
      template_section_ids: string[];
      missing_hint: { junior: string; senior: string };
    }>
  > = {
    1: [
      { id: "real_problem", name: "问题真实与高频", weight: 0.5, evidence_weight: 0.5, template_section_ids: ["troubles", "problem_statement", "problem"], missing_hint: { junior: "再补 1 张现场照片或 1 句身边人的真实原话，证明这个烦恼经常发生。", senior: "补充真实发生频率、现状代价与至少 2 条现场观察或原话证据。" } },
      { id: "focus_reason", name: "选题聚焦与理由", weight: 0.5, evidence_weight: 0.3, template_section_ids: ["chosen_trouble", "why_this_one", "why_now", "vision"], missing_hint: { junior: "写清你最想解决哪 1 个烦恼，以及为什么选它。", senior: "补充清晰的一句话愿景与“为什么是现在”的论据。" } },
    ],
    3: [
      { id: "core_flow", name: "最小原型与核心流程", weight: 0.6, evidence_weight: 0.5, template_section_ids: ["proto_desc", "how_to_use", "core_flow", "demo_notes"], missing_hint: { junior: "拍一张你的纸面/积木小样照片，并写出别人怎么用的 2–3 步。", senior: "补充可交互原型截图/链接，并写清 3 步核心流程与功能取舍。" } },
      { id: "linked_insight", name: "衔接 ② 站真痛点", weight: 0.4, evidence_weight: 0.4, template_section_ids: ["demo_notes", "proto_desc"], missing_hint: { junior: "说说你的小样解决了 ② 站听到的哪个麻烦。", senior: "标明原型设计如何直接对应 ② 站推翻假设的核心洞察。" } },
    ],
    4: [
      { id: "real_trials", name: "真实试用与无干扰记录", weight: 0.6, evidence_weight: 0.6, template_section_ids: ["try_quotes", "trial_quotes", "trials"], missing_hint: { junior: "请至少 3 位真人试用并记下他们真实说的话或卡住的地方。", senior: "补齐至少 3 组含非好友的真实试用原话、卡点记录与现场照片/录音。" } },
      { id: "iteration_decision", name: "迭代改动或绕回判断", weight: 0.4, evidence_weight: 0.3, template_section_ids: ["next_fix", "changes", "route_decision"], missing_hint: { junior: "写下根据试用结果准备改哪里，或要不要先回上一站再改小样。", senior: "基于通过门槛写清具体改动项与理由，若未达标明确是否绕回 ②/③ 站。" } },
    ],
    5: [
      { id: "cost_clarity", name: "成本结构完整", weight: 0.5, evidence_weight: 0.4, template_section_ids: ["cost", "unit_economics", "canvas"], missing_hint: { junior: "把材料、配件等每笔成本写清楚，附上一张询价截图或记录。", senior: "补齐固定/可变与隐性成本测算，并附真实询价或市场调研证据。" } },
      { id: "pricing_evidence", name: "定价理由与愿付证据", weight: 0.5, evidence_weight: 0.5, template_section_ids: ["price", "profit", "pricing_reason"], missing_hint: { junior: "写出定多少钱、能赚多少，以及问过谁愿意买单。", senior: "结合替代品成本与顾客价值痛点给出定价依据和回本测算。" } },
    ],
    6: [
      { id: "story_and_proof", name: "故事结构与真证据支撑", weight: 0.6, evidence_weight: 0.5, template_section_ids: ["pitch_script", "pitch_outline"], missing_hint: { junior: "把真实故事和前几站的照片/原话放进 1 分钟路演里，录一段视频。", senior: "补齐前 30 秒痛点钩子、前五站真实数据与 3 分钟路演视频证据。" } },
      { id: "team_and_qa", name: "分工与追问准备", weight: 0.4, evidence_weight: 0.3, template_section_ids: ["team_roles", "qa_prep", "pitch_script"], missing_hint: { junior: "准备 1–2 个评委可能问的小问题和你的回答思路。", senior: "写清团队分工、截止时间与针对最弱一环的追问预案。" } },
    ],
  };
  return {
    id: `rubric-s${station}-${track}`,
    version: "0.1.0",
    pass_score: 70,
    upgrade_hint_score: 85,
    dimensions: dimsByStation[station],
  };
}
