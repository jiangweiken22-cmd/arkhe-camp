import { computeStuckScore, type Domain, type StationNumber, type Track } from '@contracts/tutor-api';
import type {
  CardUsageRecord,
  ExplainMessage,
  HandRaiseRecord,
  MentorKidRow,
  MentorMessageRecord,
  PredictionRecord,
  ProjectRecord,
  RealPersonTwin,
  StationProgress,
  SubmissionRecord,
  UserAccount,
} from '@/types/domain';

export const DEMO_ACCOUNTS: UserAccount[] = [
  {
    id: 'kid-senior-01',
    email: 'linxiaoman@yuandian.local',
    name: '林小满',
    role: 'kid',
    track: 'senior',
    birth_year: 2012,
  },
  {
    id: 'kid-junior-01',
    email: 'chenyuxuan@yuandian.local',
    name: '陈宇轩',
    role: 'kid',
    track: 'junior',
    birth_year: 2016,
  },
  {
    id: 'mentor-zhou',
    email: 'zhou@yuandian.local',
    name: '周老师',
    role: 'mentor',
    track: 'senior',
  },
];

export const SEED_PROJECTS: Record<string, ProjectRecord> = {
  'kid-senior-01': {
    id: 'proj-senior-01',
    owner: 'kid-senior-01',
    title: '班级失物招领角',
    vision: '让每一件落在教室里的水杯和外套，都能不用不好意思地回到主人手里。',
    current_station: 2,
    status: 'active',
    created_at: '2026-12-06',
  },
  'kid-junior-01': {
    id: 'proj-junior-01',
    owner: 'kid-junior-01',
    title: '五分钟晨间早餐盒',
    vision: '让早上起晚的同学，也能在进校门前吃上一口热乎的早饭。',
    current_station: 2,
    status: 'active',
    created_at: '2026-12-08',
  },
};

export const SEED_STATION_PROGRESS: Record<string, StationProgress[]> = {
  'proj-senior-01': [
    { station: 1, status: 'passed', elapsed_minutes: 34, return_count: 0, hint_level_max: 1, summary_note: '问题陈述与愿景已通过' },
    { station: 2, status: 'current', elapsed_minutes: 52, return_count: 1, hint_level_max: 2, summary_note: '正在完善 5 份访谈与关键洞察' },
    { station: 3, status: 'insufficient', elapsed_minutes: 18, return_count: 0, hint_level_max: 0, summary_note: '草图原型已上传，证据还不够' },
    { station: 4, status: 'available', elapsed_minutes: 0, return_count: 0, hint_level_max: 0, loopback_active: false },
    { station: 5, status: 'available', elapsed_minutes: 0, return_count: 0, hint_level_max: 0 },
    { station: 6, status: 'available', elapsed_minutes: 0, return_count: 0, hint_level_max: 0 },
  ],
  'proj-junior-01': [
    { station: 1, status: 'passed', elapsed_minutes: 25, return_count: 0, hint_level_max: 1, summary_note: '选定了“早上来不及吃早餐”' },
    { station: 2, status: 'current', elapsed_minutes: 40, return_count: 1, hint_level_max: 2, summary_note: '已问 2 位同学，还差 1 位不熟的受访人' },
    { station: 3, status: 'locked', elapsed_minutes: 0, return_count: 0, hint_level_max: 0 },
    { station: 4, status: 'locked', elapsed_minutes: 0, return_count: 0, hint_level_max: 0, loopback_active: false },
    { station: 5, status: 'locked', elapsed_minutes: 0, return_count: 0, hint_level_max: 0 },
    { station: 6, status: 'locked', elapsed_minutes: 0, return_count: 0, hint_level_max: 0 },
  ],
};

export const SEED_SUBMISSIONS: SubmissionRecord[] = [
  // Senior Station 1 (passed)
  {
    id: 'sub-s-1-v1',
    project_id: 'proj-senior-01',
    owner: 'kid-senior-01',
    station: 1,
    version: 1,
    template_id: 'tpl-s1-senior',
    status: 'passed',
    submitted_at: '2026-12-08 18:20',
    change_summary: '首版问题陈述与愿景通过审核',
    content: {
      problem_statement: '初二教学楼每天放学后有十几件水杯、雨伞和校服外套落在教室，堆在讲台旁的脏纸箱里，很多同学宁愿重买也不好意思翻找。',
      vision: '让每一件落在教室里的水杯和外套，都能不用不好意思地回到主人手里。',
      why_now: '换季降温外套和保温杯遗失率翻倍，班主任刚刚允许我们用走廊后墙一块闲置展板做实验。',
    },
    evidence: [
      {
        id: 'ev-s1-1',
        submission_id: 'sub-s-1-v1',
        type: 'photo',
        section: 'problem_statement',
        text: '讲台旁失物纸箱实拍（14 件积压物品）',
        file_name: 'classroom-lost-box.jpg',
        created_at: '2026-12-08',
      },
    ],
    feedbacks: [
      {
        id: 'fb-s1-1',
        submission_id: 'sub-s-1-v1',
        author_name: '周老师',
        decision: 'pass',
        body: '现场照片很有说服力！下一站重点验证同学“不好意思翻找”是不是主要原因。',
        created_at: '2026-12-08 20:10',
      },
    ],
  },
  // Senior Station 2 v1 (returned)
  {
    id: 'sub-s-2-v1',
    project_id: 'proj-senior-01',
    owner: 'kid-senior-01',
    station: 2,
    version: 1,
    template_id: 'tpl-s2-senior',
    status: 'returned',
    submitted_at: '2026-12-10 19:05',
    change_summary: '初版仅访谈了 3 位同班好友，问题偏诱导',
    content: {
      problem: '初中生经常在教室丢水杯和外套，找不到很麻烦。',
      assumptions: ['我以为大家找不到是因为失物箱藏得太偏', '我以为做一个扫码小程序就能解决'],
      question_guide: [
        '你觉得班里做一个失物招领小程序好不好？',
        '如果有一个失物招领角，你会用吗？',
        '你平时容易丢东西吗？',
      ],
      interviews: [
        {
          label: 'U1',
          profile: '初二同桌',
          relation: '同学或朋友',
          method: '当面',
          date: '2026-12-10',
          quotes: [
            '好呀，做个小程序挺酷的。',
            '我上周丢过一次直尺，后来懒得找了。',
            '我觉得挺有用的。',
          ],
          facts: ['上周丢直尺后直接借同桌的'],
        },
        {
          label: 'U2',
          profile: '初二同班同学',
          relation: '同学或朋友',
          method: '当面',
          date: '2026-12-10',
          quotes: [
            '如果能提醒我就好了。',
            '平时水杯落教室我都放学才想起来。',
            '应该会用吧。',
          ],
          facts: ['水杯放学时落在课桌抽屉里'],
        },
      ],
      persona_who: '粗心的初中生',
      persona_behavior: '丢了东西就不管了',
      persona_pain: '找不到失物箱',
      persona_sources: ['U1'],
      insights: ['大家都觉得做失物招领小程序很好。'],
      assumption_check: '大家都很支持我的想法。',
    },
    evidence: [
      {
        id: 'ev-s2-v1-1',
        submission_id: 'sub-s-2-v1',
        type: 'quote',
        section: 'interviews',
        item: 0,
        speaker: 'U1 · 同桌',
        text: '我上周丢过一次直尺，后来懒得找了。',
        created_at: '2026-12-10',
      },
    ],
    feedbacks: [
      {
        id: 'fb-s2-v1',
        submission_id: 'sub-s-2-v1',
        author_name: '周老师',
        decision: 'return',
        body: '目前 2 位都是好朋友，而且前两个问题都在问“好不好/会不会用”，听到的都是客气话。请补齐至少 5 位受访者（含 2 位不熟的同学或保洁阿姨），并改成问过去的具体经历。',
        created_at: '2026-12-11 09:30',
      },
    ],
  },
  // Senior Station 2 v2 (current active)
  {
    id: 'sub-s-2-v2',
    project_id: 'proj-senior-01',
    owner: 'kid-senior-01',
    station: 2,
    version: 2,
    template_id: 'tpl-s2-senior',
    status: 'submitted',
    submitted_at: '2026-12-13 17:40',
    change_summary: '补访 3 位不熟同学与保洁阿姨，全部改问过去行为并补充录音证据',
    content: {
      problem: '初中生把水杯、外套落在教室后，即使知道失物纸箱在哪，也不愿意去认领。',
      assumptions: ['我以为大家找不到是因为失物箱藏得太偏', '我以为需要开发一个手机扫码系统'],
      question_guide: [
        '上一次你在教学楼落下东西是什么时候？那天发生了什么？',
        '发现东西不见之后，你第一步做了什么？',
        '你去翻过讲台旁边的失物纸箱吗？当时是什么感觉？',
        '后来那件东西怎么处理的？花了多少钱重买吗？',
        '平时你是怎么防止自己再落东西的？',
      ],
      interviews: [
        {
          label: 'U1',
          profile: '初二走读生（同班）',
          relation: '同学或朋友',
          method: '当面',
          date: '2026-12-12',
          quotes: [
            '上周二我把保温杯忘在窗台，第二天看到它在讲台纸箱最底下，旁边全是黑板擦灰，我就没好意思拿。',
            '下课讲台边围着一圈人，走过去翻纸箱感觉像在捡垃圾，太尴尬了。',
            '后来让我妈网上 39 块钱又买了一个一模一样的。',
          ],
          facts: ['花 39 元重买保温杯', '因为纸箱脏且在讲台众目睽睽下而放弃认领'],
        },
        {
          label: 'U2',
          profile: '初二住校生（隔壁班）',
          relation: '认识但不熟',
          method: '当面',
          date: '2026-12-12',
          quotes: [
            '上个月校服外套落在体育馆看台，我压根不知道被收去哪个班了。',
            '我们学校不让带手机，小程序就算做出来我在学校也扫不了。',
            '最后是生活老师在晚自习走廊挂钩上顺手帮我看到的。',
          ],
          facts: ['校内禁止带手机，无法用小程序', '靠走廊挂钩肉眼扫一眼找回外套'],
        },
        {
          label: 'U3',
          profile: '初一新生（陌生人）',
          relation: '陌生人',
          method: '当面',
          date: '2026-12-12',
          quotes: [
            '上周下雨我把伞靠在教室后门，放学找不到了，我怕被班长说粗心就没敢问。',
            '如果能路过走廊自己悄悄拿走、不用登记名字就好了。',
            '现在我只在伞柄上绑一根荧光绿鞋带。',
          ],
          facts: ['在伞柄绑荧光绿鞋带当土办法', '担心被贴“粗心”标签而不敢开口问'],
        },
        {
          label: 'U4',
          profile: '教学楼保洁王阿姨',
          relation: '陌生人',
          method: '当面',
          date: '2026-12-13',
          quotes: [
            '每天晚自习后我能扫出七八个杯子和两三件校服，没地方放只能全塞纸箱。',
            '纸箱满了我每隔两周就得清掉一批，看着挺可惜的，都是好杯子。',
            '如果有个能直接挂起来、一眼看清的架子，我顺手放上去比塞箱子省事。',
          ],
          facts: ['每晚清理 7-8 个水杯与 2-3 件校服', '每两周清理积压纸箱'],
        },
        {
          label: 'U5',
          profile: '初三走读生（隔壁楼）',
          relation: '认识但不熟',
          method: '电话或语音',
          date: '2026-12-13',
          quotes: [
            '上学期丢了计算器，我在失物箱翻了两分钟没找到就放弃了，因为里面太乱了。',
            '其实放学路过走廊只有 10 秒钟，一眼扫不到我就不会停下来翻。',
            '后来在计算器背面贴了课程表和班级号。',
          ],
          facts: ['在计算器背面贴班级号', '走廊经过时间不超过 10 秒'],
        },
      ],
      persona_who: '每天在教学楼跑班、不能带手机的初一至初三学生（以及顺手收失物的保洁阿姨）',
      persona_behavior: '发现东西落教室后，只会在放学路过走廊的 10 秒内快速扫视；如果失物堆在脏纸箱或讲台众目睽睽下，宁愿花钱重买也不去翻找。',
      persona_pain: '1）翻脏纸箱有社交尴尬感；2）校内禁带手机，电子登记行不通；3）堆叠看不见导致错过认领窗口。',
      persona_sources: ['U1（社交尴尬与脏纸箱）', 'U2（禁带手机+挂钩有效）', 'U3（怕被说粗心）', 'U4（保洁顺手归位）', 'U5（10秒一眼扫视）'],
      insights: [
        '5 人中有 4 人不是不知道失物箱，而是受限于“众目睽睽翻脏箱子的尴尬”和“校内禁手机”（U1、U2、U3、U5）。下一站原型放弃小程序，改为教室后门走廊的「无声免登记透明挂墙」。',
        '保洁阿姨是失物入库的第一关键人（U4）：只要入库动作比塞纸箱更省事（一挂即放），货架就能自动持续运转。',
      ],
      assumption_check: '完全推翻“做扫码小程序”的原假设（校内禁手机，U2 直接点破）；也推翻“找不到失物箱”的假设，真正障碍是体面、可见度与零摩擦。',
    },
    evidence: [
      {
        id: 'ev-s2-v2-1',
        submission_id: 'sub-s-2-v2',
        type: 'audio',
        section: 'interviews',
        item: 0,
        speaker: 'U1 · 同班同学',
        text: '当面访谈录音 02:18（含 3 句原话）',
        file_name: 'u1-interview.m4a',
        created_at: '2026-12-12',
        receipt: {
          id: 'rcpt-seed-u1',
          evidence_id: 'ev-s2-v2-1',
          token: 'demo-receipt-u1',
          expires_at: '2026-12-17T23:59:59Z',
          status: 'confirmed',
          respondent_quote: '确实聊过，讲台纸箱太脏我真没好意思拿，走廊透明挂钩靠谱多了。',
          want_score: 4,
          confirmed_at: '2026-12-12 20:15',
        },
      },
      {
        id: 'ev-s2-v2-2',
        submission_id: 'sub-s-2-v2',
        type: 'audio',
        section: 'interviews',
        item: 1,
        speaker: 'U2 · 隔壁班住校生',
        text: '当面访谈录音 03:05',
        file_name: 'u2-interview.m4a',
        created_at: '2026-12-12',
      },
      {
        id: 'ev-s2-v2-3',
        submission_id: 'sub-s-2-v2',
        type: 'quote',
        section: 'interviews',
        item: 2,
        speaker: 'U3 · 初一陌生同学',
        text: '如果能路过走廊自己悄悄拿走、不用登记名字就好了。',
        created_at: '2026-12-12',
      },
      {
        id: 'ev-s2-v2-4',
        submission_id: 'sub-s-2-v2',
        type: 'photo',
        section: 'interviews',
        item: 3,
        speaker: 'U4 · 保洁王阿姨',
        text: '教学楼走廊后墙实拍与阿姨手写位置标注',
        file_name: 'corridor-wall-photo.jpg',
        created_at: '2026-12-13',
      },
      {
        id: 'ev-s2-v2-5',
        submission_id: 'sub-s-2-v2',
        type: 'decision_summary',
        section: 'insights',
        speaker: 'Arkhe-OS 源策决策摘要',
        text: '对比「小程序方案 vs 走廊无声透明挂墙」：校内零手机环境下实体免登记挂墙胜出。',
        file_name: 'arkhe-decision-summary.md',
        created_at: '2026-12-13',
      },
    ],
    feedbacks: [
      {
        id: 'fb-s2-v2',
        submission_id: 'sub-s-2-v2',
        author_name: '周老师',
        decision: 'comment',
        body: '这一版推翻“小程序”原假设的转折非常漂亮，保洁阿姨的视角是亮点！正在按量规打分中。',
        created_at: '2026-12-13 18:10',
      },
    ],
  },
  // Junior Station 1 (passed)
  {
    id: 'sub-j-1-v1',
    project_id: 'proj-junior-01',
    owner: 'kid-junior-01',
    station: 1,
    version: 1,
    template_id: 'tpl-s1-junior',
    status: 'passed',
    submitted_at: '2026-12-09 16:40',
    change_summary: '完成 3 个烦恼收集并选定早餐问题',
    content: {
      troubles: ['早上常常来不及吃早餐', '书包太重背得肩膀疼', '橡皮总滚到桌子下面'],
      chosen_trouble: '同学们早上常常来不及吃早餐。',
      why_care: '我自己每周都有两天起晚，第二节课肚子叫得特别大声，听课都走神了。',
    },
    evidence: [
      {
        id: 'ev-j1-1',
        submission_id: 'sub-j-1-v1',
        type: 'photo',
        section: 'chosen_trouble',
        text: '手绘烦恼收集卡照片',
        file_name: 'trouble-card.jpg',
        created_at: '2026-12-09',
      },
    ],
    feedbacks: [],
  },
  // Junior Station 2 v1 (active draft/submitted)
  {
    id: 'sub-j-2-v1',
    project_id: 'proj-junior-01',
    owner: 'kid-junior-01',
    station: 2,
    version: 1,
    template_id: 'tpl-s2-junior',
    status: 'draft',
    submitted_at: '2026-12-12 19:20',
    change_summary: '记录了前 2 位受访人的语音转文字原话',
    content: {
      my_trouble: '同学们早上常常来不及吃早餐。',
      questions: [
        '上周你有几天没吃早餐？',
        '那几天早上发生了什么？',
        '没吃早餐那天，上课时怎么样？',
      ],
      interviews: [
        {
          who: '同班同桌',
          when: '周一课间',
          quotes: [
            '上周我有三天没吃早饭，因为闹钟响了我又躺了十分钟。',
            '我妈会塞给我一个冷面包，我在校门口边走边啃。',
            '第二节语文课就饿得肚子咕咕叫。',
          ],
        },
        {
          who: '隔壁班表哥',
          when: '周二放学路上',
          quotes: [
            '早上稀饭太烫了，吹半天吹不凉，干脆就不喝了。',
            '我其实想吃热的，但是等不了五分钟。',
            '上次饿得不行，大课间啃了两块苏打饼干。',
          ],
        },
        {
          who: '送我上学的奶奶',
          when: '周三早上',
          quotes: [
            '我六点半就煮好鸡蛋和粥，可你们起晚了根本坐不住。',
            '要是能揣在兜里边走边吃还不脏手就好了。',
            '冷面包吃多了胃不舒服。',
          ],
        },
      ],
      surprise: '我原来以为大家是不喜欢吃早饭，其实是稀饭太烫、起晚了来不及坐下来慢慢吃！',
    },
    evidence: [
      {
        id: 'ev-j2-1',
        submission_id: 'sub-j-2-v1',
        type: 'audio',
        section: 'interviews',
        item: 0,
        speaker: '同班同桌',
        text: '语音转文字原话录音 01:12',
        file_name: 'classmate-voice.webm',
        created_at: '2026-12-12',
      },
      {
        id: 'ev-j2-2',
        submission_id: 'sub-j-2-v1',
        type: 'quote',
        section: 'interviews',
        item: 1,
        speaker: '隔壁班表哥',
        text: '早上稀饭太烫了，吹半天吹不凉，干脆就不喝了。',
        created_at: '2026-12-12',
      },
      {
        id: 'ev-j2-3',
        submission_id: 'sub-j-2-v1',
        type: 'photo',
        section: 'interviews',
        item: 2,
        speaker: '奶奶',
        text: '早上餐桌实拍照片',
        file_name: 'breakfast-table.jpg',
        created_at: '2026-12-13',
      },
    ],
    feedbacks: [
      {
        id: 'fb-j2-1',
        submission_id: 'sub-j-2-v1',
        author_name: '周老师',
        decision: 'comment',
        body: '奶奶那句“揣在兜里边走边吃还不脏手”抓得太准了！可以点「看看还差什么」检查一下再交哦。',
        created_at: '2026-12-13 11:15',
      },
    ],
  },
];

export const SEED_EXPLAIN_MESSAGES: Record<string, ExplainMessage[]> = {
  'proj-senior-01': [
    {
      id: 'm-s-1',
      role: 'ai_mentor',
      text: '欢迎回到 ② 理解用户！我看到你已经把 v2 访谈补齐到 5 位受访者了，特别是采访了教学楼王阿姨。想先一起检查哪一部分？',
      hint_level: 0,
      created_at: '17:42',
    },
    {
      id: 'm-s-2',
      role: 'kid',
      text: '我想确认一下我的「关键洞察」写得够不够扎实，会不会太像普通总结？',
      created_at: '17:44',
    },
    {
      id: 'm-s-3',
      role: 'ai_mentor',
      text: '先看一个判断标准：你的洞察有没有推翻访谈前的猜测，并且说清对下一站原型的影响？你刚刚用 U2 的话推翻了小程序假设，这一步很稳。可以再对照 [[card:card-s2-insight]] 里的“验一验”检查第二条洞察的受访者数量。',
      hint_level: 2,
      card_ids: ['card-s2-insight'],
      created_at: '17:45',
    },
    {
      id: 'm-s-4',
      role: 'human_mentor',
      author_name: '周老师',
      text: '小满，我在导师台看到你的 v2 啦！U4 王阿姨的洞察非常加分，今晚 8 点前我会把正式量规分写给你。',
      created_at: '18:12',
    },
  ],
  'proj-junior-01': [
    {
      id: 'm-j-1',
      role: 'ai_mentor',
      text: '宇轩你好！我看你在 ② 站已经问了 3 个人，还记下了好多原话。问到表哥和奶奶的时候，哪一句话最让你意外？',
      hint_level: 1,
      created_at: '16:20',
    },
    {
      id: 'm-j-2',
      role: 'ai_mentor',
      text: '小提示：如果你想知道怎么把“客气话”变成“真话”，可以先点开 [[card:card-s2-mom-test]]，或者去练习场和「客气的用户」热身一轮。',
      hint_level: 2,
      card_ids: ['card-s2-mom-test'],
      created_at: '16:24',
    },
  ],
};

export const SEED_CARD_USAGES: CardUsageRecord[] = [
  { id: 'cu-1', owner: 'kid-senior-01', project_id: 'proj-senior-01', station: 2, card_id: 'card-s2-mom-test', domain: 'market', verified_by_kid: true, verified_at: '2026-12-11' },
  { id: 'cu-2', owner: 'kid-senior-01', project_id: 'proj-senior-01', station: 2, card_id: 'card-s2-ask-strangers', domain: 'people', verified_by_kid: true, verified_at: '2026-12-12' },
  { id: 'cu-3', owner: 'kid-senior-01', project_id: 'proj-senior-01', station: 2, card_id: 'card-s2-insight', domain: 'strategy', verified_by_kid: true, verified_at: '2026-12-13' },
  { id: 'cu-4', owner: 'kid-senior-01', project_id: 'proj-senior-01', station: 2, card_id: 'card-x-ai-sort-quotes', domain: 'ai_tools', verified_by_kid: true, verified_at: '2026-12-13' },
  { id: 'cu-5', owner: 'kid-senior-01', project_id: 'proj-senior-01', station: 2, card_id: 'card-x-ai-is-not-user', domain: 'ai', verified_by_kid: true, verified_at: '2026-12-12' },
  { id: 'cu-6', owner: 'kid-senior-01', project_id: 'proj-senior-01', station: 2, card_id: 'card-x-quote-wall', domain: 'aesthetics', verified_by_kid: true, verified_at: '2026-12-13' },
  { id: 'cu-7', owner: 'kid-senior-01', project_id: 'proj-senior-01', station: 1, card_id: 'card-x-one-sentence-insight', domain: 'vision', verified_by_kid: true, verified_at: '2026-12-08' },
];

export const SEED_HAND_RAISES: HandRaiseRecord[] = [
  {
    id: 'hr-1',
    owner: 'kid-junior-01',
    kid_name: '陈宇轩',
    project_id: 'proj-junior-01',
    project_title: '五分钟晨间早餐盒',
    station: 2,
    reason: '卡住分红灯 · 连续被退回 2 次且用完 3 级提示',
    note: '不知道怎么开口问不熟的同学，怕被拒绝。',
    status: 'open',
    claimed_by: null,
    claimed_by_name: null,
    created_at: '10 分钟前',
  },
  {
    id: 'hr-2',
    owner: 'kid-senior-01',
    kid_name: '林小满',
    project_id: 'proj-senior-01',
    project_title: '班级失物招领角',
    station: 2,
    reason: '举手请求复核 v2 洞察与量规证据',
    note: '老师我补访了王阿姨并上传了源策摘要，想确认能不能进入 ③ 原型站。',
    status: 'open',
    claimed_by: null,
    claimed_by_name: null,
    created_at: '18 分钟前',
  },
  {
    id: 'hr-3',
    owner: 'kid-03',
    kid_name: '周子涵',
    project_id: 'proj-03',
    project_title: '课间借书小木箱',
    station: 4,
    reason: '④ 验证试用反馈不佳，申请绕回 ②③',
    note: '3 位试用的同学都说找不到想看的书分类，卡住分已到橙灯。',
    status: 'claimed',
    claimed_by: 'mentor-li',
    claimed_by_name: '李老师',
    created_at: '32 分钟前',
  },
];

// 生成 20 个种子孩子，严格保证前 3 名为卡住孩子（2 红灯 + 1 橙灯），其余 17 人为绿灯，且 ② 站聚集 >6 人以演示 +N 折叠
export function buildSeedMentorKids(): MentorKidRow[] {
  const specs: Array<{
    id: string;
    name: string;
    age: number;
    track: Track;
    title: string;
    station: StationNumber;
    elapsed: number;
    expected: number;
    hint: 0 | 1 | 2 | 3;
    returns: number;
    pending: number;
    handRaised: boolean;
    handReason?: string;
    claimedBy?: string;
    claimedByName?: string;
    loopback?: boolean;
  }> = [
    // TOP 3 卡住孩子（必排前三）
    {
      id: 'kid-junior-01',
      name: '陈宇轩',
      age: 10,
      track: 'junior',
      title: '五分钟晨间早餐盒',
      station: 2,
      elapsed: 115,
      expected: 45,
      hint: 3,
      returns: 2,
      pending: 1,
      handRaised: true,
      handReason: '不知道怎么开口问不熟的同学，连续用了 3 级提示',
    },
    {
      id: 'kid-senior-01',
      name: '林小满',
      age: 14,
      track: 'senior',
      title: '班级失物招领角',
      station: 2,
      elapsed: 112,
      expected: 60,
      hint: 3,
      returns: 1,
      pending: 1,
      handRaised: true,
      handReason: '已提交 v2，请求复核 5 份访谈与洞察证据',
    },
    {
      id: 'kid-03',
      name: '周子涵',
      age: 11,
      track: 'junior',
      title: '课间借书小木箱',
      station: 4,
      elapsed: 78,
      expected: 45,
      hint: 1,
      returns: 1,
      pending: 1,
      handRaised: true,
      handReason: '④ 验证遇到瓶颈，准备在导师引导下绕回 ②③',
      claimedBy: 'mentor-li',
      claimedByName: '李老师',
      loopback: true,
    },
    // 其余 17 个绿灯孩子（分布在 ①-⑥ 站，其中 ② 站总共 8 人演示 +N 折叠）
    { id: 'kid-04', name: '许嘉禾', age: 14, track: 'senior', title: '校园二手教辅漂流架', station: 2, elapsed: 42, expected: 60, hint: 1, returns: 0, pending: 1, handRaised: false },
    { id: 'kid-05', name: '沈知远', age: 13, track: 'senior', title: '食堂排队热力看板', station: 2, elapsed: 38, expected: 60, hint: 1, returns: 0, pending: 0, handRaised: false },
    { id: 'kid-06', name: '顾安然', age: 10, track: 'junior', title: '防丢橡皮磁吸盒', station: 2, elapsed: 28, expected: 45, hint: 1, returns: 0, pending: 1, handRaised: false },
    { id: 'kid-07', name: '陆星河', age: 15, track: 'senior', title: '社团排练室预约卡', station: 2, elapsed: 35, expected: 60, hint: 0, returns: 0, pending: 0, handRaised: false },
    { id: 'kid-08', name: '唐妙可', age: 11, track: 'junior', title: '雨水伞套自取筒', station: 2, elapsed: 25, expected: 45, hint: 1, returns: 0, pending: 0, handRaised: false },
    { id: 'kid-09', name: '宋明哲', age: 14, track: 'senior', title: '错题照片自动归档夹', station: 2, elapsed: 30, expected: 60, hint: 0, returns: 0, pending: 1, handRaised: false },
    { id: 'kid-10', name: '吴清浅', age: 9, track: 'junior', title: '宠物散步牵引提醒牌', station: 1, elapsed: 18, expected: 30, hint: 0, returns: 0, pending: 0, handRaised: false },
    { id: 'kid-11', name: '郑博文', age: 13, track: 'senior', title: '自行车棚夜间寻车灯', station: 1, elapsed: 24, expected: 40, hint: 1, returns: 0, pending: 1, handRaised: false },
    { id: 'kid-12', name: '谢云舒', age: 12, track: 'junior', title: '班级绿植浇水轮值盘', station: 3, elapsed: 32, expected: 45, hint: 1, returns: 0, pending: 1, handRaised: false },
    { id: 'kid-13', name: '何景行', age: 15, track: 'senior', title: '羽毛球场地拼团白板', station: 3, elapsed: 48, expected: 75, hint: 1, returns: 0, pending: 0, handRaised: false },
    { id: 'kid-14', name: '罗一一', age: 10, track: 'junior', title: '午睡眼罩降噪耳塞袋', station: 3, elapsed: 22, expected: 45, hint: 0, returns: 0, pending: 0, handRaised: false },
    { id: 'kid-15', name: '高远航', age: 14, track: 'senior', title: '音乐教室乐谱防风夹', station: 4, elapsed: 35, expected: 60, hint: 1, returns: 0, pending: 1, handRaised: false },
    { id: 'kid-16', name: '苏晚晴', age: 13, track: 'senior', title: '手工义卖明信片小铺', station: 5, elapsed: 30, expected: 50, hint: 1, returns: 0, pending: 1, handRaised: false },
    { id: 'kid-17', name: '梁致远', age: 11, track: 'junior', title: '跳蚤市场换书角', station: 5, elapsed: 20, expected: 35, hint: 0, returns: 0, pending: 0, handRaised: false },
    { id: 'kid-18', name: '韩语桐', age: 15, track: 'senior', title: '社区老人手机字号卡', station: 6, elapsed: 38, expected: 60, hint: 0, returns: 0, pending: 1, handRaised: false },
    { id: 'kid-19', name: '叶思齐', age: 12, track: 'junior', title: '小区快递箱反光号牌', station: 6, elapsed: 24, expected: 40, hint: 1, returns: 0, pending: 0, handRaised: false },
    { id: 'kid-20', name: '江北辰', age: 14, track: 'senior', title: '篮球场计时记分翻牌', station: 4, elapsed: 32, expected: 60, hint: 0, returns: 0, pending: 0, handRaised: false },
  ];

  const rows: MentorKidRow[] = specs.map((sp) => {
    const stuck = computeStuckScore(sp.elapsed, sp.expected, sp.hint, sp.returns);
    const matchingSub =
      SEED_SUBMISSIONS.find((s) => s.owner === sp.id && s.station === sp.station && s.version === 2) ??
      SEED_SUBMISSIONS.find((s) => s.owner === sp.id && s.station === sp.station) ??
      ({
        id: `sub-${sp.id}-s${sp.station}-v1`,
        project_id: `proj-${sp.id}`,
        owner: sp.id,
        station: sp.station,
        version: 1,
        template_id: `tpl-s${sp.station}-${sp.track}`,
        status: sp.pending > 0 ? 'submitted' : 'draft',
        submitted_at: '2026-12-13 15:20',
        content: {
          problem: `${sp.title}：当前已完成第 ${sp.station} 站初稿，等待真人导师抽检。`,
          interviews: [
            {
              label: 'U1',
              who: '隔壁班同学',
              quotes: ['上周遇到过三次，最后只能先凑合着用。'],
            },
          ],
          insights: ['访谈表明真实使用阻力比预想更具体，正在继续补充真人证据。'],
        },
        evidence: [
          {
            id: `ev-${sp.id}-1`,
            submission_id: `sub-${sp.id}-s${sp.station}-v1`,
            type: 'quote',
            section: 'interviews',
            speaker: 'U1 · 隔壁班同学',
            text: '上周遇到过三次，最后只能先凑合着用。',
            created_at: '2026-12-13',
          },
        ],
        feedbacks: [],
      } satisfies SubmissionRecord);

    const aiChat: ExplainMessage[] =
      SEED_EXPLAIN_MESSAGES[matchingSub.project_id] ?? [
        {
          id: `chat-${sp.id}-1`,
          role: 'kid',
          text: `我在第 ${sp.station} 站「${sp.title}」遇到一点卡点，不知道下一步该补哪份证据。`,
          created_at: '15:10',
        },
        {
          id: `chat-${sp.id}-2`,
          role: 'ai_mentor',
          text: `我们先回到你的受访人：最近一次遇到这个场景时，对方具体做了什么？可以先看 [[card:card-s2-mom-test]] 里的“做一做”。`,
          hint_level: sp.hint,
          card_ids: ['card-s2-mom-test'],
          created_at: '15:11',
        },
      ];

    const msgs: MentorMessageRecord[] = [
      {
        id: `mm-${sp.id}-1`,
        owner: sp.id,
        project_id: matchingSub.project_id,
        sender_name: '周老师',
        sender_role: 'mentor',
        body: `你好 ${sp.name}，我看到你在第 ${sp.station} 站的进度了，有需要可以随时发消息或点腾讯会议一起聊 5 分钟。`,
        created_at: '16:00',
      },
    ];

    return {
      kid_id: sp.id,
      kid_name: sp.name,
      age: sp.age,
      track: sp.track,
      project_id: matchingSub.project_id,
      project_title: sp.title,
      current_station: sp.station,
      elapsed_minutes: sp.elapsed,
      expected_minutes: sp.expected,
      hint_level_max: sp.hint,
      return_count: sp.returns,
      stuck_score: stuck.score,
      stuck_level: stuck.level,
      pending_submissions: sp.pending,
      hand_raised: sp.handRaised,
      hand_raise_reason: sp.handReason,
      claimed_by: sp.claimedBy ?? null,
      claimed_by_name: sp.claimedByName ?? null,
      latest_submission: matchingSub,
      ai_conversation: aiChat,
      mentor_messages: msgs,
      loopback_active: sp.loopback,
    };
  });

  // 按卡住分严格降序排列
  return rows.sort((a, b) => b.stuck_score - a.stuck_score);
}

export const SEED_TWINS: RealPersonTwin[] = [
  {
    id: 'twin-seed-u1',
    project_id: 'proj-senior-01',
    persona_label: 'U1 · 初二走读生（同班）',
    source_speaker: 'U1',
    quotes: [
      {
        id: 'Q1',
        text: '上周二我把保温杯忘在窗台，第二天看到它在讲台纸箱最底下，旁边全是黑板擦灰，我就没好意思拿。',
        source_evidence_id: 'ev-s2-v2-1',
        verified: true,
      },
      {
        id: 'Q2',
        text: '下课讲台边围着一圈人，走过去翻纸箱感觉像在捡垃圾，太尴尬了。',
        source_evidence_id: 'ev-s2-v2-1',
        verified: true,
      },
      {
        id: 'Q3',
        text: '后来让我妈网上 39 块钱又买了一个一模一样的。',
      },
    ],
    facts: [
      { id: 'F1', text: '依据 Q1：因为讲台纸箱太脏放弃认领保温杯', quote_ids: ['Q1'] },
      { id: 'F2', text: '依据 Q2：讲台众目睽睽造成社交尴尬', quote_ids: ['Q2'] },
      { id: 'F3', text: '依据 Q3：实际付出 39 元重买成本', quote_ids: ['Q3'] },
    ],
    unknowns: ['是否愿意为挂钩贴纸付费', '寒暑假是否带水杯去补习班'],
    pending_questions: ['如果透明挂钩装在后门走廊，你下课路过敢直接顺手拿吗？'],
    stance: 'skeptical',
    created_at: '2026-12-12',
    updated_at: '2026-12-13',
  },
];

export const SEED_PREDICTIONS: PredictionRecord[] = [
  {
    id: 'pred-seed-r1',
    project_id: 'proj-senior-01',
    twin_id: 'twin-seed-u1',
    twin_label: 'U1 · 初二走读生（同班）',
    station: 3,
    items: [
      { id: 'p-stuck', type: 'stuck_point', claim: '他会卡在找不到扫码入口', confidence: 0.9 },
      { id: 'p-want', type: 'want', claim: '想要程度 5/5 分', predicted_want: 5, confidence: 0.9 },
      { id: 'p-pay', type: 'pay', claim: '愿意花 5 元买定制挂牌', predicted_pay: true, confidence: 0.7 },
      { id: 'p-quote', type: 'quote_guess', claim: '他会说扫码小程序很方便', confidence: 0.5 },
    ],
    locked_at: '2026-12-11T16:00:00Z',
    actual: [
      { item_id: 'p-stuck', happened: false, from_receipt: true },
      { item_id: 'p-want', actual_want: 3, from_receipt: true },
      { item_id: 'p-pay', happened: false, from_receipt: true },
      {
        item_id: 'p-quote',
        actual_quote: '学校根本不让带手机，小程序用不了，不如放走廊挂钩。',
        quote_hit: false,
        from_receipt: true,
      },
    ],
    score: {
      accuracy: 40,
      brier_avg: 0.65,
      overconfidence: 0.5,
      scored_count: 3,
      hit_count: 0,
    },
    unsealed_at: '2026-12-12',
    created_at: '2026-12-11',
  },
  {
    id: 'pred-seed-r2',
    project_id: 'proj-senior-01',
    twin_id: 'twin-seed-u1',
    twin_label: 'U1 · 初二走读生（同班）',
    station: 4,
    items: [
      { id: 'p-stuck', type: 'stuck_point', claim: '会在后门透明挂钩 5 秒内认出自己水杯', confidence: 0.7 },
      { id: 'p-want', type: 'want', claim: '想要程度 4/5 分', predicted_want: 4, confidence: 0.7 },
      { id: 'p-pay', type: 'pay', claim: '不愿意额外付费，但愿意顺手挂回同学水杯', predicted_pay: false, confidence: 0.7 },
      { id: 'p-quote', type: 'quote_guess', claim: '他会说不用翻脏箱子舒服多了', confidence: 0.5 },
    ],
    locked_at: '2026-12-13T10:00:00Z',
    actual: [
      { item_id: 'p-stuck', happened: true, from_receipt: true },
      { item_id: 'p-want', actual_want: 4, from_receipt: true },
      { item_id: 'p-pay', happened: false, from_receipt: true },
      {
        item_id: 'p-quote',
        actual_quote: '确实聊过，讲台纸箱太脏我真没好意思拿，走廊透明挂钩靠谱多了。',
        quote_hit: true,
        from_receipt: true,
      },
    ],
    score: {
      accuracy: 94,
      brier_avg: 0.09,
      overconfidence: -0.3,
      scored_count: 3,
      hit_count: 3,
    },
    unsealed_at: '2026-12-13',
    created_at: '2026-12-13',
  },
];

export const PORTFOLIO_DOMAINS_ORDER: Domain[] = [
  'market',
  'people',
  'strategy',
  'ai_tools',
  'ai',
  'aesthetics',
  'vision',
  'business',
  'business_plan',
];
