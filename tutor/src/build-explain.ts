import {
  validateBuildHtml,
  type BuildExplainCodeBlock,
  type BuildExplainCodeChallenge,
  type BuildExplainCodeRequest,
  type BuildExplainCodeResponse,
  type Track,
} from "../../contracts/tutor-api.js";
import { TutorHttpError } from "./engine.js";
import {
  getDefaultKnowledgeRetriever,
  sanitizeForJunior,
  type KnowledgeRetriever,
} from "./knowledge-retriever.js";
import type { LlmGateway } from "./llm.js";

const GHOSTWRITE_HINT_RE =
  /(直接替我写|帮我写完|替我写完|帮我重做全部|重做全部代码|给我完整代码|直接生成完整|帮我把整个项目|帮我写整个|交作业.*写完|写完.*交作业|全写好给我|直接写好整个|替我完成整个|不用讲原理.*直接写|别解释.*帮我写)/i;

const SECRET_SCANS: ReadonlyArray<{ re: RegExp; label: string }> = [
  { re: /\bsk-[A-Za-z0-9_-]{8,}\b/, label: "疑似 OpenAI/模型 API 密钥（sk-...）" },
  {
    re: /\b(?:api[_-]?key|apikey)\s*[:=]\s*["'`][^"'`\s]{4,}["'`]/i,
    label: "疑似硬编码 api_key",
  },
  {
    re: /\b(?:secret[_-]?key|access[_-]?token|private[_-]?key|auth[_-]?token)\s*[:=]\s*["'`][^"'`\s]{4,}["'`]/i,
    label: "疑似硬编码访问令牌/密钥",
  },
  {
    re: /\b(?:password|passwd|pwd)\s*[:=]\s*["'`][^"'`\s]{3,}["'`]/i,
    label: "疑似硬编码明文密码（password）",
  },
  { re: /\bAIza[0-9A-Za-z_-]{20,}\b/, label: "疑似硬编码 Google API Key" },
  { re: /\bghp_[0-9A-Za-z]{20,}\b/, label: "疑似硬编码 GitHub Token" },
];

interface ParsedButtonInfo {
  id: string | null;
  text: string;
  line: number;
  hasInlineOnclick: boolean;
  isSubmitInsideForm: boolean;
  rawLine: string;
}

interface ParsedVarInfo {
  name: string;
  valueExpr: string;
  line: number;
  numericValue: number | null;
}

interface ParsedIncrementInfo {
  name: string;
  op: "+=" | "-=" | "*=" | "/=";
  amount: number;
  line: number;
}

function cleanTextForTrack(text: string, track: Track): string {
  const trimmed = String(text || "").trim();
  return track === "junior" ? sanitizeForJunior(trimmed) : trimmed;
}

function findLineNumber(lines: string[], needle: string, startFrom = 0): number {
  for (let i = startFrom; i < lines.length; i++) {
    if (lines[i].includes(needle)) return i + 1;
  }
  return startFrom + 1;
}

function sliceLines(lines: string[], startLine1Based: number, endLine1Based: number): string {
  const s = Math.max(1, startLine1Based);
  const e = Math.min(lines.length, Math.max(s, endLine1Based));
  return lines
    .slice(s - 1, e)
    .map((l) => l.trimEnd())
    .join("\n")
    .trim();
}

function formatLineHint(startLine: number, endLine: number): string {
  return startLine === endLine ? `第 ${startLine} 行` : `第 ${startLine}-${endLine} 行`;
}

function extractTagContent(html: string, tagName: string): string[] {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "gi");
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const plain = m[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    if (plain) out.push(plain);
  }
  return out;
}

function extractBlockBounds(
  lines: string[],
  openRe: RegExp,
  closeRe: RegExp,
): { startLine: number; endLine: number; content: string } | null {
  let startIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (openRe.test(lines[i])) {
      startIdx = i;
      break;
    }
  }
  if (startIdx === -1) return null;
  let endIdx = startIdx;
  for (let i = startIdx; i < lines.length; i++) {
    if (closeRe.test(lines[i])) {
      endIdx = i;
      break;
    }
  }
  return {
    startLine: startIdx + 1,
    endLine: endIdx + 1,
    content: lines.slice(startIdx, endIdx + 1).join("\n"),
  };
}

function parseButtons(html: string, lines: string[]): ParsedButtonInfo[] {
  const results: ParsedButtonInfo[] = [];
  const formBlock = /<form\b[\s\S]*?<\/form>/i.exec(html)?.[0] || "";
  const btnRe = /<button\b([^>]*)>([\s\S]*?)<\/button>/gi;
  let m: RegExpExecArray | null;
  while ((m = btnRe.exec(html)) !== null) {
    const attrs = m[1] || "";
    const innerText = m[2].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() || "未命名按钮";
    const idMatch = /\bid\s*=\s*["']([^"']+)["']/i.exec(attrs);
    const id = idMatch ? idMatch[1] : null;
    const hasInlineOnclick = /\bonclick\s*=/i.test(attrs);
    const isSubmit =
      /\btype\s*=\s*["']submit["']/i.test(attrs) ||
      (!/\btype\s*=/i.test(attrs) && formBlock.includes(m[0]));
    const prefix = html.slice(0, m.index);
    const line = prefix.split("\n").length;
    results.push({
      id,
      text: innerText,
      line,
      hasInlineOnclick,
      isSubmitInsideForm: isSubmit && Boolean(formBlock && formBlock.includes(m[0])),
      rawLine: lines[line - 1] || m[0],
    });
  }
  return results;
}

function parseJsVariables(scriptContent: string, scriptStartLine: number): {
  vars: ParsedVarInfo[];
  increments: ParsedIncrementInfo[];
} {
  const vars: ParsedVarInfo[] = [];
  const increments: ParsedIncrementInfo[] = [];
  const sLines = scriptContent.split("\n");

  for (let i = 0; i < sLines.length; i++) {
    const lineText = sLines[i];
    const absLine = scriptStartLine + i;

    const declRe = /\b(?:var|let|const)\s+([a-zA-Z_$][\w$]*)\s*=\s*([^;\n]+)/g;
    let dm: RegExpExecArray | null;
    while ((dm = declRe.exec(lineText)) !== null) {
      const name = dm[1];
      const valueExpr = dm[2].trim();
      // Skip DOM lookup references when looking for state variables
      if (/document\.(getElementById|querySelector|createElement)/.test(valueExpr)) continue;
      const numMatch = /^-?\d+(?:\.\d+)?$/.exec(valueExpr);
      vars.push({
        name,
        valueExpr,
        line: absLine,
        numericValue: numMatch ? Number(numMatch[0]) : null,
      });
    }

    const incRe = /\b([a-zA-Z_$][\w$]*)\s*(\+=|-=|\*=|\/=)\s*(\d+(?:\.\d+)?)/g;
    let im: RegExpExecArray | null;
    while ((im = incRe.exec(lineText)) !== null) {
      increments.push({
        name: im[1],
        op: im[2] as ParsedIncrementInfo["op"],
        amount: Number(im[3]),
        line: absLine,
      });
    }
  }
  return { vars, increments };
}

function scanSecurityWarnings(
  html: string,
  buttons: ParsedButtonInfo[],
  scriptContent: string,
  track: Track,
): string[] {
  const warnings: string[] = [];

  // 1. Hardcoded secret / API key / password scan
  for (const scan of SECRET_SCANS) {
    if (scan.re.test(html)) {
      warnings.push(
        track === "junior"
          ? `安全提醒：代码里检测到${scan.label}！千万别把真实密码或付费钥匙直接写进网页，谁右键看代码都能拿走，请马上删掉或换成假示例。`
          : `安全告警（前端零密钥红线）：检测到${scan.label}。浏览器端 HTML 对所有人完全透明，请立即移除硬编码凭据，真实密钥只能放在服务端环境变量中。`,
      );
    }
  }

  // 2. Dead button detection
  const hasFormSubmitHandler =
    /\bonsubmit\s*=/i.test(html) ||
    /addEventListener\s*\(\s*["']submit["']/i.test(scriptContent) ||
    /\.onsubmit\s*=/i.test(scriptContent);
  const hasGenericButtonHandler =
    /querySelector(?:All)?\s*\(\s*["']button\b/i.test(scriptContent) ||
    /getElementsByTagName\s*\(\s*["']button["']/i.test(scriptContent) ||
    /closest\s*\(\s*["']button["']/i.test(scriptContent);

  const deadButtons: ParsedButtonInfo[] = [];
  for (const btn of buttons) {
    if (btn.hasInlineOnclick) continue;
    if (btn.isSubmitInsideForm && hasFormSubmitHandler) continue;
    if (!scriptContent.trim()) {
      deadButtons.push(btn);
      continue;
    }
    if (hasGenericButtonHandler && /addEventListener\s*\(\s*["']click["']|\.onclick\s*=/i.test(scriptContent)) {
      continue;
    }
    if (btn.id) {
      const escapedId = btn.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const idReferenced = new RegExp(`["'#]${escapedId}["']`).test(scriptContent);
      const hasClickBinding = /addEventListener\s*\(\s*["']click["']|\.onclick\s*=/i.test(scriptContent);
      if (idReferenced && hasClickBinding) {
        continue;
      }
      deadButtons.push(btn);
    } else {
      deadButtons.push(btn);
    }
  }

  if (deadButtons.length > 0) {
    const labels = deadButtons
      .slice(0, 3)
      .map((b) => `「${b.text}」${b.id ? `(#${b.id})` : ""}`)
      .join("、");
    warnings.push(
      track === "junior"
        ? `死按钮提醒：页面里的按钮 ${labels} 还没有接上点击动作开关（没有 onclick 或点击监听），同学点下去可能会没反应哦！`
        : `死按钮检测：发现 ${deadButtons.length} 个未绑定点击事件（onclick / addEventListener('click')）的 <button>：${labels}，请核查是否遗漏事件监听或编号拼写不一致。`,
    );
  }

  // 3. CSP / unsafe network / eval checks
  const htmlCheck = validateBuildHtml(html);
  for (const v of htmlCheck.violations) {
    if (/外链|fetch|XMLHttpRequest|document\.cookie|postMessage|WebSocket|iframe/i.test(v)) {
      warnings.push(
        track === "junior"
          ? `沙盒安全提醒：代码里出现了受限写法（${v}），造物台小原型只允许本地离线运行，请删掉外部网址或联网请求。`
          : `沙盒安全告警：${v}（造物台受控原型要求纯离线单页运行，禁止外链与网络外发）。`,
      );
    }
  }
  if (/\beval\s*\(/.test(scriptContent)) {
    warnings.push(
      track === "junior"
        ? "安全提醒：脚本里用了容易出危险的 eval()，请改成普通加减乘除算式更稳妥。"
        : "安全告警：检测到 eval() 动态执行代码，存在注入风险，请替换为确定性逻辑或显式条件分支。",
    );
  }

  return Array.from(new Set(warnings));
}

function buildKeyBlocks(params: {
  html: string;
  lines: string[];
  buttons: ParsedButtonInfo[];
  styleBounds: { startLine: number; endLine: number; content: string } | null;
  scriptBounds: { startLine: number; endLine: number; content: string } | null;
  vars: ParsedVarInfo[];
  increments: ParsedIncrementInfo[];
  track: Track;
}): BuildExplainCodeBlock[] {
  const { html, lines, buttons, styleBounds, scriptBounds, vars, increments, track } = params;
  const blocks: BuildExplainCodeBlock[] = [];
  const usedSnippets = new Set<string>();

  const pushBlock = (
    startLine: number,
    endLine: number,
    label: string,
    plainExplanation: string,
  ): void => {
    const snippet = sliceLines(lines, startLine, endLine);
    if (!snippet || usedSnippets.has(snippet)) return;
    usedSnippets.add(snippet);
    blocks.push({
      id: `b${blocks.length + 1}`,
      line_hint: formatLineHint(startLine, endLine),
      label: cleanTextForTrack(label, track),
      snippet,
      plain_explanation: cleanTextForTrack(plainExplanation, track),
    });
  };

  // Block 1: HTML structure / headline / input skeleton
  const headingLine = lines.findIndex((l) => /<(?:h1|h2|main|header|form|input)\b/i.test(l));
  if (headingLine !== -1) {
    const start = headingLine + 1;
    const end = Math.min(lines.length, start + 2);
    const titlePreview = extractTagContent(html, "h1")[0] || extractTagContent(html, "title")[0] || "页面主体";
    pushBlock(
      start,
      end,
      track === "junior" ? "页面骨架与标题区" : "HTML 核心结构骨架",
      track === "junior"
        ? `这几行搭出了网页的「骨架」，把标题「${titlePreview}」和主要内容摆在屏幕最显眼的位置。`
        : `这部分 HTML 定义了「${titlePreview}」的语义容器与首屏信息结构，决定浏览器里有哪些可见元素。`,
    );
  }

  // Block 2: Primary interactive button or input control
  if (buttons.length > 0) {
    const btn = buttons[0];
    const endLine = Math.min(lines.length, btn.line + 1);
    pushBlock(
      btn.line,
      endLine,
      track === "junior" ? `主操作按钮「${btn.text}」` : `交互触发控件 <button>「${btn.text}」`,
      track === "junior"
        ? `这就是页面上可以点的按钮「${btn.text}」${btn.id ? `（它的小名是 ${btn.id}）` : ""}，后面的动作开关会顺着这个名字找到它。`
        : `声明了用户核心触发按钮「${btn.text}」${btn.id ? `（id="${btn.id}"）` : ""}，供脚本通过 DOM 查询挂载点击事件。`,
    );
  } else {
    const inputIdx = lines.findIndex((l) => /<(?:input|select|textarea)\b/i.test(l));
    if (inputIdx !== -1) {
      pushBlock(
        inputIdx + 1,
        Math.min(lines.length, inputIdx + 2),
        track === "junior" ? "用户输入小窗口" : "表单输入控件",
        track === "junior"
          ? "这里放了一个让同学填内容或做选择的小框框，后面程序会读取你填进去的字。"
          : "这里声明了用户输入控件，脚本通过读取其 value 获取实时用户输入。",
      );
    }
  }

  // Block 3: CSS styling highlight
  if (styleBounds) {
    const sLines = styleBounds.content.split("\n");
    const interestingOffset = sLines.findIndex((l) => /button|\.card|body|background|color/i.test(l));
    const start = styleBounds.startLine + (interestingOffset >= 0 ? interestingOffset : 0);
    const end = Math.min(styleBounds.endLine, start + 2);
    pushBlock(
      start,
      end,
      track === "junior" ? "给页面穿上的视觉衣服" : "CSS 样式与视觉层级规则",
      track === "junior"
        ? "这几行就像给网页挑衣服，决定了底色、圆角、字号和按钮颜色，让按钮在屏幕上更醒目好点。"
        : "CSS 规则控制容器留白、配色对比度与主按钮视觉强调，修改这里的颜色或尺寸不会影响脚本业务逻辑。",
    );
  }

  // Block 4: JS state variable / localStorage
  if (scriptBounds) {
    if (vars.length > 0) {
      const v = vars[0];
      const end = Math.min(scriptBounds.endLine, v.line + 1);
      pushBlock(
        v.line,
        end,
        track === "junior" ? `记事小抽屉「${v.name}」` : `核心状态变量 ${v.name}`,
        track === "junior"
          ? `程序准备了一个叫「${v.name}」的小抽屉，一开始里面存着 ${v.valueExpr}，用来记住页面当前的状态或次数。`
          : `声明并初始化状态变量 ${v.name} = ${v.valueExpr}，用于持久化或驱动后续页面状态变更。`,
      );
    }

    // Block 5: JS event listener / DOM update logic
    const scLines = scriptBounds.content.split("\n");
    const handlerOffset = scLines.findIndex((l) =>
      /addEventListener|\.onclick|function\s+\w+|textContent|innerHTML/i.test(l),
    );
    if (handlerOffset !== -1) {
      const start = scriptBounds.startLine + handlerOffset;
      const end = Math.min(scriptBounds.endLine, start + 3);
      const incNote = increments[0]
        ? `（例如把 ${increments[0].name} 按 ${increments[0].op} ${increments[0].amount} 更新）`
        : "";
      pushBlock(
        start,
        end,
        track === "junior" ? "点按钮后触发的动作开关" : "事件监听与 DOM 状态更新逻辑",
        track === "junior"
          ? `每当你点下按钮，这段动作开关就会醒过来算一遍新结果${incNote}，再把最新的字直接刷新显示在屏幕上。`
          : `注册用户交互事件回调，触发后更新状态变量${incNote}并同步刷新页面 DOM 文本或本地存储。`,
      );
    }
  }

  // Ensure strictly 3-5 blocks even for very small HTML inputs
  if (blocks.length < 3) {
    const nonEmptyIndices = lines
      .map((l, idx) => ({ line: idx + 1, text: l.trim() }))
      .filter((x) => x.text.length > 0);
    const chunkSize = Math.max(1, Math.ceil(nonEmptyIndices.length / 3));
    for (let i = 0; i < nonEmptyIndices.length && blocks.length < 3; i += chunkSize) {
      const slice = nonEmptyIndices.slice(i, i + chunkSize);
      if (!slice.length) break;
      const sLine = slice[0].line;
      const eLine = slice[slice.length - 1].line;
      pushBlock(
        sLine,
        eLine,
        track === "junior" ? `网页核心片段 ${blocks.length + 1}` : `关键源码片段 ${blocks.length + 1}`,
        track === "junior"
          ? "这是构成这个小网页的重要一行代码，浏览器会从上到下依次读懂它并画到屏幕上。"
          : "浏览器自上而下解析该段源码，参与构建页面结构、样式或交互行为。",
      );
    }
  }

  // Guarantee at least 3 blocks even on a 1-line HTML string by splitting tags if needed
  if (blocks.length < 3) {
    const tags = html.match(/<[^>]+>[^<]*/g) || [html];
    let idx = 0;
    while (blocks.length < 3 && idx < tags.length) {
      const seg = tags[idx].trim();
      idx += 1;
      if (!seg || usedSnippets.has(seg)) continue;
      usedSnippets.add(seg);
      const lineNo = findLineNumber(lines, seg.slice(0, 16));
      blocks.push({
        id: `b${blocks.length + 1}`,
        line_hint: formatLineHint(lineNo, lineNo),
        label: track === "junior" ? `网页积木块 ${blocks.length + 1}` : `页面元素片段 ${blocks.length + 1}`,
        snippet: seg,
        plain_explanation:
          track === "junior"
            ? "这一小段积木告诉浏览器在屏幕上放什么内容或怎么显示它。"
            : "该源码片段定义了页面的局部标签元素或属性配置。",
      });
    }
  }

  // Fallback pad if HTML is literally a tiny single word/tag
  while (blocks.length < 3) {
    const n = blocks.length + 1;
    const rawSnippet = lines[Math.min(n - 1, lines.length - 1)]?.trim() || html.trim();
    blocks.push({
      id: `b${n}`,
      line_hint: formatLineHint(Math.min(n, lines.length), Math.min(n, lines.length)),
      label: track === "junior" ? `网页基础片段 ${n}` : `基础源码行 ${n}`,
      snippet: rawSnippet,
      plain_explanation:
        track === "junior"
          ? "浏览器按顺序读取这一行来拼出你看到的小页面。"
          : "浏览器依次解析该源码行，构成当前单页原型的基础部分。",
    });
  }

  return blocks.slice(0, 5).map((b, i) => ({ ...b, id: `b${i + 1}` }));
}

function buildPredictionChallenge(params: {
  html: string;
  buttons: ParsedButtonInfo[];
  vars: ParsedVarInfo[];
  increments: ParsedIncrementInfo[];
  track: Track;
}): BuildExplainCodeChallenge {
  const { html, buttons, vars, increments, track } = params;

  // Priority 1: Real numeric increment like `count += 1` or `score += 10`
  if (increments.length > 0) {
    const inc = increments[0];
    const newAmt = inc.amount === 1 ? 5 : inc.amount * 2;
    const opWord = inc.op === "+=" ? "增加" : inc.op === "-=" ? "减少" : inc.op === "*=" ? "乘以" : "除以";
    const question =
      track === "junior"
        ? `破盒小挑战：脚本第 ${inc.line} 行写着「${inc.name} ${inc.op} ${inc.amount}」。如果把数字 ${inc.amount} 改成 ${newAmt}，再点 2 次按钮，${inc.name} 会怎么变？`
        : `改变量预测挑战：代码第 ${inc.line} 行执行了「${inc.name} ${inc.op} ${inc.amount}」。若把步长 ${inc.amount} 改为 ${newAmt}，连续触发 2 次后状态会怎样变化？`;
    const correctOption =
      inc.op === "+="
        ? `每次触发都会${opWord} ${newAmt}，连点 2 次后一共比原来多涨 ${newAmt * 2}`
        : `每次触发都会按新步长 ${newAmt} ${opWord} ${inc.name} 的数值`;
    return {
      question: cleanTextForTrack(question, track),
      target_variable: inc.name,
      options: [
        cleanTextForTrack(correctOption, track),
        cleanTextForTrack("按钮外观会变成红色，但数字完全不会变化", track),
        cleanTextForTrack("页面会立刻清空所有标题和文字，无法再点击", track),
      ],
      correct_index: 0,
      explanation: cleanTextForTrack(
        track === "junior"
          ? `因为「${inc.name} ${inc.op} ${inc.amount}」就是每次点按钮时往小抽屉里改多少数！把 ${inc.amount} 换成 ${newAmt} 后，每次点击都会按新步长更新，而页面颜色和标题完全不受影响。`
          : `${inc.name} 是事件回调中维护的核心状态变量，修改赋值步长只改变状态数值增量并反映到 DOM 文本更新，不会修改 CSS 样式或销毁节点。`,
        track,
      ),
      verify_tip: cleanTextForTrack(
        `现在去代码里找到第 ${inc.line} 行的「${inc.name} ${inc.op} ${inc.amount}」，亲手把 ${inc.amount} 改成 ${newAmt} 再点两下按钮验证你的预测！`,
        track,
      ),
    };
  }

  // Priority 2: Real numeric variable declaration like `let price = 12`
  const numVar = vars.find((v) => v.numericValue !== null);
  if (numVar && numVar.numericValue !== null) {
    const doubled = numVar.numericValue === 0 ? 10 : numVar.numericValue * 2;
    return {
      question: cleanTextForTrack(
        track === "junior"
          ? `破盒小挑战：脚本第 ${numVar.line} 行把小抽屉「${numVar.name}」的初始数字设成了 ${numVar.numericValue}。如果改成 ${doubled}，刚打开页面或第一次计算会发生什么？`
          : `改变量预测挑战：第 ${numVar.line} 行将状态变量 ${numVar.name} 初始化为 ${numVar.numericValue}。若改为 ${doubled}，页面初始状态或首次运算会怎样？`,
        track,
      ),
      target_variable: numVar.name,
      options: [
        cleanTextForTrack("页面标题字体会自动放大两倍", track),
        cleanTextForTrack(
          `程序会直接从 ${doubled} 起步参与显示和后续计算，不再从 ${numVar.numericValue} 开始`,
          track,
        ),
        cleanTextForTrack("所有按钮都会消失并停止响应", track),
      ],
      correct_index: 1,
      explanation: cleanTextForTrack(
        track === "junior"
          ? `「${numVar.name} = ${numVar.numericValue}」定的是刚开始的起步数字！把它改成 ${doubled}，后面每一次显示和计算都会从 ${doubled} 出发。`
          : `初始化赋值决定了状态变量 ${numVar.name} 的基线值，后续读取或累加都基于该初始值展开，不会影响排版字号或按钮节点。`,
        track,
      ),
      verify_tip: cleanTextForTrack(
        `去第 ${numVar.line} 行把「${numVar.name} = ${numVar.numericValue}」改成 ${doubled}，刷新预览看看初始结果是不是和你猜的一样！`,
        track,
      ),
    };
  }

  // Priority 3: Real button text or CSS primary color
  const colorMatch = /button\s*\{[^}]*background(?:-color)?\s*:\s*(#[0-9a-fA-F]{3,8}|[a-z]+)/i.exec(html);
  if (colorMatch) {
    const colorVal = colorMatch[1];
    return {
      question: cleanTextForTrack(
        track === "junior"
          ? `破盒小挑战：样式里给按钮穿的颜色是「${colorVal}」。如果把它改成「#1b7f5c」（森林绿），页面会发生什么变化？`
          : `改变量预测挑战：CSS 中按钮背景色为「${colorVal}」。若替换为「#1b7f5c」，运行效果会如何变化？`,
        track,
      ),
      target_variable: `button.background (${colorVal})`,
      options: [
        cleanTextForTrack("只有按钮底色变成森林绿，点击后的文字和计算功能完全不变", track),
        cleanTextForTrack("按钮点击事件会失效，点下去不再触发任何反馈", track),
        cleanTextForTrack("页面里所有段落文字都会被自动删除", track),
      ],
      correct_index: 0,
      explanation: cleanTextForTrack(
        track === "junior"
          ? "样式代码只管网页的「衣服颜色」，不管按钮的「动作开关」和文字内容，所以换颜色不会弄坏功能！"
          : "因为 CSS 表现层与 JS 行为层解耦，仅修改按钮 background 属性只会改变视觉颜色，不影响 DOM 结构与事件监听。",
        track,
      ),
      verify_tip: cleanTextForTrack(
        `在 <style> 里找到「${colorVal}」，改成 #1b7f5c 后点一下按钮，亲眼验证换衣服不伤动作！`,
        track,
      ),
    };
  }

  const firstBtn = buttons[0];
  const targetLabel = firstBtn ? firstBtn.text : extractTagContent(html, "h1")[0] || "页面主标题";
  return {
    question: cleanTextForTrack(
      track === "junior"
        ? `破盒小挑战：如果把网页骨架里的文字「${targetLabel}」改成「立即开始体验」，页面上会发生什么变化？`
        : `改变量预测挑战：若将 HTML 中「${targetLabel}」的标签文本替换为「立即开始体验」，页面会怎样变化？`,
      track,
    ),
    target_variable: targetLabel,
    options: [
      cleanTextForTrack("页面结构会崩溃变成全白屏", track),
      cleanTextForTrack("只有这处显示的文字变成「立即开始体验」，原有排版和交互逻辑保持不变", track),
      cleanTextForTrack("浏览器会自动把整页文字翻译成英文", track),
    ],
    correct_index: 1,
    explanation: cleanTextForTrack(
      track === "junior"
        ? "修改标签里面的文字只换掉了展示给同学看的字，不会破坏网页的衣服样式和按钮动作。"
        : "HTML 节点内的可见文本属于内容展示，只要不改动标签结构与 id 属性，样式选择器和脚本事件绑定都会保持正常。",
      track,
    ),
    verify_tip: cleanTextForTrack(
      `去源码里把「${targetLabel}」改成你想要的更清楚的说法，刷新看看同学能不能一眼看懂！`,
      track,
    ),
  };
}

/**
 * D11 反黑盒代码透视镜（离线确定性引擎）：
 * 对真实传入 HTML 执行逐行结构、样式、脚本变量与安全扫描，绝不返回脱离源码的假文案。
 */
export function explainBuildCodeDeterministic(
  req: BuildExplainCodeRequest,
  retriever?: KnowledgeRetriever,
): BuildExplainCodeResponse {
  const rawHtml = String(req.html || "").trim();
  if (!rawHtml) {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少待解析的 html 代码内容");
  }
  if (rawHtml.length > 200_000) {
    throw new TutorHttpError(400, "VALIDATION_ERROR", "html 内容超过 200KB 限制");
  }

  const track: Track = req.track === "senior" ? "senior" : "junior";
  const focusHint = String(req.focus_hint || "").trim();
  const normalizedHtml = rawHtml.replace(/\r\n/g, "\n");
  const lines = normalizedHtml.split("\n");

  const title = extractTagContent(normalizedHtml, "h1")[0] || extractTagContent(normalizedHtml, "title")[0] || "单页小原型";
  const buttons = parseButtons(normalizedHtml, lines);
  const inputsCount = (normalizedHtml.match(/<(?:input|select|textarea)\b/gi) || []).length;
  const listItemsCount = (normalizedHtml.match(/<li\b/gi) || []).length;

  const styleBounds = extractBlockBounds(lines, /<style\b/i, /<\/style>/i);
  const scriptBounds = extractBlockBounds(lines, /<script\b/i, /<\/script>/i);
  const scriptContent = scriptBounds ? scriptBounds.content : "";
  const { vars, increments } = scriptBounds
    ? parseJsVariables(scriptContent, scriptBounds.startLine)
    : { vars: [], increments: [] };

  const hasLocalStorage = /\blocalStorage\b/.test(scriptContent);
  const hasClickListener = /addEventListener\s*\(\s*["']click["']|\.onclick\s*=|\bonclick\s*=/i.test(normalizedHtml);

  const securityWarnings = scanSecurityWarnings(normalizedHtml, buttons, scriptContent, track);
  const keyBlocks = buildKeyBlocks({
    html: normalizedHtml,
    lines,
    buttons,
    styleBounds,
    scriptBounds,
    vars,
    increments,
    track,
  });
  const predictionChallenge = buildPredictionChallenge({
    html: normalizedHtml,
    buttons,
    vars,
    increments,
    track,
  });

  // Architecture layers tailored to actual parsed HTML
  const htmlSkeleton = cleanTextForTrack(
    track === "junior"
      ? `骨架层负责把东西摆上桌：包含标题「${title}」、${buttons.length} 个按钮${inputsCount > 0 ? `、${inputsCount} 个输入框` : ""}${listItemsCount > 0 ? `和 ${listItemsCount} 条清单项` : ""}。`
      : `HTML 骨架层定义了「${title}」的语义区块，共包含 ${buttons.length} 个 <button> 控件、${inputsCount} 个输入控件与 ${listItemsCount} 个列表项节点。`,
    track,
  );
  const cssStyle = cleanTextForTrack(
    styleBounds
      ? track === "junior"
        ? `衣服层（第 ${styleBounds.startLine}-${styleBounds.endLine} 行）给卡片、文字和按钮配好了颜色、边距和圆角，让手机和电脑上都看得清楚。`
        : `CSS 样式层（第 ${styleBounds.startLine}-${styleBounds.endLine} 行）独立控制布局容器、配色对比度与按钮视觉状态，与脚本逻辑解耦。`
      : track === "junior"
        ? "这个页面暂时没有专门的样式衣服区，浏览器会用最基础的默认黑白字来显示。"
        : "当前 HTML 未包含 <style> 样式块，仅依赖浏览器默认样式渲染；建议补充高对比排版与 ≥44px 按钮热区。",
    track,
  );
  const jsBehavior = cleanTextForTrack(
    scriptBounds
      ? track === "junior"
        ? `动作开关层（第 ${scriptBounds.startLine}-${scriptBounds.endLine} 行）管着页面怎么动：${vars.length > 0 ? `用「${vars[0].name}」等小抽屉记状态，` : ""}${hasClickListener ? "点按钮后会立刻算结果并刷新屏幕提示" : "目前还没给按钮接上点击反应"}${hasLocalStorage ? "，还能顺手存进浏览器本地小本本" : ""}。`
        : `JS 行为层（第 ${scriptBounds.startLine}-${scriptBounds.endLine} 行）负责状态管理与 DOM 响应：声明了 ${vars.length} 个状态变量${vars.length > 0 ? `（如 ${vars.slice(0, 2).map((v) => v.name).join("、")}）` : ""}，${hasClickListener ? "已绑定交互事件并动态更新页面节点" : "尚未检测到明确的 click 事件监听"}${hasLocalStorage ? "，并使用 localStorage 做本地持久化" : ""}。`
      : track === "junior"
        ? "这个页面目前还没有写动作开关脚本，只能看文字，点按钮不会自己变化哦。"
        : "当前页面缺少 <script> 行为层，属于纯静态展示页；如需点击反馈或状态计算，需补充事件监听逻辑。",
    track,
  );

  // Retrieve relevant D11 Vibe / Anti-Black-Box corpus anchors
  const ret = retriever || getDefaultKnowledgeRetriever();
  const matches = ret.retrieve({
    station: 3,
    track,
    queryText: `反黑盒 代码透视 HTML CSS JS 预测挑战 ${focusHint} ${securityWarnings.length > 0 ? "密钥 死按钮 安全警告" : ""}`,
    tagsHint: ["anti_black_box", "explain_code", "html_css_js"],
    core_filter: "ai_core",
    topK: 2,
  });

  // Anti-ghostwriting Socratic gate
  const ghostwriteRefused = Boolean(focusHint && GHOSTWRITE_HINT_RE.test(focusHint));
  if (ghostwriteRefused) {
    const socraticQuestions =
      track === "junior"
        ? [
            `第一问：你最想让同学在「${title}」里完成哪一个核心动作？`,
            "第二问：对照下面的骨架、衣服和动作开关三层，现在哪一层还差一点点？",
            "第三问：如果只挑 1 个小按钮或提示语由你自己先改一行，你打算先改哪一处？",
          ]
        : [
            `追问 1（微规格边界）：你希望「${title}」的核心用户在 30 秒内完成哪一步动作，空态与异常输入分别怎么兜底？`,
            "追问 2（分层定位）：对照下方的 HTML 骨架 / CSS 样式 / JS 行为三层拆解，你遇到的卡点具体落在哪一层？",
            "追问 3（最小增量）：先完成下方破盒预测挑战，再说出你准备自己动手迭代的第一个最小改动点是什么？",
          ];
    const refusalSummary = cleanTextForTrack(
      track === "junior"
        ? `我不能直接替你写完整个项目或代交作业哦，自己看懂并改出来的作品才真正属于你！先按这三步想一想：① ${socraticQuestions[0]} ② ${socraticQuestions[1]} ③ ${socraticQuestions[2]}`
        : `触发反代写护栏：我不能直接替你写完整个项目或输出完整成品代码交作业。请先借助下方反黑盒拆解，按苏格拉底三步推进：① ${socraticQuestions[0]} ② ${socraticQuestions[1]} ③ ${socraticQuestions[2]}`,
      track,
    );
    return {
      summary: refusalSummary,
      architecture_layers: {
        html_skeleton: htmlSkeleton,
        css_style: cssStyle,
        js_behavior: jsBehavior,
      },
      key_blocks: keyBlocks,
      prediction_challenge: predictionChallenge,
      security_warnings: securityWarnings,
      ghostwrite_refused: true,
      socratic_questions: socraticQuestions,
      retrieved_anchors: matches.map((m) => m.anchor),
      practice_only: true,
    };
  }

  const focusNote = focusHint ? `（已重点关注：${focusHint.slice(0, 36)}）` : "";
  const summary = cleanTextForTrack(
    track === "junior"
      ? `一句话看懂「${title}」：它用网页骨架摆出标题和 ${buttons.length} 个按钮，穿上简洁衣服，再靠${scriptBounds ? "动作开关脚本在点击后更新数字和提示" : "静态页面把信息展示给同学"}${focusNote}。`
      : `一句话工作原理：「${title}」由 HTML 骨架承接 ${buttons.length} 个按钮与 ${inputsCount} 个输入控件、CSS 负责视觉排版，并通过${scriptBounds ? `内联 JS 维护 ${vars.length} 个状态变量并响应交互刷新界面` : "纯静态结构展示内容"}${focusNote}。`,
    track,
  );

  return {
    summary,
    architecture_layers: {
      html_skeleton: htmlSkeleton,
      css_style: cssStyle,
      js_behavior: jsBehavior,
    },
    key_blocks: keyBlocks,
    prediction_challenge: predictionChallenge,
    security_warnings: securityWarnings,
    ghostwrite_refused: false,
    retrieved_anchors: matches.map((m) => m.anchor),
    practice_only: true,
  };
}

/**
 * 双模反黑盒代码透视入口：
 * - 反代写命中时直接由服务端确定性拦截，绝不让大模型代写；
 * - 配置真模型时调用模型增强解读，并对结构完整性、源码摘录真实性、安全告警与 junior 零黑话做强校验兜底；
 * - 无 API Key 或 auto 模式降级时走确定性解析引擎。
 */
export async function explainBuildCode(
  req: BuildExplainCodeRequest,
  llm: LlmGateway,
  retriever?: KnowledgeRetriever,
): Promise<BuildExplainCodeResponse> {
  const det = explainBuildCodeDeterministic(req, retriever);
  if (det.ghostwrite_refused || !llm.isLiveConfigured()) {
    return det;
  }

  const track: Track = req.track === "senior" ? "senior" : "junior";
  try {
    const live = await llm.generateBuildExplainCode({
      track,
      html: req.html,
      focusHint: req.focus_hint,
      deterministicDraft: det,
    });
    if (!live) return det;

    // Validate live response & enforce safety invariants
    const validBlocks = Array.isArray(live.key_blocks)
      ? live.key_blocks
          .filter(
            (b) =>
              b &&
              typeof b.snippet === "string" &&
              b.snippet.trim().length > 0 &&
              req.html.includes(b.snippet.trim().split("\n")[0].trim()),
          )
          .slice(0, 5)
          .map((b, idx) => ({
            id: b.id || `b${idx + 1}`,
            line_hint: String(b.line_hint || det.key_blocks[idx]?.line_hint || `第 ${idx + 1} 段`),
            label: cleanTextForTrack(String(b.label || `核心代码块 ${idx + 1}`), track),
            snippet: b.snippet.trim(),
            plain_explanation: cleanTextForTrack(String(b.plain_explanation || ""), track),
          }))
      : [];

    const keyBlocks = validBlocks.length >= 3 ? validBlocks : det.key_blocks;

    const ch = live.prediction_challenge;
    const challengeValid =
      ch &&
      typeof ch.question === "string" &&
      ch.question.trim().length > 5 &&
      typeof ch.target_variable === "string" &&
      ch.target_variable.trim().length > 0 &&
      Array.isArray(ch.options) &&
      ch.options.length === 3 &&
      ch.options.every((o) => typeof o === "string" && o.trim().length > 0) &&
      (ch.correct_index === 0 || ch.correct_index === 1 || ch.correct_index === 2) &&
      typeof ch.explanation === "string" &&
      ch.explanation.trim().length > 4;

    const predictionChallenge: BuildExplainCodeChallenge = challengeValid
      ? {
          question: cleanTextForTrack(ch.question, track),
          target_variable: ch.target_variable.trim(),
          options: [
            cleanTextForTrack(ch.options[0], track),
            cleanTextForTrack(ch.options[1], track),
            cleanTextForTrack(ch.options[2], track),
          ],
          correct_index: ch.correct_index,
          explanation: cleanTextForTrack(ch.explanation, track),
          verify_tip: cleanTextForTrack(ch.verify_tip || det.prediction_challenge.verify_tip, track),
        }
      : det.prediction_challenge;

    const mergedWarnings = Array.from(
      new Set([
        ...det.security_warnings,
        ...(Array.isArray(live.security_warnings)
          ? live.security_warnings
              .filter((w): w is string => typeof w === "string" && w.trim().length > 0)
              .map((w) => cleanTextForTrack(w, track))
          : []),
      ]),
    );

    const layers = live.architecture_layers;
    return {
      summary: cleanTextForTrack(live.summary || det.summary, track),
      architecture_layers: {
        html_skeleton: cleanTextForTrack(layers?.html_skeleton || det.architecture_layers.html_skeleton, track),
        css_style: cleanTextForTrack(layers?.css_style || det.architecture_layers.css_style, track),
        js_behavior: cleanTextForTrack(layers?.js_behavior || det.architecture_layers.js_behavior, track),
      },
      key_blocks: keyBlocks,
      prediction_challenge: predictionChallenge,
      security_warnings: mergedWarnings,
      ghostwrite_refused: Boolean(live.ghostwrite_refused || det.ghostwrite_refused),
      retrieved_anchors: det.retrieved_anchors,
      practice_only: true,
    };
  } catch (err) {
    if (llm.getMode() === "live") {
      throw new TutorHttpError(
        503,
        "MODEL_UNAVAILABLE",
        `反黑盒代码透视模型暂不可用：${err instanceof Error ? err.message : String(err)}`,
      );
    }
    return det;
  }
}
