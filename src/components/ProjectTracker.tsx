/**
 * ProjectTracker — "Sổ theo dõi dự án": giá trị hợp đồng so với mục tiêu năm của từng khối.
 * Hiển thị trên màn danh sách Dự án kinh doanh, ngay dưới thanh lọc Năm / Khối.
 *
 *  • Ô tổng "Giá trị hợp đồng dự kiến ký năm X"
 *      Giá trị   = Σ giá trị hợp đồng dự kiến (cột "Giá trị hợp đồng dự kiến") của các dự án ký / dự kiến ký trong năm
 *      Mục tiêu  = Σ mục tiêu các khối đăng ký đầu năm
 *      Còn thiếu = Mục tiêu − Giá trị hợp đồng dự kiến ký
 *      Đạt       = Giá trị hợp đồng dự kiến ký / Mục tiêu × 100%
 *  • Bảng theo khối (Z = mục tiêu, AA = đã ký, AB = chưa ký)
 *      Giá trị mục tiêu (Z)   = mục tiêu khối đăng ký đầu năm
 *      Giá trị đã ký (AA)     = Σ giá trị hợp đồng ký của dự án đã ký (ngày ký trong năm)
 *      Giá trị chưa ký (AB)   = Σ giá trị hợp đồng dự kiến của dự án chưa ký (dự kiến ký trong năm; không xét trạng thái dự án — kể cả Pending, Kết thúc, D-38)
 *      Còn thiếu so với mục tiêu = Z − AA − AB
 *      % Đạt                  = (AA + AB) / Z
 * ĐVT: VNĐ.
 */
import React, { useState, useMemo } from 'react';
import { Target, Pencil, X, Save, BarChart3 } from 'lucide-react';
import { BizProject, DIVISIONS, fiscalSpan, fiscalYearOf, signedDate, signedValue, useBusinessProjects } from '../business/BusinessProjectContext';
import { Btn, Panel, erp } from './erp/Erp';

import { PagedRows } from './erp/Paging';
const money = (n: number) => Math.round(n || 0).toLocaleString('en-US');
const pct = (r: number) => `${(r * 100).toFixed(1)}%`;
const SIGNED = '#1f5fa8';
const EXPECTED = '#bcd3f0';

interface Row {
  key: string;
  label: string;
  target: number;
  signed: number; // AA — giá trị HĐ đã ký
  expected: number; // AB — giá trị HĐ dự kiến của dự án chưa ký
  planned: number; // Σ giá trị HĐ dự kiến (cột L) của dự án ký / dự kiến ký trong năm
}

/** Tính số theo khối cho 1 năm hoặc tất cả. */
export const trackerRows = (projects: BizProject[], year: string, divisions: string[], targets: Record<string, number>): Row[] =>
  divisions.map((d) => {
    const list = projects.filter((p) => p.division === d);
    const signedList = list.filter((p) => {
      const sd = signedDate(p);
      return sd ? !year || fiscalYearOf(sd) === year : false;
    });
    const unsignedList = list.filter(
      (p) => !p.contractSigned && (!year || fiscalYearOf(p.expectedSignDate || '') === year),
    );
    const signed = signedList.reduce((s, p) => s + signedValue(p), 0);
    const expected = unsignedList.reduce((s, p) => s + p.expectedRevenue, 0);
    const planned = [...signedList, ...unsignedList].reduce((s, p) => s + p.expectedRevenue, 0);
    return { key: d, label: `Khối ${d}`, target: targets[d] || 0, signed, expected, planned };
  });

/** Thanh tiến độ của 1 khối (thang riêng từng dòng: max(mục tiêu, đã ký + chưa ký)):
 *  xanh đậm = đã ký, xanh nhạt = chưa ký, vạch đen = giá trị mục tiêu. */
const Bullet: React.FC<{ r: Row }> = ({ r }) => {
  const scale = Math.max(1, r.target, r.signed + r.expected);
  const w = (v: number) => `${Math.min(100, (v / scale) * 100)}%`;
  return (
    <div
      className="relative h-4 bg-slate-100 rounded-[2px]"
      title={`Đã ký ${money(r.signed)} · Chưa ký ${money(r.expected)} · Mục tiêu ${money(r.target)}`}
    >
      <div className="absolute inset-y-0 left-0 rounded-[2px]" style={{ width: w(r.signed + r.expected), background: EXPECTED }} />
      <div className="absolute inset-y-0 left-0 rounded-l-[2px]" style={{ width: w(r.signed), background: SIGNED }} />
      {r.target > 0 && <div className="absolute -top-1 -bottom-1 w-[2px] bg-slate-900" style={{ left: `calc(${w(r.target)} - 1px)` }} />}
    </div>
  );
};

const RowCells: React.FC<{ r: Row; total?: boolean }> = ({ r, total }) => {
  const missing = r.target - r.signed - r.expected; // Z − AA − AB
  const rate = r.target ? (r.signed + r.expected) / r.target : 0; // (AA + AB) / Z
  return (
    <>
      <td className={`${erp.td} ${total ? 'font-bold' : 'font-semibold'} whitespace-nowrap border-l-0`}>{r.label}</td>
      <td className={`${erp.td} min-w-[160px] w-[20%]`}>{!total && <Bullet r={r} />}</td>
      <td className={`${erp.td} ${erp.num}`}>{money(r.target)}</td>
      <td className={`${erp.td} ${erp.num} font-semibold`}>{money(r.signed)}</td>
      <td className={`${erp.td} ${erp.num}`}>{money(r.expected)}</td>
      <td className={`${erp.td} ${erp.num} font-semibold ${!r.target ? 'text-slate-400' : missing > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
        {!r.target ? '—' : missing > 0 ? money(missing) : missing === 0 ? '0' : `Vượt ${money(-missing)}`}
      </td>
      <td className={`${erp.td} ${erp.num} font-semibold border-r-0 ${r.target && rate >= 1 ? 'text-emerald-700' : ''}`}>{r.target ? pct(rate) : '—'}</td>
    </>
  );
};

export const ProjectTracker: React.FC<{ projects: BizProject[]; year: string; division: string }> = ({ projects, year, division }) => {
  // Mục tiêu năm do BOD duyệt ở màn Mục tiêu kinh doanh; Sổ theo dõi chỉ đọc (D-29 — bỏ nút Đặt mục tiêu)
  const { targets } = useBusinessProjects();
  const yearTargets = useMemo(() => {
    if (year) return targets[year] || {};
    const agg: Record<string, number> = {};
    Object.values(targets).forEach((yTargets) => {
      Object.entries(yTargets).forEach(([k, v]) => {
        agg[k] = (agg[k] || 0) + v;
      });
    });
    return agg;
  }, [targets, year]);
  const divisions = division ? [division] : DIVISIONS;
  const rows = trackerRows(projects, year, divisions, yearTargets);
  const total: Row = {
    key: 'all',
    label: division ? `Khối ${division}` : 'Toàn công ty',
    target: rows.reduce((s, r) => s + r.target, 0),
    signed: rows.reduce((s, r) => s + r.signed, 0),
    expected: rows.reduce((s, r) => s + r.expected, 0),
    planned: rows.reduce((s, r) => s + r.planned, 0),
  };
  const missing = total.target - total.planned; // Mục tiêu − Giá trị HĐ dự kiến ký
  const rate = total.target ? total.planned / total.target : 0; // Giá trị HĐ dự kiến ký / Mục tiêu

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[300px_1fr] gap-3">
      {/* Ô tổng */}
      <div className="bg-white border border-slate-300 border-t-[3px] border-t-[#1f5fa8] rounded-[4px] flex flex-col">
        <div className="px-4 pt-3">
          <p className="text-[12px] font-semibold text-slate-600">
            {year ? `Giá trị hợp đồng dự kiến ký năm ${year} (${fiscalSpan(year)})` : 'Giá trị hợp đồng dự kiến ký (tất cả các năm)'}
            {division && ` · Khối ${division}`}
          </p>
          <p className="text-right text-[23px] font-bold text-[#1e3a5f] tabular-nums leading-tight mt-2 whitespace-nowrap">{money(total.planned)}</p>
          <p className="text-[11px] text-slate-400">VNĐ</p>
        </div>
        <table className="w-full border-collapse text-[13px] mt-3 tabular-nums">
          <tbody>
            {[
              [year ? 'Mục tiêu năm' : 'Mục tiêu luỹ kế', money(total.target), 'font-semibold'],
              ['Còn thiếu', !total.target ? '—' : missing > 0 ? money(missing) : missing === 0 ? '0' : `Vượt ${money(-missing)}`, missing > 0 ? 'text-rose-600 font-bold' : 'text-emerald-700 font-bold'],
              ['Đạt', total.target ? pct(rate) : '—', total.target && rate >= 1 ? 'text-emerald-700 font-bold' : 'font-bold'],
            ].map(([k, v, cls]) => (
              <tr key={k}>
                <th className="bg-[#f3f6fa] border-y border-slate-200 px-4 py-1.5 text-left font-medium text-slate-600">{k}</th>
                <td className={`border-y border-slate-200 px-4 py-1.5 text-right ${cls}`}>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {total.target > 0 && (
          <div className="px-4 py-3 mt-auto">
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, rate * 100)}%`, background: SIGNED }} />
            </div>
          </div>
        )}
      </div>

      {/* Theo khối */}
      <Panel
        title={year ? `Theo khối so với mục tiêu năm ${year} (${fiscalSpan(year)})` : 'Theo khối so với mục tiêu (Tất cả)'}
        icon={BarChart3}
        noPad
        actions={
          <>
            <span className="flex items-center gap-3 text-[11px] text-slate-600">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-[2px]" style={{ background: SIGNED }} /> Đã ký
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-[2px]" style={{ background: EXPECTED }} /> Chưa ký
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-[2px] h-3.5 bg-slate-900" /> Mục tiêu
              </span>
            </span>
          </>
        }
        footer={`ĐVT: VNĐ · Đã ký = Σ giá trị HĐ ký của dự án đã ký${year ? ' (ngày ký trong năm tài chính, từ 04/N đến hết 03/N+1)' : ''} · Chưa ký = Σ giá trị HĐ dự kiến của dự án chưa ký${year ? ', dự kiến ký trong năm' : ''} · Còn thiếu = Mục tiêu − Đã ký − Chưa ký · % Đạt = (Đã ký + Chưa ký) / Mục tiêu`}
      >
        <div className="overflow-x-auto">
          <table className={erp.table}>
            <thead>
              <tr>
                {['Khối', 'So với mục tiêu', 'Giá trị mục tiêu', 'Giá trị đã ký', 'Giá trị chưa ký', 'Giá trị còn thiếu so với mục tiêu', '% Đạt'].map((h) => (
                  <th key={h} className={`${erp.th} text-center border-t-0 first:border-l-0 last:border-r-0`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <PagedRows rows={rows} render={(r) => (
                <tr key={r.key} className={erp.tr}>
                  <RowCells r={r} />
                </tr>
              )} />
            </tbody>
            {!division && (
              <tfoot>
                <tr className={erp.totalRow}>
                  <RowCells r={total} total />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Panel>
    </div>
  );
};
