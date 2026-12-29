/** Kho dữ liệu của màn Bảng màu & Design system (lưu localStorage — prototype). */
import { useSyncExternalStore } from 'react';
import { blend, contrast, fixText, rgbaText, type Mode, type PaletteKind } from './color';
import { DEFAULT_GRANTS, DERIVED, LIBRARY, PAIRS, TOKENS, type Overrides, type Pair, type Palette, type Perm, type Role } from './studioData';
import { LOOK_KEYS } from './typeData';
import { changedCount, customCss, failingTypes, fixTypes, setValue, type Custom } from './typeStyle';

export type Standard = Record<PaletteKind, { name: string; colors: string[] }>;
export interface Release {
  v: number;
  at: string;
  by: string;
  note: string;
  tokens: Overrides;
  standard: Standard;
  custom?: Custom;
}
interface State {
  mine: Palette[];
  favs: string[];
  standard: Standard;
  tokens: Overrides;
  /** Tuỳ chỉnh theo loại, theo phạm vi */
  custom: Custom;
  releases: Release[];
  role: Role;
  grants: Record<Role, Perm[]>;
}
const KEY = 'imis:design-studio:v1';
const std = (id: string) => {
  const { name, colors } = LIBRARY.find((p) => p.id === id)!;
  return { name, colors };
};
const initial = (): State => {
  const standard: Standard = { categorical: std('f-khoi8'), sequential: std('f-giaingan'), diverging: std('f-lailo') };
  return {
    mine: [],
    favs: [],
    standard,
    tokens: { light: {}, dark: {} },
    custom: {},
    releases: [{ v: 1, at: '2026-12-22T09:00:00', by: 'Quản trị hệ thống', note: 'Bộ VTX Electric đang dùng', tokens: { light: {}, dark: {} }, standard }],
    role: 'Quản trị hệ thống',
    grants: DEFAULT_GRANTS,
  };
};
const load = (): State => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    // Dữ liệu lưu trước khi có tab Theo loại: bổ sung quyền mới theo mặc định
    if (saved.grants && !saved.custom)
      for (const r of Object.keys(DEFAULT_GRANTS) as Role[]) if (DEFAULT_GRANTS[r].includes('Pages.DesignStudio.Types')) saved.grants[r] = [...saved.grants[r], 'Pages.DesignStudio.Types'];
    return { ...initial(), ...saved };
  } catch {
    return initial();
  }
};
let state = load();
const subs = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* trình duyệt chặn lưu: vẫn dùng được trong phiên */
  }
  subs.forEach((f) => f());
};
export const useStudio = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => state);

export const can = (s: State, k: Perm) => s.grants[s.role].includes('Pages.DesignStudio') && s.grants[s.role].includes(k);

export const studio = {
  savePalette: (p: Omit<Palette, 'id' | 'source' | 'by'>) => set({ mine: [{ ...p, id: `m-${Date.now()}`, source: 'mine', by: state.role }, ...state.mine] }),
  removePalette: (id: string) => set({ mine: state.mine.filter((p) => p.id !== id), favs: state.favs.filter((x) => x !== id) }),
  toggleFav: (id: string) => set({ favs: state.favs.includes(id) ? state.favs.filter((x) => x !== id) : [...state.favs, id] }),
  setStandard: (kind: PaletteKind, name: string, colors: string[]) => set({ standard: { ...state.standard, [kind]: { name, colors } } }),
  /** Đặt giá trị token; trùng giá trị gốc thì bỏ ghi đè. */
  setToken: (mode: Mode, key: string, hex: string) => {
    const { [key]: _old, ...rest } = state.tokens[mode];
    const base = TOKENS.find((t) => t.key === key)![mode];
    set({ tokens: { ...state.tokens, [mode]: hex === base ? rest : { ...rest, [key]: hex } } });
  },
  setCustom: (scope: string, mode: Mode, id: string, value: string | null) => set({ custom: setValue(state.custom, scope, mode, id, value) }),
  /** Bỏ mọi chỉnh riêng của một loại trong một phạm vi. */
  resetType: (scope: string, type: string) => {
    let c = state.custom;
    for (const mode of ['light', 'dark'] as Mode[])
      for (const id of Object.values(state.custom[scope] ?? {}).flatMap((b) => Object.keys(b ?? {}))) if (id.split('.')[0] === type) c = setValue(c, scope, mode, id, null);
    set({ custom: c });
  },
  applyLook: (scope: string, look: Record<string, string>) => set({ custom: LOOK_KEYS.reduce((c, id) => setValue(c, scope, 'light', id, look[id] ?? null), state.custom) }),
  /** Tự chỉnh mọi cặp chưa đạt: token trước, phần theo loại sau. Trả về số cặp còn lại. */
  fixAll: () => {
    let o = state.tokens;
    if (can(state, 'Pages.DesignStudio.Tokens'))
      for (const { mode, pair } of failing(o)) {
        if (pairRatio(o, mode, pair) >= pair.need) continue;
        const hex = suggestFix(o, mode, pair);
        if (hex) o = { ...o, [mode]: { ...o[mode], [pair.fix]: hex } };
      }
    const custom = can(state, 'Pages.DesignStudio.Types') ? fixTypes(o, state.custom) : state.custom;
    set({ tokens: o, custom });
    return failing(o).length + failingTypes(o, custom).length;
  },
  publish: (note: string) =>
    set({ releases: [{ v: state.releases[0].v + 1, at: new Date().toISOString(), by: state.role, note, tokens: state.tokens, standard: state.standard, custom: state.custom }, ...state.releases] }),
  restore: (r: Release) => set({ tokens: r.tokens, standard: r.standard, custom: r.custom ?? {} }),
  setRole: (role: Role) => set({ role }),
  toggleGrant: (role: Role, k: Perm) => {
    const g = state.grants[role];
    set({ grants: { ...state.grants, [role]: g.includes(k) ? g.filter((x) => x !== k) : [...g, k] } });
  },
  reset: () => set(initial()),
};

// ==========================================================================
// Token đang hiệu lực
// ==========================================================================
export const tokenValue = (o: Overrides, mode: Mode, key: string) => o[mode][key] ?? TOKENS.find((t) => t.key === key)![mode];
const derivedValue = (o: Overrides, mode: Mode, key: string): [string, number] | null => {
  const d = DERIVED.find((x) => x.key === key);
  return d ? [o[mode][d.from] ?? d[mode][0], d[mode][1]] : null;
};
/** Mọi biến --ds-* của một mode. */
export const cssVars = (o: Overrides, mode: Mode): Record<string, string> =>
  Object.fromEntries([
    ...TOKENS.map((t) => [`--ds-${t.key}`, tokenValue(o, mode, t.key)]),
    ...DERIVED.map((d) => [`--ds-${d.key}`, rgbaText(...derivedValue(o, mode, d.key)!)]),
  ]);
const solid = (o: Overrides, mode: Mode, key: string) => {
  const d = derivedValue(o, mode, key);
  return d ? blend(d[0], d[1], tokenValue(o, mode, 'surface-default')) : tokenValue(o, mode, key);
};
export const pairRatio = (o: Overrides, mode: Mode, p: Pair) => contrast(solid(o, mode, p.fg), solid(o, mode, p.bg));
/** Màu mới cho token cần chỉnh để cặp đạt; nền nhãn trạng thái đổi theo màu chữ nên phải thử tăng dần. */
export const suggestFix = (o: Overrides, mode: Mode, p: Pair): string | null => {
  const other = solid(o, mode, p.fix === p.fg ? p.bg : p.fg);
  for (let need = p.need; need < p.need + 4; need += 0.1) {
    const hex = fixText(tokenValue(o, mode, p.fix), other, need);
    if (hex && pairRatio({ ...o, [mode]: { ...o[mode], [p.fix]: hex } }, mode, p) >= p.need) return hex;
  }
  return null;
};
export const failing = (o: Overrides) => (['light', 'dark'] as Mode[]).flatMap((mode) => PAIRS.filter((p) => pairRatio(o, mode, p) < p.need).map((pair) => ({ mode, pair })));

/** Chỉ các biến khác giá trị gốc (kể cả biến pha loãng đổi theo). */
const changedVars = (o: Overrides, mode: Mode) => {
  const base = cssVars({ light: {}, dark: {} }, mode);
  return Object.entries(cssVars(o, mode)).filter(([k, v]) => base[k] !== v);
};
const chartVars = (s: Standard) => [
  ...s.categorical.colors.map((c, i) => [`--ds-chart-${i + 1}`, c]),
  ...s.sequential.colors.map((c, i) => [`--ds-chart-seq-${i + 1}`, c]),
  ...s.diverging.colors.map((c, i) => [`--ds-chart-div-${i + 1}`, c]),
];
const block = (sel: string, rows: string[][]) => (rows.length ? `${sel} {\n${rows.map(([k, v]) => `    ${k}: ${v};`).join('\n')}\n}\n` : '');
export const exportCss = (o: Overrides, s: Standard, all: boolean, c: Custom) =>
  [
    '/* Xuất từ iMIS › Bảng màu & Design system. Nạp SAU vtx-electric.css, vtx-base.css và vtx-components.css. */\n',
    Object.keys(c).some((k) => k !== 'all' && changedCount(c, k)) && "/* Phần riêng từng phân hệ cần thuộc tính data-module='…' trên khung trang. */\n",
    block(":root,\n:root[data-ds-mode='light']", all ? Object.entries(cssVars(o, 'light')) : changedVars(o, 'light')),
    block(":root[data-ds-mode='dark']", all ? Object.entries(cssVars(o, 'dark')) : changedVars(o, 'dark')),
    `/* Màu biểu đồ: phân loại (${s.categorical.name}) · đậm nhạt (${s.sequential.name}) · hai cực (${s.diverging.name}) */\n${block(':root', chartVars(s))}`,
    customCss(c),
  ]
    .filter(Boolean)
    .join('\n');
/** So với bản phát hành, bỏ qua thứ tự phạm vi. */
const sig = (r: { tokens: Overrides; standard: Standard; custom?: Custom }) => JSON.stringify([r.tokens, r.standard, Object.entries(r.custom ?? {}).sort(([a], [z]) => (a < z ? -1 : 1))]);
export const same = (a: Parameters<typeof sig>[0], b: Parameters<typeof sig>[0]) => sig(a) === sig(b);
export const exportJson = (o: Overrides, s: Standard, c: Custom) => JSON.stringify({ light: cssVars(o, 'light'), dark: cssVars(o, 'dark'), chart: s, custom: c }, null, 2);
