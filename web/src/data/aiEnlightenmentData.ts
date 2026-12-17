export type AiLabTabId = 'tokenizer' | 'attention' | 'embedding' | 'reasoning' | 'frontier';

// ==================== 1. 20 个前沿 AI 领域图谱（双档零黑话） ====================

export type FrontierCategoryId = 'all' | 'science' | 'creative' | 'embodied' | 'systems';

export interface FrontierDomainItem {
  id: string;
  code: string;
  category: Exclude<FrontierCategoryId, 'all'>;
  categoryLabel: string;
  title: string;
  seniorSubtitle: string;
  juniorDesc: string;
  seniorDesc: string;
  campusSpark: string;
  linkedLab: Exclude<AiLabTabId, 'frontier'>;
}

export const FRONTIER_CATEGORIES: Array<{ id: FrontierCategoryId; label: string }> = [
  { id: 'all', label: '全部 20 领域' },
  { id: 'science', label: '科学探索' },
  { id: 'creative', label: '创意与媒介' },
  { id: 'embodied', label: '具身与生活' },
  { id: 'systems', label: '工程与社会' },
];

export const FRONTIER_DOMAINS: FrontierDomainItem[] = [
  {
    id: 'domain-01',
    code: '01',
    category: 'science',
    categoryLabel: '科学探索',
    title: '蛋白质折叠与新药发现',
    seniorSubtitle: 'AlphaFold · 结构生物学建模',
    juniorDesc: '像拼 3D 乐高一样预测生命小积木的立体形状，帮科学家更快找到救命新药。',
    seniorDesc: '用几何注意力和扩散模型从氨基酸序列直接预测三维结构与分子对接，把数年实验压缩至分钟级。',
    campusSpark: '做一个“生物课本分子结构互动卡片”，帮同学看懂蛋白质为什么怕高温。',
    linkedLab: 'attention',
  },
  {
    id: 'domain-02',
    code: '02',
    category: 'science',
    categoryLabel: '科学探索',
    title: 'AI 气象与极端天气预报',
    seniorSubtitle: 'GraphCast · 时空图神经网络',
    juniorDesc: '看懂云层和风向的规律，提前几小时提醒大家放学前会不会突然下暴雨。',
    seniorDesc: '基于全球历史再分析数据学习大气动力学演化，在台风路径与短临强降水预测上显著提速。',
    campusSpark: '做一个“校门口放学雨具提醒牌”，结合本地预报减少同学淋雨借伞烦恼。',
    linkedLab: 'reasoning',
  },
  {
    id: 'domain-03',
    code: '03',
    category: 'embodied',
    categoryLabel: '具身与生活',
    title: '具身智能与家用机器人',
    seniorSubtitle: 'VLA · 视觉-语言-动作控制',
    juniorDesc: '让机器人不仅会聊天，还能看懂桌面、动手整理凌乱的文具和叠衣服。',
    seniorDesc: '将视觉感知、自然语言指令与连续机械臂动作统一在同一策略网络中，实现跨任务物理泛化。',
    campusSpark: '调研班级值日生最耗时的整理步骤，设计半自动分类收纳辅助流程。',
    linkedLab: 'reasoning',
  },
  {
    id: 'domain-04',
    code: '04',
    category: 'science',
    categoryLabel: '科学探索',
    title: 'AI 数学推演与形式化证明',
    seniorSubtitle: 'Test-Time Compute · 步进验证推理',
    juniorDesc: '遇到难题不再蒙答案，而是像打草稿一样一步步验算，发现算错马上回头改。',
    seniorDesc: '在推理阶段分配更多计算预算展开思维链与树搜索，并用形式化验证器检查每一步逻辑严密性。',
    campusSpark: '设计一个“只给错题追问提示、绝不直接吐答案”的数学草稿本助手。',
    linkedLab: 'reasoning',
  },
  {
    id: 'domain-05',
    code: '05',
    category: 'creative',
    categoryLabel: '创意与媒介',
    title: '多模态视觉与世界模型',
    seniorSubtitle: 'Multimodal Vision · 物理规律仿真',
    juniorDesc: '让电脑看懂照片和手绘草图，还能推想小球滚下去后会撞到哪里。',
    seniorDesc: '把图像、视频、空间几何与文本对齐到统一表示空间，学习重力、遮挡与因果交互的内部世界模拟器。',
    campusSpark: '把纸上手绘的校园活动海报草图拍照转成可点击的网页布局结构。',
    linkedLab: 'attention',
  },
  {
    id: 'domain-06',
    code: '06',
    category: 'systems',
    categoryLabel: '工程与社会',
    title: 'AI 编程与软件协同共创',
    seniorSubtitle: 'Spec-First Vibe Coding · 代码审阅与测试',
    juniorDesc: '先用 5 句话把想法说清楚，再和 AI 一起搭出能点能玩的小网页，并亲手检查每段功能。',
    seniorDesc: '以规格说明书（Spec-First）驱动生成最小垂直切片，配合代码解释器与边界测试套件消除黑盒风险。',
    campusSpark: '用 5 行规格书为班级打造一个离线可用的“匿名失物登记与认领板”。',
    linkedLab: 'tokenizer',
  },
  {
    id: 'domain-07',
    code: '07',
    category: 'systems',
    categoryLabel: '工程与社会',
    title: '个人知识库与可溯源检索',
    seniorSubtitle: 'Embedding + RAG · 切片与证据防幻觉',
    juniorDesc: '先把自己的真实笔记切成小卡片，提问时只按笔记原文找线索，找不到的绝不瞎编。',
    seniorDesc: '通过向量语义检索与滑窗重叠切片召回外部语料，将生成答案严格绑定到可验证出处，抑制模型幻觉。',
    campusSpark: '把社团历史活动记录做成可溯源问答册，新人一查就能定位原始经验。',
    linkedLab: 'embedding',
  },
  {
    id: 'domain-08',
    code: '08',
    category: 'creative',
    categoryLabel: '创意与媒介',
    title: 'AI 音乐编曲与声音设计',
    seniorSubtitle: 'Symbolic & Audio Generation · 旋律可控生成',
    juniorDesc: '哼出一段小调，让电脑帮你试着配上不同乐器的节奏，激发创作灵感。',
    seniorDesc: '利用离散音频标记与条件扩散模型合成多轨伴奏，同时结合版权归属与人类编曲控制界面。',
    campusSpark: '为学校运动会或课间操设计“情绪节奏选曲与节拍可视化工具”。',
    linkedLab: 'reasoning',
  },
  {
    id: 'domain-09',
    code: '09',
    category: 'creative',
    categoryLabel: '创意与媒介',
    title: '可控图像与视频扩散创作',
    seniorSubtitle: 'Diffusion Denoising · 迭代去噪生成',
    juniorDesc: '从一堆像电视雪花一样的随机噪点出发，一步步擦掉杂点，让脑海里的画面变清晰。',
    seniorDesc: '通过学习噪声分布的反向去噪路径，在潜空间中沿文本与构图条件逐步重建高保真视觉帧。',
    campusSpark: '为校园绘本或科普展板制作分镜草图对照卡，对比不同提示词对构图的影响。',
    linkedLab: 'reasoning',
  },
  {
    id: 'domain-10',
    code: '10',
    category: 'embodied',
    categoryLabel: '具身与生活',
    title: '无障碍沟通与手语实时转写',
    seniorSubtitle: 'Assistive AI · 语音转文字与视觉无障碍',
    juniorDesc: '把口述内容快速变成清晰文字，帮听力不便或打字慢的小伙伴顺畅表达想法。',
    seniorDesc: '结合低延迟端侧语音识别（ASR）与手势关键点识别，为听障、视障与多语言场景构建包容性交互。',
    campusSpark: '设计面向长辈或低年级同学的“大字号语音记录便签”，先找身边真实用户测试。',
    linkedLab: 'tokenizer',
  },
  {
    id: 'domain-11',
    code: '11',
    category: 'embodied',
    categoryLabel: '具身与生活',
    title: '智慧农业与病虫害视觉巡检',
    seniorSubtitle: 'Edge CV · 叶片诊断与精准灌溉',
    juniorDesc: '给菜园里的植物拍张照，快速看出叶子是不是缺水或生了小虫子。',
    seniorDesc: '在田间边缘设备部署轻量视觉模型，结合土壤湿度传感与知识图谱减少农药浪费。',
    campusSpark: '给学校生物角或阳台盆栽做一个“浇水日志 + 叶片状态自查卡”。',
    linkedLab: 'embedding',
  },
  {
    id: 'domain-12',
    code: '12',
    category: 'systems',
    categoryLabel: '工程与社会',
    title: '新能源调度与微电网预测',
    seniorSubtitle: 'Time-Series Forecasting · 光伏负荷平衡',
    juniorDesc: '提前算好明天太阳大不大、风多不多，把绿电存好并在用电高峰派上用场。',
    seniorDesc: '用时序注意力预测风光发电波动与区域负载，优化储能充放电调度以降低碳排放。',
    campusSpark: '记录教室空调与照明一周开关时段，提出可落地的班级节能小方案。',
    linkedLab: 'attention',
  },
  {
    id: 'domain-13',
    code: '13',
    category: 'science',
    categoryLabel: '科学探索',
    title: 'AI 新材料发现与自动实验',
    seniorSubtitle: 'AI4Materials · 晶体筛选与闭环实验',
    juniorDesc: '在成千上万种配方里先帮科学家挑出最靠谱的几种，再去实验室亲手验证。',
    seniorDesc: '通过图网络与贝叶斯优化预测电池电解质或热电材料性质，把假设空间缩小几个数量级。',
    campusSpark: '用对照实验记录表对比 3 种环保包装材料在防摔与成本上的真实差异。',
    linkedLab: 'embedding',
  },
  {
    id: 'domain-14',
    code: '14',
    category: 'systems',
    categoryLabel: '工程与社会',
    title: '个性化苏格拉底辅导系统',
    seniorSubtitle: 'Pedagogical Agents · 启发式脚手架',
    juniorDesc: '好的学习伙伴不会直接帮你写作业，而是问一个刚好点醒你的好问题。',
    seniorDesc: '结合分层提示阶梯、知识追踪与反代写护栏，确保学习者保持主动建构而非被动外包思考。',
    campusSpark: '整理本学科最容易卡壳的 5 个误区，写一套三级提示阶梯考倒同桌。',
    linkedLab: 'tokenizer',
  },
  {
    id: 'domain-15',
    code: '15',
    category: 'embodied',
    categoryLabel: '具身与生活',
    title: '数字孪生与城市交通仿真',
    seniorSubtitle: 'Agent-Based Simulation · 拥堵推演',
    juniorDesc: '在电脑里建一个迷你校园或路口，先模拟放学人流怎么走最不堵，再优化路线。',
    seniorDesc: '构建多主体微观仿真镜像，在零现实成本下压力测试红绿灯配时与应急疏散方案。',
    campusSpark: '观测放学高峰校门口堵点 3 天，画一份分流指示牌方案并访谈家长意见。',
    linkedLab: 'reasoning',
  },
  {
    id: 'domain-16',
    code: '16',
    category: 'systems',
    categoryLabel: '工程与社会',
    title: '多智能体协同与任务规划',
    seniorSubtitle: 'Multi-Agent Systems · 分工、工具与校验',
    juniorDesc: '把一件大任务拆给“查资料员、画草图员、挑错检查员”三个小助手分工配合。',
    seniorDesc: '通过明确职责边界、工具调用协议（Function Calling）与交叉验证闭环提升复杂工作流可靠性。',
    campusSpark: '在 AI 造物台把一个大任务拆成“整理原话 + 核对算术 + 写边界考卷”三步流水线。',
    linkedLab: 'attention',
  },
  {
    id: 'domain-17',
    code: '17',
    category: 'systems',
    categoryLabel: '工程与社会',
    title: '端侧轻量小模型与隐私保护',
    seniorSubtitle: 'On-Device SLM · 量化压缩与本地推理',
    juniorDesc: '把聪明的小模型直接装进手机或电脑本地，断网也能用，不用把秘密传到云端。',
    seniorDesc: '通过知识蒸馏与低比特量化让小参数模型在端侧高速运行，兼顾低延迟与个人数据本地化安全。',
    campusSpark: '排查日常小工具里哪些信息属于个人隐私，制定“最小数据收集清单”。',
    linkedLab: 'tokenizer',
  },
  {
    id: 'domain-18',
    code: '18',
    category: 'systems',
    categoryLabel: '工程与社会',
    title: 'AI 安全评测与幻觉防线',
    seniorSubtitle: 'Red-Teaming & Evals · 边界考卷与拒答机制',
    juniorDesc: '专门给 AI 出“刁钻捣乱题”，逼它承认“资料里没有，我不知道”，绝不胡说八道。',
    seniorDesc: '构建对抗样本集、自动断言与人类在环审核门禁，系统性度量模型的幻觉率、奉承偏差与拒答准确度。',
    campusSpark: '去 AI 造物台写一份 5 题边界考卷，专门测试你的提示词会不会编造事实。',
    linkedLab: 'embedding',
  },
  {
    id: 'domain-19',
    code: '19',
    category: 'creative',
    categoryLabel: '创意与媒介',
    title: '文化遗产修复与古籍识读',
    seniorSubtitle: 'Historical OCR · 残损字形补全与检索',
    juniorDesc: '帮历史老师把模糊泛黄的旧字迹认出来，让沉睡的老故事重新被大家读懂。',
    seniorDesc: '融合版面分析、多模态字形检索与语义上下文补全，辅助学者整理方志、碑刻与古籍文献。',
    campusSpark: '采访家里长辈记录一段家族老物件故事，做成图文对照的小展板。',
    linkedLab: 'attention',
  },
  {
    id: 'domain-20',
    code: '20',
    category: 'science',
    categoryLabel: '科学探索',
    title: '海洋生态监测与生物声学',
    seniorSubtitle: 'Bioacoustics · 水下声纹聚类与保护',
    juniorDesc: '听懂鲸鱼和小鸟的叫声规律，帮自然保护区悄悄数清野生动物有没有变多。',
    seniorDesc: '利用梅尔频谱嵌入与无监督聚类从海量环境录音中识别物种迁徙轨迹与非法捕捞噪声。',
    campusSpark: '记录校园绿地不同季节出现的鸟类或植物，做一份社区自然观察地图。',
    linkedLab: 'embedding',
  },
];

// ==================== 2. 5 阶段 Vibe Coding 路线图 ====================

export interface VibeCodingStage {
  stage: 1 | 2 | 3 | 4 | 5;
  badge: string;
  title: string;
  englishTag: string;
  juniorAction: string;
  seniorAction: string;
  antiPattern: string;
  deliverable: string;
  targetAction: 'build-prototype' | 'build-exam' | 'lab-tokenizer' | 'lab-embedding';
  targetLabel: string;
}

export const VIBE_CODING_STAGES: VibeCodingStage[] = [
  {
    stage: 1,
    badge: '阶段 01',
    title: '先写 5 行规格说明书',
    englishTag: 'Spec-First',
    juniorAction: '动手前先写清 5 句话：给谁用、解什么烦心事、输入输出是什么、不做什么、怎么算好用。',
    seniorAction: '先明确用户角色、核心闭环、输入输出契约、安全禁区与可量化验收门槛，再交由模型生成。',
    antiPattern: '避坑：一上来只打“帮我做个超酷的网站”，结果越改越乱、完全跑偏。',
    deliverable: '5 行清晰规格书',
    targetAction: 'build-prototype',
    targetLabel: '去造物台写 5 行规格书',
  },
  {
    stage: 2,
    badge: '阶段 02',
    title: '搭出最小可点原型',
    englishTag: 'Vertical Slice',
    juniorAction: '先做出能点按的最小 1 页小玩具，在安全断网预览窗里自己先点一遍。',
    seniorAction: '优先打通 1 条端到端垂直切片，在隔离沙盒（无外链/无网络请求）中验证交互主路径。',
    antiPattern: '避坑：贪大求全一次塞进十个页面，结果最核心的一个按钮都点不动。',
    deliverable: '安全隔离单文件原型 v1',
    targetAction: 'build-prototype',
    targetLabel: '去造物台生成安全原型',
  },
  {
    stage: 3,
    badge: '阶段 03',
    title: '逐块读懂生成代码',
    englishTag: 'Explain & Inspect',
    juniorAction: '打开“代码透明讲解器”，看看结构、样式、按钮逻辑各自干了啥，绝不当瞎贴代码的搬运工。',
    seniorAction: '使用静态代码分块讲解器审阅 CSP 围栏、DOM 结构、CSS 与事件监听逻辑，确认无隐蔽风险。',
    antiPattern: '避坑：完全不看生成的代码就复制提交，一出错只能反复盲目重抽。',
    deliverable: '已勾选读懂的 4 大代码块',
    targetAction: 'build-prototype',
    targetLabel: '打开代码透明讲解器',
  },
  {
    stage: 4,
    badge: '阶段 04',
    title: '先预测再跑边界考卷',
    englishTag: 'Predict & Eval',
    juniorAction: '先猜“空着不填点按钮会怎样”，再亲手出几道捣乱题考一考它，抓出错漏马上修。',
    seniorAction: '完成 3 选 1 行为预测挑战并运行边界考卷（含拒答与异常输入用例），用可复现证据验收行为。',
    antiPattern: '避坑：只拿最顺手的一句正常输入试一下，就以为作品绝对没问题。',
    deliverable: '预测校准记录 + 考卷通过分',
    targetAction: 'build-exam',
    targetLabel: '去写边界考卷验收',
  },
  {
    stage: 5,
    badge: '阶段 05',
    title: '带给真人试用并小步迭代',
    englishTag: 'Real-World Ship',
    juniorAction: '把原型挂进第 ③ 站，拿给 3 位真实小伙伴试用并记录真话回执，按真实反馈再改一版。',
    seniorAction: '挂载版本树原型至第 ③/④ 站，收集 72h 一次性真人回执，基于真实卡点迭代 v2/v3。',
    antiPattern: '避坑：一直躲在电脑前自己改到第 20 版，却从来没给半个真人上手试过。',
    deliverable: '真人试用回执 + 迭代对比记录',
    targetAction: 'lab-embedding',
    targetLabel: '去实验室体验真实资料检索',
  },
];

// ==================== 3. Lab 1: Real Greedy BPE Tokenizer & Softmax Sampler ====================

export interface TokenUnit {
  index: number;
  text: string;
  tokenId: number;
  bytes: number;
  kind: 'zh_word' | 'zh_char' | 'en_subword' | 'number' | 'punct' | 'space';
  toneIndex: number;
}

export interface BpeMergeStep {
  step: number;
  pair: string;
  count: number;
  resultTokens: string[];
}

const BPE_SUBWORD_VOCAB_RAW: Array<{ text: string; id: number; kind: TokenUnit['kind'] }> = [
  // Common Chinese multi-char subwords
  { text: '人工智能', id: 18420, kind: 'zh_word' },
  { text: '失物招领', id: 24109, kind: 'zh_word' },
  { text: '防丢器', id: 25318, kind: 'zh_word' },
  { text: '创始人', id: 20419, kind: 'zh_word' },
  { text: '提示词', id: 19305, kind: 'zh_word' },
  { text: '小提醒', id: 21044, kind: 'zh_word' },
  { text: '零花钱', id: 16218, kind: 'zh_word' },
  { text: '保温杯', id: 22910, kind: 'zh_word' },
  { text: '工作台', id: 17533, kind: 'zh_word' },
  { text: '不知道', id: 11204, kind: 'zh_word' },
  { text: '大模型', id: 18890, kind: 'zh_word' },
  { text: '书包', id: 14012, kind: 'zh_word' },
  { text: '同学', id: 10521, kind: 'zh_word' },
  { text: '班级', id: 12088, kind: 'zh_word' },
  { text: '整理', id: 13415, kind: 'zh_word' },
  { text: '清单', id: 15822, kind: 'zh_word' },
  { text: '原型', id: 16740, kind: 'zh_word' },
  { text: '验证', id: 14901, kind: 'zh_word' },
  { text: '访谈', id: 15112, kind: 'zh_word' },
  { text: '下雨', id: 13804, kind: 'zh_word' },
  { text: '忘带', id: 16092, kind: 'zh_word' },
  { text: '老师', id: 10311, kind: 'zh_word' },
  { text: '帮我', id: 11840, kind: 'zh_word' },
  { text: '问题', id: 10209, kind: 'zh_word' },
  { text: '实验', id: 12914, kind: 'zh_word' },
  { text: '温度', id: 14450, kind: 'zh_word' },
  // Common English subwords (realistic BPE chunks: e.g. straw + berry!)
  { text: 'straw', id: 30218, kind: 'en_subword' },
  { text: 'berry', id: 19772, kind: 'en_subword' },
  { text: 'transformer', id: 31204, kind: 'en_subword' },
  { text: 'attention', id: 28910, kind: 'en_subword' },
  { text: 'Chat', id: 15698, kind: 'en_subword' },
  { text: 'GPT', id: 24511, kind: 'en_subword' },
  { text: 'token', id: 5963, kind: 'en_subword' },
  { text: 'ization', id: 2065, kind: 'en_subword' },
  { text: 'trans', id: 4921, kind: 'en_subword' },
  { text: 'form', id: 1413, kind: 'en_subword' },
  { text: 'ation', id: 387, kind: 'en_subword' },
  { text: 'code', id: 2438, kind: 'en_subword' },
  { text: 'ing', id: 278, kind: 'en_subword' },
  { text: 'AI', id: 15836, kind: 'en_subword' },
  { text: 'RAG', id: 34219, kind: 'en_subword' },
  { text: 'LLM', id: 31802, kind: 'en_subword' },
  { text: 'Spec', id: 12774, kind: 'en_subword' },
  { text: 'Vibe', id: 41209, kind: 'en_subword' },
];
const BPE_SUBWORD_VOCAB = [...BPE_SUBWORD_VOCAB_RAW].sort((a, b) => b.text.length - a.text.length);

function deterministicTokenId(piece: string): number {
  let h = 2166136261;
  for (let i = 0; i < piece.length; i++) {
    h ^= piece.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 2000 + (Math.abs(h) % 46000);
}

function utf8ByteLength(s: string): number {
  let bytes = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp <= 0x7f) bytes += 1;
    else if (cp <= 0x7ff) bytes += 2;
    else if (cp <= 0xffff) bytes += 3;
    else bytes += 4;
  }
  return bytes;
}

export function tokenizeBpeGreedy(input: string): {
  tokens: TokenUnit[];
  charCount: number;
  byteCount: number;
  compressionRatio: number;
} {
  const tokens: TokenUnit[] = [];
  let i = 0;
  while (i < input.length) {
    // 1. Check longest vocabulary match
    let matched: { text: string; id: number; kind: TokenUnit['kind'] } | null = null;
    for (const entry of BPE_SUBWORD_VOCAB) {
      if (input.startsWith(entry.text, i)) {
        matched = entry;
        break;
      }
    }
    if (matched) {
      tokens.push({
        index: tokens.length,
        text: matched.text,
        tokenId: matched.id,
        bytes: utf8ByteLength(matched.text),
        kind: matched.kind,
        toneIndex: tokens.length % 5,
      });
      i += matched.text.length;
      continue;
    }

    const ch = input[i];
    // 2. Whitespace run
    if (/\s/.test(ch)) {
      let end = i + 1;
      while (end < input.length && /\s/.test(input[end])) end++;
      const piece = input.slice(i, end);
      tokens.push({
        index: tokens.length,
        text: piece,
        tokenId: 220,
        bytes: utf8ByteLength(piece),
        kind: 'space',
        toneIndex: tokens.length % 5,
      });
      i = end;
      continue;
    }

    // 3. Digit chunks (up to 3 digits per token, like cl100k_base!)
    if (/[0-9]/.test(ch)) {
      let end = i + 1;
      while (end < input.length && /[0-9]/.test(input[end]) && end - i < 3) end++;
      const piece = input.slice(i, end);
      tokens.push({
        index: tokens.length,
        text: piece,
        tokenId: deterministicTokenId(`num:${piece}`),
        bytes: utf8ByteLength(piece),
        kind: 'number',
        toneIndex: tokens.length % 5,
      });
      i = end;
      continue;
    }

    // 4. ASCII word split into realistic 3-5 char BPE subwords
    if (/[A-Za-z]/.test(ch)) {
      let end = i + 1;
      while (end < input.length && /[A-Za-z]/.test(input[end]) && end - i < 4) end++;
      const piece = input.slice(i, end);
      tokens.push({
        index: tokens.length,
        text: piece,
        tokenId: deterministicTokenId(`en:${piece}`),
        bytes: utf8ByteLength(piece),
        kind: 'en_subword',
        toneIndex: tokens.length % 5,
      });
      i = end;
      continue;
    }

    // 5. Single CJK or Unicode code point
    const cp = input.codePointAt(i) ?? ch.charCodeAt(0);
    const stepLen = cp > 0xffff ? 2 : 1;
    const piece = input.slice(i, i + stepLen);
    const isCjk = cp >= 0x4e00 && cp <= 0x9fff;
    tokens.push({
      index: tokens.length,
      text: piece,
      tokenId: deterministicTokenId(`ch:${piece}`),
      bytes: utf8ByteLength(piece),
      kind: isCjk ? 'zh_char' : 'punct',
      toneIndex: tokens.length % 5,
    });
    i += stepLen;
  }

  const charCount = Array.from(input).length;
  const byteCount = utf8ByteLength(input);
  const compressionRatio = tokens.length > 0 ? Number((charCount / tokens.length).toFixed(2)) : 0;
  return { tokens, charCount, byteCount, compressionRatio };
}

/**
 * 真实的迭代式高频相邻对合并（BPE 训练过程演示）
 */
export function computeBpeMergeSteps(input: string, maxMerges = 4): BpeMergeStep[] {
  let seq = Array.from(input).filter((c) => c.trim().length > 0);
  const steps: BpeMergeStep[] = [];
  for (let s = 1; s <= maxMerges; s++) {
    if (seq.length < 2) break;
    const counts = new Map<string, number>();
    for (let i = 0; i < seq.length - 1; i++) {
      const key = `${seq[i]}\u0000${seq[i + 1]}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    let bestKey = '';
    let bestCount = 0;
    for (const [k, cnt] of counts.entries()) {
      if (cnt > bestCount) {
        bestCount = cnt;
        bestKey = k;
      }
    }
    if (bestCount < 2) break;
    const [a, b] = bestKey.split('\u0000');
    const merged: string[] = [];
    for (let i = 0; i < seq.length; i++) {
      if (i < seq.length - 1 && seq[i] === a && seq[i + 1] === b) {
        merged.push(a + b);
        i++;
      } else {
        merged.push(seq[i]);
      }
    }
    seq = merged;
    steps.push({
      step: s,
      pair: `${a} + ${b} → ${a + b}`,
      count: bestCount,
      resultTokens: [...seq],
    });
  }
  return steps;
}

export interface NextTokenCandidate {
  token: string;
  logit: number;
  tag: string;
}

export interface NextTokenContextPreset {
  id: string;
  prompt: string;
  candidates: NextTokenCandidate[];
}

export const NEXT_TOKEN_PRESETS: NextTokenContextPreset[] = [
  {
    id: 'rain-umbrella',
    prompt: '放学突然下大雨，小明打开书包发现忘带了___',
    candidates: [
      { token: '雨伞', logit: 4.3, tag: '最常见事实' },
      { token: '雨衣', logit: 3.1, tag: '合理近义' },
      { token: '外套', logit: 2.2, tag: '贴近场景' },
      { token: '公交卡', logit: 1.5, tag: '发散联想' },
      { token: '游泳圈', logit: 0.4, tag: '脑洞创意' },
      { token: '宇航服', logit: -0.4, tag: '离奇跑偏' },
      { token: '恐龙蛋', logit: -1.1, tag: '幻觉高危' },
    ],
  },
  {
    id: 'first-step',
    prompt: '做一个校园新点子前，最靠谱的第一步是先去___',
    candidates: [
      { token: '访谈', logit: 4.1, tag: '实证首选' },
      { token: '观察', logit: 3.4, tag: '田野调查' },
      { token: '画草图', logit: 2.5, tag: '快速原型' },
      { token: '算成本', logit: 1.8, tag: '现实约束' },
      { token: '买广告', logit: 0.2, tag: '过早花钱' },
      { token: '猜答案', logit: -0.5, tag: '拍脑袋' },
      { token: '写百科', logit: -1.0, tag: '偏离目标' },
    ],
  },
  {
    id: 'no-source',
    prompt: 'AI 给出的参考数据没有来源出处时，我应该___',
    candidates: [
      { token: '核实', logit: 4.4, tag: '严谨验证' },
      { token: '追问', logit: 3.3, tag: '索要依据' },
      { token: '拒用', logit: 2.4, tag: '审慎边界' },
      { token: '标注', logit: 1.7, tag: '标记待查' },
      { token: '直接抄', logit: 0.1, tag: '高风险' },
      { token: '夸奖它', logit: -0.6, tag: '盲目轻信' },
      { token: '编一个', logit: -1.2, tag: '造假陷阱' },
    ],
  },
];

export interface SoftmaxCandidateResult {
  token: string;
  tag: string;
  logit: number;
  scaledLogit: number;
  rawProb: number;
  inNucleus: boolean;
  finalProb: number;
}

export function computeSoftmaxTopP(
  candidates: NextTokenCandidate[],
  temperature: number,
  topP: number,
): {
  items: SoftmaxCandidateResult[];
  entropyBits: number;
  perplexity: number;
  nucleusCount: number;
} {
  const safeT = Math.max(0.05, Math.min(2.5, temperature));
  const scaled = candidates.map((c) => c.logit / safeT);
  const maxScaled = Math.max(...scaled);
  const exps = scaled.map((s) => Math.exp(s - maxScaled));
  const sumExp = exps.reduce((acc, v) => acc + v, 0) || 1;
  const rawProbs = exps.map((e) => e / sumExp);

  // Sort indices descending by rawProb for nucleus (Top-p) filtering
  const order = candidates.map((_, idx) => idx).sort((a, b) => rawProbs[b] - rawProbs[a]);
  const inNucleusFlags = new Array<boolean>(candidates.length).fill(false);
  let cum = 0;
  for (const idx of order) {
    inNucleusFlags[idx] = true;
    cum += rawProbs[idx];
    if (cum >= topP) break;
  }

  let keptSum = 0;
  for (let i = 0; i < candidates.length; i++) {
    if (inNucleusFlags[i]) keptSum += rawProbs[i];
  }
  keptSum = keptSum || 1;

  const items: SoftmaxCandidateResult[] = candidates.map((c, idx) => ({
    token: c.token,
    tag: c.tag,
    logit: c.logit,
    scaledLogit: Number(scaled[idx].toFixed(2)),
    rawProb: rawProbs[idx],
    inNucleus: inNucleusFlags[idx],
    finalProb: inNucleusFlags[idx] ? rawProbs[idx] / keptSum : 0,
  }));

  // Real Shannon Entropy H = -sum(p * log2(p))
  let entropyBits = 0;
  for (const item of items) {
    if (item.finalProb > 1e-12) {
      entropyBits -= item.finalProb * Math.log2(item.finalProb);
    }
  }
  const perplexity = Math.pow(2, entropyBits);
  const nucleusCount = items.filter((it) => it.inNucleus).length;

  return {
    items,
    entropyBits: Number(entropyBits.toFixed(3)),
    perplexity: Number(perplexity.toFixed(2)),
    nucleusCount,
  };
}

export function sampleFromDistribution(items: SoftmaxCandidateResult[]): string {
  const r = Math.random();
  let cum = 0;
  for (const it of items) {
    if (it.finalProb <= 0) continue;
    cum += it.finalProb;
    if (r <= cum) return it.token;
  }
  const fallback = items.find((it) => it.finalProb > 0) ?? items[0];
  return fallback?.token ?? '';
}

// ==================== 4. Lab 2: Real Scaled Dot-Product Self-Attention ====================

export type AttentionHeadId = 'coreference' | 'action_object' | 'local_syntax';

export interface AttentionHeadMeta {
  id: AttentionHeadId;
  juniorLabel: string;
  seniorLabel: string;
  description: string;
}

export const ATTENTION_HEADS: AttentionHeadMeta[] = [
  {
    id: 'coreference',
    juniorLabel: '找“它是谁”聚光灯',
    seniorLabel: 'Head 1 · 指代消歧头 (Coreference)',
    description: '专门把代词和前面对应的动物、物品或人物连接起来。',
  },
  {
    id: 'action_object',
    juniorLabel: '找“动作和对象”聚光灯',
    seniorLabel: 'Head 2 · 谓词-论元语义头 (Action-Object)',
    description: '把动词、结果状态与关键名词配对，抓住句子里的核心事件。',
  },
  {
    id: 'local_syntax',
    juniorLabel: '找“相邻好朋友”聚光灯',
    seniorLabel: 'Head 3 · 局部修饰头 (Local Positional)',
    description: '更关注前后相邻词的搭配关系与标点边界。',
  },
];

export interface AttentionSentencePreset {
  id: string;
  title: string;
  tokens: string[];
  defaultQueryIdx: number;
  note: string;
}

export const ATTENTION_PRESETS: AttentionSentencePreset[] = [
  {
    id: 'winograd-bag',
    title: '书包拉链 A：它“装了十本书”',
    tokens: ['书包', '太重', '把', '拉链', '撑坏了', '，', '因为', '它', '装了', '十本书'],
    defaultQueryIdx: 7,
    note: '因为后面是「装了十本书」，聚光灯把「它」紧紧锁在能装书的「书包」上！',
  },
  {
    id: 'winograd-zipper',
    title: '书包拉链 B：它“本身塑料太脆”',
    tokens: ['书包', '太重', '把', '拉链', '撑坏了', '，', '因为', '它', '本身', '塑料太脆'],
    defaultQueryIdx: 7,
    note: '只把后半句换成「塑料太脆」，聚光灯立刻从「书包」切到了「拉链」！',
  },
  {
    id: 'winograd-ball',
    title: '小狗皮球 A：它“滚进”草丛',
    tokens: ['小狗', '追着', '皮球', '跑', '，', '它', '滚进', '草丛'],
    defaultQueryIdx: 5,
    note: '因为后面是「滚进」，聚光灯把「它」牢牢锁在会滚动的「皮球」上！',
  },
  {
    id: 'winograd-dog',
    title: '小狗皮球 B：它“累得”趴下',
    tokens: ['小狗', '追着', '皮球', '跑', '，', '它', '累得', '趴下'],
    defaultQueryIdx: 5,
    note: '只改了一个词变成「累得」，聚光灯立刻从「皮球」切回有生命的「小狗」！',
  },
  {
    id: 'interview-pain',
    title: '访谈抓痛点：纸箱太脏没拿水杯',
    tokens: ['同学', '说', '纸箱', '太脏', '所以', '没拿', '水杯'],
    defaultQueryIdx: 5,
    note: '点击「没拿」或「太脏」，看模型如何把「纸箱」「太脏」「水杯」串成因果链。',
  },
];

/**
 * 6 维语义特征向量：
 * [0]=生物/容器主体(小狗/书包), [1]=小部件/物体(皮球/拉链), [2]=动作/状态(主体向), [3]=动作/状态(部件向), [4]=科技/因果关键, [5]=代词/功能词
 */
const TOKEN_SEMANTIC_FEATURES: Record<string, [number, number, number, number, number, number]> = {
  书包: [2.0, 0.0, 0.8, -0.3, 0.4, 0.0],
  太重: [1.3, 0.2, 1.1, 0.1, 0.7, 0.0],
  把: [0.0, 0.0, 0.1, 0.1, 0.0, 1.0],
  拉链: [-0.2, 2.0, -0.3, 0.9, 0.4, 0.0],
  撑坏了: [0.5, 1.2, 0.6, 1.2, 1.3, 0.0],
  因为: [0.0, 0.0, 0.3, 0.3, 1.2, 1.1],
  装了: [1.9, -0.4, 1.7, -0.4, 0.5, 0.0],
  十本书: [1.6, -0.3, 1.3, -0.2, 0.4, 0.0],
  本身: [0.1, 0.9, 0.1, 0.9, 0.3, 0.4],
  塑料太脆: [-0.4, 2.0, -0.4, 1.8, 0.6, 0.0],
  小狗: [1.9, 0.1, 0.6, -0.3, 0.0, 0.0],
  皮球: [-0.2, 1.9, -0.3, 0.7, 0.0, 0.0],
  追着: [0.6, 0.4, 0.8, 0.2, 0.1, 0.0],
  跑: [0.8, 0.2, 0.9, 0.1, 0.0, 0.0],
  '，': [-0.4, -0.4, -0.4, -0.4, -0.2, 0.3],
  它: [0.5, 0.5, 0.2, 0.2, 0.1, 1.8],
  滚进: [-0.4, 1.8, -0.5, 1.7, 0.2, 0.2],
  草丛: [0.1, 0.7, 0.0, 0.6, 0.0, 0.0],
  累得: [1.8, -0.4, 1.7, -0.5, 0.2, 0.2],
  趴下: [1.4, -0.3, 1.5, -0.3, 0.0, 0.0],
  同学: [1.7, 0.0, 0.5, 0.0, 0.4, 0.1],
  说: [0.6, 0.0, 0.7, 0.0, 0.3, 0.4],
  纸箱: [-0.1, 1.6, 0.0, 0.8, 1.3, 0.0],
  太脏: [-0.1, 1.2, 0.2, 1.1, 1.6, 0.0],
  所以: [0.0, 0.1, 0.2, 0.2, 1.1, 1.2],
  没拿: [0.7, 1.1, 0.6, 1.2, 1.5, 0.1],
  水杯: [0.0, 1.7, 0.0, 1.3, 1.2, 0.0],
  苹果: [0.3, 1.1, 0.0, 0.3, 1.4, 0.0],
  发布: [0.4, 0.3, 0.5, 0.2, 1.8, 0.0],
  了: [0.0, 0.0, 0.1, 0.1, 0.0, 1.3],
  新款: [0.0, 0.7, 0.0, 0.5, 1.5, 0.0],
  便携: [0.0, 0.8, 0.0, 0.6, 1.2, 0.0],
  电脑: [0.0, 1.2, 0.0, 0.7, 1.9, 0.0],
};

function getTokenVector(tok: string, tokens: string[], idx: number): number[] {
  const base = TOKEN_SEMANTIC_FEATURES[tok];
  const vec = base
    ? [...base]
    : [
        ((tok.charCodeAt(0) % 7) - 3) * 0.35,
        (((tok.charCodeAt(tok.length - 1) || 1) % 7) - 3) * 0.35,
        0.4,
        0.4,
        0.6,
        0.2,
      ];

  // Contextualized pronoun shift (simulating layer-1 contextual embedding from right predicate!)
  if (tok === '它' || tok === '他' || tok === '她') {
    const rightCtx = tokens.slice(idx + 1).join('');
    if (
      rightCtx.includes('滚') ||
      rightCtx.includes('掉') ||
      rightCtx.includes('碎') ||
      rightCtx.includes('脆') ||
      rightCtx.includes('塑料')
    ) {
      vec[0] = -0.4;
      vec[1] = 2.2;
      vec[3] = 1.6;
    } else if (
      rightCtx.includes('累') ||
      rightCtx.includes('趴') ||
      rightCtx.includes('叫') ||
      rightCtx.includes('装了') ||
      rightCtx.includes('书')
    ) {
      vec[0] = 2.2;
      vec[1] = -0.4;
      vec[2] = 1.6;
    }
  }
  return vec;
}

export interface SelfAttentionResult {
  tokens: string[];
  dK: number;
  rawScores: number[][];
  weights: number[][];
}

export function computeSelfAttention(
  tokens: string[],
  headId: AttentionHeadId,
  causalMask: boolean,
): SelfAttentionResult {
  const n = tokens.length;
  const dK = 6;
  const invSqrtD = 1 / Math.sqrt(dK);

  // Per-head diagonal scaling for Q and K projections (interpretable real projection weights)
  const headWeights: Record<AttentionHeadId, { q: number[]; k: number[]; posDecay: number }> = {
    coreference: {
      q: [1.55, 1.55, 0.85, 0.85, 0.9, 0.15],
      k: [1.55, 1.55, 0.75, 0.75, 0.8, 0.1],
      posDecay: 0.06,
    },
    action_object: {
      q: [0.65, 1.15, 1.45, 1.45, 1.5, 0.1],
      k: [0.65, 1.25, 1.35, 1.35, 1.45, 0.1],
      posDecay: 0.09,
    },
    local_syntax: {
      q: [0.45, 0.45, 0.45, 0.45, 0.45, 0.45],
      k: [0.45, 0.45, 0.45, 0.45, 0.45, 0.45],
      posDecay: 0.65,
    },
  };

  const hw = headWeights[headId];
  const vecs = tokens.map((tok, idx) => getTokenVector(tok, tokens, idx));
  const Q = vecs.map((v) => v.map((val, d) => val * hw.q[d]));
  const K = vecs.map((v) => v.map((val, d) => val * hw.k[d]));

  const rawScores: number[][] = [];
  const weights: number[][] = [];

  for (let i = 0; i < n; i++) {
    const rowRaw: number[] = [];
    for (let j = 0; j < n; j++) {
      if (causalMask && j > i) {
        rowRaw.push(-1e9);
        continue;
      }
      let dot = 0;
      for (let d = 0; d < dK; d++) {
        dot += Q[i][d] * K[j][d];
      }
      const dist = Math.abs(i - j);
      const posTerm = headId === 'local_syntax' ? -dist * hw.posDecay + (dist === 1 ? 0.9 : 0) : -dist * hw.posDecay;
      // Antecedent-seeking coreference head damps self-loop & right-predicate echo so the resolved antecedent noun is #1
      const isPronounCoref = headId === 'coreference' && (tokens[i] === '它' || tokens[i] === '他' || tokens[i] === '她');
      const selfDamp = i === j && (tokens[i] === '它' || tokens[i] === '没拿') ? -3.2 : 0;
      const rightPredicateDamp = isPronounCoref && j > i ? -2.2 : 0;
      rowRaw.push(Number((dot * invSqrtD + posTerm + selfDamp + rightPredicateDamp).toFixed(3)));
    }
    rawScores.push(rowRaw);

    // Row-wise numerically stable Softmax
    const validVals = rowRaw.filter((v) => v > -1e8);
    const maxV = validVals.length > 0 ? Math.max(...validVals) : 0;
    const exps = rowRaw.map((v) => (v <= -1e8 ? 0 : Math.exp(v - maxV)));
    const sumExp = exps.reduce((a, b) => a + b, 0) || 1;
    weights.push(exps.map((e) => Number((e / sumExp).toFixed(4))));
  }

  return { tokens, dK, rawScores, weights };
}

// ==================== 5. Lab 3: Real Embedding Galaxy & Sliding-Window RAG ====================

export interface EmbeddingConceptNode {
  id: string;
  label: string;
  cluster: 'campus' | 'nature' | 'ai' | 'craft';
  clusterLabel: string;
  // 8-D semantic embedding: [campus, daily_object, nature_animal, food_royal, ai_model, math_code, user_research, safety_eval]
  vec: [number, number, number, number, number, number, number, number];
  x: number; // 0..100 normalized galaxy X
  y: number; // 0..100 normalized galaxy Y
  keywords: string[];
}

export const EMBEDDING_CONCEPTS: EmbeddingConceptNode[] = [
  { id: 'c-bag', label: '书包', cluster: 'campus', clusterLabel: '校园日常', vec: [0.92, 0.85, 0.05, 0.05, 0.05, 0.1, 0.3, 0.05], x: 18, y: 24, keywords: ['书包', '作业', '上学', '忘带'] },
  { id: 'c-cup', label: '保温杯', cluster: 'campus', clusterLabel: '校园日常', vec: [0.85, 0.94, 0.08, 0.15, 0.02, 0.05, 0.35, 0.05], x: 26, y: 18, keywords: ['水杯', '保温杯', '窗台', '失物'] },
  { id: 'c-umbrella', label: '雨伞', cluster: 'campus', clusterLabel: '校园日常', vec: [0.76, 0.88, 0.32, 0.02, 0.02, 0.04, 0.25, 0.08], x: 30, y: 31, keywords: ['雨伞', '下雨', '淋雨', '放学'] },
  { id: 'c-lostbox', label: '失物角', cluster: 'campus', clusterLabel: '校园日常', vec: [0.95, 0.78, 0.02, 0.02, 0.12, 0.15, 0.52, 0.12], x: 20, y: 37, keywords: ['失物', '纸箱', '认领', '教室'] },

  { id: 'c-dog', label: '小狗', cluster: 'nature', clusterLabel: '自然生物', vec: [0.1, 0.15, 0.96, 0.1, 0.02, 0.02, 0.05, 0.02], x: 19, y: 74, keywords: ['小狗', '宠物', '汪', '草地'] },
  { id: 'c-cat', label: '小猫', cluster: 'nature', clusterLabel: '自然生物', vec: [0.12, 0.18, 0.94, 0.12, 0.02, 0.02, 0.05, 0.02], x: 28, y: 80, keywords: ['小猫', '猫咪', '喵', '动物'] },
  { id: 'c-whale', label: '鲸鱼', cluster: 'nature', clusterLabel: '自然生物', vec: [0.02, 0.05, 0.91, 0.08, 0.08, 0.06, 0.02, 0.05], x: 14, y: 84, keywords: ['鲸鱼', '海洋', '声音', '生态'] },
  { id: 'c-tree', label: '绿植盆栽', cluster: 'nature', clusterLabel: '自然生物', vec: [0.35, 0.3, 0.86, 0.15, 0.04, 0.04, 0.08, 0.05], x: 34, y: 69, keywords: ['植物', '叶子', '浇水', '自然'] },

  { id: 'c-token', label: '分词积木', cluster: 'ai', clusterLabel: 'AI 原理', vec: [0.15, 0.1, 0.02, 0.02, 0.95, 0.84, 0.1, 0.25], x: 74, y: 20, keywords: ['分词', 'token', '积木', '词表'] },
  { id: 'c-attn', label: '注意力机制', cluster: 'ai', clusterLabel: 'AI 原理', vec: [0.1, 0.05, 0.04, 0.02, 0.97, 0.88, 0.12, 0.28], x: 84, y: 26, keywords: ['注意力', '聚光灯', '权重', '上下文'] },
  { id: 'c-vec', label: '词向量', cluster: 'ai', clusterLabel: 'AI 原理', vec: [0.08, 0.06, 0.02, 0.02, 0.94, 0.95, 0.15, 0.3], x: 79, y: 36, keywords: ['向量', '坐标', '相似', '语义'] },
  { id: 'c-diff', label: '扩散去噪', cluster: 'ai', clusterLabel: 'AI 原理', vec: [0.06, 0.08, 0.12, 0.05, 0.92, 0.78, 0.08, 0.18], x: 68, y: 30, keywords: ['扩散', '去噪', '噪点', '画图'] },

  { id: 'c-interview', label: '真人访谈', cluster: 'craft', clusterLabel: '创业实证', vec: [0.55, 0.22, 0.05, 0.05, 0.18, 0.15, 0.96, 0.65], x: 69, y: 74, keywords: ['访谈', '原话', '真人', '回执'] },
  { id: 'c-spec', label: '5行规格书', cluster: 'craft', clusterLabel: '创业实证', vec: [0.32, 0.18, 0.02, 0.02, 0.58, 0.66, 0.84, 0.78], x: 80, y: 68, keywords: ['规格', '原型', '需求', '边界'] },
  { id: 'c-exam', label: '边界考卷', cluster: 'craft', clusterLabel: '创业实证', vec: [0.22, 0.1, 0.02, 0.02, 0.64, 0.62, 0.75, 0.96], x: 86, y: 80, keywords: ['考卷', '测试', '幻觉', '拒答'] },
  { id: 'c-receipt', label: '扫码回执', cluster: 'craft', clusterLabel: '创业实证', vec: [0.48, 0.25, 0.02, 0.02, 0.16, 0.22, 0.93, 0.88], x: 74, y: 85, keywords: ['扫码', '证据', '回执', '确认'] },
];

export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return Number((dot / (Math.sqrt(normA) * Math.sqrt(normB))).toFixed(3));
}

export function embedQueryText(query: string): {
  vec: number[];
  x: number;
  y: number;
  neighbors: Array<{ node: EmbeddingConceptNode; similarity: number }>;
} {
  const q = query.trim().toLowerCase();
  const vec = [0.08, 0.08, 0.08, 0.05, 0.08, 0.08, 0.08, 0.08];

  let matchedWeightSum = 0;
  let projX = 50;
  let projY = 50;
  let wxSum = 0;
  let wySum = 0;

  for (const node of EMBEDDING_CONCEPTS) {
    let hit = 0;
    if (q.includes(node.label.toLowerCase())) hit += 2.2;
    for (const kw of node.keywords) {
      if (q.includes(kw.toLowerCase())) hit += 1.4;
    }
    // Character overlap fallback for arbitrary Chinese/English queries
    const chars = Array.from(node.label);
    for (const ch of chars) {
      if (ch.trim() && q.includes(ch.toLowerCase())) hit += 0.45;
    }
    if (hit > 0) {
      for (let d = 0; d < 8; d++) {
        vec[d] += node.vec[d] * hit;
      }
      wxSum += node.x * hit;
      wySum += node.y * hit;
      matchedWeightSum += hit;
    }
  }

  // Deterministic hash nudge if no direct keyword hit, so any query still produces a real normalized vector
  if (matchedWeightSum === 0 && q.length > 0) {
    for (let i = 0; i < q.length; i++) {
      const code = q.charCodeAt(i);
      vec[code % 8] += 0.35;
    }
  }

  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0)) || 1;
  const normalized = vec.map((v) => Number((v / norm).toFixed(3)));

  const neighbors = EMBEDDING_CONCEPTS.map((node) => ({
    node,
    similarity: cosineSimilarity(normalized, node.vec),
  })).sort((a, b) => b.similarity - a.similarity);

  if (matchedWeightSum > 0) {
    projX = Math.max(8, Math.min(92, wxSum / matchedWeightSum));
    projY = Math.max(8, Math.min(92, wySum / matchedWeightSum));
  } else {
    // Weighted position from top-3 cosine neighbors
    const top3 = neighbors.slice(0, 3);
    const wSum = top3.reduce((s, item) => s + Math.max(0.05, item.similarity), 0) || 1;
    projX = top3.reduce((s, item) => s + item.node.x * Math.max(0.05, item.similarity), 0) / wSum;
    projY = top3.reduce((s, item) => s + item.node.y * Math.max(0.05, item.similarity), 0) / wSum;
  }

  return {
    vec: normalized,
    x: Number(projX.toFixed(1)),
    y: Number(projY.toFixed(1)),
    neighbors,
  };
}

export const RAG_SAMPLE_DOCUMENT =
  '【访谈笔记 U1 · 初二走读生】上周二放学前我把蓝色保温杯忘在教室窗台，第二天发现被塞在讲台纸箱最底下。那个纸箱堆满黑板擦灰太脏了，我不好意思伸手翻，最后花了 39 元重新买了一个。' +
  '【访谈笔记 U2 · 班委记录】每周五下午大扫除平均能清出 6 件没人认领的外套和水壶，贴手写纸条经常掉落，同学希望能在 5 秒内匿名登记并勾掉已领走。' +
  '【成本与规则】透明编号挂钩架材料费 48 元，由班费承担，只在周一到周五课间开放，不需要插电也不收集任何同学的手机号。';

export interface RagChunkItem {
  id: string;
  index: number;
  start: number;
  end: number;
  text: string;
  overlapPrefixLen: number;
  score: number;
  matchedTerms: string[];
  selected: boolean;
}

const RAG_STOP_CHARS = new Set([
  '的', '了', '吗', '呢', '吧', '啊', '呀', '为', '什', '么', '多', '少', '几', '有', '是', '在', '和', '与', '把', '被', '这', '那', '个', '些',
]);

function extractBigramsAndWords(text: string): string[] {
  const clean = text.toLowerCase().replace(/[^\u4e00-\u9fa5a-z0-9]+/g, ' ').trim();
  if (!clean) return [];
  const terms: string[] = [];
  for (const part of clean.split(/\s+/)) {
    if (!part) continue;
    if (/^[a-z0-9]+$/.test(part)) {
      terms.push(part);
    } else {
      const chars = Array.from(part).filter((c) => !RAG_STOP_CHARS.has(c));
      for (let i = 0; i < chars.length; i++) {
        terms.push(chars[i]);
        if (i < chars.length - 1) terms.push(chars[i] + chars[i + 1]);
      }
    }
  }
  return terms;
}

export function runSlidingWindowRag(
  doc: string,
  chunkSize: number,
  overlap: number,
  topK: number,
  query: string,
): {
  chunks: RagChunkItem[];
  topChunks: RagChunkItem[];
  maxScore: number;
  grounded: boolean;
  boundarySplitWarning: boolean;
} {
  const safeSize = Math.max(30, Math.min(180, chunkSize));
  const safeOverlap = Math.max(0, Math.min(safeSize - 15, overlap));
  const step = Math.max(15, safeSize - safeOverlap);

  const rawChunks: Array<{ start: number; end: number; text: string; overlapPrefixLen: number }> = [];
  let pos = 0;
  while (pos < doc.length) {
    const end = Math.min(doc.length, pos + safeSize);
    rawChunks.push({
      start: pos,
      end,
      text: doc.slice(pos, end),
      overlapPrefixLen: pos === 0 ? 0 : Math.min(safeOverlap, end - pos),
    });
    if (end >= doc.length) break;
    pos += step;
  }

  const effectiveQueryTerms = extractBigramsAndWords(query);

  // Compute IDF over chunks (real BM25-inspired weighting over content unigrams + bigrams)
  const docFreq = new Map<string, number>();
  const chunkTermSets = rawChunks.map((c) => {
    const set = new Set(extractBigramsAndWords(c.text));
    for (const t of set) docFreq.set(t, (docFreq.get(t) ?? 0) + 1);
    return set;
  });

  const N = rawChunks.length || 1;
  const scored: RagChunkItem[] = rawChunks.map((rc, idx) => {
    const tSet = chunkTermSets[idx];
    const matched: string[] = [];
    let score = 0;
    let maxPossible = 0;

    for (const qt of new Set(effectiveQueryTerms)) {
      const df = docFreq.get(qt) ?? 0;
      const idf = Math.log((N + 1) / (df + 0.5)) + 0.4;
      const weight = qt.length >= 2 ? idf * 1.5 : idf * 0.85;
      maxPossible += weight;
      if (tSet.has(qt)) {
        score += weight;
        matched.push(qt);
      }
    }
    const normalizedScore = maxPossible > 0 ? Math.min(0.99, Number((score / maxPossible).toFixed(3))) : 0;
    return {
      id: `chunk-${idx + 1}`,
      index: idx,
      start: rc.start,
      end: rc.end,
      text: rc.text,
      overlapPrefixLen: rc.overlapPrefixLen,
      score: normalizedScore,
      matchedTerms: matched.slice(0, 6),
      selected: false,
    };
  });

  const ranked = [...scored].sort((a, b) => b.score - a.score);
  const chosenIds = new Set(ranked.slice(0, Math.max(1, topK)).filter((c) => c.score >= 0.2).map((c) => c.id));
  const chunks = scored.map((c) => ({ ...c, selected: chosenIds.has(c.id) }));
  const topChunks = ranked.filter((c) => chosenIds.has(c.id));
  const maxScore = ranked[0]?.score ?? 0;
  const grounded = maxScore >= 0.22 && topChunks.length > 0;

  // Check if overlap == 0 and query spans across 2 adjacent chunks
  const boundarySplitWarning =
    safeOverlap === 0 &&
    topChunks.length >= 2 &&
    Math.abs(topChunks[0].index - topChunks[1].index) === 1;

  return { chunks, topChunks, maxScore, grounded, boundarySplitWarning };
}

// ==================== 6. Lab 4: Reasoning Stepper & Real Diffusion Denoiser ====================

export interface ReasoningStepItem {
  stepNo: number;
  thought: string;
  checkLabel: string;
  verified: boolean;
  tokensUsed: number;
}

export interface ReasoningCasePreset {
  id: string;
  title: string;
  question: string;
  fastGuess: string;
  fastWhyWrong: string;
  verifiedAnswer: string;
  steps: ReasoningStepItem[];
}

export const REASONING_CASES: ReasoningCasePreset[] = [
  {
    id: 'strawberry-r',
    title: '经典数数陷阱：strawberry 有几个 r？',
    question: '英文单词 "strawberry" 里一共有几个字母 r？',
    fastGuess: '2 个（快直觉直接看整词，漏掉末尾双 r！）',
    fastWhyWrong: '大模型把单词按子词块读入，不逐字母拆解时容易凭顺口印象少算 1 个。',
    verifiedAnswer: '3 个（第 3 位、第 8 位、第 9 位均为 r）',
    steps: [
      { stepNo: 1, thought: '把整个词拆成单字母序列：s-t-r-a-w-b-e-r-r-y（共 10 个字母）。', checkLabel: '完成逐字拆解', verified: true, tokensUsed: 18 },
      { stepNo: 2, thought: '检查前 5 位 [s, t, r, a, w] → 在第 3 位找到第 1 个 r。', checkLabel: '前半段计数 = 1', verified: true, tokensUsed: 22 },
      { stepNo: 3, thought: '检查后 5 位 [b, e, r, r, y] → 在第 8 位和第 9 位连续找到 2 个 r。', checkLabel: '后半段计数 = 2', verified: true, tokensUsed: 24 },
      { stepNo: 4, thought: '合并验算：1 + 2 = 3，再反查一次非 r 字母共 7 个，3 + 7 = 10 吻合。', checkLabel: '总和交叉校验通过', verified: true, tokensUsed: 26 },
    ],
  },
  {
    id: 'breakfast-profit',
    title: '算账陷阱：忘扣固定纸盒成本',
    question: '早餐盒单份成本 6.5 元、售价 10 元、卖出 20 份，另有固定包装纸盒费 18 元，净赚多少？',
    fastGuess: '70 元（快直觉漏减了 18 元固定支出！）',
    fastWhyWrong: '只算了单份差价乘数量，忽略了启动时的固定纸盒花费。',
    verifiedAnswer: '52 元（毛利 70 元 − 固定成本 18 元 = 52 元）',
    steps: [
      { stepNo: 1, thought: '先算单份变动毛利：10.0 − 6.5 = 3.5 元/份。', checkLabel: '单份毛利验算 = 3.5', verified: true, tokensUsed: 20 },
      { stepNo: 2, thought: '再算 20 份总毛利：3.5 × 20 = 70 元。', checkLabel: '20 份毛利 = 70', verified: true, tokensUsed: 18 },
      { stepNo: 3, thought: '检查题干中的隐蔽固定花费：包装纸盒固定费 18 元，不能漏扣。', checkLabel: '识别固定成本 18 元', verified: true, tokensUsed: 25 },
      { stepNo: 4, thought: '最终净利润：70 − 18 = 52 元；回本至少需卖出 ceil(18 / 3.5) = 6 份。', checkLabel: '净利润与回本线核对通过', verified: true, tokensUsed: 29 },
    ],
  },
  {
    id: 'version-compare',
    title: '语境陷阱：9.11 和 9.9 哪个大？',
    question: '数学小数里 9.11 和 9.9 哪个大？如果它们是软件版本号呢？',
    fastGuess: '9.11 比 9.9 大（把版本号习惯混进了小数比较！）',
    fastWhyWrong: '把两种不同规则混为一谈，没有先问清语境再拆位比较。',
    verifiedAnswer: '数学小数：9.9 > 9.11；软件版本号：v9.11 > v9.9',
    steps: [
      { stepNo: 1, thought: '先区分两种语境：数学十进制小数 vs 软件主次版本号。', checkLabel: '语境拆分完成', verified: true, tokensUsed: 21 },
      { stepNo: 2, thought: '数学小数对齐百分位：9.9 = 9.90，比较 9.90 与 9.11 → 9.9 更大。', checkLabel: '小数比较验算', verified: true, tokensUsed: 24 },
      { stepNo: 3, thought: '软件版本号按点号分段整数比较：次版本号 11 > 9 → v9.11 更新。', checkLabel: '版本号分段比较', verified: true, tokensUsed: 23 },
      { stepNo: 4, thought: '结论必须同时写清前提条件，避免给出似是而非的单一答案。', checkLabel: '前提边界核验通过', verified: true, tokensUsed: 20 },
    ],
  },
];

export type DiffusionPatternId = 'sunrise' | 'badge' | 'rocket';

export interface DiffusionPatternMeta {
  id: DiffusionPatternId;
  title: string;
  prompt: string;
  palette: Record<string, [number, number, number]>;
  grid: string[]; // 12x12 clean crisp pattern (144 pixels)
}

export const DIFFUSION_PATTERNS: DiffusionPatternMeta[] = [
  {
    id: 'sunrise',
    title: '日出与远山',
    prompt: '暖白晨空中升起的赤陶太阳与墨绿山脊',
    palette: {
      '.': [248, 244, 236], // warm sky
      S: [204, 78, 24],     // terracotta sun
      G: [235, 165, 58],    // sun glow
      M: [27, 127, 86],     // green mountain
      D: [24, 58, 48],      // deep ridge
    },
    grid: [
      '............',
      '....GGGG....',
      '...GSSSSG...',
      '...GSSSSG...',
      '....GGGG....',
      '.......M....',
      '..M...MMM...',
      '.MMM.MMMMM..',
      'MMMMMDMMMMM.',
      'DDDDDDDDDDDD',
      'DDDDDDDDDDDD',
      'DDDDDDDDDDDD',
    ],
  },
  {
    id: 'badge',
    title: '实证笑脸徽章',
    prompt: '暖金圆徽章与微笑图标',
    palette: {
      '.': [247, 243, 235],
      Y: [232, 163, 23],
      B: [200, 75, 21],
      K: [24, 24, 27],
      W: [255, 255, 255],
    },
    grid: [
      '....BBBB....',
      '..BBYYYYBB..',
      '.BYYYYYYYYB.',
      '.BYYKYYKYYB.',
      'BYYYKYYKYYYB',
      'BYYYYYYYYYYB',
      'BYYKYYYYKYYB',
      'BYYYKKKKYYYB',
      '.BYYYYYYYYB.',
      '.BYYYYYYYYB.',
      '..BBYYYYBB..',
      '....BBBB....',
    ],
  },
  {
    id: 'rocket',
    title: '探索小火箭',
    prompt: '向星际发射的红白探索火箭',
    palette: {
      '.': [30, 34, 48],   // slate night sky
      '*': [244, 224, 155],// stars
      R: [200, 75, 21],    // rocket nose & fins
      W: [248, 246, 240],  // fuselage
      C: [79, 195, 181],   // porthole
      F: [240, 173, 46],   // flame
    },
    grid: [
      '.*...RR....*',
      '....RRRR....',
      '....WWWW....',
      '...WWCCWW...',
      '...WWCCWW...',
      '..*WWWWWW...',
      '...WWWWWW..*',
      '..RWWWWWWR..',
      '.RRWWWWWWWR.',
      '..*..FF.....',
      '....FFFF....',
      '.....FF...*.',
    ],
  },
];

// Deterministic pseudo-Gaussian noise field per pixel index (Box-Muller from LCG)
function pixelGaussianNoise(seed: number): [number, number, number] {
  const nextRand = (s: number) => {
    const x = Math.imul(s, 1664525) + 1013904223;
    return [x, ((x >>> 0) % 100000) / 100000] as const;
  };
  let cur = seed + 918273;
  const vals: number[] = [];
  for (let c = 0; c < 3; c++) {
    const [s1, u1Raw] = nextRand(cur);
    const [s2, u2] = nextRand(s1);
    cur = s2;
    const u1 = Math.max(1e-4, u1Raw);
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    vals.push(Math.max(-2.2, Math.min(2.2, z)));
  }
  return [vals[0], vals[1], vals[2]];
}

export interface DiffusionStepOutput {
  step: number;
  maxSteps: number;
  alphaBar: number;
  signalWeight: number;
  noiseWeight: number;
  snrDb: number;
  pixels: string[]; // 144 rgb() strings
  noisePreview: string[]; // 144 rgb() strings for noise field visualization
}

/**
 * 真实 DDPM 余弦调度公式：x_t = sqrt(alpha_bar_t) * x_0 + sqrt(1 - alpha_bar_t) * eps
 * progressStep = 0 表示纯雪花噪点，progressStep = maxSteps (20) 表示完全去噪清晰
 */
export function computeDiffusionStep(
  patternId: DiffusionPatternId,
  progressStep: number,
  maxSteps = 20,
): DiffusionStepOutput {
  const pattern = DIFFUSION_PATTERNS.find((p) => p.id === patternId) ?? DIFFUSION_PATTERNS[0];
  const clampedStep = Math.max(0, Math.min(maxSteps, progressStep));
  const noiseStep = maxSteps - clampedStep; // maxSteps = pure noise, 0 = clean
  const tNorm = noiseStep / maxSteps; // 1 = pure noise, 0 = clean

  // Cosine noise schedule (Nichol & Dhariwal 2021)
  const s = 0.008;
  const f = (u: number) => Math.pow(Math.cos(((u + s) / (1 + s)) * (Math.PI / 2)), 2);
  const alphaBar = noiseStep === 0 ? 1 : Math.max(0.015, Math.min(0.999, f(tNorm) / f(0)));
  const signalWeight = Math.sqrt(alphaBar);
  const noiseWeight = Math.sqrt(Math.max(0, 1 - alphaBar));
  const snrLinear = alphaBar / Math.max(1e-4, 1 - alphaBar);
  const snrDb = noiseStep === 0 ? 40.0 : Number((10 * Math.log10(snrLinear)).toFixed(1));

  const pixels: string[] = [];
  const noisePreview: string[] = [];
  const patternSeed = patternId === 'sunrise' ? 101 : patternId === 'badge' ? 202 : 303;

  let idx = 0;
  for (let r = 0; r < pattern.grid.length; r++) {
    const row = pattern.grid[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      const baseRgb = pattern.palette[ch] ?? [240, 240, 240];
      const [nr, ng, nb] = pixelGaussianNoise(patternSeed * 1000 + idx * 17);

      // Normalize RGB to [-1, 1], apply real DDPM equation, map back to [0, 255]
      const mixChannel = (orig: number, eps: number) => {
        const x0 = orig / 127.5 - 1;
        const xt = signalWeight * x0 + noiseWeight * (eps * 0.72);
        return Math.round(Math.max(0, Math.min(255, (xt + 1) * 127.5)));
      };

      const cr = mixChannel(baseRgb[0], nr);
      const cg = mixChannel(baseRgb[1], ng);
      const cb = mixChannel(baseRgb[2], nb);
      pixels.push(`rgb(${cr}, ${cg}, ${cb})`);

      const nVis = (eps: number) => Math.round(Math.max(0, Math.min(255, 128 + eps * 55 * Math.max(0.15, noiseWeight))));
      noisePreview.push(`rgb(${nVis(nr)}, ${nVis(ng)}, ${nVis(nb)})`);
      idx++;
    }
  }

  return {
    step: clampedStep,
    maxSteps,
    alphaBar: Number(alphaBar.toFixed(3)),
    signalWeight: Number(signalWeight.toFixed(3)),
    noiseWeight: Number(noiseWeight.toFixed(3)),
    snrDb,
    pixels,
    noisePreview,
  };
}
