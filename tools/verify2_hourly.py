# -*- coding: utf-8 -*-
"""v2.9.0 集成测试：把内部函数挂到 window.__T，模拟到点时刻验证
   ① 09:00 / 09:30 完全静默（空档 —— 听说与错题都 10:00 起）  ② 10:00 三件事合并成一个弹窗
   ③ 去重不重复弹  ④ 关开关后不响  ⑤ 21:00 只有眼操（20:30 那格已过 grace）
   ⑥ 30 分钟网格 22 档（10:00 … 20:30）逐档可响
"""
import io, os, re, shutil, subprocess, sys, tempfile, time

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
CHROME = r"C:/Program Files/Google/Chrome/Application/chrome.exe"

# ── 确定性（v3.0.1）：休息日设成今天以外的某一天 ──
_JS_TODAY = (time.localtime().tm_wday + 1) % 7
_OFFSEED = (_JS_TODAY + 4) % 7
SEED_JS = ('<script>try{localStorage.setItem("rr_offdays","%d");}catch(e){}</script>' % _OFFSEED)
src = io.open(REPO + "/index.html", encoding="utf-8").read()
_src_seeded = src.replace('<meta charset="utf-8">', '<meta charset="utf-8">' + SEED_JS, 1)
assert _src_seeded != src, "休息日种子注入失败"
src = _src_seeded
print("[0] 休息日种子 = 周%s（今天 周%s）" % ("\u65e5\u4e00\u4e8c\u4e09\u56db\u4e94\u516d"[_OFFSEED],
                                          "\u65e5\u4e00\u4e8c\u4e09\u56db\u4e94\u516d"[_JS_TODAY]))
shutil.copyfile(REPO + "/\u80cc\u666f\u56fe\u7247.jpg", VDIR + "/\u80cc\u666f\u56fe\u7247.jpg")

HOOK = ("\nwindow.__T={checkFire:checkFire,ERS:ERS,SLOTS:SLOTS,LSNS:LSNS,RECS:RECS,DICTS:DICTS,renderNow:renderNow,state:state,fired:fired,"
        "dismissAlert:dismissAlert,slotBoundaryMin:slotBoundaryMin,todayAnchor:todayAnchor,renderText:renderText,isOffDay:isOffDay,"
        "getFiredWhileHidden:function(){return firedWhileHidden;},replayChimeIfNeeded:replayChimeIfNeeded,closeRestOverlay:closeRestOverlay,openRestOverlay:openRestOverlay,restTick:restTick,setRestEndTs:function(ts){restEndTs=ts;},getRestTickN:function(){return restTickN;},getRestOpen:function(){return restOpen;},offDaysChip:offDaysChip,offDaysSentence:offDaysSentence,renderSub:renderSub,renderRestBar:renderRestBar,clearRecords:clearRecords,factoryReset:factoryReset,getLog:function(){return LOG;},catchupMissed:catchupMissed,clearFired:function(){ for(var k in fired) delete fired[k]; }};"
        "\n})();")
probe = src.replace("\n})();", HOOK)
assert probe != src, "钩子注入失败"

TEST = r"""
<script>
(function(){
  var T=window.__T, L=[];
  function t(n,c,x){ L.push((c?'PASS':'FAIL')+' | '+n+' | '+x); }
  function items(){
    return Array.prototype.slice.call(document.querySelectorAll('#alertList .a1'))
      .map(function(e){ return e.textContent; });
  }
  function cnt(s){ return items().filter(function(x){ return x.indexOf(s)>=0; }).length; }
  var A=T.todayAnchor().getTime();
  function at(minAfter9, sec){ return new Date(A + minAfter9*60000 + (sec||1)*1000); }

  /* v2.9.0：听说/错题起跑线 09:00 → 10:00；offMin = 距 09:00 锚点的绝对分钟数 */
  t('ERS 格数=22', T.ERS.length===22, T.ERS.length);
  t('ERS 首/末 offMin 60 / 690', T.ERS[0].offMin===60 && T.ERS[21].offMin===690,
    T.ERS[0].offMin+'/'+T.ERS[21].offMin);
  t('ERS 步长 30min', T.ERS[1].offMin===90 && T.ERS[2].offMin===120,
    T.ERS[0].offMin+','+T.ERS[1].offMin+','+T.ERS[2].offMin);

  /* v2.8.0 不变量：听说层独立于整点桶 */
  t('SLOTS 桶数=9（写作6+眼操3）', T.SLOTS.length===9, String(T.SLOTS.length));
  t('LSNS 段数=11', T.LSNS.length===11, String(T.LSNS.length));
  t('LSNS hourOff=1…11（10:00 起）', T.LSNS[0].hourOff===1 && T.LSNS[10].hourOff===11,
    T.LSNS[0].hourOff+'…'+T.LSNS[10].hourOff);
  t('LSNS 不占整点桶（type 未混入 SLOTS）',
    T.SLOTS.filter(function(s){ return s.type==='lsn'; }).length===0,
    String(T.SLOTS.filter(function(s){ return s.type==='lsn'; }).length));

  /* v2.9.0：空档整点（09:00）真的什么都不排 —— 现在条只显示空档语义，不再由听说领读 */
  T.renderNow(at(5));
  var n09=document.getElementById('nowName').textContent;
  t('09:05 现在条 = 纯空档（无听说领读）',
    n09.indexOf('空档')===0 && (n09.match(/英语听说/g)||[]).length===0, n09);
  T.renderNow(at(60));
  var n10=document.getElementById('nowName').textContent;
  t('10:00 现在条 = 写作第1篇', n10.indexOf('科目写作 第1篇')===0, n10);
  T.renderNow(at(120));
  var n11=document.getElementById('nowName').textContent;
  t('11:00 不出现「听说+听说」自乘', (n11.match(/英语听说/g)||[]).length===1, n11);

  // ① 09:00 空档整点：听说/错题都还没开工 → 必须完全静默
  T.dismissAlert(); T.closeRestOverlay(); T.checkFire(at(0));
  t('09:00 → 弹窗静默（空档，听说/错题均未开工）',
    !document.getElementById('alert').classList.contains('show'), items().join(' / '));
  t('09:00 → 但休息倒计时打开', T.getRestOpen()===true, String(T.getRestOpen()));
  T.closeRestOverlay();

  // ② 09:30 也不在错题网格上（网格 10:00 起）→ 静默
  T.dismissAlert(); T.closeRestOverlay(); T.checkFire(at(30));
  t('09:30 → 静默（网格 10:00 起）', !document.getElementById('alert').classList.contains('show'),
    items().join(' / '));

  // ③ 10:00 开工：写作第 1 篇（语文）+ 听说第 1 段 + 错题第 1 格 + 默写×3 → 合并成一个弹窗（6 项）
  T.dismissAlert(); T.closeRestOverlay(); T.checkFire(at(60));
  t('10:00 → 6 项合并', items().length===6, items().join(' / '));
  t('10:00 → 含科目写作 第1篇', cnt('科目写作 第1篇')===1, items().join(' / '));
  t('10:00 → 含英语听说训练 第1段', cnt('英语听说训练 第1段')===1, items().join(' / '));
  t('10:00 → 含错题精炼', cnt('错题精炼')===1, items().join(' / '));
  t('10:00 → 含默写·语文古诗词古文', cnt('默写 · 语文古诗词古文')===1, items().join(' / '));
  t('10:00 → 含默写·政治知识点', cnt('默写 · 政治知识点')===1, items().join(' / '));
  t('10:00 → 含默写·英语作文模板', cnt('默写 · 英语作文模板')===1, items().join(' / '));
  t('10:00 → 标题 6 件事都到点了',
    document.getElementById('alertTitle').textContent.indexOf('6 件事')>=0,
    document.getElementById('alertTitle').textContent);
  T.dismissAlert(); T.checkFire(at(60));
  t('10:00 重复调用 → 不重弹', !document.getElementById('alert').classList.contains('show'));

  // ④ 10:30 网格点：只有错题 1 项
  T.dismissAlert(); T.checkFire(at(90));
  t('10:30 → 只有 1 项错题', items().length===1 && cnt('错题精炼')===1, items().join(' / '));

  // ⑤ 20:00：写作第 6 篇 + 听说第 11 段（末段）+ 错题 → 3 项
  T.dismissAlert(); T.closeRestOverlay(); T.checkFire(at(660));
  t('20:00 → 3 项（写作+听说第11段+错题）',
    items().length===3 && cnt('英语听说训练 第11段')===1, items().join(' / '));

  // ⑥ 关掉错题开关：11:30（网格点）不该响
  T.dismissAlert();
  T.state.errOn=false;
  T.checkFire(at(150));
  t('开关关掉 → 11:30 不响', !document.getElementById('alert').classList.contains('show'));
  T.state.errOn=true;

  // ⑦ 21:00 只有眼操（20:30 那格已超 grace）
  T.dismissAlert(); T.checkFire(at(720));
  t('21:00 → 只有眼保健操 1 项', items().length===1 && cnt('眼保健操')===1, items().join(' / '));

  // ⑧ 21:20 什么都不响
  T.dismissAlert(); T.checkFire(at(740));
  t('21:20 → 无提醒', !document.getElementById('alert').classList.contains('show'));

  // ⑨ 30 分钟网格 22 档（距 09:00 60 … 690 分钟 = 10:00 … 20:30）：每一档都必须能响
  var grid=[], q;
  for(q=60;q<=690;q+=30) grid.push(q);
  var ok=0, miss=[];
  for(q=0;q<grid.length;q++){
    for(var kk in T.fired) delete T.fired[kk];
    T.dismissAlert(); T.checkFire(at(grid[q]));
    if(document.getElementById('alert').classList.contains('show') && cnt('错题精炼')===1) ok++;
    else miss.push(grid[q]);
  }
  t('30 分钟网格 22 档全部可响', ok===22, ok+'/22；未响: '+miss.join(','));

  /* ⑩ v2.9.1：弹窗开着时又来新提醒 → 并入旧项（去重），而不是整体覆盖 */
  (function(){
    for(var kk2 in T.fired) delete T.fired[kk2];
    T.dismissAlert(); T.closeRestOverlay(); T.checkFire(at(60));   // 10:00 → 写作+听说+错题+默写×3
    var before=items().length;
    T.checkFire(at(90));                             // 弹窗没关，10:30 那档又到
    t('弹窗开着 → 新提醒并入旧项（6+1=7）', items().length===before+1 && cnt('错题精炼')===2,
      'before='+before+' after='+items().length+' | '+items().join(' / '));
    T.dismissAlert();
  })();

  /* ⑪ v2.9.1：21:00–21:59 的横幅必须换口径（该小时仍会响收工那组眼操，说「不响铃」是假话） */
  if(!T.isOffDay(new Date())){
    T.renderText(at(725));                            // 21:05
    t('21:05 横幅 = 收工口径', document.getElementById('offbar').textContent.indexOf('收工')>=0,
      document.getElementById('offbar').textContent);
    T.renderText(at(785));                            // 22:05
    t('22:05 横幅 = 非提醒时段口径',
      document.getElementById('offbar').textContent.indexOf('非提醒时段')>=0,
      document.getElementById('offbar').textContent);
    T.renderText(at(5));                              // 09:05
    t('09:05 横幅 = 非提醒时段口径',
      document.getElementById('offbar').textContent.indexOf('非提醒时段')>=0,
      document.getElementById('offbar').textContent);
  }

  /* ⑫ v2.9.1：空格键不能抢控件的活 —— 焦点在按钮上时空格归控件，焦点在空白处才是「暂停」 */
  (function(){
    var p0=T.state.paused;
    var sb=document.getElementById('btnSound');
    sb.focus();
    sb.dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space',bubbles:true}));
    t('空格在按钮上 → 不误触暂停', T.state.paused===p0, 'paused='+T.state.paused);
    sb.blur();
    document.body.dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space',bubbles:true}));
    t('空格在空白处 → 触发暂停', T.state.paused!==p0, 'paused='+T.state.paused);
    if(T.state.paused!==p0){ T.state.paused=p0; }     // 还原，别污染后续断言
    document.body.classList.remove('is-paused');
  })();

  /* ⑬ v2.9.2：后台标签页整点响铃被浏览器挂起 → 切回前台必须补播（不再静默错过）
     模拟：document.hidden=true 时 checkFire 触发（后台），再切回前台（dispatch visibilitychange）。
     不变量：fireAlert 在后台把 firedWhileHidden 置真；回前台 replayChimeIfNeeded 清掉它并重播。 */
  (function(){
    for(var kk3 in T.fired) delete T.fired[kk3];
    T.dismissAlert();
    var _hidden=true;
    try{ Object.defineProperty(document,'hidden',{get:function(){return _hidden;},configurable:true}); }catch(e){}
    T.checkFire(at(60));                       // 后台：10:00 触发，但声音被浏览器挂起
    var flagged=T.getFiredWhileHidden();
    var shownBg=document.getElementById('alert').classList.contains('show');
    _hidden=false;                            // 切回前台
    T.state.errOn=false;                      // 关掉错题开关，避免真实时钟踩到 30min 网格边界而合法多并一项（确定性）
    document.dispatchEvent(new Event('visibilitychange'));
    var flaggedAfter=T.getFiredWhileHidden();
    var shownFg=document.getElementById('alert').classList.contains('show');
    var n=items().length;
    T.state.errOn=true;
    t('后台触发 → firedWhileHidden 置真', flagged===true, String(flagged));
    t('后台触发 → 弹窗仍在（alertOpen）', shownBg===true, String(shownBg));
    t('切回前台 → 补播并清掉标记', flaggedAfter===false, String(flaggedAfter));
    t('切回前台 → 弹窗不丢、不重弹（项数不变）', shownFg===true && n===6, 'shown='+shownFg+' n='+n);
    T.dismissAlert();
  })();

  /* ⑭ v3.0.1：休息日文案必须跟着设置走（原来副标题 / 横幅 / 现在条三处写死）*/
  (function(){
    var keep=T.state.offDays.slice();
    T.state.offDays=[3,6];
    t('offDaysChip = 周三六休', T.offDaysChip()==='周三六休', T.offDaysChip());
    t('offDaysSentence = 周三 / 周六 不工作', T.offDaysSentence()==='周三 / 周六 不工作', T.offDaysSentence());
    T.state.offDays=[0];
    t('单休日 = 周日休', T.offDaysChip()==='周日休', T.offDaysChip());
    T.state.offDays=[0,3,6];
    t('周日排末位 = 周三六日休', T.offDaysChip()==='周三六日休', T.offDaysChip());
    T.state.offDays=[];
    t('全不选 = 每天都不休', T.offDaysChip()==='每天都不休', T.offDaysChip());
    T.state.offDays=keep;
    T.renderSub(); T.renderRestBar();
    var chip=document.querySelector('.sub .chip.rest');
    t('副标题 chip 跟随 offDays', !!chip && chip.textContent===T.offDaysChip(),
      chip ? chip.textContent+' vs '+T.offDaysChip() : 'missing');
    t('休息日横幅无硬编码', document.getElementById('restbar').textContent.indexOf('周三/周六')<0,
      document.getElementById('restbar').textContent);
    /* 休息日现在条也走同一个来源：临时把「今天」设成休息日 */
    var wd=new Date().getDay();
    T.state.offDays=[wd];
    /* v3.0.1：休息日已改为**单真源**（state.offDays）——
       曾经是 state.offDays + 模块级 OFF_DAYS 双份，靠 4 处手写同步维持，
       漏一处就「设置显示周日休、实际按周三休」。isOffDay() 必须直接读 state.offDays。 */
    var offFlag=T.isOffDay(new Date());
    T.renderNow(new Date());
    var nn=document.getElementById('nowName').textContent;
    t('休息日单真源：改 state.offDays 立刻影响 isOffDay', offFlag===true, String(offFlag));
    t('休息日现在条走同一口径', nn.indexOf('今日休息日')===0 && nn.indexOf(T.offDaysSentence())>0, nn);
    T.state.offDays=keep; T.renderNow(new Date());
    t('还原后 isOffDay 回到 false', T.isOffDay(new Date())===false, String(T.isOffDay(new Date())));
  })();

  /* ⑮ v3.0.1：事件日志 —— 打勾 / 撤销 / 补记必须可追溯 */
  (function(){
    var n0=T.getLog().length;
    var b=document.querySelector('#lg-lsn .sbox .sbtn');
    b.click(); b.click();                       /* done + undo 各一条 */
    var arr=T.getLog();
    t('打勾/撤销各写一条事件', arr.length-n0===2, 'Δ='+(arr.length-n0));
    t('事件动作 = done,undo',
      arr.slice(-2).map(function(e){ return e.act; }).join(',')==='done,undo',
      arr.slice(-2).map(function(e){ return e.act; }).join(','));
    t('事件带日期键与事项名',
      !!arr[arr.length-1].d && /^\d{4}-\d{2}-\d{2}$/.test(arr[arr.length-1].d) && !!arr[arr.length-1].n,
      arr[arr.length-1].d+' / '+arr[arr.length-1].n);
  })();

  /* ⑯ v3.0.1：clearRecords 保留设置；factoryReset 清全部 rr_* 并复位 */
  (function(){
    try{ localStorage.setItem('rr_probe','x'); }catch(e){}
    T.clearRecords();
    var kept=null;
    try{ kept=localStorage.getItem('rr_offdays'); }catch(e){}
    t('清空记录保留设置', kept!==null && kept!=='' && T.getLog().length===0,
      'offdays='+kept+' log='+T.getLog().length);
    try{ localStorage.setItem('rr_probe','x'); }catch(e){}
    T.factoryReset();
    var gone=null;
    try{ gone=localStorage.getItem('rr_probe'); }catch(e){}
    t('恢复出厂清掉全部 rr_*', gone===null, 'probe='+gone);
    t('恢复出厂复位休息日 = 周三/周六', T.state.offDays.join(',')==='3,6', T.state.offDays.join(','));
    t('恢复出厂复位音量 = 70', T.state.vol===70, String(T.state.vol));
  })();

  /* ⑰ v3.1.0：背诵默写层触发（dayMin 语义 —— 06:00 在 09:00 锚点之前也能响） */
  (function(){
    for(var kk4 in T.fired) delete T.fired[kk4];
    T.dismissAlert(); T.closeRestOverlay();
    T.checkFire(at(-180));                      // 06:00 早读
    t('06:00 → 背诵卡片（早读）且只 1 项',
      items().length===1 && cnt('背诵卡片笔记 · 早读')===1, items().join(' / '));
    T.dismissAlert();
    T.checkFire(at(245));                       // 13:05（可能与 13:00 眼操同窗，用 cnt 不数总数）
    t('13:05 → 背诵（午后）', cnt('背诵卡片笔记 · 午后')===1, items().join(' / '));
    T.dismissAlert();
    T.checkFire(at(540));                       // 18:00
    t('18:00 → 背诵（傍晚）', cnt('背诵卡片笔记 · 傍晚')===1, items().join(' / '));
    T.dismissAlert();
    T.checkFire(at(690));                       // 20:30：错题 + 背诵（睡前）→ 2 项
    t('20:30 → 错题+背诵 2 项',
      items().length===2 && cnt('背诵卡片笔记 · 睡前')===1 && cnt('错题精炼')===1,
      items().join(' / '));
    T.dismissAlert();
    T.checkFire(at(60));                        // 10:00（默写三格并入整点弹窗）
    t('10:00 → 默写三样并列', cnt('默写 · 语文古诗词古文')===1 && cnt('默写 · 政治知识点')===1
      && cnt('默写 · 英语作文模板')===1, items().join(' / '));
    T.dismissAlert();
    T.checkFire(at(90));                        // 10:30：默写已过宽限，不再重弹
    t('10:30 → 默写不重弹', cnt('默写')===0 && items().length===1, items().join(' / '));
    T.dismissAlert(); T.closeRestOverlay();
  })();

  /* ⑱ v3.1.0：休息倒计时层（每 20min 一档 [09:00,21:00)，同档不重开，开关可关） */
  (function(){
    for(var kk5 in T.fired) delete T.fired[kk5];
    T.dismissAlert(); T.closeRestOverlay();
    T.checkFire(at(0));                         // 09:00 → 休息档
    t('09:00 → 休息倒计时打开', T.getRestOpen()===true, String(T.getRestOpen()));
    t('09:00 → 休息不走提醒弹窗', !document.getElementById('alert').classList.contains('show'),
      items().join(' / '));
    T.closeRestOverlay();
    T.checkFire(at(0));                         // 同档已响 → 不重开
    t('09:00 重复 → 不重开', T.getRestOpen()===false, String(T.getRestOpen()));
    T.checkFire(at(19));                        // 09:19 → 本档已响 → 不开
    t('09:19 → 不开（本档已响过）', T.getRestOpen()===false, String(T.getRestOpen()));
    T.checkFire(at(20));                        // 09:20 → 新档
    t('09:20 → 新一档打开', T.getRestOpen()===true, String(T.getRestOpen()));
    T.closeRestOverlay();
    T.state.restOn=false;
    T.checkFire(at(40));                        // 09:40 → 开关关了不开
    t('休息开关关 → 09:40 不开', T.getRestOpen()===false, String(T.getRestOpen()));
    T.state.restOn=true;
    T.checkFire(at(730));                       // 21:10 → 窗口外（[540,1260) 分钟）
    t('21:10 → 无休息（窗口外）', T.getRestOpen()===false, String(T.getRestOpen()));
    T.dismissAlert(); T.closeRestOverlay();
  })();

  /* ⑱b v3.2.0：休息滴答 —— 秒数每跳一格 restTickN 自增（滴/答交替在音频层，无法 headless 采声，
     但「每秒恰好一响」的调度逻辑可用计数器确定性地断言），走完响结束音并关闭。 */
  (function(){
    for(var kk6 in T.fired) delete T.fired[kk6];
    T.dismissAlert(); T.closeRestOverlay();
    T.openRestOverlay();
    var n0=T.getRestTickN();
    t('休息打开 → 立即滴答一声', n0>=1, 'N='+n0);
    T.setRestEndTs(Date.now()+9500); T.restTick();
    t('秒数跳格 → 再滴答', T.getRestTickN()===n0+1, 'N='+T.getRestTickN()+' vs '+(n0+1));
    T.setRestEndTs(Date.now()+400); T.restTick();
    t('最后 1 秒仍滴答（不与上一秒同格）', T.getRestTickN()===n0+2, 'N='+T.getRestTickN());
    T.setRestEndTs(Date.now()-5); T.restTick();
    t('走完 → 结束音 + 覆盖层关闭 + 不再滴答',
      T.getRestOpen()===false && T.getRestTickN()===n0+2, 'open='+T.getRestOpen()+' N='+T.getRestTickN());
    T.setRestEndTs(Date.now()+900); T.restTick();
    t('关闭后再 tick 不复活、不计数', T.getRestOpen()===false && T.getRestTickN()===n0+2,
      'open='+T.getRestOpen()+' N='+T.getRestTickN());
  })();

  /* ⑱c v3.2.1：补响错过的提醒（GRACE 之外、30min 之内到点未响的合并弹「错过了」弹窗）
     注意用 T.clearFired()：恢复出厂段落重绑了闭包 fired，T.fired 已是陈旧引用 */
  (function(){
    T.clearFired();   /* ⚠️ 必须操作真身：恢复出厂段落把闭包 fired 重新绑定为新对象，T.fired 是陈旧引用（v2.9.2 快照教训的变体） */
    T.dismissAlert(); T.closeRestOverlay();
    T.state.errOn=true;   /* 前面的段落可能关过错题开关，这里还原 */
    T.catchupMissed(at(85));    // 10:25：10:00 那档已过 25min（>GRACE、≤30min）
    t('10:25 → 补响 10:00 全档 6 项', items().length===6, items().join(' / '));
    t('补响弹窗标题带「错过了」', document.getElementById('alertTitle').textContent.indexOf('错过')>=0,
      document.getElementById('alertTitle').textContent);
    T.dismissAlert();
    T.catchupMissed(at(86));    // 已补响过（fired）→ 不再弹
    t('补响去重 → 不重复弹', !document.getElementById('alert').classList.contains('show'),
      document.getElementById('alertTitle').textContent);
    T.catchupMissed(at(95));    // 10:35：10:00 已响、10:30 在 GRACE 内 → 不越界抢
    t('补响不越界抢 GRACE 内的档', !document.getElementById('alert').classList.contains('show'),
      document.getElementById('alertTitle').textContent);
    T.dismissAlert();
  })();

  var d=document.createElement('div'); d.id='TESTOUT';
  d.textContent='\n@@'+L.join('\n@@')+'\n';
  document.body.appendChild(d);
})();
</script>
"""
io.open(VDIR + "/verify2.html", "w", encoding="utf-8", newline="").write(probe.replace("</body>", TEST + "</body>"))

r = subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-sandbox",
                    "--user-data-dir=" + PROF, "--virtual-time-budget=4000",
                    "--dump-dom", "file:///" + VDIR + "/verify2.html"], capture_output=True)
dom = r.stdout.decode("utf-8", "replace")
lines = [x for x in dom.splitlines() if x.startswith("@@")]
if not lines:
    print("!! 没抓到断言输出，len=%d" % len(dom)); print(dom[:600])
for x in lines: print("  " + x[2:])
fails = [x for x in lines if x.startswith("@@FAIL")]
print("合计 %d 条，FAIL %d 条" % (len(lines), len(fails)))
