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
  /* v3.8.0：账本从「四张分组卡片 + 横排方格」改成一条竖向时间轴（06:00–21:00）。
     结构断言换成：任务行 16 + 空档刻度 4 + 轴顶 5 枚分组 chip，以及轴的时序本身。 */
  t('v3.8.0 时间轴 = 16 个任务行 + 4 个空档刻度（07/08/09/21）',
    q('.tl > .sbox').length===16 && q('.tl > .tlrow').length===4,
    'sbox='+q('.tl > .sbox').length+' tlrow='+q('.tl > .tlrow').length);
  /* 行了：轴 20 行 = 16 个任务行（含 14:30 / 20:30 两个半点任务）+ 4 个空档刻度。
     别把 14:30 / 20:30 再算一遍 —— 它们本来就是那 16 个任务里的两个（v3.8.0 实踩）。 */
  t('v3.10.0 轴顶 5 枚分组 chip（计数 #lc-* 与 NEXT #nx-* 都还在）',
    q('.tlhead .gv b').map(function(b){ return b.id; }).join(',')==='lc-lsn,lc-rec,lc-wd,lc-eye,lc-dict' &&
    q('.tlhead .gnx').length===5,
    q('.tlhead .gv b').map(function(b){ return b.id; }).join(','));
  var l=q('.sbox.g-lsn').length, e=q('.sbox.g-eye').length,
      rc=q('.sbox.g-rec').length, dc=q('.sbox.g-dict').length,
      wd=q('.sbox.g-wd').length, wr=q('.sbox.g-write').length;
  t('v3.10.0 格子 听说4/背诵4/突围3/眼操2/默写3 = 16，且无写作行',
    wr===0&&l===4&&e===2&&wd===3&&rc===4&&dc===3, [wr,l,e,wd,rc,dc].join('/')+' 合计='+(l+e+wd+rc+dc));
  var rl2=q('.sbox.g-rec .slabel'), dl2=q('.sbox.g-dict .slabel');
  /* v3.7.0：背诵与听说整点交替；撞眼操整点（14/20）的那段退到 :30（这次轮到听说） */
  t('v3.10.0 背诵四格 10:00/13:00/16:00/19:00',
    rl2.map(function(x){return x.textContent;}).join('/')==='10:00/13:00/16:00/19:00',
    rl2.map(function(x){return x.textContent;}).join('/'));
  t('v3.5.0 默写 3 格全 06:00', dl2.length===3 && dl2.every(function(x){return x.textContent==='06:00';}),
    dl2.map(function(x){return x.textContent;}).join('/'));
  var el2=q('.sbox.g-eye .slabel');
  t('v3.7.0 眼操两组 14:00/20:00（不再挂 21:00 收工）',
    el2.map(function(x){return x.textContent;}).join('/')==='14:00/20:00',
    el2.map(function(x){return x.textContent;}).join('/'));
  t('休息覆盖层存在', !!document.getElementById('restcov') && !!document.getElementById('restSkip'),
    String(!!document.getElementById('restcov')));
  t('toast 在抽屉之上(z>=150)', parseInt(getComputedStyle(document.getElementById('toast')).zIndex,10)>=150,
    getComputedStyle(document.getElementById('toast')).zIndex);
  t('弹窗提示行存在(#alertHint)', !!document.getElementById('alertHint'),
    String(!!document.getElementById('alertHint')));
  /* 行为联动（不是静态文案）：轴上第一行必须是 06:00 —— 默写在 09:00 锚点之前也得排在最上 */
  t('v3.8.0 时间轴首行 = 06:00 默写，末行 = 21:00（轴范围 06:00–21:00）',
    (function(){ var a=q('.tl > *');
      if(a.length!==20) return false;
      var s=a[0].querySelector('.slabel'), z=a[a.length-1].querySelector('.slabel');
      return s.textContent==='06:00' && z.textContent==='21:00'; })(),
    q('.tl > *').length+' 行 · 首='+((q('.tl > *')[0]||{}).textContent||'?').slice(0,5));
  t('v3.8.0 时间轴时刻单调不减（五组混排后顺序就是一天的顺序）',
    (function(){ var a=q('.tl > *').map(function(r){
        var p=r.querySelector('.slabel').textContent.split(':');
        return parseInt(p[0],10)*60+parseInt(p[1],10); });
      for(var i=1;i<a.length;i++){ if(a[i]<a[i-1]) return false; }
      return a.length===20 && a[0]===360 && a[a.length-1]===1260; })(),
    q('.tl > *').map(function(r){ return r.querySelector('.slabel').textContent; }).join(' '));
  t('v3.8.0 任务行右端都有复选框、空档行一个都没有',
    q('.tl > .sbox').every(function(r){ return !!r.querySelector('.sbtn'); }) &&
    q('.tl > .tlrow').every(function(r){ return !r.querySelector('.sbtn'); }),
    'sbox='+q('.tl > .sbox').length+' tlrow='+q('.tl > .tlrow').length);
  t('v3.8.0 轴上不残留旧分组卡片（.lrow / .lhead / .lgrid 全数除名）',
    q('.lrow').length===0 && q('.lhead').length===0 && q('.lgrid').length===0,
    'lrow='+q('.lrow').length+' lhead='+q('.lhead').length+' lgrid='+q('.lgrid').length);
  t('v3.8.0 空档刻度只说空档，不冒充任务',
    q('.tl > .tlrow').every(function(r){ return /空档|收工/.test(r.textContent); }),
    q('.tl > .tlrow').map(function(r){ return r.querySelector('.stx').textContent; }).join('/'));
  /* 注意：主脚本是 IIFE，SLOTS/LSNS/RECS/DICTS 都不是全局，断言只能用 DOM；
     需要断言内部状态时走 verify2_hourly.py 的 window.__T 钩子。 */
  var ll=q('.sbox.g-lsn .slabel');
  t('v3.10.0 听说四格 = 11:00/14:30/17:00/20:30（撞眼操整点退 :30 的两段在内）',
    ll.map(function(x){return x.textContent;}).join('/')==='11:00/14:30/17:00/20:30',
    ll.length+' 格: '+ll.map(function(x){return x.textContent;}).join('/'));
  var wl=q('.sbox.g-wd .slabel');
  t('v3.10.0 突围三格 = 12:00/15:00/18:00',
    wl.map(function(x){return x.textContent;}).join('/')==='12:00/15:00/18:00',
    wl.length+' 格: '+wl.map(function(x){return x.textContent;}).join('/'));
  /* 强化（v3.8.0 实踩）：原来只查 `length>0`，而 `--:--` 也非空 →
     lcEl/nxEl 挂成 null（headEl 游离时 getElementById 取不到）时这条照样假绿。
     现在要求它长得像一个时刻，并把四个 chip 一起查。 */
  var lx=document.getElementById('nx-lsn');
  t('v3.10.0 五枚 chip 的 NEXT 都是真时刻（不是 --:-- 占位）',
    q('.tlhead .gnx').length===5 && q('.tlhead .gnx').every(function(e){
      return /^(休息日|明日 \d{2}:\d{2}|\d{2}:\d{2})$/.test(e.textContent.trim()); }),
    q('.tlhead .gnx').map(function(e){ return e.textContent; }).join('|'));
  t('v3.7.0 stat 总数 16', document.getElementById('stat').textContent.indexOf('/16')>=0,
    document.getElementById('stat').textContent);
  t('v3.10.0 legend=5（红写作已除名，天青突围顶上）', q('.legend .lg').length===5, q('.legend .lg').length);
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
  t('eyes 菱形=2', q('#eyes > g').length===2, q('#eyes > g').length);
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
  t('v3.10.0 副标题含「听说⇄背诵⇄突围 每小时轮换」', !!sub && sub.textContent.indexOf('听说⇄背诵⇄突围 每小时轮换')>=0,
    sub ? sub.textContent : 'missing');
  t('副标题不再含错题 chip', !!sub && sub.textContent.indexOf('错题')<0,
    sub ? sub.textContent : 'missing');
  t('v3.7.0 副标题含「眼操 14/20」「默写 06:00」「休息 每 20min」',
    !!sub && sub.textContent.indexOf('眼操 14/20')>=0
    && sub.textContent.indexOf('默写 06:00')>=0
    && sub.textContent.indexOf('休息 每 20min')>=0, sub ? sub.textContent : 'missing');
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
  t('图例含 听说/眼操/背诵默写/突围 且再无科目写作',
    lgs.filter(function(x){ return /英语听说|眼保健操|背诵默写|单词突围/.test(x); }).length===4 &&
    lgs.filter(function(x){ return /写作/.test(x); }).length===0,
    lgs.join('/'));
  /* 交互冒烟：勾第一格（默写行）→ 行内计数 1 + done 态；再点一次撤销 */
  var box=document.querySelector('.sbox.g-dict'), b=box.querySelector('.sbtn');
  b.click();
  t('勾第一格 → lc-dict=1', document.getElementById('lc-dict').textContent==='1',
    document.getElementById('lc-dict').textContent);
  t('勾第一格 → done 态', box.classList.contains('done'), box.className);
  b.click();
  t('再点撤销 → lc-dict=0', document.getElementById('lc-dict').textContent==='0',
    document.getElementById('lc-dict').textContent);
  /* v2.9.1 回归：页脚分子必须把每一层都算进去（当年分母 20 = 写作 6 + 眼操 3 + 听说 11，
     todayStats() 只遍历 SLOTS 时分子封顶 9）。
     v3.7.0 起分母 = ALL.length = 16，分子与分母同读一张表。 */
  var lbox=document.querySelector('.sbox.g-lsn'), lbtn=lbox.querySelector('.sbtn');
  lbtn.click();
  t('听说打勾 → lc-lsn=1', document.getElementById('lc-lsn').textContent==='1',
    document.getElementById('lc-lsn').textContent);
  t('听说打勾 → 页脚 今日 <b>1</b>/16',
    document.getElementById('stat').innerHTML.indexOf('今日 <b>1</b>/16')>=0,
    document.getElementById('stat').innerHTML);
  lbtn.click();
  t('听说撤销 → 页脚回今日 <b>0</b>/16',
    document.getElementById('stat').innerHTML.indexOf('今日 <b>0</b>/16')>=0,
    document.getElementById('stat').innerHTML);
  /* ═══ v3.6.0 · 到点未完成（miss）═══
     miss 的判据就是「真实 now 已过点」，套件没法像休息日那样把时钟钉死，
     所以期望值**按当前时刻现推**，别写死「06:00 应该 miss」—— 凌晨跑就是假红（规则⑯）。 */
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
    /* 06:00 之前 exp 天然为 0，那时只校验「一个都不许 miss」 */
    t('v3.6.0 到点未打勾=miss（现推 '+exp+' 格到点）',
      wrong.length===0 && (exp>0 || nm<360),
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
    if(!target){ t('v3.6.0 打勾后 miss 消失', true, '06:00 前无到点格，跳过'); return; }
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
  t('设置面板 7 个星期按钮', q('#setWeeks .wd').length===7, q('#setWeeks .wd').length);
  t('设置面板休息日高亮 = 种子那天', q('#setWeeks .wd.on').length===1, q('#setWeeks .wd.on').length);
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
  t('v3.10.0 三档标签的条数是 6/9/16（精确比对，别再用 indexOf 蒙）',
    q('#setIcs option').map(function(o){return o.textContent;}).join('|')==='精简 6 条（眼操 + 背诵）|标准 9 条（再加 06:00 默写）|全部 16 条（再加听说与突围）',
    q('#setIcs option').map(function(o){return o.textContent;}).join(' / '));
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
  t('v3.4.0 当日结算单 = 读数 + 16 格实物 + 三行小计（不是四张 KPI 卡）',
    q('#paneHist .settle').length===1 && !document.querySelector('#paneHist .kpis') &&
    q('#paneHist .st-ln').length===3,
    'settle='+q('#paneHist .settle').length+' kpis='+q('#paneHist .kpis').length+' lines='+q('#paneHist .st-ln').length);
  t('v3.7.0 打卡条正好 16 格，且状态类齐（dn/pg/ms/ut）',
    q('#paneHist .notches .nt').length===16,
    'nt='+q('#paneHist .notches .nt').length+' 类='+['dn','pg','ms','ut'].map(function(c){
      return c+':'+q('#paneHist .notches .nt.'+c).length;}).join(' '));
  t('v3.4.0 打卡条 aria-hidden 但有一句等价文本（图形不是无障碍空洞）',
    (document.querySelector('#paneHist .notches')||{}).getAttribute==='undefined' ||
    document.querySelector('#paneHist .notches').getAttribute('aria-hidden')==='true' &&
    /今日 16 格：完成/.test((document.querySelector('#paneHist .sr')||{}).textContent||''),
    (document.querySelector('#paneHist .sr')||{}).textContent);
  /* v3.5.0：脚注里的「应做 N」必须跟着 DAY_TOTAL 走，不许再写死 27 */
  t('v3.7.0 完成率脚注写的是「应做 16」（动态，随分母）',
    (function(){
      var hs=Array.prototype.slice.call(ph.querySelectorAll('.hint'));
      var h=hs.filter(function(e){ return e.textContent.indexOf('柱高')>=0; })[0];
      return !!h && /应做 16/.test(h.textContent) && !/应做 27/.test(ph.innerHTML);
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
    document.querySelector('#paneHist .thresh').textContent==='',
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
     这一屏是「一天的收据」：16 格刻度 + 五组小计 + 一句结语。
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
  t('v3.9.0 页脚「今日 N/16」就是翻开结算的入口（#stat 仍在，口径不变）',
    !!document.getElementById('btnReport') &&
    document.getElementById('btnReport').contains(document.getElementById('stat')),
    String(!!document.getElementById('btnReport')));
  document.getElementById('btnReport').click();
  t('v3.9.0 点页脚 → 战报真的打开',
    document.getElementById('report').classList.contains('show') &&
    document.getElementById('report').getAttribute('aria-hidden')==='false', '');
  t('v3.9.0 战报 16 格实物（同一个 todayNotches，与抽屉打卡条同源）',
    q('#repGrid .nt').length===16 &&
    q('#repGrid .nt.dn').length+q('#repGrid .nt.pg').length+q('#repGrid .nt.ms').length+q('#repGrid .nt.ut').length===16,
    q('#repGrid .nt').length+' 格');
  t('v3.9.0 战报五组小计都是 N/M 形式，且有一句结语',
    q('#repList li').length===5 &&
    q('#repList li').every(function(li){ return /\d\/\d/.test(li.textContent); }) &&
    (document.getElementById('repLine').textContent||'').length>0,
    q('#repList li').map(function(li){ return li.textContent; }).join(' / ')+' → '+document.getElementById('repLine').textContent);
  t('v3.9.0 刻度两端是真实首末时刻（16 格是件数不是时长，别按时间比例画）',
    (document.getElementById('repCap').textContent||'').indexOf('06:00')>=0 &&
    (document.getElementById('repCap').textContent||'').indexOf('20:30')>=0,
    document.getElementById('repCap').textContent);
  (function(){
    var d0=/完成(\d+)/.exec(document.getElementById('repRead').textContent);
    document.getElementById('repClose').click();
    var b=document.querySelector('.sbox.g-dict .sbtn'); b.click();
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
     （静态文案断言在 v2.9.1 那轮就吃过亏：页脚分子不同源时「今日 0/16」照样印得出来） */
  t('v3.10.1 结算层有焦点陷阱（Tab 只在层内循环，与弹窗 / 抽屉 / 盖屏同一纪律）',
    (function(){
      document.getElementById('btnReport').click();
      var b=document.getElementById('repClose'); b.focus();
      b.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true}));
      var stayed=(document.activeElement===b);
      document.getElementById('repClose').click();
      return stayed; })(),
    'active='+(document.activeElement?(document.activeElement.id||document.activeElement.tagName):'?'));
  t('v3.10.1 Esc 能关掉今日结算（原来漏了最上层，还会顺手关掉背后的提醒弹窗）',
    (function(){
      document.getElementById('btnReport').click();
      var opened=document.getElementById('report').classList.contains('show');
      document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
      return opened && !document.getElementById('report').classList.contains('show'); })(),
    'opened='+document.getElementById('report').classList.contains('show'));
  t('v3.10.1 设置里的「活跃窗口」不再说 20:00 最后一档（20:30 还有末档听说）',
    (function(){ document.getElementById('tabSet').click();
      var x=document.getElementById('paneSet').textContent;
      return x.indexOf('20:30 最后一档')>=0 && x.indexOf('20:00 最后一档')<0; })(),
    '');
  t('v3.10.1 表盘色注已含单词突围（图例 5 格，色注就不能只写 3 色）',
    (document.querySelector('.dial-note').textContent||'').indexOf('青突围')>=0,
    document.querySelector('.dial-note').textContent);
  /* 补字之后要真的还在表盘里 —— 用 SVG 自己的 getBBox() 量文字实宽，
     与「y 那一行上的内圆弦长」比。别靠估算：宽度依赖字体度量，算不准。 */
  t('v3.10.1 色注实宽仍在表盘内圆里（补「青突围」后不能顶到圈外）',
    (function(){ var e=document.querySelector('.dial-note');
      if(!e||!e.getBBox) return false;
      var b=e.getBBox(); if(!b.width) return false;
      var cy=230, y=b.y+b.height/2, half=Math.sqrt(Math.max(0,214*214-(y-cy)*(y-cy)));
      return (b.x+b.width)<=230+half && b.x>=230-half; })(),
    (function(){ var e=document.querySelector('.dial-note'); if(!e||!e.getBBox) return 'no getBBox';
      var b=e.getBBox(); var y=b.y+b.height/2;
      return 'x '+b.x.toFixed(1)+'→'+(b.x+b.width).toFixed(1)+' · w='+b.width.toFixed(1)+' · 弦长='+(2*Math.sqrt(214*214-(y-230)*(y-230))).toFixed(1); })());

  /* .sec（抽屉分组）与 .btn.sec（次按钮）同名 → 16px 下边距串到按钮上，控件行高矮不一 */
  var bPri=document.querySelector('.ctrl .btn.pri').getBoundingClientRect(),
      bSec=document.querySelector('.ctrl .btn.sec').getBoundingClientRect();
  t('控件行按钮等高（.sec 类名不再撞车）',
    Math.abs(bPri.height-bSec.height)<=1 && Math.abs(bPri.top-bSec.top)<=1,
    'pri='+bPri.height.toFixed(1)+' sec='+bSec.height.toFixed(1));
  var aOk=document.getElementById('alertOk').getBoundingClientRect(),
      aSn=document.getElementById('alertSnooze').getBoundingClientRect();
  t('弹窗两按钮顶边对齐', Math.abs(aOk.top-aSn.top)<=1, aOk.top.toFixed(1)+' / '+aSn.top.toFixed(1));
  t('抽屉分组已改名 .dsec 且 9 块', q('.dbody .dsec').length===9 && q('.dbody .sec').length===0,
    'dsec='+q('.dbody .dsec').length);
  /* 关掉的弹窗 / 盖屏不能还留在 Tab 序列里（原来只把 opacity 归零） */
  t('未弹出的弹窗不可聚焦',
    getComputedStyle(document.getElementById('alertOk')).visibility==='hidden'
    && getComputedStyle(document.querySelector('.alert')).visibility==='hidden',
    getComputedStyle(document.getElementById('alertOk')).visibility);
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
