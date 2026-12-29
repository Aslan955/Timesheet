/**
 * ContractModal — "Cập nhật ký hợp đồng" của 1 dự án kinh doanh.
 *
 * Mở khi bấm vào trạng thái Hợp đồng ("Chưa ký" / "Đã ký") trên màn chi tiết dự án.
 * Các trường theo mẫu Excel:
 *   Số hợp đồng · Ngày ký · Giá trị hợp đồng · Thời hạn thực hiện (Từ – Đến) ·
 *   Lý do lệch so với giá trị đã khai báo · Tệp tài liệu (hợp đồng và các tài liệu đính kèm) ·
 *   Phụ lục điều chỉnh: Số phụ lục | Ngày ký | Nội dung điều chỉnh | Cập nhật file phụ lục
 *
 * "Giá trị đã khai báo" = Doanh thu dự kiến của dự án; giá trị HĐ gốc lệch quá 2% thì bắt buộc nhập lý do.
 * Phụ lục có thể kèm Giá trị tăng / giảm và Ngày hết hạn mới ⇒ giá trị, thời hạn hiện hành tự tính (22/12/2026).
 * Liên danh (15/12/2026): tích "Hợp đồng liên danh" ⇒ bảng Đơn vị liên danh (chọn từ danh mục, tạo mới ngay tại đây)
 *   + % giá trị HĐ, thêm nhiều dòng. Phần công ty mình = 100% − tổng %. Chỉ ghi nhận, không đổi giá trị HĐ ở báo cáo.
 * Tệp đính kèm lưu tạm trong phiên (object URL) — chưa có máy chủ lưu file.
 */
import React, { useRef, useState } from 'react';
import { motion } from 'motion/react';
import { X, Save, Paperclip, Plus, Trash2, FileText, AlertCircle, FileSignature, Handshake, Check } from 'lucide-react';
import { BizAddendum, BizAttachment, BizContract, BizProject, addendaDelta } from '../business/BusinessProjectContext';
import { Btn, FormRow, erp } from './erp/Erp';
import { JvShare, addJvPartner, jvNameError, jvTotalPct, useJvPartners } from '../business/jvPartnerStore';
import { effectiveOf, useContracts } from '../business/contractStore';
import { extNumberTaken } from '../business/externalContractStore';
import type { BizContract as _BizContract } from '../business/BusinessProjectContext';

import { PagedRows } from './erp/Paging';
const money = (n: number) => Math.round(n || 0).toLocaleString('en-US');
const fileSize = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const uid = () => Math.random().toString(36).slice(2, 10);
export const toAttachments = (list: FileList | null): BizAttachment[] =>
  Array.from(list || []).map((f) => ({ id: uid(), name: f.name, size: f.size, url: URL.createObjectURL(f) }));

type Draft = Omit<BizContract, 'updatedAt' | 'updatedBy'>;

/** Lệch quá 2% so với giá trị đã khai báo ⇒ bắt buộc lý do (BR-quan-ly-du-an-kinh-doanh-028). */
const MAX_DEV = 0.02;
const initialDraft = (p: BizProject): Draft =>
  p.contract
    ? { ...p.contract, value: p.contract.baseValue || p.contract.value, to: p.contract.baseTo || p.contract.to, files: [...p.contract.files], addenda: p.contract.addenda.map((a) => ({ ...a, files: [...a.files] })), jvShares: (p.contract.jvShares || []).map((r) => ({ ...r })) }
    : { number: '', signDate: '', value: p.expectedRevenue, from: p.startDate, to: p.endDate, deviationReason: '', files: [], addenda: [], jointVenture: false, jvShares: [] };

const pctText = (n: number) => (n ? String(Math.round(n * 100) / 100) : '');
/** % nhập tay: số 0–100, tối đa 2 chữ số thập phân (chấp nhận dấu phẩy). */
const parsePct = (t: string) => {
  const v = Number(t.replace(',', '.').replace(/[^\d.]/g, ''));
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
};

/** Nhãn "Liên danh" cạnh số hợp đồng. */
export const JvTag: React.FC<{ c?: Pick<_BizContract, 'jointVenture' | 'jvShares'> }> = ({ c }) =>
  c?.jointVenture ? (
    <span className="inline-flex items-center gap-1 px-1.5 py-px rounded-[3px] border text-[11px] font-semibold whitespace-nowrap bg-violet-50 text-violet-700 border-violet-300 font-sans" title={`Hợp đồng liên danh · ${c.jvShares?.length || 0} đơn vị`} data-testid="jv-tag">
      <Handshake size={11} /> Liên danh
    </span>
  ) : null;

/** Bảng các đơn vị liên danh của 1 hợp đồng (chỉ xem): đơn vị · % · giá trị; dòng phần công ty mình. */
export const JvSummary: React.FC<{ value: number; shares?: JvShare[] }> = ({ value, shares = [] }) => {
  const partners = useJvPartners();
  const sum = jvTotalPct(shares);
  const own = Math.max(0, Math.round((100 - sum) * 100) / 100);
  return (
    <div className="overflow-x-auto">
      <table className={`${erp.table} min-w-[420px]`} data-testid="jv-summary">
        <thead>
          <tr>
            <th className={`${erp.th} text-left`}>Đơn vị liên danh</th>
            <th className={`${erp.th} text-right`}>% giá trị HĐ</th>
            <th className={`${erp.th} text-right`}>Giá trị tương ứng</th>
          </tr>
        </thead>
        <tbody>
          {shares.map((r) => (
            <tr key={r.id}>
              <td className={erp.td}>{partners.find((x) => x.id === r.partnerId)?.name || <span className="text-slate-400">(đơn vị đã xoá khỏi danh mục)</span>}</td>
              <td className={`${erp.td} ${erp.num}`}>{r.pct}%</td>
              <td className={`${erp.td} ${erp.num}`}>{money((value * r.pct) / 100)}</td>
            </tr>
          ))}
          <tr className="bg-[#eef6ff] font-semibold text-[#1e3a5f]">
            <td className={erp.td}>Phần công ty mình</td>
            <td className={`${erp.td} ${erp.num}`}>{own}%</td>
            <td className={`${erp.td} ${erp.num}`}>{money((value * own) / 100)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
};

/** Ô chọn Đơn vị liên danh + tạo mới ngay trong ô (danh mục dùng chung). */
const JvPartnerSelect: React.FC<{ value: string; onChange: (id: string) => void; taken: string[]; bad?: boolean; testid?: string }> = ({ value, onChange, taken, bad, testid }) => {
  const partners = useJvPartners();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const ok = () => {
    const e = jvNameError(name);
    if (e) return setErr(e);
    onChange(addJvPartner(name, 'namnv (Hợp đồng)'));
    setAdding(false);
    setName('');
    setErr('');
  };
  if (adding)
    return (
      <div>
        <div className="flex items-center gap-1">
          <input
            autoFocus
            value={name}
            onChange={(e) => (setName(e.target.value), setErr(''))}
            onKeyDown={(e) => (e.key === 'Enter' ? (e.preventDefault(), ok()) : e.key === 'Escape' && setAdding(false))}
            placeholder="Tên đơn vị liên danh mới"
            className={`${erp.inputFull} ${err ? '!border-rose-400' : ''}`}
            data-testid={testid ? `${testid}-new` : undefined}
          />
          <Btn variant="primary" icon={Check} className="h-8 !px-2 shrink-0" onClick={ok} title="Thêm vào danh mục và chọn" data-testid={testid ? `${testid}-new-ok` : undefined}>
            Thêm
          </Btn>
          <Btn icon={X} className="h-8 !px-2 shrink-0" onClick={() => (setAdding(false), setErr(''))} title="Huỷ" />
        </div>
        {err && <span className="block text-[11px] text-rose-600 mt-0.5">{err}</span>}
      </div>
    );
  return (
    <select
      value={value}
      onChange={(e) => (e.target.value === '__new' ? (setAdding(true), setName('')) : onChange(e.target.value))}
      className={`${erp.inputFull} ${bad ? '!border-rose-400 bg-rose-50/40' : ''}`}
      data-testid={testid}
    >
      <option value="">— Chọn đơn vị liên danh —</option>
      {partners.map((x) => (
        <option key={x.id} value={x.id} disabled={x.id !== value && taken.includes(x.id)}>
          {x.name}
        </option>
      ))}
      <option value="__new">+ Thêm đơn vị mới vào danh mục…</option>
    </select>
  );
};

/** Danh sách tệp đính kèm + nút chọn tệp. */
/** Giới hạn tệp đính kèm: đuôi file cho phép, dung lượng tối đa mỗi file. Không truyền ⇒ không giới hạn. */
export interface FileLimit {
  exts: string[];
  maxMb: number;
  text: string;
}
export const AttachmentList: React.FC<{ files: BizAttachment[]; onAdd: (f: BizAttachment[]) => void; onRemove: (id: string) => void; compact?: boolean; label?: string; limit?: FileLimit }> = ({
  files,
  onAdd,
  onRemove,
  compact,
  label = 'Chọn tệp',
  limit,
}) => {
  const ref = useRef<HTMLInputElement>(null);
  const [bad, setBad] = useState<string[]>([]);
  return (
    <div className={compact ? 'space-y-1' : 'space-y-1.5'}>
      <input
        ref={ref}
        type="file"
        multiple
        className="hidden"
        accept={limit?.exts.join(',')}
        onChange={(e) => {
          const errs: string[] = [];
          const ok = toAttachments(e.target.files).filter((f) => {
            if (!limit) return true;
            if (!limit.exts.some((x) => f.name.toLowerCase().endsWith(x))) errs.push(`${f.name}: loại file không được nhận`);
            else if (f.size > limit.maxMb * 1024 * 1024) errs.push(`${f.name}: lớn hơn ${limit.maxMb} MB`);
            else return true;
            return false;
          });
          setBad(errs);
          if (ok.length) onAdd(ok);
          e.target.value = '';
        }}
      />
      {files.map((f) => (
        <div key={f.id} className="flex items-center gap-2 text-[12px] border border-slate-200 bg-slate-50 rounded-[3px] px-2 py-1">
          <FileText size={13} className="text-[#1f5fa8] shrink-0" />
          {f.url ? (
            <a href={f.url} target="_blank" rel="noreferrer" className="truncate text-[#1f5fa8] hover:underline" title={f.name}>
              {f.name}
            </a>
          ) : (
            <span className="truncate" title={f.name}>
              {f.name}
            </span>
          )}
          <span className="text-slate-400 shrink-0">{fileSize(f.size)}</span>
          <button type="button" onClick={() => onRemove(f.id)} className="ml-auto p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer" title="Xoá tệp">
            <X size={13} />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => ref.current?.click()}
        className={`inline-flex items-center gap-1.5 border border-dashed border-slate-400 rounded-[3px] text-slate-600 hover:border-[#1f5fa8] hover:text-[#1f5fa8] cursor-pointer ${
          compact ? 'h-7 px-2 text-[11px]' : 'h-8 px-3 text-[12px]'
        }`}
      >
        <Paperclip size={compact ? 12 : 13} /> {label}
      </button>
      {limit && <span className="block text-[11px] text-slate-500">{limit.text}</span>}
      {bad.map((x) => (
        <span key={x} className="block text-[11px] text-rose-600" data-testid="file-error">
          {x}
        </span>
      ))}
    </div>
  );
};


/** Kiểm tra phụ lục: Số phụ lục + Ngày ký; hạn mới không trước ngày bắt đầu; giá trị sau phụ lục > 0. */
export const addendaErrors = (addenda: BizAddendum[], from = '', value = 0) => {
  const e: Record<string, string> = {};
  addenda.forEach((a, i) => {
    if (!a.number.trim() || !a.signDate) e[`add-${a.id}`] = `Phụ lục dòng ${i + 1}: nhập Số phụ lục và Ngày ký`;
    else if (a.newTo && from && a.newTo < from) e[`add-${a.id}`] = `Phụ lục dòng ${i + 1}: Ngày hết hạn mới phải sau ngày bắt đầu hợp đồng`;
  });
  if (value && effectiveOf(value, '', addenda).value <= 0) e.addSum = 'Giá trị hợp đồng sau phụ lục phải lớn hơn 0';
  return e;
};
/** Kiểm tra liên danh: ≥ 1 đơn vị, chọn đơn vị, 0 < % < 100, tổng < 100%. */
export const jvErrors = (on: boolean, jv: JvShare[]) => {
  const e: Record<string, string> = {};
  if (!on) return e;
  const sum = jvTotalPct(jv);
  if (!jv.length) e.jv = 'Hợp đồng liên danh: thêm ít nhất 1 đơn vị liên danh';
  jv.forEach((r, i) => {
    if (!r.partnerId) e[`jvp-${r.id}`] = `Liên danh dòng ${i + 1}: chọn đơn vị`;
    if (!(r.pct > 0) || r.pct >= 100) e[`jvc-${r.id}`] = `Liên danh dòng ${i + 1}: % giá trị HĐ phải lớn hơn 0 và nhỏ hơn 100`;
  });
  if (jv.length && sum >= 100) e.jvSum = `Tổng % các đơn vị liên danh là ${sum}% — phải nhỏ hơn 100% (phần còn lại của công ty mình)`;
  return e;
};

/** Ô tích Liên danh + bảng đơn vị liên danh (dùng chung cho hợp đồng dự án và hợp đồng ngoài dự án). */
export const JvEditor: React.FC<{ value: number; on: boolean; rows: JvShare[]; onToggle: (on: boolean) => void; onChange: (rows: JvShare[]) => void; touched: boolean; errors: Record<string, string> }> = ({
  value,
  on,
  rows: jv,
  onToggle,
  onChange: setJv,
  touched,
  errors,
}) => {
  const jvSum = jvTotalPct(jv);
  return (
                            <div data-testid="jv-block">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none text-[12.5px] font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={(e) => onToggle(e.target.checked)}
                    className="w-4 h-4 accent-[#1f5fa8] cursor-pointer"
                    data-testid="jv-check"
                  />
                  <Handshake size={14} className="text-[#1f5fa8]" /> Liên danh
                  <span className="font-normal text-[11.5px] text-slate-500">— nhiều đơn vị cùng thực hiện hợp đồng</span>
                </label>
                {on && (
                  <div className="mt-2 space-y-1.5">
                    <div className="overflow-x-auto">
                      <table className={`${erp.table} min-w-[620px]`} data-testid="jv-table">
                        <thead>
                          <tr>
                            {['STT', 'Đơn vị liên danh', '% giá trị HĐ', 'Giá trị tương ứng (VNĐ)', ''].map((h, i) => (
                              <th key={i} className={`${erp.th} ${i === 2 || i === 3 ? 'text-right' : 'text-left'}`}>
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {jv.map((r, i) => (
                            <tr key={r.id} className="align-top" data-testid={`jv-row-${i + 1}`}>
                              <td className={`${erp.td} text-center text-slate-500 w-12`}>{i + 1}</td>
                              <td className={`${erp.td} p-1`}>
                                <JvPartnerSelect
                                  value={r.partnerId}
                                  onChange={(id) => setJv(jv.map((x) => (x.id === r.id ? { ...x, partnerId: id } : x)))}
                                  taken={jv.map((x) => x.partnerId).filter(Boolean)}
                                  bad={touched && !!errors[`jvp-${r.id}`]}
                                  testid={`jv-partner-${i + 1}`}
                                />
                              </td>
                              <td className={`${erp.td} p-1 w-32`}>
                                <div className="relative">
                                  <input
                                    inputMode="decimal"
                                    defaultValue={pctText(r.pct)}
                                    onChange={(e) => setJv(jv.map((x) => (x.id === r.id ? { ...x, pct: parsePct(e.target.value) } : x)))}
                                    onBlur={(e) => (e.target.value = pctText(parsePct(e.target.value)))}
                                    placeholder="0"
                                    className={`${erp.inputFull} text-right pr-6 tabular-nums ${touched && errors[`jvc-${r.id}`] ? '!border-rose-400 bg-rose-50/40' : ''}`}
                                    data-testid={`jv-pct-${i + 1}`}
                                  />
                                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">%</span>
                                </div>
                              </td>
                              <td className={`${erp.td} ${erp.num} w-44 pt-2.5`}>{money((value * (r.pct || 0)) / 100)}</td>
                              <td className={`${erp.td} w-10 text-center`}>
                                <button type="button" onClick={() => setJv(jv.filter((x) => x.id !== r.id))} className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer" title="Xoá dòng" data-testid={`jv-del-${i + 1}`}>
                                  <Trash2 size={14} />
                                </button>
                              </td>
                            </tr>
                          ))}
                          {!jv.length && (
                            <tr>
                              <td colSpan={5} className={`${erp.td} text-center text-slate-400 py-4`}>
                                Chưa có đơn vị liên danh — bấm "Thêm đơn vị liên danh".
                              </td>
                            </tr>
                          )}
                        </tbody>
                        <tfoot>
                          <tr className={erp.totalRow}>
                            <td colSpan={2} className={erp.td}>
                              Tổng các đơn vị liên danh
                            </td>
                            <td className={`${erp.td} ${erp.num} ${jvSum >= 100 ? 'text-rose-700' : ''}`} data-testid="jv-sum">
                              {jvSum}%
                            </td>
                            <td className={`${erp.td} ${erp.num}`}>{money((value * jvSum) / 100)}</td>
                            <td className={erp.td} />
                          </tr>
                          <tr className="bg-[#eef6ff] font-semibold text-[#1e3a5f]">
                            <td colSpan={2} className={erp.td}>
                              Phần công ty mình (= 100% − tổng liên danh)
                            </td>
                            <td className={`${erp.td} ${erp.num}`} data-testid="jv-own">
                              {Math.max(0, Math.round((100 - jvSum) * 100) / 100)}%
                            </td>
                            <td className={`${erp.td} ${erp.num}`}>{money((value * Math.max(0, 100 - jvSum)) / 100)}</td>
                            <td className={erp.td} />
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Btn icon={Plus} className="h-7" onClick={() => setJv([...jv, { id: uid(), partnerId: '', pct: 0 }])} data-testid="jv-add">
                        Thêm đơn vị liên danh
                      </Btn>
                      <span className="text-[11px] text-slate-500">Chỉ ghi nhận — giá trị hợp đồng dùng ở báo cáo, mục tiêu, công nợ giữ nguyên.</span>
                    </div>
                    {touched && (errors.jv || errors.jvSum) && <p className="text-[11px] text-rose-600">{errors.jv || errors.jvSum}</p>}
                  </div>
                )}
              </div>
  );
};

/** Ô nhập số tiền có dấu: "-50,000,000" ⇒ giảm; trống ⇒ không đổi giá trị. */
const DeltaInput: React.FC<{ value?: number; onChange: (v?: number) => void; className: string }> = ({ value, onChange, className }) => {
  const show = (v?: number) => (v ? `${v > 0 ? '+' : ''}${money(v)}` : '');
  const [t, setT] = useState(show(value));
  return (
    <input
      value={t}
      placeholder="VD: +200,000,000"
      onChange={(e) => {
        const neg = /^\s*-/.test(e.target.value);
        const digits = e.target.value.replace(/[^\d]/g, '');
        const v = digits ? Number(digits) * (neg ? -1 : 1) : undefined;
        setT(digits ? show(v) : neg ? '-' : '');
        onChange(v || undefined);
      }}
      className={`${className} text-right tabular-nums`}
      data-testid="add-delta"
    />
  );
};

/** Bảng phụ lục điều chỉnh (dùng chung). */
export const AddendaEditor: React.FC<{ addenda: BizAddendum[]; onChange: (rows: BizAddendum[]) => void; touched: boolean; errors: Record<string, string> }> = ({ addenda, onChange, touched, errors }) => {
  const setAddendum = (id: string, patch: Partial<BizAddendum>) => onChange(addenda.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  return (
                    <section className="bg-white border border-slate-300 rounded-[4px] overflow-hidden">
            <header className="px-3 h-9 flex items-center justify-between bg-gradient-to-b from-[#f7f9fc] to-[#edf1f6] border-b border-slate-300">
              <span className="text-[12px] font-bold uppercase tracking-wide text-[#1e3a5f] flex items-center">
                <span className="w-[3px] h-3.5 bg-[#1f5fa8] rounded-sm mr-1.5" /> Phụ lục điều chỉnh ({addenda.length})
              </span>
              <Btn
                icon={Plus}
                className="h-7"
                onClick={() => onChange([...addenda, { id: uid(), number: '', signDate: '', content: '', files: [] }])}
              >
                Thêm phụ lục
              </Btn>
            </header>
            <div className="overflow-x-auto">
              <table className={`${erp.table} min-w-[1080px]`}>
                <thead>
                  <tr>
                    {['STT', 'Số phụ lục', 'Ngày ký', 'Nội dung điều chỉnh', 'Giá trị tăng / giảm (VNĐ)', 'Ngày hết hạn mới', 'Cập nhật file phụ lục', ''].map((h, i) => (
                      <th key={i} className={`${erp.th} text-left border-t-0 first:border-l-0 last:border-r-0`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <PagedRows rows={addenda} render={(a, i) => {
                    const bad = touched && !!errors[`add-${a.id}`];
                    const cell = `w-full h-8 px-2 bg-transparent text-[13px] outline-none focus:bg-[#eaf2fc] focus:ring-1 focus:ring-inset focus:ring-[#1f5fa8] ${bad ? 'bg-rose-50' : ''}`;
                    return (
                      <tr key={a.id} className="align-top">
                        <td className={`${erp.td} text-center text-slate-500 w-12 border-l-0`}>{i + 1}</td>
                        <td className="border border-slate-200 p-0 w-44">
                          <input value={a.number} onChange={(e) => setAddendum(a.id, { number: e.target.value })} placeholder="VD: PL01" className={cell} />
                        </td>
                        <td className="border border-slate-200 p-0 w-36">
                          <input type="date" value={a.signDate} onChange={(e) => setAddendum(a.id, { signDate: e.target.value })} className={cell} />
                        </td>
                        <td className="border border-slate-200 p-0">
                          <textarea
                            value={a.content}
                            onChange={(e) => setAddendum(a.id, { content: e.target.value })}
                            rows={1}
                            placeholder="Nội dung điều chỉnh"
                            className={`${cell} h-auto min-h-8 py-1.5 resize-y`}
                          />
                        </td>
                        <td className="border border-slate-200 p-0 w-40">
                          <DeltaInput value={a.valueDelta} onChange={(v) => setAddendum(a.id, { valueDelta: v })} className={cell} />
                        </td>
                        <td className="border border-slate-200 p-0 w-36">
                          <input type="date" value={a.newTo || ''} onChange={(e) => setAddendum(a.id, { newTo: e.target.value || undefined })} className={cell} data-testid="add-newto" />
                        </td>
                        <td className={`${erp.td} w-56`}>
                          <AttachmentList
                            compact
                            files={a.files}
                            onAdd={(f) => setAddendum(a.id, { files: [...a.files, ...f] })}
                            onRemove={(id) => setAddendum(a.id, { files: a.files.filter((x) => x.id !== id) })}
                            label="Tải file phụ lục"
                          />
                        </td>
                        <td className={`${erp.td} w-10 text-center border-r-0`}>
                          <button
                            type="button"
                            onClick={() => onChange(addenda.filter((x) => x.id !== a.id))}
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Xoá phụ lục"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  }} />
                  {!addenda.length && (
                    <tr>
                      <td colSpan={8} className={`${erp.td} text-center text-slate-400 py-5 border-x-0`}>
                        Chưa có phụ lục điều chỉnh — bấm "Thêm phụ lục" khi có.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="px-3 py-1.5 text-[11px] text-slate-500 border-t border-slate-200">Để trống Giá trị tăng / giảm và Ngày hết hạn mới nếu phụ lục không đổi giá trị, thời hạn. Giá trị giảm nhập dấu trừ.</p>
            {touched && errors.addSum && <p className="px-3 pb-1.5 text-[11px] text-rose-600">{errors.addSum}</p>}
          </section>
  );
};

/** Dòng "Sau phụ lục": giá trị và ngày hết hạn hiện hành, hiện khi phụ lục có đổi. */
export const EffectiveNote: React.FC<{ value: number; to: string; addenda: BizAddendum[] }> = ({ value, to, addenda }) => {
  const e = effectiveOf(value, to, addenda);
  if (e.value === value && e.to === to) return null;
  const d = (s: string) => (s ? s.split('-').reverse().join('/') : '—');
  return (
    <p className="px-3 py-2 rounded-[3px] bg-[#eef6ff] border border-[#b9d3f0] text-[12px] text-[#1e3a5f]" data-testid="eff-note">
      Sau phụ lục: giá trị <b>{money(e.value)} VNĐ</b> (gốc {money(value)}) · hết hạn <b>{d(e.to)}</b> (gốc {d(to)})
    </p>
  );
};

export const ContractModal: React.FC<{
  project: BizProject;
  onClose: () => void;
  onSave: (c: Draft) => void;
  /** Nơi mở: dự án Pending chỉ sửa được từ Quản lý hợp đồng (D-19). */
  from: 'project' | 'contract';
  /** Lý do vai trò này chỉ được xem (trống = được sửa). */
  denied?: string;
}> = ({ project: p, onClose, onSave, from, denied }) => {
  const [d, setD] = useState<Draft>(() => initialDraft(p));
  const [touched, setTouched] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((prev) => ({ ...prev, [k]: v }));

  const { liq } = useContracts();
  /** Chỉ xem: hợp đồng đã thanh lý / dự án Đóng / chưa được cấp mã (BR-quan-ly-du-an-kinh-doanh-049). */
  const locked = liq[p.id] ? 'Hợp đồng đã thanh lý — huỷ thanh lý ở màn Quản lý hợp đồng trước khi sửa.' : p.status === 'Kết thúc' ? 'Dự án đã Đóng — hợp đồng chỉ xem.' : p.status === 'Chờ duyệt mã' ? 'Dự án chưa được cấp mã — hợp đồng chỉ xem.' : from === 'project' && p.status === 'Pending' ? 'Dự án đang Pending — sửa hợp đồng ở màn Quản lý hợp đồng, hoặc mở lại dự án trước.' : denied || '';
  // Doanh thu dự kiến đã gồm phụ lục đã lưu ⇒ bỏ ra để so với giá trị gốc
  const declared = p.expectedRevenue - addendaDelta(p.contract);
  const diff = d.value - declared;
  const diffPct = declared ? (diff / declared) * 100 : 0;

  const needReason = declared > 0 && Math.abs(diff) / declared > MAX_DEV;

  const errors: Record<string, string> = {};
  if (!d.number.trim()) errors.number = 'Nhập số hợp đồng';
  else if (extNumberTaken(d.number)) errors.number = 'Số hợp đồng đã có ở hợp đồng ngoài dự án';
  if (!d.signDate) errors.signDate = 'Chọn ngày ký';
  if (!d.value) errors.value = 'Nhập giá trị hợp đồng';
  if (!d.from || !d.to) errors.period = 'Chọn thời hạn thực hiện';
  else if (d.to < d.from) errors.period = 'Ngày kết thúc phải sau ngày bắt đầu';
  if (needReason && !d.deviationReason.trim()) errors.deviationReason = 'Giá trị hợp đồng lệch quá 2% so với giá trị đã khai báo — bắt buộc nhập lý do';
  Object.assign(errors, addendaErrors(d.addenda, d.from, d.value), jvErrors(!!d.jointVenture, d.jvShares || []));
  const jv = d.jvShares || [];
  const err = (k: string) => (touched ? errors[k] : undefined);
  const errCount = Object.keys(errors).length;

  const save = () => {
    setTouched(true);
    if (errCount || locked) return;
    onSave({ ...d, number: d.number.trim(), deviationReason: diff ? d.deviationReason.trim() : '', jointVenture: !!d.jointVenture, jvShares: d.jointVenture ? jv : [] });
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-black/40" />
      <motion.div
        initial={{ scale: 0.97, opacity: 0, y: 12 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.97, opacity: 0, y: 12 }}
        className="relative bg-[#eef1f5] w-full max-w-4xl rounded-[4px] border border-slate-400 shadow-2xl z-10 flex flex-col max-h-[92vh]"
      >
        {/* Thanh tiêu đề */}
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#1e3a5f] text-white rounded-t-[3px]">
          <div className="min-w-0">
            <h3 className="text-[14px] font-bold flex items-center gap-2">
              <FileSignature size={16} /> Cập nhật ký hợp đồng
            </h3>
            <p className="text-[11px] text-slate-300 truncate">
              {p.masterCode} — {p.name}
              {` · Giá trị đã khai báo (Doanh thu dự kiến): ${money(declared)} VNĐ`}
            </p>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-white/10 cursor-pointer" title="Đóng">
            <X size={18} />
          </button>
        </div>

        <div className="p-3 space-y-3 overflow-y-auto">
          {touched && errCount > 0 && (
            <div className="flex items-start gap-2 px-3 py-2 rounded-[3px] bg-rose-50 border border-rose-300 text-[12px] text-rose-700">
              <AlertCircle size={14} className="shrink-0 mt-0.5" />
              <span>
                Còn {errCount} mục chưa hợp lệ: {Object.values(errors).join('; ')}.
              </span>
            </div>
          )}

          {locked && (
            <div className="flex items-start gap-2 px-3 py-2 rounded-[3px] bg-amber-50 border border-amber-300 text-[12px] text-amber-800" data-testid="ct-locked">
              <AlertCircle size={14} className="shrink-0 mt-0.5" /> {locked}
            </div>
          )}

          {/* Chỉ xem thì khoá mọi ô nhập */}
          <fieldset disabled={!!locked} className="min-w-0 space-y-3 [&_input:disabled]:bg-slate-100 [&_textarea:disabled]:bg-slate-100 [&_select:disabled]:bg-slate-100 [&_button:disabled]:opacity-40 [&_:disabled]:cursor-not-allowed" data-testid="ct-fields">
          {/* Thông tin hợp đồng */}
          <section className="bg-white border border-slate-300 rounded-[4px]">
            <header className="px-3 h-9 flex items-center bg-gradient-to-b from-[#f7f9fc] to-[#edf1f6] border-b border-slate-300 text-[12px] font-bold uppercase tracking-wide text-[#1e3a5f]">
              <span className="w-[3px] h-3.5 bg-[#1f5fa8] rounded-sm mr-1.5" /> Thông tin hợp đồng
            </header>
            <div className="p-3 grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-2.5">
              <FormRow label="Số hợp đồng" required error={err('number')}>
                <input value={d.number} onChange={(e) => set('number', e.target.value)} placeholder="VD: 2907/2026/HĐ/CTK-AQT" className={erp.inputFull} />
              </FormRow>
              <FormRow label="Ngày ký trên hợp đồng" required error={err('signDate')}>
                <input type="date" value={d.signDate} onChange={(e) => set('signDate', e.target.value)} className={erp.inputFull} data-testid="ct-sign" />
              </FormRow>
              <FormRow label="Ngày cập nhật hợp đồng" hint="Hệ thống tự ghi khi lưu">
                <input value={p.contract ? new Date(p.contract.updatedAt).toLocaleDateString('en-GB') : '—'} readOnly disabled className={erp.inputFull} data-testid="ct-updated" />
              </FormRow>
              <FormRow label="Giá trị hợp đồng gốc" required error={err('value')}>
                <div className="relative">
                  <input
                    inputMode="numeric"
                    value={d.value ? d.value.toLocaleString('en-US') : ''}
                    onChange={(e) => set('value', Number(e.target.value.replace(/[^\d]/g, '')) || 0)}
                    placeholder="0"
                    className={`${erp.inputFull} text-right pr-12 tabular-nums`}
                  />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">VNĐ</span>
                </div>
              </FormRow>
              <FormRow label="Thời hạn thực hiện" required error={err('period')} className="lg:col-span-2">
                <div className="flex items-center gap-2">
                  <span className="text-[12px] text-slate-500">Từ</span>
                  <input type="date" value={d.from} onChange={(e) => set('from', e.target.value)} className={`${erp.input} w-44`} />
                  <span className="text-[12px] text-slate-500">Đến</span>
                  <input type="date" value={d.to} min={d.from} onChange={(e) => set('to', e.target.value)} className={`${erp.input} w-44`} />
                </div>
              </FormRow>

              {/* Đối chiếu với giá trị đã khai báo */}
              <div className="lg:col-span-2" data-testid="ct-compare">
                <table className={erp.table}>
                  <thead>
                    <tr>
                      <th className={`${erp.th} text-left`}>Đối chiếu</th>
                      <th className={`${erp.th} text-right`}>Giá trị đã khai báo</th>
                      <th className={`${erp.th} text-right`}>Giá trị hợp đồng</th>
                      <th className={`${erp.th} text-right`}>Chênh lệch</th>
                      <th className={`${erp.th} text-center`}>Kết quả</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className={erp.td}>Doanh thu dự kiến ↔ Giá trị hợp đồng</td>
                      <td className={`${erp.td} ${erp.num}`}>{money(declared)}</td>
                      <td className={`${erp.td} ${erp.num} font-semibold`}>{money(d.value)}</td>
                      <td className={`${erp.td} ${erp.num} ${diff ? 'text-amber-700 font-semibold' : 'text-slate-400'}`}>
                        {diff ? `${diff > 0 ? '+' : ''}${money(diff)} (${diffPct > 0 ? '+' : ''}${diffPct.toFixed(1)}%)` : '0'}
                      </td>
                      <td className={`${erp.td} text-center`}>
                        <span
                          className={`inline-flex px-1.5 py-px rounded-[3px] border text-[11px] font-semibold ${
                            diff ? 'bg-amber-50 text-amber-700 border-amber-300' : 'bg-emerald-50 text-emerald-700 border-emerald-300'
                          }`}
                        >
                          {diff ? 'Lệch' : 'Khớp'}
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <FormRow label="Lý do lệch so với giá trị đã khai báo" required={needReason} error={err('deviationReason')} className="lg:col-span-2">
                <textarea
                  value={d.deviationReason}
                  onChange={(e) => set('deviationReason', e.target.value)}
                  rows={2}
                  disabled={!diff}
                  data-testid="ct-reason"
                  placeholder={diff ? (needReason ? 'VD: Khách hàng cắt giảm hạng mục đào tạo…' : 'Lệch không quá 2% — không bắt buộc nhập') : 'Giá trị hợp đồng khớp giá trị đã khai báo — không cần nhập'}
                  className={`${erp.inputFull} h-auto py-1.5`}
                />
              </FormRow>

              <FormRow label="Tệp tài liệu" hint="Hợp đồng và các tài liệu đính kèm" className="lg:col-span-2">
                <AttachmentList
                  files={d.files}
                  onAdd={(f) => set('files', [...d.files, ...f])}
                  onRemove={(id) => set('files', d.files.filter((x) => x.id !== id))}
                  label="Tải lên hợp đồng / tài liệu"
                />
              </FormRow>

              {/* Liên danh */}
              <div className="lg:col-span-2 border-t border-slate-200 pt-2.5">
                <JvEditor value={effectiveOf(d.value, d.to, d.addenda).value} on={!!d.jointVenture} rows={d.jvShares || []} onToggle={(on) => setD((prev) => ({ ...prev, jointVenture: on, jvShares: on && !(prev.jvShares || []).length ? [{ id: uid(), partnerId: '', pct: 0 }] : prev.jvShares }))} onChange={(rows) => set('jvShares', rows)} touched={touched} errors={errors} />
              </div>
            </div>
          </section>

          {/* Phụ lục điều chỉnh */}
          <EffectiveNote value={d.value} to={d.to} addenda={d.addenda} />
          <AddendaEditor addenda={d.addenda} onChange={(rows) => set('addenda', rows)} touched={touched} errors={errors} />
          </fieldset>
        </div>

        <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-slate-300 bg-white rounded-b-[3px]">
          <span className="text-[11px] text-slate-500">
            {p.contract ? `Cập nhật lần cuối bởi ${p.contract.updatedBy} lúc ${new Date(p.contract.updatedAt).toLocaleString('vi-VN')}` : 'Lưu sẽ chuyển dự án sang trạng thái "Đã ký"'}
          </span>
          <div className="flex gap-1.5">
            <Btn icon={X} onClick={onClose}>
              Huỷ
            </Btn>
            <Btn variant="primary" icon={Save} onClick={save} disabled={!!locked} data-testid="ct-save">
              {p.contract ? 'Lưu thay đổi' : 'Lưu & xác nhận đã ký'}
            </Btn>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
