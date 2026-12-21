import type { RoleplayDifficulty, StationNumber, Track } from '@contracts/tutor-api';
import type { AudienceMode, Locale } from '@/i18n';

export interface TrackStationConfig {
  station: StationNumber;
  name: string;
  next_deliverable_hint: string;
  expected_minutes: number;
  template_id: string;
  rubric_id: string;
  hints_id: string;
  role_ids: string[];
  recommended_roleplay_difficulty: RoleplayDifficulty;
}

export interface ConsumerSandboxTrackConfig {
  cohortSize: number;
  panelTitle: string;
  priceInputEnabled: boolean;
  showPriceDemandCurve: boolean;
  showCalibrationThreeBars: boolean;
  enabledStations: StationNumber[];
  predictPrompt: string;
  predictInputMode: 'headcount' | 'percent';
  showPayRateInput: boolean;
  showSsrMetricsDetail: boolean;
  offerPlaceholder: string;
  audiencePlaceholder: string;
  sealText: string;
  entrySubtitle: string;
  headerSubtitle: string;
  anchorsChipPrefix: string;
  personaAnchorBadge: string;
  step1Title: string;
  step2Title: string;
  step3Title: string;
  receiptsChipPrefix: string;
  calibrateBtnLabel: string;
  threeBarsTitle: string;
  threeBarsSubtitle: string;
  threeBarsRealLabel: string;
  threeBarsAiLabel: string;
  reflectionTitle: string;
  portfolioCardTitlePrefix: string;
}

export interface BmcBlockConfig {
  id: string;
  indexLabel: string;
  title: string;
  prompt: string;
  placeholder: string;
  gridArea: string;
  hasAffordableLoss?: boolean;
}

export interface BusinessCanvasTrackConfig {
  enabledStations: StationNumber[];
  mode: 'four_blocks' | 'nine_grid';
  title: string;
  subtitle: string;
  badgeText: string;
  showHypothesisStatus: boolean;
  showTestCardThreshold: boolean;
  showEvidencePicker: boolean;
  evidenceGuardNotice: string;
  thresholdLabel: string;
  thresholdPlaceholder: string;
  affordableLoss: {
    enabled: boolean;
    title: string;
    moneyLabel: string;
    moneyPlaceholder: string;
    hoursLabel: string;
    hoursPlaceholder: string;
    hint: string;
  };
  syncButtonLabel: string;
  syncSuccessText: string;
  blocks: BmcBlockConfig[];
}

export interface MentorAnchorsTrackConfig {
  sectionTitle: string;
  toggleExpandLabel: string;
  toggleCollapseLabel: string;
  sourcePrefix: string;
  theoryBadgeLabel: string;
  caseBadgeLabel: string;
  countSuffix: string;
  helperHint: string;
}

export interface AiCoreTrackConfig {
  copyVariant: 'explorer' | 'studio';
  showMathFormulas: boolean;
  showEnglishTags: boolean;
  navPillLabel: string;
  brandDualCoreSubtitle: string;
  welcomeDualCoreTitle: string;
  welcomeDualCoreSubtitle: string;
  hubTitle: string;
  hubSubtitle: string;
  hubDisclaimer: string;
  vibeMapTitle: string;
  vibeMapSubtitle: string;
  frontierTitle: string;
  frontierSubtitle: string;
  specBuilderTitle: string;
  specBuilderSubtitle: string;
  codeXrayTitle: string;
  codeXraySubtitle: string;
  bannerAiTitle: string;
  bannerBizTitle: string;
}

export interface TrackConfig {
  id: `track-${Track}`;
  track: Track;
  version: string;
  locale: 'zh-CN' | 'en-US';
  label: string;
  auth_option_label: string;
  age_range: { min: number; max: number };
  station4ValidationMode: 'market_booth' | 'retention_cohort';
  isAdultStudio?: boolean;
  layout: {
    mode: 'single_column' | 'three_column';
    metro_orientation: 'horizontal_bar' | 'vertical_rail';
    tutor_presentation: 'floating_avatar_drawer' | 'right_panel_tabs';
    task_presentation: 'one_task_per_card' | 'full_canvas_sections';
    show_sample_button: boolean;
    typography_scale: Track;
    min_tap_target_px: number;
    spacing_step: 'relaxed' | 'standard';
  };
  copy: {
    mode_name: string;
    submit_button: string;
    preview_button: string;
    raise_hand_button: string;
    practice_banner: string;
    sample_button: string;
    upgrade_banner: string | null;
    tutor_tone_max_chars: number;
    max_paragraph_lines: number;
    new_version_button: string;
    diff_toggle_label: string;
    debrief_style: 'stars_and_praise' | 'metrics_table';
    debrief_next_starter: string;
    interview_add_label: string;
    preview_locked_hint: string;
  };
  input: {
    primary_methods: Array<'voice_input' | 'image_upload' | 'text'>;
    voice_input: boolean;
    image_upload: boolean;
    audio_upload: boolean;
    prominent_media_controls: boolean;
  };
  navigation: {
    allow_free_jump: boolean;
    show_insufficient_evidence_badge: boolean;
    loopback_from_station_4: {
      enabled: boolean;
      target_stations: Array<2 | 3>;
      requires_mentor_guidance: boolean;
    };
  };
  review_display: {
    mode: 'missing_evidence_only' | 'ai_estimate';
    show_numeric_score: boolean;
    show_upgrade_hint: boolean;
    disclaimer: string | null;
  };
  arkhe_integration: {
    route_button_enabled: boolean;
    button_label: string;
    copied_hint: string;
  };
  d6_build_bench: {
    prompt_mode: 'blocks' | 'structured_editor';
    compare_slots: 2 | 3;
    prototype_edit_mode: 'chat_only' | 'html_and_tree';
    prototype_max_rounds: number;
    exam_question_count: 3 | 5;
    exam_require_refusal: boolean;
    exam_auto_keyword_check: boolean;
    tool_cards_enabled: boolean;
    range_limit: number;
    lecture_style: 'blocks' | 'pipeline';
  };
  d6_prediction: {
    confidence_labels: Record<'0.5' | '0.7' | '0.9', string>;
    show_brier_formula_note: boolean;
  };
  d6_stance: {
    show_detailed_turn_table: boolean;
  };
  consumerSandbox: ConsumerSandboxTrackConfig;
  businessCanvas: BusinessCanvasTrackConfig;
  mentorAnchors: MentorAnchorsTrackConfig;
  aiCore: AiCoreTrackConfig;
  prompts: {
    explain: string;
    roleplay: string;
    roleplay_debrief: string;
    review: string;
    persona_gen: string;
  };
  stations: TrackStationConfig[];
}

export const TRACK_CONFIGS: Record<Track, TrackConfig> = {
  junior: {
    id: 'track-junior',
    track: 'junior',
    version: '0.1.0',
    locale: 'zh-CN',
    label: 'A 轨 · 探险模式',
    auth_option_label: 'A 轨 · 启蒙造物（9–11 岁）',
    age_range: { min: 9, max: 11 },
    station4ValidationMode: 'market_booth',
    layout: {
      mode: 'single_column',
      metro_orientation: 'horizontal_bar',
      tutor_presentation: 'floating_avatar_drawer',
      task_presentation: 'one_task_per_card',
      show_sample_button: true,
      typography_scale: 'junior',
      min_tap_target_px: 56,
      spacing_step: 'relaxed',
    },
    copy: {
      mode_name: '探险模式',
      submit_button: '交这一站的作品',
      preview_button: '看看还差什么',
      raise_hand_button: '举手找真人导师',
      practice_banner: '练习场 · 这里的对话不算证据',
      sample_button: '看看别人怎么做',
      upgrade_banner: '这一站做得真扎实，想试试工作室模式吗？',
      tutor_tone_max_chars: 80,
      max_paragraph_lines: 3,
      new_version_button: '保存成新版本',
      diff_toggle_label: '看看改了哪里',
      debrief_style: 'stars_and_praise',
      debrief_next_starter: '下次可以试着用“上次……的时候，发生了什么？”开头',
      interview_add_label: '再记一位受访人',
      preview_locked_hint: '修改并提交新版本作品后可再次预演',
    },
    input: {
      primary_methods: ['voice_input', 'image_upload', 'text'],
      voice_input: true,
      image_upload: true,
      audio_upload: true,
      prominent_media_controls: true,
    },
    navigation: {
      allow_free_jump: false,
      show_insufficient_evidence_badge: true,
      loopback_from_station_4: {
        enabled: true,
        target_stations: [2, 3],
        requires_mentor_guidance: true,
      },
    },
    review_display: {
      mode: 'missing_evidence_only',
      show_numeric_score: false,
      show_upgrade_hint: true,
      disclaimer: null,
    },
    arkhe_integration: {
      route_button_enabled: false,
      button_label: '带去源策讨论',
      copied_hint: '',
    },
    d6_build_bench: {
      prompt_mode: 'blocks',
      compare_slots: 2,
      prototype_edit_mode: 'chat_only',
      prototype_max_rounds: 5,
      exam_question_count: 3,
      exam_require_refusal: false,
      exam_auto_keyword_check: false,
      tool_cards_enabled: false,
      range_limit: 24,
      lecture_style: 'blocks',
    },
    d6_prediction: {
      confidence_labels: {
        '0.5': '有点把握',
        '0.7': '挺有把握',
        '0.9': '非常有把握',
      },
      show_brier_formula_note: false,
    },
    d6_stance: {
      show_detailed_turn_table: false,
    },
    consumerSandbox: {
      cohortSize: 8,
      panelTitle: '8 位小顾客试卖集市',
      priceInputEnabled: true,
      showPriceDemandCurve: false,
      showCalibrationThreeBars: true,
      enabledStations: [3, 4, 5],
      predictPrompt: '先猜一猜：8 个同学/家长里会有几个人愿意试？',
      predictInputMode: 'headcount',
      showPayRateInput: false,
      showSsrMetricsDetail: false,
      offerPlaceholder: '用一两句话说说你要卖什么、能帮大家解决什么小烦恼……',
      audiencePlaceholder: '比如：同班同学、早上赶时间的家长',
      sealText: 'AI 小顾客猜一猜 · 必须找真人试一试（不可充当量规证据）',
      entrySubtitle: '先猜会有几个人愿意试，再听 8 位小顾客怎么说，最后找真人试一试比对结果。',
      headerSubtitle: '先猜会有几个人喜欢，再听小顾客挑刺，最后找真人试一试比一比结果。',
      anchorsChipPrefix: '已自动带入你访谈过的真人小伙伴',
      personaAnchorBadge: '你访谈过的真人小伙伴',
      step1Title: '先猜一猜再开市（锁住你的猜测，等会儿和真人比一比）',
      step2Title: '小顾客第一反应墙',
      step3Title: '找真人试一试（把真实结果填进来比一比）',
      receiptsChipPrefix: '已关联扫码回执小纸条',
      calibrateBtnLabel: '提交真人结果 · 看看我猜得准不准',
      threeBarsTitle: '我猜的 vs 小顾客猜的 vs 真人结果',
      threeBarsSubtitle: '三方比一比',
      threeBarsRealLabel: '真人结果',
      threeBarsAiLabel: '小顾客猜的',
      reflectionTitle: '比一比，我发现了什么',
      portfolioCardTitlePrefix: '试卖集市 × 真人试一试比对',
    },
    businessCanvas: {
      enabledStations: [5],
      mode: 'four_blocks',
      title: '四块积木小生意画布',
      subtitle: '不用背大词，把这四块积木拼清楚，再去问真人愿不愿意掏零花钱！',
      badgeText: '探索版 · 4 块活力积木',
      showHypothesisStatus: false,
      showTestCardThreshold: false,
      showEvidencePicker: true,
      evidenceGuardNotice: '只能挂接真实访谈/查价证据；AI 陪练和试卖集市结果不可充当证据。',
      thresholdLabel: '本周末怎么验证',
      thresholdPlaceholder: '例如：问 3 位同学愿不愿意花 8 元买',
      affordableLoss: {
        enabled: true,
        title: '可承受损失底线（Sarasvathy 止损线）',
        moneyLabel: '本周末最多花（元）',
        moneyPlaceholder: '例如 20',
        hoursLabel: '本周末最多投入（小时）',
        hoursPlaceholder: '例如 3',
        hint: '先想好最多愿意花多少零花钱和时间，绝不超出自己能承受的范围。',
      },
      syncButtonLabel: '一键同步到第 ⑤ 站账本草稿',
      syncSuccessText: '已把四块积木画布与可承受损失底线同步进第 ⑤ 站草稿！',
      blocks: [
        {
          id: 'who_trouble',
          indexLabel: '①',
          title: '帮谁解决什么真麻烦',
          prompt: '写出具体的人，以及他最近一次真的头疼的事',
          placeholder: '比如：早上赶校车的同班同学，总来不及吃热乎早饭……',
          gridArea: 'b1',
        },
        {
          id: 'my_solution',
          indexLabel: '②',
          title: '我给什么好办法',
          prompt: '你的作品帮他省了什么时间、少了什么尴尬？',
          placeholder: '比如：5 分钟保温便携早餐盒，进校门前顺手带走……',
          gridArea: 'b2',
        },
        {
          id: 'how_deliver',
          indexLabel: '③',
          title: '怎么交到他手里试',
          prompt: '他怎么看到你？怎么拿到第一份试用？',
          placeholder: '比如：周五放学在班级门口摆小桌，让 3 位同学先试背试用……',
          gridArea: 'b3',
        },
        {
          id: 'loss_and_price',
          indexLabel: '④',
          title: '最多亏多少 & 怎么收点钱',
          prompt: '算清材料费、打算卖几块钱，并设好本周末止损线',
          placeholder: '比如：做 1 份成本 4 元，试卖 8 元/份，卖 1 份赚 4 元……',
          gridArea: 'b4',
          hasAffordableLoss: true,
        },
      ],
    },
    mentorAnchors: {
      sectionTitle: '小锦囊来源',
      toggleExpandLabel: '展开本轮小锦囊来源',
      toggleCollapseLabel: '收起小锦囊来源',
      sourcePrefix: '灵感出处',
      theoryBadgeLabel: '好方法锦囊',
      caseBadgeLabel: '真实小案例',
      countSuffix: '条参考',
      helperHint: '这些方法来自大家反复验证过的好做法，点开就能看到灵感出处。',
    },
    aiCore: {
      copyVariant: 'explorer',
      showMathFormulas: false,
      showEnglishTags: false,
      navPillLabel: 'AI 原理与前沿馆',
      brandDualCoreSubtitle: 'AI 原理·动手造物·前沿视野 × 商业底层逻辑·真人实证',
      welcomeDualCoreTitle: '请先登录源点少年双核成长工作台',
      welcomeDualCoreSubtitle:
        '两大核心 1:1 并肩成长：一边亲手玩懂 AI 原理、前沿视野与安全造物，一边走出门做真实访谈、拿扫码回执、算清小生意账。',
      hubTitle: 'AI 原理与前沿馆 · 亲手拆开 AI 的小秘密',
      hubSubtitle:
        '不背枯燥名词，亲手拉滑块、点词语、看语义星空、一步步擦掉雪花噪点，再逛 20 个全球前沿 AI 领域找你的项目灵感！',
      hubDisclaimer:
        '四个实验都在浏览器里实时运行真实算法，用来帮你看懂 AI 原理，不代替你的真人访谈证据。',
      vibeMapTitle: '用 AI 做作品的 5 步好习惯',
      vibeMapSubtitle: '点一点下面 5 个台阶，先想清楚再动手，每一步都自己看得懂、验得过。',
      frontierTitle: '看看全世界都在用 AI 解决哪些真问题',
      frontierSubtitle: '挑一个你最感兴趣的领域点开看，想想身边有没有类似的小烦恼可以立项！',
      specBuilderTitle: '动手前先写 5 行小规格书',
      specBuilderSubtitle: '先把给谁用、点哪里、画面怎么变、示例和出错提醒写清楚，AI 才不会瞎发挥。',
      codeXrayTitle: '代码透明透视镜 & 3 选 1 预测挑战',
      codeXraySubtitle: '不做黑盒复制粘贴：一键讲懂网页结构、样式与按钮动作，再猜一猜改完会发生什么！',
      bannerAiTitle: '核心一 · AI 原理与动手造物',
      bannerBizTitle: '核心二 · 商业基础逻辑与真人实证',
    },
    prompts: {
      explain: 'prompt-explain',
      roleplay: 'prompt-roleplay',
      roleplay_debrief: 'prompt-roleplay-debrief',
      review: 'prompt-review',
      persona_gen: 'prompt-persona-gen',
    },
    stations: [
      {
        station: 1,
        name: '发现问题',
        next_deliverable_hint: '选定 1 个身边的烦恼',
        expected_minutes: 30,
        template_id: 'tpl-s1-junior',
        rubric_id: 'rubric-s1-junior',
        hints_id: 'hints-s1-junior',
        role_ids: ['role-s1-complaining-neighbor'],
        recommended_roleplay_difficulty: 1,
      },
      {
        station: 2,
        name: '理解用户',
        next_deliverable_hint: '问 3 个人，每人记 3 句原话',
        expected_minutes: 45,
        template_id: 'tpl-s2-junior',
        rubric_id: 'rubric-s2-junior',
        hints_id: 'hints-s2-junior',
        role_ids: ['role-s2-polite-user'],
        recommended_roleplay_difficulty: 1,
      },
      {
        station: 3,
        name: '原型',
        next_deliverable_hint: '画图或搭积木并拍照上传',
        expected_minutes: 45,
        template_id: 'tpl-s3-junior',
        rubric_id: 'rubric-s3-junior',
        hints_id: 'hints-s3-junior',
        role_ids: ['role-s3-first-time-newbie'],
        recommended_roleplay_difficulty: 1,
      },
      {
        station: 4,
        name: '验证',
        next_deliverable_hint: '请 3 个人试用并贴纸记录',
        expected_minutes: 45,
        template_id: 'tpl-s4-junior',
        rubric_id: 'rubric-s4-junior',
        hints_id: 'hints-s4-junior',
        role_ids: ['role-s4-strict-scientist'],
        recommended_roleplay_difficulty: 1,
      },
      {
        station: 5,
        name: '算账',
        next_deliverable_hint: '写清成本、卖价和赚多少',
        expected_minutes: 35,
        template_id: 'tpl-s5-junior',
        rubric_id: 'rubric-s5-junior',
        hints_id: 'hints-s5-junior',
        role_ids: ['role-s5-savvy-customer'],
        recommended_roleplay_difficulty: 1,
      },
      {
        station: 6,
        name: '路演',
        next_deliverable_hint: '录一段 1 分钟讲解视频',
        expected_minutes: 40,
        template_id: 'tpl-s6-junior',
        rubric_id: 'rubric-s6-junior',
        hints_id: 'hints-s6-junior',
        role_ids: ['role-s6-curious-principal', 'role-s6-grumpy-teammate'],
        recommended_roleplay_difficulty: 1,
      },
    ],
  },
  senior: {
    id: 'track-senior',
    track: 'senior',
    version: '0.1.0',
    locale: 'zh-CN',
    label: 'B 轨 · 工作室模式',
    auth_option_label: 'B 轨 · 独立开发（12–15 岁）',
    age_range: { min: 12, max: 15 },
    station4ValidationMode: 'retention_cohort',
    layout: {
      mode: 'three_column',
      metro_orientation: 'vertical_rail',
      tutor_presentation: 'right_panel_tabs',
      task_presentation: 'full_canvas_sections',
      show_sample_button: true,
      typography_scale: 'senior',
      min_tap_target_px: 44,
      spacing_step: 'standard',
    },
    copy: {
      mode_name: '工作室模式',
      submit_button: '提交本版作品',
      preview_button: '评审预演',
      raise_hand_button: '举手呼叫导师',
      practice_banner: '练习场 · 这里的对话不算证据',
      sample_button: '参考样例',
      upgrade_banner: null,
      tutor_tone_max_chars: 200,
      max_paragraph_lines: 5,
      new_version_button: '新建版本',
      diff_toggle_label: '对比版本差异',
      debrief_style: 'metrics_table',
      debrief_next_starter: '聚焦过去具体行为，减少诱导与推销，接住对方的线索继续追问。',
      interview_add_label: '添加受访者记录',
      preview_locked_hint: '修改并提交新版本作品后可再次预演',
    },
    input: {
      primary_methods: ['text', 'voice_input', 'image_upload'],
      voice_input: true,
      image_upload: true,
      audio_upload: true,
      prominent_media_controls: false,
    },
    navigation: {
      allow_free_jump: true,
      show_insufficient_evidence_badge: true,
      loopback_from_station_4: {
        enabled: true,
        target_stations: [2, 3],
        requires_mentor_guidance: false,
      },
    },
    review_display: {
      mode: 'ai_estimate',
      show_numeric_score: true,
      show_upgrade_hint: false,
      disclaimer: 'AI 预估参考分，正式分以真人导师为准',
    },
    arkhe_integration: {
      route_button_enabled: true,
      button_label: '带去源策讨论',
      copied_hint: '已复制结构化讨论问题到剪贴板，请切到本机 Arkhe-OS 粘贴推演，完成后可将决策摘要上传为证据。',
    },
    d6_build_bench: {
      prompt_mode: 'structured_editor',
      compare_slots: 3,
      prototype_edit_mode: 'html_and_tree',
      prototype_max_rounds: 12,
      exam_question_count: 5,
      exam_require_refusal: true,
      exam_auto_keyword_check: true,
      tool_cards_enabled: true,
      range_limit: 24,
      lecture_style: 'pipeline',
    },
    d6_prediction: {
      confidence_labels: {
        '0.5': '50% 把握',
        '0.7': '70% 把握',
        '0.9': '90% 把握',
      },
      show_brier_formula_note: true,
    },
    d6_stance: {
      show_detailed_turn_table: true,
    },
    consumerSandbox: {
      cohortSize: 12,
      panelTitle: '12 人分层消费者试卖沙盘（SSR 意愿映射）',
      priceInputEnabled: true,
      showPriceDemandCurve: true,
      showCalibrationThreeBars: true,
      enabledStations: [3, 4, 5],
      predictPrompt: '先锁定你的预期：预估试用率（%）与付费转化率（%）',
      predictInputMode: 'percent',
      showPayRateInput: true,
      showSsrMetricsDetail: true,
      offerPlaceholder: '写清核心卖点、交付形态与解决的具体痛点（请自己撰写，AI 不会代写）……',
      audiencePlaceholder: '比如：初二走读生、校门口通勤家长、班委等分层人群',
      sealText: 'AI 试卖预测 · 待真人实测对撞（不可充当量规证据）',
      entrySubtitle: '先猜会有多少人愿意试，再让 12 位虚拟顾客挑刺，最后拿线下真人实测回来对撞校准。',
      headerSubtitle: '先押注你的判断，再听虚拟顾客挑刺，最后拿真实世界的数据回来打脸校准。',
      anchorsChipPrefix: '已自动带入真人分身锚点',
      personaAnchorBadge: '来自你访谈过的真人分身锚点',
      step1Title: '先押注再开市（锁住你的预期，防止事后诸葛亮）',
      step2Title: '虚拟顾客第一反应墙',
      step3Title: '真人实测打脸对撞（用真实世界数据校准 AI 预测）',
      receiptsChipPrefix: '已关联 72h 真人回执',
      calibrateBtnLabel: '提交真人实测 · 开启三方对撞校准',
      threeBarsTitle: '我猜的 vs AI 沙盘猜的 vs 真人实测',
      threeBarsSubtitle: '三方对撞校准',
      threeBarsRealLabel: '真人实测',
      threeBarsAiLabel: 'AI 沙盘猜的',
      reflectionTitle: '对撞反思',
      portfolioCardTitlePrefix: '试卖沙盘 × 真人实测对撞校准',
    },
    businessCanvas: {
      enabledStations: [5],
      mode: 'nine_grid',
      title: '商业模式假设与实证九宫格账本',
      subtitle: '商业模式画布不是拍脑袋填表——每一格都是待证伪的商业假设，必须标明风险状态、48h 过关线并挂接真人证据。',
      badgeText: '工作室版 · 九宫格假设账本',
      showHypothesisStatus: true,
      showTestCardThreshold: true,
      showEvidencePicker: true,
      evidenceGuardNotice: '真实证据闸门：仅允许挂接项目内真人访谈/询价/回执证据，AI 陪练与试卖沙盘模拟结果不可挂接为证据。',
      thresholdLabel: '48h 证伪过关线（Test Card）',
      thresholdPlaceholder: '例：48h 内 5 位目标掏钱人中至少 2 人愿意预付 ¥10',
      affordableLoss: {
        enabled: true,
        title: '可承受损失止损线（Sarasvathy Affordable Loss）',
        moneyLabel: '单轮验证最高投入（元）',
        moneyPlaceholder: '例如 150',
        hoursLabel: '单轮最高投入工时（小时）',
        hoursPlaceholder: '例如 8',
        hint: '在验证核心假设前锁死可承受损失上限，避免沉没成本失控。',
      },
      syncButtonLabel: '一键同步九宫格摘要到第 ⑤ 站草稿',
      syncSuccessText: '已将九宫格假设摘要、证据计数与止损线同步写入第 ⑤ 站作品草稿！',
      blocks: [
        {
          id: 'key_partners',
          indexLabel: 'KP',
          title: '重要合作',
          prompt: '谁帮你供货、背书或提供场地？',
          placeholder: '例：校门口文具店老板、班主任/家委会、校园打印店',
          gridArea: 'kp',
        },
        {
          id: 'key_activities',
          indexLabel: 'KA',
          title: '关键业务',
          prompt: '为了交付价值，必须稳定做好的核心动作',
          placeholder: '例：批量采购组装、每晚清点补货、收集反馈迭代',
          gridArea: 'ka',
        },
        {
          id: 'key_resources',
          indexLabel: 'KR',
          title: '核心资源',
          prompt: '支撑运转的物理/数字/人脉资产',
          placeholder: '例：透明编号挂架模具、已验证的同学信任口碑',
          gridArea: 'kr',
        },
        {
          id: 'value_propositions',
          indexLabel: 'VP',
          title: '价值主张',
          prompt: '替用户消除什么具体痛点？比替代品强在哪？',
          placeholder: '例：不用翻脏纸箱，5 秒匿名找回水杯外套，减少尴尬与重买损失',
          gridArea: 'vp',
        },
        {
          id: 'customer_relationships',
          indexLabel: 'CR',
          title: '客户关系',
          prompt: '如何建立信任、促成复购或口碑转介绍？',
          placeholder: '例：72h 扫码回执满意度追踪、损坏免费换新承诺',
          gridArea: 'cr',
        },
        {
          id: 'channels',
          indexLabel: 'CH',
          title: '渠道通路',
          prompt: '掏钱人在哪里发现你、试用你、完成交易？',
          placeholder: '例：教室后墙实物展示 + 家长群小程序接龙预订',
          gridArea: 'ch',
        },
        {
          id: 'customer_segments',
          indexLabel: 'CS',
          title: '客户细分',
          prompt: '区分「使用者」与「真正掏钱人」',
          placeholder: '例：使用者为走读初中生；掏钱方为重效率家长或班费采购',
          gridArea: 'cs',
        },
        {
          id: 'cost_structure',
          indexLabel: 'C$',
          title: '成本结构（含可承受损失止损线）',
          prompt: '固定成本 + 单件变动成本 + 验证期止损上限',
          placeholder: '例：固定成本打样 90 元；单件变动成本 4.5 元/套',
          gridArea: 'cost',
          hasAffordableLoss: true,
        },
        {
          id: 'revenue_streams',
          indexLabel: 'R$',
          title: '收入来源',
          prompt: '定价机制、收款方式与回本件数测算',
          placeholder: '例：按套售价 15 元（单件毛利 10.5 元），卖出 9 套回本',
          gridArea: 'rev',
        },
      ],
    },
    mentorAnchors: {
      sectionTitle: '经管与教研理论依据',
      toggleExpandLabel: '展开本轮教研与经管依据',
      toggleCollapseLabel: '收起教研与经管依据',
      sourcePrefix: '理论/案例出处',
      theoryBadgeLabel: '教研与经管理论',
      caseBadgeLabel: '微创业案例',
      countSuffix: '条依据',
      helperHint: '以下教研框架与真实案例支撑本轮苏格拉底追问，帮助将下一步行动对齐可证伪方法论。',
    },
    aiCore: {
      copyVariant: 'studio',
      showMathFormulas: true,
      showEnglishTags: true,
      navPillLabel: 'AI 原理与前沿馆',
      brandDualCoreSubtitle: 'AI 原理·Vibe Coding·前沿视野 × 商业底层逻辑·真人实证',
      welcomeDualCoreTitle: '请先登录源点少年双核成长工作台',
      welcomeDualCoreSubtitle:
        '「AI 原理·Vibe Coding·前沿视野 × 商业底层逻辑·真人实证」1:1 双核并列架构：四大实时算法原理实验、20 大前沿 AI 领域与全六站真人实证闭环。',
      hubTitle: 'AI 原理与前沿馆 · Real-Algorithm Interactive Labs',
      hubSubtitle:
        '四大本地真实算法交互实验（BPE 分词与 Softmax 温度采样、多头自注意力、2D 语义星空与开卷检索 RAG、System 2 慢思考与 Diffusion 去噪）+ 20 大前沿领域与 5 阶段 Vibe Coding 修炼路线。',
      hubDisclaimer:
        '全部交互实验均在本地执行确定性数学计算（零外部依赖、零黑盒），用于建立可迁移的 AI 工程直觉，绝不替代真人调研证据。',
      vibeMapTitle: '5-Stage Vibe Coding 工程修炼路线图',
      vibeMapSubtitle:
        '立规矩（Spec-First）→ 控节奏（Vertical Slice）→ 破黑盒（Explain & Inspect）→ 造智能体（Predict & Eval）→ 出沙盒（Real-World Ship）。',
      frontierTitle: '全球 20 大前沿 AI 研究与应用启发馆',
      frontierSubtitle:
        '覆盖生命科学、气候预测、具身智能、多智能体与 AI 安全评测，支持一键带入第 ① 站立项或跳转原理实验室。',
      specBuilderTitle: 'Spec-First 五行微规格引导器',
      specBuilderSubtitle:
        '先定义目标用户、触发交互、状态变化、3 条真实感示例数据与异常/空输入边界，再一键合成结构化造物指令。',
      codeXrayTitle: '反黑盒代码透视镜 & 改变量 3 选 1 预测挑战',
      codeXraySubtitle:
        '实时解析当前原型 HTML/CSS/JS 三层结构、安全边界与真实代码片段，答对 3 选 1 预测题即可点亮「破盒架构师」印记。',
      bannerAiTitle: '核心一 · AI 原理 / Vibe Coding / 前沿视野',
      bannerBizTitle: '核心二 · 商业基础逻辑 / 真人市场实证',
    },
    prompts: {
      explain: 'prompt-explain',
      roleplay: 'prompt-roleplay',
      roleplay_debrief: 'prompt-roleplay-debrief',
      review: 'prompt-review',
      persona_gen: 'prompt-persona-gen',
    },
    stations: [
      {
        station: 1,
        name: '发现问题',
        next_deliverable_hint: '问题陈述 + 愿景 + 为什么是现在',
        expected_minutes: 40,
        template_id: 'tpl-s1-senior',
        rubric_id: 'rubric-s1-senior',
        hints_id: 'hints-s1-senior',
        role_ids: ['role-s1-complaining-neighbor'],
        recommended_roleplay_difficulty: 2,
      },
      {
        station: 2,
        name: '理解用户',
        next_deliverable_hint: '5 份访谈 + 画像 + 关键洞察',
        expected_minutes: 60,
        template_id: 'tpl-s2-senior',
        rubric_id: 'rubric-s2-senior',
        hints_id: 'hints-s2-senior',
        role_ids: ['role-s2-polite-user'],
        recommended_roleplay_difficulty: 2,
      },
      {
        station: 3,
        name: '原型',
        next_deliverable_hint: '可点开的 Demo',
        expected_minutes: 75,
        template_id: 'tpl-s3-senior',
        rubric_id: 'rubric-s3-senior',
        hints_id: 'hints-s3-senior',
        role_ids: ['role-s3-first-time-newbie'],
        recommended_roleplay_difficulty: 2,
      },
      {
        station: 4,
        name: '验证',
        next_deliverable_hint: '试用记录 + 改动与理由',
        expected_minutes: 60,
        template_id: 'tpl-s4-senior',
        rubric_id: 'rubric-s4-senior',
        hints_id: 'hints-s4-senior',
        role_ids: ['role-s4-strict-scientist'],
        recommended_roleplay_difficulty: 2,
      },
      {
        station: 5,
        name: '算账',
        next_deliverable_hint: '商业模式画布 + 损益表 + 定价理由',
        expected_minutes: 50,
        template_id: 'tpl-s5-senior',
        rubric_id: 'rubric-s5-senior',
        hints_id: 'hints-s5-senior',
        role_ids: ['role-s5-savvy-customer', 'role-s5-tough-supplier'],
        recommended_roleplay_difficulty: 2,
      },
      {
        station: 6,
        name: '路演',
        next_deliverable_hint: '路演稿 + 3 分钟视频 + 分工',
        expected_minutes: 60,
        template_id: 'tpl-s6-senior',
        rubric_id: 'rubric-s6-senior',
        hints_id: 'hints-s6-senior',
        role_ids: ['role-s6-pitch-panel', 'role-s6-grumpy-teammate'],
        recommended_roleplay_difficulty: 2,
      },
    ],
  },
};

export function getTrackConfig(track: Track): TrackConfig {
  const raw = String(track || '');
  const safeTrack: Track = raw === 'junior' || raw === 'track_a' ? 'junior' : 'senior';
  return TRACK_CONFIGS[safeTrack];
}

const EN_STATIONS: Record<StationNumber, { name: string; juniorHint: string; seniorHint: string; adultHint: string }> = {
  1: {
    name: 'Problem Discovery',
    juniorHint: 'Pick 1 real everyday annoyance around you',
    seniorHint: 'Problem statement + vision + why now',
    adultHint: 'Problem framing + target ICP + timing hypothesis',
  },
  2: {
    name: 'User Discovery',
    juniorHint: 'Interview 3 real people, record 3 verbatim quotes each',
    seniorHint: '5 user interviews + persona + key insights',
    adultHint: '5+ customer discovery interviews + evidence quotes',
  },
  3: {
    name: 'Prototype',
    juniorHint: 'Sketch or build a tangible prototype & upload photo',
    seniorHint: 'Clickable single-file interactive demo',
    adultHint: 'Spec-first clickable MVP & architecture inspection',
  },
  4: {
    name: 'Validation',
    juniorHint: 'Run live booth trials with 3+ people & reconcile',
    seniorHint: 'Real-world trials + 4-week cohort retention',
    adultHint: '10–50 stranger seed trials + 4-week retention curve',
  },
  5: {
    name: 'Unit Economics',
    juniorHint: 'Map costs, price, and affordable stop-loss',
    seniorHint: 'Business canvas + 12-month cashflow + pricing',
    adultHint: '9-block canvas + 12-month 3-scenario after-tax cashflow',
  },
  6: {
    name: 'Showcase',
    juniorHint: 'Record a 1-min demo & publish issue',
    seniorHint: 'Pitch deck + 3-min walkthrough + portfolio',
    adultHint: 'Executive project report & shareable portfolio',
  },
};

export function getLocalizedTrackConfig(
  track: Track,
  audienceMode: AudienceMode,
  locale: Locale,
): TrackConfig {
  const raw = String(track || '');
  const safeTrack: Track = raw === 'junior' || raw === 'track_a' ? 'junior' : 'senior';
  const base = TRACK_CONFIGS[safeTrack];
  const isAdult = audienceMode === 'adult' || raw === 'adult';
  const isEn = locale === 'en-US';

  if (!isAdult && !isEn) {
    return base;
  }

  const nextStations = base.stations.map((st) => {
    if (!isEn) {
      if (isAdult) {
        const adultZhHints: Record<StationNumber, string> = {
          1: '问题定义 + 目标客群 + 切入时机',
          2: '5+ 场真实客户访谈 + 原话证据与回执',
          3: '规格驱动可交互原型 + 反黑盒代码审阅',
          4: '10–50 陌生种子用户实测 + 4 周留存复购',
          5: '九宫格画布 + 12 个月三情景现金流 + 止损线',
          6: '独立项目报告（Project Portfolio）与只读分享',
        };
        return { ...st, next_deliverable_hint: adultZhHints[st.station] };
      }
      return st;
    }
    const enSt = EN_STATIONS[st.station];
    return {
      ...st,
      name: enSt.name,
      next_deliverable_hint: isAdult
        ? enSt.adultHint
        : track === 'junior'
          ? enSt.juniorHint
          : enSt.seniorHint,
    };
  });

  if (!isEn && isAdult) {
    return {
      ...base,
      isAdultStudio: true,
      label: '成人工作坊',
      auth_option_label: '成人工作坊（Adult Builder Studio · 18+）',
      age_range: { min: 18, max: 99 },
      copy: {
        ...base.copy,
        mode_name: '成人工作坊',
        submit_button: '提交当前里程碑',
        preview_button: 'AI 评审预演',
        raise_hand_button: '联系项目顾问',
        practice_banner: '模拟练习区 · 此处对话不计入实证证据',
        debrief_next_starter: '聚焦用户真实过往行为与支付意愿，避免诱导性提问与过早推销。',
      },
      aiCore: {
        ...base.aiCore,
        welcomeDualCoreTitle: '登录 ArkheCamp · 成人工作坊（Adult Builder Studio）',
        welcomeDualCoreSubtitle:
          'AI 原理与规格驱动工程实践 × 真实客户访谈、4 周留存验证与 12 个月三情景现金流推演。',
      },
      stations: nextStations,
    };
  }

  return {
    ...base,
    locale: 'en-US',
    isAdultStudio: isAdult,
    label: isAdult
      ? 'Adult Builder Studio'
      : track === 'junior'
        ? 'Track A · Explorer'
        : 'Track B · Builder',
    auth_option_label: isAdult
      ? 'Adult Builder Studio (18+)'
      : track === 'junior'
        ? 'Track A · Explorer (Ages 9–11)'
        : 'Track B · Builder (Ages 12–15)',
    age_range: isAdult ? { min: 18, max: 99 } : base.age_range,
    copy: {
      ...base.copy,
      mode_name: isAdult
        ? 'Adult Builder Studio'
        : track === 'junior'
          ? 'Explorer Mode'
          : 'Builder Studio',
      submit_button: isAdult ? 'Submit Milestone' : 'Submit This Version',
      preview_button: track === 'junior' ? 'Check Missing Evidence' : 'Review Preview',
      raise_hand_button: isAdult ? 'Request Mentor Review' : 'Raise Hand for Mentor',
      practice_banner: 'Practice Arena · Simulated chats never count as evidence',
      sample_button: track === 'junior' ? 'See an Example' : 'Reference Sample',
      upgrade_banner:
        track === 'junior'
          ? 'Solid work! Ready to try Track B Builder Studio?'
          : null,
      new_version_button: 'New Version',
      diff_toggle_label: 'Compare Diff',
      debrief_next_starter:
        'Focus on concrete past behavior, avoid pitching or leading questions, and follow up on real quotes.',
      interview_add_label: 'Add Interview Record',
      preview_locked_hint: 'Create and submit a new version to run preview again',
    },
    review_display: {
      ...base.review_display,
      disclaimer:
        base.review_display.disclaimer
          ? 'AI reference estimate only; final assessment is given by a human mentor'
          : null,
    },
    arkhe_integration: {
      ...base.arkhe_integration,
      button_label: 'Send to ArkheOS',
      copied_hint: 'Copied structured prompt for ArkheOS stress-testing. Paste back the approved decision summary as evidence.',
    },
    consumerSandbox: {
      ...base.consumerSandbox,
      panelTitle:
        track === 'junior'
          ? '8-Person Mini Market Trial Sandbox'
          : '12-Persona Stratified Market Sandbox (SSR Intent)',
      sealText: 'AI Market Simulation · Must validate with real people (Not valid evidence)',
      entrySubtitle:
        'Lock your prediction first, test against simulated customer personas, then calibrate with real-world results.',
      headerSubtitle:
        'Commit your forecast, gather sharp objections, then collide with real-world field data.',
      anchorsChipPrefix: 'Anchored with real interviewees',
      personaAnchorBadge: 'Real Interviewee Anchor',
      step1Title: '1. Lock Your Forecast Before Opening the Market',
      step2Title: '2. Simulated First-Reaction Wall',
      step3Title: '3. Real-World Field Calibration',
      receiptsChipPrefix: 'Linked 72h verified receipts',
      calibrateBtnLabel: 'Submit Real Field Data · Calibrate Forecast',
      threeBarsTitle: 'My Forecast vs AI Sandbox vs Real World',
      threeBarsSubtitle: '3-Way Calibration',
      threeBarsRealLabel: 'Real World',
      threeBarsAiLabel: 'AI Sandbox',
      reflectionTitle: 'Calibration Reflection',
      portfolioCardTitlePrefix: 'Market Sandbox × Real-World Calibration',
    },
    businessCanvas: {
      ...base.businessCanvas,
      title:
        base.businessCanvas.mode === 'four_blocks'
          ? '4-Block Starter Business Canvas'
          : '9-Block Evidence-Backed Business Model Canvas',
      subtitle:
        'Every block is a testable hypothesis—attach real customer evidence and define your stop-loss line.',
      badgeText:
        base.businessCanvas.mode === 'four_blocks'
          ? 'Track A · 4 Core Blocks'
          : isAdult
            ? 'Adult Studio · 9-Block Ledger'
            : 'Track B · 9-Block Hypothesis Ledger',
      evidenceGuardNotice:
        'Evidence Gate: Only real interviews, receipts, and field quotes may be linked. AI simulations are excluded.',
      thresholdLabel: '48h Falsification Threshold',
      thresholdPlaceholder: 'e.g. At least 2 of 5 target buyers pre-pay $10 within 48h',
      affordableLoss: {
        ...base.businessCanvas.affordableLoss,
        title: 'Affordable Loss Ceiling (Stop-Loss)',
        moneyLabel: 'Max cash at risk',
        moneyPlaceholder: 'e.g. 150',
        hoursLabel: 'Max hours per cycle',
        hoursPlaceholder: 'e.g. 8',
        hint: 'Lock your maximum affordable cash & time downside before running the experiment.',
      },
      syncButtonLabel: 'Sync Canvas to Station 5 Draft',
      syncSuccessText: 'Canvas summary, evidence counts & stop-loss synced to Station 5 draft!',
    },
    mentorAnchors: {
      sectionTitle: 'Research & Framework Anchors',
      toggleExpandLabel: 'Expand research anchors',
      toggleCollapseLabel: 'Collapse research anchors',
      sourcePrefix: 'Source',
      theoryBadgeLabel: 'Framework',
      caseBadgeLabel: 'Case Study',
      countSuffix: 'anchors',
      helperHint: 'Evidence-based frameworks informing this Socratic coaching turn.',
    },
    aiCore: {
      ...base.aiCore,
      navPillLabel: 'AI Principles & Labs',
      brandDualCoreSubtitle: 'AI Principles · Spec-First Builds × Real-World Business Evidence',
      welcomeDualCoreTitle: isAdult
        ? 'Sign in to ArkheCamp · Adult Builder Studio'
        : 'Sign in to ArkheCamp Dual-Core Workbench',
      welcomeDualCoreSubtitle:
        '1:1 Dual-Core Growth: Real-algorithm AI labs, spec-first builds & 20 frontier domains paired with real customer discovery, 72h verified receipts & unit economics.',
      hubTitle: 'AI Principles & Frontier Hub · Real-Algorithm Interactive Labs',
      hubSubtitle:
        '4 deterministic in-browser labs (Tokenizer & Softmax Temperature, Multi-Head Self-Attention, 2D Embedding Galaxy & RAG Chunking, System-2 Reasoning & Diffusion Denoising) + 20 frontier domains.',
      hubDisclaimer:
        'All labs execute deterministic math locally in-browser to build engineering intuition and never replace real user evidence.',
      vibeMapTitle: '5-Stage Spec-First AI Engineering Roadmap',
      vibeMapSubtitle:
        'Spec-First → Vertical Slice → Explain & Inspect → Predict & Eval → Real-World Ship.',
      frontierTitle: '20 Global Frontier AI Domains',
      frontierSubtitle:
        'Explore science, creative media, robotics, and systems engineering—adopt any spark into Station 1.',
      specBuilderTitle: 'Spec-First 5-Line Micro-Spec Builder',
      specBuilderSubtitle:
        'Define user, trigger, state transition, 3 realistic examples, and edge/safety boundaries before generating.',
      codeXrayTitle: 'Anti-Black-Box Code X-Ray & 3-Choice Prediction Challenge',
      codeXraySubtitle:
        'Inspect HTML/CSS/JS architecture layers, scan security risks, and solve variable-change challenges to earn the Box-Breaker badge.',
      bannerAiTitle: 'Core 1 · AI Principles & Spec-First Builds',
      bannerBizTitle: 'Core 2 · Business Logic & Real-World Evidence',
    },
    stations: nextStations,
  };
}

export function getStationConfig(config: TrackConfig, station: StationNumber): TrackStationConfig {
  return config.stations.find((s) => s.station === station) ?? config.stations[1];
}
