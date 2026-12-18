import { validateSandboxHtml } from '@/data/d6Builtins';
import { getCurrentAudienceMode, getCurrentLocale, type Locale } from '@/i18n';
import { pb, TUTOR_API_URL } from '@/services/pb';
import { normalizeRetrievedAnchors } from '@/services/tutorApi';
import type {
  ExplainCodeChallenge,
  ExplainCodeLayer,
  ExplainCodeResponse,
} from '@/types/domain';

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Arkhe-Locale': getCurrentLocale(),
  };
  if (pb.authStore.token) {
    headers.Authorization = `Bearer ${pb.authStore.token}`;
  }
  return headers;
}

/**
 * 基于真实传入 HTML 的本地静态解析器：在离线或远端 explain-code 不可达时提供确定性解析结果。
 */
export function analyzeBuildHtmlLocally(
  html: string,
  projectTitle: string,
  locale: Locale = getCurrentLocale(),
): ExplainCodeResponse {
  const isEn = locale === 'en-US';
  const cleanHtml = html || '';
  const sec = validateSandboxHtml(cleanHtml);

  const headMatch = cleanHtml.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
  const styleMatch = cleanHtml.match(/<style[^>]*>([\s\S]*?)<\/style>/i);
  const scriptMatch = cleanHtml.match(/<script[^>]*>([\s\S]*?)<\/script>/i);
  const bodyMatch = cleanHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);

  const headSnippet = (
    headMatch?.[1] ??
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'">'
  )
    .trim()
    .split('\n')
    .slice(0, 5)
    .join('\n');
  const styleContent = (
    styleMatch?.[1] ??
    (isEn ? '/* Inline CSS controls layout cards & typography */' : '/* 内联样式控制暖纸卡片与按钮间距 */')
  ).trim();
  const styleSnippet = styleContent.split('\n').slice(0, 7).join('\n');
  const scriptContent = (
    scriptMatch?.[1] ??
    (isEn ? '// Inline JS listens for button clicks & updates state' : '// 内联脚本负责监听按钮点击并更新清单状态')
  ).trim();
  const scriptSnippet = scriptContent.split('\n').slice(0, 9).join('\n');
  const bodyOnly = (bodyMatch?.[1] ?? cleanHtml)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .trim();
  const htmlSnippet = bodyOnly.split('\n').slice(0, 8).join('\n');

  const btnCount = (cleanHtml.match(/<button\b/gi) ?? []).length;
  const inputCount = (cleanHtml.match(/<input\b|<textarea\b/gi) ?? []).length;
  const listenerCount = (scriptContent.match(/addEventListener|onclick/gi) ?? []).length;
  const usesTextContent = /textContent/i.test(scriptContent);
  const hasEmptyCheck = /!\s*val|trim\(\)|length\s*===?\s*0|if\s*\(!/i.test(scriptContent);
  const hasSecretRisk =
    /(sk-[a-zA-Z0-9_-]{8,}|api[_-]?key\s*[:=]\s*['"]|secret[_-]?key\s*[:=]\s*['"]|password\s*[:=]\s*['"]|AIza[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,})/i.test(
      cleanHtml,
    );

  const safetyWarnings: string[] = [...sec.violations];
  if (hasSecretRisk) {
    safetyWarnings.push(
      isEn
        ? 'Security Warning: Suspected hardcoded API key or password detected in client HTML. Never embed secrets in frontend code!'
        : '检测到疑似硬编码密钥或明文密码字段，请勿把任何真实密钥写进前端 HTML！',
    );
  }
  if (btnCount > 0 && listenerCount === 0) {
    safetyWarnings.push(
      isEn
        ? 'Dead-button risk: <button> found without click listener (onclick / addEventListener).'
        : '页面里有按钮但未检测到点击监听事件，可能存在“死按钮”。',
    );
  }

  const layers: ExplainCodeLayer[] = [
    {
      id: 'security',
      title: isEn
        ? '1. Security Fence (Head Metadata & CSP)'
        : '1. 安全围栏（头部元信息与 CSP 规则）',
      role_summary: isEn
        ? 'Declares charset, title, and strict offline Content-Security-Policy so the sandbox blocks external scripts and data leaks.'
        : '声明网页编码、标题以及严格断网安全策略（CSP），确保原型在隔离沙盒内不加载外链脚本、不偷传数据。',
      if_removed: isEn
        ? 'Removing the security fence exposes the prototype to unintended external requests or script injection.'
        : '如果删掉安全围栏，外链脚本或意外网络请求可能绕过保护，带来隐私风险。',
      snippet: headSnippet,
      line_count: Math.max(1, headSnippet.split('\n').length),
    },
    {
      id: 'html',
      title: isEn
        ? `2. HTML Structure (${inputCount} input(s), ${btnCount} button(s))`
        : `2. HTML 界面骨架（含 ${inputCount} 个输入框、${btnCount} 个按钮）`,
      role_summary: isEn
        ? `Builds the visible skeleton of "${projectTitle}": headings, input controls, action buttons, and output list.`
        : `搭出「${projectTitle}」的页面标题、输入区、操作按钮和结果展示列表，就像房子的砖墙和门窗。`,
      if_removed: isEn
        ? 'Without HTML elements, the page becomes completely blank with nothing to read or click.'
        : '如果删掉 HTML 标签，页面会变成一片空白，用户找不到任何可以输入和点击的地方。',
      snippet: htmlSnippet || '<main><h1>Prototype Skeleton</h1></main>',
      line_count: Math.max(1, bodyOnly.split('\n').length),
    },
    {
      id: 'css',
      title: isEn
        ? '3. CSS Visual Styling (Palette, Spacing & Hierarchy)'
        : '3. CSS 视觉样式（配色、圆角与排版呼吸感）',
      role_summary: isEn
        ? 'Defines surface tones, borders, typography scale, and button hit targets for clear mobile and desktop legibility.'
        : '定义暖纸底色、卡片边框、字号层级和按钮大小，让用户在手机和电脑上都能一眼看清怎么点。',
      if_removed: isEn
        ? 'Logic still runs, but controls collapse into unstyled browser defaults with poor readability.'
        : '如果删掉样式块，功能还能运行，但按钮会挤成一团，失去可读性和视觉层次。',
      snippet: styleSnippet,
      line_count: Math.max(1, styleContent.split('\n').length),
    },
    {
      id: 'js',
      title: isEn
        ? `4. JS Interactive Logic (${listenerCount} listener(s)${usesTextContent ? ' · textContent XSS-safe' : ''})`
        : `4. JS 交互动作（检测到 ${listenerCount} 处事件响应${usesTextContent ? ' · 已用 textContent 防注入' : ''}）`,
      role_summary: isEn
        ? 'Reads user input on click, validates edge cases, updates in-memory state, and refreshes DOM nodes.'
        : '负责在点击按钮后读取用户输入、检查是否为空、动态创建列表节点并更新界面状态，是让原型“活起来”的大脑。',
      if_removed: isEn
        ? 'All buttons turn into inert static decorations that do nothing when clicked.'
        : '如果删掉脚本逻辑，所有按钮都会变成点不动、没反应的静态假图片（死按钮）。',
      snippet: scriptSnippet,
      line_count: Math.max(1, scriptContent.split('\n').length),
    },
  ];

  return {
    ok: true,
    source: 'local_static_analyzer',
    summary: isEn
      ? `Analyzed single-file prototype (${cleanHtml.split('\n').length} lines): ${inputCount} input(s), ${btnCount} button(s), ${listenerCount} event handler(s), ${safetyWarnings.length} security warning(s).`
      : `已解析当前单文件原型（共 ${cleanHtml.split('\n').length} 行）：包含 ${inputCount} 个输入控件、${btnCount} 个按钮与 ${listenerCount} 处事件交互，安全拦截项 ${safetyWarnings.length} 条。`,
    layers,
    safety_warnings: safetyWarnings,
    challenges: [
      {
        id: 'pred-empty-input',
        title: isEn ? 'Challenge 1 · Empty Input Edge Case' : '挑战 1 · 空输入边界预测',
        question: isEn
          ? 'What happens if a user leaves the input empty and clicks the primary action button?'
          : '如果什么字都不填、直接点击提交/添加按钮，按照当前代码逻辑会发生什么？',
        choices: isEn
          ? [
              'An empty blank item gets inserted and pollutes the list',
              hasEmptyCheck
                ? 'trim() guards against empty input, leaving the list untouched'
                : 'No empty guard is present yet—we should add one to prevent blank rows',
              'The entire browser tab crashes into a blank white screen',
            ]
          : [
              '自动插进一条空白无意义的记录把列表弄乱',
              hasEmptyCheck
                ? '代码先用 trim() 判空拦截，列表保持不变（或温和提示先输入内容）'
                : '因为代码里缺少空值拦截，需要我们主动补上判空检查来防止空白记录',
              '整个网页立刻白屏崩溃无法再点任何按钮',
            ],
        correct_index: 1,
        explanation: isEn
          ? hasEmptyCheck
            ? 'Correct! The handler checks trimmed input before mutating state, blocking blank entries.'
            : 'Correct! Inspecting the code caught a missing empty-input check before shipping.'
          : hasEmptyCheck
            ? '答对了！脚本在添加节点前检查了输入是否为空，空输入不会污染清单——这是最基本的边界防线。'
            : '答对了！通过透视镜我们发现脚本缺少空值判空，这正是“先读懂代码再改”抓出的典型边界漏洞。',
      },
      {
        id: 'pred-sandbox-network',
        title: isEn ? 'Challenge 2 · Sandbox Network Fence' : '挑战 2 · 沙盒安全边界预测',
        question: isEn
          ? 'What happens if someone inserts fetch("https://example.com") into the prototype script?'
          : '假如有人在原型代码里强行加上 fetch("https://example.com") 想往外网发数据，会发生什么？',
        choices: isEn
          ? [
              'Data is silently uploaded to the external server',
              'Blocked by static HTML validation, CSP default-src none, and sandboxed iframe',
              'The browser automatically provisions a cloud database',
            ]
          : [
              '数据会被悄悄传到外部服务器',
              '会被造物台的静态安全检查和断网沙盒双重拦截，发不出任何网络请求',
              '页面会自动切换成付费云数据库',
            ],
        correct_index: 1,
        explanation: isEn
          ? 'Correct! Static HTML checks + CSP + sandbox="allow-scripts" lock down outbound network calls.'
          : '答对了！validateSandboxHtml 静态校验 + CSP default-src \'none\' + iframe sandbox="allow-scripts" 三道防线共同锁死了外网泄露。',
      },
      {
        id: 'pred-state-lifecycle',
        title: isEn ? 'Challenge 3 · State & Versioning' : '挑战 3 · 内存状态与版本迭代预测',
        question: isEn
          ? 'After toggling items in the sandbox preview, what happens when you generate version v2?'
          : '在沙盒里勾完几条记录后，如果你修改指令重新生成 v2 原型，之前的勾选状态会怎样？',
        choices: isEn
          ? [
              'Automatically synced across every user device globally',
              'Lives only in sandbox memory; v2 starts fresh unless mounted to Station 3',
              'Deletes all earlier build versions permanently',
            ]
          : [
              '自动永久同步到所有人的手机里',
              '只保存在当前沙盒页面内存中，生成新版会开启干净状态，需要显式挂载到第 ③ 站留档',
              '会把浏览器里所有历史版本全部清空',
            ],
        correct_index: 1,
        explanation: isEn
          ? 'Correct! Each single-file sandbox starts with clean in-memory state; mount key milestones to Station 3.'
          : '答对了！单文件隔离沙盒无持久化数据库，每次改版都会开启全新状态，因此真实测试记录要及时挂载到第 ③ 站作品。',
      },
    ],
  };
}

let cachedExplainCodeSupported: boolean | null = null;

export function resetExplainCodeCapabilityCache(): void {
  cachedExplainCodeSupported = null;
}

async function detectExplainCodeRoute(): Promise<boolean> {
  if (cachedExplainCodeSupported !== null) return cachedExplainCodeSupported;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`${TUTOR_API_URL}/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) {
      cachedExplainCodeSupported = false;
      return false;
    }
    const data = (await res.json()) as {
      capabilities?: Record<string, unknown>;
      features?: Record<string, unknown>;
      routes?: string[];
    };
    // 明确声明为 false 时才判定不支持；若为 true 或未在 capabilities 显式关闭，均尝试真实调用 /api/tutor/build/explain-code
    if (data?.capabilities && data.capabilities.explain_code === false) {
      cachedExplainCodeSupported = false;
      return false;
    }
    cachedExplainCodeSupported = true;
    return true;
  } catch {
    cachedExplainCodeSupported = false;
    return false;
  }
}

interface RawBackendExplainPayload {
  summary?: string;
  layers?: ExplainCodeLayer[];
  architecture_layers?: {
    html_skeleton?: string;
    css_style?: string;
    js_behavior?: string;
  };
  key_blocks?: Array<{
    id?: string;
    line_hint?: string;
    label?: string;
    snippet?: string;
    plain_explanation?: string;
  }>;
  challenges?: ExplainCodeChallenge[];
  prediction_challenge?: {
    id?: string;
    title?: string;
    question?: string;
    target_variable?: string;
    options?: string[];
    choices?: string[];
    correct_index?: number;
    explanation?: string;
    verify_tip?: string;
  };
  security_warnings?: string[];
  safety_warnings?: string[];
  retrieved_anchors?: unknown[];
  ghostwrite_refused?: boolean;
  socratic_questions?: string[];
}

export function normalizeExplainCodeResponse(
  raw: RawBackendExplainPayload,
  html: string,
  projectTitle: string,
  locale: Locale = getCurrentLocale(),
): ExplainCodeResponse | null {
  const isEn = locale === 'en-US';
  const fallback = analyzeBuildHtmlLocally(html, projectTitle, locale);

  // 1. Layers: support both `layers[]` and backend `architecture_layers` + `key_blocks[]`
  let layers: ExplainCodeLayer[] = [];
  if (Array.isArray(raw.layers) && raw.layers.length > 0) {
    layers = raw.layers;
  } else if (raw.architecture_layers || (Array.isArray(raw.key_blocks) && raw.key_blocks.length > 0)) {
    const arch = raw.architecture_layers;
    const blocks = Array.isArray(raw.key_blocks) ? raw.key_blocks : [];
    const htmlBlock = blocks[0];
    const cssBlock = blocks.find((b) => /css|样式|衣服/i.test(`${b.label || ''}${b.snippet || ''}`)) ?? blocks[2];
    const jsBlock = blocks.find((b) => /js|脚本|变量|事件|动作|抽屉/i.test(`${b.label || ''}${b.snippet || ''}`)) ?? blocks[3] ?? blocks[1];

    layers = [
      fallback.layers[0], // security fence layer
      {
        id: 'html',
        title: htmlBlock?.label
          ? `2. HTML · ${htmlBlock.label}${htmlBlock.line_hint ? ` (${htmlBlock.line_hint})` : ''}`
          : fallback.layers[1].title,
        role_summary: arch?.html_skeleton || htmlBlock?.plain_explanation || fallback.layers[1].role_summary,
        if_removed: fallback.layers[1].if_removed,
        snippet: htmlBlock?.snippet || fallback.layers[1].snippet,
        line_count: Math.max(1, (htmlBlock?.snippet || fallback.layers[1].snippet).split('\n').length),
        line_hint: htmlBlock?.line_hint,
      },
      {
        id: 'css',
        title: cssBlock?.label
          ? `3. CSS · ${cssBlock.label}${cssBlock.line_hint ? ` (${cssBlock.line_hint})` : ''}`
          : fallback.layers[2].title,
        role_summary: arch?.css_style || cssBlock?.plain_explanation || fallback.layers[2].role_summary,
        if_removed: fallback.layers[2].if_removed,
        snippet: cssBlock?.snippet || fallback.layers[2].snippet,
        line_count: Math.max(1, (cssBlock?.snippet || fallback.layers[2].snippet).split('\n').length),
        line_hint: cssBlock?.line_hint,
      },
      {
        id: 'js',
        title: jsBlock?.label
          ? `4. JS · ${jsBlock.label}${jsBlock.line_hint ? ` (${jsBlock.line_hint})` : ''}`
          : fallback.layers[3].title,
        role_summary: arch?.js_behavior || jsBlock?.plain_explanation || fallback.layers[3].role_summary,
        if_removed: fallback.layers[3].if_removed,
        snippet: jsBlock?.snippet || fallback.layers[3].snippet,
        line_count: Math.max(1, (jsBlock?.snippet || fallback.layers[3].snippet).split('\n').length),
        line_hint: jsBlock?.line_hint,
      },
    ];
  }

  // 2. Challenges: support both `challenges[]` and backend singular `prediction_challenge`
  const challenges: ExplainCodeChallenge[] = [];
  if (raw.prediction_challenge && typeof raw.prediction_challenge.question === 'string') {
    const pc = raw.prediction_challenge;
    const rawOpts = Array.isArray(pc.options)
      ? pc.options
      : Array.isArray(pc.choices)
        ? pc.choices
        : [];
    if (rawOpts.length >= 3) {
      const idx = pc.correct_index === 0 || pc.correct_index === 1 || pc.correct_index === 2 ? pc.correct_index : 0;
      challenges.push({
        id: pc.id || `pred-var-${(pc.target_variable || 'live').replace(/[^a-zA-Z0-9_-]/g, '')}`,
        title:
          pc.title ||
          (isEn
            ? `Dynamic Variable Challenge · ${pc.target_variable || 'State'}`
            : `动态改变量挑战 · ${pc.target_variable || '核心状态'}`),
        question: pc.question || '',
        choices: [String(rawOpts[0]), String(rawOpts[1]), String(rawOpts[2])],
        correct_index: idx,
        explanation: pc.explanation || '',
        target_variable: pc.target_variable,
        verify_tip: pc.verify_tip,
      });
    }
  }
  if (Array.isArray(raw.challenges) && raw.challenges.length > 0) {
    for (const c of raw.challenges) {
      if (c && typeof c.question === 'string' && Array.isArray(c.choices) && c.choices.length >= 3) {
        challenges.push(c);
      }
    }
  }
  if (challenges.length === 1) {
    // 补齐 2 道本地安全/生命周期题，组成完整 3 题挑战组（后端动态改变量题始终排第一）
    challenges.push(fallback.challenges[1], fallback.challenges[2]);
  }

  if (layers.length === 0 || challenges.length === 0) {
    return null;
  }

  // 3. Warnings: merge both `security_warnings` and `safety_warnings`
  const warnings = Array.from(
    new Set([
      ...(Array.isArray(raw.security_warnings) ? raw.security_warnings : []),
      ...(Array.isArray(raw.safety_warnings) ? raw.safety_warnings : []),
    ].filter((w): w is string => typeof w === 'string' && w.trim().length > 0)),
  );

  // 4. Retrieved anchors
  const retrievedAnchors = normalizeRetrievedAnchors(raw.retrieved_anchors);

  return {
    ok: true,
    source: 'tutor_api',
    summary: raw.summary || fallback.summary,
    layers,
    safety_warnings: warnings,
    challenges,
    retrieved_anchors: retrievedAnchors,
    ghostwrite_refused: Boolean(raw.ghostwrite_refused),
    socratic_questions: Array.isArray(raw.socratic_questions) ? raw.socratic_questions : undefined,
  };
}

export async function explainBuildCode(params: {
  projectId: string;
  projectTitle: string;
  html: string;
  track: 'junior' | 'senior';
  focusHint?: string;
}): Promise<ExplainCodeResponse> {
  const locale = getCurrentLocale();
  const audienceMode = getCurrentAudienceMode();
  if (await detectExplainCodeRoute()) {
    try {
      const res = await fetch(`${TUTOR_API_URL}/api/tutor/build/explain-code`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          project_id: params.projectId,
          project_title: params.projectTitle,
          html: params.html,
          track: params.track,
          focus_hint: params.focusHint,
          locale,
          audience_mode: audienceMode,
        }),
      });
      if (res.ok) {
        const raw = (await res.json()) as RawBackendExplainPayload;
        const normalized = normalizeExplainCodeResponse(raw, params.html, params.projectTitle, locale);
        if (normalized) {
          return normalized;
        }
      }
    } catch {
      // 后端不可达时平滑回退真实本地 HTML 静态解析器
    }
  }
  return analyzeBuildHtmlLocally(params.html, params.projectTitle, locale);
}
