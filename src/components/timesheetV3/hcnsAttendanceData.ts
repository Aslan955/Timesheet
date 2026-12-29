/**
 * Dữ liệu tab "Tổng hợp công" (Timesheet V3, HCNS) — công thức theo màn /TimeAttendance trên production (TimesheetManagementService):
 *  - Giờ tính lương / ngày = min(giờ log đã duyệt + lễ 8h + phép có lương, 8h − phép không lương), không âm.
 *  - Giờ làm thực tế / ngày = giờ tính lương − lễ − phép có lương, không âm. Công = giờ / 8.
 *  - Công chuẩn = số ngày thứ 2–6 trong tháng (không trừ lễ); Tổng công tính lương không vượt công chuẩn, làm tròn 1 số lẻ.
 *  - Làm T7, CN không tính công (người dùng chốt 25/12/2026; khác /TimeAttendance đang chạy).
 *  - Chấm công tự động: luôn đủ công, trừ nghỉ không lương và ngày ngoài thời gian làm việc.
 *  - Tính đến hôm nay (tháng này là số tạm tính), khớp Timesheet cá nhân và Tổng quan nhân sự (người dùng chốt 25/12/2026).
 *  - Người đã khoá công giữ số tại lúc khoá (attendanceClosingStore).
 */
import { AUTO, HOLIDAYS, autoHours, inService, lateSubmit, nowLocal, PEOPLE, STD_HOURS, TsLeave, TsPerson, TsWorklog, daysBetween, isCredited, isLeaveIssue, isWeekend, leavesOn, monthRange } from './tsV3Data';

export interface AttNumbers { actual: number; paid: number; unpaid: number; payable: number }
export interface AttRow extends AttNumbers {
  p: TsPerson;
  code: string;
  username: string;
  email: string;
  company: string;
  dept: string;
  auto: boolean;
  locked: boolean;
  holidays: number;
  work: Record<string, number>; // giờ log đã duyệt theo ngày
  leave: Record<string, number>; // giờ phép (có lương + không lương) theo ngày
  remainLeave: number; // phép tồn tháng này (ngày)
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;

// ---------- Thông tin nhân sự giả lập ----------
const NO_EMAIL = new Set(['u17']);
/** Trùng nhân viên mẫu của Báo cáo Onsite để thử khoá công ⇒ chốt onsite. */
const CODE: Record<string, string> = { u7: 'V01088' };
/** Mã nhân viên. */
export const codeOf = (id: string) => CODE[id] ?? `NV${String(101 + PEOPLE.findIndex((p) => p.id === id) * 7).padStart(5, '0')}`;
const COMPANY: Record<string, string> = { 'Khối Sản xuất 1': 'SYNODUS', 'Khối Sản xuất 2': 'SYNODUS', 'Khối Sản xuất 3': 'META SOLUTIONS' };
const deptOf = (p: TsPerson) =>
  p.division === 'Hành chính nhân sự' ? 'HR & Admin' : p.division === 'Back Office' ? (p.title === 'Kế toán' ? 'Kế toán' : 'IT') : p.title === 'Tester' ? 'Kiểm thử' : p.title === 'Business Analyst' ? 'Phân tích nghiệp vụ' : p.title === 'Project Manager' ? 'Quản lý dự án' : 'Phát triển';
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
/** Trần Minh Anh ⇒ anhtm */
const userNameOf = (name: string) => {
  const w = plain(name).split(' ');
  return w[w.length - 1] + w.slice(0, -1).map((x) => x[0]).join('');
};

/** Công chuẩn = số ngày thứ 2–6 (không trừ lễ). */
export const standardOf = (month: string) => {
  const { start, end } = monthRange(`${month}-01`);
  return daysBetween(start, end).filter((d) => !isWeekend(d)).length;
};

/** Bảng công một tháng tính từ timesheet đã duyệt + đơn phép đã duyệt. Người không có log lẫn phép thì không có dòng, trừ chấm công tự động và tháng có ngày lễ (vẫn được công lễ — người dùng chốt 25/12/2026). */
export function computeMonth(logs: TsWorklog[], leaves: TsLeave[], month: string, today: string): AttRow[] {
  const { start, end } = monthRange(`${month}-01`);
  const days = daysBetween(start, end).filter((d) => d <= today);
  const std = standardOf(month);
  const inMonth = logs.filter((w) => w.date >= start && w.date <= end && w.date <= today && isCredited(w.status) && !isLeaveIssue(w.issue));
  return PEOPLE.flatMap((p, i): AttRow[] => {
    const auto = AUTO.has(p.id);
    const holidays = days.filter((d) => HOLIDAYS[d] && !isWeekend(d) && inService(p.id, d)).length;
    const work: Record<string, number> = {};
    inMonth.filter((w) => w.user === p.id).forEach((w) => (work[w.date] = (work[w.date] || 0) + w.hours));
    const leave: Record<string, number> = {};
    let paidH = 0, unpaidH = 0, payH = 0, actH = 0;
    for (const d of days) {
      const ls = leavesOn(leaves, p.id, d).filter((l) => l.status === 'approved');
      const sum = (unpaid: boolean) => Math.min(STD_HOURS, ls.filter((l) => (l.type === 'Nghỉ không lương') === unpaid).reduce((a, l) => a + l.hours, 0));
      const paid = sum(false), unpaid = sum(true);
      const hol = HOLIDAYS[d] && !isWeekend(d) && inService(p.id, d) ? STD_HOURS : 0;
      const pay = isWeekend(d) ? 0 : Math.max(Math.min((work[d] || 0) + hol + paid, STD_HOURS - unpaid), 0);
      paidH += paid;
      unpaidH += unpaid;
      payH += pay;
      actH += Math.max(pay - hol - paid, 0);
      if (paid + unpaid) leave[d] = paid + unpaid;
      if (auto && !isWeekend(d) && inService(p.id, d) && !hol && !leave[d]) work[d] = STD_HOURS;
    }
    if (!auto && !holidays && !Object.keys(work).length && !Object.keys(leave).length) return [];
    const paid = r2(paidH / STD_HOURS);
    const username = userNameOf(p.name);
    return [{
      p, code: codeOf(p.id), username, email: NO_EMAIL.has(p.id) ? '' : `${username}@example.com`,
      company: COMPANY[p.division] ?? 'AEQUITAS', dept: deptOf(p), auto, locked: false, holidays, work, leave,
      paid,
      unpaid: r2(unpaidH / STD_HOURS),
      payable: r1(Math.min((auto ? autoHours(leaves, p.id, days, today) : payH) / STD_HOURS, std)),
      actual: auto ? Math.max(0, r1(autoHours(leaves, p.id, days, today) / STD_HOURS - holidays - paid)) : r1(actH / STD_HOURS),
      remainLeave: r1(2 + ((i * 3.5) % 9)),
    }];
  });
}

/** Ghép trạng thái khoá + số tại lúc khoá lên số vừa tính. */
export const mergeLocks = (rows: AttRow[], locks: Record<string, AttNumbers | null>): AttRow[] =>
  rows.map((r) => (r.p.id in locks ? { ...r, ...(locks[r.p.id] ?? {}), locked: true } : r));

/** Việc còn tồn trước khi khoá công: số ngày chưa submit xong (đã qua, gồm ngày chưa quá hạn) và số giờ chờ duyệt. */
export const pendingOf = (logs: TsWorklog[], leaves: TsLeave[], month: string, today: string): Record<string, { days: number; hours: number }> => {
  const { start, end } = monthRange(`${month}-01`);
  const days = daysBetween(start, end).filter((d) => d < today);
  const now = nowLocal();
  return Object.fromEntries(PEOPLE.map((p) => {
    const my = logs.filter((w) => w.user === p.id && w.date >= start && w.date <= end && w.date < today);
    const open = new Set(my.filter((w) => w.status === 'draft').map((w) => w.date));
    days.forEach((d) => { const x = lateSubmit(my, leaves, p.id, d, now); if (x && !x.doneAt && !x.again) open.add(d); });
    return [p.id, { days: AUTO.has(p.id) ? 0 : open.size, hours: my.filter((w) => w.status === 'review').reduce((a, w) => a + w.hours, 0) }];
  }));
};

/** Người đã nhận mail theo tháng — giữ khi đổi tab. */
export const attSession: { mailed: Record<string, string[]> } = { mailed: {} };

// ---------- Ô ngày của bảng Preview (AttendancePreviewDayCell) ----------
export type DayKind = 'working' | 'leave' | 'holiday' | 'weekend' | 'conflict' | 'missing' | 'future';
export const DAY_META: Record<Exclude<DayKind, 'future'>, { label: string; color: string }> = {
  working: { label: 'Đi làm', color: '#F8F9FA' },
  leave: { label: 'Nghỉ phép', color: '#FFF3CD' },
  holiday: { label: 'Nghỉ lễ', color: '#EDE7F6' },
  weekend: { label: 'Thứ 7, CN', color: '#E9ECEF' },
  conflict: { label: 'Nghỉ phép nhưng có chấm công', color: '#FFE0B2' },
  missing: { label: 'Thiếu dữ liệu chấm công', color: '#F8D7DA' },
};
export const dayKind = (r: AttRow, d: string, today: string): DayKind => {
  const w = r.work[d] || 0, l = r.leave[d] || 0;
  if (isWeekend(d)) return 'weekend';
  if (HOLIDAYS[d]) return 'holiday';
  if (l && w) return 'conflict';
  if (l) return 'leave';
  if (w) return 'working';
  return d <= today ? 'missing' : 'future';
};
