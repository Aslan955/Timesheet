/**
 * pnl — tính toán cho "Báo cáo lãi lỗ" (PnlPage): lãi lỗ quản trị theo TỪNG THÁNG, theo khối (yêu cầu Kế toán 29/12/2026).
 *
 * Nguồn số liệu — dùng chung với Báo cáo hiệu quả dự án, không nhập lại lần hai:
 *   1. Doanh thu            = doanh thu chưa thuế của Công nợ phải thu, theo tháng của Ngày hóa đơn (không tính Dự thu)
 *   2. Chi phí sản xuất     = Kế toán import sổ Chi thực tế, cột Sản xuất
 *   3. Chi phí kinh doanh   = Kế toán import sổ Chi thực tế, cột CP bán hàng
 *   4. Chi phí vận hành chung = Kế toán import theo khối × tháng (gồm cả cột Chi phí chung của sổ Chi thực tế nếu file cũ có)
 *   5. Chi phí tài chính    = hệ thống tính (màn CP tài chính)
 *   6. Chi phí quản lý (phân bổ BO) = số MM import × định mức tháng (màn CP tài chính › CP quản lý phân bổ)
 *
 *   Lợi nhuận gộp           = 1 − 2
 *   LN trước chi phí tài chính = Lợi nhuận gộp − 4 − 3 − 6
 *   Tổng chi phí            = 2 + 3 + 4 + 5 + 6
 *   Lợi nhuận trước thuế quản trị = 1 − Tổng chi phí
 *
 * Khối = khối của dự án (không theo khối thực hiện của từng mã), khớp các báo cáo khác.
 */
import { BizProject, DIVISIONS, VhcSheet } from './BusinessProjectContext';

export interface Pnl {
  revenue: number;
  sx: number;
  vhc: number;
  kd: number;
  mgmt: number;
  fin: number;
}
export const emptyPnl = (): Pnl => ({ revenue: 0, sx: 0, vhc: 0, kd: 0, mgmt: 0, fin: 0 });
export const addPnl = (a: Pnl, b: Pnl): Pnl => ({ revenue: a.revenue + b.revenue, sx: a.sx + b.sx, vhc: a.vhc + b.vhc, kd: a.kd + b.kd, mgmt: a.mgmt + b.mgmt, fin: a.fin + b.fin });
export const sumPnl = (xs: Pnl[]) => xs.reduce(addPnl, emptyPnl());

export const grossOf = (p: Pnl) => p.revenue - p.sx;
export const beforeFinOf = (p: Pnl) => grossOf(p) - p.vhc - p.kd - p.mgmt;
export const costOfPnl = (p: Pnl) => p.sx + p.vhc + p.kd + p.mgmt + p.fin;
export const ebtOf = (p: Pnl) => p.revenue - costOfPnl(p);
const over = (n: number, d: number) => (d ? n / d : null);

/** Các dòng của bảng lãi lỗ, đúng thứ tự mẫu của Kế toán. */
export type PnlKey = keyof Pnl | 'gross' | 'grossPct' | 'beforeFin' | 'total' | 'ebt' | 'ebtPct';
export interface PnlLine {
  key: PnlKey;
  label: string;
  kind: 'item' | 'sum' | 'pct' | 'result';
  tip: string;
  get: (p: Pnl) => number | null;
}
export const PNL_LINES: PnlLine[] = [
  { key: 'revenue', label: 'Doanh thu', kind: 'item', tip: 'Doanh thu chưa thuế của các hóa đơn có Ngày hóa đơn trong tháng (Công nợ phải thu, không tính Dự thu)', get: (p) => p.revenue },
  { key: 'sx', label: 'Chi phí sản xuất', kind: 'item', tip: 'Kế toán import: sổ Chi thực tế, cột Sản xuất', get: (p) => p.sx },
  { key: 'gross', label: 'Lợi nhuận gộp', kind: 'sum', tip: '= Doanh thu − Chi phí sản xuất', get: grossOf },
  { key: 'grossPct', label: 'Tỷ suất lợi nhuận gộp', kind: 'pct', tip: '= Lợi nhuận gộp ÷ Doanh thu', get: (p) => over(grossOf(p), p.revenue) },
  { key: 'vhc', label: 'Chi phí vận hành chung', kind: 'item', tip: 'Kế toán import theo từng khối, từng tháng', get: (p) => p.vhc },
  { key: 'kd', label: 'Chi phí kinh doanh', kind: 'item', tip: 'Kế toán import: sổ Chi thực tế, cột CP bán hàng', get: (p) => p.kd },
  { key: 'mgmt', label: 'Chi phí quản lý (phân bổ BO)', kind: 'item', tip: '= Số MM import × Định mức của tháng (màn CP tài chính)', get: (p) => p.mgmt },
  { key: 'beforeFin', label: 'LN trước chi phí tài chính', kind: 'sum', tip: '= Lợi nhuận gộp − CP vận hành chung − CP kinh doanh − CP quản lý', get: beforeFinOf },
  { key: 'fin', label: 'Chi phí tài chính', kind: 'item', tip: 'Hệ thống tính: luỹ kế dòng tiền âm × lãi suất tháng (màn CP tài chính)', get: (p) => p.fin },
  { key: 'total', label: 'Tổng chi phí', kind: 'sum', tip: '= CP sản xuất + vận hành chung + kinh doanh + quản lý + tài chính', get: costOfPnl },
  { key: 'ebt', label: 'Lợi nhuận trước thuế quản trị', kind: 'result', tip: '= Doanh thu − Tổng chi phí', get: ebtOf },
  { key: 'ebtPct', label: 'Tỷ suất LN trước thuế', kind: 'pct', tip: '= Lợi nhuận trước thuế ÷ Doanh thu', get: (p) => over(ebtOf(p), p.revenue) },
];

/** Lãi lỗ của 1 dự án trong kỳ [from, to] — bỏ `to` = 1 tháng (số thực tế đã gắn CP quản lý phân bổ + CP tài chính — withGroupCosts). */
export const pnlOfProject = (p: BizProject, from: string, to: string = from): Pnl =>
  sumPnl(
    p.actual
      .filter((r) => r.month >= from && r.month <= to)
      .map((r) => ({ revenue: r.revenue, sx: r.costSx, vhc: (r.costAlloc || 0) + (r.costChung || 0), kd: r.costKd, mgmt: r.costMgmt || 0, fin: r.costFin || 0 })),
  );

/** CP vận hành chung của khối chưa phân bổ được cho dự án nào (tháng đó khối chưa có chi phí mã SX) — vẫn là chi phí của khối. */
export const vhcUnallocated = (vhc: VhcSheet[], division: string, from: string, to: string = from) =>
  vhc.filter((v) => v.division === division && v.month >= from && v.month <= to && !v.alloc.length).reduce((a, v) => a + v.pool, 0);

export const pnlOfDivision = (projects: BizProject[], vhc: VhcSheet[], division: string, from: string, to: string = from): Pnl => {
  const t = sumPnl(projects.filter((p) => p.division === division).map((p) => pnlOfProject(p, from, to)));
  return { ...t, vhc: t.vhc + vhcUnallocated(vhc, division, from, to) };
};
/** Mọi khối trong kỳ, theo thứ tự danh mục khối. */
export const pnlByDivision = (projects: BizProject[], vhc: VhcSheet[], from: string, to: string = from) => DIVISIONS.map((division) => ({ division, pnl: pnlOfDivision(projects, vhc, division, from, to) }));

export const hasPnl = (p: Pnl) => Object.values(p).some((v) => v !== 0);
