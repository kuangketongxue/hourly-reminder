#!/usr/bin/env python3
"""tools/publish.py —— 逐文件推到 GitHub（走 Contents API），触发 Pages 部署

为什么不用 `git push`：本机无 VPN，`github.com:22/443` 直连常年超时，
而 `api.github.com` 是通的。⇒ 发布走 `gh api -X PUT .../contents/<path>`。

为什么逐文件而不是建一个 commit：Contents API 一次只能写一个文件。
每次 PUT 都会触发一次 Actions，**只有最后一条真跑完**（并发组 deploy-<ref>，
cancel-in-progress: false）；最后一次提交的树里包含前面所有文件，所以最终部署是全的。

用法：
  python tools/publish.py                     # 推「部署所需的最小集」：public/ 下有改动的文件
  python tools/publish.py --all               # 连同 docs / tools 一起推（仓库与线上对齐）
  python tools/publish.py public/index.html   # 只推指定文件

⚠️ 推完必须**核对内容而不是状态**：`curl 线上 | md5sum` 与本地对齐。
   Actions 显示绿 ≠ 边缘缓存已经换掉。
"""
import base64
import hashlib
import io
import json
import os
import re
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
GH = r'C:\Program Files\GitHub CLI\gh.exe'
REPO = 'kuangketongxue/hourly-reminder'
BRANCH = 'main'

# 部署最小集：只有 public/ 会被 wrangler 传上去，改这里才会影响线上
# ⚠️ v6.5.0 起 CSS 引的是 `背景图片.webp`，但本地 public/ 长期只有 jpg（webp 只在线上）——
#    2026-12-21 从线上补回本地，并把它加进部署集，否则下次部署会把线上那张 webp 冲掉。
DEPLOY_FILES = [
    'public/index.html', 'public/logo.png',
    'public/背景图片.webp', 'public/背景图片.jpg',
    # v6.9.1 补：index.html 第 4629 行 `navigator.serviceWorker.register('sw.js')`，
    # 少了它线上离线缓存直接 404。本地曾误删过这个文件，必须钉进部署集。
    'public/sw.js',
]
# 仓库对齐集：不参与部署，但仓库不该在说谎（门禁脚本 / 文档 / 工具）
DOC_FILES = [
    # v6.17.0：.gitignore 也钉进对齐集 —— 只改本地不改远端，下个机器上照样是 git status 噪音。
    '.gitignore',
    'CHANGELOG.md', 'CLAUDE.md', 'README.md', 'README_zh.md',
    'tools/check.js', 'tools/axe_audit.js', 'tools/audit_v4.js',
    'tools/docs_gate.py', 'tools/scan_offline.py', 'tools/smoke.js',
    'tools/hidden_probe.js', 'tools/publish.py', 'tools/git-hooks/pre-commit',
    'tools/shot.js', 'tools/measure.js', 'tools/bell.js',
    'tools/fetch_songs.py',
    'tools/prep_bg.js', 'tools/prep_logo.js', 'tools/pxprobe.js',
    'tools/verify_690.js', 'tools/snapshot.js',
]


def run(args, stdin=None):
    p = subprocess.run([GH] + args, input=stdin, capture_output=True,
                       encoding='utf-8', shell=False)
    return p.returncode, p.stdout, p.stderr


def get_sha(path):
    code, out, err = run(['api', f'repos/{REPO}/contents/{path}', '--jq', '.sha'])
    if code == 0:
        return out.strip().strip('"')
    return None   # 不存在或 404


def read_back(path):
    """取回远端该文件的实际字节。用来证明「真的落地了」，而不是「请求成功」。"""
    code, out, err = run(['api', f'repos/{REPO}/contents/{path}',
                          '--jq', '.content'])
    if code != 0:
        return None
    b64 = out.strip().strip('"').replace('\n', '').replace('\r', '')
    try:
        return base64.b64decode(b64)
    except Exception:
        return None


def put(path, message):
    # 🔴 2026-12-03 实撞：在 Windows 上按习惯写 `public\index.html`，gh 会把反斜杠原样带进
    #    Contents API 的路径 ⇒ 提交上去的不是 public/index.html，而是一个名叫 "public\index.html"
    #    的野文件；因为「回读」也用同一个错路径，居然还能比对成功、打 ✓，线上则纹丝不动。
    #    ⇒ 路径入口统一转成正斜杠，回读也用规范化后的路径。
    path = path.replace('\\', '/')
    full = os.path.join(ROOT, path.replace('/', os.sep))
    if not os.path.exists(full):
        print(f'  ✗ 缺文件 {path}')
        return False
    raw = open(full, 'rb').read()
    body = {
        'message': message,
        'content': base64.b64encode(raw).decode('ascii'),
        'branch': BRANCH,
    }
    sha = get_sha(path)
    if sha:
        body['sha'] = sha
    # 🔴 2026-12-03：原来走 `--input -`（JSON 从 stdin 灌进去）——实测会**静默截断**：
    #    gh 返回了 commit sha、脚本打了 ✓，但远端 blob 仍是上一版内容（240476B vs 本地 242409B）。
    #    改成落一个临时 payload 文件再 `--input <file>`，并且**PUT 完立刻回读比对 md5**，
    #    比对不上就当失败返回 False。返回状态码只证明请求发出去了，不证明内容落地。
    payload = os.path.join(ROOT, '_gen', '_payload.json')
    os.makedirs(os.path.dirname(payload), exist_ok=True)
    with io.open(payload, 'w', encoding='utf-8') as f:
        f.write(json.dumps(body))
    code, out, err = run(
        ['api', '-X', 'PUT', f'repos/{REPO}/contents/{path}', '--input', payload])
    if code != 0:
        print(f'  ✗ {path}  {err.strip()[:160]}')
        return False
    try:
        commit = json.loads(out)['commit']['sha'][:8]
    except Exception:
        commit = '?'
    md5 = hashlib.md5(raw).hexdigest()
    back = read_back(path)
    if back is None or hashlib.md5(back).hexdigest() != md5:
        got = 'no-content' if back is None else f'{len(back)}B md5={hashlib.md5(back).hexdigest()[:8]}'
        print(f'  ✗ {path}  远端没落地（本地 {len(raw)}B md5={md5[:8]} / 远端 {got}）commit={commit}')
        return False
    print(f'  ✓ {path}  {len(raw)/1024:.1f}KB  md5={md5[:8]}  commit={commit}  （已回读一致）')
    return True


def release_label():
    """提交信息里的版本号与一句话，现场从真源（CFG.version + LOG 首条）取。

    🔴 这里原本硬编码 'v5.0.0 · 视觉重做 + 合成提示音 + 分段明细' —— 于是 v5.0.1 起
       每一次发布都在 git 历史里自称 v5.0.0（2026-10-29 发 v5.4.1 时撞到，8 个 commit
       全被标成 v5.0.0）。这正是本仓反复踩的「第二份手抄真值」，只不过抄在了发布工具里。
    ⚠️ 解析不出来就**直接停**，不许退回一个看着正常的默认值 —— 那等于再造一个假 v5.0.0。
    """
    html = io.open(os.path.join(ROOT, 'public', 'index.html'), encoding='utf-8').read()
    m = re.search(r"version:\s*'([0-9.]+)'", html)
    if not m:
        raise SystemExit('!! 真源解析失败：CFG.version（public/index.html）—— 拒绝用写死的版本号发版')
    ver = 'v' + m.group(1)
    lm = re.search(r"var LOG\s*=\s*\[\s*\{\s*v:'(v[0-9.]+)'[^}]*?n:'([^']*)'", html)
    if not lm:
        raise SystemExit('!! 真源解析失败：LOG 首条 —— 拒绝编一句发布描述')
    if lm.group(1) != ver:
        raise SystemExit('!! 版本对不上：CFG.version=' + ver + ' 而 LOG 首条=' + lm.group(1)
                         + ' —— 发版前先对齐（四处交叉对账，提交信息是第五处）')
    first = re.split(r'[。；:：]', lm.group(2))[0].strip()
    summary = first if len(first) <= 46 else first[:45] + '…'
    return ver + ' · ' + summary


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    all_files = '--all' in sys.argv
    if args:
        files = args
    elif all_files:
        files = DEPLOY_FILES + DOC_FILES
    else:
        files = DEPLOY_FILES

    msg = release_label() + '（' + ', '.join(
        os.path.basename(f) for f in files[:3]) + '）'
    print(f'推 {len(files)} 个文件 → {REPO}@{BRANCH}')
    ok = 0
    for f in files:
        if put(f, msg):
            ok += 1
    print(f'完成 {ok}/{len(files)}')
    print('⚠️ 接着核对内容：curl https://hourly-reminder.pages.dev/ | md5sum')
    return 0 if ok == len(files) else 1


if __name__ == '__main__':
    sys.exit(main())
