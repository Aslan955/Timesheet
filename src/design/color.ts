/**
 * Tính toán màu cho Bảng màu & Design system — hàm thuần, không phụ thuộc giao diện.
 * Khoảng cách màu ΔE đo trong OKLab ×100; mô phỏng mù màu theo Machado–Oliveira–Fernandes (2009), mức độ 1.0.
 */
export type Mode = 'light' | 'dark';
export type PaletteKind = 'categorical' | 'sequential' | 'diverging';
export type Cvd = 'protan' | 'deutan' | 'tritan';
type V3 = [number, number, number];

/** Ma trận trên RGB tuyến tính — cũng dùng cho bộ lọc SVG khi xem mô phỏng. */
export const CVD_MATRIX: Record<Cvd, V3[]> = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};

export const SURFACE: Record<Mode, string> = { light: '#ffffff', dark: '#1e1e1e' };
const BAND: Record<Mode, [number, number]> = { light: [0.43, 0.78], dark: [0.48, 0.78] };

const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

/** '#abc' / 'AABBCC' → '#aabbcc'; không hợp lệ → null. */
export const normHex = (raw: string): string | null => {
  const s = raw.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{6}$/.test(s)) return `#${s}`;
  if (/^[0-9a-f]{3}$/.test(s)) return `#${[...s].map((c) => c + c).join('')}`;
  return null;
};

/** Tách mã màu từ chuỗi dán vào: link coolors.co/264653-2a9d8f, danh sách phẩy / cách, hoặc đoạn CSS. */
export const parsePalette = (text: string): string[] => {
  const link = text.match(/coolors\.co\/(?:palette\/)?([0-9a-f]{6}(?:-[0-9a-f]{6})*)/i);
  const found = link
    ? link[1].split('-')
    : text.includes('#')
      ? (text.match(/#(?:[0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-z])/gi) ?? [])
      : text.split(/[\s,;-]+/);
  return [...new Set(found.map(normHex).filter((x): x is string => !!x))];
};

const rgb = (hex: string): V3 => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as V3;
const lin = (hex: string): V3 => rgb(hex).map(toLin) as V3;
const hexOf = (v: number[]) => `#${v.map((c) => Math.round(clamp(c) * 255).toString(16).padStart(2, '0')).join('')}`;

const lum = (hex: string) => {
  const [r, g, b] = lin(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** Độ tương phản WCAG 2.x (1–21). */
export const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
/** Màu chữ (đen / trắng) đọc rõ hơn trên nền cho trước. */
export const inkOn = (bg: string) => (contrast('#ffffff', bg) >= contrast('#1e1e1e', bg) ? '#ffffff' : '#1e1e1e');

const labOfLin = ([r, g, b]: number[]): V3 => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};
export type Lch = { l: number; c: number; h: number };
export const toLch = (hex: string): Lch => {
  const [l, a, b] = labOfLin(lin(hex));
  return { l, c: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 };
};
const lchLin = ({ l, c, h }: Lch): V3 => {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
};
/** OKLCH → hex; vượt gam màu sRGB thì giảm độ rực tới khi hiển thị được. */
export const fromLch = (v: Lch): string => {
  let c = v.c;
  let out = lchLin(v);
  while (c > 0 && out.some((x) => x < -0.0005 || x > 1.0005)) {
    c = Math.max(0, c - 0.004);
    out = lchLin({ ...v, c });
  }
  return hexOf(out.map((x) => toGamma(clamp(x))));
};

export const deltaE = (a: string, b: string, cvd?: Cvd) => {
  const see = (hex: string) => {
    const v = lin(hex);
    return labOfLin(cvd ? CVD_MATRIX[cvd].map((m) => clamp(m[0] * v[0] + m[1] * v[1] + m[2] * v[2])) : v);
  };
  const [x, y] = [see(a), see(b)];
  return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};
const cvdE = (a: string, b: string) => Math.min(deltaE(a, b, 'protan'), deltaE(a, b, 'deutan'));

/** Trộn rgba lên nền đặc → màu nhìn thấy. */
export const blend = (hex: string, alpha: number, bg: string) => {
  const [f, b] = [rgb(hex), rgb(bg)];
  return hexOf(f.map((c, i) => c * alpha + b[i] * (1 - alpha)));
};
export const rgbaText = (hex: string, alpha: number) => `rgba(${rgb(hex).map((c) => Math.round(c * 255)).join(', ')}, ${alpha.toFixed(2)})`;

// ==========================================================================
// Kiểm tra bảng màu
// ==========================================================================
export type Level = 'pass' | 'warn' | 'fail';
export interface Check {
  key: string;
  label: string;
  level: Level;
  detail: string;
  /** Vị trí các ô màu gây lỗi */
  at: number[];
}
export interface Report {
  level: Level;
  checks: Check[];
}
const worst = (ls: Level[]): Level => (ls.includes('fail') ? 'fail' : ls.includes('warn') ? 'warn' : 'pass');
const n1 = (x: number) => x.toFixed(1).replace('.', ',');
const pos = (at: number[]) => at.map((i) => `#${i + 1}`).join(', ');

const checkCategorical = (cs: string[], mode: Mode, surface: string): Check[] => {
  const lch = cs.map(toLch);
  const [lo, hi] = BAND[mode];
  const near = cs.slice(1).map((c, i) => ({ i, cvd: cvdE(cs[i], c), eye: deltaE(cs[i], c) }));
  const minEye = Math.min(...near.map((p) => p.eye), 99);
  const minCvd = Math.min(...near.map((p) => p.cvd), 99);
  const eyeAt = near.filter((p) => p.eye < 15).flatMap((p) => [p.i, p.i + 1]);
  const cvdAt = near.filter((p) => p.cvd < 8).flatMap((p) => [p.i, p.i + 1]);
  const off = lch.flatMap((v, i) => (v.l < lo || v.l > hi ? [i] : []));
  const gray = lch.flatMap((v, i) => (v.c < 0.1 ? [i] : []));
  const pale = cs.flatMap((c, i) => (contrast(c, surface) < 3 ? [i] : []));
  const uniq = (a: number[]) => [...new Set(a)];
  return [
    { key: 'count', label: 'Số màu', level: cs.length > 8 ? 'fail' : 'pass', at: [], detail: cs.length > 8 ? `${cs.length} màu — quá 8 thì người xem không nhớ nổi, gộp phần nhỏ vào "Khác"` : `${cs.length} màu` },
    { key: 'eye', label: 'Phân biệt bằng mắt thường', level: minEye >= 15 ? 'pass' : 'fail', at: uniq(eyeAt), detail: near.length ? `Cặp cạnh nhau gần nhất ΔE ${n1(minEye)} (cần ≥ 15)` : 'Cần từ 2 màu' },
    { key: 'cvd', label: 'Phân biệt khi mù màu đỏ – lục', level: minCvd >= 8 ? 'pass' : minCvd >= 6 ? 'warn' : 'fail', at: uniq(cvdAt), detail: near.length ? `Cặp cạnh nhau gần nhất ΔE ${n1(minCvd)} (cần ≥ 8${minCvd >= 6 && minCvd < 8 ? '; dùng được nếu có nhãn trực tiếp' : ''})` : 'Cần từ 2 màu' },
    { key: 'band', label: 'Độ sáng đồng đều', level: off.length ? 'fail' : 'pass', at: off, detail: off.length ? `Màu ${pos(off)} quá tối hoặc quá sáng so với nhóm` : 'Không màu nào lấn át màu khác' },
    { key: 'chroma', label: 'Độ rực', level: gray.length ? 'fail' : 'pass', at: gray, detail: gray.length ? `Màu ${pos(gray)} ngả xám` : 'Mọi màu nhận ra được sắc' },
    { key: 'surface', label: 'Tương phản với nền', level: pale.length ? 'warn' : 'pass', at: pale, detail: pale.length ? `Màu ${pos(pale)} dưới 3:1 — phải kèm nhãn số hoặc bảng` : 'Mọi màu từ 3:1 trở lên' },
  ];
};

const hueGap = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

const checkSequential = (cs: string[], mode: Mode, surface: string): Check[] => {
  const lch = cs.map(toLch);
  const d = lch.slice(1).map((v, i) => v.l - lch[i].l);
  const mono = d.every((x) => x > 0) || d.every((x) => x < 0);
  const thin = d.flatMap((x, i) => (Math.abs(x) < 0.05 ? [i, i + 1] : []));
  const hues = lch.filter((v) => v.c > 0.03).map((v) => v.h);
  const spread = Math.max(0, ...hues.flatMap((a) => hues.map((b) => hueGap(a, b))));
  const weak = Math.min(...cs.map((c) => contrast(c, surface)));
  return [
    { key: 'mono', label: 'Đậm nhạt một chiều', level: mono ? 'pass' : 'fail', at: [], detail: mono ? 'Độ sáng đi đều một hướng' : 'Độ sáng lên xuống lẫn lộn — người xem đọc sai lớn / nhỏ' },
    { key: 'gap', label: 'Các bậc tách nhau', level: thin.length ? 'fail' : 'pass', at: [...new Set(thin)], detail: thin.length ? `Bậc ${pos([...new Set(thin)])} quá sát nhau` : 'Mỗi bậc nhìn ra khác biệt' },
    { key: 'hue', label: 'Một tông màu', level: spread <= 40 ? 'pass' : 'fail', at: [], detail: `Lệch sắc ${Math.round(spread)}° (tối đa 40°)` },
    { key: 'surface', label: 'Bậc nhạt nhất so với nền', level: weak >= 1.25 ? 'pass' : 'warn', at: [], detail: `${n1(weak)}:1${weak >= 1.25 ? '' : ' — ô nhạt chìm vào nền, cần viền'}` },
  ];
};

const checkDiverging = (cs: string[], mode: Mode): Check[] => {
  const lch = cs.map(toLch);
  const mid = Math.floor(cs.length / 2);
  const odd = cs.length % 2 === 1 && cs.length >= 3;
  const sign = mode === 'light' ? 1 : -1;
  const left = lch.slice(1, mid + 1).every((v, i) => sign * (v.l - lch[i].l) > 0.03);
  const right = lch.slice(mid + 1).every((v, i) => sign * (lch[mid + i].l - v.l) > 0.03);
  const poles = cs.length > 1 ? cvdE(cs[0], cs[cs.length - 1]) : 0;
  const bal = Math.abs(lch[0].l - lch[lch.length - 1].l);
  return [
    { key: 'odd', label: 'Có điểm giữa', level: odd ? 'pass' : 'fail', at: [], detail: odd ? `Màu #${mid + 1} là mốc 0` : 'Cần số màu lẻ (3, 5, 7…) để có mốc 0' },
    { key: 'mid', label: 'Điểm giữa trung tính', level: lch[mid].c <= 0.03 ? 'pass' : 'fail', at: lch[mid].c <= 0.03 ? [] : [mid], detail: lch[mid].c <= 0.03 ? 'Xám, không nghiêng về bên nào' : 'Điểm giữa còn ngả màu' },
    { key: 'arms', label: 'Đậm dần về hai đầu', level: left && right ? 'pass' : 'fail', at: [], detail: left && right ? 'Hai nhánh đều đậm dần' : 'Có nhánh không đậm dần từ giữa ra' },
    { key: 'poles', label: 'Hai đầu tách nhau khi mù màu', level: poles >= 15 ? 'pass' : poles >= 8 ? 'warn' : 'fail', at: poles >= 8 ? [] : [0, cs.length - 1], detail: `ΔE ${n1(poles)} (cần ≥ 15)` },
    { key: 'balance', label: 'Hai đầu cân nhau', level: bal <= 0.08 ? 'pass' : 'warn', at: [], detail: bal <= 0.08 ? 'Độ đậm hai đầu tương đương' : 'Một đầu đậm hơn hẳn — trông như quan trọng hơn' },
  ];
};

export const inspect = (cs: string[], kind: PaletteKind, mode: Mode = 'light', surface = SURFACE[mode]): Report => {
  if (cs.length < 2) return { level: 'fail', checks: [{ key: 'count', label: 'Số màu', level: 'fail', detail: 'Cần ít nhất 2 màu', at: [] }] };
  const checks = kind === 'categorical' ? checkCategorical(cs, mode, surface) : kind === 'sequential' ? checkSequential(cs, mode, surface) : checkDiverging(cs, mode);
  return { level: worst(checks.map((c) => c.level)), checks };
};

// ==========================================================================
// Sinh & sửa bảng màu
// ==========================================================================
export type Rand = () => number;
/** Bộ ngẫu nhiên có hạt giống — dùng khi cần kết quả lặp lại được. */
export const seeded = (seed: number): Rand => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export type Style = 'vivid' | 'soft' | 'deep';
const STYLE: Record<Style, { l: [number, number]; c: [number, number] }> = {
  vivid: { l: [0.52, 0.74], c: [0.16, 0.23] },
  soft: { l: [0.6, 0.77], c: [0.105, 0.135] },
  deep: { l: [0.44, 0.63], c: [0.11, 0.17] },
};
/** Điểm càng cao càng dễ phân biệt; trừ nặng khi có mục không đạt. */
const score = (cs: string[], mode: Mode) => {
  const near = cs.slice(1).map((c, i) => Math.min(deltaE(cs[i], c) / 15, cvdE(cs[i], c) / 8));
  const all = cs.flatMap((a, i) => cs.slice(i + 1).map((b) => deltaE(a, b)));
  const r = checkCategorical(cs, mode, SURFACE[mode]);
  return Math.min(...near, 2) + Math.min(...all, 20) / 20 - 5 * r.filter((c) => c.level === 'fail').length - 0.5 * r.filter((c) => c.level === 'warn').length;
};

/** Sinh bảng màu phân loại; ô khoá (khác null) giữ nguyên. */
export const generate = (slots: (string | null)[], style: Style, mode: Mode = 'light', rand: Rand = Math.random): string[] => {
  const n = slots.length;
  const { c } = STYLE[style];
  const l: [number, number] = [Math.max(STYLE[style].l[0], BAND[mode][0] + 0.01), STYLE[style].l[1]];
  const pick = ([a, b]: [number, number]) => a + rand() * (b - a);
  let best: string[] = [];
  let top = -Infinity;
  for (let t = 0; t < 220; t++) {
    const h0 = rand() * 360;
    const order = Array.from({ length: n }, (_, i) => i).sort(() => rand() - 0.5);
    const cs = slots.map((s, i) => s ?? fromLch({ l: pick(l), c: pick(c), h: (h0 + (order[i] * 360) / n + (rand() - 0.5) * 24 + 360) % 360 }));
    const v = score(cs, mode);
    if (v > top) [top, best] = [v, cs];
  }
  if (inspect(best, 'categorical', mode).level === 'fail') return repair(best, slots.map((s) => s !== null), mode, rand) ?? best;
  return best;
};

/** Thang đậm nhạt từ một màu gốc. */
export const ramp = (base: string, n: number, mode: Mode = 'light'): string[] => {
  const { c, h } = toLch(base);
  const [a, b] = mode === 'light' ? [0.9, 0.34] : [0.36, 0.9];
  return Array.from({ length: n }, (_, i) => {
    const t = n === 1 ? 0.5 : i / (n - 1);
    return fromLch({ l: a + (b - a) * t, c: Math.max(c, 0.09) * (0.3 + 0.7 * Math.sin(Math.PI * Math.min(0.85, 0.15 + t * 0.7))), h });
  });
};
/** Hai cực: đầu trái – xám giữa – đầu phải. */
export const diverge = (left: string, right: string, n: number, mode: Mode = 'light'): string[] => {
  const half = Math.max(1, Math.floor(n / 2));
  const [end, mid] = mode === 'light' ? [0.5, 0.95] : [0.74, 0.34];
  const arm = (hex: string) => {
    const { c, h } = toLch(hex);
    return Array.from({ length: half }, (_, i) => {
      const t = 1 - i / half;
      return fromLch({ l: mid + (end - mid) * t, c: Math.max(c, 0.1) * t, h });
    });
  };
  return [...arm(left), fromLch({ l: mid, c: 0.003, h: 250 }), ...arm(right).reverse()];
};

/** Như diverge nhưng xoay sắc đầu phải ít nhất có thể để hai đầu vẫn tách nhau khi mù màu. */
export const divergeSafe = (left: string, right: string, n: number, mode: Mode = 'light'): string[] => {
  const v = toLch(right);
  let best = diverge(left, right, n, mode);
  const gap = (cs: string[]) => cvdE(cs[0], cs[cs.length - 1]);
  for (let d = 0; d <= 180; d += 5) {
    for (const s of [1, -1]) {
      const cs = diverge(left, fromLch({ ...v, c: Math.max(v.c, 0.14), h: (v.h + s * d + 360) % 360 }), n, mode);
      if (inspect(cs, 'diverging', mode).level === 'pass') return cs;
      if (gap(cs) > gap(best)) best = cs;
    }
  }
  return best;
};

/** Sửa tối thiểu để đạt: chỉnh độ sáng / độ rực, sắc lệch ít; ô khoá giữ nguyên. Không tìm được → null. */
export const repair = (cs: string[], locked: boolean[], mode: Mode = 'light', rand: Rand = seeded(7)): string[] | null => {
  if (cs.length > 8) return null;
  const src = cs.map(toLch);
  const [lo, hi] = BAND[mode];
  let best: string[] | null = null;
  let cost = Infinity;
  const ok = (p: string[]) => !checkCategorical(p, mode, SURFACE[mode]).some((c) => c.level === 'fail' || c.key === 'cvd' && c.level === 'warn');
  for (let t = 0; t < 4000; t++) {
    // Nới dần biên độ: thử chỉnh nhẹ trước, sau mới chỉnh mạnh; có lời giải rồi thì dò quanh lời giải đó.
    const w = best ? 0.25 : 0.2 + (0.8 * t) / 4000;
    const from = best ? best.map(toLch) : src;
    const p = cs.map((c, i) => {
      if (locked[i]) return c;
      const v = from[i];
      const g = () => (rand() - 0.5) * 2 * w;
      return fromLch({
        l: clamp(v.l + g() * 0.3, lo + 0.005, hi - 0.005),
        c: clamp(v.c + g() * 0.12, 0.108, 0.25),
        h: (src[i].c < 0.03 ? rand() * 360 : v.h + g() * 45 + 360) % 360,
      });
    });
    const d = p.reduce((s, c, i) => s + deltaE(c, cs[i]), 0);
    if (d < cost && ok(p)) [cost, best] = [d, p];
  }
  return best;
};

/** Chỉnh độ sáng của chữ ít nhất có thể để đạt tương phản với nền; không được → null. */
export const fixText = (fg: string, bg: string, need: number): string | null => {
  const v = toLch(fg);
  for (let d = 0; d <= 1; d += 0.005) {
    for (const s of [-1, 1]) {
      const l = v.l + s * d;
      if (l < 0 || l > 1) continue;
      const c = fromLch({ ...v, l });
      if (contrast(c, bg) >= need) return c;
    }
  }
  return null;
};
