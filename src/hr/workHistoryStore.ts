/**
 * Human Resources › Quá trình làm việc — kho dữ liệu dùng chung (màn Quá trình làm việc + tab trong hồ sơ Employees).
 * Anh Nam chốt 14/12/2026.
 *
 * Mỗi nhân viên có nhiều giai đoạn làm việc: Công ty · Khối · Phòng · Vị trí · Level · Từ ngày · Đến ngày · Status.
 *  - Công ty lấy từ danh mục pháp nhân (Catalog › Company); Khối / Phòng từ sơ đồ tổ chức (Phòng thuộc Khối);
 *    Vị trí từ danh mục vị trí; Level từ danh mục level.
 *  - Quy tắc: các giai đoạn không chồng ngày, mỗi nhân viên 1 dòng Active (Đến ngày để trống).
 *    Thêm giai đoạn mới (Active) ⇒ dòng Active cũ tự điền Đến ngày = Từ ngày mới − 1 và chuyển Inactive.
 *    HR vẫn sửa tay được Từ / Đến ngày và Status — vi phạm quy tắc chỉ cảnh báo, không chặn (trừ Đến ngày < Từ ngày).
 *  - Đồng bộ hồ sơ: dòng Active (Từ ngày mới nhất) cập nhật Công ty / Khối / Phòng ban / Vị trí / Level của nhân viên ở Employees.
 */
import { useSyncExternalStore } from 'react';
import { DIVISIONS } from '../business/BusinessProjectContext';
import { getMasters } from '../catalog/companyMaster';
import { DEPARTMENTS_BY_BLOCK, HR_LEVELS, HR_POSITIONS } from '../onboarding/onboardingData';
import { LEVELS, POSITIONS, addDays, addMonths, getEmployees, nowIso, setEmployees, uid } from '../components/EmployeePage';

export type WhStatus = 'Active' | 'Inactive';
export const WH_STATUSES: WhStatus[] = ['Active', 'Inactive'];

export interface WorkRecord {
  id: string;
  /** Employee.id (= Mã NV) */
  empId: string;
  company: string;
  division: string;
  department: string;
  position: string;
  level: string;
  /** yyyy-mm-dd */
  from: string;
  /** yyyy-mm-dd; trống = đang làm */
  to: string;
  status: WhStatus;
  note: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}
export interface WhLog {
  id: string;
  empId: string;
  at: string;
  by: string;
  action: string;
  changes: string[];
}

// ------------------------------------------------------------------ Danh mục
/** Sơ đồ tổ chức (giả lập): Khối → các Phòng trực thuộc = phòng của hồ sơ Employees + phòng của danh mục Onboarding (DEPARTMENTS_BY_BLOCK).
 *  Bản thật đọc từ cây đơn vị của HR. */
const BASE_TREE: Record<string, string[]> = {
  G1: ['Ban Giám đốc', 'Delivery', 'Sản xuất', 'Hành chính – Nhân sự', 'Tài chính – Kế toán'],
  G2: ['Delivery', 'Sản xuất', 'Kinh doanh'],
  G3: ['Ban Giám đốc', 'Sản xuất', 'Delivery'],
  G4: ['Kinh doanh', 'Delivery', 'Sản xuất'],
  BFSI: ['Staffing', 'Delivery', 'Kinh doanh'],
  GPDV: ['Delivery', 'Sản xuất', 'Staffing'],
  'Health Care': ['Delivery', 'Sản xuất', 'Kinh doanh'],
};
export const ORG_TREE: Record<string, string[]> = Object.fromEntries(Object.keys(BASE_TREE).map((k) => [k, [...new Set([...BASE_TREE[k], ...(DEPARTMENTS_BY_BLOCK[k] || [])])]]));
/** Khối lưu dạng "Khối G1" (Onboarding) ⇒ "G1". */
export const normDivision = (d: string) => d.replace(/^Khối\s+/, '').trim();
export const whDivisions = () => DIVISIONS.filter((d) => ORG_TREE[d]);
export const whDepartments = (division: string) => ORG_TREE[normDivision(division)] || [];
/** Danh mục pháp nhân đang dùng (tên ngắn). */
export const whCompanies = () =>
  getMasters()
    .filter((c) => c.isActive)
    .map((c) => c.name);
/** Danh mục vị trí / level: hồ sơ Employees + danh mục HR của Onboarding. */
export const whPositions = () => [...new Set([...POSITIONS, ...HR_POSITIONS])];
export const whLevels = () => [...new Set([...LEVELS, ...HR_LEVELS])].sort((a, b) => LEVEL_ORDER.indexOf(a) - LEVEL_ORDER.indexOf(b));
const LEVEL_ORDER = ['Intern', 'Fresher', 'Junior', 'Middle', 'Senior', 'Lead', 'Manager'];

// ------------------------------------------------------------------ Ngày
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const minIso = (a: string, b: string) => (a < b ? a : b);
/** Hai giai đoạn giao nhau (Đến ngày trống = đến nay về sau). */
export const overlaps = (a: Pick<WorkRecord, 'from' | 'to'>, b: Pick<WorkRecord, 'from' | 'to'>) => a.from <= (b.to || '9999-12-31') && b.from <= (a.to || '9999-12-31');

// ------------------------------------------------------------------ Dữ liệu mẫu (sinh từ hồ sơ nhân viên, lần đầu dùng)
const SEED_BY = 'hr.lan';
const lower = (list: string[], v: string, k: number) => (list.includes(v) ? list[Math.max(0, list.indexOf(v) - k)] : v);
const seed = (): WorkRecord[] => {
  const out: WorkRecord[] = [];
  const add = (r: Omit<WorkRecord, 'id' | 'note' | 'createdAt' | 'createdBy' | 'updatedAt' | 'updatedBy'>) =>
    out.push({ ...r, id: uid(), note: '', createdAt: `${r.from}T02:00:00.000Z`, createdBy: SEED_BY, updatedAt: `${r.from}T02:00:00.000Z`, updatedBy: SEED_BY });
  getEmployees().forEach((e, i) => {
    if (!e.joinDate) return;
    const left = e.status === 'Đã nghỉ việc';
    const endAll = left ? e.leaveDate || '' : '';
    const company = whCompanies().includes(e.company) ? e.company : whCompanies()[0];
    const cur = { empId: e.id, company, division: normDivision(e.division), department: e.department, position: e.position, level: e.level };
    // Số giai đoạn: thử việc 1; vào trước 2022 3; còn lại 2 (nếu có level thấp hơn)
    const yearsIn = (Date.parse(todayIso()) - Date.parse(e.joinDate)) / (365 * 86_400_000);
    const n = e.status === 'Thử việc' || yearsIn < 1 ? 1 : yearsIn > 4 ? 3 : 2;
    if (n === 1) {
      add({ ...cur, from: e.joinDate, to: endAll, status: left ? 'Inactive' : 'Active' });
      return;
    }
    // Mốc đổi: 1 năm sau khi vào, 2 năm sau nữa (3 giai đoạn)
    const c1 = addMonths(e.joinDate, 12);
    const c2 = n === 3 ? addMonths(e.joinDate, 36) : '';
    const firstCompany = i % 7 === 3 && whCompanies().length > 1 ? whCompanies()[1] : company;
    add({
      ...cur,
      company: firstCompany,
      position: n === 3 && e.position.match(/Giám đốc|Trưởng phòng/) ? 'Developer' : e.position,
      level: lower(LEVELS, e.level, n === 3 ? 2 : 1),
      from: e.joinDate,
      to: addDays(c1, -1),
      status: 'Inactive',
    });
    if (n === 3)
      add({
        ...cur,
        position: e.position.match(/Giám đốc/) ? 'Trưởng phòng' : e.position,
        level: lower(LEVELS, e.level, 1),
        from: c1,
        to: addDays(c2, -1),
        status: 'Inactive',
      });
    const lastFrom = n === 3 ? c2 : c1;
    add({ ...cur, from: lastFrom, to: endAll && endAll >= lastFrom ? endAll : endAll ? lastFrom : '', status: left ? 'Inactive' : 'Active' });
  });
  return out;
};

// ------------------------------------------------------------------ Kho
let RECORDS: WorkRecord[] | null = null;
let LOGS: WhLog[] = [];
let SNAP: { records: WorkRecord[]; logs: WhLog[] } | null = null;
const SUBS = new Set<() => void>();
const ensure = () => {
  if (!RECORDS) RECORDS = seed();
  return RECORDS;
};
const emit = () => {
  SNAP = null;
  SUBS.forEach((f) => f());
};
const snapshot = () => {
  if (!SNAP) SNAP = { records: ensure(), logs: LOGS };
  return SNAP;
};
export const useWorkHistory = () => useSyncExternalStore((cb) => (SUBS.add(cb), () => void SUBS.delete(cb)), snapshot);
export const recordsOf = (all: WorkRecord[], empId: string) => all.filter((r) => r.empId === empId).sort((a, b) => b.from.localeCompare(a.from));
/** Giai đoạn hiện tại: dòng Active có Từ ngày mới nhất. */
export const activeOf = (all: WorkRecord[], empId: string) => recordsOf(all, empId).find((r) => r.status === 'Active');

const FIELD_LABEL: Record<string, string> = {
  company: 'Công ty',
  division: 'Khối',
  department: 'Phòng',
  position: 'Vị trí',
  level: 'Level',
  from: 'Từ ngày',
  to: 'Đến ngày',
  status: 'Status',
  note: 'Ghi chú',
};
const dmy = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : 'trống');
const show = (k: string, v: string) => (k === 'from' || k === 'to' ? dmy(v) : v || 'trống');
export const recText = (r: Pick<WorkRecord, 'company' | 'division' | 'department' | 'position' | 'level' | 'from' | 'to'>) =>
  `${r.company} · ${r.division} › ${r.department} · ${r.position} ${r.level} · ${dmy(r.from)} – ${r.to ? dmy(r.to) : 'nay'}`;
export const diffText = (a: WorkRecord, b: WorkRecord) =>
  (Object.keys(FIELD_LABEL) as (keyof WorkRecord)[]).filter((k) => a[k] !== b[k]).map((k) => `${FIELD_LABEL[k]}: ${show(k, String(a[k]))} → ${show(k, String(b[k]))}`);

/** Dòng Active (mới nhất) ⇒ cập nhật Công ty / Khối / Phòng ban / Vị trí / Level trong hồ sơ Employees. */
const syncEmployee = (empId: string, by: string) => {
  const a = activeOf(ensure(), empId);
  if (!a) return;
  setEmployees((list) =>
    list.map((e) => {
      if (e.id !== empId) return e;
      const pairs: [keyof typeof e, string, string][] = [
        ['company', 'Công ty', a.company],
        ['division', 'Khối', a.division],
        ['department', 'Phòng ban', a.department],
        ['position', 'Vị trí', a.position],
        ['level', 'Level', a.level],
      ];
      const changes = pairs.filter(([k, , v]) => e[k] !== v).map(([k, l, v]) => `${l}: ${e[k] || 'trống'} → ${v}`);
      if (!changes.length) return e;
      const next = { ...e, updatedAt: nowIso(), updatedBy: by, history: [...e.history, { at: nowIso(), by, action: 'Cập nhật từ Quá trình làm việc', changes }] };
      pairs.forEach(([k, , v]) => ((next as Record<string, unknown>)[k] = v));
      return next;
    }),
  );
};

/** Lưu 1 giai đoạn (thêm / sửa). autoClose: đóng dòng Active cũ trước Từ ngày mới (chỉ khi thêm mới dòng Active). */
export const saveRecord = (input: WorkRecord, by: string, opts: { isNew: boolean; autoClose: boolean }): { closed?: WorkRecord } => {
  const all = ensure();
  const t = nowIso();
  let closed: WorkRecord | undefined;
  let next = all;
  const logs: WhLog[] = [];
  if (opts.isNew) {
    const rec = { ...input, id: input.id || uid(), createdAt: t, createdBy: by, updatedAt: t, updatedBy: by };
    if (opts.autoClose && rec.status === 'Active') {
      const old = all.filter((r) => r.empId === rec.empId && r.status === 'Active' && r.from < rec.from).sort((a, b) => b.from.localeCompare(a.from))[0];
      if (old) {
        closed = { ...old, to: old.to ? minIso(old.to, addDays(rec.from, -1)) : addDays(rec.from, -1), status: 'Inactive', updatedAt: t, updatedBy: by };
        next = next.map((r) => (r.id === old.id ? closed! : r));
        logs.push({ id: uid(), empId: rec.empId, at: t, by, action: 'Tự đóng giai đoạn cũ', changes: diffText(old, closed) });
      }
    }
    next = [...next, rec];
    logs.push({ id: uid(), empId: rec.empId, at: t, by, action: 'Thêm giai đoạn', changes: [recText(rec), `Status: ${rec.status}`] });
  } else {
    const old = all.find((r) => r.id === input.id);
    if (!old) return {};
    const rec = { ...input, updatedAt: t, updatedBy: by };
    const changes = diffText(old, rec);
    if (!changes.length) return {};
    next = next.map((r) => (r.id === rec.id ? rec : r));
    logs.push({ id: uid(), empId: rec.empId, at: t, by, action: 'Sửa giai đoạn', changes });
  }
  RECORDS = next;
  LOGS = [...LOGS, ...logs];
  syncEmployee(input.empId, by);
  emit();
  return { closed };
};
export const removeRecord = (id: string, by: string) => {
  const r = ensure().find((x) => x.id === id);
  if (!r) return;
  RECORDS = ensure().filter((x) => x.id !== id);
  LOGS = [...LOGS, { id: uid(), empId: r.empId, at: nowIso(), by, action: 'Xoá giai đoạn', changes: [recText(r), `Status: ${r.status}`] }];
  syncEmployee(r.empId, by);
  emit();
};
/** Import: thêm mới / cập nhật (cùng Mã NV + Từ ngày) — giữ đúng số liệu trong file, không tự đóng dòng cũ. */
export const importRecords = (rows: { rec: WorkRecord; updateId?: string }[], by: string, fileName: string) => {
  const t = nowIso();
  let next = ensure();
  const logs: WhLog[] = [];
  rows.forEach(({ rec, updateId }) => {
    if (updateId) {
      const old = next.find((r) => r.id === updateId)!;
      const upd = { ...old, ...rec, id: old.id, createdAt: old.createdAt, createdBy: old.createdBy, updatedAt: t, updatedBy: by };
      const changes = diffText(old, upd);
      if (!changes.length) return;
      next = next.map((r) => (r.id === old.id ? upd : r));
      logs.push({ id: uid(), empId: rec.empId, at: t, by, action: `Import cập nhật (${fileName})`, changes });
    } else {
      const nr = { ...rec, id: uid(), createdAt: t, createdBy: by, updatedAt: t, updatedBy: by };
      next = [...next, nr];
      logs.push({ id: uid(), empId: rec.empId, at: t, by, action: `Import thêm mới (${fileName})`, changes: [recText(nr), `Status: ${nr.status}`] });
    }
  });
  RECORDS = next;
  LOGS = [...LOGS, ...logs];
  [...new Set(rows.map((r) => r.rec.empId))].forEach((id) => syncEmployee(id, by));
  emit();
};

/** Cảnh báo quy tắc của 1 nhân viên sau khi lưu bản nháp `draft` (không chặn). */
export const ruleWarnings = (all: WorkRecord[], draft: Pick<WorkRecord, 'id' | 'empId' | 'from' | 'to' | 'status'>, closingId?: string): string[] => {
  const others = all.filter((r) => r.empId === draft.empId && r.id !== draft.id && r.id !== closingId);
  const w: string[] = [];
  others.filter((r) => overlaps(r, draft)).forEach((r) => w.push(`Chồng ngày với giai đoạn ${dmy(r.from)} – ${r.to ? dmy(r.to) : 'nay'} (${r.position} ${r.level}).`));
  if (draft.status === 'Active' && others.some((r) => r.status === 'Active')) w.push('Nhân viên đã có dòng Active khác — mỗi nhân viên chỉ nên có 1 dòng Active.');
  if (draft.status === 'Active' && draft.to && draft.to < todayIso()) w.push(`Dòng Active nhưng Đến ngày (${dmy(draft.to)}) đã qua.`);
  if (draft.status === 'Inactive' && !draft.to) w.push('Dòng Inactive nên có Đến ngày.');
  return w;
};
