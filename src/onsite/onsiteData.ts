/**
 * Dữ liệu + hàm nghiệp vụ onsite dùng chung cho 3 màn — luồng đơn theo code iMIS, cách tính tiền theo đề xuất mới:
 *  - Quản lý Đơn từ › Đơn công tác  (TotalRequests/OnsiteRequestComponent.razor + TotalRequestsService)
 *  - PayRoll › Báo cáo Onsite        — ĐỀ XUẤT: HCNS chốt dòng / Chốt kỳ tháng (không phụ thuộc duyệt kỳ lương); đơn HOD duyệt sau mốc chốt kỳ ⇒ bổ sung tháng sau
 *  - PayRoll › Payroll               — ĐỀ XUẤT: đọc số đã chốt tại thời điểm tính, không tự tính / gắn đơn
 *  Mức hỗ trợ theo Phụ lục 03 (Hà Nội: < 30km 100.000 đ, ≥ 30km 180.000 đ / ngày công).
 * Tên người / dự án đều là dữ liệu giả lập.
 */

// ───────────────────────── Kiểu dữ liệu ─────────────────────────
export type HodSt = 'DRAFT' | 'REQUESTED' | 'APPROVED_PM' | 'APPROVED' | 'REJECTED_PM' | 'REJECTED';
export type PmoSt = null | 'APPROVED' | 'REJECTED';
export type RoleKey = 'emp' | 'pm' | 'hod' | 'hod2' | 'pmo' | 'hr' | 'admin';
export type SiteZone = 'HN_LT30' | 'HN_GE30' | 'OUT_HN';
export type Contract = 'Thử việc' | 'Chính thức' | 'Thực tập' | 'Cộng tác viên';

export interface TimeSlot { date: string; start: string; end: string; hours: number; coef: number }
/** Một dòng lịch trình = một ngày onsite: địa điểm + khoảng cách riêng từng ngày ⇒ một đơn đi được nhiều địa điểm. */
export interface Slot extends TimeSlot {
  address: string;
  /** Phụ lục 03: khoảng cách từ trụ sở của ngày đó quyết định mức hỗ trợ. */
  zone: SiteZone;
  /** Đơn tạo trước bản mới chưa khai khoảng cách: tạm tính < 30km, HCNS bổ sung ở Báo cáo Onsite › chi tiết dòng (D-63, D-64). */
  zoneMissing?: boolean;
}
export interface LogItem { at: string; by: string; action: string; detail: string }
/** Rà soát đơn cũ khi migrate: PAY = trả bù (vào bổ sung kỳ đầu tiên chưa chốt kỳ, tính từ lúc quyết định), SKIP = bỏ qua. */
export interface LegacyReview { group: 2 | 3; note: string; decision?: 'PAY' | 'SKIP'; decidedAt?: string; decidedBy?: string }
export interface OnsiteRec {
  id: string; code: string; projectId: string; employeeId: string;
  hodStatus: HodSt; hodApprovedAt?: string; hodApprovedBy?: string;
  status: PmoSt; approvedAt?: string; approveBy?: string;
  createdAt: string; createdBy: string; creatorId: string;
  isLocked: boolean;
  /** Đã chốt ở Báo cáo Onsite (kỳ chốt OC-yyyy-mm) — thay cho việc gắn SalaryApprovalId khi duyệt lương. */
  closingId?: string;
  /** Bỏ chốt để sửa ⇒ giữ kỳ gốc: duyệt lại lúc nào cũng chỉ chốt lại vào kỳ này (thay số cũ). */
  heldClosingId?: string;
  /** Đơn cũ từ chuyển dữ liệu chưa được trả (nhóm ② gắn kỳ lương nhưng đối soát lệch / ③ đã duyệt chưa gắn kỳ lương) — HCNS rà soát. */
  legacy?: LegacyReview;
  regType: 0 | 1 | 2; description: string; hodId: string; attachment?: string;
  note?: string; slots: Slot[]; history: LogItem[];
}
/** Bản ghi lương đã lưu khi duyệt kỳ (Salary): chỉ giữ các cột onsite, chép từ kỳ chốt onsite. */
export interface SalarySnap { employeeId: string; unitsLT30: number; unitsGE30: number; carryAmount: number; units: number; allowance: number }
export interface Period {
  id: string; year: number; month: number;
  /** SalaryApproval.StatusId: chưa duyệt / PAY_APPROVED / từ chối */
  status: 'REQUESTED' | 'APPROVED' | 'REJECTED';
  approvedAt?: string; locked: boolean;
  /** Bảng lương đã lưu lúc duyệt kỳ — null khi chưa duyệt (màn Payroll tính thử trực tiếp). */
  saved?: SalarySnap[];
}

// ───────────────────────── Danh mục giả lập ─────────────────────────
export const USERS: Record<RoleKey, { id: string; name: string; label: string }> = {
  emp: { id: 'u-emp', name: 'Nguyễn Văn Bình', label: 'Nhân viên thường' },
  pm: { id: 'u-pm', name: 'Trần Minh Quân', label: 'PM (A.26.014 / S.26.007)' },
  hod: { id: 'u-hod', name: 'Phạm Thu Hà', label: 'HOD Khối Delivery 1' },
  hod2: { id: 'u-hod2', name: 'Ngô Đức Mạnh', label: 'HOD Khối Delivery 2' },
  pmo: { id: 'u-pmo', name: 'Lê Hoàng Long', label: 'PMO' },
  hr: { id: 'u-hr', name: 'Đỗ Mai Anh', label: 'HR' },
  admin: { id: 'u-admin', name: 'Administrator', label: 'Admin' },
};
export const HODS = [
  { id: 'u-hod', name: 'Phạm Thu Hà', org: 'Khối Delivery 1' },
  { id: 'u-hod2', name: 'Ngô Đức Mạnh', org: 'Khối Delivery 2' },
];
export const PROJECTS = [
  { id: 'P1', code: 'A.26.014.NHA', name: 'Triển khai Core Banking – Ngân hàng A', pmId: 'u-pm', pmName: 'Trần Minh Quân', org: 'Khối Delivery 1', active: true, members: ['E1', 'E2', 'E5'] },
  // Mã sản xuất của dự án Khối Delivery 1 do Khối Delivery 2 thực hiện ⇒ HOD Delivery 2 duyệt, HOD Delivery 1 chỉ xem
  { id: 'P2', code: 'S.26.007.DLB', name: 'Hệ thống vận hành lưới điện B', pmId: 'u-pm', pmName: 'Trần Minh Quân', org: 'Khối Delivery 1', execOrg: 'Khối Delivery 2', active: true, members: ['E1', 'E3', 'E5', 'E6'] },
  { id: 'P3', code: 'X.26.003.CDV', name: 'Cổng dịch vụ công Bộ C', pmId: 'u-pm2', pmName: 'Vũ Đức Thành', org: 'Khối Delivery 2', active: true, members: ['E4', 'E2'] },
  { id: 'P5', code: 'X.26.009.TCE', name: 'Tư vấn chuyển đổi số Tập đoàn E', pmId: 'u-hod', pmName: 'Phạm Thu Hà', org: 'Khối Delivery 2', active: true, members: ['E4', 'E2'] },
  // Mã sản xuất của dự án Khối Delivery 2 do Khối Delivery 1 thực hiện ⇒ HOD Delivery 1 duyệt
  { id: 'P6', code: 'X.26.012.QLH.2', name: 'Quản lý hồ sơ Bộ C — mã sản xuất', pmId: 'u-pm', pmName: 'Trần Minh Quân', org: 'Khối Delivery 2', execOrg: 'Khối Delivery 1', active: true, members: ['E2', 'E5'] },
  { id: 'P4', code: 'H.25.011.ADD', name: 'Nâng cấp hạ tầng D (đã đóng mã)', pmId: 'u-pm2', pmName: 'Vũ Đức Thành', org: 'Khối Delivery 2', active: false, members: ['E4'] },
];
export const EMPLOYEES = [
  { id: 'E1', code: 'V01021', name: 'Nguyễn Văn Bình', dept: 'Khối Delivery 1', contract: 'Chính thức' as Contract, userId: 'u-emp' as string | undefined },
  { id: 'E2', code: 'V01088', name: 'Hoàng Thị Lan', dept: 'Khối Delivery 1', contract: 'Chính thức' as Contract },
  { id: 'E3', code: 'V01102', name: 'Đặng Quốc Việt', dept: 'Khối Delivery 1', contract: 'Thử việc' as Contract },
  { id: 'E4', code: 'V01135', name: 'Bùi Thanh Tùng', dept: 'Khối Delivery 2', contract: 'Chính thức' as Contract },
  { id: 'E5', code: 'V01177', name: 'Phan Ngọc Mai', dept: 'Khối Delivery 1', contract: 'Chính thức' as Contract },
  { id: 'E6', code: 'V01203', name: 'Lý Minh Khoa', dept: 'Khối Delivery 1', contract: 'Thực tập' as Contract },
];
/** Ngày của đơn chưa khai khoảng cách (tạm tính < 30km). */
export const missingZoneDays = (recs: OnsiteRec[]) => recs.flatMap((r) => r.slots.filter((s) => s.zoneMissing).map((s) => ({ rec: r, date: s.date })));
/** Đơn nghỉ phép (mô phỏng LeaveRequest). Chỉ đơn APPROVED trừ giờ onsite; REQUESTED chỉ cảnh báo; REJECTED bỏ qua (D-47). */
export type LeaveSt = 'REQUESTED' | 'APPROVED' | 'REJECTED';
export interface LeaveRec {
  id: string; code: string; employeeId: string; start: string; end: string; totalHours: number; label: string;
  status: LeaveSt; createdAt: string; approvedAt?: string; approvedBy?: string; note?: string;
}
export const INIT_LEAVES: LeaveRec[] = [
  { id: 'LV1', code: 'LR_20261116_0001', employeeId: 'E2', start: '2026-11-20T08:00', end: '2026-11-20T17:30', totalHours: 8, label: 'Nghỉ phép năm', status: 'APPROVED', createdAt: '2026-11-16T09:00', approvedAt: '2026-11-17T10:00', approvedBy: 'Phạm Thu Hà' },
  { id: 'LV2', code: 'LR_20261012_0001', employeeId: 'E3', start: '2026-10-14T13:30', end: '2026-10-14T17:30', totalHours: 4, label: 'Nghỉ phép năm (chiều)', status: 'APPROVED', createdAt: '2026-10-12T08:00', approvedAt: '2026-10-13T09:00', approvedBy: 'Phạm Thu Hà' },
  // Demo truy thu: chốt dòng Lan (hoặc Chốt kỳ 11) rồi duyệt LV4 ⇒ ngày 10/11 đã trả 100.000 đ bị truy thu
  { id: 'LV4', code: 'LR_20261125_0002', employeeId: 'E2', start: '2026-11-10T13:30', end: '2026-11-10T17:30', totalHours: 4, label: 'Nghỉ phép năm (chiều)', status: 'REQUESTED', createdAt: '2026-11-25T16:00',
    note: 'Log muộn trùng ngày onsite 10/11 (đơn ONS_20261106_0001)' },
  { id: 'LV5', code: 'LR_20261106_0003', employeeId: 'E1', start: '2026-10-08T08:00', end: '2026-10-08T17:30', totalHours: 8, label: 'Nghỉ phép năm', status: 'REQUESTED', createdAt: '2026-11-06T10:00',
    note: 'Log muộn sau khi đã chốt kỳ onsite 10/2026 (04/11 17:00) — duyệt ⇒ truy thu vào kỳ 11' },
  { id: 'LV6', code: 'LR_20261006_0001', employeeId: 'E4', start: '2026-09-23T08:00', end: '2026-09-23T17:30', totalHours: 8, label: 'Nghỉ phép năm', status: 'REQUESTED', createdAt: '2026-10-06T09:00',
    note: 'Log sau khi lương 09 đã duyệt (05/10) — code hiện chặn duyệt / từ chối, tự từ chối khi khoá kỳ lương 09 ⇒ không phát sinh truy thu' },
];
/** Kho đơn phép của phiên — OnsiteContext cập nhật khi duyệt / từ chối; các hàm tính đọc qua leavesNow(). */
let leaveStore: LeaveRec[] = INIT_LEAVES;
export const setLeaveStore = (l: LeaveRec[]) => { leaveStore = l; };
export const leavesNow = () => leaveStore;
export const approvedLeaves = () => leaveStore.filter((l) => l.status === 'APPROVED');
const onDate = (l: LeaveRec, date: string) => l.start.slice(0, 10) <= date && date <= l.end.slice(0, 10);
/** Phép đã duyệt của NV trùng ngày — số giờ trừ khi tính ngày công. */
export const approvedLeavesOn = (eid: string, date: string) => approvedLeaves().filter((l) => l.employeeId === eid && onDate(l, date));
/** Phép chờ duyệt trùng ngày — chỉ cảnh báo, chưa trừ. */
export const pendingLeavesOn = (eid: string, date: string) => leaveStore.filter((l) => l.status === 'REQUESTED' && l.employeeId === eid && onDate(l, date));
const leaveHoursOf = (ls: LeaveRec[], date: string) => ls.reduce((s, l) => s + leaveHoursOnDate(l.start, l.end, l.totalHours, date), 0);

// ───────────────────────── Hàm nghiệp vụ ─────────────────────────
// Khai báo function (hoisted) vì INIT_RECORDS bên dưới gọi calcHours lúc nạp module.
export function toMin(t: string) { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); }
/** OnsiteCRUComponent.CalculateRowHours: trừ nghỉ trưa 12:00–13:30, làm tròn 0.1; hệ số = giờ/8 (tối đa 1). */
export function calcHours(start: string, end: string) {
  const s = toMin(start), e = toMin(end), L1 = 12 * 60, L2 = 13 * 60 + 30;
  let raw = 0;
  if (!start || !end || e <= s) raw = 0;
  else if (e <= L2 && s >= L1) raw = 0;
  else if (s < L1 && e > L2) raw = (e - s) / 60 - 1.5;
  else if (s < L1 && e > L1) raw = (L1 - s) / 60;
  else if (s < L2 && e > L2) raw = (e - L2) / 60;
  else raw = (e - s) / 60;
  const hours = Math.round(Math.max(0, raw) * 10) / 10;
  return { hours, coef: hours < 8 ? Math.round((hours / 8) * 100) / 100 : 1 };
}
/** SalaryService.GetLeaveHoursOnDate */
export function leaveHoursOnDate(start: string, end: string, total: number, date: string) {
  const sd = start.slice(0, 10), ed = end.slice(0, 10);
  if (date < sd || date > ed) return 0;
  if (sd === ed) return total > 0 ? total : 8;
  if (date > sd && date < ed) return 8;
  if (date === sd) return toMin(start.slice(11, 16)) >= 12 * 60 ? 4 : 8;
  if (date === ed) return toMin(end.slice(11, 16)) <= 13 * 60 ? 4 : 8;
  return 8;
}
export const overlap = (a: Slot, b: Slot) => a.date === b.date && toMin(a.start) < toMin(b.end) && toMin(b.start) < toMin(a.end);

export const fmtD = (d?: string) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
export const fmtDT = (d?: string) => (d ? `${fmtD(d)} ${d.slice(11, 16)}` : '');
export const nowIso = () => { const d = new Date(); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
export const startDate = (r: OnsiteRec) => r.slots.map((s) => s.date).sort()[0];
export const endDate = (r: OnsiteRec) => r.slots.map((s) => s.date).sort().slice(-1)[0];
/** Onsite.Month = tháng của ngày bắt đầu (OnsiteService.CreateAsync). */
export const monthOf = (r: OnsiteRec) => Number(startDate(r).slice(5, 7));
export const proj = (id: string) => PROJECTS.find((p) => p.id === id)!;
/** Khối thực hiện của mã dự án (khai riêng ở Dự án kinh doanh); không khai ⇒ khối sở hữu dự án. */
export const execOrgOf = (p: { org: string; execOrg?: string }) => p.execOrg || p.org;
export const isHodRole = (r: RoleKey) => r === 'hod' || r === 'hod2';
export const hodOrgOf = (userId: string) => HODS.find((h) => h.id === userId)?.org;
/** HOD được DUYỆT / TỪ CHỐI đơn: khối của HOD = khối thực hiện của mã dự án. */
export const hodApproves = (role: RoleKey, userId: string, projectId: string) => isHodRole(role) && execOrgOf(proj(projectId)) === hodOrgOf(userId);
/** HOD khối gốc của dự án (mã đã giao khối khác thực hiện): chỉ XEM đơn. */
export const hodViewsOnly = (role: RoleKey, userId: string, projectId: string) =>
  isHodRole(role) && !hodApproves(role, userId, projectId) && proj(projectId).org === hodOrgOf(userId);
/** HOD duyệt đơn của mã = HOD khối thực hiện. */
export const execHodOf = (projectId: string) => HODS.find((h) => h.org === execOrgOf(proj(projectId)));
export const emp = (id: string) => EMPLOYEES.find((e) => e.id === id)!;
export const dow = (d: string) => ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][new Date(d + 'T00:00').getDay()];
export const money = (n: number) => Math.round(n).toLocaleString('vi-VN');
export const periodName = (p: { month: number; year: number }) => `${String(p.month).padStart(2, '0')}/${p.year}`;
export const log = (at: string, by: string, action: string, detail: string): LogItem => ({ at, by, action, detail });

/** HodStatusName (TotalRequestsService): APPROVED_PM hiển thị "Requested", REJECTED_PM hiển thị "Rejected". */
export const HOD_LABEL: Record<HodSt, string> = { DRAFT: 'Draft', REQUESTED: 'Requested', APPROVED_PM: 'Requested', APPROVED: 'Approved', REJECTED_PM: 'Rejected', REJECTED: 'Rejected' };

const full = (d: string, s = '08:00', e = '17:30'): TimeSlot => ({ date: d, start: s, end: e, ...calcHours(s, e) });
/** Dữ liệu mẫu khai địa điểm / khoảng cách chung cho đơn; dòng nào khai riêng thì ghi đè. */
type SeedRec = Omit<OnsiteRec, 'slots'> & { address: string; zone: SiteZone; slots: (TimeSlot | Slot)[] };
const SOC_SON = { address: 'Trung tâm dữ liệu dự phòng Ngân hàng A, Sóc Sơn, Hà Nội', zone: 'HN_GE30' as SiteZone };

// ───────────────────────── Dữ liệu mẫu ─────────────────────────
export const INIT_PERIODS: Period[] = [
  { id: 'SA-2026-09', year: 2026, month: 9, status: 'APPROVED', approvedAt: '2026-10-05T10:00', locked: true,
    saved: [{ employeeId: 'E4', unitsLT30: 5, unitsGE30: 0, carryAmount: 0, units: 5, allowance: 500_000 }] },
  { id: 'SA-2026-10', year: 2026, month: 10, status: 'APPROVED', approvedAt: '2026-11-05T09:30', locked: false,
    saved: [{ employeeId: 'E1', unitsLT30: 5, unitsGE30: 0, carryAmount: 0, units: 5, allowance: 500_000 }] },
  { id: 'SA-2026-11', year: 2026, month: 11, status: 'REQUESTED', locked: false },
];

const SEED_RECORDS: SeedRec[] = [
  {
    id: 'r1', code: 'ONS_20261001_0001', projectId: 'P1', employeeId: 'E1', hodStatus: 'APPROVED', hodApprovedAt: '2026-10-02T09:12', hodApprovedBy: 'Phạm Thu Hà',
    status: 'APPROVED', approvedAt: '2026-10-02T09:12', approveBy: 'Phạm Thu Hà', createdAt: '2026-10-01T08:40', createdBy: 'Trần Minh Quân', creatorId: 'u-pm',
    isLocked: false, closingId: 'OC-2026-10', address: 'Hội sở Ngân hàng A, Hà Nội', zone: 'HN_LT30', regType: 1, description: 'UAT phân hệ tiền gửi', hodId: 'u-hod',
    slots: ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09'].map((d) => full(d)),
    history: [log('2026-10-01T08:40', 'Trần Minh Quân', 'Gửi yêu cầu', 'Tạo đơn và gửi yêu cầu (chờ HOD duyệt)'), log('2026-10-02T09:12', 'Phạm Thu Hà', 'Duyệt', 'Đã được phê duyệt cấp 2 (HOD/Admin)'), log('2026-11-04T17:00', 'Đỗ Mai Anh', 'Chốt onsite', 'Chốt ở Báo cáo Onsite tháng 10/2026')],
  },
  {
    id: 'r2', code: 'ONS_20261012_0001', projectId: 'P2', employeeId: 'E3', hodStatus: 'APPROVED', hodApprovedAt: '2026-11-08T14:20', hodApprovedBy: 'Phạm Thu Hà',
    status: 'APPROVED', approvedAt: '2026-11-08T14:20', approveBy: 'Phạm Thu Hà', createdAt: '2026-10-12T10:05', createdBy: 'Trần Minh Quân', creatorId: 'u-pm',
    isLocked: false, address: 'Trung tâm điều độ B, Sóc Sơn, Hà Nội', zone: 'HN_GE30', regType: 0, description: 'Khảo sát hiện trạng trạm biến áp', hodId: 'u-hod',
    slots: [full('2026-10-13'), full('2026-10-14'), full('2026-10-15')],
    history: [log('2026-10-12T10:05', 'Trần Minh Quân', 'Gửi yêu cầu', 'Tạo đơn và gửi yêu cầu (chờ HOD duyệt)'), log('2026-11-08T14:20', 'Phạm Thu Hà', 'Duyệt', 'HOD duyệt muộn — sau khi đã chốt onsite tháng 10/2026 (04/11)')],
  },
  {
    id: 'r3', code: 'ONS_20261028_0001', projectId: 'P1', employeeId: 'E1', hodStatus: 'APPROVED', hodApprovedAt: '2026-10-30T16:45', hodApprovedBy: 'Lê Hoàng Long',
    status: 'APPROVED', approvedAt: '2026-10-30T16:45', approveBy: 'Lê Hoàng Long', createdAt: '2026-10-28T09:00', createdBy: 'Trần Minh Quân', creatorId: 'u-pm',
    isLocked: false, address: 'Hội sở Ngân hàng A, Hà Nội', zone: 'HN_LT30', regType: 1, description: 'Go-live phân hệ cho vay (hội sở + trung tâm dữ liệu dự phòng)', hodId: 'u-hod',
    slots: [full('2026-11-02', '08:30', '17:30'), full('2026-11-03'), full('2026-11-04'), { ...full('2026-11-05'), ...SOC_SON }, { ...full('2026-11-06'), ...SOC_SON }],
    history: [log('2026-10-28T09:00', 'Trần Minh Quân', 'Gửi yêu cầu', 'Tạo đơn và gửi yêu cầu (chờ HOD duyệt)'), log('2026-10-30T16:45', 'Lê Hoàng Long', 'Duyệt', 'Đã được phê duyệt cấp 2 (HOD/Admin) bởi PMO')],
  },
  {
    id: 'r4', code: 'ONS_20261116_0001', projectId: 'P1', employeeId: 'E2', hodStatus: 'REQUESTED', status: null, createdAt: '2026-11-16T11:20', createdBy: 'Trần Minh Quân', creatorId: 'u-pm',
    isLocked: false, address: 'Chi nhánh Ngân hàng A, Đà Nẵng', zone: 'OUT_HN', regType: 0, description: 'Đào tạo người dùng cuối (dữ liệu cũ: Requested chờ PM)', hodId: 'u-hod', attachment: 'ke-hoach-dao-tao.pdf',
    slots: [full('2026-11-18'), full('2026-11-19'), full('2026-11-20'), full('2026-11-23', '08:00', '12:00')],
    history: [log('2026-11-16T11:20', 'Trần Minh Quân', 'Gửi yêu cầu', 'Dữ liệu cũ — tạo theo luồng trước, chờ PM duyệt')],
  },
  {
    id: 'r5', code: 'ONS_20261113_0001', projectId: 'P3', employeeId: 'E4', hodStatus: 'APPROVED_PM', status: null, createdAt: '2026-11-13T08:15', createdBy: 'Vũ Đức Thành', creatorId: 'u-pm2',
    isLocked: false, address: 'Trụ sở Bộ C, Hà Nội', zone: 'HN_LT30', regType: 0, description: 'Hỗ trợ vận hành cổng', hodId: 'u-hod2',
    slots: [full('2026-11-23'), full('2026-11-24')],
    history: [log('2026-11-13T08:15', 'Vũ Đức Thành', 'Gửi yêu cầu', 'Tạo đơn và gửi yêu cầu (chờ HOD duyệt)')],
  },
  {
    id: 'r6', code: 'ONS_20261105_0002', projectId: 'P2', employeeId: 'E5', hodStatus: 'REJECTED', status: 'REJECTED', approvedAt: '2026-11-06T09:00', approveBy: 'Phạm Thu Hà', hodApprovedAt: '2026-11-06T09:00', hodApprovedBy: 'Phạm Thu Hà',
    createdAt: '2026-11-05T13:30', createdBy: 'Trần Minh Quân', creatorId: 'u-pm', isLocked: false, address: 'Trung tâm điều độ B, Sóc Sơn, Hà Nội', zone: 'HN_GE30', regType: 0, description: 'Cài đặt máy chủ', hodId: 'u-hod',
    note: 'Lịch đã có đội hạ tầng phụ trách, không cần đi.', slots: [full('2026-11-10'), full('2026-11-11')],
    history: [log('2026-11-05T13:30', 'Trần Minh Quân', 'Gửi yêu cầu', 'Tạo đơn và gửi yêu cầu (chờ HOD duyệt)'), log('2026-11-06T09:00', 'Phạm Thu Hà', 'Từ chối', 'Đã bị từ chối cấp 2 (HOD/Admin) bởi Phạm Thu Hà, lý do: Lịch đã có đội hạ tầng phụ trách, không cần đi.')],
  },
  {
    id: 'r7', code: 'ONS_20261117_0001', projectId: 'P2', employeeId: 'E1', hodStatus: 'DRAFT', status: null, createdAt: '2026-11-17T08:05', createdBy: 'Trần Minh Quân', creatorId: 'u-pm',
    isLocked: false, address: 'Trung tâm điều độ B, Sóc Sơn, Hà Nội', zone: 'HN_GE30', regType: 0, description: 'Nghiệm thu giai đoạn 1', hodId: 'u-hod',
    slots: [full('2026-11-25'), full('2026-11-26')], history: [log('2026-11-17T08:05', 'Trần Minh Quân', 'Lưu nháp', 'Tạo bản nháp')],
  },
  {
    id: 'r8', code: 'ONS_20260918_0001', projectId: 'P3', employeeId: 'E4', hodStatus: 'APPROVED', hodApprovedAt: '2026-09-19T10:00', hodApprovedBy: 'Ngô Đức Mạnh',
    status: 'APPROVED', approvedAt: '2026-09-19T10:00', approveBy: 'Ngô Đức Mạnh', createdAt: '2026-09-18T09:00', createdBy: 'Vũ Đức Thành', creatorId: 'u-pm2',
    isLocked: false, closingId: 'OC-2026-09', address: 'Trụ sở Bộ C, Hà Nội', zone: 'HN_LT30', regType: 1, description: 'Triển khai đợt 1', hodId: 'u-hod2',
    slots: ['2026-09-21', '2026-09-22', '2026-09-23', '2026-09-24', '2026-09-25'].map((d) => full(d)),
    history: [log('2026-09-18T09:00', 'Vũ Đức Thành', 'Gửi yêu cầu', 'Tạo đơn và gửi yêu cầu'), log('2026-09-19T10:00', 'Ngô Đức Mạnh', 'Duyệt', 'Đã được phê duyệt cấp 2 (HOD/Admin)'), log('2026-10-04T16:00', 'Đỗ Mai Anh', 'Chốt onsite', 'Chốt ở Báo cáo Onsite tháng 09/2026')],
  },
  // ── Đơn cũ từ chuyển dữ liệu (chưa được trả) — chờ HCNS rà soát ở Báo cáo Onsite ──
  {
    id: 'L1', code: 'ONS_20260915_0003', projectId: 'P1', employeeId: 'E5', hodStatus: 'APPROVED', hodApprovedAt: '2026-09-20T10:00', hodApprovedBy: 'Phạm Thu Hà',
    status: 'APPROVED', approvedAt: '2026-09-20T10:00', approveBy: 'Phạm Thu Hà', createdAt: '2026-09-15T09:00', createdBy: 'Trần Minh Quân', creatorId: 'u-pm',
    isLocked: false, address: 'Hội sở Ngân hàng A, Hà Nội', zone: 'HN_LT30', regType: 0, description: 'Hỗ trợ đối soát (dữ liệu cũ)', hodId: 'u-hod',
    legacy: { group: 3, note: 'Đã duyệt 20/09 nhưng không gắn kỳ lương (kỳ lương 09 từng bị từ chối rồi duyệt lại) — chưa trả' },
    slots: ['2026-09-16', '2026-09-17'].map((d) => full(d)),
    history: [log('2026-09-15T09:00', 'Trần Minh Quân', 'Gửi yêu cầu', 'Tạo đơn và gửi yêu cầu'), log('2026-09-20T10:00', 'Phạm Thu Hà', 'Duyệt', 'Đã được phê duyệt cấp 2 (HOD/Admin)')],
  },
  {
    id: 'L2', code: 'ONS_20260928_0001', projectId: 'P1', employeeId: 'E1', hodStatus: 'APPROVED', hodApprovedAt: '2026-10-03T09:00', hodApprovedBy: 'Phạm Thu Hà',
    status: 'APPROVED', approvedAt: '2026-10-03T09:00', approveBy: 'Phạm Thu Hà', createdAt: '2026-09-28T09:00', createdBy: 'Trần Minh Quân', creatorId: 'u-pm',
    isLocked: false, address: 'Hội sở Ngân hàng A, Hà Nội', zone: 'HN_LT30', regType: 0, description: 'Trực go-live (dữ liệu cũ)', hodId: 'u-hod',
    legacy: { group: 2, note: 'Gắn kỳ lương 09/2026 nhưng bảng lương đã thu thập trước lúc HOD duyệt (03/10) ⇒ không có trong Tiền onsite — đối soát lệch' },
    slots: ['2026-09-29', '2026-09-30'].map((d) => full(d)),
    history: [log('2026-09-28T09:00', 'Trần Minh Quân', 'Gửi yêu cầu', 'Tạo đơn và gửi yêu cầu'), log('2026-10-03T09:00', 'Phạm Thu Hà', 'Duyệt', 'Đã được phê duyệt cấp 2 (HOD/Admin)')],
  },
  {
    id: 'r9', code: 'ONS_20261102_0001', projectId: 'P1', employeeId: 'E5', hodStatus: 'APPROVED', hodApprovedAt: '2026-11-02T15:00', hodApprovedBy: 'Phạm Thu Hà',
    status: 'APPROVED', approvedAt: '2026-11-02T15:00', approveBy: 'Phạm Thu Hà', createdAt: '2026-11-02T08:00', createdBy: 'Trần Minh Quân', creatorId: 'u-pm',
    isLocked: true, address: 'Hội sở Ngân hàng A, Hà Nội', zone: 'HN_LT30', regType: 0, description: 'Hỗ trợ kick-off với khách hàng (nửa ngày)', hodId: 'u-hod',
    slots: [full('2026-11-03', '08:00', '12:00')],
    history: [log('2026-11-02T08:00', 'Trần Minh Quân', 'Gửi yêu cầu', 'Tạo đơn và gửi yêu cầu'), log('2026-11-02T15:00', 'Phạm Thu Hà', 'Duyệt', 'Đã được phê duyệt cấp 2 (HOD/Admin)'), log('2026-11-10T09:00', 'Lê Hoàng Long', 'Khoá', 'Khoá bản ghi (màn /Onsite)')],
  },
  {
    id: 'r10', code: 'ONS_20261112_0001', projectId: 'P2', employeeId: 'E3', hodStatus: 'APPROVED', hodApprovedAt: '2026-11-12T11:00', hodApprovedBy: 'Phạm Thu Hà',
    status: 'APPROVED', approvedAt: '2026-11-12T11:00', approveBy: 'Phạm Thu Hà', createdAt: '2026-11-12T08:30', createdBy: 'Trần Minh Quân', creatorId: 'u-pm',
    isLocked: false, address: 'Trung tâm điều độ B, Sóc Sơn, Hà Nội', zone: 'HN_GE30', regType: 0, description: 'Trực chuyển đổi hệ thống (thứ 7)', hodId: 'u-hod',
    slots: [full('2026-11-14')],
    history: [log('2026-11-12T08:30', 'Trần Minh Quân', 'Gửi yêu cầu', 'Tạo đơn và gửi yêu cầu'), log('2026-11-12T11:00', 'Phạm Thu Hà', 'Duyệt', 'Đã được phê duyệt cấp 2 (HOD/Admin)')],
  },
  {
    id: 'r11', code: 'ONS_20261113_0002', projectId: 'P1', employeeId: 'E5', hodStatus: 'APPROVED', hodApprovedAt: '2026-11-14T10:10', hodApprovedBy: 'Phạm Thu Hà',
    status: 'APPROVED', approvedAt: '2026-11-14T10:10', approveBy: 'Phạm Thu Hà', createdAt: '2026-11-13T16:00', createdBy: 'Trần Minh Quân', creatorId: 'u-pm',
    isLocked: false, address: 'Hội sở Ngân hàng A, Hà Nội', zone: 'HN_LT30', regType: 0, description: 'Hỗ trợ đối soát cuối ngày (6 giờ)', hodId: 'u-hod',
    // Đơn tạo trước bản mới: chưa khai khoảng cách (D-08) — tạm tính < 30km
    slots: [{ ...full('2026-11-16', '09:00', '16:30'), address: 'Hội sở Ngân hàng A, Hà Nội', zone: 'HN_LT30', zoneMissing: true }],
    history: [log('2026-11-13T16:00', 'Trần Minh Quân', 'Gửi yêu cầu', 'Tạo đơn và gửi yêu cầu'), log('2026-11-14T10:10', 'Phạm Thu Hà', 'Duyệt', 'Đã được phê duyệt cấp 2 (HOD/Admin)')],
  },
  {
    id: 'r12', code: 'ONS_20261026_0001', projectId: 'P1', employeeId: 'E2', hodStatus: 'REJECTED', status: 'REJECTED', hodApprovedAt: '2026-11-10T08:30', hodApprovedBy: 'Phạm Thu Hà',
    approvedAt: '2026-11-10T08:30', approveBy: 'Phạm Thu Hà', createdAt: '2026-10-26T09:00', createdBy: 'Trần Minh Quân', creatorId: 'u-pm',
    isLocked: false, address: 'Hội sở Ngân hàng A, Hà Nội', zone: 'HN_LT30', regType: 0, description: 'Hỗ trợ chạy song song', hodId: 'u-hod',
    note: 'Khách hàng huỷ lịch, nhân sự làm việc từ xa.', slots: [full('2026-10-27'), full('2026-10-28')],
    history: [log('2026-10-26T09:00', 'Trần Minh Quân', 'Gửi yêu cầu', 'Tạo đơn và gửi yêu cầu'), log('2026-11-06T09:00', 'Phạm Thu Hà', 'Duyệt', 'Đã được phê duyệt cấp 2 (HOD/Admin)'), log('2026-11-10T08:30', 'Phạm Thu Hà', 'Từ chối', 'Đã bị từ chối cấp 2 (HOD/Admin) bởi Phạm Thu Hà, lý do: Khách hàng huỷ lịch, nhân sự làm việc từ xa.')],
  },
  {
    id: 'r13', code: 'ONS_20261106_0001', projectId: 'P1', employeeId: 'E2', hodStatus: 'APPROVED', hodApprovedAt: '2026-11-07T09:40', hodApprovedBy: 'Phạm Thu Hà',
    status: 'APPROVED', approvedAt: '2026-11-07T09:40', approveBy: 'Phạm Thu Hà', createdAt: '2026-11-06T14:00', createdBy: 'Trần Minh Quân', creatorId: 'u-pm',
    isLocked: false, address: 'Hội sở Ngân hàng A, Hà Nội', zone: 'HN_LT30', regType: 0, description: 'Kiểm thử tích hợp', hodId: 'u-hod',
    slots: [full('2026-11-09'), full('2026-11-10')],
    history: [log('2026-11-06T14:00', 'Trần Minh Quân', 'Gửi yêu cầu', 'Tạo đơn và gửi yêu cầu'), log('2026-11-07T09:40', 'Phạm Thu Hà', 'Duyệt', 'Đã được phê duyệt cấp 2 (HOD/Admin)')],
  },
  {
    id: 'r14', code: 'ONS_20261117_0002', projectId: 'P2', employeeId: 'E5', hodStatus: 'APPROVED_PM', status: null, createdAt: '2026-11-17T09:20', createdBy: 'Trần Minh Quân', creatorId: 'u-pm',
    isLocked: false, address: 'Trung tâm điều độ B, Sóc Sơn, Hà Nội', zone: 'HN_GE30', regType: 0, description: 'Hỗ trợ nghiệm thu giai đoạn 1', hodId: 'u-hod',
    slots: [full('2026-11-24'), full('2026-11-25', '08:00', '15:00')],
    history: [log('2026-11-17T09:20', 'Trần Minh Quân', 'Gửi yêu cầu', 'Tạo đơn và gửi yêu cầu (chờ HOD duyệt)')],
  },
  {
    id: 'r15', code: 'ONS_20261110_0001', projectId: 'P2', employeeId: 'E6', hodStatus: 'APPROVED', hodApprovedAt: '2026-11-11T10:30', hodApprovedBy: 'Phạm Thu Hà',
    status: 'APPROVED', approvedAt: '2026-11-11T10:30', approveBy: 'Phạm Thu Hà', createdAt: '2026-11-10T09:00', createdBy: 'Trần Minh Quân', creatorId: 'u-pm',
    isLocked: false, address: 'Trung tâm điều độ B, Sóc Sơn, Hà Nội', zone: 'HN_GE30', regType: 0, description: 'Hỗ trợ cài đặt (thực tập sinh)', hodId: 'u-hod',
    slots: [full('2026-11-12'), full('2026-11-13')],
    history: [log('2026-11-10T09:00', 'Trần Minh Quân', 'Gửi yêu cầu', 'Tạo đơn và gửi yêu cầu (chờ HOD duyệt)'), log('2026-11-11T10:30', 'Phạm Thu Hà', 'Duyệt', 'Đã được phê duyệt cấp 2 (HOD/Admin)')],
  },
  // Khối thực hiện: đơn chờ HOD của mã S.26.007 (thực hiện: Delivery 2) — HOD Delivery 2 duyệt, HOD Delivery 1 chỉ xem
  {
    id: 'r16', code: 'ONS_20261209_0001', projectId: 'P2', employeeId: 'E3', hodStatus: 'APPROVED_PM', status: null,
    createdAt: '2026-12-09T08:30', createdBy: 'Trần Minh Quân', creatorId: 'u-pm',
    isLocked: false, address: 'Trung tâm điều độ B, Sóc Sơn, Hà Nội', zone: 'HN_GE30', regType: 0, description: 'Hỗ trợ vận hành sau nghiệm thu (khối Delivery 2 thực hiện)', hodId: 'u-hod2',
    slots: [full('2026-12-10'), full('2026-12-11')],
    history: [log('2026-12-09T08:30', 'Trần Minh Quân', 'Gửi yêu cầu', 'Tạo đơn và gửi yêu cầu'), log('2026-12-09T09:00', 'Trần Minh Quân', 'Duyệt', 'PM duyệt cấp 1 — chờ HOD khối thực hiện (Khối Delivery 2)')],
  },
  // Khối thực hiện: mã X.26.012.QLH.2 (dự án Delivery 2) do Delivery 1 thực hiện — HOD Delivery 1 duyệt
  {
    id: 'r17', code: 'ONS_20261209_0002', projectId: 'P6', employeeId: 'E5', hodStatus: 'APPROVED_PM', status: null,
    createdAt: '2026-12-09T10:00', createdBy: 'Trần Minh Quân', creatorId: 'u-pm',
    isLocked: false, address: 'Trụ sở Bộ C, Hà Nội', zone: 'HN_LT30', regType: 0, description: 'Triển khai phân hệ lưu trữ', hodId: 'u-hod',
    slots: [full('2026-12-14')],
    history: [log('2026-12-09T10:00', 'Trần Minh Quân', 'Gửi yêu cầu', 'Tạo đơn và gửi yêu cầu'), log('2026-12-09T10:10', 'Trần Minh Quân', 'Duyệt', 'PM duyệt cấp 1 — chờ HOD khối thực hiện (Khối Delivery 1)')],
  },
];
export const INIT_RECORDS: OnsiteRec[] = SEED_RECORDS.map(({ address, zone, ...r }) => ({ ...r, slots: r.slots.map((x) => ({ address, zone, ...x })) }));

// ───────────────────────── Phụ lục 03 — mức hỗ trợ onsite Hà Nội ─────────────────────────
/** Phụ lục 03 áp dụng cho ngày onsite từ 01/11/2026 (đã xác nhận). Trước đó: 100.000 đ/ngày cho mọi đơn. */
export const RULE_FROM = '2026-11';
export const OLD_RATE = 100_000;
export const RATE: Record<SiteZone, number> = { HN_LT30: 100_000, HN_GE30: 180_000, OUT_HN: 0 };
export const ZONE_LABEL: Record<SiteZone, string> = {
  HN_LT30: 'Hà Nội — cách trụ sở dưới 30km', HN_GE30: 'Hà Nội — cách trụ sở từ 30km', OUT_HN: 'Ngoài Hà Nội (không thuộc Phụ lục 03)',
};
export const ZONE_SHORT: Record<SiteZone, string> = { HN_LT30: '< 30km', HN_GE30: '≥ 30km', OUT_HN: 'Ngoài HN' };
export const ELIGIBLE_CONTRACTS: Contract[] = ['Thử việc', 'Chính thức'];
export const HCNS_MAIL = 'hcns@vtxgroup.vn';

/** Mức hỗ trợ / ngày công cho một nhân viên tại một khoảng cách trong một ngày; rate = 0 kèm lý do khi không được hưởng. */
export function rateFor(employeeId: string, zone: SiteZone, date: string): { rate: number; why?: string } {
  if (date.slice(0, 7) < RULE_FROM) return { rate: OLD_RATE, why: 'Trước ngày áp dụng Phụ lục 03 — mức cũ 100.000 đ' };
  const c = emp(employeeId).contract;
  if (!ELIGIBLE_CONTRACTS.includes(c)) return { rate: 0, why: `Hợp đồng ${c} — chỉ HĐ thử việc / chính thức được hỗ trợ` };
  if (zone === 'OUT_HN') return { rate: 0, why: 'Ngoài Hà Nội — không thuộc Phụ lục 03' };
  return { rate: RATE[zone] };
}
export const slotOf = (r: OnsiteRec, date: string) => r.slots.find((s) => s.date === date);
/** Mức của đơn trong một ngày = theo khoảng cách của dòng lịch trình ngày đó. */
export function rateOf(r: OnsiteRec, date: string): { rate: number; why?: string } {
  const s = slotOf(r, date);
  return s ? rateFor(r.employeeId, s.zone, date) : { rate: 0, why: 'Không có lịch onsite ngày này' };
}
/** Các mức của đơn gom theo (khoảng cách, mức) — grid / xem chi tiết; đơn nhiều khoảng cách có nhiều dòng. */
export function recRates(r: OnsiteRec) {
  const m = new Map<string, { zone: SiteZone; rate: number; why?: string; days: number }>();
  r.slots.forEach((s) => {
    const x = rateFor(r.employeeId, s.zone, s.date), k = `${s.zone}|${x.rate}`;
    const cur = m.get(k);
    if (cur) cur.days += 1; else m.set(k, { zone: s.zone, ...x, days: 1 });
  });
  return [...m.values()];
}
export const recAddresses = (r: OnsiteRec) => [...new Set(r.slots.map((s) => s.address))];

// ───────────────────────── Chốt onsite (Báo cáo Onsite › Approve) ─────────────────────────
/** Kỳ chốt onsite theo tháng — chốt ở Báo cáo Onsite; Payroll chỉ đọc số đã chốt. */
export interface ClosingDay {
  date: string; hours: number; leave: number; valid: number; unit: number; rate: number; amount: number; carry: boolean; recIds: string[];
  /** Khoảng cách của ngày (dòng lịch trình có mức cao nhất) — phân cột ngày công < 30km / ≥ 30km. */
  zone?: SiteZone;
  /** Lúc đóng băng số của ngày — phép duyệt sau mốc này mà làm giảm tiền ⇒ truy thu. */
  // @an-giao-dien TRƯỜNG: không hiện trên giao diện — chỉ dùng trong logic (onsiteData.ts).
  frozenAt?: string;
}
/** Truy thu (D-46): phép duyệt sau khi ngày onsite đã chốt (đóng băng) làm giảm tiền ⇒ khoản âm vào kỳ onsite đầu tiên chưa chốt kỳ.
 *  Kỳ gốc giữ nguyên số đã chốt / đã trả. */
export interface Clawback {
  key: string; employeeId: string; date: string;
  /** Kỳ đã chốt ngày onsite (đã trả) · kỳ nhận khoản truy thu */
  // @an-giao-dien TRƯỜNG: không hiện trên giao diện, không nơi nào đọc giá trị (chỉ khai báo / được ghi vào).
  sourceId: string; targetId: string;
  leaveCodes: string[]; at: string;
  hours: number; leaveBefore: number; leaveNow: number; valid: number;
  /** Số âm: ngày công / tiền bị trừ lại */
  unit: number; rate: number; amount: number; paid: number;
  zone?: SiteZone; recIds: string[]; note: string;
}
export interface ClosingLine {
  employeeId: string;
  /** Ngày công được hưởng trong tháng, phân theo khoảng cách của ngày (không theo mức tiền) */
  unitsLT30: number; unitsGE30: number;
  /** Ngày công tháng trước duyệt muộn, chốt bổ sung vào tháng này */
  carryUnits: number; carryAmount: number;
  /** Ngày onsite không được tính tiền (ngoài HN, HĐ không đủ điều kiện, chưa đủ 1 ngày công) */
  noPayDays: number;
  /** Truy thu tháng trước (số âm) — đã cộng vào units / amount. */
  clawUnits?: number; clawAmount?: number; claws?: Clawback[];
  units: number; amount: number; detail: ClosingDay[];
}
export interface OnsiteClosing {
  id: string; year: number; month: number;
  /** Lần Chốt kỳ đầu tiên — chỉ để biết tháng đã từng chốt kỳ (khoá Mở lại kỳ của tháng trước). Mốc tính kỳ là lockedAt. */
  startedAt?: string;
  /** Đã chốt kỳ: tháng khoá chốt / bỏ chốt từng dòng; "Mở lại kỳ" được đến khi tháng sau chốt kỳ. */
  locked?: boolean;
  lockedAt?: string; lockedBy?: string;
  /** Lịch sử Chốt kỳ / Mở lại kỳ (ai, lúc nào). */
  history?: LogItem[];
  /** Số đã chốt đóng băng theo (NV|ngày) — lưu lúc chốt / bỏ chốt; phép, HĐ, mức đổi sau đó không làm đổi số. */
  frozen?: Record<string, ClosingDay>;
  /** Số của các đơn ĐÃ CHỐT — tính lại mỗi lần chốt / bỏ chốt; Payroll đọc tại thời điểm tính. */
  saved?: ClosingLine[];
  /** Số đơn HOD đã duyệt còn chốt được vào kỳ này nhưng chưa chốt — Payroll cảnh báo. */
  // @an-giao-dien TRƯỜNG: không hiện trên giao diện — chỉ dùng trong logic (salaryData.ts).
  unclosedRecs?: number;
  /** Khoản truy thu đã đóng băng lúc Chốt kỳ kỳ này; Mở lại kỳ ⇒ bỏ, tính lại. */
  clawFrozen?: Clawback[];
}
export const closingName = (c: { month: number; year: number }) => `${String(c.month).padStart(2, '0')}/${c.year}`;
export const closingIdOf = (y: number, m: number) => `OC-${y}-${String(m).padStart(2, '0')}`;
/** ĐỀ XUẤT: phạm vi xem Báo cáo Onsite theo vai trò — HR / Admin / PMO toàn bộ; Member dòng của mình; PM dự án mình làm PM; HOD dự án thuộc khối + dự án mình làm PM. */
export interface ReportScope { kind: 'all' | 'self' | 'projects'; label: string; canSee: (employeeId: string, projectId: string) => boolean }
export function reportScope(role: RoleKey): ReportScope {
  const uid = USERS[role].id;
  if (role === 'hr' || role === 'admin') return { kind: 'all', label: 'Toàn bộ', canSee: () => true };
  if (role === 'pmo') return { kind: 'all', label: 'Toàn bộ (chỉ xem)', canSee: () => true };
  if (role === 'emp') {
    const me = EMPLOYEES.find((e) => e.userId === uid)?.id;
    return { kind: 'self', label: 'Dòng onsite của tôi', canSee: (eid) => eid === me };
  }
  const hodOrg = isHodRole(role) ? HODS.find((h) => h.id === uid)?.org : undefined;
  // HOD: dự án / mã thuộc khối (khối sở hữu hoặc khối thực hiện) + dự án mình làm PM
  const pids = new Set(PROJECTS.filter((p) => p.pmId === uid || (!!hodOrg && (p.org === hodOrg || execOrgOf(p) === hodOrg))).map((p) => p.id));
  return { kind: 'projects', label: hodOrg ? `Dự án ${hodOrg} + dự án tôi làm PM` : 'Dự án tôi làm PM', canSee: (_e, pid) => pids.has(pid) };
}
/** HCNS và Admin được chốt / mở lại chốt (đã xác nhận — quyền mới Report_Onsite.Approve). */
export const canCloseOnsite = (role: RoleKey) => role === 'hr' || role === 'admin';

// ───────────────────────── Quyền tạo đơn onsite (đề xuất) ─────────────────────────
/** Chỉ PM dự án, HOD, HR, Admin được tạo đơn; nhân viên thường và PMO không tự tạo (code hiện cho cả PMO). */
export const ONSITE_CREATE_ROLES: RoleKey[] = ['pm', 'hod', 'hod2', 'hr', 'admin'];
export const canCreateOnsite = (role: RoleKey) => ONSITE_CREATE_ROLES.includes(role);
/** Dự án được chọn khi tạo: PM chỉ dự án mình làm PM; HOD dự án thuộc khối mình hoặc dự án khối khác mà mình làm PM; HR / Admin mọi dự án còn hoạt động. */
export function creatableProjects(role: RoleKey, userId: string) {
  const hodOrg = HODS.find((h) => h.id === userId)?.org;
  return PROJECTS.filter((p) => p.active && (
    role === 'pm' ? p.pmId === userId
      : isHodRole(role) ? p.org === hodOrg || execOrgOf(p) === hodOrg || p.pmId === userId
        : role === 'hr' || role === 'admin'));
}

/** Chi tiết ngày của kỳ chốt mẫu đã chốt (đủ 8h, mức cũ 100.000 đ — trước ngày áp dụng Phụ lục 03). */
const seedDays = (dates: string[], recId: string, frozenAt: string): ClosingDay[] =>
  dates.map((date) => ({ date, hours: 8, leave: 0, valid: 8, unit: 1, rate: 100_000, amount: 100_000, carry: false, recIds: [recId], zone: 'HN_LT30', frozenAt }));
const seedFrozen = (eid: string, days: ClosingDay[]) => Object.fromEntries(days.map((d) => [`${eid}|${d.date}`, d]));
const SEED_09 = seedDays(['2026-09-21', '2026-09-22', '2026-09-23', '2026-09-24', '2026-09-25'], 'r8', '2026-10-04T16:00');
const SEED_10 = seedDays(['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09'], 'r1', '2026-11-04T17:00');

export const INIT_CLOSINGS: OnsiteClosing[] = [
  { id: 'OC-2026-09', year: 2026, month: 9, startedAt: '2026-10-04T16:00', locked: true, lockedAt: '2026-10-04T16:00', lockedBy: 'Đỗ Mai Anh', history: [log('2026-10-04T16:00', 'Đỗ Mai Anh', 'Chốt kỳ', 'Chốt kỳ 09/2026')],
    frozen: seedFrozen('E4', SEED_09),
    saved: [{ employeeId: 'E4', unitsLT30: 5, unitsGE30: 0, carryUnits: 0, carryAmount: 0, noPayDays: 0, units: 5, amount: 500_000, detail: SEED_09 }] },
  { id: 'OC-2026-10', year: 2026, month: 10, startedAt: '2026-11-04T17:00', locked: true, lockedAt: '2026-11-04T17:00', lockedBy: 'Đỗ Mai Anh', history: [log('2026-11-04T17:00', 'Đỗ Mai Anh', 'Chốt kỳ', 'Chốt kỳ 10/2026')],
    frozen: seedFrozen('E1', SEED_10),
    saved: [{ employeeId: 'E1', unitsLT30: 5, unitsGE30: 0, carryUnits: 0, carryAmount: 0, noPayDays: 0, units: 5, amount: 500_000, detail: SEED_10 }] },
  { id: 'OC-2026-11', year: 2026, month: 11 },
];

const ymOf = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;
export const recMonth = (r: OnsiteRec) => startDate(r).slice(0, 7);

export const rowKey = (employeeId: string, projectId: string) => `${employeeId}|${projectId}`;
const monthNo = (y: number, m: number) => y * 12 + m;
const ymOfNo = (k: number) => ({ y: Math.floor((k - 1) / 12), m: ((k - 1) % 12) + 1 });
const nameOfNo = (k: number) => closingName({ year: ymOfNo(k).y, month: ymOfNo(k).m });
/** Mốc chốt tháng = lần Chốt kỳ GẦN NHẤT; kỳ đang mở (chưa chốt / mở lại) ⇒ chưa có mốc, đơn duyệt lúc này vẫn tính vào kỳ đó. */
export const closingStart = (c?: OnsiteClosing) => (c?.locked ? c.lockedAt : undefined);
/** Chốt kỳ theo thứ tự: tháng trước chưa chốt kỳ ⇒ trả tên tháng đó (chặn). Chỉ miễn khi chưa có kỳ chốt nào trước tháng này (tháng đầu sau triển khai). */
export function prevMonthOpen(closings: OnsiteClosing[], y: number, m: number): string | null {
  const k = monthNo(y, m) - 1, p = ymOfNo(k);
  const c = closings.find((x) => x.id === closingIdOf(p.y, p.m));
  const open = c ? !c.locked : closings.some((x) => monthNo(x.year, x.month) < k);
  return open ? closingName({ year: p.y, month: p.m }) : null;
}
/** Onsite tháng (y, m) đã chốt kỳ — điều kiện để Payroll khoá kỳ lương. Tháng trước kỳ chốt đầu tiên (trước triển khai, đã migrate) coi như đã chốt. */
export function onsiteMonthClosed(closings: OnsiteClosing[], y: number, m: number): boolean {
  const c = closings.find((x) => x.id === closingIdOf(y, m));
  return c ? !!c.locked : !closings.some((x) => monthNo(x.year, x.month) < monthNo(y, m));
}
/** Tháng sau (y, m) đã chốt kỳ (có mốc) ⇒ tháng (y, m) không mở lại / bỏ chốt được nữa. */
export const laterMonthStarted = (closings: OnsiteClosing[], y: number, m: number) =>
  closings.some((c) => monthNo(c.year, c.month) > monthNo(y, m) && !!c.startedAt);
/** Lúc HOD duyệt — lần duyệt duy nhất của đơn; PMO duyệt lại không làm đơn đổi kỳ. Đơn cũ HCNS cho trả bù ⇒ tính từ lúc quyết định. */
export const approvedTime = (r: OnsiteRec) => (r.legacy?.decision === 'PAY' && r.legacy.decidedAt) || r.hodApprovedAt || r.approvedAt || '';
/** Tháng k "đã qua" tại thời điểm t: HCNS đã bắt đầu chốt tháng k (hoặc một tháng sau k) trước t. */
const passedAt = (closings: OnsiteClosing[], k: number, t: string) =>
  closings.some((c) => monthNo(c.year, c.month) >= k && (closingStart(c) ?? '\uffff') < t);
/** Kỳ chốt của một đơn duyệt lúc t, onsite tháng ym: tháng đó nếu chưa chốt; đã chốt ⇒ kỳ đầu tiên chưa bắt đầu chốt (bổ sung). */
export function targetMonthAt(ym: string, closings: OnsiteClosing[], t: string) {
  let k = monthNo(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)));
  while (passedAt(closings, k, t)) k++;
  return { k, ...ymOfNo(k), name: nameOfNo(k) };
}

/** Đơn có vào kỳ chốt tháng (y, m) không — chỉ dựa vào chốt ở Báo cáo Onsite, không dựa vào duyệt kỳ lương:
 *  HOD duyệt trước mốc chốt tháng của đơn ⇒ kỳ của tháng đó; duyệt sau (log bù / duyệt bù) ⇒ bổ sung vào kỳ đầu tiên chưa chốt. */
export function evalClosing(r: OnsiteRec, closings: OnsiteClosing[], y: number, m: number) {
  const id = closingIdOf(y, m), rm = recMonth(r), cur = monthNo(y, m), own = monthNo(Number(rm.slice(0, 4)), Number(rm.slice(5, 7)));
  const rmName = `${rm.slice(5)}/${rm.slice(0, 4)}`;
  if (r.closingId === id) return { ok: true, carry: own !== cur, why: own !== cur ? `Bổ sung tháng ${rmName}` : 'Onsite trong tháng' };
  if (r.closingId) return { ok: false, carry: false, why: `Đã chốt ở kỳ ${r.closingId.slice(3).split('-').reverse().join('/')}` };
  if (r.hodStatus !== 'APPROVED' || r.status !== 'APPROVED') return { ok: false, carry: false, why: `Chưa được HOD duyệt (${HOD_LABEL[r.hodStatus]})` };
  if (own > cur) return { ok: false, carry: false, why: 'Thuộc tháng sau' };
  // Đơn cũ chưa trả: chỉ vào kỳ khi HCNS rà soát chọn Trả bù
  if (r.legacy && r.legacy.decision !== 'PAY')
    return { ok: false, carry: false, why: r.legacy.decision === 'SKIP' ? 'Đơn cũ — HCNS bỏ qua khi rà soát' : 'Đơn cũ chưa trả — chờ HCNS rà soát (Báo cáo Onsite › Rà soát đơn cũ)' };
  // Đơn bỏ chốt để sửa: giữ kỳ gốc, không xét mốc (nếu sửa sang tháng sau kỳ gốc thì bỏ giữ)
  const held = r.heldClosingId;
  if (held && own <= monthNo(Number(held.slice(3, 7)), Number(held.slice(8, 10)))) {
    const hn = held.slice(3).split('-').reverse().join('/');
    return held === id ? { ok: true, carry: own !== cur, why: `Đơn sửa sau khi bỏ chốt — giữ kỳ gốc ${hn}` } : { ok: false, carry: false, why: `Đơn đang sửa — giữ kỳ gốc ${hn}` };
  }
  const tg = targetMonthAt(rm, closings, approvedTime(r));
  const pay = r.legacy?.decision === 'PAY';
  if (tg.k > cur) {
    const st = closingStart(closings.find((c) => c.id === closingIdOf(y, m)));
    const when = pay ? `Đơn cũ — HCNS cho trả bù ${fmtDT(approvedTime(r))}` : `Duyệt ${fmtDT(approvedTime(r))}`;
    return { ok: false, carry: false, why: `${when}, sau khi đã chốt tháng ${closingName({ year: y, month: m })}${st ? ` (${fmtDT(st)})` : ''} ⇒ bổ sung vào kỳ ${tg.name}` };
  }
  if (tg.k < cur) return { ok: false, carry: false, why: `Thuộc kỳ ${tg.name} — chưa chốt ở kỳ đó` };
  return own === cur ? { ok: true, carry: false, why: 'Onsite trong tháng' }
    : { ok: true, carry: true, why: pay ? `Đơn cũ tháng ${rmName} — HCNS cho trả bù ${fmtDT(approvedTime(r))} ⇒ chốt bổ sung vào kỳ này` : `Onsite tháng ${rmName}, duyệt sau khi đã chốt tháng đó ⇒ chốt bổ sung vào kỳ này` };
}

/** Cùng mức thì ưu tiên khoảng cách xa hơn khi một ngày có nhiều đơn. */
const ZONE_RANK: Record<SiteZone, number> = { HN_GE30: 2, HN_LT30: 1, OUT_HN: 0 };
/** Tính bảng chốt: gộp (nhân viên, ngày) → trừ giờ phép → đủ 8h = 1 ngày công, chưa đủ 1 ngày công thì không tính tiền
 *  (áp cho mọi ngày, kể cả ngày trước RULE_FROM tính bổ sung) → × mức hỗ trợ cao nhất trong ngày; khoảng cách của ngày theo dòng có mức đó. */
export function computeClosing(records: OnsiteRec[], closings: OnsiteClosing[], y: number, m: number, fresh = false, withClaws = !fresh): ClosingLine[] {
  const lines = computeDays(records, closings, y, m, fresh);
  if (!withClaws) return lines;
  // Truy thu tháng trước (D-46): gộp vào dòng của NV; NV chỉ có truy thu vẫn có dòng (tiền âm)
  clawbacksFor(closings, y, m).forEach((cb) => {
    let l = lines.find((x) => x.employeeId === cb.employeeId);
    if (!l) { l = { employeeId: cb.employeeId, unitsLT30: 0, unitsGE30: 0, carryUnits: 0, carryAmount: 0, noPayDays: 0, units: 0, amount: 0, detail: [] }; lines.push(l); }
    l.clawUnits = (l.clawUnits || 0) + cb.unit; l.clawAmount = (l.clawAmount || 0) + cb.amount;
    l.claws = [...(l.claws || []), cb];
    l.units += cb.unit; l.amount += cb.amount;
  });
  return lines.sort((a, b) => emp(a.employeeId).code.localeCompare(emp(b.employeeId).code));
}

/** Truy thu của mọi ngày đã đóng băng: phép ĐÃ DUYỆT hiện tại > giờ phép lúc đóng băng và làm giảm tiền
 *  ⇒ khoản âm = tiền tính lại − (tiền đã chốt + truy thu đã chốt trước đó). Kỳ nhận = kỳ đầu tiên chưa chốt kỳ lúc phép được duyệt
 *  (như luật "bổ sung"); kỳ gốc chưa chốt kỳ (mới chốt dòng) ⇒ truy thu ngay trong kỳ đó. Chỉ trả khoản CHƯA đóng băng. */
export function computeClawbacks(closings: OnsiteClosing[]): Clawback[] {
  const done = closings.filter((c) => c.locked).flatMap((c) => c.clawFrozen || []);
  const out: Clawback[] = [];
  closings.forEach((c) => Object.entries(c.frozen || {}).forEach(([k, fz]) => {
    if (fz.amount <= 0) return;
    const eid = k.split('|')[0];
    const lvs = approvedLeavesOn(eid, fz.date);
    const leaveNow = leaveHoursOf(lvs, fz.date);
    if (leaveNow <= fz.leave) return;
    const valid = Math.min(fz.hours, Math.max(0, 8 - leaveNow));
    const unitNow = valid >= 8 ? 1 : 0, amountNow = unitNow * fz.rate;
    const key = `${c.id}|${k}`;
    const prior = done.filter((x) => x.key === key);
    const unit = unitNow - fz.unit - prior.reduce((s, x) => s + x.unit, 0);
    const amount = amountNow - fz.amount - prior.reduce((s, x) => s + x.amount, 0);
    if (amount >= 0) return;
    const late = lvs.filter((l) => (l.approvedAt || '') > (fz.frozenAt || ''));
    const src = late.length ? late : lvs;
    const at = src.map((l) => l.approvedAt || '').sort().slice(-1)[0];
    // Kỳ nhận: như đơn duyệt sau mốc; kỳ đã chốt kỳ (khoản cũ đã đóng băng) ⇒ đẩy sang kỳ sau
    let t = targetMonthAt(ymOf(c.year, c.month), closings, at).k;
    while (closings.find((x) => x.id === closingIdOf(ymOfNo(t).y, ymOfNo(t).m))?.locked) t++;
    const tg = ymOfNo(t);
    out.push({
      key, employeeId: eid, date: fz.date, sourceId: c.id, targetId: closingIdOf(tg.y, tg.m), leaveCodes: src.map((l) => l.code), at,
      hours: fz.hours, leaveBefore: fz.leave, leaveNow, valid, unit, rate: fz.rate, amount, paid: fz.amount, zone: fz.zone, recIds: fz.recIds,
      note: `Truy thu ngày ${fmtD(fz.date)} (đã chốt vào kỳ ${closingName(c)}, đã trả ${money(fz.amount)} đ): phép ${src.map((l) => l.code).join(', ')} duyệt ${fmtDT(at)} sau khi chốt — giờ phép ${fz.leave}h → ${leaveNow}h, giờ hợp lệ ${valid}h ⇒ còn ${money(amountNow)} đ`,
    });
  }));
  return out;
}
/** Truy thu của kỳ (y, m): kỳ đã chốt kỳ ⇒ khoản đã đóng băng; kỳ đang mở ⇒ tính sống. */
export function clawbacksFor(closings: OnsiteClosing[], y: number, m: number): Clawback[] {
  const c = closings.find((x) => x.id === closingIdOf(y, m));
  if (c?.locked) return c.clawFrozen || [];
  return computeClawbacks(closings).filter((x) => x.targetId === closingIdOf(y, m));
}
/** Mọi khoản truy thu (đã đóng băng + đang tính) — màn Đơn phép tra ảnh hưởng của từng đơn. */
export const allClawbacks = (closings: OnsiteClosing[]) => [...closings.filter((c) => c.locked).flatMap((c) => c.clawFrozen || []), ...computeClawbacks(closings)];

/** Onsite của tháng (y, m) bị chuyển sang kỳ sau — cùng luật Báo cáo Onsite: đơn duyệt sau mốc chốt kỳ ⇒ bổ sung kỳ đầu tiên chưa chốt; phép duyệt muộn ⇒ truy thu (số âm).
 *  Dùng cho Timesheet V3 › Công phát sinh sau khoá. */
export interface CarriedDay { employeeId: string; date: string; codes: string; approvedAt: string; unit: number; target: string; done: boolean; claw: boolean }
export function carriedOut(records: OnsiteRec[], closings: OnsiteClosing[], y: number, m: number): CarriedDay[] {
  const own = closingIdOf(y, m);
  const mine = new Map(records.filter((r) => recMonth(r) === ymOf(y, m)).map((r) => [r.id, r]));
  const out: CarriedDay[] = [];
  const push = (employeeId: string, date: string, recIds: string[], at: string, unit: number, k: number, done: boolean, claw: boolean) => {
    const recs = recIds.map((id) => mine.get(id)).filter((r): r is OnsiteRec => !!r);
    if (recs.length && unit) out.push({ employeeId, date, codes: recs.map((r) => r.code).join(', '), approvedAt: at || recs.map(approvedTime).sort().slice(-1)[0], unit, target: ymOf(ymOfNo(k).y, ymOfNo(k).m), done, claw });
  };
  const from = monthNo(y, m) + 1;
  const to = Math.max(from, ...closings.map((c) => monthNo(c.year, c.month) + 1));
  for (let k = from; k <= to; k++) {
    const t = ymOfNo(k), id = closingIdOf(t.y, t.m), locked = !!closings.find((c) => c.id === id)?.locked;
    computeClosing(records, closings, t.y, t.m, false, false).forEach((l) => l.detail.filter((d) => d.carry && d.amount > 0)
      .forEach((d) => push(l.employeeId, d.date, d.recIds, '', d.unit, k, locked || d.recIds.every((x) => mine.get(x)?.closingId === id), false)));
  }
  allClawbacks(closings).filter((c) => c.targetId !== own).forEach((c) =>
    push(c.employeeId, c.date, c.recIds, c.at, c.unit, monthNo(Number(c.targetId.slice(3, 7)), Number(c.targetId.slice(8, 10))), !!closings.find((x) => x.id === c.targetId)?.locked, true));
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function computeDays(records: OnsiteRec[], closings: OnsiteClosing[], y: number, m: number, fresh: boolean): ClosingLine[] {
  const inc = records.filter((r) => evalClosing(r, closings, y, m).ok);
  const cid = closingIdOf(y, m), frozen = fresh ? undefined : closings.find((c) => c.id === cid)?.frozen;
  const stamped = new Set(inc.filter((r) => r.closingId === cid).map((r) => r.id));
  const byEmp = new Map<string, Map<string, { hours: number; rate: number; zone?: SiteZone; carry: boolean; recIds: string[]; paid: boolean }>>();
  inc.forEach((r) => {
    const days = byEmp.get(r.employeeId) || new Map();
    const carry = recMonth(r) !== ymOf(y, m);
    r.slots.forEach((s) => {
      const { rate } = rateOf(r, s.date);
      const d = days.get(s.date) || { hours: 0, rate: 0, carry, recIds: [], paid: false };
      if (rate > 0) {
        d.hours += s.hours; d.paid = true;
        if (rate > d.rate || (rate === d.rate && (!d.zone || ZONE_RANK[s.zone] > ZONE_RANK[d.zone]))) { d.rate = rate; d.zone = s.zone; }
      }
      d.recIds.push(r.id);
      days.set(s.date, d);
    });
    byEmp.set(r.employeeId, days);
  });
  return [...byEmp.entries()].map(([eid, days]) => {
    const detail: ClosingDay[] = [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, d]) => {
      // Ngày đã chốt (đủ các đơn của ngày đều đã chốt, không thêm / bớt đơn) ⇒ lấy số đóng băng
      const fz = frozen?.[`${eid}|${date}`];
      if (fz && d.recIds.every((id) => stamped.has(id)) && fz.recIds.length === d.recIds.length && fz.recIds.every((id) => d.recIds.includes(id))) return { ...fz };
      const leave = leaveHoursOf(approvedLeavesOn(eid, date), date);
      const valid = Math.min(d.hours, Math.max(0, 8 - leave));
      const unit = !d.paid ? 0 : valid >= 8 ? 1 : 0;
      return { date, hours: d.hours, leave, valid, unit, rate: d.rate, amount: unit * d.rate, carry: d.carry, recIds: d.recIds, zone: d.zone };
    });
    const cur = detail.filter((d) => !d.carry), car = detail.filter((d) => d.carry);
    const sum = (a: ClosingDay[], f: (d: ClosingDay) => number) => a.reduce((s, d) => s + f(d), 0);
    return {
      employeeId: eid,
      unitsLT30: sum(cur.filter((d) => d.zone === 'HN_LT30'), (d) => d.unit),
      unitsGE30: sum(cur.filter((d) => d.zone === 'HN_GE30'), (d) => d.unit),
      carryUnits: sum(car, (d) => d.unit), carryAmount: sum(car, (d) => d.amount),
      noPayDays: detail.filter((d) => d.amount === 0).length,
      units: sum(detail, (d) => d.unit), amount: sum(detail, (d) => d.amount), detail,
    };
  }).sort((a, b) => emp(a.employeeId).code.localeCompare(emp(b.employeeId).code));
}

/** Đóng băng lại số của các (NV|ngày) bị chạm khi chốt / bỏ chốt; ngày khác giữ số đã đóng băng. */
export function refreeze(closings: OnsiteClosing[], prev: OnsiteRec[], next: OnsiteRec[], y: number, m: number, at = nowIso()): OnsiteClosing[] {
  const cid = closingIdOf(y, m);
  const c = closings.find((x) => x.id === cid);
  if (!c) return closings;
  const touched = new Set(next.filter((r, i) => r.closingId !== prev[i]?.closingId).flatMap((r) => r.slots.map((s) => `${r.employeeId}|${s.date}`)));
  if (!touched.size && c.frozen) return closings;
  const now = new Map<string, ClosingDay>(computeClosing(next.filter((r) => r.closingId === cid), closings, y, m, true)
    .flatMap((l) => l.detail.map((d): [string, ClosingDay] => [`${l.employeeId}|${d.date}`, { ...d, frozenAt: d.frozenAt ?? at }])));
  const frozen: Record<string, ClosingDay> = c.frozen ? { ...c.frozen } : Object.fromEntries(now);
  touched.forEach((k) => { const d = now.get(k); if (d) frozen[k] = d; else delete frozen[k]; });
  return closings.map((x) => (x.id === cid ? { ...x, frozen } : x));
}

// ───────────────────────── Payroll ─────────────────────────
/** Phụ cấp onsite trong bảng lương = số các dòng đã chốt ở Báo cáo Onsite cùng tháng tại thời điểm Payroll tính. */
export function payrollFromClosing(closings: OnsiteClosing[], y: number, m: number): { closing?: OnsiteClosing; lines: ClosingLine[] } {
  const c = closings.find((x) => x.id === closingIdOf(y, m));
  return { closing: c, lines: c?.saved || [] };
}
/** Kỳ chốt "sống": số tính lại từ các đơn đã chốt (closingId) + số đơn còn chờ chốt — không phụ thuộc kỳ lương. */
export function liveClosings(raw: OnsiteClosing[], records: OnsiteRec[]): OnsiteClosing[] {
  // Kỳ nhận truy thu chưa có kỳ chốt (chưa ai chốt dòng tháng đó) ⇒ thêm kỳ rỗng để Payroll đọc được khoản truy thu
  const missing = [...new Set(computeClawbacks(raw).map((c) => c.targetId))].filter((id) => !raw.some((x) => x.id === id));
  const all = [...raw, ...missing.map((id): OnsiteClosing => ({ id, year: Number(id.slice(3, 7)), month: Number(id.slice(8, 10)) }))]
    .sort((a, b) => monthNo(a.year, a.month) - monthNo(b.year, b.month));
  return all.map((c) => ({
    ...c,
    saved: computeClosing(records.filter((r) => r.closingId === c.id), raw, c.year, c.month),
    unclosedRecs: records.filter((r) => !r.closingId && evalClosing(r, raw, c.year, c.month).ok).length,
  }));
}

// ───────────────────────── Báo cáo Onsite: trạng thái đơn ─────────────────────────
export type ReportStatus = 'Approved' | 'Requested' | 'Rejected' | 'Draft';
/** OnsiteReportComponent.GetStatusName */
export function reportStatus(status: PmoSt, hod: HodSt): ReportStatus {
  if (status === 'APPROVED') return 'Approved';
  if (hod === 'REQUESTED' || hod === 'APPROVED_PM') return 'Requested';
  if (status === 'REJECTED' || hod === 'REJECTED' || hod === 'REJECTED_PM') return 'Rejected';
  return 'Draft';
}
