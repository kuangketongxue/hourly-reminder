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
import glob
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
# 🔴 node 路径不能钉死版本号。这台机器的便携 node 已经是 22.22.2-6 / 24.11.0，
#    而这里原来写死 22.22.2-3 → _first 找不到就退化成字符串 "node" → PATH 里也没有 node
#    → 套件在第一个 subprocess.run 当场 FileNotFoundError，**门禁等于没跑却容易被当成通过**。
#    改为扫目录取实际存在的最新版，取不到再退回 PATH。
NODE = _first(*sorted(glob.glob(
    os.path.expanduser("~/.workbuddy/binaries/node/versions/*/node.exe")), reverse=True), "node")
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
  /* v3.11.0 护栏：一条**没加空值保护**的断言（例如引用了已删除的元素）会抛 TypeError
     并当场中断整个 IIFE —— 结果是「一条都不吐」。而调用方（人）看到的是
     「合计 0 条，FAIL 0 条」，那读起来就是零失败。实测踩过一次（.dial-note 被删）。
     这里兜住：崩了也要把「崩了」和崩在哪一行留在输出里。 */
  try{
  /* v3.11.0：本套断言跑在**真实时钟**上。若此刻正好落在某档提醒的宽限期内，
     应用会在加载时自动弹出提醒（实测 17:05 命中 17:00 那档）——「未弹出的弹窗不可聚焦」
     这类断言就会从「未弹出」变成「已弹出」。开局先关掉，与「休息日种子」同一纪律：
     先把由时间带来的不确定因素消掉，断言才有意义。 */
  (function(){
    var a=document.getElementById('alert');
    if(a && a.classList.contains('show')){ var k=document.getElementById('alertOk'); if(k) k.click(); }
    var r=document.getElementById('report');
    if(r && r.classList.contains('show')){ var rc=document.getElementById('repClose'); if(rc) rc.click(); }
  })();
  /* ⚠️ 本脚本是**同步**跑完的，而四层覆盖层都有 .3s 淡出 ——
     任何「关掉后 visibility 应该是 hidden」的状态断言，读到的都会是淡出中的**中间态**，
     于是同一条断言会随「关掉」与「断言」之间有没有强制样式重算而时红时绿
     （v3.11.0 实测：可见性过渡修好后，`关掉后战报…不可聚焦` 立刻翻红，就是踩了这个）。
     纪律：**状态断言读终态、动效断言读 CSSOM 规则**，两边分开，别让断言依赖动画时序。
     下面这条探针是唯一一条在「过渡生效」状态下跑的断言（它才是端到端验 CSS 的那条）；
     它一跑完就把四层过渡掐掉，此后所有断言读到的都是终态。 */
  t('v3.11.0 打开结算后「立刻」可见、且 focus 真的进到层里（端到端验可见性过渡那条）',
    (function(){
      var rp=document.getElementById('report'), rr=document.getElementById('repClose'), o={};
      document.getElementById('btnReport').click();
      o.vis=getComputedStyle(rp).visibility;
      rr.focus();
      o.focus=(document.activeElement===rr);
      rr.click();
      window.__visProbe=o;
      return o.vis==='visible' && o.focus; })(),
    '打开瞬间 visibility='+((window.__visProbe||{}).vis)+' · focus 生效='+((window.__visProbe||{}).focus));
  (function(){ ['.alert','.report','.restcov','.drawer'].forEach(function(s){
      var e=document.querySelector(s); if(e) e.style.transition='none'; }); })();
  /* v3.8.0：账本从「四张分组卡片 + 横排方格」改成一条竖向时间轴。
     结构断言换成：任务行 14 + 眼操提示行 2 + 空档刻度 2 + 轴顶 4 枚分组 chip，以及轴的时序本身。
     v3.11.0：眼操退出任务（不再打勾），在轴上是 .tlrow.tipeye 的**提示行**。
     v3.12.0：默写 06:00 → 13:30 入轴，轴范围 06:00–21:00 → 09:00–21:00，
     06/07/08 三个空刻度随之消失（20 行 → 18 行，空档刻度 4 → 2：只剩 09 与 21）。 */
  /* 🔴 v3.23.0：眼操从「提示行」升级成「可打勾任务格」⇒ 这一行的三个数字全变：
     · sbox   18 → **20**（12 整点 + 3 背诵 + 3 默写 + **2 眼操**）
     · tipeye  2 → **0**（眼操不再走 .tlrow.tipeye；那一类现在只服务周三大题层，
              而大题层**只在周三上轴** ⇒ 非周三恒为 0，这是**正确行为**不是 bug）
     · tlrow   3 → **1**（只剩 21:00 那个空档刻度）
     ⚠️ v3.24.0：默写层整层删除 ⇒ 下面这四个数字全部再变一次（**实测读数，非推算**）：
     · sbox   20 → **17**（12 整点 + 3 背诵 + **2 眼操**）
     · 轴行数 21 → **18**
     · tlrow  恒 **1**（只剩 21:00 收工刻度）
     · tipeye 恒 **0**（这一类现在只服务周三大题层，而大题层只在周三上轴）
     ⚠️ 必须同时钉这四个数：只查 sbox===17 会在「别处重复 3 格」时假绿。*/
  /* 🔴 v3.27.0：眼操 2 格 → **1 格**（20:00，用户 2026-10-12 定版）⇒ sbox 17 → **16**、
     轴行数 18 → **17**（实测读数见下面 FAIL 诊断字段）。
     ⚠️ 分母 DAY_TOTAL **仍是 15** —— 眼操本来就不进 ALL（v3.23.0 刻意的设计：
        把它算进完成率会让「完成率 100%」变廉价）。这里变的是**轴上格数**，不是分母。 */
  t('v3.27.0 时间轴 = 16 个任务行（含眼操 1 格 @20:00）+ 0 个提示行 + 1 个空档刻度（21:00 收工）',
    q('.tl > .sbox').length===16 && q('.tl > .tlrow.tipeye').length===0 &&
    q('.tl > .tlrow').length===1,
    'sbox='+q('.tl > .sbox').length+' tipeye='+q('.tl > .tlrow.tipeye').length+
    ' tlrow='+q('.tl > .tlrow').length);
  /* 轴 21 行 = 17 任务 + 2 眼操提示 + 2 空档刻度。v3.13.0 起首行是 06:30 背诵、
     末行是 21:30 背诵（范围外的半点任务由归并循环尾部的 while 追加进轴）。 */
  /* v3.24.0：默写组退场 ⇒ chip 5 枚 → **4 枚**（英语卷 / 语文卷 / 背诵 / 眼保健操）。
     ⚠️ 判据同时钉「id 顺序」与「数量」：只查数量时，顺序错位（eye 插到中间）抓不到。*/
  t('v3.24.0 轴顶 4 枚分组 chip（英语卷 / 语文卷 / 背诵 / 眼保健操）',
    q('.tlhead .gv b').map(function(b){ return b.id; }).join(',')==='lc-ejun,lc-cjun,lc-rec,lc-eye' &&
    q('.tlhead .gnx').length===4,
    q('.tlhead .gv b').map(function(b){ return b.id; }).join(','));
  /* v3.21.0：加 cj（语文卷）。⚠️ 这一条不是「顺手加个变量」——
     少了它，这条断言会在「英语卷 7 格对、语文卷 0 格」时照样通过（总sbox 数对得上）。*/
  var l=q('.sbox.g-lsn').length, e=q('.sbox.g-eye').length,
      rc=q('.sbox.g-rec').length, dc=q('.sbox.g-dict').length,
      ej=q('.sbox.g-ejun').length, cj=q('.sbox.g-cjun').length,
      wd=q('.sbox.g-wd').length, wr=q('.sbox.g-write').length,
      tip=q('.tl > .tlrow.tipeye').length;
  /* v3.15.0：听说(g-lsn) 与突围(g-wd) 应**一个格子都不剩** —— 这两条是「层真的退场了」
     的判据。光查英语卷 11 格不够（英语卷 11 格在「只加不减」时也能成立）。
     ⚠️ 两个类名 g-lsn / g-wd 已不在 ROWS 里，但查询保留 —— 它们恒为 0，
        这正是「层退场」的可执行证据（skill §3h2：标记要与元素解耦）。 */
  /* 🔴 v3.23.0：眼操从「0 格 + 2 行提示」变成「**2 格**」⇒ e 由 0 变 2、tip 由 2 变 0。
     ⚠️ 这是本轮**最关键的一条结构断言**：e===2 证明「眼操真的变成了任务格」，
        而 e===0 && tip===2 证明「眼操还在提示行形态」。两者互斥 ⇒ 不会同时通过。
     ⚠️ 但 sbox 合计必须仍是 20（不是 22）—— 若有人在别处又 push 了一次 EYE_TIPS，
        这条会红（sbox 会变 22）⇒ 防的是「重复渲染」这个我差点犯的错。*/
  /* ⚠️ v3.24.0：dc（默写）由 3 变 0，**并额外加一条「各层之和 === sbox 总数」**——
     只查每层个数时，「某层多 1 格、另一层少 1 格」仍然全绿。
     dc 保留在查询里且期望 0，它是「默写层真的退场了」的可执行证据（§3h2）。*/
  /* 🔴 v3.27.0：眼操 2 → **1** 格 ⇒ 各层之和 17 → **16**（实测 wr/l/e/wd/ej/cj/rc/dc = 0/0/1/0/7/5/3/0）。
     ⚠️ 「各层之和 === sbox 总数」这条交叉校验必须保留 ——
        只查每层个数时，「某层多 1、另一层少 1」仍然全绿（v3.24.0 加它的理由）。*/
  t('v3.27.0 格子 英语卷7/语文卷5/背诵3/眼操1 = 16；默写(g-dict)/听说(g-lsn)/突围(g-wd)各 0 格；无写作行；提示行归零；各层之和 === sbox 总数',
    wr===0 && e===1 && l===0 && wd===0 && ej===7 && cj===5 && rc===3 && dc===0 && tip===0 &&
    (ej+cj+rc+e)===q('.tl > .sbox').length,
    'sbox='+(l+e+wd+ej+cj+rc+dc)+' tipeye='+tip+' 明细wr/l/e/wd/ej/cj/rc/dc='+[wr,l,e,wd,ej,cj,rc,dc].join('/'));
  var rl2=q('.sbox.g-rec .slabel'), dl2=q('.sbox.g-dict .slabel'),
      el2j=q('.sbox.g-ejun .slabel');
  /* v3.13.0：背诵移到 6:30/8:30/21:30 三个窗口外半点；整点 10/13/16 归英语卷 */
  t('v3.13.0 背诵三格 6:30/8:30/21:30',
    rl2.map(function(x){return x.textContent;}).join('/')==='06:30/08:30/21:30',
    rl2.map(function(x){return x.textContent;}).join('/'));
  /* v3.15.0：英语卷从 3 格（10/13/16）扩到 **11 格**（10:00–20:00 每整点）。
     期望值写死成 11 项字符串，不是「11 次循环」—— 时刻错一位就会红。 */
  t('v3.21.0 英语卷 7 格 = 09:00 起每整点（15:00 收尾）',
    el2j.map(function(x){return x.textContent;}).join('/')==='09:00/10:00/11:00/12:00/13:00/14:00/15:00',
    el2j.length+' 格 · '+el2j.map(function(x){return x.textContent;}).join('/'));
  /* 🔴 v3.24.0：默写层整层删除 ⇒ 这条从「3 格全 13:30」翻成**反向断言**：
     「一个 .g-dict 都不剩」（实测 0）。删层时最怕的正是把断言一起删掉——
     那样哪天默写被误加回来，没有任何一条断言会红。⇒ 与 g-lsn / g-wd 同一手法（§3h2）。*/
  t('v3.24.0 默写层已退场（.g-dict 零格；反向断言，防它被误加回来）',
    dl2.length===0, dl2.length+' 格残留');
  /* 🔴 v3.23.0 判据**反向**：旧版断言「提示行里一个复选框都没有」，
     新版必须断言「**任务格里有复选框**」—— 否则改了实现却没改断言，
     这条会静默失去审计价值（它原本正是用来钉「眼操没有勾选框」这个口径的）。
     ⚠️ 时刻期望写死 '10:30/15:30'，不是「2 次循环」—— 时刻错一位就会红。*/
  /* 🔴 v3.27.0：眼操 = **1 个可打勾任务格，时刻 20:00**（用户 2026-10-12 定版：
     「眼保健操只要20点做一次即可，其他的安排都删了」）。实测读数 20:00 · sbtn=1。
     ⚠️ 时刻期望写死字符串而不是「循环 N 次」—— 时刻错一位就会红，
        这正是这条断言的全部审计价值所在。*/
  var el2=q('.sbox.g-eye .slabel');
  t('v3.27.0 眼操 = 1 个**可打勾任务格**，时刻 20:00',
    el2.map(function(x){return x.textContent;}).join('/')==='20:00' &&
    q('.sbox.g-eye .sbtn').length===1,
    el2.map(function(x){return x.textContent;}).join('/')+' sbtn='+q('.sbox.g-eye .sbtn').length);
  /* 🔴 v3.23.0 新增覆盖：打勾**真的能生效**（前面那条只验「有复选框」，
     没验「点了会记上、且不影响分母」—— 这两块是本轮需求的核心，
     零覆盖就会活过一整个版本）。
     ⚠️ 判据分三块，因为它们是**三个独立维度**：
        ① 打勾生效：点一下 ⇒ .sbox 变 .done、done map 里出现该slotKey
        ② 撤销生效：再点一下 ⇒ 状态回退（打勾能undo 才算真能用）
        ③ **分母不受影响**：打勾前后页脚都还是 /15（眼操不进 ALL）
           ⚠️ v3.24.0：分母由 18 变 15（默写 3 格退场），这个数字要跟着改。
     ⚠️ 用真实的 .sbtn.click() 触发，不直接调 toggleDone —— 前者走完整事件链，
        若事件监听没挂上，测试会假绿（这正是 v3.13.3「零覆盖模块点了没反应」的教训）。*/
  t('v3.24.0 眼操打勾真的生效，且**不影响分母**（打勾前后都是 /15）',
    (function(){
      var before=document.getElementById('stat').textContent;
      var g=q('.sbox.g-eye'), sbtn=g[0].querySelector('.sbtn');
      if(!sbtn) return false;
      sbtn.click();                            // ① 打勾
      var doneCls=g[0].classList.contains('done');
      var statAfter=document.getElementById('stat').textContent;
      sbtn.click();                            // ② 撤销
      var backCls=g[0].classList.contains('done');
      var statFinal=document.getElementById('stat').textContent;
      return doneCls && !backCls &&
             before.indexOf('/15')>=0 && statAfter.indexOf('/15')>=0 &&
             statFinal.indexOf('/15')>=0 &&
             statAfter===before && statFinal===before;   /* 分母与页脚读数完全不变 */
    })(),
    (function(){ return 'stat='+document.getElementById('stat').textContent; })());
  t('休息覆盖层存在', !!document.getElementById('restcov') && !!document.getElementById('restSkip'),
    String(!!document.getElementById('restcov')));
  t('toast 在抽屉之上(z>=150)', parseInt(getComputedStyle(document.getElementById('toast')).zIndex,10)>=150,
    getComputedStyle(document.getElementById('toast')).zIndex);
  t('弹窗提示行存在(#alertHint)', !!document.getElementById('alertHint'),
    String(!!document.getElementById('alertHint')));
  /* 行为联动（不是静态文案）：**首行是 06:30 背诵**（范围外半点由归并循环头部的
     前置 while 追加进轴），09:00 空档刻度仍在，10:30 眼操落在 10:00 与 11:00 之间，
     末行是 21:30 背诵 —— 位置本身就是断言。
     ⚠️ v3.24.0（默写删除后）实测 18 行：
        06:30 08:30 09:00 10:00 **10:30** 11:00 12:00 13:00 14:00 15:00 **15:30** 16:00
        17:00 18:00 19:00 20:00 21:00 21:30
     ⚠️ 行号是**写死的**（不是查时刻）—— 那样「顺序整体错位」这类 bug 才抓得到。
        「行数 === 18」也一起钉：默写那 3 格若没删干净，这里会变 21 而红。*/
  /* 🔴 v3.27.0 重排：眼操从 10:30 / 15:30 两格收成 **20:00 一格** ⇒ 轴 18 → **17 行**。
     实测整表（17 行，索引 0..16）：
       0:06:30 1:08:30 2:09:00 3:10:00 4:11:00 5:12:00 6:13:00 7:14:00 8:15:00
       9:16:00 10:17:00 11:18:00 12:19:00 13:**20:00 语文卷** 14:**20:00 眼操**
       15:21:00(收工刻度) 16:21:30(背诵)
     ⚠️ **20:00 出现两次**：眼操与语文卷末格同刻 ⇒ 归并循环把它排在语文卷之后。
        这不是重复渲染（两层 class 不同：g-cjun 与 g-eye），而是「同一分钟两件事」——
        下一条同刻对断言与渲染间距断言（Δt=0 → pitch 0）都按这个新事实改的。
     ⚠️ 行号仍写死（不查时刻）：那样「顺序整体错位」这类 bug 才抓得到。
     ⚠️ v3.27.0 修正记录：这一版第一稿把眼操写成「第 16 行」、语文卷写成「第 15 行」，
        那是按 18 行推的 ⇒ 实测 17 行后下标整体前移一位。**行号必须实测，不能推算。** */
  t('v3.27.0 时间轴 17 行：首行 06:30 背诵，语文卷 20:00 在第 14 行、眼操紧邻第 15 行，末行 21:30 背诵',
    (function(){ var a=q('.tl > *');
      if(a.length!==17) return false;
      var lab=function(i){ return a[i].querySelector('.slabel').textContent; };
      return lab(0)==='06:30' && lab(1)==='08:30' && lab(2)==='09:00' && lab(3)==='10:00' &&
             lab(12)==='19:00' && lab(13)==='20:00' && lab(14)==='20:00' &&
             lab(15)==='21:00' && lab(16)==='21:30' &&
             /* 两层身份写死：13 是语文卷(g-cjun)、14 是眼操(g-eye) ⇒ 防「同一格重复渲染」 */
             a[13].classList.contains('g-cjun') && a[14].classList.contains('g-eye') &&
             !a[13].classList.contains('g-eye') && !a[14].classList.contains('g-cjun'); })(),
    q('.tl > *').length+' 行 · 前11='+q('.tl > *').slice(0,11).map(function(r){
      return r.querySelector('.slabel').textContent; }).join(' '));
  t('v3.24.0 时间轴时刻单调不减（四组混排后顺序就是一天的顺序；默写已退场）',
    (function(){ var a=q('.tl > *').map(function(r){
        var p=r.querySelector('.slabel').textContent.split(':');
        return parseInt(p[0],10)*60+parseInt(p[1],10); });
      for(var i=1;i<a.length;i++){ if(a[i]<a[i-1]) return false; }
      /* 🔴 v3.27.0：眼操收成 20:00 一格 ⇒ 行数 18 → **17**；
         ⚠️ **20:00 的相等（1200,1200）不算违反单调不减**（判据是 < 而非 <=），
            实测通过即证明这条判据对「同刻相邻」是成立的。 */
      return a.length===17 && a[0]===390 && a[a.length-1]===1290; })(),
    q('.tl > *').map(function(r){ return r.querySelector('.slabel').textContent; }).join(' '));
  t('v3.8.0 任务行右端都有复选框、空档行一个都没有',
    q('.tl > .sbox').every(function(r){ return !!r.querySelector('.sbtn'); }) &&
    q('.tl > .tlrow').every(function(r){ return !r.querySelector('.sbtn'); }),
    'sbox='+q('.tl > .sbox').length+' tlrow='+q('.tl > .tlrow').length);
  t('v3.8.0 轴上不残留旧分组卡片（.lrow / .lhead / .lgrid 全数除名）',
    q('.lrow').length===0 && q('.lhead').length===0 && q('.lgrid').length===0,
    'lrow='+q('.lrow').length+' lhead='+q('.lhead').length+' lgrid='+q('.lgrid').length);
  /* 🔴 v3.23.0：`.tlrow` 现在**只剩空档刻度**一种成员 —— 眼操已升级为.sbox 任务格，
     所以「先把提示行摘出去再判断」这套过滤**不再需要**，直接 every 即可。
     ⚠️ 保留 tipeye 的检查是有意义的：它证明「眼操确实不再走提示行形态」
        （若有人把眼操改回 tip:true，tipeye 会变2 ⇒ 这条红）。*/
  t('v3.23.0 空档刻度只说空档/收工（眼操已不是提示行，tipeye 恒为 0）',
    q('.tl > .tlrow').length===1 &&
    q('.tl > .tlrow').every(function(r){ return /空档|收工/.test(r.textContent); }) &&
    q('.tl > .tlrow.tipeye').length===0,
    q('.tl > .tlrow').map(function(r){ return r.querySelector('.stx').textContent; }).join('/'));
  /* ══════ v3.16.0：行间距按真实时间差分档（原先21 行等距 38px）══════════
     ⚠️ 这批断言是**新增模块的唯一覆盖**（v3.13.3 实踩：新模块零覆盖时，
     「点了完全没反应」能活过一整个版本还发版）。
     ⚠️ 断言必须查**真实渲染出来的间距**，不能只查 data-gap 属性 ——
     属性对但 CSS 没生效（选择器写错 / 档位值没覆盖）是最常见的假绿。 */
  t('v3.16.0 每行都打了 data-gap（0..4 五档，判据是真实 Δt 而非行号）',
    /* 🔴 v3.27.0：行数 18 → **17**（实测读数 03122222222222021，17 位）。
       ⚠️ 实测读数里**出现了一个 0**：20:00 眼操紧跟在 20:00 语文卷之后 ⇒ Δt=0。
          而这条断言只查「档位值在 0..4 之间」，不查 0 是否合理，所以它照过。 */
    q('.tl > *').length===17 && q('.tl > *').every(function(r){
      var g=r.getAttribute('data-gap');
      return g!==null && g!=='' && +g>=0 && +g<=4; }),
    q('.tl > *').map(function(r){ return r.getAttribute('data-gap'); }).join(''));
  /* 🔴 v3.27.0：同刻相邻对由 0 → **1**，成因是本轮把眼操收进 20:00 ——
     而 20:00 已是**语文卷的末格**，于是「20:00 语文卷」与「20:00 眼操」自然同刻。
     实测读数（data-min:gap）：… 1140:2 1200:2 **1200:0** 1260:2 1290:1
     ⚠️ 这是**排程事实、不是缺陷**，且与周三大题层「同刻多格」的处理方式完全一致：
        归并循环把同刻的两件事**并排显示、pitch 为 0**，用户一眼能看到「这两件撞在 20:00」。
     ⚠️ 但**不能把断言改成 >=0 就完事**（§3q：老断言变红先问「是 bug 还是纪律的正常表现」，
        而这条的纪律是「非周三时同刻相邻对必须可枚举、且 gap 必须为 0」——
        放宽成「<=1」就丢掉了「gap 该是 0」这个真正的判据）。⇒ 改为写死 **1 对且 gap 为 0**：
        哪天有人再排一组同刻，它会立刻红；哪天 gap 不再是 0（排版坏了），它也会红。 */
  t('v3.27.0 非周三时同刻相邻对 = **恰好 1 对**（20:00 语文卷 + 20:00 眼操），且该对 gap 必须为 0',
    (function(){ var a=q('.tl > *').map(function(r){
        return {m:+r.getAttribute('data-min'), g:+r.getAttribute('data-gap'),
                eye:r.classList.contains('g-eye'), cjun:r.classList.contains('g-cjun')};
      }), z=[];
      for(var i=1;i<a.length;i++) if(a[i].m===a[i-1].m) z.push({prev:a[i-1], cur:a[i]});
      /* 唯一那对必须是「语文卷在前、眼操在后」，且时刻恰好是 1200（20:00）
         ⚠️ 层类名是 **g-cjun**（语文卷），不是 g-ejun（英语卷）——
            20:00 那格是语文卷末档。上一轮我写错了类名，判据因此恒假。
            ⚠️ 顺带钉住 g-ejun 为 false：防「哪天 20:00 换成英语卷」时这条悄悄失去意义。*/
      return z.length===1 && z[0].prev.m===1200 && z[0].cur.m===1200 &&
             z[0].cur.g===0 && z[0].prev.cjun===true && z[0].cur.eye===true;
    })(),
    (function(){ var a=q('.tl > *').map(function(r){ return r.getAttribute('data-min')+':'+r.getAttribute('data-gap'); });
      return a.join(' '); })());
  t('v3.16.0 整点行打了 data-hour=1（轴上画长刻度），半点行不打',
    q('.tl > *').every(function(r){
      var m=+r.getAttribute('data-min');
      return (m%60===0) ? r.getAttribute('data-hour')==='1' : r.getAttribute('data-hour')===null; }),
    q('.tl > *').map(function(r){ return r.getAttribute('data-min')+(r.getAttribute('data-hour')?'H':'-'); }).join(' '));
  /* 真渲染间距：把行按 dayMin 排序，量相邻两行的 pitch（底到顶），
     断言「Δt 越大 pitch 越大」且「同刻的 pitch 为 0」。这是唯一能证明
     CSS 真的按档位生效的断言。⚠️ 先展开全天，否则被折起来的行 height=0。 */
  /* 🔴 v3.27.0：原标题里那个「无同刻档」的前提**已不成立**（眼操与语文卷同刻 ⇒ Δt=0 档出现）。
     ⚠️ 但这条断言**本身不用改判据**：它的真判据是「Δt 越大 pitch 越大、Δt=0 时 pitch 为 0」，
        而 Δt=0 档原来在周三大题层上轴时就已经被这套判据覆盖过 ⇒ 实测 p0=0 正是它在起作用。
        所以只改标题、不动判据 —— 这是 §3q 的正确用法：
        **分清「前提描述过期」与「判据过期」**，前者要改、后者不能动。 */
  t('v3.27.0 渲染间距随真实 Δt 单调变大（Δt=0 → pitch 0；半点 < 整点 < 两小时）',
    (function(){
      var bar=document.querySelector('.tlfoldbar'), wasHidden=bar && bar.hidden;
      if(bar && !bar.hidden) bar.click();          /* 展开全天 */
      var a=q('.tl > *');
      var pitch=[];
      for(var i=1;i<a.length;i++){
        var r1=a[i-1].getBoundingClientRect(), r2=a[i].getBoundingClientRect();
        pitch.push({ dt:+a[i].getAttribute('data-min')-+a[i-1].getAttribute('data-min'),
                     p:+(r2.top-r1.bottom).toFixed(1) });
      }
      if(bar && !wasHidden && !bar.hidden) bar.click();   /* 还原 */
      var g={}; pitch.forEach(function(x){ (g[x.dt]=g[x.dt]||[]).push(x.p); });
      var avg=function(k){ var v=g[k]||[]; if(!v.length) return null;
        return +(v.reduce(function(a,b){ return a+b; },0)/v.length).toFixed(1); };
      var p0=avg(0), p30=avg(30), p60=avg(60), p120=avg(120);
      window.__v316 = {p0:p0,p30:p30,p60:p60,p120:p120};
      /* 🔴 v3.27.0：判据**真的**要改，与 v3.24.0 那次不同 ——
         v3.24.0 时全表没有同刻相邻对 ⇒ p0 是 null（该档**无样本**），
         所以判据只能是「p0 为空」；
         而 v3.27.0 眼操收进 20:00 之后**产生了 1 组同刻相邻** ⇒ p0 **有样本了**，
         实测 p0=0（实测读数 {"p0":0,"p30":2,"p60":14,"p120":30}）。
         ⇒ 于是判据从 `p0===null` 回到 **`p0===0`**，
            而且这条断言的覆盖面**比 v3.24.0 时更强**：那时它只能验三档递增，
            现在多验了一档「Δt=0 → pitch 必须为 0」——
            即「同一分钟的两件事真的贴在一起，而不是隔了一段空隙」。
         ⚠️ 这就是 §3q 的完整用法：**前提过期就改前提，判据跟着真实能力变强就改判据**，
            而不是一律「只改标题不动判据」（上一轮我判错了一半，本轮纠正）。
         ⚠️ 别写成 p0===null：那是「该档无样本」，现在它有样本，写 null 会恒假。*/
      return p0===0 && p30>0 && p60>p30 && p120>p60;
    })(),
    'pitch(Δt) ' + JSON.stringify(window.__v316||{}));
  /* 「现在」线：元素存在 + 挂在 .tl 的**父容器**里。
     ⚠️ 断言它不在 .tl 里 —— 挂进去会让 `.tl > *` 从 18 变 19 行，
     整段断言 IIFE 会崩（116 条只剩 13 条，退出码 2）。这是首版真踩过的。 */
  t('v3.16.0「现在」线存在，且**不占用 .tl 的行计数**（挂 tasksEl 而非 .tl）',
    !!document.querySelector('.tlnow') &&
    document.querySelector('.tasks #tlnow, #tasks > .tlnow, .tasks > .tlnow')!==null &&
    /* 🔴 v3.27.0：行数 18 → **17**（眼操收成一格）。
       ⚠️ 这条断言的**主旨**是「现在线不占用 .tl 的行计数」——
          行数是它的**辅助判据**，所以必须跟着实际行数走；
          若哪天眼操再变回两格，这里又要改回 18 —— 那正是「辅助判据」的维护成本，
          改的时候要记得它不是主旨，别把主旨顺手删掉。 */
    q('.tl > *').length===17 &&
    document.querySelectorAll('.tl > .tlnow').length===0,
    'tlnow='+q('.tlnow').length+' tl子元素='+q('.tl > *').length);
  t('v3.16.0「现在」线在活跃时段可见（data-now-on=1 + --now-y 有值）',
    (function(){ var n=document.querySelector('.tlnow'); if(!n) return false;
      var on=n.getAttribute('data-now-on'), y=n.style.getPropertyValue('--now-y');
      /* 判据分开写：状态（data-now-on）与界面（--now-y / 实际 top）
         必须分别断言 —— 只查其一就会漏掉「状态翻了但界面没动」那种死控件
         （v3.13.3 实测的折叠条同族问题）。 */
      return on==='1' && /^[0-9.]+px$/.test(y) &&
             parseFloat(y) > 0 &&
             getComputedStyle(n).opacity==='1';
    })(),
    (function(){ var n=document.querySelector('.tlnow'); if(!n) return 'no .tlnow';
      return 'on='+n.getAttribute('data-now-on')+' y='+n.style.getPropertyValue('--now-y')+
             ' op='+getComputedStyle(n).opacity; })());
  /* 🔴 v3.25.0 WCAG 2.5.3 Label in Name (A)：axe-core 报 label-content-name-mismatch。
     判据 = **aria-label 以可见文字原文开头**（不是「包含」—— axe 判的是首词可达性）。
     ⚠️ 这条不能只靠 axe 门禁：axe 把它归 incomplete（要逐实例核对可见文字），
        套件能给确定判据 ⇒ 两层都要有，各覆盖不同失败模式。*/
  t('v3.25.0 折叠条 aria-label 以可见文字开头（WCAG 2.5.3）',
    (function(){ var bar=document.querySelector('.tlfoldbar'); if(!bar) return false;
      if(bar.hidden) return true;
      var ft=(bar.querySelector('.ft')||{}).textContent||'';
      return ft.length>0 && (bar.getAttribute('aria-label')||'').indexOf(ft)===0; })(),
    (function(){ var bar=document.querySelector('.tlfoldbar');
      return bar? ('txt="'+(bar.querySelector('.ft')||{}).textContent+'" al="'+bar.getAttribute('aria-label')+'"') : 'no bar'; })());
  t('v3.25.0 折叠条 aria-label 保留行数与遮住时长（钉真实读数，不是钉存在性）',
    (function(){ var bar=document.querySelector('.tlfoldbar'); if(!bar || bar.hidden) return true;
      var al=bar.getAttribute('aria-label')||'';
      return /\d+ 行/.test(al) && /遮住约/.test(al); })(),
    (function(){ var bar=document.querySelector('.tlfoldbar');
      return bar? bar.getAttribute('aria-label') : 'no bar'; })());
  /* 🔴 v3.25.0 WCAG 2.2 · 2.5.8 Target Size (AA)：axe 报 20 个 .yifu-dot 全部 <24px。
     根因**不是元素自身小**（26px 达标），而是负 margin 让相邻命中区**互相重叠**。
     ⚠️ 判据必须量「**相邻两格中心的距离**」，不能只量单格宽高 ——
        单格 26px 永远达标，重叠只有量间距才看得见（这正是自研脚本漏掉的那一类）。*/
  t('v3.25.0 遗复方格命中区不重叠（同行中心距 >= 单格宽）',
    (function(){
      var dots=[].slice.call(document.querySelectorAll('.yifu-dot'));
      if(dots.length<2) return false;
      var bad=0, checked=0;
      for(var i=1;i<dots.length;i++){
        var a=dots[i-1].getBoundingClientRect(), b=dots[i].getBoundingClientRect();
        if(Math.abs(a.top-b.top)>2) continue;      /* 换行时距离判据不适用 */
        checked++;
        if((b.left+b.width/2)-(a.left+a.width/2) < a.width-0.5) bad++;
      }
      return checked>0 && bad===0;
    })(),
    (function(){
      var dots=[].slice.call(document.querySelectorAll('.yifu-dot'));
      if(dots.length<2) return '只有 '+dots.length+' 格';
      var w=dots[0].getBoundingClientRect().width, gaps=[];
      for(var i=1;i<dots.length;i++){
        var a=dots[i-1].getBoundingClientRect(), b=dots[i].getBoundingClientRect();
        if(Math.abs(a.top-b.top)<=2) gaps.push(Math.round((b.left+b.width/2)-(a.left+a.width/2)));
      }
      return '单格宽='+Math.round(w*10)/10+' 同行中心距='+gaps.join(',');
    })());
  t('v3.25.0 遗复方格单格命中区 ≥24px（26px 不能退）',
    (function(){ var d=document.querySelector('.yifu-dot'); if(!d) return false;
      var r=d.getBoundingClientRect(); return r.width>=23.5 && r.height>=23.5; })(),
    (function(){ var d=document.querySelector('.yifu-dot'); if(!d) return 'no .yifu-dot';
      var r=d.getBoundingClientRect(); return Math.round(r.width*10)/10+'x'+Math.round(r.height*10)/10; })());
  /* 🔴 v3.25.0：#sub 曾是 <p aria-label> —— ARIA 规范禁止（<p> 无该支持角色），读屏忽略。 */
  t('v3.25.0 #sub 不是 <p aria-label>，改用 role=group（ARIA 合规）',
    (function(){ var e=document.getElementById('sub'); if(!e) return false;
      return e.tagName!=='P' && e.getAttribute('role')==='group' && !!e.getAttribute('aria-label'); })(),
    (function(){ var e=document.getElementById('sub');
      return e? e.tagName+' role='+e.getAttribute('role') : 'no #sub'; })());
  /* 🔴 v3.25.0 WCAG 2.5.3 Label in Name (A)：axe-core 报 label-content-name-mismatch。
     判据 = **aria-label 以可见文字原文开头**（不是「包含」—— axe 判的是首词可达性）。
     ⚠️ 这条不能只靠 axe 门禁：axe 把它归 incomplete（要逐实例核对可见文字），
        套件能给确定判据 ⇒ 两层都要有，各覆盖不同失败模式。*/
  t('v3.25.0 折叠条 aria-label 以可见文字开头（WCAG 2.5.3）',
    (function(){ var bar=document.querySelector('.tlfoldbar'); if(!bar) return false;
      if(bar.hidden) return true;
      var ft=(bar.querySelector('.ft')||{}).textContent||'';
      return ft.length>0 && (bar.getAttribute('aria-label')||'').indexOf(ft)===0; })(),
    (function(){ var bar=document.querySelector('.tlfoldbar');
      return bar? ('txt="'+(bar.querySelector('.ft')||{}).textContent+'" al="'+bar.getAttribute('aria-label')+'"') : 'no bar'; })());
  t('v3.25.0 折叠条 aria-label 保留行数与遮住时长（钉真实读数，不是钉存在性）',
    (function(){ var bar=document.querySelector('.tlfoldbar'); if(!bar || bar.hidden) return true;
      var al=bar.getAttribute('aria-label')||'';
      return /\d+ 行/.test(al) && /遮住约/.test(al); })(),
    (function(){ var bar=document.querySelector('.tlfoldbar');
      return bar? bar.getAttribute('aria-label') : 'no bar'; })());
  /* 🔴 v3.25.0 WCAG 2.2 · 2.5.8 Target Size (AA)：axe 报 20 个 .yifu-dot 全部 <24px。
     根因**不是元素自身小**（26px 达标），而是负 margin 让相邻命中区**互相重叠**。
     ⚠️ 判据必须量「**相邻两格中心的距离**」，不能只量单格宽高 ——
        单格 26px 永远达标，重叠只有量间距才看得见（这正是自研脚本漏掉的那一类）。*/
  t('v3.25.0 遗复方格命中区不重叠（同行中心距 >= 单格宽）',
    (function(){
      var dots=[].slice.call(document.querySelectorAll('.yifu-dot'));
      if(dots.length<2) return false;
      var bad=0, checked=0;
      for(var i=1;i<dots.length;i++){
        var a=dots[i-1].getBoundingClientRect(), b=dots[i].getBoundingClientRect();
        if(Math.abs(a.top-b.top)>2) continue;      /* 换行时距离判据不适用 */
        checked++;
        if((b.left+b.width/2)-(a.left+a.width/2) < a.width-0.5) bad++;
      }
      return checked>0 && bad===0;
    })(),
    (function(){
      var dots=[].slice.call(document.querySelectorAll('.yifu-dot'));
      if(dots.length<2) return '只有 '+dots.length+' 格';
      var w=dots[0].getBoundingClientRect().width, gaps=[];
      for(var i=1;i<dots.length;i++){
        var a=dots[i-1].getBoundingClientRect(), b=dots[i].getBoundingClientRect();
        if(Math.abs(a.top-b.top)<=2) gaps.push(Math.round((b.left+b.width/2)-(a.left+a.width/2)));
      }
      return '单格宽='+Math.round(w*10)/10+' 同行中心距='+gaps.join(',');
    })());
  t('v3.25.0 遗复方格单格命中区 >=24px（26px 不能退）',
    (function(){ var d=document.querySelector('.yifu-dot'); if(!d) return false;
      var r=d.getBoundingClientRect(); return r.width>=23.5 && r.height>=23.5; })(),
    (function(){ var d=document.querySelector('.yifu-dot'); if(!d) return 'no .yifu-dot';
      var r=d.getBoundingClientRect(); return Math.round(r.width*10)/10+'x'+Math.round(r.height*10)/10; })());
  /* 🔴 v3.25.0：#sub 曾是 <p aria-label> —— ARIA 规范禁止（<p> 无该支持角色），读屏忽略。 */
  t('v3.25.0 #sub 不是 <p aria-label>，改用 role=group（ARIA 合规）',
    (function(){ var e=document.getElementById('sub'); if(!e) return false;
      return e.tagName!=='P' && e.getAttribute('role')==='group' && !!e.getAttribute('aria-label'); })(),
    (function(){ var e=document.getElementById('sub');
      return e? e.tagName+' role='+e.getAttribute('role') : 'no #sub'; })());
  t('v3.16.0 折叠条文案带「遮住 X」/「收起」（行数不再是唯一口径）',
    (function(){ var bar=document.querySelector('.tlfoldbar'); if(!bar) return false;
      var txt=bar.querySelector('.ft').textContent;
      if(bar.hidden) return true;                 /* 不可折时段：条本身隐藏，不查文案 */
      return /遮住|只看当前时段/.test(txt);
    })(),
    (function(){ var bar=document.querySelector('.tlfoldbar');
      return bar ? ('hidden='+bar.hidden+' txt='+bar.querySelector('.ft').textContent) : 'no bar'; })());
  /* 注意：主脚本是 IIFE，SLOTS/LSNS/RECS/DICTS 都不是全局，断言只能用 DOM；
     需要断言内部状态时走 verify2_hourly.py 的 window.__T 钩子。 */
  /* v3.15.0：听说层与突围层已退场 —— 用户「英语听说和英语单词突围全部换成英语卷*1类型」。
     判据是**格数为 0**，而不是「数组为空」：DOM 上没有格子才等于真的不出现。
     ⚠️ 这两条原本断言 11:00/14:00/17:00/19:00 与 12:00/15:00/18:00/20:00 两组时刻，
        保留它们当「退场判据」毫无意义 —— 时刻属于已不存在的层。 */
  var ll=q('.sbox.g-lsn .slabel'), wl=q('.sbox.g-wd .slabel');
  t('v3.15.0 英语听说层与单词突围层在账本上各 0 格（两层已退场）',
    ll.length===0 && wl.length===0,
    'g-lsn='+ll.length+' 格 · g-wd='+wl.length+' 格');
  /* 强化（v3.8.0 实踩）：原来只查 `length>0`，而 `--:--` 也非空 →
     lcEl/nxEl 挂成 null（headEl 游离时 getElementById 取不到）时这条照样假绿。
     现在要求它长得像一个时刻，并把四个 chip 一起查。 */
  var lx=document.getElementById('nx-ejun');
  /* v3.23.0：新增眼保健操组 ⇒ chip 4 → 5 枚；v3.24.0 默写退场 ⇒ 回到 **4** 枚。
     ⚠️ 眼操那枚的 NEXT 必须是 **10:30**（实测读数 明日09:00|18:00|21:30|明日10:30）
        —— 这条同时钉住了「眼操时刻已改成 10:30」，
        因为 chip 的 NEXT 取的是该组最早未完成档的时刻。*/
  t('v3.24.0 四枚 chip 的 NEXT 都是真时刻（不是 --:-- 占位）',
    q('.tlhead .gnx').length===4 && q('.tlhead .gnx').every(function(e){
      return /^(休息日|明日 \d{2}:\d{2}|\d{2}:\d{2})$/.test(e.textContent.trim()); }),
    q('.tlhead .gnx').map(function(e){ return e.textContent; }).join('|'));
  t('v3.24.0 stat 总数 15 = 英语 7 + 语文 5 + 背诵 3（眼操与大题不进分母）',
    document.getElementById('stat').textContent.indexOf('/15')>=0,
    document.getElementById('stat').textContent);
  /* v3.15.0：听说（黄）与突围（青）退场 ⇒ 图例 4 格 → **3 格**（紫背诵类 / 绿眼操 / 灰空档）。
     ⚠️ 「总数 = 3」单独查太弱：把图例换成任意三种颜色也能过。
        真正的判据是**黄/青两枚确实不在了** —— 那两枚正是听说 / 突围的身份标记。 */
  t('v3.15.0 legend=4 且黄(#d9a520)青(#5a9ec9)两枚已下线（听说/突围退场）',
    q('.legend .lg').length===4 && !/#d9a520/i.test(q('.legend')[0].innerHTML) &&
    !/#5a9ec9/i.test(q('.legend')[0].innerHTML),
    q('.legend .lg').length+' 格');
  t('now', true, new Date().toString());
  /* v3.3.0：错题精炼层已整体删除 —— 页面里不该再有它的任何痕迹 */
  t('错题层已移除（无网格/补记/开关/统计）',
    !document.querySelector('.lgrid.compact') && q('.lcount .addbtn').length===0 &&
    !document.getElementById('btnErr') && !document.getElementById('nx-err') &&
    document.getElementById('stat').textContent.indexOf('错题')<0 &&
    q('.legend .lg').filter(function(e){ return e.textContent.indexOf('错题')>=0; }).length===0,
    'addbtn='+q('.lcount .addbtn').length+' stat='+document.getElementById('stat').textContent);
  t('nums=1..12', document.getElementById('nums').textContent==='123456789101112',
    document.getElementById('nums').textContent);
  t('band 段=12', q('#band > path').length===12, q('#band > path').length);
  t('band 颜色只用 5 色',
    (function(){ var s={}; q('#band > path').forEach(function(p){s[p.getAttribute('stroke')]=1;});
      var k=Object.keys(s); return k.length<=5; })(),
    q('#band > path').map(function(p){return p.getAttribute('stroke');}).join(','));
  /* 🔴 v3.27.0：眼操 2 组 → 1 组 ⇒ 表盘绿菱形由 2 枚 → **1 枚**（实测 eyes 菱形=1）。
     ⚠️ 绿**仍然不进图例**（图例只讲 12 段活动环上有什么，眼操不在环上）—— 这条纪律没变。 */
  /* 🔴 v3.27.0 第二批修正：上一轮我**只改了标题、没改判据**（仍是 ===2），
     结果它照红 —— 这就是「自欺」：注释说 1 枚、判据说 2 枚。
     ⇒ 教训：**改断言时标题与判据必须一起改**，否则等于把断言改成always-fail 而非改对。
        （§3f 同族：注释与判据分离 ⇒ 读注释的人以为改了、跑的人看到红。）*/
  t('v3.27.0 eyes 菱形=1（眼操收成一组后表盘只剩一枚绿菱形）',
    q('#eyes > g').length===1, q('#eyes > g').length);
  t('d3-side=48', q('#d3side > *').length===48, q('#d3side > *').length);
  /* v3.0.1 收紧：版本号改成「必须是 vX.Y.Z 且与 APP.ver 同源」，
     原来写死 'v2.9.2'，升到 v3.0.0 后这条就一直在假红。 */
  var credit=document.querySelector('.credit');
  var verEl=document.getElementById('btnVer');
  t('页脚版本 = vX.Y.Z', !!verEl && /^v\d+\.\d+\.\d+$/.test(verEl.textContent.trim()),
    verEl ? verEl.textContent : 'missing');
  /* v3.16.1：版本号**三源同源**。原来只有上面两条（格式 + 页脚/关于一致），
     而页脚读的正是 APP.ver ⇒ 两处一起错、互相一致 ⇒ 两条断言全绿。
     真源有三份：① APP.ver ② 内置 CHANGELOG 数组首条的 v ③ 仓库 CHANGELOG.md 标题。
     ⚠️ 第三份在盘上、套件读不到 ⇒ 这条锁前两 + 显示，③ 靠发布清单人工对。
     真实结构（renderAbout 查证）：#paneAbout > details.logv > summary.lh > span.lv */
  t('v3.16.1 版本号：内置更新日志首条 = 页脚版本',
    (function(){
      var vEl=document.getElementById('btnVer');
      if(!vEl) return false;
      var shown=vEl.textContent.trim().replace(/^v/,'');
      var lv=document.querySelector('#paneAbout details.logv .lh .lv');
      var first=lv ? (lv.textContent||'').match(/\d+\.\d+\.\d+/) : null;
      return first ? first[0]===shown : false;
    })(),
    '页脚='+ (document.getElementById('btnVer')||{textContent:'?'}).textContent.trim()+
    ' 日志首条='+ (function(){
      var lv=document.querySelector('#paneAbout details.logv .lh .lv');
      return lv ? (lv.textContent||'').match(/\d+\.\d+\.\d+/) : '(选择器未命中)'; })());
  /* v3.16.1：14 天柱状图不应有 NaN 高度。
     ⚠️ **这条在正常时刻恒真**（`dayDueToday()` 至少返回 1）⇒ 不能只断言「值不是 NaN」。
     会坏的窗口是 00:00–06:29：第一个任务 06:30 还没到 ⇒ `tot=0` ⇒ `x.n/x.tot` = 0/0。
     CDP 伪造时钟 03:10 实测过（修前 allNaN 命中 1 处、修后 0 处）。
     这里锁的是「两处口径已统一」：柱高与 tooltip 都判 `tot<=0`。 */
  t('v3.16.1 柱状图：没有 NaN 高度，也没有「完成 n/0」这种无意义分母',
    (function(){
      var bars=[].slice.call(document.querySelectorAll('#paneHist .bar'));
      var zeroDenom=bars.filter(function(b){
        return /完成 \d+\/0(\D|$)/.test(b.getAttribute('title')||''); });
      var nanH=[].slice.call(document.querySelectorAll('#paneHist .bar .bx'))
        .filter(function(e){ return /NaN|Infinity/i.test(e.style.height||''); });
      return zeroDenom.length===0 && nanH.length===0;
    })(),
    'bars='+document.querySelectorAll('#paneHist .bar').length+
    ' NaN高='+document.querySelectorAll('#paneHist .bar .bx[style*="NaN"]').length);

  t('关于面板版本 = 页脚版本',
    !!verEl && document.getElementById('paneAbout').textContent.indexOf(verEl.textContent.trim())>=0,
    verEl ? verEl.textContent : 'missing');
  var sub=document.querySelector('.sub');
  /* 🔴 v3.28.0：这两条断言**原来断言的是假文案** —— 写死「背诵 6:30 / 8:30 / 21:30」
     「眼操 10:30 / 15:30 · 各一组」「休息 每 20min」，而眼操 v3.27.0 已收成 20:00 一次、
     休息间隔 v3.26.0 起可配 10/15/20/30，chip 却仍是硬编码的旧值
     ⇒ **套件与界面一起绿、一起撒谎**（SKILL §3b-1「审计工具在撒谎」的活教材：
        「全绿」只等于「现有断言覆盖的维度没问题」）。
     ⇒ 正解是**交叉对账**：期望值从 DOM 现场取（账本行的真实时刻、页脚的真实分母），
       不写死任何一个数字。今后改节奏忘了让 chip 跟着派生，这条就会红。 */
  function labs(sel){
    var a=[].map.call(document.querySelectorAll(sel),function(x){return x.textContent.trim();});
    return a.join(' / ');
  }
  var _mDen=((document.getElementById('stat')||{}).textContent||'').match(/\/(\d+)/);
  t('v3.28.0 副标题「今日 N 格」的 N === 页脚分母（同一真源，不许两处各写一遍）',
    !!sub && !!_mDen && sub.textContent.indexOf('今日 '+_mDen[1]+' 格')>=0,
    'chip='+(sub?sub.textContent:'missing')+' 页脚='+(_mDen?_mDen[1]:'无'));
  t('v3.28.0 副标题背诵 chip === 账本里背诵格的真实时刻（交叉对账）',
    !!sub && labs('.sbox.g-rec .slabel')!=='' && sub.textContent.indexOf(labs('.sbox.g-rec .slabel'))>=0,
    'chip='+(sub?sub.textContent:'missing')+' 账本='+labs('.sbox.g-rec .slabel'));
  t('v3.28.0 副标题眼操 chip === 账本里眼操格的真实时刻（改 EYE_HOURS 忘了派生就会红）',
    !!sub && labs('.sbox.g-eye .slabel')!=='' && sub.textContent.indexOf('眼操 '+labs('.sbox.g-eye .slabel'))>=0,
    'chip='+(sub?sub.textContent:'missing')+' 账本='+labs('.sbox.g-eye .slabel'));
  t('v3.28.0 副标题休息 chip 由 restStep 派生且带「下一档」读数（不再写死 20min）',
    !!sub && /休息 每 \d+ 分 · 下一档 (\d\d:\d\d|即将|已暂停|已关闭)/.test(sub.textContent)
    && sub.textContent.indexOf('每 20min')<0, sub ? sub.textContent : 'missing');
  t('v3.15.0 副标题含「英语卷 09:00 起 · 语文卷 16:00 起 每整点」',
    !!sub && sub.textContent.indexOf('英语卷 09:00 起 · 语文卷 16:00 起 每整点')>=0,
    sub ? sub.textContent : 'missing');
  t('副标题不再含错题 chip', !!sub && sub.textContent.indexOf('错题')<0,
    sub ? sub.textContent : 'missing');
  t('v3.28.0 副标题不再谎称「空档」（v3.21.0 起 09:00 是英语卷首格，chip 却还写着 09:00 空档）',
    !!sub && sub.textContent.indexOf('空档')<0, sub ? sub.textContent : 'missing');
  /* ⚠️ v3.24.0：默写层已删 —— 「删了层但文案还在」是界面撒谎的另一种形态。*/
  t('v3.24.0 副标题不再含默写', !!sub && sub.textContent.indexOf('默写')<0,
    sub ? sub.textContent : 'missing');
  t('v3.5.0 副标题不再提写作（chip 不许留着已下线的层）', !!sub && sub.textContent.indexOf('写作')<0,
    sub ? sub.textContent : 'missing');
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
  t('v3.15.0 图例含 背诵类·英语卷 / 眼保健操 / 空档，且再无听说、突围、科目写作',
    /* v3.15.0：听说（黄）与突围（青）退场 ⇒ 图例 3 格：背诵类·英语卷 / 眼保健操 / 空档。
       ⚠️ 判据要同时锁三件事：① 背诵类在 ② 眼操**在** ③ 听说/突围/写作 三者都不在。
          只查「总数 = 3」太弱 —— 换成任意三种颜色也能过。
       ⚠️ v3.11.0 那条断言曾说「眼操不在图例」（当时它不在活动环上）；
          本版把绿放回图例，因为绿仍是有效的身份标记，且环上已无黄/青。 */
    lgs.filter(function(x){ return /背诵类/.test(x); }).length===1 &&
    lgs.filter(function(x){ return /眼保健操/.test(x); }).length===1 &&
    lgs.filter(function(x){ return /空档/.test(x); }).length===1 &&
    lgs.filter(function(x){ return /英语听说|单词突围|写作/.test(x); }).length===0,
    lgs.join('/'));
  /* 交互冒烟：勾第一格（背诵行）→ 行内计数 1 + done 态；再点一次撤销
     ⚠️ v3.24.0：样本格从默写（.sbox.g-dict）换成背诵（.sbox.g-rec）——
        默写层退场后 querySelector('.sbox.g-dict') 返回 null，
        再 .querySelector('.sbtn') 就**抛 TypeError 把整段断言打哑**
        （症状是「条数偏少」而不是一条明确 FAIL，§3f①）。
        ⇒ 凡是「对可能不存在的元素取子节点」，一律先判存在 —— 下面是第2道防线。*/
  var box=document.querySelector('.sbox.g-rec');
  if(!box){ t('交互冒烟样本格存在（.sbox.g-rec）', false, 'g-rec 零格'); }
  else{
  var b=box.querySelector('.sbtn');
  if(!b) t('交互冒烟样本格有复选框', false, '无 .sbtn');
  else{
  b.click();
  t('勾第一格 → lc-rec=1', document.getElementById('lc-rec').textContent==='1',
    document.getElementById('lc-rec').textContent);
  t('勾第一格 → done 态', box.classList.contains('done'), box.className);
  b.click();
  t('再点撤销 → lc-rec=0', document.getElementById('lc-rec').textContent==='0',
    document.getElementById('lc-rec').textContent);
  }}
  /* v2.9.1 回归：页脚分子必须把每一层都算进去（当年分母 20 = 写作 6 + 眼操 3 + 听说 11，
     todayStats() 只遍历 SLOTS 时分子封顶 9）。
     v3.7.0 起分母 = ALL.length，分子与分母同读一张表。
     ⚠️ v3.15.0：样本格从听说（.sbox.g-lsn / #lc-lsn）换成英语卷（.sbox.g-ejun / #lc-ejun）——
        听说层退场后那两个选择器都不存在，querySelector 返回 null 再 .querySelector
        就抛 TypeError，**整段断言打哑**（症状是「条数偏少」而不是一条明确 FAIL）。 */
  var lbox=document.querySelector('.sbox.g-ejun'), lbtn=lbox.querySelector('.sbtn');
  lbtn.click();
  t('英语卷打勾 → lc-ejun=1', document.getElementById('lc-ejun').textContent==='1',
    document.getElementById('lc-ejun').textContent);
  t('v3.24.0 英语卷打勾 → 页脚 今日 <b>1</b>/15',
    document.getElementById('stat').innerHTML.indexOf('今日 <b>1</b>/15')>=0,
    document.getElementById('stat').innerHTML);
  lbtn.click();
  t('v3.24.0 撤销 → 页脚回今日 <b>0</b>/15（分母由 18 变 15：默写 3 格退场）',
    document.getElementById('stat').innerHTML.indexOf('今日 <b>0</b>/15')>=0,
    document.getElementById('stat').innerHTML);
  /* ═══ v3.6.0 · 到点未完成（miss）═══
     miss 的判据就是「真实 now 已过点」，套件没法像休息日那样把时钟钉死，
     所以期望值**按当前时刻现推**，别写死「10:00 应该 miss」—— 凌晨跑就是假红（规则⑯）。 */
  var _mb=q('.sbox');
  (function(){
    var nm=(new Date()).getHours()*60+(new Date()).getMinutes();
    var wrong=[], exp=0, got=0;
    _mb.forEach(function(b){
      var p=b.querySelector('.slabel').textContent.split(':');
      var dm=parseInt(p[0],10)*60+parseInt(p[1],10);
      var should=dm<=nm, is=b.classList.contains('miss');
      if(should) exp++;
      if(is) got++;
      if(should!==is) wrong.push(b.querySelector('.slabel').textContent+(should?'(应miss)':'(不该miss)'));
    });
    /* 10:00 之前 exp 天然为 0，那时只校验「一个都不许 miss」 */
    t('v3.6.0 到点未打勾=miss（现推 '+exp+' 格到点）',
      wrong.length===0 && (exp>0 || nm<600),
      'now='+nm+'min exp='+exp+' got='+got+(wrong.length?' 偏差: '+wrong.join(','):''));
  })();
  t('v3.6.0 miss 角点存在（不只靠颜色，WCAG 1.4.1）',
    (function(){ var m=document.querySelector('.sbox.miss'); if(!m) return true;   /* 凌晨无到点格 */
      var cs=getComputedStyle(m.querySelector('.sbtn'),'::after');
      return cs.width==='7px' && cs.borderRadius==='50%'; })(), '');
  (function(){
    var nm=(new Date()).getHours()*60+(new Date()).getMinutes(), target=null;
    _mb.forEach(function(b){
      if(target) return;
      var p=b.querySelector('.slabel').textContent.split(':');
      if(parseInt(p[0],10)*60+parseInt(p[1],10)<=nm) target=b;
    });
    if(!target){ t('v3.6.0 打勾后 miss 消失', true, '10:00 前无到点格，跳过'); return; }
    var bt=target.querySelector('.sbtn'), lb=target.querySelector('.slabel').textContent;
    t('v3.6.0 miss 格 aria-label 带「已到点，还没打勾」',
      (bt.getAttribute('aria-label')||'').indexOf('已到点，还没打勾')>=0, bt.getAttribute('aria-label'));
    t('v3.6.0 miss 格有 title 提示', (bt.getAttribute('title')||'').indexOf('还没打勾')>=0,
      String(bt.getAttribute('title')));
    bt.click();
    t('v3.6.0 打勾后 miss 消失 · '+lb, !target.classList.contains('miss') && target.classList.contains('done'),
      target.className);
    t('v3.6.0 打勾后 aria-label 去掉「已到点」',
      (bt.getAttribute('aria-label')||'').indexOf('已到点')<0, bt.getAttribute('aria-label'));
    bt.click();
    t('v3.6.0 撤销后 miss 回来 · '+lb, target.classList.contains('miss') && !target.classList.contains('done'),
      target.className);
  })();
  /* ═══ v3.0.1 · 设置 / 更新日志 / 数据追溯 ═══ */
  document.getElementById('btnSet').click();
  t('抽屉可打开', document.getElementById('drawer').classList.contains('show'),
    document.getElementById('drawer').className);
  t('墨条已定位（宽度 > 0）', parseFloat(document.getElementById('tind').style.width)>0,
    document.getElementById('tind').style.width);
  t('设置面板 7 个星期按钮', q('#setWeeks .wbtn').length===7, q('#setWeeks .wbtn').length);
  t('设置面板休息日高亮 = 种子那天', q('#setWeeks .wbtn.on').length===1, q('#setWeeks .wbtn.on').length);
  t('设置面板有音量滑杆', !!document.getElementById('setVol'), String(!!document.getElementById('setVol')));
  t('设置面板有稍后提醒分段控件', q('#setSnooze button').length===4, q('#setSnooze button').length);
  t('设置面板有休息提醒开关', !!document.getElementById('setRestOn'),
    String(!!document.getElementById('setRestOn')));
  t('设置面板有保留时长下拉', !!document.getElementById('setKeep'), String(!!document.getElementById('setKeep')));
  t('「恢复出厂」按钮存在', !!document.getElementById('setFactory'), String(!!document.getElementById('setFactory')));
  /* ═══ v3.4.0 · 系统日历导出 / 备份陈旧提示（DOM 层）═══ */
  t('v3.4.0 日历范围下拉 3 档且按钮存在',
    q('#setIcs option').length===3 && !!document.getElementById('setExpIcs'),
    'options='+q('#setIcs option').length+' btn='+String(!!document.getElementById('setExpIcs')));
  /* v3.5.0：原来这三个断言用 indexOf('7')，而「17」里就含「7」—— 换档数时数错了也照样绿。
     改成整串精确比对（条数在 verify2 里与 buildICS 的真实导出条数交叉核对）。 */
  /* v3.15.0：三档 16 / 17 / 19（⚠️ 17 是**实测反推**的：标准档 filter 是
     `type!=='eye'` ⇒ 它排除眼操 ⇒ 只有 17，而「全部」档才是 19）。
     断言仍做精确比对 —— 当初写「别再用 indexOf 蒙」的理由依然成立。 */
  /* ⚠️ v3.24.0：默写 3 格退场 ⇒ 三档各 −3 ⇒ **12 / 30 / 32**（实测反推，不是算出来的）。
     ⚠️ 「标准」档那个数是 v3.15.0 踩过一次的地方：按算术推想写 19，套件实测 17 ——
        因为 filter 是 `type!=='eye'`（**排除**眼操）。⇒ 数字只能实测反推。*/
  /* 🔴 v3.30.0 改判据：三档 label 里的条数不再手写，改为现场按
     「FIRE_ALL + 本档 filter + onlyDay 落在休息日就跳过」派生 ⇒
     原来那条「精确比对 11/30/31 字符串」断言的正是它自己抄的那份字面量（数字一改就假红，
     数字错了但两处一起错又照样绿）。现在的判据是**交叉对账**：
     逐档切 select，比较「该档 label 上的数字」与「切过去之后 #icsPreview 实际导出的条数」
     —— 后者的来源是 buildICS 的真实事件计数，与 label 的派生路径不是同一处代码。
     ⚠️ 休息日种子由 <head> 钉死为「不是今天」，所以预览不会走到「整周休息 ⇒ 0 条」那一支。 */
  (function(){
    var sel=document.getElementById('setIcs'), pv=document.getElementById('icsPreview');
    var prev=sel.value, bad=[];
    Array.prototype.forEach.call(sel.options, function(o){
      sel.value=o.value;
      sel.dispatchEvent(new Event('change'));
      var m1=/(\d+)\s*条/.exec(o.textContent), m2=/^(\d+)\s*条/.exec(pv.textContent);
      if(!m1 || !m2 || m1[1]!==m2[1])
        bad.push('label['+o.textContent+'] 预览['+pv.textContent+']');
    });
    sel.value=prev; sel.dispatchEvent(new Event('change'));   /* 复原，别污染后续断言 */
    t('v3.30.0 三档 label 的条数 = 切到该档后 .ics 预览实际导出的条数（交叉对账）',
      bad.length===0, bad.join(' | ')||'三档一致');
  })();
  t('v3.4.0 备份提示带圆点态（.bak 沿用 nowDot 语言）',
    document.getElementById('backupHint').classList.contains('bak'),
    document.getElementById('backupHint').className);
  t('v3.4.0 全新设备 = 从未备份提示 + 告警态',
    !!document.getElementById('backupHint') && document.getElementById('backupHint').textContent.indexOf('还没导出')>=0 &&
    document.getElementById('backupHint').classList.contains('warn'),
    document.getElementById('backupHint') ? document.getElementById('backupHint').textContent : '缺少 #backupHint');
  /* v3.4.0 的新控件必须挤进既有的「数据留存」分组，不能新起一块 ——
     分组总数由「抽屉分组已改名 .dsec 且 9 块」那条统一守（它跑在三个面板都渲染之后）。 */
  t('v3.4.0 日历控件与备份提示都在「数据留存」这一块里（没新增分组）',
    !!document.getElementById('setIcs').closest('.dsec') &&
    document.getElementById('setIcs').closest('.dsec').querySelector('#setExpIcs')!=null &&
    document.getElementById('setIcs').closest('.dsec').contains(document.getElementById('storeHint')),
    'h3='+(document.getElementById('setIcs').closest('.dsec').querySelector('h3')||{}).textContent);
  t('旧「清空数据」已拆成「清空记录」', !document.getElementById('setClear') &&
    !!document.getElementById('setClearRec'), String(!!document.getElementById('setClearRec')));
  /* v3.0.1：数据留存可追溯 —— 上面每一次打勾 / 撤销都必须落进事件日志 */
  var si=document.getElementById('storeInfo').textContent;
  t('事件日志已积累（打勾/撤销都记）', /日志 [1-9]\d* 条/.test(si), si);
  t('页脚显示保留策略与本地占用', /保留 \d+ 天 · [\d.]+ ?(B|KB)/.test(si), si);
  /* 事件流筛选 */
  document.getElementById('tabHist').click();
  var fbtns=q('#paneHist .fbtn');
  /* v3.4.0：历史面板从「计数」换成「完成率」——四格仍是四格（.kpis 是 2 列网格，
     加第五格会破版），但语义全换了。信息不能丢：事件条数须仍在 storeHint。 */
  var ph=document.getElementById('paneHist');
  t('v3.4.0 当日结算单 = 读数 + 14 格实物 + 三行小计（不是四张 KPI 卡）',
    q('#paneHist .settle').length===1 && !document.querySelector('#paneHist .kpis') &&
    q('#paneHist .st-ln').length===3,
    'settle='+q('#paneHist .settle').length+' kpis='+q('#paneHist .kpis').length+' lines='+q('#paneHist .st-ln').length);
  t('v3.24.0 打卡条正好 15 格，且状态类齐（dn/pg/ms/ut）',
    q('#paneHist .notches .nt').length===15,
    'nt='+q('#paneHist .notches .nt').length+' 类='+['dn','pg','ms','ut'].map(function(c){
      return c+':'+q('#paneHist .notches .nt.'+c).length;}).join(' '));
  t('v3.4.0 打卡条 aria-hidden 但有一句等价文本（图形不是无障碍空洞）',
    (document.querySelector('#paneHist .notches')||{}).getAttribute==='undefined' ||
    (document.querySelector('#paneHist .notches')||{}).getAttribute('aria-hidden')==='true' &&
    /今日 15 格：完成/.test((document.querySelector('#paneHist .sr')||{}).textContent||''),
    (document.querySelector('#paneHist .sr')||{}).textContent);
  /* v3.5.0：脚注里的「应做 N」必须跟着 DAY_TOTAL 走，不许再写死 27 */
  t('v3.24.0 完成率脚注写的是「应做 15」（动态，随分母；眼操与大题不进分母）',
    (function(){
      var hs=Array.prototype.slice.call(ph.querySelectorAll('.hint'));
      var h=hs.filter(function(e){ return e.textContent.indexOf('柱高')>=0; })[0];
      /* ⚠️ 旧值的反向断言（!/应做 27/）保留：它防的是「脚注写死了历史值」。
         v3.24.0 再加一条：也不能是 18（旧分母）—— 那是「改了分母忘了改文案」。*/
      return !!h && /应做 15/.test(h.textContent) &&
             !/应做 27/.test(ph.innerHTML) && !/应做 18/.test(ph.innerHTML);
    })(),
    (function(){ var hs=Array.prototype.slice.call(ph.querySelectorAll('.hint'));
      return (hs.filter(function(e){ return e.textContent.indexOf('柱高')>=0; })[0]||{}).textContent || 'missing'; })());
  t('v3.4.0 完成率读数 = 整数 + 升起的百分号',
    /^([0-9]{1,3}|—|休息日)$/.test((document.querySelector('#paneHist .st-big')||{}).textContent.replace('%','')) &&
    !!document.querySelector('#paneHist .st-big i'),
    (document.querySelector('#paneHist .st-big')||{}).className+' / '+(document.querySelector('#paneHist .st-big')||{}).textContent);
  t('v3.4.0 三种「空」各有其形：休息日 / 没开页面 / 零完成（不再共用一个灰）',
    q('#paneHist .bars .bx.ghost').length>=2 || /rest|blank/.test(document.querySelector('#paneHist .bars').innerHTML),
    'ghost='+q('#paneHist .bars .bx.ghost').length);
  t('v3.4.0 60% 有效门槛线在图上，且线上不带字（名字在图例，避免与空柱打架）',
    q('#paneHist .bars .thresh').length===1 &&
    getComputedStyle(document.querySelector('#paneHist .thresh')).borderTopStyle==='dashed' &&
    (document.querySelector('#paneHist .thresh')||{}).textContent==='',
    'thresh='+(document.querySelector('#paneHist .thresh')||{}).childElementCount);
  t('v3.4.0 图例复用主界面 .legend/.lg，四项含「有效线」名字（线在图上、名在线外）',
    q('#paneHist .bars + .legend .lg').length===4 &&
    /有效 60%/.test(document.querySelector('#paneHist .bars + .legend').textContent) &&
    !document.querySelector('#paneHist .thresh em'),
    'lg='+q('#paneHist .bars + .legend .lg').length);
  t('v3.4.0 小计三行标签 = 有效连续 / 留存内 N 天 / 这些天里漏做',
    /有效连续/.test(ph.textContent) && /留存内 \d+ 天/.test(ph.textContent) && /这些天里漏做/.test(ph.textContent),
    Array.prototype.slice.call(document.querySelectorAll('#paneHist .st-ln span')).map(function(x){return x.textContent;}).join(' | '));
  t('v3.4.0 近 14 天仍是 14 根柱子（换了画法没丢信息）',
    q('#paneHist .bars .bar').length===14, q('#paneHist .bars .bar').length);
  t('v3.4.0 .ics 后果预览就在导出按钮同一行（切换范围即改文案）',
    !!document.getElementById('icsPreview') && /条 · 每周 \d 天/.test(document.getElementById('icsPreview').textContent),
    document.getElementById('icsPreview').textContent);
  t('v3.4.0 口径诚实：提示里写明「净完成 = 打勾减撤销」与按当前休息日回算',
    /净完成/.test(document.getElementById('paneHist').textContent) &&
    /当前/.test(document.getElementById('paneHist').textContent), 'hint 文案');
  t('v3.4.0 事件条数与累计仍在数据留存提示里（搬家不是删除）',
    /条事件/.test(document.getElementById('storeHint').textContent),
    document.getElementById('storeHint').textContent);
  t('事件流有 6 个筛选', fbtns.length===6, fbtns.map(function(b){return b.textContent;}).join('|'));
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
  /* ═══ v3.3.1 全量扫描修复：层级 / 类名撞车 / 不可聚焦 / 小字与触控目标 ═══ */
  function z(sel){ return parseInt(getComputedStyle(document.querySelector(sel)).zIndex,10); }
  var zMask=z('.mask'), zDrawer=z('.drawer'), zRest=z('.restcov'), zAlert=z('.alert'), zToast=z('.toast');
  t('层级：遮罩<抽屉<休息盖屏<提醒弹窗<轻提示',
    zMask<zDrawer && zDrawer<zRest && zRest<zAlert && zAlert<zToast,
    [zMask,zDrawer,zRest,zAlert,zToast].join('<'));
  /* ═══ v3.9.0 · 今日结算（每天 20:30 汇报当天完成情况，只读不改）═══
     这一屏是「一天的收据」：14 格刻度 + 四组小计 + 一句结语。
     断言里最要紧的两条是**行为联动**：勾一件，读数必须跟着走；且读数与页脚同源。 */
  t('v3.9.0 战报覆盖层存在且默认隐藏（visibility，不是只把 opacity 归零）',
    !!document.getElementById('report') &&
    !document.getElementById('report').classList.contains('show') &&
    document.getElementById('report').getAttribute('aria-hidden')==='true' &&
    getComputedStyle(document.querySelector('.report')).visibility==='hidden',
    String(!!document.getElementById('report')));
  t('v3.9.0 层级：提醒弹窗 < 今日结算 < 轻提示',
    z('.alert')<z('.report') && z('.report')<z('.toast'),
    [z('.alert'),z('.report'),z('.toast')].join('<'));
  t('v3.11.0 页脚「今日 N/14」就是翻开结算的入口（#stat 仍在，口径不变）',
    !!document.getElementById('btnReport') &&
    document.getElementById('btnReport').contains(document.getElementById('stat')),
    String(!!document.getElementById('btnReport')));
  document.getElementById('btnReport').click();
  t('v3.9.0 点页脚 → 战报真的打开',
    document.getElementById('report').classList.contains('show') &&
    document.getElementById('report').getAttribute('aria-hidden')==='false', '');
  t('v3.24.0 战报 15 格实物（同一个 todayNotches，与抽屉打卡条同源）',
    q('#repGrid .nt').length===15 &&
    q('#repGrid .nt.dn').length+q('#repGrid .nt.pg').length+q('#repGrid .nt.ms').length+q('#repGrid .nt.ut').length===15,
    q('#repGrid .nt').length+' 格');
  /* v3.15.0：听说组与突围组退场 ⇒ 战报小计 5 组 → **3 组**（英语卷 / 背诵 / 默写）。 */
  /* v3.23.0：眼操独立成组 ⇒ 战报小计 4 组 → 5 组；
     v3.24.0：默写退场 ⇒ 回到 **4 组**（英语/语文/背诵/眼保健操）。
     ⚠️ 注意与「分母」区分：战报列出眼操（因为它有 checkbox、有完成记录），
        但页脚分母是 15（todayStats().total / DAY_TOTAL 只数 ALL，眼操不进 ALL）。
        这**正是**用户确认的口径（可打勾但不影响完成率）——
        若哪天这两处数字对不上，就是「眼操混进分母」了。
     🔴 三个数必须分开钉：**战报组数 4 / 打卡条格数 15 / 任务格数 17** ——
        它们来自三个不同的集合（§3zc：可打勾 ≠ 进分母）。*/
  t('v3.24.0 战报四组小计都是 N/M 形式（英语/语文/背诵/眼保健操），且有一句结语',
    q('#repList li').length===4 &&
    q('#repList li').every(function(li){ return /\d\/\d/.test(li.textContent); }) &&
    (document.getElementById('repLine').textContent||'').length>0,
    q('#repList li').map(function(li){ return li.textContent; }).join(' / ')+' → '+document.getElementById('repLine').textContent);
  t('v3.13.0 刻度两端是真实首末时刻（17 格是件数不是时长，别按时间比例画）',
    (document.getElementById('repCap').textContent||'').indexOf('06:30')>=0 &&
    (document.getElementById('repCap').textContent||'').indexOf('21:30')>=0,
    document.getElementById('repCap').textContent);
  (function(){
    var d0=/完成(\d+)/.exec(document.getElementById('repRead').textContent);
    document.getElementById('repClose').click();
    /* ⚠️ v3.24.0：样本格默写已退场 ⇒ 换背诵（.sbox.g-rec 恒有 3 格）。
       原来的 `.sbox.g-dict .sbtn` 在默写删除后是 null，null.click() 抛 TypeError
       ⇒ 整段 IIFE 崩（症状「条数偏少」，不是红）。*/
    var b=document.querySelector('.sbox.g-rec .sbtn'); b.click();
    document.getElementById('btnReport').click();
    var d1=/完成(\d+)/.exec(document.getElementById('repRead').textContent);
    var foot=/今日 <b>(\d+)<\/b>/.exec(document.getElementById('stat').innerHTML);
    t('v3.9.0 勾一件 → 战报完成数 +1，且与页脚同源（不是静态文案）',
      !!(d0&&d1&&foot) && (+d1[1])===(+d0[1])+1 && foot[1]===d1[1],
      (d0?d0[1]:'?')+' → '+(d1?d1[1]:'?')+' · 页脚 '+(foot?foot[1]:'?'));
    document.getElementById('repClose').click();
    b.click();                                   /* 撤销回来，不留状态 */
  })();
  t('v3.9.0 关掉后战报与它的按钮都不可聚焦',
    getComputedStyle(document.querySelector('.report')).visibility==='hidden' &&
    getComputedStyle(document.getElementById('repClose')).visibility==='hidden', '');
  t('v3.9.0 设置面板里有「今日结算」开关（可关掉这个自动汇报）',
    !!document.getElementById('setReportOn'), String(!!document.getElementById('setReportOn')));

  /* ═══ v3.10.1 全量扫描修复 —— 全部按「行为」断言，不查静态文案 ═══
     （静态文案断言在 v2.9.1 那轮就吃过亏：页脚分子不同源时「今日 0/14」照样印得出来） */
  t('v3.10.1 结算层有焦点陷阱（Tab 只在层内循环，与弹窗 / 抽屉 / 盖屏同一纪律）',
    (function(){
      document.getElementById('btnReport').click();
      var b=document.getElementById('repClose'); b.focus();
      b.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true}));
      var stayed=(document.activeElement===b);
      document.getElementById('repClose').click();
      return stayed; })(),
    'active='+(document.activeElement?(document.activeElement.id||document.activeElement.tagName):'?'));
  /* v3.11.0 实测排查（这条抓的是「上面那条为什么红」的根因）：
     四层覆盖层原来都写 `transition:...,visibility .3s` —— 可见性到过渡中点才翻转，
     而打开时的 focus() 只等 0~80ms，于是 focus 打在**还 hidden** 的按钮上静默失败。
     一条查结构（四层基态的 visibility 分段必须是 `0s <dur>`），一条查行为（打开后立刻可聚焦）。 */
  /* ⚠️ 断言必须读**长手属性**（transitionDuration / transitionDelay），
     不能读 `transition` 简写：Chrome 把 `visibility 0s .3s`（0s 时长 + .3s 延迟）
     序列化成 `visibility 0.3s` —— 把 0s 吞了，照简写写断言就必然假红（踩过）。 */
  var visDelay = (function(sel){
    var ss=document.styleSheets[0];
    for(var i=0;i<ss.cssRules.length;i++){
      var r=ss.cssRules[i];
      if(r.selectorText!==sel || !r.style) continue;
      var props=(r.style.transitionProperty||'').split(','),
          durs=(r.style.transitionDuration||'').split(','),
          dels=(r.style.transitionDelay||'').split(',');
      for(var j=0;j<props.length;j++){
        if(props[j].trim()!=='visibility') continue;
        var d=(durs[j]!==undefined?durs[j]:durs[durs.length-1]||'').trim();
        var e=(dels[j]!==undefined?dels[j]:dels[dels.length-1]||'').trim();
        return { d:d, e:e };
      }
      return { d:'', e:'' };
    }
    return null;
  });
  t('v3.11.0 四层覆盖层的可见性过渡 = 「显示立刻可见 / 隐藏等淡出」（时长 0s + 延迟 = 淡出时长）',
    ['.alert','.report','.restcov','.drawer'].every(function(k){
      var v=visDelay(k);
      return !!v && v.d==='0s' && v.e!=='0s' && parseFloat(v.e)>0; }),
    ['.alert','.report','.restcov','.drawer'].map(function(k){
      var v=visDelay(k)||{d:'?',e:'?'}; return k+' → '+v.d+' / '+v.e; }).join(' | '));
  t('v3.10.1 Esc 能关掉今日结算（原来漏了最上层，还会顺手关掉背后的提醒弹窗）',
    (function(){
      document.getElementById('btnReport').click();
      var opened=document.getElementById('report').classList.contains('show');
      document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
      return opened && !document.getElementById('report').classList.contains('show'); })(),
    'opened='+document.getElementById('report').classList.contains('show'));
  /* 🔴 v3.26.0 改写这条断言的**理由**（它在本轮第一次跑就红了）：
     原断言查的是设置面板里那句「20:00 最后一档」的字面文本，而它有两个过期来源：
       ① v3.15.0 听说 / 突围整层退场 ⇒ 「20:00 最后一档 = 突围 P4」这个说法本身已成假
          （v3.21.0 起 20:00 是**语文卷**的最后一格）；
       ② v3.26.0 顺手把这一行 stale 文案整句订正掉了（见 CHANGELOG 的 B2 条）。
     ⇒ **字面文本断言是最脆的一种**：文案一改就红，而且红的原因与被测行为无关。
     ⚠️ 但**不能简单删掉这条**（§3q：老断言变红先问「是 bug 还是纪律的正常表现」——
        它在钉「设置面板说的最后一档要和真实作息一致」，这个纪律仍然有效）。
     ⇒ 改为按**真源派生**：末档 = 活跃窗口最后一格（WIN_END-1 = 20:00），
        且面板里必须出现真实存在的 20:00，且不再出现已退场的「突围」字样。 */
  t('v3.26.0 设置「活跃窗口」行按真源派生：末档 20:00，且不含已退场层的字样',
    (function(){ document.getElementById('tabSet').click();
      var x=document.getElementById('paneSet').textContent;
      var row=x.match(/活跃窗口[\s\S]{0,120}/);
      return !!row && row[0].indexOf('20:00')>=0 && row[0].indexOf('突围')<0
             && row[0].indexOf('空档')<0; })(),
    (function(){ document.getElementById('tabSet').click();
      var x=document.getElementById('paneSet').textContent;
      var m=x.match(/活跃窗口[\s\S]{0,120}/); return m?m[0]:'(未找到活跃窗口行)'; })());
  /* v3.11.0：表盘里那行色注**已删除**。删它的三条理由（当时实测）：
     字号约 6.8px、对比度约 2.8:1（远低于 AA 4.5:1），且信息与下方图例完全重复。
     所以断言改成「它真的不在了」+「信息落在图例上」——
     原来那两条断言量的是它的实宽，元素没了再量宽度是假命题，而且它会抛
     TypeError 把整段断言打哑（v3.11.0 实测：103 条一条都没吐出来）。 */
  t('v3.11.0 表盘色注已删除（低对比度 + 与图例重复 → 删掉，而不是留着）',
    document.querySelector('.dial-note')===null,
    String(document.querySelector('.dial-note')));
  /* v3.15.0：听说（黄）与突围（青）退场 ⇒ 图例 4 格 → **3 格**（紫背诵类 / 绿眼操 / 灰空档）。
     ⚠️ 判据不能只查「总数 = 3」—— 换成任意三种颜色也能过。
        真正的判据是**黄/青两枚确实不在了**（那两枚正是听说/突围的身份标记）。 */
  t('v3.15.0 图例 4 格（紫 英语卷 / 青 语文卷 / 绿 眼保健操 / 灰 空档），黄(#d9a520)青(#5a9ec9)两枚已下线',
    (function(){ var L0=document.querySelector('.legend');   /* 抽屉历史面板也复用 .legend/.lg，必须限定主图例 */
      var g=L0?Array.prototype.slice.call(L0.querySelectorAll('.lg')):[];
      var html=L0?L0.innerHTML:'';
      /* v3.21.0：图例 4 格，语文卷插在第二位 ⇒ 眼操 / 空档各后移一格。
         ⚠️ 顺序也是判据的一部分 —— 只查「有青色的那一格」会放过「语文卷与眼操位置互换」。*/
      return g.length===4 && !/#d9a520/i.test(html) && !/#5a9ec9/i.test(html) &&
             g[0].textContent.indexOf('背诵类')>=0 && g[1].textContent.indexOf('语文卷')>=0 &&
             g[2].textContent.indexOf('眼保健操')>=0 &&
             g.every(function(e){ return e.textContent.length>0; }); })(),
    (function(){ var L0=document.querySelector('.legend');
      return L0?Array.prototype.slice.call(L0.querySelectorAll('.lg')).map(function(e){ return e.textContent; }).join(' / '):'no legend'; })());

  /* .sec（抽屉分组）与 .btn.sec（次按钮）同名 → 16px 下边距串到按钮上，控件行高矮不一 */
  var ePri=document.querySelector('.ctrl .btn.pri'), eSec=document.querySelector('.ctrl .btn.sec'),
      bPri=ePri?ePri.getBoundingClientRect():{height:0,top:0},
      bSec=eSec?eSec.getBoundingClientRect():{height:0,top:0};
  t('控件行按钮等高（.sec 类名不再撞车）',
    Math.abs(bPri.height-bSec.height)<=1 && Math.abs(bPri.top-bSec.top)<=1,
    'pri='+bPri.height.toFixed(1)+' sec='+bSec.height.toFixed(1));

  /* v3.20.0 新增 .permbar 通知授权提示条 —— 把两个实测出来的对比度钉死。
     ⚠️ 为什么必须钉：这两个值当初是**离线算出来的**（skill §3c-0），
     而「调低透明度让它看起来更轻」是改CSS 时最顺手的动作 ——
     一旦被下调，套件会立刻抓到，而不是等到某天有人读不出字。
     ① .pgo 边框承载「这是个可点的东西」⇒ WCAG 1.4.11 需 3:1（实测 .70 → 3.91:1，
        原 .34 只有 1.94:1）；② 静音态 opacity 连乘后 .pt 正文需 4.5:1
        （实测 .90 → 4.53:1，原 .78 只有 3.76:1）。
     ⚠️ 判据读的是**源码里的字面值**，不是 computed —— 审计脚本的输入必须来自源码。 */
  (function(){
    var css=document.querySelector('style')?document.querySelector('style').textContent:'';
    var m=/\.permbar \.pgo\{[^}]*border:1px solid rgba\(201,162,39,([.\d]+)\)/.exec(css);
    t('v3.20.0 .permbar 按钮边框透明度 ≥ .70（WCAG 1.4.11 需 3:1）',
      !!m && parseFloat(m[1])>=0.70, m?('alpha='+m[1]):'未找到该规则');
    var m2=/body\.is-quiet \.permbar\{opacity:([.\d]+)\}/.exec(css);
    t('v3.20.0 静音态 .permbar opacity ≥ .90（连乘后正文需 4.5:1）',
      !!m2 && parseFloat(m2[1])>=0.90, m2?('opacity='+m2[1]):'未找到该规则');
    /* 🔴 v3.28.0：上面那条只证明「源码里的值够亮」，**证明不了这条 CSS 会生效**。
       实踩：全仓从来没有给 body 挂过 `is-quiet`（is-paused / is-off / is-rest 三个都有
       toggle，唯独它漏了）⇒ 那条规则零匹配、静音态的压暗反馈整条失效，
       而套件**一直是绿的** —— 因为它读的是 CSS 字面值，不是「类挂没挂」。
       ⇒ 通用判据：**CSS 规则存在 ≠ 它生效**；审视觉纪律时要同时问「谁挂这个类」。
       补行为断言：点静音按钮，body 上的类必须跟着翻；点两次把状态还原（别污染后面的段）。 */
    (function(){
      var bs=document.getElementById('btnSound');
      var had=document.body.classList.contains('is-quiet'), a=null, b=null;
      if(!bs){ t('v3.28.0 静音态 body.is-quiet 有挂载点', false, 'no #btnSound'); return; }
      bs.click(); a=document.body.classList.contains('is-quiet');
      bs.click(); b=document.body.classList.contains('is-quiet');
      t('v3.28.0 静音态 body.is-quiet 有挂载点（类跟着按钮翻，点回去能还原）',
        a===!had && b===had, '初始='+had+' 点后='+a+' 再点='+b);
    })();
    /* 挂在 .ctrl 与 footer 之间 —— 不进 .tl（21 行硬断言）、不进 .ctrl（等高断言） */
    var pb=document.getElementById('permbar');
    t('v3.20.0 提示条挂在 .stage 直属下（不进 .tl / .ctrl）',
      !!pb && pb.parentNode && !pb.closest('.tl') && !pb.closest('.ctrl'),
      'parent='+(pb&&pb.parentNode?pb.parentNode.className:'null'));
      /* 🔴 v3.22.1：**位置本身就是可用性缺陷**（用户报「没有看到开启桌面卡片」）。
       实测定责：提示条原挂在 `.ctrl` 与 footer 之间，而 `.ctrl` 在账本 + 政治大题区之后
       ⇒ 按钮 top≈1370px / 文档高 1400px ⇒ **首屏完全看不到**，
          元素本身却是 `hidden=false / display:flex / visible`（所以「它在」与「你看得到」是两件事）。
       🔴 v3.29.0：阈值从「900px（按 1400px 测试视口量）」改成**与真实最小视口挂钩**——
          v3.22.1 修完按钮仍在 top≈675px：1280×800 的真实笔记本上正好落在首屏外，
          用户 2026-10-13 再次报告「没有看到授权桌面卡片的东西」，而旧阈值全绿。
          ⇒ 判据 = 顶边 < 240px（钉住「贴在卡片顶部」）且 < 当前视口一半
             （换任何视口重跑都先红、要重新量，不搞放之四海皆准的数字）。*/
    t('v3.29.0 授权入口在首屏内（按钮 top < 240px 且 < 半屏，不需要滚动就能看到）',
      (function(){
        var go=document.getElementById('permbarGo');
        if(!go) return false;
        var r=go.getBoundingClientRect();
        return r.top>0 && r.top<240 && r.top<window.innerHeight*0.5 && r.height>0;
      })(),
      (function(){
        var go=document.getElementById('permbarGo');
        if(!go) return 'noGo';
        var r=go.getBoundingClientRect();
        return 'top='+Math.round(r.top)+' h='+Math.round(r.height)+
               ' docH='+document.documentElement.scrollHeight;
      })());
    t('v3.22.1 提示条挂在 .ledger **之前**（DOM 顺序，不在账本下方）',
      (function(){
        var bar=document.getElementById('permbar'), led=document.getElementById('tasks');
        if(!bar||!led) return false;
        return !!(bar.compareDocumentPosition(led) & Node.DOCUMENT_POSITION_FOLLOWING);
      })(),
      'permbar→tasks 顺序');
})();
  var aOk=document.getElementById('alertOk').getBoundingClientRect(),
      aSn=document.getElementById('alertSnooze').getBoundingClientRect();
  t('弹窗两按钮顶边对齐', Math.abs(aOk.top-aSn.top)<=1, aOk.top.toFixed(1)+' / '+aSn.top.toFixed(1));
  t('抽屉分组已改名 .dsec 且 9 块', q('.dbody .dsec').length===9 && q('.dbody .sec').length===0,
    'dsec='+q('.dbody .dsec').length);
  /* 关掉的弹窗 / 盖屏不能还留在 Tab 序列里（原来只把 opacity 归零）。
     v3.11.0：断言前先把过渡掐掉再读终态 —— 否则「关掉后 visibility 还是 visible」
     只是淡出没走完的中间态，断言会变成时序依赖（而且这条原本就是靠 150ms 的滞后才假绿的）。 */
  t('v3.11.0 关掉的弹窗不可聚焦（不在 Tab 序列里；断言前掐掉过渡，读的是终态）',
    (function(){
      var a=document.querySelector('.alert'), ok=document.getElementById('alertOk'),
          sn=document.getElementById('alertSnooze');
      var kb=document.getElementById('alertOk'); if(kb) kb.click();   /* 万一此刻正有自动弹出的 */
      return !a.classList.contains('show') &&
             getComputedStyle(ok).visibility==='hidden' &&
             getComputedStyle(sn).visibility==='hidden'; })(),
    'alert 的 classList='+(document.querySelector('.alert').className||'(空)')+
    ' · alertOk visibility='+getComputedStyle(document.getElementById('alertOk')).visibility);
  t('未打开的休息盖屏不可聚焦',
    getComputedStyle(document.getElementById('restSkip')).visibility==='hidden',
    getComputedStyle(document.getElementById('restSkip')).visibility);
  /* 小字与触控目标下限（实测：NEXT 8px / 图表日期 8px / 滑杆 4px 高）
     ⚠️ 触控目标要量 getBoundingClientRect → 元素必须在活动标签页里，hidden 的面板没有布局 */
  (function(){
    var tiny=[];
    document.querySelectorAll('.card *,.drawer *').forEach(function(el){
      if(!el.textContent || el.children.length) return;
      var fs=parseFloat(getComputedStyle(el).fontSize);
      if(el.textContent.trim() && fs>0 && fs<8.5) tiny.push(el.tagName+'.'+el.className+' '+fs);
    });
    t('无 <8.5px 文字', tiny.length===0, tiny.slice(0,4).join(','));
    document.getElementById('tabSet').click();
    var vol=document.getElementById('setVol').getBoundingClientRect();
    t('音量滑杆可点区域 ≥24px', vol.height>=24, vol.height);
    var small=[];
    document.querySelectorAll('button').forEach(function(b){
      var r=b.getBoundingClientRect();
      if(r.width>0 && r.height>0 && (r.width<24||r.height<24)) small.push((b.id||b.className)+' '+Math.round(r.width)+'x'+Math.round(r.height));
    });
    t('按钮触控目标 ≥24px', small.length===0, small.slice(0,4).join(','));
    document.getElementById('tabAbout').click();
  })();
  /* 休息日压暗不能再把文字拉到不达 AA：opacity 下限 .8 */
  t('休息日账本压暗不超过 .8（否则时间标签不达 AA）',
      (function(){ var css='';
        for(var i=0;i<document.styleSheets[0].cssRules.length;i++){
          var r=document.styleSheets[0].cssRules[i];
          if(r.selectorText && r.selectorText.indexOf('body.is-rest .ledger')>=0) css+=r.style.opacity+' ';
        }
        return parseFloat(css)>0 && parseFloat(css)>=0.8; })(),
      (function(){ for(var i=0;i<document.styleSheets[0].cssRules.length;i++){
          var r=document.styleSheets[0].cssRules[i];
          if(r.selectorText && r.selectorText.indexOf('body.is-rest .ledger')>=0) return String(r.style.opacity); }
        return 'missing'; })());
  /* 更新日志折叠箭头：展开态 ▸ 被 rotate(90deg) 撑宽，曾被 .grp{overflow:hidden} 裁掉 3px */
  (function(){
    var d=document.querySelector('#paneAbout details.logv');
    t('更新日志行不溢出', d && d.scrollWidth-d.clientWidth<=1,
      d ? (d.scrollWidth-d.clientWidth) : 'missing');
  })();
  /* 错题层删除后的残留：紧凑网格类名不该再出现在模板里 */
  t('v3.8.0 账本只有一个时间轴容器（.lgrid 已除名，compact 尾巴无从附着）',
    q('.tl').length===1 && q('.tl').every(function(g){ return g.className==='tl'; }) &&
    q('.lgrid').length===0,
    q('.tl').map(function(g){ return g.className; }).join('|')+' / lgrid='+q('.lgrid').length);
  /* 现役代码（应用自己的 style + 最长那段 script，不含种子与本断言脚本）
     不该再出现错题层那枚青 / 紧凑网格类名 */
  (function(){
    function appSrc(){ var best='';
      document.querySelectorAll('script').forEach(function(s){ if(s.textContent.length>best.length) best=s.textContent; });
      var st=document.querySelector('style'); return (st?st.textContent:'')+best; }
    var src=appSrc();
    t('现役代码不再出现错题层青色 / 紧凑网格',
      src.indexOf('4b93a8')<0 && src.indexOf('lgrid')<0 && src.length>60000,
      '应用源码 '+(src.length/1024).toFixed(0)+'KB · 4b93a8@'+src.indexOf('4b93a8')+' · lgrid@'+src.indexOf('lgrid'));
  })();
  }catch(e){
    L.push('FAIL | ⚠️ 断言脚本执行中断（此后的断言全部丢失 → 条数会偏少，别把这当零失败）| '+(e&&e.message));
    L.push('FAIL | ⚠️ 中断位置 | '+String((e&&e.stack)||'').split('\n')[1]);
  }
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


# ── v3.11.0：退出码 —— 「静默归零」与「有 FAIL」都必须让调用方看见 ──
# 教训：断言脚本崩溃时输出是「合计 0 条，FAIL 0 条」（读起来像零失败），退出码还是 0。
# 于是 git push 之后才在线上发现改动没生效。条数下限刻意写得保守：
# 它只用来抓「整套被打哑」，不是用来数断言个数的。
_MIN_ASSERT = 95
print("\n[4] 结论")
if len(lines) < _MIN_ASSERT:
    print("  !!! 只拿到 %d 条断言（应 ≥ %d）：断言脚本很可能中途崩溃，本次结果不可信" % (len(lines), _MIN_ASSERT))
    print("      查法：把 verify.html 用真 Chrome 打开，看控制台第一处 TypeError")
    sys.exit(2)
if fails:
    print("  !!! %d 条断言未通过 —— 见上面 FAIL 行" % len(fails))
    sys.exit(1)
print("  %d 条全过" % len(lines))
