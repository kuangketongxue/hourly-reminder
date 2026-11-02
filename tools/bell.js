/* tools/bell.js —— 提示音的离线合成 / 测量（和页面里用的是同一套数学）
 *
 * 为什么是合成而不是采样文件：
 *   ① 单文件离线页面，一个 3 秒 44.1k 的 WAV 就是 260KB，得先有编码器（本机没有 ffmpeg）；
 *   ② 钟声的关键不是音色库，而是**分音的频率比 + 各自的衰减**，这两样用振荡器求和
 *      可以做到和采样几乎一样的听感，而且能自由调「多响 / 多长 / 多贵」。
 *
 * 声学模型（不是随便找几个正弦叠一起）：
 *   青铜碗 / 铃 的振动模态是**非谐**的，分音比接近 1 : 2.0 : 2.76 : 4.16 : 5.43，
 *   而且高次分音衰减得快得多（能量往高频跑、高频先死）—— 这是「金属味」的来源；
 *   纯正弦等比叠加听起来像电子门铃，就是因为缺了这一条。
 *   每个分音再拆成相差 0.25% 的一对，产生缓慢的拍频（beating），
 *   这是真钟「余音在呼吸」的感觉，也是合成钟最容易漏掉的一步。
 *
 * 用法：
 *   node tools/bell.js --check          只测量，不写文件
 *   node tools/bell.js --wav out.wav task|rest
 */
'use strict';
const fs = require('fs');

const SR = 44100;

/* 分音表：[频率比, 振幅, 衰减时间常数(秒), 起振(秒)] */
const VOICES = {
  /* 到点：先高后低的一对钟声（纯四度下行），庄重、不刺耳 */
  task: {
    gain: 0.92, tail: 2.9,
    strikes: [
      { at: 0.00, f0: 523.25, amp: 1.00,
        partials: [[0.5, 0.16, 3.2], [1, 0.92, 2.1], [2.00, 0.44, 1.35],
                   [2.76, 0.22, 0.95], [4.16, 0.13, 0.55], [5.43, 0.07, 0.35]] },
      { at: 0.62, f0: 392.00, amp: 0.78,
        partials: [[0.5, 0.20, 3.6], [1, 0.95, 2.5], [2.00, 0.40, 1.5],
                   [2.76, 0.20, 1.0], [4.16, 0.11, 0.6], [5.43, 0.06, 0.38]] }
    ]
  },
  /* 休息：单声水晶铃，亮、短、轻 —— 它一天要响 36 次，不能和到点一样重 */
  rest: {
    gain: 0.52, tail: 1.5,
    strikes: [
      { at: 0.00, f0: 1318.51, amp: 1.00,
        partials: [[1, 0.90, 0.85], [2.01, 0.34, 0.45], [3.02, 0.16, 0.28],
                   [4.05, 0.08, 0.18], [5.12, 0.04, 0.12]] }
    ]
  }
};

function renderVoice(spec, sr) {
  const n = Math.ceil(spec.tail * sr);
  const out = new Float32Array(n);
  for (const st of spec.strikes) {
    const off = Math.floor(st.at * sr);
    for (const [ratio, amp, tau] of st.partials) {
      const f = st.f0 * ratio;
      /* 一对相差 0.25% 的振荡器 → 拍频（真钟的余音会「呼吸」） */
      for (const d of [-0.00125, 0.00125]) {
        const w = 2 * Math.PI * f * (1 + d) / sr;
        const a = amp * st.amp * 0.5;
        const decay = Math.exp(-1 / (tau * sr));
        let env = a, phase = Math.random() * 0;
        for (let i = 0; i < n - off; i++) {
          /* 前 4ms 起振，避免 click；之后是指数衰减 */
          const t = i / sr;
          const atk = t < 0.004 ? t / 0.004 : 1;
          out[off + i] += env * atk * Math.sin(w * i + phase);
          env *= decay;
          if (env < 1e-5) break;
        }
      }
    }
    /* 击槌的瞬态：3ms 低通噪声，只给「敲上去」的那一下 */
    const hit = Math.floor(0.006 * sr);
    let lp = 0;
    for (let i = 0; i < hit && off + i < n; i++) {
      lp += ((Math.random() * 2 - 1) - lp) * 0.35;
      out[off + i] += lp * 0.30 * spec.gain * (1 - i / hit);
    }
  }
  return out;
}

/* Schroeder 小厅：4 梳状 + 2 全通。O(n)，比卷积便宜三个数量级，尾音够用。 */
function reverb(input, sr, mix) {
  const combs = [1116, 1188, 1277, 1356].map(d => ({ d: Math.floor(d * sr / 44100), buf: null, i: 0, lp: 0 }));
  const aps = [556, 441].map(d => ({ d: Math.floor(d * sr / 44100), buf: null, i: 0 }));
  for (const c of combs) c.buf = new Float32Array(c.d);
  for (const a of aps) a.buf = new Float32Array(a.d);
  const out = new Float32Array(input.length);
  const fb = 0.80, damp = 0.32;
  for (let n = 0; n < input.length; n++) {
    const x = input[n];
    let acc = 0;
    for (const c of combs) {
      const y = c.buf[c.i];
      c.lp = y * (1 - damp) + c.lp * damp;      /* 高频衰减更快 = 更像房间 */
      c.buf[c.i] = x + c.lp * fb;
      c.i = (c.i + 1) % c.d;
      acc += y;
    }
    acc *= 0.25;
    for (const a of aps) {
      const y = a.buf[a.i];
      const v = acc + y * -0.5;
      a.buf[a.i] = v;
      a.i = (a.i + 1) % a.d;
      acc = y + v * 0.5;
    }
    out[n] = input[n] * (1 - mix) + acc * mix;
  }
  return out;
}

function normalize(buf, target) {
  let peak = 0;
  for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i]));
  if (!peak) return { peak: 0, gain: 1 };
  const g = target / peak;
  for (let i = 0; i < buf.length; i++) buf[i] *= g;
  return { peak, gain: g };
}

function build(name, target) {
  const spec = VOICES[name];
  const dry = renderVoice(spec, SR);
  const wet = reverb(dry, SR, name === 'task' ? 0.34 : 0.26);
  /* 收尾淡出，避免截断产生的爆音 */
  const fade = Math.floor(0.08 * SR);
  for (let i = 0; i < fade; i++) wet[wet.length - 1 - i] *= i / fade;
  const meta = normalize(wet, target === undefined ? 0.82 : target);
  let sum = 0;
  for (let i = 0; i < wet.length; i++) sum += wet[i] * wet[i];
  return { buf: wet, srcPeak: meta.peak, gain: meta.gain, rms: Math.sqrt(sum / wet.length) };
}

function stats(r) {
  const db = v => (v > 0 ? (20 * Math.log10(v)).toFixed(1) + ' dBFS' : '-inf');
  const dur = (r.buf.length / SR).toFixed(2);
  /* 衰减到 -40dB（听感上的「响完了」）需要多久 */
  let peakAt = 0, pk = 0;
  for (let i = 0; i < r.buf.length; i++) if (Math.abs(r.buf[i]) > pk) { pk = Math.abs(r.buf[i]); peakAt = i; }
  let tailAt = r.buf.length;
  for (let i = r.buf.length - 1; i > peakAt; i--) if (Math.abs(r.buf[i]) > pk * 0.01) { tailAt = i; break; }
  return { dur, peak: db(pk), rms: db(r.rms), tail: ((tailAt - peakAt) / SR).toFixed(2), gain: r.gain.toFixed(3) };
}

function wav(buf, sr) {
  const n = buf.length, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const v = Math.max(-1, Math.min(1, buf[i]));
    b.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return b;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  for (const name of ['task', 'rest']) {
    const r = build(name);
    const s = stats(r);
    console.log(name.padEnd(5), '时长', s.dur + 's', '| 峰值', s.peak, '| RMS', s.rms,
      '| 有效余音', s.tail + 's', '| 归一化增益', s.gain);
  }
  const wi = args.indexOf('--wav');
  if (wi >= 0) {
    const out = args[wi + 1], which = args[wi + 2] || 'task';
    fs.writeFileSync(out, wav(build(which).buf, SR));
    console.log('wrote ' + out);
  }
}
module.exports = { build, reverb, renderVoice, VOICES, SR };
