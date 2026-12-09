/**
 * useFinFlows — chuỗi tháng CP tài chính của mọi dự án đã có mã, tính đến tháng chốt số = Chốt số đến của chỉ tiêu Chi phí (D-16);
 * dự án Đóng dừng ở tháng đóng (D-11). Dòng tiền thu = số thực tế Dòng tiền thu của Báo cáo (Công nợ phải thu + sổ đã import — D-12).
 * Tháng sau chốt số chưa đủ chi phí sản xuất / kinh doanh / chung ⇒ chưa tính.
 * Dùng chung cho màn CP tài chính và Báo cáo hiệu quả dự án (dòng "CP tài chính" trong Chi phí thực tế).
 */
import { useMemo } from 'react';
import { BizProject, useBusinessProjects } from './BusinessProjectContext';
import { isAllocatable, lockedAllocOf } from './mgmtAllocStore';
import { useMgmtMm } from './mgmtHours';
import { FinSources, FlowRow, costCutoffOf, currentMonth, projectFlow, useFinCost } from './finCostStore';

export const useFinFlows = (projects: BizProject[]) => {
  const { ledger } = useBusinessProjects();
  const { st: mgmt, src: mm } = useMgmtMm(projects);
  const st = useFinCost();
  const to = useMemo(() => costCutoffOf(projects, ledger.cost.map((e) => e.month)), [projects, ledger.cost]);
  // CP quản lý phân bổ: chỉ tháng đã chốt (ver mới nhất)
  const src: FinSources = useMemo(() => ({ mgmtOf: (p, m) => lockedAllocOf(mgmt, mm, p, m) ?? 0 }), [mgmt, mm]);
  const flows = useMemo(() => new Map<string, FlowRow[]>(projects.filter(isAllocatable).map((p) => [p.id, projectFlow(st, p, src, to)])), [projects, st, src, to]);
  return { st, flows, to, now: currentMonth() };
};

/**
 * Số thực tế cho Báo cáo hiệu quả dự án, các tháng ≤ tháng chốt số:
 *  – costMgmt = CP quản lý phân bổ từ tập đoàn (MM từ số giờ Jira / bảng chấm công staffing × định mức, ver chốt mới nhất; tháng chưa chốt = 0) — THAY số sổ "Chi phí quản lý" của kế toán (chốt 09/12/2026);
 *  – costFin  = CP tài chính (màn CP tài chính).
 * Tháng có 2 khoản này mà chưa có dòng thực tế ⇒ thêm dòng chỉ có 2 khoản đó.
 */
export const withGroupCosts = (projects: BizProject[], flows: Map<string, FlowRow[]>, cutoff: string): BizProject[] =>
  projects.map((p) => {
    const byMonth = new Map((flows.get(p.id) || []).filter((r) => r.month <= cutoff && (r.mgmt || r.fin)).map((r) => [r.month, r]));
    const actual = p.actual.map((r) => {
      const f = byMonth.get(r.month);
      return { ...r, costMgmt: f?.mgmt || 0, costFin: f?.fin || 0 };
    });
    byMonth.forEach((f, m) => {
      if (!p.actual.some((a) => a.month === m)) actual.push({ month: m, revenue: 0, cashIn: 0, costSx: 0, costKd: 0, workload: 0, costMgmt: f.mgmt, costFin: f.fin });
    });
    return { ...p, actual: actual.sort((a, b) => a.month.localeCompare(b.month)) };
  });
