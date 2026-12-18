/**
 * Dữ liệu mẫu + hàm ngày cho Timesheet V3 (lưới issue × ngày kiểu Tempo).
 * Tên người, dự án, issue đều là dữ liệu giả lập.
 */

export type Role = 'member' | 'pm' | 'hcns';
export interface TsPerson { id: string; name: string; division: string; title: string }
export interface TsProject { code: string; name: string; pm: string; members: string[]; internal?: boolean }
export type IssueType = 'Story' | 'Task' | 'Bug' | 'Bảo hành' | 'Nội bộ' | 'Nghỉ phép';
export interface TsIssue { key: string; summary: string; project: string; type: IssueType }
/** Trạng thái duyệt — theo người × dự án × tuần (giống Timesheet V2). */
export type TsStatus = 'draft' | 'review' | 'approved' | 'rejected' | 'block';
export interface TsWorklog {
  id: string; user: string; issue: string; date: string; hours: number; note: string;
  status: TsStatus; by?: string; at?: string; reason?: string;
}
/** Thứ tự hiển thị + ưu tiên khi một ô gộp nhiều trạng thái (đứng trước = ưu tiên hơn). */
export const STATUS_ORDER: TsStatus[] = ['rejected', 'block', 'draft', 'review', 'approved'];
export const STATUS_META: Record<TsStatus, { label: string; hint: string; cell: string; dot: string; tag: string }> = {
  approved: { label: 'Đã duyệt', hint: 'PM đã duyệt — khoá, không sửa được', cell: 'bg-emerald-100 text-emerald-800', dot: 'bg-emerald-500', tag: 'bg-emerald-50 text-emerald-700 border-emerald-300' },
  review: { label: 'Chờ duyệt', hint: 'Đã nộp, chờ PM duyệt (REVIEW)', cell: 'bg-sky-100 text-sky-800', dot: 'bg-sky-500', tag: 'bg-sky-50 text-sky-700 border-sky-300' },
  draft: { label: 'Chưa nộp', hint: 'Đã log, chưa submit cho PM', cell: 'bg-white text-slate-600 border border-dashed border-slate-400', dot: 'bg-slate-400', tag: 'bg-slate-50 text-slate-600 border-slate-300' },
  rejected: { label: 'Bị từ chối', hint: 'PM từ chối — cần sửa và nộp lại', cell: 'bg-rose-100 text-rose-700', dot: 'bg-rose-500', tag: 'bg-rose-50 text-rose-700 border-rose-300' },
  block: { label: 'Bị khoá (BLOCK)', hint: 'Quá hạn nộp / duyệt hoặc mã dự án đã đóng — bị khoá', cell: 'bg-slate-600 text-white', dot: 'bg-slate-600', tag: 'bg-slate-100 text-slate-700 border-slate-400' },
};
/** Đơn nghỉ phép: 1 đơn có thể nhiều ngày; `hours` = số giờ nghỉ mỗi ngày (8 cả ngày, 4 nửa ngày). */
export type LeaveType = 'Phép năm' | 'Nghỉ ốm' | 'Nghỉ không lương';
export type LeaveStatus = 'approved' | 'pending' | 'rejected';
export interface TsLeave {
  id: string; user: string; from: string; to: string; hours: number; session?: 'Sáng' | 'Chiều';
  type: LeaveType; status: LeaveStatus; reason: string; by?: string;
}
export const LEAVE_META: Record<LeaveStatus, { label: string; cell: string; tag: string }> = {
  approved: { label: 'Đã duyệt', cell: 'bg-orange-50 text-orange-700 border border-orange-200', tag: 'bg-orange-50 text-orange-700 border-orange-300' },
  pending: { label: 'Chờ duyệt', cell: 'bg-white text-orange-600 border border-dashed border-orange-300', tag: 'bg-white text-orange-600 border-orange-300' },
  rejected: { label: 'Từ chối', cell: 'bg-slate-50 text-slate-400 border border-slate-200', tag: 'bg-slate-50 text-slate-500 border-slate-300' },
};
/** Đơn phép phủ ngày `d` của `user` (chỉ ngày làm việc). */
export const leavesOn = (leaves: TsLeave[], user: string, d: string) => (isWorkday(d) ? leaves.filter((l) => l.user === user && l.from <= d && d <= l.to) : []);
/** Số giờ phép ĐÃ DUYỆT trong ngày — được trừ khỏi 8h chuẩn khi xét thiếu giờ. */
export const approvedLeaveHours = (leaves: TsLeave[], user: string, d: string) =>
  Math.min(STD_HOURS, leavesOn(leaves, user, d).filter((l) => l.status === 'approved').reduce((s, l) => s + l.hours, 0));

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
export const HOLIDAYS: Record<string, string> = {
  '2026-01-01': 'Tết Dương lịch',
  '2026-04-30': 'Giải phóng miền Nam',
  '2026-05-01': 'Quốc tế Lao động',
  '2026-09-02': 'Quốc khánh',
  '2027-01-01': 'Tết Dương lịch',
};
export const isWeekend = (iso: string) => [0, 6].includes(weekdayOf(iso));
export const isWorkday = (iso: string) => !isWeekend(iso) && !HOLIDAYS[iso];
export const daysBetween = (start: string, end: string) => {
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
};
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
];
export const personOf = (id: string) => PEOPLE.find((p) => p.id === id)!;

export const PROJECTS: TsProject[] = [
  { code: 'NBSNDIMIS', name: 'iMIS nội bộ', pm: 'u4', members: ['u1', 'u2', 'u4'] },
  { code: 'TI', name: 'Tích hợp hệ thống TI', pm: 'u4', members: ['u1', 'u3'] },
  { code: '8110062', name: 'Cổng dịch vụ khách hàng', pm: 'u4', members: ['u2', 'u3'] },
  { code: '9979981', name: 'Hệ thống quản lý kho', pm: 'u4', members: ['u1', 'u3'] },
  { code: '4445043', name: 'CRM bảo hành', pm: 'u4', members: ['u1', 'u2'] },
  { code: '1000011', name: 'Hoạt động nội bộ', pm: 'u4', members: [], internal: true },
];
export const projectOf = (code: string) => PROJECTS.find((p) => p.code === code)!;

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
  ...['NBSNDIMIS', 'TI', '8110062', '9979981', '4445043'].map((c) => ({ key: `${c}-NP`, summary: 'Nghỉ phép', project: c, type: 'Nghỉ phép' as IssueType })),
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
let demoSeen = new Set<string>();
const REJECT_REASONS = ['Mô tả công việc chưa rõ, bổ sung chi tiết', 'Giờ log vượt ước lượng task', 'Log nhầm dự án, chuyển sang mã đúng'];
/** Trạng thái duyệt theo người × dự án × tuần: tuần hiện tại chủ yếu chưa nộp, tuần trước chờ duyệt / đã xử lý, tuần cũ hơn phần lớn đã duyệt. */
function approvalOf(rand: () => number, user: string, project: string, wk: string, w0: string): Pick<TsWorklog, 'status' | 'by' | 'at' | 'reason'> {
  const w1 = addDays(w0, -7);
  // Minh hoạ đủ trạng thái cho người mặc định: tuần trước gán lần lượt theo thứ tự dự án xuất hiện
  if (user === 'u1' && wk === w1) {
    const seq: TsStatus[] = ['rejected', 'review', 'block', 'approved'];
    const n = demoSeen.size;
    demoSeen.add(project);
    return stamp(seq[Math.min(n, seq.length - 1)], wk, rand);
  }
  if (user === 'u1' && wk === w0) return stamp(project === 'NBSNDIMIS' ? 'review' : 'draft', wk, rand);
  if (user === 'u1' && wk === addDays(w0, -14)) return stamp('approved', wk, rand);
  const r = rand();
  if (wk >= w0) return stamp(r < 0.8 ? 'draft' : 'review', wk, rand);
  if (wk === w1) return stamp(r < 0.45 ? 'review' : r < 0.8 ? 'approved' : r < 0.92 ? 'rejected' : 'block', wk, rand);
  return stamp(r < 0.86 ? 'approved' : r < 0.93 ? 'rejected' : 'block', wk, rand);
}
function stamp(status: TsStatus, wk: string, rand: () => number): Pick<TsWorklog, 'status' | 'by' | 'at' | 'reason'> {
  const at = addDays(wk, 8);
  if (status === 'approved') return { status, by: 'u4', at };
  if (status === 'rejected') return { status, by: 'u4', at, reason: REJECT_REASONS[Math.floor(rand() * REJECT_REASONS.length)] };
  if (status === 'block') return { status, at: addDays(wk, 7), reason: 'Quá hạn nộp 17:30 ngày làm việc đầu tuần sau' };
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
  demoSeen = new Set<string>();
  const out: TsWorklog[] = [];
  const leaves: TsLeave[] = [];
  let n = 0;
  for (const p of PEOPLE.filter((x) => x.id !== 'u5')) {
    const pool = issuesFor(p.id).filter((i) => i.type !== 'Nghỉ phép');
    // Giờ phép log vào issue Nghỉ phép của dự án chính (dự án đầu tiên không phải nội bộ)
    const leaveProj = pool.find((i) => !projectOf(i.project).internal)!.project;
    const leaveKey = `${leaveProj}-NP`;
    const work = daysBetween(addDays(today, -90), today).filter(isWorkday);
    const at = (k: number) => (p.id === 'u1' ? work[work.length - k] : '');
    // Minh hoạ cho người mặc định (k = số ngày làm việc tính lùi, 1 = hôm nay).
    // Luật: mọi đơn phép đều log giờ phép vào issue Nghỉ phép của dự án (log cùng lúc tạo đơn).
    const demoLeaveFull = at(3); // nghỉ cả ngày, đã duyệt
    const demoLeaveHalf = at(6); // nghỉ chiều, đã duyệt — log phép 4h + việc 4h
    const demoLeaveRejected = at(8); // đơn bị từ chối — log phép 8h bị gạch, không tính công
    const demoLeaveWork = at(4); // nghỉ cả ngày, đã duyệt — vẫn log việc 2h ⇒ giờ việc bị gạch
    const demoOver = at(11); // log 10h
    const demoHalfOk = at(9); // nghỉ sáng, đã duyệt — log phép 4h + việc 4h
    const demoFullDay = at(12); // nghỉ cả ngày, đã duyệt
    const demoSick = [at(29), at(30)]; // nghỉ ốm 2 ngày, đã duyệt
    if (p.id === 'u1') {
      leaves.push(
        { id: 'L1', user: p.id, from: demoLeaveFull, to: demoLeaveFull, hours: 8, type: 'Phép năm', status: 'approved', reason: 'Việc gia đình', by: 'u4' },
        { id: 'L2', user: p.id, from: demoLeaveHalf, to: demoLeaveHalf, hours: 4, session: 'Chiều', type: 'Phép năm', status: 'approved', reason: 'Khám sức khoẻ', by: 'u4' },
        { id: 'L3', user: p.id, from: demoLeaveRejected, to: demoLeaveRejected, hours: 8, type: 'Phép năm', status: 'rejected', reason: 'Việc cá nhân', by: 'u4' },
        { id: 'L4', user: p.id, from: demoSick[1], to: demoSick[0], hours: 8, type: 'Nghỉ ốm', status: 'approved', reason: 'Ốm, có giấy bác sĩ', by: 'u4' },
        { id: 'L6', user: p.id, from: demoHalfOk, to: demoHalfOk, hours: 4, session: 'Sáng', type: 'Phép năm', status: 'approved', reason: 'Đưa con đi khám', by: 'u4' },
        { id: 'L7', user: p.id, from: demoFullDay, to: demoFullDay, hours: 8, type: 'Phép năm', status: 'approved', reason: 'Việc gia đình', by: 'u4' },
        { id: 'L8', user: p.id, from: demoLeaveWork, to: demoLeaveWork, hours: 8, type: 'Phép năm', status: 'approved', reason: 'Việc cá nhân', by: 'u4' },
        { id: 'L5', user: p.id, from: nextWorkday(today), to: nextWorkday(today), hours: 8, type: 'Phép năm', status: 'pending', reason: 'Về quê' },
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
      if (r < 0.06 && !isDemo && !lh) {
        // Người khác: một nửa số ngày không log là nghỉ phép đã duyệt (có log phép), còn lại là quên log
        if (p.id !== 'u1' && r < 0.03) {
          leaves.push({ id: `L${p.id}${d}`, user: p.id, from: d, to: d, hours: 8, type: 'Phép năm', status: 'approved', reason: 'Việc cá nhân', by: 'u4' });
          logLeave(d, STD_HOURS);
        }
        continue;
      }
      let total = d === demoLeaveWork ? 2 : lh ? STD_HOURS - lh : d === demoOver ? 10 : d === today ? 4 : r < 0.16 ? 6 : r > 0.95 ? 10 : STD_HOURS; // thiếu giờ / OT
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
  return { logs: out, leaves };
}
