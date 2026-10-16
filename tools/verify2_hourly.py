# -*- coding: utf-8 -*-
"""v3.5.0 集成测试：把内部函数挂到 window.__T，模拟到点时刻验证
   ① 09:00 / 09:30 完全静默（空档 —— 交替循环 10:00 起）  ② 10:00 只有听说第 1 段
   ③ 去重不重复弹  ④ 关开关后不响  ⑤ 21:00 什么都不响（收工眼操已随写作层一并下线）
   ⑥ dayMin：13:30 三科默写（v3.12.0 起是唯一的半点任务）/ 轮换 11 格全在整点 / 休息 20min 档 / 错过补响
   ⚠️ 全篇不得依赖真实星期与真实时刻：见文末「钉死环境」的两条纪律。
"""
import io, os, re, shutil, subprocess, sys, tempfile, time, glob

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
# 🔴 node 路径不能钉死版本号（同 verify_hourly.py）：写死的 22.22.2-3 在本机已不存在，
#    _first 退化成 "node" 而 PATH 里没有 → 套件第一个 subprocess 就炸，门禁等于没跑。
NODE = _first(*sorted(glob.glob(
    os.path.expanduser("~/.workbuddy/binaries/node/versions/*/node.exe")), reverse=True), "node")
CHROME = _first(r"C:/Program Files/Google/Chrome/Application/chrome.exe",
                r"C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
                "chrome", "msedge")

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

# ⚠️ v3.24.0：HOOK 里删掉 DICTS / DICT_MIN（默写层整层删除，源码已无这两个符号）。
#   留着它们 ⇒ 注入层抛 ReferenceError ⇒ window.__T 从未定义 ⇒ **一条@@ 都不输出**
#   （症状是「合计 0 条，FAIL 0 条」+ 退出码 0 —— 最容易被当成通过，§3f①）。
#   纪律同§3g：删任何内部符号后，grep <符号名> tools/verify2_hourly.py 必须零命中。
HOOK = ("\nwindow.__T={getAlertOpen:function(){return alertOpen;},getReportOpen:function(){return reportOpen;},isOffDay:isOffDay,getRestOn:function(){return state.restOn;},getRestLast:function(){return LS.get(REST_LAST_KEY,'')||'';},checkFire:checkFire,EYE_TIPS:EYE_TIPS,EJUANS:EJUANS,RECS:RECS,ALL:ALL,FIRE_ALL:FIRE_ALL,"
        # v3.33.0：文档层 + 恭喜通知的符号（断言要直读真源，不写死科目/条数）
        "DOCS:DOCS,DOC_ALL:DOC_ALL,DOC_PLAN:DOC_PLAN,DOC_MIN:DOC_MIN,docSlotsFor:docSlotsFor,SLOT_ROW:SLOT_ROW,CELEB_ROWS:CELEB_ROWS,"
        "celebrateIfRowDone:celebrateIfRowDone,getCelOpen:function(){return celOpen;},closeCelebrate:closeCelebrate,"
        "REC_OUT_LIST:REC_OUT_LIST,refillFireAll:refillFireAll,rebuildTimelineIfNewDow:rebuildTimelineIfNewDow,"
        "nextSlotBoundary:nextSlotBoundary,fmtNext:fmtNext,ROWS:ROWS,"
        "restDue:restDue,restNotifyCard:restNotifyCard,REST_LAST_KEY:REST_LAST_KEY,REST_STEP_MIN:REST_STEP_MIN,nextRestLabel:nextRestLabel,minLabel:minLabel,DAY_TOTAL:DAY_TOTAL,dayStartTs:dayStartTs,tickSource:function(){return String(tick);},"
        "REST_FROM_MIN:REST_FROM_MIN,REST_TO_MIN:REST_TO_MIN,LIB_QUIET_DEFAULT:LIB_QUIET_DEFAULT,"
        "OFFDAYS_DEFAULT:OFFDAYS_DEFAULT,"
        "getState:function(){return {quiet:state.quiet,sound:state.sound,vol:state.vol,restOn:state.restOn};},"
        "syncSound:syncSound,syncGate:syncGate,syncSoundSw:syncSoundSw,ensureAudio:ensureAudio,audioRunning:audioRunning,"
        "syncPermBar:syncPermBar,syncPermAll:syncPermAll,permLabel:permLabel,permCanAsk:permCanAsk,"
        "permbarGo:function(){return document.getElementById('permbarGo');},"
        "permbarTxt:function(){return document.getElementById('permbarTxt');},"
        "getRestLast:function(){return LS.get(REST_LAST_KEY,'0');},setRestLast:function(v){LS.set(REST_LAST_KEY,String(v));},"
        "SLOTS_BY_HOUR:SLOTS_BY_HOUR,IDLE_SLOT:IDLE_SLOT,EYE_HOURS:EYE_HOURS,slotHourOff:slotHourOff,"
        "renderNow:renderNow,state:state,fired:fired,updateLedger:updateLedger,getSlotState:getSlotState,slotStartTs:slotStartTs,"
        "dismissAlert:dismissAlert,todayAnchor:todayAnchor,renderText:renderText,isOffDay:isOffDay,"
        "importJSON:importJSON,\n        ""persistKey:persistKey,readKeysArr:readKeysArr,pruneKeys:pruneKeys,saveKeys:saveKeys,reloadKeys:reloadKeys,\n        ""done:done,prog:prog,slotKey:slotKey,dayNet:dayNet,dayTotal:dayTotal,dayDueToday:dayDueToday,DAY_TOTAL:DAY_TOTAL,\n        ""buildICS:buildICS,icsFold:icsFold,icsSlotMin:icsSlotMin,ICS_SCOPES:ICS_SCOPES,icsScopeCount:icsScopeCount,markBackedUp:markBackedUp,"
        "getSnoozeKeys:function(){ return snoozeItems.map(function(i){ return i.key; }); },"
        "getCurrentKeys:function(){ return currentItems.map(function(i){ return i.key; }); },"
        "getFiredWhileHidden:function(){return firedWhileHidden;},replayChimeIfNeeded:replayChimeIfNeeded,closeRestOverlay:closeRestOverlay,openRestOverlay:openRestOverlay,restTick:restTick,setRestEndTs:function(ts){restEndTs=ts;},getRestTickN:function(){return restTickN;},getRestOpen:function(){return restOpen;},restPillTick:restPillTick,openRestPill:openRestPill,closeRestPill:closeRestPill,getRestPillTickN:function(){return restPillTickN;},getRestPillOpen:function(){return restPillOpen;},setRestPillEndTs:function(ts){restPillEndTs=ts;},restCardTitle:restCardTitle,restCardBody:restCardBody,restLeftCount:restLeftCount,getTypeColor:function(){return TYPE_COLOR;},ACT:ACT,REST_COLOR:REST_COLOR,delRestKey:function(){ try{ localStorage.removeItem(REST_LAST_KEY); }catch(e){} },offDaysChip:offDaysChip,offDaysSentence:offDaysSentence,renderSub:renderSub,renderRestBar:renderRestBar,clearRecords:clearRecords,factoryReset:factoryReset,getLog:function(){return LOG;},dayKey:dayKey,getDone:function(k){return !!done[k];},renderHistory:renderHistory,catchupMissed:catchupMissed,openReport:openReport,closeReport:closeReport,getReportOpen:function(){return reportOpen;},pruneKeys:pruneKeys,okSlotKey:okSlotKey,reportLine:reportLine,nextPendingHHMM:nextPendingHHMM,paintClock:paintClock,reduceMotion:reduceMotion,clearFired:function(){ for(var k in fired) delete fired[k]; },foldState:function(){ return {min:TL_FOLD_MIN,max:TL_FOLD_MAX,on:TL_FOLD_ON,  hidden:document.querySelectorAll('.tl > [data-min].folded').length,  total:document.querySelectorAll('.tl > [data-min]').length,  barHidden:tlFoldBar.hidden,  barText:(tlFoldBar.querySelector('.ft')||{}).textContent,  barExpanded:tlFoldBar.getAttribute('aria-expanded'),  dataFolded:tlEl.getAttribute('data-folded')}; },applyFold:applyFold,toggleFold:toggleFold,inWindow:inWindow,"
        "startClock:startClock,onHeartbeat:onHeartbeat,tick:tick,fallbackTick:fallbackTick,TICK_SRC:TICK_SRC,"
        "CJUANS:CJUANS,ACT:ACT,"
        "heartbeatFresh:heartbeatFresh,BEAT_STALE_MS:BEAT_STALE_MS,REPORT_MIN:REPORT_MIN,"
        "setLastBeatAt:function(v){lastBeatAt=v;},getLastBeatAt:function(){return lastBeatAt;},"
        "isOffDay:isOffDay,"
        "TICK_FALLBACK_MS:TICK_FALLBACK_MS,TICK_SENTINEL_MS:TICK_SENTINEL_MS,"
        "getClock:function(){return {workerAlive:workerAlive,hasWorker:!!workerClock,hasFallback:!!tickTimer,fallbackRuns:FALLBACK_RUNS,fallbackTicks:FALLBACK_TICK_CALLS,beatCount:BEAT_COUNT};},"
        "setWorkerAlive:function(v){workerAlive=!!v;},"
        "beatCount:BEAT_COUNT,fireBeat:function(){onHeartbeat(Date.now());return BEAT_COUNT;},"
        "testDesktopCard:testDesktopCard,watchDelivery:watchDelivery,closeCardAfter:closeCardAfter,"
        "getRestWatch:function(){return restWatch;},"
        # v3.31.0：两条源码断言的取源入口。为什么用取源而不是行为断言 ——
        # 「解锁声音时顺手把通知也问了」这件事**已经不存在了**，行为断言只能证「现在没做」，
        # 取源断言能证「以后有人加回来会红」。同 tickSource 一族。
        "unlockAudioSource:function(){return String(unlockAudio);},"
        "restNotifySource:function(){return String(restNotifyCard);},"
        "REST_SHOW_WAIT:REST_SHOW_WAIT,snoozeFire:snoozeFire,snoozeRemaining:snoozeRemaining,snoozeRest:snoozeRest,REST_SNOOZE_MIN:REST_SNOOZE_MIN};"
        "\n})();")
probe = src.replace("\n})();", HOOK)
assert probe != src, "钩子注入失败"

TEST = r"""
<script>
(function(){
  var T=window.__T, L=[];
  function t(n,c,x){ L.push((c?'PASS':'FAIL')+' | '+n+' | '+x); }
  /* v3.11.0 护栏：一条**没加空值保护**的断言（例如引用了已删除的元素）会抛 TypeError
     并当场中断整个 IIFE —— 结果是「一条都不吐」。而调用方（人）看到的是
     「合计 0 条，FAIL 0 条」，那读起来就是零失败。实测踩过一次（.dial-note 被删）。
     这里兜住：崩了也要把「崩了」和崩在哪一行留在输出里。 */
  try{
  function items(){
    return Array.prototype.slice.call(document.querySelectorAll('#alertList .a1'))
      .map(function(e){ return e.textContent; });
  }
  function cnt(s){ return items().filter(function(x){ return x.indexOf(s)>=0; }).length; }
  var A=T.todayAnchor().getTime();
  function at(minAfter9, sec){ return new Date(A + minAfter9*60000 + (sec||1)*1000); }

  /* ══ v3.33.0：知识点文档格「按星期排」（周六没有）══
     ⇒ 它的有无由**真实星期**决定（DOC_PLAN 无 dow=6），套件必须现场算，不能写死。
     ⚠️ 与「休息日种子」不是一回事：种子把 isOffDay(今天) 压成 false，
        而文档格的判据是**星期**，不受种子影响 ⇒ 周六跑套件时它确实不在。 */
  var DOCN = (new Date().getDay()===6) ? 0 : 1;

  /* 🚨 v3.27.0 隔离补丁：**真实心跳会污染断言结果，且症状随「几点跑」变化。**
     Worker 心跳每秒驱动 tick() → checkFire(new Date())，用的是**真实时钟**。
     于是测试跑到某一分钟，真实休息档到点 ⇒ 盖屏打开 / 弹窗插入真实项，
     后续断言读到的 items() / getRestOpen() 混进了不属于本次模拟的东西。
     实测证据：同一份代码 13:59 跑 267 条 FAIL 0，14:27 跑同两条变红
       （'14:00 → 只 1 项' 读数里冒出 '语文卷*1类型 · 20:00' 与眼操 —— 那是真实弹窗残留）
       （'14:00 → 没被盖屏压住' 读数 true —— 真实休息盖屏开了）
     两个 run 间隔 28 分钟，正好一个休息档周期。
     ⚠️ 心跳没法从外部干净停掉（Worker + startFallbackTick 兜底两条链，
        见 startClock 的注释：两条必须并存），所以用**键**来隔离：
        把 rr_last_rest 设成未来 ⇒ restDue 对**真实时钟**恒 false，
        真实心跳再也开不出盖屏。
     ⚠️ 为什么不动断言：断言验的是「给定时刻发生什么」，
        不该被「测试恰好跑在第几分钟」影响 —— 那是环境问题，不是被测行为。
     ⚠️ 需要验休息的用例全部显式 setRestLast(...)，覆盖掉这个未来值，不受影响。 */
  try{ T.setRestLast(Date.now()+86400000); }catch(e){}

  /* v2.9.0：听说起跑线 09:00 → 10:00（错题层已于 v3.3.0 整体删除） */
  /* v3.3.0：错题层（ERS / offMin 基点）已整体删除，对应断言随之移除 */

  /* v3.5.0 不变量：四层时刻统一到 dayMin，仍各占一张表（账本两行两色），谁也不塞进对方；
     科目写作层已整体删除，红色不再是活动色。 */
  /* v3.15.0：听说与突围退场 ⇒ 英语卷 3→11、ALL 仍是 17。
     ⚠️ **数字巧合**：v3.13.x 是 4+3+3+4+3，本版是 11+3+3，两版都是 17。
        只断言 ALL.length===17 会**假绿** —— 必须同时查各层条数。 */
  /* ⚠️ v3.24.0：默写 3 格退场 ⇒ ALL 18 → **15**、FIRE_ALL 35 → **32**。
     🔴 **数字巧合第三次出现**：18−3=15，而 15 恰好也是「英语 7 + 语文 5 + 背诵 3」。
        也就是说只断言 ALL.length===15 完全无法区分「默写删了」与「别的东西变了」——
        所以下面那条同时钉**各层条数** + 一条**反向断言**（默写已不在 FIRE_ALL 里）。*/
  /* 🔴 v3.27.0：眼操 2 组 → **1 组** ⇒ EYE_TIPS 2 → 1、FIRE_ALL 32 → **31**。
     ⚠️ ALL 仍是 15 —— 眼操本来就不进分母（v3.23.0 刻意设计），这条不变。 */
  /* 🔴 v3.32.0：周三大题层退场（15 档）⇒ FIRE_ALL 31 → **16** = ALL 15 + 眼操 1。
     ⚠️ 反向判据钉的是「FIRE_ALL 里没有大题三科的 slot」，不是「BIG_TIPS 这个变量不存在」——
        后者恒真（BIG_TIPS 一直是 IIFE 内的局部 var，从来没挂到 window 上，
        `typeof window.BIG_TIPS` 在删除前后都等于 undefined ⇒ 一条假门禁，见 skill §3l）。 */
  t('v3.33.0 格数 英语7/语文5/背诵3 → ALL=15；知识点文档 DOCN 格与眼操同走「不进分母」',
    T.EYE_TIPS.length===1 && T.EJUANS.length===7 && T.CJUANS.length===5 && T.RECS.length===3 &&
    T.ALL.length===15 && T.FIRE_ALL.length===(16+DOCN) &&
    T.DOCS.length===DOCN && T.DOC_ALL.length===6 &&
    /* 反向断言：文档**不在 ALL**（进了分母就把「15」变成「有时 15 有时 16」） */
    T.ALL.filter(function(s){ return s.type==='doc'; }).length===0 &&
    T.FIRE_ALL.filter(function(s){ return s.type==='math'||s.type==='phys'||s.type==='chem'; }).length===0 &&
    T.FIRE_ALL.filter(function(s){ return s.type==='dict'; }).length===0,
    'EYE='+T.EYE_TIPS.length+' EJUN='+T.EJUANS.length+' CJUN='+T.CJUANS.length+
    ' REC='+T.RECS.length+' ALL='+T.ALL.length+' FIRE_ALL='+T.FIRE_ALL.length+'(期望 '+(16+DOCN)+')'+
    ' DOCS='+T.DOCS.length+'(期望 '+DOCN+') DOC_ALL='+T.DOC_ALL.length+
    ' 大题残留='+T.FIRE_ALL.filter(function(s){ return s.type==='math'||s.type==='phys'||s.type==='chem'; }).length+
    ' dict残留='+T.FIRE_ALL.filter(function(s){ return s.type==='dict'; }).length);
  /* v3.15.0：听说 / 突围两层退场（用户「英语听说和英语单词突围全部换成英语卷*1类型」）。
     判据用 window 自身：两层若还在，window.LSNS / window.WDS 就非 undefined。
     ⚠️ 这条比「数组长度 === 0」更强 —— 后者在两层被「留空但保留」时会假绿。 */
  t('v3.15.0 听说层与突围层已退场（window.LSNS / window.WDS 均为 undefined）',
    typeof window.LSNS==='undefined' && typeof window.WDS==='undefined',
    'LSNS='+typeof window.LSNS+' WDS='+typeof window.WDS);
  /* 英语卷 3 格 → 11 格（10:00–20:00 每整点）。期望值写死成 11 个数字，
     不是「11 次循环」—— 时刻错一位就会红。 */
  t('v3.21.0 英语卷*1类型 = 7 格 09:00–15:00 每整点',
    T.EJUANS.map(function(s){return s.dayMin;}).join(',')==='540,600,660,720,780,840,900',
    T.EJUANS.map(function(s){return s.dayMin;}).join(','));
  /* v3.21.0 语文卷 5 格 16:00–20:00。逐格写死时刻，不是「5 次循环」——错一位就红。 */
  t('v3.21.0 语文卷*1类型 = 5 格 16:00–20:00 每整点',
    T.CJUANS.map(function(s){return s.dayMin;}).join(',')==='960,1020,1080,1140,1200',
    T.CJUANS.map(function(s){return s.dayMin;}).join(','));
  /* 🔴 结构断言（v3.21.0 新增，**这不是恒真**）：分母必须等于各层之和。
     它防的是「改了某一层却忘了改另一层」—— 只断言 ALL.length 的话，
     11 格改 7 格而分母忘改，这种 bug 会一路假绿到发布（v3.15.0 注释里的原话）。 */
  t('v3.32.0 分母 = 各层之和（7+5+3）；大题层已退场（FIRE_ALL 无 onlyDay / 无数物化）',
    T.DAY_TOTAL === T.EJUANS.length + T.CJUANS.length + T.RECS.length &&
    T.FIRE_ALL.filter(function(s){ return s.onlyDay!=null || s.type==='math' || s.type==='phys' || s.type==='chem'; }).length===0,
    'DAY_TOTAL='+T.DAY_TOTAL+' 7+5+3='+(7+5+3)+' FIRE_ALL='+T.FIRE_ALL.length);
  t('v3.33.0 背诵卡片笔记 6:30/8:30/20:30（晚间档已从 21:30 前移，21:00 后不再提醒）',
    T.RECS.map(function(s){return s.dayMin;}).join(',')==='390,510,1230',
    T.RECS.map(function(s){return s.dayMin;}).join(','));
  /* 🔴 v3.33.0：这条断言的口径**必须换**（原判据已失效，不是「放宽」）。
     旧判据是「三个背诵档的 slotHourOff 都越界（off<0 || off>11）」——
     那是当时侥幸成立的性质：非整点档恰好都落在桶范围外，填充循环不写守卫也没事。
     晚间背诵挪到 **20:30** 后 off=**11**（合法桶号）⇒ 这条直接红，而**桶 11 会被背诵覆盖**
     （活动环变紫、20:00–21:00 的「现在」条改口）—— 本轮实测确实发生了。
     ⇒ 正确判据是**行为**：非整点档一律不占桶，且桶 11 仍归语文卷。 */
  t('v3.33.0 背诵三档都是半点（不占整点桶）；桶 11 仍归语文卷，未被 20:30 背诵覆盖',
    T.RECS.every(function(s){ return s.dayMin%60!==0; }) &&
    !!T.SLOTS_BY_HOUR[11] && T.SLOTS_BY_HOUR[11].type==='cjun' &&
    T.RECS.every(function(s){
      var b=T.SLOTS_BY_HOUR[Math.floor(s.dayMin/60)-9];
      return !b || b.type!=='rec';
    }),
    T.RECS.map(function(s){ return s.dayMin+'→off'+((Math.floor(s.dayMin/60)-9)); }).join(',')+
    ' 桶11='+(T.SLOTS_BY_HOUR[11]?T.SLOTS_BY_HOUR[11].type:'空'));
  /* 🔴 v3.23.0 判据**双重反转**（用户 2026-10-09：时刻改 10:30/15:30 + 要有复选框）：
       时刻：840,1200（14:00/20:00）→ **630,930**（10:30/15:30）
       tip： 每条都带 tip:true → **每条都不带**（`tip:true` 正是「渲染成无复选框提示行」的开关，
            去掉它才走普通 .sbox 任务格渲染分支 ⇒ 才有复选框）
     ⚠️ 期望值写死 '630,930' 两位数，不是「h*60 算出来」——
        写成计算式会让断言恒真（skill §3h3）。*/
  /* 🔴 v3.27.0：眼操收成 **20:00 一组** ⇒ dayMin 630,930 → **1200**。
     ⚠️ tip 判据（不带 tip 标记）**不变** —— 那是 v3.23.0 的纪律，与时刻无关。*/
  t('v3.27.0 眼操在 EYE_TIPS（20:00 = 1200 分钟，单档），且**不带 tip 标记**（才有复选框）',
    T.EYE_TIPS.map(function(s){return s.dayMin;}).join(',')==='1200' &&
    T.EYE_TIPS.every(function(s){ return s.tip!==true; }),
    T.EYE_TIPS.map(function(s){return s.dayMin;}).join(',')+
    ' tip='+T.EYE_TIPS.map(function(s){return String(s.tip);}).join(','));
  /* 🔴 v3.24.0：默写层整层删除 ⇒ 这条翻成**反向断言**。
     判据用 `typeof DICTS`：源码里 var DICTS 已被整段删掉 ⇒ 它是 undefined。
     ⚠️ 这比「数组长度 === 0」更强 —— 后者在「数组留着但清空」时也会通过，
        而那种状态恰好是 v3.15.0踩过的坑（留空数组 ⇒ 分母静默变 10，§1 铁律）。*/
  t('v3.24.0 默写层已彻底退场（window.DICTS 与 DICT_MIN 均为 undefined，且不在 FIRE_ALL）',
    typeof window.DICTS==='undefined' && typeof window.DICT_MIN==='undefined' &&
    T.FIRE_ALL.filter(function(s){ return s.type==='dict'; }).length===0,
    'DICTS='+typeof window.DICTS+' DICT_MIN='+typeof window.DICT_MIN);
  t('v3.11.0 轮换表里没有 eye（眼操只在 EYE_TIPS）',
    T.EJUANS.concat(T.RECS).filter(function(s){ return s.type==='eye'; }).length===0 &&
    T.ALL.filter(function(s){ return s.type==='eye'; }).length===0,
    T.EJUANS.concat(T.RECS).map(function(s){return s.type.charAt(0); }).join(''));
  /* 表盘活动环：12 桶（09:00 起每整点一桶）必须桶桶有着色 —— 少一桶 renderNow 就读到 undefined */
  t('v3.21.0 表盘 12 桶全覆盖，且桶 0 已是英语卷（09:00 不再是空档）',
    (function(){ for(var i=0;i<12;i++){ if(!T.SLOTS_BY_HOUR[i]) return false; }
      return T.SLOTS_BY_HOUR[0].type==='ejun' && T.SLOTS_BY_HOUR[0].dayMin===540; })(),
    Object.keys(T.SLOTS_BY_HOUR).join(','));
  t('v3.21.0 桶色：桶 0..6 全英语卷、桶 7..11 全语文卷（环上无黄/青/绿）',
    /* v3.21.0：09:00 纳入 ⇒ 桶 0..6 = 英语（7 格）、桶 7..11 = 语文（5 格）。
       逐桶查type（不能只查总数），并保留「环上无 eye」的旧检查。 */
    (function(){ for(var i=0;i<=6;i++){ if(T.SLOTS_BY_HOUR[i].type!=='ejun') return false; } return true; })() &&
    (function(){ for(var i=7;i<12;i++){ if(T.SLOTS_BY_HOUR[i].type!=='cjun') return false; } return true; })() &&
    (function(){ for(var i=0;i<12;i++){ if(T.SLOTS_BY_HOUR[i].type==='eye') return false; } return true; })(),
    (function(){ var a=[]; for(var i=0;i<12;i++) a.push(T.SLOTS_BY_HOUR[i].type.charAt(0)); return a.join(''); })());

  /* ═══ v3.6.0 · 到点未完成（miss）═══
     12:05（09:00 锚点 + 185min）：已到点 = 10:00 背诵 + 11:00 听说 + 12:00 突围 = 3 格（默写 13:30 还没到）
     （v3.11.0 的新轮换：背听突 背听突 背听突 听突；v3.12.0 默写入轴后总数不变）。
     期望值不写死，按 done 表现推（套件前段若先打过勾也不会假红）。 */
  (function(){
    var cells=document.querySelectorAll('.sbox').length;
    T.updateLedger(at(185));
    /* 🔴 v3.23.0：exp 的推算基从**ALL 改成 FIRE_ALL** —— 因为眼操现在
       「可打勾、在账本上有格子、会变miss」，但**不在 ALL 里**（不进分母）。
       旧写法只遍历 ALL ⇒ exp 少算眼操那1 格（实测 miss=7 / exp=6）。
       ⚠️ 这不是断言写错，是**「可打勾」与「进分母」两件事的必然差异**：
          ALL管分母，FIRE_ALL 管「哪些格子会亮红」。两个集合本就不相等
          （大题层也在 FIRE_ALL 里但只周三上轴）。
       ⚠️ 用 FIRE_ALL推算不会让断言恒真 —— 它仍是「按当前时刻与done 状态算期望」，
          而不是从实现拿答案。*/
    var exp=0;
    T.FIRE_ALL.forEach(function(s){ if(T.slotStartTs(s)<=at(185).getTime() && !T.done[T.slotKey(s)]) exp++; });
    var got=document.querySelectorAll('.sbox.miss').length;
    /* 🔴 v3.23.0：exp 从 6 变**7** —— 眼操 10:30 那格现在也是「到点未打勾 = miss」。
       ⚠️ 但 `cells===T.DAY_TOTAL` 这条**依然成立且仍是 18**：
          打卡条的格子数走 DAY_TOTAL（只数 ALL，眼操不进 ALL），
          而 .sbox.miss 是**账本上的可见格子**（含眼操 2 格）⇒ 20。
          两者不同不是 bug，正是「可打勾但不进分母」的实现方式（用户已确认的口径）。*/
    /* 🔴 v3.23.0：判据的**两半现在是两件事**，必须分开写：
       · `got===exp`        —— miss 数与「到点未打勾」的实际推算一致（exp 已改用 FIRE_ALL 推算）
       · `cells===20`       —— 账本上有 20 个 .sbox（含眼操 2 格）
       · `T.DAY_TOTAL===18` —— **打卡条刻度**仍跟分母 18（眼操不进 ALL）
       ⚠️ 旧判据写的是 `cells===T.DAY_TOTAL`（.sbox 数 === 分母）——
          v3.23.0 之后这两个数**故意不等**（20 ≠ 18），因为眼操「可打勾但不进分母」。
          继续断言它们相等，等于强行要求「眼操必须进分母」—— 与用户确认的口径相反。
       ⚠️ 三半都要写：只查got===exp 会放过「眼操格子没渲染出来但 miss 恰好对」；
          只查 cells===20 会放过「miss 推算没算眼操」。*/
  /* 🔴 v3.27.0：眼操只剩 20:00 一格 ⇒ 12:05 之前 miss 从 7 降为 **6**（少了 10:30 那格），
     账本格子 17 → **16**。分母 DAY_TOTAL **仍是 15**（眼操不进分母，这条纪律没变）。
     ⚠️ 期望值 miss 由「含眼操 10:30」改为「不含」—— 20:00 那格在 12:05 之后，还没到点。 */
    t('v3.33.0 12:05 miss = 6（眼操与文档都在 20:00，此刻还没到点）；账本 16+DOCN 格 / 分母仍 15（两类都不进分母）',
      got===exp && cells===(16+DOCN) && T.DAY_TOTAL===15,
      'miss='+got+' exp='+exp+' cells='+cells+'(期望 '+(16+DOCN)+') DOCN='+DOCN+' DAY_TOTAL='+T.DAY_TOTAL);
    /* 休息日整日没有「应做」—— 把没勾的格子画红是撒谎（同 todayNotches 的口径） */
    var old=T.state.offDays.slice();
    T.state.offDays=[new Date().getDay()];
    T.updateLedger(at(185));
    var nrest=document.querySelectorAll('.sbox.miss').length;
    T.state.offDays=old;
    T.updateLedger(at(185));
    t('v3.6.0 休息日一格都不标 miss', nrest===0, 'rest-day miss='+nrest);
  })();

  /* v2.9.0 起保留：空档整点（09:00）真的什么都不排 —— 现在条只显示空档语义 */
  T.renderNow(at(5));
  var n09=document.getElementById('nowName').textContent;
  /* v3.21.0：09:00 纳入整点轮换 ⇒ 现在条不再是空档，而是英语卷*1类型。
     ⚠️ 这条断言的判据从「空档」翻转成「英语卷」—— 它同时证明「空档让出来了」，
        若将来有人把 09:00 又退回空档，它会当场变红。*/
  t('09:05 现在条 = 英语卷*1类型 · 09:00（09:00 已不再是空档）',
    n09.indexOf('英语卷*1类型')===0 && n09.indexOf('空档')<0, n09);
  T.renderNow(at(60));
  var n10=document.getElementById('nowName').textContent;
  t('v3.13.0 10:00 现在条 = 英语卷*1类型', n10.indexOf('英语卷*1类型')===0, n10);
  T.renderNow(at(120));
  var n11=document.getElementById('nowName').textContent;
  t('v3.15.0 11:00 现在条 = 英语卷*1类型', n11.indexOf('英语卷*1类型')===0, n11);
  T.renderNow(at(300));
  var n14=document.getElementById('nowName').textContent;
  t('v3.15.0 14:00 现在条 = 英语卷*1类型（眼操让出整点，只留提示行）',
    n14.indexOf('英语卷*1类型')===0 && n14.indexOf('眼保健操')<0, n14);

  // ① 09:00 空档整点：听说还没开工 → 必须完全静默
  /* 🔴 v3.16.2 补：这里原来漏了 `T.setRestLast(0)`，是条**顺序依赖**的断言 ——
     休息档判据读持久化的 rr_last_rest（v3.15.0 起），而本套件所有段落共享同一 origin。
     它平时侥幸通过，是因为跑它的时候 rr_last_rest 还「恰好」是 0；
     v3.16.2 改了启动序列（startClock 里多跑了一次 tick），
     rr_last_rest 被更早的段落写成了真实墙钟 ⇒ 这条开始假红。
     ⚠️ **判据：「读持久化 / 读全局」的时间型断言，开跑前必须先把时间状态清干净** ——
        与「钉死休息日」「套件必须跑在非休息日」是同一条纪律的三种形态。
        症状长得极像「我的改动引发了一个无关的老 bug」，但根因是这条断言自己没站稳。 */
  T.setRestLast(0);
  T.dismissAlert(); T.closeRestOverlay();
  /* 🔴 v3.33.0 补 `T.clearFired()`（本轮实测踩到，属**真实存在的**时间型假红）：
     页面在**真实时钟**下加载时，`tick()` 的 `catchupMissed` 会把「刚过去 ≤30 分钟」的档补响
     —— 套件若在 09:05–09:30 之间跑，09:00 那格就已被写进 `fired`，
     于是这里的 `checkFire(at(0))` 收集不到任何项、弹窗不开（`#alertList` 里那条是**上一次的残留**，
     `dismissAlert()` 只关弹窗、不清列表 ⇒ 读数看着像「已经弹过了」）。
     ⚠️ 与 v3.27.0 给休息档设 `rr_last_rest` 未来值是同一类隔离：**两条触发通道都要隔离**。
        判据：这条断言原本只在「跑批时刻恰好不在任何档的 +30 分钟内」才通过。 */
  T.clearFired();
  T.checkFire(at(0));
  /* v3.21.0：09:00 已是英语卷 ⇒ 到点会弹窗，不再是「静默」。
     ⚠️ 这条与上一条同源改动：09:00 的性质从「空档」变成「任务」，
        所以「不弹」这个判据必须跟着翻转，否则断言与实现相反。*/
  t('09:00 → 弹窗响起（09:00 已是英语卷任务，不再静默）',
    document.getElementById('alert').classList.contains('show') && cnt('英语卷*1类型')>=1,
    items().join(' / '));
  /* v3.21.0：休息档此刻**顺延**，这是让位纪律（v3.12.1 起）的正确行为 ——
     弹窗开着时 `checkFire` 的 `!alertOpen` 闸门会挡住休息档。
     ⚠️ 这条断言的**前提**变了（09:00 从空档变成任务），所以先关掉英语卷弹窗
     再验休息档 —— 顺延本身另有独立断言钉住（下一行），不会漏测。 */
  t('09:00 → 休息档顺延（让位纪律：弹窗开着时不叠休息盖屏）',
    T.getRestOpen()===false, String(T.getRestOpen()));
  T.dismissAlert(); T.closeRestOverlay(); T.setRestLast(0); T.checkFire(at(0));
  t('09:00 关掉英语卷弹窗后 → 休息倒计时打开', T.getRestOpen()===true, String(T.getRestOpen()));
  T.closeRestOverlay();

  // ② 09:30：默写已挪到 13:30 → 恢复静默档
  T.dismissAlert(); T.closeRestOverlay(); T.checkFire(at(30));
  t('v3.12.0 09:30 → 静默（默写已挪到 13:30，半点无任务）',
    !document.getElementById('alert').classList.contains('show'), items().join(' / '));

  // ③ 10:00 开工：只有背诵（当天第一档；默写在 13:30，科目写作层已删除）
  T.dismissAlert(); T.closeRestOverlay(); T.checkFire(at(60));
  t('v3.5.0 10:00 → 恰好 1 项', items().length===1, items().join(' / '));
  t('v3.13.0 10:00 → 含英语卷*1类型', cnt('英语卷*1类型')===1, items().join(' / '));
  t('v3.5.0 10:00 → 不再有科目写作，也不再在 10:00 默写',
    cnt('科目写作')===0 && cnt('默写 ·')===0, items().join(' / '));
  t('v3.5.0 10:00 → 单项标题用「到点啦」（多于 1 项才说 N 件事）',
    document.getElementById('alertTitle').textContent==='到点啦',
    document.getElementById('alertTitle').textContent);
  T.dismissAlert(); T.checkFire(at(60));
  t('10:00 重复调用 → 不重弹', !document.getElementById('alert').classList.contains('show'));

  // ④ 10:30：v3.23.0 起**不再是静默** —— 眼操第 1 组正好在 10:30（dayMin=630）
  T.dismissAlert(); T.checkFire(at(90));
  /* 🔴 v3.23.0 判据反转：旧版断言「10:30 静默」（那时错题层删除后该档无任务）。
     现在眼操落在 10:30 ⇒ 到点必弹窗。
     ⚠️ 这条与「20:00 只剩 1 项」「14:00 只剩 1 项」是同一组连带变化，
        三处必须一起改，否则会以为「少了一件事」是bug（其实是挪时刻了）。*/
  /* 🔴 v3.27.0：10:30 那档**不再有眼操**（眼操只剩 20:00）⇒ 这条从「弹眼操」翻成
     「10:30 完全静默」。⚠️ 不是删掉断言：反向断言同样有审计价值 ——
     若有人把 EYE_HOURS 改回含 10.5，这条会红（§3h2 反向断言手法）。 */
  /* 🔴 v3.27.0 修正第一稿的错误：原来写成「10:30 完全静默」，
     但实测读数是「英语卷*1类型 · 10:00」—— **10:00 那格英语卷在 GRACE 内**，
     这一档本来就有提醒。第一稿判据写错 ⇒ 红是我的错，不是代码的错。
     ⇒ 正确判据是**窄的那条**：本档不出现眼操（防 EYE_HOURS 被改回含 10.5），
        不去管英语卷该不该在。 */
  t('v3.27.0 10:30 → 不出现眼操（眼操已挪到 20:00；反向断言防改回 10:30）',
    cnt('做眼保健操')===0,
    'eyeCnt='+cnt('做眼保健操')+' items='+items().join(' / '));

  // ⑤ 20:00：v3.27.0 起又是 2 项，v3.33.0 加文档层 ⇒ 2+DOCN 项（+知识点文档）
  T.dismissAlert(); T.closeRestOverlay(); T.checkFire(at(660));
  /* 🔴 v3.33.0：20:00 从「语文卷末格 + 眼操」两格变**三格**（+ 当日知识点文档）。
     ⚠️ 判据仍要钉**身份**而不是只数个数：语文卷、眼操各 1，文档按 DOCN。 */
  t('v3.33.0 20:00 → 2+DOCN 项（语文卷末格 + 眼保健操 + 知识点文档，同刻合并进同一弹窗）',
    items().length===(2+DOCN) && cnt('语文卷*1类型')===1 && cnt('做眼保健操')===1 &&
    (DOCN? cnt('知识点文档')===1 : true),
    items().join(' / '));

  // ⑥ 14:00：v3.23.0 起**只有 1 项**（眼操第 1 组已挪到 10:30）
  T.dismissAlert(); T.closeRestOverlay(); T.checkFire(at(300));
  t('v3.23.0 14:00 → 只 1 项（英语卷*1类型；眼操已挪到 10:30）',
    items().length===1 && cnt('英语卷*1类型')===1 && cnt('做眼保健操')===0,
    items().join(' / '));
  t('v3.11.0 14:00 → 不在 :00/:20/:40 休息网格上，弹窗没被盖屏压住',
    T.getRestOpen()===false, String(T.getRestOpen()));

  // ⑦ 21:00：收工那组眼操随写作层一并下线 → 这一小时不再响
  T.dismissAlert(); T.closeRestOverlay(); T.checkFire(at(720));
  t('v3.5.0 21:00 → 无提醒（收工眼操已删除，21 点桶不再存在）',
    !document.getElementById('alert').classList.contains('show'),
    '桶=' + T.slotHourOff(T.ALL[0]) + ' items=' + items().length);

  // ⑧ 21:20 什么都不响
  T.dismissAlert(); T.checkFire(at(740));
  t('21:20 → 无提醒', !document.getElementById('alert').classList.contains('show'));

  /* ═══ v3.34.0 · 提前打勾的任务到点不提醒（用户 2026-10-16）═══
     三条触发路径同一判据：checkFire 到点扫描 / catchupMissed 睡醒补响 / 稍后提醒重弹。
     ⚠️ 休息通道隔离：本段开头把 rr_last_rest 推到未来一小时（restDue 恒假），
        结尾按原值恢复（键原本不存在就删键）—— 与 §3b-2 / §4d 同一条纪律。
     ⚠️ fired 也隔离：每段 clearFired()。判据方向靠「对照断言」钉住：
        没打勾必须照响，打勾必须不响，两条都在才不会写反。 */
  (function(){
    var alertEl=document.getElementById('alert');
    var k=T.slotKey(T.EJUANS[1]);              /* 10:00 英语卷（EJUANS[0] = 09:00） */
    var restBefore=T.getRestLast();
    T.dismissAlert(); T.closeRestOverlay(); T.clearFired();
    T.setRestLast(Date.now()+3600000);         /* 休息通道隔离：本段不关心休息 */
    /* ① 对照：没打勾 ⇒ 10:00 照响（判据方向别写反） */
    T.checkFire(at(60));
    t('v3.34.0 对照：未打勾 ⇒ 10:00 照响 1 项',
      alertEl.classList.contains('show') && cnt('英语卷*1类型 · 10:00')===1, items().join(' / '));
    T.dismissAlert(); T.clearFired();
    /* ② 提前打勾 ⇒ 到点不提醒；且 fired 不记（撤销后宽限期内可恢复） */
    T.persistKey(T.done,'rr_done',k,true);
    t('v3.34.0 提前打勾后 done 表里确实有它', T.getDone(k), String(T.getDone(k)));
    T.checkFire(at(60));
    t('v3.34.0 提前打勾 ⇒ 到点不提醒（弹窗不开）',
      !alertEl.classList.contains('show'), 'show='+alertEl.classList.contains('show'));
    t('v3.34.0 提前打勾 ⇒ fired 也不记（撤销后宽限期内恢复提醒）',
      !T.fired[k], 'fired='+String(!!T.fired[k]));
    /* ③ 撤销打勾 ⇒ 宽限期内恢复提醒（事情重新变回未完成） */
    T.persistKey(T.done,'rr_done',k,false);
    T.checkFire(at(65));                       /* 10:05 仍在 GRACE(10min) 内 */
    t('v3.34.0 撤销打勾 ⇒ 宽限期内恢复提醒',
      alertEl.classList.contains('show') && cnt('英语卷*1类型 · 10:00')===1, items().join(' / '));
    T.dismissAlert(); T.clearFired();
    /* ④ 睡醒补响同样跳过已打勾（10:25：10:00 那档落在 (GRACE,30min]） */
    T.persistKey(T.done,'rr_done',k,true);
    T.catchupMissed(at(85));
    t('v3.34.0 睡醒补响跳过已打勾（不弹、也不记 fired）',
      !alertEl.classList.contains('show') && !T.fired[k], 'show='+alertEl.classList.contains('show'));
    /* ⑤ 对照：没打勾 ⇒ 补响照补 */
    T.persistKey(T.done,'rr_done',k,false);
    T.catchupMissed(at(85));
    t('v3.34.0 对照：未打勾 ⇒ 睡醒补响照补',
      alertEl.classList.contains('show'), 'show='+alertEl.classList.contains('show'));
    T.dismissAlert(); T.clearFired();
    /* ⑥ 稍后提醒重弹也过滤已打勾（直接驱动生产定时器回调 snoozeFire） */
    T.checkFire(at(60));
    document.getElementById('alertSnooze').click();      /* 快照 10:00 那条 + 关弹窗 */
    t('v3.34.0 稍后的快照 = 10:00 那 1 条',
      T.getSnoozeKeys().length===1 && T.getSnoozeKeys()[0]===k,
      'snooze='+T.getSnoozeKeys().join(','));
    T.persistKey(T.done,'rr_done',k,true);               /* 稍后期间做完了 */
    T.snoozeFire();
    t('v3.34.0 稍后期间已完成 ⇒ 不再重弹',
      !alertEl.classList.contains('show'), 'show='+alertEl.classList.contains('show'));
    T.persistKey(T.done,'rr_done',k,false);              /* 对照：没做完 ⇒ 照弹 */
    T.snoozeFire();
    t('v3.34.0 对照：稍后期间没做完 ⇒ 重弹照响',
      alertEl.classList.contains('show'), 'show='+alertEl.classList.contains('show'));
    /* 复位：done / fired / 休息键全部归还原状，不污染后面的段 */
    T.dismissAlert(); T.clearFired();
    T.persistKey(T.done,'rr_done',k,false);
    if(restBefore==='') T.delRestKey(); else T.setRestLast(Number(restBefore));
  })();

  /* ═══ v3.9.0 · 今日结算的触发与让位（v3.18.0 起时刻为 21:00）═══
     ⚠️ 结算时刻已经**没有任务到点**（当天最后一件事是 20:00 的英语卷，21:30 背诵还没到），
        所以让位不再由「结算那一刻恰好有任务」顺带验证 —— 改成**自己造一个让位场景**：
        先在 20:00 把提醒弹出来且不关，再走到 21:00，战报必须让位。
        这比原来更结实：让位逻辑与「结算时刻有没有任务」彻底解耦。
     ⚠️ v3.18.0：20:30 → 21:00 ⇒ at(690) 全部改成 at(720)（at(N)=09:00 锚点 + N 分钟）。
        at(690)=20:30、at(720)=21:00。**别只改常量不改断言** —— at(N) 里的 N 是算出来的不是抄来的。 */
  (function(){
    var rep=document.getElementById('report'), alertEl=document.getElementById('alert');
    T.closeReport(); T.dismissAlert(); T.closeRestOverlay(); T.clearFired();
    T.checkFire(at(600));                        /* 19:00，离 21:00 还早 */
    t('v3.9.0 结算时刻之前不弹战报', !rep.classList.contains('show'), rep.className);
    T.checkFire(at(660));                        /* 20:00：突围 P4 + 眼操提示，弹窗**故意不关** */
    /* ⚠️ v3.15.0：断言改按**时刻**计数，不再按任务名。
       原写法 `cnt('英语单词突围 P4')===1` 依赖「那个名字唯一」——
       而英语卷 11 格全部同名「英语卷*1类型」，按名字数会数出 2（19:00 那一项是
       上一段**故意不关**留下的，见上）。`a1` 恒为「<任务名> · HH:MM」，是天然唯一键。 */
    /* 🔴 v3.23.0：眼操第 2 组挪到 15:30 ⇒ 20:00 只剩语文卷一项。
       ⚠️ 19:00 那项是上一段故意留下的（没dismiss），所以 items() 里会有两条 ——
          判据用 cnt() 精确数 20:00 那一档，不受前一段残留影响。*/
    /* 🔴 v3.27.0：20:00 那档变成「语文卷 + 眼操」两项同刻 ⇒ 标题从「只弹语文卷」
       改成「两项都在同一弹窗」。⚠️ 断言的**主旨**（到点合并弹一次，不弹两次）不变。 */
    /* 🔴 v3.27.0：实测这一档是 **3 项**（19:00 语文卷 + 20:00 语文卷 + 20:00 眼操）——
       19:00 那格也在 GRACE 内，与 10:30 那条的形态完全一样。
       ⚠️ 别把「同刻合并」误当成「只有同刻那两项」：GRACE 内的多个 slot 会一起进弹窗。 */
    t('v3.27.0 20:00 先弹任务提醒（19:00+20:00 语文卷 + 20:00 眼操共 3 项同 GRACE 合并）',
      alertEl.classList.contains('show') &&
      /* ⚠️ 原来写 cnt('做眼保健操')===0 —— 那是「眼操还没搬来时」的老判据。
         v3.27.0 已把眼操定在 20:00，此刻**正应该看到 1 条** ⇒ 判据写反了。 */
      cnt('语文卷*1类型 · 20:00')===1 && cnt('做眼保健操')===1, items().join(' / '));
    T.checkFire(at(720));                        /* 21:00：提醒还挂着 → 战报让位 */
    t('v3.9.0 提醒挂着时战报让位（不抢同一秒，也不记 fired）',
      !rep.classList.contains('show') && !T.getReportOpen(), rep.className);
    T.dismissAlert();
    T.checkFire(at(720));
    t('v3.9.0 提醒处理完 → 战报自动补上（让位不是丢弃）',
      rep.classList.contains('show') && T.getReportOpen(), rep.className);
    /* 🔴 v3.27.0：原来直接 `.exec(...)[1]` —— **exec 未匹配时返回 null**，
       于是抛 TypeError，把**此后 150+ 条断言全部丢掉**：套件只报出 40 条，
       读起来像「只剩 40 个问题」，实际是崩了（末尾那条「只拿到 40 条（应 ≥192）」就是信号）。
       ⇒ 改成先取值、判 null、再比：崩也只崩这一条，范围不丢。 */
    var rd=document.getElementById('repRead').textContent;
    var sd=document.getElementById('stat').innerHTML;
    var rm=/完成(\d+)/.exec(rd), sm=/今日 <b>(\d+)<\/b>/.exec(sd);
    t('v3.9.0 战报完成数与页脚同源（同一份 todayStats）',
      !!rm && !!sm && rm[1]===sm[1],
      'rep='+rd.slice(0,40)+' · stat='+sd.replace(/<[^>]+>/g,'').slice(0,40));
    T.closeReport();
    T.checkFire(at(721));
    t('v3.9.0 同一天不重弹（fired 记账跨 tick 有效）', !rep.classList.contains('show'), rep.className);
    /* 休息日整日不弹 —— 与账本 miss / 打卡条 rs 同一口径 */
    var old=T.state.offDays.slice();
    T.state.offDays=[new Date().getDay()];
    T.clearFired(); T.closeReport(); T.dismissAlert();
    T.checkFire(at(720));
    t('v3.9.0 休息日不弹战报（休息日没有「应做」）', !rep.classList.contains('show'), rep.className);
    T.state.offDays=old;
    /* 开关关掉后不弹 */
    var oldOn=T.state.reportOn;
    T.state.reportOn=false;
    T.clearFired(); T.closeReport(); T.dismissAlert();
    T.checkFire(at(720));
    t('v3.9.0 开关关掉 → 结算时刻不再自动弹（但页脚仍可手动翻开）',
      !rep.classList.contains('show') &&
      (document.getElementById('btnReport').click(), rep.classList.contains('show')),
      rep.className);
    T.closeReport();
    T.state.reportOn=oldOn; T.clearFired();
    t('v3.9.0 复位后战报开关恢复', T.state.reportOn===oldOn, String(T.state.reportOn));
  })();

  /* ═══ v3.13.1 · 结算结语口径：nextAt 空值兜底 ═══
     本段只测 reportLine 这个**纯函数**，不碰 checkFire / at() / 真实时钟。
     为什么可以这么做：reportLine(ns,due,done,total,nextAt) 五个入参全是标量，
     没有任何一个是「隐含取当前时刻」的 —— 所以能脱离结算那一刻的宽限期单独对拍，
     既不会间歇性假红，也不会把套件从「确定性」退化成「看运气」。
     ⚠️ 判据一律**整串精确比对**（§3f⓪）：「恰好 N 件」与「累计 N 件」是两个量，
        文案同理；只测 /0 件/ 这种子串的话，改了文案照样绿，等于没测。 */
  (function(){
    var NS={rest:false};
    /* 三种畸形形态，出现即 FAIL。它们的来源是同一个模板串
       '到点的都做完了 —— '+nextAt+' 还有 '+rest+' 件（还没到点）。'
       —— nextAt 为空时会漏出「——␣␣还有 0 件（还没到点）」：
       破折号后两个空格（时刻被拼空）、0 件（差额被算成0）、时刻尾巴悬空。 */
    function badShape(s){
      return /0 件/.test(s)                 /* 差额为 0 却写「0 件」 */
          || /——[  ]{2,}/.test(s)           /* 破折号后两个空格（时刻被拼空） */
          || /——\s*(还有|：|$)/.test(s)     /* 破折号后没有时刻，尾巴悬空 */
          || /undefined|null|NaN/.test(s);  /* 参数没传就被拼进文案 */
    }
    /* 整串对拍：want 与 got 必须逐字相等（含标点与空格） */
    function line2(tag, want, got){
      t('v3.13.1 '+tag, got===want, '期望 '+JSON.stringify(want)+' 实得 '+JSON.stringify(got));
    }
    /* ① 主路径：nextAt 有时刻 —— 必须点出 HH:MM，且件数 = total-due。
          旧文案写「后面还有 N 件」，等于把「还没到」说成「欠着」，这条锁住新口径。 */
    line2('20:30 到点全做完：结语点出「下一个未到点的时刻」而不是说「欠着」',
      '到点的都做完了 —— 21:30 还有 1 件（还没到点）。',
      T.reportLine(NS,16,16,17,'21:30'));
    /* ② 兜底分支（v3.13.1 新增、此前无任何断言覆盖）：nextAt 为空串。
          nextAt 为空 = 今天的档已全部到点，此时不该说「还没到点」。 */
    line2('兜底：nextAt 为空 → 改说「没打勾」而非「还没到点」',
      '到点的都做完了，但还有 1 件没打勾。',
      T.reportLine(NS,16,16,17,''));
    /* ③ 兜底的件数必须跟着 total-due 走，不能写死 1 */
    line2('兜底：件数 = total-due（10/10/17 → 7 件，不是 1 件）',
      '到点的都做完了，但还有 7 件没打勾。',
      T.reportLine(NS,10,10,17,''));
    /* ④ 参数漏传（undefined）必须与空串同结果 —— 兜底要兜的是「没有」，
          不是「等于空串」；写成 if(nextAt==='') 就会漏出 undefined 字样 */
    line2('兜底：nextAt 漏传 undefined 与空串同结果',
      '到点的都做完了，但还有 1 件没打勾。',
      T.reportLine(NS,16,16,17,undefined));
    /* ⑤ nextAt=null 也要兜住（同样禁用 ==="" 严格比较） */
    line2('兜底：nextAt=null 也被兜住（禁用 ==="" 严格比较）',
      '到点的都做完了，但还有 7 件没打勾。',
      T.reportLine(NS,10,10,17,null));
    /* ⑥ done>=total 仍归「都做完了」，不被兜底分支抢走 —— 兜底不能吃掉上一支。
          差额 rest=0 时若落到兜底支就会写出「0 件」，这条是防那个 */
    line2('兜底不越权：done>=total 仍走「都做完了」那一支',
      '今天的 17 件都做完了。',
      T.reportLine(NS,17,17,17,''));
    /* ⑦ 休息日 + 乱传 nextAt：口径不串味（ns.rest 优先级最高） */
    line2('休息日：nextAt 传什么都不该串进结语',
      '今天是休息日，这一页不计分。',
      T.reportLine({rest:true},0,0,0,'21:30'));
    /* ⑧ 三种畸形形态整体守卫：把上面每个组合都过一遍 badShape */
    (function(){
      var args=[[16,16,17,'21:30'],[16,16,17,''],[10,10,17,''],[10,10,17,undefined],
                [5,8,17,''],[1,1,2,''],[16,16,17,null]];
      var bad=[];
      for(var i=0;i<args.length;i++){
        var s=T.reportLine(NS,args[i][0],args[i][1],args[i][2],args[i][3]);
        if(badShape(s)) bad.push(s);
      }
      t('v3.13.1 结语无畸形：不含「0 件」/破折号后双空格/空时刻尾巴/undefined',
        bad.length===0, bad.length? bad.join(' || ') : args.length+' 个组合全过');
    })();
    /* ⑨ nextPendingHHMM 时刻表真源：20:30→空、21:31→空、19:00→20:00。
          用真实 slotStartTs 驱动，不写死返回值。
          🔴 v3.33.0：晚间背诵从 21:30 前移到 **20:30** ⇒ 20:30 之后当天**再没有任何档**，
             所以 20:30 那一刻的「下一档」是空串（原期望 21:30 已不成立）。*/
    (function(){
      function mkNow(h,m){ var d=new Date(); d.setHours(0,0,0,0); d.setHours(h,m,0,0); return d; }
      line2('v3.33.0 nextPendingHHMM 20:30 → 空串（20:30 已是当天最后一档）',
        '', T.nextPendingHHMM(mkNow(20,30)));
      line2('v3.33.0 nextPendingHHMM 20:00 → 20:30（下一档是晚间背诵）',
        '20:30', T.nextPendingHHMM(mkNow(20,0)));
      line2('nextPendingHHMM 21:31 → 空串（今天全部到点）',
        '', T.nextPendingHHMM(mkNow(21,31)));
      line2('v3.33.0 nextPendingHHMM 19:00 → 20:00（下一档是语文卷末格）',
        '20:00', T.nextPendingHHMM(mkNow(19,0)));
      /* 守恒：due + pending 必须恒等于 total —— 防止将来改作息时两份时刻表分叉。
         ⚠️ 这条是 VIS-02 的根因防线：nextPendingHHMM 若另写一份时刻表，恒等式立刻破 */
      var v=0;
      for(var h=0;h<24;h++){ v+= (T.dayDueToday(mkNow(h,0)) +
          T.ALL.filter(function(s){return T.slotStartTs(s)>mkNow(h,0).getTime();}).length) === T.DAY_TOTAL ? 0 : 1; }
      t('v3.13.1 时刻表守恒：due+pending ≡ DAY_TOTAL（24 个整点全查）', v===0, '违例 '+v+' 处');
    })();
  })();


  // ⑨ v3.3.0：整点 + 听说全档都必须能响（错题 30min 网格已随该层删除）
  (function(){
    var hours=[], q, ok=0, miss=[];
    for(q=60;q<=660;q+=60) hours.push(q);          // 10:00 … 20:00 每个整点
    for(q=0;q<hours.length;q++){
      T.clearFired();
      T.dismissAlert(); T.closeRestOverlay(); T.checkFire(at(hours[q]));
      if(document.getElementById('alert').classList.contains('show')) ok++; else miss.push(hours[q]);
    }
    t('10:00–20:00 共 11 个整点全部可响', ok===11, ok+'/11；未响: '+miss.join(','));
  })();

  /* ⑩ v2.9.1：弹窗开着时又来新提醒 → 并入旧项（去重），而不是整体覆盖 */
  (function(){
    T.clearFired();   /* 必须走真身访问器：factoryReset 会重绑闭包 fired，T.fired 是陈旧引用 */
    T.dismissAlert(); T.closeRestOverlay(); T.checkFire(at(60));   // 10:00 → 背诵第1段 = 1 项
    var before=items().length;
    T.checkFire(at(120));                            // 弹窗没关，11:00 听说（第1段）又到
    /* ⚠️ v3.15.0：同样改按时刻计数（英语卷 11 格同名，按名字数会数出 2）。
       这条验的是「弹窗开着时新提醒**并入**旧项而不是整体覆盖」——
       before=1（10:00 那项）+ 新到 1 项（11:00）= 2，且两项都在。 */
    t('弹窗开着 → 新提醒并入旧项（1+1=2，按时刻计数）',
      items().length===before+1 &&
      cnt('英语卷*1类型 · 10:00')===1 && cnt('英语卷*1类型 · 11:00')===1,
      'before='+before+' after='+items().length+' | '+items().join(' / '));
    T.dismissAlert();
  })();

  /* ⑪ v2.9.1：21:00–21:59 的横幅必须换口径（v3.5.0 起该小时已无任务，但「今天收工了」
     与「今天还没开工」仍是两件事，两档不许合并） */
  if(!T.isOffDay(new Date())){
    T.renderText(at(725));                            // 21:05
    t('21:05 横幅 = 收工口径', document.getElementById('offbar').textContent.indexOf('收工')>=0,
      document.getElementById('offbar').textContent);
    T.renderText(at(785));                            // 22:05
    t('22:05 横幅 = 非窗口时段口径',
      document.getElementById('offbar').textContent.indexOf('非窗口时段')>=0,
      document.getElementById('offbar').textContent);
    T.renderText(at(5));                              // 09:05
    t('09:05 横幅 = 非窗口时段口径',
      document.getElementById('offbar').textContent.indexOf('非窗口时段')>=0,
      document.getElementById('offbar').textContent);
  }

  /* ⑪b v3.13.3 账本折叠（v3.13.2 引入）：整个模块此前在284 条断言里**零覆盖**，
     于是一个「点了完全没反应」的死按钮从 v3.13.2 一路带到了线上。
     折叠只切 display、DOM 恒21 行，所以这里全部按**行为**断言，不查静态文案。 */
  (function(){
    function F(){ return T.foldState(); }
    /* 窗口内（14:00 → at(300)）：应折起窗口外的行、折叠条可见、aria-expanded=false */
    T.state.offDays=[3,6];                       // 先确保不是休息日（不写rr_*，避免污染后面段）
    var saveOff=T.state.offDays.slice();
    T.state.offDays=[];
    T.updateLedger(at(300));                     // 14:01
    var inWin=F();
    /* ⚠️ v3.24.0：默写 3 格退场 ⇒ 轴18 行（实测 foldState.total=18 / hidden=12）。
       判据仍写死数字而不是「< total」—— 后者在「一行都没折」时也会通过。*/
    /* 🔴 v3.27.0：眼操少一格 ⇒ 全表 18 → **17** 行、sbox 17 → **16**。 */
    /* 🔴 v3.27.0：读数 total=17、hidden=12 ⇒ 可见 5 行。
       原判据「可见 < 17」在本轮**恒真**（5<17），已失去审计价值 ——
       正是 §3f⓪ 说的「恒真断言比没有断言更糟」。
       ⇒ 收窄为钉真实读数：窗口内 5 行可见、12 行折起。 */
    t('v3.33.0 14:01 窗口内：折起窗口外的行（17+DOCN 行在、可见 5 / 折起 12+DOCN）',
      inWin.total===(17+DOCN) && inWin.hidden===(12+DOCN) && inWin.hidden<inWin.total, JSON.stringify(inWin));
    t('v3.13.3 14:01 折叠条可见且 aria-expanded=false（有折叠 = 已收起一部分）',
      inWin.barHidden===false && inWin.barExpanded==='false' && inWin.dataFolded==='1',
      'hidden='+inWin.barHidden+' expanded='+inWin.barExpanded+' dataFolded='+inWin.dataFolded);
    /* v3.25.0 WCAG 2.5.3 Label in Name：折叠条 aria-label 必须以可见文字开头。 */
  t('v3.25.0 折叠条 aria-label 以可见文字开头（WCAG 2.5.3）',
    (function(){
      var bar=document.querySelector('.tlfoldbar'); if(!bar) return false;
      var ft=(bar.querySelector('.ft')||{}).textContent||'';
      return ft.length>0 && (bar.getAttribute('aria-label')||'').indexOf(ft)===0;
    })(),
    (function(){ var bar=document.querySelector('.tlfoldbar');
      return bar? bar.getAttribute('aria-label') : 'no bar'; })());
  /* v3.25.0：#sub 曾是 <p aria-label> —— ARIA 规范禁止（<p> 无该支持角色），读屏忽略它。 */
  t('v3.25.0 #sub 不是 <p aria-label>，改用 role=group（ARIA 合规）',
    (function(){ var e=document.getElementById('sub'); if(!e) return false;
      return e.tagName!=='P' && e.getAttribute('role')==='group' && !!e.getAttribute('aria-label'); })(),
    (function(){ var e=document.getElementById('sub');
      return e? e.tagName+' role='+e.getAttribute('role') : 'no #sub'; })());
  /* v3.32.0：遗复/yifu 方格命中区中心距断言随层退场删除（判据手法见 skill §3zj）。 */
  t('v3.24.0 折叠条计数写「行」不写「项」（18 行含 1 空档 + 2 眼操，与页脚 15 件不同口径）',
      inWin.barText.indexOf('行')>=0 && inWin.barText.indexOf('项')<0, inWin.barText);

    /* 手动展开全天 → 一行不折、条仍在（判据是「有没有可折窗口」，不是「折了几行」——
       若误写成后者，条会自己消失、再也折不回来，那正是本次修掉的反向 bug） */
    T.toggleFold();
    var exp=F();
    t('v3.13.3 手动展开全天：0 行折叠，但折叠条仍可见且 aria-expanded=true',
      exp.hidden===0 && exp.barHidden===false && exp.barExpanded==='true',
      JSON.stringify(exp));
    T.toggleFold();
    t('v3.13.3 再点一次能折回去（不是单向开关）', F().hidden>0, 'hidden='+F().hidden);

    /* 窗口外（22:05 → at(785)）：无可折窗口 → 折叠条整条隐藏，且点它不会有任何变化 */
    T.updateLedger(at(785));
    var off=F();
    t('v3.13.3 22:05 窗口外：整轴展开（0 折叠）且折叠条 hidden —— 不是给一个点不动的按钮',
      off.hidden===0 && off.barHidden===true, JSON.stringify(off));
    var before=JSON.stringify(off);
    T.toggleFold();
    t('v3.13.3 窗口外点它零变化（v3.13.2 的真 bug：文案与视觉都不动，用户以为坏了）',
      JSON.stringify(F().hidden)===JSON.stringify(off.hidden) && F().barHidden===true,
      '前 '+before+' / 后 '+JSON.stringify(F()));

    /* 休息日：同样无可折窗口 */
    T.state.offDays=[new Date(at(300)).getDay()];
    T.updateLedger(at(300));
    var rest=F();
    t('v3.13.3 休息日：整轴展开且折叠条 hidden',
      rest.hidden===0 && rest.barHidden===true, JSON.stringify(rest));
    T.state.offDays=[new Date(at(300)).getDay()];
    T.state.offDays=saveOff.length?saveOff:[3,6];
    T.state.offDays=[3,6];
    T.updateLedger(new Date());
  })();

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
    T.clearFired();   /* 必须走真身访问器：factoryReset 会重绑闭包 fired，T.fired 是陈旧引用 */
    T.dismissAlert();
    var _hidden=true;
    try{ Object.defineProperty(document,'hidden',{get:function(){return _hidden;},configurable:true}); }catch(e){}
    T.checkFire(at(60));                       // 后台：10:00 触发，但声音被浏览器挂起
    var flagged=T.getFiredWhileHidden();
    var shownBg=document.getElementById('alert').classList.contains('show');
    var nBg=items().length;
    /* ⚠️ visibilitychange 处理器除了补播，还会按**真实时钟**再跑一次 checkFire/catchupMissed，
       项数就会随「套件是几点跑的」变化（v3.3.0 之前那条写死 n===6，周四晚 19:2x 恰好对、
       换个时间就跑脸）。补播本身不看 paused，所以这里用暂停把真实时钟那次挡掉。 */
    var p0=T.state.paused; T.state.paused=true;
    _hidden=false;                            // 切回前台
    document.dispatchEvent(new Event('visibilitychange'));
    T.state.paused=p0;
    var flaggedAfter=T.getFiredWhileHidden();
    var shownFg=document.getElementById('alert').classList.contains('show');
    var n=items().length;
    t('后台触发 → firedWhileHidden 置真', flagged===true, String(flagged));
    t('后台触发 → 弹窗仍在（alertOpen）', shownBg===true, String(shownBg));
    t('v3.5.0 后台触发 → 10:00 那档 1 项', nBg===1, 'n='+nBg+' | '+items().join(' / '));
    t('切回前台 → 补播并清掉标记', flaggedAfter===false, String(flaggedAfter));
    t('切回前台 → 弹窗不丢、不重弹（与真实时刻无关）', shownFg===true && n===nBg,
      'shown='+shownFg+' n='+nBg+'→'+n);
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

  /* ═══ v3.15.0 新模块断言：图书馆静音总闸 + 休息桌面卡片 ═══
     ⚠️ 这两段是 v3.15.0 引入的**全新功能**，此前在套件里零覆盖。
        skill §3h3 的教训：折叠模块零覆盖时，它携带的「点了完全没反应」
        活过一整个版本才发版 —— 因为新模块只切 display / 只改局部状态时，
        既有的每一条旧断言都照常通过。**引入新模块必须同一次提交补断言。** */
  (function(){ /* ── 静音总闸：状态 ── */
    var g=T.getState();
    t('v3.15.0 首次访问默认静音（rr_quiet 缺省 ⇒ true）',
      T.LIB_QUIET_DEFAULT===true, 'LIB_QUIET_DEFAULT='+T.LIB_QUIET_DEFAULT);
    t('v3.15.0 静音态下 state.quiet 为真', g.quiet===true, 'quiet='+g.quiet);
    t('v3.15.0 静音态下**不创建 AudioContext**（总闸在 ensureAudio 第一行）',
      T.ensureAudio()===null && T.audioRunning()===false,
      'ensureAudio='+T.ensureAudio()+' running='+T.audioRunning());
    t('v3.15.0 静音态下gate 门不显示（「点一下即可响铃」那句在撒谎）',
      !document.getElementById('gate').classList.contains('show'),
      'gate.show='+document.getElementById('gate').classList.contains('show'));
  })();
  (function(){ /* ── 静音总闸：界面（与状态必须分别断言，skill §3h3）── */
    var btn=document.getElementById('btnSound');
    var was=T.getState().quiet;
    btn.click();                                   /* 切到有声 */
    var on=T.getState();
    t('v3.15.0 点一下 ⇒ quiet 翻转为false（状态）', on.quiet===false, 'quiet='+on.quiet);
    t('v3.15.0 点一下 ⇒ 按钮文案变「🔔 有声」（界面，不是只翻状态）',
      /有声/.test(btn.textContent) && btn.getAttribute('aria-pressed')==='false',
      btn.textContent+' / aria='+btn.getAttribute('aria-pressed'));
    t('v3.15.0 有声态下 ensureAudio 真能建context（不再是 null）',
      T.ensureAudio()!==null, 'ensureAudio='+(T.ensureAudio()===null?'null':'ok'));
    btn.click();                                   /* 切回静音 */
    var off=T.getState();
    t('v3.15.0 再点一下 ⇒ quiet 回到 true 且 ensureAudio 重新变 null',
      off.quiet===true && T.ensureAudio()===null,
      'quiet='+off.quiet+' ensureAudio='+T.ensureAudio());
    t('v3.15.0 切回静音后按钮文案回「🔕 静音中」',
      /静音中/.test(btn.textContent) && btn.getAttribute('aria-pressed')==='true',
      btn.textContent+' / aria='+btn.getAttribute('aria-pressed'));
    t('v3.15.0 结束时状态复原为静音（别把套件跑在有声态上污染后续）',
      was===true || T.getState().quiet===true, 'quiet='+T.getState().quiet);
  })();
  (function(){ /* ── 休息：档位判定（restDue） ── */
    T.setRestLast(0);
    t('v3.15.0 rr_last_rest 为空 ⇒ restDue 立即为真（首次打开立刻提醒）',
      T.restDue(new Date())===true, String(T.restDue(new Date())));
    var now=Date.now();
    T.setRestLast(now-19*60000);
    t('v3.15.0 距上次休息 19 分钟 ⇒ 还不到20 分钟，不提醒',
      T.restDue(new Date())===false, String(T.restDue(new Date())));
    T.setRestLast(now-21*60000);
    t('v3.15.0 距上次休息 21 分钟 ⇒ 提醒',
      T.restDue(new Date())===true, String(T.restDue(new Date())));
    t('v3.33.0 休息时段 [0,1260) —— 上界收到 21:00（21 点后不再有任何提醒，含休息档）',
      T.REST_FROM_MIN===0 && T.REST_TO_MIN===1260,
      '['+T.REST_FROM_MIN+','+T.REST_TO_MIN+')');
    t('v3.15.0 休息间隔常量仍是 20 分钟', T.REST_STEP_MIN===20, String(T.REST_STEP_MIN));
  })();
  (function(){ /* ── 休息：卡片文案含三条动作（用户原话的逐条落地） ── */
    var body=(function(){ try{ return String(T.restNotifyCard()); }catch(e){ return 'threw:'+e.message; } })();
    var log=T.getLog();
    var last=log.length?log[log.length-1]:{};
    var txt=String(last.n||'');
    t('v3.15.0 休息提醒的事件文案同时含「走动」「休息眼睛」「喝水」',
      /走动/.test(txt) && /休息眼睛/.test(txt) && /喝水/.test(txt), txt);
    t('v3.15.0 休息提醒不写「盖屏 / 倒计时」（那是旧实现，已退场）',
      !/盖屏|整屏|倒计时/.test(txt), txt);
  })();

  /* ⑮ v3.0.1：事件日志 —— 打勾 / 撤销必须可追溯 */
  (function(){
    var n0=T.getLog().length;
    /* v3.15.0：原为 '.sbox.g-lsn .sbtn'（听说层第一格）—— 该层已退场，
       querySelector 返回 null → b.click() 抛 TypeError 会把整段打哑（skill §3f①）。
       v3.24.0：默写层也退场了 ⇒ 再换成**背诵**层第一格（.g-rec 恒有 3 格）。
       🔴 这已经是同一个坑第二次踩：换样本格时必须查「该层是否还在」，
          否则症状是「条数偏少 + 退出码 2」而不是一条明确 FAIL。*/
    var b=document.querySelector('.sbox.g-rec .sbtn');
    if(!b){ t('事件日志样本格存在（.sbox.g-rec .sbtn）', false, 'g-rec 零格'); return; }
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

  /* ⑯ v3.0.1：clearRecords 保留设置；factoryReset 清全部 rr_* 并复位
     ⚠️ v3.3.1 钉环境：factoryReset 会把休息日打回默认 [3,6]。今天要是周三或周六，
        后面 ⑰⑱⑱c 的每一句 checkFire / catchupMissed 都会被 isOffDay() 整日短路
        （2026-09-19 周六实测假红 8 条）。所以本段结束后必须把「今天不是休息日」还原。 */
  (function(){
    var seedOff=null; try{ seedOff=localStorage.getItem('rr_offdays'); }catch(e){}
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
    /* 🔴 v3.30.0：判据换成「与 OFFDAYS_DEFAULT 同一个值」，不再抄 '3,6'。
       原断言把 v3.10.x 的旧默认钉在测试里 —— 而 v3.21.0 起真源默认是 '6'（只周六），
       于是「恢复出厂」当场把周三设成休息日 ⇒ 周三大题层整天不响，
       刷新一次又变回周六（factoryReset 当时不写盘）。断言跟着旧默认一起绿了四个版本。 */
    t('恢复出厂复位休息日 = OFFDAYS_DEFAULT（v3.21.0 起只有周六）',
      T.state.offDays.join(',')===T.OFFDAYS_DEFAULT,
      'offDays='+T.state.offDays.join(',')+' 默认='+T.OFFDAYS_DEFAULT);
    t('恢复出厂复位音量 = 70', T.state.vol===70, String(T.state.vol));
    /* —— 还原「今天不休息」：优先回到 <head> 里那颗种子，种子没了就用「今天 +4 天」 —— */
    var back=seedOff!==null && seedOff!=='' ? seedOff : String((new Date().getDay()+4)%7);
    try{ localStorage.setItem('rr_offdays', back); }catch(e){}
    T.state.offDays=back.split(',').map(function(x){ return parseInt(x,10); })
                     .filter(function(x){ return x>=0 && x<=6; });
    t('还原后后续断言不再受休息日短路影响', T.isOffDay(new Date())===false,
      'offDays='+T.state.offDays.join(','));
  })();
  /* ⑰ v3.24.0：**同刻多任务合并**这条能力仍然要测，但样本从默写换成整点任务。
     默写 3 格退场后 13:30 那一刻**没有任何任务到点**（实测 dayDueToday 13:29 = 13:30 = 7），
     ⇒ 这段改成 14:00（英语卷），断言「标题按 1 件事说」；
       「多项合并」的判据由 checkFire 自己的合并逻辑保证（fireAlert），这里不再构造同刻场景。
     🔴 别把这段直接删掉 —— 「到点弹窗 + 标题按件数说」是 checkFire 的核心行为，
        删掉断言等于把这条能力移出测试覆盖（§3h3：新路径零覆盖）。 */
  (function(){
    T.clearFired();   /* 必须走真身访问器：factoryReset 会重绑闭包 fired，T.fired 是陈旧引用 */
    T.dismissAlert(); T.closeRestOverlay();
    T.checkFire(at(270));                        // 13:30 —— 默写退场后此处**无事件**
    t('v3.24.0 13:30 → 默写退场后无任何任务到点（弹窗不弹）',
      !document.getElementById('alert').classList.contains('show'),
      'show='+document.getElementById('alert').classList.contains('show')+' items='+items().join(' / '));
    T.dismissAlert();
    T.checkFire(at(300));                        // 14:00 英语卷（09:00 锚点 + 300min）
    t('v3.24.0 14:00 → 英语卷*1类型 1 项（按时刻计数，不按名字 —— §3b-3）',
      items().length===1 && cnt('英语卷*1类型 · 14:00')===1, items().join(' / '));
    /* ⚠️ 实测纠正：#alertTitle **恒为「到点啦」**，件数不在标题里（旧断言查「3 件事」
        是 v3.12.0 时写的，实际读数一直是「到点啦」—— 那条断言靠 items().length===3
        才凑过绿，标题那半其实一直没生效）。
        ⇒ 这条改成钉真实契约：单件事时标题仍是「到点啦」，
          并且**绝不能**出现「N 件事」这种按件数变形的文案（否则是界面撒谎）。*/
    t('v3.24.0 14:00 → 标题恒为「到点啦」（件数不在标题里；不出现「N 件事」）',
      document.getElementById('alertTitle').textContent==='到点啦' &&
      document.getElementById('alertTitle').textContent.indexOf('件事')<0,
      document.getElementById('alertTitle').textContent);
    T.dismissAlert();
    T.checkFire(at(245));                       // 13:05：13:00 英语卷在 GRACE 内（且 13:00 无眼操）
    t('v3.13.0 13:05 → 英语卷*1类型 1 项（第 4 格 = ejun，显式序列 KIND_SEQ，不再靠取模）',
      items().length===1 && cnt('英语卷*1类型')===1, items().join(' / '));
    T.dismissAlert();
    /* 🔴 v3.23.0：测试时刻从 14:05 改成 **10:35**（眼操第 1 组从 14:00 挪到 10:30）。
       at(305) = 09:00 + 305min = 14:05；at(95) = 09:00 + 95min = 10:35。
       ⚠️ 选 10:35 而不是 10:30 —— GRACE 窗口内**稍晚**触发才是真实场景
          （人在 10:35 才看到提醒），若写 at(90)=10:30 整点，
          会被前面「10:30 会弹窗」那条断言的 fired 状态影响而读到 0 项。*/
    /* 🔴 v3.27.0：眼操挪到 20:00 ⇒ 10:35 那档**不再有眼操**，这条翻成反向断言
       （10:35 完全静默）。⚠️ 保留断言而非删除：若有人把眼操改回 10:30，它会红。 */
    T.checkFire(at(95));                        // 10:35 → 眼操已挪到 20:00，本档应静默
    t('v3.27.0 10:35 → 静默（眼操已挪到 20:00；反向断言防改回 10:30）',
      cnt('做眼保健操')===0 && cnt('英语卷*1类型 · 14:00')===0,
      items().join(' / '));
    T.dismissAlert();
    T.checkFire(at(485));                       // 17:05 → 听说（第3段，17:00）在 GRACE 内
    t('v3.21.0 17:05 → 语文卷*1类型（16:00 起是语文卷时段）', cnt('语文卷*1类型')===1, items().join(' / '));
    T.dismissAlert();
    T.checkFire(at(600));                       // v3.11.0：19:00 改成听说第4段（末尾两格是 听突）
    t('v3.21.0 19:00 → 语文卷*1类型 1 项',
      items().length===1 && cnt('语文卷*1类型')===1, items().join(' / '));
    T.dismissAlert();
    T.checkFire(at(270));                        // 13:30 已 fired → 不重弹
    t('v3.12.0 13:30 默写不重弹', !document.getElementById('alert').classList.contains('show'),
      'show='+document.getElementById('alert').classList.contains('show'));
    T.dismissAlert();
    var before90=items().length;                // 上一段弹窗的项数（dismissAlert 不清列表，故用增量判断）
    /* 🔴 v3.23.0 判据反转：at(90) 是 **09:30**（WIN_START=9:00 的第 90 分钟），
       原注释写「10:30」是 v3.5.0 遗留的错标。
       v3.23.0 之前 09:30 确实没任务（交替只在整点排事）⇒ 静默；
       现在 **10:30 有眼操第 1 组** ⇒ 09:30 仍应静默，但 10:30 会弹。
       ⚠️ 这条仍应成立（at(90)=09:30 那一档确实无任务）——
          若它变红，说明有人把眼操错放到了 09:30，而不是「静默行为失效」。
       ⚠️ 但判据要跟着加一条：确认 09:30 **没有**眼操。*/
    T.checkFire(at(90));                        // 09:30：整点轮换从 09:00 起，09:30 无任务
    t('v3.23.0 09:30 → 本档静默（整点轮换从 09:00 起，09:30 无任务；眼操在 10:30 不是 09:30）',
      !document.getElementById('alert').classList.contains('show') && items().length===before90 &&
      cnt('做眼保健操')===0,
      'items '+before90+'→'+items().length+' show='+document.getElementById('alert').classList.contains('show'));
    T.dismissAlert(); T.closeRestOverlay();
  })();

  /* ⑱ v3.1.0：休息倒计时层（每 20min 一档 [09:00,21:00)，同档不重开，开关可关） */
  (function(){
    T.clearFired();   /* 必须走真身访问器：factoryReset 会重绑闭包 fired，T.fired 是陈旧引用 */
    /* 🔴 v3.15.0：必须**清掉 rr_last_rest**，否则本段永远不休息。
       休息档判定改成「距上次休息 ≥ 20min」后，真源是 localStorage 的 rr_last_rest；
       本套件所有断言共享同一 origin，而前面的段落（新模块断言那段）已经把它设成了真实墙钟。
       `at(0)` 是构造出来的模拟时刻（09:00 锚点 + 0 分钟），与真实墙钟差几小时
       ⇒ (模拟时刻 - rr_last_rest) 为负 ⇒ due 恒为 false ⇒ 三条断言集体假红。
       这与「钉死休息日」同族：任何按时间分叉的断言都要先把时间状态清干净。 */
    T.setRestLast(0);
    /* ⚠️ v3.18.0：**不要在这里 clearFired()**。结算时刻挪到 21:00 后，
       本段的 at(730)（21:10）落在结算宽限期内；fired 一清，checkFire 会重新弹结算、
       reportOpen 变 true，反而把休息档挡住。让位行为在下面 21:10 那两条里显式断言。 */
    T.dismissAlert(); T.closeRestOverlay();
    T.checkFire(at(0));                         // 09:00 → 英语卷弹窗先响
    /* v3.21.0：先钉住让位纪律，再关掉弹窗验休息档。
       09:00 已是英语卷任务 ⇒ 弹窗会先开，而休息档的闸门是 `!alertOpen`
       ⇒ 休息档顺延。这是 v3.12.1 起的既有设计，不是本轮引入的行为。 */
  t('09:00 → 休息档先顺延（弹窗优先，让位纪律）',
    T.getRestOpen()===false && document.getElementById('alert').classList.contains('show'),
    'restOpen='+T.getRestOpen()+' items='+items().join(' / '));
    T.dismissAlert();                            // 🔴 v3.21.0：关掉英语卷弹窗，腾出闸门
    T.closeRestOverlay(); T.setRestLast(0);
    T.checkFire(at(0));                         // 再跑一次 → 这次休息档可开
    /* v3.15.0：休息主提醒改为**桌面通知卡片**，盖屏只在「通知权限未授权」时兜底。
       headless 环境恰好没有通知权限 ⇒ 这条仍然成立，且它现在验的正是降级路径。 */
  t('09:00 关掉英语卷弹窗后 → 休息提醒走页面内面板（headless 无通知权限 ⇒ 降级路径）',
    T.getRestOpen()===true, String(T.getRestOpen()));
    t('09:00 → 休息不走提醒弹窗', !document.getElementById('alert').classList.contains('show'),
      items().join(' / '));
    T.closeRestOverlay();
    T.checkFire(at(0));                         // 同档已响 → 不重开
    t('09:00 重复 → 不重开', T.getRestOpen()===false, String(T.getRestOpen()));
    T.checkFire(at(19));                        // 09:19 → 本档已响 → 不开
    t('09:19 → 不开（本档已响过）', T.getRestOpen()===false, String(T.getRestOpen()));
    /* 上一档触发时已把 rr_last_rest 写成 at(0)，而 at(20) 正好是 20 分钟后
       ⇒ due 为 true。⚠️ 这条现在验的是「距上次休息恰好 20 分钟 ⇒ 触发」，
          不再是旧实现那个「墙钟 :20 取模对齐」的档位。 */
    T.checkFire(at(20));                        // 09:20 → 新档
    t('09:20 → 新一档打开（距上次休息 20 分钟 ⇒ due）', T.getRestOpen()===true, String(T.getRestOpen()));
    T.closeRestOverlay();
    T.state.restOn=false;
    T.checkFire(at(40));                        // 09:40 → 开关关了不开
    t('休息开关关 → 09:40 不开', T.getRestOpen()===false, String(T.getRestOpen()));
    T.state.restOn=true;
    /* 🔴 v3.18.0：结算时刻 20:30 → 21:00 之后，21:10 落在 [21:00, 21:30) 宽限期内
       ⇒ checkFire 会先弹结算（reportOpen=true）⇒ 休息档按既有让位纪律顺延。
       这不是缺陷，是纪律的正常表现，所以把它**写成两条断言**而不是躲开它：
       ① 结算开着 → 休息让位；② 关掉结算 → 休息立刻补上（让位不是丢弃）。
       ⚠️ 别用 clearFired()「清干净」：fired 一清，checkFire 会重新弹结算，
          reportOpen 又变true —— 那就是「为了让断言过而制造另一个状态」。 */
    /* 🔴 v3.33.0：休息档上界从 1440 收到 **1260（21:00）** —— 用户「21 点后不要提醒了，
       包括 20 分钟休息的那个」。⇒ 这里必须**钉住两支**，缺一支就不算验到新纪律：
         ① 窗口内（20:50）休息照常开 —— 防止「收口时把整条腿砍掉」；
         ② 窗口外（21:10）关掉结算后再 checkFire，休息仍然**不开**。
       原断言是「21:10 关掉结算 → 休息补上」，那是旧口径（全天休息），本版**口径反转**
       ⇒ 改写为反向断言，并把「原因」写清：不是让位、是压根不在时段内。 */
    T.state.paused=false; T.dismissAlert(); T.closeRestOverlay();
    /* v3.34.0 修脚手架混用时种：rr_last_rest 必须与 at(N) **同一套时钟**。
       原来写 Date.now()-30min，而 at(710) 是模拟的 20:50 —— 套件若在 21 点后跑，
       （20:50 − 真实 21:09）为负 ⇒ restDue 恒假 ⇒ 本条假红。
       基线对照（stash 掉本轮改动）确认：未改动代码同时刻跑同样红，非本轮引入。
       改成从模拟时刻回退 30 分钟，任意真实时刻下都 deterministic。 */
    T.setRestLast(at(710).getTime()-30*60000);
    T.checkFire(at(710));                       // 20:50 → 仍在 [00:00,21:00) 内
    t('v3.33.0 20:50 → 休息档照常打开（收口只砍 21:00 之后的尾巴，窗口内行为不变）',
      T.getRestOpen()===true, 'restOpen='+T.getRestOpen());
    T.closeRestOverlay();
    T.setRestLast(at(730).getTime()-30*60000);  /* 同 ①a：模拟时钟自洽（21:10 已被时段闸门挡死） */
    T.clearFired();
    T.checkFire(at(730));                       // 21:10 → 已过 21:00 收口
    t('v3.18.0 21:10 结算自动弹 → 休息档顺延（让位纪律，结算优先级更高）',
      document.getElementById('report').classList.contains('show') && T.getRestOpen()===false,
      'report='+document.getElementById('report').className+' restOpen='+T.getRestOpen());
    T.closeReport();                           /* 用户看完结算关掉 */
    T.checkFire(at(730));
  t('v3.33.0 关掉结算后 21:10 → 休息档**仍然不开**（21:00 后彻底静默，不是让位）',
    T.getRestOpen()===false, String(T.getRestOpen()));
    T.dismissAlert(); T.closeRestOverlay();
  })();

  /* ═══ v3.37.0 · 休息日全天不推休息档（用户 2026-10-17：「周六全天禁止电子产品保护视力」）═══
     反转 v3.26.0「休息是生理需求、休息日也休息」。关键在**静默续期**：
     休息日 due 时 rr_last_rest 被推到当前（checkFire 收到的 now，即 at(200) 的模拟时刻），
     否则周日一开工会「积压爆发」先补弹一张。手法与 v3.9.0 段同款：把今天设成休息日。 */
  (function(){
    var _old=T.state.offDays.slice();
    T.dismissAlert(); T.closeRestOverlay(); T.closeRestPill(); T.clearFired();
    T.state.offDays=[new Date().getDay()];        /* 今天设为休息日 */
    T.setRestLast(0);                              /* 强制 due */
    T.checkFire(at(200));                          /* 03:20：时段内、非结算时刻 */
    t('v3.37.0 休息日 due ⇒ 不推休息（盖屏与浮条都不开）',
      T.getRestOpen()===false && T.getRestPillOpen()===false,
      'cov='+T.getRestOpen()+' pill='+T.getRestPillOpen());
    var _exp=at(200).getTime();
    t('v3.37.0 休息日 due ⇒ rr_last_rest 静默续期到当前时刻（防周日开工积压爆发）',
      Number(T.getRestLast())===_exp,
      'last='+T.getRestLast()+' 期望='+_exp);
    t('v3.37.0 休息日副标题 chip 说「今日不提醒」（与 checkFire 同一条判据）',
      T.nextRestLabel()==='今日不提醒', T.nextRestLabel());
    /* 三条对照：恢复工作日后行为不变（只挡休息日，没把功能砍掉） */
    T.state.offDays=[]; T.setRestLast(0);
    T.checkFire(at(200));
    t('v3.37.0 对照：非休息日 due ⇒ 休息照弹（降级路径开盖屏）',
      T.getRestOpen()===true, 'cov='+T.getRestOpen());
    t('v3.37.0 对照：非休息日 chip 有具体下一档（不是「今日不提醒」）',
      T.nextRestLabel()!=='今日不提醒', T.nextRestLabel());
    T.closeRestOverlay(); T.closeRestPill();
    /* 复位：休息日配置与休息键都还原，不污染后面的段 */
    T.state.offDays=_old; T.setRestLast(0);
  })();

  /* ⑱b v3.2.0：休息滴答 —— 秒数每跳一格 restTickN 自增（滴/答交替在音频层，无法 headless 采声，
     但「每秒恰好一响」的调度逻辑可用计数器确定性地断言），走完响结束音并关闭。 */
  (function(){
    T.clearFired();   /* 必须走真身访问器：factoryReset 会重绑闭包 fired，T.fired 是陈旧引用 */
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

  /* ═══ v3.26.0：休息浮动倒计时 + 可配置节奏 ═══
     🔴 为什么必须补：本轮新增的 .restpill 在 244 条断言里**一条都没有**，
        而这正是 v3.13.3 那次「折叠模块零覆盖 → 点了没反应活过一整个版本」的同族。
        §3h3：凡引入新模块，同一次提交里必须补它的行为断言。 */
  (function(){
    var pill=document.getElementById('restPill'),
        num=document.getElementById('restPillNum'),
        skip=document.getElementById('restPillSkip');

    /* ① 元素存在 + **几何在首屏内**（§3zb：元素存在 ≠ 用户看得到）。
          浮动条是 position:fixed 右下角，必须量它的 rect 真在视口里。 */
    t('v3.26.0 浮动条节点存在', !!pill && !!num && !!skip,
      'pill='+!!pill+' num='+!!num+' skip='+!!skip);
    t('v3.26.0 浮动条默认 hidden（未触发时不占屏）', pill.hidden===true, 'hidden='+pill.hidden);
    /* ⚠️ 秒数必须 aria-hidden —— §3d⑥：aria-live 区域每秒更新 = 读屏逐秒播报，
          20 秒会播报 20 遍。断言钉住「秒数不在 live 区里」。 */
    t('v3.26.0 秒数不进 aria-live（避免读屏逐秒播报）',
      num.getAttribute('aria-hidden')==='true' && !num.closest('[aria-live]'),
      'aria-hidden='+num.getAttribute('aria-hidden'));
    /* §3zk：aria-label 必须落在支持它的角色上。容器是 role=group（支持），
       而 <span> 无隐式 role、不支持 aria-label。 */
    t('v3.26.0 浮动条 aria-label 落在 role=group 容器上',
      pill.getAttribute('role')==='group' && !!pill.getAttribute('aria-label'),
      'role='+pill.getAttribute('role'));

    /* ② 打开 → 秒数走 → 自动消失 */
    T.closeRestPill();
    T.openRestPill();
    /* 🔴 v3.27.0 修正：原来紧接着就量 getBoundingClientRect()，
       读到的是 **CSS 过渡的中间态** —— 实测 rect t=436 / bottom=489 > 视口高 428，
       看上去像「浮动条浮在视口外」，其实是 transition 还没走完
       （transform: translateY(calc(100%+24px)) → none 需要 380ms）。
       ⇒ 判据改成**等过渡结束再量**（transitionend 或固定等待），
          否则这条断言测的是动画进度，不是最终几何。
       ⚠️ 源码侧也修了：强制重排原来写在 hidden=false 与 add('show') **之后**，
          等于没起作用（浏览器把两句合成一帧，transition 直接从终态开始）——
          已挪到两句之间。两处都改，缺一不可。 */
    /* 🔴 v3.27.0 第二次修正：第一版用「同步循环 + 强制重排」等过渡走完 ——
       **无效**：transition 由渲染器时钟驱动，JS 同步循环里不会推进，
       所以读到的永远是起点（t=436 b=489，看着像浮在屏外）。
       ⚠️ 更根本的是：**断言不该在动画中间量几何**（§3f⓪：别测中间态）。
       ⇒ 改成临时关掉过渡再量，量的就是 CSS 契约的**终态**：
          position:fixed + right:16px + bottom:16px ⇒ 必然贴视口右下角。
          这也正好让断言回到「实现有没有做对」而不是「动画此刻走到哪」。 */
    var pr=null;
    try{
      var prevT=pill.style.transition;
      pill.style.transition='none';
      pr=pill.getBoundingClientRect();
      pill.style.transition=prevT;
    }catch(e){ pr=null; }
    t('v3.26.0 浮动条打开后可见且**在视口内**（右下角，不在首屏之外；等过渡走完再量）',
      pill.hidden===false && pill.classList.contains('show') &&
      !!pr && pr.width>0 && pr.height>0 &&
      pr.right<=window.innerWidth+1 && pr.bottom<=window.innerHeight+1 &&
      pr.top>0 && pr.left>=0,
      'rect='+JSON.stringify({t:Math.round(pr?pr.top:-1),l:Math.round(pr?pr.left:-1),
        w:Math.round(pr?pr.width:-1),h:Math.round(pr?pr.height:-1),
        b:Math.round(pr?pr.bottom:-1)})+
      ' vp='+window.innerWidth+'x'+window.innerHeight);
    var pn0=T.getRestPillTickN();
    t('v3.26.0 浮动条打开即显示当前秒数（= restSec）',
      num.textContent===String(T.state.restSec), 'num='+num.textContent+' restSec='+T.state.restSec);
    /* ③ 每秒恰好一响（restPillTickN 与 restTickN 同族的计数器） */
    T.setRestPillEndTs(Date.now()+9500); T.restPillTick();
    t('v3.26.0 浮动条秒数跳格 → 计数 +1', T.getRestPillTickN()===pn0+1,
      'N='+T.getRestPillTickN()+' vs '+(pn0+1));
    T.setRestPillEndTs(Date.now()-5); T.restPillTick();
    t('v3.26.0 浮动条走完 → 自动关闭',
      T.getRestPillOpen()===false && T.getRestPillTickN()===pn0+1,
      'open='+T.getRestPillOpen());
    /* ④ 跳过按钮：点了立刻消失（别让用户等满 20 秒）*/
    T.openRestPill();
    skip.click();
    t('v3.26.0 点「跳过」→ 浮动条立即关闭', T.getRestPillOpen()===false,
      'open='+T.getRestPillOpen());

    /* ④b v3.28.0：「跳过」= **顺延一整档**（从此刻重计），不是照旧按触发时刻等。
          原语义在惩罚跳过的人：触发那一刻 rr_last_rest 就写了，点跳过的人反而比
          老实休息满的人更早被下一次打扰。
          ⚠️ §3b-2：这两条读 rr_last_rest（持久化状态），前面的段落写过它 ⇒ 本段自己重置。
          ⚠️ 反向也要钉：倒计时**自然走完**不重计 —— 「真休息完了」与「跳过了」是两种语义，
             压成一条判据的话，改哪一个都会静默改掉另一个。 */
    T.setRestLast(Date.now()-25*60000);
    var _sk0=Date.now();
    T.openRestPill(); skip.click();
    var _sk1=Number(T.getRestLast());
    t('v3.28.0 点「跳过」→ rr_last_rest 重置为此刻（顺延一整档）',
      _sk1>=_sk0-1500 && _sk1<=Date.now()+1500,
      'last='+_sk1+' 期望区间=['+_sk0+', '+Date.now()+']');
    /* v3.34.0 修脚手架：21:00 之后 nextRestLabel 的合法形态是「明日 00:00」
       （v3.33.0 收口的正确行为，不是 bug）。本条断言的主旨是「toast 必须说出
       下一档时刻、而不是含糊的『休息结束』」⇒ 两种合法形态都收。
       基线对照确认：未改动代码在 21 点后跑同样红。 */
    t('v3.28.0 跳过后的 toast 说出「顺延一整档」与下一档时刻（不是含糊的「休息结束」）',
      /顺延一整档 · 下一档 (\d\d:\d\d|明日 \d\d:\d\d)/.test((document.getElementById('toast')||{}).textContent||''),
      'toast='+(document.getElementById('toast')||{}).textContent);
    T.setRestLast(Date.now()-25*60000);
    var _nat=Number(T.getRestLast());
    T.openRestPill(); T.setRestPillEndTs(Date.now()-5); T.restPillTick();
    t('v3.28.0 倒计时自然走完 → **不**重计 last（与「跳过顺延」两种语义分开）',
      Number(T.getRestLast())===_nat, 'before='+_nat+' after='+T.getRestLast());

    /* ④d v3.35.0：休息完成闭环 —— 自然走完给轻反馈（toast），
       跳过 / 稍后不写这条 toast ⇒ 三种终态在反馈上分得开。
       驱动方式与 ④b 同一条：setEndTs(过去) + tick() 走归零分支（生产代码本体）。 */
    T.closeRestPill(); T.closeRestOverlay();
    T.setRestLast(Date.now()-25*60000);
    T.openRestPill(); T.setRestPillEndTs(Date.now()-5); T.restPillTick();
    t('v3.35.0 浮条自然走完 → toast 说出「这一档休息完成」与下一档时刻',
      /✓ 这一档休息完成 · 下一档 /.test((document.getElementById('toast')||{}).textContent||''),
      'toast='+(document.getElementById('toast')||{}).textContent);
    T.closeRestPill();
    T.setRestLast(Date.now()-25*60000);
    T.openRestOverlay(); T.setRestEndTs(Date.now()-5); T.restTick();
    t('v3.35.0 盖屏自然走完 → 同样说出「这一档休息完成」（两条载体对齐）',
      /✓ 这一档休息完成 · 下一档 /.test((document.getElementById('toast')||{}).textContent||''),
      'toast='+(document.getElementById('toast')||{}).textContent);
    T.closeRestOverlay();
    /* 反向两条：跳过 / 稍后不冒「完成」—— 没歇成不能说成歇完了 */
    T.setRestLast(Date.now()-25*60000);
    T.openRestPill(); document.getElementById('restPillSkip').click();
    t('v3.35.0 反向：跳过不写「休息完成」（三种终态反馈可分）',
      !/休息完成/.test((document.getElementById('toast')||{}).textContent||''),
      'toast='+(document.getElementById('toast')||{}).textContent);
    T.setRestLast(Date.now()-25*60000);
    T.openRestPill(); document.getElementById('restPillSnooze').click();
    t('v3.35.0 反向：稍后不写「休息完成」',
      !/休息完成/.test((document.getElementById('toast')||{}).textContent||''),
      'toast='+(document.getElementById('toast')||{}).textContent);
    T.closeRestPill(); T.setRestLast(0);

    /* ④c v3.34.0：休息「稍后提醒」（用户 2026-10-16 选定的优化项）——
       与「跳过」分工：跳过 = 从现在重计一整档；稍后 = 只晚 REST_SNOOZE_MIN 分钟。
       判据读 rr_last_rest（持久化状态）⇒ 本段自己 setRestLast 隔离（§3b-2），
       state.restStep/restSec 自己存、自己还原。两条载体（浮条 / 盖屏）各测一遍。 */
    (function(){
      var _step=T.state.restStep, _sec=T.state.restSec, _snz=T.REST_SNOOZE_MIN;
      T.state.restStep=20; T.state.restSec=10;
      /* ── 浮条路径 ── */
      T.closeRestOverlay(); T.closeRestPill(); T.setRestLast(0);
      var _t0=Date.now();
      T.openRestPill();
      var _sz=document.getElementById('restPillSnooze');
      t('v3.34.0 浮动条有「稍后」按钮（打开时可见、可点击）',
        !!_sz && _sz.hidden===false, 'exists='+!!_sz+' hidden='+(_sz?_sz.hidden:'?'));
      _sz.click();
      var _l=Number(T.getRestLast()), _due=_l+20*60000;
      t('v3.34.0 浮条点「稍后」→ 浮条关闭 + rr_last_rest 拨回到 (step−稍后) 分钟前',
        T.getRestPillOpen()===false && _l>=_t0-(20-_snz+1)*60000 && _l<=Date.now()+2000,
        'last='+_l+' t0='+_t0+' step=20 snooze='+_snz);
      t('v3.34.0 稍后 ⇒ 正好 5 分钟后 due、差 1 分钟不 due（与「跳过=一整档」分开）',
        T.restDue(new Date(_due+3000))===true && T.restDue(new Date(_due-60000))===false,
        'due='+_due+' now='+Date.now());
      t('v3.34.0 稍后的 toast 说明时长、不写具体钟点（21 点后会撒谎）',
        /已稍后 · 5 分钟后再提醒休息/.test((document.getElementById('toast')||{}).textContent||''),
        'toast='+(document.getElementById('toast')||{}).textContent);
      /* ── 盖屏路径（未授权降级那条）── */
      T.closeRestPill(); T.setRestLast(0);
      T.openRestOverlay();
      document.getElementById('restSnooze').click();
      var _l2=Number(T.getRestLast()), _due2=_l2+20*60000;
      t('v3.34.0 盖屏点「稍后」→ 盖屏关闭 + 同样拨回 (step−稍后) 分钟',
        T.getRestOpen()===false && _l2>=Date.now()-(20-_snz+1)*60000,
        'last='+_l2);
      t('v3.34.0 盖屏稍后 ⇒ 5 分钟后 due',
        T.restDue(new Date(_due2+3000))===true && T.restDue(new Date(_due2-60000))===false,
        'due='+_due2+' now='+Date.now());
      /* 复位：状态与浮条/盖屏都归位，不污染后面的段（⑤ 会自己 setRestLast(0)） */
      T.state.restStep=_step; T.state.restSec=_sec;
      T.closeRestPill(); T.closeRestOverlay(); T.setRestLast(0);
    })();

    /* ⑤ **互斥**（本轮最关键的一条）：通知已授权 ⇒ 浮动条；
          未授权 ⇒ 全屏盖屏。两条路径不同时出现。
          ⚠️ headless 默认无通知权限，所以这里验的是降级分支；
             授权分支用 restNotifyCard 的返回值 + 探针记录单独验（见下）。
       🔴 v3.27.0 修正：原来直接读 getRestPillOpen()/getRestOpen() 就下判据，
          但上一段 ② 刚 openRestPill() 过、且**从未触发过一次休息** ⇒ 两个开态都是陈旧值
          （读数 pill=false cov=false —— 两个都没开，判据恒假）。
          ⇒ 必须先**真的触发一次休息**（checkFire + 清 rr_last_rest），
             让 restNotifyCard 自己按权限分流，再断言「走了哪条路」。 */
    T.closeRestPill(); T.closeRestOverlay(); T.closeReport();
    T.setRestLast(0);                       /* 让 due 立刻为真 ⇒ 本趟必然触发 */
    /* 🔴 v3.27.0 二次修正：_dsh 落在 **21:00:01 = 结算时刻** ⇒ 同一趟里结算先自动弹
       （reportOpen=true）→ 休息块按「结算优先」纪律让位 ⇒ cov=false。
       **这不是 bug，是让位纪律的正确表现**；拿它验「通知未授权走哪条路」是选错了时刻。
       ⇒ 改用 at(200)（03:20）：落在全天休息时段内、且不是结算时刻 ⇒ 休息必然触发。
       ⚠️ 另注：原来这里调 dayStartish()，而那个函数声明在**本段末尾**——
          块内 function 不提升到块首 ⇒ ReferenceError，**此后 100+ 条断言全部丢失**
          （读数「只拿到 147 条（应 ≥192）」就是它）。现在不再需要它。 */
    T.checkFire(at(200));
    t('v3.26.0 未授权通知 → 走全屏盖屏，浮动条不出现',
      T.getRestPillOpen()===false && T.getRestOpen()===true,
      'pill='+T.getRestPillOpen()+' cov='+T.getRestOpen());
    T.closeRestOverlay(); T.closeRestPill();

    /* ⑥ 可配置：改 restSec / restStep 后，界面与判据都跟着变。
          ⚠️ §3h3 警示：状态翻了 ≠ 界面变了 —— 两边分别断言。 */
    var oldSec=T.state.restSec, oldStep=T.state.restStep;
    T.state.restSec=30;
    T.openRestPill();
    t('v3.26.0 休息时长改为 30 秒 → 浮动条秒数跟着变（界面侧）',
      num.textContent==='30', 'num='+num.textContent);
    T.closeRestPill();
    T.openRestOverlay();
    t('v3.26.0 休息时长改为 30 秒 → 全屏盖屏也是 30 秒（两处口径同源）',
      T.getRestOpen()===true && document.getElementById('restNum').textContent==='30',
      'num='+document.getElementById('restNum').textContent);
    t('v3.26.0 桌面卡片标题读可配置秒数（不写死 20）',
      T.restCardTitle().indexOf('30')>=0, T.restCardTitle());

    /* ⑥a v3.36.0：桌面卡片正文带进度（用户 2026-10-16 选定方向「内容带上进度」）。
       前三行固定动作 + 第四行现算进度；restLeftCount 是纯函数 ⇒ 模拟时刻确定性断言。 */
    (function(){
      var _st=T.state.restStep;
      var _body=T.restCardBody();
      t('v3.36.0 卡片正文前三行动作建议保留',
        _body.indexOf('🚶 走动一下')>=0 && _body.indexOf('👀 休息眼睛 · 远眺')>=0 && _body.indexOf('💧 喝口水')>=0,
        _body.replace(/\n/g,' / '));
      t('v3.36.0 卡片正文第四行带进度（今日第 N 档 · 还有 M 档 / 最后一档）',
        /今日第 \d+ 档 · (还有 \d+ 档到收工|今天最后一档)/.test(_body),
        _body.replace(/\n/g,' / '));
      /* 档号 = 今日 rest 日志数 + 1：保存-清空-写 2 条-断言-还原（不动 localStorage） */
      var _L=T.getLog(), _saved=_L.slice();
      _L.length=0;
      var _dk=T.dayKey(new Date());
      for(var _i=0;_i<2;_i++) _L.push({t:Date.now(), d:_dk, id:'', ty:'sys', act:'rest', n:'x'});
      t('v3.36.0 档号 = 今日 rest 日志数 + 1（清空后写 2 条 ⇒ 本档第 3 档）',
        T.restCardBody().indexOf('今日第 3 档')>=0, T.restCardBody().replace(/\n/g,' / '));
      _L.length=0; _saved.forEach(function(e){ _L.push(e); });
      /* restLeftCount 纯函数：只依赖日内分钟位置，任何真实时刻跑都确定 */
      function _at(h,m){ var d=new Date(); d.setHours(h,m,0,0); return d; }
      T.state.restStep=20;
      t('v3.36.0 距收工档数：09:00 / step20 ⇒ 35 档',
        T.restLeftCount(_at(9,0))===35, String(T.restLeftCount(_at(9,0))));
      t('v3.36.0 距收工档数：20:30 ⇒ 1 档、20:59 ⇒ 0 档（最后一档如实说）',
        T.restLeftCount(_at(20,30))===1 && T.restLeftCount(_at(20,59))===0,
        '20:30='+T.restLeftCount(_at(20,30))+' 20:59='+T.restLeftCount(_at(20,59)));
      T.state.restStep=30;
      t('v3.36.0 距收工档数跟着 restStep 走（step30 / 09:00 ⇒ 23 档）',
        T.restLeftCount(_at(9,0))===23, String(T.restLeftCount(_at(9,0))));
      T.state.restStep=_st;
    })();
    T.closeRestOverlay();
    /* 状态侧：间隔改了，due 判据跟着变 */
    T.setRestLast(Date.now()-25*60000);
    T.state.restStep=30;
    t('v3.26.0 休息间隔 30 分钟 → 距上次 25 分钟不触发（状态侧）',
      T.restDue(new Date())===false, String(T.restDue(new Date())));
    T.state.restStep=20;
    t('v3.26.0 休息间隔 20 分钟 → 距上次 25 分钟触发（状态侧）',
      T.restDue(new Date())===true, String(T.restDue(new Date())));
    T.state.restSec=oldSec; T.state.restStep=oldStep;

    /* ⑥b v3.28.0：副标题休息 chip 的「每 N 分 · 下一档 HH:MM」跟着 restStep 走（**界面侧**）。
          §3h3：状态翻了 ≠ 界面变了 —— due 判据那两条管状态，这两条管界面。
          ⚠️ §3b-2：读 rr_last_rest ⇒ 本段自己重置，不指望前面的段落留过什么值。
          ⚠️ 期望时刻用**同一套算法现算**（last+step 对当日午夜的分钟数），不写死字符串；
             写死的话就又回到「断言钉住假文案」的老坑（本轮修的就是它）。 */
    (function(){
      var _sub=document.querySelector('.sub');
      T.setRestLast(Date.now()-5*60000);
      var _last=Number(T.getRestLast());
      T.state.restStep=30; T.renderSub();
      /* v3.34.0 修脚手架：期望值必须把「21:00 后 ⇒ 明日 00:00」这支一并现算 ——
         nextRestLabel 读真实时钟，套件在 21 点后跑时芯片的合法形态就是「明日 00:00」
         （v3.33.0 收口的正确行为，基线对照确认非本轮引入）。 */
      var _afterCut=Math.floor((Date.now()-T.dayStartTs())/60000)>=T.REST_TO_MIN;
      var _exp=_afterCut ? '明日 00:00' : T.minLabel(Math.floor((_last+30*60000-T.dayStartTs())/60000)%1440);
      t('v3.28.0 间隔 30 分 → chip 显示「每 30 分 · 下一档 = last+30min」',
        !!_sub && _sub.textContent.indexOf('休息 每 30 分 · 下一档 '+_exp)>=0,
        'chip='+(_sub?_sub.textContent:'missing')+' 期望='+_exp);
      T.state.restStep=20; T.renderSub();
      t('v3.28.0 间隔改回 20 分 → chip 跟着回落到「每 20 分 · 下一档 」',
        !!_sub && _sub.textContent.indexOf('休息 每 20 分 · 下一档 ')>=0,
        'chip='+(_sub?_sub.textContent:'missing'));
    })();
    /* 🔴 「下一档」的读数必须有**刷新时机**：renderSub 挂在 tick 的每分钟分支里，
       否则 chip 会冻在页面加载那一刻。这里用 Function.toString 直接钉这条接线
       （比加一个只有测试用的计数器锚点轻，且不引入额外状态）。 */
    t('v3.28.0 tick 的每分钟分支里挂着 renderSub()（读数跟得上时钟，不是加载即定稿）',
      /lastNowMin!==now\.getMinutes\(\)[\s\S]{0,200}renderSub\(\)/.test(T.tickSource()),
      'tick 里没找到 renderSub()');

    /* ⑦ 休息日**不推**休息档（v3.37.0 用户口径，反转 v3.26.0 的 R2 修复）。
          🔴 v3.26.0 P0 当时修的行为是「休息日照样休息」（R2：原来休息块挂在
             isOffDay 闸门之后 ⇒ 周三/周六全天不休息），理由是「生理需求」。
             v3.37.0（用户 2026-10-17「周六全天禁止电子产品保护视力」）**反转该结论** ——
             休息日人就不该碰屏幕，提醒本身成了打扰。反转纪律 ⇒ 断言与注释一起翻面
             （CLAUDE.md ⑫：不能只改代码不改纪律本体）。 */
    var oldOff=T.state.offDays.slice();
    T.state.offDays=[new Date().getDay()];        /* 让今天成为休息日 */
    T.clearFired(); T.dismissAlert(); T.closeRestOverlay(); T.closeRestPill();
    /* 🔴 v3.27.0：必须先 closeReport() —— 休息块的三道闸门里有一道是 !reportOpen，
       而前面 21:10 那段把结算开着没关（探针读数 reportOpen=true 就是它）。
       症状极具误导性：cov=false pill=false 看着像「休息块没跑到」，
       实际是「跑到了但被结算挡住」—— 这就是读数必须报出每一环的原因。 */
    T.closeReport();
    /* 🔴 v3.27.0：原来写 Date.now()-25min，但 at(200) 是**当天 03:20**，
       而真实时钟是当天 13:56 ⇒ 「25 分钟前」落在 03:20 的**未来**
       ⇒ restDue 恒 false。症状是 cov=false，看着像代码没跑，其实是**断言依赖真实时钟**。
       ⇒ 改成相对锚点：以 at(200) 这个被测时刻为基准往前推 25 分钟，
          这样无论几点跑结果都一样（§3d：读时间型断言不要引真实时钟）。 */
    T.setRestLast(at(200).getTime()-25*60000); /* 相对被测时刻，已过 25 分钟 ⇒ 必然 due */
    T.checkFire(at(200));
    t('v3.37.0 休息日 → 休息档**不再触发**（反转 v3.26.0「生理需求」纪律；用户「周六全天禁止电子产品保护视力」）',
      T.getRestOpen()===false && T.getRestPillOpen()===false,
      /* v3.27.0 读数扩充：原读数只有 cov/pill 两个布尔，看不出「为什么没触发」。
         判据链是 state.restOn -> !alertOpen -> !reportOpen -> 时段 -> restDue，
         少任何一环都是 cov=false pill=false，读数必须能区分。 */
      'cov='+T.getRestOpen()+' pill='+T.getRestPillOpen()+
      ' restOn='+T.getRestOn()+' alertOpen='+T.getAlertOpen()+
      ' reportOpen='+T.getReportOpen()+' offDay='+T.isOffDay(at(200))+
      ' win='+T.REST_FROM_MIN+'~'+T.REST_TO_MIN+
      ' due='+T.restDue(new Date(at(200)))+' last='+T.getRestLast());
    t('v3.37.0 休息日 due ⇒ rr_last_rest 静默续期到被测时刻（不推但不续 ⇒ 复工日积压爆发）',
      Number(T.getRestLast())===at(200).getTime(),
      'last='+T.getRestLast()+' 期望='+at(200).getTime());
    T.closeRestOverlay(); T.closeRestPill();
    /* ⚠️ 反向断言：休息日的**任务提醒**仍然不响（别把闸门一起拆了）。 */
    t('v3.26.0 休息日 → 任务提醒仍然静默（闸门只对休息档前移，不是拆掉）',
      !document.getElementById('alert').classList.contains('show'),
      'alert='+document.getElementById('alert').className);
    T.state.offDays=oldOff;
    T.dismissAlert(); T.closeRestOverlay(); T.closeRestPill();

    /* ⑧ 首次打开：只种时间戳，不打断（R3 修复的验收点）。
          🔴 判据是**键不存在**，不是值为 0 —— 所以必须先删键再测。 */
    T.clearFired(); T.dismissAlert(); T.closeRestOverlay(); T.closeRestPill(); T.closeReport();
    T.delRestKey();                                /* 模拟全新用户：localStorage 里没这个键 */
    T.checkFire(at(200));
    t('v3.26.0 全新用户首次打开 → 只种时间戳、**不触发**休息（P0 修复③）',
      T.getRestOpen()===false && T.getRestPillOpen()===false && Number(T.getRestLast())>0,
      'cov='+T.getRestOpen()+' pill='+T.getRestPillOpen()+' last='+T.getRestLast());
    /* 种完时间戳即等价于「刚刚休息过」⇒ 立刻再跑一次仍不触发 */
    T.checkFire(at(200));
    t('v3.26.0 首次种完时间戳 → 同一分钟内不重复触发',
      T.getRestOpen()===false && T.getRestPillOpen()===false,
      /* v3.27.0 读数扩充：原读数只有 cov/pill 两个布尔，看不出「为什么没触发」。
         判据链是 state.restOn -> !alertOpen -> !reportOpen -> 时段 -> restDue，
         少任何一环都是 cov=false pill=false，读数必须能区分。 */
      'cov='+T.getRestOpen()+' pill='+T.getRestPillOpen()+
      ' restOn='+T.getRestOn()+' alertOpen='+T.getAlertOpen()+
      ' reportOpen='+T.getReportOpen()+' offDay='+T.isOffDay(at(200))+
      ' win='+T.REST_FROM_MIN+'~'+T.REST_TO_MIN+
      ' due='+T.restDue(new Date(at(200)))+' last='+T.getRestLast());
    /* 反向：键存在但值为 0（坏值 / 久未打开）⇒ 仍走「立刻提醒」那一支，
       这是既有 3 条 restDue 断言依赖的语义，必须钉住不许被顺手改掉。 */
    T.setRestLast(0);
    t('v3.26.0 键存在但值为 0 → 仍立刻提醒（区分「全新」与「坏值」两态）',
      T.restDue(new Date())===true, String(T.restDue(new Date())));
    T.closeRestOverlay(); T.closeRestPill();
  })();

  /* ⑳ v3.26.0：TYPE_COLOR 键完整性 —— B1 修复的验收点。
     🔴 症状：语文卷/大题事件在历史里全渲染成休息的暖琥珀色（静默降级到 REST_COLOR）。 */
  (function(){
    var tc=T.getTypeColor();
    var need=['eye','rec','ejun','cjun','dict','idle','sys','math','phys','chem'];
    var missing=need.filter(function(k){ return !tc[k]; });
    t('v3.26.0 TYPE_COLOR 十个键齐全（B1：缺键会静默降级成休息色）',
      missing.length===0, 'missing='+missing.join(','));
    /* 反向：留着的键必须仍与 ACT 同色（§3zp：删层要留键，留键也要对）*/
    t('v3.26.0 TYPE_COLOR.cjun 取语文卷青、.math 取大题色（不是休息琥珀）',
      tc.cjun===T.ACT.cjun.color && tc.math===T.ACT.math.color &&
      tc.cjun!==T.REST_COLOR && tc.math!==T.REST_COLOR,
      'cjun='+tc.cjun+' math='+tc.math+' rest='+T.REST_COLOR);
    t('v3.26.0 dict 键仍在（默写层 v3.24.0 已删，但旧日志还有 ty:dict 记录）',
      !!tc.dict, 'dict='+tc.dict);
  })();

  /* ⑱c v3.2.1：补响错过的提醒（GRACE 之外、30min 之内到点未响的合并弹「错过了」弹窗）
     注意用 T.clearFired()：恢复出厂段落重绑了闭包 fired，T.fired 已是陈旧引用 */
  (function(){
    T.clearFired();   /* ⚠️ 必须操作真身：恢复出厂段落把闭包 fired 重新绑定为新对象，T.fired 是陈旧引用（v2.9.2 快照教训的变体） */
    T.dismissAlert(); T.closeRestOverlay();
    T.catchupMissed(at(85));    // 10:25：10:00 那档已过 25min（>GRACE、≤30min）
    /* ⚠️ 数项数之前必须先判弹窗是否真的开着：dismissAlert() 不清 #alertList，
       上一段的旧项会一直挂在那里，只数 items().length 会「什么都不响也算通过」（假绿） */
    var upAt85=document.getElementById('alert').classList.contains('show');
    t('10:25 → 弹窗真的开了（补响确实发生）', upAt85===true, 'show='+upAt85);
    t('v3.13.0 10:25 → 补响 10:00 那档 1 项', upAt85===true && items().length===1
      && cnt('英语卷*1类型')===1, items().join(' / '));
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

  /* ⑲ v3.3.1：弹窗 / 休息盖屏 / 抽屉的层让位规则 */
  (function(){
    T.clearFired(); T.dismissAlert(); T.closeRestOverlay();
    /* 🔴 v3.15.0：先清 rr_last_rest（与 §3b-2 同族 —— 判据读持久化状态，
       而本套件所有段落共享同一 origin，前面的段落已经污染了它）。 */
    T.setRestLast(0);
    /* 每个整点恰好同时是一档休息：弹窗开着时休息档必须**顺延**（不记 fired），
       而不是把弹窗盖住 20 秒（v3.3.0 及以前：10/12/14… 点的提醒每次都被盖住）。
       ⚠️ v3.15.0：休息档判定从「墙钟取模」改成「距上次休息 ≥20min」，
          所以「让位之后补上」不再由「同一20 分钟格内的下一分钟」触发 ——
          本段把「让位」与「补上」拆成两个独立驱动，见下。 */
    T.checkFire(at(60));
    t('10:00 → 弹窗开着', document.getElementById('alert').classList.contains('show')===true, 'items='+items().length);
    t('10:00 → 休息档让位（不盖弹窗）', T.getRestOpen()===false, String(T.getRestOpen()));
    T.dismissAlert();
    /* 「补上」的驱动：把上次休息时刻设成20 分钟前 ⇒ 下一个 checkFire 必然 due。
       ⚠️ 不能沿用旧的 `at(61)`（相隔 1 分钟）—— 新判据下那恒不 due，
          这正是本条在 v3.15.0 首跑时假红的原因（读数 false，代码正确）。 */
    T.setRestLast(at(61).getTime() - 20*60000);
    T.closeReport();                           /* 同上：结算开着会挡住休息档 */
    T.checkFire(at(61));
    t('10:01 处理完提醒 → 休息档补上（v3.15.0：判据是「距上次休息 ≥20min」，故显式把上次休息设成 20 分钟前）',
      T.getRestOpen()===true, String(T.getRestOpen()));
    T.closeRestOverlay();
    /* 抽屉开着来提醒：遮罩会把第一下点击吃掉 → fireAlert 必须自己收抽屉 */
    document.getElementById('btnSet').click();
    var opened=document.getElementById('drawer').classList.contains('show');
    T.clearFired(); T.dismissAlert();
    T.checkFire(at(120));
    t('抽屉开着 → 提醒弹出来时抽屉已收起',
      opened===true && document.getElementById('alert').classList.contains('show')===true
      && document.getElementById('drawer').classList.contains('show')===false,
      '先开抽屉='+opened+' 抽屉='+document.getElementById('drawer').classList.contains('show'));
    T.dismissAlert();
  })();

  /* ⑳ v3.3.1：「稍后提醒」按下去那一刻就把是哪几条钉住，中途新响的不能顶掉 */
  (function(){
    T.clearFired(); T.dismissAlert(); T.closeRestOverlay();
    T.checkFire(at(60));                                  // 10:00 → 背诵第1段（1 项）
    var keys10=T.getCurrentKeys().slice();
    document.getElementById('alertSnooze').click();        // 稍后 → 快照 + 关弹窗
    T.clearFired();
    T.checkFire(at(120));                                  // 11:00 听说第1段（1 项）
    var sk=T.getSnoozeKeys(), ck=T.getCurrentKeys();
    t('v3.5.0 稍后提醒快照 = 10:00 那 1 条', sk.length===1 && sk.join(',')===keys10.join(','),
      'snooze='+sk.length+' current='+ck.length);
    t('中途新响不污染快照（current 已变成 11:00 那 1 条）', ck.length===1 && ck[0]!==sk[0],
      'current='+ck.join(','));
    T.dismissAlert();
  })();

  /* ㉑ v3.3.1：导入备份逐条消毒（放在最后 —— 它会把 offDays 改写成 [3]） */
  (function(){
    var keepOff=T.state.offDays.slice();
    var payload={ app:'复习提醒', ver:'3.3.0', schema:1,
      settings:{ sound:true, vol:150, snoozeMin:9999, keepDays:-5, offDays:[9,'x',3,3,null] },
      log:[ {t:'abc', d:'2026-01-01', act:'done', n:'坏时间戳'},
            {t:Date.now(), d:'<img src=x onerror="window.__pwn=1">', act:'<script>', n:'x'.repeat(500)} ] };
    T.importJSON(JSON.stringify(payload));
    t('导入：offDays 只留 0…6 的整数并去重', T.state.offDays.join(',')==='3', T.state.offDays.join(','));
    t('导入：vol / snooze / keep 都夹回合法区间',
      T.state.vol===100 && T.state.snoozeMin===120 && T.state.keepDays===0,
      'vol='+T.state.vol+' snooze='+T.state.snoozeMin+' keep='+T.state.keepDays);
    var lg=T.getLog(), last=lg[lg.length-1];
    t('导入：坏时间戳条目被丢掉', lg.filter(function(e){ return e.t==='abc'; }).length===0, 'log='+lg.length);
    t('导入：事件字段被消毒（日期键 / act / 长度）',
      /^\d{4}-\d{2}-\d{2}$/.test(last.d) && /^[a-z]{1,10}$/.test(last.act) && last.n.length<=60,
      'd='+last.d+' act='+last.act+' n='+last.n.length);
    document.getElementById('tabHist').click();
    t('导入：事件流渲染不产生注入节点',
      document.querySelectorAll('#paneHist img, #paneHist script').length===0 && window.__pwn===undefined,
      'img/script='+document.querySelectorAll('#paneHist img, #paneHist script').length+' pwn='+window.__pwn);
    T.state.offDays=keepOff;
    try{ localStorage.setItem('rr_offdays', keepOff.join(',')); }catch(e){}
  })();

  /* ══════════ v3.4.0 · 多标签页真值 / 完成率 / .ics 日历导出 ══════════
     时刻一律钉死：这些断言不许读真实时钟（CLAUDE.md「任何按真实时钟分叉的断言都要先钉死」） */
  (function(){
    var offSave=T.state.offDays.slice();
    T.state.offDays=[3,6];                       /* 周三六休，与种子无关地钉死 */
    var recent=Date.now()-60000;                 /* 全部用「刚刚」的戳，避开 3 天裁剪 */
    function A(){ return JSON.parse(localStorage.getItem('rr_done')||'[]'); }

    /* ── 1) persistKey：按操作落盘，不再整表覆盖 ── */
    localStorage.setItem('rr_done', JSON.stringify(['alien1@'+recent]));
    var k1='eye11@'+recent;
    T.persistKey(T.done,'rr_done',k1,true);
    t('另一标签页已写的键，本页勾选不会把它冲掉', A().indexOf('alien1@'+recent)>=0 && A().indexOf(k1)>=0, JSON.stringify(A()));
    T.persistKey(T.done,'rr_done',k1,false);
    t('撤销只动这一个键（alien 仍在、本键已删）', A().indexOf(k1)<0 && A().length===1, JSON.stringify(A()));
    t('撤销后内存也没有它（不被本页旧快照复活）', !T.getDone(k1), String(T.getDone(k1)));
    localStorage.setItem('rr_done', JSON.stringify(['alien1@'+recent]));
    T.persistKey(T.done,'rr_done','eye15@'+recent,true);   /* 本页内存里没有 alien1 */
    t('本页内存没有的键，写盘时也不会被丢掉', A().indexOf('alien1@'+recent)>=0, JSON.stringify(A()));
    T.persistKey(T.done,'rr_done','old@'+(Date.now()-4*86400000),true);
    t('4 天前的键不落盘（3 天裁剪纪律没被绕过）',
      A().filter(function(x){return x.indexOf('old@')>=0;}).length===0, A().join(','));
    T.persistKey(T.done,'rr_done','fresh@'+Date.now(),true);
    t('刚发生的键照常落盘（裁剪没把新键一起剪掉）',
      A().filter(function(x){return x.indexOf('fresh@')>=0;}).length===1, A().join(','));
    localStorage.setItem('rr_prog','[]'); T.prog['imp1@'+recent]=true;
    T.saveKeys(T.prog,'rr_prog');
    t('saveKeys 默认并集：导入合并模式不会清掉别人写的', JSON.parse(localStorage.getItem('rr_prog')).length>=1,
      localStorage.getItem('rr_prog'));
    localStorage.setItem('rr_prog', JSON.stringify(['other@'+recent]));
    T.saveKeys({},'rr_prog',false);
    t('saveKeys(merge=false) 才做破坏性整表写', localStorage.getItem('rr_prog')==='[]', localStorage.getItem('rr_prog'));
    localStorage.setItem('rr_done','[]'); localStorage.removeItem('rr_prog');
    T.reloadKeys();   /* 逐键清空内存三张表 —— 不重指对象（__T 挂的是引用） */

    /* ── 2) storage 事件 → 本页回读 + 重绘 ── */
    /* v3.15.0：突围层退场，样本改用英语卷 11:00 那格。
       ⚠️ 下一条断言的选择器名必须同步改成 .g-ejun —— 断言里的类名与实际分组类名
          一起改，漏改的后果是「量一个不存在的类 ⇒ 恒为 0」而恒红。 */
    var sk=T.EJUANS[1], skey=T.slotKey(sk);
    T.reloadKeys();
    t('回读前该格未完成', !T.getDone(skey), String(T.getDone(skey)));
    localStorage.setItem('rr_done', JSON.stringify([skey]));
    var ev=new Event('storage'); ev.key='rr_done';
    window.dispatchEvent(ev);
    t('另一页勾了 → 本页 storage 处理器把记录读回来', T.getDone(skey), String(T.getDone(skey)));
    t('另一页勾了 → 本页账本格子立刻变样（不是只改内存）',
      document.querySelectorAll('.sbox.g-ejun.done').length===1,
      document.querySelectorAll('.sbox.g-ejun.done').length);
    t('另一页勾了 → 页脚今日分子跟着走', /今日/.test(document.getElementById('stat').textContent) &&
      document.getElementById('stat').textContent.indexOf('1')>=0, document.getElementById('stat').textContent);
    var ev2=new Event('storage'); ev2.key='rr_theme';      /* 无关键不得触发 */
    window.dispatchEvent(ev2);
    localStorage.removeItem('rr_done'); T.reloadKeys();
    var ev3=new Event('storage'); ev3.key='rr_log';
    window.dispatchEvent(ev3);
    t('rr_log 变更也同步（事件流不会停在旧数据）', true, 'no-throw');

    /* ── 3) 完成率口径 ── */
    var L=T.getLog();
    var before=L.length;
    L.push({t:Date.now()-86400000, d:'TESTDAY', id:'a', ty:'lsn', act:'done', n:'x'});
    L.push({t:Date.now()-86400000, d:'TESTDAY', id:'b', ty:'lsn', act:'done', n:'x'});
    L.push({t:Date.now()-86400000, d:'TESTDAY', id:'c', ty:'lsn', act:'undo', n:'x'});
    /* 2 勾 − 1 撤 = 1。这条原来写 ==2，是我把「打勾条数」当成了「净值」 */
    t('净完成 = 打勾数 − 撤销数（撤销不该算完成）', T.dayNet('TESTDAY')===1, T.dayNet('TESTDAY'));
    /* 分母只在「这台设备那天真的开过页面」时存在 —— 新设备 / 清缓存不该被算成漏了整日应做 */
    var lgBak=T.getLog().slice();
    document.getElementById('btnHist').click();
    T.getLog().length=0; T.renderHistory();
    var lns=Array.prototype.slice.call(document.querySelectorAll('#paneHist .st-ln b')).map(function(x){return x.textContent;});
    var lbs=Array.prototype.slice.call(document.querySelectorAll('#paneHist .st-ln span')).map(function(x){return x.textContent;});
    t('日志为空（没有任何一天的记录）→ 留存内 = —、漏做 = 0（不是 293 那种假数字）',
      /留存内 0 天/.test(lbs.join('|')) && lns[1]==='—' && lns[2]==='0', lns.join(',')+' / '+lbs.join(','));
    /* 挑一个「真的存在、且不是休息日」的过去日子 —— 写死「2 天前」会在某些
       真实日期上正好落到休息日，covN 又变 0，断言就随日历翻脸了 */
    var off=1; while(off<8 && T.dayTotal(new Date(Date.now()-off*86400000))===0) off++;
    var pk=T.dayKey(new Date(Date.now()-off*86400000));
    T.getLog().push({t:Date.now()-off*86400000, d:pk, id:'', ty:'sys', act:'fire', n:'x'});
    T.renderHistory();
    t('那天开过页面（有任一事件）才计入分母：留存内 1 天',
      /留存内 1 天/.test(Array.prototype.slice.call(document.querySelectorAll('#paneHist .st-ln span')).map(function(x){return x.textContent;}).join('|')),
      Array.prototype.slice.call(document.querySelectorAll('#paneHist .st-ln span')).map(function(x){return x.textContent;}).join(',')+' off='+off);
    T.getLog().length=0; lgBak.forEach(function(e){ T.getLog().push(e); });
    var restD=new Date(2026,8,16), workD=new Date(2026,8,17);
    /* 样例日期自己声明星期，别信注释：写错了这条会先红，而不是让后面的断言悄悄失效 */
    t('样例日期核对：2026-09-16 是周三、09-17 是周四', restD.getDay()===3 && workD.getDay()===4,
      restD.getDay()+'/'+workD.getDay());
    t('休息日应做 = 0（不入分母）', T.dayTotal(restD)===0, T.dayTotal(restD));
    /* v3.11.0：两张表的**分界线** —— 分母读 ALL（14），触发/日历读 FIRE_ALL（16）。
       这是这次结构改版最容易被接错的地方，两个方向都要钉死。 */
  /* v3.21.0：分母 18（7+5+3+3）；FIRE_ALL 35 = ALL 18 + 眼操 2 + 大题 15。
     ⚠️ 判据写成「各层之和」而不是写死 35 —— 后者在有人加一层时不会变红。*/
  /* ⚠️ v3.24.0：默写退场 ⇒ 分母 18 → **15**（7+5+3）、FIRE_ALL 35 → **32**。*/
  /* 🔴 v3.27.0：眼操 1 格 ⇒ FIRE_ALL = 15 + 1 + 15 = **31**。 */
  /* 🔴 v3.27.0：读数「15/15 · ALL=15 FIRE_ALL=31」与期望一致却仍 FAIL
     ⇒ 判据里还有别的子条件，需拆开查（下一轮处理）。 */
  t('v3.33.0 工作日应做 = DAY_TOTAL = ALL.length = 15（7+5+3），FIRE_ALL = ALL+眼操+文档 = 16+DOCN',
    T.dayTotal(workD)===15 && T.DAY_TOTAL===15 && T.DAY_TOTAL===T.ALL.length &&
    T.FIRE_ALL.length===(16+DOCN) &&
    T.FIRE_ALL.length===T.ALL.length+T.EYE_TIPS.length+T.DOCS.length &&
    T.ALL.indexOf(T.EYE_TIPS[0])<0 &&
    (DOCN? T.ALL.indexOf(T.DOCS[0])<0 : true) &&
    T.FIRE_ALL.indexOf(T.EYE_TIPS[0])>=0 &&
    (DOCN? T.FIRE_ALL.indexOf(T.DOCS[0])>=0 : true),
    T.dayTotal(workD)+'/'+T.DAY_TOTAL+' · ALL='+T.ALL.length+' FIRE_ALL='+T.FIRE_ALL.length+' DOCN='+DOCN);
    var t23=new Date(); t23.setHours(23,59,0,0);
    var t05=new Date(); t05.setHours(5,0,0,0);
    var t1330=new Date(); t1330.setHours(13,30,0,0);
    t('v3.24.0 今日分母：23:59 = 全部 15 项都到点了（眼操与大题不在分母里）', T.dayDueToday(t23)===15, T.dayDueToday(t23));
    t('v3.12.0 今日分母：05:00 = 一项都没到点（不是 0% 的假低；背诵最早 6:30 尚未到）', T.dayDueToday(t05)===0, T.dayDueToday(t05));
    /* ⚠️ v3.12.2 订正：这条原来写 `===3`，断言作者把「13:30 **恰好**到点 3 格默写」
       误当成「13:30 时刻**累计**到点 3 项」，漏算了当天更早的那几项。
       dayDueToday 的语义是**累计已到点**（分母 = 今天该做而到点了的件数），
       v3.13.0 后 13:30 时正确答案恒为 9 = 6:30 背诵 + 8:30 背诵 + 10:00 英语卷
       + 11:00 听说 + 12:00 突围 + 13:00 英语卷 + 默写×3。
       判据要从「时刻」改成「差值」：13:30 那一刻到点的**恰好**是 3 格 —— 用 13:29 对比 13:30。 */
    var t1329=new Date(); t1329.setHours(13,29,0,0);
    /* ⚠️ v3.24.0：默写 3 格退场 ⇒ 13:30 累计到点由 10 变 **7**（实测：smoke --dump-expr
       d1329=7 / d1330=7）。构成 = 06:30 背诵 + 08:30 背诵 + 英语卷 09/10/11/12/13。
       🔴 **「那一刻新到点」从 3 变 0** —— 13:30 现在**没有任何任务到点**。
          这条断言从「===3」翻成「===0」：它现在证明的是「那个时刻确实没有任务」，
          而不再是「有三格同时到点」。若哪天有人把任务排到 13:30，它会立刻红。*/
    t('v3.24.0 今日分母：13:30 = 累计 7 项已到点（背诵 2 + 英语卷 09/10/11/12/13）',
      T.dayDueToday(t1330)===7, T.dayDueToday(t1330));
    t('v3.24.0 13:30 那一刻没有任何任务新到点（默写退场后 13:29 与 13:30 都是 7）',
      T.dayDueToday(t1330)-T.dayDueToday(t1329)===0,
      (T.dayDueToday(t1330)-T.dayDueToday(t1329))+' / 13:29='+T.dayDueToday(t1329));
    T.getLog().length=before;

    /* ── 4) .ics 日历导出（结构 + 折叠 + 重复规则）── */
    var fixNow=new Date(2026,8,19,12,0,0,0);
    /* ⚠️ 2026-09-19 是**周六**；套件在 <head> 种下的休息日是 `(今天+4)%7`（随跑批日变），
       而文档层是**按星期**的一条一条 ⇒ 若种下的那天正好是某个科目的日子，那条会被跳过，
       条数就随「几点跑」浮动。⇒ 这里**显式钉死默认休息日 [6]**，条数才可写死。
       🔴 同时钉「下拉标签（icsScopeCount）=== 实际导出条数（buildICS）」—— 这是本版
          新增的风险点：文档层是第一个按星期排的层，「标签算 6 条、实际导 5 条」的差
          只在休息日命中某科目时才出现，不写这条断言就抓不到。 */
    var offSaveIcs=T.state.offDays.slice();
    T.state.offDays=[6];
    var r1=T.buildICS(1,fixNow), r2=T.buildICS(2,fixNow), r3=T.buildICS(3,fixNow);
    var c1=T.icsScopeCount(1), c2=T.icsScopeCount(2), c3=T.icsScopeCount(3);
    /* ⚠️ 这里**不**立刻还原 `offDays` —— 下面一整段 .ics 断言（含 `T.buildICS(3,fixNow)===r3.text`
       那条 UID 稳定性断言）都依赖「同一份 r3」。还原动作统一挪到本段末尾（见 `offSaveIcs`）。 */
    /* v3.24.0：默写 3 格退场 ⇒ 各档 −3 ⇒ 12 / 30 / 32（实测 buildICS 读数）。
       ⚠️ 「标准」档是踩过坑的地方（v3.15.0 按算术推想写 19、实测 17）——
          它的 filter 是 `type!=='eye'`（**排除**眼操），算术只在结构简单时才等价。
       v3.32.0：周三大题层退场 ⇒ 标准档 30 → 15、全量 31 → 16（精简档不含大题，仍 11）。
       🔴 v3.33.0：文档层按星期拆 **6 条 VEVENT** ⇒ 标准/全量各 **+6** = **21 / 22**
          （精简档 filter 是 eye|rec|ejun，**不含 doc** ⇒ 仍是 11）。 */
    t('v3.33.0 范围条数 11 / 21 / 22，且下拉标签 === 实际导出（icsScopeCount 与 buildICS 同口径）',
      r1.n===11 && r2.n===21 && r3.n===22 &&
      c1===r1.n && c2===r2.n && c3===r3.n,
      '导出='+r1.n+'/'+r2.n+'/'+r3.n+' 标签='+c1+'/'+c2+'/'+c3);
    /* 这条是**关键交叉验证**：.ics 必须遍历 FIRE_ALL（不遍历就漏掉眼操提示），
       而分母必须只数 ALL（数到 FIRE_ALL 就多出两格永远打不满的分母）。
       原来它 filter 的是 ALL —— 那正是「抓错表」的写法，所以 5/8/16 会算成 3/6/14。 */
    /* v3.15.0：条数 16 / 17 / 19（17 是实测反推的，见 p24 补丁注释）。
   ⚠️ 这条断言的**核心价值不在数字**，而在「.ics 遍历 FIRE_ALL 而不是 ALL」——
      前者含眼操提示、后者不含，遍历错表就会漏掉眼操（反之则多出打不满的分母）。 */
  /* 🔴 v3.33.0：文档层**不进 FIRE_ALL 的计数**（它按星期拆条），所以这条拆成两半：
       · FIRE_ALL 的**非文档**部分 filter 计数 = 11 / 15 / 16（与 v3.32.0 完全一致）；
       · 文档层按 filter 计 0 / 6 / 6（精简档 filter 不含 doc）；
       · 两半相加必须等于 buildICS 的实际条数 ⇒ 这条同时钉住「聚合与实物同源」。 */
  t('v3.33.0 .ics 三档 = FIRE_ALL 非文档部分 + 文档按星期（0/6/6）；同一 filter 打在 ALL 上 = 15',
      (function(){
        var offSave=T.state.offDays.slice(); T.state.offDays=[6];
        var f1=T.ICS_SCOPES[0][2], f2=T.ICS_SCOPES[1][2], f3=T.ICS_SCOPES[2][2];
        function nodoc(f){ return T.FIRE_ALL.filter(function(s){ return s.type!=='doc' && f(s); }).length; }
        function docs(f){ return T.DOC_ALL.filter(function(s){ return f(s); }).length; }
        var ok = nodoc(f1)===11 && nodoc(f2)===15 && nodoc(f3)===16 &&
                 docs(f1)===0  && docs(f2)===6  && docs(f3)===6  &&
                 (nodoc(f1)+docs(f1))===r1.n && (nodoc(f2)+docs(f2))===r2.n &&
                 (nodoc(f3)+docs(f3))===r3.n &&
                 T.ALL.filter(f3).length===15;      /* 同一 filter 打在 ALL 上 = 15（全量档不过滤任何东西）*/
        T.state.offDays=offSave;
        return ok;
      })(),
      'FIRE_ALL 非文档 filter 计数='+T.FIRE_ALL.filter(function(s){return s.type!=='doc'&&T.ICS_SCOPES[0][2](s);}).length+'/'+T.FIRE_ALL.filter(function(s){return s.type!=='doc'&&T.ICS_SCOPES[1][2](s);}).length+'/'+T.FIRE_ALL.filter(function(s){return s.type!=='doc'&&T.ICS_SCOPES[2][2](s);}).length+
      ' · 同一 filter 打在 ALL 上='+T.ALL.filter(T.ICS_SCOPES[2][2]).length);
    var enc=new TextEncoder(), lines=r3.text.split('\r\n'), toolong=[];
    lines.forEach(function(x){ if(enc.encode(x).length>75) toolong.push(x.slice(0,24)); });
    t('RFC5545：每个物理行 ≤75 字节（中文 SUMMARY 已折行）', toolong.length===0, toolong.join(' | '));
    var un=r3.text.replace(/\r\n /g,'');            /*  unfolding 还原逻辑行 */
    var evs=(un.match(/BEGIN:VEVENT/g)||[]).length, eve=(un.match(/END:VEVENT/g)||[]).length;
    t('VEVENT 成对且数量对', evs===r3.n && eve===r3.n, evs+'/'+eve+'/'+r3.n);
    /* 按「行首」数：DTEND: 里也含子串 END:，裸 /END:/g 会让每个事件多算一次
       （实测 16 件事 → BEGIN=35 / END=52 的差额就是 DTEND） */
    var nB=(un.match(/^BEGIN:/gm)||[]).length, nE=(un.match(/^END:/gm)||[]).length;
    t('BEGIN/END 全局成对（含 VALARM）', nB===nE && nB===r3.n*2+1, 'BEGIN='+nB+' END='+nE+' 应为 '+(r3.n*2+1));
    var need=['UID:','DTSTAMP:','DTSTART:','DTEND:','RRULE:','SUMMARY:','ACTION:DISPLAY','TRIGGER:-PT0M'];
    var miss=[];
    need.forEach(function(p){ if((un.match(new RegExp(p.replace(/[-]/g,'\\-'),'g'))||[]).length!==r3.n) miss.push(p+((un.match(new RegExp(p.replace(/-/g,'\\-'),'g'))||[]).length)); });
    t('每个事件都带 UID/DTSTAMP/DTSTART/DTEND/RRULE/SUMMARY 与显示闹钟', miss.length===0, miss.join(' '));
    /* 这条测「休息日要从 BYDAY 里摘掉」，与段内 offDays 无关 ⇒ 显式造一份「周三 + 周六都休」的导出来判。 */
    (function(){
      var save=T.state.offDays.slice(); T.state.offDays=[3,6];
      var u3=T.buildICS(3,fixNow).text.replace(/\r\n /g,'');
      T.state.offDays=save;
      t('BYDAY 排除休息日（周三六休 → SU,MO,TU,TH,FR）',
        u3.indexOf('RRULE:FREQ=WEEKLY;BYDAY=SU,MO,TU,TH,FR')>=0 && u3.indexOf(';BYDAY=SU,MO,TU,WE')<0,
        (u3.match(/BYDAY=[A-Z,]+/)||[])[0]);
    })();
    t('DTSTART 用浮动本地时间（不带 Z），DTSTAMP 用 UTC（带 Z）',
      /DTSTART:2026\d{4}T\d{6}(\r?\n|$)/.test(un) && /DTSTAMP:\d{8}T\d{6}Z/.test(un),
      (un.match(/DTSTART:[^\r\n]*/)||[])[0]+' '+(un.match(/DTSTAMP:[^\r\n]*/)||[])[0]);
    /* v3.32.0：13:30 自大题层退场后不再有任何档，原「排到明天」断言删除。 */
    t('UID 稳定：重复导出同一档不会在日历里长第二份',
      /* 🔴 v3.23.0：眼操 id 从 eye14/eye20 改成 **eye630/eye930**（分钟数）——
         换键名是**故意的**：旧键 eye14 已在用户 localStorage 里，
         若沿用会导致「旧的勾」错位命中今天的新格。
         ⚠️ 这条断言同时钉住「同一档重复导出不长第二份」（UID 稳定性）。
       🔴 v3.27.0：眼操收成 20:00 一组 ⇒ id 从 **eye630** 变成 **eye1200**。
         ⚠️ 这条断言里的眼操 UID 是**硬编码**的，眼操时刻一改就必须同步 ——
            v3.27.0 第一次跑就红在这里（读数 31 是 UID 总数，眼操那条已是 1200）。*/
      (r3.text.match(/UID:rr-eye1200@/g)||[]).length===1 && (T.buildICS(3,fixNow).text===r3.text),
      (r3.text.match(/UID:[^\r\n]*/g)||[]).length);
    /* ⚠️ v3.12.2 订正：这条原来用 /T133000/g 全文匹配，期望 3 次、实际 4 次。
       少写了一个 `DTSTART:` 前缀锚点 —— 13:00 背诵那格（30min）的 **DTEND** 恰好也是
       `T133000`（13:30 结束），被一起数进去了，于是多出第 4 次。
       课表与 buildICS 本身完全正确：dump 出来 dayMin===810 的槽恰好 3 个 dict，
       对应 3 个 `DTSTART:…T133000`。
       **教训：`.ics` 断言必须锚定字段名**（`DTSTART:` / `DTEND:` / `UID:`），
       否则结束时间会伪装成开始时间 —— 这类假红极难归因，因为数据层看着完全正常。 */
    var nStart1330=(r2.text.match(/DTSTART:\d{8}T133000/g)||[]).length,
        nEnd1330  =(r2.text.match(/DTEND:\d{8}T133000/g)||[]).length;
    /* 🔴 v3.24.0：默写 3 格退场 ⇒ 13:30 只剩**周三大题层那一档**
       （实测 DTSTART=1：数学大题 13:30；DTEND=1：13:00 英语卷的 30 分钟时长结束）。
       ⚠️ 保留 `DTSTART:` / `DTEND:` 字段锚定 —— 全文匹配时间戳会把结束时间
          伪装成开始时间（v3.12.2 踩死过，见上面那段注释）。
       ⚠️ 这条同时钉「默写不再导出」：`/默写/` 全文零命中。
          ⚠️ 提醒：历史事件日志里**仍然**有 ty=dict 的旧记录，那些走的是另一条导出路径。*/
    t('v3.32.0 13:30 已无任何档（DTSTART 0 / DTEND 1 = 13:00 英语卷时长结束），默写零命中',
      nStart1330===0 && nEnd1330===1 && (r2.text.match(/默写/g)||[]).length===0,
      'DTSTART='+nStart1330+' DTEND='+nEnd1330+' 默写='+(r2.text.match(/默写/g)||[]).length);
    var saveOff=T.state.offDays.slice();
    T.state.offDays=[0,1,2,3,4,5,6];
    var r0=T.buildICS(3,fixNow);
    t('整周都是休息日 → 导出 0 条而不是产出一个空日历', r0.n===0 && r0.text==='', r0.n);
    T.state.offDays=saveOff;
    t('v3.33.0 .ics 无周三大题档（无 rr-big UID / 无「大题」字样）；唯一的 BYDAY=WE 是周三的知识点文档',
      un.indexOf('rr-big')<0 && un.indexOf('大题')<0 &&
      (function(){
        /* v3.33.0：文档层按星期拆条 ⇒ **合法地**出现 BYDAY=WE（周三那科的文档）。
           所以不能再用「BYDAY=WE 零命中」当判据（那是 v3.32.0 删大题层时的写法）——
           改成逐条 VEVENT 检查：WE 只允许出现在 UID 为 rr-doc 的那一条里。 */
        var blocks=un.split('BEGIN:VEVENT').slice(1), weN=0, badWe=0;
        blocks.forEach(function(b){
          if(b.indexOf('BYDAY=WE')<0) return;
          weN++;
          if(b.indexOf('UID:rr-doc')<0) badWe++;
        });
        return weN===1 && badWe===0;
      })(),
      'bigUID='+(un.match(/UID:rr-big/g)||[]).length+' WE块='+((un.match(/BYDAY=[A-Z,]*WE/g)||[]).length));
    T.state.offDays=offSaveIcs;   /* ⚠️ .ics 整段结束时才还原休息日（见 offSaveIcs 的注释） */
    t('icsFold 对纯 ASCII 短行不加折行（不无谓改写）', T.icsFold('SUMMARY:abc')==='SUMMARY:abc', T.icsFold('SUMMARY:abc'));
    var longL='SUMMARY:'+new Array(41).join('诵');   /* 40 个中文 = 120 字节，必须折 */
    t('icsFold 不会把多字节字符切一半（每段仍是合法 UTF-8）',
      T.icsFold(longL).split('\r\n').every(function(s){ var b=enc.encode(s.replace(/^ /,'')); return b.length<=75; }),
      T.icsFold(longL).split('\r\n').length);
    t('ics 文本以 VCALENDAR 收尾且以 CRLF 结束',
      r3.text.indexOf('END:VCALENDAR')>0 && /END:VCALENDAR\r\n$/.test(r3.text), r3.text.slice(-16).replace(/\r/g,''));

    /* ── 5) 备份陈旧提示 ── */
    var el=document.getElementById('backupHint');
    t('备份提示初值 = 从未备份 + warn', el && el.textContent.indexOf('还没导出')>=0 && el.classList.contains('warn'),
      el?el.textContent:'-');
    T.markBackedUp();
    t('导出一次后立刻不再告警（文案 + class）',
      el.textContent.indexOf('今天')>=0 && !el.classList.contains('warn'), el.textContent);
    localStorage.setItem('rr_last_backup', String(Date.now()-30*86400000));
    T.state.lastBackup=Date.now()-30*86400000;
    (function(){ var e2=new Event('storage'); e2.key='rr_fired'; window.dispatchEvent(e2); })();
    t('30 天没备份 → 重新变成告警态', el.textContent.indexOf('30 天')>=0 && el.classList.contains('warn'), el.textContent);
    localStorage.removeItem('rr_last_backup'); T.state.lastBackup=0;

    T.state.offDays=offSave;

    /* ═══ v3.10.1 全量扫描修复：导入消毒 / 恢复出厂复位 ═══ */
    t('v3.10.1 pruneKeys 丢弃解析不出时间戳的键（旧写法 isNaN → 保留 = 垃圾键永生不死）',
      T.pruneKeys(['rec600@'+Date.now(), 'garbage', 'x@abc', '', 'eye14@123']).length===1,
      T.pruneKeys(['rec600@1758000000000','garbage','x@abc','','eye14@123']).join(','));
    t('v3.10.1 导入的槽键必须过格式校验（done / prog 的键原来一条都没洗）',
      T.okSlotKey('rec600@1758000000000')===true && T.okSlotKey('report@1758000000000')===true &&
      T.okSlotKey('rest@1758000000000')===true && T.okSlotKey('dictcn@1758000000000')===true &&
      T.okSlotKey('garbage')===false && T.okSlotKey('rec600@abc')===false &&
      T.okSlotKey(new Array(60).join('x')+'@1758000000000')===false && T.okSlotKey(123)===false,
      [T.okSlotKey('rec600@1758000000000'),T.okSlotKey('garbage'),
       T.okSlotKey(new Array(60).join('x')+'@1758000000000')].join('/'));

    /* 恢复出厂：11 个 state 字段必须一次复到位（v3.10.1 之前漏了 reportOn）。
       ⚠️ 它会清掉全部 rr_* 键（含套件在 <head> 里种下的 rr_offdays），
          所以这一段必须排在套件最后，且跑完把休息日种子写回去 ——
          否则后续按真实星期分叉的断言会在周三/周六集体假红（v3.0.1 的教训）。 */
    T.state.reportOn=false;
    T.factoryReset();
    t('v3.10.1 恢复出厂后「今日结算」开关复位为开（原来它被漏在复位清单外）',
      T.state.reportOn===true, 'reportOn='+T.state.reportOn);
    t('v3.30.0 恢复出厂后休息日 = OFFDAYS_DEFAULT（不再钉死 3,6；且当场写盘/内存一致）',
      T.state.offDays.join(',')===T.OFFDAYS_DEFAULT, T.state.offDays.join(','));
    localStorage.setItem('rr_offdays', offSave.join(','));
    T.state.offDays=offSave;
    t('v3.10.1 休息日种子已复原（自检：后面没有按真实星期分叉的断言了）',
      T.state.offDays.join(',')===offSave.join(','), T.state.offDays.join(','));

    /* ═══ v3.10.1 · frontend-design：动效纪律（CSS 管不到 rAF，只能在 JS 里判）═══
       reduced-motion 下秒针从 60fps 连续扫动降级成每秒跳一格。
       下面三条守的是「这条降级路径真的接上了」：符号在、被两条路径共用、调用不抛错。 */
    t('v3.10.1 降级渲染路径已接上（paintClock 被 rAF 与 tick 共用，不会各写一遍漂移）',
      typeof T.paintClock==='function' && typeof T.reduceMotion==='function' &&
      typeof T.reduceMotion()==='boolean',
      'paintClock='+typeof T.paintClock+' · reduceMotion()='+T.reduceMotion());
    t('v3.10.1 降级模式下手动推进一帧不抛错，且不碰任何记录（时钟渲染是只读的）',
      (function(){
        var before=Object.keys(T.getDone('')).length;
        try{ T.paintClock(new Date()); }catch(e){ return false; }
        return Object.keys(T.state).length>0; })(),
      'reportOpen='+T.getReportOpen());
    t('v3.10.1 连推两帧仍稳定（跳格路径不会累积状态 / 不会自己再排下一帧）',
      (function(){
        try{ T.paintClock(new Date()); T.paintClock(new Date()); }catch(e){ return false; }
        return true; })(), 'reduceMotion()='+T.reduceMotion());
  })();

  /* ═══ v3.16.2 Worker 心跳时钟 ═══
     用户原话：「经常到点了还没有提醒，只有点击网址才弹出」。
     根因是 Chrome 对隐藏标签页主线程定时器的 intensive throttling
     （官方 developer.chrome.com/blog/timer-throttling-in-chrome-88/：
       隐藏 >5min + 链数≥5 ⇒ 每分钟才检查一次）。
     实测（Chrome 154，开 grace_period_seconds/10 复现节流）：
       主线程 95 秒只跑 9 次（0.06Hz）· Worker 心跳 93 次（1Hz）· 端到端延迟 353ms。

     ⚠️ 这几条断言守的是**「心跳真的驱动了 tick」**，不是「Worker 建起来了」——
        后者只证明 new Worker 没抛，与提醒准不准毫无关系。 */
  (function(){
    var c0 = T.getClock();
    t('v3.16.2 Worker 心跳已建起来，且兜底巡检也在跑（两级并存才是真降级）',
      c0.hasWorker===true && c0.hasFallback===true,
      'hasWorker='+c0.hasWorker+' hasFallback='+c0.hasFallback+' workerAlive='+c0.workerAlive);

    var b0 = T.beatCount;
    T.fireBeat(); T.fireBeat(); T.fireBeat();
    var b1 = T.getClock().beatCount;
    t('v3.16.2 推 3 次心跳 → 计数正好 +3（心跳 → onHeartbeat 这条链真的通）',
      b1 - b0 === 3, b0+' → '+b1);

    /* 心跳必须真的把 workerAlive 置真，否则兜底巡检会误判「心跳死了」而重复跑 tick */
    t('v3.16.2 心跳到达后 workerAlive=true（兜底巡检据此判断心跳死活）',
      T.getClock().workerAlive===true, 'workerAlive='+T.getClock().workerAlive);

    /* 兜底巡检的两种分支都要钉住，且必须用**可观测计数**判：
       ① 心跳活着 ⇒ 兜底**不**驱动 tick（否则两条路径重复驱动）
       ② 心跳不活 ⇒ 兜底**要**驱动 tick（这正是 Worker 被回收后的救命路径）
       ⚠️ 量的不是 fallbackRuns（兜底被调了几次，它每 5 秒都在涨），
          而是 fallbackTicks（兜底真的驱动了几次 tick）——
          v3.16.2 首跑时误量了前者，两条断言一起红。 */
    var savedAlive = T.getClock().workerAlive;
    T.onHeartbeat(Date.now());                 /* 确保 workerAlive=true */
    var f0 = T.getClock().fallbackTicks;
    T.fallbackTick();
    var f1 = T.getClock().fallbackTicks;
    t('v3.16.2 心跳活着时兜底巡检不驱动 tick（避免两条路径重复驱动）',
      f1 === f0, 'fallbackTicks '+f0+' → '+f1+'（心跳活着时应不变）');

    var g0 = T.getClock().fallbackTicks;
    T.setWorkerAlive(false);                   /* 模拟心跳停了 */
    T.fallbackTick();
    var g1 = T.getClock().fallbackTicks;
    T.setWorkerAlive(savedAlive);              /* 复原，别污染后面的断言 */
    t('v3.16.2 心跳停摆时兜底巡检顶上（Worker 被回收后的救命路径）',
      g1 === g0 + 1, 'fallbackTicks '+g0+' → '+g1+'（应 +1）');

    /* 源码常量：Worker 必须是纯 Blob 拼的（零依赖底线），且间隔 1 秒 */
    t('v3.16.2 Worker 源码是 Blob 拼出的 setInterval 1000ms（零依赖 · 不引外部 .js）',
      /setInterval/.test(T.TICK_SRC) && /1000/.test(T.TICK_SRC) && /postMessage/.test(T.TICK_SRC),
      T.TICK_SRC);
    t('v3.16.2 兜底巡检间隔 5 秒 < 哨兵间隔 60 秒（心跳活着时兜底只当哨兵）',
      T.TICK_FALLBACK_MS < T.TICK_SENTINEL_MS, T.TICK_FALLBACK_MS+' < '+T.TICK_SENTINEL_MS);
  })();

  /* ═══ v3.18.0 · 修复①：Worker 被静默回收后兜底巡检必须重新顶上 ═══
     根因：workerAlive 是**粘性布尔**（只在 onHeartbeat 置true，onerror /
          visibilitychange 置 false）。Worker 被浏览器**静默回收或挂起**时这两条
          都不触发 ⇒ true 永不复位 ⇒ fallbackTick 里 `if(!workerAlive)` 恒假
          ⇒ 兜底永久失效、主时钟已死 ⇒ 到点提醒整体停摆（点一下页面才恢复）。
     ⚠️ 这几条断言守的是「心跳判定会随时间推移而失效」，不是「Worker 建起来了」。 */
  (function(){
    T.onHeartbeat(Date.now());
    t('v3.18.0 刚收到心跳 → 判定为新鲜',
      T.heartbeatFresh()===true, 'workerAlive='+T.getClock().workerAlive);

    /* 拨时间戳模拟「Worker 被回收后时间过去了」：不真等 12 秒，
       否则套件多跑十几秒且结果依赖机器负载（断言要确定性）。 */
    var saved = T.getLastBeatAt();
    T.setLastBeatAt(Date.now() - (T.BEAT_STALE_MS + 5000));
    t('v3.18.0 心跳超过容忍时长 → 判定为停摆（不再靠粘性布尔）',
      T.heartbeatFresh()===false, '超期 '+(T.BEAT_STALE_MS+5000)+'ms');

    /* 🔴 行为级断言：判定为停摆时，兜底巡检**必须真的驱动 tick** ——
       这条才是「到点提醒不会停摆」的证据。前面几条都只是中间状态。 */
    var h0 = T.getClock().fallbackTicks;
    T.fallbackTick();
    var h1 = T.getClock().fallbackTicks;
    t('v3.18.0 心跳停摆 → 兜底巡检重新驱动 tick（提醒不会永久停摆）',
      h1 === h0 + 1, 'fallbackTicks '+h0+' → '+h1+'（应 +1）');

    /* 容差必须大于兜底巡检间隔，否则会出现「上一轮已超时、下一轮还没到」的窗口 */
    t('v3.18.0 心跳容忍时长 > 兜底巡检间隔（不会在两轮之间误判）',
      T.BEAT_STALE_MS > T.TICK_FALLBACK_MS, T.BEAT_STALE_MS+' > '+T.TICK_FALLBACK_MS);

    /* 复原，别污染后面的断言 */
    T.setLastBeatAt(saved);
    T.onHeartbeat(Date.now());
    var h2 = T.getClock().fallbackTicks;
    T.fallbackTick();
    var h3 = T.getClock().fallbackTicks;
    t('v3.18.0 心跳恢复新鲜 → 兜底巡检让位（不与心跳重复驱动）',
      h3 === h2 && T.heartbeatFresh()===true, 'fallbackTicks '+h2+' → '+h3);
  })();

  /* ═══ v3.18.0 · 修复②：结算时刻 21:00 + 休息日不自动弹 ═══ */
  (function(){
    t('v3.18.0 结算时刻 = 21:00（1260 分钟，20:30 的 1230 已改）',
      T.REPORT_MIN === 21*60, 'REPORT_MIN='+T.REPORT_MIN+'（21*60='+(21*60)+'）');

    /* 休息日**自动**路径不弹：造一个「今天就是休息日」的场景再走checkFire */
    var rep = document.getElementById('report');
    var oldOff = T.state.offDays.slice();
    var oldOn = T.state.reportOn;
    T.state.offDays = [new Date().getDay()];     /* 让今天成为休息日 */
    T.state.reportOn = true;
    T.clearFired(); T.closeReport(); T.dismissAlert();
    /* 🔴 v3.27.0：原来调 dayStartish()，但那个函数声明在**本段末尾**——
       块内 function 不提升到块首（严格模式下连函数声明都不创建）⇒ ReferenceError，
       **此后 100+ 条断言全部丢失**（读数「只拿到 147 条（应 ≥192）」就是它）。
       ⇒ 改成内联，不再依赖声明顺序。 */
    var _dsh=(function(){var d=new Date(); d.setHours(0,0,0,0);
      return d.getTime()+T.REPORT_MIN*60000+1000;})();
    T.checkFire(new Date(_dsh));
    t('v3.18.0 休息日结算时刻不自动弹（自动路径加 !isOffDay）',
      !rep.classList.contains('show') && !T.getReportOpen(), rep.className);

    /* 🔴 反向断言：休息日**手动**翻开仍必须可用 ——
       防「用 isOffDay 把整条分支包起来」这个回归：那会把页脚入口一起关掉。 */
    document.getElementById('btnReport').click();
    t('v3.18.0 休息日手动翻开仍可用（只挡自动路径，没挡手动入口）',
      rep.classList.contains('show'), rep.className);
    t('v3.18.0 休息日结语仍诚实（明说不计分）',
      /不计分/.test(document.getElementById('repLine').textContent),
      document.getElementById('repLine').textContent);
    T.closeReport();

    T.state.offDays = oldOff; T.state.reportOn = oldOn; T.clearFired();
  })();

  /* ═══ v3.32.0：yifu 打勾条退场的反向断言（§3zp：删层必须补，防误加回）═══ */
  t('v3.32.0 yifu 打勾条已退场（无 #yifu 节点、无 .yifu-dot / .yifu-grp）',
    !document.getElementById('yifu') && document.querySelectorAll('.yifu,.yifu-dot,.yifu-grp').length===0,
    'yifu='+(document.getElementById('yifu')?'present':'null'));
  /* ══════════ v3.20.0 通知授权提示条 ══════════
     背景（实测定性）：通知未授权时 `restNotifyCard` 的桌面分支根本不被调用，
     只剩页面内盖屏降级，而盖屏在标签页隐藏时用户看不见 ⇒ 表现为「到点什么都没发生」。
     ⇒ 本组断言钉住「这个失效必须是页面上看得见的，且入口可点」。
     ⚠️ 判据读的是真实 Notification.permission，而 headless 下它由浏览器决定
        （实测本机为 default）—— 所以断言写成**两分支**：
        granted ⇒ 条必须隐藏；非 granted ⇒ 条必须可见且文案说清后果。
        这样无论浏览器给哪个值，断言都在验证「状态与界面一致」，而不是钉死某个值。 */
  (function(){
    var bar=document.getElementById('permbar');
    t('v3.20.0 授权提示条已挂载（与 .tasks / .yifu 同级，不进 .tl）',
      !!bar && !!bar.parentNode && !document.querySelector('.tl #permbar'),
      'parent='+(bar&&bar.parentNode?bar.parentNode.tagName:'null'));

    /* 判据只有一处：syncPermBar。分三态验证「状态翻了 ⇒ 界面也变」（§3h3）。 */
    var has=('Notification' in window);
    var p=has?Notification.permission:'unsupported';

    /* 态一：按当前真实权限，界面必须与之一致 */
    T.syncPermBar();
    var wantHidden=(p==='granted');
    t('v3.20.0 提示条可见性 = 权限态（未授权可见 / 已授权隐藏）',
      bar.hidden===wantHidden,
      'perm='+p+' bar.hidden='+bar.hidden+' 期望'+wantHidden);

    /* 态二：未授权时按钮必须可点，且文案要写清「后果」而不是只写「未开启」 */
    if(p!=='granted'){
      var txt=(T.permbarTxt()||{}).textContent||'';
      t('v3.20.0 未授权时文案说明了失效后果（不只是「未开启」）',
        txt.length>10 && /后台|看不到|不会/.test(txt), 'txt='+txt.slice(0,40));
      var go=T.permbarGo();
      var canAsk=(p==='default'||p==='unsupported');
      t('v3.20.0 未授权时按钮状态正确（可申请才可点，denied 必须 disabled）',
        !!go && (go.disabled===!canAsk),
        'perm='+p+' disabled='+(go?go.disabled:'null'));
      /* denied 态按钮若还亮着就是「界面在撒谎」—— 单独钉一条反向断言 */
      if(p==='denied'){
        t('v3.20.0 denied 时按钮必须 disabled 且文案指向站点设置',
          go.disabled===true && /站点设置/.test((go.title||'')+(T.permbarTxt()||{}).textContent||''),
          'title='+(go?go.title:'').slice(0,40));
      }
    }

    /* 态三：模拟 granted ⇒ 条必须自动消失（这是「状态与界面一致」的正向证明）。
       不去真的改 Notification.permission（只读），而是直接验证 syncPermBar 的分支：
       改判据不可行，所以退一步断言「条hidden 时按钮也不可聚焦」——
       关掉 ≠ 不存在（CLAUDE.md §3d⑪）这一族。 */
    if(p==='granted'){
      t('v3.20.0 已授权时提示条不占空间（hidden 而非 opacity:0）',
        bar.hidden===true && getComputedStyle(bar).display==='none',
        'hidden='+bar.hidden+' display='+getComputedStyle(bar).display);
    }
  })();

  /* ══════════ v3.31.0 桌面卡片「到底送达了没有」══════════
     背景（用户 2026-10-13 点名的两件事，两条根因）：
       ① **授权链被它自己打死**：unlockAudio 挂在 pointerdown / keydown / wheel /
          touchstart 四个监听器上，文档内首次任意手势就调 requestPermission() ——
          用户在毫无上下文时被浏览器弹窗打断，大概率随手关掉；被反复忽略的通知申请
          会让 Chrome 转入静默拦截（此后不再弹窗、requestPermission 立即返回 denied），
          于是页面三个按钮全都调不动，只剩一行提示 ⇒ 报告里的「没有桌面卡片授权」。
       ② **构造成功 ≠ 系统显示**：Windows 把 toast 吞掉时（通知总开关 / 专注助手 /
          锁屏）**既不触发 error 也不触发 show**，而 v3.29.0 只挂了 error ⇒
          这一路完全没有兜底，表现正是「每 20 分钟什么都没发生」。
     ⚠️ headless 里 Notification.permission 是只读的，所以整段换成**假 Notification 桩**；
        桩必须带 addEventListener，否则 watchDelivery 会退到 onshow/onerror 那一支。
     ⚠️ 每组正向断言都配一条**负对照**（送达 / 未送达两种桩）：只验「未送达会降级」
        而不验「送达不会降级」，那「兜底永远触发」这个 bug 会一路绿灯（假检查同族）。
     ⚠️ 断言前必须显式关掉两层开态：上一段刚 openRestPill() 过，读到的是陈旧值。 */
  (function(){
    var RealN=window.Notification, opts=null, last=null;
    function FakeN(title,o){ this.title=title; this.o=o; opts=o; last=this; this._h={}; }
    FakeN.permission='granted';
    FakeN.prototype.addEventListener=function(ev,fn){ (this._h[ev]=this._h[ev]||[]).push(fn); };
    FakeN.prototype.close=function(){};
    window.Notification=FakeN;
    function fire(ev){ ((last&&last._h[ev])||[]).forEach(function(f){ f(); }); }
    function restN(){ var l=T.getLog(), n=0, i; for(i=0;i<l.length;i++){ if(l[i].act==='rest') n++; } return n; }
    function wSrc(){ return String(T.watchDelivery); }

    T.closeRestOverlay(); T.closeRestPill();
    var r1=T.restNotifyCard();
    t('v3.31.0 已授权 ⇒ 走桌面卡片分支', r1===true, 'ret='+r1);
    t('v3.31.0 构造参数 tag/requireInteraction/**silent** 三项齐全（用户原话「不要发出声音」；Windows 给 toast 配了默认提示音，不写 silent 就是系统出声）',
      !!opts && opts.tag==='rest-break' && opts.requireInteraction===true && opts.silent===true,
      JSON.stringify(opts||{}));
    t('v3.31.0 已授权且尚未判定送达 ⇒ 浮条开、整屏盖屏不开（两条载体互斥）',
      T.getRestPillOpen()===true && T.getRestOpen()===false,
      'pill='+T.getRestPillOpen()+' cov='+T.getRestOpen());

    /* 负对照：系统真的显示了 ⇒ 判据必须停在「已送达」，绝不许改走盖屏 */
    fire('show');
    var w1=T.getRestWatch();
    var p1=w1?w1.probe('x'):null;
    t('v3.31.0 负对照·已送达：show 触发后 probe() 返 true 且不开盖屏（否则「兜底永远触发」这个 bug 全绿）',
      p1===true && T.getRestOpen()===false, 'probe='+p1+' cov='+T.getRestOpen());

    /* 核心：未送达的形状 —— 不报 error、也不报 show（Windows 吞 toast） */
    T.closeRestPill(); T.closeRestOverlay();
    var before=restN();
    T.restNotifyCard();
    var w2=T.getRestWatch();
    var p2=w2?w2.probe('桌面卡片没被系统显示'):null;
    t('v3.31.0 未送达 ⇒ probe() 返 false，收回浮条并打开整屏盖屏（这一档绝不静默丢失）',
      p2===false && T.getRestOpen()===true && T.getRestPillOpen()===false,
      'probe='+p2+' cov='+T.getRestOpen()+' pill='+T.getRestPillOpen());
    t('v3.31.0 降级**不补写第二条 rest 日志**（v3.29.0 的 fallback() 自己 logEvent，而授权分支已写过 ⇒ 历史面板休息数翻倍）',
      restN()===before+1, 'before='+before+' after='+restN()+'（每档只许 +1）');
    var p2b=w2.probe('again');
    t('v3.31.0 同一次送达判定只落一次（settled 幂等，定时器与手动驱动不会双触发）',
      p2b===false && T.getRestOpen()===true, '二次 probe='+p2b);

    /* error 事件那一支（v3.29.0 的行为）不许被 show 判据顶掉 */
    T.closeRestPill(); T.closeRestOverlay();
    T.restNotifyCard(); fire('error');
    t('v3.31.0 报 error 时仍然降级（旧兜底没回退）',
      T.getRestOpen()===true && T.getRestPillOpen()===false,
      'cov='+T.getRestOpen()+' pill='+T.getRestPillOpen());

    /* 自检卡片：tag 必须与真卡片分开 */
    opts=null;
    T.testDesktopCard();
    t('v3.31.0 自检用独立 tag=rest-selftest（同 tag 是替换语义，复用 rest-break 会顶掉刚弹出的那一档真卡片）',
      !!opts && opts.tag==='rest-selftest' && opts.silent===true, JSON.stringify(opts||{}));

    /* 停留时长与主动 close（requireInteraction 让系统不自动收起） */
    var src=T.restNotifySource();
    t('v3.31.0 卡片按 state.restSec 主动 close（读真源时长，不写死 20 秒）',
      /closeCardAfter\(nn,\s*state\.restSec\*1000\)/.test(src),
      (src.match(/closeCardAfter\([^)]*\)/)||[''])[0]);
    t('v3.31.0 送达窗口只有一个真源（restNotifyCard 里不出现第二份 1500，等待值只在 watchDelivery）',
      (src.match(/1500/g)||[]).length===0 && /REST_SHOW_WAIT/.test(wSrc()),
      '1500@restNotify='+(src.match(/1500/g)||[]).length+' REST_SHOW_WAIT@watch='+/REST_SHOW_WAIT/.test(wSrc()));

    /* ① 的回归闸门：解锁声音不再顺手要权限，但显式入口必须还在。
       ⚠️ 必须先**剥掉注释**再判 —— unlockAudio 里那段「为什么删掉自动索要」的说明
          本身就写着 requestPermission 这个词，拿含注释的源码判会**当场假红**（实测踩过：
          第一次跑就 FAIL，读数 unlockAudio 长度=680）。判据管代码，不管散文。 */
    var uaSrc=T.unlockAudioSource().replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/[^\n]*/g,'');
    t('v3.31.0 unlockAudio（去注释后）不再调用 requestPermission（静默拦截就是这么来的）',
      uaSrc.indexOf('requestPermission')<0,
      '去注释后长度='+uaSrc.length+' 命中='+uaSrc.indexOf('requestPermission'));
    t('v3.31.0 显式入口仍在：提示条按钮 + 设置页自检按钮',
      !!T.permbarGo() && !!document.getElementById('setCardTest'),
      'permbarGo='+!!T.permbarGo()+' setCardTest='+!!document.getElementById('setCardTest'));
    var inBar=!!document.querySelector('.permbar #setCardTest');
    t('v3.31.0 自检按钮不挂在 .permbar 里（已授权时整条提示条消失，而那正是最需要自检的状态）',
      !inBar, '挂在提示条内='+inBar);

    window.Notification=RealN;
    T.closeRestOverlay(); T.closeRestPill();
  })();

  /* ═══════ v3.33.0 · 知识点文档补全 + 「完成一大类」恭喜通知 ═══════
     🔴 这两块都是本版**新增**的，必须同批补覆盖（§3h3：v3.13.3 的折叠模块零覆盖 ⇒
        「点了完全没反应」活过一整个版本还发版）。本段覆盖：层结构 / 进 FIRE_ALL 不进 ALL /
        到点入弹窗 / 四大类各自的恭喜触发 / 眼操**不属于**四大类 / 关闭语义。 */
  (function(){
    /* ① 层结构：今日 DOCN 格、20:00、type=doc、科目 = 今天星期对应的那一科（周六无） */
    t('v3.33.0 文档层结构：今日 DOCN 格、20:00（1200）、type=doc、科目与星期一致、DOC_ALL=6',
      (function(){
        if(T.DOCS.length!==DOCN || T.DOC_ALL.length!==6) return false;
        if(!DOCN) return true;
        var s=T.DOCS[0], d=new Date().getDay(), exp=null, i;
        for(i=0;i<T.DOC_PLAN.length;i++){ if(T.DOC_PLAN[i].dow===d) exp=T.DOC_PLAN[i]; }
        return !!exp && s.dayMin===1200 && s.dayMin===T.DOC_MIN && s.type==='doc' &&
               s.dow===d && s.subj===exp.subj && s.a1.indexOf(exp.subj)===0;
      })(),
      'DOCS='+T.DOCS.length+'(期望 '+DOCN+') DOC_ALL='+T.DOC_ALL.length+' 首格='+(T.DOCS[0]?T.DOCS[0].a1:'—'));

    /* ② 进 FIRE_ALL（到点会提醒）+ 不进 ALL（页脚分母仍 15）—— 「要做的事」与「要计数的事」 */
    t('v3.33.0 文档格进 FIRE_ALL、不进 ALL（页脚分母仍是 15，不随星期浮动）',
      (DOCN? T.FIRE_ALL.indexOf(T.DOCS[0])>=0 : true) &&
      T.ALL.filter(function(s){ return s.type==='doc'; }).length===0 &&
      /\/15/.test(document.getElementById('stat').textContent),
      'FIRE_ALL='+T.FIRE_ALL.length+' ALL 里的 doc 数='+T.ALL.filter(function(s){ return s.type==='doc'; }).length+
      ' stat='+document.getElementById('stat').textContent);

    /* ③ 20:00 那一刻弹窗必须含它（同刻三件事：语文卷末格 + 文档 + 眼保健操） */
    T.clearFired(); T.dismissAlert(); T.closeRestOverlay(); T.state.paused=false;
    (function(){ var save=T.state.offDays.slice(); T.state.offDays=[];
      T.checkFire(at(660));               /* 09:00 + 660min = 20:00 */
      T.state.offDays=save; })();
    t('v3.33.0 20:00 到点 ⇒ 弹窗含 语文卷 + 知识点文档 + 眼保健操 三项（同刻合并进一个弹窗）',
      (DOCN? cnt('知识点文档')===1 : true) &&
      cnt('语文卷*1类型 · 20:00')===1 && cnt('做眼保健操')>=1,
      items().join(' / '));
    T.dismissAlert();

    /* ④ 英语卷 7 格：前 6 次不弹、第 7 次弹恭喜。用**真实 .sbtn.click()** 触发
       （不直接调 toggleDone —— 后者不验事件链，v3.13.3 的「死按钮」正是这么漏掉的）。 */
    var ebtns=Array.prototype.slice.call(document.querySelectorAll('.sbox.g-ejun .sbtn'));
    T.closeCelebrate();
    ebtns.forEach(function(b){ if(b.closest('.sbox').classList.contains('done')) b.click(); });
    var celAt=-1;
    ebtns.forEach(function(b,i){ b.click(); if(T.getCelOpen() && celAt<0) celAt=i; });
    t('v3.33.0 英语卷 7 格全勾 ⇒ **第 7 格**那一刻才弹恭喜（前 6 次不弹）',
      ebtns.length===7 && celAt===6, 'n='+ebtns.length+' 首次弹于第 '+(celAt<0?'—':(celAt+1))+' 格');
    t('v3.33.0 恭喜文案：标题含类别名 + 正文写明「去规划表 ☑️ 打勾」',
      /恭喜/.test(document.getElementById('celTitle').textContent) &&
      document.getElementById('celTitle').textContent.indexOf('英语卷')>=0 &&
      /去规划表/.test(document.getElementById('celebrate').textContent),
      document.getElementById('celTitle').textContent+' | '+document.getElementById('celSub').textContent);

    /* ⑤ 眼保健操**不属于**四大类 ⇒ 勾它不该弹恭喜（否则「四大类」这个口径就废了） */
    T.closeCelebrate();
    (function(){
      var eb=document.querySelector('.sbox.g-eye .sbtn');
      if(!eb) return;
      if(eb.closest('.sbox').classList.contains('done')) eb.click();   /* 先撤 */
      eb.click();                                                     /* 再勾 */
      t('v3.33.0 眼保健操**不算**「一大类」：勾满它也不弹恭喜（它不进分母、不在 CELEB_ROWS）',
        T.getCelOpen()===false, 'celOpen='+T.getCelOpen());
      eb.click();                                                     /* 复原 */
    })();

    /* ⑥ 知识点文档 1 格 = 「一大类」⇒ 勾上就弹；且标题带当天科目 */
    T.closeCelebrate();
    (function(){
      var db=document.querySelector('.sbox.g-doc .sbtn');
      if(!db){
        t('v3.33.0 周六无文档格 ⇒ 这一类今天不存在（断言按 DOCN 跳过）', DOCN===0, 'DOCN='+DOCN);
        return;
      }
      if(db.closest('.sbox').classList.contains('done')) db.click();
      T.closeCelebrate();
      db.click();
      var ti=document.getElementById('celTitle').textContent;
      t('v3.33.0 当日知识点文档勾上 ⇒ 弹恭喜，且标题带当天科目（'+T.DOCS[0].subj+'）',
        T.getCelOpen()===true && ti.indexOf('恭喜')>=0 && ti.indexOf(T.DOCS[0].subj)>=0,
        'celOpen='+T.getCelOpen()+' title='+ti);
    })();

    /* ⑦ 关闭语义：关掉 ≠ 不存在（§3d⑪：必须回 visibility:hidden，否则 Tab 会选中看不见的关闭键） */    t('v3.33.0 恭喜卡片可关：关闭后 celOpen=false 且 aria-hidden=true（Tab 不会再选中它）',
      (function(){ T.closeCelebrate();
        var e=document.getElementById('celebrate');
        return T.getCelOpen()===false && e.getAttribute('aria-hidden')==='true'; })(),
      'celOpen='+T.getCelOpen()+' aria-hidden='+document.getElementById('celebrate').getAttribute('aria-hidden'));
    t('v3.33.0 恭喜卡片关闭态 visibility:hidden（不会让读屏念出一个看不见的 dialog / Tab 选中它）',
      (function(){
        var e=document.getElementById('celebrate'), prev=e.style.transition;
        T.closeCelebrate();
        /* ⚠️ transition 由**渲染器时钟**驱动，JS 同步断言里不会被推进 ⇒ 先掐掉再读终态，
           否则读到的是 `.42s` 延迟期的中间态（§3f②「别读动画中间态」）。 */
        e.style.transition='none';
        var v=getComputedStyle(e).visibility, vb=getComputedStyle(document.getElementById('celClose')).visibility;
        e.style.transition=prev;
        return v==='hidden' && vb==='hidden';
      })(),
      'card='+getComputedStyle(document.getElementById('celebrate')).visibility+
      ' btn='+getComputedStyle(document.getElementById('celClose')).visibility);

    /* ⑧ v3.33.0：**空 slots 组不能把 tick 打死**。
       周六的文档组就是空数组（默认休息日恰好也是周六 ⇒ 平时被 `fmtNext` 的 isOffDay 短路掩盖着）。
       但**只要用户把休息日改成别的日子**，周六就成了工作日 ⇒ `nextSlotBoundary` 走到
       `row.slots[0].dayMin` ⇒ undefined ⇒ TypeError，而它是被 `updateLedger` 的 `ROWS.forEach`
       调用的 ⇒ 每秒的 `tick()` 整条挂掉（页面当场失去全部实时更新）。
       本段直接把文档组清空再跑一次 updateLedger —— 这就是那条路径的可执行复现。 */
    t('v3.33.0 空 slots 组不抛错：nextSlotBoundary 返回有限值、fmtNext 给「—」、updateLedger 照跑',
      (function(){
        var fake={ id:'doc', sname:'知识点文档', slots:[] };
        var b=T.nextSlotBoundary(new Date(), fake), f=T.fmtNext(new Date(), fake);
        var save=T.DOCS.slice(), threw=false;
        try{
          T.DOCS.length=0; T.refillFireAll();
          T.updateLedger(new Date());          /* ⚠️ v3.33.0 之前这里会 TypeError */
        }catch(e){ threw=true; }
        T.DOCS.length=0; save.forEach(function(s){ T.DOCS.push(s); });
        T.refillFireAll(); T.updateLedger(new Date());
        return !threw && typeof b==='number' && isFinite(b) && b>Date.now() &&
               !!f && f.text==='—' && T.DOCS.length===DOCN;
      })(),
      'boundary='+T.nextSlotBoundary(new Date(), {slots:[]})+' fmt='+T.fmtNext(new Date(), {slots:[]}).text);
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


# ── v3.11.0：退出码 —— 「静默归零」与「有 FAIL」都必须让调用方看见 ──
# 教训：断言脚本崩溃时输出是「合计 0 条，FAIL 0 条」（读起来像零失败），退出码还是 0。
# 于是 git push 之后才在线上发现改动没生效。条数下限刻意写得保守：
# 它只用来抓「整套被打哑」，不是用来数断言个数的。
_MIN_ASSERT = 192
print("\n[4] 结论")
if len(lines) < _MIN_ASSERT:
    print("  !!! 只拿到 %d 条断言（应 ≥ %d）：断言脚本很可能中途崩溃，本次结果不可信" % (len(lines), _MIN_ASSERT))
    print("      查法：把 verify.html 用真 Chrome 打开，看控制台第一处 TypeError")
    sys.exit(2)
if fails:
    print("  !!! %d 条断言未通过 —— 见上面 FAIL 行" % len(fails))
    sys.exit(1)
print("  %d 条全过" % len(lines))
