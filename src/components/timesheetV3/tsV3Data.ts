/**
 * Dữ liệu mẫu + hàm ngày cho Timesheet V3 (lưới issue × ngày kiểu Tempo).
 * Tên người, dự án, issue đều là dữ liệu giả lập.
 */

export type Role = 'member' | 'pm' | 'hod' | 'hcns';
export interface TsPerson { id: string; name: string; division: string; title: string; joined?: string; left?: string }
export interface TsProject { code: string; name: string; pm: string; members: string[]; internal?: boolean }
export type IssueType = 'Story' | 'Task' | 'Bug' | 'Bảo hành' | 'Nội bộ' | 'Nghỉ phép';
export interface TsIssue { key: string; summary: string; project: string; type: IssueType }
/** Trạng thái duyệt đọc từ Nexus, theo từng ngày × dự án. Không còn BLOCK: quá hạn chỉ đếm lần muộn (quy chế 01/2027). */
export type TsStatus = 'draft' | 'review' | 'unlock' | 'approved' | 'rejected';
/** Được tính công: đã duyệt, hoặc đã duyệt và đang chờ mở khoá (mở khoá xong mới mất công) — người dùng chốt 25/12/2026. */
export const isCredited = (st: TsStatus) => st === 'approved' || st === 'unlock';
export interface TsWorklog {
  id: string; user: string; issue: string; date: string; hours: number; note: string;
  status: TsStatus; by?: string; at?: string; reason?: string;
  /** Lúc submit / lúc PM xử lý, yyyy-MM-ddTHH:mm — dùng cho tab Report muộn */
  submittedAt?: string; decidedAt?: string;
  /** Lúc PM từ chối lần đầu và lúc submit lại */
  rejectedAt?: string; resubmittedAt?: string;
}
/** Thứ tự hiển thị + ưu tiên khi một ô gộp nhiều trạng thái (đứng trước = ưu tiên hơn). */
export const STATUS_ORDER: TsStatus[] = ['rejected', 'draft', 'review', 'unlock', 'approved'];
export const STATUS_META: Record<TsStatus, { label: string; hint: string; cell: string; dot: string; tag: string }> = {
  approved: { label: 'Đã duyệt', hint: 'PM đã duyệt — khoá, không sửa được', cell: 'bg-emerald-100 text-emerald-800', dot: 'bg-emerald-500', tag: 'bg-emerald-50 text-emerald-700 border-emerald-300' },
  review: { label: 'Chờ duyệt', hint: 'Đã submit, chờ PM duyệt', cell: 'bg-sky-100 text-sky-800', dot: 'bg-sky-500', tag: 'bg-sky-50 text-sky-700 border-sky-300' },
  unlock: { label: 'Chờ mở khoá', hint: 'Đã duyệt, nhân viên xin mở khoá để sửa — vẫn tính công đến khi mở khoá xong', cell: 'bg-violet-100 text-violet-800', dot: 'bg-violet-500', tag: 'bg-violet-50 text-violet-700 border-violet-300' },
  draft: { label: 'Chưa submit', hint: 'Đã log, chưa submit cho PM', cell: 'bg-white text-slate-600 border border-dashed border-slate-400', dot: 'bg-slate-400', tag: 'bg-slate-50 text-slate-600 border-slate-300' },
  rejected: { label: 'Bị từ chối', hint: 'PM từ chối — cần sửa và submit lại', cell: 'bg-rose-100 text-rose-700', dot: 'bg-rose-500', tag: 'bg-rose-50 text-rose-700 border-rose-300' },
};
/** Đơn nghỉ phép: 1 đơn có thể nhiều ngày; `hours` = số giờ nghỉ mỗi ngày (8 cả ngày, 4 nửa ngày). */
export type LeaveType = 'Phép năm' | 'Nghỉ ốm' | 'Nghỉ không lương';
export type LeaveStatus = 'approved' | 'pending' | 'rejected';
export interface TsLeave {
  id: string; user: string; from: string; to: string; hours: number; session?: 'Sáng' | 'Chiều';
  type: LeaveType; status: LeaveStatus; reason: string; by?: string;
}
/** Đơn phép dùng chung màu với trạng thái duyệt timesheet (anh Nam chốt 28/12/2026). */
export const LEAVE_TS: Record<LeaveStatus, TsStatus> = { approved: 'approved', pending: 'review', rejected: 'rejected' };
export const LEAVE_META: Record<LeaveStatus, { label: string; cell: string; tag: string }> = {
  approved: { label: 'Đã duyệt', cell: STATUS_META.approved.cell, tag: STATUS_META.approved.tag },
  pending: { label: 'Chờ duyệt', cell: STATUS_META.review.cell, tag: STATUS_META.review.tag },
  rejected: { label: 'Từ chối', cell: STATUS_META.rejected.cell, tag: STATUS_META.rejected.tag },
};
/** Đơn phép phủ ngày `d` của `user` (chỉ ngày làm việc). */
export const leavesOn = (leaves: TsLeave[], user: string, d: string) => (isWorkday(d) ? leaves.filter((l) => l.user === user && l.from <= d && d <= l.to) : []);
/** Số giờ phép ĐÃ DUYỆT trong ngày — được trừ khỏi 8h chuẩn khi xét thiếu giờ. */
export const approvedLeaveHours = (leaves: TsLeave[], user: string, d: string) =>
  Math.min(STD_HOURS, leavesOn(leaves, user, d).filter((l) => l.status === 'approved').reduce((s, l) => s + l.hours, 0));

/** Phần phép CÓ LƯƠNG trong giờ phép đã duyệt — phần được tính công; nghỉ không lương không tính công (người dùng chốt 25/12/2026). */
export const paidLeaveHours = (leaves: TsLeave[], user: string, d: string) => {
  const ls = leavesOn(leaves, user, d).filter((l) => l.status === 'approved');
  const sum = (unpaid: boolean) => ls.filter((l) => (l.type === 'Nghỉ không lương') === unpaid).reduce((s, l) => s + l.hours, 0);
  return Math.max(0, Math.min(sum(false), STD_HOURS - sum(true)));
};

/** Gộp trạng thái của nhiều worklog thành 1 (lấy trạng thái ưu tiên cao nhất). */
export const worstStatus = (list: TsStatus[]): TsStatus | null => STATUS_ORDER.find((s) => list.includes(s)) || null;

// ==========================================================================
// Ngày (chuỗi ISO yyyy-MM-dd, tính theo UTC để không lệch múi giờ)
// ==========================================================================
const toIso = (d: Date) => d.toISOString().slice(0, 10);
const parse = (iso: string) => new Date(`${iso}T00:00:00Z`);
export const todayIso = () => {
  const d = new Date();
  return toIso(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())));
};
export const addDays = (iso: string, n: number) => {
  const d = parse(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toIso(d);
};
/** 0 = Chủ nhật … 6 = Thứ bảy */
export const weekdayOf = (iso: string) => parse(iso).getUTCDay();
export const WD_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
/** Ngày lễ lấy theo màn cấu hình Holidays của hệ thống: tên + từ ngày – đến ngày (người dùng chốt 25/12/2026).
 *  Prototype chưa dựng màn Holidays nên dùng danh sách mẫu này. */
const HOLIDAY_SETTINGS: { name: string; start: string; end: string }[] = [
  { name: 'Tết Dương lịch', start: '2026-01-01', end: '2026-01-01' },
  { name: 'Giải phóng miền Nam', start: '2026-04-30', end: '2026-04-30' },
  { name: 'Quốc tế Lao động', start: '2026-05-01', end: '2026-05-01' },
  { name: 'Quốc khánh', start: '2026-09-02', end: '2026-09-02' },
  { name: 'Tết Dương lịch', start: '2027-01-01', end: '2027-01-01' },
];
export const isWeekend = (iso: string) => [0, 6].includes(weekdayOf(iso));
export const isWorkday = (iso: string) => !isWeekend(iso) && !HOLIDAYS[iso];
export const daysBetween = (start: string, end: string) => {
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
};
/** Ngày lễ → tên. */
export const HOLIDAYS: Record<string, string> = Object.fromEntries(HOLIDAY_SETTINGS.flatMap((h) => daysBetween(h.start, h.end).map((d) => [d, h.name])));
/** Ngày lễ rơi vào T2–T6: tính 1 công. */
export const isPaidHoliday = (iso: string) => !isWeekend(iso) && !!HOLIDAYS[iso];
/** Người chấm công tự động: luôn đủ công, không báo thiếu giờ. */
export const AUTO = new Set(['u4']);
/** Nhân viên staffing: giờ log lấy từ Staffing Timesheet của iMIS (không qua Nexus), coi là Đã duyệt; không submit, không PM duyệt
 *  nên không tính muộn; phép chỉ theo đơn, không phải log phép (người dùng chốt 25/12/2026). */
export const STAFFING = new Set(['u20', 'u21']);
export const STAFFING_HINT = 'Giờ log lấy từ Staffing Timesheet trên iMIS, không cần duyệt';
export const monthRange = (iso: string) => {
  const start = `${iso.slice(0, 7)}-01`;
  const next = parse(start);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return { start, end: addDays(toIso(next), -1) };
};
export const weekRange = (iso: string) => {
  const start = addDays(iso, -((weekdayOf(iso) + 6) % 7)); // về thứ Hai
  return { start, end: addDays(start, 6) };
};
export const dmy = (iso: string) => iso.split('-').reverse().join('/');
/** Giờ chuẩn mỗi ngày làm việc */
export const STD_HOURS = 8;

// ==========================================================================
// Danh mục mẫu
// ==========================================================================
export const PEOPLE: TsPerson[] = [
  { id: 'u1', name: 'Trần Minh Anh', division: 'Khối Sản xuất 1', title: 'Developer' },
  { id: 'u2', name: 'Phạm Quốc Bảo', division: 'Khối Sản xuất 1', title: 'Developer' },
  { id: 'u3', name: 'Nguyễn Thu Hà', division: 'Khối Sản xuất 2', title: 'Tester' },
  { id: 'u4', name: 'Đỗ Đức Long', division: 'Khối Sản xuất 1', title: 'Project Manager' },
  { id: 'u5', name: 'Vũ Thanh Mai', division: 'Hành chính nhân sự', title: 'HCNS' },
  // Nhân sự thêm cho tab "Tổng quan nhân sự" của HCNS (22/12/2026) — tên giả lập
  { id: 'u6', name: 'Lê Hoàng Nam', division: 'Khối Sản xuất 1', title: 'Developer' },
  { id: 'u7', name: 'Hoàng Thị Lan', division: 'Khối Sản xuất 1', title: 'Tester' },
  { id: 'u8', name: 'Bùi Văn Tùng', division: 'Khối Sản xuất 2', title: 'Developer' },
  { id: 'u9', name: 'Đặng Thu Trang', division: 'Khối Sản xuất 2', title: 'Business Analyst' },
  { id: 'u10', name: 'Ngô Minh Khoa', division: 'Khối Sản xuất 2', title: 'Developer' },
  { id: 'u11', name: 'Phan Thị Hồng', division: 'Khối Sản xuất 3', title: 'Tester' },
  { id: 'u12', name: 'Trịnh Quang Huy', division: 'Khối Sản xuất 3', title: 'Developer' },
  { id: 'u13', name: 'Mai Anh Tuấn', division: 'Khối Sản xuất 3', title: 'Developer' },
  { id: 'u14', name: 'Lý Thanh Thảo', division: 'Khối BFSI', title: 'Business Analyst' },
  { id: 'u15', name: 'Cao Đức Thịnh', division: 'Khối BFSI', title: 'Developer' },
  { id: 'u16', name: 'Tạ Ngọc Ánh', division: 'Khối BFSI', title: 'Tester', joined: '2026-10-12' },
  { id: 'u17', name: 'Võ Minh Quân', division: 'Khối BFSI', title: 'Developer' },
  { id: 'u18', name: 'Hà Phương Linh', division: 'Back Office', title: 'Kế toán' },
  { id: 'u19', name: 'Dương Văn Hải', division: 'Back Office', title: 'IT Helpdesk' },
  { id: 'u20', name: 'Lương Gia Huy', division: 'Khối Staffing', title: 'Developer' },
  { id: 'u21', name: 'Đinh Thuỳ Dương', division: 'Khối Staffing', title: 'Tester' },
];
export const personOf = (id: string) => PEOPLE.find((p) => p.id === id)!;

export const PROJECTS: TsProject[] = [
  { code: 'NBSNDIMIS', name: 'iMIS nội bộ', pm: 'u4', members: ['u1', 'u2', 'u4', 'u5'] },
  { code: 'TI', name: 'Tích hợp hệ thống TI', pm: 'u4', members: ['u1', 'u3'] },
  { code: '8110062', name: 'Cổng dịch vụ khách hàng', pm: 'u4', members: ['u2', 'u3'] },
  { code: '9979981', name: 'Hệ thống quản lý kho', pm: 'u4', members: ['u1', 'u3'] },
  { code: '4445043', name: 'CRM bảo hành', pm: 'u4', members: ['u1', 'u2'] },
  { code: '1000011', name: 'Hoạt động nội bộ', pm: 'u4', members: [], internal: true },
  { code: '8110062B', name: 'Cổng dịch vụ khách hàng — giai đoạn 2', pm: 'u4', members: ['u6', 'u7', 'u8'] },
  { code: '5550310', name: 'ERP sản xuất', pm: 'u4', members: ['u9', 'u10', 'u11', 'u12'] },
  { code: '6660417', name: 'Cổng thông tin nhà máy', pm: 'u4', members: ['u12', 'u13', 'u11'] },
  { code: '7770021', name: 'Ngân hàng số BFSI', pm: 'u4', members: ['u14', 'u15', 'u16', 'u17'] },
  { code: 'BOIMIS', name: 'Vận hành nội bộ Back Office', pm: 'u4', members: ['u18', 'u19', 'u6', 'u5'] },
  { code: 'S.2026.KH05.001', name: 'Staffing đội QA Sao Việt', pm: 'u4', members: ['u20', 'u21'] },
];
export const projectOf = (code: string) => PROJECTS.find((p) => p.code === code)!;
/** Đổi PM dự án (mẫu): từ ngày này PM mới duyệt thay, lần duyệt muộn tính cho PM mới (người dùng chốt 25/12/2026). */
const PM_CHANGES: { project: string; from: string; pm: string }[] = [{ project: '5550310', from: '2026-12-01', pm: 'u12' }];
/** PM của dự án tại ngày `d`. */
export const pmAt = (project: string, d: string) => PM_CHANGES.filter((c) => c.project === project && c.from <= d).pop()?.pm ?? projectOf(project).pm;
/** Ngày nằm trong thời gian làm việc của người đó (từ ngày vào làm đến ngày nghỉ việc). */
export const inService = (user: string, d: string) => {
  const p = personOf(user);
  return (!p.joined || d >= p.joined) && (!p.left || d <= p.left);
};
/** Giờ công của người chấm công tự động: đủ 8h mỗi ngày T2–T6, trừ nghỉ không lương đã duyệt và ngày ngoài thời gian làm việc. */
export const autoHours = (leaves: TsLeave[], user: string, days: string[], today: string) =>
  days.filter((d) => d <= today && !isWeekend(d) && inService(user, d)).reduce((s, d) => s + STD_HOURS - (approvedLeaveHours(leaves, user, d) - paidLeaveHours(leaves, user, d)), 0);

export const ISSUES: TsIssue[] = [
  { key: 'NBSNDIMIS-20', summary: 'Sửa lỗi xuất Excel bảng lương', project: 'NBSNDIMIS', type: 'Bug' },
  { key: 'NBSNDIMIS-21', summary: 'Màn danh sách nhân sự — bộ lọc nâng cao', project: 'NBSNDIMIS', type: 'Story' },
  { key: 'NBSNDIMIS-24', summary: 'Tối ưu truy vấn Timesheet', project: 'NBSNDIMIS', type: 'Task' },
  { key: 'NBSNDIMIS-27', summary: 'Review code module Công nợ', project: 'NBSNDIMIS', type: 'Task' },
  { key: 'TI-8', summary: 'Đặc tả API đồng bộ hợp đồng', project: 'TI', type: 'Task' },
  { key: 'TI-11', summary: 'Kiểm thử tích hợp cổng thanh toán', project: 'TI', type: 'Task' },
  { key: '8110062-1', summary: 'Triển khai cổng dịch vụ khách hàng', project: '8110062', type: 'Task' },
  { key: '9979981-1', summary: 'Khảo sát yêu cầu hệ thống kho', project: '9979981', type: 'Task' },
  { key: '4445043-1', summary: 'Bảo hành hệ thống CRM', project: '4445043', type: 'Bảo hành' },
  { key: '1000011-1', summary: 'Họp nội bộ, đào tạo', project: '1000011', type: 'Nội bộ' },
  { key: '1000011-2', summary: 'Nghiên cứu công nghệ (Innovation)', project: '1000011', type: 'Nội bộ' },
  // Mỗi dự án có 1 issue "Nghỉ phép": giờ phép phải log vào dự án đang làm (đối chiếu với đơn phép)
  { key: '8110062B-1', summary: 'Phát triển cổng dịch vụ giai đoạn 2', project: '8110062B', type: 'Story' },
  { key: '8110062B-2', summary: 'Kiểm thử hồi quy cổng dịch vụ', project: '8110062B', type: 'Task' },
  { key: '5550310-1', summary: 'Phân hệ kho vật tư ERP', project: '5550310', type: 'Story' },
  { key: '5550310-2', summary: 'Sửa lỗi phân hệ giá thành', project: '5550310', type: 'Bug' },
  { key: '6660417-1', summary: 'Trang tin nhà máy', project: '6660417', type: 'Task' },
  { key: '7770021-1', summary: 'Mở tài khoản trực tuyến', project: '7770021', type: 'Story' },
  { key: '7770021-2', summary: 'Kiểm thử chuyển tiền liên ngân hàng', project: '7770021', type: 'Task' },
  { key: 'BOIMIS-1', summary: 'Hỗ trợ vận hành hệ thống nội bộ', project: 'BOIMIS', type: 'Task' },
  { key: 'STAFFING-1', summary: 'Staffing Timesheet (iMIS)', project: 'S.2026.KH05.001', type: 'Task' },
  ...['NBSNDIMIS', 'TI', '8110062', '9979981', '4445043', '8110062B', '5550310', '6660417', '7770021', 'BOIMIS'].map((c) => ({ key: `${c}-NP`, summary: 'Nghỉ phép', project: c, type: 'Nghỉ phép' as IssueType })),
];
export const isLeaveIssue = (key: string) => key.endsWith('-NP');
export const issueOf = (key: string) => ISSUES.find((i) => i.key === key)!;
/** Issue một người được log: thuộc dự án người đó là thành viên + dự án nội bộ. */
export const issuesFor = (user: string) => ISSUES.filter((i) => {
  const p = projectOf(i.project);
  return p.internal || p.members.includes(user);
});

// ==========================================================================
// Worklog mẫu: ~90 ngày gần nhất, mỗi ngày làm việc 1–3 issue
// ==========================================================================
const NOTES = ['Code chức năng', 'Sửa lỗi theo phản hồi', 'Viết test', 'Họp với khách hàng', 'Review code', 'Viết tài liệu', 'Hỗ trợ triển khai', 'Họp daily'];
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Người có dữ liệu minh hoạ đủ tình huống: nhân viên mặc định (u1) và HCNS (u5 — tab Timesheet cá nhân giống nhân viên). */
const DEMO_USERS = ['u1', 'u5'];
let demoSeen = new Map<string, Set<string>>();
const REJECT_REASONS = ['Mô tả công việc chưa rõ, bổ sung chi tiết', 'Giờ log vượt ước lượng task', 'Log nhầm dự án, chuyển sang mã đúng'];
/** Trạng thái duyệt theo người × dự án × tuần: tuần hiện tại gán lại theo ngày ở stampTimes, tuần trước chờ duyệt / đã xử lý, tuần cũ hơn phần lớn đã duyệt. */
function approvalOf(rand: () => number, user: string, project: string, wk: string, w0: string): Pick<TsWorklog, 'status' | 'by' | 'at' | 'reason'> {
  const w1 = addDays(w0, -7);
  // Minh hoạ đủ trạng thái cho người mặc định: tuần trước gán lần lượt theo thứ tự dự án xuất hiện
  if (DEMO_USERS.includes(user) && wk === w1) {
    const seq: TsStatus[] = ['rejected', 'review', 'draft', 'approved'];
    const seen = demoSeen.get(user) ?? new Set<string>();
    demoSeen.set(user, seen);
    const n = seen.size;
    seen.add(project);
    return stamp(seq[Math.min(n, seq.length - 1)], wk, rand);
  }
  if (DEMO_USERS.includes(user) && wk === w0) return stamp(project === 'NBSNDIMIS' ? 'review' : 'draft', wk, rand);
  if (DEMO_USERS.includes(user) && wk === addDays(w0, -14)) return stamp('approved', wk, rand);
  const r = rand();
  // Nhân sự thêm cho tab Tổng quan (u6+): ít bị từ chối / quá hạn hơn để danh sách có cả người "sạch"
  if (Number(user.slice(1)) >= 6 && wk < w0) return stamp(wk === w1 ? (r < 0.2 ? 'review' : r < 0.95 ? 'approved' : r < 0.98 ? 'rejected' : 'draft') : r < 0.98 ? 'approved' : r < 0.99 ? 'rejected' : 'draft', wk, rand);
  if (wk >= w0) return stamp(r < 0.8 ? 'draft' : 'review', wk, rand);
  if (wk === w1) return stamp(r < 0.45 ? 'review' : r < 0.85 ? 'approved' : r < 0.95 ? 'rejected' : 'draft', wk, rand);
  return stamp(r < 0.95 ? 'approved' : r < 0.98 ? 'rejected' : 'draft', wk, rand);
}
function stamp(status: TsStatus, wk: string, rand: () => number): Pick<TsWorklog, 'status' | 'by' | 'at' | 'reason'> {
  const at = addDays(wk, 8);
  if (status === 'approved') return { status, by: 'u4', at };
  if (status === 'rejected') return { status, by: 'u4', at, reason: REJECT_REASONS[Math.floor(rand() * REJECT_REASONS.length)] };
  return { status };
}
const nextWorkday = (iso: string) => {
  let d = addDays(iso, 1);
  while (!isWorkday(d)) d = addDays(d, 1);
  return d;
};
export function seedData(): { logs: TsWorklog[]; leaves: TsLeave[] } {
  const today = todayIso();
  const rand = rng(20261217);
  const w0 = weekRange(today).start;
  const approvals = new Map<string, Pick<TsWorklog, 'status' | 'by' | 'at' | 'reason'>>();
  demoSeen = new Map<string, Set<string>>();
  const out: TsWorklog[] = [];
  const leaves: TsLeave[] = [];
  let n = 0;
  // HCNS cũng log work (dự án vận hành nội bộ) — có timesheet cá nhân
  for (const p of PEOPLE) {
    if (STAFFING.has(p.id)) {
      // Staffing Timesheet của iMIS: 8h mỗi ngày làm việc, Đã duyệt ngay. Mẫu: mỗi người 1 ngày phép, u21 có 1 ngày log 4h
      const work = daysBetween(addDays(today, -90), today).filter(isWorkday);
      const off = work[work.length - (p.id === 'u20' ? 7 : 10)], short = p.id === 'u21' ? work[work.length - 5] : '';
      leaves.push({ id: `L${p.id}`, user: p.id, from: off, to: off, hours: 8, type: 'Phép năm', status: 'approved', reason: 'Việc cá nhân', by: 'u4' });
      work.filter((d) => d !== off).forEach((d) => out.push({ id: `w${++n}`, user: p.id, issue: 'STAFFING-1', date: d, hours: d === short ? 4 : STD_HOURS, note: 'Làm việc tại khách hàng', status: 'approved' }));
      continue;
    }
    const steady = Number(p.id.slice(1)) >= 6; // nhân sự thêm: ít ngày thiếu giờ hơn
    const pool = issuesFor(p.id).filter((i) => i.type !== 'Nghỉ phép');
    // Giờ phép log vào issue Nghỉ phép của dự án chính (dự án đầu tiên không phải nội bộ)
    const leaveProj = pool.find((i) => !projectOf(i.project).internal)!.project;
    const leaveKey = `${leaveProj}-NP`;
    const work = daysBetween(addDays(today, -90), today).filter(isWorkday);
    const demo = DEMO_USERS.includes(p.id);
    const pre = p.id === 'u1' ? '' : `${p.id}-`; // mã đơn minh hoạ không trùng giữa 2 người
    const at = (k: number) => (demo ? work[work.length - k] : '');
    // Minh hoạ cho người mặc định (k = số ngày làm việc tính lùi, 1 = hôm nay).
    // Luật: mọi đơn phép đều log giờ phép vào issue Nghỉ phép của dự án (log cùng lúc tạo đơn).
    const demoLeaveFull = at(3); // nghỉ cả ngày, đã duyệt
    const demoLeaveHalf = at(6); // nghỉ chiều, đã duyệt — log phép 4h + việc 4h
    const demoLeaveRejected = at(8); // đơn bị từ chối — log phép 8h bị gạch, không tính công
    const demoLeaveWork = at(4); // nghỉ cả ngày, đã duyệt — vẫn log việc 2h ⇒ giờ việc không tính công
    const demoOver = at(11); // log 10h
    const demoHalfOk = at(9); // nghỉ sáng, đã duyệt — log phép 4h + việc 4h
    const demoFullDay = at(12); // nghỉ cả ngày, đã duyệt
    const demoSick = [at(29), at(30)]; // nghỉ ốm 2 ngày, đã duyệt
    if (demo) {
      leaves.push(
        { id: `${pre}L1`, user: p.id, from: demoLeaveFull, to: demoLeaveFull, hours: 8, type: 'Phép năm', status: 'approved', reason: 'Việc gia đình', by: 'u4' },
        { id: `${pre}L2`, user: p.id, from: demoLeaveHalf, to: demoLeaveHalf, hours: 4, session: 'Chiều', type: 'Phép năm', status: 'approved', reason: 'Khám sức khoẻ', by: 'u4' },
        { id: `${pre}L3`, user: p.id, from: demoLeaveRejected, to: demoLeaveRejected, hours: 8, type: 'Phép năm', status: 'rejected', reason: 'Việc cá nhân', by: 'u4' },
        { id: `${pre}L4`, user: p.id, from: demoSick[1], to: demoSick[0], hours: 8, type: 'Nghỉ ốm', status: 'approved', reason: 'Ốm, có giấy bác sĩ', by: 'u4' },
        { id: `${pre}L6`, user: p.id, from: demoHalfOk, to: demoHalfOk, hours: 4, session: 'Sáng', type: 'Phép năm', status: 'approved', reason: 'Đưa con đi khám', by: 'u4' },
        { id: `${pre}L7`, user: p.id, from: demoFullDay, to: demoFullDay, hours: 8, type: 'Phép năm', status: 'approved', reason: 'Việc gia đình', by: 'u4' },
        { id: `${pre}L8`, user: p.id, from: demoLeaveWork, to: demoLeaveWork, hours: 8, type: 'Phép năm', status: 'approved', reason: 'Việc cá nhân', by: 'u4' },
        { id: `${pre}L5`, user: p.id, from: nextWorkday(today), to: nextWorkday(today), hours: 8, type: 'Phép năm', status: 'pending', reason: 'Về quê' },
      );
    }
    const logLeave = (d: string, h: number) => {
      const wk = weekRange(d).start;
      const key = `${p.id}|${leaveProj}|${wk}`;
      if (!approvals.has(key)) approvals.set(key, approvalOf(rand, p.id, leaveProj, wk, w0));
      out.push({ id: `w${++n}`, user: p.id, issue: leaveKey, date: d, hours: h, note: 'Nghỉ phép', ...approvals.get(key)! });
    };
    // Giờ phép theo ngày của các đơn (mọi trạng thái) ⇒ log phép
    const leaveDay = new Map<string, number>();
    for (const l of leaves.filter((x) => x.user === p.id)) for (const d of daysBetween(l.from, l.to).filter(isWorkday)) leaveDay.set(d, l.hours);
    for (const d of work) {
      const r = rand();
      const lh = leaveDay.get(d) ?? 0;
      if (lh) logLeave(d, lh);
      // Nghỉ cả ngày (kể cả đơn bị từ chối) ⇒ không log việc; riêng ngày minh hoạ vẫn log việc 2h
      if (lh >= STD_HOURS && d !== demoLeaveWork) continue;
      const isDemo = [demoLeaveWork, demoLeaveHalf, demoHalfOk, demoOver].includes(d);
      if ((steady ? r < 0.04 : r < 0.06) && !isDemo && !lh) {
        // Người khác: một nửa số ngày không log là nghỉ phép đã duyệt (có log phép), còn lại là quên log
        if (!demo && r < 0.03) {
          leaves.push({ id: `L${p.id}${d}`, user: p.id, from: d, to: d, hours: 8, type: 'Phép năm', status: 'approved', reason: 'Việc cá nhân', by: 'u4' });
          logLeave(d, STD_HOURS);
        } else if (!demo && r < 0.036) {
          // Đơn phép bị từ chối nhưng vẫn log phép ⇒ HCNS cần xử lý
          leaves.push({ id: `L${p.id}${d}`, user: p.id, from: d, to: d, hours: 8, type: 'Phép năm', status: 'rejected', reason: 'Việc cá nhân', by: 'u4' });
          logLeave(d, STD_HOURS);
        }
        continue;
      }
      let total = d === demoLeaveWork ? 2 : lh ? STD_HOURS - lh : d === demoOver ? 10 : d === today ? 4 : (steady ? r < 0.05 : r < 0.16) ? 6 : r > 0.95 ? 10 : STD_HOURS; // thiếu giờ / OT
      const k = 1 + Math.floor(rand() * 3);
      const picks = [...pool].sort(() => rand() - 0.5).slice(0, k);
      picks.forEach((iss, i) => {
        const h = i === picks.length - 1 ? total : Math.max(1, Math.round(total * (0.3 + rand() * 0.3)));
        total -= h;
        if (h <= 0) return;
        const wk = weekRange(d).start;
        const key = `${p.id}|${iss.project}|${wk}`;
        if (!approvals.has(key)) approvals.set(key, approvalOf(rand, p.id, iss.project, wk, w0));
        out.push({ id: `w${++n}`, user: p.id, issue: iss.key, date: d, hours: h, note: NOTES[Math.floor(rand() * NOTES.length)], ...approvals.get(key)! });
      });
    }
    // Đơn phép ngày tương lai cũng log phép trước
    for (const [d, h] of leaveDay) if (d > today) logLeave(d, h);
  }
  DATA_FROM = addDays(today, -90);
  const kept = out.filter((w) => inService(w.user, w.date));
  stampTimes(kept, today);
  // Mẫu: timesheet iMIS nội bộ 2 tuần trước đã duyệt, đang xin mở khoá
  const w2 = addDays(w0, -14);
  kept.filter((w) => DEMO_USERS.includes(w.user) && w.status === 'approved' && weekRange(w.date).start === w2 && issueOf(w.issue).project === (w.user === 'u1' ? 'NBSNDIMIS' : 'BOIMIS')).forEach((w) => (w.status = 'unlock'));
  return { logs: kept, leaves };
}

// ==========================================================================
// Hạn submit / hạn duyệt theo quy chế 01/2027 (người dùng chốt 25/12/2026). Mọi hạn là 24h của ngày hạn.
// ==========================================================================
/** Ngày đầu tiên có dữ liệu mẫu — trước đó không xét muộn (chỉ prototype). */
let DATA_FROM = '';
export const nowLocal = () => {
  const d = new Date(), p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const EOD = 'T23:59';
/** Ngày làm việc thứ `nth` tính từ ngày `from`. */
const nthWorkday = (from: string, nth: number) => {
  let d = from;
  for (let n = isWorkday(d) ? 1 : 0; n < nth; ) if (isWorkday((d = addDays(d, 1)))) n++;
  return d;
};
/** Phần tuần chứa ngày `date`: cả tuần, hoặc nửa thuộc tháng cũ / tháng mới nếu tuần vắt 2 tháng. */
export const weekPart = (date: string) => {
  const { start, end } = weekRange(date);
  const m = monthRange(date);
  return { start: start < m.start ? m.start : start, end: end > m.end ? m.end : end };
};
/** Hạn chốt công tháng M (yyyy-MM): ngày làm việc thứ 2 của tháng M+1. */
export const lockDay = (month: string) => nthWorkday(addDays(monthRange(`${month}-01`).end, 1), 2);
/** Hạn nộp phạt của tháng M: hạn chốt công tháng M+1. */
export const fineDay = (month: string) => lockDay(addDays(monthRange(`${month}-01`).end, 1).slice(0, 7));
/** Ngày nằm trong tuần cuối tháng (tuần chứa ngày cuối cùng của tháng). */
const inLastWeek = (d: string) => weekRange(d).end >= monthRange(d).end;
/** Nghỉ cả ngày có đơn đã duyệt hoặc chờ duyệt. */
export const isFullLeave = (leaves: TsLeave[], user: string, d: string) =>
  leavesOn(leaves, user, d).filter((l) => l.status !== 'rejected').reduce((s, l) => s + l.hours, 0) >= STD_HOURS;
/** Nghỉ không lương cả ngày đã duyệt ⇒ không báo thiếu giờ. */
export const fullUnpaid = (leaves: TsLeave[], user: string, d: string) => approvedLeaveHours(leaves, user, d) - paidLeaveHours(leaves, user, d) >= STD_HOURS;
/** Hạn rơi vào ngày nghỉ phép cả ngày ⇒ dời về ngày đầu tiên đi làm lại. */
const backAtWork = (leaves: TsLeave[], user: string, d: string) => {
  while (isFullLeave(leaves, user, d)) d = nextWorkday(d);
  return d;
};
/** Hạn submit của ngày `d`: ngày làm việc kế tiếp; tuần cuối tháng = hạn chốt công; nghỉ phép thì dời. Lấy hạn muộn nhất. */
export const submitDeadline = (leaves: TsLeave[], user: string, d: string): { day: string; why?: string } => {
  const last = inLastWeek(d) ? lockDay(d.slice(0, 7)) : '';
  const base = last > nextWorkday(d) ? last : nextWorkday(d);
  const day = backAtWork(leaves, user, base);
  return { day, why: day > base || isFullLeave(leaves, user, d) ? 'nghỉ phép' : last ? 'tuần cuối tháng' : undefined };
};
/** Hạn duyệt chung của ngày `d`: thứ 3 tuần sau (lễ thì ngày làm việc kế tiếp); tuần cuối tháng = hạn chốt công. */
const approveBase = (d: string) => (inLastWeek(d) ? lockDay(d.slice(0, 7)) : nthWorkday(addDays(weekRange(d).start, 8), 1));
/** Hạn duyệt của PM: PM nghỉ phép ngày hạn thì dời; nhân viên submit vào đúng ngày hạn hoặc sau đó thì PM có thêm 1 ngày làm việc. */
export const approveDeadline = (leaves: TsLeave[], project: string, d: string, submittedAt: string): { day: string; pm: string; why?: string } => {
  const base = approveBase(d), sub = submittedAt.slice(0, 10);
  const first = sub >= base ? nextWorkday(sub) : base;
  const pm = pmAt(project, first);
  const day = backAtWork(leaves, pm, first);
  return { day, pm, why: day > first ? 'PM nghỉ phép' : first > base ? 'submit sát hạn duyệt' : inLastWeek(d) ? 'tuần cuối tháng' : undefined };
};
const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
/** Gán trạng thái tuần này + lúc submit / lúc PM xử lý mẫu: phần lớn đúng hạn, một ít muộn. */
function stampTimes(logs: TsWorklog[], today: string) {
  const w0 = weekRange(today).start;
  for (const w of logs) {
    if (STAFFING.has(w.user)) continue;
    const project = issueOf(w.issue).project, wk = weekRange(w.date).start;
    const hp = hash(`${w.user}|${project}|${wk}`), hd = hash(`${w.user}|${w.date}`);
    const due = nextWorkday(w.date), late = nextWorkday(due);
    if (w.date > today) w.status = 'draft';
    else if (wk === w0) w.status = w.date === today || (due >= today ? hd % 3 === 0 : hd % 100 < 6) ? 'draft' : 'review';
    if (w.status === 'draft') continue;
    const hm = (h: number, from: number) => `T${String(from + (h % 8)).padStart(2, '0')}:${String((h >>> 4) % 60).padStart(2, '0')}`;
    w.submittedAt = hd % 100 < 3 && late < today ? late + hm(hd, 9) : hd % 2 && due < today ? due + hm(hd, 9) : `${w.date}T18:${String((hd >>> 4) % 60).padStart(2, '0')}`;
    if (w.status === 'review') continue;
    const cap = (d: string, h: number) => (d >= today ? `${today}T08:00` : d + hm(h, 9));
    const base = approveBase(w.date);
    w.decidedAt = cap(hp % 100 >= 7 && hp % 100 < 14 ? nthWorkday(addDays(base, 1), 1 + (hp % 2)) : base, hp);
    if (w.decidedAt < w.submittedAt) w.decidedAt = `${w.submittedAt.slice(0, 10)}T20:00`;
    if (w.status === 'rejected') w.rejectedAt = w.decidedAt;
    // Mẫu: bị từ chối, submit lại rồi được duyệt
    if (w.status === 'approved' && hp % 100 >= 19 && hp % 100 < 23) {
      w.rejectedAt = w.decidedAt;
      w.resubmittedAt = cap(nextWorkday(w.decidedAt.slice(0, 10)), hp);
      w.decidedAt = `${w.resubmittedAt.slice(0, 10)}T20:00`;
    }
    w.at = w.decidedAt.slice(0, 10);
    w.by = pmAt(project, w.at);
  }
}

/** Nhân viên: 1 ngày = 1 lần. PM: 1 nhân viên × 1 tuần (tuần vắt 2 tháng tách 2 phần) = 1 lần. */
export type LateKind = 'submit' | 'approve';
export interface LateItem {
  id: string; kind: LateKind;
  who: string; // người muộn
  user: string; // nhân viên của timesheet
  from: string; to: string;
  projects: string[];
  deadline: string; // ngày hạn (24h)
  why?: string; // lý do hạn được dời
  doneAt?: string; // lúc submit / lúc PM xử lý; trống = chưa làm
  again?: boolean; // bị từ chối, tới hạn chốt công chưa submit lại
  openProjects?: string[]; // duyệt muộn: dự án PM vẫn chưa xử lý
}
export const FINE = 10000;
/** Lần submit muộn của ngày `d` (null = không muộn). Luật: mục 7 tài liệu tổng hợp logic. */
export function lateSubmit(logs: TsWorklog[], leaves: TsLeave[], user: string, d: string, now: string): LateItem | null {
  if (AUTO.has(user) || STAFFING.has(user) || !isWorkday(d) || !inService(user, d) || d < DATA_FROM) return null;
  const full = isFullLeave(leaves, user, d);
  const ws = logs.filter((w) => w.user === user && w.date === d && !(full && isLeaveIssue(w.issue)));
  if (full && !ws.length) return null; // nghỉ cả ngày, không có giờ task ⇒ không cần submit
  const { day, why } = submitDeadline(leaves, user, d);
  const base = { id: `submit|${user}|${d}`, kind: 'submit' as const, who: user, user, from: d, to: d, projects: [...new Set(ws.map((w) => issueOf(w.issue).project))] };
  const open = !ws.length || ws.some((w) => !w.submittedAt); // còn giờ đã log mà chưa submit cũng là chưa xong
  const doneAt = open ? undefined : ws.map((w) => w.submittedAt!).sort().pop();
  if ((doneAt ?? now) > day + EOD) return { ...base, deadline: day, why, doneAt };
  // Bị từ chối trước hạn chốt công mà tới hạn đó chưa submit lại
  const lock = lockDay(d.slice(0, 7));
  const rej = ws.filter((w) => w.rejectedAt && w.rejectedAt <= lock + EOD && (w.resubmittedAt ?? now) > lock + EOD);
  if (rej.length) return { ...base, deadline: lock, why: 'hạn chốt công', doneAt: rej.some((w) => !w.resubmittedAt) ? undefined : rej.map((w) => w.resubmittedAt!).sort().pop(), again: true };
  return null;
}
/** Ngày quá hạn submit mà đến giờ vẫn chưa submit. */
export const isOverdue = (logs: TsWorklog[], leaves: TsLeave[], user: string, d: string, now = nowLocal()) => {
  const x = lateSubmit(logs, leaves, user, d, now);
  return !!x && !x.doneAt && !x.again;
};
/** Mọi lần muộn của các ngày trong `days`. Giờ nhân viên submit muộn thì không tính cho PM. */
export function lateItems(logs: TsWorklog[], leaves: TsLeave[], days: string[], now: string): LateItem[] {
  const inDays = logs.filter((w) => w.date >= days[0] && w.date <= days[days.length - 1]);
  const byUser = new Map<string, TsWorklog[]>();
  inDays.forEach((w) => byUser.set(w.user, [...(byUser.get(w.user) || []), w]));
  const out: LateItem[] = PEOPLE.flatMap((p) => days.map((d) => lateSubmit(byUser.get(p.id) || [], leaves, p.id, d, now)).filter((x): x is LateItem => !!x));
  const pmMap = new Map<string, LateItem>();
  for (const w of inDays) {
    if (!w.submittedAt || w.submittedAt > submitDeadline(leaves, w.user, w.date).day + EOD) continue;
    const project = issueOf(w.issue).project;
    const a = approveDeadline(leaves, project, w.date, w.submittedAt);
    const first = w.rejectedAt ?? w.decidedAt; // lần PM xử lý đầu tiên
    if ((first ?? now) <= a.day + EOD) continue;
    const part = weekPart(w.date), id = `approve|${a.pm}|${w.user}|${part.start}`, cur = pmMap.get(id);
    if (!cur) pmMap.set(id, { id, kind: 'approve', who: a.pm, user: w.user, from: part.start, to: part.end, projects: [project], deadline: a.day, why: a.why, doneAt: first, openProjects: first ? [] : [project] });
    else {
      if (!cur.projects.includes(project)) cur.projects.push(project);
      if (!first && !cur.openProjects!.includes(project)) cur.openProjects!.push(project);
      if (a.day < cur.deadline) Object.assign(cur, { deadline: a.day, why: a.why });
      cur.doneAt = cur.doneAt && first ? (first > cur.doneAt ? first : cur.doneAt) : undefined;
    }
  }
  return [...out, ...pmMap.values()];
}

/** Việc đang quá hạn mà chưa làm, theo nhân viên của timesheet: ngày chưa submit + tuần PM chưa duyệt / từ chối (người dùng chốt 27/12/2026). */
export function overdueByUser(logs: TsWorklog[], leaves: TsLeave[], days: string[], now = nowLocal()) {
  const m = new Map<string, LateItem[]>();
  lateItems(logs, leaves, days, now)
    .filter((x) => !x.doneAt && !x.again)
    .sort((a, b) => b.kind.localeCompare(a.kind) || a.from.localeCompare(b.from))
    .forEach((x) => m.set(x.user, [...(m.get(x.user) || []), x]));
  return m;
}

/** Timesheet đang chờ PM `pm` duyệt, gộp theo tuần (tuần vắt 2 tháng tách 2 phần) và hạn.
 *  over = quá hạn; soon = chưa đến hạn; free = không tính hạn (nhân viên submit muộn, hoặc submit lại sau khi bị từ chối). */
export interface PendingWeek { id: string; kind: 'over' | 'soon' | 'free'; from: string; to: string; deadline?: string; users: string[] }
export function pendingApprovals(logs: TsWorklog[], leaves: TsLeave[], pm: string, now: string): PendingWeek[] {
  // 1 nhân viên × 1 tuần: lấy hạn sớm nhất, như cách đếm duyệt muộn
  const units = new Map<string, { user: string; from: string; to: string; deadline?: string }>();
  for (const w of logs) {
    if (w.status !== 'review' || !w.submittedAt) continue;
    const a = approveDeadline(leaves, issueOf(w.issue).project, w.date, w.submittedAt);
    if (a.pm !== pm) continue;
    const free = !!w.rejectedAt || w.submittedAt > submitDeadline(leaves, w.user, w.date).day + EOD;
    const part = weekPart(w.date), key = `${w.user}|${part.start}|${free}`, cur = units.get(key);
    if (!cur) units.set(key, { user: w.user, from: part.start, to: part.end, deadline: free ? undefined : a.day });
    else if (!free && a.day < cur.deadline!) cur.deadline = a.day;
  }
  const m = new Map<string, PendingWeek>();
  for (const u of units.values()) {
    const kind = !u.deadline ? 'free' : now > u.deadline + EOD ? 'over' : 'soon';
    const id = `${kind}|${u.from}|${u.deadline ?? ''}`, cur = m.get(id);
    if (cur) cur.users.push(u.user);
    else m.set(id, { id, kind, from: u.from, to: u.to, deadline: u.deadline, users: [u.user] });
  }
  const rank = { over: 0, soon: 1, free: 2 };
  return [...m.values()].sort((a, b) => rank[a.kind] - rank[b.kind] || a.from.localeCompare(b.from));
}

// ==========================================================================
// Tổng hợp theo nhân sự (tab "Tổng quan nhân sự" của HCNS) — cùng cách tính với lưới chi tiết
// ==========================================================================
export interface PersonSummary {
  user: string;
  projects: number; // số dự án có giờ log task
  taskH: number; // giờ log task (không gồm log phép)
  leaveLogH: number; // giờ log vào issue Nghỉ phép
  overH: number; // giờ vượt chuẩn (đến hôm nay)
  overdueDays: string[]; // ngày quá hạn submit mà chưa submit
  congWork: number; // giờ task đã duyệt được tính công
  congLeave: number; // giờ phép có lương đã duyệt được tính công
  congHoliday: number; // giờ công ngày lễ
  cong: number; // tổng giờ công (chấm công tự động: luôn đủ)
  auto: boolean;
  shortDays: string[]; // ngày làm việc đã qua log < 8h (gồm log phép hợp lệ)
  clashDays: string[]; // ngày log phép lệch đơn phép (thiếu / thừa / đơn bị từ chối)
  byStatus: Record<TsStatus, number>; // giờ log theo trạng thái duyệt (gồm log phép)
  leaveReqs: number; // số đơn phép chạm kỳ
  leavePending: number;
}
export function summarizePerson(logsOfUser: TsWorklog[], leaves: TsLeave[], user: string, days: string[], today: string): PersonSummary {
  const start = days[0], end = days[days.length - 1];
  const my = logsOfUser.filter((w) => w.date >= start && w.date <= end);
  const byDay = new Map<string, TsWorklog[]>();
  my.forEach((w) => byDay.set(w.date, [...(byDay.get(w.date) || []), w]));
  const sum = (ws: TsWorklog[] | undefined, f: (w: TsWorklog) => boolean) => (ws || []).filter(f).reduce((a, w) => a + w.hours, 0);
  const leaveH = (d: string) => approvedLeaveHours(leaves, user, d);
  const backedH = (d: string) => Math.min(STD_HOURS, leavesOn(leaves, user, d).filter((l) => l.status !== 'rejected').reduce((a, l) => a + l.hours, 0));
  const required = (d: string) => (isWorkday(d) ? STD_HOURS : 0);
  const out: PersonSummary = {
    user, projects: new Set(my.filter((w) => !isLeaveIssue(w.issue)).map((w) => issueOf(w.issue).project)).size,
    taskH: sum(my, (w) => !isLeaveIssue(w.issue)), leaveLogH: sum(my, (w) => isLeaveIssue(w.issue)),
    overH: 0, overdueDays: days.filter((d) => isOverdue(my, leaves, user, d)), congWork: 0, congLeave: 0, congHoliday: 0, cong: 0, auto: AUTO.has(user), shortDays: [], clashDays: [],
    byStatus: { approved: 0, unlock: 0, review: 0, draft: 0, rejected: 0 },
    leaveReqs: 0, leavePending: 0,
  };
  my.forEach((w) => (out.byStatus[w.status] += w.hours));
  for (const d of days) {
    const ws = byDay.get(d);
    const all = sum(ws, () => true);
    const lvLog = sum(ws, (w) => isLeaveIssue(w.issue));
    if (d <= today) out.overH += Math.max(0, all - required(d));
    if (d <= today && isWorkday(d)) {
      const lv = leaveH(d);
      out.congLeave += paidLeaveHours(leaves, user, d);
      out.congWork += Math.min(sum(ws, (w) => isCredited(w.status) && !isLeaveIssue(w.issue)), STD_HOURS - lv);
      if (!STAFFING.has(user) && lvLog !== backedH(d)) out.clashDays.push(d);
    }
    if (d <= today && isPaidHoliday(d) && inService(user, d)) out.congHoliday += STD_HOURS;
    if (!out.auto && d < today && isWorkday(d) && inService(user, d) && !fullUnpaid(leaves, user, d) && all - Math.max(0, lvLog - backedH(d)) + (STAFFING.has(user) ? backedH(d) : 0) < STD_HOURS) out.shortDays.push(d);
  }
  out.cong = out.auto ? autoHours(leaves, user, days, today) : out.congWork + out.congLeave + out.congHoliday;
  const reqs = leaves.filter((l) => l.user === user && l.from <= end && l.to >= start);
  out.leaveReqs = reqs.length;
  out.leavePending = reqs.filter((l) => l.status === 'pending').length;
  return out;
}
