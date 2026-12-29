/** Tuỳ chỉnh theo loại — danh mục loại thành phần, thuộc tính sửa được và class iMIS (.vtx-*) tương ứng. */
import type { Mode } from './color';

/** Giá trị: '@token' = theo token --ds-*, '@loại.thuộc-tính' = theo thuộc tính khác, còn lại là giá trị riêng. */
export type PropKind = 'color' | 'px' | 'weight' | 'shadow';
export interface Prop {
  id: string;
  label: string;
  kind: PropKind;
  base: Record<Mode, string>;
  /** [selector, các thuộc tính CSS] — rỗng: chỉ làm gốc cho loại khác */
  rules: [string, string][];
  min: number;
  max: number;
  /** Kéo hết cỡ = bo tròn hẳn (999px) */
  pill?: boolean;
}
export interface TypePair {
  label: string;
  fg: string;
  /** Không có: so với nền khung nội dung */
  bg?: string;
  /** Lớp nằm dưới khi nền là màu pha loãng */
  under?: string;
  need: number;
  fix: string;
}
export interface TypeDef {
  key: string;
  label: string;
  hint: string;
  props: Prop[];
  pairs: TypePair[];
}

type R = [string, string][];
const both = (b: string | [string, string]): Record<Mode, string> => (typeof b === 'string' ? { light: b, dark: b } : { light: b[0], dark: b[1] });
const mk = (kind: PropKind, id: string, label: string, base: string | [string, string], rules: R, min = 0, max = 0, pill = false): Prop => ({ id, label, kind, base: both(base), rules, min, max, pill });
const color = (id: string, label: string, base: string | [string, string], rules: R) => mk('color', id, label, base, rules);
const px = (id: string, label: string, base: string, rules: R, min: number, max: number, pill = false) => mk('px', id, label, base, rules, min, max, pill);
const shadow = (id: string, base: string, rules: R) => mk('shadow', id, 'Đổ bóng', base, rules);
const weight = (id: string, base: string, rules: R) => mk('weight', id, 'Độ đậm chữ', base, rules);
const pair = (label: string, fg: string, bg: string | undefined, fix = fg, need = 4.5, under?: string): TypePair => ({ label, fg, bg, fix, need, under });

// Loại trừ biến thể có luật riêng để CSS xuất ra không đè nhầm
const SZ = ':not(.vtx-btn--sm):not(.vtx-btn--lg)';
const btnShape = (k: string, s: string): Prop[] => [
  px(`${k}.radius`, 'Bo góc', '@common.radius', [[s, 'border-radius']], 0, 20, true),
  px(`${k}.border`, 'Độ dày viền', '@common.border', [[s, 'border-width']], 0, 4),
  shadow(`${k}.shadow`, 'none', [[s, 'box-shadow']]),
  px(`${k}.height`, 'Chiều cao', '@common.height', [[s + SZ, 'height']], 24, 48),
  px(`${k}.padX`, 'Khoảng đệm ngang', '16', [[`${s}${SZ}:not(.vtx-btn--icon)`, 'padding-left,padding-right']], 4, 32),
  px(`${k}.font`, 'Cỡ chữ', '@common.font', [[s + SZ, 'font-size']], 11, 18),
  weight(`${k}.weight`, '500', [[s, 'font-weight']]),
];
const btn = (k: string, label: string, hint: string, colors: Prop[], pairs: TypePair[]): TypeDef => ({ key: k, label, hint, props: [...colors, ...btnShape(k, `.vtx-${k}`)], pairs });
const field = (tail: string, css: string): R => ['.vtx-input', '.vtx-select'].map((c) => [c + tail, css]);
const FREE = ':not([readonly]):not(:disabled):not(.invalid):not(.is-invalid > *)';
const KPI = '.vtx-kpi:not(.vtx-kpi--info):not(.vtx-kpi--warning):not(.vtx-kpi--danger):not(.vtx-kpi--success)';
const TH = '.vtx-table th:not(.vtx-table__filter-row th)';
const NAV = '.vtx-sidebar .vtx-nav__item';
const BADGES: [string, string][] = [['success', 'Thành công'], ['warning', 'Cảnh báo'], ['danger', 'Từ chối, quá hạn'], ['info', 'Thông tin']];
const METRICS: [string, string, string][] = [['revenue', 'Doanh thu', '#2a6fdb'], ['cost', 'Chi phí', '#e0592a'], ['profit', 'Lợi nhuận', '#0f8f6c'], ['overdue', 'Quá hạn', '#d0342c']];

export const TYPES: TypeDef[] = [
  {
    key: 'common', label: 'Chung mọi loại', hint: 'Đổi một chỗ, mọi loại chưa chỉnh riêng đổi theo.', pairs: [],
    props: [
      px('common.radius', 'Bo góc nút, ô nhập', '4', [], 0, 20),
      px('common.radiusCard', 'Bo góc bảng, thẻ', '8', [], 0, 24),
      px('common.border', 'Độ dày viền', '1', [], 0, 4),
      shadow('common.shadow', '@elevation-1', []),
      px('common.height', 'Chiều cao nút, ô nhập', '32', [], 24, 48),
      px('common.font', 'Cỡ chữ', '13', [], 11, 18),
    ],
  },
  btn('btn--primary', 'Nút chính', 'Lưu, Ghi nhận, Gửi duyệt.', [
    color('btn--primary.bg', 'Màu nền', '@color-accent', [['.vtx-btn--primary:not(:hover):not(:active)', 'background']]),
    color('btn--primary.hover', 'Màu nền khi rê chuột', '@color-accent-hover', [['.vtx-btn--primary:hover:not(:disabled):not(:active)', 'background']]),
    color('btn--primary.text', 'Màu chữ', '@color-on-accent', [['.vtx-btn--primary', 'color']]),
  ], [pair('Chữ trên nút', 'btn--primary.text', 'btn--primary.bg', 'btn--primary.bg'), pair('Chữ khi rê chuột', 'btn--primary.text', 'btn--primary.hover', 'btn--primary.hover')]),
  btn('btn--secondary', 'Nút phụ', 'Xuất Excel, Huỷ, Quay lại.', [
    color('btn--secondary.bg', 'Màu nền', '@surface-default', [['.vtx-btn--secondary:not(:hover)', 'background']]),
    color('btn--secondary.text', 'Màu chữ', ['@color-accent', '@text-link'], [['.vtx-btn--secondary', 'color']]),
    color('btn--secondary.line', 'Màu viền', '@color-accent-border', [['.vtx-btn--secondary', 'border-color']]),
  ], [pair('Chữ trên nút', 'btn--secondary.text', 'btn--secondary.bg')]),
  btn('btn--success', 'Nút xác nhận', 'Duyệt, Hoàn tất.', [
    color('btn--success.bg', 'Màu nền', '@status-success', [['.vtx-btn--success', 'background']]),
    color('btn--success.text', 'Màu chữ', ['#ffffff', '#1e1e1e'], [['.vtx-btn--success', 'color']]),
  ], [pair('Chữ trên nút', 'btn--success.text', 'btn--success.bg', 'btn--success.bg')]),
  btn('btn--danger', 'Nút xoá, từ chối', 'Xoá, Từ chối.', [
    color('btn--danger.bg', 'Màu nền', '@status-danger', [['.vtx-btn--danger', 'background']]),
    color('btn--danger.text', 'Màu chữ', '#ffffff', [['.vtx-btn--danger', 'color']]),
  ], [pair('Chữ trên nút', 'btn--danger.text', 'btn--danger.bg', 'btn--danger.bg')]),
  {
    key: 'input', label: 'Ô nhập, ô chọn', hint: 'Ô tìm kiếm, bộ lọc, trường trong form.',
    props: [
      color('input.bg', 'Màu nền', '@surface-default', field(FREE, 'background')),
      color('input.text', 'Màu chữ', '@text-primary', field(FREE, 'color')),
      color('input.line', 'Màu viền', '@border-default', field(FREE, 'border-color')),
      color('input.focus', 'Màu viền khi đang nhập', '@color-accent', field(`${FREE}:focus`, 'border-color')),
      px('input.radius', 'Bo góc', '@common.radius', field('', 'border-radius'), 0, 20, true),
      px('input.border', 'Độ dày viền', '@common.border', field('', 'border-width'), 0, 4),
      shadow('input.shadow', 'none', field(':not(:focus)', 'box-shadow')),
      px('input.height', 'Chiều cao', '@common.height', field(':not(.vtx-input--sm):not(.vtx-input--lg):not(.vtx-select--sm):not(.vtx-select--lg)', 'height'), 24, 48),
      px('input.font', 'Cỡ chữ', '@common.font', field(':not(.vtx-input--sm):not(.vtx-input--lg):not(.vtx-select--sm):not(.vtx-select--lg)', 'font-size'), 11, 18),
    ],
    pairs: [pair('Chữ trong ô', 'input.text', 'input.bg')],
  },
  {
    key: 'table', label: 'Bảng danh sách', hint: 'Mọi bảng dữ liệu.',
    props: [
      color('table.headBg', 'Nền tiêu đề cột', '@surface-sunken', [[TH, 'background']]),
      color('table.headText', 'Chữ tiêu đề cột', '@text-secondary', [[TH, 'color']]),
      color('table.text', 'Chữ trong bảng', '@text-primary', [['.vtx-table td', 'color']]),
      color('table.line', 'Đường kẻ dòng', '@border-subtle', [['.vtx-table td', 'border-bottom-color']]),
      color('table.hover', 'Nền dòng khi rê chuột', '@surface-hover', [['.vtx-table tbody tr:hover', 'background']]),
      px('table.radius', 'Bo góc khung bảng', '@common.radiusCard', [['.vtx-table-wrap', 'border-radius'], ['.vtx-table-wrap .vtx-table th:first-child', 'border-top-left-radius'], ['.vtx-table-wrap .vtx-table th:last-child', 'border-top-right-radius']], 0, 24),
      px('table.border', 'Độ dày viền khung', '@common.border', [['.vtx-table-wrap', 'border-width']], 0, 4),
      shadow('table.shadow', 'none', [['.vtx-table-wrap', 'box-shadow']]),
      px('table.padY', 'Độ thoáng của dòng', '8', [['.vtx-table:not(.vtx-table--compact) td', 'padding-top,padding-bottom']], 2, 20),
      px('table.font', 'Cỡ chữ', '@common.font', [['.vtx-table td', 'font-size']], 11, 18),
      px('table.headFont', 'Cỡ chữ tiêu đề cột', '12', [[TH, 'font-size']], 10, 16),
    ],
    pairs: [pair('Tiêu đề cột', 'table.headText', 'table.headBg'), pair('Chữ trong bảng', 'table.text', undefined), pair('Chữ khi rê chuột', 'table.text', 'table.hover')],
  },
  {
    key: 'badge', label: 'Nhãn trạng thái', hint: 'Đã thu, Quá hạn, Chờ duyệt.',
    props: [
      ...BADGES.flatMap(([k, label]) => [
        color(`badge.${k}Text`, `${label}: chữ`, `@status-${k}`, [[`.vtx-badge--${k}`, 'color']]),
        color(`badge.${k}Bg`, `${label}: nền`, `@status-${k}-surface`, [[`.vtx-badge--${k}`, 'background']]),
      ]),
      px('badge.radius', 'Bo góc', '999', [['.vtx-badge:not(.vtx-badge--square)', 'border-radius']], 0, 14, true),
      shadow('badge.shadow', 'none', [['.vtx-badge', 'box-shadow']]),
      px('badge.padX', 'Khoảng đệm ngang', '8', [['.vtx-badge', 'padding-left,padding-right']], 2, 20),
      px('badge.padY', 'Khoảng đệm dọc', '2', [['.vtx-badge', 'padding-top,padding-bottom']], 0, 10),
      px('badge.font', 'Cỡ chữ', '12', [['.vtx-badge', 'font-size']], 10, 16),
      weight('badge.weight', '500', [['.vtx-badge:not(.vtx-badge--square)', 'font-weight']]),
    ],
    pairs: BADGES.map(([k, label]) => pair(label, `badge.${k}Text`, `badge.${k}Bg`)),
  },
  {
    key: 'kpi', label: 'Thẻ số liệu', hint: 'Ô số ở đầu dashboard.',
    props: [
      color('kpi.bg', 'Màu nền', '@surface-default', [[KPI, 'background']]),
      color('kpi.label', 'Chữ tên chỉ tiêu', '@text-secondary', [[`${KPI} .vtx-kpi__label`, 'color']]),
      color('kpi.value', 'Chữ số', '@text-primary', [[`${KPI} .vtx-kpi__value`, 'color']]),
      color('kpi.line', 'Màu viền', '@border-default', [[KPI, 'border-top-color,border-right-color,border-bottom-color']]),
      color('kpi.stripe', 'Màu vạch trái', '@border-strong', [[`${KPI}:not(.vtx-kpi--click:hover)`, 'border-left-color']]),
      px('kpi.radius', 'Bo góc', '@common.radiusCard', [['.vtx-kpi', 'border-radius']], 0, 24),
      px('kpi.border', 'Độ dày viền', '@common.border', [['.vtx-kpi', 'border-top-width,border-right-width,border-bottom-width']], 0, 4),
      px('kpi.stripeW', 'Độ dày vạch trái', '3', [['.vtx-kpi', 'border-left-width']], 0, 8),
      shadow('kpi.shadow', '@common.shadow', [['.vtx-kpi:not(.vtx-kpi--click:hover)', 'box-shadow']]),
      px('kpi.pad', 'Khoảng đệm', '12', [['.vtx-kpi', 'padding']], 4, 28),
      px('kpi.font', 'Cỡ chữ số', '20', [['.vtx-kpi__value', 'font-size']], 14, 36),
    ],
    pairs: [pair('Tên chỉ tiêu', 'kpi.label', 'kpi.bg'), pair('Số', 'kpi.value', 'kpi.bg')],
  },
  {
    key: 'tab', label: 'Tab', hint: 'Dải tab trong màn.',
    props: [
      color('tab.text', 'Chữ tab thường', '@text-secondary', [['.vtx-tab:not(.is-active):not(:hover)', 'color']]),
      color('tab.active', 'Chữ tab đang mở', ['@color-accent', '@text-link'], [['.vtx-tab.is-active', 'color']]),
      color('tab.line', 'Vạch tab đang mở', ['@color-accent', '@text-link'], [['.vtx-tab.is-active', 'border-bottom-color']]),
      px('tab.lineW', 'Độ dày vạch', '2', [['.vtx-tab', 'border-bottom-width']], 0, 6),
      px('tab.padX', 'Khoảng đệm ngang', '16', [['.vtx-tab', 'padding-left,padding-right']], 4, 32),
      px('tab.font', 'Cỡ chữ', '@common.font', [['.vtx-tab', 'font-size']], 11, 18),
    ],
    pairs: [pair('Tab thường', 'tab.text', undefined), pair('Tab đang mở', 'tab.active', undefined)],
  },
  {
    key: 'menu', label: 'Menu trái', hint: 'Thanh điều hướng.',
    props: [
      color('menu.bg', 'Màu nền', '@surface-default', [['.vtx-sidebar', 'background']]),
      color('menu.text', 'Màu chữ', '@text-secondary', [[`${NAV}:not(.is-active):not(:hover)`, 'color']]),
      color('menu.activeBg', 'Nền mục đang mở', '@color-accent-subtle', [[`${NAV}.is-active`, 'background']]),
      color('menu.activeText', 'Chữ mục đang mở', ['@color-accent', '@text-link'], [[`${NAV}.is-active`, 'color']]),
      px('menu.radius', 'Bo góc mục', '@common.radius', [[NAV, 'border-radius']], 0, 18, true),
      px('menu.height', 'Chiều cao mục', '36', [[`${NAV}:not(.vtx-nav__sub *)`, 'height']], 26, 52),
      px('menu.font', 'Cỡ chữ', '@common.font', [[NAV, 'font-size']], 11, 18),
      shadow('menu.shadow', 'none', [['.vtx-sidebar', 'box-shadow']]),
    ],
    pairs: [pair('Mục thường', 'menu.text', 'menu.bg'), pair('Mục đang mở', 'menu.activeText', 'menu.activeBg', 'menu.activeText', 4.5, 'menu.bg')],
  },
  {
    key: 'modal', label: 'Popup', hint: 'Cửa sổ nhập liệu, xác nhận.',
    props: [
      color('modal.bg', 'Màu nền', '@surface-raised', [['.vtx-modal', 'background']]),
      color('modal.title', 'Chữ tiêu đề', '@text-primary', [['.vtx-modal__head h3', 'color']]),
      color('modal.line', 'Màu viền', '@border-default', [['.vtx-modal', 'border-color']]),
      px('modal.radius', 'Bo góc', '12', [['.vtx-modal', 'border-radius']], 0, 28),
      px('modal.border', 'Độ dày viền', '@common.border', [['.vtx-modal', 'border-width']], 0, 4),
      shadow('modal.shadow', '@elevation-4', [['.vtx-modal', 'box-shadow']]),
      px('modal.font', 'Cỡ chữ tiêu đề', '16', [['.vtx-modal__head h3', 'font-size']], 12, 24),
    ],
    pairs: [pair('Tiêu đề', 'modal.title', 'modal.bg')],
  },
  {
    key: 'metric', label: 'Chỉ tiêu tài chính', hint: 'Màu cố định của từng chỉ tiêu trên biểu đồ.',
    props: [
      ...METRICS.map(([k, label, c]) => color(`metric.${k}`, label, c, [['', `--ds-metric-${k}`]])),
      px('metric.radius', 'Bo đầu cột', '4', [['', '--ds-metric-bar-radius']], 0, 14),
      px('metric.width', 'Bề rộng cột', '20', [['', '--ds-metric-bar-width']], 6, 36),
    ],
    pairs: METRICS.map(([k, label]) => pair(`${label} trên nền`, `metric.${k}`, undefined, `metric.${k}`, 3)),
  },
];
export const PROPS = new Map(TYPES.flatMap((t) => t.props.map((p) => [p.id, p] as const)));

/** Phạm vi: toàn hệ thống hoặc riêng một phân hệ (thuộc tính data-module trên khung trang). */
export const SCOPES = [
  { key: 'all', label: 'Toàn hệ thống' },
  { key: 'finance', label: 'Quản trị dự án & Tài chính' },
  { key: 'timekeeping', label: 'Timekeeping' },
  { key: 'payroll', label: 'PayRoll' },
  { key: 'recruitment', label: 'Recruitment' },
  { key: 'hr', label: 'Human Resources' },
];

/** Độ nổi gốc trong vtx-electric.css. */
export const ELEVATION: Record<Mode, Record<string, string>> = {
  light: { '--ds-elevation-1': '0 1px 2px rgba(0, 0, 0, 0.08)', '--ds-elevation-2': '0 2px 8px rgba(0, 0, 0, 0.10)', '--ds-elevation-3': '0 8px 24px rgba(0, 0, 0, 0.12)', '--ds-elevation-4': '0 16px 48px rgba(0, 0, 0, 0.16)' },
  dark: { '--ds-elevation-1': '0 1px 2px rgba(0, 0, 0, 0.40)', '--ds-elevation-2': '0 2px 8px rgba(0, 0, 0, 0.48)', '--ds-elevation-3': '0 8px 24px rgba(0, 0, 0, 0.56)', '--ds-elevation-4': '0 16px 48px rgba(0, 0, 0, 0.64)' },
};
export const SHADOWS = [
  { key: 'none', label: 'Không' },
  { key: '@elevation-1', label: 'Nhẹ' },
  { key: '@elevation-2', label: 'Vừa' },
  { key: '@elevation-3', label: 'Nổi' },
  { key: '@elevation-4', label: 'Nổi cao' },
];

/** Kiểu dáng dựng sẵn: chỉ đổi hình khối, không đổi màu. */
export const LOOKS: { label: string; hint: string; set: Record<string, string> }[] = [
  { label: 'Đang dùng', hint: 'Bo 4 / 8px, bóng nhẹ', set: {} },
  { label: 'Vuông vắn', hint: 'Không bo, không bóng', set: { 'common.radius': '0', 'common.radiusCard': '0', 'common.shadow': 'none' } },
  { label: 'Bo mềm', hint: 'Bo 8 / 14px, bóng vừa', set: { 'common.radius': '8', 'common.radiusCard': '14', 'common.shadow': '@elevation-2' } },
  { label: 'Nổi khối', hint: 'Bo 6 / 10px, bóng rõ', set: { 'common.radius': '6', 'common.radiusCard': '10', 'common.shadow': '@elevation-3' } },
  { label: 'Gọn, nhiều dòng', hint: 'Nút thấp, chữ 12px', set: { 'common.height': '28', 'common.font': '12', 'table.padY': '4' } },
];
export const LOOK_KEYS = [...new Set(LOOKS.flatMap((l) => Object.keys(l.set)))];
