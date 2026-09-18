# -*- coding: utf-8 -*-
"""v2.9.0 验证套件（v2.8.2 起入仓 tools/）：
   ① 抽内联 script → node --check（语法）
   ② 注入 DOM 断言 → headless Chrome --dump-dom 取回 @@PASS/FAIL 行
   ③ headless Chrome --enable-logging 抓 Uncaught 运行时错误
所有临时产物放仓库外的 _verify/，绝不放仓库目录（防 wrangler 上传泄漏）。
"""
import io
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
# 路径全部相对本脚本：临时产物一律进系统临时目录，绝不落进仓库
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
REPO = os.path.join(ROOT, "public")
VDIR = tempfile.mkdtemp(prefix="hr_verify_")
PROF = tempfile.mkdtemp(prefix="hr_prof_")


def _first(*cands):
    for c in cands:
        if os.path.exists(c):
            return c
    return shutil.which(os.path.basename(cands[-1])) or cands[-1]


PY = sys.executable
NODE = _first(r"C:/Users/kuang/.workbuddy/binaries/node/versions/22.22.2-3/node.exe", "node")
CHROME = _first(r"C:/Program Files/Google/Chrome/Application/chrome.exe",
                r"C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
                "chrome", "msedge")


# 每次跑前清空 Chrome profile：否则 localStorage 里的 done/补记 会串场
src = io.open(REPO + "/index.html", encoding="utf-8").read()
for f in ("背景图片.jpg",):
    shutil.copyfile(REPO + "/" + f, VDIR + "/" + f)
io.open(VDIR + "/index.html", "w", encoding="utf-8", newline="").write(src)

# ── ① node --check ──
m = re.search(r"<script>(.*?)</script>", src, re.S)
io.open(VDIR + "/inline.js", "w", encoding="utf-8", newline="\n").write(m.group(1))
p = subprocess.run([NODE, "--check", VDIR + "/inline.js"], capture_output=True)
print("[1] node --check  exit=%d" % p.returncode)
if p.returncode:
    print(p.stderr.decode("utf-8", "replace")[:1500])

# ── ② DOM 断言 ──
ASSERT = r"""
<script>
(function(){
  function q(s,r){ return Array.prototype.slice.call((r||document).querySelectorAll(s)); }
  var L=[];
  function t(n,c,x){ L.push((c?'PASS':'FAIL')+' | '+n+' | '+x); }
  t('账本行数=6', q('.lrow').length===6, q('.lrow').length);
  var w=q('#lg-write .sbox').length, l=q('#lg-lsn .sbox').length,
      e=q('#lg-eye .sbox').length, r=q('#lg-err .sbox').length,
      rc=q('#lg-rec .sbox').length, dc=q('#lg-dict .sbox').length;
  t('格子 6/11/3/4/3/22', w===6&&l===11&&e===3&&r===22&&rc===4&&dc===3, [w,l,e,r,rc,dc].join('/'));
  var rl2=q('#lg-rec .slabel'), dl2=q('#lg-dict .slabel');
  t('背诵首/末 06:00 / 20:30', rl2.length===4 && rl2[0].textContent==='06:00'
    && rl2[3].textContent==='20:30', rl2.map(function(x){return x.textContent;}).join('/'));
  t('默写 3 格全 10:00', dl2.length===3 && dl2.every(function(x){return x.textContent==='10:00';}),
    dl2.map(function(x){return x.textContent;}).join('/'));
  t('休息覆盖层存在', !!document.getElementById('restcov') && !!document.getElementById('restSkip'),
    String(!!document.getElementById('restcov')));
  t('toast 在抽屉之上(z>=150)', parseInt(getComputedStyle(document.getElementById('toast')).zIndex,10)>=150,
    getComputedStyle(document.getElementById('toast')).zIndex);
  t('弹窗提示行存在(#alertHint)', !!document.getElementById('alertHint'),
    String(!!document.getElementById('alertHint')));
  t('早读账本行含 06:00', (document.getElementById('lg-rec').parentNode.textContent.indexOf('06:00')>=0),
    'rec row text');
  /* 注意：主脚本是 IIFE，SLOTS/LSNS/ERS 都不是全局，断言只能用 DOM；
     需要断言内部状态时走 verify2_hourly.py 的 window.__T 钩子。 */
  var ll=q('#lg-lsn .slabel');
  t('听说首/末格 10:00 / 20:00', ll.length===11 && ll[0].textContent==='10:00'
    && ll[ll.length-1].textContent==='20:00',
    ll.length+' 格: '+ll[0].textContent+' / '+ll[ll.length-1].textContent);
  var lx=document.getElementById('nx-lsn');
  t('nx-lsn 有值', !!lx && (lx.textContent||'').length>0, lx ? lx.textContent : 'missing');
  t('stat 总数 27', document.getElementById('stat').textContent.indexOf('/27')>=0,
    document.getElementById('stat').textContent);
  t('err 网格 compact', !!document.querySelector('.lgrid.compact'));
  t('补记按钮=1', q('.lcount .addbtn').length===1, q('.lcount .addbtn').length);
  t('btnErr 文案', document.getElementById('btnErr').textContent==='🔁 错题提醒',
    document.getElementById('btnErr').textContent);
  t('legend=6', q('.legend .lg').length===6, q('.legend .lg').length);
  t('stat 含错题', document.getElementById('stat').textContent.indexOf('错题')>=0,
    document.getElementById('stat').textContent);
  var lb=q('#lg-err .slabel');
  t('首格 10:00（22 格）', lb.length===22 && lb[0].textContent==='10:00',
    lb.length+' 格: '+lb[0].textContent);
  t('末格 20:30', lb[lb.length-1].textContent==='20:30', lb[lb.length-1].textContent);
  t('错题网格步长 30min', lb[0].textContent==='10:00' && lb[1].textContent==='10:30'
    && lb[2].textContent==='11:00', lb[0].textContent+'/'+lb[1].textContent+'/'+lb[2].textContent);
  t('now', true, new Date().toString());
  var nx=document.getElementById('nx-err').textContent;
  t('err NEXT ∈ 30min 网格', nx==='明日 10:00' || /^(1\d|2[01]):(00|30)$/.test(nx), nx);
  t('nums=1..12', document.getElementById('nums').textContent==='123456789101112',
    document.getElementById('nums').textContent);
  t('band 段=12', q('#band > path').length===12, q('#band > path').length);
  t('band 颜色只用 4 色',
    (function(){ var s={}; q('#band > path').forEach(function(p){s[p.getAttribute('stroke')]=1;});
      var k=Object.keys(s); return k.length<=4; })(),
    q('#band > path').map(function(p){return p.getAttribute('stroke');}).join(','));
  t('eyes 菱形=3', q('#eyes > g').length===3, q('#eyes > g').length);
  t('d3-side=48', q('#d3side > *').length===48, q('#d3side > *').length);
  /* v3.0.1 收紧：版本号改成「必须是 vX.Y.Z 且与 APP.ver 同源」，
     原来写死 'v2.9.2'，升到 v3.0.0 后这条就一直在假红。 */
  var credit=document.querySelector('.credit');
  var verEl=document.getElementById('btnVer');
  t('页脚版本 = vX.Y.Z', !!verEl && /^v\d+\.\d+\.\d+$/.test(verEl.textContent.trim()),
    verEl ? verEl.textContent : 'missing');
  t('关于面板版本 = 页脚版本',
    !!verEl && document.getElementById('paneAbout').textContent.indexOf(verEl.textContent.trim())>=0,
    verEl ? verEl.textContent : 'missing');
  var sub=document.querySelector('.sub');
  t('副标题含「听说 每小时」', !!sub && sub.textContent.indexOf('听说 每小时')>=0,
    sub ? sub.textContent : 'missing');
  t('副标题含「错题 每 30min」', !!sub && sub.textContent.indexOf('错题 每 30min')>=0,
    sub ? sub.textContent : 'missing');
  t('副标题含「背诵 4 次」与「休息 每 20min」', !!sub && sub.textContent.indexOf('背诵 4 次')>=0
    && sub.textContent.indexOf('休息 每 20min')>=0, sub ? sub.textContent : 'missing');
  /* v3.0.1：休息日文案不许再硬编码 */
  var rc=document.querySelector('.sub .chip.rest');
  t('副标题休息日 chip 有值', !!rc && /(周[日一二三四五六]+休|每天都不休)/.test(rc.textContent),
    rc ? rc.textContent : 'missing');
  t('休息日横幅非硬编码', document.getElementById('restbar').textContent.indexOf('周三/周六')<0,
    document.getElementById('restbar').textContent);
  /* v3.0.1：休息日账本原来 pointer-events:none 完全点不动 */
  t('休息日账本仍可点',
    (function(){ document.body.classList.add('is-rest');
      var pe=getComputedStyle(document.querySelector('.ledger')).pointerEvents;
      document.body.classList.remove('is-rest'); return pe!=='none'; })(), '');
  var lgs=q('.legend .lg').map(function(e){ return e.textContent; });
  t('图例含 写作/听说/眼操/背诵默写',
    lgs.filter(function(x){ return /科目写作|英语听说|眼保健操|背诵默写/.test(x); }).length===4,
    lgs.join('/'));
  /* 交互冒烟：勾第一格 → 行内计数 1 + done 态；再点一次撤销 */
  var box=document.querySelector('#lg-err .sbox'), b=box.querySelector('.sbtn');
  b.click();
  t('勾第一格 → lc-err=1', document.getElementById('lc-err').textContent==='1',
    document.getElementById('lc-err').textContent);
  t('勾第一格 → done 态', box.classList.contains('done'), box.className);
  t('勾第一格 → stat 错题 1', document.getElementById('stat').innerHTML.indexOf('错题 <b>1</b>')>=0,
    document.getElementById('stat').innerHTML);
  b.click();
  t('再点撤销 → lc-err=0', document.getElementById('lc-err').textContent==='0',
    document.getElementById('lc-err').textContent);
  /* 补记 */
  document.querySelector('.lcount .addbtn').click();
  t('补记 → ex-err 文案', document.getElementById('ex-err').textContent===' · 补记 1 次',
    document.getElementById('ex-err').textContent);
  t('补记 → stat 错题 1', document.getElementById('stat').innerHTML.indexOf('错题 <b>1</b>')>=0,
    document.getElementById('stat').innerHTML);
  /* v2.9.1 回归：页脚分子必须把「英语听说」算进去
     （分母 20 = 写作 6 + 眼操 3 + 听说 11；todayStats() 只遍历 SLOTS 时分子封顶 9） */
  var lbox=document.querySelector('#lg-lsn .sbox'), lbtn=lbox.querySelector('.sbtn');
  lbtn.click();
  t('听说打勾 → lc-lsn=1', document.getElementById('lc-lsn').textContent==='1',
    document.getElementById('lc-lsn').textContent);
  t('听说打勾 → 页脚 今日 <b>1</b>/27',
    document.getElementById('stat').innerHTML.indexOf('今日 <b>1</b>/27')>=0,
    document.getElementById('stat').innerHTML);
  lbtn.click();
  t('听说撤销 → 页脚回 今日 <b>0</b>/27',
    document.getElementById('stat').innerHTML.indexOf('今日 <b>0</b>/27')>=0,
    document.getElementById('stat').innerHTML);
  /* 独立开关 */
  document.getElementById('btnErr').click();
  t('关错题 → 文案', document.getElementById('btnErr').textContent==='🔕 错题已关',
    document.getElementById('btnErr').textContent);
  document.getElementById('btnErr').click();
  /* ═══ v3.0.1 · 设置 / 更新日志 / 数据追溯 ═══ */
  document.getElementById('btnSet').click();
  t('抽屉可打开', document.getElementById('drawer').classList.contains('show'),
    document.getElementById('drawer').className);
  t('墨条已定位（宽度 > 0）', parseFloat(document.getElementById('tind').style.width)>0,
    document.getElementById('tind').style.width);
  t('设置面板 7 个星期按钮', q('#setWeeks .wd').length===7, q('#setWeeks .wd').length);
  t('设置面板休息日高亮 = 种子那天', q('#setWeeks .wd.on').length===1, q('#setWeeks .wd.on').length);
  t('设置面板有音量滑杆', !!document.getElementById('setVol'), String(!!document.getElementById('setVol')));
  t('设置面板有稍后提醒分段控件', q('#setSnooze button').length===4, q('#setSnooze button').length);
  t('设置面板有休息提醒开关', !!document.getElementById('setRestOn'),
    String(!!document.getElementById('setRestOn')));
  t('设置面板有保留时长下拉', !!document.getElementById('setKeep'), String(!!document.getElementById('setKeep')));
  t('「恢复出厂」按钮存在', !!document.getElementById('setFactory'), String(!!document.getElementById('setFactory')));
  t('旧「清空数据」已拆成「清空记录」', !document.getElementById('setClear') &&
    !!document.getElementById('setClearRec'), String(!!document.getElementById('setClearRec')));
  /* v3.0.1：数据留存可追溯 —— 上面每一次打勾 / 撤销 / 补记都必须落进事件日志 */
  var si=document.getElementById('storeInfo').textContent;
  t('事件日志已积累（打勾/撤销/补记都记）', /日志 [1-9]\d* 条/.test(si), si);
  t('页脚显示保留策略与本地占用', /保留 \d+ 天 · [\d.]+ ?(B|KB)/.test(si), si);
  /* 事件流筛选 */
  document.getElementById('tabHist').click();
  var fbtns=q('#paneHist .fbtn');
  t('事件流有 7 个筛选', fbtns.length===7, fbtns.map(function(b){return b.textContent;}).join('|'));
  fbtns[1].click();
  var on=q('#paneHist .fbtn.on');
  t('点「完成」筛选后高亮且唯一', on.length===1 && on[0].getAttribute('data-f')==='done',
    on.length ? on[0].getAttribute('data-f') : 'none');
  t('切换筛选后事件流仍在', q('#paneHist .stream').length===1, q('#paneHist .stream').length);
  /* 更新日志：折叠 + 分类 */
  document.getElementById('tabAbout').click();
  var det=q('#paneAbout details.logv');
  t('更新日志是折叠条目（>=10 版）', det.length>=10, det.length);
  t('最新版默认展开', !!det[0] && det[0].open===true, det[0] ? String(det[0].open) : 'none');
  t('其余版本默认折叠', det.slice(1).every(function(d){ return !d.open; }),
    det.slice(1).filter(function(d){ return d.open; }).length+' 个未折叠');
  t('日志有分类标签', q('#paneAbout .klabel').length>0, q('#paneAbout .klabel').length);
    var d=document.createElement('div'); d.id='TESTOUT';
  d.textContent='\n@@'+L.join('\n@@')+'\n';
  document.body.appendChild(d);
})();
</script>
"""
# ── 确定性（v3.0.1）─────────────────────────────────────────────
# 休息日从 v3.0.0 起是「可在设置里改」的（默认周三/周六）。套件若跑在周三或周六，
# isOffDay() 会整日短路 —— checkFire 不响、现在条说「休息日」，几十条断言集体假红。
# 修法：在 <head> 里抢先写 localStorage，把休息日设成今天以外的某一天。
_JS_TODAY = (time.localtime().tm_wday + 1) % 7      # Python Mon=0 → JS getDay() Sun=0
_OFFSEED = (_JS_TODAY + 4) % 7                      # +4 保证 ≠ 今天
_WK = "\u65e5\u4e00\u4e8c\u4e09\u56db\u4e94\u516d"
_SEED = ('<script>try{localStorage.setItem("rr_offdays","%d");}catch(e){}</script>' % _OFFSEED)
probe = src.replace('<meta charset="utf-8">', '<meta charset="utf-8">' + _SEED, 1)
assert _SEED in probe, "休息日种子注入失败（<meta charset> 锚点没了？）"
probe = probe.replace("</body>", ASSERT + "</body>")
print("[0] \u4f11\u606f\u65e5\u79cd\u5b50 = \u5468%s（\u4eca\u5929 \u5468%s）" % (_WK[_OFFSEED], _WK[_JS_TODAY]))
io.open(VDIR + "/verify.html", "w", encoding="utf-8", newline="").write(probe)

def run_chrome(url, dump=True, log=False, budget=4000):
    cmd = [CHROME, "--headless=new", "--disable-gpu", "--no-sandbox",
           "--user-data-dir=" + PROF, "--virtual-time-budget=%d" % budget]
    if dump: cmd.append("--dump-dom")
    if log: cmd += ["--enable-logging=stderr", "--log-level=0"]
    cmd.append(url)
    r = subprocess.run(cmd, capture_output=True)
    return r.stdout.decode("utf-8", "replace"), r.stderr.decode("utf-8", "replace")

print("\n[2] DOM 断言")
dom, err = run_chrome("file:///" + VDIR + "/verify.html")
lines = [x for x in dom.splitlines() if x.startswith("@@")]
if not lines:
    print("  !! 没抓到 @@ 行（dump-dom 失败？）len(dom)=%d" % len(dom))
    print(dom[:800])
for x in lines:
    print("  " + x[2:])
fails = [x for x in lines if x.startswith("@@FAIL")]
print("  合计 %d 条，FAIL %d 条" % (len(lines), len(fails)))

print("\n[3] 运行时错误（headless console）")
dom2, err2 = run_chrome("file:///" + VDIR + "/index.html", dump=False, log=True)
bad = [l for l in err2.splitlines()
       if ("CONSOLE" in l and ("Uncaught" in l or "ReferenceError" in l or "TypeError" in l))
       or "SEVERE" in l]
if bad:
    for l in bad[:20]: print("  " + l[:200])
else:
    print("  无 Uncaught / ReferenceError / TypeError ✓")
