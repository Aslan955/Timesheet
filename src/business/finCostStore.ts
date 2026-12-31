/**
 * finCostStore — "CP tài chính" của dự án (Quản trị dự án & Tài chính).
 *
 * Theo từng tháng của dự án (kỳ đầu tiên = tháng bắt đầu dự án, Luỹ kế kỳ trước = 0; dự án Đóng ⇒ dừng ở tháng đóng — D-11):
 *   Dòng tiền thu      = chỉ tiêu Dòng tiền thu (thực tế) của Báo cáo hiệu quả dự án (D-43)
 *   Dòng tiền chi      = CP sản xuất + CP kinh doanh + CP vận hành chung (số thực tế — Báo cáo hiệu quả dự án)
 *                        + CP quản lý phân bổ từ tập đoàn (số MM import × định mức tháng — tab CP quản lý phân bổ) + CP tài chính CÙNG THÁNG (chốt 09/12/2026)
 *   Chênh lệch kỳ này  = Thu − Chi
 *   Luỹ kế cuối kỳ     = Luỹ kế kỳ trước + Chênh lệch kỳ này
 *   CP tài chính       = IF(Luỹ kế cuối kỳ > 0, 0, −Luỹ kế cuối kỳ × Lãi suất tháng)
 *   Lãi suất           = CFO nhập theo mốc "Hiệu lực từ tháng" (tháng / năm, áp từ ngày 01), chung toàn công ty (D-19);
 *                        mỗi tháng 1 mức = mốc gần nhất có tháng hiệu lực ≤ tháng đó, trước mốc đầu ⇒ chưa có lãi suất.
 *
 * CP tài chính nằm trong Dòng tiền chi của chính tháng đó ⇒ công thức vòng; giải dạng đóng (giống Excel bật tính lặp):
 *   X = Luỹ kế kỳ trước + Thu − (các khoản chi khác). X ≥ 0 ⇒ CP tài chính = 0.
 *   X < 0 ⇒ Luỹ kế cuối kỳ = X / (1 − r) và CP tài chính = −X × r / (1 − r)   (r = lãi suất tháng).
 */
import { useSyncExternalStore } from 'react';
import type { BizProject } from './BusinessProjectContext';

export type FinRole = 'Kế toán' | 'CFO' | 'BOD' | 'GĐK';
export const FIN_ROLES: FinRole[] = ['Kế toán', 'CFO', 'BOD', 'GĐK'];
/** Khối của vai trò GĐK trong prototype (hệ thống thật: khối mà người đăng nhập là HOD). */
export const FIN_GDK_DIVISION = 'G1';

// ---- Phân quyền (key đề xuất theo quy ước PermissionNames.cs) ----
export type FinPerm = 'view' | 'viewAll' | 'editRate' | 'importMgmt' | 'export';
export const FIN_PERMS: { key: FinPerm; code: string; label: string; desc: string }[] = [
  { key: 'view', code: 'FinanceCost.View', label: 'Xem (khối phụ trách)', desc: 'Vào màn, xem CP tài chính các dự án thuộc khối mình phụ trách.' },
  { key: 'viewAll', code: 'FinanceCost.ViewAll', label: 'Xem toàn công ty', desc: 'Xem mọi khối, mọi dự án.' },
  { key: 'editRate', code: 'FinanceCost.EditRate', label: 'Nhập / sửa lãi suất & định mức', desc: 'Thêm / sửa / xoá mốc lãi suất; nhập / sửa định mức CP quản lý phân bổ (VNĐ / MM) theo tháng.' },
  { key: 'importMgmt', code: 'FinanceCost.ImportMgmt', label: 'Import CP quản lý phân bổ', desc: 'Import / xoá số MM của dự án theo tháng (CP quản lý phân bổ = số MM × định mức tháng).' },
  { key: 'export', code: 'FinanceCost.Export', label: 'Xuất Excel', desc: 'Xuất Excel bảng tổng hợp và bảng chi tiết dự án.' },
];
export const finPermOf = (k: FinPerm) => FIN_PERMS.find((x) => x.key === k)!;
export type FinPermMatrix = Record<FinRole, FinPerm[]>;
export const DEFAULT_FIN_PERMS: FinPermMatrix = {
  'Kế toán': ['viewAll', 'importMgmt', 'export'],
  CFO: ['viewAll', 'editRate', 'export'],
  BOD: ['viewAll', 'export'],
  GĐK: ['view', 'export'],
};

/** Mốc lãi suất: áp từ ngày `from` cho tới mốc kế tiếp. */
export interface FinRate {
  from: string; // YYYY-MM-DD
  rate: number; // %/tháng
  note: string;
  by: FinRole;
  at: string;
}
export interface FinLog {
  at: string;
  by: FinRole;
  action: string;
  detail: string;
}
/** Dự án có mã (đã cấp mã) mới tính CP quản lý phân bổ / CP tài chính. */
export const isAllocatable = (p: BizProject) => !!p.masterCode && p.status !== 'Chờ duyệt mã' && p.status !== 'Reject';

/** Số MM của dự án × tháng do Kế toán import; CP quản lý phân bổ = số MM × định mức tháng theo Loại (D-37, D-46, D-48). */
export interface FinMgmtImport {
  code: string; // mã dự án
  month: string; // YYYY-MM
  mm: number; // số MM (tối đa 2 số lẻ)
  kind: NormKind;
  note: string;
  file: string;
  by: FinRole;
  at: string;
}
/** Loại của dự án × tháng, Kế toán khai ở cột Loại khi import (D-48): Nội bộ = ngồi tại VP · Staffing. Mỗi tháng giữ loại riêng ⇒ đổi loại chỉ áp từ tháng đổi. */
export type NormKind = 'vp' | 'staffing';
export const NORM_KINDS: { key: NormKind; label: string }[] = [
  { key: 'vp', label: 'Nội bộ' },
  { key: 'staffing', label: 'Staffing' },
];
export const normKindLabel = (k: NormKind) => NORM_KINDS.find((x) => x.key === k)!.label;
/** 2 mức VNĐ / MM của 1 tháng — mỗi mức chung cho mọi dự án cùng loại, CFO nhập. */
export type NormValues = Record<NormKind, number>;
export interface FinNorm {
  value: NormValues;
  note: string;
  by: FinRole;
  at: string;
}
interface State {
  rates: FinRate[];
  perms: FinPermMatrix;
  logs: FinLog[];
  mgmtImports: FinMgmtImport[];
  importLogs: FinLog[];
  /** Định mức VNĐ / MM theo tháng 'YYYY-MM'. */
  norms: Record<string, FinNorm>;
}

/** Số MM import mẫu: 7 dự án × 01–08/2026 (số giả, không phải dữ liệu thật). */
const SEED_IMPORTS: FinMgmtImport[] = (
  [
    ['022.061', 1.6],
    ['045.112', 1.1],
    ['045.118', 0.9],
    ['038.355', 0.75],
    ['061.015', 1.3],
    ['010.530', 0.6],
    ['055.010', 0.8],
  ] as const
).flatMap(([code, base], i) =>
  ['01', '02', '03', '04', '05', '06', '07', '08'].map((mo, j) => ({
    code,
    month: `2026-${mo}`,
    mm: Math.round((base + ((i * 3 + j * 7) % 9) * 0.05) * 100) / 100,
    kind: (code === '038.355' ? 'staffing' : 'vp') as NormKind,
    note: '',
    file: 'MM_T01-T08_2026.xlsx',
    by: 'Kế toán' as FinRole,
    at: '2026-09-05T03:00:00.000Z',
  })),
);
/** Định mức mẫu (số giả): Nội bộ 24 triệu, từ 07/2026 26 triệu; Staffing 10 triệu, từ 07/2026 11 triệu. */
const SEED_NORMS: Record<string, FinNorm> = Object.fromEntries(
  ['01', '02', '03', '04', '05', '06', '07', '08'].map((mo) => [`2026-${mo}`, { value: +mo >= 7 ? { vp: 26_000_000, staffing: 11_000_000 } : { vp: 24_000_000, staffing: 10_000_000 }, note: '', by: 'CFO' as FinRole, at: '2026-09-05T03:00:00.000Z' }]),
);

let S: State = {
  rates: [
    { from: '2025-01-01', rate: 0.8, note: 'Lãi suất vay vốn lưu động 2025', by: 'CFO', at: '2025-01-03T08:00:00.000Z' },
    { from: '2026-01-01', rate: 0.75, note: 'Điều chỉnh theo hạn mức tín dụng 2026', by: 'CFO', at: '2026-01-05T08:00:00.000Z' },
    { from: '2026-07-01', rate: 0.7, note: 'Ngân hàng giảm lãi suất từ 07/2026', by: 'CFO', at: '2026-06-28T08:00:00.000Z' },
  ],
  perms: DEFAULT_FIN_PERMS,
  logs: [
    { at: '2026-06-28T08:00:00.000Z', by: 'CFO', action: 'Thêm mốc lãi suất', detail: 'Từ 07/2026: 0.7%/tháng' },
    { at: '2026-01-05T08:00:00.000Z', by: 'CFO', action: 'Thêm mốc lãi suất', detail: 'Từ 01/2026: 0.75%/tháng' },
    { at: '2025-01-03T08:00:00.000Z', by: 'CFO', action: 'Thêm mốc lãi suất', detail: 'Từ 01/2025: 0.8%/tháng' },
  ],
  mgmtImports: SEED_IMPORTS,
  norms: SEED_NORMS,
  importLogs: [
    { at: '2026-09-05T03:00:00.000Z', by: 'Kế toán', action: 'Import số MM', detail: `File MM_T01-T08_2026.xlsx · ${SEED_IMPORTS.length} dòng (${SEED_IMPORTS.length} mới, 0 ghi đè) · tháng 01/2026 → 08/2026` },
  ],
};
const SUBS = new Set<() => void>();
const set = (next: State) => {
  S = next;
  SUBS.forEach((f) => f());
};
export const useFinCost = () => useSyncExternalStore((cb) => (SUBS.add(cb), () => void SUBS.delete(cb)), () => S);
export type FinState = State;

export const fmtMonth = (m: string) => (m ? `${m.slice(5, 7)}/${m.slice(0, 4)}` : '—');
export const fmtRate = (r: number | null) => (r === null ? '—' : `${r.toLocaleString('en-US', { maximumFractionDigits: 4 })}%`);
export const fmtDate = (d: string) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '—');
/** Tháng / ngày hiện tại (prototype: theo đồng hồ máy). */
export const currentMonth = () => new Date().toISOString().slice(0, 7);
export const today = () => new Date().toISOString().slice(0, 10);
export const addDay = (d: string, n: number) => {
  const x = new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)) + n));
  return x.toISOString().slice(0, 10);
};
export const addMonth = (m: string, n: number) => {
  const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
export const monthRange = (from: string, to: string) => {
  const out: string[] = [];
  for (let m = from; m <= to; m = addMonth(m, 1)) out.push(m);
  return out;
};

// ---- Quyền ----
export const finCan = (st: State, role: FinRole, perm: FinPerm) => st.perms[role].includes(perm);
export const finCanView = (st: State, role: FinRole) => finCan(st, role, 'view') || finCan(st, role, 'viewAll');
/** null = xem mọi khối; ngược lại chỉ khối phụ trách. */
export const finViewDivision = (st: State, role: FinRole): string | null => (finCan(st, role, 'viewAll') ? null : FIN_GDK_DIVISION);
export const finDenyMsg = (role: FinRole, perm: FinPerm) => `Vai trò ${role} chưa có quyền "${finPermOf(perm).label}" (${finPermOf(perm).code}).`;
export const setFinPerm = (role: FinRole, perm: FinPerm, on: boolean) => {
  const cur = S.perms[role].filter((p) => p !== perm);
  set({ ...S, perms: { ...S.perms, [role]: on ? [...cur, perm] : cur } });
};
export const resetFinPerms = () => set({ ...S, perms: DEFAULT_FIN_PERMS });

// ---- CP quản lý phân bổ = số MM import × định mức tháng (D-37) ----
const mgmtKey = (code: string, month: string) => `${code}|${month}`;
/** Dòng số MM đã import của dự án × tháng; chưa import ⇒ null. */
export const importedMmOf = (st: State, code: string, month: string): FinMgmtImport | null =>
  st.mgmtImports.find((x) => x.code === code && x.month === month) ?? null;
/** Định mức (VNĐ / MM) của tháng theo loại; chưa nhập ⇒ null. */
export const normOf = (st: State, month: string, kind: NormKind): number | null => st.norms[month]?.value[kind] ?? null;
const sameNorm = (a: NormValues | undefined, b: NormValues) => !!a && a.vp === b.vp && a.staffing === b.staffing;
export const normText = (v: NormValues) => NORM_KINDS.map((k) => `${k.label} ${v[k.key].toLocaleString('en-US')}`).join(' · ');
/** Các tháng đã qua mà lần lưu này đổi mức đã có ⇒ bắt buộc lý do. */
export const normPastChanged = (st: State, months: string[], value: NormValues) => months.filter((m) => m < currentMonth() && st.norms[m] && !sameNorm(st.norms[m].value, value));
/** CP quản lý phân bổ của dự án × tháng = số MM × định mức tháng của Loại đã khai, làm tròn về đồng; thiếu số MM hoặc định mức ⇒ null (tính 0). */
export const importedMgmtOf = (st: State, code: string, month: string): number | null => {
  const x = st.mgmtImports.find((r) => r.code === code && r.month === month);
  const n = x ? normOf(st, month, x.kind) : null;
  return !x || n === null ? null : Math.round(x.mm * n);
};
export interface MgmtImportRow {
  code: string;
  month: string;
  mm: number;
  kind: NormKind;
  note: string;
}
/** Import: ghi đè theo dự án × tháng có trong file, dự án × tháng khác giữ nguyên (D-32). Trả { added, replaced }. */
export const importMgmt = (rows: MgmtImportRow[], file: string, by: FinRole): { added: number; replaced: number } | string => {
  if (!finCan(S, by, 'importMgmt')) return finDenyMsg(by, 'importMgmt');
  const at = new Date().toISOString();
  const map = new Map(S.mgmtImports.map((x) => [mgmtKey(x.code, x.month), x]));
  let added = 0;
  let replaced = 0;
  rows.forEach((r) => {
    const k = mgmtKey(r.code, r.month);
    if (map.has(k)) replaced++;
    else added++;
    map.set(k, { ...r, file, by, at });
  });
  const months = [...new Set(rows.map((r) => r.month))].sort();
  const total = rows.reduce((a, r) => a + r.mm, 0);
  set({
    ...S,
    mgmtImports: [...map.values()].sort((a, b) => b.month.localeCompare(a.month) || a.code.localeCompare(b.code)),
    importLogs: [
      log(by, 'Import số MM', `File ${file} · ${rows.length} dòng (${added} mới, ${replaced} ghi đè) · tháng ${months.map(fmtMonth).join(', ')} · tổng ${fmtMm(total)} MM (${NORM_KINDS.map((k) => `${k.label} ${fmtMm(rows.filter((r) => r.kind === k.key).reduce((a, r) => a + r.mm, 0))}`).join(' · ')})`),
      ...S.importLogs,
    ],
  });
  return { added, replaced };
};
export const removeMgmtImport = (code: string, month: string, by: FinRole): string | null => {
  if (!finCan(S, by, 'importMgmt')) return finDenyMsg(by, 'importMgmt');
  const x = S.mgmtImports.find((r) => r.code === code && r.month === month);
  if (!x) return null;
  set({
    ...S,
    mgmtImports: S.mgmtImports.filter((r) => r !== x),
    importLogs: [log(by, 'Xoá số MM', `${code} · ${fmtMonth(month)}: ${fmtMm(x.mm)} MM (${normKindLabel(x.kind)})`), ...S.importLogs],
  });
  return null;
};
export const fmtMm = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const NORM_REASON_MSG = 'Thay đổi định mức tháng đã qua làm đổi CP quản lý phân bổ / CP tài chính — bắt buộc nhập lý do điều chỉnh.';
/** CFO nhập định mức cho các tháng from…to (YYYY-MM). Tháng đã qua mà đổi số ⇒ bắt buộc lý do. Trả lỗi hoặc null. */
export const saveNorm = (from: string, to: string, value: NormValues, note: string, by: FinRole, reason = ''): string | null => {
  if (!finCan(S, by, 'editRate')) return finDenyMsg(by, 'editRate');
  if (!/^\d{4}-\d{2}$/.test(from) || !/^\d{4}-\d{2}$/.test(to)) return 'Chọn tháng áp dụng.';
  if (to < from) return 'Đến tháng không được trước Từ tháng.';
  for (const k of NORM_KINDS) {
    const v = value[k.key];
    if (!Number.isFinite(v) || v <= 0) return `Định mức ${k.label} phải lớn hơn 0.`;
    if (!Number.isInteger(v)) return `Định mức ${k.label} nhập số nguyên (VNĐ / MM).`;
    if (v > 1_000_000_000) return `Định mức ${k.label} quá lớn.`;
  }
  const months = monthRange(from, to);
  if (months.length > 60) return 'Tối đa 60 tháng mỗi lần nhập.';
  const changed = months.filter((m) => !sameNorm(S.norms[m]?.value, value));
  if (!changed.length && months.every((m) => S.norms[m]?.note === note.trim())) return null;
  const past = normPastChanged(S, months, value);
  if (past.length && !reason.trim()) return NORM_REASON_MSG;
  const norms = { ...S.norms };
  const at = new Date().toISOString();
  months.forEach((m) => (norms[m] = { value, note: note.trim(), by, at }));
  const old = S.norms[from]?.value;
  set({
    ...S,
    norms,
    importLogs: [
      log(by, old === undefined ? 'Nhập định mức' : 'Sửa định mức', `${fmtMonth(from)}${to !== from ? `–${fmtMonth(to)}` : ''}: ${old !== undefined ? `${normText(old)} → ` : ''}${normText(value)} VNĐ/MM${note.trim() ? ` · ${note.trim()}` : ''}${past.length ? ` · Tính lại CP tháng ${fmtMonth(past[0])}${past.length > 1 ? `–${fmtMonth(past[past.length - 1])}` : ''} · Lý do: ${reason.trim()}` : ''}`),
      ...S.importLogs,
    ],
  });
  return null;
};
export const removeNorm = (month: string, by: FinRole, reason = ''): string | null => {
  if (!finCan(S, by, 'editRate')) return finDenyMsg(by, 'editRate');
  const old = S.norms[month];
  if (!old) return null;
  const isPast = month < currentMonth();
  if (isPast && !reason.trim()) return NORM_REASON_MSG;
  const norms = { ...S.norms };
  delete norms[month];
  set({ ...S, norms, importLogs: [log(by, 'Xoá định mức', `${fmtMonth(month)}: ${normText(old.value)} VNĐ/MM${isPast ? ` · Tính lại CP tháng ${fmtMonth(month)} · Lý do: ${reason.trim()}` : ''}`), ...S.importLogs] });
  return null;
};

// ---- Lãi suất ----
const sortRates = (xs: FinRate[]) => [...xs].sort((a, b) => a.from.localeCompare(b.from));
/** Lãi suất có hiệu lực tại ngày `day` (mốc gần nhất có from ≤ day); chưa có ⇒ null. */
export const rateOn = (rates: FinRate[], day: string): number | null => {
  let r: number | null = null;
  for (const x of sortRates(rates)) if (x.from <= day) r = x.rate;
  return r;
};
/** Lãi suất tháng = mốc gần nhất có tháng hiệu lực ≤ tháng (mốc áp từ ngày 01 — D-19); trước mốc đầu ⇒ null. */
export const rateAt = (rates: FinRate[], month: string): number | null => rateOn(rates, `${month}-01`);
const log = (by: FinRole, action: string, detail: string): FinLog => ({ at: new Date().toISOString(), by, action, detail });

/** Các tháng ĐÃ QUA bị tính lại khi thêm / sửa / xoá mốc ngày `from` (tháng của `from` đến tháng còn chịu ảnh hưởng trước mốc kế tiếp, tối đa tháng trước tháng hiện tại); null = không đụng kỳ đã qua. */
export const pastMonthsOf = (rates: FinRate[], from: string): [string, string] | null => {
  const cur = currentMonth();
  const m = from.slice(0, 7);
  if (!from || m >= cur) return null;
  const next = sortRates(rates).find((x) => x.from > from);
  const nextEnd = next ? (next.from.endsWith('-01') ? addMonth(next.from.slice(0, 7), -1) : next.from.slice(0, 7)) : null;
  const end = nextEnd && nextEnd < cur ? nextEnd : addMonth(cur, -1);
  return [m, end];
};
const recalcNote = (r: [string, string] | null, reason: string) =>
  r ? ` · Tính lại CP tài chính ${fmtMonth(r[0])}${r[1] !== r[0] ? `–${fmtMonth(r[1])}` : ''} · Lý do: ${reason.trim()}` : '';
const REASON_MSG = 'Thay đổi ảnh hưởng kỳ đã qua — bắt buộc nhập lý do điều chỉnh.';

/** Thêm mốc lãi suất (trùng tháng hiệu lực ⇒ thay mốc đó). Đụng kỳ đã qua ⇒ bắt buộc lý do. Trả lỗi hoặc null. */
export const saveRate = (from: string, rate: number, note: string, by: FinRole, reason = ''): string | null => {
  if (!finCan(S, by, 'editRate')) return finDenyMsg(by, 'editRate');
  if (!/^\d{4}-\d{2}-01$/.test(from)) return 'Chọn tháng hiệu lực.'; // mốc hiệu lực theo tháng / năm — áp từ ngày 01
  if (!(rate > 0) || rate >= 100) return 'Lãi suất phải lớn hơn 0 và nhỏ hơn 100%/tháng.'; // không đặt trần nghiệp vụ; < 100 để công thức chia (1 − r) có nghĩa
  if (Math.abs(Math.round(rate * 10_000) - rate * 10_000) > 1e-6) return 'Lãi suất tối đa 4 chữ số thập phân.';
  const old = S.rates.find((x) => x.from === from);
  if (old && old.rate === rate && old.note === note.trim()) return null;
  const past = old?.rate === rate ? null : pastMonthsOf(S.rates, from); // chỉ sửa ghi chú ⇒ không tính lại
  if (past && !reason.trim()) return REASON_MSG;
  const rates = sortRates([...S.rates.filter((x) => x.from !== from), { from, rate, note: note.trim(), by, at: new Date().toISOString() }]);
  set({
    ...S,
    rates,
    logs: [
      log(by, old ? 'Sửa mốc lãi suất' : 'Thêm mốc lãi suất', `Từ ${fmtMonth(from.slice(0, 7))}: ${old ? `${fmtRate(old.rate)} → ` : ''}${fmtRate(rate)}/tháng${note.trim() ? ` · ${note.trim()}` : ''}${recalcNote(past, reason)}`),
      ...S.logs,
    ],
  });
  return null;
};
export const removeRate = (from: string, by: FinRole, reason = ''): string | null => {
  if (!finCan(S, by, 'editRate')) return finDenyMsg(by, 'editRate');
  const old = S.rates.find((x) => x.from === from);
  if (!old) return null;
  const past = pastMonthsOf(S.rates, from);
  if (past && !reason.trim()) return REASON_MSG;
  set({ ...S, rates: S.rates.filter((x) => x.from !== from), logs: [log(by, 'Xoá mốc lãi suất', `Từ ${fmtMonth(from.slice(0, 7))}: ${fmtRate(old.rate)}/tháng${recalcNote(past, reason)}`), ...S.logs] });
  return null;
};

// ---- Công thức (thuần, dùng chung cho dự án thật và bảng đối chiếu hình minh họa) ----
export interface FlowInput {
  month: string;
  thu: number;
  /** Các khoản chi không gồm CP tài chính. */
  sx: number;
  kd: number;
  vh: number;
  mgmt: number;
  rate: number | null; // %/tháng
}
export interface FlowRow extends FlowInput {
  /** CP tài chính tính lần 1 — trên luỹ kế chưa gồm lãi tháng này (chỉ để trình bày; số dùng là fin). */
  fin1: number;
  chi: number;
  open: number;
  diff: number;
  close: number;
  fin: number;
}
/** Tính chuỗi tháng: CP tài chính cộng vào Dòng tiền chi cùng tháng, giải vòng lặp dạng đóng (xem đầu file). */
export const computeFlow = (inputs: FlowInput[], round: (n: number) => number = Math.round): FlowRow[] => {
  let open = 0;
  return inputs.map((x) => {
    const base = x.sx + x.kd + x.vh + x.mgmt;
    const pre = open + x.thu - base; // luỹ kế cuối kỳ trước khi tính CP tài chính
    const r = x.rate === null ? 0 : x.rate / 100;
    const fin = pre >= 0 || !r ? 0 : round((-pre * r) / (1 - r)) || 0;
    const fin1 = pre >= 0 || !r ? 0 : round(-pre * r) || 0;
    const chi = base + fin;
    const diff = x.thu - chi;
    const close = open + diff;
    const row: FlowRow = { ...x, chi, open, diff, close, fin1, fin };
    open = close;
    return row;
  });
};

/** Nguồn số liệu tháng của 1 dự án (các màn khác cung cấp). */
export interface FinSources {
  /** CP quản lý phân bổ từ tập đoàn của dự án trong tháng. */
  // @an-giao-dien TRƯỜNG: không hiện trên giao diện — chỉ dùng trong logic (finCostStore.ts).
  mgmtOf: (p: BizProject, month: string) => number;
}
/** Tháng đầu của dự án = tháng bắt đầu (sớm hơn nếu đã có thu / chi trước đó). */
export const firstMonthOf = (p: BizProject) => [p.startDate.slice(0, 7), ...p.actual.map((r) => r.month)].filter(Boolean).sort()[0];
/** Tháng bắt đầu tính CP tài chính: có số MM trước tháng đầu dự án ⇒ lùi về tháng đó (D-51). */
export const flowStartOf = (st: State, p: BizProject) =>
  [firstMonthOf(p), ...st.mgmtImports.filter((x) => x.code === p.masterCode && x.mm > 0).map((x) => x.month)].filter(Boolean).sort()[0];
/** Tháng đóng của dự án trạng thái Đóng (D-11); Pending / Bảo hành vẫn tính tiếp ⇒ null. */
export const closedMonthOf = (p: BizProject): string | null => (p.status === 'Kết thúc' && p.closedAt ? p.closedAt.slice(0, 7) : null);
/** Tháng cuối có thu / chi phát sinh sau tháng đóng (≤ tháng chốt số); không có ⇒ null. */
export const postCloseEndOf = (p: BizProject, to: string): string | null => {
  const c = closedMonthOf(p);
  if (!c || c >= to) return null;
  const ms = p.actual.filter((r) => r.month > c && r.month <= to && (r.cashIn || r.costSx || r.costKd || r.costChung || r.costAlloc)).map((r) => r.month);
  return ms.length ? ms.sort()[ms.length - 1] : null;
};
/** Tháng kết thúc tính = min(tháng chốt số, tháng đóng dự án); có phát sinh sau đóng ⇒ tính tiếp đến tháng phát sinh cuối (D-27). */
export const flowEndOf = (p: BizProject, to: string) => {
  const c = closedMonthOf(p);
  return c && c < to ? postCloseEndOf(p, to) || c : to;
};
/**
 * Tháng chốt số = Chốt số đến của chỉ tiêu Chi phí (D-16): tháng lớn nhất có sổ Chi thực tế
 * (hoặc số chi sản xuất / kinh doanh / chung trên số thực tế) ở bất kỳ dự án nào.
 */
export const costCutoffOf = (projects: Pick<BizProject, 'actual'>[], costMonths: string[] = []) =>
  [...costMonths, ...projects.flatMap((p) => p.actual.filter((r) => r.costSx || r.costKd || r.costChung).map((r) => r.month))].reduce((m, x) => (x > m ? x : m), '');
/** Chuỗi tháng của dự án từ tháng đầu đến `flowEndOf` (Luỹ kế kỳ trước của tháng đầu = 0). */
export const projectFlow = (st: State, p: BizProject, src: FinSources, to: string): FlowRow[] => {
  const from = flowStartOf(st, p);
  const end = flowEndOf(p, to);
  if (!from || !end || from > end) return [];
  const act = new Map(p.actual.map((r) => [r.month, r]));
  const inputs = monthRange(from, end).map((m): FlowInput => {
    const a = act.get(m);
    return {
      month: m,
      thu: a?.cashIn || 0,
      sx: a?.costSx || 0,
      kd: a?.costKd || 0,
      vh: (a?.costChung || 0) + (a?.costAlloc || 0),
      mgmt: src.mgmtOf(p, m),
      rate: rateAt(st.rates, m),
    };
  });
  return computeFlow(inputs);
};
