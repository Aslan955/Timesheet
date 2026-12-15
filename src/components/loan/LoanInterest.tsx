/**
 * Lãi vay theo khế ước (anh Nam chốt 16/12/2026):
 *  - Lịch tính lãi theo kỳ 25 → 25 (kỳ đầu từ ngày giải ngân, tất toán giữa kỳ chốt tại ngày tất toán), mỗi kỳ xem được các đoạn.
 *  - Đổi lãi suất giữa kỳ (ngày hiệu lực + lãi suất mới) ⇒ cắt đoạn, tính lại lãi.
 *  - Ghi nhận trả lãi theo từng kỳ của khế ước; huỷ khi ghi nhầm.
 */
import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Percent, Plus, Receipt, Trash2, Undo2 } from 'lucide-react';
import { Btn, Tag, erp } from '../erp/Erp';
import { InterestPeriod, InterestState, Loan, dmy, interestSchedule, loanActions, money, rateAt, settleDateOf, todayIso } from '../../business/loanStore';
import { ACTOR, Field, Modal, NumInput, type Flash } from './LoanForms';

export const INTEREST_CLS: Record<InterestState, string> = {
  'Đã trả': 'bg-emerald-50 text-emerald-700 border-emerald-300',
  'Đến hạn trả': 'bg-rose-50 text-rose-700 border-rose-300',
  'Kỳ hiện tại': 'bg-sky-50 text-sky-800 border-sky-300',
  'Dự kiến': 'bg-slate-100 text-slate-600 border-slate-300',
};
const INP = `${erp.inputFull} h-8`;
const rates = (p: InterestPeriod) => [...new Set(p.segments.map((s) => s.rate))].map((r) => `${r}%`).join(' → ');

/** Ghi nhận trả lãi 1 kỳ: ngày trả, số tiền (mặc định = lãi kỳ). */
export const PayInterestModal: React.FC<{ loan: Loan; period: InterestPeriod; onClose: () => void; onSaved: (m: string) => void }> = ({ loan, period, onClose, onSaved }) => {
  const [date, setDate] = useState(period.to <= todayIso() ? period.to : todayIso());
  const [amount, setAmount] = useState(period.interest);
  const [note, setNote] = useState('');
  const err = !date ? 'Chọn ngày trả lãi' : date < period.from ? 'Ngày trả không trước ngày đầu kỳ' : !(amount > 0) ? 'Nhập số tiền lãi' : '';
  return (
    <Modal
      title={`Trả lãi kỳ ${period.no} — khế ước ${loan.number || '(chưa có số)'}`}
      width="max-w-md"
      onClose={onClose}
      testid="ln-payint-modal"
      footer={
        <>
          <Btn onClick={onClose}>Huỷ</Btn>
          <Btn
            variant="success"
            icon={Receipt}
            disabled={!!err}
            onClick={() => {
              loanActions.payInterest(loan.id, period.to, date, amount, note.trim(), ACTOR);
              onSaved(`Đã ghi trả lãi kỳ ${dmy(period.from)} – ${dmy(period.to)}: ${money(Math.round(amount))} VNĐ`);
            }}
            data-testid="ln-payint-ok"
          >
            Ghi nhận
          </Btn>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 bg-slate-50 border border-slate-200 rounded-[3px] px-3 py-2 text-[12px]">
        <span className="text-slate-500">Kỳ lãi</span>
        <b>
          {dmy(period.from)} – {dmy(period.to)} ({period.days} ngày)
        </b>
        <span className="text-slate-500">Lãi suất</span>
        <b>{rates(period)}/năm</b>
        <span className="text-slate-500">Lãi kỳ (đã làm tròn)</span>
        <b className="tabular-nums text-rose-700">{money(period.interest)}</b>
      </div>
      <Field label="Ngày trả lãi" required error={err && err.startsWith('Ngày') ? err : undefined}>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${erp.inputFull} h-9`} data-testid="ln-payint-date" />
      </Field>
      <Field label="Số tiền lãi" required hint={amount !== period.interest ? <span className="text-amber-700">Khác lãi tính ({money(period.interest)}) — kiểm tra lại với giấy báo ngân hàng</span> : 'Mặc định = lãi kỳ theo công thức'}>
        <NumInput value={amount} onChange={setAmount} testid="ln-payint-amount" />
      </Field>
      <Field label="Chứng từ / ghi chú">
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: Giấy báo nợ số …" className={`${erp.inputFull} h-9`} />
      </Field>
    </Modal>
  );
};

/** Khối lãi trong chi tiết khế ước: đổi lãi suất + lịch tính lãi theo kỳ. */
export const InterestSection: React.FC<{ loan: Loan; flash: Flash }> = ({ loan: l, flash }) => {
  const today = todayIso();
  const ps = interestSchedule(l, today);
  const [open, setOpen] = useState<number | null>(() => ps.find((p) => p.state === 'Kỳ hiện tại' || p.state === 'Đến hạn trả')?.no ?? null);
  const [pay, setPay] = useState<InterestPeriod | null>(null);
  const [adding, setAdding] = useState(false);
  const [rDate, setRDate] = useState(today);
  const [rRate, setRRate] = useState('');
  const [rNote, setRNote] = useState('');
  const settle = settleDateOf(l);
  const lastDay = settle || l.dueDate;
  const rv = Number(rRate.replace(',', '.'));
  const rErr = !rDate ? 'Chọn ngày hiệu lực' : rDate <= l.disburseDate ? 'Ngày hiệu lực phải sau ngày giải ngân (đổi lãi suất ban đầu thì bấm Sửa khế ước)' : lastDay && rDate >= lastDay ? `Ngày hiệu lực phải trước ${settle ? 'ngày tất toán' : 'ngày đến hạn'} ${dmy(lastDay)}` : !(rv > 0 && rv < 100) ? 'Nhập lãi suất mới (%/năm)' : '';
  const total = ps.reduce((s, p) => s + p.interest, 0);
  const paid = ps.reduce((s, p) => s + (p.paid?.amount || 0), 0);
  const due = ps.filter((p) => p.state === 'Đến hạn trả').reduce((s, p) => s + p.interest, 0);
  const cur = ps.find((p) => p.state === 'Kỳ hiện tại');
  return (
    <div className="space-y-2" data-testid="ln-interest">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-bold text-[#1e3a5f] text-[12px] flex items-center gap-1">
          <Percent size={13} /> Lãi suất
        </p>
        <span className="text-[12px]">
          Ban đầu <b>{l.rate}%</b>/năm từ {dmy(l.disburseDate)}
          {(l.rateChanges || []).map((c) => (
            <span key={c.id} className="inline-flex items-center gap-1 ml-2 px-1.5 py-px rounded-[3px] border border-amber-300 bg-amber-50 text-amber-800" title={c.note}>
              → <b>{c.rate}%</b> từ {dmy(c.date)}
              <button
                type="button"
                className="text-amber-500 hover:text-rose-600 cursor-pointer"
                title="Xoá lần đổi lãi suất"
                onClick={() => {
                  loanActions.removeRateChange(l.id, c.id, ACTOR);
                  flash('Đã xoá lần đổi lãi suất — tính lại lãi');
                }}
              >
                <Trash2 size={11} />
              </button>
            </span>
          ))}
          <span className="ml-2 text-slate-500">· đang áp dụng {rateAt(l, today)}%</span>
        </span>
        <Btn icon={Plus} className="!h-6 !px-2 text-[11.5px] ml-auto" onClick={() => setAdding((a) => !a)} data-testid="ln-rate-add">
          Đổi lãi suất
        </Btn>
      </div>
      {adding && (
        <div className="grid grid-cols-1 sm:grid-cols-[150px_120px_1fr_auto] gap-2 items-end bg-[#f7f9fc] border border-slate-200 rounded-[3px] p-2" data-testid="ln-rate-form">
          <label className="text-[11px] text-slate-500">
            Ngày hiệu lực
            <input type="date" value={rDate} onChange={(e) => setRDate(e.target.value)} className={INP} data-testid="ln-rate-date" />
          </label>
          <label className="text-[11px] text-slate-500">
            Lãi suất mới (%/năm)
            <input inputMode="decimal" value={rRate} onChange={(e) => setRRate(e.target.value)} className={`${INP} text-right`} data-testid="ln-rate-value" />
          </label>
          <label className="text-[11px] text-slate-500">
            Ghi chú / văn bản
            <input value={rNote} onChange={(e) => setRNote(e.target.value)} placeholder="VD: Thông báo điều chỉnh lãi suất số …" className={INP} />
          </label>
          <Btn
            variant="primary"
            className="h-8"
            disabled={!!rErr}
            onClick={() => {
              loanActions.addRateChange(l.id, rDate, rv, rNote.trim(), ACTOR);
              setAdding(false);
              setRRate('');
              setRNote('');
              flash(`Đã đổi lãi suất ${rv}% từ ${dmy(rDate)} — tính lại lãi`);
            }}
            data-testid="ln-rate-save"
          >
            Lưu
          </Btn>
          {rErr && rRate && <p className="sm:col-span-4 text-[11px] text-rose-600">{rErr}</p>}
        </div>
      )}
      <p className="font-bold text-[#1e3a5f] text-[12px] flex items-center gap-1">
        <Receipt size={13} /> Lịch tính lãi theo kỳ
        <span className="ml-auto font-normal text-slate-500">
          Tổng lãi <b className="text-slate-800 tabular-nums">{money(total)}</b> · đã trả <b className="text-emerald-700 tabular-nums">{money(paid)}</b>
          {due > 0 && (
            <>
              {' '}
              · đến hạn chưa trả <b className="text-rose-700 tabular-nums">{money(due)}</b>
            </>
          )}
          {cur && (
            <>
              {' '}
              · tạm tính đến hôm nay <b className="tabular-nums">{money(cur.accrued)}</b>
            </>
          )}
        </span>
      </p>
      <div className="overflow-auto">
        <table className={erp.table} data-testid="ln-interest-table">
          <thead>
            <tr>
              {['Kỳ', 'Từ ngày', 'Ngày trả lãi', 'Số ngày', 'Lãi suất', 'Lãi kỳ', 'Trạng thái', 'Thao tác'].map((h, i) => (
                <th key={h} className={`${erp.th} ${i === 3 || i === 5 ? 'text-right' : 'text-left'}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ps.map((p) => (
              <React.Fragment key={p.no}>
                <tr className={`${erp.tr} cursor-pointer ${p.state === 'Đến hạn trả' ? '!bg-rose-50/60' : ''}`} onClick={() => setOpen(open === p.no ? null : p.no)} data-testid={`ln-int-row-${p.no}`}>
                  <td className={`${erp.td} whitespace-nowrap`}>
                    {open === p.no ? <ChevronDown size={12} className="inline text-slate-400" /> : <ChevronRight size={12} className="inline text-slate-400" />} {p.no}
                  </td>
                  <td className={`${erp.td} text-center`}>{dmy(p.from)}</td>
                  <td className={`${erp.td} text-center whitespace-nowrap`}>
                    {dmy(p.to)}
                    {p.final && <span className="block text-[10.5px] text-slate-500">{settle ? 'ngày tất toán' : 'ngày đến hạn'}</span>}
                  </td>
                  <td className={`${erp.td} ${erp.num}`}>{p.days}</td>
                  <td className={`${erp.td} whitespace-nowrap`}>{rates(p)}</td>
                  <td className={`${erp.td} ${erp.num} font-semibold`}>
                    {money(p.interest)}
                    {p.projected && !p.paid && <span className="block text-[10.5px] font-normal text-slate-400">dự kiến theo dư nợ hiện tại</span>}
                    {p.paid && p.paid.amount !== p.interest && <span className="block text-[10.5px] font-normal text-amber-700">đã trả {money(p.paid.amount)}</span>}
                  </td>
                  <td className={erp.td}>
                    <Tag cls={INTEREST_CLS[p.state]}>{p.state}</Tag>
                    {p.paid && <span className="block text-[10.5px] text-slate-500">ngày {dmy(p.paid.date)}</span>}
                  </td>
                  <td className={`${erp.td} whitespace-nowrap`} onClick={(e) => e.stopPropagation()}>
                    {p.paid ? (
                      <Btn
                        icon={Undo2}
                        className="!h-6 !px-2 text-[11.5px]"
                        onClick={() => {
                          loanActions.undoInterestPay(l.id, p.to, ACTOR);
                          flash('Đã huỷ ghi nhận trả lãi');
                        }}
                        data-testid={`ln-int-undo-${p.no}`}
                      >
                        Huỷ
                      </Btn>
                    ) : p.state !== 'Dự kiến' ? (
                      <Btn variant={p.state === 'Đến hạn trả' ? 'success' : undefined} icon={Receipt} className="!h-6 !px-2 text-[11.5px]" onClick={() => setPay(p)} data-testid={`ln-int-pay-${p.no}`}>
                        Trả lãi
                      </Btn>
                    ) : null}
                  </td>
                </tr>
                {open === p.no && (
                  <tr>
                    <td colSpan={8} className="border border-slate-200 bg-[#f7f9fc] px-3 py-2">
                      <table className="w-full text-[11.5px]" data-testid={`ln-int-seg-${p.no}`}>
                        <thead className="text-slate-500">
                          <tr>
                            <th className="text-left font-semibold py-0.5">Đoạn</th>
                            <th className="text-left font-semibold">Mở đoạn do</th>
                            <th className="text-right font-semibold">Số ngày</th>
                            <th className="text-right font-semibold">Dư nợ</th>
                            <th className="text-right font-semibold">Lãi suất</th>
                            <th className="text-right font-semibold">Lãi (chưa làm tròn)</th>
                          </tr>
                        </thead>
                        <tbody className="tabular-nums">
                          {p.segments.map((s, i) => (
                            <tr key={i} className="border-t border-slate-200">
                              <td className="py-0.5">
                                {dmy(s.from)} – {dmy(s.to)}
                              </td>
                              <td>{s.reason}</td>
                              <td className="text-right">{s.days}</td>
                              <td className="text-right">{money(s.balance)}</td>
                              <td className="text-right">{s.rate}%</td>
                              <td className="text-right">{s.interest.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                            </tr>
                          ))}
                          <tr className="border-t border-slate-300 font-semibold">
                            <td colSpan={5} className="py-0.5">
                              Lãi kỳ = Σ đoạn, làm tròn đến đồng
                            </td>
                            <td className="text-right">{money(p.interest)}</td>
                          </tr>
                        </tbody>
                      </table>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
            {!ps.length && (
              <tr>
                <td colSpan={8} className={`${erp.td} text-center text-slate-400 py-3`}>
                  Chưa có kỳ lãi (kiểm tra ngày giải ngân / ngày đến hạn).
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-slate-500">
        Lãi = Dư nợ × Lãi suất × Số ngày ÷ 365 (năm nhuận vẫn chia 365); tính ngày đầu, không tính ngày cuối. Kỳ lãi 25 → 25, kỳ đầu từ ngày giải ngân; trả hết gốc giữa kỳ thì kỳ cuối chốt tại ngày tất toán. Mỗi lần trả gốc / đổi lãi suất cắt 1 đoạn. Bấm 1 kỳ để xem các đoạn.
      </p>
      {pay && (
        <PayInterestModal
          loan={l}
          period={pay}
          onClose={() => setPay(null)}
          onSaved={(m) => {
            setPay(null);
            flash(m);
          }}
        />
      )}
    </div>
  );
};
