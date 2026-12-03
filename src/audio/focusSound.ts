const TAU = Math.PI * 2;
const CR = 3000;
const LOW = 12000;
const CLINK_LEN = 6;

const FADE_IN_SEC = 2.5;
const FADE_OUT_SEC = 1.5;
const SWITCH_SEC = 0.8;
const PREVIEW_MS = 4000;

export type FocusSoundKind =
  | "white"
  | "pink"
  | "brown"
  | "rain"
  | "waves"
  | "wind"
  | "fire"
  | "cafe";

export type FocusSoundId = "off" | FocusSoundKind;

export const FOCUS_SOUNDS: ReadonlyArray<{ id: FocusSoundId; label: string }> = [
  { id: "off", label: "Off" },
  { id: "white", label: "White noise" },
  { id: "pink", label: "Pink noise" },
  { id: "brown", label: "Brown noise" },
  { id: "rain", label: "Rain" },
  { id: "waves", label: "Ocean waves" },
  { id: "wind", label: "Wind" },
  { id: "fire", label: "Fireplace" },
  { id: "cafe", label: "Café" },
];

const SOUND_IDS = new Set<string>(FOCUS_SOUNDS.map((s) => s.id));

export function normalizeFocusSound(id: string | undefined): FocusSoundId {
  return id && SOUND_IDS.has(id) ? (id as FocusSoundId) : "off";
}

function isKind(id: string | undefined): id is FocusSoundKind {
  return Boolean(id && id !== "off" && id in BUILD);
}

// Seeded PRNG (mulberry32)
function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeColourGen(
  kind: "white" | "pink" | "brown",
  r: () => number,
  sr: number,
): () => number {
  if (kind === "pink") {
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    return () => {
      const w = r() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      const out = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
      b6 = w * 0.115926;
      return out * 0.11;
    };
  }
  if (kind === "brown") {
    let b = 0;
    const k = (0.02 * 48000) / sr;
    return () => {
      b = (b + k * (r() * 2 - 1)) / (1 + k);
      return b;
    };
  }
  return () => r() * 2 - 1;
}

type FilterSpec = readonly ["lowpass" | "highpass" | "bandpass", number, number?];

function biquad(
  x: Float32Array,
  sr: number,
  type: "lowpass" | "highpass" | "bandpass",
  f: number,
  q = 0.707,
  circular = false,
): void {
  const w = (TAU * Math.min(f, sr * 0.45)) / sr;
  const cs = Math.cos(w);
  const al = Math.sin(w) / (2 * q);
  let b0: number;
  let b1: number;
  let b2: number;
  if (type === "lowpass") {
    b0 = (1 - cs) / 2;
    b1 = 1 - cs;
    b2 = b0;
  } else if (type === "highpass") {
    b0 = (1 + cs) / 2;
    b1 = -(1 + cs);
    b2 = b0;
  } else {
    b0 = al;
    b1 = 0;
    b2 = -al;
  }
  const a0 = 1 + al;
  const c1 = (-2 * cs) / a0;
  const c2 = (1 - al) / a0;
  b0 /= a0;
  b1 /= a0;
  b2 /= a0;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let pass = circular ? 2 : 1; pass > 0; pass--) {
    for (let i = 0; i < x.length; i++) {
      const v = x[i];
      const y = b0 * v + b1 * x1 + b2 * x2 - c1 * y1 - c2 * y2;
      x2 = x1;
      x1 = v;
      y2 = y1;
      y1 = y;
      if (pass === 1) x[i] = y;
    }
  }
}

function calcRms(chs: Float32Array[]): number {
  let s = 0;
  let n = 0;
  for (const c of chs) {
    for (let i = 0; i < c.length; i++) s += c[i] * c[i];
    n += c.length;
  }
  return Math.sqrt(s / n) || 1;
}

function scaleChannels(chs: Float32Array[], k: number): void {
  for (const c of chs) {
    for (let i = 0; i < c.length; i++) c[i] *= k;
  }
}

function buildNoise(
  ctx: AudioContext,
  secs: number,
  kind: "white" | "pink" | "brown",
  filters: FilterSpec[],
  r: () => number,
  rate = ctx.sampleRate,
): AudioBuffer {
  const sr = rate;
  const n = Math.round(secs * sr);
  const fade = Math.round(0.5 * sr);
  const warm = Math.round(0.25 * sr);
  const buf = ctx.createBuffer(2, n, sr);
  const chs: Float32Array[] = [];
  for (let c = 0; c < 2; c++) {
    const next = makeColourGen(kind, makeRng(r() * 4294967296), sr);
    const x = new Float32Array(warm + n + fade);
    for (let i = 0; i < x.length; i++) x[i] = next();
    for (const [type, f, q] of filters) biquad(x, sr, type, f, q);
    const out = buf.getChannelData(c);
    for (let i = 0; i < n; i++) out[i] = x[warm + i];
    for (let i = 0; i < fade; i++) {
      const a = (((i + 0.5) / fade) * Math.PI) / 2;
      out[i] = x[warm + i] * Math.sin(a) + x[warm + n + i] * Math.cos(a);
    }
    chs.push(out);
  }
  scaleChannels(chs, 0.1 / calcRms(chs));
  return buf;
}

function makeEventLoop(ctx: AudioContext, secs: number, rate = ctx.sampleRate) {
  const sr = rate;
  const n = Math.round(secs * sr);
  const buf = ctx.createBuffer(2, n, sr);
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);
  const add = (
    t: number,
    fn: (i: number) => number,
    len: number,
    pan: number,
  ) => {
    const s = Math.floor(t * sr) % n;
    const p = (Math.max(0, Math.min(1, pan)) * Math.PI) / 2;
    const gl = Math.cos(p);
    const gr = Math.sin(p);
    for (let i = 0; i < len; i++) {
      const v = fn(i);
      const j = (s + i) % n;
      L[j] += v * gl;
      R[j] += v * gr;
    }
  };
  return { buf, add, sr };
}

function wander(
  r: () => number,
  parts: number,
  n: number,
): Float32Array<ArrayBuffer> {
  const x = new Float32Array(n);
  for (let k = 1; k <= parts; k++) {
    const a = (0.6 + 0.8 * r()) / k ** 0.9;
    const ph = r() * TAU;
    const cw = Math.cos((TAU * k) / n);
    const sw = Math.sin((TAU * k) / n);
    let c = Math.cos(ph);
    let s = Math.sin(ph);
    for (let i = 0; i < n; i++) {
      x[i] += a * s;
      const t = c * cw - s * sw;
      s = s * cw + c * sw;
      c = t;
    }
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of x) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const span = hi - lo || 1;
  for (let i = 0; i < n; i++) x[i] = (x[i] - lo) / span;
  return x;
}

function oceanSwells(
  r: () => number,
  n: number,
  secs: number,
): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const A = new Float32Array(n);
  const B = new Float32Array(n);
  const lens: number[] = [];
  let sum = 0;
  while (sum < secs - 6) {
    const l = 7 + 4 * r();
    lens.push(l);
    sum += l;
  }
  let start = 0;
  for (const l of lens) {
    const P = (l * secs) / sum;
    const a = 0.55 + 0.45 * r();
    const rise = 0.45 * P;
    const fall = 0.3 * P;
    const wash = 0.5 * P;
    const m = Math.round(2 * P * CR);
    const s0 = Math.round(start * CR);
    for (let i = 0; i < m; i++) {
      const u = i / CR;
      let ea: number;
      let eb: number;
      if (u < rise) {
        ea = a * (0.5 - 0.5 * Math.cos((Math.PI * u) / rise)) ** 1.6;
        eb = 0.25 * ea;
      } else {
        const d = u - rise;
        ea = a * Math.exp(-d / fall);
        eb =
          a *
          (d < 0.35 ? 0.25 + 0.75 * (d / 0.35) : Math.exp(-(d - 0.35) / wash));
      }
      const j = (s0 + i) % n;
      if (ea > A[j]) A[j] = ea;
      if (eb > B[j]) B[j] = eb;
    }
    start += P;
  }
  return [A, B];
}

function makeControl(
  ctx: AudioContext,
  secs: number,
  make: (n: number) => Float32Array<ArrayBuffer>[],
) {
  const n = Math.round(secs * CR);
  const curves = make(n);
  const buf = ctx.createBuffer(curves.length, n, CR);
  curves.forEach((c, i) => buf.copyToChannel(c, i));
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const sp = ctx.createChannelSplitter(curves.length);
  src.connect(sp);
  const ch = curves.map((_, i) => {
    const g = ctx.createGain();
    sp.connect(g, i);
    return g;
  });
  return { src, ch };
}

function driveParam(
  ctx: AudioContext,
  from: AudioNode,
  param: AudioParam,
  base: number,
  depth: number,
): void {
  param.value = base;
  const g = ctx.createGain();
  g.gain.value = depth;
  from.connect(g).connect(param);
}

function makeLayer(
  ctx: AudioContext,
  buffer: AudioBuffer,
  dest: AudioNode,
  gain = 1,
  filter: BiquadFilterNode | null = null,
) {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  const g = ctx.createGain();
  g.gain.value = gain;
  (filter ? src.connect(filter) : src).connect(g).connect(dest);
  return { src, g, filter };
}

function makeFilter(
  ctx: AudioContext,
  type: BiquadFilterType,
  f: number,
  q = 0.707,
): BiquadFilterNode {
  const b = ctx.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q;
  return b;
}

function rainDrops(
  ctx: AudioContext,
  secs: number,
  r: () => number,
): AudioBuffer {
  const e = makeEventLoop(ctx, secs);
  const { sr } = e;
  for (let k = Math.round(secs * 140); k > 0; k--) {
    const len = Math.round(sr * (0.0006 + r() * 0.0018));
    const tau = len / 3;
    const a = 0.04 + 0.5 * r() ** 4;
    e.add(r() * secs, (i) => (r() * 2 - 1) * a * Math.exp(-i / tau), len, r());
  }
  for (let k = Math.round(secs * 7); k > 0; k--) {
    const f0 = 1700 * 2.3 ** r();
    const tau = sr * (0.006 + r() * 0.014);
    const len = Math.round(tau * 5);
    const a = 0.05 + 0.2 * r() ** 2;
    let ph = 0;
    e.add(
      r() * secs,
      (i) => {
        ph += (TAU * f0 * (1 + (0.3 * i) / len)) / sr;
        return Math.sin(ph) * a * Math.exp(-i / tau);
      },
      len,
      0.15 + 0.7 * r(),
    );
  }
  for (let c = 0; c < 2; c++) {
    biquad(e.buf.getChannelData(c), sr, "highpass", 1200, 0.7, true);
  }
  return e.buf;
}

function fireCrackles(
  ctx: AudioContext,
  secs: number,
  r: () => number,
): AudioBuffer {
  const e = makeEventLoop(ctx, secs);
  const { sr } = e;
  for (let k = Math.round(secs * 5); k > 0; k--) {
    const t0 = r() * secs;
    const pan = 0.2 + 0.6 * r();
    for (let j = 1 + Math.floor(r() * 7); j > 0; j--) {
      const len = Math.round(sr * (0.0003 + r() * 0.0012));
      const tau = len / 4;
      const a = Math.min(0.35, 0.04 / Math.max(0.02, r()) ** 0.7);
      e.add(
        t0 + r() * 0.07,
        (i) => (r() * 2 - 1) * a * Math.exp(-i / tau),
        len,
        pan + 0.1 * (r() - 0.5),
      );
    }
  }
  for (let c = 0; c < 2; c++) {
    biquad(e.buf.getChannelData(c), sr, "highpass", 900, 0.7, true);
  }
  for (let k = Math.round(secs * 0.5); k > 0; k--) {
    const f0 = 300 + 400 * r();
    const tau = sr * (0.01 + 0.015 * r());
    const len = Math.round(tau * 5);
    const a = 0.12 + 0.16 * r();
    e.add(
      r() * secs,
      (i) =>
        Math.sin((TAU * f0 * i) / sr) *
        a *
        Math.exp(-i / tau) *
        Math.min(1, i / 24),
      len,
      0.25 + 0.5 * r(),
    );
  }
  return e.buf;
}

const VOWELS: ReadonlyArray<readonly [number, number, number]> = [
  [730, 1090, 2440],
  [530, 1840, 2480],
  [270, 2290, 3010],
  [570, 840, 2410],
  [300, 870, 2240],
  [660, 1720, 2410],
  [490, 1350, 1690],
  [440, 1020, 2240],
];

function talker(
  n: number,
  sr: number,
  r: () => number,
  top: number,
): Float32Array {
  const woman = r() < 0.5;
  const k = woman ? 1.17 : 1;
  const p0 = woman ? 185 + 50 * r() : 100 + 40 * r();
  const idx = new Int16Array(n).fill(-1);
  const amp = new Float32Array(n);
  const puff = new Uint8Array(n);
  const T: Array<[number, number, number, number]> = [
    [p0, 500 * k, 1500 * k, 2500 * k],
  ];
  const at0 = Math.floor(r() * n);
  let t = Math.round(r() * 0.8 * sr);
  const atk = Math.round(0.035 * sr);
  const rel = Math.round(0.06 * sr);
  for (;;) {
    const m = 3 + Math.floor(r() * 9);
    const lift = 1.04 + 0.12 * r();
    const syl = Array.from({ length: m }, () =>
      Math.round((0.13 + 0.15 * r()) * sr),
    );
    if (t + syl.reduce((a, b) => a + b, 0) > n - 0.25 * sr) break;
    syl.forEach((s, j) => {
      const a = (0.45 + 0.55 * r()) * (j === m - 1 ? 0.7 : 1);
      const v = VOWELS[Math.floor(r() * VOWELS.length)];
      T.push([
        p0 * (lift - (0.25 * j) / m) * (0.95 + 0.1 * r()),
        v[0] * k,
        v[1] * k,
        v[2] * k,
      ]);
      const q = T.length - 2;
      const cons = r() < 0.55 ? Math.round((0.02 + 0.04 * r()) * sr) : 0;
      for (let i = 0; i < s; i++) {
        const x = (at0 + t + i) % n;
        idx[x] = q;
        puff[x] = i < cons ? 1 : 0;
        amp[x] =
          a *
          (i < atk
            ? 0.5 - 0.5 * Math.cos((Math.PI * i) / atk)
            : i > s - rel
              ? 0.5 + 0.5 * Math.cos((Math.PI * (i - s + rel)) / rel)
              : 1);
      }
      t += s;
    });
    t += Math.round((0.2 + 1.4 * r() ** 1.6) * sr);
  }
  const kp = 1 - Math.exp(-1 / (0.03 * sr));
  const kf = 1 - Math.exp(-16 / (0.025 * sr));
  const kb = 1 - Math.exp(-1 / (0.01 * sr));
  const W = Math.min(n, Math.round(0.3 * sr));
  let p = p0;
  let cyc = 0;
  for (let j = n - W; j < 2 * n; j++) {
    p += kp * (T[idx[j % n] + 1][0] - p);
    if (j >= n) cyc += p / sr;
  }
  const fit = Math.max(1, Math.round(cyc)) / (cyc || 1);
  const bw = [90, 120, 180];
  const g = [1, 0.6, 0.22];
  const B = [0, 0, 0];
  const A1 = [0, 0, 0];
  const A2 = [0, 0, 0];
  const z = new Float64Array(12);
  const fq = [T[0][1], T[0][2], T[0][3]];
  const w = (TAU * top) / sr;
  const cw = Math.cos(w);
  const al = Math.sin(w) / 1.2;
  const a0 = 1 + al;
  const l0 = (1 - cw) / 2 / a0;
  const l1 = (1 - cw) / a0;
  const la1 = (-2 * cw) / a0;
  const la2 = (1 - al) / a0;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  const seed = (r() * 4294967296) | 0;
  const out = new Float32Array(n);
  let ph = 0;
  let br = 0.12;
  p = p0;
  for (let j = n - W; j < 2 * n; j++) {
    const i = j % n;
    const tg = T[idx[i] + 1];
    p += kp * (tg[0] - p);
    br += kb * ((puff[i] ? 0.6 : 0.12) - br);
    if ((i & 15) === 0) {
      for (let q = 0; q < 3; q++) {
        fq[q] += kf * (tg[q + 1] - fq[q]);
        const f = Math.min(fq[q], 0.42 * sr);
        const wq = (TAU * f) / sr;
        const aq = (Math.sin(wq) * bw[q]) / (2 * f);
        const d = 1 + aq;
        B[q] = aq / d;
        A1[q] = (-2 * Math.cos(wq)) / d;
        A2[q] = (1 - aq) / d;
      }
    }
    const dt = (p * fit) / sr;
    ph += dt;
    if (ph >= 1) ph -= 1;
    let saw = 2 * ph - 1;
    if (ph < dt) {
      const u = ph / dt;
      saw -= u + u - u * u - 1;
    } else if (ph > 1 - dt) {
      const u = (ph - 1) / dt;
      saw -= u * u + u + u + 1;
    }
    let h = Math.imul(i ^ seed, 0x9e3779b1);
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    const x = (saw * (1 - br) + (h / 2147483648) * br * 1.4) * amp[i];
    let y = 0;
    for (let q = 0, o = 0; q < 3; q++, o += 4) {
      const v = B[q] * (x - z[o + 1]) - A1[q] * z[o + 2] - A2[q] * z[o + 3];
      z[o + 1] = z[o];
      z[o] = x;
      z[o + 3] = z[o + 2];
      z[o + 2] = v;
      y += g[q] * v;
    }
    const lp = l0 * (y + x2) + l1 * x1 - la1 * y1 - la2 * y2;
    x2 = x1;
    x1 = y;
    y2 = y1;
    y1 = lp;
    if (j >= n) out[i] = lp;
  }
  return out;
}

function roomReverb(
  x: Float32Array,
  sr: number,
  r: () => number,
  size = 0.83,
  damp = 0.3,
): [Float32Array, Float32Array] {
  const s = sr / 44100;
  const n = x.length;
  const W = Math.min(n, Math.round(2.5 * sr));
  const cb = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617].map(
    (d) => new Float32Array(Math.max(1, Math.round((d + 40 * r()) * s))),
  );
  const ab = [556, 441, 341, 225, 579, 464, 364, 248].map(
    (d) => new Float32Array(Math.max(1, Math.round(d * s))),
  );
  const cp = new Int32Array(8);
  const cs = new Float64Array(8);
  const ap = new Int32Array(8);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  for (let j = n - W; j < 2 * n; j++) {
    const v = x[j % n];
    let yl = 0;
    let yr = 0;
    for (let k = 0; k < 8; k++) {
      const b = cb[k];
      const p = cp[k];
      const o = b[p];
      cs[k] = o + (cs[k] - o) * damp;
      b[p] = v + cs[k] * size;
      cp[k] = p + 1 < b.length ? p + 1 : 0;
      yl += o;
      yr += k & 1 ? -o : o;
    }
    for (let k = 0; k < 8; k++) {
      const b = ab[k];
      const p = ap[k];
      const o = b[p];
      if (k < 4) {
        b[p] = yl + o * 0.5;
        yl = o - yl;
      } else {
        b[p] = yr + o * 0.5;
        yr = o - yr;
      }
      ap[k] = p + 1 < b.length ? p + 1 : 0;
    }
    if (j >= n) {
      L[j - n] = yl;
      R[j - n] = yr;
    }
  }
  return [L, R];
}

function cafeMurmur(
  ctx: AudioContext,
  secs: number,
  voices: number,
  r: () => number,
  rate: number,
): AudioBuffer {
  const sr = rate;
  const n = Math.round(secs * sr);
  const buf = ctx.createBuffer(2, n, sr);
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);
  for (let v = 0; v < voices; v++) {
    const near = r();
    const x = talker(n, sr, r, 900 + 1300 * near);
    const a = (0.5 + 0.5 * near) / calcRms([x]);
    const p = ((0.08 + 0.84 * r()) * Math.PI) / 2;
    const gl = a * Math.cos(p);
    const gr = a * Math.sin(p);
    for (let i = 0; i < n; i++) {
      L[i] += x[i] * gl;
      R[i] += x[i] * gr;
    }
  }
  for (const c of [L, R]) biquad(c, sr, "highpass", 150, 0.7, true);
  const mid = new Float32Array(n);
  for (let i = 0; i < n; i++) mid[i] = (L[i] + R[i]) / 2;
  const [wl, wr] = roomReverb(mid, sr, r);
  const k = calcRms([L, R]) / calcRms([wl, wr]);
  for (let i = 0; i < n; i++) {
    L[i] = 0.5 * L[i] + 0.85 * k * wl[i];
    R[i] = 0.5 * R[i] + 0.85 * k * wr[i];
  }
  scaleChannels([L, R], 0.1 / calcRms([L, R]));
  return buf;
}

function addCupHit(
  e: ReturnType<typeof makeEventLoop>,
  t: number,
  f0: number,
  a: number,
  pan: number,
  r: () => number,
  saucer = false,
): void {
  const { sr } = e;
  const parts = saucer
    ? [
        [1, 1, 0.06],
        [2.4, 0.5, 0.035],
        [4.1, 0.25, 0.02],
      ]
    : [
        [1, 1, 0.22],
        [2.83, 0.4, 0.1],
        [5.4, 0.15, 0.05],
      ];
  for (const [ratio, amp, tau0] of parts) {
    const f = f0 * ratio * (0.985 + 0.03 * r());
    if (f > 0.42 * sr) continue;
    const tau = tau0 * (0.8 + 0.4 * r()) * sr;
    const w = (TAU * f) / sr;
    const beat = (TAU * (0.8 + 2.5 * r())) / sr;
    const ph = r() * TAU;
    const cw = Math.cos(w);
    const sw = Math.sin(w);
    const cb = Math.cos(beat);
    const sb = Math.sin(beat);
    const d = Math.exp(-1 / tau);
    let c = Math.cos(ph);
    let s = Math.sin(ph);
    let bc = 1;
    let bs = 0;
    let env = a * amp;
    e.add(
      t,
      () => {
        const v = env * s * (0.75 + 0.25 * bc);
        env *= d;
        let u = c * cw - s * sw;
        s = s * cw + c * sw;
        c = u;
        u = bc * cb - bs * sb;
        bs = bs * cb + bc * sb;
        bc = u;
        return v;
      },
      Math.round(tau * 6),
      pan,
    );
  }
  const tl = Math.round(sr * 0.002);
  e.add(
    t,
    (i) => a * (saucer ? 0.5 : 0.25) * (r() * 2 - 1) * (1 - i / tl),
    tl,
    pan,
  );
  if (saucer) {
    const tau = 0.012 * sr;
    const w = (TAU * (150 + 60 * r())) / sr;
    e.add(
      t,
      (i) => a * 0.35 * Math.exp(-i / tau) * Math.sin(w * i),
      Math.round(tau * 6),
      pan,
    );
  }
}

function clinkLoop(ctx: AudioContext, r: () => number) {
  const e = makeEventLoop(ctx, CLINK_LEN, 32000);
  const slots: Array<[number, number]> = [];
  let t = 0;
  const spec: Array<readonly ["tap" | "stir" | "set", number]> = [
    ["tap", 0.8],
    ["stir", 1.5],
    ["set", 0.7],
    ["tap", 0.8],
    ["stir", 1.4],
    ["tap", 0.8],
  ];
  for (const [kind, len] of spec) {
    const at = t + 0.03;
    const pan = 0.15 + 0.7 * r();
    const f0 = 2100 + 1700 * r();
    if (kind === "tap") {
      addCupHit(e, at, f0, 0.55 + 0.3 * r(), pan, r);
    } else if (kind === "set") {
      const f = 1000 + 600 * r();
      addCupHit(e, at, f, 0.5, pan, r, true);
      addCupHit(e, at + 0.03 + 0.03 * r(), f * 1.02, 0.3, pan, r, true);
    } else {
      let s = at;
      for (let j = 3 + Math.floor(r() * 3); j > 0; j--) {
        addCupHit(
          e,
          s,
          f0 * (0.99 + 0.02 * r()),
          0.25 + 0.3 * r(),
          pan,
          r,
        );
        s += 0.15 + 0.1 * r();
      }
    }
    slots.push([t, len]);
    t += len;
  }
  for (let c = 0; c < 2; c++) {
    biquad(e.buf.getChannelData(c), e.sr, "lowpass", 9000, 0.7, true);
  }
  const L = e.buf.getChannelData(0);
  const R = e.buf.getChannelData(1);
  const mid = new Float32Array(L.length);
  for (let i = 0; i < L.length; i++) mid[i] = (L[i] + R[i]) / 2;
  const [wl, wr] = roomReverb(mid, e.sr, r, 0.78, 0.4);
  const k = (0.35 * calcRms([L, R])) / calcRms([wl, wr]);
  for (let i = 0; i < L.length; i++) {
    L[i] += k * wl[i];
    R[i] += k * wr[i];
  }
  return { buf: e.buf, slots };
}

function gateCurve(
  n: number,
  slots: Array<[number, number]>,
  cycles: number,
  count: number,
  which: number[],
  r: () => number,
): Float32Array<ArrayBuffer> {
  const x = new Float32Array(n);
  const per = n / cycles;
  const picks: number[] = [];
  const free = Array.from({ length: cycles }, (_, i) => i);
  while (picks.length < count && free.length) {
    const c = free.splice(Math.floor(r() * free.length), 1)[0];
    if (
      picks.every(
        (p) => Math.min(Math.abs(p - c), cycles - Math.abs(p - c)) >= 3,
      )
    ) {
      picks.push(c);
    }
  }
  for (const c of picks) {
    const [s, len] = slots[which[Math.floor(r() * which.length)]];
    const a = 0.55 + 0.45 * r();
    const i0 = Math.round(c * per + s * CR);
    const m = Math.round(len * CR);
    const up = Math.round(0.01 * CR);
    const down = Math.round(0.08 * CR);
    for (let i = 0; i < m; i++) {
      x[(i0 + i) % n] =
        a * (i < up ? i / up : i > m - down ? (m - i) / down : 1);
    }
  }
  return x;
}

function steamCurve(n: number, r: () => number): Float32Array<ArrayBuffer> {
  const x = new Float32Array(n);
  const i0 = Math.floor(r() * n);
  const up = Math.round((0.8 + 0.6 * r()) * CR);
  const hold = Math.round((1.5 + 2.5 * r()) * CR);
  const down = Math.round((1 + 0.8 * r()) * CR);
  const wob = (TAU * (0.6 + 0.8 * r())) / CR;
  for (let i = 0; i < up + hold + down; i++) {
    const e =
      i < up
        ? 0.5 - 0.5 * Math.cos((Math.PI * i) / up)
        : i < up + hold
          ? 1
          : 0.5 + 0.5 * Math.cos((Math.PI * (i - up - hold)) / down);
    x[(i0 + i) % n] = e * (0.85 + 0.15 * Math.sin(wob * i));
  }
  return x;
}

const BUILD: Record<
  FocusSoundKind,
  (ctx: AudioContext, out: AudioNode, r: () => number) => AudioBufferSourceNode[]
> = {
  white: (ctx, out, r) => [
    makeLayer(ctx, buildNoise(ctx, 7.1, "white", [["lowpass", 11000]], r), out)
      .src,
  ],
  pink: (ctx, out, r) => [
    makeLayer(ctx, buildNoise(ctx, 7.3, "pink", [["highpass", 30]], r), out)
      .src,
  ],
  brown: (ctx, out, r) => [
    makeLayer(ctx, buildNoise(ctx, 7.7, "brown", [["highpass", 28]], r), out)
      .src,
  ],
  rain(ctx, out, r) {
    const swell = makeControl(ctx, 31, (n) => [wander(r, 8, n)]);
    const bed = makeLayer(
      ctx,
      buildNoise(
        ctx,
        6.1,
        "pink",
        [
          ["highpass", 450, 0.6],
          ["lowpass", 8500, 0.6],
        ],
        r,
      ),
      out,
      0,
    );
    driveParam(ctx, swell.ch[0], bed.g.gain, 0.8, 0.3);
    const rumble = makeLayer(
      ctx,
      buildNoise(
        ctx,
        5.3,
        "brown",
        [
          ["highpass", 30],
          ["lowpass", 260],
        ],
        r,
        LOW,
      ),
      out,
      0.35,
    );
    const drops = makeLayer(ctx, rainDrops(ctx, 7.9, r), out, 0);
    driveParam(ctx, swell.ch[0], drops.g.gain, 0.6, 0.5);
    return [swell.src, bed.src, rumble.src, drops.src];
  },
  waves(ctx, out, r) {
    const env = makeControl(ctx, 47, (n) => oceanSwells(r, n, 47));
    const deep = makeLayer(
      ctx,
      buildNoise(
        ctx,
        7.7,
        "brown",
        [
          ["highpass", 30],
          ["lowpass", 2500],
        ],
        r,
        LOW,
      ),
      out,
      0,
      makeFilter(ctx, "lowpass", 250, 0.5),
    );
    driveParam(ctx, env.ch[0], deep.g.gain, 0.15, 0.85);
    if (deep.filter) {
      driveParam(ctx, env.ch[0], deep.filter.frequency, 250, 1100);
    }
    const foam = makeLayer(
      ctx,
      buildNoise(
        ctx,
        6.3,
        "pink",
        [
          ["highpass", 700],
          ["lowpass", 9000],
        ],
        r,
      ),
      out,
      0,
    );
    driveParam(ctx, env.ch[1], foam.g.gain, 0.03, 0.55);
    return [env.src, deep.src, foam.src];
  },
  wind(ctx, out, r) {
    const gust = makeControl(ctx, 43, (n) => [
      wander(r, 10, n).map((v) => v ** 1.7),
      wander(r, 14, n).map((v) => v ** 3),
    ]);
    const body = makeLayer(
      ctx,
      buildNoise(
        ctx,
        7.9,
        "pink",
        [
          ["highpass", 60],
          ["lowpass", 5000],
        ],
        r,
        2 * LOW,
      ),
      out,
      0,
      makeFilter(ctx, "bandpass", 220, 0.7),
    );
    driveParam(ctx, gust.ch[0], body.g.gain, 0.3, 1.1);
    if (body.filter) {
      driveParam(ctx, gust.ch[0], body.filter.frequency, 220, 650);
    }
    const whistle = makeLayer(
      ctx,
      buildNoise(ctx, 6.7, "pink", [["lowpass", 3000]], r, LOW),
      out,
      0,
      makeFilter(ctx, "bandpass", 650, 9),
    );
    driveParam(ctx, gust.ch[1], whistle.g.gain, 0, 1);
    if (whistle.filter) {
      driveParam(ctx, gust.ch[1], whistle.filter.frequency, 650, 900);
    }
    const low = makeLayer(
      ctx,
      buildNoise(
        ctx,
        6.1,
        "brown",
        [
          ["highpass", 25],
          ["lowpass", 180],
        ],
        r,
        LOW,
      ),
      out,
      0.4,
    );
    return [gust.src, body.src, whistle.src, low.src];
  },
  fire(ctx, out, r) {
    const flick = makeControl(ctx, 29, (n) => [wander(r, 24, n)]);
    const roar = makeLayer(
      ctx,
      buildNoise(
        ctx,
        7.1,
        "brown",
        [
          ["highpass", 40],
          ["lowpass", 450],
        ],
        r,
        LOW,
      ),
      out,
      0,
    );
    driveParam(ctx, flick.ch[0], roar.g.gain, 0.3, 0.35);
    const hiss = makeLayer(
      ctx,
      buildNoise(
        ctx,
        5.9,
        "pink",
        [
          ["highpass", 2000],
          ["lowpass", 6000],
        ],
        r,
      ),
      out,
      0.15,
    );
    const crackle = makeLayer(ctx, fireCrackles(ctx, 8.9, r), out, 1.4);
    return [flick.src, roar.src, hiss.src, crackle.src];
  },
  cafe(ctx, out, r) {
    const swell = makeControl(ctx, 37.3, (n) => [wander(r, 6, n)]);
    const bus = ctx.createGain();
    bus.connect(makeFilter(ctx, "lowpass", 2400, 0.6)).connect(out);
    driveParam(ctx, swell.ch[0], bus.gain, 0.88, 0.2);
    const talk = (
      [
        [17.3, 3],
        [22.9, 4],
        [27.7, 4],
      ] as const
    ).map(([secs, v]) => makeLayer(ctx, cafeMurmur(ctx, secs, v, r, 8000), bus));
    const hum = makeLayer(
      ctx,
      buildNoise(
        ctx,
        6.7,
        "brown",
        [
          ["highpass", 35],
          ["lowpass", 320],
        ],
        r,
        LOW,
      ),
      out,
      0.35,
    );
    const air = makeLayer(
      ctx,
      buildNoise(
        ctx,
        5.9,
        "pink",
        [
          ["highpass", 300],
          ["lowpass", 4000],
        ],
        r,
        2 * LOW,
      ),
      out,
      0.08,
    );
    const ck = clinkLoop(ctx, r);
    const clinks = makeLayer(ctx, ck.buf, out, 0);
    const g1 = makeControl(ctx, 11 * CLINK_LEN, (n) => [
      gateCurve(n, ck.slots, 11, 3, [0, 2, 4], r),
    ]);
    const g2 = makeControl(ctx, 13 * CLINK_LEN, (n) => [
      gateCurve(n, ck.slots, 13, 3, [1, 3, 5], r),
      steamCurve(n, r),
    ]);
    driveParam(ctx, g1.ch[0], clinks.g.gain, 0, 0.2);
    driveParam(ctx, g2.ch[0], clinks.g.gain, 0, 0.2);
    const hiss = makeLayer(
      ctx,
      buildNoise(
        ctx,
        4.3,
        "white",
        [
          ["highpass", 1800],
          ["lowpass", 6500],
        ],
        r,
        2 * LOW,
      ),
      out,
      0,
    );
    driveParam(ctx, g2.ch[1], hiss.g.gain, 0, 0.16);
    return [
      swell.src,
      g1.src,
      g2.src,
      ...talk.map((l) => l.src),
      hum.src,
      air.src,
      clinks.src,
      hiss.src,
    ];
  },
};

const CAL: Record<FocusSoundKind, number> = {
  white: 0.45,
  pink: 0.56,
  brown: 0.71,
  rain: 0.5,
  waves: 1.17,
  wind: 1.17,
  fire: 1.36,
  cafe: 0.385,
};

function buildGraph(
  ctx: AudioContext,
  dest: AudioNode,
  kind: FocusSoundKind,
  seed: number,
  when = 0,
): AudioBufferSourceNode[] {
  const cal = ctx.createGain();
  cal.gain.value = CAL[kind];
  cal.connect(dest);
  const srcs = BUILD[kind](ctx, cal, makeRng(seed));
  for (const s of srcs) s.start(when);
  return srcs;
}

interface PlayingLayer {
  kind: FocusSoundKind;
  fade: GainNode;
  srcs: AudioBufferSourceNode[];
}

let audioCtx: AudioContext | null = null;
let volGain: GainNode | null = null;
let currentLayer: PlayingLayer | null = null;
let closeTimer: number | null = null;
let previewUntil = 0;
let previewTimer: number | null = null;
let pointerBound = false;

let lastSettings: {
  focusSound: string;
  focusSoundVolume: number;
  focusSoundBreaks: boolean;
} | null = null;
let lastPomo: { running: boolean; phase: "work" | "short" | "long" } | null =
  null;

function gainLevel(volPct: number): number {
  const v = Math.max(0, Math.min(100, Number.isFinite(volPct) ? volPct : 70)) / 100;
  return v * v;
}

function wantedSound(): FocusSoundKind | null {
  if (!lastSettings) return null;
  const k = normalizeFocusSound(lastSettings.focusSound);
  if (!isKind(k)) return null;
  if (Date.now() < previewUntil) return k;
  if (!lastPomo || !lastPomo.running) return null;
  return lastPomo.phase === "work" || lastSettings.focusSoundBreaks ? k : null;
}

function fadeOutLayer(layer: PlayingLayer, secs: number): void {
  if (!audioCtx) return;
  const t = audioCtx.currentTime;
  const g = layer.fade.gain;
  if (typeof g.cancelAndHoldAtTime === "function") {
    g.cancelAndHoldAtTime(t);
  } else {
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
  }
  g.linearRampToValueAtTime(0, t + secs);
  for (const s of layer.srcs) {
    try {
      s.stop(t + secs + 0.05);
    } catch {
      // Ignore already stopped nodes.
    }
  }
  window.setTimeout(() => {
    try {
      layer.fade.disconnect();
    } catch {
      // Context already closed.
    }
  }, (secs + 0.3) * 1000);
}

function startOrUpdateLayer(kind: FocusSoundKind, volPct: number): void {
  if (typeof window === "undefined") return;
  if (closeTimer !== null) {
    window.clearTimeout(closeTimer);
    closeTimer = null;
  }
  if (!audioCtx) {
    try {
      audioCtx = new AudioContext({ latencyHint: "playback" });
    } catch {
      return;
    }
    volGain = audioCtx.createGain();
    volGain.gain.value = gainLevel(volPct);
    volGain.connect(audioCtx.destination);
  }
  if (!pointerBound) {
    pointerBound = true;
    document.addEventListener(
      "pointerdown",
      () => {
        if (audioCtx && currentLayer && audioCtx.state === "suspended") {
          void audioCtx.resume().catch(() => {});
        }
      },
      true,
    );
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => {});
  }
  if (volGain) {
    volGain.gain.setTargetAtTime(gainLevel(volPct), audioCtx.currentTime, 0.08);
  }
  if (currentLayer && currentLayer.kind === kind) return;

  const switching = currentLayer !== null;
  if (currentLayer) fadeOutLayer(currentLayer, SWITCH_SEC);

  if (!volGain) return;
  const fade = audioCtx.createGain();
  fade.connect(volGain);
  const t = audioCtx.currentTime;
  fade.gain.setValueAtTime(0, t);
  fade.gain.linearRampToValueAtTime(
    1,
    t + (switching ? SWITCH_SEC : FADE_IN_SEC),
  );
  try {
    const srcs = buildGraph(
      audioCtx,
      fade,
      kind,
      (Math.random() * 4294967296) >>> 0,
      t,
    );
    currentLayer = { kind, fade, srcs };
  } catch {
    // Web Audio failure should not crash the UI.
  }
}

function stopSound(): void {
  if (!audioCtx || typeof window === "undefined") return;
  if (currentLayer) {
    fadeOutLayer(currentLayer, FADE_OUT_SEC);
    currentLayer = null;
  }
  if (closeTimer !== null) window.clearTimeout(closeTimer);
  closeTimer = window.setTimeout(() => {
    closeTimer = null;
    if (currentLayer || !audioCtx) return;
    void audioCtx.close().catch(() => {});
    audioCtx = null;
    volGain = null;
  }, (FADE_OUT_SEC + 0.4) * 1000);
}

function applySync(): void {
  const k = wantedSound();
  if (k && lastSettings) {
    startOrUpdateLayer(k, lastSettings.focusSoundVolume);
  } else {
    stopSound();
  }
}

/**
 * Syncs Web Audio focus ambient sound with current settings and Pomodoro state,
 * triggering a 4-second preview when the user changes sound or volume outside a focus session.
 */
export function syncFocusSound(
  settings: {
    focusSound: string;
    focusSoundVolume: number;
    focusSoundBreaks: boolean;
  },
  pomo: { running: boolean; phase: "work" | "short" | "long" },
): void {
  if (typeof window === "undefined") return;
  const prev = lastSettings;
  lastSettings = {
    focusSound: settings.focusSound,
    focusSoundVolume: settings.focusSoundVolume,
    focusSoundBreaks: settings.focusSoundBreaks,
  };
  lastPomo = { running: pomo.running, phase: pomo.phase };

  if (
    prev &&
    (prev.focusSound !== lastSettings.focusSound ||
      prev.focusSoundVolume !== lastSettings.focusSoundVolume) &&
    isKind(normalizeFocusSound(lastSettings.focusSound))
  ) {
    const k = normalizeFocusSound(lastSettings.focusSound);
    previewUntil = 0;
    if (wantedSound() !== k) {
      previewUntil = Date.now() + PREVIEW_MS;
      if (previewTimer !== null) window.clearTimeout(previewTimer);
      previewTimer = window.setTimeout(() => {
        previewTimer = null;
        applySync();
      }, PREVIEW_MS + 50);
    }
  }
  applySync();
}

let chimeCtx: AudioContext | null = null;

/** Plays Poni's 3-note completion chime using Web Audio. */
export function playCompletionChime(): void {
  if (typeof window === "undefined") return;
  try {
    chimeCtx = chimeCtx || new AudioContext();
    if (chimeCtx.state === "suspended") {
      void chimeCtx.resume().catch(() => {});
    }
    const notes = [880, 1108.7, 1318.5];
    const base = chimeCtx.currentTime;
    notes.forEach((f, i) => {
      if (!chimeCtx) return;
      const o = chimeCtx.createOscillator();
      const g = chimeCtx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      const t = base + i * 0.16;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.12, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      o.connect(g).connect(chimeCtx.destination);
      o.start(t);
      o.stop(t + 1);
    });
  } catch {
    // Audio unavailable in restricted environments.
  }
}
