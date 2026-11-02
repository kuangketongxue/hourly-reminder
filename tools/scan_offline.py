#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""v4 离线静态扫描（v4.3.0 起入仓；CSS 规则用括号配平切分，注释里的花括号不会破坏配平）（不碰浏览器）：CSS 变量 / 死类名 / z-index / reduced-motion / 对比度

纪律（hourly-reminder-ops §3e-1、§3b-1）：
  · CSS 解析用**括号配平**，不用 `re.finditer(r'(^|\\})…')` —— 后者会吃掉上一条规则的右花括号，
    结构性「隔一条漏一条」，报出来的「0 漏网」是假的；
  · 不剥注释再配平（本仓注释里有字面花括号，剥了会彻底不配平）；
  · 对比度用离线 WCAG 计算（改 CSS 前就能筛掉不达标的项）。
"""
import io
import os
import re
import sys
import json

P = sys.argv[1] if len(sys.argv) > 1 else "public/index.html"
src = io.open(P, encoding="utf-8").read()

m = re.search(r"<style>(.*?)</style>", src, re.S)
CSS = m.group(1)
js = "\n".join(re.findall(r"<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)</script>", src))
body = src[:m.start()] + src[m.end():]

out = {}


# ---------------- 顶层规则切分（括号配平，跳过字符串与注释） ----------------
def split_rules(css):
    rules = []          # (selector, body, is_at)
    i, n = 0, len(css)
    depth = 0
    buf = ""
    sel_start = 0
    in_comment = False
    while i < n:
        c = css[i]
        if in_comment:
            if css.startswith("*/", i):
                in_comment = False
                i += 2
                continue
            i += 1
            continue
        if css.startswith("/*", i):
            in_comment = True
            i += 2
            continue
        if c == "{":
            if depth == 0:
                sel = re.sub(r"/\*[\s\S]*?\*/", "", css[sel_start:i]).strip()
                start = i + 1
            depth += 1
        elif c == "}":
            depth -= 1
            if depth == 0:
                rules.append((sel, css[start:i]))
                sel_start = i + 1
        i += 1
    return rules


rules = split_rules(CSS)
out["rules_total"] = len(rules)
at_rules = [(s, b) for s, b in rules if s.startswith("@")]
plain = [(s, b) for s, b in rules if not s.startswith("@")]
out["at_rules"] = [s.split("\n")[0][:40] for s, _ in at_rules]

# ---------------- 1. CSS 变量：定义 vs 使用 ----------------
# 🔴 只看 <style> 会漏掉两类真源：JS 里 style.setProperty('--x', v) 也是**定义**，
#    JS 拼出来的内联 style="…var(--x)" 也是**使用**。v5.4.1 实测：分段条那根
#    「现在」指针 --now 由 renderDayStrip 逐秒赋值，只扫 CSS 就把它报成「未定义变量」。
defined = set(re.findall(r"(--[a-z0-9-]+)\s*:", CSS))
defined |= set(re.findall(r"setProperty\(\s*['\"](--[a-z0-9-]+)", js))
used = set(re.findall(r"var\((--[a-z0-9-]+)", CSS))
used |= set(re.findall(r"var\((--[a-z0-9-]+)", js))
out["var_defined"] = len(defined)
out["var_unused"] = sorted(defined - used)
out["var_undefined"] = sorted(used - defined)

# ---------------- 2. 死类名（CSS 里定义、HTML/JS 里从不出现） ----------------
css_classes = set()
for sel, _b in plain:
    for c in re.findall(r"\.([A-Za-z][\w-]*)", sel):
        css_classes.add(c)
# 🔴 v5.6.0 修：原本用 src（整份源码，**含 CSS 自身**）判断「有人提到这个类名」，
#    而类名本来就是从 CSS 的选择器里收集来的 ⇒ 每条都能匹配到自己 ⇒ dead 恒为空，
#    这条门禁从写下起从未报出过任何东西（与 audit_v4 的 .lbl、smoke 的 LOG 守卫同族）。
#    正解是用 body（已剥掉 <style> 的那一份）：只有 HTML/JS 真的用到才算活着。
live_text = body
dead = []
for c in sorted(css_classes):
    # 命中形式：class="... c ..." / classList.add('c') / querySelector('.c') / 'c' 出现在 JS
    pat = re.compile(r"(?<![\w-])" + re.escape(c) + r"(?![\w-])")
    if not pat.search(live_text):
        dead.append(c)
out["css_classes"] = len(css_classes)
out["dead_classes"] = dead

# ---------------- 3. z-index 表 ----------------
z = []
for sel, b in plain:
    mm = re.search(r"z-index\s*:\s*(-?\d+)", b)
    if mm:
        z.append((int(mm.group(1)), sel.strip().split("\n")[-1][:60]))
out["zindex"] = sorted(z)

# ---------------- 4. reduced-motion 覆盖（顶层 + @media 内） ----------------
rm = [b for s, b in at_rules if "prefers-reduced-motion" in s]
rm_body = "\n".join(rm)
motion_subjects = []
for sel, b in plain:
    if re.search(r"(?:^|[;\s])(animation|transition)\s*:", b):
        for part in sel.split(","):
            part = part.strip()
            if part and not re.match(r"^(from|to|\d+%)", part) and ":" not in part:
                motion_subjects.append(part)
# @media 内规则也算主体
for sel, b in at_rules:
    if "prefers-reduced-motion" in sel:
        continue
    if sel.startswith("@media") or sel.startswith("@supports"):
        for s2, b2 in split_rules(b):
            if re.search(r"(?:^|[;\s])(animation|transition)\s*:", b2):
                for part in s2.split(","):
                    part = part.strip()
                    if part:
                        motion_subjects.append(part)
uniq = sorted(set(motion_subjects))
# 🔴 修 v1 的假阳性：`@media(prefers-reduced-motion:reduce){*{transition:none;animation:none}}`
#    这一条就覆盖了**所有**主体，而 v1 只在 media 块里找类名 ⇒ 把「写了 *」误报成"未覆盖"。
#    判据改成：先看通用规则声明了哪些属性，只有「通用规则没管到的属性」才继续按类名找。
uni_props = set()
for um in re.finditer(r"(?:^|[{;\s])(transition|animation)\s*:", rm_body):   # `{` 也要算边界：*{transition:…}
    uni_props.add(um.group(1))
uni_sel = bool(re.search(r"\*\s*\{", rm_body))
miss = []
for s in uniq:
    props = set()
    for sel2, b2 in plain:
        if s in [x.strip() for x in sel2.split(",")]:
            for pm in re.finditer(r"(?:^|[{;\s])(transition|animation)\s*:", b2):
                props.add(pm.group(1))
    if not props:
        props = {"transition", "animation"}
    left = {p for p in props if not (uni_sel and p in uni_props)}
    if not left:
        continue
    ks = re.findall(r"\.([A-Za-z][\w-]*)", s)
    key = "." + ks[-1] if ks else s
    if key not in rm_body:
        miss.append(s)
out["motion_subjects"] = len(uniq)
out["motion_uncovered"] = miss

# ---------------- 5. 对比度（离线 WCAG） ----------------
def lin(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4


def L(rgb):
    r, g, b = rgb
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)


def cr(fg, bg):
    a, b = L(fg), L(bg)
    hi, lo = max(a, b), min(a, b)
    return (hi + 0.05) / (lo + 0.05)


def hx(s):
    s = s.lstrip("#")
    return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))


def over(fg, a, bg):
    return tuple(fg[i] * a + bg[i] * (1 - a) for i in range(3))


# 卡片底 = rgba(26,21,15,.82) 叠在场景渐变上；实测 v4 卡片合成色约 rgb(30,25,19)
CARD = (30, 25, 19)
SHEET = (26, 26, 26)  # 设置抽屉实际底（.sheet 自绘）
pairs = [
    ("--parch 正文", hx("#f4ecd9"), CARD, 4.5),
    ("--muted 小字", hx("#a99d8b"), CARD, 4.5),
    ("--muted-2 更小字", hx("#8e8272"), CARD, 4.5),
    ("--brass-lt 高亮", hx("#e8c95f"), CARD, 4.5),
    ("--amber 过点", hx("#c48a3e"), CARD, 4.5),
    ("--green 完成", hx("#5f9e5a"), CARD, 4.5),
    ("--violet 英语卷", hx("#8d7ad6"), CARD, 4.5),
]
out["contrast"] = [{"pair": n, "ratio": round(cr(f, b), 2), "need": need,
                    "pass": cr(f, b) >= need} for n, f, b, need in pairs]

# ---------------- 6. 触控目标（静态：显式小于 24px 的） ----------------
small = []
for sel, b in plain:
    mw = re.search(r"(?:^|[;\s])width\s*:\s*(\d+(?:\.\d+)?)px", b)
    mh = re.search(r"(?:^|[;\s])height\s*:\s*(\d+(?:\.\d+)?)px", b)
    if mw and mh:
        w, h = float(mw.group(1)), float(mh.group(1))
        if min(w, h) < 24 and ("button" in sel or "btn" in sel or "row" in sel or "sw" in sel):
            small.append((sel.strip()[:50], w, h))
out["small_targets_declared"] = small

print(json.dumps(out, ensure_ascii=False, indent=1))
