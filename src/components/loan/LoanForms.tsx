/**
 * Popup của màn Khế ước vay: Thêm / sửa hạn mức, khế ước, trả gốc, bảo lãnh, tất toán bảo lãnh, tài sản đảm bảo, xoá (bắt buộc lý do).
 * Dựng theo giao diện mẫu anh Nam gửi 15/12/2026.
 */
import React, { useState } from 'react';
import { AlertCircle, Check, CheckCheck, HandCoins, Plus, Save, Trash2, X } from 'lucide-react';
import { AttachmentList } from '../ContractModal';
import { useBusinessProjects } from '../../business/BusinessProjectContext';
import { Btn, erp } from '../erp/Erp';
import {
  ASSET_STATUSES,
  ASSET_TYPES,
  AssetDraft,
  Asset,
  CreditLine,
  GUARANTEE_KINDS,
  Guarantee,
  GuaranteeDraft,
  GuaranteeKind,
  LineDraft,
  Loan,
  LoanDraft,
  addMonths,
  allocAmount,
  allocPct,
  allowedFor,
  assetCredit,
  daysBetween,
  dmy,
  getLoans,
  isCurrentLine,
  interestSchedule,
  guaranteeName,
  kindInfo,
  lineFor,
  lineStateOf,
  loanActions,
  money,
  outstanding,
  r2,
  ratioOf,
  todayIso,
  useLoans,
} from '../../business/loanStore';

export const ACTOR = 'namnv (Kế toán)';
export type Flash = (msg: string, kind?: 'ok' | 'error') => void;
export const Filter: React.FC<{ label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; all: string; testid?: string }> = ({ label, value, onChange, options, all, testid }) => (
  <label className="flex items-center gap-1.5 text-slate-600 max-md:w-full">
    <span className="max-md:w-20 shrink-0">{label}</span>
    <select value={value} onChange={(e) => onChange(e.target.value)} className={`${erp.input} h-7 max-md:h-9 max-md:flex-1 min-w-0 ${value ? '!border-[#1f5fa8] bg-[#eef4fb] font-semibold' : ''}`} data-testid={testid}>
      <option value="">{all}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  </label>
);

const uid = () => Math.random().toString(36).slice(2, 9);

// ==========================================================================
// Thành phần dùng chung
// ==========================================================================
export const Modal: React.FC<{ title: React.ReactNode; onClose: () => void; children: React.ReactNode; footer: React.ReactNode; width?: string; testid?: string }> = ({ title, onClose, children, footer, width = 'max-w-2xl', testid }) => (
  <div className="fixed inset-0 z-[110] bg-slate-900/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onMouseDown={onClose}>
    <div className={`bg-white rounded-t-[8px] sm:rounded-[6px] shadow-xl w-full ${width} border border-slate-300 max-h-[100dvh] sm:max-h-[92vh] flex flex-col`} onMouseDown={(e) => e.stopPropagation()} data-testid={testid}>
      <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-2 shrink-0">
        <h3 className="text-[16px] font-bold text-[#1e3a5f] min-w-0 truncate">{title}</h3>
        <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer" title="Đóng">
          <X size={18} />
        </button>
      </div>
      <div className="px-4 pb-3 space-y-3 text-[12.5px] overflow-y-auto min-h-0">{children}</div>
      <div className="flex flex-wrap justify-end gap-2 px-4 py-2.5 border-t border-slate-200 shrink-0">{footer}</div>
    </div>
  </div>
);
export const SectionBar: React.FC<{ children: React.ReactNode; right?: React.ReactNode }> = ({ children, right }) => (
  <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-[3px] bg-[#eef4fb] text-[12px] font-bold text-[#1e3a5f]">
    <span>{children}</span>
    {right}
  </div>
);
export const Field: React.FC<{ label: string; required?: boolean; error?: string; hint?: React.ReactNode; className?: string; children: React.ReactNode }> = ({ label, required, error, hint, className = '', children }) => (
  <label className={`block min-w-0 ${className}`}>
    <span className="block text-[12px] font-semibold text-slate-700 mb-1">
      {label} {required && <span className="text-rose-600">*</span>}
    </span>
    {children}
    {error ? <span className="block text-[11px] text-rose-600 mt-0.5">{error}</span> : hint && <span className="block text-[11px] text-slate-500 mt-0.5">{hint}</span>}
  </label>
);
const INP = `${erp.inputFull} h-9`;
const badCls = (bad?: boolean) => (bad ? '!border-rose-400 bg-rose-50/40' : '');
export const parseNum = (t: string) => {
  const v = Number(t.replace(/,/g, '').replace(/[^\d.]/g, ''));
  return Number.isFinite(v) ? r2(v) : 0;
};
/** Định dạng chuỗi đang gõ: thêm dấu phẩy hàng nghìn ngay khi nhập, giữ tối đa 2 chữ số thập phân (vd "6999999" ⇒ "6,999,999"). */
export const liveFormat = (raw: string) => {
  const t = raw.replace(/[^\d.]/g, '');
  const dot = t.indexOf('.');
  const intPart = (dot < 0 ? t : t.slice(0, dot)).replace(/^0+(?=\d)/, '');
  const dec = dot < 0 ? null : t.slice(dot + 1).replace(/\./g, '').slice(0, 2);
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return dec === null ? grouped : `${grouped || '0'}.${dec}`;
};
/** Ô số tiền: phân cách hàng nghìn bằng dấu phẩy ngay khi gõ, giữ tối đa 2 chữ số thập phân. */
export const NumInput: React.FC<{ value: number; onChange: (v: number) => void; unit?: string; bad?: boolean; testid?: string; placeholder?: string; readOnly?: boolean }> = ({ value, onChange, unit = 'VNĐ', bad, testid, placeholder = '0', readOnly }) => {
  const [text, setText] = useState(value ? money(value) : '');
  const [focus, setFocus] = useState(false);
  const shown = focus ? text : value ? money(value) : '';
  return (
    <div className="relative">
      <input
        inputMode="decimal"
        value={shown}
        readOnly={readOnly}
        onFocus={() => (setFocus(true), setText(value ? money(value) : ''))}
        onBlur={() => setFocus(false)}
        onChange={(e) => {
          const el = e.target;
          const raw = el.value;
          const caret = el.selectionStart ?? raw.length;
          // Giữ con trỏ đúng chỗ: đếm số chữ số / dấu chấm đứng trước con trỏ rồi đặt lại sau khi thêm dấu phẩy.
          const before = raw.slice(0, caret).replace(/[^\d.]/g, '').length;
          const t = liveFormat(raw);
          setText(t);
          onChange(parseNum(t));
          requestAnimationFrame(() => {
            let pos = 0;
            let seen = 0;
            while (pos < t.length && seen < before) {
              if (/[\d.]/.test(t[pos])) seen++;
              pos++;
            }
            if (document.activeElement === el) el.setSelectionRange(pos, pos);
          });
        }}
        placeholder={placeholder}
        className={`${INP} text-right tabular-nums pr-12 ${readOnly ? 'bg-slate-50' : ''} ${badCls(bad)}`}
        data-testid={testid}
      />
      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">{unit}</span>
    </div>
  );
};
/** Chọn ngân hàng / đơn vị từ danh mục; mục cuối "+ Thêm mới" tạo ngay tại popup. */
const CatalogSelect: React.FC<{ kind: 'bank' | 'entity'; value: string; onChange: (id: string) => void; bad?: boolean; testid?: string }> = ({ kind, value, onChange, bad, testid }) => {
  const st = useLoans();
  const list = kind === 'bank' ? st.banks : st.entities;
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  if (adding)
    return (
      <div>
        <div className="flex gap-1">
          <input autoFocus value={code} onChange={(e) => (setCode(e.target.value), setErr(''))} placeholder="Mã" className={`${erp.input} h-9 w-20`} data-testid={testid ? `${testid}-code` : undefined} />
          <input value={name} onChange={(e) => (setName(e.target.value), setErr(''))} placeholder={kind === 'bank' ? 'Tên ngân hàng' : 'Tên đơn vị'} className={`${erp.input} h-9 flex-1 min-w-0`} data-testid={testid ? `${testid}-name` : undefined} />
          <Btn
            variant="primary"
            icon={Check}
            className="!h-9 !px-2"
            onClick={() => {
              const r = kind === 'bank' ? loanActions.addBank(code, name) : loanActions.addEntity(code, name);
              if (typeof r !== 'string') return setErr(r.error);
              onChange(r);
              setAdding(false);
              setCode('');
              setName('');
            }}
            data-testid={testid ? `${testid}-ok` : undefined}
          />
          <Btn icon={X} className="!h-9 !px-2" onClick={() => setAdding(false)} />
        </div>
        {err && <span className="block text-[11px] text-rose-600 mt-0.5">{err}</span>}
      </div>
    );
  return (
    <select value={value} onChange={(e) => (e.target.value === '__new' ? setAdding(true) : onChange(e.target.value))} className={`${INP} ${badCls(bad)}`} data-testid={testid}>
      <option value="">{kind === 'bank' ? 'Chọn ngân hàng' : 'Chọn đơn vị'}</option>
      {list.map((x) => (
        <option key={x.id} value={x.id}>
          {x.code} — {x.name}
        </option>
      ))}
      <option value="__new">+ Thêm {kind === 'bank' ? 'ngân hàng' : 'đơn vị'} mới…</option>
    </select>
  );
};
const ErrBox: React.FC<{ errors: Record<string, string>; show: boolean }> = ({ errors, show }) =>
  show && Object.keys(errors).length ? (
    <div className="flex items-start gap-2 px-3 py-2 rounded-[3px] bg-rose-50 border border-rose-300 text-[12px] text-rose-700" data-testid="ln-errors">
      <AlertCircle size={14} className="shrink-0 mt-0.5" />
      <span>{Object.values(errors).join('; ')}.</span>
    </div>
  ) : null;

/** Khung "Còn được dùng" khi tạo khoản vay / bảo lãnh: còn theo hạn mức, còn theo TSBĐ, được dùng = nhỏ hơn. */
const AllowBox: React.FC<{ bankId: string; entityId: string; kind: GuaranteeKind | 'V'; date: string; except?: { exceptLoan?: string; exceptGuarantee?: string } }> = ({ bankId, entityId, kind, date, except }) => {
  const st = useLoans();
  if (!bankId || !entityId) return <p className="text-[11.5px] text-slate-500">Chọn ngân hàng và đơn vị để xem hạn mức còn được dùng.</p>;
  const a = allowedFor(st, bankId, entityId, kind, except);
  if (!a.line) return <p className="text-[11.5px] text-rose-600 font-semibold">Chưa có hợp đồng hạn mức của cặp ngân hàng – đơn vị này. Thêm hạn mức trước.</p>;
  const ls = lineStateOf(a.line);
  return (
    <div className="grid grid-cols-3 gap-2 text-[11.5px] bg-slate-50 border border-slate-200 rounded-[3px] px-3 py-2" data-testid="ln-allow">
      <div>
        <div className="text-slate-500">Còn theo hạn mức ({kind === 'V' || kindInfo(kind as GuaranteeKind).group === 1 ? 'Vay, BLTT, LC' : 'BL khác'})</div>
        <b className="tabular-nums">{money(a.byLimit)}</b>
      </div>
      <div>
        <div className="text-slate-500">Còn theo TSBĐ</div>
        <b className="tabular-nums">{a.byColl === null ? 'Không yêu cầu TSBĐ' : money(a.byColl)}</b>
      </div>
      <div>
        <div className="text-slate-500">Được dùng tối đa</div>
        <b className="tabular-nums text-[#1f5fa8]">{money(a.allowed)}</b>
      </div>
      <div className="col-span-3 text-slate-500">
        Hạn mức {a.line.number || '(chưa nhập số HĐ)'} · {dmy(a.line.from) || '—'} – {dmy(a.line.to) || '—'} · <b className={ls === 'Đã hết hạn' ? 'text-rose-600' : ls === 'Thiếu ngày hiệu lực' ? 'text-amber-700' : 'text-emerald-700'}>{ls}</b>
        {date && a.line.to && date > a.line.to && <span className="text-rose-600"> · ngày {dmy(date)} sau ngày hết hạn hạn mức</span>}
      </div>
    </div>
  );
};
/** Kiểm tra hạn mức khi tạo / sửa khoản: có hạn mức, chưa hết hạn, không vượt số được dùng. */
const limitErrors = (bankId: string, entityId: string, kind: GuaranteeKind | 'V', amount: number, date: string, except: { exceptLoan?: string; exceptGuarantee?: string }, keep = 0) => {
  const e: Record<string, string> = {};
  if (!bankId || !entityId || !amount) return e;
  const st = getLoans();
  const a = allowedFor(st, bankId, entityId, kind, except);
  if (!a.line) {
    e.limit = 'Chưa có hợp đồng hạn mức của ngân hàng – đơn vị này';
    return e;
  }
  const line = lineFor(st.lines, bankId, entityId, date || todayIso())!;
  if (line.to && (date || todayIso()) > line.to) e.limit = `Hạn mức đã hết hạn ngày ${dmy(line.to)} — cần cấp lại hạn mức trước khi tạo mới`;
  // keep = số đang chiếm của khoản đang sửa: sửa thông tin khác mà không tăng số tiền thì không chặn
  else if (amount > Math.max(a.allowed, keep) + 0.001) e.limit = `Vượt số được dùng ${money(a.allowed)} VNĐ (còn theo hạn mức ${money(a.byLimit)}${a.byColl === null ? '' : `, còn theo TSBĐ ${money(a.byColl)}`})`;
  return e;
};

// ==========================================================================
// Popup hạn mức
// ==========================================================================
const emptyLine = (): LineDraft => ({ bankId: '', entityId: '', branch: '', number: '', from: '', to: '', limitLoan: 0, limitBl: 0, ratioLoan: 0, ratioBltt: 0, ratioLc: 0, ratioBltu: 0, ratioBldt: 0, ratioBlthhd: 0, ratioBlbh: 0, ratioBlOther: 0, note: '', files: [] });
export const LineModal: React.FC<{ line?: CreditLine; onClose: () => void; onSaved: (msg: string) => void }> = ({ line, onClose, onSaved }) => {
  const [d, setD] = useState<LineDraft>(() => (line ? { ...line, files: [...line.files] } : emptyLine()));
  const [touched, setTouched] = useState(false);
  const set = <K extends keyof LineDraft>(k: K, v: LineDraft[K]) => setD((p) => ({ ...p, [k]: v }));
  const e: Record<string, string> = {};
  if (!d.bankId) e.bank = 'Chọn ngân hàng';
  if (!d.entityId) e.entity = 'Chọn pháp nhân';
  if (d.from && d.to && d.to <= d.from) e.to = 'Hiệu lực đến phải sau hiệu lực từ';
  if (!d.limitLoan && !d.limitBl) e.limit = 'Nhập ít nhất 1 hạn mức';
  ['ratioLoan', 'ratioBltt', 'ratioLc', 'ratioBltu', 'ratioBldt', 'ratioBlthhd', 'ratioBlbh', 'ratioBlOther'].forEach((k) => {
    const v = d[k as keyof LineDraft] as number;
    if (v < 0 || v > 100) e[k] = 'Tỷ lệ TSBĐ từ 0 đến 100%';
  });
  const pct = (k: 'ratioLoan' | 'ratioBltt' | 'ratioLc' | 'ratioBltu' | 'ratioBldt' | 'ratioBlthhd' | 'ratioBlbh' | 'ratioBlOther', label: string) => (
    <Field label={label} error={touched ? e[k] : undefined}>
      <div className="relative">
        <input inputMode="decimal" defaultValue={d[k] || ''} onChange={(ev) => set(k, parseNum(ev.target.value))} placeholder="0 = không yêu cầu TSBĐ" className={`${INP} pr-7 text-right`} data-testid={`ln-${k}`} />
        <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">%</span>
      </div>
    </Field>
  );
  const save = () => {
    setTouched(true);
    if (Object.keys(e).length) return;
    loanActions.saveLine(line?.id || null, d, ACTOR);
    onSaved(line ? 'Đã lưu hạn mức' : 'Đã thêm hạn mức');
  };
  return (
    <Modal
      title={line ? 'Sửa hạn mức' : 'Thêm hạn mức'}
      onClose={onClose}
      testid="ln-line-modal"
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="success" icon={Save} onClick={save} data-testid="ln-line-save">
            Lưu
          </Btn>
        </>
      }
    >
      <ErrBox errors={e} show={touched} />
      <SectionBar>Thông tin hợp đồng</SectionBar>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Ngân hàng" required error={touched ? e.bank : undefined}>
          <CatalogSelect kind="bank" value={d.bankId} onChange={(v) => set('bankId', v)} bad={touched && !!e.bank} testid="ln-line-bank" />
        </Field>
        <Field label="Chi nhánh ngân hàng">
          <input value={d.branch} onChange={(ev) => set('branch', ev.target.value)} className={INP} />
        </Field>
        <Field label="Pháp nhân" required error={touched ? e.entity : undefined}>
          <CatalogSelect kind="entity" value={d.entityId} onChange={(v) => set('entityId', v)} bad={touched && !!e.entity} testid="ln-line-entity" />
        </Field>
        <Field label="Số hợp đồng">
          <input value={d.number} onChange={(ev) => set('number', ev.target.value)} className={INP} data-testid="ln-line-number" />
        </Field>
        <Field label="Hiệu lực từ" hint="Chu kỳ hạn mức 12 tháng">
          <input type="date" value={d.from} onChange={(ev) => setD((p) => ({ ...p, from: ev.target.value, to: p.to || (ev.target.value ? addMonths(ev.target.value, 12) : '') }))} className={INP} data-testid="ln-line-from" />
        </Field>
        <Field label="Hiệu lực đến" error={touched ? e.to : undefined}>
          <input type="date" value={d.to} onChange={(ev) => set('to', ev.target.value)} className={INP} data-testid="ln-line-to" />
        </Field>
      </div>
      {/* 2 nhóm hạn mức đặt cạnh nhau, mỗi bên 1 trường / hàng (anh Nam 25/12/2026); màn hẹp thì xếp dọc. */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
        <div className="grid gap-3 min-w-0" data-testid="ln-line-group-1">
          <SectionBar>Hạn mức Vay, BLTT, LC</SectionBar>
          <Field label="Hạn mức Vay, BLTT, LC" error={touched ? e.limit : undefined}>
            <NumInput value={d.limitLoan} onChange={(v) => set('limitLoan', v)} testid="ln-line-l1" />
          </Field>
          {pct('ratioLoan', 'Tỷ lệ TSBĐ Vay (%)')}
          {pct('ratioBltt', 'Tỷ lệ TSBĐ bảo lãnh thanh toán (%)')}
          {pct('ratioLc', 'Tỷ lệ TSBĐ LC (%)')}
        </div>
        <div className="grid gap-3 min-w-0" data-testid="ln-line-group-2">
          <SectionBar>Hạn mức bảo lãnh khác · Dùng chung</SectionBar>
          <Field label="Hạn mức bảo lãnh khác" error={touched ? e.limit : undefined}>
            <NumInput value={d.limitBl} onChange={(v) => set('limitBl', v)} testid="ln-line-l2" />
          </Field>
          {pct('ratioBldt', 'Tỷ lệ TSBĐ bảo lãnh dự thầu (%)')}
          {pct('ratioBltu', 'Tỷ lệ TSBĐ bảo lãnh hoàn tiền tạm ứng (%)')}
          {pct('ratioBlthhd', 'Tỷ lệ TSBĐ bảo lãnh thực hiện HĐ (%)')}
          {pct('ratioBlbh', 'Tỷ lệ TSBĐ bảo lãnh bảo hành (%)')}
          {pct('ratioBlOther', 'Tỷ lệ TSBĐ bảo lãnh khác (%)')}
        </div>
      </div>
      <p className="text-[11px] text-slate-500">
        Mỗi loại có tỷ lệ TSBĐ riêng. Vay, bảo lãnh thanh toán (BLTT) và LC dùng hạn mức thứ nhất; các bảo lãnh còn lại dùng hạn mức bảo lãnh khác. Tỷ lệ ở đây được lấy cố định vào bảo lãnh lúc phát hành. Còn được dùng của mỗi nhóm = hạn mức của nhóm − đã sử dụng của nhóm đó.
      </p>
      <Field label="Ghi chú">
        <input value={d.note} onChange={(ev) => set('note', ev.target.value)} className={INP} />
      </Field>
      <Field label="File hợp đồng">
        <AttachmentList files={d.files} onAdd={(f) => set('files', [...d.files, ...f])} onRemove={(id) => set('files', d.files.filter((x) => x.id !== id))} compact />
      </Field>
    </Modal>
  );
};

// ==========================================================================
// Popup khế ước
// ==========================================================================
const emptyLoan = (): LoanDraft => ({ bankId: '', entityId: '', purpose: '', amount: 0, rate: 0, disburseDate: todayIso(), dueDate: addMonths(todayIso(), 6), number: '', note: '', files: [] });
export const LoanModal: React.FC<{ loan?: Loan; onClose: () => void; onSaved: (msg: string) => void }> = ({ loan, onClose, onSaved }) => {
  const st = useLoans();
  const [d, setD] = useState<LoanDraft>(() => (loan ? { ...loan, files: [...loan.files] } : emptyLoan()));
  const [touched, setTouched] = useState(false);
  const set = <K extends keyof LoanDraft>(k: K, v: LoanDraft[K]) => setD((p) => ({ ...p, [k]: v }));
  const line = d.bankId && d.entityId ? lineFor(st.lines, d.bankId, d.entityId, d.disburseDate || todayIso()) : undefined;
  const ratio = ratioOf(line, 'V');
  const paid = loan ? loan.amount - outstanding(loan) : 0;
  const e: Record<string, string> = {};
  if (!d.bankId) e.bank = 'Chọn ngân hàng';
  if (!d.entityId) e.entity = 'Chọn đơn vị';
  if (!d.purpose.trim()) e.purpose = 'Nhập mục đích';
  if (!d.amount) e.amount = 'Nhập giá trị vay';
  else if (loan && d.amount < paid) e.amount = `Giá trị vay không nhỏ hơn số đã trả gốc ${money(paid)}`;
  if (!(d.rate > 0)) e.rate = 'Nhập lãi suất';
  if (!d.disburseDate) e.disb = 'Chọn ngày giải ngân';
  if (!d.dueDate) e.due = 'Chọn ngày đến hạn';
  else if (d.disburseDate && d.dueDate <= d.disburseDate) e.due = 'Ngày đến hạn phải sau ngày giải ngân';
  Object.assign(e, limitErrors(d.bankId, d.entityId, 'V', d.amount - (loan ? paid : 0), d.disburseDate, { exceptLoan: loan?.id }, loan && loan.bankId === d.bankId && loan.entityId === d.entityId ? outstanding(loan) : 0));
  const over6 = d.disburseDate && d.dueDate && d.dueDate > addMonths(d.disburseDate, 6);
  const save = () => {
    setTouched(true);
    if (Object.keys(e).length) return;
    loanActions.saveLoan(loan?.id || null, { ...d, purpose: d.purpose.trim(), number: d.number.trim() }, ACTOR);
    onSaved(loan ? 'Đã lưu khế ước' : `Đã thêm khế ước ${money(d.amount)} VNĐ`);
  };
  return (
    <Modal
      title={loan ? 'Sửa khế ước' : 'Thêm khế ước'}
      onClose={onClose}
      testid="ln-loan-modal"
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="success" icon={Save} onClick={save} data-testid="ln-loan-save">
            Lưu
          </Btn>
        </>
      }
    >
      <ErrBox errors={e} show={touched} />
      <SectionBar>Thông tin khế ước</SectionBar>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Ngân hàng" required error={touched ? e.bank : undefined}>
          <CatalogSelect kind="bank" value={d.bankId} onChange={(v) => set('bankId', v)} bad={touched && !!e.bank} testid="ln-loan-bank" />
        </Field>
        <Field label="Đơn vị" required error={touched ? e.entity : undefined}>
          <CatalogSelect kind="entity" value={d.entityId} onChange={(v) => set('entityId', v)} bad={touched && !!e.entity} testid="ln-loan-entity" />
        </Field>
        <Field label="Mục đích" required error={touched ? e.purpose : undefined} className="sm:col-span-2">
          <input value={d.purpose} onChange={(ev) => set('purpose', ev.target.value)} placeholder="VD: Giải ngân thanh toán lương, nhà cung cấp…" className={`${INP} ${badCls(touched && !!e.purpose)}`} data-testid="ln-loan-purpose" />
        </Field>
        <Field label="Giá trị vay" required error={touched ? e.amount : undefined}>
          <NumInput value={d.amount} onChange={(v) => set('amount', v)} bad={touched && !!e.amount} testid="ln-loan-amount" />
        </Field>
        <Field label="Lãi suất (%/năm)" required error={touched ? e.rate : undefined}>
          <input inputMode="decimal" defaultValue={d.rate || ''} onChange={(ev) => set('rate', parseNum(ev.target.value))} className={`${INP} text-right ${badCls(touched && !!e.rate)}`} data-testid="ln-loan-rate" />
        </Field>
        <Field label="Giá trị TSBĐ cần có" hint={`Công thức = Giá trị vay × Tỷ lệ TSBĐ theo hạn mức${line ? ` (${ratio}%)` : ''}`} className="sm:col-span-2">
          <input readOnly value={d.amount && line ? (ratio ? money(r2((d.amount * ratio) / 100)) : 'Không yêu cầu TSBĐ (tỷ lệ 0%)') : 'Tự tính'} className={`${INP} bg-[#eef4fb] text-slate-700`} data-testid="ln-loan-tsbd" />
        </Field>
        <Field label="Ngày giải ngân" required error={touched ? e.disb : undefined}>
          <input type="date" value={d.disburseDate} onChange={(ev) => setD((p) => ({ ...p, disburseDate: ev.target.value, dueDate: p.dueDate || (ev.target.value ? addMonths(ev.target.value, 6) : '') }))} className={INP} data-testid="ln-loan-disb" />
        </Field>
        <Field
          label="Ngày đến hạn"
          required
          error={touched ? e.due : undefined}
          hint={over6 ? <span className="text-amber-700">Kỳ hạn quá 6 tháng ({daysBetween(d.disburseDate, d.dueDate)} ngày) — kiểm tra lại</span> : 'Kỳ hạn tối đa 6 tháng, đến hạn phải trả hết dư nợ'}
        >
          <input type="date" value={d.dueDate} min={d.disburseDate} onChange={(ev) => set('dueDate', ev.target.value)} className={`${INP} ${badCls(touched && !!e.due)}`} data-testid="ln-loan-due" />
        </Field>
        <Field label="Số khế ước vay">
          <input value={d.number} onChange={(ev) => set('number', ev.target.value)} className={INP} data-testid="ln-loan-number" />
        </Field>
      </div>
      <AllowBox bankId={d.bankId} entityId={d.entityId} kind="V" date={d.disburseDate} except={{ exceptLoan: loan?.id }} />
      {touched && e.limit && <p className="text-[12px] text-rose-600 font-semibold">{e.limit}</p>}
      <Field label="File đính kèm">
        <AttachmentList files={d.files} onAdd={(f) => set('files', [...d.files, ...f])} onRemove={(id) => set('files', d.files.filter((x) => x.id !== id))} compact />
      </Field>
      <Field label="Ghi chú">
        <input value={d.note} onChange={(ev) => set('note', ev.target.value)} className={INP} />
      </Field>
    </Modal>
  );
};

/** Trả gốc: ngày, số tiền (≤ dư nợ). Đến hạn bắt buộc trả hết 100%. */
export const RepayModal: React.FC<{ loan: Loan; onClose: () => void; onSaved: (msg: string) => void }> = ({ loan, onClose, onSaved }) => {
  const rest = outstanding(loan);
  const [date, setDate] = useState(todayIso());
  const [amount, setAmount] = useState(rest);
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const e: Record<string, string> = {};
  if (!date) e.date = 'Chọn ngày trả';
  else if (date < loan.disburseDate) e.date = 'Ngày trả không trước ngày giải ngân';
  if (!(amount > 0)) e.amount = 'Nhập số tiền trả';
  else if (amount > rest + 0.001) e.amount = `Không vượt dư nợ ${money(rest)}`;
  const save = () => {
    setTouched(true);
    if (Object.keys(e).length) return;
    loanActions.addRepayment(loan.id, date, amount, note.trim(), ACTOR);
    onSaved(amount >= rest ? 'Đã tất toán khế ước' : `Đã ghi trả gốc ${money(amount)} VNĐ`);
  };
  return (
    <Modal
      title="Trả gốc khế ước"
      width="max-w-md"
      onClose={onClose}
      testid="ln-repay-modal"
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="success" icon={HandCoins} onClick={save} data-testid="ln-repay-save">
            Ghi nhận
          </Btn>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 bg-slate-50 border border-slate-200 rounded-[3px] px-3 py-2 text-[12px]">
        <span className="text-slate-500">Khế ước</span>
        <b>{loan.number || '(chưa có số)'} · {dmy(loan.disburseDate)}</b>
        <span className="text-slate-500">Giá trị vay</span>
        <b className="tabular-nums">{money(loan.amount)}</b>
        <span className="text-slate-500">Dư nợ hiện tại</span>
        <b className="tabular-nums text-rose-700">{money(rest)}</b>
        <span className="text-slate-500">Ngày đến hạn</span>
        <b>{dmy(loan.dueDate)}</b>
      </div>
      <Field label="Ngày trả" required error={touched ? e.date : undefined}>
        <input type="date" value={date} onChange={(ev) => setDate(ev.target.value)} className={INP} data-testid="ln-repay-date" />
      </Field>
      <Field label="Số tiền trả gốc" required error={touched ? e.amount : undefined} hint="Mặc định = dư nợ (tất toán). Trả một phần thì sửa số tiền.">
        <NumInput value={amount} onChange={setAmount} bad={touched && !!e.amount} testid="ln-repay-amount" />
      </Field>
      <Field label="Ghi chú / chứng từ">
        <input value={note} onChange={(ev) => setNote(ev.target.value)} className={INP} />
      </Field>
      {(() => {
        // Xem trước lãi của kỳ chứa ngày trả sau khi ghi lần trả này (trả hết ⇒ kỳ cuối chốt tại ngày trả)
        if (!date || !(amount > 0) || amount > rest + 0.001) return null;
        const sim = interestSchedule({ ...loan, repayments: [...loan.repayments, { id: 'x', date, amount, note: '', by: '', at: '' }] });
        const p = sim.find((x) => x.from < date && date <= x.to) || sim.find((x) => x.from === date);
        if (!p) return null;
        return (
          <p className="text-[11.5px] bg-[#eef4fb] border border-[#c9dcf3] rounded-[3px] px-2 py-1.5" data-testid="ln-repay-interest">
            {amount >= rest - 0.001 ? (
              <>
                Trả hết gốc ⇒ kỳ lãi cuối chốt tại ngày trả: <b>{dmy(p.from)} – {dmy(p.to)}</b>, lãi <b className="tabular-nums">{money(p.interest)}</b> — trả cùng ngày tất toán (không cộng tới ngày 25).
              </>
            ) : (
              <>
                Lãi kỳ {dmy(p.from)} – {dmy(p.to)} sau lần trả này (dự kiến): <b className="tabular-nums">{money(p.interest)}</b>.
              </>
            )}
          </p>
        );
      })()}
    </Modal>
  );
};

// ==========================================================================
// Popup bảo lãnh / LC
// ==========================================================================
const NO_CODE = '__none__';
const emptyGuarantee = (): GuaranteeDraft => ({ bankId: '', entityId: '', kind: 'BLDT', otherName: '', projectCode: '', projectName: '', purpose: '', number: '', from: todayIso(), to: '', amount: 0, ratio: 0, note: '', files: [] });
/**
 * Thêm / sửa bảo lãnh (anh Nam chốt 16/12/2026):
 * - 7 loại: dự thầu, hoàn tiền tạm ứng, thực hiện HĐ, bảo hành, thanh toán (BLTT), phát hành LC, bảo lãnh khác (gõ tên khi phát sinh).
 * - Dự án: chọn theo mã dự án đang có, hoặc "Không có mã dự án" (vd làm quân xanh) rồi gõ tên.
 * - Tỷ lệ TSBĐ: không nhập, lấy cố định từ hạn mức tín dụng theo loại tại ngày phát hành, lưu vào bảo lãnh.
 */
export const GuaranteeModal: React.FC<{ guarantee?: Guarantee; onClose: () => void; onSaved: (msg: string) => void }> = ({ guarantee, onClose, onSaved }) => {
  const st = useLoans();
  const { projects } = useBusinessProjects();
  const [d, setD] = useState<GuaranteeDraft>(() => (guarantee ? { ...guarantee, files: [...guarantee.files] } : emptyGuarantee()));
  const [noCode, setNoCode] = useState(() => !!guarantee && !guarantee.projectCode);
  const [touched, setTouched] = useState(false);
  const set = <K extends keyof GuaranteeDraft>(k: K, v: GuaranteeDraft[K]) => setD((p) => ({ ...p, [k]: v }));
  const line = d.bankId && d.entityId ? lineFor(st.lines, d.bankId, d.entityId, d.from || todayIso()) : undefined;
  // Sửa bảo lãnh cũ mà không đổi ngân hàng / đơn vị / loại ⇒ giữ tỷ lệ đã cố định lúc phát hành.
  const keepRatio = !!guarantee && guarantee.bankId === d.bankId && guarantee.entityId === d.entityId && guarantee.kind === d.kind;
  const ratio = keepRatio ? guarantee!.ratio : ratioOf(line, d.kind);
  const codes = projects
    .filter((p) => p.masterCode)
    .map((p) => ({ code: p.masterCode, name: p.name }))
    .sort((x, y) => x.code.localeCompare(y.code));
  if (d.projectCode && !codes.some((c) => c.code === d.projectCode)) codes.unshift({ code: d.projectCode, name: d.projectName });
  const e: Record<string, string> = {};
  if (!d.bankId) e.bank = 'Chọn ngân hàng';
  if (!d.entityId) e.entity = 'Chọn đơn vị';
  if (d.kind === 'KHAC' && !d.otherName.trim()) e.otherName = 'Nhập tên bảo lãnh khác';
  if (!d.projectCode && !noCode) e.project = 'Chọn mã dự án hoặc "Không có mã dự án"';
  if (noCode && !d.projectName.trim()) e.projectName = 'Nhập tên dự án';
  if (!d.amount) e.amount = 'Nhập giá trị bảo lãnh';
  if (!d.from) e.from = 'Chọn ngày phát hành';
  if (!d.to) e.to = 'Chọn ngày hết hạn bảo lãnh';
  else if (d.from && d.to < d.from) e.to = 'Ngày hết hạn phải sau ngày phát hành';
  Object.assign(e, limitErrors(d.bankId, d.entityId, d.kind, d.amount, d.from, guarantee ? { exceptGuarantee: guarantee.id } : {}, keepRatio ? guarantee!.amount : 0));
  const pickProject = (v: string) => {
    if (v === NO_CODE) {
      setNoCode(true);
      setD((p) => ({ ...p, projectCode: '', projectName: p.projectCode ? '' : p.projectName }));
    } else {
      setNoCode(false);
      setD((p) => ({ ...p, projectCode: v, projectName: codes.find((c) => c.code === v)?.name || '' }));
    }
  };
  const save = () => {
    setTouched(true);
    if (Object.keys(e).length) return;
    const draft: GuaranteeDraft = { ...d, otherName: d.kind === 'KHAC' ? d.otherName.trim() : '', projectName: d.projectName.trim(), purpose: d.purpose.trim(), number: d.number.trim(), ratio };
    loanActions.saveGuarantee(guarantee?.id || null, draft, ACTOR);
    onSaved(guarantee ? 'Đã lưu bảo lãnh' : `Đã thêm ${guaranteeName(draft)} ${money(d.amount)} VNĐ`);
  };
  return (
    <Modal
      title={guarantee ? 'Sửa bảo lãnh' : 'Thêm bảo lãnh'}
      onClose={onClose}
      testid="ln-bl-modal"
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="success" icon={Save} onClick={save} data-testid="ln-bl-save">
            Lưu
          </Btn>
        </>
      }
    >
      <ErrBox errors={e} show={touched} />
      <SectionBar>Thông tin bảo lãnh</SectionBar>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Ngân hàng" required error={touched ? e.bank : undefined}>
          <CatalogSelect kind="bank" value={d.bankId} onChange={(v) => set('bankId', v)} bad={touched && !!e.bank} testid="ln-bl-bank" />
        </Field>
        <Field label="Đơn vị" required error={touched ? e.entity : undefined}>
          <CatalogSelect kind="entity" value={d.entityId} onChange={(v) => set('entityId', v)} bad={touched && !!e.entity} testid="ln-bl-entity" />
        </Field>
        <Field label="Loại bảo lãnh" required hint={kindInfo(d.kind).group === 1 ? 'Dùng hạn mức Vay, BLTT, LC' : 'Dùng hạn mức bảo lãnh khác'}>
          <select value={d.kind} onChange={(ev) => set('kind', ev.target.value as GuaranteeKind)} className={INP} data-testid="ln-bl-kind">
            {GUARANTEE_KINDS.map((k, i) => (
              <option key={k.code} value={k.code}>
                {i + 1}. {k.label}
              </option>
            ))}
          </select>
        </Field>
        {d.kind === 'KHAC' ? (
          <Field label="Tên bảo lãnh" required error={touched ? e.otherName : undefined}>
            <input value={d.otherName} onChange={(ev) => set('otherName', ev.target.value)} placeholder="VD: Bảo lãnh đối ứng…" className={`${INP} ${badCls(touched && !!e.otherName)}`} data-testid="ln-bl-other" />
          </Field>
        ) : (
          <Field label="Số thư bảo lãnh / LC">
            <input value={d.number} onChange={(ev) => set('number', ev.target.value)} className={INP} data-testid="ln-bl-number" />
          </Field>
        )}
        {d.kind === 'KHAC' && (
          <Field label="Số thư bảo lãnh" className="sm:col-span-2">
            <input value={d.number} onChange={(ev) => set('number', ev.target.value)} className={INP} data-testid="ln-bl-number" />
          </Field>
        )}
        <Field label="Mã dự án" required error={touched ? e.project : undefined} hint="Theo danh sách mã dự án; làm quân xanh thì chọn “Không có mã dự án”">
          <select value={noCode ? NO_CODE : d.projectCode} onChange={(ev) => pickProject(ev.target.value)} className={`${INP} ${badCls(touched && !!e.project)}`} data-testid="ln-bl-project">
            <option value="">— Chọn mã dự án —</option>
            <option value={NO_CODE}>Không có mã dự án (vd làm quân xanh)</option>
            {codes.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tên dự án" required={noCode} error={touched ? e.projectName : undefined}>
          <input
            value={d.projectName}
            readOnly={!noCode}
            onChange={(ev) => set('projectName', ev.target.value)}
            placeholder={noCode ? 'Nhập tên dự án / gói thầu' : 'Tự lấy theo mã dự án'}
            className={`${INP} ${!noCode ? 'bg-[#eef4fb] text-slate-700' : ''} ${badCls(touched && !!e.projectName)}`}
            data-testid="ln-bl-pname"
          />
        </Field>
      </div>
      <SectionBar>Giá trị và hiệu lực</SectionBar>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Giá trị bảo lãnh" required error={touched ? e.amount : undefined}>
          <NumInput value={d.amount} onChange={(v) => set('amount', v)} bad={touched && !!e.amount} testid="ln-bl-amount" />
        </Field>
        <Field
          label="Tỷ lệ TSBĐ để thực hiện bảo lãnh"
          hint={keepRatio ? 'Đã cố định lúc phát hành' : line ? `Lấy từ hạn mức ${line.number || ''} — không sửa ở đây` : 'Chọn ngân hàng, đơn vị để lấy từ hạn mức'}
        >
          <input readOnly value={line || keepRatio ? `Theo hạn mức: ${ratio}%${ratio ? '' : ' (không yêu cầu TSBĐ)'}` : 'Theo hạn mức'} className={`${INP} bg-[#eef4fb] text-slate-700`} data-testid="ln-bl-ratio" />
        </Field>
        <Field label="Ngày phát hành" required error={touched ? e.from : undefined}>
          <input type="date" value={d.from} onChange={(ev) => set('from', ev.target.value)} className={INP} data-testid="ln-bl-from" />
        </Field>
        <Field label="Ngày hết hạn bảo lãnh" required error={touched ? e.to : undefined} hint="Đến hạn vẫn chiếm hạn mức cho tới khi bấm Tất toán">
          <input type="date" value={d.to} min={d.from} onChange={(ev) => set('to', ev.target.value)} className={`${INP} ${badCls(touched && !!e.to)}`} data-testid="ln-bl-to" />
        </Field>
        <Field label="Giá trị TSBĐ cần có" hint="= Giá trị bảo lãnh × Tỷ lệ TSBĐ" className="sm:col-span-2">
          <input readOnly value={d.amount && (line || keepRatio) ? (ratio ? money(r2((d.amount * ratio) / 100)) : 'Không yêu cầu TSBĐ') : 'Tự tính'} className={`${INP} bg-[#eef4fb]`} data-testid="ln-bl-tsbd" />
        </Field>
      </div>
      <AllowBox bankId={d.bankId} entityId={d.entityId} kind={d.kind} date={d.from} except={guarantee ? { exceptGuarantee: guarantee.id } : undefined} />
      {touched && e.limit && <p className="text-[12px] text-rose-600 font-semibold">{e.limit}</p>}
      <Field label="Nội dung / ghi chú">
        <input value={d.purpose} onChange={(ev) => set('purpose', ev.target.value)} placeholder="VD: Gói thầu số …" className={INP} data-testid="ln-bl-purpose" />
      </Field>
      <Field label="File thư bảo lãnh">
        <AttachmentList files={d.files} onAdd={(f) => set('files', [...d.files, ...f])} onRemove={(id) => set('files', d.files.filter((x) => x.id !== id))} compact />
      </Field>
    </Modal>
  );
};

/** Tất toán 1 hoặc nhiều bảo lãnh đã chọn (như trả nợ khế ước): trả lại hạn mức từ ngày tất toán. */
export const SettleModal: React.FC<{ list: Guarantee[]; onClose: () => void; onSaved: (msg: string) => void }> = ({ list, onClose, onSaved }) => {
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');
  const latestFrom = list.reduce((m, g) => (g.from > m ? g.from : m), '');
  const err = !list.length ? 'Chưa chọn bảo lãnh' : !date ? 'Chọn ngày tất toán' : date < latestFrom ? `Ngày tất toán không trước ngày phát hành (${dmy(latestFrom)})` : '';
  const total = list.reduce((s, g) => s + g.amount, 0);
  return (
    <Modal
      title={list.length > 1 ? `Tất toán ${list.length} bảo lãnh` : 'Tất toán bảo lãnh'}
      width="max-w-lg"
      onClose={onClose}
      testid="ln-settle-modal"
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn
            variant="primary"
            icon={CheckCheck}
            disabled={!!err}
            onClick={() => {
              loanActions.settleGuarantees(
                list.map((g) => g.id),
                date,
                note.trim(),
                ACTOR,
              );
              onSaved(`Đã tất toán ${list.length} bảo lãnh · ${money(total)} VNĐ — trả lại hạn mức`);
            }}
            data-testid="ln-settle-ok"
          >
            Tất toán
          </Btn>
        </>
      }
    >
      <div className="border border-slate-200 rounded-[3px] max-h-56 overflow-auto">
        <table className="w-full text-[12px]">
          <thead className="bg-slate-50 text-slate-500 sticky top-0">
            <tr>
              <th className="text-left px-2 py-1 font-semibold">Bảo lãnh</th>
              <th className="text-left px-2 py-1 font-semibold">Hết hạn</th>
              <th className="text-right px-2 py-1 font-semibold">Giá trị</th>
            </tr>
          </thead>
          <tbody>
            {list.map((g) => (
              <tr key={g.id} className="border-t border-slate-100">
                <td className="px-2 py-1">
                  <b>{guaranteeName(g)}</b> · {g.number || '(chưa có số)'}
                  <div className="text-[11px] text-slate-500">{g.projectCode ? `${g.projectCode} — ${g.projectName}` : `Không có mã dự án${g.projectName ? ` — ${g.projectName}` : ''}`}</div>
                </td>
                <td className={`px-2 py-1 ${g.to < todayIso() ? 'text-rose-600 font-semibold' : ''}`}>{dmy(g.to)}</td>
                <td className="px-2 py-1 text-right tabular-nums">{money(g.amount)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-slate-200 bg-slate-50 font-bold">
              <td className="px-2 py-1" colSpan={2}>
                Tổng {list.length} bảo lãnh
              </td>
              <td className="px-2 py-1 text-right tabular-nums">{money(total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <Field label="Ngày tất toán" required error={err || undefined}>
        <input type="date" value={date} onChange={(ev) => setDate(ev.target.value)} className={INP} data-testid="ln-settle-date" />
      </Field>
      <Field label="Văn bản / ghi chú">
        <input value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="VD: Ngân hàng trả thư bảo lãnh, CV số …" className={INP} data-testid="ln-settle-note" />
      </Field>
      <p className="text-[11px] text-slate-500">Tất toán ⇒ bảo lãnh không còn chiếm hạn mức và không còn tính TSBĐ cần có từ ngày tất toán. Có thể huỷ tất toán nếu ghi nhầm.</p>
    </Modal>
  );
};

// ==========================================================================
// Popup tài sản đảm bảo
// ==========================================================================
const emptyAsset = (): AssetDraft => ({ name: '', owner: '', type: 'Sổ tiết kiệm', valuationDate: '', receivedDate: '', maturityDate: '', rate: 0, purpose: '', files: [], value: 0, ratio: 100, bankId: '', branch: '', allocations: [{ id: uid(), entityId: '', mode: 'pct', pct: 100, amount: 0 }], status: 'Đang thế chấp' });
export const AssetModal: React.FC<{ asset?: Asset; onClose: () => void; onSaved: (msg: string) => void }> = ({ asset, onClose, onSaved }) => {
  const st = useLoans();
  const [d, setD] = useState<AssetDraft>(() => (asset ? { ...asset, files: [...asset.files], allocations: asset.allocations.map((x) => ({ ...x })) } : emptyAsset()));
  const [touched, setTouched] = useState(false);
  const set = <K extends keyof AssetDraft>(k: K, v: AssetDraft[K]) => setD((p) => ({ ...p, [k]: v }));
  const setAl = (id: string, patch: Partial<AssetDraft['allocations'][number]>) => set('allocations', d.allocations.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const credit = assetCredit(d);
  const sumPct = r2(d.allocations.reduce((s, x) => s + allocPct(d, x), 0));
  const sumAmt = r2(d.allocations.reduce((s, x) => s + allocAmount(d, x), 0));
  const e: Record<string, string> = {};
  if (!d.name.trim()) e.name = 'Nhập tên tài sản';
  if (!d.owner.trim()) e.owner = 'Nhập chủ sở hữu';
  if (!d.value) e.value = 'Nhập giá trị định giá';
  if (!(d.ratio > 0) || d.ratio > 100) e.ratio = 'Tỷ lệ nhận thế chấp từ 0 đến 100%';
  if (!d.bankId) e.bank = 'Chọn ngân hàng nhận thế chấp';
  if (!d.allocations.length) e.alloc = 'Thêm ít nhất 1 đơn vị được bảo đảm';
  d.allocations.forEach((x, i) => {
    if (!x.entityId) e[`ae-${x.id}`] = `Dòng ${i + 1}: chọn đơn vị`;
    if (!(allocAmount(d, x) > 0)) e[`av-${x.id}`] = `Dòng ${i + 1}: nhập tỷ lệ / giá trị phân bổ`;
  });
  if (new Set(d.allocations.map((x) => x.entityId).filter(Boolean)).size < d.allocations.filter((x) => x.entityId).length) e.dup = 'Mỗi đơn vị chỉ 1 dòng phân bổ';
  if (sumAmt > credit + 0.01) e.sum = `Tổng phân bổ ${money(sumAmt)} vượt giá trị TSBĐ ${money(credit)} (${sumPct}%)`;
  const save = () => {
    setTouched(true);
    if (Object.keys(e).length) return;
    loanActions.saveAsset(asset?.id || null, { ...d, name: d.name.trim(), owner: d.owner.trim() }, ACTOR);
    onSaved(asset ? 'Đã lưu tài sản' : 'Đã thêm tài sản đảm bảo');
  };
  return (
    <Modal
      title={asset ? 'Sửa tài sản' : 'Thêm tài sản'}
      width="max-w-4xl"
      onClose={onClose}
      testid="ln-asset-modal"
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="success" icon={Save} onClick={save} data-testid="ln-asset-save">
            Lưu
          </Btn>
        </>
      }
    >
      <ErrBox errors={e} show={touched} />
      <SectionBar>Thông tin tài sản</SectionBar>
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <Field label="Tên tài sản" required error={touched ? e.name : undefined} className="sm:col-span-1">
          <input value={d.name} onChange={(ev) => set('name', ev.target.value)} className={`${INP} ${badCls(touched && !!e.name)}`} data-testid="ln-asset-name" />
        </Field>
        <Field label="Chủ sở hữu" required error={touched ? e.owner : undefined}>
          <input value={d.owner} onChange={(ev) => set('owner', ev.target.value)} placeholder="Công ty / cá nhân" className={`${INP} ${badCls(touched && !!e.owner)}`} data-testid="ln-asset-owner" />
        </Field>
        <Field label="Loại">
          <select value={d.type} onChange={(ev) => set('type', ev.target.value as AssetDraft['type'])} className={INP} data-testid="ln-asset-type">
            {ASSET_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
        <Field label="Ngày định giá">
          <input
            type="date"
            value={d.valuationDate}
            // Ngày nhận tự lấy theo ngày định giá khi đang trống hoặc chưa sửa tay (vẫn sửa được) — anh Nam chốt 17/12/2026
            onChange={(ev) => {
              const v = ev.target.value;
              setD((p) => ({ ...p, valuationDate: v, receivedDate: !p.receivedDate || p.receivedDate === p.valuationDate ? v : p.receivedDate }));
            }}
            className={INP}
            data-testid="ln-asset-valdate"
          />
        </Field>
        <Field label="File đính kèm">
          <AttachmentList files={d.files} onAdd={(f) => set('files', [...d.files, ...f])} onRemove={(id) => set('files', d.files.filter((x) => x.id !== id))} compact />
        </Field>
        <Field label="Ngày nhận" hint="Tự lấy theo Ngày định giá, sửa được">
          <input type="date" value={d.receivedDate} onChange={(ev) => set('receivedDate', ev.target.value)} className={INP} data-testid="ln-asset-recdate" />
        </Field>
        <Field label="Lãi suất (%/năm)" hint={d.type === 'Sổ tiết kiệm' ? 'Lãi suất sổ tiết kiệm' : undefined}>
          <input inputMode="decimal" defaultValue={d.rate || ''} onChange={(ev) => set('rate', parseNum(ev.target.value))} className={`${INP} text-right`} />
        </Field>
        <Field label="Ngày đến hạn" hint={d.type === 'Sổ tiết kiệm' ? 'Ngày đáo hạn sổ — hiện ở tab Biểu đồ' : 'Ngày hết hạn thế chấp / định giá lại (nếu có)'}>
          <input type="date" value={d.maturityDate} onChange={(ev) => set('maturityDate', ev.target.value)} className={INP} data-testid="ln-asset-maturity" />
        </Field>
        <Field label="Mục đích" className="sm:col-span-3">
          <input value={d.purpose} onChange={(ev) => set('purpose', ev.target.value)} className={INP} />
        </Field>
        <Field label="Trạng thái" hint="Đang thế chấp và Dự kiến được tính vào Hạn mức còn được vay theo TSBĐ (Vay, BLTT, LC); BL khác chỉ tính Đang thế chấp">
          <select value={d.status} onChange={(ev) => set('status', ev.target.value as AssetDraft['status'])} className={INP} data-testid="ln-asset-status">
            {ASSET_STATUSES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
      </div>
      <SectionBar>Định giá và tỷ lệ nhận thế chấp</SectionBar>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Field label="Giá trị định giá" required error={touched ? e.value : undefined}>
          <NumInput value={d.value} onChange={(v) => set('value', v)} bad={touched && !!e.value} testid="ln-asset-value" />
        </Field>
        <Field label="Tỷ lệ nhận thế chấp (%)" required error={touched ? e.ratio : undefined}>
          <input inputMode="decimal" defaultValue={d.ratio || ''} onChange={(ev) => set('ratio', parseNum(ev.target.value))} className={`${INP} text-right`} data-testid="ln-asset-ratio" />
        </Field>
        <Field label="Giá trị TSBĐ khoản vay" hint="Công thức = Giá trị định giá × Tỷ lệ nhận thế chấp">
          <input readOnly value={credit ? money(credit) : 'Tự tính'} className={`${INP} bg-[#eef4fb] text-right`} data-testid="ln-asset-credit" />
        </Field>
      </div>
      <SectionBar>Ngân hàng và đơn vị được bảo đảm</SectionBar>
      <div className="grid grid-cols-1 sm:grid-cols-[220px_1fr] gap-3 items-start">
        <div className="space-y-3">
          <Field label="Ngân hàng nhận thế chấp" required error={touched ? e.bank : undefined}>
            <CatalogSelect
              kind="bank"
              value={d.bankId}
              onChange={(v) =>
                // Chi nhánh mặc định lấy theo hợp đồng hạn mức của ngân hàng (nếu chưa nhập)
                setD((p) => ({ ...p, bankId: v, branch: p.branch || st.lines.find((c) => c.bankId === v && c.branch && isCurrentLine(st.lines, c))?.branch || '' }))
              }
              bad={touched && !!e.bank}
              testid="ln-asset-bank"
            />
          </Field>
          <Field label="Chi nhánh">
            <input list="ln-asset-branches" value={d.branch || ''} onChange={(ev) => set('branch', ev.target.value)} placeholder="VD: CN Thành Công" className={INP} data-testid="ln-asset-branch" />
            <datalist id="ln-asset-branches">
              {[...new Set(st.lines.filter((c) => c.bankId === d.bankId && c.branch).map((c) => c.branch))].map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
          </Field>
        </div>
        <div>
          <div className="text-[12px] font-semibold text-slate-700 mb-1">Thế chấp cho đơn vị</div>
          <div className="overflow-x-auto">
            <table className={`${erp.table} min-w-[560px]`} data-testid="ln-alloc-table">
              <thead>
                <tr>
                  {['Đơn vị', 'Cách nhập', 'Tỷ lệ phân bổ (%)', 'Giá trị phân bổ (VNĐ)', ''].map((h, i) => (
                    <th key={i} className={`${erp.th} ${i >= 2 && i <= 3 ? 'text-right' : 'text-left'}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.allocations.map((x, i) => (
                  <tr key={x.id} data-testid={`ln-alloc-${i + 1}`}>
                    <td className={`${erp.td} p-1`}>
                      <select value={x.entityId} onChange={(ev) => setAl(x.id, { entityId: ev.target.value })} className={`${INP} ${badCls(touched && !!e[`ae-${x.id}`])}`} disabled={!d.bankId} data-testid={`ln-alloc-entity-${i + 1}`}>
                        <option value="">{d.bankId ? 'Chọn đơn vị' : 'Chọn ngân hàng trước'}</option>
                        {st.entities.map((en) => (
                          <option key={en.id} value={en.id}>
                            {en.code} — {en.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className={`${erp.td} p-1 w-36`}>
                      <select
                        value={x.mode}
                        onChange={(ev) => {
                          const mode = ev.target.value as 'pct' | 'value';
                          // Đổi cách nhập: giữ nguyên giá trị phân bổ hiện tại
                          setAl(x.id, mode === 'pct' ? { mode, pct: allocPct(d, x) } : { mode, amount: allocAmount(d, x) });
                        }}
                        className={INP}
                        data-testid={`ln-alloc-mode-${i + 1}`}
                      >
                        <option value="pct">Theo tỷ lệ %</option>
                        <option value="value">Theo giá trị</option>
                      </select>
                    </td>
                    <td className={`${erp.td} p-1 w-36`}>
                      {x.mode === 'pct' ? (
                        <input inputMode="decimal" defaultValue={x.pct || ''} key={`p-${x.mode}`} onChange={(ev) => setAl(x.id, { pct: parseNum(ev.target.value) })} className={`${INP} text-right ${badCls(touched && !!e[`av-${x.id}`])}`} data-testid={`ln-alloc-pct-${i + 1}`} />
                      ) : (
                        <input readOnly value={`${allocPct(d, x)}`} className={`${INP} text-right bg-slate-50`} />
                      )}
                    </td>
                    <td className={`${erp.td} p-1 w-48`}>
                      {x.mode === 'value' ? (
                        <NumInput key={`v-${x.mode}`} value={x.amount} onChange={(v) => setAl(x.id, { amount: v })} bad={touched && !!e[`av-${x.id}`]} testid={`ln-alloc-amount-${i + 1}`} />
                      ) : (
                        <input readOnly value={money(allocAmount(d, x))} className={`${INP} text-right bg-slate-50`} />
                      )}
                    </td>
                    <td className={`${erp.td} w-12 text-center`}>
                      <Btn className="!h-7 !px-2" onClick={() => set('allocations', d.allocations.filter((y) => y.id !== x.id))}>
                        Bỏ
                      </Btn>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className={erp.totalRow}>
                  <td colSpan={2} className={erp.td}>
                    Tổng phân bổ
                  </td>
                  <td className={`${erp.td} ${erp.num} ${sumPct > 100 ? 'text-rose-700' : ''}`} data-testid="ln-alloc-sumpct">
                    {sumPct}%
                  </td>
                  <td className={`${erp.td} ${erp.num}`}>{money(sumAmt)}</td>
                  <td className={erp.td} />
                </tr>
              </tfoot>
            </table>
          </div>
          <Btn icon={Plus} className="mt-1.5 !h-7" onClick={() => set('allocations', [...d.allocations, { id: uid(), entityId: '', mode: 'pct', pct: 0, amount: 0 }])} data-testid="ln-alloc-add">
            Thêm đơn vị
          </Btn>
          <p className="text-[11px] text-slate-500 mt-1">Theo tỷ lệ: Giá trị phân bổ = Giá trị TSBĐ × tỷ lệ %. Theo giá trị: Tỷ lệ = Giá trị phân bổ ÷ Giá trị TSBĐ. 1 tài sản có thể bảo đảm cho nhiều đơn vị vay.</p>
          {touched && (e.sum || e.dup || e.alloc) && <p className="text-[11px] text-rose-600 font-semibold">{e.sum || e.dup || e.alloc}</p>}
        </div>
      </div>
    </Modal>
  );
};

// ==========================================================================
// Xoá (bắt buộc lý do)
// ==========================================================================
export const DeleteModal: React.FC<{ title: string; text: React.ReactNode; onClose: () => void; onOk: (reason: string) => void }> = ({ title, text, onClose, onOk }) => {
  const [reason, setReason] = useState('');
  return (
    <Modal
      title={title}
      width="max-w-md"
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn variant="danger" icon={Trash2} disabled={!reason.trim()} onClick={() => onOk(reason.trim())} data-testid="ln-del-ok">
            Xoá
          </Btn>
        </>
      }
    >
      <p>{text}</p>
      <Field label="Lý do xoá" required>
        <textarea value={reason} onChange={(ev) => setReason(ev.target.value)} rows={2} className={`${erp.inputFull} h-auto py-1.5`} data-testid="ln-del-reason" />
      </Field>
    </Modal>
  );
};
