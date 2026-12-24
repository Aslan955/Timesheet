/**
 * ExtContractModal — Thêm mới / sửa hợp đồng NGOÀI DỰ ÁN (màn Quản lý hợp đồng, 15/12/2026).
 *  Thông tin chung: Loại (Bán ra / Mua vào), Số HĐ, Tên / nội dung, Đối tác, Ngày ký, Giá trị, Thời hạn, Khối, Ghi chú, File.
 *  Theo dõi: mốc nghiệm thu / thanh toán (tự nhập), liên danh, phụ lục điều chỉnh (dùng chung bộ nhập với hợp đồng dự án).
 */
import React, { useState } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, ClipboardCheck, FilePlus2, Plus, Save, Trash2, X } from 'lucide-react';
import { DIVISIONS, useBusinessProjects } from '../business/BusinessProjectContext';
import { contractOf, effectiveOf } from '../business/contractStore';
import type { PakdMilestone } from '../business/pakd';
import { EXT_KINDS, ExtContract, ExtDraft, extNumberTaken } from '../business/externalContractStore';
import { AddendaEditor, AttachmentList, EffectiveNote, JvEditor, addendaErrors, jvErrors } from './ContractModal';
import { Btn, FormRow, erp } from './erp/Erp';

const money = (n: number) => Math.round(n || 0).toLocaleString('en-US');
const uid = () => Math.random().toString(36).slice(2, 10);
const num = (t: string) => {
  const v = Number(t.replace(',', '.').replace(/[^\d.]/g, ''));
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
};

const empty = (): ExtDraft => ({
  kind: 'Bán ra',
  number: '',
  title: '',
  partner: '',
  signDate: '',
  value: 0,
  from: '',
  to: '',
  division: '',
  note: '',
  files: [],
  addenda: [],
  milestones: [],
  jointVenture: false,
  jvShares: [],
});
const toDraft = (c: ExtContract): ExtDraft => ({
  kind: c.kind,
  number: c.number,
  title: c.title,
  partner: c.partner,
  signDate: c.signDate,
  value: c.value,
  from: c.from,
  to: c.to,
  division: c.division,
  note: c.note,
  files: [...c.files],
  addenda: c.addenda.map((a) => ({ ...a, files: [...a.files] })),
  milestones: c.milestones.map((m) => ({ ...m })),
  jointVenture: c.jointVenture,
  jvShares: c.jvShares.map((r) => ({ ...r })),
});

const Section: React.FC<{ title: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode }> = ({ title, actions, children }) => (
  <section className="bg-white border border-slate-300 rounded-[4px] overflow-hidden">
    <header className="px-3 h-9 flex items-center justify-between bg-gradient-to-b from-[#f7f9fc] to-[#edf1f6] border-b border-slate-300">
      <span className="text-[12px] font-bold uppercase tracking-wide text-[#1e3a5f] flex items-center">
        <span className="w-[3px] h-3.5 bg-[#1f5fa8] rounded-sm mr-1.5" /> {title}
      </span>
      {actions}
    </header>
    {children}
  </section>
);

export const ExtContractModal: React.FC<{ contract?: ExtContract; onClose: () => void; onSave: (d: ExtDraft) => void }> = ({ contract, onClose, onSave }) => {
  const [d, setD] = useState<ExtDraft>(() => (contract ? toDraft(contract) : empty()));
  const [touched, setTouched] = useState(false);
  const set = <K extends keyof ExtDraft>(k: K, v: ExtDraft[K]) => setD((prev) => ({ ...prev, [k]: v }));
  const setMs = (id: string, patch: Partial<PakdMilestone>) => set('milestones', d.milestones.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  const partnerLabel = d.kind === 'Bán ra' ? 'Khách hàng' : 'Nhà cung cấp';
  const msSum = Math.round(d.milestones.reduce((s, m) => s + (m.percent || 0), 0) * 100) / 100;

  const { projects } = useBusinessProjects();
  const same = (x?: string) => !!x && x.trim().toLowerCase() === d.number.trim().toLowerCase();
  const curValue = effectiveOf(d.value, d.to, d.addenda).value;

  const errors: Record<string, string> = {};
  if (!d.number.trim()) errors.number = 'Nhập số hợp đồng';
  else if (extNumberTaken(d.number, contract?.id)) errors.number = 'Số hợp đồng đã có ở hợp đồng ngoài dự án khác';
  else if (projects.some((p) => same(contractOf(p)?.number))) errors.number = 'Số hợp đồng đã có ở hợp đồng của dự án';
  if (!d.title.trim()) errors.title = 'Nhập tên / nội dung hợp đồng';
  if (!d.partner.trim()) errors.partner = `Nhập ${partnerLabel.toLowerCase()}`;
  if (!d.signDate) errors.signDate = 'Chọn ngày ký';
  if (!d.value) errors.value = 'Nhập giá trị hợp đồng';
  if (!d.from || !d.to) errors.period = 'Chọn thời hạn hợp đồng';
  else if (d.to < d.from) errors.period = 'Ngày kết thúc phải sau ngày bắt đầu';
  d.milestones.forEach((m, i) => {
    if (!m.name.trim()) errors[`msn-${m.id}`] = `Mốc dòng ${i + 1}: nhập tên mốc`;
    if (!(m.percent > 0) || m.percent > 100) errors[`msp-${m.id}`] = `Mốc dòng ${i + 1}: % giá trị HĐ từ 0 đến 100`;
  });
  if (msSum > 100) errors.msSum = `Tổng % các mốc là ${msSum}% — không vượt quá 100%`;
  Object.assign(errors, addendaErrors(d.addenda, d.from, d.value), jvErrors(d.jointVenture, d.jvShares));
  const err = (k: string) => (touched ? errors[k] : undefined);
  const errCount = Object.keys(errors).length;
  const bad = (k: string) => (touched && errors[k] ? '!border-rose-400 bg-rose-50/40' : '');

  const save = () => {
    setTouched(true);
    if (errCount) return;
    onSave({
      ...d,
      number: d.number.trim(),
      title: d.title.trim(),
      partner: d.partner.trim(),
      note: d.note.trim(),
      milestones: d.milestones.map((m) => ({ ...m, name: m.name.trim(), submitMonth: m.submitMonth || m.month })),
      jvShares: d.jointVenture ? d.jvShares : [],
    });
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-black/40" />
      <motion.div
        initial={{ scale: 0.97, opacity: 0, y: 12 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        className="relative bg-[#eef1f5] w-full max-w-5xl rounded-t-[8px] sm:rounded-[4px] border border-slate-400 shadow-2xl z-10 flex flex-col max-h-[100dvh] sm:max-h-[92vh]"
        data-testid="ext-modal"
      >
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#1e3a5f] text-white rounded-t-[7px] sm:rounded-t-[3px]">
          <div className="min-w-0">
            <h3 className="text-[14px] font-bold flex items-center gap-2">
              <FilePlus2 size={16} /> {contract ? `Sửa hợp đồng ngoài dự án — ${contract.number}` : 'Thêm hợp đồng ngoài dự án'}
            </h3>
            <p className="text-[11px] text-slate-300 truncate">Hợp đồng công ty tự quản lý, không gắn dự án ở Danh sách dự án kinh doanh — không đối chiếu công nợ, không vào báo cáo dự án.</p>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-white/10 cursor-pointer" title="Đóng">
            <X size={18} />
          </button>
        </div>

        <div className="p-2 sm:p-3 space-y-3 overflow-y-auto">
          {touched && errCount > 0 && (
            <div className="flex items-start gap-2 px-3 py-2 rounded-[3px] bg-rose-50 border border-rose-300 text-[12px] text-rose-700" data-testid="ext-errors">
              <AlertCircle size={14} className="shrink-0 mt-0.5" />
              <span>
                Còn {errCount} mục chưa hợp lệ: {Object.values(errors).join('; ')}.
              </span>
            </div>
          )}

          <Section title="Thông tin hợp đồng">
            <div className="p-3 grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-2.5">
              <FormRow label="Loại hợp đồng" required className="lg:col-span-2">
                <div className="flex flex-wrap gap-x-5 gap-y-1 pt-1" role="radiogroup">
                  {EXT_KINDS.map((k) => (
                    <label key={k} className="flex items-center gap-2 cursor-pointer text-[12.5px]">
                      <input type="radio" checked={d.kind === k} onChange={() => set('kind', k)} data-testid={`ext-kind-${k === 'Bán ra' ? 'sell' : 'buy'}`} />
                      <span className="font-semibold">{k}</span>
                      <span className="text-slate-500 text-[11.5px]">{k === 'Bán ra' ? '— đối tác là khách hàng' : '— đối tác là nhà cung cấp (thuê, dịch vụ, mua sắm…)'}</span>
                    </label>
                  ))}
                </div>
              </FormRow>
              <FormRow label="Số hợp đồng" required error={err('number')}>
                <input value={d.number} onChange={(e) => set('number', e.target.value)} placeholder="VD: HĐDV-120/2026/AQT" className={`${erp.inputFull} ${bad('number')}`} data-testid="ext-number" />
              </FormRow>
              <FormRow label={partnerLabel} required error={err('partner')}>
                <input value={d.partner} onChange={(e) => set('partner', e.target.value)} placeholder={d.kind === 'Bán ra' ? 'Tên khách hàng' : 'Tên nhà cung cấp'} className={`${erp.inputFull} ${bad('partner')}`} data-testid="ext-partner" />
              </FormRow>
              <FormRow label="Tên / nội dung hợp đồng" required error={err('title')} className="lg:col-span-2">
                <input value={d.title} onChange={(e) => set('title', e.target.value)} placeholder="VD: Thuê văn phòng chi nhánh, dịch vụ bảo trì máy chủ…" className={`${erp.inputFull} ${bad('title')}`} data-testid="ext-title" />
              </FormRow>
              <FormRow label="Ngày ký" required error={err('signDate')}>
                <input type="date" value={d.signDate} onChange={(e) => set('signDate', e.target.value)} className={`${erp.inputFull} ${bad('signDate')}`} data-testid="ext-sign" />
              </FormRow>
              <FormRow label="Giá trị hợp đồng gốc" required error={err('value')}>
                <div className="relative">
                  <input
                    inputMode="numeric"
                    value={d.value ? d.value.toLocaleString('en-US') : ''}
                    onChange={(e) => set('value', Number(e.target.value.replace(/[^\d]/g, '')) || 0)}
                    placeholder="0"
                    className={`${erp.inputFull} text-right pr-12 tabular-nums ${bad('value')}`}
                    data-testid="ext-value"
                  />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">VNĐ</span>
                </div>
              </FormRow>
              <FormRow label="Thời hạn hợp đồng" required error={err('period')} className="lg:col-span-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[12px] text-slate-500">Từ</span>
                  <input type="date" value={d.from} onChange={(e) => set('from', e.target.value)} className={`${erp.input} w-44 ${bad('period')}`} data-testid="ext-from" />
                  <span className="text-[12px] text-slate-500">Đến</span>
                  <input type="date" value={d.to} min={d.from} onChange={(e) => set('to', e.target.value)} className={`${erp.input} w-44 ${bad('period')}`} data-testid="ext-to" />
                </div>
              </FormRow>
              <FormRow label="Khối phụ trách" hint="Không bắt buộc">
                <select value={d.division} onChange={(e) => set('division', e.target.value)} className={erp.inputFull} data-testid="ext-division">
                  <option value="">— Không chọn —</option>
                  {DIVISIONS.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </FormRow>
              <FormRow label="Ghi chú" className="lg:col-span-2">
                <textarea value={d.note} onChange={(e) => set('note', e.target.value)} rows={2} className={`${erp.inputFull} h-auto py-1.5`} />
              </FormRow>
              <FormRow label="Tệp tài liệu" hint="Hợp đồng và các tài liệu đính kèm" className="lg:col-span-2">
                <AttachmentList files={d.files} onAdd={(f) => set('files', [...d.files, ...f])} onRemove={(id) => set('files', d.files.filter((x) => x.id !== id))} label="Tải lên hợp đồng / tài liệu" />
              </FormRow>
              <div className="lg:col-span-2 border-t border-slate-200 pt-2.5">
                <JvEditor
                  value={curValue}
                  on={d.jointVenture}
                  rows={d.jvShares}
                  onToggle={(on) => setD((prev) => ({ ...prev, jointVenture: on, jvShares: on && !prev.jvShares.length ? [{ id: uid(), partnerId: '', pct: 0 }] : prev.jvShares }))}
                  onChange={(rows) => set('jvShares', rows)}
                  touched={touched}
                  errors={errors}
                />
              </div>
            </div>
          </Section>

          <Section
            title={
              <>
                <ClipboardCheck size={13} className="mr-1 text-[#1f5fa8]" /> Mốc nghiệm thu / thanh toán ({d.milestones.length})
              </>
            }
            actions={
              <Btn icon={Plus} className="h-7" onClick={() => set('milestones', [...d.milestones, { id: `ms-${uid()}`, name: '', month: '', percent: 0, payRate: 100, submitMonth: '', condition: '', waitDays: 0 }])} data-testid="ext-ms-add">
                Thêm mốc
              </Btn>
            }
          >
            <div className="overflow-x-auto">
              <table className={`${erp.table} min-w-[760px]`} data-testid="ext-ms-table">
                <thead>
                  <tr>
                    {['STT', 'Mốc', 'Tháng kế hoạch', '% giá trị HĐ', 'Giá trị mốc', 'Tỷ lệ TT (%)', 'Điều kiện nghiệm thu', ''].map((h, i) => (
                      <th key={i} className={`${erp.th} border-t-0 first:border-l-0 last:border-r-0 ${i === 3 || i === 4 || i === 5 ? 'text-right' : 'text-left'}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {d.milestones.map((m, i) => (
                    <tr key={m.id} className="align-top" data-testid={`ext-ms-row-${i + 1}`}>
                      <td className={`${erp.td} border-l-0 text-center text-slate-500 w-12`}>{i + 1}</td>
                      <td className={`${erp.td} p-1`}>
                        <input value={m.name} onChange={(e) => setMs(m.id, { name: e.target.value })} placeholder="VD: Tạm ứng, Nghiệm thu GĐ1" className={`${erp.inputFull} ${bad(`msn-${m.id}`)}`} data-testid={`ext-ms-name-${i + 1}`} />
                      </td>
                      <td className={`${erp.td} p-1 w-40`}>
                        <input type="month" value={m.month} onChange={(e) => setMs(m.id, { month: e.target.value })} className={erp.inputFull} data-testid={`ext-ms-month-${i + 1}`} />
                      </td>
                      <td className={`${erp.td} p-1 w-28`}>
                        <input inputMode="decimal" defaultValue={m.percent || ''} onChange={(e) => setMs(m.id, { percent: num(e.target.value) })} className={`${erp.inputFull} text-right tabular-nums ${bad(`msp-${m.id}`)}`} data-testid={`ext-ms-pct-${i + 1}`} />
                      </td>
                      <td className={`${erp.td} ${erp.num} w-36 pt-2.5`}>{money((curValue * (m.percent || 0)) / 100)}</td>
                      <td className={`${erp.td} p-1 w-24`}>
                        <input inputMode="decimal" defaultValue={m.payRate ?? 100} onChange={(e) => setMs(m.id, { payRate: Math.min(100, num(e.target.value)) })} className={`${erp.inputFull} text-right tabular-nums`} />
                      </td>
                      <td className={`${erp.td} p-1`}>
                        <input value={m.condition} onChange={(e) => setMs(m.id, { condition: e.target.value })} placeholder="VD: Biên bản nghiệm thu" className={erp.inputFull} />
                      </td>
                      <td className={`${erp.td} w-10 text-center border-r-0`}>
                        <button type="button" onClick={() => set('milestones', d.milestones.filter((x) => x.id !== m.id))} className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer" title="Xoá mốc">
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!d.milestones.length && (
                    <tr>
                      <td colSpan={8} className={`${erp.td} border-x-0 text-center text-slate-400 py-4`}>
                        Chưa có mốc — bấm "Thêm mốc" nếu hợp đồng thanh toán / nghiệm thu theo đợt.
                      </td>
                    </tr>
                  )}
                </tbody>
                {d.milestones.length > 0 && (
                  <tfoot>
                    <tr className={erp.totalRow}>
                      <td colSpan={3} className={`${erp.td} border-l-0`}>
                        TỔNG
                      </td>
                      <td className={`${erp.td} ${erp.num} ${msSum > 100 ? 'text-rose-700' : ''}`} data-testid="ext-ms-sum">
                        {msSum}%
                      </td>
                      <td className={`${erp.td} ${erp.num}`}>{money((curValue * msSum) / 100)}</td>
                      <td colSpan={3} className={`${erp.td} border-r-0`} />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </Section>

          <EffectiveNote value={d.value} to={d.to} addenda={d.addenda} />
          <AddendaEditor addenda={d.addenda} onChange={(rows) => set('addenda', rows)} touched={touched} errors={errors} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-t border-slate-300 bg-white rounded-b-[3px]">
          <span className="text-[11px] text-slate-500">{contract ? `Cập nhật lần cuối bởi ${contract.updatedBy} lúc ${new Date(contract.updatedAt).toLocaleString('vi-VN')}` : 'Hợp đồng mới hiện ở Danh sách hợp đồng với nhãn "Ngoài dự án".'}</span>
          <div className="flex gap-1.5">
            <Btn icon={X} onClick={onClose}>
              Huỷ
            </Btn>
            <Btn variant="primary" icon={Save} onClick={save} data-testid="ext-save">
              {contract ? 'Lưu thay đổi' : 'Thêm hợp đồng'}
            </Btn>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
