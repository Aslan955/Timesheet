/**
 * CP quản lý được phân bổ từ tập đoàn — store giả lập cho prototype.
 *
 *  CP quản lý phân bổ (dự án, tháng) = Số MM của dự án trong tháng × Định mức tháng (VNĐ / MM).
 *   – MM: KHÔNG nhập tay — số giờ log theo loại NV (mgmtHours.ts): NV nội bộ đọc thẳng DB Jira; NV staffing lấy
 *     "Quản lý staffing › Bảng chấm công" của iMIS:
 *       MM dự án = Σ theo nhân viên (giờ NV log vào dự án trong tháng ÷ tổng giờ NV log trong tháng, mọi dự án / mã).
 *     Mỗi NV có log = 1 MM, chia theo tỷ trọng giờ; giờ mã nội bộ vào mẫu số nhưng không phân bổ. Làm tròn 2 số lẻ theo dự án.
 *   – Định mức: CFO nhập theo tháng, 1 số áp cho mọi dự án.
 *   – Chốt số (Kế toán): mỗi lần chốt = 1 VER mới của tháng (v1, v2…) — lưu số giờ (Jira + bảng chấm công staffing) tại lúc chốt + MM + định mức; chốt lại
 *     cần lý do, ver cũ giữ để đối chiếu. Số áp dụng = ver mới nhất. Tháng chưa chốt: tạm tính từ số giờ hiện tại, chỉ hiện trên màn này
 *     (CP tài chính / Báo cáo hiệu quả dự án chỉ lấy tháng đã chốt). Chốt xong CFO sửa định mức ⇒ phải chốt ver mới mới áp dụng.
 */
import { useSyncExternalStore } from 'react';
import type { BizProject } from './BusinessProjectContext';

export type MgmtRole = 'Kế toán' | 'CFO' | 'BOD' | 'GĐK';
export const MGMT_ROLES: MgmtRole[] = ['Kế toán', 'CFO', 'BOD', 'GĐK'];
/** Khối của vai trò GĐK trong prototype (hệ thống thật lấy theo Organization.HODID của người đăng nhập). */
export const GDK_DIVISION = 'G1';

// ---- Phân quyền (đề xuất key theo quy ước PermissionNames.cs: <Module>.<Thao tác>) ----
export type MgmtPerm = 'view' | 'viewAll' | 'viewWorklog' | 'editRate' | 'lockMonth';
export const MGMT_PERMS: { key: MgmtPerm; code: string; label: string; desc: string }[] = [
  { key: 'view', code: 'MgmtCostAllocation.View', label: 'Xem (khối phụ trách)', desc: 'Vào màn, xem bảng phân bổ / CP từng dự án / định mức — chỉ dự án thuộc khối mình phụ trách.' },
  { key: 'viewAll', code: 'MgmtCostAllocation.ViewAll', label: 'Xem toàn công ty', desc: 'Xem mọi khối, mọi dự án.' },
  { key: 'viewWorklog', code: 'MgmtCostAllocation.ViewWorklog', label: 'Xem chi tiết giờ log', desc: 'Bấm ô MM xem từng nhân viên: giờ log vào dự án (nguồn Jira / bảng chấm công staffing), tổng giờ log trong tháng, tỷ lệ MM.' },
  { key: 'editRate', code: 'MgmtCostAllocation.EditRate', label: 'Nhập / sửa định mức', desc: 'Nhập định mức VNĐ / MM theo tháng. Tháng đã chốt: định mức mới áp dụng khi chốt ver mới.' },
  { key: 'lockMonth', code: 'MgmtCostAllocation.Lock', label: 'Chốt số (tạo ver)', desc: 'Chốt tháng đã kết thúc — lấy số giờ (Jira + bảng chấm công staffing) lúc chốt tạo ver mới (v1, v2…); chốt lại phải nhập lý do.' },
];
export const permOf = (k: MgmtPerm) => MGMT_PERMS.find((x) => x.key === k)!;
export type MgmtPermMatrix = Record<MgmtRole, MgmtPerm[]>;
export const DEFAULT_MGMT_PERMS: MgmtPermMatrix = {
  'Kế toán': ['viewAll', 'viewWorklog', 'lockMonth'],
  CFO: ['viewAll', 'viewWorklog', 'editRate'],
  BOD: ['viewAll'],
  GĐK: ['view', 'viewWorklog'],
};

export interface MgmtRate {
  /** VNĐ / MM */
  value: number;
  note?: string;
  by: string;
  at: string; // ISO
}

/**
 * 1 lần chốt số của tháng. Số giờ / MM của ver = số giờ 2 nguồn tại thời điểm `at` (prototype tái hiện theo thời điểm ghi dòng log;
 * hệ thống thật lưu bản chụp số giờ theo NV × mã vào bảng ver khi chốt).
 */
export interface MgmtVersion {
  no: number;
  at: string; // ISO — thời điểm chốt = thời điểm lấy số giờ
  by: string;
  reason: string;
  /** Định mức lúc chốt (VNĐ / MM). */
  rate: number;
}

export interface MgmtLog {
  at: string;
  by: string;
  action: string;
  detail: string;
}

interface State {
  /** Định mức theo tháng 'YYYY-MM'. */
  rates: Record<string, MgmtRate>;
  /** Các ver chốt theo tháng (cũ → mới). */
  versions: Record<string, MgmtVersion[]>;
  /** Ma trận Vai trò × Quyền (giả lập nhóm quyền ở màn Phân quyền › Vai trò). */
  perms: MgmtPermMatrix;
  logs: MgmtLog[];
}

export const MM_ROUND = 2;
export const roundMm = (n: number) => Math.round(n * 100) / 100;

/** Tháng trong năm: '2026-01' … '2026-12'. */
export const monthsOf = (year: number) => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
export const fmtMonth = (m: string) => (m ? `${m.slice(5, 7)}/${m.slice(0, 4)}` : '—');

/** Dự án có mã (đã cấp mã) mới được phân bổ. */
export const isAllocatable = (p: BizProject) => !!p.masterCode && p.status !== 'Chờ duyệt mã' && p.status !== 'Reject';

/** Tháng nằm trong thời gian thực hiện của dự án (Bắt đầu → Đóng / Kết thúc dự kiến). */
export const isInPeriod = (p: BizProject, month: string) => {
  const from = (p.startDate || '').slice(0, 7);
  const to = (p.closedAt || p.endDate || '').slice(0, 7);
  return (!from || month >= from) && (!to || month <= to);
};

const dmy = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
/** Ghi chú tháng có MM sau ngày đóng / kết thúc dự kiến (vẫn phân bổ theo giờ log); null nếu trong thời gian thực hiện. */
export const afterPeriodNote = (p: BizProject, month: string): string | null => {
  if (isInPeriod(p, month) || (p.startDate && month < p.startDate.slice(0, 7))) return null;
  return p.closedAt ? `Dự án đã đóng ngày ${dmy(p.closedAt)} — vẫn có giờ log nên vẫn phân bổ.` : `Quá ngày kết thúc dự kiến ${dmy(p.endDate)} — vẫn có giờ log nên vẫn phân bổ.`;
};

// ---- Dữ liệu mẫu ----
const seedRates = (): Record<string, MgmtRate> => {
  const r: Record<string, MgmtRate> = {};
  for (const m of monthsOf(2025)) r[m] = { value: 22_000_000, by: 'CFO', at: '2025-01-05T08:00:00.000Z', note: 'Định mức năm 2025' };
  for (const m of monthsOf(2026).slice(0, 6)) r[m] = { value: 24_000_000, by: 'CFO', at: '2026-01-06T08:00:00.000Z', note: 'Định mức 6 tháng đầu năm 2026' };
  for (const m of monthsOf(2026).slice(6, 11)) r[m] = { value: 26_000_000, by: 'CFO', at: '2026-07-03T08:00:00.000Z', note: 'Điều chỉnh từ 07/2026 theo thông báo tập đoàn' };
  // 12/2026 chưa có định mức ⇒ màn hiện cảnh báo
  return r;
};
/** Ver mẫu: mỗi tháng 01/2025 → 10/2026 chốt v1 ngày 03 tháng sau; 09/2026 có v2 (log bù trên Jira sau khi chốt v1). */
const seedVersions = (rates: Record<string, MgmtRate>) => {
  const v: Record<string, MgmtVersion[]> = {};
  const next = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 3, 3)).toISOString();
  for (const m of [...monthsOf(2025), ...monthsOf(2026).slice(0, 10)]) v[m] = [{ no: 1, at: next(m), by: 'Kế toán', reason: '', rate: rates[m].value }];
  v['2026-09'].push({ no: 2, at: '2026-10-16T03:00:00.000Z', by: 'Kế toán', reason: 'Bổ sung giờ log bù trên Jira (NV log muộn sau ngày chốt v1)', rate: rates['2026-09'].value });
  return v;
};

let S: State = {
  rates: seedRates(),
  versions: seedVersions(seedRates()),
  perms: DEFAULT_MGMT_PERMS,
  logs: [
    { at: '2026-11-03T03:00:00.000Z', by: 'Kế toán', action: 'Chốt số', detail: '10/2026 · v1 — lấy số giờ Jira + bảng chấm công staffing' },
    { at: '2026-10-16T03:00:00.000Z', by: 'Kế toán', action: 'Chốt số', detail: '09/2026 · v2 — Bổ sung giờ log bù trên Jira (NV log muộn sau ngày chốt v1)' },
    { at: '2026-07-03T08:00:00.000Z', by: 'CFO', action: 'Cập nhật định mức', detail: '07/2026 → 11/2026: 24,000,000 → 26,000,000 VNĐ/MM' },
    { at: '2026-01-06T08:00:00.000Z', by: 'CFO', action: 'Cập nhật định mức', detail: '01/2026 → 06/2026: 24,000,000 VNĐ/MM' },
  ],
};
const SUBS = new Set<() => void>();
const set = (next: State) => {
  S = next;
  SUBS.forEach((f) => f());
};
export const useMgmtAlloc = () => useSyncExternalStore((cb) => (SUBS.add(cb), () => void SUBS.delete(cb)), () => S);
export type MgmtState = State;

// ---- Kiểm quyền ----
export const can = (st: State, role: MgmtRole, perm: MgmtPerm) => st.perms[role].includes(perm);
/** Xem được: có View (khối phụ trách) hoặc ViewAll. */
export const canView = (st: State, role: MgmtRole) => can(st, role, 'view') || can(st, role, 'viewAll');
/** Khối được xem: null = mọi khối (ViewAll); ngược lại chỉ khối phụ trách. */
export const viewDivision = (st: State, role: MgmtRole): string | null => (can(st, role, 'viewAll') ? null : GDK_DIVISION);
export const denyMsg = (role: MgmtRole, perm: MgmtPerm) => `Vai trò ${role} chưa có quyền "${permOf(perm).label}" (${permOf(perm).code}).`;
const deny = (by: MgmtRole, perm: MgmtPerm) => (can(S, by, perm) ? null : denyMsg(by, perm));

export const setPerm = (role: MgmtRole, perm: MgmtPerm, on: boolean) => {
  const cur = S.perms[role].filter((p) => p !== perm);
  set({ ...S, perms: { ...S.perms, [role]: on ? [...cur, perm] : cur } });
};
export const resetPerms = () => set({ ...S, perms: DEFAULT_MGMT_PERMS });
const fmtVnd = (n: number) => Math.round(n).toLocaleString('en-US');
const log = (by: string, action: string, detail: string): MgmtLog => ({ at: new Date().toISOString(), by, action, detail });

// ---- MM từ số giờ (Jira + bảng chấm công staffing) ----
/** 1 nhân viên góp vào MM của dự án trong tháng. */
export interface MmContribution {
  empId: string;
  empName: string;
  empDivision: string;
  /** Nguồn giờ: Jira (NV nội bộ) / bảng chấm công staffing (NV staffing). */
  source: 'jira' | 'staffing';
  /** Mã đã log (mã sản xuất / mã dự án). */
  code: string;
  /** Giờ NV log vào dự án trong tháng. */
  hours: number;
  /** Tổng giờ NV log trong tháng — mọi dự án / mã. */
  total: number;
  /** = hours ÷ total */
  ratio: number;
}
/** Chỉ mục MM tính từ số giờ (mgmtHours.buildMmIndex). */
export interface MmIndex {
  /** MM chưa làm tròn của dự án trong tháng. */
  mm: (projectId: string, month: string) => number;
  detail: (projectId: string, month: string) => MmContribution[];
  /** Giờ log vào mã không thuộc dự án kinh doanh (nội bộ / chưa cấp mã): vẫn tính vào tổng giờ của NV, phần MM này không phân bổ. */
  unalloc: (month: string) => { code: string; name: string; internal: boolean; hours: number; mm: number }[];
  /** Số NV có log trong tháng = tổng MM toàn công ty (lọc theo nguồn nếu truyền). */
  employees: (month: string, source?: 'jira' | 'staffing') => number;
}

/** Nguồn số giờ: `live` = số giờ hiện tại; `asOf` = số giờ tại 1 thời điểm (tái hiện ver chốt). */
export interface MmSource {
  live: MmIndex;
  asOf: (month: string, at: string) => MmIndex;
}

export const versionsOf = (st: State, month: string) => st.versions[month] ?? [];
export const latestVer = (st: State, month: string): MgmtVersion | null => versionsOf(st, month).slice(-1)[0] ?? null;
/** Đã chốt = có ít nhất 1 ver. */
export const isLocked = (st: State, month: string) => !!latestVer(st, month);
/** Chỉ mục số giờ của tháng: đã chốt ⇒ ver mới nhất; chưa chốt ⇒ số giờ hiện tại (tạm tính). */
export const idxFor = (st: State, src: MmSource, month: string) => {
  const v = latestVer(st, month);
  return v ? src.asOf(month, v.at) : src.live;
};
/** MM tính từ số giờ hiện tại (làm tròn 2 số lẻ). */
export const liveMmOf = (src: MmSource, p: BizProject, month: string) => roundMm(src.live.mm(p.id, month));
export const verMmOf = (src: MmSource, v: MgmtVersion, p: BizProject, month: string) => roundMm(src.asOf(month, v.at).mm(p.id, month));
/** MM áp dụng: ver mới nhất, chưa chốt ⇒ tạm tính. */
export const mmOf = (st: State, src: MmSource, p: BizProject, month: string) => roundMm(idxFor(st, src, month).mm(p.id, month));
/** Định mức CFO đang nhập cho tháng. */
export const cfoRateOf = (st: State, month: string) => st.rates[month]?.value ?? null;
/** Định mức áp dụng: ver mới nhất (định mức lúc chốt); chưa chốt ⇒ định mức CFO hiện tại. */
export const rateOf = (st: State, month: string) => latestVer(st, month)?.rate ?? cfoRateOf(st, month);
/** CP quản lý phân bổ trên màn này (chưa chốt = tạm tính); null khi chưa có định mức. */
export const allocOf = (st: State, src: MmSource, p: BizProject, month: string) => {
  const r = rateOf(st, month);
  return r === null ? null : Math.round(mmOf(st, src, p, month) * r);
};
/** CP đẩy sang CP tài chính / Báo cáo: chỉ tháng đã chốt (ver mới nhất). */
export const lockedAllocOf = (st: State, src: MmSource, p: BizProject, month: string) => (isLocked(st, month) ? allocOf(st, src, p, month) : null);
/** Tháng chưa kết thúc ⇒ nhân viên còn log giờ. */
export const isOpenMonth = (month: string) => month >= new Date().toISOString().slice(0, 7);

// ---- Ghi ----
/** CFO nhập định mức cho 1 tháng; fillForward ⇒ áp luôn cho các tháng sau trong năm chưa có định mức và chưa chốt. */
export const setRate = (month: string, value: number, note: string, by: MgmtRole, fillForward: boolean): string | null => {
  const d = deny(by, 'editRate');
  if (d) return d;
  if (!Number.isFinite(value) || value <= 0) return 'Định mức phải lớn hơn 0.';
  if (!Number.isInteger(value)) return 'Định mức nhập số nguyên (VNĐ).';
  const year = Number(month.slice(0, 4));
  const targets = [month, ...(fillForward ? monthsOf(year).filter((m) => m > month && !S.rates[m]) : [])];
  const at = new Date().toISOString();
  const rates = { ...S.rates };
  for (const m of targets) rates[m] = { value, note: note.trim() || undefined, by, at };
  const old = S.rates[month]?.value;
  const range = targets.length > 1 ? `${fmtMonth(targets[0])} → ${fmtMonth(targets[targets.length - 1])}` : fmtMonth(month);
  set({
    ...S,
    rates,
    logs: [
      log(by, 'Cập nhật định mức', `${range}: ${old ? `${fmtVnd(old)} → ` : ''}${fmtVnd(value)} VNĐ/MM${isLocked(S, month) ? ` — tháng đã chốt v${latestVer(S, month)!.no}, áp dụng khi chốt ver mới` : ''}`),
      ...S.logs,
    ],
  });
  return null;
};

/** Kế toán chốt số: lấy số giờ 2 nguồn lúc này tạo ver mới của tháng; từ ver 2 phải có lý do. */
export const lockMonth = (month: string, by: MgmtRole, reason: string, src: MmSource, projects: BizProject[]): string | null => {
  const d = deny(by, 'lockMonth');
  if (d) return d;
  if (isOpenMonth(month)) return `Tháng ${fmtMonth(month)} chưa kết thúc — nhân viên còn log giờ, chưa chốt được.`;
  const rate = cfoRateOf(S, month);
  if (rate === null) return `Tháng ${fmtMonth(month)} chưa có định mức — CFO cần nhập định mức trước khi chốt.`;
  const prev = latestVer(S, month);
  if (prev && !reason.trim()) return `Tháng ${fmtMonth(month)} đã có v${prev.no} — chốt lại phải nhập lý do.`;
  const ps = projects.filter(isAllocatable);
  const n = ps.filter((p) => liveMmOf(src, p, month) > 0).length;
  const total = roundMm(ps.reduce((a, p) => a + liveMmOf(src, p, month), 0));
  const v: MgmtVersion = { no: (prev?.no ?? 0) + 1, at: new Date().toISOString(), by, reason: reason.trim(), rate };
  set({
    ...S,
    versions: { ...S.versions, [month]: [...versionsOf(S, month), v] },
    logs: [log(by, 'Chốt số', `${fmtMonth(month)} · v${v.no} — ${n} dự án, ${total} MM, định mức ${fmtVnd(rate)}${v.reason ? ` · ${v.reason}` : ''}`), ...S.logs],
  });
  return null;
};
