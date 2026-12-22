/**
 * CP tài chính › tab "CP quản lý phân bổ (import)" (D-37): CP quản lý phân bổ = số MM của dự án × tháng (Kế toán import)
 * × Định mức VNĐ / MM của tháng (CFO nhập tại đây) (màn CP quản lý phân bổ từ tập đoàn đã bỏ).
 * Import lại: ghi đè theo dự án × tháng có trong file, dự án × tháng khác giữ nguyên.
 */
import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { AlertCircle, AlertTriangle, CheckCircle2, Download, FileSpreadsheet, History, Pencil, Plus, Scale, Trash2, Upload, X } from 'lucide-react';
import { BizProject, useBusinessProjects } from '../business/BusinessProjectContext';
import { FinRole, MgmtImportRow, addMonth, currentMonth, finCan, finDenyMsg, finViewDivision, fmtDate, fmtMm, fmtMonth, importMgmt, importedMgmtOf, importedMmOf, isAllocatable, normOf, removeMgmtImport, removeNorm, saveNorm, useFinCost } from '../business/finCostStore';
import { Btn, Panel, Tag, erp } from './erp/SoftKit';

import { DEFAULT_PAGE_SIZE, PagedRows, TablePager } from './erp/Paging';
import { ColumnFilterBar, useColumnFilters } from './erp/ColumnFilter';
type Flash = (msg: string, kind?: 'ok' | 'error') => void;
const vnd = (n: number) => Math.round(n).toLocaleString('en-US');
const dmyhm = (iso: string) => {
  const d = new Date(iso);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
const norm = (s: unknown) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/** Phân trang theo quy tắc chung: 10 / 20 / 50 / 100 dòng mỗi trang, mặc định 10; số dòng tăng ⇒ giữ trang, vượt số trang ⇒ về trang cuối. */
const usePage = (len: number) => {
  const [size, setSizeS] = useState(DEFAULT_PAGE_SIZE);
  const pages = Math.max(1, Math.ceil(len / size));
  const [page, setPage] = useState(0);
  const cur = Math.min(page, pages - 1);
  return { pages, cur, size, start: cur * size, setPage, setSize: (n: number) => (setSizeS(n), setPage(0)) };
};
const Pager: React.FC<{ len: number; pages: number; cur: number; size: number; setPage: (n: number) => void; setSize: (n: number) => void; testid?: string }> = ({ len, pages, cur, size, setPage, setSize, testid }) => (
  <TablePager total={len} page={cur + 1} pages={pages} size={size} start={cur * size} setPage={(p) => setPage(p - 1)} setSize={setSize} testid={testid} className="border-t border-slate-200" />
);

/** Tháng từ ô Excel: MM/yyyy, M/yyyy, yyyy-MM, ngày dd/MM/yyyy hoặc số ngày Excel ⇒ YYYY-MM; sai ⇒ null. */
const parseMonth = (v: unknown): string | null => {
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}`;
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v);
    return d ? `${d.y}-${String(d.m).padStart(2, '0')}` : null;
  }
  const t = String(v ?? '').trim();
  let m = t.match(/^(\d{1,2})[/.-](\d{4})$/);
  if (m) return +m[1] >= 1 && +m[1] <= 12 ? `${m[2]}-${m[1].padStart(2, '0')}` : null;
  m = t.match(/^(\d{4})[/.-](\d{1,2})$/);
  if (m) return +m[2] >= 1 && +m[2] <= 12 ? `${m[1]}-${m[2].padStart(2, '0')}` : null;
  m = t.match(/^\d{1,2}[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return +m[1] >= 1 && +m[1] <= 12 ? `${m[2]}-${m[1].padStart(2, '0')}` : null;
  return null;
};
/** Số MM: số hoặc "1,5" / "1.5"; sai ⇒ NaN; trống ⇒ undefined. */
const parseMm = (v: unknown): number | undefined => {
  if (typeof v === 'number') return v;
  const t = String(v ?? '').trim().replace(',', '.');
  if (!t) return undefined;
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
};

type Col = 'code' | 'month' | 'mm' | 'note';
const colOf = (h: string): Col | null => {
  const k = norm(h);
  if (k === 'maduan' || k === 'maduantong' || k === 'macongtrinh') return 'code';
  if (k === 'thang' || k === 'thangphanbo' || k === 'kythang') return 'month';
  if (k.startsWith('somm') || k === 'mm' || k.startsWith('manmonth') || k.startsWith('somanmonth')) return 'mm';
  if (k === 'ghichu') return 'note';
  return null;
};

interface PreviewRow {
  line: number;
  code: string;
  name: string;
  month: string;
  mm: number;
  note: string;
  errors: string[];
  warnings: string[];
}

// ==========================================================================
// Tab
// ==========================================================================
export const MgmtImportTab: React.FC<{ role: FinRole; flash: Flash }> = ({ role, flash }) => {
  const st = useFinCost();
  const { projects } = useBusinessProjects();
  const canImport = finCan(st, role, 'importMgmt');
  const canNorm = finCan(st, role, 'editRate');
  const ownDiv = finViewDivision(st, role);
  const byCode = useMemo(() => new Map(projects.filter(isAllocatable).map((p) => [p.masterCode, p])), [projects]);
  // Template: dự án được import trong phạm vi xem (GĐK chỉ khối mình)
  const tplProjects = useMemo(() => [...byCode.values()].filter((p) => !ownDiv || p.division === ownDiv), [byCode, ownDiv]);
  const [open, setOpen] = useState(false);
  const [tpl, setTpl] = useState(false);
  const [del, setDel] = useState<{ code: string; month: string; mm: number } | null>(null);
  const [normEdit, setNormEdit] = useState<{ month: string | null } | null>(null);
  const [normDel, setNormDel] = useState<string | null>(null);
  const [normList, setNormList] = useState(false);
  const [month, setMonth] = useState('all');
  const [q, setQ] = useState('');

  const baseRows = st.mgmtImports
    .map((x) => ({ ...x, p: byCode.get(x.code), cost: importedMgmtOf(st, x.code, x.month) }))
    .filter((x) => !ownDiv || x.p?.division === ownDiv)
    .filter((x) => month === 'all' || x.month === month)
    .filter((x) => !q.trim() || norm(`${x.code} ${x.p?.name}`).includes(norm(q)));
  // Phễu lọc theo giá trị ở tiêu đề cột (như các màn danh sách khác)
  const COLS: { key: string; label: string; get: (x: (typeof baseRows)[number]) => string }[] = [
    { key: 'month', label: 'Tháng', get: (x) => fmtMonth(x.month) },
    { key: 'division', label: 'Khối', get: (x) => x.p?.division || '' },
    { key: 'code', label: 'Mã dự án', get: (x) => x.code },
    { key: 'name', label: 'Tên dự án', get: (x) => x.p?.name || '' },
    { key: 'mm', label: 'Số MM', get: (x) => fmtMm(x.mm) },
    { key: 'norm', label: 'Định mức (VNĐ / MM)', get: (x) => { const n = normOf(st, x.month); return n === null ? '' : vnd(n); } },
    { key: 'cost', label: 'CP quản lý phân bổ (VNĐ)', get: (x) => (x.cost === null ? '0' : vnd(x.cost)) },
    { key: 'note', label: 'Ghi chú', get: (x) => x.note || '' },
    { key: 'file', label: 'File', get: (x) => x.file || '' },
    { key: 'by', label: 'Người import', get: (x) => x.by || '' },
    { key: 'at', label: 'Thời điểm', get: (x) => dmyhm(x.at) },
  ];
  const colF = useColumnFilters(baseRows, Object.fromEntries(COLS.map((c) => [c.key, c.get])));
  const rows = colF.rows;
  const months = Array.from(new Set<string>(st.mgmtImports.map((x) => x.month))).sort().reverse();
  const norms = Object.keys(st.norms).sort().reverse();
  const noNormMonths = months.filter((m) => normOf(st, m) === null);
  const rp = usePage(rows.length);
  const filterSig = JSON.stringify(colF.filters);
  useEffect(() => rp.setPage(0), [filterSig]); // eslint-disable-line react-hooks/exhaustive-deps
  const lp = usePage(st.importLogs.length);
  const th = `${erp.th} border-t-0 whitespace-nowrap`;
  const td = `${erp.td} whitespace-nowrap`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border border-slate-300 bg-white rounded-[3px] px-3 py-2 text-[12.5px]" data-testid="fin-norm-strip">
        <Scale size={15} className="text-[#1e3a5f]" />
        <span className="font-bold text-[#1e3a5f]">Định mức CP quản lý phân bổ</span>
        <span className="text-slate-700">
          Tháng hiện tại ({fmtMonth(currentMonth())}):{' '}
          {normOf(st, currentMonth()) === null ? <b className="text-rose-600">chưa có</b> : <b>{vnd(normOf(st, currentMonth())!)} VNĐ / MM</b>}
        </span>
        <span className="text-slate-500">{norms.length} tháng đã nhập</span>
        {noNormMonths.length > 0 && (
          <span className="flex items-center gap-1 text-amber-800" data-testid="fin-norm-missing" title={`Tháng có số MM nhưng chưa có định mức: ${noNormMonths.map(fmtMonth).join(', ')}`}>
            <AlertTriangle size={13} /> {noNormMonths.length} tháng có số MM chưa có định mức ({noNormMonths.slice(0, 3).map(fmtMonth).join(', ')}
            {noNormMonths.length > 3 ? '…' : ''}) — CP tính 0
          </span>
        )}
        <span className="ml-auto flex gap-2">
          <Btn icon={Scale} className="h-7" onClick={() => setNormList(true)} data-testid="fin-norm-list">
            Xem / sửa định mức
          </Btn>
          <Btn variant="primary" icon={Plus} className="h-7" disabled={!canNorm} title={canNorm ? undefined : finDenyMsg(role, 'editRate')} onClick={() => setNormEdit({ month: null })} data-testid="fin-norm-add">
            Nhập định mức
          </Btn>
        </span>
      </div>

      <Panel
        collapsible
        title="Số MM theo dự án × tháng — Kế toán import"
        icon={Upload}
        noPad
        actions={
          <span className="flex gap-2">
            <Btn icon={Download} onClick={() => setTpl(true)} data-testid="fin-mgmt-tpl-open">
              Tải template
            </Btn>
            <Btn variant="primary" icon={Upload} disabled={!canImport} title={canImport ? undefined : finDenyMsg(role, 'importMgmt')} onClick={() => setOpen(true)} data-testid="fin-mgmt-import">
              Import Excel
            </Btn>
          </span>
        }
        footer="CP quản lý phân bổ của CP tài chính (dòng con của Dòng tiền chi), Báo cáo hiệu quả dự án và Đóng dự án = Số MM × Định mức của tháng. Không có số MM hoặc định mức ⇒ 0. Import lại cùng dự án × tháng ⇒ ghi đè số cũ, dự án × tháng khác giữ nguyên."
      >
        <div className="flex flex-wrap items-center gap-3 px-3 py-2 border-b border-slate-200 text-[12px]">
          <label className="flex items-center gap-1.5">
            Tháng
            <select value={month} onChange={(e) => setMonth(e.target.value)} className={`${erp.input} w-[120px]`} data-testid="fin-mgmt-month">
              <option value="all">Tất cả</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {fmtMonth(m)}
                </option>
              ))}
            </select>
          </label>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm mã / tên dự án" className={`${erp.input} w-[220px]`} data-testid="fin-mgmt-q" />
          <span className="ml-auto text-slate-600" data-testid="fin-mgmt-total">
            {rows.length} dòng · Tổng số MM: <b>{fmtMm(rows.reduce((a, x) => a + x.mm, 0))}</b> · CP quản lý phân bổ: <b>{vnd(rows.reduce((a, x) => a + (x.cost ?? 0), 0))}</b>
          </span>
        </div>
        {colF.active.length > 0 && <ColumnFilterBar active={colF.active} filters={colF.filters} labelOf={(k) => COLS.find((c) => c.key === k)?.label || k} onRemove={(k) => colF.set(k, [])} onClear={colF.clear} className="border-b border-slate-200" />}
        <table className={erp.table} data-testid="fin-mgmt-table">
          <thead>
            <tr>
              {[...COLS.map((c) => c.label), ''].map((h, i) => (
                <th key={i} className={`${th} ${i === 0 ? 'border-l-0' : ''} ${i === 11 ? 'border-r-0' : ''} ${i >= 4 && i <= 6 ? 'text-right' : 'text-left'}`}>
                  <span className="inline-flex items-center gap-1">
                    {h}
                    {COLS[i] && colF.funnel(COLS[i].key, COLS[i].label)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(rp.start, rp.start + rp.size).map((x) => {
              const n = normOf(st, x.month);
              return (
                <tr key={`${x.code}|${x.month}`}>
                  <td className={`${td} border-l-0 font-semibold`}>{fmtMonth(x.month)}</td>
                  <td className={td}>{x.p?.division || '—'}</td>
                  <td className={`${td} ${erp.code}`}>{x.code}</td>
                  <td className={`${td} max-w-[240px] truncate`} title={x.p?.name}>
                    {x.p?.name || <span className="text-rose-600">không còn trong danh sách dự án</span>}
                  </td>
                  <td className={`${td} ${erp.num} font-semibold`}>{fmtMm(x.mm)}</td>
                  <td className={`${td} ${erp.num}`}>{n === null ? <span className="text-rose-600">chưa có</span> : vnd(n)}</td>
                  <td className={`${td} ${erp.num} font-semibold`}>{x.cost === null ? <span className="text-slate-400">0</span> : vnd(x.cost)}</td>
                  <td className={`${td} max-w-[180px] truncate text-slate-600`} title={x.note}>
                    {x.note}
                  </td>
                  <td className={`${td} max-w-[180px] truncate text-slate-500`} title={x.file}>
                    {x.file}
                  </td>
                  <td className={`${td} text-slate-600`}>{x.by}</td>
                  <td className={`${td} text-slate-600`}>{dmyhm(x.at)}</td>
                  <td className={`${td} border-r-0`}>
                    {canImport && (
                      <button type="button" onClick={() => setDel(x)} className="inline-flex items-center gap-1 text-[12px] font-semibold text-rose-600 hover:underline cursor-pointer" data-testid={`fin-mgmt-del-${x.code}-${x.month}`}>
                        <Trash2 size={12} /> Xoá
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {!rows.length && (
              <tr>
                <td colSpan={12} className={`${erp.td} border-x-0 text-center text-slate-500 py-6`}>
                  Chưa có số MM{month !== 'all' || q || colF.active.length ? ' khớp bộ lọc' : ''} — CP quản lý phân bổ đang tính 0.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <Pager len={rows.length} {...rp} testid="fin-mgmt-pager" />
      </Panel>

      <Panel collapsible title="Nhật ký import số MM & định mức" icon={History} noPad>
        <table className={erp.table}>
          <tbody>
            {st.importLogs.slice(lp.start, lp.start + lp.size).map((l, i) => (
              <tr key={i}>
                <td className={`${td} border-l-0 text-slate-500 w-[150px]`}>{dmyhm(l.at)}</td>
                <td className={`${td} w-[80px]`}>{l.by}</td>
                <td className={`${td} font-semibold w-[200px]`}>{l.action}</td>
                <td className={`${erp.td} border-r-0 text-slate-600`}>{l.detail}</td>
              </tr>
            ))}
            {!st.importLogs.length && (
              <tr>
                <td className={`${erp.td} border-x-0 text-center text-slate-500 py-4`}>Chưa có thay đổi nào.</td>
              </tr>
            )}
          </tbody>
        </table>
        <Pager len={st.importLogs.length} {...lp} testid="fin-mgmt-log-pager" />
      </Panel>

      {open && <MgmtImportModal role={role} flash={flash} onClose={() => setOpen(false)} byCode={byCode} tplProjects={tplProjects} />}
      {tpl && <MgmtTemplateModal projects={tplProjects} flash={flash} onClose={() => setTpl(false)} />}
      {normList && <NormListModal canNorm={canNorm} onClose={() => setNormList(false)} onAdd={() => setNormEdit({ month: null })} onEdit={(m) => setNormEdit({ month: m })} onDelete={setNormDel} />}
      {normEdit && <NormModal role={role} flash={flash} month={normEdit.month} onClose={() => setNormEdit(null)} />}
      {normDel && <NormDeleteModal role={role} flash={flash} month={normDel} onClose={() => setNormDel(null)} />}
      {del && (
        <div className="fixed inset-0 z-[120] bg-slate-900/40 flex items-center justify-center p-4" onMouseDown={() => setDel(null)}>
          <div className="bg-white rounded-[14px] shadow-xl w-full max-w-md border border-slate-300" onMouseDown={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 h-10 bg-gradient-to-r from-sky-50 to-violet-50 text-[#1e3a5f] border-b border-sky-100 rounded-t-[14px]">
              <h3 className="text-[13px] font-bold">Xoá số MM</h3>
              <button onClick={() => setDel(null)} className="text-slate-500 hover:text-slate-800">
                <X size={16} />
              </button>
            </div>
            <p className="p-4 text-[12.5px] text-slate-700">
              Xoá số MM <b>{fmtMm(del.mm)}</b> của dự án <b>{del.code}</b> tháng <b>{fmtMonth(del.month)}</b>? CP quản lý phân bổ của dự án tháng đó về 0, CP tài chính tính lại.
            </p>
            <div className="flex justify-end gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50 rounded-b-[14px]">
              <Btn onClick={() => setDel(null)}>Huỷ</Btn>
              <Btn
                variant="danger"
                icon={Trash2}
                data-testid="fin-mgmt-del-ok"
                onClick={() => {
                  const e = removeMgmtImport(del.code, del.month, role);
                  if (e) flash(e, 'error');
                  else flash(`Đã xoá số MM ${del.code} · ${fmtMonth(del.month)}.`);
                  setDel(null);
                }}
              >
                Xoá
              </Btn>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ==========================================================================
// Popup danh sách định mức
// ==========================================================================
const NormListModal: React.FC<{ canNorm: boolean; onClose: () => void; onAdd: () => void; onEdit: (m: string) => void; onDelete: (m: string) => void }> = ({ canNorm, onClose, onAdd, onEdit, onDelete }) => {
  const st = useFinCost();
  const norms = Object.keys(st.norms).sort().reverse();
  const np = usePage(norms.length);
  const th = `${erp.th} border-t-0 whitespace-nowrap`;
  const td = `${erp.td} whitespace-nowrap`;
  return (
    <div className="fixed inset-0 z-[110] bg-slate-900/40 flex items-center justify-center p-4" onMouseDown={onClose}>
      <div className="bg-white rounded-[14px] shadow-xl w-full max-w-3xl border border-slate-300 flex flex-col max-h-[88vh]" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 h-10 bg-gradient-to-r from-sky-50 to-violet-50 text-[#1e3a5f] border-b border-sky-100 rounded-t-[14px] shrink-0">
          <h3 className="text-[13px] font-bold flex items-center gap-2">
            <Scale size={14} /> Định mức CP quản lý phân bổ (VNĐ / MM) theo tháng
          </h3>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-800">
            <X size={16} />
          </button>
        </div>
        <div className="overflow-auto">
          <table className={erp.table} data-testid="fin-norm-table">
            <thead>
              <tr>
                {['Tháng', 'Định mức (VNĐ / MM)', 'Ghi chú', 'Người nhập', 'Thời điểm', ''].map((h, i) => (
                  <th key={i} className={`${th} ${i === 0 ? 'border-l-0' : ''} ${i === 5 ? 'border-r-0' : ''} ${i === 1 ? 'text-right' : 'text-left'}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {norms.slice(np.start, np.start + np.size).map((m) => {
                const n = st.norms[m];
                return (
                  <tr key={m}>
                    <td className={`${td} border-l-0 font-semibold`}>{fmtMonth(m)}</td>
                    <td className={`${td} ${erp.num} font-semibold`}>{vnd(n.value)}</td>
                    <td className={`${td} max-w-[200px] truncate text-slate-600`} title={n.note}>
                      {n.note}
                    </td>
                    <td className={`${td} text-slate-600`}>{n.by}</td>
                    <td className={`${td} text-slate-600`}>{dmyhm(n.at)}</td>
                    <td className={`${td} border-r-0`}>
                      {canNorm && (
                        <span className="inline-flex gap-3">
                          <button type="button" onClick={() => onEdit(m)} className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#1e3a5f] hover:underline cursor-pointer" data-testid={`fin-norm-edit-${m}`}>
                            <Pencil size={12} /> Sửa
                          </button>
                          <button type="button" onClick={() => onDelete(m)} className="inline-flex items-center gap-1 text-[12px] font-semibold text-rose-600 hover:underline cursor-pointer" data-testid={`fin-norm-del-${m}`}>
                            <Trash2 size={12} /> Xoá
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!norms.length && (
                <tr>
                  <td colSpan={6} className={`${erp.td} border-x-0 text-center text-slate-500 py-5`}>
                    Chưa có định mức nào — CP quản lý phân bổ đang tính 0.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <Pager len={norms.length} {...np} testid="fin-norm-pager" />
        </div>
        <p className="px-4 py-2 text-[11.5px] text-slate-500 border-t border-slate-200">
          Mỗi tháng 1 định mức, áp cho mọi dự án. CP quản lý phân bổ = Số MM (Kế toán import) × Định mức tháng, làm tròn về đồng; tháng chưa có định mức ⇒ 0. Đổi định mức tháng đã qua ⇒ bắt buộc lý do, CP tài chính và Báo cáo hiệu quả dự án tính lại.
        </p>
        <div className="flex justify-end gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50 rounded-b-[14px] shrink-0">
          <Btn onClick={onClose}>Đóng</Btn>
          {canNorm && (
            <Btn variant="primary" icon={Plus} onClick={onAdd}>
              Nhập định mức
            </Btn>
          )}
        </div>
      </div>
    </div>
  );
};

// ==========================================================================
// Popup nhập / sửa định mức
// ==========================================================================
const NormModal: React.FC<{ role: FinRole; flash: Flash; month: string | null; onClose: () => void }> = ({ role, flash, month, onClose }) => {
  const st = useFinCost();
  const editing = month !== null;
  const cur = currentMonth();
  const [from, setFrom] = useState(month ?? cur);
  const [to, setTo] = useState(month ?? cur);
  const [value, setValue] = useState(month ? String(st.norms[month].value) : '');
  const [note, setNote] = useState(month ? st.norms[month].note : '');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const monthOpts = useMemo(() => {
    const out: string[] = [];
    for (let i = -24; i <= 12; i++) out.push(addMonth(cur, i));
    return out;
  }, [cur]);
  const amount = Number(value.replace(/[,.\s]/g, ''));
  // tháng đã qua mà đổi số ⇒ cần lý do
  const needReason = Number.isFinite(amount) && amount > 0 && monthRangeOf(from, to).some((m) => m < cur && st.norms[m] && st.norms[m].value !== amount);
  const submit = () => {
    const e = saveNorm(from, editing ? from : to, amount, note, role, reason);
    if (e) return setErr(e);
    flash(`Đã lưu định mức ${fmtMonth(from)}${!editing && to !== from ? `–${fmtMonth(to)}` : ''}: ${vnd(amount)} VNĐ/MM — CP quản lý phân bổ đã tính lại.`);
    onClose();
  };
  return (
    <div className="fixed inset-0 z-[120] bg-slate-900/40 flex items-center justify-center p-4" onMouseDown={onClose}>
      <div className="bg-white rounded-[14px] shadow-xl w-full max-w-lg border border-slate-300" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 h-10 bg-gradient-to-r from-sky-50 to-violet-50 text-[#1e3a5f] border-b border-sky-100 rounded-t-[14px]">
          <h3 className="text-[13px] font-bold">{editing ? `Sửa định mức ${fmtMonth(month!)}` : 'Nhập định mức CP quản lý phân bổ'}</h3>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-800">
            <X size={16} />
          </button>
        </div>
        <div className="p-4 space-y-3 text-[12.5px]">
          {!editing && (
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="font-semibold">Từ tháng <span className="text-rose-600">*</span></span>
                <select value={from} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} className={`${erp.input} w-full`} data-testid="fin-norm-from">
                  {monthOpts.map((m) => (
                    <option key={m} value={m}>{fmtMonth(m)}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Đến tháng <span className="text-rose-600">*</span></span>
                <select value={to} onChange={(e) => setTo(e.target.value)} className={`${erp.input} w-full`} data-testid="fin-norm-to">
                  {monthOpts.filter((m) => m >= from).map((m) => (
                    <option key={m} value={m}>{fmtMonth(m)}</option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <label className="block space-y-1">
            <span className="font-semibold">Định mức (VNĐ / MM) <span className="text-rose-600">*</span></span>
            <input value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d,.]/g, ''))} inputMode="numeric" placeholder="VD: 24,000,000" className={`${erp.input} w-full`} data-testid="fin-norm-value" />
            <span className="text-slate-500">Số nguyên &gt; 0. Áp cho mọi dự án trong các tháng đã chọn; tháng đã có định mức sẽ bị thay.</span>
          </label>
          <label className="block space-y-1">
            <span className="font-semibold">Ghi chú</span>
            <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} className={`${erp.input} w-full`} data-testid="fin-norm-note" />
          </label>
          {needReason && (
            <label className="block space-y-1">
              <span className="font-semibold">Lý do điều chỉnh <span className="text-rose-600">*</span></span>
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className={`${erp.input} w-full h-auto py-1`} placeholder="Thay đổi ảnh hưởng tháng đã qua — CP quản lý phân bổ, CP tài chính các tháng đó tính lại" data-testid="fin-norm-reason" />
            </label>
          )}
          {err && (
            <p className="flex items-center gap-1 text-rose-600 font-semibold" data-testid="fin-norm-err">
              <AlertCircle size={13} /> {err}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50 rounded-b-[14px]">
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" onClick={submit} data-testid="fin-norm-ok">
            Lưu
          </Btn>
        </div>
      </div>
    </div>
  );
};
const monthRangeOf = (from: string, to: string) => {
  const out: string[] = [];
  for (let m = from; m <= to && out.length < 120; m = addMonth(m, 1)) out.push(m);
  return out;
};

const NormDeleteModal: React.FC<{ role: FinRole; flash: Flash; month: string; onClose: () => void }> = ({ role, flash, month, onClose }) => {
  const st = useFinCost();
  const past = month < currentMonth();
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  return (
    <div className="fixed inset-0 z-[120] bg-slate-900/40 flex items-center justify-center p-4" onMouseDown={onClose}>
      <div className="bg-white rounded-[14px] shadow-xl w-full max-w-md border border-slate-300" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 h-10 bg-gradient-to-r from-sky-50 to-violet-50 text-[#1e3a5f] border-b border-sky-100 rounded-t-[14px]">
          <h3 className="text-[13px] font-bold">Xoá định mức {fmtMonth(month)}</h3>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-800">
            <X size={16} />
          </button>
        </div>
        <div className="p-4 space-y-2 text-[12.5px] text-slate-700">
          <p>
            Xoá định mức <b>{vnd(st.norms[month]?.value ?? 0)} VNĐ/MM</b> của tháng <b>{fmtMonth(month)}</b>? Tháng không còn định mức ⇒ CP quản lý phân bổ tháng đó về 0, CP tài chính tính lại.
          </p>
          {past && (
            <label className="block space-y-1">
              <span className="font-semibold">Lý do điều chỉnh <span className="text-rose-600">*</span></span>
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className={`${erp.input} w-full h-auto py-1`} data-testid="fin-norm-del-reason" />
            </label>
          )}
          {err && (
            <p className="flex items-center gap-1 text-rose-600 font-semibold">
              <AlertCircle size={13} /> {err}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50 rounded-b-[14px]">
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn
            variant="danger"
            icon={Trash2}
            data-testid="fin-norm-del-ok"
            onClick={() => {
              const e = removeNorm(month, role, reason);
              if (e) return setErr(e);
              flash(`Đã xoá định mức ${fmtMonth(month)}.`);
              onClose();
            }}
          >
            Xoá
          </Btn>
        </div>
      </div>
    </div>
  );
};

// ==========================================================================
// Template import
// ==========================================================================
/**
 * Template import số MM (CP quản lý phân bổ): sheet "So MM" (Mã dự án · Tên dự án · Khối · Tháng · Số MM · Ghi chú;
 * Tên dự án, Khối chỉ để đối chiếu — không đọc) · "Huong dan" · "Danh muc du an" (dự án được phép import trong phạm vi xem).
 * withMonth: điền sẵn số MM đã import của tháng đó để sửa rồi import lại; bỏ trống ⇒ 3 dòng ví dụ tháng trước.
 */
const downloadMgmtTemplate = (st: ReturnType<typeof useFinCost>, projects: BizProject[], withMonth: string | null) => {
  const byCode = new Map(projects.map((p) => [p.masterCode, p]));
  const exM = addMonth(currentMonth(), -1);
  const data = withMonth
    ? st.mgmtImports
        .filter((x) => x.month === withMonth && byCode.has(x.code))
        .sort((a, b) => a.code.localeCompare(b.code))
        .map((x) => [x.code, byCode.get(x.code)!.name, byCode.get(x.code)!.division, fmtMonth(x.month), x.mm, x.note || ''])
    : projects.slice(0, 3).map((p, i) => [p.masterCode, p.name, p.division, fmtMonth(exM), [1.5, 0.75, 2][i], 'Dòng ví dụ — sửa số hoặc xoá trước khi import']);
  const ws = XLSX.utils.aoa_to_sheet([['Mã dự án', 'Tên dự án', 'Khối', 'Tháng', 'Số MM', 'Ghi chú'], ...data]);
  ws['!cols'] = [{ wch: 12 }, { wch: 40 }, { wch: 8 }, { wch: 10 }, { wch: 10 }, { wch: 44 }];
  // Ô Tháng để dạng chữ MM/yyyy, tránh Excel tự đổi sang ngày
  for (let r = 1; r <= data.length; r++) {
    const c = ws[XLSX.utils.encode_cell({ r, c: 3 })];
    if (c) c.t = 's';
  }
  const guide = XLSX.utils.aoa_to_sheet([
    ['Cột', 'Tên cột', 'Bắt buộc', 'Cách nhập'],
    ['A', 'Mã dự án', 'Có', 'Mã dự án kinh doanh đã cấp (xem sheet "Danh muc du an"). Dự án Chờ duyệt mã / Reject hoặc mã không có ⇒ lỗi, bỏ dòng.'],
    ['B', 'Tên dự án', 'Không', 'Chỉ để đối chiếu — hệ thống không đọc, tên lấy theo Mã dự án.'],
    ['C', 'Khối', 'Không', 'Chỉ để đối chiếu — hệ thống không đọc, khối lấy theo Mã dự án.'],
    ['D', 'Tháng', 'Có', 'MM/yyyy (VD 11/2026); nhận cả M/yyyy, yyyy-MM, ngày dd/MM/yyyy (lấy tháng). Không được sau tháng hiện tại.'],
    ['E', 'Số MM', 'Có', 'Số ≥ 0, dấu "." hoặc "," thập phân, tối đa 2 số lẻ (nhiều hơn ⇒ làm tròn, có cảnh báo).'],
    ['F', 'Ghi chú', 'Không', 'Ghi chú của Kế toán.'],
    [],
    ['Lưu ý', '', '', 'Mỗi dòng = số MM của 1 dự án trong 1 tháng; không lặp dự án × tháng trong cùng file.'],
    ['', '', '', 'CP quản lý phân bổ = Số MM × Định mức VNĐ / MM của tháng (CFO nhập trên màn CP tài chính). Tháng chưa có định mức ⇒ tính 0.'],
    ['', '', '', 'Import lại cùng dự án × tháng ⇒ ghi đè số cũ; dự án × tháng không có trong file giữ nguyên.'],
    ['', '', '', 'Giữ nguyên dòng tiêu đề (hệ thống đọc theo tên cột). Sheet nhập liệu đặt đầu tiên.'],
  ]);
  guide['!cols'] = [{ wch: 6 }, { wch: 12 }, { wch: 9 }, { wch: 110 }];
  const cat = XLSX.utils.aoa_to_sheet([
    ['Mã dự án', 'Tên dự án', 'Khối', 'Trạng thái', 'Ngày đóng'],
    ...[...projects].sort((a, b) => a.masterCode.localeCompare(b.masterCode)).map((p) => [p.masterCode, p.name, p.division, p.status, p.closedAt ? fmtDate(p.closedAt) : '']),
  ]);
  cat['!cols'] = [{ wch: 12 }, { wch: 40 }, { wch: 8 }, { wch: 18 }, { wch: 12 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'So MM');
  XLSX.utils.book_append_sheet(wb, guide, 'Huong dan');
  XLSX.utils.book_append_sheet(wb, cat, 'Danh muc du an');
  XLSX.writeFile(wb, withMonth ? `Mau_import_so_MM_${withMonth.slice(5, 7)}-${withMonth.slice(0, 4)}.xlsx` : 'Mau_import_so_MM.xlsx');
  return data.length;
};

/** Chọn loại template: trống (3 dòng ví dụ) hoặc kèm số MM đã import của 1 tháng — dùng ở nút "Tải template" và Bước 1 popup import. */
const MgmtTemplateOptions: React.FC<{ projects: BizProject[]; flash: Flash; onDone?: () => void }> = ({ projects, flash, onDone }) => {
  const st = useFinCost();
  const codes = useMemo(() => new Set(projects.map((p) => p.masterCode)), [projects]);
  const months = Array.from(new Set<string>(st.mgmtImports.filter((x) => codes.has(x.code)).map((x) => x.month))).sort().reverse();
  const [kind, setKind] = useState<'blank' | 'data'>('blank');
  const [month, setMonth] = useState(months[0] || '');
  const run = () => {
    const n = downloadMgmtTemplate(st, projects, kind === 'data' ? month : null);
    flash(kind === 'data' ? `Đã tải template kèm ${n} dòng số MM tháng ${fmtMonth(month)}.` : 'Đã tải template import số MM.');
    onDone?.();
  };
  return (
    <div className="space-y-2" data-testid="fin-mgmt-tpl">
      <label className="flex items-start gap-2 cursor-pointer">
        <input type="radio" className="mt-0.5" checked={kind === 'blank'} onChange={() => setKind('blank')} data-testid="fin-mgmt-tpl-blank" />
        <span>
          <b>Template trống</b> — tiêu đề + 3 dòng ví dụ
        </span>
      </label>
      <label className={`flex items-center gap-2 flex-wrap ${months.length ? 'cursor-pointer' : 'opacity-50'}`}>
        <input type="radio" disabled={!months.length} checked={kind === 'data'} onChange={() => setKind('data')} data-testid="fin-mgmt-tpl-data" />
        <b>Kèm số MM đã import</b> tháng
        <select value={month} disabled={!months.length} onChange={(e) => { setMonth(e.target.value); setKind('data'); }} className={`${erp.input} w-[110px] h-7`} data-testid="fin-mgmt-tpl-month">
          {months.map((m) => (
            <option key={m} value={m}>
              {fmtMonth(m)}
            </option>
          ))}
        </select>
        {!months.length && <span className="text-slate-500">(chưa có tháng nào)</span>}
      </label>
      <p className="text-[11.5px] text-slate-500">Gồm 3 sheet: So MM (nhập liệu) · Huong dan (cách nhập từng cột) · Danh muc du an ({projects.length} dự án được import).</p>
      <Btn icon={Download} className="h-7" onClick={run} data-testid="fin-mgmt-template">
        Tải template
      </Btn>
    </div>
  );
};

const MgmtTemplateModal: React.FC<{ projects: BizProject[]; flash: Flash; onClose: () => void }> = ({ projects, flash, onClose }) => (
  <div className="fixed inset-0 z-[110] bg-slate-900/40 flex items-center justify-center p-4" onMouseDown={onClose}>
    <div className="bg-white rounded-[14px] shadow-xl w-full max-w-md border border-slate-300" onMouseDown={(e) => e.stopPropagation()} data-testid="fin-mgmt-tpl-modal">
      <div className="flex items-center justify-between px-4 h-10 bg-gradient-to-r from-sky-50 to-violet-50 text-[#1e3a5f] border-b border-sky-100 rounded-t-[14px]">
        <h3 className="text-[13px] font-bold flex items-center gap-2">
          <FileSpreadsheet size={14} /> Template import số MM — CP quản lý phân bổ
        </h3>
        <button onClick={onClose} className="text-slate-500 hover:text-slate-800">
          <X size={16} />
        </button>
      </div>
      <div className="p-4 text-[12.5px]">
        <MgmtTemplateOptions projects={projects} flash={flash} onDone={onClose} />
      </div>
    </div>
  </div>
);

// ==========================================================================
// Popup import
// ==========================================================================
const MgmtImportModal: React.FC<{
  role: FinRole;
  flash: Flash;
  onClose: () => void;
  byCode: Map<string, BizProject>;
  tplProjects: BizProject[];
}> = ({ role, flash, onClose, byCode, tplProjects }) => {
  const st = useFinCost();
  const [file, setFile] = useState<File | null>(null);
  const [fileErr, setFileErr] = useState('');
  const [rows, setRows] = useState<PreviewRow[] | null>(null);

  const analyse = async (f: File) => {
    setFileErr('');
    setRows(null);
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
      let found: { aoa: unknown[][]; hr: number; map: Partial<Record<Col, number>> } | null = null;
      for (const name of wb.SheetNames) {
        const aoa = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: '' });
        for (let i = 0; i < Math.min(aoa.length, 10) && !found; i++) {
          const map: Partial<Record<Col, number>> = {};
          (aoa[i] || []).forEach((h, j) => {
            const k = colOf(String(h));
            if (k && map[k] === undefined) map[k] = j;
          });
          if (map.code !== undefined && map.month !== undefined && map.mm !== undefined) found = { aoa, hr: i, map };
        }
        if (found) break;
      }
      if (!found) throw new Error('Không thấy dòng tiêu đề có đủ 3 cột Mã dự án · Tháng · Số MM — dùng file mẫu.');
      const { aoa, hr, map } = found;
      const get = (r: unknown[], k: Col) => (map[k] === undefined ? '' : r[map[k]!]);
      const now = currentMonth();
      const seen = new Map<string, number>();
      const out: PreviewRow[] = [];
      for (let i = hr + 1; i < aoa.length; i++) {
        const r = aoa[i] || [];
        if (r.every((c) => String(c ?? '').trim() === '')) continue;
        const errors: string[] = [];
        const warnings: string[] = [];
        const code = String(get(r, 'code') ?? '').trim();
        const p = byCode.get(code);
        if (!code) errors.push('Thiếu Mã dự án');
        else if (!p) errors.push('Mã dự án không có trong danh sách dự án kinh doanh đã có mã');
        const rawM = get(r, 'month');
        const month = parseMonth(rawM);
        if (String(rawM ?? '').trim() === '') errors.push('Thiếu Tháng');
        else if (!month) errors.push('Tháng không hợp lệ — nhập MM/yyyy');
        else if (month > now) errors.push(`Tháng ${fmtMonth(month)} sau tháng hiện tại`);
        const a = parseMm(get(r, 'mm'));
        if (a === undefined) errors.push('Thiếu Số MM');
        else if (Number.isNaN(a)) errors.push('Số MM không phải số');
        else if (a < 0) errors.push('Số MM không được âm');
        else if (a > 1000) errors.push('Số MM quá lớn');
        else if (Math.abs(a * 100 - Math.round(a * 100)) > 1e-6) warnings.push(`Quá 2 số lẻ — làm tròn về ${fmtMm(Math.round(a * 100) / 100)}`);
        if (code && month) {
          const k = `${code}|${month}`;
          if (seen.has(k)) errors.push(`Trùng dự án × tháng với dòng ${seen.get(k)}`);
          else seen.set(k, i + 1);
        }
        if (!errors.length && p && month) {
          const old = importedMmOf(st, code, month);
          if (old !== null) warnings.push(`Ghi đè số MM đã import ${fmtMm(old)}`);
          if (normOf(st, month) === null) warnings.push(`Tháng ${fmtMonth(month)} chưa có định mức — CP quản lý phân bổ tính 0 cho đến khi CFO nhập định mức`);
          if (p.status === 'Kết thúc' && p.closedAt && month > p.closedAt.slice(0, 7)) warnings.push(`Dự án đã đóng ${fmtMonth(p.closedAt.slice(0, 7))} — tháng sau đóng`);
        }
        out.push({ line: i + 1, code, name: p?.name || '', month: month || String(rawM ?? ''), mm: a !== undefined && !Number.isNaN(a) ? Math.round(a * 100) / 100 : 0, note: String(get(r, 'note') ?? '').trim(), errors, warnings });
      }
      if (!out.length) throw new Error('File không có dòng dữ liệu nào dưới dòng tiêu đề.');
      setRows(out);
    } catch (e) {
      setFileErr((e as Error).message || 'Không đọc được file.');
    }
  };

  const ok = rows?.filter((r) => !r.errors.length) || [];
  const bad = rows?.filter((r) => r.errors.length) || [];
  const warn = ok.filter((r) => r.warnings.length);
  const doImport = () => {
    if (!ok.length || !file) return;
    const res = importMgmt(
      ok.map((r): MgmtImportRow => ({ code: r.code, month: r.month, mm: r.mm, note: r.note })),
      file.name,
      role,
    );
    if (typeof res === 'string') return flash(res, 'error');
    flash(`Đã import ${ok.length} dòng số MM (${res.added} mới, ${res.replaced} ghi đè)${bad.length ? `, bỏ qua ${bad.length} dòng lỗi` : ''} — CP tài chính đã tính lại.`);
    onClose();
  };
  const th = `${erp.th} border-t-0`;
  return (
    <div className="fixed inset-0 z-[110] bg-slate-900/40 flex items-center justify-center p-4" onMouseDown={onClose}>
      <div className="bg-white rounded-[14px] shadow-xl w-full max-w-5xl border border-slate-300 flex flex-col max-h-[92vh]" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 h-10 bg-gradient-to-r from-sky-50 to-violet-50 text-[#1e3a5f] border-b border-sky-100 rounded-t-[14px] shrink-0">
          <h3 className="text-[13px] font-bold flex items-center gap-2">
            <Upload size={14} /> Import số MM theo dự án × tháng
          </h3>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-800">
            <X size={16} />
          </button>
        </div>
        <div className="p-4 space-y-3 text-[12.5px] overflow-auto">
          <div className="grid md:grid-cols-2 gap-3">
            <div className="border border-slate-200 rounded-[3px] p-3 space-y-2">
              <p className="font-bold text-[#1e3a5f]">Bước 1 — Chuẩn bị file</p>
              <p className="text-slate-600">Cột bắt buộc: Mã dự án · Tháng (MM/yyyy) · Số MM; Ghi chú tuỳ chọn. Mỗi dòng = 1 dự án × 1 tháng. CP quản lý phân bổ = Số MM × Định mức tháng.</p>
              <MgmtTemplateOptions projects={tplProjects} flash={flash} />
            </div>
            <div className="border border-slate-200 rounded-[3px] p-3 space-y-2">
              <p className="font-bold text-[#1e3a5f]">Bước 2 — Chọn file (.xlsx, .xls, .csv)</p>
              <label className="flex items-center gap-2 border border-dashed border-slate-300 rounded-[3px] px-3 py-2.5 cursor-pointer hover:bg-slate-50">
                <FileSpreadsheet size={18} className="text-emerald-700" />
                <span className="truncate">{file ? file.name : 'Bấm để chọn file…'}</span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  data-testid="fin-mgmt-file"
                  onChange={(e) => {
                    const fl = e.target.files?.[0] || null;
                    setFile(fl);
                    if (fl) analyse(fl);
                    e.target.value = '';
                  }}
                />
              </label>
              {fileErr && (
                <p className="flex items-center gap-1 text-rose-600 font-semibold" data-testid="fin-mgmt-file-err">
                  <AlertCircle size={13} /> {fileErr}
                </p>
              )}
            </div>
          </div>

          {rows && (
            <>
              <div className="flex flex-wrap items-center gap-2" data-testid="fin-mgmt-summary">
                <span className="font-bold text-[#1e3a5f]">Xem trước {rows.length} dòng:</span>
                <Tag cls="bg-emerald-50 text-emerald-700 border-emerald-300" icon={CheckCircle2}>{`${ok.length} hợp lệ`}</Tag>
                {warn.length > 0 && <Tag cls="bg-amber-50 text-amber-800 border-amber-300" icon={AlertTriangle}>{`${warn.length} có cảnh báo (vẫn import)`}</Tag>}
                {bad.length > 0 && <Tag cls="bg-rose-50 text-rose-700 border-rose-300" icon={AlertCircle}>{`${bad.length} lỗi (bỏ qua)`}</Tag>}
                <span className="ml-auto text-slate-500">
                  Tổng MM các dòng hợp lệ: <b className="text-slate-800">{fmtMm(ok.reduce((s, r) => s + r.mm, 0))}</b>
                </span>
              </div>
              <div className="border border-slate-300 rounded-[3px] overflow-auto max-h-[46vh]">
                <table className={erp.table} data-testid="fin-mgmt-preview">
                  <thead className="sticky top-0">
                    <tr>
                      {['Dòng', 'Kết quả', 'Ghi chú kiểm tra', 'Mã dự án', 'Tên dự án', 'Tháng', 'Số MM', 'Ghi chú'].map((h, i) => (
                        <th key={h} className={`${th} ${i === 0 ? 'border-l-0' : ''} ${i === 7 ? 'border-r-0' : ''} ${i === 6 ? 'text-right' : 'text-left'}`}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <PagedRows rows={rows} render={(r) => (
                      <tr key={r.line} className={r.errors.length ? '!bg-rose-50/70' : r.warnings.length ? '!bg-amber-50/50' : ''}>
                        <td className={`${erp.td} border-l-0 text-center`}>{r.line}</td>
                        <td className={`${erp.td} whitespace-nowrap`}>
                          {r.errors.length ? (
                            <Tag cls="bg-rose-50 text-rose-700 border-rose-300">Lỗi</Tag>
                          ) : r.warnings.length ? (
                            <Tag cls="bg-amber-50 text-amber-800 border-amber-300">Cảnh báo</Tag>
                          ) : (
                            <Tag cls="bg-emerald-50 text-emerald-700 border-emerald-300">Hợp lệ</Tag>
                          )}
                        </td>
                        <td className={`${erp.td} min-w-[280px] text-[12px]`}>
                          {r.errors.map((m) => (
                            <div key={m} className="text-rose-700">
                              • {m}
                            </div>
                          ))}
                          {r.warnings.map((m) => (
                            <div key={m} className="text-amber-700">
                              • {m}
                            </div>
                          ))}
                        </td>
                        <td className={`${erp.td} ${erp.code}`}>{r.code}</td>
                        <td className={`${erp.td} max-w-[220px] truncate`}>{r.name}</td>
                        <td className={`${erp.td} text-center whitespace-nowrap`}>{/^\d{4}-\d{2}$/.test(r.month) ? fmtMonth(r.month) : r.month}</td>
                        <td className={`${erp.td} ${erp.num} font-semibold`}>{r.errors.length ? '' : fmtMm(r.mm)}</td>
                        <td className={`${erp.td} border-r-0 text-slate-600`}>{r.note}</td>
                      </tr>
                    )} />
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50 rounded-b-[14px] shrink-0">
          <span className="text-[11.5px] text-slate-500">Dòng lỗi bị bỏ qua — sửa file rồi chọn lại. Cùng dự án × tháng đã import ⇒ ghi đè; dự án × tháng khác giữ nguyên.</span>
          <span className="flex gap-2">
            <Btn onClick={onClose}>Huỷ</Btn>
            <Btn variant="primary" icon={Upload} disabled={!ok.length} onClick={doImport} data-testid="fin-mgmt-ok">
              {ok.length ? `Import ${ok.length} dòng hợp lệ` : 'Import'}
            </Btn>
          </span>
        </div>
      </div>
    </div>
  );
};
