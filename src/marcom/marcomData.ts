/**
 * MarCom — dữ liệu mẫu + logic dùng chung cho các màn Sinh nhật / Welcome Onboard / Email tự động.
 * Ảnh nhân sự lấy từ hồ sơ Employee (không có kho ảnh riêng).
 *
 * Dữ liệu sinh theo NGÀY HIỆN TẠI để demo lúc nào mở cũng có:
 *  - vài nhân sự sinh nhật đúng hôm nay, trong tuần, trong tháng;
 *  - nhân sự onboard rải quanh đợt Welcome (thứ 3) của tuần hiện tại / tuần trước / tuần sau.
 * Tên nhân sự là tên giả, không dùng dữ liệu thật.
 */

/** Trạng thái hồ sơ Employee (phần liên quan MarCom). */
export type EmployeeStatus = 'Working' | 'Resigned' | 'Cancel Onboard';
export const EMPLOYEE_STATUS_LABEL: Record<EmployeeStatus, string> = {
  Working: 'Đang làm việc',
  Resigned: 'Đã nghỉ việc',
  'Cancel Onboard': 'Cancel Onboard',
};

export interface MarcomEmployee {
  id: string;
  code: string;
  name: string;
  division: string; // Division (Khối)
  position: string;
  email: string;
  dob: string; // YYYY-MM-DD
  photoUrl: string | null; // null = chưa có ảnh trên hồ sơ
  // @an-giao-dien TRƯỜNG: không hiện trên giao diện, không nơi nào đọc giá trị (chỉ khai báo / được ghi vào).
  photoUpdatedAt: string | null; // YYYY-MM-DD
  /** Ngày onboard (ngày vào làm thực tế / dự kiến). Nhân sự cũ cũng có, chỉ nhân sự mới dùng cho Welcome. */
  onboardDate: string;
  isNewHire: boolean;
  status: EmployeeStatus;
  /** = status 'Working'. false (nghỉ việc / Cancel Onboard) → không hiện box sinh nhật, không gửi mail, không vào đợt Welcome. */
  active: boolean;
  /** Lý do huỷ khi status = 'Cancel Onboard' (HCNS nhập). */
  cancelReason?: string;
  /** Nguồn ảnh MarCom dùng: 'upload' khi đã có ảnh tải lên, ngược lại 'employee'; photoUrl = ảnh hiệu lực. */
  photoSource?: PhotoSource;
  /** Ảnh gốc trên hồ sơ Employee. */
  employeePhotoUrl?: string | null;
  /** Ảnh MarCom tải lên. */
  uploadedPhotoUrl?: string | null;
  uploadedPhotoName?: string | null;
}

export type PhotoSource = 'employee' | 'upload';

/** Dung lượng tối đa mọi ảnh MarCom tải lên (ảnh chúc mừng, banner, ảnh nền, nền thiệp). */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
// đồng bộ code iMIS 05/11 — MarcomImageRules: PNG/JPG/WebP ≤ 5MB
export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp';
export const isAllowedImage = (f: File) => IMAGE_ACCEPT.split(',').includes(f.type) && f.size > 0 && f.size <= MAX_IMAGE_BYTES;

// đồng bộ code iMIS 18/11 — MarcomImageRules: banner trang chủ nhận thêm GIF động ≤ 10MB và video ngắn MP4/WebM ≤ 20MB (tự chạy, tắt tiếng, lặp)
export const MAX_GIF_BYTES = 10 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 20 * 1024 * 1024;
export const BANNER_ACCEPT = `${IMAGE_ACCEPT},image/gif,video/mp4,video/webm`;
export const isVideoType = (type: string) => type === 'video/mp4' || type === 'video/webm';
export const isAllowedBanner = (f: File) => {
  if (!BANNER_ACCEPT.split(',').includes(f.type) || f.size <= 0) return false;
  const max = isVideoType(f.type) ? MAX_VIDEO_BYTES : f.type === 'image/gif' ? MAX_GIF_BYTES : MAX_IMAGE_BYTES;
  return f.size <= max;
};

// đồng bộ code iMIS 18/11 — MarcomRules: khung banner 8:1 (từ 11/11, trước là 4:1), cảnh báo (không chặn) lệch > 10% hoặc rộng < 1600px
export const BANNER_FITS = ['contain', 'cover', 'fill', 'scale-down', 'none'] as const;
export type BannerFit = (typeof BANNER_FITS)[number];
/** Khung banner trang chủ: tỉ lệ 8:1 (khuyến nghị 3200×400, tối thiểu 1600×200). */
export const BANNER_RATIO = 8;
export const bannerSizeIssue = (w: number, h: number): 'ratio' | 'small' | null => {
  if (w <= 0 || h <= 0) return null;
  if (Math.abs(w / h - BANNER_RATIO) / BANNER_RATIO > 0.1) return 'ratio';
  return w < 1600 ? 'small' : null;
};
/** Hiệu ứng khi slide xuất hiện — MarCom chọn riêng cho từng slide (banner, Sinh nhật, Chào mừng). Mặc định fade = như code hiện tại. */
export const SLIDE_EFFECTS = ['fade', 'slide', 'slide-up', 'zoom', 'flip', 'kenburns', 'none'] as const;
export type SlideEffect = (typeof SLIDE_EFFECTS)[number];
export const SLIDE_EFFECT_LABEL: Record<SlideEffect, [string, string]> = {
  fade: ['Mờ dần', 'Fade'],
  slide: ['Trượt ngang', 'Slide in'],
  'slide-up': ['Trượt lên', 'Slide up'],
  zoom: ['Phóng to', 'Zoom in'],
  flip: ['Lật', 'Flip'],
  kenburns: ['Phóng chậm (Ken Burns)', 'Slow zoom (Ken Burns)'],
  none: ['Không hiệu ứng', 'None'],
};
/** Hiệu ứng trên màn (chạy suốt lúc slide hiển thị) — riêng từng slide, mặc định không có; chia nhóm theo dịp. */
export const SLIDE_OVERLAY_GROUPS = [
  { key: 'basic', label: ['Cơ bản', 'Basic'], items: ['none', 'confetti', 'snow', 'petals', 'hearts', 'balloons', 'sparkles', 'fireworks'] },
  { key: 'sport', label: ['Thể thao', 'Sports'], items: ['football', 'balls', 'medals'] },
  { key: 'vn', label: ['Ngày lễ Việt Nam', 'Vietnamese holidays'], items: ['tet', 'mid-autumn', 'national-day', 'teachers', 'women'] },
  { key: 'intl', label: ['Ngày quốc tế', 'International days'], items: ['new-year', 'christmas', 'halloween', 'children', 'earth'] },
] as const;
export type SlideOverlay = (typeof SLIDE_OVERLAY_GROUPS)[number]['items'][number];
export const SLIDE_OVERLAYS: readonly SlideOverlay[] = SLIDE_OVERLAY_GROUPS.flatMap((g) => g.items);
export const SLIDE_OVERLAY_LABEL: Record<SlideOverlay, [string, string]> = {
  none: ['Không', 'None'],
  confetti: ['🎊 Pháo giấy rơi', '🎊 Confetti'],
  snow: ['❄️ Tuyết rơi', '❄️ Snow'],
  petals: ['🌸 Hoa đào rơi', '🌸 Petals'],
  hearts: ['💖 Tim bay', '💖 Hearts'],
  balloons: ['🎈 Bóng bay', '🎈 Balloons'],
  sparkles: ['✨ Lấp lánh', '✨ Sparkles'],
  fireworks: ['🎆 Pháo hoa', '🎆 Fireworks'],
  football: ['⚽ Bóng đá', '⚽ Football'],
  balls: ['🏀 Bóng các môn', '🏀 Sports balls'],
  medals: ['🏆 Huy chương & cúp', '🏆 Medals & trophy'],
  tet: ['🧧 Tết Nguyên đán', '🧧 Lunar New Year'],
  'mid-autumn': ['🏮 Trung thu', '🏮 Mid-Autumn'],
  'national-day': ['⭐ Quốc khánh 2/9 · 30/4', '⭐ National Day 2/9 · 30/4'],
  teachers: ['📚 Nhà giáo 20/11', '📚 Teachers’ Day 20/11'],
  women: ['💐 Phụ nữ 8/3 · 20/10', '💐 Women’s Day 8/3 · 20/10'],
  'new-year': ['🎆 Năm mới 1/1', '🎆 New Year 1/1'],
  christmas: ['🎄 Giáng sinh', '🎄 Christmas'],
  halloween: ['🎃 Halloween', '🎃 Halloween'],
  children: ['🧸 Thiếu nhi 1/6', '🧸 Children’s Day 1/6'],
  earth: ['🌱 Ngày Trái Đất 22/4', '🌱 Earth Day 22/4'],
};
export const normalizeOverlay = (o?: string | null): SlideOverlay => ((SLIDE_OVERLAYS as readonly string[]).includes(o || '') ? (o as SlideOverlay) : 'none');
export const normalizeEffect = (e?: string | null): SlideEffect => ((SLIDE_EFFECTS as readonly string[]).includes(e || '') ? (e as SlideEffect) : 'fade');
/** Thời gian mỗi slide (giây) — đồng bộ code iMIS 05/11. */
export const SLIDE_SECONDS = [1, 2, 3, 5, 7, 10, 15];

/** Tạm ẩn kênh đăng bài Microsoft Teams (UI + logic khoá ảnh) — đổi true để bật lại. */
// @an-giao-dien KHỐI + LOGIC: kênh đăng bài Microsoft Teams (ô bật đăng Teams, giờ đăng, khoá ảnh khi đã đăng) đang tắt — không có trên giao diện.
export const TEAMS_POST_ENABLED = false;

/** Job mail Welcome của MarCom đã chạy chưa — false: cột trạng thái mail màn Welcome hiện "Chưa kích hoạt" (Q&A #42). */
export const WELCOME_JOB_LIVE = true;
/** Ghi chú log khi tới giờ gửi mà nhân sự chưa có email công ty (Q&A #36). */
export const NOTE_NO_EMAIL = 'Thiếu email công ty';

export type MailKind = 'birthday' | 'welcome';
// đồng bộ code iMIS 05/11 — không có trạng thái "Bỏ qua" (người bị loại không gửi, không ghi log)
export type MailStatus = 'sent' | 'failed' | 'test';

export interface MailLog {
  id: string;
  kind: MailKind;
  employeeId: string;
  employeeName: string;
  to: string;
  sentAt: string; // ISO
  status: MailStatus;
  note?: string;
}

export interface OnboardChange {
  id: string;
  at: string; // ISO
  employeeId: string;
  employeeName: string;
  from: string;
  to: string; // '' = Cancel Onboard (trạng thái Employee chuyển 'Cancel Onboard')
  by: string;
  reason: string;
}

// ---------------------------------------------------------------------------
// Ngày giờ
// ---------------------------------------------------------------------------
export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number) => {
  const r = startOfDay(d);
  r.setDate(r.getDate() + n);
  return r;
};
export const toKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const fromKey = (k: string) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const fmtDate = (k: string | Date) => {
  const d = typeof k === 'string' ? fromKey(k) : k;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};
export const fmtDayMonth = (k: string | Date) => fmtDate(k).slice(0, 5);
export const WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
export const WEEKDAY_LONG = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
export const weekdayOf = (k: string | Date) => (typeof k === 'string' ? fromKey(k) : k).getDay();
export const fmtTime = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
export const fmtDateTime = (iso: string) => `${fmtDate(new Date(iso))} ${fmtTime(iso)}`;

/** Đã qua mốc giờ "HH:mm" của ngày hôm nay chưa. */
export const isPastTimeToday = (hhmm: string, now = new Date()) => {
  const [h, m] = hhmm.split(':').map(Number);
  return now.getHours() * 60 + now.getMinutes() >= h * 60 + m;
};

// ---------------------------------------------------------------------------
// Logic đợt Welcome Onboard
//   Đợt Welcome = thứ 3 hằng tuần. Nhân sự thuộc đợt thứ 3 GẦN NHẤT KỂ TỪ ngày onboard (tính cả chính thứ 3 đó):
//     onboard T2/T3  → đợt thứ 3 tuần này
//     onboard T4..CN → đợt thứ 3 tuần sau
//   ⇔ đợt thứ 3 ngày T gồm nhân sự onboard từ thứ 4 tuần trước (T-6) đến hết thứ 3 (T).
// ---------------------------------------------------------------------------
export const batchTuesdayOf = (k: string | Date) => {
  const d = startOfDay(typeof k === 'string' ? fromKey(k) : k);
  return addDays(d, (2 - d.getDay() + 7) % 7);
};
export const batchWindow = (tuesday: Date) => ({ from: addDays(tuesday, -6), to: startOfDay(tuesday) });

/** Hạn chốt danh sách gửi MarCom: 17:00 thứ 2 trước đợt (đề xuất). */
export const batchDeadline = (tuesday: Date) => {
  const d = addDays(tuesday, -1);
  d.setHours(17, 0, 0, 0);
  return d;
};

export type BatchPhase = 'upcoming' | 'collecting' | 'locked' | 'done';
export const batchPhase = (tuesday: Date, now = new Date()): BatchPhase => {
  const endOfTuesday = addDays(tuesday, 1);
  if (now >= endOfTuesday) return 'done';
  if (now >= batchDeadline(tuesday)) return 'locked';
  if (now >= batchWindow(tuesday).from) return 'collecting';
  return 'upcoming';
};

/** Nhân sự mới thuộc diện Welcome: xếp đợt theo ngày onboard.
 *  - Hoãn = HCNS đổi sang ngày onboard mới → tự xếp lại đợt.
 *  - Cancel Onboard = trạng thái Employee chuyển sang 'Cancel Onboard' → KHÔNG vào đợt Welcome nào, không gửi mail Welcome. */
export const inWelcomeBatch = (e: MarcomEmployee) => e.isNewHire && e.status === 'Working';
/** Khung Cancel của màn Welcome: Cancel Onboard + người rút / nghỉ việc trước ngày onboard (Q&A #34). */
export const isWithdrawnNewHire = (e: MarcomEmployee) => e.isNewHire && e.status !== 'Working';

/** Nhân sự của đợt thứ 3 `tuesday` (cửa sổ batchWindow), loại Cancel Onboard / nghỉ việc; sắp theo ngày onboard rồi họ tên. */
export const welcomeBatchMembers = (employees: MarcomEmployee[], tuesday: Date) => {
  const { from, to } = batchWindow(tuesday);
  return employees
    .filter((e) => inWelcomeBatch(e) && fromKey(e.onboardDate) >= from && fromKey(e.onboardDate) <= to)
    .sort((a, b) => a.onboardDate.localeCompare(b.onboardDate) || a.name.localeCompare(b.name, 'vi'));
};

/** Đợt đang hiện trên Box trang chủ = thứ 3 gần nhất ≤ hôm nay (hiện từ T đến hết T+6). */
export const shownBatchTuesday = (now = new Date()) => {
  const d = startOfDay(now);
  return addDays(d, -((d.getDay() - 2 + 7) % 7));
};

// ---------------------------------------------------------------------------
// Ảnh đại diện mẫu (SVG nội tuyến, không phụ thuộc mạng)
// ---------------------------------------------------------------------------
const PALETTE: [string, string][] = [
  ['#0fa57c', '#34d399'],
  ['#3197e5', '#7dd3fc'],
  ['#9b51e0', '#c4b5fd'],
  ['#f59e0b', '#fde68a'],
  ['#e11d48', '#fda4af'],
  ['#0891b2', '#67e8f9'],
  ['#4f46e5', '#a5b4fc'],
  ['#ea580c', '#fdba74'],
];
const initials = (name: string) => {
  const parts = name.trim().split(/\s+/);
  return ((parts[parts.length - 2]?.[0] ?? '') + (parts[parts.length - 1]?.[0] ?? '')).toUpperCase();
};
export const makeAvatar = (name: string, seed: number) => {
  const [a, b] = PALETTE[seed % PALETTE.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="240" height="240" fill="url(#g)"/><circle cx="120" cy="96" r="44" fill="#fff" fill-opacity=".28"/><path d="M40 240c8-52 42-78 80-78s72 26 80 78z" fill="#fff" fill-opacity=".28"/><text x="120" y="112" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="46" font-weight="800" fill="#fff">${initials(name)}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

// ---------------------------------------------------------------------------
// Sinh dữ liệu mẫu
// ---------------------------------------------------------------------------
/** Division (Khối) — cùng bộ khối với module Kinh doanh (G1–G4, BFSI, GPDV) + khối hỗ trợ. */
export const DIVISIONS = ['G1', 'G2', 'G3', 'G4', 'BFSI', 'GPDV', 'Back Office'];
const POSITIONS: Record<string, string[]> = {
  G1: ['Developer', 'Senior Developer', 'Tech Lead', 'Tester'],
  G2: ['Developer', 'Business Analyst', 'Project Manager', 'DevOps Engineer'],
  G3: ['Developer', 'QA Engineer', 'Tech Lead'],
  G4: ['Business Analyst', 'Developer', 'Project Manager'],
  BFSI: ['Account Manager', 'Presales', 'Business Analyst'],
  GPDV: ['Developer', 'Tester', 'Project Manager'],
  'Back Office': ['HR Executive', 'Kế toán viên', 'MarCom Executive', 'PMO Officer'],
};
const NAMES = [
  'Nguyễn Minh Anh', 'Trần Quốc Bảo', 'Lê Thu Hà', 'Phạm Đức Huy', 'Hoàng Gia Linh', 'Vũ Thành Nam', 'Đặng Khánh Vy',
  'Bùi Tuấn Kiệt', 'Đỗ Mai Phương', 'Ngô Hải Đăng', 'Dương Ngọc Trâm', 'Lý Hoàng Long', 'Phan Thảo My', 'Trịnh Văn Quân',
  'Đinh Bảo Ngọc', 'Mai Xuân Trường', 'Tạ Hồng Nhung', 'Lương Đức Thịnh', 'Hồ Thanh Tâm', 'Châu Minh Khôi', 'Kiều Lan Chi',
  'Cao Nhật Minh', 'Tô Phương Thảo', 'Quách Anh Tuấn', 'Lâm Diệu Linh', 'Võ Trọng Nghĩa', 'Âu Bích Ngân', 'Hà Quang Vinh',
  'Triệu Yến Nhi', 'Nghiêm Hữu Phước', 'Thái Kim Oanh', 'Doãn Tiến Dũng', 'Giang Thu Trang', 'Mạc Đình Phong', 'Ninh Hạnh Dung',
  'Khúc Việt Hoàng', 'Lã Minh Thư', 'Viên Công Sơn', 'Từ Ngọc Diệp', 'Ông Bá Lộc',
];
const NEW_HIRE_NAMES = [
  'Phùng Gia Hân', 'Lục Minh Đức', 'Tăng Bảo Châu', 'Bạch Quốc Việt', 'Hứa Thanh Vân', 'Kha Nhật Huy', 'Văn Thùy Dương',
  'Thân Đức Anh', 'Cù Hải Yến', 'Chu Minh Hiếu', 'Ứng Khả Tú', 'La Tuấn Phong', 'Diệp Ánh Tuyết', 'Sầm Hoàng Phúc',
  'Vương Ngọc Hân', 'Lê Hoài An', 'Trương Mỹ Linh',
];

const slug = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .split(/\s+/);
const emailOf = (name: string) => {
  const p = slug(name);
  return `${p[p.length - 1]}.${p.slice(0, -1).map((s) => s[0]).join('')}@aequitas.vn`;
};

/** Sinh danh sách nhân sự mẫu theo ngày tham chiếu (mặc định hôm nay). */
export const buildEmployees = (ref = new Date()): MarcomEmployee[] => {
  const today = startOfDay(ref);
  const y = today.getFullYear();
  const m = today.getMonth();
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const list: MarcomEmployee[] = [];

  // Ngày-tháng sinh: 7 người đúng hôm nay (đủ để banner chạy danh sách), ~6 người khác trong tháng này, còn lại rải đều cả năm
  const dobFor = (i: number): string => {
    const year = 1984 + ((i * 7) % 17);
    if (i < 7) return toKey(new Date(year, m, today.getDate()));
    if (i < 13) {
      const day = ((i * 5 + 2) % daysInMonth) + 1;
      return toKey(new Date(year, m, day === today.getDate() ? Math.min(day + 1, daysInMonth) : day));
    }
    return toKey(new Date(year, (m + 1 + i) % 12, ((i * 11) % 28) + 1));
  };

  NAMES.forEach((name, i) => {
    const division = DIVISIONS[i % DIVISIONS.length];
    const positions = POSITIONS[division];
    const noPhoto = i === 9 || i === 27 || i === 34;
    list.push({
      id: `E${String(i + 1).padStart(3, '0')}`,
      code: `SYN${String(1020 + i * 3).padStart(5, '0')}`,
      name,
      division,
      position: positions[i % positions.length],
      email: emailOf(name),
      dob: dobFor(i),
      photoUrl: noPhoto ? null : makeAvatar(name, i),
      photoUpdatedAt: noPhoto ? null : toKey(addDays(today, -((i * 13) % 300) - 3)),
      onboardDate: toKey(new Date(2018 + (i % 7), (i * 3) % 12, ((i * 7) % 27) + 1)),
      isNewHire: false,
      status: i === 12 ? 'Resigned' : 'Working', // 1 người sinh nhật trong tháng nhưng đã nghỉ việc → bị loại
      active: i !== 12,
    });
  });

  // Nhân sự mới — rải quanh đợt Welcome tuần này
  const tue = batchTuesdayOf(today);
  const offsets: number[] = [
    -10, -8, -7, -7, // đợt trước (đã Welcome)
    -5, -1, 0, 0, 0, 0, 0, 0, // đợt này: thứ 5 tuần trước, thứ 2, thứ 3 x6
    1, 1, 3, // đợt sau: thứ 4 x2, thứ 6
    0, -1, // Cancel Onboard: dự kiến onboard thứ 3 / thứ 2 đợt này nhưng đã huỷ
  ];
  const WITHDRAWN_REASON = 'Nghỉ việc trước ngày onboard';
  const CANCEL_REASONS = ['Ứng viên từ chối offer, nhận việc nơi khác', 'Ứng viên không đến nhận việc, không liên lạc được'];
  NEW_HIRE_NAMES.forEach((name, j) => {
    const i = NAMES.length + j;
    const off = offsets[j];
    const date = addDays(tue, off);
    const division = DIVISIONS[(j * 3) % DIVISIONS.length];
    const positions = POSITIONS[division];
    const noPhoto = j === 6 || j === 12;
    const cancelIdx = j - (NEW_HIRE_NAMES.length - CANCEL_REASONS.length); // 2 người cuối: Cancel Onboard
    const cancelled = cancelIdx >= 0;
    const withdrawn = j === 7; // rút hồ sơ / nghỉ việc trước ngày onboard → khung Cancel (Q&A #34)
    const noEmail = j === 1; // đợt trước (luôn đã qua) — IT chưa tạo email công ty → log "Thiếu email công ty" (Q&A #36)
    list.push({
      id: `E${String(i + 1).padStart(3, '0')}`,
      code: `SYN${String(1400 + j).padStart(5, '0')}`,
      name,
      division,
      position: positions[j % positions.length],
      email: noEmail ? '' : emailOf(name),
      dob: toKey(new Date(1996 + (j % 6), (m + 4 + j) % 12, ((j * 9) % 27) + 1)),
      photoUrl: noPhoto ? null : makeAvatar(name, i),
      photoUpdatedAt: noPhoto ? null : toKey(addDays(date, -4)),
      onboardDate: toKey(date),
      isNewHire: true,
      status: cancelled ? 'Cancel Onboard' : withdrawn ? 'Resigned' : 'Working',
      active: !cancelled && !withdrawn,
      cancelReason: cancelled ? CANCEL_REASONS[cancelIdx] : withdrawn ? WITHDRAWN_REASON : undefined,
    });
  });
  return list;
};

/** Lịch sử gửi mail mẫu: sinh nhật/onboard đã qua trong năm → đã gửi; 1 lỗi; vài bản ghi năm trước (bộ chọn năm). */
export const buildMailLogs = (employees: MarcomEmployee[], ref = new Date()): MailLog[] => {
  const today = startOfDay(ref);
  const logs: MailLog[] = [];
  const at = (d: Date, hh: number, mm: number) => {
    const r = new Date(d);
    r.setHours(hh, mm, 0, 0);
    return r.toISOString();
  };
  employees.forEach((e, idx) => {
    const bday = birthdayThisYear(e, today);
    const passed = bday < today || (bday.getTime() === today.getTime() && isPastTimeToday('09:00', ref));
    // đồng bộ code iMIS 05/11 — năm trước: vài bản ghi để xem bằng bộ chọn năm (idx 4 lỗi năm trước → không gửi lại được)
    if (idx < 8 && e.status === 'Working') {
      const last = birthdayInYear(e, today.getFullYear() - 1);
      logs.push({ id: `L-y-${e.id}`, kind: 'birthday', employeeId: e.id, employeeName: e.name, to: e.email, sentAt: at(last, 9, 0), status: idx === 4 ? 'failed' : 'sent', note: idx === 4 ? 'Mailbox không tồn tại (550 5.1.1)' : undefined });
    }
    // Mail sinh nhật các ngày đã qua trong năm; idx 9 = hôm đó đang tắt tự động → không có bản ghi ("Không gửi")
    // đồng bộ code iMIS 05/11 — người đã nghỉ việc / Cancel Onboard / thiếu email: không gửi, KHÔNG ghi log
    if (passed && idx !== 9 && e.status === 'Working' && e.email) {
      {
        const failed = idx === 5;
        // idx 7: lần đầu lỗi, tự thử lại thành công sau 10 phút → lịch sử ghi cả 2 bản ghi (bản thành công không có ghi chú)
        if (idx === 7) {
          logs.push({ id: `L-bf-${e.id}`, kind: 'birthday', employeeId: e.id, employeeName: e.name, to: e.email, sentAt: at(bday, 9, 0), status: 'failed', note: 'Máy chủ mail tạm thời không phản hồi (421)' });
          logs.push({ id: `L-b-${e.id}`, kind: 'birthday', employeeId: e.id, employeeName: e.name, to: e.email, sentAt: at(bday, 9, 10), status: 'sent' });
        } else logs.push({
          id: `L-b-${e.id}`, kind: 'birthday', employeeId: e.id, employeeName: e.name, to: e.email, sentAt: at(bday, 9, failed ? 0 : 1), status: failed ? 'failed' : 'sent',
          note: failed ? 'Mailbox không tồn tại (550 5.1.1)' : undefined,
        });
      }
    }
    // Mail Welcome (Q&A #25–#43): ngày onboard đã qua (hôm nay thì sau 10:00) → Thành công; thiếu email → Lỗi "Thiếu email công ty";
    // người onboard sớm nhất (đợt trước) hôm đó đang tắt tự động → không có bản ghi ("Không gửi")
    if (WELCOME_JOB_LIVE && e.isNewHire && e.status === 'Working') {
      const d = fromKey(e.onboardDate);
      const sentDay = d < today || (d.getTime() === today.getTime() && isPastTimeToday('10:00', ref));
      const earliest = e.onboardDate === employees.filter((x) => x.isNewHire).map((x) => x.onboardDate).sort()[0];
      if (sentDay && !earliest)
        logs.push(
          e.email
            ? { id: `L-w-${e.id}`, kind: 'welcome', employeeId: e.id, employeeName: e.name, to: e.email, sentAt: at(d, 10, 0), status: 'sent' }
            : { id: `L-w-${e.id}`, kind: 'welcome', employeeId: e.id, employeeName: e.name, to: '', sentAt: at(d, 10, 0), status: 'failed', note: NOTE_NO_EMAIL },
        );
    }
  });
  return logs.sort((a, b) => b.sentAt.localeCompare(a.sentAt));
};

/**
 * Lịch sử thay đổi onboard mẫu — HCNS cập nhật trên Employee, màn Welcome chỉ đồng bộ sang để xếp đợt:
 *  - 1 người lùi từ thứ 3 sang thứ 4 → tự chuyển sang đợt thứ 3 tuần sau (đúng ví dụ trong yêu cầu);
 *  - các hồ sơ Cancel Onboard.
 */
export const buildOnboardChanges = (employees: MarcomEmployee[], ref = new Date()): OnboardChange[] => {
  const tue = batchTuesdayOf(ref);
  const at = (daysAgo: number, hh: number) => {
    const d = addDays(ref, -daysAgo);
    d.setHours(hh, 15, 0, 0);
    return d.toISOString();
  };
  const out: OnboardChange[] = [];
  const moved = employees.find((e) => e.isNewHire && e.status === 'Working' && e.onboardDate === toKey(addDays(tue, 1)));
  if (moved) out.push({ id: `C-${moved.id}`, at: at(1, 16), employeeId: moved.id, employeeName: moved.name, from: toKey(tue), to: moved.onboardDate, by: 'HCNS · Employee', reason: 'Ứng viên xin lùi 1 ngày do bàn giao việc cũ' });
  employees
    .filter((e) => e.isNewHire && e.status === 'Cancel Onboard')
    .forEach((e, i) => out.push({ id: `C-${e.id}`, at: at(2 + i, 10), employeeId: e.id, employeeName: e.name, from: e.onboardDate, to: '', by: 'HCNS · Employee', reason: e.cancelReason ?? '' }));
  return out.sort((a, b) => b.at.localeCompare(a.at));
};

/** Sinh nhật (ngày-tháng) của nhân sự rơi vào năm hiện tại. */
const isLeapYear = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/** Ngày sinh nhật trong năm y — sinh 29/02 mà năm y không nhuận thì chúc ngày 28/02. */
export const birthdayInYear = (e: MarcomEmployee, y: number) => {
  const d = fromKey(e.dob);
  const day = d.getMonth() === 1 && d.getDate() === 29 && !isLeapYear(y) ? 28 : d.getDate();
  return new Date(y, d.getMonth(), day);
};
export const birthdayThisYear = (e: MarcomEmployee, ref = new Date()) => birthdayInYear(e, ref.getFullYear());
export const isBirthdayToday = (e: MarcomEmployee, ref = new Date()) => birthdayThisYear(e, ref).getTime() === startOfDay(ref).getTime();

// đồng bộ code iMIS 05/11 — biến kiểu {PascalCase} như MarcomPlaceholders; biến lạ giữ nguyên
/** Biến tiêu đề Box: số người. */
export const COUNT_VAR = '{Count}';
/** Mẫu tách / nhận diện biến {Xxx}. */
export const VAR_SPLIT = /(\{[A-Za-z]+\})/g;
export const VAR_ONLY = /^\{[A-Za-z]+\}$/;
const mailValues = (e: MarcomEmployee): Record<string, string> => ({
  '{EmployeeName}': e.name,
  '{Division}': e.division,
  '{Position}': e.position,
  '{BirthDate}': fmtDayMonth(e.dob),
  '{OnboardDate}': fmtDate(e.onboardDate),
});
/** Thay biến {Xxx} trong mẫu email (MarcomPlaceholders.Fill). */
export const fillTemplate = (tpl: string, e: MarcomEmployee) => {
  const v = mailValues(e);
  return tpl.replace(/\{[A-Za-z]+\}/g, (m) => v[m] ?? m);
};

export const MAIL_PLACEHOLDERS: { key: string; desc: string; kinds: MailKind[] }[] = [
  { key: '{EmployeeName}', desc: 'Họ và tên', kinds: ['birthday', 'welcome'] },
  { key: '{Division}', desc: 'Division (Khối)', kinds: ['birthday', 'welcome'] },
  { key: '{Position}', desc: 'Vị trí', kinds: ['birthday', 'welcome'] },
  { key: '{BirthDate}', desc: 'Ngày sinh (dd/MM)', kinds: ['birthday'] },
  { key: '{OnboardDate}', desc: 'Ngày onboard (dd/MM/yyyy)', kinds: ['welcome'] },
];

/** Tải ảnh: data URI / object URL → file. */
export const downloadPhoto = (e: MarcomEmployee) => {
  if (!e.photoUrl) return;
  const a = document.createElement('a');
  a.href = e.photoUrl;
  const upExt = e.photoSource === 'upload' ? e.uploadedPhotoName?.split('.').pop() : undefined;
  a.download = `${e.code}_${slug(e.name).join('-')}.${upExt ?? (e.photoUrl.startsWith('data:image/svg') ? 'svg' : 'png')}`;
  a.click();
};
