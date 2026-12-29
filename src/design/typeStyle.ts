/** Tuỳ chỉnh theo loại — tính giá trị đang hiệu lực (loại riêng → toàn hệ thống → gốc), sinh CSS, kiểm tương phản. */
import { blend, contrast, fixText, normHex, rgbaText, type Mode } from './color';
import { DERIVED, TOKENS, type Overrides } from './studioData';
import { PROPS, SCOPES, TYPES, type Prop, type TypePair } from './typeData';

/** Hình khối dùng chung cho sáng và tối nên nằm ở ngăn riêng. */
export type Bucket = Mode | 'shape';
export type Custom = Record<string, Partial<Record<Bucket, Record<string, string>>>>;
export const bucketOf = (p: Prop, mode: Mode): Bucket => (p.kind === 'color' ? mode : 'shape');
export const ownValue = (c: Custom, scope: string, mode: Mode, p: Prop) => c[scope]?.[bucketOf(p, mode)]?.[p.id];

export const setValue = (c: Custom, scope: string, mode: Mode, id: string, value: string | null): Custom => {
  const p = PROPS.get(id)!;
  const b = bucketOf(p, mode);
  const { [id]: _old, ...rest } = c[scope]?.[b] ?? {};
  const next = { ...rest };
  // Trùng giá trị đang kế thừa thì không lưu thành "riêng"
  const without = { ...c, [scope]: { ...c[scope], [b]: rest } };
  if (value !== null && value !== rawValue(without, scope, mode, p)) next[id] = value;
  const sorted = Object.fromEntries(Object.entries(next).sort(([a], [z]) => (a < z ? -1 : 1)));
  const { [b]: _b, ...others } = c[scope] ?? {};
  const own = Object.keys(sorted).length ? { ...others, [b]: sorted } : others;
  const { [scope]: _s, ...scopes } = c;
  return Object.keys(own).length ? { ...scopes, [scope]: Object.fromEntries((['light', 'dark', 'shape'] as Bucket[]).filter((k) => own[k]).map((k) => [k, own[k]])) } : scopes;
};
export const rawValue = (c: Custom, scope: string, mode: Mode, p: Prop): string => ownValue(c, scope, mode, p) ?? (scope === 'all' ? undefined : ownValue(c, 'all', mode, p)) ?? p.base[mode];
/** Đi hết chuỗi '@loại.thuộc-tính'; kết quả là '@token' hoặc giá trị. */
export const effective = (c: Custom, scope: string, mode: Mode, id: string): string => {
  const v = rawValue(c, scope, mode, PROPS.get(id)!);
  return v.startsWith('@') && PROPS.has(v.slice(1)) ? effective(c, scope, mode, v.slice(1)) : v;
};
export const changedCount = (c: Custom, scope: string, type?: string) =>
  new Set(Object.values(c[scope] ?? {}).flatMap((b) => Object.keys(b ?? {})).filter((id) => !type || id.split('.')[0] === type)).size;

// Bóng tự chỉnh lưu dạng "y|mờ|lan|đậm %|#màu"
export interface Shadow { y: number; blur: number; spread: number; alpha: number; hex: string }
export const packShadow = (s: Shadow) => [s.y, s.blur, s.spread, s.alpha, s.hex].join('|');
export const parseShadow = (v: string): Shadow | null => {
  const [y, blur, spread, alpha, hex] = v.split('|');
  return hex ? { y: +y, blur: +blur, spread: +spread, alpha: +alpha, hex } : null;
};
const cssValue = (p: Prop, v: string) => {
  if (v.startsWith('@')) return `var(--ds-${v.slice(1)})`;
  if (p.kind === 'px') return `${v}px`;
  const s = p.kind === 'shadow' ? parseShadow(v) : null;
  return s ? `0 ${s.y}px ${s.blur}px ${s.spread}px ${rgbaText(s.hex, s.alpha / 100)}` : v;
};

// ==========================================================================
// Sinh CSS
// ==========================================================================
const build = (prefix: string, items: [Prop, string][]) => {
  const map = new Map<string, string[]>();
  for (const [p, v] of items)
    for (const [sel, css] of p.rules) {
      const full = `${prefix} ${sel}`.trim();
      map.set(full, [...(map.get(full) ?? []), ...css.split(',').map((k) => `${k}: ${cssValue(p, v)};`)]);
    }
  return [...map].map(([sel, rows]) => `${sel} {\n${rows.map((r) => `    ${r}`).join('\n')}\n}\n`).join('');
};
const ALL = [...PROPS.values()];
/** Mọi thuộc tính, dùng cho khung xem thử. */
export const previewCss = (prefix: string, c: Custom, scope: string, mode: Mode) => build(prefix, ALL.map((p) => [p, effective(c, scope, mode, p.id)]));
/** Chỉ phần khác với cấp trên; dev nạp thẳng sau bộ vtx-*.css. */
export const customCss = (c: Custom) =>
  SCOPES.filter((s) => changedCount(c, s.key))
    .map((s) => {
      const parent = (mode: Mode, id: string) => (s.key === 'all' ? effective({}, 'all', mode, id) : effective(c, 'all', mode, id));
      const diff = (mode: Mode, shape: boolean) => ALL.filter((p) => (p.kind !== 'color') === shape).map((p) => [p, effective(c, s.key, mode, p.id)] as [Prop, string]).filter(([p, v]) => v !== parent(mode, p.id));
      const at = s.key === 'all' ? '' : ` [data-module='${s.key}']`;
      const body = build(`:root${at}`, diff('light', true)) + build(`:root:not([data-ds-mode='dark'])${at}`, diff('light', false)) + build(`:root[data-ds-mode='dark']${at}`, diff('dark', false));
      return body && `/* Theo loại · ${s.label} */\n${body}`;
    })
    .filter(Boolean)
    .join('\n');

// ==========================================================================
// Kiểm chữ đọc được
// ==========================================================================
export const solidOf = (o: Overrides, mode: Mode, v: string, under: string): string => {
  if (!v.startsWith('@')) return normHex(v) ?? '#000000';
  const key = v.slice(1);
  const d = DERIVED.find((x) => x.key === key);
  return d ? blend(o[mode][d.from] ?? d[mode][0], d[mode][1], under) : (o[mode][key] ?? TOKENS.find((t) => t.key === key)![mode]);
};
const sides = (o: Overrides, c: Custom, scope: string, mode: Mode, p: TypePair) => {
  const page = solidOf(o, mode, '@surface-default', '#ffffff');
  const under = p.under ? solidOf(o, mode, effective(c, scope, mode, p.under), page) : page;
  return { fg: solidOf(o, mode, effective(c, scope, mode, p.fg), under), bg: p.bg ? solidOf(o, mode, effective(c, scope, mode, p.bg), under) : page };
};
export const typeRatio = (o: Overrides, c: Custom, scope: string, mode: Mode, p: TypePair) => {
  const { fg, bg } = sides(o, c, scope, mode, p);
  return contrast(fg, bg);
};
export const typeFix = (o: Overrides, c: Custom, scope: string, mode: Mode, p: TypePair) => {
  const { fg, bg } = sides(o, c, scope, mode, p);
  return p.fix === p.fg ? fixText(fg, bg, p.need) : fixText(bg, fg, p.need);
};
export interface TypeFail { scope: string; type: string; mode: Mode; pair: TypePair }
/** Phân hệ chỉ tính khi có màu khác toàn hệ thống, tránh báo một lỗi nhiều lần. */
export const failingTypes = (o: Overrides, c: Custom): TypeFail[] =>
  SCOPES.filter((s) => s.key === 'all' || changedCount(c, s.key)).flatMap((s) =>
    (['light', 'dark'] as Mode[]).flatMap((mode) =>
      TYPES.flatMap((t) =>
        t.pairs
          .filter((p) => typeRatio(o, c, s.key, mode, p) < p.need && (s.key === 'all' || [p.fg, p.bg, p.under].some((id) => id && effective(c, s.key, mode, id) !== effective(c, 'all', mode, id))))
          .map((pair) => ({ scope: s.key, type: t.key, mode, pair })),
      ),
    ),
  );
export const fixTypes = (o: Overrides, start: Custom): Custom => {
  let c = start;
  for (const f of failingTypes(o, start)) {
    if (typeRatio(o, c, f.scope, f.mode, f.pair) >= f.pair.need) continue;
    const hex = typeFix(o, c, f.scope, f.mode, f.pair);
    if (hex) c = setValue(c, f.scope, f.mode, f.pair.fix, hex);
  }
  return c;
};
