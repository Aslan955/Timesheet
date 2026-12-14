/**
 * Human Resources › Quá trình làm việc (anh Nam chốt 14/12/2026).
 *  - Màn 1 — Danh sách quá trình làm việc: mỗi dòng 1 giai đoạn (Mã NV, Họ tên, Công ty, Khối, Phòng, Vị trí, Level, Từ ngày, Đến ngày, Status);
 *    lọc, tìm, phân trang; HR: Thêm giai đoạn · Import Excel · Xuất Excel. Bấm 1 dòng ⇒ màn 2 của nhân viên đó.
 *  - Màn 2 — Chi tiết quá trình làm việc (theo nhân viên): thông tin nhân viên + giai đoạn hiện tại, toàn bộ các giai đoạn (mới nhất trên cùng),
 *    HR thêm / sửa / xoá từng giai đoạn; lịch sử thay đổi.
 *  - Quy tắc ngày & Status, đồng bộ hồ sơ Employees: xem src/hr/workHistoryStore.ts.
 *  - Phân quyền: HR thêm / sửa / xoá / import / xuất; Nhân viên chỉ xem quá trình của mình ("Xem với tư cách" chỉ để thử trên prototype).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { AlertTriangle, Briefcase, Download, FileSpreadsheet, History, Pencil, Plus, Search, Trash2, Upload, UserRound, X } from 'lucide-react';
import { Btn, ErpPage, ErpTitleBar, FormRow, KpiBox, Panel, Tag, erp } from './erp/Erp';
import { PagedRows } from './erp/Paging';
import { Modal } from './overtime/OtUi';
import { Employee, STATUS_CLS, addDays, navigateTo, parseDateCell, takeNavPayload, useEmployees } from './EmployeePage';
import {
  WH_STATUSES,
  WhStatus,
  WorkRecord,
  activeOf,
  importRecords,
  overlaps,
  recordsOf,
  removeRecord,
  normDivision,
  ruleWarnings,
  saveRecord,
  todayIso,
  useWorkHistory,
  whCompanies,
  whDepartments,
  whDivisions,
  whLevels,
  whPositions,
} from '../hr/workHistoryStore';

export const WORK_HISTORY_SCREEN = 'Quá trình làm việc';
const CRUMBS = ['Human Resources', 'Quá trình làm việc'];
type Role = 'HR' | 'NV';
const ROLE_USER: Record<Role, string> = { HR: 'hr.lan', NV: 'nhanvien' };
const dmy = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const dmyhm = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
const ST_CLS: Record<WhStatus, string> = { Active: 'bg-emerald-50 border-emerald-300 text-emerald-700', Inactive: 'bg-slate-100 border-slate-300 text-slate-600' };
const StatusTag: React.FC<{ s: WhStatus }> = ({ s }) => <Tag cls={ST_CLS[s]}>{s}</Tag>;
const SEL = `${erp.input} h-8`;
/** Số tháng của giai đoạn (đến nay nếu Đến ngày trống). */
const monthsOf = (r: Pick<WorkRecord, 'from' | 'to'>) => {
  const to = r.to || todayIso();
  const m =
    (Number(to.slice(0, 4)) - Number(r.from.slice(0, 4))) * 12 +
    Number(to.slice(5, 7)) -
    Number(r.from.slice(5, 7)) +
    (Number(to.slice(8, 10)) >= Number(r.from.slice(8, 10)) ? 0 : -1);
  return Math.max(0, m);
};
const durText = (r: Pick<WorkRecord, 'from' | 'to'>) => {
  const m = monthsOf(r);
  return m < 1 ? '< 1 tháng' : m >= 12 ? `${Math.floor(m / 12)} năm${m % 12 ? ` ${m % 12} tháng` : ''}` : `${m} tháng`;
};
const norm = (s: unknown) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim();

// ==========================================================================
// Thanh "Xem với tư cách"
// ==========================================================================
const RoleBar: React.FC<{ role: Role; setRole: (r: Role) => void; nvId: string; setNvId: (id: string) => void; emps: Employee[] }> = ({ role, setRole, nvId, setNvId, emps }) => (
  <span className="flex items-center gap-1.5 text-[12px] text-slate-600" title="Chỉ để thử trên prototype — hệ thống thật lấy theo tài khoản đăng nhập">
    Xem với tư cách
    <select value={role} onChange={(e) => setRole(e.target.value as Role)} className={SEL} data-testid="wh-role">
      <option value="HR">Nhân sự (HR)</option>
      <option value="NV">Nhân viên (bản thân)</option>
    </select>
    {role === 'NV' && (
      <select value={nvId} onChange={(e) => setNvId(e.target.value)} className={`${SEL} max-w-[220px]`} data-testid="wh-nv">
        {emps.map((e) => (
          <option key={e.id} value={e.id}>
            {e.code} — {e.fullName}
          </option>
        ))}
      </select>
    )}
  </span>
);

// ==========================================================================
// Form thêm / sửa giai đoạn
// ==========================================================================
const RecordForm: React.FC<{
  emp: Employee;
  initial: WorkRecord;
  isNew: boolean;
  all: WorkRecord[];
  onClose: () => void;
  onSaved: (msg: string) => void;
}> = ({ emp, initial, isNew, all, onClose, onSaved }) => {
  const [d, setD] = useState<WorkRecord>(initial);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [autoClose, setAutoClose] = useState(true);
  const set = (k: keyof WorkRecord, v: string) =>
    setD((x) => {
      const n = { ...x, [k]: v } as WorkRecord;
      if (k === 'division' && !whDepartments(v).includes(n.department)) n.department = '';
      // Có Đến ngày đã qua ⇒ gợi ý Inactive; xoá Đến ngày ⇒ gợi ý Active (HR vẫn chọn lại được)
      if (k === 'to') n.status = v && v < todayIso() ? 'Inactive' : !v ? 'Active' : n.status;
      return n;
    });
  // Dòng Active cũ sẽ tự đóng (chỉ khi thêm mới dòng Active)
  const toClose = isNew && autoClose && d.status === 'Active' && d.from ? recordsOf(all, emp.id).find((r) => r.status === 'Active' && r.from < d.from) : undefined;
  const warns = d.from ? ruleWarnings(all, d, toClose?.id) : [];
  const save = () => {
    const e: Record<string, string> = {};
    (['company', 'division', 'department', 'position', 'level', 'from'] as const).forEach((k) => !d[k] && (e[k] = 'Bắt buộc'));
    if (d.to && d.from && d.to < d.from) e.to = 'Đến ngày không được trước Từ ngày.';
    setErrs(e);
    if (Object.keys(e).length) return;
    const res = saveRecord(d, ROLE_USER.HR, { isNew, autoClose });
    onSaved(
      isNew
        ? `Đã thêm giai đoạn từ ${dmy(d.from)}${res.closed ? ` · giai đoạn cũ tự đóng đến ${dmy(res.closed.to)} (Inactive)` : ''}${d.status === 'Active' ? ' · đã cập nhật hồ sơ nhân viên' : ''}`
        : 'Đã lưu giai đoạn',
    );
  };
  const sel = (k: 'company' | 'division' | 'department' | 'position' | 'level', options: string[], placeholder: string) => (
    <select value={d[k]} onChange={(e) => set(k, e.target.value)} className={`${erp.inputFull} ${errs[k] ? 'border-rose-400' : ''}`} data-testid={`wh-f-${k}`}>
      <option value="">{placeholder}</option>
      {options.map((o) => (
        <option key={o}>{o}</option>
      ))}
      {d[k] && !options.includes(d[k]) && <option value={d[k]}>{d[k]} (không còn trong danh mục)</option>}
    </select>
  );
  return (
    <Modal
      title={`${isNew ? 'Thêm giai đoạn làm việc' : 'Sửa giai đoạn làm việc'} — ${emp.code} ${emp.fullName}`}
      onClose={onClose}
      width="max-w-3xl"
      testId="wh-form"
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="primary" onClick={save} data-testid="wh-f-save">
            Lưu
          </Btn>
        </>
      }
    >
      <div className="grid gap-x-6 gap-y-2.5 md:grid-cols-2">
        <FormRow label="Công ty" required error={errs.company} hint="Danh mục pháp nhân">
          {sel('company', whCompanies(), '— Chọn công ty —')}
        </FormRow>
        <FormRow label="Khối" required error={errs.division} hint="Sơ đồ tổ chức">
          {sel('division', whDivisions(), '— Chọn khối —')}
        </FormRow>
        <FormRow label="Phòng" required error={errs.department} hint={d.division ? `Các phòng thuộc khối ${d.division}` : 'Chọn khối trước'}>
          {sel('department', whDepartments(d.division), d.division ? '— Chọn phòng —' : '— Chọn khối trước —')}
        </FormRow>
        <FormRow label="Vị trí" required error={errs.position} hint="Danh mục vị trí">
          {sel('position', whPositions(), '— Chọn vị trí —')}
        </FormRow>
        <FormRow label="Level" required error={errs.level} hint="Danh mục level">
          {sel('level', whLevels(), '— Chọn level —')}
        </FormRow>
        <FormRow label="Status" required hint="Active = giai đoạn hiện tại">
          <select value={d.status} onChange={(e) => set('status', e.target.value)} className={erp.inputFull} data-testid="wh-f-status">
            {WH_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </FormRow>
        <FormRow label="Từ ngày" required error={errs.from}>
          <input
            type="date"
            value={d.from}
            onChange={(e) => set('from', e.target.value)}
            className={`${erp.inputFull} ${errs.from ? 'border-rose-400' : ''}`}
            data-testid="wh-f-from"
          />
        </FormRow>
        <FormRow label="Đến ngày" error={errs.to} hint="Để trống nếu đang làm">
          <input
            type="date"
            value={d.to}
            min={d.from || undefined}
            onChange={(e) => set('to', e.target.value)}
            className={`${erp.inputFull} ${errs.to ? 'border-rose-400' : ''}`}
            data-testid="wh-f-to"
          />
        </FormRow>
        <FormRow label="Ghi chú" className="md:col-span-2">
          <input
            value={d.note}
            onChange={(e) => set('note', e.target.value)}
            placeholder="VD: Thăng level theo kỳ đánh giá 2026, điều chuyển khối…"
            className={erp.inputFull}
            data-testid="wh-f-note"
          />
        </FormRow>
      </div>
      {isNew && recordsOf(all, emp.id).some((r) => r.status === 'Active') && (
        <label className="flex items-start gap-2 text-[12px] text-slate-700 bg-sky-50 border border-sky-200 rounded-[3px] px-3 py-2 cursor-pointer">
          <input type="checkbox" checked={autoClose} onChange={(e) => setAutoClose(e.target.checked)} className="mt-0.5" data-testid="wh-f-autoclose" />
          <span>
            Tự đóng giai đoạn đang Active khi thêm giai đoạn mới Active
            {toClose ? (
              <>
                : giai đoạn <b>{dmy(toClose.from)} – nay</b> ({toClose.position} {toClose.level}) sẽ có Đến ngày <b>{dmy(addDays(d.from, -1))}</b> và chuyển <b>Inactive</b>.
              </>
            ) : (
              '.'
            )}
          </span>
        </label>
      )}
      {warns.length > 0 && (
        <div className="flex gap-2 text-[12px] text-amber-800 bg-amber-50 border border-amber-300 rounded-[3px] px-3 py-2" data-testid="wh-f-warn">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <div>
            <b>Cảnh báo (vẫn lưu được):</b>
            <ul className="mt-0.5 space-y-0.5">
              {warns.map((w, i) => (
                <li key={i}>• {w}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {d.status === 'Active' && (
        <p className="text-[11.5px] text-slate-500">
          Lưu dòng Active ⇒ Công ty / Khối / Phòng ban / Vị trí / Level trong hồ sơ nhân viên (Employees) cập nhật theo dòng Active mới nhất.
        </p>
      )}
    </Modal>
  );
};

// ==========================================================================
// Import Excel
// ==========================================================================
const IMPORT_COLS = ['Mã NV', 'Công ty', 'Khối', 'Phòng', 'Vị trí', 'Level', 'Từ ngày', 'Đến ngày', 'Status', 'Ghi chú'];
const IMPORT_REQ = ['Mã NV', 'Công ty', 'Khối', 'Phòng', 'Vị trí', 'Level', 'Từ ngày', 'Status'];
const HOW: Record<string, string> = {
  'Mã NV': 'Mã nhân viên có trong Employees',
  'Công ty': 'Lấy từ danh mục pháp nhân',
  Khối: 'Lấy từ sơ đồ tổ chức',
  Phòng: 'Lấy từ sơ đồ tổ chức (phòng thuộc khối)',
  'Vị trí': 'Lấy từ danh mục vị trí',
  Level: 'Lấy từ danh mục level',
  'Từ ngày': 'dd/mm/yyyy',
  'Đến ngày': 'dd/mm/yyyy (để trống nếu đang làm)',
  Status: 'Active/Inactive',
  'Ghi chú': 'Không bắt buộc',
};
const downloadTemplate = (emps: Employee[]) => {
  const e = emps[0];
  const ws = XLSX.utils.aoa_to_sheet([
    IMPORT_COLS.map((c) => (IMPORT_REQ.includes(c) ? `${c} *` : c)),
    [e?.code || 'V00001', whCompanies()[0], 'G1', whDepartments('G1')[1], whPositions()[0], whLevels()[2], '01/01/2026', '', 'Active', ''],
  ]);
  ws['!cols'] = IMPORT_COLS.map(() => ({ wch: 18 }));
  const guide = XLSX.utils.aoa_to_sheet([
    ['Trường thông tin', ...IMPORT_COLS],
    ['Cách nhập', ...IMPORT_COLS.map((c) => HOW[c])],
    [],
    ['Ghi chú'],
    ['- Cột có dấu * là bắt buộc.'],
    ['- Cùng Mã NV + Từ ngày đã có ⇒ cập nhật dòng đó; chưa có ⇒ thêm mới.'],
    ['- Import giữ đúng ngày và Status trong file (không tự đóng giai đoạn cũ); giai đoạn chồng ngày / nhiều dòng Active chỉ cảnh báo.'],
  ]);
  guide['!cols'] = [{ wch: 18 }, ...IMPORT_COLS.map(() => ({ wch: 26 }))];
  const tree = whDivisions().flatMap((k) => whDepartments(k).map((p) => [k, p]));
  const n = Math.max(whCompanies().length, tree.length, whPositions().length, whLevels().length);
  const dm = XLSX.utils.aoa_to_sheet([
    ['Công ty (pháp nhân)', '', 'Khối', 'Phòng', '', 'Vị trí', '', 'Level'],
    ...Array.from({ length: n }, (_, i) => [whCompanies()[i] || '', '', tree[i]?.[0] || '', tree[i]?.[1] || '', '', whPositions()[i] || '', '', whLevels()[i] || '']),
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'QuaTrinhLamViec');
  XLSX.utils.book_append_sheet(wb, guide, 'HuongDan');
  XLSX.utils.book_append_sheet(wb, dm, 'DanhMuc');
  XLSX.writeFile(wb, 'Mau_import_qua_trinh_lam_viec.xlsx');
};
interface ImpRow {
  line: number;
  code: string;
  name: string;
  rec?: WorkRecord;
  updateId?: string;
  errors: string[];
  warns: string[];
}
const parseImport = (wb: XLSX.WorkBook, emps: Employee[], all: WorkRecord[]): { rows: ImpRow[]; error?: string } => {
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: '' });
  const head = (aoa[0] || []).map((h) => norm(String(h).replace('*', '')));
  const idx: Record<string, number> = {};
  IMPORT_COLS.forEach((c) => (idx[c] = head.indexOf(norm(c))));
  const miss = IMPORT_REQ.filter((c) => idx[c] < 0);
  if (miss.length) return { rows: [], error: `File thiếu cột: ${miss.join(', ')}. Hãy dùng file mẫu.` };
  const pick = (list: string[], v: string) => list.find((o) => norm(o) === norm(v));
  const rows: ImpRow[] = [];
  const pending: WorkRecord[] = [];
  aoa.slice(1).forEach((r, i) => {
    if (!r.some((v) => String(v ?? '').trim())) return;
    const g = (c: string) => (idx[c] >= 0 ? r[idx[c]] : '');
    const s = (c: string) => String(g(c) ?? '').trim();
    const errors: string[] = [];
    const warns: string[] = [];
    const code = s('Mã NV');
    const e = emps.find((x) => norm(x.code) === norm(code));
    if (!code) errors.push('Thiếu Mã NV');
    else if (!e) errors.push(`Mã NV ${code} không có trong Employees`);
    const company = pick(whCompanies(), s('Công ty'));
    if (!s('Công ty')) errors.push('Thiếu Công ty');
    else if (!company) errors.push(`Công ty "${s('Công ty')}" không có trong danh mục pháp nhân`);
    const division = pick(whDivisions(), s('Khối'));
    if (!s('Khối')) errors.push('Thiếu Khối');
    else if (!division) errors.push(`Khối "${s('Khối')}" không có trong sơ đồ tổ chức`);
    const department = division ? pick(whDepartments(division), s('Phòng')) : undefined;
    if (!s('Phòng')) errors.push('Thiếu Phòng');
    else if (division && !department) errors.push(`Phòng "${s('Phòng')}" không thuộc khối ${division}`);
    const position = pick(whPositions(), s('Vị trí'));
    if (!s('Vị trí')) errors.push('Thiếu Vị trí');
    else if (!position) errors.push(`Vị trí "${s('Vị trí')}" không có trong danh mục vị trí`);
    const level = pick(whLevels(), s('Level'));
    if (!s('Level')) errors.push('Thiếu Level');
    else if (!level) errors.push(`Level "${s('Level')}" không có trong danh mục level`);
    const from = parseDateCell(g('Từ ngày'));
    const to = parseDateCell(g('Đến ngày'));
    if (!from) errors.push(from === '' ? 'Thiếu Từ ngày' : `Từ ngày "${s('Từ ngày')}" sai định dạng dd/mm/yyyy`);
    if (to === null) errors.push(`Đến ngày "${s('Đến ngày')}" sai định dạng dd/mm/yyyy`);
    if (from && to && to < from) errors.push('Đến ngày trước Từ ngày');
    const status = WH_STATUSES.find((x) => norm(x) === norm(s('Status')));
    if (!s('Status')) errors.push('Thiếu Status');
    else if (!status) errors.push(`Status "${s('Status')}" phải là Active hoặc Inactive`);
    let rec: WorkRecord | undefined;
    let updateId: string | undefined;
    if (!errors.length && e && from && status) {
      const old = all.find((x) => x.empId === e.id && x.from === from);
      updateId = old?.id;
      rec = {
        id: old?.id || `imp-${i}`,
        empId: e.id,
        company: company!,
        division: division!,
        department: department!,
        position: position!,
        level: level!,
        from,
        to: to || '',
        status,
        note: s('Ghi chú'),
        createdAt: '',
        createdBy: '',
        updatedAt: '',
        updatedBy: '',
      };
      if (pending.some((p) => p.empId === e.id && p.from === from)) errors.push(`Trùng dòng khác trong file (cùng Mã NV, Từ ngày ${dmy(from)})`);
      else {
        // Cảnh báo theo dữ liệu sau import (bỏ dòng sẽ bị cập nhật)
        const base = [...all.filter((x) => x.id !== updateId), ...pending];
        warns.push(...ruleWarnings(base, rec));
        pending.push(rec);
      }
    }
    rows.push({ line: i + 2, code, name: e?.fullName || '', rec: errors.length ? undefined : rec, updateId, errors, warns });
  });
  return { rows };
};
const ImportModal: React.FC<{ emps: Employee[]; all: WorkRecord[]; onClose: () => void; onDone: (msg: string) => void }> = ({ emps, all, onClose, onDone }) => {
  const [file, setFile] = useState<{ name: string; wb: XLSX.WorkBook } | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const res = useMemo(() => (file ? parseImport(file.wb, emps, all) : null), [file, emps, all]);
  const ok = res?.rows.filter((r) => r.rec) || [];
  const bad = res?.rows.filter((r) => !r.rec) || [];
  const pickFile = (f?: File) => {
    if (!f) return;
    const r = new FileReader();
    r.onload = () => setFile({ name: f.name, wb: XLSX.read(r.result, { type: 'array', cellDates: true }) });
    r.readAsArrayBuffer(f);
  };
  return (
    <Modal
      title="Import quá trình làm việc"
      onClose={onClose}
      width="max-w-6xl"
      testId="wh-import"
      footer={
        <>
          <Btn onClick={onClose}>Đóng</Btn>
          <Btn
            variant="primary"
            disabled={!ok.length}
            onClick={() => {
              importRecords(
                ok.map((r) => ({ rec: r.rec!, updateId: r.updateId })),
                ROLE_USER.HR,
                file!.name,
              );
              onDone(
                `Đã import ${ok.length} dòng (${ok.filter((r) => !r.updateId).length} thêm mới, ${ok.filter((r) => r.updateId).length} cập nhật)${bad.length ? ` · bỏ qua ${bad.length} dòng lỗi` : ''}`,
              );
            }}
            data-testid="wh-imp-run"
          >
            Import {ok.length ? `${ok.length} dòng hợp lệ` : ''}
          </Btn>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Btn icon={Download} onClick={() => downloadTemplate(emps)} data-testid="wh-imp-tpl">
          Tải file mẫu
        </Btn>
        <Btn icon={Upload} onClick={() => ref.current?.click()}>
          Chọn file Excel
        </Btn>
        <input ref={ref} type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => (pickFile(e.target.files?.[0]), (e.target.value = ''))} data-testid="wh-imp-file" />
        <span className="text-[12px] text-slate-600">{file ? file.name : 'Chưa chọn file'}</span>
      </div>
      <table className="w-full border-collapse text-[12px]">
        <tbody>
          <tr>
            <th className="bg-[#f3f6fa] border border-slate-200 px-2 py-1 text-left w-28">Trường thông tin</th>
            {IMPORT_COLS.map((c) => (
              <th key={c} className="bg-[#f3f6fa] border border-slate-200 px-2 py-1 text-left font-semibold">
                {c}
                {IMPORT_REQ.includes(c) && <span className="text-rose-600"> *</span>}
              </th>
            ))}
          </tr>
          <tr>
            <th className="bg-[#f3f6fa] border border-slate-200 px-2 py-1 text-left font-semibold">Cách nhập</th>
            {IMPORT_COLS.map((c) => (
              <td key={c} className="border border-slate-200 px-2 py-1 text-slate-600">
                {HOW[c]}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      <p className="text-[11.5px] text-slate-500">
        Cùng Mã NV + Từ ngày đã có ⇒ cập nhật dòng đó; chưa có ⇒ thêm mới. Import giữ đúng ngày và Status trong file (không tự đóng giai đoạn cũ); chồng ngày / nhiều dòng Active
        chỉ cảnh báo.
      </p>
      {res?.error && <div className="text-[12px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[3px] px-3 py-2">{res.error}</div>}
      {res && !res.error && (
        <>
          <div className="flex flex-wrap gap-2 text-[12px]">
            <Tag cls="bg-emerald-50 border-emerald-300 text-emerald-700">{ok.filter((r) => !r.updateId).length} thêm mới</Tag>
            <Tag cls="bg-sky-50 border-sky-200 text-sky-700">{ok.filter((r) => r.updateId).length} cập nhật</Tag>
            <Tag cls="bg-amber-50 border-amber-300 text-amber-700">{ok.filter((r) => r.warns.length).length} có cảnh báo</Tag>
            <Tag cls="bg-rose-50 border-rose-300 text-rose-700">{bad.length} lỗi (bỏ qua)</Tag>
          </div>
          <div className="overflow-x-auto">
            <table className={erp.table} data-testid="wh-imp-table">
              <thead>
                <tr>
                  {['Dòng', 'Kết quả', 'Mã NV', 'Họ tên', 'Công ty', 'Khối', 'Phòng', 'Vị trí', 'Level', 'Từ ngày', 'Đến ngày', 'Status', 'Lỗi / cảnh báo'].map((h) => (
                    <th key={h} className={`${erp.th} text-left`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <PagedRows
                  rows={res.rows}
                  render={(r) => (
                    <tr key={r.line} className={`${erp.tr} align-top`}>
                      <td className={`${erp.td} text-center`}>{r.line}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>
                        {!r.rec ? (
                          <Tag cls="bg-rose-50 border-rose-300 text-rose-700">Lỗi</Tag>
                        ) : r.updateId ? (
                          <Tag cls="bg-sky-50 border-sky-200 text-sky-700">Cập nhật</Tag>
                        ) : (
                          <Tag cls="bg-emerald-50 border-emerald-300 text-emerald-700">Thêm mới</Tag>
                        )}
                      </td>
                      <td className={`${erp.td} ${erp.code}`}>{r.code}</td>
                      <td className={erp.td}>{r.name}</td>
                      <td className={erp.td}>{r.rec?.company}</td>
                      <td className={erp.td}>{r.rec?.division}</td>
                      <td className={erp.td}>{r.rec?.department}</td>
                      <td className={erp.td}>{r.rec?.position}</td>
                      <td className={erp.td}>{r.rec?.level}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>{r.rec ? dmy(r.rec.from) : ''}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>{r.rec ? dmy(r.rec.to) : ''}</td>
                      <td className={erp.td}>{r.rec && <StatusTag s={r.rec.status} />}</td>
                      <td className={`${erp.td} text-[11.5px]`}>
                        {r.errors.map((x, j) => (
                          <div key={j} className="text-rose-700">
                            • {x}
                          </div>
                        ))}
                        {r.warns.map((x, j) => (
                          <div key={j} className="text-amber-700">
                            • {x}
                          </div>
                        ))}
                      </td>
                    </tr>
                  )}
                />
              </tbody>
            </table>
          </div>
        </>
      )}
    </Modal>
  );
};

// ==========================================================================
// Bảng các giai đoạn của 1 nhân viên (dùng ở màn chi tiết và tab trong hồ sơ Employees)
// ==========================================================================
export const StageTable: React.FC<{ rows: WorkRecord[]; canEdit?: boolean; onEdit?: (r: WorkRecord) => void; onDelete?: (r: WorkRecord) => void; testid?: string }> = ({
  rows,
  canEdit,
  onEdit,
  onDelete,
  testid,
}) => {
  const head = ['STT', 'Công ty', 'Khối', 'Phòng', 'Vị trí', 'Level', 'Từ ngày', 'Đến ngày', 'Thời gian', 'Status', 'Ghi chú', ...(canEdit ? ['Thao tác'] : [])];
  return (
    <div className="overflow-x-auto">
      <table className={erp.table} data-testid={testid}>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} className={`${erp.th} text-left border-t-0 ${i === 0 ? 'border-l-0 w-12 text-center' : ''} ${i === head.length - 1 ? 'border-r-0' : ''}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <PagedRows
            rows={rows}
            render={(r, i) => {
              const clash = rows.some((o) => o.id !== r.id && overlaps(o, r));
              return (
                <tr key={r.id} className={`${erp.tr} ${r.status === 'Active' ? '!bg-emerald-50/60' : ''}`} data-testid={`wh-stage-${r.from}`}>
                  <td className={`${erp.td} border-l-0 text-center text-slate-500`}>{i + 1}</td>
                  <td className={erp.td}>{r.company}</td>
                  <td className={erp.td}>{r.division}</td>
                  <td className={erp.td}>{r.department}</td>
                  <td className={erp.td}>{r.position}</td>
                  <td className={erp.td}>{r.level}</td>
                  <td className={`${erp.td} whitespace-nowrap`}>{dmy(r.from)}</td>
                  <td className={`${erp.td} whitespace-nowrap`}>{r.to ? dmy(r.to) : <span className="text-slate-400">nay</span>}</td>
                  <td className={`${erp.td} whitespace-nowrap text-slate-600`}>
                    {durText(r)}
                    {clash && (
                      <span className="ml-1 text-amber-600" title="Chồng ngày với giai đoạn khác">
                        <AlertTriangle size={12} className="inline -mt-0.5" />
                      </span>
                    )}
                  </td>
                  <td className={erp.td}>
                    <StatusTag s={r.status} />
                  </td>
                  <td className={`${erp.td} text-[11.5px] text-slate-600 ${canEdit ? '' : 'border-r-0'}`}>{r.note}</td>
                  {canEdit && (
                    <td className={`${erp.td} border-r-0 whitespace-nowrap`}>
                      <button type="button" className="text-[#1f5fa8] hover:underline text-[12px] mr-3" onClick={() => onEdit?.(r)} data-testid={`wh-edit-${r.from}`}>
                        <Pencil size={12} className="inline -mt-0.5" /> Sửa
                      </button>
                      <button type="button" className="text-rose-600 hover:underline text-[12px]" onClick={() => onDelete?.(r)} data-testid={`wh-del-${r.from}`}>
                        <Trash2 size={12} className="inline -mt-0.5" /> Xoá
                      </button>
                    </td>
                  )}
                </tr>
              );
            }}
          />
          {!rows.length && (
            <tr>
              <td colSpan={head.length} className={`${erp.td} border-x-0 py-6 text-center text-slate-400`}>
                Chưa có giai đoạn làm việc nào.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};

/** Tab "Quá trình làm việc" trong hồ sơ Employees — chỉ xem, sửa ở màn Quá trình làm việc. */
export const EmployeeWorkTab: React.FC<{ emp: Employee }> = ({ emp }) => {
  const { records } = useWorkHistory();
  const rows = recordsOf(records, emp.id);
  return (
    <Panel
      title="Quá trình làm việc"
      icon={Briefcase}
      noPad
      actions={
        <Btn className="h-7" onClick={() => navigateTo(WORK_HISTORY_SCREEN, { employeeId: emp.id })} data-testid="emp-wh-open">
          Mở màn Quá trình làm việc
        </Btn>
      }
    >
      <StageTable rows={rows} testid="emp-wh-table" />
      <div className="px-3 py-1.5 border-t border-slate-200 text-[11.5px] text-slate-500">
        Khối / Phòng ban / Vị trí / Level của hồ sơ lấy theo dòng Active mới nhất. Thêm / sửa / xoá giai đoạn ở Human Resources › Quá trình làm việc.
      </div>
    </Panel>
  );
};

// ==========================================================================
// Màn 2 — Chi tiết quá trình làm việc (theo nhân viên)
// ==========================================================================
const blankFrom = (emp: Employee, all: WorkRecord[]): WorkRecord => {
  const a = activeOf(all, emp.id);
  return {
    id: '',
    empId: emp.id,
    company: a?.company || (whCompanies().includes(emp.company) ? emp.company : ''),
    division: a?.division || normDivision(emp.division),
    department: a?.department || emp.department,
    position: a?.position || emp.position,
    level: a?.level || emp.level,
    from: todayIso(),
    to: '',
    status: 'Active',
    note: '',
    createdAt: '',
    createdBy: '',
    updatedAt: '',
    updatedBy: '',
  };
};
const Detail: React.FC<{ emp: Employee; role: Role; roleBar: React.ReactNode; onBack?: () => void; flash: (m: string) => void }> = ({ emp, role, roleBar, onBack, flash }) => {
  const { records, logs } = useWorkHistory();
  const rows = recordsOf(records, emp.id);
  const act = activeOf(records, emp.id);
  const myLogs = logs.filter((l) => l.empId === emp.id).reverse();
  const [form, setForm] = useState<{ rec: WorkRecord; isNew: boolean } | null>(null);
  const [del, setDel] = useState<WorkRecord | null>(null);
  const isHR = role === 'HR';
  const info: [string, React.ReactNode][] = [
    ['Mã NV', <span className={erp.code}>{emp.code}</span>],
    ['Họ và tên', <b>{emp.fullName}</b>],
    ['Ngày vào làm', dmy(emp.joinDate)],
    ['Trạng thái làm việc', <Tag cls={STATUS_CLS[emp.status]}>{emp.status}</Tag>],
    ['Công ty hiện tại', act?.company || '—'],
    ['Khối / Phòng hiện tại', act ? `${act.division} › ${act.department}` : '—'],
    ['Vị trí / Level hiện tại', act ? `${act.position} · ${act.level}` : '—'],
    ['Giai đoạn hiện tại từ', act ? `${dmy(act.from)} (${durText(act)})` : '—'],
  ];
  return (
    <ErpPage>
      <ErpTitleBar
        onBack={onBack}
        title={`Quá trình làm việc — ${emp.code} ${emp.fullName}`}
        actions={
          <>
            {roleBar}
            {isHR && (
              <Btn variant="primary" icon={Plus} onClick={() => setForm({ rec: blankFrom(emp, records), isNew: true })} data-testid="wh-add-stage">
                Thêm giai đoạn
              </Btn>
            )}
          </>
        }
        meta={[
          { label: 'Số giai đoạn', value: rows.length },
          { label: 'Tổng thời gian', value: rows.length ? durText({ from: rows[rows.length - 1].from, to: act ? '' : rows[0].to }) : '—' },
        ]}
      />
      {!act && rows.length > 0 && emp.status !== 'Đã nghỉ việc' && (
        <div className="flex gap-2 text-[12px] text-amber-800 bg-amber-50 border border-amber-300 rounded-[3px] px-3 py-2">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" /> Nhân viên đang làm việc nhưng chưa có giai đoạn Active.
        </div>
      )}
      <Panel title="Thông tin nhân viên" icon={UserRound} noPad>
        <table className="w-full border-collapse text-[13px]">
          <tbody>
            {[0, 2, 4, 6].map((i) => (
              <tr key={i}>
                {info.slice(i, i + 2).map(([l, v]) => (
                  <React.Fragment key={l}>
                    <th className="bg-[#f3f6fa] border border-slate-200 px-3 py-1.5 text-left font-medium text-slate-600 w-[18%]">{l}</th>
                    <td className="border border-slate-200 px-3 py-1.5 w-[32%]">{v}</td>
                  </React.Fragment>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Panel title={`Các giai đoạn làm việc (${rows.length})`} icon={Briefcase} noPad>
        <StageTable rows={rows} canEdit={isHR} onEdit={(r) => setForm({ rec: r, isNew: false })} onDelete={(r) => setDel(r)} testid="wh-stages" />
        <div className="px-3 py-1.5 border-t border-slate-200 text-[11.5px] text-slate-500">
          Mới nhất trên cùng; dòng nền xanh là giai đoạn Active. Thêm giai đoạn Active mới ⇒ giai đoạn Active cũ tự đóng (Đến ngày = Từ ngày mới − 1, Inactive); HR vẫn sửa tay được
          ngày và Status.
        </div>
      </Panel>
      <Panel title={`Lịch sử thay đổi (${myLogs.length})`} icon={History} noPad collapsible defaultOpen={myLogs.length > 0}>
        <table className={erp.table}>
          <thead>
            <tr>
              {['Thời gian', 'Người thực hiện', 'Thao tác', 'Nội dung'].map((h) => (
                <th key={h} className={`${erp.th} text-left border-t-0`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <PagedRows
              rows={myLogs}
              render={(l) => (
                <tr key={l.id} className={`${erp.tr} align-top`}>
                  <td className={`${erp.td} whitespace-nowrap w-40`}>{dmyhm(l.at)}</td>
                  <td className={`${erp.td} w-28`}>{l.by}</td>
                  <td className={`${erp.td} font-semibold w-52`}>{l.action}</td>
                  <td className={`${erp.td} text-slate-600`}>
                    {l.changes.map((c, j) => (
                      <div key={j}>• {c}</div>
                    ))}
                  </td>
                </tr>
              )}
            />
            {!myLogs.length && (
              <tr>
                <td colSpan={4} className={`${erp.td} py-4 text-center text-slate-400`}>
                  Chưa có thay đổi nào trong phiên này.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Panel>
      {form && <RecordForm emp={emp} initial={form.rec} isNew={form.isNew} all={records} onClose={() => setForm(null)} onSaved={(m) => (setForm(null), flash(m))} />}
      {del && (
        <Modal
          title="Xoá giai đoạn làm việc"
          onClose={() => setDel(null)}
          width="max-w-lg"
          footer={
            <>
              <Btn onClick={() => setDel(null)}>Huỷ</Btn>
              <Btn variant="danger" onClick={() => (removeRecord(del.id, ROLE_USER.HR), setDel(null), flash('Đã xoá giai đoạn'))} data-testid="wh-del-ok">
                Xoá
              </Btn>
            </>
          }
        >
          <p>
            Xoá giai đoạn{' '}
            <b>
              {dmy(del.from)} – {del.to ? dmy(del.to) : 'nay'}
            </b>{' '}
            ({del.company} · {del.division} › {del.department} · {del.position} {del.level})?
          </p>
          {del.status === 'Active' && <p className="text-amber-700">Đây là dòng Active — hồ sơ nhân viên sẽ lấy theo dòng Active còn lại (nếu có).</p>}
        </Modal>
      )}
    </ErpPage>
  );
};

// ==========================================================================
// Màn 1 — Danh sách quá trình làm việc
// ==========================================================================
export const WorkHistoryPage: React.FC = () => {
  const emps = useEmployees();
  const { records } = useWorkHistory();
  const [role, setRole] = useState<Role>('HR');
  const [nvId, setNvId] = useState('V00412');
  const [openId, setOpenId] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [fCompany, setFCompany] = useState('');
  const [fDiv, setFDiv] = useState('');
  const [fDept, setFDept] = useState('');
  const [fPos, setFPos] = useState('');
  const [fLevel, setFLevel] = useState('');
  const [fStatus, setFStatus] = useState<'' | WhStatus>('');
  const [kpi, setKpi] = useState<'' | 'noActive'>('');
  const [addFor, setAddFor] = useState<Employee | null>(null);
  const [pickEmp, setPickEmp] = useState(false);
  const [imp, setImp] = useState(false);
  const [msg, setMsg] = useState('');
  const flash = (m: string) => {
    setMsg(m);
    window.setTimeout(() => setMsg((x) => (x === m ? '' : x)), 5000);
  };
  // Mở thẳng chi tiết khi đi từ hồ sơ Employees
  useEffect(() => {
    const p = takeNavPayload();
    if (p?.employeeId) setOpenId(p.employeeId);
  }, []);
  const empOf = useMemo(() => new Map(emps.map((e) => [e.id, e])), [emps]);
  const roleBar = <RoleBar role={role} setRole={(r) => (setRole(r), setOpenId(null))} nvId={nvId} setNvId={(id) => (setNvId(id), setOpenId(null))} emps={emps} />;
  const isHR = role === 'HR';
  const scope = isHR ? records : records.filter((r) => r.empId === nvId);
  const noActive = emps.filter((e) => e.status !== 'Đã nghỉ việc' && !activeOf(records, e.id));
  const n = norm(q);
  const rows = scope
    .filter((r) => {
      const e = empOf.get(r.empId);
      return (
        (!kpi || noActive.some((x) => x.id === r.empId)) &&
        (!fCompany || r.company === fCompany) &&
        (!fDiv || r.division === fDiv) &&
        (!fDept || r.department === fDept) &&
        (!fPos || r.position === fPos) &&
        (!fLevel || r.level === fLevel) &&
        (!fStatus || r.status === fStatus) &&
        (!n || norm(`${e?.code} ${e?.fullName} ${r.note}`).includes(n))
      );
    })
    .sort((a, b) => (empOf.get(a.empId)?.code || '').localeCompare(empOf.get(b.empId)?.code || '') || b.from.localeCompare(a.from));

  // Nhân viên chỉ xem quá trình của mình ⇒ mở thẳng màn chi tiết của mình
  const detailId = isHR ? openId : openId || null;
  const detailEmp = detailId ? empOf.get(detailId) : undefined;
  if (detailEmp && (isHR || detailEmp.id === nvId))
    return (
      <>
        <Detail emp={detailEmp} role={role} roleBar={roleBar} onBack={() => setOpenId(null)} flash={flash} />
        {msg && <Toast msg={msg} onClose={() => setMsg('')} />}
      </>
    );

  const exportXlsx = () => {
    const aoa = [
      ['STT', 'Mã NV', 'Họ và tên', 'Công ty', 'Khối', 'Phòng', 'Vị trí', 'Level', 'Từ ngày', 'Đến ngày', 'Status', 'Ghi chú'],
      ...rows.map((r, i) => {
        const e = empOf.get(r.empId);
        return [i + 1, e?.code || r.empId, e?.fullName || '', r.company, r.division, r.department, r.position, r.level, dmy(r.from), dmy(r.to), r.status, r.note];
      }),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [6, 10, 24, 16, 8, 22, 14, 10, 12, 12, 10, 30].map((wch) => ({ wch }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'QuaTrinhLamViec');
    XLSX.writeFile(wb, `qua-trinh-lam-viec_${todayIso().replace(/-/g, '')}.xlsx`);
    flash(`Đã xuất ${rows.length} dòng ra Excel`);
  };
  const clearAll = () => (setQ(''), setFCompany(''), setFDiv(''), setFDept(''), setFPos(''), setFLevel(''), setFStatus(''), setKpi(''));
  const selF = (v: string, setV: (s: string) => void, all: string[], label: string, tid: string) => (
    <select value={v} onChange={(e) => setV(e.target.value)} className={SEL} data-testid={tid}>
      <option value="">{label}</option>
      {all.map((o) => (
        <option key={o}>{o}</option>
      ))}
    </select>
  );
  const empCount = new Set(scope.map((r) => r.empId)).size;
  return (
    <ErpPage>
      <ErpTitleBar
        crumbs={CRUMBS}
        title="Danh sách quá trình làm việc"
        actions={
          <>
            {roleBar}
            {isHR && (
              <>
                <Btn icon={Upload} onClick={() => setImp(true)} data-testid="wh-import-btn">
                  Import Excel
                </Btn>
                <Btn icon={FileSpreadsheet} onClick={exportXlsx} data-testid="wh-export">
                  Xuất Excel
                </Btn>
                <Btn variant="primary" icon={Plus} onClick={() => setPickEmp(true)} data-testid="wh-add">
                  Thêm giai đoạn
                </Btn>
              </>
            )}
          </>
        }
      />
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <KpiBox label="Nhân viên có quá trình" value={empCount} sub={isHR ? `/ ${emps.length} nhân viên trong Employees` : 'Chỉ xem quá trình của bạn'} />
        <KpiBox
          label="Số giai đoạn"
          value={scope.length}
          sub={`${scope.filter((r) => r.status === 'Active').length} Active · ${scope.filter((r) => r.status === 'Inactive').length} Inactive`}
        />
        <KpiBox
          label="Thay đổi trong năm nay"
          value={scope.filter((r) => r.from.slice(0, 4) === todayIso().slice(0, 4)).length}
          sub="Giai đoạn bắt đầu trong năm (thăng level, điều chuyển, vào mới)"
        />
        {isHR ? (
          <KpiBox
            label="Đang làm việc chưa có dòng Active"
            value={noActive.length}
            tone={noActive.length ? 'bad' : 'good'}
            sub={noActive.length ? 'Bấm để lọc' : 'Đủ dòng Active'}
            onClick={noActive.length ? () => setKpi((k) => (k ? '' : 'noActive')) : undefined}
            active={kpi === 'noActive'}
          />
        ) : (
          <KpiBox
            label="Giai đoạn hiện tại"
            value={activeOf(records, nvId)?.level || '—'}
            sub={activeOf(records, nvId) ? `${activeOf(records, nvId)!.position} · từ ${dmy(activeOf(records, nvId)!.from)}` : 'Chưa có dòng Active'}
          />
        )}
      </div>
      <Panel title="Quá trình làm việc" icon={Briefcase} noPad>
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 bg-[#f7f9fc]">
          <span className="relative">
            <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm mã NV, họ tên, ghi chú" className={`${SEL} w-[220px] pl-7`} data-testid="wh-q" />
          </span>
          {selF(fCompany, setFCompany, whCompanies(), 'Tất cả công ty', 'wh-f-company-filter')}
          {selF(fDiv, (v) => (setFDiv(v), setFDept('')), whDivisions(), 'Tất cả khối', 'wh-f-div')}
          {selF(fDept, setFDept, fDiv ? whDepartments(fDiv) : [...new Set(whDivisions().flatMap(whDepartments))], 'Tất cả phòng', 'wh-f-dept')}
          {selF(fPos, setFPos, whPositions(), 'Tất cả vị trí', 'wh-f-pos')}
          {selF(fLevel, setFLevel, whLevels(), 'Tất cả level', 'wh-f-level')}
          {selF(fStatus, (v) => setFStatus(v as '' | WhStatus), WH_STATUSES, 'Tất cả status', 'wh-f-st')}
          {(q || fCompany || fDiv || fDept || fPos || fLevel || fStatus || kpi) && (
            <button type="button" className="text-[12px] text-[#1f5fa8] hover:underline" onClick={clearAll}>
              Bỏ lọc
            </button>
          )}
          <span className="ml-auto text-[12px] text-slate-500">{rows.length} giai đoạn</span>
        </div>
        <div className="overflow-x-auto">
          <table className={erp.table} data-testid="wh-table">
            <thead>
              <tr>
                {['STT', 'Mã NV', 'Họ và tên', 'Công ty', 'Khối', 'Phòng', 'Vị trí', 'Level', 'Từ ngày', 'Đến ngày', 'Status', 'Cập nhật'].map((h, i) => (
                  <th key={h} className={`${erp.th} text-left border-t-0 ${i === 0 ? 'border-l-0 w-12 text-center' : ''} ${i === 11 ? 'border-r-0' : ''}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <PagedRows
                rows={rows}
                render={(r, i) => {
                  const e = empOf.get(r.empId);
                  return (
                    <tr key={r.id} className={`${erp.tr} cursor-pointer`} onClick={() => setOpenId(r.empId)} data-testid={`wh-row-${e?.code}-${r.from}`}>
                      <td className={`${erp.td} border-l-0 text-center text-slate-500`}>{i + 1}</td>
                      <td className={`${erp.td} ${erp.code}`}>{e?.code || r.empId}</td>
                      <td className={`${erp.td} font-semibold whitespace-nowrap`}>{e?.fullName}</td>
                      <td className={erp.td}>{r.company}</td>
                      <td className={erp.td}>{r.division}</td>
                      <td className={erp.td}>{r.department}</td>
                      <td className={erp.td}>{r.position}</td>
                      <td className={erp.td}>{r.level}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>{dmy(r.from)}</td>
                      <td className={`${erp.td} whitespace-nowrap`}>{r.to ? dmy(r.to) : <span className="text-slate-400">nay</span>}</td>
                      <td className={erp.td}>
                        <StatusTag s={r.status} />
                      </td>
                      <td className={`${erp.td} border-r-0 whitespace-nowrap text-[11.5px] text-slate-500`}>
                        {r.updatedBy} · {dmy(r.updatedAt.slice(0, 10))}
                      </td>
                    </tr>
                  );
                }}
              />
              {!rows.length && (
                <tr>
                  <td colSpan={12} className={`${erp.td} border-x-0 py-8 text-center text-slate-400`}>
                    {scope.length ? 'Không có giai đoạn nào khớp bộ lọc.' : 'Chưa có quá trình làm việc.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="px-3 py-2 border-t border-slate-200 text-[11.5px] text-slate-500">
          Mỗi dòng là 1 giai đoạn làm việc. Bấm 1 dòng để xem chi tiết quá trình của nhân viên đó{isHR ? ' (thêm / sửa / xoá giai đoạn)' : ''}.
        </div>
      </Panel>
      {pickEmp && <PickEmployee emps={emps} onClose={() => setPickEmp(false)} onPick={(e) => (setPickEmp(false), setAddFor(e))} />}
      {addFor && <RecordForm emp={addFor} initial={blankFrom(addFor, records)} isNew all={records} onClose={() => setAddFor(null)} onSaved={(m) => (setAddFor(null), flash(m))} />}
      {imp && <ImportModal emps={emps} all={records} onClose={() => setImp(false)} onDone={(m) => (setImp(false), flash(m))} />}
      {msg && <Toast msg={msg} onClose={() => setMsg('')} />}
    </ErpPage>
  );
};

const Toast: React.FC<{ msg: string; onClose: () => void }> = ({ msg, onClose }) => (
  <div className="fixed bottom-4 right-4 z-[120] flex items-start gap-2 max-w-md bg-emerald-700 text-white text-[12.5px] px-3 py-2 rounded-[4px] shadow-lg" data-testid="wh-toast">
    <span>{msg}</span>
    <button type="button" onClick={onClose} className="text-white/80 hover:text-white">
      <X size={14} />
    </button>
  </div>
);

const PickEmployee: React.FC<{ emps: Employee[]; onClose: () => void; onPick: (e: Employee) => void }> = ({ emps, onClose, onPick }) => {
  const [q, setQ] = useState('');
  const list = emps.filter((e) => !q || norm(`${e.code} ${e.fullName}`).includes(norm(q)));
  return (
    <Modal title="Thêm giai đoạn — chọn nhân viên" onClose={onClose} width="max-w-xl" testId="wh-pick">
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Gõ mã NV hoặc họ tên" className={erp.inputFull} data-testid="wh-pick-q" />
      <div className="max-h-[50vh] overflow-auto border border-slate-200 rounded-[3px] divide-y divide-slate-100">
        {list.map((e) => (
          <button
            key={e.id}
            type="button"
            onClick={() => onPick(e)}
            className="w-full text-left px-3 py-1.5 hover:bg-[#eaf2fc] flex items-center gap-3"
            data-testid={`wh-pick-${e.code}`}
          >
            <span className={`${erp.code} w-16`}>{e.code}</span>
            <span className="font-semibold flex-1">{e.fullName}</span>
            <span className="text-[11.5px] text-slate-500">
              {e.division} · {e.position} {e.level}
            </span>
          </button>
        ))}
        {!list.length && <div className="px-3 py-4 text-center text-slate-400">Không tìm thấy nhân viên.</div>}
      </div>
    </Modal>
  );
};

export default WorkHistoryPage;
