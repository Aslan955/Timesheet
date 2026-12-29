/**
 * Khoá công tháng + Công phát sinh sau khoá (quy chế 01/2027, người dùng chốt 25/12/2026).
 *  - HCNS chọn nhân viên rồi bấm "Khoá" ở Timesheet V3 › Tổng hợp công ⇒ lưu số công và mốc khoá của người đó.
 *  - Timesheet / đơn phép của tháng đã khoá được duyệt, từ chối, huỷ SAU mốc khoá ⇒ vào "Công phát sinh sau khoá".
 *  - Công chênh: mỗi ngày tối đa 8 giờ (gồm giờ khác đã tính trong ngày), tổng công tháng không vượt công chuẩn.
 *    Tự trả (hoặc trừ) vào lương tháng sau, khi công tháng sau của người đó được khoá. HCNS không phải đánh dấu.
 *  - Mở khoá theo người được chọn, chỉ khi kỳ lương tháng đó chưa khoá: khoản chưa trả gộp lại vào bảng công, khoản đã trả giữ trên báo cáo.
 *  Dữ liệu mẫu giả lập, lưu localStorage của trình duyệt.
 */
import { useSyncExternalStore } from 'react';

export type ChangeAction = 'APPROVE' | 'REJECT_APPROVED' | 'REAPPROVE' | 'UNLOCK_APPROVE' | 'FORCE_APPROVE' | 'LEAVE_APPROVE' | 'LEAVE_CANCEL' | 'STAFF_LOG';
export const ACTION_LABEL: Record<ChangeAction, string> = {
  APPROVE: 'Duyệt sau khoá',
  REJECT_APPROVED: 'Từ chối dòng đã duyệt',
  REAPPROVE: 'Duyệt lại (đổi số giờ)',
  UNLOCK_APPROVE: 'Mở khoá rồi duyệt',
  FORCE_APPROVE: 'Duyệt cưỡng chế',
  LEAVE_APPROVE: 'Duyệt đơn phép',
  LEAVE_CANCEL: 'Huỷ đơn phép đã duyệt',
  STAFF_LOG: 'Staffing thêm / sửa giờ trên iMIS',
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
  { empId: 'NV00101', fullName: 'TRẦN MINH ANH', division: 'Khối Sản xuất 1' },
  { empId: 'NV00234', fullName: 'LƯƠNG GIA HUY', division: 'Khối Staffing' },
  { empId: 'V01088', fullName: 'HOÀNG THỊ LAN', division: 'Khối Sản xuất 1' }, // có đơn onsite 11/2026 ở Báo cáo Onsite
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
  closedAt: string; // lần khoá gần nhất
  closedBy: string;
  locked?: number; // số người đang khoá / tổng số người (trống = cả tháng)
  total?: number;
}
export interface LockedNumbers { actual: number; paid: number; unpaid: number; payable: number }
interface State {
  closings: Record<string, Closing | undefined>;
  changes: LateChange[];
  payrollLocked: Record<string, boolean>;
  /** Khoá công theo từng người: tháng → id → số công tại lúc khoá. Chưa có tháng này ⇒ theo closings (khoá cả tháng / chưa khoá). */
  locks?: Record<string, Record<string, LockedNumbers | null> | undefined>;
  congChot: Record<string, number>; // key `${empId}|${month}` — công đã chốt
}

export const CURRENT_HR = 'Nguyễn Thị Hằng (HCNS)';
const KEY = 'proto-attendance-closing-v5';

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
/** Làm T7, CN không tính công (người dùng chốt 25/12/2026). */
const isOff = (date: string) => [0, 6].includes(new Date(`${date}T00:00`).getDay());
const dayCong = (d: DayChange) => isOff(d.date) ? 0 : (Math.min(8, d.other + d.after) - Math.min(8, d.other + d.before)) / 8;
export const changeHours = (c: LateChange) => r2(c.days.reduce((s, d) => s + d.after - d.before, 0));
export const changeCong = (c: LateChange) => r2(c.days.reduce((s, d) => s + dayCong(d), 0));
/** Công của riêng timesheet này trước / sau thao tác (phần vượt 8 giờ/ngày cùng giờ khác không tính công). */
const ownCong = (d: DayChange, h: number) => isOff(d.date) ? 0 : (Math.min(8, d.other + h) - Math.min(8, d.other)) / 8;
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
      note: 'Làm thứ 7, CN ⇒ không tính công (OT tính riêng)',
    },
    {
      id: 'lc-9', empId: 'V00311', weekFrom: '2026-11-23', project: 'Nghỉ phép', pm: 'Lê Minh Quân', actor: 'Lê Minh Quân',
      at: '2026-12-07T09:10:00', action: 'LEAVE_APPROVE', days: days('2026-11-26', 1, 0, 8),
      note: 'Đơn phép có lương duyệt sau khi đã khoá công',
    },
    {
      id: 'lc-7', empId: 'V00245', weekFrom: '2026-10-19', project: 'IMIS-2026', pm: 'PHẠM TIẾN ĐẠT', actor: 'PHẠM TIẾN ĐẠT',
      at: '2026-11-06T14:30:00', action: 'APPROVE', days: days('2026-10-19', 3, 0, 8),
    },
    {
      id: 'lc-10', empId: 'V00245', weekFrom: '2026-11-09', project: 'Nghỉ phép', pm: 'PHẠM TIẾN ĐẠT', actor: 'PHẠM TIẾN ĐẠT',
      at: '2026-12-04T11:00:00', action: 'LEAVE_CANCEL', days: days('2026-11-12', 1, 8, 0),
      note: 'Đơn phép có lương đã duyệt bị huỷ sau khi khoá công',
    },
    {
      id: 'lc-11', empId: 'NV00101', weekFrom: '2026-11-16', project: 'NBSNDIMIS', pm: 'Đỗ Đức Long', actor: 'Đỗ Đức Long',
      at: '2026-12-04T09:15:00', action: 'APPROVE', days: [...days('2026-11-17', 2, 0, 8), ...days('2026-11-19', 1, 0, 4)],
    },
    {
      id: 'lc-12', empId: 'NV00234', weekFrom: '2026-11-23', project: 'S.2026.KH05.001', pm: '—', actor: CURRENT_HR,
      at: '2026-12-04T10:30:00', action: 'STAFF_LOG', days: days('2026-11-26', 2, 0, 8),
      note: 'Nhân viên staffing: bổ sung giờ ở Staffing Timesheet sau khi đã khoá công, không cần duyệt',
    },
    {
      id: 'lc-8', empId: 'V01088', weekFrom: '2026-11-16', project: 'IMIS-2026', pm: 'PHẠM TIẾN ĐẠT', actor: 'PHẠM TIẾN ĐẠT',
      at: '2026-12-04T16:20:00', action: 'APPROVE', days: days('2026-11-16', 1, 0, 8),
    },
  ],
  payrollLocked: { '2026-10': true },
  congChot: {
    'V00623|2026-11': 16, 'V00914|2026-11': 21, 'V00497|2026-11': 20, 'V00188|2026-11': 18,
    'V00311|2026-11': 20, 'V00245|2026-10': 19, 'V00245|2026-11': 21, 'V01088|2026-11': 20, 'NV00101|2026-11': 18, 'NV00234|2026-11': 19,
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
/** Người đang khoá công của tháng: id → số tại lúc khoá (null = không lưu số, lấy số tính được). */
export const locksOf = (s: State, month: string, allIds: string[]): Record<string, LockedNumbers | null> =>
  s.locks?.[month] ?? (s.closings[month] ? Object.fromEntries(allIds.map((id) => [id, null])) : {});

export interface LockTarget { id: string; code: string; n: LockedNumbers }
/** Khoá công những người được chọn, giữ số tại lúc khoá. */
export const lockPeople = (month: string, list: LockTarget[], allIds: string[]) =>
  set((s) => {
    const at = new Date().toISOString();
    const locks = { ...locksOf(s, month, allIds), ...Object.fromEntries(list.map((x) => [x.id, x.n])) };
    return {
      ...s,
      locks: { ...s.locks, [month]: locks },
      closings: { ...s.closings, [month]: { closedAt: at, closedBy: CURRENT_HR, locked: Object.keys(locks).length, total: allIds.length } },
    };
  });

/** Nhân viên mẫu có cả ở lưới Timesheet V3 (mã nhân viên → id). */
const GRID_ID: Record<string, string> = { V01088: 'u7', NV00101: 'u1', NV00234: 'u20' };
/** Công chênh của tháng `month` đã trả vào lương tháng sau = công tháng sau của người đó đã khoá. */
export const isPaidNext = (s: State, empId: string, month: string) => {
  const next = addMonths(month, 1), locks = s.locks?.[next], c = s.closings[next];
  return locks && GRID_ID[empId] ? GRID_ID[empId] in locks : !!c && (c.locked ?? 0) === (c.total ?? 0);
};

/** Mở khoá những người được chọn: khoản phát sinh chưa trả của họ gộp lại vào bảng công, khoản đã trả giữ. Không còn ai khoá ⇒ tháng chưa chốt. */
export const unlockPeople = (month: string, list: LockTarget[], allIds: string[]) =>
  set((s) => {
    const ids = new Set(list.map((x) => x.id));
    const codes = new Set(list.map((x) => x.code));
    const locks = Object.fromEntries(Object.entries(locksOf(s, month, allIds)).filter(([id]) => !ids.has(id)));
    const left = Object.keys(locks).length;
    const old = s.closings[month];
    return {
      ...s,
      locks: { ...s.locks, [month]: locks },
      closings: { ...s.closings, [month]: left && old ? { ...old, locked: left, total: allIds.length } : undefined },
      changes: s.changes.filter((c) => monthOf(c.days[0]?.date ?? '') !== month || isPaidNext(s, c.empId, month) || (left > 0 && !codes.has(c.empId))),
    };
  });

export const addLateChange = (c: Omit<LateChange, 'id' | 'at'>) =>
  set((s) => ({ ...s, changes: [...s.changes, { ...c, id: `lc-${Date.now()}`, at: new Date().toISOString() }] }));

export const resetClosingDemo = () => set(() => seed());

// ---------- tổng hợp báo cáo ----------
export type ProcStatus = 'wait' | 'paid';
export const STATUS_LABEL: Record<ProcStatus, string> = {
  wait: 'Chờ trả',
  paid: 'Đã trả',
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
  phepChot: number; // ngày phép có lương đã duyệt trước khi khoá công (đã nằm trong congChot)
  phepNext: number; // ngày phép duyệt (+) / huỷ (−) sau khi khoá công ⇒ tính lương tháng sau; đã nằm trong cong
  onsiteNext: number; // ngày onsite chuyển sang kỳ sau (mẫu); người có trong Báo cáo Onsite thì màn lấy số bên đó
  onsiteChot: number; // ngày onsite đã chốt (mẫu); người có trong Báo cáo Onsite thì màn lấy số đang chốt bên đó — không cộng vào công
  congRaw: number;
  cong: number; // sau khi chặn trần công chuẩn
  capped: boolean;
  status: ProcStatus;
}

/** Dữ liệu mẫu [ngày phép có lương đã chốt, ngày onsite đã chốt, ngày onsite chuyển kỳ sau], key `${empId}|${month}`. */
const LEAVE_ONSITE: Record<string, [number, number, number?]> = {
  'V00188|2026-11': [2, 0], 'V00311|2026-11': [1, 0], 'V00497|2026-11': [0.5, 12, 2], 'V00623|2026-11': [0, 3], 'V00914|2026-11': [1, 0], 'V00245|2026-10': [1.5, 4],
};
/** Các khoản phát sinh sau khoá của một tháng công. */
export const buildReport = (s: State, month: string): LateSummary[] => {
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
    const status: ProcStatus = isPaidNext(s, empId, month) ? 'paid' : 'wait';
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
      phepChot: LEAVE_ONSITE[procKey(empId, month)]?.[0] ?? 0,
      onsiteChot: LEAVE_ONSITE[procKey(empId, month)]?.[1] ?? 0,
      phepNext: r2(list.filter((c) => c.action === 'LEAVE_APPROVE' || c.action === 'LEAVE_CANCEL').reduce((a, c) => a + changeCong(c), 0)),
      onsiteNext: LEAVE_ONSITE[procKey(empId, month)]?.[2] ?? 0,
      congRaw,
      cong,
      capped: cong !== congRaw,
      status,
    };
  });
};
