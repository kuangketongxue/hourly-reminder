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
  t('账本行数=4', q('.lrow').length===4, q('.lrow').length);
  var w=q('#lg-write .sbox').length, l=q('#lg-lsn .sbox').length,
      e=q('#lg-eye .sbox').length, r=q('#lg-err .sbox').length;
  t('格子 6/11/3/22', w===6&&l===11&&e===3&&r===22, [w,l,e,r].join('/'));
  /* 注意：主脚本是 IIFE，SLOTS/LSNS/ERS 都不是全局，断言只能用 DOM；
     需要断言内部状态时走 verify2_hourly.py 的 window.__T 钩子。 */
  var ll=q('#lg-lsn .slabel');
  t('听说首/末格 10:00 / 20:00', ll.length===11 && ll[0].textContent==='10:00'
    && ll[ll.length-1].textContent==='20:00',
    ll.length+' 格: '+ll[0].textContent+' / '+ll[ll.length-1].textContent);
  var lx=document.getElementById('nx-lsn');
  t('nx-lsn 有值', !!lx && (lx.textContent||'').length>0, lx ? lx.textContent : 'missing');
  t('stat 总数 20', document.getElementById('stat').textContent.indexOf('/20')>=0,
    document.getElementById('stat').textContent);
  t('err 网格 compact', !!document.querySelector('.lgrid.compact'));
  t('补记按钮=1', q('.lcount .addbtn').length===1, q('.lcount .addbtn').length);
  t('btnErr 文案', document.getElementById('btnErr').textContent==='🔁 错题提醒',
    document.getElementById('btnErr').textContent);
  t('legend=5', q('.legend .lg').length===5, q('.legend .lg').length);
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
  /* v2.8.0 收紧：原来只查 body 里出现过 'v2.7'——注释里也有，等于没验 */
  var credit=document.querySelector('.credit');
  t('页脚版本 v2.9.2', !!credit && credit.textContent.indexOf('v2.9.2')>=0,
    credit ? credit.textContent.replace(/\s+/g,' ').trim() : 'missing');
  var sub=document.querySelector('.sub');
  t('副标题含「听说每小时」', !!sub && sub.textContent.indexOf('听说每小时')>=0,
    sub ? sub.textContent : 'missing');
  t('副标题含错题每30min', document.querySelector('.sub').textContent.indexOf('错题每30min')>=0,
    document.querySelector('.sub').textContent);
  var lgs=q('.legend .lg').map(function(e){ return e.textContent; });
  t('图例含 写作/听说/眼操',
    lgs.filter(function(x){ return /科目写作|英语听说|眼保健操/.test(x); }).length===3,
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
  t('听说打勾 → 页脚 今日 <b>1</b>/20',
    document.getElementById('stat').innerHTML.indexOf('今日 <b>1</b>/20')>=0,
    document.getElementById('stat').innerHTML);
  lbtn.click();
  t('听说撤销 → 页脚回 今日 <b>0</b>/20',
    document.getElementById('stat').innerHTML.indexOf('今日 <b>0</b>/20')>=0,
    document.getElementById('stat').innerHTML);
  /* 独立开关 */
  document.getElementById('btnErr').click();
  t('关错题 → 文案', document.getElementById('btnErr').textContent==='🔕 错题已关',
    document.getElementById('btnErr').textContent);
  document.getElementById('btnErr').click();
  var d=document.createElement('div'); d.id='TESTOUT';
  d.textContent='\n@@'+L.join('\n@@')+'\n';
  document.body.appendChild(d);
})();
</script>
"""
probe = src.replace("</body>", ASSERT + "</body>")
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
