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
import json
import os
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
GH = r'C:\Program Files\GitHub CLI\gh.exe'
REPO = 'kuangketongxue/hourly-reminder'
BRANCH = 'main'

# 部署最小集：只有 public/ 会被 wrangler 传上去，改这里才会影响线上
DEPLOY_FILES = ['public/index.html', 'public/logo.png', 'public/背景图片.jpg']
# 仓库对齐集：不参与部署，但仓库不该在说谎（门禁脚本 / 文档 / 工具）
DOC_FILES = [
    'CHANGELOG.md', 'CLAUDE.md', 'README.md', 'README_zh.md',
    'tools/check.js', 'tools/axe_audit.js',
    'tools/shot.js', 'tools/measure.js', 'tools/bell.js',
    'tools/prep_bg.js', 'tools/prep_logo.js', 'tools/pxprobe.js',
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


def put(path, message):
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
    code, out, err = run(
        ['api', '-X', 'PUT', f'repos/{REPO}/contents/{path}', '--input', '-'],
        stdin=json.dumps(body))
    if code != 0:
        print(f'  ✗ {path}  {err.strip()[:160]}')
        return False
    try:
        commit = json.loads(out)['commit']['sha'][:8]
    except Exception:
        commit = '?'
    md5 = hashlib.md5(raw).hexdigest()[:8]
    print(f'  ✓ {path}  {len(raw)/1024:.1f}KB  md5={md5}  commit={commit}')
    return True


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    all_files = '--all' in sys.argv
    if args:
        files = args
    elif all_files:
        files = DEPLOY_FILES + DOC_FILES
    else:
        files = DEPLOY_FILES

    msg = 'v5.0.0 · 视觉重做 + 合成提示音 + 分段明细（' + ', '.join(
        os.path.basename(f) for f in files[:3]) + ')'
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
