/**
 * CP tài chính › tab "CP quản lý phân bổ (import)" — giai đoạn màn CP quản lý phân bổ từ tập đoàn chưa có số (D-32):
 * Kế toán import CP quản lý phân bổ theo dự án × tháng; CP tài chính lấy ver chốt mới nhất, tháng chưa có ver ⇒ số import.
 * Import lại: ghi đè theo dự án × tháng có trong file, dự án × tháng khác giữ nguyên.
 */
import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { AlertCircle, AlertTriangle, CheckCircle2, Download, FileSpreadsheet, History, Layers, Trash2, Upload, X } from 'lucide-react';
import { BizProject, useBusinessProjects } from '../business/BusinessProjectContext';
import { isAllocatable, lockedAllocOf, latestVer } from '../business/mgmtAllocStore';
import { useMgmtMm } from '../business/mgmtHours';
import { FinRole, MgmtImportRow, currentMonth, finCan, finDenyMsg, finViewDivision, fmtMonth, importMgmt, importedMgmtOf, removeMgmtImport, setMgmtModuleOn, useFinCost } from '../business/finCostStore';
import { Btn, Panel, Segmented, Tag, erp } from './erp/Erp';

import { DEFAULT_PAGE_SIZE, PagedRows, TablePager } from './erp/Paging';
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
/** Số tiền: số, "1,234,567" hoặc "1.234.567"; sai ⇒ NaN; trống ⇒ undefined. */
const parseAmount = (v: unknown): number | undefined => {
  if (typeof v === 'number') return v;
  const t = String(v ?? '').trim();
  if (!t) return undefined;
  const c = /^-?\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t.replace(/,/g, '');
  return /^-?\d+(\.\d+)?$/.test(c) ? Number(c) : NaN;
};

type Col = 'code' | 'month' | 'amount' | 'note';
const colOf = (h: string): Col | null => {
  const k = norm(h);
  if (k === 'maduan' || k === 'maduantong' || k === 'macongtrinh') return 'code';
  if (k === 'thang' || k === 'thangphanbo' || k === 'kythang') return 'month';
  if (k.startsWith('sotien') || k.startsWith('cpquanly') || k.startsWith('chiphiquanly')) return 'amount';
  if (k === 'ghichu') return 'note';
  return null;
};

interface PreviewRow {
  line: number;
  code: string;
  name: string;
  month: string;
  amount: number;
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
  const { st: mg, src: mm } = useMgmtMm(projects);
  const canImport = finCan(st, role, 'importMgmt');
  const ownDiv = finViewDivision(st, role);
  const byCode = useMemo(() => new Map(projects.filter(isAllocatable).map((p) => [p.masterCode, p])), [projects]);
  const [open, setOpen] = useState(false);
  const [del, setDel] = useState<{ code: string; month: string; amount: number } | null>(null);
  const [month, setMonth] = useState('all');
  const [q, setQ] = useState('');

  /** Ver chốt của màn CP quản lý phân bổ đang ghi đè số import tháng đó (D-32). */
  const verOf = (p: BizProject | undefined, m: string) => {
    if (!st.mgmtModuleOn || !p) return null;
    const v = lockedAllocOf(mg, mm, p, m);
    return v === null ? null : { no: latestVer(mg, m)!.no, v };
  };
  const rows = st.mgmtImports
    .map((x) => ({ ...x, p: byCode.get(x.code) }))
    .filter((x) => !ownDiv || x.p?.division === ownDiv)
    .filter((x) => month === 'all' || x.month === month)
    .filter((x) => !q.trim() || norm(`${x.code} ${x.p?.name}`).includes(norm(q)));
  const months = Array.from(new Set<string>(st.mgmtImports.map((x) => x.month))).sort().reverse();
  const used = rows.filter((x) => !verOf(x.p, x.month));
  const rp = usePage(rows.length);
  const lp = usePage(st.importLogs.length);
  const th = `${erp.th} border-t-0 whitespace-nowrap`;
  const td = `${erp.td} whitespace-nowrap`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-[12px] text-slate-600 border border-dashed border-amber-300 bg-amber-50/60 rounded-[3px] px-3 py-2" data-testid="fin-mgmt-module">
        <Layers size={14} className="text-amber-700" />
        <b className="text-amber-800">Giả lập prototype</b> — màn CP quản lý phân bổ từ tập đoàn:
        <Segmented
          options={[
            { key: 'off', label: 'Chưa có dữ liệu (giai đoạn 1)' },
            { key: 'on', label: 'Đã có ver chốt' },
          ]}
          value={st.mgmtModuleOn ? 'on' : 'off'}
          onChange={(k) => setMgmtModuleOn(k === 'on')}
        />
        <span className="text-slate-500">Đã có ver chốt ⇒ tháng có ver chốt dùng số ver chốt, số import của tháng đó không dùng.</span>
      </div>

      <Panel
        collapsible
        title="CP quản lý phân bổ từ tập đoàn — số Kế toán import"
        icon={Upload}
        noPad
        actions={
          <Btn variant="primary" icon={Upload} disabled={!canImport} title={canImport ? undefined : finDenyMsg(role, 'importMgmt')} onClick={() => setOpen(true)} data-testid="fin-mgmt-import">
            Import Excel
          </Btn>
        }
        footer="Nguồn CP quản lý phân bổ của CP tài chính (dòng con của Dòng tiền chi), Báo cáo hiệu quả dự án và Đóng dự án: ver chốt mới nhất ở màn CP quản lý phân bổ; tháng chưa có ver chốt ⇒ số import ở đây; không có cả hai ⇒ 0. Import lại cùng dự án × tháng ⇒ ghi đè số cũ, dự án × tháng khác giữ nguyên."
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
            {rows.length} dòng · Tổng số import: <b>{vnd(rows.reduce((a, x) => a + x.amount, 0))}</b> · Đang dùng cho CP tài chính: <b>{vnd(used.reduce((a, x) => a + x.amount, 0))}</b>
          </span>
        </div>
        <table className={erp.table} data-testid="fin-mgmt-table">
          <thead>
            <tr>
              {['Tháng', 'Khối', 'Mã dự án', 'Tên dự án', 'CP quản lý phân bổ (VNĐ)', 'CP tài chính dùng', 'Ghi chú', 'File', 'Người import', 'Thời điểm', ''].map((h, i) => (
                <th key={i} className={`${th} ${i === 0 ? 'border-l-0' : ''} ${i === 10 ? 'border-r-0' : ''} ${i === 4 ? 'text-right' : 'text-left'}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(rp.start, rp.start + rp.size).map((x) => {
              const ver = verOf(x.p, x.month);
              return (
                <tr key={`${x.code}|${x.month}`} className={ver ? 'bg-slate-50 text-slate-400' : ''}>
                  <td className={`${td} border-l-0 font-semibold`}>{fmtMonth(x.month)}</td>
                  <td className={td}>{x.p?.division || '—'}</td>
                  <td className={`${td} ${erp.code}`}>{x.code}</td>
                  <td className={`${td} max-w-[240px] truncate`} title={x.p?.name}>
                    {x.p?.name || <span className="text-rose-600">không còn trong danh sách dự án</span>}
                  </td>
                  <td className={`${td} ${erp.num} font-semibold ${ver ? 'line-through' : ''}`}>{vnd(x.amount)}</td>
                  <td className={td}>
                    {ver ? (
                      <span className="text-[11.5px] text-slate-500" title="Tháng đã có ver chốt ở màn CP quản lý phân bổ — CP tài chính dùng số ver chốt">
                        Ver chốt v{ver.no}: {vnd(ver.v)}
                      </span>
                    ) : (
                      <Tag cls="bg-emerald-50 text-emerald-700 border-emerald-300">Số import</Tag>
                    )}
                  </td>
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
                <td colSpan={11} className={`${erp.td} border-x-0 text-center text-slate-500 py-6`}>
                  Chưa có số import{month !== 'all' || q ? ' khớp bộ lọc' : ''} — CP quản lý phân bổ của tháng chưa có ver chốt đang tính 0.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <Pager len={rows.length} {...rp} testid="fin-mgmt-pager" />
      </Panel>

      <Panel collapsible title="Nhật ký import CP quản lý phân bổ" icon={History} noPad>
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
                <td className={`${erp.td} border-x-0 text-center text-slate-500 py-4`}>Chưa có lần import nào.</td>
              </tr>
            )}
          </tbody>
        </table>
        <Pager len={st.importLogs.length} {...lp} testid="fin-mgmt-log-pager" />
      </Panel>

      {open && <MgmtImportModal role={role} flash={flash} onClose={() => setOpen(false)} byCode={byCode} verOf={verOf} />}
      {del && (
        <div className="fixed inset-0 z-[120] bg-slate-900/40 flex items-center justify-center p-4" onMouseDown={() => setDel(null)}>
          <div className="bg-white rounded-[4px] shadow-xl w-full max-w-md border border-slate-300" onMouseDown={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 h-10 bg-[#1e3a5f] text-white rounded-t-[4px]">
              <h3 className="text-[13px] font-bold">Xoá số import</h3>
              <button onClick={() => setDel(null)} className="text-white/80 hover:text-white">
                <X size={16} />
              </button>
            </div>
            <p className="p-4 text-[12.5px] text-slate-700">
              Xoá CP quản lý phân bổ <b>{del.code}</b> tháng <b>{fmtMonth(del.month)}</b>: {vnd(del.amount)} VNĐ? Tháng chưa có ver chốt ⇒ CP quản lý phân bổ của dự án tháng đó về 0, CP tài chính tính lại.
            </p>
            <div className="flex justify-end gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50 rounded-b-[4px]">
              <Btn onClick={() => setDel(null)}>Huỷ</Btn>
              <Btn
                variant="danger"
                icon={Trash2}
                data-testid="fin-mgmt-del-ok"
                onClick={() => {
                  const e = removeMgmtImport(del.code, del.month, role);
                  if (e) flash(e, 'error');
                  else flash(`Đã xoá số import ${del.code} · ${fmtMonth(del.month)}.`);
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
// Popup import
// ==========================================================================
const MgmtImportModal: React.FC<{
  role: FinRole;
  flash: Flash;
  onClose: () => void;
  byCode: Map<string, BizProject>;
  verOf: (p: BizProject | undefined, m: string) => { no: number; v: number } | null;
}> = ({ role, flash, onClose, byCode, verOf }) => {
  const st = useFinCost();
  const [file, setFile] = useState<File | null>(null);
  const [fileErr, setFileErr] = useState('');
  const [rows, setRows] = useState<PreviewRow[] | null>(null);

  const downloadTemplate = () => {
    const sample = [...byCode.values()].slice(0, 3);
    const m = currentMonth();
    const prev = `${m.slice(5, 7)}/${m.slice(0, 4)}`;
    const ws = XLSX.utils.aoa_to_sheet([
      ['Mã dự án', 'Tên dự án', 'Tháng', 'Số tiền (VNĐ)', 'Ghi chú'],
      ...sample.map((p, i) => [p.masterCode, p.name, prev, 20_000_000 + i * 5_000_000, i === 0 ? 'VD: theo bảng phân bổ của Kế toán' : '']),
    ]);
    ws['!cols'] = [{ wch: 12 }, { wch: 36 }, { wch: 10 }, { wch: 16 }, { wch: 36 }];
    const guide = XLSX.utils.aoa_to_sheet([
      ['Hướng dẫn'],
      ['Mỗi dòng = CP quản lý phân bổ từ tập đoàn của 1 dự án trong 1 tháng.'],
      ['Mã dự án: mã dự án kinh doanh đã cấp (bắt buộc). Tên dự án chỉ để đối chiếu, hệ thống không đọc.'],
      ['Tháng: MM/yyyy (bắt buộc), không sau tháng hiện tại.'],
      ['Số tiền (VNĐ): số ≥ 0 (bắt buộc); số lẻ làm tròn về đồng.'],
      ['Import lại cùng dự án × tháng ⇒ ghi đè số cũ; dự án × tháng không có trong file giữ nguyên.'],
      ['Tháng đã có ver chốt ở màn CP quản lý phân bổ ⇒ CP tài chính dùng ver chốt, số import chỉ lưu.'],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'CP quan ly phan bo');
    XLSX.utils.book_append_sheet(wb, guide, 'Huong dan');
    XLSX.writeFile(wb, 'Mau_import_CP_quan_ly_phan_bo.xlsx');
  };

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
          if (map.code !== undefined && map.month !== undefined && map.amount !== undefined) found = { aoa, hr: i, map };
        }
        if (found) break;
      }
      if (!found) throw new Error('Không thấy dòng tiêu đề có đủ 3 cột Mã dự án · Tháng · Số tiền (VNĐ) — dùng file mẫu.');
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
        const a = parseAmount(get(r, 'amount'));
        if (a === undefined) errors.push('Thiếu Số tiền');
        else if (Number.isNaN(a)) errors.push('Số tiền không phải số');
        else if (a < 0) errors.push('Số tiền không được âm');
        else if (a !== Math.round(a)) warnings.push(`Số lẻ — làm tròn về ${vnd(a)}`);
        if (code && month) {
          const k = `${code}|${month}`;
          if (seen.has(k)) errors.push(`Trùng dự án × tháng với dòng ${seen.get(k)}`);
          else seen.set(k, i + 1);
        }
        if (!errors.length && p && month) {
          const old = importedMgmtOf(st, code, month);
          if (old !== null) warnings.push(`Ghi đè số đã import ${vnd(old)}`);
          const ver = verOf(p, month);
          if (ver) warnings.push(`Tháng đã có ver chốt v${ver.no} (${vnd(ver.v)}) — CP tài chính dùng ver chốt, số import chỉ lưu`);
          if (p.status === 'Kết thúc' && p.closedAt && month > p.closedAt.slice(0, 7)) warnings.push(`Dự án đã đóng ${fmtMonth(p.closedAt.slice(0, 7))} — tháng sau đóng`);
        }
        out.push({ line: i + 1, code, name: p?.name || '', month: month || String(rawM ?? ''), amount: a !== undefined && !Number.isNaN(a) ? Math.round(a) : 0, note: String(get(r, 'note') ?? '').trim(), errors, warnings });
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
      ok.map((r): MgmtImportRow => ({ code: r.code, month: r.month, amount: r.amount, note: r.note })),
      file.name,
      role,
    );
    if (typeof res === 'string') return flash(res, 'error');
    flash(`Đã import ${ok.length} dòng CP quản lý phân bổ (${res.added} mới, ${res.replaced} ghi đè)${bad.length ? `, bỏ qua ${bad.length} dòng lỗi` : ''} — CP tài chính đã tính lại.`);
    onClose();
  };
  const th = `${erp.th} border-t-0`;
  return (
    <div className="fixed inset-0 z-[110] bg-slate-900/40 flex items-center justify-center p-4" onMouseDown={onClose}>
      <div className="bg-white rounded-[4px] shadow-xl w-full max-w-5xl border border-slate-300 flex flex-col max-h-[92vh]" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 h-10 bg-[#1e3a5f] text-white rounded-t-[4px] shrink-0">
          <h3 className="text-[13px] font-bold flex items-center gap-2">
            <Upload size={14} /> Import CP quản lý phân bổ từ tập đoàn
          </h3>
          <button onClick={onClose} className="text-white/80 hover:text-white">
            <X size={16} />
          </button>
        </div>
        <div className="p-4 space-y-3 text-[12.5px] overflow-auto">
          <div className="grid md:grid-cols-2 gap-3">
            <div className="border border-slate-200 rounded-[3px] p-3 space-y-2">
              <p className="font-bold text-[#1e3a5f]">Bước 1 — Chuẩn bị file</p>
              <p className="text-slate-600">Cột bắt buộc: Mã dự án · Tháng (MM/yyyy) · Số tiền (VNĐ); Ghi chú tuỳ chọn. Mỗi dòng = 1 dự án × 1 tháng.</p>
              <Btn icon={Download} className="h-7" onClick={downloadTemplate} data-testid="fin-mgmt-template">
                Tải file mẫu
              </Btn>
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
                  Tổng các dòng hợp lệ: <b className="text-slate-800">{vnd(ok.reduce((s, r) => s + r.amount, 0))}</b>
                </span>
              </div>
              <div className="border border-slate-300 rounded-[3px] overflow-auto max-h-[46vh]">
                <table className={erp.table} data-testid="fin-mgmt-preview">
                  <thead className="sticky top-0">
                    <tr>
                      {['Dòng', 'Kết quả', 'Ghi chú kiểm tra', 'Mã dự án', 'Tên dự án', 'Tháng', 'Số tiền (VNĐ)', 'Ghi chú'].map((h, i) => (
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
                        <td className={`${erp.td} ${erp.num} font-semibold`}>{r.errors.length ? '' : vnd(r.amount)}</td>
                        <td className={`${erp.td} border-r-0 text-slate-600`}>{r.note}</td>
                      </tr>
                    )} />
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50 rounded-b-[4px] shrink-0">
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
