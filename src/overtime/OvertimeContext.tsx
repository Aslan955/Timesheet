/**
 * OvertimeContext — trạng thái + thao tác của Overtime. Đơn OT giờ / OT gói: to-be theo CR-20261207-001; OT Staffing: as-is theo service iMIS (07/12/2026).
 * Mỗi hàm trả { ok, msg } như ServiceResponse; màn hình chỉ hiện thông báo.
 */
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import {
  BLANK_APPROVAL,
  HourlyRequest,
  HourlyRow,
  MSG_LOCKED,
  MSG_NO_PERM,
  OtRequest,
  OtUser,
  PackageRequest,
  SEED_LOCKED,
  SEED_REQUESTS,
  SEED_STAFFING,
  ST,
  StaffingRequest,
  StaffingRow,
  USERS,
  approvalInLockedPeriod,
  emp,
  hasPerm,
  hodInScope,
  hourlyConflicts,
  inLockedPeriod,
  inactiveProjectError,
  isEditable,
  nextCode,
  nowIso,
  overlapInsideRequest,
  permOrAdmin,
  project,
  resignError,
  splitTotal,
  staffingCanChooseEmployee,
  staffingPrivileged,
  todayIso,
  validateStaffing,
  ym,
} from './overtime';

export interface Res {
  ok: boolean;
  msg: string;
  /** Việc hệ thống làm ngầm (gửi email…) — prototype hiện thêm để dễ theo dõi, màn thật không báo. */
  info?: string;
}
const ok = (msg: string, info?: string): Res => ({ ok: true, msg, info });
const MAIL_HOD = 'Hệ thống gửi email yêu cầu duyệt tới HOD khối của dự án.';
const MAIL_HR = 'Hệ thống gửi email yêu cầu duyệt tới mọi tài khoản có quyền HR duyệt OT.';
const MAIL_REJECT = 'Hệ thống gửi email báo từ chối (kèm lý do, người từ chối) tới người tạo đơn.';
const MAIL_APPROVE = 'Hệ thống gửi email báo đã duyệt tới người tạo đơn.';
const MAIL_CANCEL = 'Hệ thống gửi email báo huỷ duyệt (kèm lý do) tới người tạo đơn. Nếu bảng lương kỳ đó đã tạo: cần tính lại bảng lương.';
const err = (msg: string): Res => ({ ok: false, msg });
export const MSG_SELF = 'Bạn không được duyệt / từ chối đơn do chính mình tạo.';
export const MSG_NOTE = 'Vui lòng nhập lý do.';
export const MSG_FILE = 'Vui lòng đính kèm ít nhất một file trước khi gửi duyệt!';
const MSG_NOT_EDITABLE = 'Chỉ sửa / xoá / gửi duyệt được đơn nháp hoặc đơn bị từ chối.';
const MSG_NOT_OWNER = 'Chỉ người tạo đơn được thực hiện thao tác này.';

export interface HourlyInput {
  id: string;
  projectId: string;
  description: string;
  files: string[];
  rows: HourlyRow[];
}
export interface PackageInput {
  id: string;
  projectId: string;
  description: string;
  files: string[];
  startDate: string;
  endDate: string;
  packageAmount: number | null;
  assignments: { employeeId: string; amount: number | null }[];
}
export interface StaffingInput {
  id: string;
  projectId: string;
  employeeId: string;
  description: string;
  rows: StaffingRow[];
}
type ApproveStep = 'hod' | 'hr';

interface Ctx {
  viewer: OtUser;
  setViewerId: (id: number) => void;
  requests: OtRequest[];
  staffing: StaffingRequest[];
  locked: string[];
  toggleLock: (period: string) => void;
  saveHourly: (input: HourlyInput, statusId: number) => Res;
  savePackage: (input: PackageInput, statusId: number) => Res;
  removeRequest: (id: string) => Res;
  decide: (id: string, step: ApproveStep, approve: boolean, note?: string) => Res;
  requestApprove: (id: string) => Res;
  cancelApproval: (id: string, note: string) => Res;
  saveStaffing: (input: StaffingInput, mode: 'draft' | 'submit' | 'keep' | 'approver') => Res;
  decideStaffing: (ids: string[], approve: boolean, note?: string, bulk?: boolean) => Res;
  removeStaffing: (id: string) => Res;
}
const C = createContext<Ctx | null>(null);
export const useOvertime = () => {
  const c = useContext(C);
  if (!c) throw new Error('useOvertime ngoài OvertimeProvider');
  return c;
};

/** Sửa / gửi lại: xoá toàn bộ kết quả duyệt cũ (kể cả người duyệt, lý do từ chối), duyệt lại từ HOD (D-28). */
const resetApproval = { hrStatusId: null, approveBy: null, approveDate: null, approveOnBehalf: false, hrApproveBy: null, hrApproveDate: null, rejectBy: null, rejectLevel: null, note: '' };

export const OvertimeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [viewerId, setViewerId] = useState(1);
  const [requests, setRequests] = useState<OtRequest[]>(SEED_REQUESTS);
  const [staffing, setStaffing] = useState<StaffingRequest[]>(SEED_STAFFING);
  const [locked, setLocked] = useState<string[]>(SEED_LOCKED);
  const viewer = USERS.find((u) => u.id === viewerId) ?? USERS[0];

  const toggleLock = useCallback((p: string) => setLocked((l) => (l.includes(p) ? l.filter((x) => x !== p) : [...l, p].sort())), []);

  /** D-09, D-10: tạo cần OverTime.Create; sửa cần OverTime.Edit + là người tạo + đơn nháp / bị từ chối. */
  const writeGuard = useCallback(
    (old: OtRequest | undefined): string | null => {
      if (!old) return hasPerm(viewer, 'OverTime.Create') ? null : MSG_NO_PERM;
      if (!hasPerm(viewer, 'OverTime.Edit')) return MSG_NO_PERM;
      if (old.creatorId !== viewer.id) return MSG_NOT_OWNER;
      return isEditable(old) ? null : MSG_NOT_EDITABLE;
    },
    [viewer],
  );
  /** Kiểm tra dùng chung khi lưu và khi gửi duyệt đơn OT giờ. */
  const checkHourly = useCallback(
    (id: string, projectId: string, rows: HourlyRow[]): string | null => {
      if (!rows.length) return 'Vui lòng chọn ít nhất một nhân sự!';
      const names = (rs: HourlyRow[]) => [...new Set(rs.map((r) => emp(r.employeeId)?.name))].join(', ');
      const bad = rows.filter((r) => r.start >= r.end);
      if (bad.length) return `Giờ bắt đầu phải nhỏ hơn giờ kết thúc! (${names(bad)})`;
      const out = rows.filter((r) => r.start < 0 || r.end > 24);
      if (out.length) return `Giờ bắt đầu và giờ kết thúc phải nằm trong khoảng 0 - 24! (${names(out)})`;
      // D-01: dòng không có giờ nào được tính OT thì chặn
      const zero = rows.filter((r) => !(splitTotal(r.split) > 0));
      if (zero.length) return `Khung giờ đã chọn không có giờ nào được tính OT. (${names(zero)})`;
      const inside = overlapInsideRequest(rows);
      if (inside) return inside;
      for (const r of rows) {
        const resigned = resignError(r.employeeId, r.date);
        if (resigned) return resigned;
      }
      // D-04: kiểm trùng mỗi lần lưu và mỗi lần gửi duyệt
      const conflicts = hourlyConflicts(id, rows, requests);
      if (conflicts.length) return conflicts.join('\n');
      if (project(projectId)?.staffing) return 'Mã dự án staffing đăng ký OT ở màn OT Staffing.';
      return inactiveProjectError(projectId);
    },
    [requests],
  );
  const checkPackage = useCallback((input: Omit<PackageInput, 'id' | 'description' | 'files'>): string | null => {
    if (!input.assignments.length) return 'Vui lòng chọn ít nhất một nhân sự!';
    // D-13
    if (input.endDate < input.startDate) return 'End Date phải lớn hơn hoặc bằng Start Date.';
    if (!(input.packageAmount !== null && input.packageAmount > 0)) return 'Vui lòng nhập Package Amount lớn hơn 0.';
    const noAmount = input.assignments.filter((a) => !(a.amount !== null && a.amount > 0));
    if (noAmount.length) return `Vui lòng nhập Amount lớn hơn 0 cho nhân sự đã chọn. (${noAmount.map((a) => emp(a.employeeId)?.name).join(', ')})`;
    const total = input.assignments.reduce((x, a) => x + (a.amount ?? 0), 0);
    if (total > input.packageAmount) return `Tổng Amount (${Math.round(total).toLocaleString('vi-VN')} ₫) vượt Package Amount (${Math.round(input.packageAmount).toLocaleString('vi-VN')} ₫).`;
    for (const a of input.assignments) {
      const resigned = resignError(a.employeeId, input.startDate);
      if (resigned) return resigned;
    }
    if (project(input.projectId)?.staffing) return 'Mã dự án staffing đăng ký OT ở màn OT Staffing.';
    return inactiveProjectError(input.projectId);
  }, []);

  // ---------- OT giờ: tạo / sửa
  const saveHourly = useCallback(
    (input: HourlyInput, statusId: number): Res => {
      const old = requests.find((r) => r.id === input.id) as HourlyRequest | undefined;
      const guard = writeGuard(old);
      if (guard) return err(guard);
      // D-27: file đính kèm chỉ bắt buộc khi gửi duyệt
      if (statusId === ST.REQUESTED && !input.files.length) return err(MSG_FILE);
      // Ngày OT mới (và cũ nếu đang sửa) thuộc kỳ lương đã khoá
      if ([...input.rows.map((r) => r.date), ...(old?.rows.map((r) => r.date) ?? [])].some((d) => locked.includes(ym(d)))) return err(MSG_LOCKED);
      const rows = input.rows.map((r) => ({ ...r, hours: splitTotal(r.split) }));
      const invalid = checkHourly(input.id, input.projectId, rows);
      if (invalid) return err(invalid);
      // D-19: nháp không có Request Date
      const requestDate = statusId === ST.REQUESTED ? nowIso() : null;
      if (old) {
        setRequests((l) => l.map((r) => (r.id === old.id ? { ...old, ...input, rows, ...resetApproval, statusId, requestDate } : r)));
      } else {
        const code = nextCode('HOT', todayIso().replace(/-/g, ''), requests.map((r) => r.code));
        const created: HourlyRequest = { ...BLANK_APPROVAL, kind: 'Hourly', ...input, rows, id: `H${Date.now()}`, code, note: '', creatorId: viewer.id, creationTime: nowIso(), statusId, requestDate };
        setRequests((l) => [created, ...l]);
      }
      return ok('Lưu đơn làm thêm giờ thành công!', statusId === ST.REQUESTED ? MAIL_HOD : undefined);
    },
    [requests, locked, viewer.id, writeGuard, checkHourly],
  );

  // ---------- OT gói: tạo / sửa
  const savePackage = useCallback(
    (input: PackageInput, statusId: number): Res => {
      const old = requests.find((r) => r.id === input.id) as PackageRequest | undefined;
      const guard = writeGuard(old);
      if (guard) return err(guard);
      if (statusId === ST.REQUESTED && !input.files.length) return err(MSG_FILE);
      // Kỳ lương của OT gói = tháng của ngày bắt đầu
      if (locked.includes(ym(input.startDate)) || (old && locked.includes(ym(old.startDate)))) return err(MSG_LOCKED);
      const invalid = checkPackage(input);
      if (invalid) return err(invalid);
      const requestDate = statusId === ST.REQUESTED ? nowIso() : null;
      if (old) {
        setRequests((l) => l.map((r) => (r.id === old.id ? { ...old, ...input, ...resetApproval, statusId, requestDate } : r)));
      } else {
        const code = nextCode('POT', todayIso().replace(/-/g, ''), requests.map((r) => r.code));
        const created: PackageRequest = { ...BLANK_APPROVAL, kind: 'Package', ...input, id: `K${Date.now()}`, code, note: '', creatorId: viewer.id, creationTime: nowIso(), statusId, requestDate };
        setRequests((l) => [created, ...l]);
      }
      return ok('Lưu đơn làm thêm trọn gói thành công!', statusId === ST.REQUESTED ? MAIL_HOD : undefined);
    },
    [requests, locked, viewer.id, writeGuard, checkPackage],
  );

  // ---------- Xoá (D-10)
  const removeRequest = useCallback(
    (id: string): Res => {
      const r = requests.find((x) => x.id === id);
      if (!r) return err('Record not found!');
      const guard = writeGuard(r);
      if (guard) return err(guard);
      if (inLockedPeriod(r, locked)) return err(MSG_LOCKED);
      setRequests((l) => l.filter((x) => x.id !== id));
      return ok('Xóa thành công!');
    },
    [requests, locked, writeGuard],
  );

  // ---------- Duyệt / từ chối 2 cấp: HOD → HR (D-02)
  const decide = useCallback(
    (id: string, step: ApproveStep, approve: boolean, note = ''): Res => {
      const r = requests.find((x) => x.id === id);
      if (!r) return err('Entity not found');
      // D-12: không tự duyệt
      if (r.creatorId === viewer.id) return err(MSG_SELF);
      const isHr = permOrAdmin(viewer, 'OverTime.HRApprove');
      const isHod = hodInScope(viewer, r.projectId) && hasPerm(viewer, 'OverTime.Approve');
      // D-11: HOD theo khối của dự án; D-21: HR / Admin duyệt thay cấp HOD
      if (step === 'hod' ? !(isHod || isHr) : !isHr) return err(MSG_NO_PERM);
      // D-18: từ chối bắt buộc nhập lý do
      if (!approve && !note.trim()) return err(MSG_NOTE);
      if (approvalInLockedPeriod(r, locked, true)) return err(MSG_LOCKED);
      const now = nowIso();
      let next: OtRequest;
      if (step === 'hod') {
        if (r.statusId !== ST.REQUESTED) return err('Đơn không ở trạng thái chờ HOD duyệt.');
        next = approve
          ? { ...r, statusId: ST.APPROVED, approveBy: viewer.id, approveDate: now, approveOnBehalf: !isHod }
          : { ...r, statusId: ST.REJECTED, approveBy: viewer.id, approveDate: now, approveOnBehalf: !isHod, note: note.trim(), rejectBy: viewer.id, rejectLevel: 'HOD' };
      } else {
        if (r.statusId !== ST.APPROVED || r.hrStatusId !== null) return err('Đơn không ở trạng thái chờ HR duyệt.');
        next = approve
          ? { ...r, hrStatusId: ST.APPROVED, hrApproveBy: viewer.id, hrApproveDate: now }
          : { ...r, hrStatusId: ST.REJECTED, hrApproveBy: viewer.id, hrApproveDate: now, note: note.trim(), rejectBy: viewer.id, rejectLevel: 'HR' };
      }
      setRequests((l) => l.map((x) => (x.id === id ? next : x)));
      // D-03, D-36: HOD duyệt ⇒ email HR; D-02: HR duyệt ⇒ email đã duyệt; D-18: mọi cấp từ chối ⇒ email người tạo
      return ok(approve ? 'Duyệt thành công!' : 'Từ chối thành công!', approve ? (step === 'hod' ? MAIL_HR : MAIL_APPROVE) : MAIL_REJECT);
    },
    [requests, locked, viewer],
  );

  // ---------- Huỷ duyệt (D-20, D-38): đơn HR đã duyệt, kỳ lương chưa khoá ⇒ về trạng thái bị từ chối
  const cancelApproval = useCallback(
    (id: string, note: string): Res => {
      const r = requests.find((x) => x.id === id);
      if (!r) return err('Entity not found');
      if (!permOrAdmin(viewer, 'OverTime.HRApprove')) return err(MSG_NO_PERM);
      if (r.hrStatusId !== ST.APPROVED) return err('Chỉ huỷ duyệt được đơn HR đã duyệt.');
      if (!note.trim()) return err(MSG_NOTE);
      if (approvalInLockedPeriod(r, locked, false)) return err(MSG_LOCKED);
      setRequests((l) => l.map((x) => (x.id === id ? { ...x, hrStatusId: ST.REJECTED, hrApproveBy: viewer.id, hrApproveDate: nowIso(), note: note.trim(), rejectBy: viewer.id, rejectLevel: 'Huỷ duyệt' } : x)));
      return ok('Huỷ duyệt thành công!', MAIL_CANCEL);
    },
    [requests, locked, viewer],
  );

  // ---------- Gửi duyệt (lại): chỉ người tạo, đơn nháp / bị từ chối; kiểm lại như khi lưu (D-04, D-10, D-27)
  const requestApprove = useCallback(
    (id: string): Res => {
      const r = requests.find((x) => x.id === id);
      if (!r) return err('Entity not found');
      if (r.creatorId !== viewer.id) return err(MSG_NOT_OWNER);
      if (!isEditable(r)) return err(MSG_NOT_EDITABLE);
      if (!r.files.length) return err(MSG_FILE);
      if (inLockedPeriod(r, locked)) return err(MSG_LOCKED);
      const invalid = r.kind === 'Hourly' ? checkHourly(r.id, r.projectId, r.rows) : checkPackage(r);
      if (invalid) return err(invalid);
      setRequests((l) => l.map((x) => (x.id === id ? { ...x, ...resetApproval, statusId: ST.REQUESTED, requestDate: nowIso() } : x)));
      return ok('Gửi duyệt thành công!', MAIL_HOD);
    },
    [requests, locked, viewer, checkHourly, checkPackage],
  );

  // ---------- OT Staffing: PersistAsync (SaveDraft / Submit / Update / AmUpdateRows)
  const saveStaffing = useCallback(
    (input: StaffingInput, mode: 'draft' | 'submit' | 'keep' | 'approver'): Res => {
      const isNew = !input.id;
      // Người không được chọn nhân sự ⇒ đơn luôn là của chính mình
      const employeeId = isNew && !staffingCanChooseEmployee(viewer) && viewer.employeeId ? viewer.employeeId : input.employeeId;
      const data = { ...input, employeeId };
      const invalid = validateStaffing(data, staffing);
      if (invalid) return err(invalid);
      const statusId = mode === 'draft' ? ST.DRAFT : mode === 'submit' ? ST.REQUESTED : null;
      if (isNew) {
        const code = nextCode('HOTS', todayIso().slice(0, 7).replace('-', ''), staffing.map((s) => s.code));
        const st = statusId ?? ST.DRAFT;
        setStaffing((l) => [
          { ...data, id: `S${Date.now()}`, code, note: '', statusId: st, requestDate: st === ST.REQUESTED ? nowIso() : null, approveBy: null, approveDate: null, isLock: false, creatorId: viewer.id, creationTime: nowIso() },
          ...l,
        ]);
        return ok(`OT request ${st === ST.REQUESTED ? 'submitted' : 'saved'} successfully.`);
      }
      const old = staffing.find((s) => s.id === input.id);
      if (!old) return err('Request not found.');
      if (mode === 'approver' && !staffingPrivileged(viewer)) return err('You do not have permission to update this request.');
      if (old.isLock || old.statusId === ST.APPROVED) return err('Approved requests cannot be modified.');
      if (mode === 'approver' && old.statusId !== ST.REQUESTED) return err('Only requested records can be updated in review.');
      const mine = old.creatorId === viewer.id || (!!viewer.employeeId && viewer.employeeId === old.employeeId);
      const privileged = staffingPrivileged(viewer) && old.statusId === ST.REQUESTED;
      if (mode === 'approver' ? !privileged : !(mine || privileged)) return err('You do not have permission to edit this request.');
      setStaffing((l) =>
        l.map((s) =>
          s.id === old.id
            ? { ...old, projectId: data.projectId, description: data.description, rows: data.rows, statusId: statusId ?? old.statusId, requestDate: statusId === ST.REQUESTED ? nowIso() : old.requestDate }
            : s,
        ),
      );
      return ok(mode === 'approver' ? 'OT rows updated successfully.' : `OT request ${mode === 'submit' ? 'submitted' : 'saved'} successfully.`);
    },
    [staffing, viewer],
  );

  // ---------- OT Staffing: Approve / Reject (một hoặc nhiều đơn)
  const decideStaffing = useCallback(
    (ids: string[], approve: boolean, note = '', bulk = false): Res => {
      if (!staffingPrivileged(viewer)) return err(approve ? 'You do not have permission to approve.' : 'You do not have permission to reject.');
      const errors: string[] = [];
      let done = 0;
      const next = staffing.map((s) => {
        if (!ids.includes(s.id)) return s;
        if (s.statusId !== ST.REQUESTED) return errors.push(`${s.code}: Only requested records can be ${approve ? 'approved' : 'rejected'}.`), s;
        if (approve) {
          if (s.isLock) return errors.push(`${s.code}: This record is locked.`), s;
          const e = emp(s.employeeId);
          const latest = s.rows.map((r) => r.date).sort().pop()!;
          if (e?.resignDate && latest > e.resignDate) return errors.push(`${s.code}: nhân sự đã nghỉ việc trước ngày OT.`), s;
          done++;
          // Duyệt xong tự khoá đơn
          return { ...s, approveBy: viewer.id, approveDate: nowIso(), statusId: ST.APPROVED, isLock: true };
        }
        done++;
        return { ...s, statusId: ST.REJECTED, note, isLock: false };
      });
      setStaffing(next);
      if (!bulk) return done ? ok(`OT request ${approve ? 'approved' : 'rejected'} successfully.`) : err(errors.join('\n').replace(/^[^:]+: /, ''));
      // RunBulkAsync: 1 thông báo đếm số đơn thành công + tối đa 5 lỗi
      const lines = [...(done ? [`${approve ? 'Approved' : 'Rejected'} ${done} OT request(s).`] : []), ...errors.slice(0, 5)];
      return { ok: done > 0, msg: lines.join('\n') };
    },
    [staffing, viewer],
  );

  const removeStaffing = useCallback(
    (id: string): Res => {
      const s = staffing.find((x) => x.id === id);
      if (!s) return err('Request not found.');
      if (s.statusId !== ST.REJECTED && s.statusId !== ST.REQUESTED) return err('Only rejected or requested records can be deleted.');
      if (s.creatorId !== viewer.id && !staffingPrivileged(viewer)) return err('You do not have permission to delete this request.');
      setStaffing((l) => l.filter((x) => x.id !== id));
      return ok('Deleted successfully.');
    },
    [staffing, viewer],
  );

  const value = useMemo(
    () => ({ viewer, setViewerId, requests, staffing, locked, toggleLock, saveHourly, savePackage, removeRequest, decide, requestApprove, cancelApproval, saveStaffing, decideStaffing, removeStaffing }),
    [viewer, requests, staffing, locked, toggleLock, saveHourly, savePackage, removeRequest, decide, requestApprove, cancelApproval, saveStaffing, decideStaffing, removeStaffing],
  );
  return <C.Provider value={value}>{children}</C.Provider>;
};

export { hasPerm };
