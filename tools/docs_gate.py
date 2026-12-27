#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""docs_gate.py —— 文档与真源的一致性门（v5.6.0 重写，v5.9.0 改到按星期日程口径）。

为什么重写：v4.0.0 全量重写以后，本脚本解析的符号（var APP / CYCLE_START / EYE_HOURS /
REC_TIMES / SLOTS）一个都不存在了，于是它每次都打印「真源解析失败」并以退出码 1 结束 ——
从 v4 到 v5.5.0 一次都没有检查过任何文档（v5.5.0 的 CHANGELOG 记下了这笔债）。
本轮全量扫描又实证了它该拦的那类问题：**README.md 整份停在 v5.4.1，而 README_zh.md 已经是
v5.5.0；英文 README 写「Today's tasks: 8 rows」，实际清单是 9 行；README 与 CLAUDE.md 里
「299 checks / 299 条」在断言涨到 335 条之后同时变成假话。**

判据全部从 public/index.html 现场解析（不硬编码期望值）—— 把「9」写进检查器，
就等于制造下一个 stale 点。

跑法：
    python tools/docs_gate.py                # 有漂移退出码 1
    python tools/docs_gate.py --selftest     # 自检：故意喂假话，必须被抓到

退出码约定（🔴 「门禁没跑」和「门禁跑完没问题」必须能区分）：
    0 = 全部通过    1 = 查出漂移    2 = 用法错    3 = 门禁自己没跑起来
"""
import io
import os
import re
import subprocess
import sys

if hasattr(sys.stdout, "buffer"):
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP_PATH = os.path.join(ROOT, "public", "index.html")
CHECK_JS = os.path.join(ROOT, "tools", "check.js")
DOCS = ["README.md", "README_zh.md", "CLAUDE.md"]
def _find_node():
    """node 的位置不许写死一条路径：换机器 / 换版本 / 用系统 PATH 装 node 时，
    写死会让 R8 永远「门禁没跑」—— 那和「文档没问题」是两件事，必须能区分。
    顺序：环境变量 HR_NODE → 本机 binaries 下最新的 node.exe → PATH 里的 node。"""
    env = os.environ.get("HR_NODE")
    if env and os.path.exists(env):
        return env
    base = "C:/Users/kuang/.workbuddy/binaries/node/versions"
    if os.path.isdir(base):
        cands = sorted((os.path.join(base, d, "node.exe") for d in os.listdir(base)),
                       key=lambda p: os.path.getmtime(p) if os.path.exists(p) else 0, reverse=True)
        for p in cands:
            if os.path.exists(p):
                return p
    import shutil
    return shutil.which("node") or "node"


NODE = _find_node()
NODE_PATH = os.environ.get("NODE_PATH") or "C:/Users/kuang/.workbuddy/binaries/node/workspace/node_modules"

# 退役层：这些词在「讲现状」的文档里出现就是撒谎
# v6.12.0 从退役词里拿掉「听说」：现行任务表 CELL_TASKS 里就有一行「英语听说训练」
# （v3.15.0 曾整层换成英语卷，v6.9.0 起又回到四行里），把它当退役词会误报引用。
RETIRED = ["CYCLE_START", "SLOTS_BY_HOUR", "KIND_SEQ", "onlyDay", "BIG_TIPS", "YIFU",
           "突围", "默写", "错题精炼", "科目写作", "知识清单",
           "导出全部数据", "JSON 导出", "export 按钮", ".ics", "整点桶", "账本",
           "政治卷", "polMin", "polName", "Politics paper"]
# 讲「曾经」的行允许出现退役词：那是信息不是假话
HIST = re.compile(
    r"v\d+(?:\.\d+)*|已删|已退场|退场|删除|删掉|清掉|下线|已换成|已于|历史|旧版|旧写法|旧结构|不再|归档|"
    r"\bare gone\b|\bno longer\b|\bremoved\b|\bsince v|~~")

WD_ZH = {0: "周日", 1: "周一", 2: "周二", 3: "周三", 4: "周四", 5: "周五", 6: "周六"}
WD_EN = {0: "Sunday", 1: "Monday", 2: "Tuesday", 3: "Wednesday", 4: "Thursday", 5: "Friday", 6: "Saturday"}


def fail(msg):
    print("  FAIL  " + msg)
    return 1


# ───────────────────────── 真源：现场从 index.html 解析 ─────────────────────────
def truth():
    try:
        src = io.open(APP_PATH, encoding="utf-8").read()
    except IOError as e:
        print("  GATE-NOT-RUN  读不到 %s（%s）" % (APP_PATH, e))
        sys.exit(3)
    t = {}

    def one(pat, label, cast=None):
        m = re.search(pat, src)
        if not m:
            print("  GATE-NOT-RUN  真源解析失败：%s（正则 %r）" % (label, pat))
            sys.exit(3)          # 🔴 解析不出来 = 门禁没跑，绝不能报「0 问题」
        return cast(m.group(1)) if cast else m.group(1)

    def ints(s):
        return [int(x) for x in re.findall(r"-?\d+", s)]

    t["version"] = one(r"version:\s*'([0-9.]+)'", "CFG.version")
    t["quizMin"] = ints(one(r"quizMin:\s*\[([0-9,\s]*)\]", "CFG.quizMin"))
    t["eyeMin"] = ints(one(r"eyeMin:\s*\[([0-9,\s]*)\]", "CFG.eyeMin"))
    t["offDays"] = ints(one(r"offDays:\s*\[([0-9,\s]*)\]", "CFG.offDays"))
    t["topicRestFrom"] = int(one(r"topicRestFrom:\s*(\d+)", "CFG.topicRestFrom"))
    t["topicRestTo"] = int(one(r"topicRestTo:\s*(\d+)", "CFG.topicRestTo"))
    t["planHours"] = ints(one(r"planHours:\s*\[([0-9,\s]*)\]", "CFG.planHours"))
    # v6.8.0（2026-12-19）：专题日整点任务整段清空（planHours=[]），改由 topicTask* 承载。
    # 门禁相应改成「整点档 或 专题日任务，二者至少有一个」，不再硬要求 planHours ≥ 2 ——
    # 否则门禁会把一次有意的清空判成「配置丢了」。
    m = re.search(r"topicTaskName:\s*'([^']*)'", src)
    t["topicTaskName"] = m.group(1) if m else ""
    t["topicTaskDays"] = ints(one(r"topicTaskDays:\s*\[([0-9,\s]*)\]", "CFG.topicTaskDays")) \
        if re.search(r"topicTaskDays:\s*\[([0-9,\s]*)\]", src) else []
    # v6.9.9（2026-12-24）：专题日时刻开始按星期分流（周三单独提前到晚上）。
    # 门禁必须认这两张表 —— 否则「文档只写默认值、漏掉周三那一档」会一路绿过去。
    t["topicRestByDay"] = {}
    m = re.search(r"topicRestByDay:\s*\{([^}]*)\}", src)
    if m:
        for d, v in re.findall(r"(\d+)\s*:\s*(\d+)", m.group(1)):
            t["topicRestByDay"][int(d)] = int(v)
    t["topicTaskByDay"] = {}
    for d, f, to in re.findall(r"(\d+)\s*:\s*\{\s*from:\s*(\d+)\s*,\s*to:\s*(\d+)\s*\}", src):
        t["topicTaskByDay"][int(d)] = (int(f), int(to))
    t["restFrom"] = int(one(r"restFrom:\s*(\d+)", "CFG.restFrom"))
    t["restTo"] = int(one(r"restTo:\s*(\d+)", "CFG.restTo"))
    t["catchMin"] = int(one(r"catchMin:\s*(\d+)", "CFG.catchMin"))
    t["winEnd"] = int(one(r"winEnd:\s*(\d+)", "CFG.winEnd"))
    m = re.search(r"quizName:\s*'([^']*)'", src)
    if not m:
        print("  GATE-NOT-RUN  真源解析失败：CFG.quizName")
        sys.exit(3)
    t["quizName"] = m.group(1)
    # 派生态：任务总数 = 每周必刷档数 + 眼操档数（与页面里 TASKS 的构造同一套算法）
    t["total"] = len(t["quizMin"]) + len(t["eyeMin"])
    # 应用内更新记录首条（与仓库 CHANGELOG.md 是两份，都要对账）
    lm = re.search(r"var LOG\s*=\s*\[\s*\{\s*v:'([^']+)'", src)
    if not lm:
        print("  GATE-NOT-RUN  真源解析失败：LOG 首条")
        sys.exit(3)
    t["log_first"] = lm.group(1)
    return t


def hhmm(m):
    return "%02d:%02d" % (m // 60, m % 60)


# ───────────────────────── 检查项 ─────────────────────────
def check_docs(T, docs):
    bad = 0
    ver = T["version"]
    zh = docs["README_zh.md"]

    # R1 版本号：CFG / 应用内 LOG / 三份文档，一处不一致就是撒谎
    if T["log_first"] != "v" + ver:
        bad += fail("LOG 首条 %s 与 CFG.version %s 不一致" % (T["log_first"], ver))
    vpat = [
        ("README.md", r"\|\s*Version\s*\|\s*v([0-9.]+)"),
        ("README_zh.md", r"当前版本\s*\|\s*v([0-9.]+)"),
        ("CLAUDE.md", r"\|\s*`version`\s*\|\s*`([0-9.]+)`"),
    ]
    for name, pat in vpat:
        m = re.search(pat, docs[name])
        if not m:
            bad += fail("%s 里找不到版本号行（正则 %r）—— 门禁不许靠「没找到就算过」" % (name, pat))
        elif m.group(1) != ver:
            bad += fail("%s 的版本号是 v%s，真源 CFG.version 是 v%s" % (name, m.group(1), ver))

    # R2 每周必刷时刻：把文档那一行里**所有时刻**解析成分钟数，与 CFG.quizMin 逐个对账。
    # 不比较字符串写法：全整点时文档写「13」，有半点时必须写「13:00」（syncDerived 同一判据），
    # 比较格式等于把排版也钉死，而这里要钉的是真值。
    def doc_quiz_minutes(text):
        m = re.search(r"Weekly quiz\s*\|(.*?)\|", text) or re.search(r"每周必刷\s*\|(.*?)\|", text)
        if not m:
            return None
        val = m.group(1)
        bold = re.search(r"\*\*(.+?)\*\*", val)
        seg = bold.group(1) if bold else val
        # 只认「HH:MM」或「N 点」两种时刻写法；表格里的「8 档 / 8 slots」不是时刻。
        # 旧版裸数字正则曾把题号一起吞进来（v5.8.0 实撞，解析出 6 个假时刻）。
        hm = re.findall(r"(\d{1,2}):(\d{2})", seg)
        if hm:
            return [int(h) * 60 + int(mm) for h, mm in hm]
        return [int(h) * 60 for h in re.findall(r"(\d{1,2})\s*点", seg)]

    for name in ("README.md", "README_zh.md"):
        got = doc_quiz_minutes(docs[name])
        if got != T["quizMin"]:
            bad += fail("%s 的每周必刷时刻解析成 %s，真源 CFG.quizMin 是 %s"
                        % (name, " ".join(hhmm(x) for x in (got or [])),
                           " ".join(hhmm(x) for x in T["quizMin"])))

    # R3 眼保健操时刻
    for m in T["eyeMin"]:
        if hhmm(m) not in zh or hhmm(m) not in docs["README.md"]:
            bad += fail("眼操时刻 %s 在 README 两份里没都出现" % hhmm(m))

    # R4 档数与复选框数（每周必刷 8 档 + 眼操 1 组 = 9 行）
    n_pol, n_tot = len(T["quizMin"]), T["total"]
    want_pol = "%d slots" % n_pol
    if want_pol not in docs["README.md"]:
        bad += fail("README.md 的每周必刷档数不是「%s」" % want_pol)
    m = re.search(r"Today's tasks\D{0,20}?(\d+)\s+rows", docs["README.md"])
    if not m:
        bad += fail("README.md 里找不到「Today's tasks: N rows」这一行")
    elif int(m.group(1)) != n_tot:
        bad += fail("README.md 写「%s rows」（=%s 行），实际清单是 %d 行（%d 道题 + %d 组眼操）"
                    % (m.group(1), m.group(1), n_tot, n_pol, len(T["eyeMin"])))
    m = re.search(r"(\d+)\s*行", zh)
    if m and int(m.group(1)) != n_tot:
        bad += fail("README_zh 写「%s 行」，实际清单是 %d 行" % (m.group(1), n_tot))

    # R5 休息窗口 / 间隔 / 补响窗口
    win = "%02d:%02d–%02d:%02d" % (T["restFrom"] // 60, T["restFrom"] % 60,
                                   T["restTo"] // 60, T["restTo"] % 60)
    if win not in zh:
        bad += fail("README_zh 的休息窗口不是「%s」" % win)
    # v6.11.0：间隔不再是可调的分钟数，改成「每整点一次」
    if "every hour on the hour" not in docs["README.md"]:
        bad += fail("README.md 的休息节奏不是「every hour on the hour」")
    if "每个整点" not in zh:
        bad += fail("README_zh 的休息节奏不是「每个整点」")
    if "%d min" % T["catchMin"] not in docs["README.md"]:
        bad += fail("README.md 的补响窗口不是「%d min」" % T["catchMin"])
    # R5b 专题日休息窗口：和工作日窗口是两个数，文档只写一个就是漏了半天日程
    tw = "%02d:%02d–%02d:%02d" % (T["topicRestFrom"] // 60, T["topicRestFrom"] % 60,
                                   T["topicRestTo"] // 60, T["topicRestTo"] % 60)
    if tw not in zh:
        bad += fail("README_zh 的专题日休息窗口不是「%s」" % tw)
    if tw not in docs["README.md"]:
        bad += fail("README.md 的专题日休息窗口不是「%s」" % tw)
    # R5c v6.9.9：按星期分流的专题日时刻必须逐条出现在两套文档里。
    # 只写默认值（15:00）而漏掉周三（19:00），就是「文档说 15 点、页面 19 点才提醒」。
    for d, v in sorted(T.get("topicRestByDay", {}).items()):
        s2 = "%02d:%02d–%02d:%02d" % (v // 60, v % 60, T["topicRestTo"] // 60, T["topicRestTo"] % 60)
        if s2 not in zh:
            bad += fail("README_zh 缺星期 %d 的专题日休息窗口「%s」" % (d, s2))
        if s2 not in docs["README.md"]:
            bad += fail("README.md 缺星期 %d 的专题日休息窗口「%s」" % (d, s2))
    for d, (f, to) in sorted(T.get("topicTaskByDay", {}).items()):
        s2 = "%02d:%02d–%02d:%02d" % (f // 60, f % 60, to // 60, to % 60)
        if s2 not in zh:
            bad += fail("README_zh 缺星期 %d 的专题任务窗口「%s」" % (d, s2))
        if s2 not in docs["README.md"]:
            bad += fail("README.md 缺星期 %d 的专题任务窗口「%s」" % (d, s2))
    # v6.8.0：专题日整点任务已清空（planHours=[]），改由 topicTask* 承载。
    # 「整点档」与「专题日任务」二者至少有一个，否则才是真的配置丢了。
    if len(T["planHours"]) < 2 and not (T.get("topicTaskName") and T.get("topicTaskDays")):
        bad += fail("CFG 既没有整点档（planHours < 2）也没有专题日任务（topicTask*）")

    # R6 休息日（两套语言各认各的写法）
    for d in T["offDays"]:
        if WD_ZH[d] not in zh:
            bad += fail("README_zh 没提到专题日「%s」" % WD_ZH[d])
        if WD_EN[d] not in docs["README.md"]:
            bad += fail("README.md 没提到 topic day「%s」" % WD_EN[d])

    # R7 退役词：讲现状的文档里出现即撒谎（讲历史的行豁免）
    for name in DOCS:
        for ln, line in enumerate(docs[name].split("\n"), 1):
            if HIST.search(line):
                continue
            for w in RETIRED:
                if w in line:
                    bad += fail("%s:%d 讲现状的行里出现退役词「%s」：%s"
                                % (name, ln, w, line.strip()[:64]))

    # R8 门禁条数：README / CLAUDE.md 抄的断言条数必须等于 check.js 真跑出来的数
    n = check_count()
    if n is None:
        print("  GATE-NOT-RUN  跑不动 check.js（%s），断言条数这一项没验成" % NODE)
        bad += 1
    else:
        for name in DOCS:
            for m in re.finditer(r"(\d{3,4})\s*(?:checks|条断言|条）|条\))", docs[name]):
                if int(m.group(1)) != n:
                    bad += fail("%s 写「%s」，check.js 实跑是 %d 条" % (name, m.group(0), n))
    return bad, n


_CHECK_N = None
def check_count():
    """断言条数只有一个来源：真跑一次 check.js 读它自己的收尾输出（不在文档里抄第二份）。
    同一进程内缓存：selftest 会连查 5 次，每次重跑整套 jsdom 只是白烧 5 倍时间。"""
    global _CHECK_N
    if _CHECK_N is not None:
        return _CHECK_N
    if not os.path.exists(NODE):
        return None
    env = dict(os.environ, NODE_PATH=NODE_PATH, PYTHONIOENCODING="utf-8")
    try:
        r = subprocess.run([NODE, CHECK_JS], cwd=ROOT, env=env, capture_output=True, timeout=900)
    except Exception:
        return None
    out = (r.stdout or b"").decode("utf-8", "replace")
    m = re.search(r"全部通过：(\d+) 条断言", out)
    if m:
        _CHECK_N = int(m.group(1))
        return _CHECK_N
    m = re.search(r"失败 \d+ 条 / 共 (\d+) 条", out)
    _CHECK_N = int(m.group(1)) if m else None
    return _CHECK_N


def load_docs():
    d = {}
    for name in DOCS:
        p = os.path.join(ROOT, name)
        if not os.path.exists(p):
            print("  GATE-NOT-RUN  缺文档 %s" % name)
            sys.exit(3)
        d[name] = io.open(p, encoding="utf-8").read()
    return d


def selftest(T):
    """🔴 双向验证：故意喂四条假话，门禁必须逐条抓到（写检查器时最容易造出恒真的它）"""
    docs = load_docs()
    # 专题日休息窗口的默认值与按星期覆盖值都从真源现算（写死 12:00 会在 v6.7.0 之后静默失效 —— 实测踩过）
    _tw_s = ("%02d:%02d" % (T["topicRestFrom"] // 60, T["topicRestFrom"] % 60)) + "\u2013" + \
            ("%02d:%02d" % (T["topicRestTo"] // 60, T["topicRestTo"] % 60))
    _tw_wed = sorted(T.get("topicRestByDay", {}).items())
    _tw_wed_s = (("%02d:%02d" % (_tw_wed[0][1] // 60, _tw_wed[0][1] % 60)) + "\u2013" +
                 ("%02d:%02d" % (T["topicRestTo"] // 60, T["topicRestTo"] % 60))) if _tw_wed else _tw_s
    planted = [
        ("README.md", re.compile(r"(\|\s*Version\s*\|\s*v)[0-9.]+"), r"\g<1>0.0.1", "版本号"),
        ("README.md", re.compile(r"Today's tasks\W{0,20}?\d+( rows)"), r"Today's tasks: 42\g<1>", "清单行数"),
        ("README_zh.md", re.compile(r"每个整点"), "每 99 分钟", "休息节奏（每整点）"),
        ("README.md", re.compile(r"every hour on the hour"), "every 99 min", "英文休息节奏"),
        ("README_zh.md", re.compile(re.escape(_tw_s)), "99:99", "专题日休息窗口"),
        ("README.md", re.compile(re.escape(_tw_wed_s)), "99:99", "周三专题日休息窗口"),
    ]
    caught = 0
    for name, pat, repl, label in planted:
        mutated = dict(docs)
        # 全文替换：同一个数字可能写好几遍（作息表 + 说明 + 专题日），只改第一处
        # 会被别处的真话盖过去 ⇒ 自检假绿（v5.9.0 实撞两条）。
        new, c = pat.subn(repl, mutated[name])
        if not c:
            print("  SELFTEST-FAIL  假话「%s」没植进去（锚点失效，门禁对这一维度其实看不见）" % label)
            continue
        mutated[name] = new
        bad, _ = check_docs(T, mutated)
        if bad:
            caught += 1
            print("  selftest OK    植入「%s」被抓到" % label)
        else:
            print("  SELFTEST-FAIL  植入「%s」却没报出来 —— 这条检查是恒真的" % label)
    return caught == len(planted)


def main():
    T = truth()
    if "--selftest" in sys.argv:
        print("自检：往文档里植假话，门禁必须抓到")
        ok = selftest(T)
        print("自检%s" % ("通过" if ok else "失败"))
        sys.exit(0 if ok else 1)
    docs = load_docs()
    bad, n = check_docs(T, docs)
    print("真源：v%s · 每周必刷 %d 档 · 清单 %d 行 · 工作日休息 %s–%s / 专题日 %s–%s 每整点 · 补响 %d 分钟 · check.js %s 条"
          % (T["version"], len(T["quizMin"]), T["total"], hhmm(T["restFrom"]), hhmm(T["restTo"]),
             hhmm(T["topicRestFrom"]), hhmm(T["topicRestTo"]), T["catchMin"], n))
    if bad:
        print("查出 %d 项文档漂移" % bad)
        sys.exit(1)
    print("文档与真源一致（R1–R8 全过）")
    sys.exit(0)


if __name__ == "__main__":
    main()
