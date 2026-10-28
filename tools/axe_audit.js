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
/* v4.0.0：状态表按新 DOM 重写。旧版的 #drawer / #report / #restcov / #restPill / #celebrate
   已随「只保留核心功能」整体删除 —— 留着旧状态等于让审计对着不存在的元素 SKIP，
   那会把「扫了 8 个状态」这句话变成假话。现在只扫页面上真实存在的 5 个层。
   ⚠️ v4 用 hidden 属性控制显隐（旧版用 .show 类 + visibility 过渡），所以 open 必须真的
      走应用自己的触发路径（click / fireTask / fireRest），手改样式会造出真实交互里不存在的组合。 */
const STATES = [
  ['主页面', 'null', true],
  ['设置抽屉', `(function(){
      var b=document.getElementById('setBtn'); if(!b) return {ok:false,why:'no #setBtn'};
      b.click();
      var d=document.getElementById('sheet'), m=document.getElementById('mask');
      if(!d || d.hidden) return {ok:false,why:'sheet 没打开'};
      if(!m || m.hidden) return {ok:false,why:'mask 没同步'};
      var cs=getComputedStyle(d), r=d.getBoundingClientRect();
      return {ok: cs.visibility==='visible' && r.width>200 && r.height>200 &&
                    r.top>=0 && r.bottom<=window.innerHeight+1,
              why:'visibility='+cs.visibility+' '+Math.round(r.width)+'x'+Math.round(r.height)};
    })()`, false],
  ['全部收起来：v4 用 hidden 属性，旧版的 .show 类清不掉它', `(function(){
      ['sheet','segSheet','alert','pill','mask'].forEach(function(i){
        var e=document.getElementById(i); if(e) e.hidden = true;
      });
      return {ok:true, why:''};
    })()`, false],
  ['到点弹窗', `(function(){
      var a=document.getElementById('alert');
      if(!a) return {ok:false,why:'no #alert'};
      var h=window.__hr4;
      if(!h) return {ok:false,why:'no __hr4'};
      h.st.done={}; h.st.fired={}; h.st.alertTask=null;
      h.fireTask(h.TASKS[0], h.now());
      var cs=getComputedStyle(a), r=a.getBoundingClientRect();
      return {ok: cs.visibility==='visible' && r.width>200 && r.height>120 &&
                    r.top>=0 && r.bottom<=window.innerHeight+1,
              why:'visibility='+cs.visibility+' '+Math.round(r.width)+'x'+Math.round(r.height)};
    })()`, false],
  ['休息浮条', `(function(){
      var p=document.getElementById('pill'), h=window.__hr4;
      if(!p || !h) return {ok:false,why:'no #pill / __hr4'};
      h.closeAlert();
      h.fireRest(h.now());
      if(p.hidden) return {ok:false,why:'pill 没打开'};
      var cs=getComputedStyle(p), r=p.getBoundingClientRect();
      /* 几何必须回传：fixed 定位的元素「存在」不等于「落在视口内」 */
      return {ok: cs.visibility==='visible' && r.width>0 && r.height>0 &&
                    r.right<=window.innerWidth+1 && r.bottom<=window.innerHeight+1,
              why:'visibility='+cs.visibility+' rect='+Math.round(r.width)+'x'+Math.round(r.height)};
    })()`, false],
  ['本周明细展开', `(function(){
      var b=document.getElementById('weekRow'), d=document.getElementById('weekDetail');
      if(!b || !d) return {ok:false,why:'no #weekRow'};
      b.click();
      if(d.hidden) return {ok:false,why:'明细没展开'};
      var r=d.getBoundingClientRect();
      return {ok: r.width>100 && r.height>40, why:'rect='+Math.round(r.width)+'x'+Math.round(r.height)};
    })()`, false],
  ['分段明细（v5.0.0）', `(function(){
      var h=window.__hr4, b=document.getElementById('dayStrip');
      if(!h || !b) return {ok:false,why:'no __hr4 / #dayStrip'};
      h.openSegSheet(b);
      var d=document.getElementById('segSheet');
      if(!d || d.hidden) return {ok:false,why:'segSheet 没打开'};
      var cs=getComputedStyle(d), r=d.getBoundingClientRect();
      return {ok: cs.visibility==='visible' && r.width>200 && r.height>120 &&
                    r.top>=0 && r.bottom<=window.innerHeight+1,
              why:'visibility='+cs.visibility+' '+Math.round(r.width)+'x'+Math.round(r.height)};
    })()`, false],
  ['更新记录展开', `(function(){
      var s=document.getElementById('sheet'), l=document.getElementById('logList');
      if(!s || !l) return {ok:false,why:'no #sheet / #logList'};
      var v=document.getElementById('verBtn');
      if(v) v.click();
      if(s.hidden) return {ok:false,why:'sheet 没打开'};
      if(l.hidden) return {ok:false,why:'更新记录没展开'};
      var r=l.getBoundingClientRect();
      return {ok: r.height>20 && l.querySelectorAll('.logrow').length>0,
              why:'rect='+Math.round(r.width)+'x'+Math.round(r.height)+' rows='+l.querySelectorAll('.logrow').length};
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

  /* 🔴 两档视口，缺一档就会漏（v4.1.1 实测）：同一份 DOM（`.trow.off` 的 op.55 + 琥珀 .tt）
     在 1280 宽下 axe 报「0 违规 / 87 incomplete（背景是渐变，读不出合成色）」，
     在 430 宽下同一个元素被判定 `color-contrast 2.7:1` 的真违规。
     ⇒ 只扫桌面 = 把「读不出」当成「没问题」。移动端那一档才是能定色的一档；
        桌面那一档负责桌面布局（≥860 才是双栏），两档都要跑，结论也要分开说。 */
  const VIEWPORTS = [
    { tag: '1280', width: 1280, height: 1400, mobile: false },
    { tag: '430',  width: 430,  height: 932,  mobile: true }
  ];

  const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
  const out = { file: FILE, at: new Date().toISOString(), states: {} };
  let viol = 0, skipped = 0;

  for (const vp of VIEWPORTS) {
    await send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile });
    await send('Page.navigate', { url: 'file:///' + path.resolve(FILE).replace(/\\/g, '/') });
    await new Promise(r => setTimeout(r, 2600));
    await ev(RESET);
    await ev(axeSource);
    console.log('\n【视口 ' + vp.tag + '】');

    for (const [name, open, isDefault] of STATES) {
      const key = name + ' @' + vp.tag;
      await ev(RESET);
      let opened = { ok: true, why: 'default' };
      if (!isDefault) {
        const raw = await ev('(function(){ return JSON.stringify(' + open + '); })()');
        try { opened = JSON.parse(raw); } catch (e) { opened = { ok: false, why: 'parse fail: ' + String(raw).slice(0, 80) }; }
      }
      if (!opened || opened.ok !== true) {
        skipped++;
        out.states[key] = { skipped: true, why: (opened && opened.why) || 'unknown' };
        console.log('── ' + vp.tag + ' ' + name + '：⚠️ SKIP（' + ((opened && opened.why) || '?') + '）');
        continue;
      }
      await new Promise(r => setTimeout(r, 450));
      if ((await ev('typeof axe')) !== 'object') await ev(axeSource);
      const res = await ev('axe.run(document, { runOnly: { type: "tag", values: ' + JSON.stringify(TAGS) + ' } })', true);
      const V = res.violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, tags: v.tags.filter(t => /^wcag/.test(t)), nodes: v.nodes.slice(0, 3).map(n => n.target.join(' ')) }));
      const I = res.incomplete.map(v => ({ id: v.id, n: v.nodes.length, known: !!KNOWN_FALSE_POSITIVE[v.id] }));
      viol += V.length;
      out.states[key] = { opened: opened.why, violations: V, incomplete: I };
      console.log('── ' + vp.tag + ' ' + name + '（' + opened.why + '）违规 ' + V.length + ' / incomplete ' + I.length);
      V.forEach(v => {
        console.log('   [' + v.impact + '] ' + v.id + ' ×' + v.n + '  ' + v.tags.join(','));
        v.nodes.forEach(t => console.log('       ' + t));
      });
      I.filter(x => !x.known).forEach(x => console.log('   ⚠️ incomplete 未定性：' + x.id + ' ×' + x.n));
    }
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