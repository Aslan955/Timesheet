/**
 * Chốt công tháng + Công phát sinh sau chốt (brainstorm 11/12/2026 — feature chot-cong-thang).
 *  - HCNS bấm "Chốt công tháng" ⇒ khoá toàn bộ bảng công tháng đó, lưu mốc chốt (thời điểm + người).
 *  - Timesheet tuần được duyệt / từ chối / duyệt lại / mở khoá rồi duyệt / duyệt cưỡng chế SAU mốc chốt,
 *    phần giờ rơi vào ngày của tháng đã chốt ⇒ ghi vào "Công phát sinh sau chốt" của kỳ = tháng phát sinh + 1.
 *  - Công chênh tính theo công thức bảng công: mỗi ngày tối đa 8 giờ (gồm giờ khác đã tính trong ngày: dự án khác,
 *    nghỉ phép, lễ), tổng công tháng không vượt công chuẩn (số ngày thứ 2–6). HCNS nhập tay vào lương rồi tích "Đã xử lý".
 *  - Mở chốt chỉ khi kỳ lương tháng đó chưa khoá, bắt buộc lý do. Đề xuất: khoản chưa xử lý của tháng đó được gộp lại vào
 *    bảng công (tính lại khi chốt lại), khoản đã xử lý giữ trên báo cáo.
 *  Dữ liệu mẫu giả lập, lưu localStorage của trình duyệt.
 */
import { useSyncExternalStore } from 'react';

export type ChangeAction = 'APPROVE' | 'REJECT_APPROVED' | 'REAPPROVE' | 'UNLOCK_APPROVE' | 'FORCE_APPROVE';
export const ACTION_LABEL: Record<ChangeAction, string> = {
  APPROVE: 'Duyệt sau chốt',
  REJECT_APPROVED: 'Từ chối dòng đã duyệt',
  REAPPROVE: 'Duyệt lại (đổi số giờ)',
  UNLOCK_APPROVE: 'Mở khoá rồi duyệt',
  FORCE_APPROVE: 'Duyệt cưỡng chế',
};

export interface LateEmployee {
  empId: string;
  fullName: string;
  division: string;
}
export const LATE_EMPLOYEES: LateEmployee[] = [
  { empId: 'V00623', fullName: 'HỒ TÚ ANH', division: 'R&D Division' },
  { empId: 'V00914', fullName: 'HỒ LONG NHẬT MAN', division: 'PMO Division' },
  { empId: 'V00497', fullName: 'NGUYỄN VĂN USER', division: 'Operations Division' },
  { empId: 'V00188', fullName: 'TRẦN THỊ CẨM LY', division: 'Operations Division' },
  { empId: 'V00311', fullName: 'LÊ HOÀNG NAM', division: 'QA Division' },
  { empId: 'V00245', fullName: 'VŨ ĐỨC HẢI', division: 'R&D Division' },
];
export const empOf = (empId: string) => LATE_EMPLOYEES.find((e) => e.empId === empId);

/** Giờ của 1 ngày làm việc thuộc tháng đã chốt: trước / sau thao tác, và giờ khác đã tính trong ngày đó. */
export interface DayChange {
  date: string; // yyyy-mm-dd
  before: number;
  after: number;
  other: number;
}
export interface LateChange {
  id: string;
  empId: string;
  weekFrom: string; // yyyy-mm-dd (thứ 2)
  project: string;
  pm: string;
  actor: string;
  at: string; // ISO thời điểm thao tác
  action: ChangeAction;
  days: DayChange[]; // chỉ ngày thuộc tháng đã chốt
  note?: string;
}
export interface Closing {
  closedAt: string;
  closedBy: string;
}
export interface ClosingLog {
  month: string;
  action: 'Chốt công' | 'Mở chốt';
  at: string;
  by: string;
  reason?: string;
}
export interface Processed {
  by: string;
  at: string;
  hours: number; // giờ chênh lúc tích — lệch với hiện tại ⇒ "Có thay đổi sau khi xử lý"
  cong: number;
}
interface State {
  closings: Record<string, Closing | undefined>;
  logs: ClosingLog[];
  changes: LateChange[];
  processed: Record<string, Processed | undefined>; // key `${empId}|${month phát sinh}`
  payrollLocked: Record<string, boolean>;
  congChot: Record<string, number>; // key `${empId}|${month}` — công đã chốt
}

export const CURRENT_HR = 'Nguyễn Thị Hằng (HCNS)';
const KEY = 'proto-attendance-closing-v1';

// ---------- tiện ích tháng / ngày ----------
export const monthOf = (date: string) => date.slice(0, 7);
export const addMonths = (month: string, n: number) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
export const fmtMonth = (month: string) => {
  const [y, m] = month.split('-');
  return `${m}/${y}`;
};
export const fmtDate = (date: string) => {
  const [y, m, d] = date.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};
export const fmtDateTime = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())} ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
};
const addDays = (date: string, n: number) => {
  const [y, m, d] = date.split('-').map(Number);
  const x = new Date(y, m - 1, d + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
export const weekLabel = (from: string) => `${fmtDate(from).slice(0, 5)} – ${fmtDate(addDays(from, 6)).slice(0, 5)}`;
/** Công chuẩn = số ngày thứ 2–6 trong tháng (như bảng công hiện tại; prototype chưa trừ ngày lễ). */
export const standardDays = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  let n = 0;
  for (let d = 1; d <= last; d++) {
    const w = new Date(y, m - 1, d).getDay();
    if (w !== 0 && w !== 6) n++;
  }
  return n;
};
const r2 = (x: number) => Math.round(x * 100) / 100;
const dayCong = (d: DayChange) => (Math.min(8, d.other + d.after) - Math.min(8, d.other + d.before)) / 8;
export const changeHours = (c: LateChange) => r2(c.days.reduce((s, d) => s + d.after - d.before, 0));
export const changeCong = (c: LateChange) => r2(c.days.reduce((s, d) => s + dayCong(d), 0));
/** Công của riêng timesheet này trước / sau thao tác (phần vượt 8 giờ/ngày cùng giờ khác không tính công). */
const ownCong = (d: DayChange, h: number) => (Math.min(8, d.other + h) - Math.min(8, d.other)) / 8;
export const changeCongBefore = (c: LateChange) => r2(c.days.reduce((s, d) => s + ownCong(d, d.before), 0));
export const changeCongAfter = (c: LateChange) => r2(c.days.reduce((s, d) => s + ownCong(d, d.after), 0));
export const procKey = (empId: string, month: string) => `${empId}|${month}`;

// ---------- dữ liệu mẫu ----------
const days = (from: string, n: number, before: number, after: number, other = 0, skip = 0): DayChange[] =>
  Array.from({ length: n }, (_, i) => ({ date: addDays(from, i + skip), before, after, other }));

const seed = (): State => ({
  closings: {
    '2026-10': { closedAt: '2026-11-03T17:20:00', closedBy: CURRENT_HR },
    '2026-11': { closedAt: '2026-12-02T17:30:00', closedBy: CURRENT_HR },
  },
  logs: [
    { month: '2026-10', action: 'Chốt công', at: '2026-11-03T17:20:00', by: CURRENT_HR },
    { month: '2026-11', action: 'Chốt công', at: '2026-12-01T18:05:00', by: CURRENT_HR },
    { month: '2026-11', action: 'Mở chốt', at: '2026-12-02T09:10:00', by: CURRENT_HR, reason: 'Bổ sung đơn nghỉ phép HR nhập thiếu cho 2 nhân sự khối QA' },
    { month: '2026-11', action: 'Chốt công', at: '2026-12-02T17:30:00', by: CURRENT_HR },
  ],
  changes: [
    {
      id: 'lc-1', empId: 'V00623', weekFrom: '2026-11-23', project: 'IMIS-2026', pm: 'PHẠM TIẾN ĐẠT', actor: 'PHẠM TIẾN ĐẠT',
      at: '2026-12-04T10:12:00', action: 'APPROVE', days: days('2026-11-23', 5, 0, 8),
    },
    {
      id: 'lc-2', empId: 'V00914', weekFrom: '2026-11-16', project: 'BFSI-CORE', pm: 'Lê Minh Quân', actor: 'Lê Minh Quân',
      at: '2026-12-05T15:40:00', action: 'REJECT_APPROVED', days: days('2026-11-16', 2, 8, 0),
      note: 'Log nhầm dự án — nhân viên log lại sang mã khác',
    },
    {
      id: 'lc-3', empId: 'V00497', weekFrom: '2026-11-09', project: 'ONSITE-VNPT', pm: 'PHẠM TIẾN ĐẠT', actor: 'PHẠM TIẾN ĐẠT',
      at: '2026-12-03T09:05:00', action: 'REAPPROVE', days: days('2026-11-09', 5, 6, 8, 2),
      note: 'Mỗi ngày đã có 2 giờ dự án khác ⇒ đủ 8 giờ, công không đổi',
    },
    {
      id: 'lc-4', empId: 'V00497', weekFrom: '2026-11-30', project: 'ONSITE-VNPT', pm: 'PHẠM TIẾN ĐẠT', actor: CURRENT_HR,
      at: '2026-12-08T11:20:00', action: 'UNLOCK_APPROVE', days: days('2026-11-30', 1, 0, 8),
      note: 'Tuần vắt 2 tháng: chỉ ngày 30/11 tính ở đây; 01–06/12 vào bảng công tháng 12',
    },
    {
      id: 'lc-5', empId: 'V00188', weekFrom: '2026-11-02', project: 'HC-NOIBO', pm: 'Lê Minh Quân', actor: CURRENT_HR,
      at: '2026-12-09T16:00:00', action: 'FORCE_APPROVE',
      days: [...days('2026-11-02', 2, 0, 8, 8), ...days('2026-11-04', 3, 0, 8)],
      note: '02–03/11 đã nghỉ phép cả ngày ⇒ không thêm công',
    },
    {
      id: 'lc-6', empId: 'V00311', weekFrom: '2026-11-23', project: 'QA-AUTO', pm: 'Lê Minh Quân', actor: 'Lê Minh Quân',
      at: '2026-12-07T08:45:00', action: 'APPROVE', days: days('2026-11-28', 2, 0, 8),
      note: 'Làm thứ 7, CN khi đã đủ công chuẩn ⇒ không thêm công (OT tính riêng)',
    },
    {
      id: 'lc-7', empId: 'V00245', weekFrom: '2026-10-19', project: 'IMIS-2026', pm: 'PHẠM TIẾN ĐẠT', actor: 'PHẠM TIẾN ĐẠT',
      at: '2026-11-06T14:30:00', action: 'APPROVE', days: days('2026-10-19', 3, 0, 8),
    },
  ],
  processed: {
    'V00914|2026-11': { by: CURRENT_HR, at: '2026-12-10T09:30:00', hours: -16, cong: -2 },
    'V00245|2026-10': { by: CURRENT_HR, at: '2026-11-25T10:00:00', hours: 24, cong: 3 },
  },
  payrollLocked: { '2026-10': true },
  congChot: {
    'V00623|2026-11': 16, 'V00914|2026-11': 21, 'V00497|2026-11': 20, 'V00188|2026-11': 18,
    'V00311|2026-11': 21, 'V00245|2026-10': 19, 'V00245|2026-11': 21,
  },
});

const load = (): State => {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as State;
  } catch {
    /* trình duyệt chặn lưu ⇒ dùng dữ liệu mẫu */
  }
  return seed();
};
let S: State = load();
const SUBS = new Set<() => void>();
const set = (f: (s: State) => State) => {
  S = f(S);
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch {
    /* bỏ qua */
  }
  SUBS.forEach((cb) => cb());
};
export const useClosing = () => useSyncExternalStore((cb) => (SUBS.add(cb), () => void SUBS.delete(cb)), () => S);

// ---------- thao tác ----------
export const closeMonth = (month: string) =>
  set((s) => {
    const at = new Date().toISOString();
    return {
      ...s,
      closings: { ...s.closings, [month]: { closedAt: at, closedBy: CURRENT_HR } },
      logs: [...s.logs, { month, action: 'Chốt công', at, by: CURRENT_HR }],
    };
  });

/** Mở chốt: khoản chưa xử lý của tháng đó gộp lại vào bảng công (bỏ khỏi báo cáo), khoản đã xử lý giữ. */
export const reopenMonth = (month: string, reason: string) =>
  set((s) => {
    const at = new Date().toISOString();
    const keep = s.changes.filter((c) => monthOf(c.days[0]?.date ?? '') !== month || s.processed[procKey(c.empId, month)]);
    return {
      ...s,
      closings: { ...s.closings, [month]: undefined },
      changes: keep,
      logs: [...s.logs, { month, action: 'Mở chốt', at, by: CURRENT_HR, reason }],
    };
  });

export const setPayrollLocked = (month: string, locked: boolean) =>
  set((s) => ({ ...s, payrollLocked: { ...s.payrollLocked, [month]: locked } }));

export const markProcessed = (keys: { empId: string; month: string; hours: number; cong: number }[], done: boolean) =>
  set((s) => {
    const processed = { ...s.processed };
    const at = new Date().toISOString();
    keys.forEach((k) => {
      processed[procKey(k.empId, k.month)] = done ? { by: CURRENT_HR, at, hours: k.hours, cong: k.cong } : undefined;
    });
    return { ...s, processed };
  });

export const addLateChange = (c: Omit<LateChange, 'id' | 'at'>) =>
  set((s) => ({ ...s, changes: [...s.changes, { ...c, id: `lc-${Date.now()}`, at: new Date().toISOString() }] }));

export const resetClosingDemo = () => set(() => seed());

// ---------- tổng hợp báo cáo ----------
export type ProcStatus = 'todo' | 'done' | 'changed';
export const STATUS_LABEL: Record<ProcStatus, string> = {
  todo: 'Chưa xử lý',
  done: 'Đã xử lý',
  changed: 'Có thay đổi sau khi xử lý',
};
export interface LateSummary {
  empId: string;
  fullName: string;
  division: string;
  month: string; // tháng phát sinh
  changes: LateChange[];
  hoursUp: number;
  hoursDown: number;
  hours: number;
  congUp: number; // tổng công các timesheet làm tăng (trước khi chặn công chuẩn)
  congDown: number; // tổng công các timesheet làm giảm
  congChot: number;
  congRaw: number;
  cong: number; // sau khi chặn trần công chuẩn
  capped: boolean;
  status: ProcStatus;
  processed?: Processed;
}

/** Báo cáo kỳ nhận `period` = các khoản của tháng phát sinh `period − 1`. */
export const buildReport = (s: State, period: string): LateSummary[] => {
  const month = addMonths(period, -1);
  const std = standardDays(month);
  const by = new Map<string, LateChange[]>();
  s.changes
    .filter((c) => c.days.length && monthOf(c.days[0].date) === month)
    .forEach((c) => by.set(c.empId, [...(by.get(c.empId) ?? []), c]));
  return [...by.entries()].map(([empId, list]) => {
    const emp = empOf(empId);
    const deltas = list.map(changeHours);
    const congs = list.map(changeCong);
    const congRaw = r2(congs.reduce((a, b) => a + b, 0));
    const congChot = s.congChot[procKey(empId, month)] ?? std;
    const room = r2(std - congChot);
    const cong = congRaw > 0 ? r2(Math.min(congRaw, Math.max(room, 0))) : congRaw;
    const hours = r2(deltas.reduce((a, b) => a + b, 0));
    const p = s.processed[procKey(empId, month)];
    const status: ProcStatus = !p ? 'todo' : p.hours === hours && p.cong === cong ? 'done' : 'changed';
    return {
      empId,
      fullName: emp?.fullName ?? empId,
      division: emp?.division ?? '',
      month,
      changes: [...list].sort((a, b) => a.at.localeCompare(b.at)),
      hoursUp: r2(deltas.filter((d) => d > 0).reduce((a, b) => a + b, 0)),
      hoursDown: r2(deltas.filter((d) => d < 0).reduce((a, b) => a + b, 0)),
      hours,
      congUp: r2(congs.filter((d) => d > 0).reduce((a, b) => a + b, 0)),
      congDown: r2(congs.filter((d) => d < 0).reduce((a, b) => a + b, 0)),
      congChot,
      congRaw,
      cong,
      capped: cong !== congRaw,
      status,
      processed: p,
    };
  });
};
