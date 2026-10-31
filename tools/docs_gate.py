#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# ⚠️ 已失效（v4.0.0 起）：本脚本解析的是 v3 架构的符号（var APP / CYCLE_START / EYE_HOURS /
#    REC_TIMES / SLOTS），v4.0.0 全量重写后这些符号一个都不存在了 ⇒ 它在第 57 行就抛
#    「真源解析失败」，从 v4 到 v5.5.0 一次都没真正检查过任何文档。
#    ⇒ **不要以为它在守文档**。要恢复这条门禁得按 CFG（version / enMin / enTypes / eyeMin）
#    重写解析与判据，属已知技术债（v5.5.0 记录在 CHANGELOG）。
"""docs_gate.py —— 文档与真源的一致性门（v3.28.0 全量扫描的产物）。

为什么需要它：本轮扫出的问题 80% 不是代码错，是**文档在说已经过期的现状**
（README.md 整份停在 v3.23.0、README_zh.md 残留 4 处、CLAUDE.md 的派生规律段
仍写 CYCLE_START = WIN_START + 1 / 11 格 / 账本 21 行 / .ics 12·33·35）。
人工扫一轮修不完，而且**下一轮改节奏又会漂移**。

判据来自哪里：全部从 `public/index.html` 现场解析（不硬编码期望值）——
把「15」写进检查器，就等于制造下一个 stale 点。

跑法：
    python tools/docs_gate.py            # 有 FAIL 退出码 1
    python tools/docs_gate.py --selftest # 自检：故意喂一条假话，必须被抓到

⚠️ 自检不是可选项。本仓翻过两次「扫描器自己假绿」（SKILL §3b-1、§3e-1），
   一个报「0 问题」却从未真正匹配过任何东西的检查器，比没有检查器更危险。
"""
import io
import os
import re
import sys

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP_PATH = os.path.join(ROOT, "public", "index.html")
DOCS = ["README.md", "README_zh.md", "CLAUDE.md"]

# 退役层：这些词在「讲现状」的文档里出现就是撒谎
RETIRED = ["听说", "突围", "默写", "错题", "科目写作", "LSNS", "WDS", "DICTS",
           "SUBJECTS", "ERS", "KIND_SEQ", "offMin", "SLOTS",
           # v3.32.0 两层退场：yifu 打勾条（政治大题 / 英语作文）与周三大题层（数/物/化）
           "大题", "YIFU", "BIG_TIPS", "onlyDay"]
# 历史叙述的豁免标记（CLAUDE.md 允许讲历史，README 不允许）
# 历史叙述的豁免标记：讲「曾经」的行允许出现退役词，只有把它们当**现状**说的才算撒谎。
# 本仓的文档约定是用 ~~划掉~~ + 「已于 vX 换成…」保留历史行，那是信息不是假话。
HIST = re.compile(r"v\d+\.\d+|已删|已退场|退场|删除|删层|清掉|下线|已换成|已于|已迁|迁出|历史|历史形态|别加回来|不要再|曾|旧写法|旧版|旧结构|反向断言|不再需要|当时|~~")

# R6 的星期字典：getDay() 口径（0=周日）。文档两种语言都写，所以两套都要认。
WD_ZH = {"周日": 0, "周一": 1, "周二": 2, "周三": 3, "周四": 4, "周五": 5, "周六": 6}
WD_EN = {"sunday": 0, "monday": 1, "tuesday": 2, "wednesday": 3,
         "thursday": 4, "friday": 5, "saturday": 6}


def truth():
    src = io.open(APP_PATH, encoding="utf-8").read()

    def one(pat, label, cast=str):
        m = re.search(pat, src)
        if not m:
            raise SystemExit("真源解析失败：%s（正则 %r）" % (label, pat))
        return cast(m.group(1))

    t = {}
    t["ver"] = one(r"var APP=\{[^}]*ver:'([0-9.]+)'", "APP.ver")
    win = re.search(r"var WIN_START\s*=\s*(\d+)\s*,\s*WIN_END\s*=\s*(\d+)", src)
    assert win, "WIN_START/WIN_END 解析失败"
    t["win_start"], t["win_end"] = int(win.group(1)), int(win.group(2))
    cs = re.search(r"var CYCLE_START\s*=\s*([^;]+);", src)
    assert cs, "CYCLE_START 解析失败"
    t["cycle_start"] = t["win_start"] if "WIN_START" in cs.group(1) else int(re.search(r"\d+", cs.group(1)).group(0))
    ce = re.search(r"var CYCLE_EN_END\s*=\s*(\d+)", src)
    assert ce, "CYCLE_EN_END 解析失败"
    t["en_end"] = int(ce.group(1))
    t["en"] = t["en_end"] - t["cycle_start"]
    t["cn"] = t["win_end"] - t["en_end"]
    t["rec"] = re.findall(r"\{\s*min:\s*(\d+)\*60\+(\d+)", src)
    t["rec_times"] = [int(a) * 60 + int(b) for a, b in t["rec"]]
    eh = re.search(r"var EYE_HOURS\s*=\s*\[([^\]]*)\]", src)
    assert eh, "EYE_HOURS 解析失败"
    t["eye"] = [float(x.strip()) for x in eh.group(1).split(",") if x.strip()]
    # v3.33.0：新增「知识点文档补全」层 —— 它**按星期**排（周一语文 / 周二数学 / …，周六无），
    #   在账本上是**今天那一格**，在 .ics 里是**按星期拆的 N 条**。
    #   两个量必须分开记：`doc_ledger`（账本格数，有/无两种可能）与 `doc_variants`（.ics 条数）。
    #   ⚠️ 真源解析用 DOC_PLAN 的字面结构（`{ dow:N, subj:'…' }`），不写死 6 ——
    #      写死就等于制造下一个 stale 点（本文件开头的纪律）。
    t["doc_variants"] = len(re.findall(r"\{\s*dow:\s*\d+\s*,\s*subj:", src))
    # 文档层的时刻真源 = `var DOC_MIN = 20*60`（不写死，否则又是一个 stale 点）
    _dm = re.search(r"var DOC_MIN\s*=\s*(\d+)\s*\*\s*60", src)
    if not _dm:
        raise SystemExit("真源解析失败：DOC_MIN（R4 的文档层时刻没有尺子）")
    t["doc_min"] = int(_dm.group(1)) * 60
    t["day_total"] = t["en"] + t["cn"] + len(t["rec_times"])
    # 账本 .sbox 格数 = 分母 + 眼操 + 文档今天那一格。
    # 🔴 文档格**只在非休息日存在**（DOC_PLAN 无 dow=6）⇒ 实际有两种取值，
    #    `sbox` 记常规值（有文档格），`sbox_sat` 记周六值；两者都进合法值集合。
    t["sbox"] = t["day_total"] + len(t["eye"]) + 1
    t["sbox_sat"] = t["day_total"] + len(t["eye"])
    # 🔴 v3.30.0：.ics 三档的条数**不再从 label 里抠**。
    #    原来这里 `re.findall(r"\[\d+,'[^']*?(\d+)\s*条")` 读的正是 index.html 里手写的
    #    「精简 11 条 / 标准 30 条 / 全部 31 条」；那三处已改成运行时按 filter+onlyDay 派生，
    #    正则于是抠到空列表，而下游两条判据都写成 `if t["ics"]:` ——
    #    **门禁静默失去这一项检查（绿灯但失明）**。现在：条数由真源算，
    #    另加一条反向检查，不许 label 再把数字写回去。
    ics_hard = re.findall(r"\[\d+,'[^']*?\d+\s*条", src)
    if ics_hard:
        raise SystemExit("index.html 的 .ics 档位 label 又写死了条数（%s）⇒ 改回派生" % ics_hard)
    # 三档条数由真源算出（与 ICS_SCOPES 的三个 filter 一一对应）：
    #   精简 = 眼操 + 背诵 + 英语卷；标准 = FIRE_ALL 非文档部分 + 文档按星期；全部 = 标准 + 眼操
    #   v3.32.0：周三大题层退场 ⇒ 标准档不再叠加任何额外层
    #   v3.33.0：文档层按星期拆成 doc_variants 条 ⇒ 标准/全量各 +doc_variants
    #     （精简档的 filter 是 eye|rec|ejun，**不含 doc** ⇒ 不变）
    t["ics"] = [len(t["eye"]) + len(t["rec_times"]) + t["en"],
                t["day_total"] + t["doc_variants"],
                t["day_total"] + len(t["eye"]) + t["doc_variants"]]
    # 图例格数（`.legend .lg` 的枚数）—— R3 的合法值集合要用
    t["legend"] = len(re.findall(r'<span class="lg"', src))
    # R6 的尺子：默认休息日。真源是配置区的 OFFDAYS_DEFAULT（字符串 '6' 或 '3,6'）。
    #   ⚠️ 这条规则之所以要新增：v3.21.0 把默认从 '3,6' 改成 '6'，而 README_zh 的
    #      「周三和周六是默认休息日」一直活到 v3.31 —— 因为检查器**从来没有查过休息日**。
    od = re.search(r"var OFFDAYS_DEFAULT\s*=\s*'([-\d,]*)'", src)
    if not od:
        raise SystemExit("真源解析失败：OFFDAYS_DEFAULT（R6 没有尺子可量）")
    t["offdays"] = sorted(int(x) for x in od.group(1).split(",") if x != "")
    # 🔴 检查器自检：**先把口径证一遍再拿去查别人**（SKILL §3e-1：三套口径每套都能跑出
    #    一个自洽的数，必须先证明这套口径不会破坏它要数的那个对象）。
    #    首版就是这里翻的车：正则写成 `\{min:` 而源码是 `{ min:`（多一个空格）⇒
    #    背诵解析成 0 条 ⇒ DAY_TOTAL 算出 12 ⇒ 6:30/8:30/21:30 与「15 格」全被误报。
    #    交叉判据：FIRE_ALL = 分母 + 眼操 + 文档按星期，必须等于 .ics 的「全部」档。
    if t["day_total"] != t["en"] + t["cn"] + len(t["rec_times"]) or not t["rec_times"]:
        raise SystemExit("自检失败：背诵层解析为空 ⇒ 检查器口径破坏了要数的对象，别看结论")
    if not t["doc_variants"]:
        raise SystemExit("自检失败：知识点文档层解析为空（DOC_PLAN 的 `{ dow:N, subj:'…' }` 一条都没匹配到）"
                         "⇒ 换了个写法就得同步这里，别看结论")
    if t["ics"] and t["ics"][-1] != t["day_total"] + len(t["eye"]) + t["doc_variants"]:
        raise SystemExit("自检失败：.ics 全部档 %s ≠ 分母 %s + 眼操 %s + 文档 %s ⇒ 有一处正则是假的"
                         % (t["ics"][-1], t["day_total"], len(t["eye"]), t["doc_variants"]))
    return t


def hm(mins):
    return "%d:%02d" % (mins // 60, mins % 60)


def hm0(mins):
    return "%02d:%02d" % (mins // 60, mins % 60)


def check(path, t, lines=None):
    bad = []
    text = lines if lines is not None else io.open(path, encoding="utf-8").read().split("\n")
    en_lo, en_hi = hm(t["cycle_start"] * 60), hm(t["en_end"] * 60 - 60)
    eye_set, rec_set, doc_set = set(), set(), set()
    for m in t["rec_times"]:
        rec_set |= {hm(m), hm0(m)}
    for h in t["eye"]:
        mm = int(round(h * 60))
        eye_set |= {hm(mm), hm0(mm)}
    # v3.33.0：文档层的时刻只有一个（`DOC_MIN`）。文档里的时刻写法必须与之一致，
    #   否则「知识点文档 19:00」这类假话会溜过去。
    dm = t["doc_min"]
    doc_set |= {hm(dm), hm0(dm)}
    # 活跃窗口的两个边界（09:00 / 21:00）是文档里合法出现的钟点：横幅、窗口说明都会写它们。
    # 不放进允许集的话，「背诵 6:30/8:30/21:30 仍会响 · 非提醒时段 21:00–09:00」这类句子
    # 会因为 21:00 紧邻关键词而被误报 —— 误报一次，人就信十分（§3b-1）。
    for edge in (t["win_start"] * 60, t["win_end"] * 60):
        eye_set |= {hm(edge), hm0(edge)}
        rec_set |= {hm(edge), hm0(edge)}
        doc_set |= {hm(edge), hm0(edge)}

    def is_hist(n):
        """本行或**紧邻的上一行**带历史标记 ⇒ 视为在讲曾经，不是在讲现状。
           文档里「⚠️ 连带清掉：DICTS / SUBJECTS …」后面常跟几行清单，
           清单行自己不含版本号，只看本行就会大面积误报。"""
        for idx in (n, n - 1):
            if 1 <= idx <= len(text) and HIST.search(text[idx - 1]):
                return True
        return False
    # 「格数」类断言的合法值集合。凡是从真源派生的计数都在这里，
    # ⚠️ 不是把 12/4/24 当「万金油数字」放过，而是它们**确实有真源**：
    #    整点轮换 12 格（en+cn）、图例 4 格（色名个数）。v3.32.0：yifu 的 12 随层退场移出集合。
    counts = {str(t["day_total"]), str(t["sbox"]), str(t["sbox_sat"]),
              str(t["en"]), str(t["cn"]),
              str(t["en"] + t["cn"]), str(len(t["rec_times"])), str(len(t["eye"])),
              str(t["doc_variants"]), str(len(t["eye"]) + 1),
              str(t["legend"])} \
        | set(str(x) for x in t["ics"])
    # R3 只在**断言句**里查数字：今日/每日/账本/刻度/count/daily 之类主语 + N 格。
    # 散文里的假设句（「分母多出 2 格」「抓错就少 1 格」）不是对现状的声明，
    # 硬查它们只会制造噪声 —— 噪声一大检查器就没人看，等于没有（§3b-1）。
    CLAIM = re.compile(r"今日|每日|每天|全表|账本|刻度|打卡条|count|checkbox|daily|复选框|分母|共\s*$", re.I)
    for n, line in enumerate(text, 1):
        s = line.strip()
        if not s or s.startswith("<!--"):
            continue
        # R1 版本：自称当前版本的行必须等于 APP.ver
        #   ⚠️ 「当前版本 |」这一支是 v3.32.0 补的：README_zh 用中文表头，旧正则只认
        #      [vV]ersion 与 现役 ⇒ README_zh:31 写着 v3.23.0 一路假绿到 v3.31。
        for v in re.findall(r"[vV]ersion\s*\|?\s*v?(\d+\.\d+\.\d+)|现役\s*v?(\d+\.\d+\.\d+)"
                            r"|现役（v(\d+\.\d+\.\d+)|当前版本\s*\|?\s*v?(\d+\.\d+\.\d+)", line):
            got = next((x for x in v if x), None)
            if got and got != t["ver"]:
                bad.append(("R1 版本过期", n, "文档 %s ≠ index.html %s" % (got, t["ver"]), s[:90]))
        for v in re.findall(r"（现役 v(\d+\.\d+\.\d+)）", line):
            if v != t["ver"]:
                bad.append(("R1 版本过期", n, "文档 %s ≠ index.html %s" % (v, t["ver"]), s[:90]))
        # R2 退役层词：讲历史的行豁免（~~划掉~~ / 「已于 vX 换成…」/ 「别加回来」）
        # ⚠️ ASCII 符号必须**整词匹配**：裸子串会把现役的 `SLOTS_BY_HOUR` / `EYE_TIPS`
        #    当成已退役的 `SLOTS` 报出来 —— 检查器自己造出来的假红，比漏报更消耗信任。
        for w in RETIRED:
            hit = re.search(r"\b%s\b" % re.escape(w), s) if w.isascii() else (w in s)
            if hit and not is_hist(n):
                bad.append(("R2 把退役层当现状说：%s" % w, n, "", s[:90]))
        # R3 格数：只查断言句
        for num in re.findall(r"(\d+)\s*(?:格|boxes|checkboxes|个复选框|个格子)", s):
            if not CLAIM.search(s):
                continue
            if num not in counts and not is_hist(n):
                bad.append(("R3 格数 %s 不在真源集合 %s" % (num, sorted(counts)), n, "", s[:90]))
        # R4 时刻：只在「关键词紧贴着一串时刻」时校验（否则文档里的整点区间会被大面积误报，
        #    噪声一大就没人看 ⇒ 检查器等于没有）
        for kw, allowed in (("眼操", eye_set), ("眼保健操", eye_set), ("eye", eye_set),
                            ("背诵", rec_set), ("recit", rec_set),
                            # v3.33.0：文档层也必须能被量到时刻（否则「文档 19:00」这种假话无门禁）
                            ("知识点文档", doc_set)):
            for m in re.finditer(kw + r"[^0-9]{0,6}((?:\d{1,2}:\d{2})(?:\s*(?:/|、)\s*\d{1,2}:\d{2})*)", s, re.I):
                # ⚠️ R4 **不套用上一行豁免**（与 R2 相反）：「眼操 14:00 / 20:00 两点」是
                #    一个自足的时刻断言，不需要上下文就能判真假；
                #    借上一行的版本号豁免，会把散文项目符号里的假时刻整条放过（实测漏过 README_zh:116）。
                if HIST.search(s):
                    continue
                for tm in re.findall(r"\d{1,2}:\d{2}", m.group(1)):
                    if tm not in allowed:
                        bad.append(("R4「%s」旁的时刻 %s 不在真源 %s" % (kw, tm, sorted(allowed)), n, "", s[:90]))
        # R5 .ics 三档条数（v3.32.0 补）：讲「导几条」的行必须等于由真源算出的三档。
        #   旧版只有 R3 的「格/boxes」口径 ⇒ README.md 的「11 / 30 / 31 events」与
        #   README_zh 的「8 / 11 / 19 条」全都不在射程里，两处各错了几个版本没人知道。
        #   ⚠️ 尾向断言 `(?!\s*/\s*\d)` 是必需的：不然「10 / 15 / 20 / 30 分钟」会被切成 10/15/20。
        if re.search(r"\.ics|三档|scopes?", s, re.I):
            for m in re.finditer(r"(?<![\d/])(\d+)\s*/\s*(\d+)\s*/\s*(\d+)(?!\s*/\s*\d)", s):
                got = [int(m.group(i)) for i in (1, 2, 3)]
                if got != t["ics"] and not is_hist(n):
                    bad.append(("R5 .ics 三档 %s ≠ 真源 %s" % (got, t["ics"]), n, "", s[:90]))
        # R6 默认休息日（v3.32.0 补）：自称「默认…休息日」的句子，星期集合必须等于 OFFDAYS_DEFAULT。
        #   只在同一行同时出现「默认」与「休息日 / rest day」时才立案 —— 否则
        #   「写死过周三六休」这类讲历史的句子会被大面积误报（误报比漏报更消耗信任，§3b-1）。
        if "默认" in s and re.search(r"休息日|rest day", s, re.I):
            found = set()
            low = s.lower()
            for name, idx in WD_ZH.items():
                if name in s:
                    found.add(idx)
            for name, idx in WD_EN.items():
                if name in low:
                    found.add(idx)
            if found and found != set(t["offdays"]) and not is_hist(n):
                bad.append(("R6 默认休息日写的是 %s，真源是 %s"
                            % (sorted(found), t["offdays"]), n, "", s[:90]))
    return bad


def main():
    t = truth()
    print("真源（现场解析自 index.html）：v%s · 英语卷 %d（%s 起）· 语文卷 %d · 背诵 %s · 眼操 %s · 知识点文档 %s（%d 条/周）· DAY_TOTAL %d · sbox %d（周六 %d）· .ics %s"
          % (t["ver"], t["en"], hm(t["cycle_start"] * 60), t["cn"],
             "/".join(hm(m) for m in t["rec_times"]),
             "/".join(hm(int(round(h * 60))) for h in t["eye"]),
             hm(t["doc_min"]), t["doc_variants"], t["day_total"], t["sbox"], t["sbox_sat"], t["ics"]))
    total = 0
    selftest_failed = "--selftest" in sys.argv
    for d in DOCS:
        p = os.path.join(ROOT, d)
        if not os.path.exists(p):
            print("跳过（文件不存在）：%s" % d)
            continue
        bad = check(p, t)
        total += len(bad)
        print("%-14s %s%d 条 FAIL" % (d, "0 · 全部一致" if not bad else "", len(bad)))
        for rule, n, hint, s in bad:
            print("   FAIL | %s:%d | %s%s | %s" % (d, n, rule, (" | " + hint) if hint else "", s))
    if "--selftest" in sys.argv:
        fake = ["Version | v0.0.1", "今日 99 格", "眼操 10:30 / 15:30 两组",
                # v3.33.0：新增两条 —— 文档层时刻（R4）与旧的 .ics 条数（R5）。
                # ⚠️ 必须插在**中间**：R5 会看上一行是否带历史标记，而 `v\d+\.\d+` 也算标记 ⇒
                #    排在版本行后面会被「豁免」掉（本文件末尾那条注释讲的正是这个）。
                "知识点文档 19:00 一格",                 # R4：文档层只有一个时刻（20:00）
                "知识点文档三档范围 11 / 15 / 16 条",     # R5：v3.33.0 前的旧条数
                "英语听说 11:00 起",
                "每日大题 · 交替做 12 格",   # v3.32.0：新退役词必须真的能红
                "三档范围 8 / 11 / 19 条",              # R5：旧的 .ics 条数
                "周三和周六是默认休息日",                # R6：v3.21.0 之前就过期的说法
                "当前版本 | v0.0.2"]                    # R1 中文表头那一支
        # ⚠️ 顺序是判据的一部分：is_hist 会看**上一行**，而 `v\d+\.\d+` 也算历史标记 ——
        #    把带版本号的假话排在待查行前面，会让上一条假话被上一行「豁免」掉（实测踩到，
        #    表现为「喂 8 条只抓到 7 条」）。自检失败先查是不是这个，别急着改判据。
        got = check("README.md", t, lines=fake)
        ok = len(got) >= 10
        print("自检：%s（喂 10 条假话，抓到 %d 条）" % ("OK" if ok else "**检查器不可信**", len(got)))
        for rule, n, hint, s in got:
            print("   抓到 | %s | %s" % (rule, s[:60]))
        selftest_failed = not ok
    print("合计 %d 条 FAIL" % total)
    return 1 if (total or selftest_failed) else 0


if __name__ == "__main__":
    sys.exit(main())
