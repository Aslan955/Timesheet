/**
 * overtime — logic Overtime.
 *  - Đơn OT giờ / OT gói: TO-BE theo CR-20261207-001 (D-01…D-39); chỗ nào giữ như code đang chạy thì ghi "giữ".
 *  - OT Staffing: vẫn AS-IS theo code iMIS đang chạy (đọc 07/12/2026), chưa rà.
 *
 * Nguồn code:
 *  - Chia giờ theo khung: Host/Helpers/OvertimeCalculationHelper.cs
 *  - Đơn OT giờ: HourlyOverTimeRequest/HourlyOverTimeRequestCruService.cs, HourlyOverTime/HourlyOverTimeCruService.cs (kiểm trùng)
 *  - Đơn OT gói: PackageOverTimes/PackageOverTimeService.cs, PackageOverTimeVisibility.cs
 *  - OT Staffing: HourlyOverTimeStaffings/HourlyOverTimeStaffingService.cs
 *  - Danh sách + "Chờ tôi duyệt": TotalRequests/TotalRequestsService.cs (GetHourlyBaseQuery, BuildHourlyCounts…)
 *  - Tiền OT trong lương: SalaryManagement/SalaryService.cs (GetApprovedHourlyOTsAsync, GetApprovedPackageOTsAsync)
 *
 * Dữ liệu (người, dự án, lương) là dữ liệu giả.
 */

// ------------------------------------------------------------------ Trạng thái (StatusOTIds)
export const ST = { REQUESTED: 1, APPROVED: 2, REJECTED: 3, DRAFT: 10 } as const;
export const ST_NAME: Record<number, string> = { 1: 'Requested', 2: 'Approved', 3: 'Rejected', 10: 'Draft' };
export const ST_CLS: Record<number, string> = {
  1: 'bg-amber-50 border-amber-300 text-amber-700',
  2: 'bg-emerald-50 border-emerald-300 text-emerald-700',
  3: 'bg-rose-50 border-rose-300 text-rose-700',
  10: 'bg-slate-100 border-slate-300 text-slate-600',
};

// ------------------------------------------------------------------ Vai trò, quyền, người dùng mẫu
export type Role = 'Admin' | 'BOD' | 'HOD' | 'HR' | 'Accountant' | 'PMO' | 'IT' | 'PQA' | 'SaleManager' | 'PM' | 'Staff';
/** Bỏ OverTime.AccApprove (D-02: không còn bước Kế toán). */
export type Perm = 'OverTime.Read' | 'OverTime.Create' | 'OverTime.Edit' | 'OverTime.Approve' | 'OverTime.HRApprove';

export interface OtUser {
  id: number;
  name: string;
  title: string;
  roles: Role[];
  perms: Perm[];
  /** Khối của người dùng (HOD: phạm vi = khối + mọi đơn vị con). */
  divisionId?: number;
  /** Phòng ban (cấp 2) — OT gói so đúng trường này với đơn vị của dự án. */
  departmentId?: number;
  /** Hồ sơ nhân sự gắn với tài khoản (để biết "đơn của tôi" ở OT Staffing). */
  employeeId?: string;
}

/** Cây đơn vị: khối (cấp 1) → phòng ban (cấp 2). */
export const ORGS: { id: number; name: string; parentId?: number }[] = [
  { id: 1, name: 'Khối A' },
  { id: 11, name: 'Khối A › Phòng A1', parentId: 1 },
  { id: 12, name: 'Khối A › Phòng A2', parentId: 1 },
  { id: 2, name: 'Khối B' },
  { id: 21, name: 'Khối B › Phòng B1', parentId: 2 },
];
export const orgName = (id?: number) => ORGS.find((o) => o.id === id)?.name ?? '—';
/** Khối + toàn bộ đơn vị con (ICategoryService.GetDivisionScopeOrganizationIds). */
export const divisionScope = (divisionId?: number): number[] =>
  divisionId ? [divisionId, ...ORGS.filter((o) => o.parentId === divisionId).map((o) => o.id)] : [];

const ALL_PERMS: Perm[] = ['OverTime.Read', 'OverTime.Create', 'OverTime.Edit', 'OverTime.Approve', 'OverTime.HRApprove'];
/** Quyền gán cho từng người mẫu là GIẢ ĐỊNH để thử — hệ thống thật gán quyền OverTime.* cho vai trò ở màn Roles. */
export const USERS: OtUser[] = [
  { id: 1, name: 'PM Một', title: 'PM dự án (người tạo đơn)', roles: ['PM'], perms: ['OverTime.Read', 'OverTime.Create', 'OverTime.Edit'], divisionId: 1, departmentId: 11, employeeId: 'E01' },
  { id: 2, name: 'PM Hai', title: 'PM dự án khối B', roles: ['PM'], perms: ['OverTime.Read', 'OverTime.Create', 'OverTime.Edit'], divisionId: 2, departmentId: 21, employeeId: 'E06' },
  { id: 3, name: 'HOD Khối A', title: 'HOD — phòng A1 của Khối A', roles: ['HOD'], perms: ['OverTime.Read', 'OverTime.Approve'], divisionId: 1, departmentId: 11 },
  { id: 4, name: 'HOD Khối B', title: 'HOD — phòng B1 của Khối B', roles: ['HOD'], perms: ['OverTime.Read', 'OverTime.Approve'], divisionId: 2, departmentId: 21 },
  { id: 5, name: 'HR Một', title: 'HR', roles: ['HR'], perms: ['OverTime.Read', 'OverTime.HRApprove'] },
  { id: 6, name: 'Kế toán Một', title: 'Kế toán (không còn bước duyệt OT)', roles: ['Accountant'], perms: ['OverTime.Read'] },
  { id: 7, name: 'PMO Một', title: 'PMO', roles: ['PMO'], perms: ['OverTime.Read'] },
  { id: 8, name: 'BOD Một', title: 'BOD', roles: ['BOD'], perms: ['OverTime.Read'] },
  { id: 9, name: 'Sale Một', title: 'Sale Manager (AM)', roles: ['SaleManager'], perms: ['OverTime.Read'] },
  { id: 10, name: 'Admin', title: 'Admin', roles: ['Admin'], perms: ALL_PERMS },
  { id: 11, name: 'Staff Một', title: 'Nhân sự staffing', roles: ['Staff'], perms: ['OverTime.Read'], employeeId: 'S01' },
  { id: 12, name: 'Staff Hai', title: 'Nhân sự staffing', roles: ['Staff'], perms: ['OverTime.Read'], employeeId: 'S02' },
  { id: 13, name: 'Nhân viên 02', title: 'Nhân sự được ghi OT (không có quyền tạo đơn)', roles: ['Staff'], perms: ['OverTime.Read'], divisionId: 1, departmentId: 11, employeeId: 'E02' },
  { id: 14, name: 'IT Một', title: 'IT', roles: ['IT'], perms: ['OverTime.Read'] },
];
export const userName = (id?: number | null) => USERS.find((u) => u.id === id)?.name ?? '';
const has = (u: OtUser, ...r: Role[]) => u.roles.some((x) => r.includes(x));
export const hasPerm = (u: OtUser, ...p: Perm[]) => p.some((x) => u.perms.includes(x));
/** Có 1 trong các quyền, hoặc là Admin. */
export const permOrAdmin = (u: OtUser, ...p: Perm[]) => hasPerm(u, ...p) || has(u, 'Admin');

// ------------------------------------------------------------------ Dự án, nhân sự
export interface OtEmployee {
  id: string;
  code: string;
  name: string;
  role: string;
  techStack: string;
  /** Thu nhập gross (VNĐ / tháng) — dùng tính đơn giá giờ OT. */
  gross: number;
  staffing?: boolean;
  /** Ngày nghỉ việc (nếu đã nghỉ). */
  resignDate?: string;
}
export const EMPLOYEES: OtEmployee[] = [
  { id: 'E01', code: 'NV001', name: 'Nhân viên 01', role: 'PM', techStack: 'Management', gross: 44_000_000 },
  { id: 'E02', code: 'NV002', name: 'Nhân viên 02', role: 'Developer', techStack: '.NET', gross: 33_000_000 },
  { id: 'E03', code: 'NV003', name: 'Nhân viên 03', role: 'Developer', techStack: 'React', gross: 26_400_000 },
  { id: 'E04', code: 'NV004', name: 'Nhân viên 04', role: 'Tester', techStack: 'Manual', gross: 22_000_000 },
  { id: 'E05', code: 'NV005', name: 'Nhân viên 05', role: 'BA', techStack: 'Business', gross: 28_600_000 },
  { id: 'E06', code: 'NV006', name: 'Nhân viên 06', role: 'PM', techStack: 'Management', gross: 39_600_000 },
  { id: 'E07', code: 'NV007', name: 'Nhân viên 07', role: 'Developer', techStack: 'Java', gross: 30_800_000 },
  { id: 'E08', code: 'NV008', name: 'Nhân viên 08 (đã nghỉ 30/11/2026)', role: 'Developer', techStack: 'PHP', gross: 24_200_000, resignDate: '2026-11-30' },
  { id: 'S01', code: 'ST001', name: 'Staff Một', role: 'Developer', techStack: 'Java', gross: 0, staffing: true },
  { id: 'S02', code: 'ST002', name: 'Staff Hai', role: 'Tester', techStack: 'Automation', gross: 0, staffing: true },
  { id: 'S03', code: 'ST003', name: 'Staff Ba (đã nghỉ 30/11/2026)', role: 'Developer', techStack: '.NET', gross: 0, staffing: true, resignDate: '2026-11-30' },
];
export const emp = (id: string) => EMPLOYEES.find((e) => e.id === id);

export type ProjectState = 'InProgress' | 'OnHold' | 'Closed';
export interface OtProject {
  id: string;
  code: string;
  name: string;
  /** Đơn vị của dự án (Project.OrganizationId) — có thể là khối hoặc phòng ban. */
  orgId: number;
  /** Khối / đơn vị thực hiện của mã (khai ở Dự án kinh doanh) — HOD đơn vị này duyệt; thiếu ⇒ theo orgId. */
  execOrgId?: number;
  state: ProjectState;
  staffing?: boolean;
  /** Thành viên dự án (ProjectTeam) — danh sách phân công của đơn lấy từ đây. */
  members: string[];
}
export const PROJECTS: OtProject[] = [
  { id: 'P1', code: 'A.26.DA.001', name: 'Dự án mẫu 001 (Phòng A1)', orgId: 11, state: 'InProgress', members: ['E01', 'E02', 'E03', 'E04'] },
  // Mã do Khối B thực hiện (dự án thuộc Phòng A2 — Khối A) ⇒ HOD Khối B duyệt, HOD Khối A chỉ xem
  { id: 'P2', code: 'A.26.DA.002', name: 'Dự án mẫu 002 (Phòng A2 · Khối B thực hiện)', orgId: 12, execOrgId: 21, state: 'InProgress', members: ['E01', 'E05', 'E03'] },
  { id: 'P3', code: 'B.26.DA.003', name: 'Dự án mẫu 003 (Phòng B1)', orgId: 21, state: 'InProgress', members: ['E06', 'E07', 'E04', 'E08'] },
  { id: 'P4', code: 'B.25.DA.004', name: 'Dự án mẫu 004 (đã đóng)', orgId: 21, state: 'Closed', members: ['E06', 'E07'] },
  { id: 'P5', code: 'A.26.ST.005', name: 'Dự án Staffing 005', orgId: 1, state: 'InProgress', staffing: true, members: ['S01', 'S02', 'S03'] },
  { id: 'P6', code: 'A.26.ST.006', name: 'Dự án Staffing 006', orgId: 1, state: 'InProgress', staffing: true, members: ['S01', 'S02'] },
];
export const project = (id: string) => PROJECTS.find((p) => p.id === id);
/** ProjectActivity.InactiveError — mã ON_HOLD / CLOSED không cho tạo, sửa, gửi duyệt. */
export const inactiveProjectError = (projectId: string): string | null => {
  const p = project(projectId);
  if (!p || p.state === 'InProgress') return null;
  return p.state === 'Closed' ? `Mã dự án ${p.code} đã đóng.` : `Mã dự án ${p.code} đang tạm dừng.`;
};

/** Ngày lễ mẫu (bảng Holidays). */
export const HOLIDAYS = ['2026-09-02', '2027-01-01'];

// ------------------------------------------------------------------ Ngày giờ
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const nowIso = () => `${todayIso()}T${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`;
export const dmy = (iso?: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
export const ym = (iso: string) => iso.slice(0, 7);
export const weekday = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`).getDay();
export const isWeekend = (iso: string) => [0, 6].includes(weekday(iso));
export const hhmm = (h?: number | null) => {
  if (h === null || h === undefined || Number.isNaN(h)) return '';
  const m = Math.round(h * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
export const parseHhmm = (s: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  return m ? Number(m[1]) + Number(m[2]) / 60 : null;
};
export const money = (n: number) => Math.round(n).toLocaleString('vi-VN');
export const num2 = (n: number) => n.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ------------------------------------------------------------------ Chia giờ OT theo khung (OvertimeCalculationHelper.CalculateOvertimeForDay)
export const BUCKETS = ['NormalDay', 'NormalNight1', 'NormalNight2', 'WeekendDay', 'WeekendNight', 'HolidayDay', 'HolidayNight'] as const;
export type Bucket = (typeof BUCKETS)[number];
export const BUCKET_LABEL: Record<Bucket, string> = {
  NormalDay: 'Ngày thường – ban ngày',
  NormalNight1: 'Ngày thường – đêm 1 (22:00–24:00)',
  NormalNight2: 'Ngày thường – đêm 2 (00:00–06:00)',
  WeekendDay: 'Cuối tuần – ban ngày',
  WeekendNight: 'Cuối tuần – ban đêm',
  HolidayDay: 'Ngày lễ – ban ngày',
  HolidayNight: 'Ngày lễ – ban đêm',
};
/** Hệ số trong SalaryService. */
export const MULTIPLIER: Record<Bucket, number> = { NormalDay: 1.5, NormalNight1: 2.0, NormalNight2: 2.1, WeekendDay: 2.0, WeekendNight: 2.7, HolidayDay: 3.0, HolidayNight: 3.9 };
export type Split = Record<Bucket, number>;
export const emptySplit = (): Split => ({ NormalDay: 0, NormalNight1: 0, NormalNight2: 0, WeekendDay: 0, WeekendNight: 0, HolidayDay: 0, HolidayNight: 0 });
export const splitTotal = (s: Split) => BUCKETS.reduce((a, b) => a + s[b], 0);

const overlap = (a1: number, a2: number, b1: number, b2: number) => Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));

export const splitOvertime = (date: string, start: number, end: number, holidays: string[] = HOLIDAYS): Split => {
  const s = emptySplit();
  const holiday = holidays.includes(date.slice(0, 10));
  const weekend = isWeekend(date);
  const add = (hours: number, night: boolean, night2: boolean) => {
    if (hours <= 0) return;
    if (holiday) s[night ? 'HolidayNight' : 'HolidayDay'] += hours;
    else if (weekend) s[night ? 'WeekendNight' : 'WeekendDay'] += hours;
    else if (night) s[night2 ? 'NormalNight2' : 'NormalNight1'] += hours;
    else s.NormalDay += hours;
  };
  // 1. Đêm 00:00–06:00
  if (start < 6) add(Math.min(end, 6) - start, true, true);
  // 2. Ngày 06:00–22:00
  if (end > 6 && start < 22) {
    const from = Math.max(start, 6);
    const to = Math.min(end, 22);
    if (holiday || weekend) {
      // Cuối tuần / lễ: trừ nghỉ trưa 12:00–13:30
      add(to - from - overlap(from, to, 12, 13.5), false, false);
    } else {
      // Ngày thường: chỉ tính trước 08:00 và sau 17:30
      if (from < 8) s.NormalDay += Math.min(to, 8) - from;
      if (to > 17.5) s.NormalDay += to - Math.max(from, 17.5);
    }
  }
  // 3. Đêm 22:00–24:00
  if (end > 22) add(Math.min(end, 24) - Math.max(start, 22), true, false);
  return s;
};

// ------------------------------------------------------------------ Đơn
interface ApprovalFields {
  /** Cấp HOD: Draft / Requested / Approved / Rejected. */
  statusId: number;
  /** Cấp HR: null (chưa tới lượt) / Approved / Rejected. */
  hrStatusId: number | null;
  requestDate: string | null;
  approveBy: number | null;
  approveDate: string | null;
  /** D-21: HR / Admin duyệt thay cấp HOD. */
  approveOnBehalf: boolean;
  hrApproveBy: number | null;
  hrApproveDate: string | null;
  /** D-18, D-20: người từ chối / huỷ duyệt gần nhất và cấp thực hiện. */
  rejectBy: number | null;
  rejectLevel: 'HOD' | 'HR' | 'Huỷ duyệt' | null;
}
export interface HourlyRow {
  employeeId: string;
  date: string;
  start: number;
  end: number;
  /** D-01: số giờ hiện trên form = số giờ được tính OT sau khi chia khung (bằng số lưu xuống). */
  hours: number;
  split: Split;
}
export interface HourlyRequest extends ApprovalFields {
  kind: 'Hourly';
  id: string;
  code: string;
  projectId: string;
  description: string;
  note: string;
  files: string[];
  creatorId: number;
  creationTime: string;
  rows: HourlyRow[];
}
export interface PackageRequest extends ApprovalFields {
  kind: 'Package';
  id: string;
  code: string;
  projectId: string;
  description: string;
  note: string;
  files: string[];
  creatorId: number;
  creationTime: string;
  startDate: string;
  endDate: string;
  packageAmount: number | null;
  assignments: { employeeId: string; amount: number | null }[];
}
export type OtRequest = HourlyRequest | PackageRequest;

export const STAFFING_TYPES: Record<number, string> = {
  1: 'OT hours (Monday to Friday after 6:00 PM)',
  2: 'OT hours (Saturday, Sunday)',
  3: 'Total OT hours (Holidays)',
};
export interface StaffingRow {
  date: string;
  start: number | null;
  end: number | null;
  hours: number;
  typeId: number;
}
export interface StaffingRequest {
  id: string;
  code: string;
  projectId: string;
  employeeId: string;
  description: string;
  note: string;
  statusId: number;
  requestDate: string | null;
  approveBy: number | null;
  approveDate: string | null;
  isLock: boolean;
  creatorId: number;
  creationTime: string;
  rows: StaffingRow[];
}

// ------------------------------------------------------------------ Kỳ lương
/** PayrollLandingPeriod: HR duyệt ngày A, OT ngày D ⇒ kỳ của A nếu D < đầu tháng sau A, ngược lại kỳ của D. */
export const landingPeriod = (otDate: string, hrApproveDate: string): string => (ym(otDate) <= ym(hrApproveDate) ? ym(hrApproveDate) : ym(otDate));

/** Các ngày phát sinh của đơn (OT giờ: ngày từng dòng; OT gói: ngày bắt đầu gói). */
export const requestDates = (r: OtRequest): string[] => (r.kind === 'Hourly' ? r.rows.map((x) => x.date) : [r.startDate]);

/** Tạo / sửa / xoá: chặn theo tháng PHÁT SINH của đơn. */
export const inLockedPeriod = (r: OtRequest, locked: string[]) => requestDates(r).some((d) => locked.includes(ym(d)));

/** Duyệt / từ chối / gửi lại: chặn theo kỳ mà đơn rơi vào khi gom lương. */
export const approvalInLockedPeriod = (r: OtRequest, locked: string[], useNowWhenNotHrApproved: boolean): boolean => {
  const approveDate = r.hrStatusId === ST.APPROVED && r.hrApproveDate ? r.hrApproveDate : useNowWhenNotHrApproved ? todayIso() : null;
  if (!approveDate) return false;
  return requestDates(r).some((d) => locked.includes(landingPeriod(d, approveDate)));
};
export const MSG_LOCKED = 'Kỳ lương đã bị khoá. Cần mở khoá trước khi thay đổi dữ liệu.';
export const MSG_NO_PERM = 'Bạn không có quyền thực hiện thao tác này';

// ------------------------------------------------------------------ Phạm vi xem / duyệt (to-be)
/** Đơn vị thực hiện của mã: khai riêng ⇒ đơn vị đó; không khai ⇒ đơn vị của dự án. */
export const execOrgOf = (p?: OtProject) => p?.execOrgId ?? p?.orgId ?? -1;
/** D-11 + khối thực hiện: HOD DUYỆT đơn (OT giờ + OT gói) của mã có đơn vị thực hiện thuộc khối mình + đơn vị con. */
export const hodInScope = (u: OtUser, projectId: string) => has(u, 'HOD') && divisionScope(u.divisionId).includes(execOrgOf(project(projectId)));
/** HOD khối sở hữu dự án (mã đã giao khối khác thực hiện): chỉ XEM đơn. */
export const hodViewOnly = (u: OtUser, projectId: string) =>
  has(u, 'HOD') && !hodInScope(u, projectId) && divisionScope(u.divisionId).includes(project(projectId)?.orgId ?? -1);
/** Nhân sự có tên trong đơn. */
export const requestEmployees = (r: OtRequest): string[] => (r.kind === 'Hourly' ? [...new Set(r.rows.map((x) => x.employeeId))] : r.assignments.map((a) => a.employeeId));
/** D-23: nhân sự có tên trong đơn (đơn đã gửi duyệt). */
export const isNamedIn = (u: OtUser, r: OtRequest) => !!u.employeeId && r.statusId !== ST.DRAFT && requestEmployees(r).includes(u.employeeId);
export const isRejected = (r: OtRequest) => r.statusId === ST.REJECTED || r.hrStatusId === ST.REJECTED;
/** D-10: đơn sửa / xoá / gửi lại được khi là nháp hoặc đang bị từ chối. */
export const isEditable = (r: OtRequest) => r.statusId === ST.DRAFT || isRejected(r);
/** Đơn đang chờ duyệt hoặc đã duyệt (tính vào kiểm trùng, trần OT, cảnh báo gói + giờ). */
export const isLive = (r: OtRequest) => !isEditable(r);

/** Danh sách: người tạo · nhân sự có tên (D-23) · HOD theo khối (D-11) · HR, Admin · PMO, IT chỉ xem (D-22). Nháp chỉ người tạo thấy (D-29). */
export const canSeeRequest = (u: OtUser, r: OtRequest) =>
  r.creatorId === u.id || (r.statusId !== ST.DRAFT && (isNamedIn(u, r) || hodInScope(u, r.projectId) || hodViewOnly(u, r.projectId) || has(u, 'HR', 'Admin', 'PMO', 'IT')));
/** "Y/c của tôi": đơn mình tạo + đơn có tên mình (D-23). */
export const isMine = (u: OtUser, r: OtRequest) => r.creatorId === u.id || isNamedIn(u, r);

/** Bước mà người dùng đang bấm được trên lưới / chân popup. D-12: người tạo không duyệt đơn của mình ở bất kỳ cấp nào. */
export type Step = 'owner' | 'hod' | 'hodBehalf' | 'hr' | null;
export const stepFor = (u: OtUser, r: OtRequest): Step => {
  if (u.id === r.creatorId) return hasPerm(u, 'OverTime.Edit') && isEditable(r) ? 'owner' : null;
  if (r.statusId === ST.REQUESTED) {
    if (hodInScope(u, r.projectId) && hasPerm(u, 'OverTime.Approve')) return 'hod';
    // D-21: HR / Admin duyệt thay cấp HOD
    if (permOrAdmin(u, 'OverTime.HRApprove')) return 'hodBehalf';
    return null;
  }
  if (r.statusId === ST.APPROVED && r.hrStatusId === null && permOrAdmin(u, 'OverTime.HRApprove')) return 'hr';
  return null;
};
/** "Cần phê duyệt": chỉ đếm đơn đang chờ đúng cấp của mình (HR / Admin không đếm đơn chờ HOD dù duyệt thay được); PMO, IT luôn 0 (D-22). */
export const isPendingFor = (u: OtUser, r: OtRequest) => {
  const step = stepFor(u, r);
  return step === 'hod' || step === 'hr';
};
/** D-20, D-38: nút "Huỷ duyệt" — HR (quyền HR duyệt OT) hoặc Admin, đơn HR đã duyệt. Kỳ lương đã khoá thì service chặn. */
export const canCancelApproval = (u: OtUser, r: OtRequest) => r.hrStatusId === ST.APPROVED && permOrAdmin(u, 'OverTime.HRApprove');

// ------------------------------------------------------------------ Kiểm trùng OT giờ (giữ luật: chỉ so với đơn OT giờ đang chờ duyệt / đã duyệt — D-04)
export const hourlyConflicts = (requestId: string, rows: HourlyRow[], all: OtRequest[]): string[] => {
  const errors: string[] = [];
  const seen = new Set<string>();
  all.forEach((o) => {
    if (o.kind !== 'Hourly' || o.id === requestId || !isLive(o)) return;
    o.rows.forEach((c) => {
      const hit = rows.some((a) => a.employeeId === c.employeeId && a.date === c.date && a.start < c.end && c.start < a.end);
      if (!hit || seen.has(c.employeeId)) return;
      seen.add(c.employeeId);
      errors.push(`Nhân sự ${emp(c.employeeId)?.name} đã có lịch OT dự án [${project(o.projectId)?.name}] từ ${hhmm(c.start)} đến ${hhmm(c.end)} ngày ${dmy(c.date).replace(/\//g, '-')}.`);
    });
  });
  return errors;
};
/** D-17: một người nhiều dòng trong cùng đơn — các dòng cùng ngày không được chồng giờ. */
export const overlapInsideRequest = (rows: HourlyRow[]): string | null => {
  for (let i = 0; i < rows.length; i++)
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i];
      const b = rows[j];
      if (a.employeeId === b.employeeId && a.date === b.date && a.start < b.end && b.start < a.end) return `Các dòng OT của ${emp(a.employeeId)?.name} ngày ${dmy(a.date)} bị trùng giờ.`;
    }
  return null;
};
/** D-16: không ghi OT sau ngày nghỉ việc. */
export const resignError = (employeeId: string, lastDate: string): string | null => {
  const e = emp(employeeId);
  return e?.resignDate && lastDate > e.resignDate ? `Nhân sự ${e.code} đã nghỉ việc từ ${dmy(e.resignDate)}, không ghi OT sau ngày nghỉ việc.` : null;
};

// ------------------------------------------------------------------ Cảnh báo (không chặn)
/** D-15, D-37: trần 40 giờ / tháng, 200 giờ / năm mỗi người — cộng đơn chờ duyệt + đã duyệt + đơn đang xem. */
export const CAP_MONTH = 40;
export const CAP_YEAR = 200;
export const capWarnings = (requestId: string, rows: Pick<HourlyRow, 'employeeId' | 'date' | 'split'>[], all: OtRequest[]): string[] => {
  const others = all.flatMap((o) => (o.kind === 'Hourly' && o.id !== requestId && isLive(o) ? o.rows : []));
  const pool = [...others, ...rows];
  const out: string[] = [];
  const sum = (employeeId: string, prefix: string) => pool.filter((x) => x.employeeId === employeeId && x.date.startsWith(prefix)).reduce((a, x) => a + splitTotal(x.split), 0);
  [...new Set(rows.map((r) => r.employeeId))].forEach((id) => {
    const mine = rows.filter((r) => r.employeeId === id && r.date);
    [...new Set(mine.map((r) => ym(r.date)))].sort().forEach((m) => {
      const t = sum(id, m);
      if (t > CAP_MONTH) out.push(`${emp(id)?.name}: tổng OT tháng ${m.slice(5)}/${m.slice(0, 4)} là ${num2(t)} giờ, vượt ${CAP_MONTH} giờ / tháng.`);
    });
    [...new Set(mine.map((r) => r.date.slice(0, 4)))].sort().forEach((y) => {
      const t = sum(id, y);
      if (t > CAP_YEAR) out.push(`${emp(id)?.name}: tổng OT năm ${y} là ${num2(t)} giờ, vượt ${CAP_YEAR} giờ / năm.`);
    });
  });
  return out;
};
/** D-34: cùng người, cùng dự án vừa có OT gói vừa có OT giờ trong khoảng của gói — cảnh báo cho HOD và HR khi duyệt. */
export const mixWarnings = (r: OtRequest, all: OtRequest[]): string[] => {
  const out: string[] = [];
  all.forEach((o) => {
    if (o.id === r.id || o.projectId !== r.projectId || o.kind === r.kind || !isLive(o)) return;
    const pkg = (r.kind === 'Package' ? r : o) as PackageRequest;
    const hourly = (r.kind === 'Hourly' ? r : o) as HourlyRequest;
    const ids = pkg.assignments.map((a) => a.employeeId);
    [...new Set(hourly.rows.filter((x) => ids.includes(x.employeeId) && x.date >= pkg.startDate && x.date <= pkg.endDate).map((x) => x.employeeId))].forEach((id) =>
      out.push(
        r.kind === 'Hourly'
          ? `${emp(id)?.name} đã có OT gói ${pkg.code} (${dmy(pkg.startDate)} - ${dmy(pkg.endDate)}) cùng dự án.`
          : `${emp(id)?.name} đã có OT giờ ${hourly.code} cùng dự án trong khoảng của gói.`,
      ),
    );
  });
  return out;
};
/** D-19: cột "OT Date / Duration" của đơn OT giờ. */
export const hourlyDateText = (r: HourlyRequest): string => {
  if (!r.rows.length) return '';
  if (r.rows.length === 1) return `${dmy(r.rows[0].date)} (${hhmm(r.rows[0].start)} - ${hhmm(r.rows[0].end)})`;
  const dates = r.rows.map((x) => x.date).sort();
  const total = r.rows.reduce((a, x) => a + x.hours, 0);
  const range = dates[0] === dates[dates.length - 1] ? dmy(dates[0]) : `${dmy(dates[0])} - ${dmy(dates[dates.length - 1])}`;
  return `${range} (${r.rows.length} dòng, ${num2(total)} giờ)`;
};

// ------------------------------------------------------------------ OT Staffing
/** IsStaffingOtPrivilegedUser: Sale Manager, HR, Admin, PMO, Kế toán, BOD, IT, PQA. */
export const staffingPrivileged = (u: OtUser) => has(u, 'SaleManager', 'HR', 'Admin', 'PMO', 'Accountant', 'BOD', 'IT', 'PQA');
/** CanChooseEmployee: Admin, IT. */
export const staffingCanChooseEmployee = (u: OtUser) => has(u, 'Admin', 'IT');
/** CanApprove TRÊN MÀN (HourlyOverTimeStaffingComponent / popup): chỉ Sale Manager, HR, Admin — hẹp hơn service. */
export const staffingUiCanApprove = (u: OtUser) => has(u, 'SaleManager', 'HR', 'Admin');
export const staffingCanSee = (u: OtUser, r: StaffingRequest) => staffingPrivileged(u) || (!!u.employeeId && u.employeeId === r.employeeId);
/** Nút Edit trên lưới (CanEdit). */
export const staffingCanEdit = (u: OtUser, r: StaffingRequest) =>
  !r.isLock && [ST.DRAFT, ST.REJECTED, ST.REQUESTED].includes(r.statusId as 1) && (staffingUiCanApprove(u) || (!!u.employeeId && u.employeeId === r.employeeId));
/** Nút Delete trên lưới (CanDelete). */
export const staffingCanDelete = (u: OtUser, r: StaffingRequest) =>
  (r.statusId === ST.REJECTED || r.statusId === ST.REQUESTED) && (r.creatorId === u.id || staffingUiCanApprove(u));
export const staffingTotalHours = (r: StaffingRequest) => r.rows.reduce((a, x) => a + x.hours, 0);

/** ValidateInput + ValidateRowTimes + ValidateDuplicateOtAsync + kiểm nghỉ việc + kiểm dự án. Trả lỗi đầu tiên hoặc null. */
export const validateStaffing = (
  input: { id: string; projectId: string; employeeId: string; rows: StaffingRow[] },
  all: StaffingRequest[],
): string | null => {
  if (!input.projectId) return 'Project is required.';
  if (!input.employeeId) return 'Employee is required.';
  if (!input.rows.length) return 'At least one OT date is required.';
  for (const r of input.rows) {
    if (!r.date) return 'OT date is required for all rows.';
    if (!STAFFING_TYPES[r.typeId]) return 'OT type is required for all rows.';
    if (!(r.hours > 0)) return 'Hours must be greater than 0.';
  }
  for (const r of input.rows) {
    if (r.start === null || r.end === null) continue;
    if (r.start < 0 || r.start > 24 || r.end < 0 || r.end > 24) return 'Start time and end time must be between 0 and 24.';
    if (r.start >= r.end) return `Start time must be less than end time (${dmy(r.date)}).`;
  }
  const dates = input.rows.map((r) => r.date);
  const dup = dates.filter((d, i) => dates.indexOf(d) !== i);
  if (dup.length) return `Duplicate OT date in the same request: ${[...new Set(dup)].map(dmy).join(', ')}`;
  const conflicts: string[] = [];
  all.forEach((o) => {
    if (o.id === input.id || o.employeeId !== input.employeeId || o.projectId !== input.projectId || o.statusId === ST.REJECTED) return;
    o.rows.forEach((x) => dates.includes(x.date) && conflicts.push(`${dmy(x.date)} (request ${o.code})`));
  });
  if (conflicts.length) return `OT already registered for this project and employee on: ${conflicts.join('; ')}`;
  const e = emp(input.employeeId);
  if (!e?.staffing) return 'Selected employee is not a staffing user.';
  const latest = [...dates].sort().pop()!;
  if (e.resignDate && latest > e.resignDate) return `Nhân sự ${e.code} đã nghỉ việc từ ${dmy(e.resignDate)}, không ghi OT sau ngày nghỉ việc.`;
  const p = project(input.projectId);
  if (!p?.staffing) return 'Selected project is not a staffing project.';
  return inactiveProjectError(input.projectId);
};

// ------------------------------------------------------------------ OT vào lương (SalaryService)
/** Số ngày Thứ 2–6 của tháng (không trừ ngày lễ). */
export const weekdaysInMonth = (period: string) => {
  const [y, m] = period.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  let n = 0;
  for (let d = 1; d <= days; d++) if (![0, 6].includes(new Date(y, m - 1, d).getDay())) n++;
  return n;
};

/** Đơn HR đã duyệt rơi vào kỳ: (a) HR duyệt trong kỳ và ngày OT không muộn hơn kỳ, hoặc (b) HR duyệt trước kỳ, ngày OT trong kỳ. */
const landsIn = (period: string, hrStatusId: number | null, hrApproveDate: string | null, otDate: string) =>
  hrStatusId === ST.APPROVED && !!hrApproveDate && landingPeriod(otDate, hrApproveDate) === period;

export interface PayLine {
  employeeId: string;
  requestCode: string;
  date: string;
  split: Split;
  workDays: number;
  hourRate: number;
  pay: number;
}
export interface PayrollOt {
  employeeId: string;
  hours: number;
  overtimePay: number;
  overtimePayPackage: number;
  lines: PayLine[];
  packages: { requestCode: string; amount: number }[];
}
export const payrollOt = (period: string, all: OtRequest[]): PayrollOt[] => {
  const map = new Map<string, PayrollOt>();
  const get = (id: string) => {
    if (!map.has(id)) map.set(id, { employeeId: id, hours: 0, overtimePay: 0, overtimePayPackage: 0, lines: [], packages: [] });
    return map.get(id)!;
  };
  all.forEach((r) => {
    if (r.kind === 'Hourly') {
      r.rows.forEach((row) => {
        if (!landsIn(period, r.hrStatusId, r.hrApproveDate, row.date)) return;
        const e = emp(row.employeeId);
        if (!e) return;
        // Đơn giá giờ = gross / số ngày Thứ 2–6 của THÁNG CÓ NGÀY OT / 8
        const workDays = weekdaysInMonth(ym(row.date));
        const hourRate = e.gross / workDays / 8;
        const pay = BUCKETS.reduce((a, b) => a + row.split[b] * hourRate * MULTIPLIER[b], 0);
        const p = get(row.employeeId);
        p.hours += splitTotal(row.split);
        p.overtimePay += pay;
        p.lines.push({ employeeId: row.employeeId, requestCode: r.code, date: row.date, split: row.split, workDays, hourRate, pay });
      });
    } else if (landsIn(period, r.hrStatusId, r.hrApproveDate, r.startDate)) {
      r.assignments.forEach((a) => {
        const p = get(a.employeeId);
        p.overtimePayPackage += a.amount ?? 0;
        p.packages.push({ requestCode: r.code, amount: a.amount ?? 0 });
      });
    }
  });
  // Làm tròn ở bước cuối (RoundMoney)
  return [...map.values()].map((p) => ({ ...p, overtimePay: Math.round(p.overtimePay) })).sort((a, b) => a.employeeId.localeCompare(b.employeeId));
};

// ------------------------------------------------------------------ Dữ liệu mẫu
const row = (employeeId: string, date: string, start: number, end: number): HourlyRow => {
  const split = splitOvertime(date, start, end);
  return { employeeId, date, start, end, hours: splitTotal(split), split };
};
export const BLANK_APPROVAL: ApprovalFields = { statusId: ST.DRAFT, hrStatusId: null, requestDate: null, approveBy: null, approveDate: null, approveOnBehalf: false, hrApproveBy: null, hrApproveDate: null, rejectBy: null, rejectLevel: null };
const blank = BLANK_APPROVAL;

export const SEED_REQUESTS: OtRequest[] = [
  {
    ...blank, kind: 'Hourly', id: 'H1', code: 'HOT_20261020_0001', projectId: 'P1', description: 'Triển khai bản phát hành tháng 10', note: '', files: ['ke-hoach-ot.xlsx'], creatorId: 1, creationTime: '2026-10-20T09:10',
    rows: [row('E02', '2026-10-24', 8, 17.5), row('E03', '2026-10-22', 18, 23)],
    statusId: ST.APPROVED, requestDate: '2026-10-20T09:10', approveBy: 3, approveDate: '2026-10-21T10:00', hrStatusId: ST.APPROVED, hrApproveBy: 5, hrApproveDate: '2026-11-03T14:20',
  },
  {
    ...blank, kind: 'Hourly', id: 'H2', code: 'HOT_20261125_0001', projectId: 'P1', description: 'Xử lý lỗi sau go-live', note: '', files: ['bien-ban.pdf'], creatorId: 1, creationTime: '2026-11-25T16:00',
    rows: [row('E02', '2026-11-26', 17.5, 22), row('E04', '2026-11-28', 9, 16)],
    statusId: ST.APPROVED, requestDate: '2026-11-25T16:00', approveBy: 3, approveDate: '2026-11-26T08:30',
  },
  {
    ...blank, kind: 'Hourly', id: 'H3', code: 'HOT_20261203_0001', projectId: 'P2', description: 'Chạy thử nghiệm ngoài giờ', note: '', files: ['plan.docx'], creatorId: 1, creationTime: '2026-12-03T11:00',
    rows: [row('E05', '2026-12-05', 8, 12), row('E03', '2026-12-04', 22, 24)],
    statusId: ST.REQUESTED, requestDate: '2026-12-03T11:00',
  },
  {
    ...blank, kind: 'Hourly', id: 'H4', code: 'HOT_20261204_0001', projectId: 'P3', description: 'Hỗ trợ khách hàng nghiệm thu', note: 'Thiếu biên bản xác nhận của khách hàng', files: ['email-kh.msg'], creatorId: 2, creationTime: '2026-12-04T09:00',
    rows: [row('E07', '2026-12-03', 18, 21)],
    statusId: ST.REJECTED, requestDate: '2026-12-04T09:00', approveBy: 4, approveDate: '2026-12-04T15:00', rejectBy: 4, rejectLevel: 'HOD',
  },
  {
    ...blank, kind: 'Hourly', id: 'H5', code: 'HOT_20261206_0001', projectId: 'P3', description: 'Nháp — chuẩn bị dữ liệu chuyển đổi', note: '', files: ['draft.xlsx'], creatorId: 2, creationTime: '2026-12-06T10:00',
    rows: [row('E06', '2026-12-08', 5, 8)],
  },
  {
    // Cùng H3 đẩy Nhân viên 05 vượt 40 giờ trong tháng 12/2026 (D-15)
    ...blank, kind: 'Hourly', id: 'H6', code: 'HOT_20261205_0001', projectId: 'P2', description: 'Chuyển đổi dữ liệu cuối tuần', note: '', files: ['ke-hoach-chuyen-doi.xlsx'], creatorId: 1, creationTime: '2026-12-05T09:30',
    rows: [row('E05', '2026-12-12', 6, 22), row('E05', '2026-12-13', 6, 22), row('E05', '2026-12-19', 8, 17.5)],
    statusId: ST.REQUESTED, requestDate: '2026-12-05T09:30',
  },
  {
    ...blank, kind: 'Package', id: 'K1', code: 'POT_20261110_0001', projectId: 'P1', description: 'Gói OT hoàn thiện module báo cáo', note: '', files: ['de-xuat-goi.pdf'], creatorId: 1, creationTime: '2026-11-10T08:00',
    startDate: '2026-11-15', endDate: '2026-11-30', packageAmount: 9_000_000, assignments: [{ employeeId: 'E02', amount: 5_000_000 }, { employeeId: 'E03', amount: 4_000_000 }],
    statusId: ST.APPROVED, requestDate: '2026-11-10T08:00', approveBy: 3, approveDate: '2026-11-11T09:00', hrStatusId: ST.APPROVED, hrApproveBy: 5, hrApproveDate: '2026-12-01T10:00',
  },
  {
    ...blank, kind: 'Package', id: 'K2', code: 'POT_20261202_0001', projectId: 'P2', description: 'Gói OT chuyển đổi dữ liệu', note: '', files: ['ke-hoach.xlsx'], creatorId: 1, creationTime: '2026-12-02T13:00',
    startDate: '2026-12-10', endDate: '2026-12-20', packageAmount: 6_000_000, assignments: [{ employeeId: 'E05', amount: 6_000_000 }],
    statusId: ST.REQUESTED, requestDate: '2026-12-02T13:00',
  },
];

export const SEED_STAFFING: StaffingRequest[] = [
  { id: 'S-1', code: 'HOTS_202611_0001', projectId: 'P5', employeeId: 'S01', description: 'OT theo yêu cầu khách hàng', note: '', statusId: ST.APPROVED, requestDate: '2026-11-20T09:00', approveBy: 9, approveDate: '2026-11-21T10:00', isLock: true, creatorId: 11, creationTime: '2026-11-20T09:00', rows: [{ date: '2026-11-18', start: 18, end: 21, hours: 3, typeId: 1 }, { date: '2026-11-21', start: 9, end: 17, hours: 8, typeId: 2 }] },
  { id: 'S-2', code: 'HOTS_202612_0001', projectId: 'P5', employeeId: 'S01', description: 'Hỗ trợ release', note: '', statusId: ST.REQUESTED, requestDate: '2026-12-03T17:30', approveBy: null, approveDate: null, isLock: false, creatorId: 11, creationTime: '2026-12-03T17:30', rows: [{ date: '2026-12-02', start: 18, end: 20.5, hours: 2.5, typeId: 1 }] },
  { id: 'S-3', code: 'HOTS_202612_0002', projectId: 'P6', employeeId: 'S02', description: 'Kiểm thử hồi quy', note: '', statusId: ST.REQUESTED, requestDate: '2026-12-04T08:15', approveBy: null, approveDate: null, isLock: false, creatorId: 12, creationTime: '2026-12-04T08:15', rows: [{ date: '2026-12-05', start: null, end: null, hours: 6, typeId: 2 }] },
  { id: 'S-4', code: 'HOTS_202612_0003', projectId: 'P6', employeeId: 'S02', description: 'Nháp', note: '', statusId: ST.DRAFT, requestDate: null, approveBy: null, approveDate: null, isLock: false, creatorId: 12, creationTime: '2026-12-06T08:15', rows: [{ date: '2026-12-06', start: 9, end: 12, hours: 3, typeId: 2 }] },
];

/** Kỳ lương đã khoá (SalaryApproval.IsLocked) — dữ liệu mẫu. */
export const SEED_LOCKED = ['2026-10'];

// ------------------------------------------------------------------ Sinh mã
export const nextCode = (prefix: string, dateKey: string, existing: string[]) => {
  const p = `${prefix}_${dateKey}_`;
  const max = existing.filter((c) => c.startsWith(p)).reduce((m, c) => Math.max(m, Number(c.slice(p.length)) || 0), 0);
  return `${p}${String(max + 1).padStart(4, '0')}`;
};
