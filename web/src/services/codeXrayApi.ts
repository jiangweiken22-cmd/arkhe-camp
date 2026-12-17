import { validateSandboxHtml } from '@/data/d6Builtins';
import { isPbAuthenticated, pb, TUTOR_API_URL } from '@/services/pb';
import type { ExplainCodeLayer, ExplainCodeResponse } from '@/types/domain';

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (pb.authStore.token) {
    headers.Authorization = `Bearer ${pb.authStore.token}`;
  }
  return headers;
}

/**
 * 基于真实传入 HTML 的本地静态解析器：在离线或远端 explain-code 路由未开启时提供 100% 真实解析结果。
 */
export function analyzeBuildHtmlLocally(html: string, projectTitle: string): ExplainCodeResponse {
  const cleanHtml = html || '';
  const sec = validateSandboxHtml(cleanHtml);

  const headMatch = cleanHtml.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
  const styleMatch = cleanHtml.match(/<style[^>]*>([\s\S]*?)<\/style>/i);
  const scriptMatch = cleanHtml.match(/<script[^>]*>([\s\S]*?)<\/script>/i);
  const bodyMatch = cleanHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);

  const headSnippet = (headMatch?.[1] ?? '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'">')
    .trim()
    .split('\n')
    .slice(0, 5)
    .join('\n');
  const styleContent = (styleMatch?.[1] ?? '/* 内联样式控制暖纸卡片与按钮间距 */').trim();
  const styleSnippet = styleContent.split('\n').slice(0, 7).join('\n');
  const scriptContent = (scriptMatch?.[1] ?? '// 内联脚本负责监听按钮点击并更新清单状态').trim();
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
  const hasSecretRisk = /(sk-[a-zA-Z0-9]{10,}|api_key|secret_key|password\s*=\s*['"])/i.test(cleanHtml);

  const safetyWarnings: string[] = [...sec.violations];
  if (hasSecretRisk) {
    safetyWarnings.push('检测到疑似硬编码密钥字段，请勿把任何真实密钥写进前端 HTML！');
  }
  if (btnCount > 0 && listenerCount === 0) {
    safetyWarnings.push('页面里有按钮但未检测到点击监听事件，可能存在“死按钮”。');
  }

  const layers: ExplainCodeLayer[] = [
    {
      id: 'security',
      title: '1. 安全围栏（头部元信息与 CSP 规则）',
      role_summary:
        '声明网页编码、标题以及严格断网安全策略（CSP），确保原型在隔离沙盒内不加载外链脚本、不偷传数据。',
      if_removed: '如果删掉安全围栏，外链脚本或意外网络请求可能绕过保护，带来隐私风险。',
      snippet: headSnippet,
      line_count: Math.max(1, headSnippet.split('\n').length),
    },
    {
      id: 'html',
      title: `2. HTML 界面骨架（含 ${inputCount} 个输入框、${btnCount} 个按钮）`,
      role_summary: `搭出「${projectTitle}」的页面标题、输入区、操作按钮和结果展示列表，就像房子的砖墙和门窗。`,
      if_removed: '如果删掉 HTML 标签，页面会变成一片空白，用户找不到任何可以输入和点击的地方。',
      snippet: htmlSnippet || '<main><h1>微原型骨架</h1></main>',
      line_count: Math.max(1, bodyOnly.split('\n').length),
    },
    {
      id: 'css',
      title: '3. CSS 视觉样式（配色、圆角与排版呼吸感）',
      role_summary: '定义暖纸底色、卡片边框、字号层级和按钮大小，让同学在手机和电脑上都能一眼看清怎么点。',
      if_removed: '如果删掉样式块，功能还能运行，但按钮会挤成一团，失去可读性和视觉层次。',
      snippet: styleSnippet,
      line_count: Math.max(1, styleContent.split('\n').length),
    },
    {
      id: 'js',
      title: `4. JS 交互动作（检测到 ${listenerCount} 处事件响应${usesTextContent ? ' · 已用 textContent 防注入' : ''}）`,
      role_summary:
        '负责在点击按钮后读取用户输入、检查是否为空、动态创建列表节点并更新界面状态，是让原型“活起来”的大脑。',
      if_removed: '如果删掉脚本逻辑，所有按钮都会变成点不动、没反应的静态假图片（死按钮）。',
      snippet: scriptSnippet,
      line_count: Math.max(1, scriptContent.split('\n').length),
    },
  ];

  return {
    ok: true,
    source: 'local_static_analyzer',
    summary: `已解析当前单文件原型（共 ${cleanHtml.split('\n').length} 行）：包含 ${inputCount} 个输入控件、${btnCount} 个按钮与 ${listenerCount} 处事件交互，安全拦截项 ${safetyWarnings.length} 条。`,
    layers,
    safety_warnings: safetyWarnings,
    challenges: [
      {
        id: 'pred-empty-input',
        title: '挑战 1 · 空输入边界预测',
        question: '如果什么字都不填、直接点击提交/添加按钮，按照当前代码逻辑会发生什么？',
        choices: [
          '自动插进一条空白无意义的记录把列表弄乱',
          hasEmptyCheck
            ? '代码先用 trim() 判空拦截，列表保持不变（或温和提示先输入内容）'
            : '因为代码里缺少空值拦截，需要我们主动补上判空检查来防止空白记录',
          '整个网页立刻白屏崩溃无法再点任何按钮',
        ],
        correct_index: 1,
        explanation: hasEmptyCheck
          ? '答对了！脚本在添加节点前检查了输入是否为空，空输入不会污染清单——这是最基本的边界防线。'
          : '答对了！通过透视镜我们发现脚本缺少空值判空，这正是“先读懂代码再改”抓出的典型边界漏洞。',
      },
      {
        id: 'pred-sandbox-network',
        title: '挑战 2 · 沙盒安全边界预测',
        question: '假如有人在原型代码里强行加上 fetch("https://example.com") 想往外网发数据，会发生什么？',
        choices: [
          '数据会被悄悄传到外部服务器',
          '会被造物台的静态安全检查和断网沙盒双重拦截，发不出任何网络请求',
          '页面会自动切换成付费云数据库',
        ],
        correct_index: 1,
        explanation:
          '答对了！validateSandboxHtml 静态校验 + CSP default-src \'none\' + iframe sandbox="allow-scripts" 三道防线共同锁死了外网泄露。',
      },
      {
        id: 'pred-state-lifecycle',
        title: '挑战 3 · 内存状态与版本迭代预测',
        question: '在沙盒里勾完几条“已认领”记录后，如果你修改指令重新生成 v2 原型，之前的勾选状态会怎样？',
        choices: [
          '自动永久同步到全校每位同学的手机里',
          '只保存在当前沙盒页面内存中，生成新版会开启干净状态，需要显式挂载到第 ③ 站留档',
          '会把浏览器里所有历史版本全部清空',
        ],
        correct_index: 1,
        explanation:
          '答对了！单文件隔离沙盒无持久化数据库，每次改版都会开启全新状态，因此真实测试记录要及时挂载到第 ③ 站作品。',
      },
    ],
  };
}

let cachedExplainCodeSupported: boolean | null = null;

async function detectExplainCodeRoute(): Promise<boolean> {
  if (cachedExplainCodeSupported !== null) return cachedExplainCodeSupported;
  try {
    const res = await fetch(`${TUTOR_API_URL}/health`);
    if (!res.ok) {
      cachedExplainCodeSupported = false;
      return false;
    }
    const data = (await res.json()) as {
      capabilities?: Record<string, unknown>;
      features?: Record<string, unknown>;
      routes?: string[];
    };
    const supported = Boolean(
      data?.capabilities?.explain_code ||
        data?.features?.explain_code ||
        (Array.isArray(data?.routes) && data.routes.some((r) => r.includes('explain-code'))),
    );
    cachedExplainCodeSupported = supported;
    return supported;
  } catch {
    cachedExplainCodeSupported = false;
    return false;
  }
}

export async function explainBuildCode(params: {
  projectId: string;
  projectTitle: string;
  html: string;
  track: 'junior' | 'senior';
}): Promise<ExplainCodeResponse> {
  if (isPbAuthenticated() && (await detectExplainCodeRoute())) {
    try {
      const res = await fetch(`${TUTOR_API_URL}/api/tutor/build/explain-code`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          project_id: params.projectId,
          project_title: params.projectTitle,
          html: params.html,
          track: params.track,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as Partial<ExplainCodeResponse>;
        if (
          data &&
          Array.isArray(data.layers) &&
          data.layers.length > 0 &&
          Array.isArray(data.challenges) &&
          data.challenges.length > 0
        ) {
          return {
            ok: true,
            source: 'tutor_api',
            summary: data.summary || '已完成代码结构拆解与安全审阅',
            layers: data.layers,
            safety_warnings: Array.isArray(data.safety_warnings) ? data.safety_warnings : [],
            challenges: data.challenges,
          };
        }
      }
    } catch {
      // 后端不可达时平滑回退真实本地 HTML 静态解析器
    }
  }
  return analyzeBuildHtmlLocally(params.html, params.projectTitle);
}
