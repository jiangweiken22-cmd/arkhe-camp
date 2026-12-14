#!/usr/bin/env node
/*
 * 线框截图与自测。
 *   node design/tools/shoot.mjs            拍全部
 *   node design/tools/shoot.mjs senior     只拍名字以 senior 开头的
 *   node design/tools/shoot.mjs metro-views-laptop   只拍某一张
 *
 * 每张图在截图前跑一遍页面内检查：
 *   版式  文字是否超出自己的盒子、是否被裁掉、页面是否横向滚动、触控目标是否小于 --tap、字号是否小于 12px
 *   语义  signal 一屏是否超过 2 处、卡住灯颜色是否出现在导师视角之外、宋体是否只用在真人原话上、
 *         页面里是否出现「朗读」、知识卡是否都有「做一做」和「验一验」、junior 是否有语音输入和拍照上传
 * 有问题时退出码为 1，并逐条打印。report.json 按截图名合并，多次运行不会互相覆盖。
 *
 * 依赖：本机 Chrome（可用 CHROME_PATH 覆盖）和 Node 22+（内置 WebSocket）。不需要 npm 包。
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const wfDir = path.resolve(here, '../wireframes');
const outDir = path.join(wfDir, 'shots');

const MOBILE = { w: 390, h: 844 };
const LAPTOP = { w: 1440, h: 900 };

// name, file, size, 可选：click（依次点击的选择器）、full（整页）、dpr
const SHOTS = [
  // ── 必拍：五张线框 × 两种尺寸 ──
  { name: 'senior-studio-laptop', file: 'senior-studio.html', ...LAPTOP },
  { name: 'senior-studio-mobile', file: 'senior-studio.html', ...MOBILE },
  { name: 'junior-explore-laptop', file: 'junior-explore.html', ...LAPTOP },
  { name: 'junior-explore-mobile', file: 'junior-explore.html', ...MOBILE },
  { name: 'metro-views-laptop', file: 'metro-views.html', ...LAPTOP },
  { name: 'metro-views-mobile', file: 'metro-views.html', ...MOBILE },
  { name: 'mentor-desk-laptop', file: 'mentor-desk.html', ...LAPTOP },
  { name: 'mentor-desk-mobile', file: 'mentor-desk.html', ...MOBILE },
  { name: 'portfolio-cover-laptop', file: 'portfolio-cover.html', ...LAPTOP },
  { name: 'portfolio-cover-mobile', file: 'portfolio-cover.html', ...MOBILE },

  // ── 加拍：同一张线框的其他状态 ──
  { name: 'senior-studio-mobile-map', file: 'senior-studio.html', ...MOBILE, click: ['#tab-map'] },
  { name: 'senior-studio-mobile-mentor', file: 'senior-studio.html', ...MOBILE, click: ['#tab-mentor'] },
  { name: 'senior-studio-mobile-arena', file: 'senior-studio.html', ...MOBILE, click: ['#arena-on'] },
  { name: 'senior-studio-mobile-debrief', file: 'senior-studio.html', ...MOBILE, click: ['#arena-on', '#debrief-on'] },
  { name: 'senior-studio-laptop-arena', file: 'senior-studio.html', ...LAPTOP, click: ['#arena-on'] },
  { name: 'senior-studio-laptop-debrief', file: 'senior-studio.html', ...LAPTOP, click: ['#arena-on', '#debrief-on'] },
  { name: 'senior-studio-laptop-diff', file: 'senior-studio.html', ...LAPTOP, click: ['#diff-on'] },
  { name: 'senior-studio-laptop-cards', file: 'senior-studio.html', ...LAPTOP, click: ['#mtab-cards'] },
  { name: 'senior-studio-laptop-roles', file: 'senior-studio.html', ...LAPTOP, click: ['#mtab-roles'] },
  { name: 'junior-explore-mobile-mentor', file: 'junior-explore.html', ...MOBILE, click: ['#mentor-open'] },
  { name: 'junior-explore-laptop-mentor', file: 'junior-explore.html', ...LAPTOP, click: ['#mentor-open'] },
  { name: 'junior-explore-mobile-map', file: 'junior-explore.html', ...MOBILE, click: ['#map-open'] },
  { name: 'junior-explore-mobile-arena', file: 'junior-explore.html', ...MOBILE, click: ['#arena-on'] },
  { name: 'junior-explore-laptop-arena', file: 'junior-explore.html', ...LAPTOP, click: ['#arena-on'] },
  { name: 'junior-explore-mobile-debrief', file: 'junior-explore.html', ...MOBILE, click: ['#arena-on', '#debrief-on'] },
  { name: 'junior-explore-mobile-cards', file: 'junior-explore.html', ...MOBILE, click: ['#cards-on'] },
  { name: 'junior-explore-mobile-eg', file: 'junior-explore.html', ...MOBILE, click: ['#eg-open'] },
  { name: 'mentor-desk-mobile-queue', file: 'mentor-desk.html', ...MOBILE, click: ['#dtab-queue'] },
  { name: 'mentor-desk-mobile-hands', file: 'mentor-desk.html', ...MOBILE, click: ['#dtab-hands'] },
  { name: 'mentor-desk-mobile-review', file: 'mentor-desk.html', ...MOBILE, click: ['#dtab-review'] },
  { name: 'mentor-desk-mobile-review-blocked', file: 'mentor-desk.html', ...MOBILE, click: ['#dtab-review', '#rv-blocked'] },
  { name: 'mentor-desk-laptop-queue', file: 'mentor-desk.html', ...LAPTOP, click: ['#dtab-queue'] },
  { name: 'mentor-desk-laptop-hands', file: 'mentor-desk.html', ...LAPTOP, click: ['#dtab-hands'] },
  { name: 'mentor-desk-laptop-review', file: 'mentor-desk.html', ...LAPTOP, click: ['#dtab-review'] },
  { name: 'mentor-desk-laptop-review-blocked', file: 'mentor-desk.html', ...LAPTOP, click: ['#dtab-review', '#rv-blocked'] },
  { name: 'mentor-desk-laptop-full', file: 'mentor-desk.html', ...LAPTOP, full: true },
  { name: 'mentor-desk-mobile-full', file: 'mentor-desk.html', ...MOBILE, full: true },
  { name: 'metro-views-laptop-loop', file: 'metro-views.html', ...LAPTOP, click: ['#loop-on'] },
  { name: 'metro-views-mobile-full', file: 'metro-views.html', ...MOBILE, full: true },
  { name: 'portfolio-cover-mobile-full', file: 'portfolio-cover.html', ...MOBILE, full: true },

  // ── 手机 2 倍图，方便看小字 ──
  { name: 'senior-studio-mobile@2x', file: 'senior-studio.html', ...MOBILE, dpr: 2 },
  { name: 'junior-explore-mobile@2x', file: 'junior-explore.html', ...MOBILE, dpr: 2 },
  { name: 'metro-views-mobile@2x', file: 'metro-views.html', ...MOBILE, dpr: 2 },
  { name: 'mentor-desk-mobile@2x', file: 'mentor-desk.html', ...MOBILE, dpr: 2 },
  { name: 'portfolio-cover-mobile@2x', file: 'portfolio-cover.html', ...MOBILE, dpr: 2 },
];

const CHECK = `((full) => {
  const issues = [];
  const de = document.documentElement;
  const vw = de.clientWidth;
  const tap = parseFloat(getComputedStyle(de).getPropertyValue('--tap')) || 44;
  const SIGNAL = 'rgb(255, 91, 31)';
  const MENTOR = ['rgb(255, 138, 0)', 'rgb(229, 56, 59)'];
  const path = (el) => {
    const parts = [];
    let n = el;
    while (n && n !== document.body && parts.length < 5) {
      let s = n.tagName.toLowerCase();
      if (n.id) s += '#' + n.id;
      else if (n.classList.length) s += '.' + [...n.classList].slice(0, 2).join('.');
      parts.unshift(s);
      n = n.parentElement;
    }
    return parts.join(' > ');
  };
  const shown = (cs) => cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
  if (de.scrollWidth > vw + 1) issues.push({ kind: 'page-hscroll', sel: 'html', detail: de.scrollWidth + ' > ' + vw });
  const range = document.createRange();
  let checked = 0;
  const signal = [];
  for (const el of document.querySelectorAll('body *')) {
    const tag = el.tagName.toLowerCase();
    const isSvg = tag === 'svg';
    const inSvg = !isSvg && !!el.closest('svg');
    const cs = getComputedStyle(el);
    if (!shown(cs)) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    // 收起的 <details> 里的内容不渲染，不算进这一屏
    if (el.closest('details:not([open])') && !el.closest('summary')) continue;

    // 语义：signal 一屏最多 2 处（当前站 + 一个主按钮）
    const colors = [cs.backgroundColor, cs.color, cs.borderTopColor, cs.borderLeftColor];
    if (isSvg || inSvg) colors.push(cs.fill, cs.stroke);
    if (colors.includes(SIGNAL)) signal.push(path(el));
    // 语义：卡住灯颜色只出现在导师视角
    if (colors.some((c) => MENTOR.includes(c)) && !el.closest('[data-view="mentor"]')) {
      issues.push({ kind: 'mentor-color-outside', sel: path(el), detail: '卡住灯颜色只给导师台用' });
    }
    if (inSvg) continue;

    const fs = parseFloat(cs.fontSize);
    if (fs < 11.5 && el.textContent.trim()) issues.push({ kind: 'font-small', sel: path(el), detail: fs + 'px' });
    const box = {
      l: r.left + parseFloat(cs.borderLeftWidth),
      r: r.right - parseFloat(cs.borderRightWidth),
      t: r.top + parseFloat(cs.borderTopWidth),
      b: r.bottom - parseFloat(cs.borderBottomWidth),
    };
    for (const node of el.childNodes) {
      if (node.nodeType !== 3 || !node.textContent.trim()) continue;
      checked++;
      range.selectNodeContents(node);
      for (const tr of range.getClientRects()) {
        if (tr.width === 0 && tr.height === 0) continue;
        const dx = Math.max(tr.right - box.r, box.l - tr.left);
        const dy = Math.max(tr.bottom - box.b, box.t - tr.top);
        if (dx > 1 || dy > 2) {
          issues.push({
            kind: 'text-overflow',
            sel: path(el),
            detail: (dx > 1 ? '横向 ' + dx.toFixed(1) + 'px ' : '') + (dy > 2 ? '纵向 ' + dy.toFixed(1) + 'px ' : '') + '「' + node.textContent.trim().slice(0, 16) + '」',
          });
          break;
        }
      }
    }
    if ((cs.overflowX === 'hidden' || cs.overflowX === 'clip') && el.scrollWidth > el.clientWidth + 1) {
      issues.push({ kind: 'clipped-x', sel: path(el), detail: el.scrollWidth + ' > ' + el.clientWidth });
    }
    if ((cs.overflowY === 'hidden' || cs.overflowY === 'clip') && el.scrollHeight > el.clientHeight + 1) {
      issues.push({ kind: 'clipped-y', sel: path(el), detail: el.scrollHeight + ' > ' + el.clientHeight });
    }

    // 语义：宋体只给真人原话（.quote）和作品集封面的一句话愿景（.serif）
    if (!el.children.length && el.textContent.trim() && cs.fontFamily.includes('Noto Serif SC') && !el.closest('.quote, .serif')) {
      issues.push({ kind: 'serif-misuse', sel: path(el), detail: '「' + el.textContent.trim().slice(0, 16) + '」' });
    }
  }
  if (!full && signal.length > 2) {
    // 多视角对比展示页（如 metro-views.html 同时并排展示 3 个独立视角的 .view-panel）：按每个独立视角分别校验 ≤2
    const panels = [...document.querySelectorAll('.views-grid > .view-panel')];
    if (panels.length > 1) {
      for (const panel of panels) {
        const panelSignals = [];
        for (const el of panel.querySelectorAll('*')) {
          const tag = el.tagName.toLowerCase();
          const isSvg = tag === 'svg';
          const inSvg = !isSvg && !!el.closest('svg');
          const cs = getComputedStyle(el);
          if (!shown(cs)) continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) continue;
          const colors = [cs.backgroundColor, cs.color, cs.borderTopColor, cs.borderLeftColor];
          if (isSvg || inSvg) colors.push(cs.fill, cs.stroke);
          if (colors.includes(SIGNAL)) panelSignals.push(path(el));
        }
        if (panelSignals.length > 2) {
          issues.push({ kind: 'signal-over-2', sel: path(panel), detail: panelSignals.length + ' 处：' + panelSignals.join(' | ') });
        }
      }
    } else {
      issues.push({ kind: 'signal-over-2', sel: 'body', detail: signal.length + ' 处：' + signal.join(' | ') });
    }
  }
  for (const el of document.querySelectorAll('button, .btn, .tabbar label, .seg label, .ev-slot, summary, .fab')) {
    const cs = getComputedStyle(el);
    if (!shown(cs)) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if (r.height < tap - 1 || r.width < tap - 1) {
      issues.push({ kind: 'tap-small', sel: path(el), detail: Math.round(r.width) + '×' + Math.round(r.height) + ' < ' + tap });
    }
  }

  // Ken 2026-12-13：不做朗读
  if (document.body.innerText.includes('朗读') || document.querySelector('[aria-label*="朗读"], [title*="朗读"]')) {
    issues.push({ kind: 'tts-found', sel: 'body', detail: '页面里出现了朗读' });
  }
  // junior 档保留语音输入和图片上传
  if (de.dataset.track === 'junior') {
    if (!document.querySelector('[aria-label="语音输入"]')) issues.push({ kind: 'junior-no-voice', sel: 'body', detail: '缺语音输入' });
    if (!document.querySelector('[aria-label="拍照上传"]')) issues.push({ kind: 'junior-no-photo', sel: 'body', detail: '缺拍照上传' });
  }
  // 知识卡：讲解后必须有「做一做」和「验一验」；审定页里故意缺块的示例标了 data-gate="blocked"
  for (const kc of document.querySelectorAll('.kc')) {
    if (kc.closest('[data-gate="blocked"]')) continue;
    if (!kc.querySelector('.doit')) issues.push({ kind: 'kc-no-doit', sel: path(kc), detail: '缺「做一做」' });
    if (!kc.querySelector('.checkit')) issues.push({ kind: 'kc-no-checkit', sel: path(kc), detail: '缺「验一验」' });
  }

  return { issues, checked, tap, signal: signal.length };
})`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    this.waiters = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id) {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message));
        else p.resolve(msg.result);
      } else {
        this.waiters = this.waiters.filter((w) => {
          if (w.method !== msg.method || w.sessionId !== msg.sessionId) return true;
          w.resolve(msg.params);
          return false;
        });
      }
    });
  }
  send(method, params = {}, sessionId) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }
  once(method, sessionId) {
    return new Promise((resolve) => this.waiters.push({ method, sessionId, resolve }));
  }
}

async function launch() {
  const chrome =
    process.env.CHROME_PATH ||
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (!existsSync(chrome)) throw new Error('找不到 Chrome：' + chrome);
  const profile = mkdtempSync(path.join(process.env.WF_TMP || os.tmpdir(), 'wf-chrome-'));
  const proc = spawn(
    chrome,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--hide-scrollbars',
      '--force-color-profile=srgb',
      '--allow-file-access-from-files',
      '--mute-audio',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    proc.stderr.on('data', (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) resolve(m[1]);
    });
    proc.on('exit', (code) => reject(new Error('Chrome 退出，代码 ' + code + '\n' + buf)));
    setTimeout(() => reject(new Error('Chrome 启动超时\n' + buf)), 30000);
  });
  return { proc, wsUrl, profile };
}

async function main() {
  const filters = process.argv.slice(2);
  const shots = filters.length
    ? SHOTS.filter((s) => filters.some((f) => s.name.startsWith(f)))
    : SHOTS;
  if (!shots.length) throw new Error('没有匹配的截图项');
  mkdirSync(outDir, { recursive: true });

  const { proc, wsUrl, profile } = await launch();
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve);
    ws.addEventListener('error', reject);
  });
  const cdp = new CDP(ws);

  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (method, params) => cdp.send(method, params, sessionId);
  await S('Page.enable');
  await S('Runtime.enable');
  await S('DOM.enable');
  await S('CSS.enable');

  const report = [];
  let bad = 0;
  for (const shot of shots) {
    const file = path.join(wfDir, shot.file);
    if (!existsSync(file)) {
      console.log(`缺文件  ${shot.file}`);
      report.push({ name: shot.name, missing: shot.file });
      bad++;
      continue;
    }
    const dpr = shot.dpr || 1;
    await S('Emulation.setDeviceMetricsOverride', {
      width: shot.w,
      height: shot.h,
      deviceScaleFactor: dpr,
      mobile: shot.w < 700,
    });
    const loaded = cdp.once('Page.loadEventFired', sessionId);
    await S('Page.navigate', { url: pathToFileURL(file).href });
    await loaded;
    await sleep(1200); // 等到站点亮播完
    for (const sel of shot.click || []) {
      const res = await S('Runtime.evaluate', {
        expression: `(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return 'not-found'; el.click(); return 'ok'; })()`,
        returnByValue: true,
      });
      if (res.result.value !== 'ok') console.log(`  ${shot.name}: 点不到 ${sel}`);
      await sleep(250);
    }
    const check = await S('Runtime.evaluate', {
      expression: `${CHECK}(${!!shot.full})`,
      returnByValue: true,
      awaitPromise: true,
    });
    const { issues, checked, tap, signal } = check.result.value;
    // 实际渲染用的字体（Node 侧通过 CDP 查询平台字体；需先 DOM.getDocument 让当前文档进入 DOM 树）
    await S('DOM.getDocument', { depth: 0 });
    const fontsFor = async (expr) => {
      try {
        const ev = await S('Runtime.evaluate', { expression: expr, returnByValue: false });
        if (!ev.result || !ev.result.objectId) return null;
        const { nodeId } = await S('DOM.requestNode', { objectId: ev.result.objectId });
        if (!nodeId) return null;
        const { fonts } = await S('CSS.getPlatformFontsForNode', { nodeId });
        return fonts.map((f) => f.familyName + '×' + f.glyphCount).join('、') || null;
      } catch {
        return null;
      }
    };
    const LEAF = "(() => { for (const el of document.querySelectorAll('body *')) { if (!el.children.length && el.textContent.trim() && el.getBoundingClientRect().width > 0) return el; } return null; })()";
    const fonts = {
      body: await fontsFor(LEAF),
      quote: await fontsFor("document.querySelector('.quote, .serif')"),
    };
    const params = { format: 'png', captureBeyondViewport: !!shot.full };
    if (shot.full) {
      const m = await S('Page.getLayoutMetrics');
      params.clip = {
        x: 0,
        y: 0,
        width: Math.ceil(m.cssContentSize.width),
        height: Math.ceil(m.cssContentSize.height),
        scale: 1,
      };
    }
    const { data } = await S('Page.captureScreenshot', params);
    const out = path.join(outDir, shot.name + '.png');
    writeFileSync(out, Buffer.from(data, 'base64'));
    report.push({
      name: shot.name,
      file: path.relative(process.cwd(), out),
      viewport: `${shot.w}×${shot.h}`,
      dpr,
      full: !!shot.full,
      textNodes: checked,
      tap,
      signal,
      fonts,
      issues,
    });
    if (issues.length) {
      bad++;
      console.log(`有问题  ${shot.name}  ${shot.w}×${shot.h}  ${issues.length} 条`);
      for (const i of issues) console.log(`    [${i.kind}] ${i.sel}  ${i.detail}`);
    } else {
      console.log(
        `通过    ${shot.name}  ${shot.w}×${shot.h}${dpr > 1 ? ' @' + dpr + 'x' : ''}${shot.full ? ' 整页' : ''}  文字节点 ${checked}  signal ${signal}`,
      );
    }
  }

  // 报告按截图名合并：只跑一部分时，其余截图的旧结果保留
  const reportPath = path.join(outDir, 'report.json');
  const byName = new Map();
  try {
    for (const e of JSON.parse(readFileSync(reportPath, 'utf8'))) if (e && e.name) byName.set(e.name, e);
  } catch {}
  for (const e of report) byName.set(e.name, e);
  const order = SHOTS.map((s) => s.name);
  const merged = [...byName.values()].sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
  writeFileSync(reportPath, JSON.stringify(merged, null, 2) + '\n');

  const total = merged.filter((e) => !e.missing).length;
  const totalBad = merged.filter((e) => e.missing || (e.issues && e.issues.length)).length;
  console.log(`\n本次 ${shots.length} 张，有问题 ${bad} 张。累计 ${total} 张，有问题 ${totalBad} 张。报告：${path.relative(process.cwd(), reportPath)}`);
  const f = report.find((e) => e.fonts && e.fonts.body);
  if (f) console.log(`实际渲染字体  正文：${f.fonts.body}  原话：${f.fonts.quote || '（这一张没有原话）'}`);
  ws.close();
  proc.kill();
  await sleep(300);
  try {
    const { rmSync } = await import('node:fs');
    rmSync(profile, { recursive: true, force: true });
  } catch {}
  process.exit(bad ? 1 : 0);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(2);
});
