# -*- coding: utf-8 -*-
"""从 B 站收藏夹 API 拉全量视频，生成 SONGS 数组。

v6.9.3（2026-12-22）口径：
  · 收藏夹「流程」= 用户说的「B 站收藏夹」，fid 3648313921 / media_id 3648313921；
  · 全量抓取（ps 上限 20，翻页到 has_more=0），按 bvid 去重；
  · 眼保健操 BV14Y4y1N7PW 只是恰好被收进收藏夹，不是歌 —— 从歌单里剔除（它另有 EYE_VIDEO）；
  · 失效条目（无 bvid / invalid 标记）剔除，避免点开是错误页。

产出（写在仓库根目录，与 public/index.html 同级）：
  _songs_raw.json  全量明细（bvid/title/duration/upper/ctime）
  _songs_js.txt    `var SONGS = [ … ];` 片段，直接替换 index.html 里的那一段

用法：python tools/fetch_songs.py
"""
import json, io, os, sys, time, urllib.request, urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MEDIA_ID = 3648313921
UID = 529362421
EYE = 'BV14Y4y1N7PW'          # 眼保健操：收藏夹里的非歌条目
UA = ('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36')


def get(url):
    req = urllib.request.Request(url, headers={
        'User-Agent': UA,
        'Referer': 'https://space.bilibili.com/%d/favlist?fid=%d' % (UID, MEDIA_ID),
        'Accept': 'application/json, text/plain, */*',
    })
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode('utf-8'))


def short(title, n=44):
    """截断标题，尽量不在半个词中间断（中英混排按字符数即可）。"""
    t = title.replace('\n', ' ').strip()
    if len(t) <= n:
        return t
    return t[:n] + '…'


medias = []
pn = 1
while True:
    q = urllib.parse.urlencode({
        'media_id': MEDIA_ID, 'pn': pn, 'ps': 20, 'keyword': '',
        'order': 'mtime', 'type': 0, 'tid': 0, 'platform': 'web',
    })
    url = 'https://api.bilibili.com/x/v3/fav/resource/list?' + q
    for attempt in range(3):
        try:
            d = get(url)
            break
        except Exception:
            if attempt == 2:
                raise
            time.sleep(2)
    if d.get('code') != 0:
        print('API code=%s msg=%s' % (d.get('code'), d.get('message')))
        sys.exit(1)
    data = d['data']
    batch = data.get('medias') or []
    for m in batch:
        bvid = m.get('bvid') or ''
        if not bvid:
            continue
        if m.get('invalid'):            # 已失效（UP 删稿 / 审核）——点开是错误页
            continue
        medias.append({
            'bvid': bvid,
            'title': m.get('title') or '',
            'duration': m.get('duration') or 0,
            'upper': (m.get('upper') or {}).get('name') or '',
            'ctime': m.get('ctime') or 0,
            'type': m.get('type'),
        })
    has_more = (data.get('has_more') or 0)
    print('page %d -> %d items (has_more=%s)' % (pn, len(batch), has_more))
    if not has_more or not batch:
        break
    pn += 1
    time.sleep(0.4)

# 去重（同一 bvid 只留一条）
seen = {}
out = []
for m in medias:
    if m['bvid'] in seen:
        continue
    seen[m['bvid']] = 1
    out.append(m)

before = len(out)
out = [m for m in out if m['bvid'] != EYE]
print('total raw=%d unique=%d after_exclude_eye=%d' % (len(medias), before, len(out)))

with io.open(os.path.join(ROOT, '_songs_raw.json'), 'w', encoding='utf-8') as f:
    json.dump(out, f, ensure_ascii=False, indent=1)

# 生成 JS 数组（标题里的反斜杠 / 单引号转义，避免把页面脚本截断）
lines = []
for m in out:
    b = m['bvid']
    t = short(m['title'])
    t_js = t.replace('\\', '\\\\').replace("'", "\\'")
    lines.append("  ['%s', '%s']," % (b, t_js))
js = 'var SONGS = [\n' + '\n'.join(lines) + '\n];'
with io.open(os.path.join(ROOT, '_songs_js.txt'), 'w', encoding='utf-8', newline='\n') as f:
    f.write(js)
print('wrote _songs_js.txt (%d bytes, %d songs)' %
      (os.path.getsize(os.path.join(ROOT, '_songs_js.txt')), len(out)))
