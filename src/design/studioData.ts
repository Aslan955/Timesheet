/** Bảng màu & Design system — dữ liệu gốc: thư viện bảng màu, token VTX, quyền. */
import { divergeSafe, ramp, type Mode, type PaletteKind } from './color';

export type Source = 'suggest' | 'imis' | 'mine';
export const BLOCKS = ['Khối A', 'Khối B', 'Khối C', 'Khối D', 'Khối E', 'Khối F', 'Khối G', 'Khối H'];
/** Ngữ cảnh dùng để xem thử: tên chỉ tiêu và số liệu minh hoạ theo 4 quý. */
export interface Demo {
  title: string;
  unit?: string;
  labels?: string[];
  data?: number[][];
  /** Các phần cộng lại thành tổng ⇒ hiện thêm biểu đồ tỷ trọng */
  whole?: boolean;
}
export const DEFAULT_DEMO: Record<PaletteKind, Demo> = {
  categorical: { title: 'Chi phí theo khoản mục', labels: ['Nhân sự', 'Thuê ngoài', 'Phần mềm', 'Thiết bị', 'Văn phòng', 'Marketing', 'Đào tạo', 'Khác'], whole: true },
  sequential: { title: 'Chi phí theo khối và tháng' },
  diverging: { title: 'Tỷ suất lãi, lỗ theo khối', unit: '%' },
};
export interface Palette {
  id: string;
  name: string;
  kind: PaletteKind;
  source: Source;
  colors: string[];
  tags: string[];
  demo?: Demo;
  by?: string;
}
export const KIND_LABEL: Record<PaletteKind, string> = { categorical: 'Phân loại', sequential: 'Đậm nhạt', diverging: 'Hai cực' };
export const KIND_HINT: Record<PaletteKind, string> = {
  categorical: 'Mỗi màu là một chỉ tiêu: doanh thu, chi phí, lợi nhuận, khoản mục chi',
  sequential: 'Một tông, càng đậm càng nhiều: nợ quá hạn, giải ngân, lãi vay',
  diverging: 'Hai phía của một mốc: lãi / lỗ, vượt / hụt kế hoạch',
};
export const SOURCE_LABEL: Record<Source, string> = { suggest: 'Gợi ý', imis: 'iMIS đang dùng', mine: 'Tự tạo' };

type Opt = { demo?: Demo; tags?: string[] };
const FIN = 'tài chính';
const cat = (id: string, name: string, colors: string, { demo, tags = [FIN] }: Opt = {}): Palette => ({ id, name, kind: 'categorical', source: 'suggest', colors: colors.split(' '), tags, demo });
const seq = (id: string, name: string, base: string, title: string, unit = 'tỷ đồng', n = 7): Palette => ({ id, name, kind: 'sequential', source: 'suggest', colors: ramp(base, n), tags: [FIN], demo: { title, unit } });
const div = (id: string, name: string, a: string, b: string, title: string, unit = '%'): Palette => ({ id, name, kind: 'diverging', source: 'suggest', colors: divergeSafe(a, b, 7), tags: [FIN], demo: { title, unit } });
const now = (id: string, name: string, colors: string, o: Opt): Palette => ({ ...cat(id, name, colors, o), source: 'imis' });

export const LIBRARY: Palette[] = [
  // Tài chính — màu gán theo nghĩa của từng chỉ tiêu
  cat('f-thuchi', 'Doanh thu, chi phí, lợi nhuận', '#2a6fdb #e0592a #0f8f6c', { demo: { title: 'Kết quả kinh doanh', labels: ['Doanh thu', 'Chi phí', 'Lợi nhuận'], data: [[42, 55, 61, 78], [35, 38, 52, 49], [7, 17, 9, 29]] } }),
  cat('f-khtt', 'Kế hoạch, thực tế, dự báo', '#7b8fd6 #0b5fc4 #d98a00', { demo: { title: 'Doanh thu so với kế hoạch', labels: ['Kế hoạch', 'Thực tế', 'Dự báo'], data: [[45, 50, 60, 75], [42, 55, 61, 78], [44, 53, 63, 72]] } }),
  cat('f-pakd', 'Phương án kinh doanh', '#1f5fa8 #eb6834 #a05bc7 #1baf7a', { demo: { title: 'Phương án kinh doanh dự án', labels: ['Doanh thu', 'Giá vốn', 'CP quản lý', 'Lợi nhuận'], data: [[42, 55, 61, 78], [24, 30, 36, 44], [9, 11, 12, 13], [9, 14, 13, 21]] } }),
  cat('f-congno', 'Tình trạng công nợ', '#1f7ae0 #c98a00 #d0342c', { demo: { title: 'Công nợ phải thu', labels: ['Trong hạn', 'Sắp đến hạn', 'Quá hạn'], data: [[52, 48, 57, 61], [18, 24, 21, 27], [9, 14, 12, 8]], whole: true } }),
  cat('f-cocau', 'Cơ cấu chi phí', '#1d5fbf #e07b1a #12937a #8a5bd1 #c23b5e', { demo: { title: 'Chi phí theo khoản mục', labels: ['Nhân sự', 'Thuê ngoài', 'Phần mềm', 'Thiết bị', 'Văn phòng'], whole: true } }),
  cat('f-dongtien', 'Nguồn dòng tiền', '#0b86b8 #c9512b #6a55c9 #4f8a1c', { demo: { title: 'Dòng tiền vào', labels: ['Bán hàng', 'Vay vốn', 'Góp vốn', 'Thu khác'], whole: true } }),
  cat('f-nguonvon', 'Cơ cấu nguồn vốn', '#174ea6 #0f9d8a #b7791f #a23e8c', { demo: { title: 'Nguồn vốn', labels: ['Vốn chủ', 'Vay ngắn hạn', 'Vay dài hạn', 'Phải trả'], whole: true } }),
  cat('f-khoi8', 'Tám khối kinh doanh', '#1f63b5 #e0702a #119b7f #9b59c9 #a8860c #c93d63 #2aa0c8 #5d8a1f', { demo: { title: 'Doanh thu theo khối', labels: BLOCKS, whole: true } }),
  seq('f-quahan', 'Nợ quá hạn', '#d0342c', 'Nợ quá hạn theo khối và tháng', 'tỷ đồng', 5),
  seq('f-giaingan', 'Giải ngân', '#1f63b5', 'Giải ngân theo khối và tháng'),
  seq('f-chiphi', 'Mức chi', '#d9661f', 'Chi phí theo khối và tháng'),
  seq('f-bienln', 'Biên lợi nhuận', '#0f8f6c', 'Biên lợi nhuận gộp theo khối và tháng', '%'),
  seq('f-laivay', 'Lãi vay', '#6d4fc4', 'Lãi vay phải trả theo khối và tháng', 'triệu đồng'),
  div('f-lailo', 'Lãi, lỗ', '#1f63b5', '#d0342c', 'Tỷ suất lãi, lỗ theo khối'),
  div('f-vuothut', 'Vượt, hụt kế hoạch', '#0f8f7a', '#d9661f', 'Doanh thu so với kế hoạch'),
  div('f-thuan', 'Dòng tiền thuần', '#0b86b8', '#b8860b', 'Dòng tiền thuần theo khối', 'tỷ đồng'),
  div('f-ngansach', 'Còn, vượt ngân sách', '#5b4fc7', '#c98a00', 'Ngân sách còn lại so với được duyệt'),
  // Màu đang có trên iMIS
  now('i-ap', 'Dashboard công nợ phải trả', '#1f4e79 #9f2a40 #f47230 #0f766e #257de0', { demo: { title: 'Công nợ phải trả', labels: ['Còn phải trả', 'Đến hạn hôm nay', 'Đến hạn 7 ngày', 'Chi hôm nay', 'Chi 7 ngày tới'] } }),
  now('i-vtx', 'Nhận diện VTX Electric', '#001960 #006cff #a6e22e #ff3b5c #ffc53d', { tags: ['thương hiệu'] }),
  now('i-ta', 'Dashboard team TA', '#2a78d6 #eb6834 #1baf7a', { tags: ['tuyển dụng'] }),
  now('i-work', 'Biểu đồ iMIS Work', '#2684ff #36b37e #de350b #ff991f', { tags: ['công việc'] }),
  // Dùng chung
  cat('s-cho', 'Chợ sớm', '#0793ba #ee5d18 #a375f1 #677e00', { tags: ['rực rỡ'] }),
  cat('s-bang', 'Bảng hiệu phố', '#3c52ea #4b9b00 #dd48ac #ac6d01 #0596b2', { tags: ['rực rỡ'] }),
  cat('s-gom', 'Men gốm', '#7d9f57 #178eaf #c9753e #ab6fb2', { tags: ['dịu'] }),
  cat('s-lua', 'Lụa phơi', '#639958 #b565a1 #bb7829 #0a90bd', { tags: ['dịu'] }),
  cat('s-son', 'Sơn mài', '#0a86a4 #a73e02 #9964c3 #306801', { tags: ['trầm'] }),
  cat('s-go', 'Phòng họp gỗ', '#b4514e #0f72ba #827500 #9f66ab #087958', { tags: ['trầm'] }),
];

// ==========================================================================
// Token — giá trị gốc lấy từ wwwroot/css/ds/vtx-electric.css
// ==========================================================================
export interface Token {
  key: string;
  label: string;
  group: string;
  light: string;
  dark: string;
}
const t = (group: string, key: string, label: string, light: string, dark: string): Token => ({ key, label, group, light, dark });
export const TOKENS: Token[] = [
  t('Nhận diện', 'color-brand', 'Màu thương hiệu', '#001960', '#001960'),
  t('Nhận diện', 'color-accent', 'Màu nhấn (nút chính)', '#001960', '#006cff'),
  t('Nhận diện', 'color-accent-hover', 'Màu nhấn khi rê chuột', '#002e8a', '#2984ff'),
  t('Nhận diện', 'color-accent-active', 'Màu nhấn khi bấm', '#0044b8', '#529bff'),
  t('Nhận diện', 'color-on-accent', 'Chữ trên màu nhấn', '#ffffff', '#ffffff'),
  t('Bề mặt', 'surface-page', 'Nền trang', '#f7f8fa', '#121417'),
  t('Bề mặt', 'surface-default', 'Nền khung nội dung', '#ffffff', '#1e1e1e'),
  t('Bề mặt', 'surface-raised', 'Nền popup', '#ffffff', '#2a2f37'),
  t('Bề mặt', 'surface-sunken', 'Nền đầu bảng', '#eef1f5', '#121417'),
  t('Viền', 'border-subtle', 'Viền nhạt', '#eef1f5', '#2a2f37'),
  t('Viền', 'border-default', 'Viền thường', '#dfe4eb', '#3f4954'),
  t('Viền', 'border-strong', 'Viền đậm', '#c9d1db', '#5f6b7a'),
  t('Chữ', 'text-primary', 'Chữ chính', '#1e1e1e', '#f7f8fa'),
  t('Chữ', 'text-secondary', 'Chữ phụ', '#3f4954', '#c9d1db'),
  t('Chữ', 'text-muted', 'Chữ mờ', '#5f6b7a', '#8b97a6'),
  t('Chữ', 'text-link', 'Đường dẫn', '#001960', '#3d8fff'),
  t('Trạng thái', 'status-success', 'Thành công', '#648c13', '#a6e22e'),
  t('Trạng thái', 'status-warning', 'Cảnh báo', '#b8860b', '#ffc53d'),
  t('Trạng thái', 'status-danger', 'Lỗi / từ chối', '#fd002b', '#ff3b5c'),
  t('Trạng thái', 'status-info', 'Thông tin', '#006cff', '#3d8fff'),
];
/** Token pha loãng: giữ giá trị gốc tới khi màu nguồn bị đổi, lúc đó tính lại từ màu nguồn. */
export interface Derived {
  key: string;
  from: string;
  light: [string, number];
  dark: [string, number];
}
export const DERIVED: Derived[] = [
  { key: 'color-accent-subtle', from: 'color-accent', light: ['#001960', 0.1], dark: ['#006cff', 0.18] },
  { key: 'color-accent-border', from: 'color-accent', light: ['#001960', 0.32], dark: ['#006cff', 0.45] },
  { key: 'color-focus-ring', from: 'color-accent', light: ['#001960', 0.55], dark: ['#006cff', 0.55] },
  { key: 'surface-selected', from: 'color-accent', light: ['#001960', 0.12], dark: ['#006cff', 0.22] },
  { key: 'surface-hover', from: 'text-primary', light: ['#1e1e1e', 0.04], dark: ['#ffffff', 0.06] },
  { key: 'status-success-surface', from: 'status-success', light: ['#a6e22e', 0.16], dark: ['#a6e22e', 0.18] },
  { key: 'status-warning-surface', from: 'status-warning', light: ['#ffc53d', 0.18], dark: ['#ffc53d', 0.18] },
  { key: 'status-danger-surface', from: 'status-danger', light: ['#ff3b5c', 0.12], dark: ['#ff3b5c', 0.18] },
  { key: 'status-info-surface', from: 'status-info', light: ['#006cff', 0.1], dark: ['#006cff', 0.18] },
];

/** Cặp chữ / nền phải đọc được. `fix` = token sẽ chỉnh khi bấm Sửa. */
export interface Pair {
  label: string;
  fg: string;
  bg: string;
  need: number;
  fix: string;
}
const p = (label: string, fg: string, bg: string, need = 4.5, fix = fg): Pair => ({ label, fg, bg, need, fix });
export const PAIRS: Pair[] = [
  p('Chữ chính trên khung', 'text-primary', 'surface-default'),
  p('Chữ phụ trên khung', 'text-secondary', 'surface-default'),
  p('Chữ mờ trên khung', 'text-muted', 'surface-default'),
  p('Chữ mờ trên nền trang', 'text-muted', 'surface-page'),
  p('Tiêu đề cột trên đầu bảng', 'text-secondary', 'surface-sunken'),
  p('Đường dẫn trên khung', 'text-link', 'surface-default'),
  p('Chữ nút chính', 'color-on-accent', 'color-accent', 4.5, 'color-accent'),
  p('Chữ nút chính khi rê chuột', 'color-on-accent', 'color-accent-hover', 4.5, 'color-accent-hover'),
  p('Chữ nút chính khi bấm', 'color-on-accent', 'color-accent-active', 4.5, 'color-accent-active'),
  p('Nhãn Thành công', 'status-success', 'status-success-surface'),
  p('Nhãn Cảnh báo', 'status-warning', 'status-warning-surface'),
  p('Nhãn Từ chối', 'status-danger', 'status-danger-surface'),
  p('Nhãn Thông tin', 'status-info', 'status-info-surface'),
];

// ==========================================================================
// Quyền — kiểm theo key, không kiểm theo tên vai trò
// ==========================================================================
export const PERMS = [
  { key: 'Pages.DesignStudio', label: 'Xem màn' },
  { key: 'Pages.DesignStudio.Palette', label: 'Lưu / xoá bảng màu' },
  { key: 'Pages.DesignStudio.Standard', label: 'Đặt bảng màu chuẩn' },
  { key: 'Pages.DesignStudio.Tokens', label: 'Sửa token' },
  { key: 'Pages.DesignStudio.Types', label: 'Tuỳ chỉnh theo loại' },
  { key: 'Pages.DesignStudio.Publish', label: 'Phát hành / khôi phục' },
  { key: 'Pages.DesignStudio.Export', label: 'Xuất CSS / JSON' },
] as const;
export type Perm = (typeof PERMS)[number]['key'];
export const ROLES = ['Quản trị hệ thống', 'Designer', 'Developer', 'BA / QA', 'Nhân viên'] as const;
export type Role = (typeof ROLES)[number];
const P = PERMS.map((x) => x.key);
export const DEFAULT_GRANTS: Record<Role, Perm[]> = {
  'Quản trị hệ thống': [...P],
  Designer: P.filter((k) => k !== 'Pages.DesignStudio.Publish'),
  Developer: ['Pages.DesignStudio', 'Pages.DesignStudio.Export'],
  'BA / QA': ['Pages.DesignStudio', 'Pages.DesignStudio.Palette'],
  'Nhân viên': [],
};
export type Overrides = Record<Mode, Record<string, string>>;
