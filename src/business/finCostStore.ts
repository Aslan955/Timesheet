/**
 * finCostStore — "CP tài chính" của dự án (Quản trị dự án & Tài chính).
 *
 * Theo từng tháng của dự án (kỳ đầu tiên = tháng bắt đầu dự án, Luỹ kế kỳ trước = 0; dự án Đóng ⇒ dừng ở tháng đóng — D-11):
 *   Dòng tiền thu      = số thực tế Dòng tiền thu của Báo cáo hiệu quả dự án (lần thu ở Công nợ phải thu + sổ Dòng tiền thu đã import — D-12)
 *   Dòng tiền chi      = CP sản xuất + CP kinh doanh + CP vận hành chung (số thực tế — Báo cáo hiệu quả dự án)
 *                        + CP quản lý phân bổ từ tập đoàn (màn CP quản lý phân bổ) + CP tài chính CÙNG THÁNG (chốt 09/12/2026)
 *   Chênh lệch kỳ này  = Thu − Chi
 *   Luỹ kế cuối kỳ     = Luỹ kế kỳ trước + Chênh lệch kỳ này
 *   CP tài chính       = IF(Luỹ kế cuối kỳ > 0, 0, −Luỹ kế cuối kỳ × Lãi suất tháng)
 *   Lãi suất           = CFO nhập theo mốc hiệu lực (theo NGÀY), chung toàn công ty; chỉ áp từ ngày hiệu lực trở đi.
 *                        Tháng có mốc đổi giữa tháng ⇒ lãi suất tháng = bình quân theo số ngày áp từng mức.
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
  { key: 'editRate', code: 'FinanceCost.EditRate', label: 'Nhập / sửa lãi suất', desc: 'Thêm mốc lãi suất mới, sửa / xoá mốc lãi suất.' },
  { key: 'importMgmt', code: 'FinanceCost.ImportMgmt', label: 'Import CP quản lý phân bổ', desc: 'Import / xoá số CP quản lý phân bổ từ tập đoàn theo dự án × tháng (giai đoạn chưa có số của màn CP quản lý phân bổ).' },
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
/** Số CP quản lý phân bổ từ tập đoàn do Kế toán import (dự án × tháng) — dùng khi tháng đó chưa có ver chốt ở màn CP quản lý phân bổ. */
export interface FinMgmtImport {
  code: string; // mã dự án
  month: string; // YYYY-MM
  amount: number; // VNĐ
  note: string;
  file: string;
  by: FinRole;
  at: string;
}
interface State {
  rates: FinRate[];
  perms: FinPermMatrix;
  logs: FinLog[];
  mgmtImports: FinMgmtImport[];
  importLogs: FinLog[];
  /** Prototype: giả lập màn CP quản lý phân bổ đã có ver chốt hay chưa (go-live giai đoạn 1: chưa). */
  mgmtModuleOn: boolean;
}

/** Số import mẫu: 6 dự án × 01–08/2026 (số giả, không phải dữ liệu thật). */
const SEED_IMPORTS: FinMgmtImport[] = (
  [
    ['022.061', 38_000_000],
    ['045.112', 26_000_000],
    ['045.118', 21_500_000],
    ['038.355', 18_000_000],
    ['061.015', 32_000_000],
    ['010.530', 14_500_000],
  ] as const
).flatMap(([code, base], i) =>
  ['01', '02', '03', '04', '05', '06', '07', '08'].map((mo, j) => ({
    code,
    month: `2026-${mo}`,
    amount: base + ((i * 3 + j * 7) % 9) * 500_000,
    note: '',
    file: 'CP_quan_ly_phan_bo_T01-T08_2026.xlsx',
    by: 'Kế toán' as FinRole,
    at: '2026-09-05T03:00:00.000Z',
  })),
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
  importLogs: [
    { at: '2026-09-05T03:00:00.000Z', by: 'Kế toán', action: 'Import CP quản lý phân bổ', detail: `File CP_quan_ly_phan_bo_T01-T08_2026.xlsx · ${SEED_IMPORTS.length} dòng (${SEED_IMPORTS.length} mới, 0 ghi đè) · tháng 01/2026 → 08/2026` },
  ],
  mgmtModuleOn: false,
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
const daysIn = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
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

// ---- CP quản lý phân bổ import (D-32) ----
const mgmtKey = (code: string, month: string) => `${code}|${month}`;
/** Số import của dự án × tháng; chưa import ⇒ null. */
export const importedMgmtOf = (st: State, code: string, month: string): number | null =>
  st.mgmtImports.find((x) => x.code === code && x.month === month)?.amount ?? null;
export interface MgmtImportRow {
  code: string;
  month: string;
  amount: number;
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
  const total = rows.reduce((a, r) => a + r.amount, 0);
  set({
    ...S,
    mgmtImports: [...map.values()].sort((a, b) => b.month.localeCompare(a.month) || a.code.localeCompare(b.code)),
    importLogs: [
      log(by, 'Import CP quản lý phân bổ', `File ${file} · ${rows.length} dòng (${added} mới, ${replaced} ghi đè) · tháng ${months.map(fmtMonth).join(', ')} · tổng ${total.toLocaleString('en-US')} VNĐ`),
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
    importLogs: [log(by, 'Xoá số import', `${code} · ${fmtMonth(month)}: ${x.amount.toLocaleString('en-US')} VNĐ`), ...S.importLogs],
  });
  return null;
};
export const setMgmtModuleOn = (on: boolean) => set({ ...S, mgmtModuleOn: on });

// ---- Lãi suất ----
const sortRates = (xs: FinRate[]) => [...xs].sort((a, b) => a.from.localeCompare(b.from));
/** Lãi suất có hiệu lực tại ngày `day` (mốc gần nhất có from ≤ day); chưa có ⇒ null. */
export const rateOn = (rates: FinRate[], day: string): number | null => {
  let r: number | null = null;
  for (const x of sortRates(rates)) if (x.from <= day) r = x.rate;
  return r;
};
export interface RateSegment {
  from: string;
  to: string;
  days: number;
  rate: number | null;
}
/** Các đoạn ngày trong tháng theo mức lãi suất đang áp. */
export const rateSegments = (rates: FinRate[], month: string): RateSegment[] => {
  const out: RateSegment[] = [];
  for (let i = 1; i <= daysIn(month); i++) {
    const d = `${month}-${String(i).padStart(2, '0')}`;
    const r = rateOn(rates, d);
    const last = out[out.length - 1];
    if (last && last.rate === r) (last.to = d), last.days++;
    else out.push({ from: d, to: d, days: 1, rate: r });
  }
  return out;
};
/** Lãi suất tháng: 1 mức ⇒ mức đó; đổi giữa tháng ⇒ bình quân theo số ngày (ngày chưa có lãi suất tính 0). Cả tháng chưa có ⇒ null. */
export const rateAt = (rates: FinRate[], month: string): number | null => {
  const seg = rateSegments(rates, month);
  if (seg.every((x) => x.rate === null)) return null;
  if (seg.length === 1) return seg[0].rate;
  const total = seg.reduce((a, x) => a + x.days, 0);
  return Math.round((seg.reduce((a, x) => a + (x.rate || 0) * x.days, 0) / total) * 1e6) / 1e6;
};
/** Diễn giải lãi suất tháng có đổi giữa tháng; 1 mức ⇒ ''. */
export const rateMixText = (rates: FinRate[], month: string) => {
  const seg = rateSegments(rates, month);
  if (seg.length < 2) return '';
  const parts = seg.map((x) => `${fmtRate(x.rate ?? 0)} × ${x.days} ngày (${fmtDate(x.from).slice(0, 5)}–${fmtDate(x.to).slice(0, 5)})`);
  return `${fmtMonth(month)}: (${parts.join(' + ')}) ÷ ${daysIn(month)} ngày = ${fmtRate(rateAt(rates, month))}`;
};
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
    const chi = base + fin;
    const diff = x.thu - chi;
    const close = open + diff;
    const row: FlowRow = { ...x, chi, open, diff, close, fin };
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
  const from = firstMonthOf(p);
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
