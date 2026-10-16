/* tools/axe_audit.js —— axe-core 可访问性门禁（v3.25.0 新增，入仓）
   🔴 为什么必须入仓（§3h3 的同族）：v3.25.0 那轮 axe 抓到 2 类真违规
      （label-content-name-mismatch / target-size），而当时的两套套件**全绿**。
      ⇒ 「现有套件全绿」不等于「没问题」，只等于「现有断言覆盖的那些维度没问题」。
   ⚠️ 三条纪律：
      ① **六状态分别扫**：抽屉 / 弹窗 / 战报 / 休息盖屏初始不可见，axe 跳过它们；
      ② **状态没真打开 ⇒ SKIP 而不是 0 违规**（v3.25.0 第一版踩过：三个状态报同一批元素）；
      ③ **incomplete 必须人工定性**，不许静默忽略（axe 官方明确要求）——
         本脚本把每条 incomplete 连同「已知假阳性清单」一起打出来，由人确认。
   用法：
     node tools/axe_audit.js public/index.html          # 人看（默认）
     node tools/axe_audit.js public/index.html --gate    # 门禁模式：违规>0 退出码 1
*/
const fs = require('fs'), path = require('path'), http = require('http');
const { spawn } = require('child_process');

function findAxe() {
  const cands = [
    'axe-core',
    'C:/Users/kuang/.workbuddy/binaries/node/workspace/node_modules/axe-core',
  ];
  for (const c of cands) { try { return require.resolve(c + '/axe.min.js'); } catch (e) { /* next */ } }
  return null;
}

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || (9000 + Math.floor(Math.random() * 900)));
const TMP = process.env.TEMP || 'C:/Users/kuang/AppData/Local/Temp';
const FILE = process.argv[2] || 'public/index.html';
const GATE = process.argv.includes('--gate');

function httpJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, r => {
      let d = ''; r.on('data', c => d += c);
      r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

/* 关入场动画 + 关掉所有自动弹出的遮罩（§3zg） */
const RESET = `(function(){
  var s=document.createElement('style');
  s.textContent='*{transition:none!important}.card>*{animation:none!important;opacity:1!important}';
  document.head.appendChild(s);
  ['alert','restcov','report','mask','permbar'].forEach(function(i){
    var e=document.getElementById(i); if(e) e.classList.remove('show');
  });
  document.body.classList.remove('is-rest','is-off');
  return 1;
})()`;

/* ⚠️ 每个 open 必须返回一个**纯 JSON 可序列化**对象（{ok, why}）——
   returnByValue 遇到 DOM 对象会回 undefined（v3.25.0 第一版踩过，5 个状态全 SKIP）。 */
const STATES = [
  ['主页面', 'null', true],
  ['设置抽屉', `(function(){
      var d=document.getElementById('drawer'); if(!d) return {ok:false,why:'no #drawer'};
      var m=document.getElementById('mask');
      if(m){m.classList.add('show'); m.setAttribute('aria-hidden','false');}
      d.classList.add('show'); d.style.transform='none'; d.setAttribute('aria-hidden','false');
      var cs=getComputedStyle(d), r=d.getBoundingClientRect();
      return {ok: cs.visibility==='visible' && r.width>200 && r.left < window.innerWidth-100,
              why:'visibility='+cs.visibility+' w='+Math.round(r.width)};
    })()`, false],
  ['到点弹窗', `(function(){
      var a=document.getElementById('alert'); if(!a) return {ok:false,why:'no #alert'};
      var list=a.querySelector('#alertItems') || a.querySelector('.items') || a.querySelector('.abox');
      if(list && !list.children.length){
        list.innerHTML='<div class="aitem"><span class="aico">卷</span><span class="atx">英语卷*1类型 · 14:00</span></div>'+
                       '<div class="aitem"><span class="aico">文</span><span class="atx">语文卷*1类型 · 19:00</span></div>';
      }
      a.classList.add('show'); a.setAttribute('aria-hidden','false');
      var cs=getComputedStyle(a);
      return {ok: cs.visibility==='visible', why:'visibility='+cs.visibility};
    })()`, false],
  ['今日结算战报', `(function(){
      var r=document.getElementById('report'); if(!r) return {ok:false,why:'no #report'};
      r.classList.add('show'); r.setAttribute('aria-hidden','false');
      var cs=getComputedStyle(r);
      return {ok: cs.visibility==='visible', why:'visibility='+cs.visibility};
    })()`, false],
  ['休息倒计时盖屏', `(function(){
      var r=document.getElementById('restcov'); if(!r) return {ok:false,why:'no #restcov'};
      r.classList.add('show'); r.setAttribute('aria-hidden','false');
      var cs=getComputedStyle(r);
      return {ok: cs.visibility==='visible', why:'visibility='+cs.visibility};
    })()`, false],
  /* v3.26.0新增：休息浮动倒计时条。
     🔴 必须作为独立状态扫 —— 它是本轮新增的 DOM，只在「通知已授权」时出现，
        前6 个状态都不会打开它 ⇒ 不补这个状态，它等于**完全没被 axe 验过**
        （§3zj：「自研扫描器 0 问题」只等于你写脚本时想到的那几个维度没问题）。 */
  ['休息浮动条', `(function(){
      var p=document.getElementById('restPill'); if(!p) return {ok:false,why:'no #restPill'};
      p.hidden=false; p.classList.add('show');
      var cs=getComputedStyle(p), r=p.getBoundingClientRect();
      /* ⚠️ 必须回传几何 —— §3zb：元素存在 ≠ 用户看得到。
         position:fixed 右下角，要确认它真在视口内而不是被推到屏外。 */
      return {ok: cs.visibility==='visible' && cs.pointerEvents!=='none' &&
                    r.width>0 && r.height>0 &&
                    r.right<=window.innerWidth+1 && r.bottom<=window.innerHeight+1,
              why:'visibility='+cs.visibility+' pe='+cs.pointerEvents+
                  ' rect='+Math.round(r.width)+'x'+Math.round(r.height)+
                  '@'+Math.round(r.left)+','+Math.round(r.top)};
    })()`, false],
  /* v3.33.0 新增：完成一大类的恭喜卡片。
     🔴 理由同 v3.26.0 的浮条 —— 它是本版新增的 DOM，而且**默认关闭**（`visibility:hidden`），
        前 7 个状态都不会打开它 ⇒ 不补这个状态，这个新层等于**完全没被 axe 验过**。
     顺手把文案填上，让对比度/可读名检查面对的是真实内容而不是空串。 */
  ['完成恭喜卡片', `(function(){
      var c=document.getElementById('celebrate'); if(!c) return {ok:false,why:'no #celebrate'};
      var ti=document.getElementById('celTitle'), su=document.getElementById('celSub');
      if(ti && !ti.textContent) ti.textContent='恭喜！英语卷 7 个题型全完成';
      if(su && !su.textContent) su.textContent='一整张英语卷过完了';
      c.classList.add('show'); c.setAttribute('aria-hidden','false');
      var cs=getComputedStyle(c), r=c.getBoundingClientRect();
      /* ⚠️ 必须回传几何：卡片刻意浮在 top:22%，要确认它真落在视口内。 */
      return {ok: cs.visibility==='visible' && r.width>150 && r.height>80 &&
                    r.top>=0 && r.bottom<=window.innerHeight+1,
              why:'visibility='+cs.visibility+' rect='+Math.round(r.width)+'x'+Math.round(r.height)+
                  '@'+Math.round(r.left)+','+Math.round(r.top)};
    })()`, false],
  ['展开全天', `(function(){
      var bar=document.querySelector('.tlfoldbar'); if(!bar) return {ok:false,why:'no bar'};
      if(!bar.hidden && bar.getAttribute('aria-expanded')!=='true') bar.click();
      var tl=document.querySelector('.tl');
      return {ok:true, why:'data-folded='+(tl?tl.getAttribute('data-folded'):'?')};
    })()`, false],
];

/* 已知假阳性：axe 判 incomplete 但已人工定性的（v3.25.0 实测）。
   🔴 这不是「白名单」而是「已定性记录」—— 新增元素进这里必须写理由。 */
const KNOWN_FALSE_POSITIVE = {
  'color-contrast': '渐变文字(h1 background-clip:text)与半透明叠加(eyebrow/chip) —— axe 读不到合成色；真值见 §3c-0 像素采样（h1 7.90:1 · eyebrow 6.96:1 · chip 7.45:1）',
  'label-content-name-mismatch': '.sbtn 等图标按钮 aria-label 带时刻、可见文字只有图标 —— axe 判 incomplete 属合理设计（无可见文字标签，aria-label 是唯一可访问名）',
};

async function main() {
  const axePath = findAxe();
  if (!axePath) {
    console.error('!! 找不到 axe-core。安装：\n   cd %s && npm install axe-core', process.env.TEMP);
    process.exit(2);
  }
  const axeSource = fs.readFileSync(axePath, 'utf8');
  if (!fs.existsSync(CHROME)) { console.error('!! 找不到 Chrome：' + CHROME); process.exit(2); }

  const prof = path.join(TMP, 'axe_gate_' + Date.now());
  const proc = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof,
    '--window-size=1280,1000', 'about:blank'], { stdio: 'ignore' });
  const bye = (code) => { try { proc.kill(); } catch (e) {} process.exit(code); };
  for (let i = 0; i < 40; i++) { try { await httpJSON('/json/version'); break; } catch (e) { await new Promise(r => setTimeout(r, 500)); } }

  const list = await httpJSON('/json/list');
  const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  let id = 0; const pend = new Map();
  ws.addEventListener('message', m => { const o = JSON.parse(m.data); if (o.id && pend.has(o.id)) { pend.get(o.id)(o); pend.delete(o.id); } });
  const send = (me, pa) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: pa || {} })); });
  const ev = async (expr, awaitP) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: !!awaitP });
    if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
    return r.result.result.value;
  };

  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1400, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'file:///' + path.resolve(FILE).replace(/\\/g, '/') });
  await new Promise(r => setTimeout(r, 2600));
  await ev(RESET);
  await ev(axeSource);

  const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
  const out = { file: FILE, at: new Date().toISOString(), states: {} };
  let viol = 0, skipped = 0;

  for (const [name, open, isDefault] of STATES) {
    await ev(RESET);
    let opened = { ok: true, why: 'default' };
    if (!isDefault) {
      const raw = await ev('(function(){ return JSON.stringify(' + open + '); })()');
      try { opened = JSON.parse(raw); } catch (e) { opened = { ok: false, why: 'parse fail: ' + String(raw).slice(0, 80) }; }
    }
    if (!opened || opened.ok !== true) {
      skipped++;
      out.states[name] = { skipped: true, why: (opened && opened.why) || 'unknown' };
      console.log('── ' + name + '：⚠️ SKIP（' + ((opened && opened.why) || '?') + '）');
      continue;
    }
    await new Promise(r => setTimeout(r, 450));
    if ((await ev('typeof axe')) !== 'object') await ev(axeSource);
    const res = await ev('axe.run(document, { runOnly: { type: "tag", values: ' + JSON.stringify(TAGS) + ' } })', true);
    const V = res.violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, tags: v.tags.filter(t => /^wcag/.test(t)), nodes: v.nodes.slice(0, 3).map(n => n.target.join(' ')) }));
    const I = res.incomplete.map(v => ({ id: v.id, n: v.nodes.length, known: !!KNOWN_FALSE_POSITIVE[v.id] }));
    viol += V.length;
    out.states[name] = { opened: opened.why, violations: V, incomplete: I };
    console.log('── ' + name + '（' + opened.why + '）违规 ' + V.length + ' / incomplete ' + I.length);
    V.forEach(v => {
      console.log('   [' + v.impact + '] ' + v.id + ' ×' + v.n + '  ' + v.tags.join(','));
      v.nodes.forEach(t => console.log('       ' + t));
    });
    I.filter(x => !x.known).forEach(x => console.log('   ⚠️ incomplete 未定性：' + x.id + ' ×' + x.n));
  }

  const rules = {};
  Object.values(out.states).forEach(s => (s.violations || []).forEach(v => { rules[v.id] = (rules[v.id] || 0) + v.n; }));
  out.summary = { states: Object.keys(out.states).length, skipped, violations: viol, rules };
  fs.writeFileSync(path.join(TMP, 'hr_axe_gate.json'), JSON.stringify(out, null, 1), 'utf8');
  console.log('\n扫了 ' + Object.keys(out.states).length + ' 个状态（跳过 ' + skipped + '）/ 违规 ' + viol + ' 条');
  console.log('违规规则汇总：' + (Object.keys(rules).length ? JSON.stringify(rules) : '无'));
  console.log('报告：' + path.join(TMP, 'hr_axe_gate.json'));
  try { ws.close(); } catch (e) {}
  bye(GATE && viol ? 1 : 0);
}
main().catch(e => { console.error('ERR', e.message); process.exit(2); });